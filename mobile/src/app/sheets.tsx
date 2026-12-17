import { router, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Modal, Pressable, RefreshControl, ScrollView, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { SheetButton, SheetHeader, SheetIcon, useSheetTheme } from '@/components/sheets/ui';
import { sheetDate, sheetRequest, type SheetPage } from '../../services/sheets';

export default function SheetsScreen() {
  const theme = useSheetTheme();
  const { s } = theme;
  const insets = useSafeAreaInsets();
  const [search, setSearch] = useState('');
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(1);
  const [result, setResult] = useState<SheetPage | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [refresh, setRefresh] = useState(0);
  const [creating, setCreating] = useState(false);
  const [name, setName] = useState('');
  const [saving, setSaving] = useState(false);
  const [createError, setCreateError] = useState('');
  useEffect(() => { const timer = setTimeout(() => { setQuery(search.trim()); setPage(1); }, 300); return () => clearTimeout(timer); }, [search]);
  useFocusEffect(useCallback(() => {
    void refresh;
    const controller = new AbortController();
    setLoading(true); setError(''); setResult(null);
    sheetRequest<SheetPage>(`?search=${encodeURIComponent(query)}&page=${page}&per_page=20`, { signal: controller.signal })
      .then(data => { if (!controller.signal.aborted) setResult(data); })
      .catch(failure => { if (!controller.signal.aborted) setError(failure.message || 'Unable to load sheets.'); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [query, page, refresh]));
  async function create() {
    if (!name.trim() || saving) return;
    setSaving(true); setCreateError('');
    try {
      const { sheet } = await sheetRequest<{ sheet: { id: number } }>('', { method: 'POST', body: JSON.stringify({ name: name.trim() }) });
      setCreating(false); setName(''); router.push({ pathname: '/sheet-editor', params: { id: sheet.id } });
    } catch (failure) { setCreateError(failure instanceof Error ? failure.message : 'Unable to create sheet.'); }
    finally { setSaving(false); }
  }
  return <View style={s.screen}>
    <SheetHeader title="LuferaSheets" subtitle="Smart sheets. Smarter work." right={<Pressable accessibilityRole="button" accessibilityLabel="Create sheet" style={s.iconButton} onPress={() => { setCreateError(''); setCreating(true); }}><SheetIcon name="add" color={theme.onMain} /></Pressable>} />
    <View style={s.tabs}><View style={[s.tab, s.activeTab]}><Text style={[s.tabText, s.activeText]}>My Sheets</Text></View><View style={s.tab}><Text style={s.muted}>{result ? `${result.total} sheets` : 'Your workspace'}</Text></View></View>
    <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={[s.content, { paddingBottom: 30, paddingLeft: insets.left + 18, paddingRight: insets.right + 18 }]} refreshControl={<RefreshControl refreshing={loading} onRefresh={() => setRefresh(value => value + 1)} tintColor={theme.main} colors={[theme.main]} />}>
      <View style={[s.row, { borderRadius: 26, backgroundColor: '#eaf0f5', paddingHorizontal: 16 }]}><SheetIcon name="search" size={21} color="#627783" /><TextInput accessibilityLabel="Search sheets" placeholder="Search sheets…" placeholderTextColor="#627783" value={search} onChangeText={setSearch} style={{ flex: 1, minHeight: 48, color: '#172d38' }} /></View>
      {!!error && <View style={{ gap: 10 }}><Text style={s.error}>{error}</Text>{/sign in/i.test(error) ? <SheetButton title="Sign in" onPress={() => router.push('/sign-in')} /> : <SheetButton title="Try again" onPress={() => setRefresh(value => value + 1)} secondary />}</View>}
      {loading && <ActivityIndicator color={theme.main} />}
      {!loading && result?.data.length === 0 && <View style={s.empty}><SheetIcon name="table_chart" size={48} /><Text style={s.title}>{query ? 'No sheets found' : 'Your workspace starts here'}</Text><Text style={s.muted}>{query ? 'Try a different sheet name.' : 'Create a sheet, or open sheets created in the web app.'}</Text></View>}
      {result?.data.map((sheet, index) => <Pressable accessibilityRole="button" key={sheet.id} style={[s.card, s.row]} onPress={() => router.push({ pathname: '/sheet-editor', params: { id: sheet.id } })}>
        <View style={{ width: 54, height: 54, borderRadius: 16, backgroundColor: theme.focus ?? ['#e1f6fc', '#e0f9ed', '#eee6fc', '#fff0d9'][index % 4], alignItems: 'center', justifyContent: 'center' }}><SheetIcon name="table_chart" color={theme.focusIcon ?? ['#1385bd', '#169d6e', '#8c4bd2', '#e59926'][index % 4]} size={30} /></View>
        <View style={s.grow}><Text style={[s.text, { fontWeight: '700', marginBottom: 5 }]}>{sheet.name}</Text><Text style={s.muted}>Updated {sheetDate(sheet.updated_at)}</Text></View><SheetIcon name="chevron_right" color="#617581" size={22} />
      </Pressable>)}
      {result && result.last_page > 1 && <View style={[s.row, { justifyContent: 'space-between' }]}><SheetButton title="Previous" secondary disabled={page <= 1 || loading} onPress={() => setPage(value => value - 1)} /><Text style={s.muted}>{page} / {result.last_page}</Text><SheetButton title="Next" secondary disabled={page >= result.last_page || loading} onPress={() => setPage(value => value + 1)} /></View>}
      <SheetButton title="＋ Create a sheet" onPress={() => { setCreateError(''); setCreating(true); }} />
    </ScrollView>
    <View style={[s.tabs, { paddingBottom: insets.bottom + 8, paddingTop: 8 }]}>{[{ label: 'Home', icon: 'home', path: '/dashboard' }, { label: 'Sheets', icon: 'table_chart', path: '/sheets' }, { label: 'More', icon: 'menu', path: '/more' }].map(item => <Pressable key={item.label} accessibilityRole="button" style={{ flex: 1, alignItems: 'center', gap: 5 }} onPress={() => item.path !== '/sheets' && router.push(item.path as '/dashboard' | '/more')}><SheetIcon name={item.icon} color={item.label === 'Sheets' ? theme.main : '#6c7f88'} /><Text style={[s.tabText, item.label === 'Sheets' && s.activeText]}>{item.label}</Text></Pressable>)}</View>
    <Modal visible={creating} animationType="slide" presentationStyle="pageSheet" onRequestClose={() => { if (!saving) setCreating(false); }}><View style={s.screen}><SheetHeader title="Create a sheet" onBack={() => { if (!saving) setCreating(false); }} /><View style={s.content}><Text style={s.text}>Sheet name</Text><TextInput autoFocus maxLength={255} placeholder="e.g. Project Tasks" style={s.input} value={name} onChangeText={setName} />{!!createError && <Text style={s.error}>{createError}</Text>}<SheetButton title={saving ? 'Creating…' : 'Create sheet'} disabled={!name.trim() || saving} onPress={() => void create()} /><SheetButton title="Cancel" secondary disabled={saving} onPress={() => setCreating(false)} /></View></View></Modal>
  </View>;
}
