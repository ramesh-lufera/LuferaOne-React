import { type AppColors, useAppStyles, useAppColors } from '@/hooks/use-app-colors';
import { router } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { SymbolView } from 'expo-symbols';
import { useEffect, useState } from 'react';
import { ActivityIndicator, FlatList, Keyboard, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { activityQuery, activityRequest, emptyActivityFilters, validateActivityDates, type ActivityChoices, type ActivityFilters, type ActivityPage } from '../../services/activityLog';

const capitalize = (name: string | null) => name ? name.charAt(0).toLocaleUpperCase() + name.slice(1) : '—';
type Selection = { title: string; options: { value: string; label: string }[]; choose: (value: string) => void };

export default function ActivityLogScreen() {
  const theme = useAppColors();
  const styles = useAppStyles(createStyles);
  const insets = useSafeAreaInsets();
  const [draft, setDraft] = useState<ActivityFilters>({ ...emptyActivityFilters });
  const [filters, setFilters] = useState<ActivityFilters>({ ...emptyActivityFilters });
  const [choices, setChoices] = useState<ActivityChoices>({ modules: [], actions: [], users: [], timezone: '' });
  const [result, setResult] = useState<ActivityPage | null>(null);
  const [page, setPage] = useState(1);
  const [length, setLength] = useState(10);
  const [direction, setDirection] = useState<'asc' | 'desc'>('desc');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [choiceError, setChoiceError] = useState('');
  const [validation, setValidation] = useState('');
  const [revision, setRevision] = useState(0);
  const [showFilters, setShowFilters] = useState(false);
  const [selection, setSelection] = useState<Selection | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    setChoiceError('');
    activityRequest<ActivityChoices>('/filters', controller.signal).then(value => {
      if (!controller.signal.aborted) setChoices(value);
    }).catch(failure => { if (!controller.signal.aborted) setChoiceError(failure instanceof Error ? failure.message : 'Unable to load filter options.'); });
    return () => controller.abort();
  }, [revision]);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true); setError(''); setResult(null);
    activityRequest<ActivityPage>(`?${activityQuery(filters, page, length, 5, direction)}`, controller.signal).then(value => {
      if (controller.signal.aborted) return;
      const lastPage = Math.max(1, Math.ceil(value.recordsFiltered / length));
      if (page > lastPage) setPage(lastPage);
      else setResult(value);
    }).catch(failure => { if (!controller.signal.aborted) setError(failure instanceof Error ? failure.message : 'Unable to load activity logs.'); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [filters, page, length, direction, revision]);

  function apply() {
    const message = validateActivityDates(draft);
    setValidation(message);
    if (message) return;
    Keyboard.dismiss();
    setPage(1); setFilters({ ...draft }); setShowFilters(false);
  }
  function reset() {
    setDraft({ ...emptyActivityFilters }); setFilters({ ...emptyActivityFilters }); setPage(1); setValidation('');
  }
  function chooseFilter(key: 'module' | 'action' | 'user', title: string) {
    const options = key === 'user' ? choices.users.map(user => ({ value: user.value, label: capitalize(user.name) })) : choices[key === 'module' ? 'modules' : 'actions'].map(value => ({ value, label: value }));
    setSelection({ title, options: [{ value: '', label: 'All' }, ...options], choose: value => setDraft(previous => ({ ...previous, [key]: value })) });
  }
  const total = result?.recordsFiltered ?? 0;
  const lastPage = Math.max(1, Math.ceil(total / length));
  const activeCount = Object.values(filters).filter(Boolean).length;
  const button = (label: string, onPress: () => void, disabled = false) => <Pressable accessibilityRole="button" disabled={disabled} onPress={onPress} style={({ pressed }) => [styles.button, (pressed || disabled) && styles.disabled]}><Text style={styles.buttonText}>{label}</Text></Pressable>;

  return <View style={styles.screen}>
    <StatusBar style={theme.status} />
    <View style={[styles.header, { paddingTop: insets.top + 14, paddingLeft: insets.left + 10, paddingRight: insets.right + 18 }]}>
      <Pressable accessibilityRole="button" accessibilityLabel="Back to More" onPress={() => router.canGoBack() ? router.back() : router.replace('/more')} style={styles.back}><SymbolView name={{ ios: 'arrow.left', android: 'arrow_back', web: 'arrow_back' }} size={25} tintColor={theme.onMain} /></Pressable>
      <Text accessibilityRole="header" style={styles.title}>Activity Log</Text>
      <Pressable accessibilityRole="button" accessibilityLabel={showFilters ? 'Hide search and filters' : 'Show search and filters'} accessibilityState={{ expanded: showFilters }} onPress={() => { setDraft({ ...filters }); setValidation(''); setShowFilters(true); }} style={styles.back}>
        <SymbolView name={{ ios: 'magnifyingglass', android: 'search', web: 'search' }} size={25} tintColor={theme.onMain} />
        {activeCount > 0 && <View style={styles.filterDot} />}
      </Pressable>
    </View>
    <View style={styles.body}>
      <FlatList data={result?.data ?? []} keyExtractor={item => String(item.id)} contentContainerStyle={[styles.content, { paddingLeft: insets.left + 18, paddingRight: insets.right + 18, paddingBottom: insets.bottom + 24 }]} keyboardShouldPersistTaps="handled"
        refreshing={loading} onRefresh={() => setRevision(value => value + 1)}
        ListHeaderComponent={<View style={styles.toolbar}>
          {error ? <View style={styles.notice}><Text accessibilityRole="alert" style={styles.error}>{error}</Text>{button('Try again', () => setRevision(value => value + 1))}</View> : null}
        </View>}
        ListEmptyComponent={<View style={styles.empty}>{loading ? <><ActivityIndicator color={theme.main} /><Text style={styles.muted}>Loading activities…</Text></> : <Text style={styles.muted}>{error ? 'Activity logs unavailable.' : 'No activities match your filters.'}</Text>}</View>}
        renderItem={({ item, index }) => {
          const date = item.date || item.date_time.slice(0, 11);
          const previous = result?.data[index - 1];
          const beginsDay = !previous || (previous.date || previous.date_time.slice(0, 11)) !== date;
          return <View>
            {beginsDay && <View style={styles.dateHeading}><Text accessibilityRole="header" style={styles.dateLabel}>{date}</Text><View style={styles.dateRule} /></View>}
            <View style={styles.historyItem}>
              <View accessibilityLabel={`${item.module} module`} style={styles.moduleAvatar}><Text style={styles.moduleInitial}>{item.module.trim().charAt(0).toLocaleUpperCase() || '?'}</Text></View>
              <View style={styles.record}>
                <Pressable accessibilityRole="button" accessibilityLabel={`View details: ${item.action}, ${item.module}`} onPress={() => router.push({ pathname: '/activity-log-details', params: { record: JSON.stringify(item), timezone: result?.timezone || choices.timezone } })} style={({ pressed }) => [styles.recordSummary, pressed && styles.disabled]}>
                  <View style={styles.summaryCopy}>
                    <Text numberOfLines={1} style={styles.action}>{item.action}</Text>
                    <Text numberOfLines={1} style={styles.description}>{item.description}</Text>
                  </View>
                  <View style={styles.expandButton}><SymbolView name={{ ios: 'chevron.right', android: 'chevron_right', web: 'chevron_right' }} size={23} tintColor="#647681" /></View>
                </Pressable>

              </View>
            </View>
          </View>;
        }}
        ListFooterComponent={result ? <View style={styles.footer}><Text style={styles.muted}>Showing {total ? (page - 1) * length + 1 : 0}–{Math.min(page * length, total)} of {total} entries{result.recordsTotal !== total ? ` (filtered from ${result.recordsTotal})` : ''}</Text><View style={styles.controls}>{button('Previous', () => setPage(value => value - 1), loading || page <= 1)}<Text style={styles.page}>Page {page} of {lastPage}</Text>{button('Next', () => setPage(value => value + 1), loading || page >= lastPage)}</View></View> : undefined} />
    </View>
    <Modal visible={showFilters || selection !== null} transparent animationType="fade" onRequestClose={() => selection ? setSelection(null) : setShowFilters(false)}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={[styles.scrim, { paddingTop: insets.top + 24, paddingBottom: insets.bottom + 24 }]}>
        <View accessibilityViewIsModal style={styles.dialog}>
          {selection ? <>
            <Text accessibilityRole="header" style={styles.module}>{selection.title}</Text>
            <ScrollView keyboardShouldPersistTaps="handled">{selection.options.map((option, index) => <Pressable key={`${option.value}-${index}`} accessibilityRole="button" onPress={() => { selection.choose(option.value); setSelection(null); }} style={styles.option}><Text style={[styles.value, theme.buttonLabel]}>{option.label}</Text></Pressable>)}</ScrollView>
            {button('Back to filters', () => setSelection(null))}
          </> : <>
            <View style={styles.popupHeader}>
              <Text accessibilityRole="header" style={[styles.module, styles.flex]}>Search & filters</Text>
              <Pressable accessibilityRole="button" accessibilityLabel="Close search and filters" onPress={() => { Keyboard.dismiss(); setShowFilters(false); }} style={styles.back}>
                <SymbolView name={{ ios: 'xmark', android: 'close', web: 'close' }} size={23} tintColor="#647681" />
              </Pressable>
            </View>
        <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.filterContent}>
          <TextInput accessibilityLabel="Search activities" placeholder="Search activities" placeholderTextColor="#697982" value={draft.search} maxLength={200} onChangeText={search => setDraft(previous => ({ ...previous, search }))} onSubmitEditing={apply} returnKeyType="search" style={styles.input} />
          {(['date_from', 'date_to'] as const).map(key => <View key={key} style={styles.field}><Text style={styles.label}>{key === 'date_from' ? 'From date' : 'To date'}</Text><TextInput accessibilityLabel={key === 'date_from' ? 'From date, YYYY-MM-DD' : 'To date, YYYY-MM-DD'} placeholder="YYYY-MM-DD" placeholderTextColor="#697982" maxLength={10} autoCapitalize="none" value={draft[key]} onChangeText={value => setDraft(previous => ({ ...previous, [key]: value }))} style={styles.input} /></View>)}
          {(['module', 'action', 'user'] as const).map(key => <View key={key} style={styles.field}><Text style={styles.label}>{key === 'user' ? 'Performed by' : key === 'module' ? 'Module' : 'Action'}</Text>{button(key === 'user' ? draft.user ? capitalize(choices.users.find(user => user.value === draft.user)?.name ?? null) : 'All' : draft[key] || 'All', () => chooseFilter(key, key === 'user' ? 'Performed by' : key === 'module' ? 'Module' : 'Action'))}</View>)}
        <View style={styles.controls}>{button(`Show ${length}`, () => setSelection({ title: 'Entries per page', options: [10, 25, 50, 100].map(value => ({ value: String(value), label: String(value) })), choose: value => { setLength(Number(value)); setPage(1); } }))}{button(direction === 'desc' ? 'Newest first' : 'Oldest first', () => { setDirection(value => value === 'desc' ? 'asc' : 'desc'); setPage(1); })}</View>
          <View style={styles.controls}>{button('Apply', apply)}{button('Reset', reset)}</View>

        {validation ? <Text accessibilityRole="alert" style={styles.error}>{validation}</Text> : null}
        {showFilters && choiceError ? <View style={styles.notice}><Text accessibilityRole="alert" style={styles.error}>Filter options: {choiceError}</Text>{button('Retry filters', () => setRevision(value => value + 1))}</View> : null}
        </ScrollView>
          </>}
        </View>
      </KeyboardAvoidingView>
    </Modal>
  </View>;
}

const createStyles = (theme: AppColors) => StyleSheet.create({
  screen: { flex: 1, backgroundColor: theme.main }, header: { backgroundColor: theme.main, flexDirection: 'row', alignItems: 'center', paddingBottom: 31, gap: 6 }, back: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }, title: { flex: 1, color: theme.onMain, fontSize: 23, fontWeight: '500' },
  body: { flex: 1, marginTop: -15, borderTopLeftRadius: 29, borderTopRightRadius: 29, backgroundColor: '#fff', overflow: 'hidden' },
  content: { paddingTop: 14, flexGrow: 1 }, toolbar: { gap: 12, paddingBottom: 6 }, searchRow: { flexDirection: 'row', alignItems: 'center', gap: 8 }, flex: { flex: 1 }, input: { minHeight: 48, borderWidth: 1, borderColor: '#cddde1', borderRadius: 10, backgroundColor: '#fff', paddingHorizontal: 12, color: '#14222c', fontSize: 15 }, controls: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8 }, button: { minHeight: 44, paddingHorizontal: 14, paddingVertical: 12, backgroundColor: theme.focus ?? '#e4f4f4', borderRadius: 10, justifyContent: 'center' }, buttonText: { color: theme.buttonText ?? '#007b80', fontSize: 14, fontWeight: '600' }, disabled: { opacity: 0.45 }, filterCard: { padding: 16, gap: 14, backgroundColor: '#fff', borderRadius: 14, borderWidth: 1, borderColor: '#e7edef' }, field: { gap: 6 }, label: { color: '#263d49', fontSize: 14, fontWeight: '600' }, error: { color: '#b63b35', fontSize: 14, lineHeight: 21 }, notice: { gap: 8 }, muted: { color: '#647681', fontSize: 13, lineHeight: 20 }, empty: { alignItems: 'center', paddingVertical: 40, gap: 12 },
  filterDot: { position: 'absolute', top: 7, right: 7, width: 7, height: 7, borderRadius: 4, backgroundColor: theme.onMain },
  dateHeading: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingTop: 22, paddingBottom: 12 },
  dateLabel: { color: '#58646d', fontSize: 14, fontWeight: '500' },
  dateRule: { flex: 1 },
  historyItem: { flexDirection: 'row', alignItems: 'flex-start', gap: 14, paddingVertical: 12 },
  moduleAvatar: { width: 40, height: 40, borderRadius: 20, backgroundColor: '#e8eeee', alignItems: 'center', justifyContent: 'center', marginTop: 3 },
  moduleInitial: { color: '#617677', fontSize: 20, fontWeight: '700' },
  record: { flex: 1, minWidth: 0 },
  recordSummary: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 48 },
  summaryCopy: { flex: 1, minWidth: 0, gap: 3 },
  action: { color: '#202c34', fontSize: 18, fontWeight: '700', lineHeight: 25 },
  expandButton: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  filterContent: { gap: 14, paddingBottom: 4 },
  popupHeader: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  module: { color: '#14222c', fontSize: 18, fontWeight: '700' }, description: { color: '#697982', fontSize: 14, lineHeight: 21 }, metadata: { gap: 2 }, value: { color: '#263d49', fontSize: 14, lineHeight: 21 }, footer: { gap: 12, paddingVertical: 14 }, page: { color: '#334b58', fontSize: 14 }, scrim: { flex: 1, backgroundColor: '#14222c66', justifyContent: 'center', paddingHorizontal: 24 }, dialog: { maxHeight: '85%', width: '100%', maxWidth: 500, alignSelf: 'center', backgroundColor: '#fff', padding: 20, borderRadius: 18, gap: 16 }, option: { paddingVertical: 15, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: '#e7edef', minHeight: 48 },
});
