import { router, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Modal, Pressable, RefreshControl, ScrollView, Share, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { SheetButton, SheetHeader, SheetIcon, useSheetTheme } from '@/components/sheets/ui';
import { StatusBar } from 'expo-status-bar';
import { useCurrentUser } from '@/hooks/use-current-user';
import { SheetActionsMenu, type SheetAction } from '@/components/sheets/sheet-actions-menu';
import { loadSheetFavorites, storeSheetFavorites } from '../../services/sheetFavorites';
import { duplicateSheet, sheetContent, sheetRequest, type SheetDetail, type SheetSummary, type SheetPage } from '../../services/sheets';

export default function SheetsScreen() {
  const theme = useSheetTheme();
  const { s } = theme;
  const styles = useMemo(() => createStyles(theme), [theme]);
  const insets = useSafeAreaInsets();
  const { user, initials } = useCurrentUser();
  const [menuSheet, setMenuSheet] = useState<SheetSummary | null>(null);
  const [editSheet, setEditSheet] = useState<SheetSummary | null>(null);
  const [editMode, setEditMode] = useState<'rename' | 'delete'>('rename');
  const [editName, setEditName] = useState('');
  const [actionBusy, setActionBusy] = useState(false);
  const [actionError, setActionError] = useState('');
  const [favorites, setFavorites] = useState<{ email: string; ids: number[] } | null>(null);
  const actionRequest = useRef<AbortController | null>(null);
  const favoriteIds = favorites?.email === user?.email ? favorites?.ids || [] : [];
  useEffect(() => () => actionRequest.current?.abort(), []);
  useEffect(() => {
    let active = true;
    if (user?.email) loadSheetFavorites(user.email).then(ids => { if (active) setFavorites({ email: user.email, ids }); }).catch(() => { if (active) setActionError('Unable to load favorites from this device.'); });
    return () => { active = false; };
  }, [user?.email]);
  const [tab, setTab] = useState('My Sheets');
  const [sort, setSort] = useState<'recent' | 'name'>('recent');
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [section, setSection] = useState<'Forms' | 'Notifications' | null>(null);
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
    async function load() {
      const data = await sheetRequest<SheetPage>(`?search=${encodeURIComponent(query)}&page=${tab === 'Favorites' ? 1 : page}&per_page=20`, { signal: controller.signal });
      if (tab === 'Favorites') {
        for (let next = 2; next <= data.last_page; next++) {
          const additional = await sheetRequest<SheetPage>(`?search=${encodeURIComponent(query)}&page=${next}&per_page=20`, { signal: controller.signal });
          data.data.push(...additional.data);
        }
        data.last_page = 1;
      }
      if (!controller.signal.aborted) setResult(data);
    }
    load()
      .catch(failure => { if (!controller.signal.aborted) setError(failure.message || 'Unable to load sheets.'); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [query, page, refresh, tab]));
  async function create() {
    if (!name.trim() || saving) return;
    setSaving(true); setCreateError('');
    try {
      const { sheet } = await sheetRequest<{ sheet: { id: number } }>('', { method: 'POST', body: JSON.stringify({ name: name.trim() }) });
      setCreating(false); setName(''); router.push({ pathname: '/sheet-editor', params: { id: sheet.id } });
    } catch (failure) { setCreateError(failure instanceof Error ? failure.message : 'Unable to create sheet.'); }
    finally { setSaving(false); }
  }
  async function runAction(task: (signal: AbortSignal) => Promise<void>) {
    if (actionRequest.current) return;
    const controller = new AbortController(); actionRequest.current = controller;
    setActionBusy(true); setActionError('');
    try { await task(controller.signal); }
    catch (failure) { if (!controller.signal.aborted) setActionError(failure instanceof Error ? failure.message : 'Unable to update sheet.'); }
    finally { if (!controller.signal.aborted) { actionRequest.current = null; setActionBusy(false); } }
  }
  function chooseAction(action: SheetAction) {
    const sheet = menuSheet;
    if (!sheet || actionRequest.current) return;
    setMenuSheet(null); setActionError('');
    if (action === 'rename' || action === 'delete') { setEditSheet(sheet); setEditMode(action); setEditName(sheet.name); return; }
    if (action === 'share') { Alert.alert('Share sheet', 'Sharing access with other users is not available yet. Use Send to share a text copy of the sheet.'); return; }
    void runAction(async signal => {
      if (action === 'favorite') {
        if (!user?.email || favorites?.email !== user.email) throw new Error('Favorites are still loading. Please try again.');
        const ids = favoriteIds.includes(sheet.id) ? favoriteIds.filter(id => id !== sheet.id) : [...favoriteIds, sheet.id];
        await storeSheetFavorites(user.email, ids);
        if (!signal.aborted) setFavorites({ email: user.email, ids });
      } else if (action === 'duplicate') {
        await duplicateSheet(sheet.id, signal);
        if (!signal.aborted) { setPage(1); setRefresh(value => value + 1); }
      } else if (action === 'send') {
        const detail = await sheetRequest<SheetDetail>(`/${sheet.id}`, { signal });
        if (signal.aborted) return;
        const content = sheetContent(detail.sheet);
        const text = [content.headers, ...content.rows.map(row => row.map(cell => cell.value || ''))].map(row => row.join('\t')).join('\n');
        await Share.share({ title: sheet.name, message: `${sheet.name}\n\n${text}` });
      }
    });
  }
  function saveEdit() {
    if (!editSheet || actionRequest.current) return;
    if (editMode === 'rename' && !editName.trim()) { setActionError('Enter a sheet name.'); return; }
    void runAction(async signal => {
      await sheetRequest(`/${editSheet.id}`, { method: editMode === 'rename' ? 'PATCH' : 'DELETE', signal, ...(editMode === 'rename' ? { body: JSON.stringify({ name: editName.trim() }) } : {}) });
      if (signal.aborted) return;
      setEditSheet(null); setPage(1); setRefresh(value => value + 1);
    });
  }
  const openCreate = () => { setCreateError(''); setCreating(true); };
  const sheets = [...(result?.data || [])].filter(sheet => tab !== 'Favorites' || favoriteIds.includes(sheet.id)).sort((a, b) => sort === 'name' ? a.name.localeCompare(b.name) : new Date(b.updated_at).getTime() - new Date(a.updated_at).getTime());
  const accent = theme.main;
  return <View style={styles.screen}>
    <StatusBar style={theme.status} />
    <View style={[styles.header, { backgroundColor: accent, paddingTop: insets.top + 14, paddingLeft: insets.left + 20, paddingRight: insets.right + 18 }]}>
      <View style={styles.brand}><View style={styles.logo}><SheetIcon name="cloud" color={theme.onMain} size={49} /><Text style={[styles.logoOne, { color: theme.onMain }]}>1</Text></View><Text accessibilityRole="header" style={[styles.brandName, { color: theme.onMain }]}>LuferaSheets</Text></View>
      <Pressable accessibilityRole="button" accessibilityLabel="Notifications" style={styles.headerButton} onPress={() => setSection('Notifications')}><SheetIcon name="notifications" color={theme.onMain} size={26} /></Pressable>
      <Pressable accessibilityRole="button" accessibilityLabel="Open profile" style={styles.avatar} onPress={() => router.push('/profile')}><Text style={[styles.initials, { color: theme.onMain }]}>{initials}</Text></Pressable>
    </View>
    <View accessibilityRole="tablist" style={[styles.tabs, { paddingLeft: insets.left + 12, paddingRight: insets.right + 12 }]}>
      {['My Sheets', 'Shared With Me', 'Favorites'].map(item => <Pressable key={item} accessibilityRole="tab" accessibilityState={{ selected: tab === item }} onPress={() => setTab(item)} style={styles.tab}><Text numberOfLines={1} style={[styles.tabLabel, tab === item && { color: theme.link || accent, fontWeight: '700' }]}>{item}</Text>{tab === item && <View style={[styles.underline, { backgroundColor: accent }]} />}</Pressable>)}
    </View>
    {!!actionError && !editSheet && <Text accessibilityRole="alert" style={s.error}>{actionError}</Text>}
    {actionBusy && !editSheet && <ActivityIndicator color={accent} />}
    <View style={styles.workspace}>
      <View style={[styles.searchRow, { paddingLeft: insets.left + 18, paddingRight: insets.right + 18 }]}>
        <View style={styles.search}><SheetIcon name="search" size={22} color={s.muted.color} /><TextInput accessibilityLabel="Search sheets" placeholder="Search sheets..." placeholderTextColor={s.muted.color} value={search} onChangeText={setSearch} style={styles.searchInput} returnKeyType="search" maxLength={255} />{search.length > 0 && <Pressable accessibilityRole="button" accessibilityLabel="Clear search" onPress={() => setSearch('')} style={styles.clear}><SheetIcon name="close" size={18} color={s.muted.color} /></Pressable>}</View>
        <Pressable accessibilityRole="button" accessibilityLabel="Sort sheets" accessibilityState={{ expanded: filtersOpen }} onPress={() => setFiltersOpen(value => !value)} style={[styles.filter, filtersOpen && { backgroundColor: theme.focus ?? s.badge.backgroundColor }]}><SheetIcon name="filter_alt" size={26} color={accent} /></Pressable>
      </View>
      {filtersOpen && <View style={styles.sortOptions}><Text style={styles.sortLabel}>Sort this page</Text>{(['recent', 'name'] as const).map(value => <Pressable key={value} accessibilityRole="radio" accessibilityState={{ checked: sort === value }} onPress={() => setSort(value)} style={[styles.sortChip, sort === value && { borderColor: accent }]}><Text style={{ color: sort === value ? theme.link || accent : s.muted.color }}>{value === 'recent' ? 'Recently updated' : 'Name A–Z'}</Text></Pressable>)}</View>}
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={[styles.list, { paddingLeft: insets.left + 18, paddingRight: insets.right + 18 }]} refreshControl={<RefreshControl refreshing={loading && tab !== 'Shared With Me'} onRefresh={() => setRefresh(value => value + 1)} tintColor={accent} colors={[accent]} />}>
        {tab === 'Shared With Me' ? <View style={styles.empty}><SheetIcon name="group" size={46} color={accent} /><Text style={styles.emptyTitle}>{'Shared with you'}</Text><Text style={styles.emptyCopy}>{'Sheet sharing is not available yet. Your existing sheets are in My Sheets.'}</Text></View> : <>
          {!!error && <View style={styles.state}><Text accessibilityRole="alert" style={s.error}>{error}</Text>{/sign in/i.test(error) ? <SheetButton title="Sign in" onPress={() => router.push('/sign-in')} /> : <SheetButton title="Try again" onPress={() => setRefresh(value => value + 1)} secondary />}</View>}
          {loading && <ActivityIndicator style={styles.loader} color={accent} />}
          {!loading && !error && !!result && sheets.length === 0 && <View style={styles.empty}><SheetIcon name="table_chart" size={46} color={accent} /><Text style={styles.emptyTitle}>{query ? 'No sheets found' : tab === 'Favorites' ? 'No favorite sheets yet' : 'Your sheets at a glance'}</Text><Text style={styles.emptyCopy}>{query ? 'Try searching for a different sheet name.' : tab === 'Favorites' ? 'Open a sheet’s menu and choose Add to favorites. Favorites are saved on this device.' : 'Keep your tasks, customers and ideas together. Tap + to create your first sheet.'}</Text></View>}
          {sheets.map((sheet, index) => {
            const badge = sheetBadge(sheet.name, index);
            return <View key={sheet.id} style={styles.sheetCard}>
              <View style={[styles.sheetIcon, { backgroundColor: theme.focus ?? s.badge.backgroundColor }]}><SheetIcon name={badge.icon} color={theme.focusIcon || accent} size={36} /></View>
              <View style={styles.sheetCopy}><Pressable accessibilityRole="button" accessibilityLabel={`Open ${sheet.name}`} onPress={() => router.push({ pathname: '/sheet-editor', params: { id: sheet.id } })} style={({ pressed }) => [styles.sheetNameButton, pressed && styles.pressed]}><Text numberOfLines={1} style={styles.sheetName}>{sheet.name}</Text></Pressable><Text numberOfLines={1} style={styles.sheetMeta}>{sheet.row_count != null ? `${sheet.row_count} rows · ` : ''}Updated {relativeUpdate(sheet.updated_at)}</Text></View>
              <Pressable accessibilityRole="button" accessibilityLabel={`Options for ${sheet.name}`} disabled={actionBusy} onPress={() => { setActionError(''); setMenuSheet(sheet); }} style={styles.menuButton}><SheetIcon name="more_vert" color={s.text.color} size={25} /></Pressable>
            </View>;
          })}
          {result && result.last_page > 1 && <View style={styles.pagination}><SheetButton title="Previous" secondary disabled={page <= 1 || loading} onPress={() => setPage(value => value - 1)} /><Text style={s.muted}>{page} / {result.last_page}</Text><SheetButton title="Next" secondary disabled={page >= result.last_page || loading} onPress={() => setPage(value => value + 1)} /></View>}
        </>}
      </ScrollView>
      <Pressable accessibilityRole="button" accessibilityLabel="Create a sheet" onPress={openCreate} style={({ pressed }) => [styles.fab, { backgroundColor: accent, right: insets.right + 22 }, pressed && styles.pressed]}><SheetIcon name="add" color={theme.onMain} size={36} /></Pressable>
    </View>
    <View style={[styles.navigation, { paddingBottom: insets.bottom + 10, paddingLeft: insets.left + 6, paddingRight: insets.right + 6 }]}>
      {[{ label: 'Home', icon: 'home' }, { label: 'Sheets', icon: 'table_chart' }, { label: 'Forms', icon: 'description' }, { label: 'Notifications', icon: 'notifications' }, { label: 'More', icon: 'more_horiz' }].map(item => <Pressable key={item.label} accessibilityRole="button" accessibilityState={{ selected: item.label === 'Sheets' }} style={styles.navItem} onPress={() => { if (item.label === 'Home') router.replace('/dashboard'); else if (item.label === 'More') router.push('/more'); else if (item.label === 'Sheets') setTab('My Sheets'); else setSection(item.label as 'Forms' | 'Notifications'); }}><SheetIcon name={item.icon} size={24} color={item.label === 'Sheets' ? accent : s.muted.color} /><Text numberOfLines={1} style={[styles.navLabel, item.label === 'Sheets' && { color: theme.link || accent, fontWeight: '700' }]}>{item.label}</Text></Pressable>)}
    </View>
    <SheetActionsMenu sheet={menuSheet} favorite={!!menuSheet && favoriteIds.includes(menuSheet.id)} onClose={() => setMenuSheet(null)} onAction={chooseAction} />
    <Modal visible={editSheet !== null} transparent animationType="fade" onRequestClose={() => { if (!actionBusy) setEditSheet(null); }}><View style={styles.scrim}><View accessibilityViewIsModal style={styles.dialog}>
      <Text accessibilityRole="header" style={styles.emptyTitle}>{editMode === 'rename' ? 'Rename sheet' : 'Delete sheet?'}</Text>
      {editMode === 'rename' ? <TextInput accessibilityLabel="Sheet name" value={editName} onChangeText={setEditName} maxLength={255} autoFocus editable={!actionBusy} style={[s.input, { width: '100%' }]} /> : <Text style={styles.emptyCopy}>Delete “{editSheet?.name}”? This permanently removes the sheet and its comments and attachments.</Text>}
      {!!actionError && <Text accessibilityRole="alert" style={s.error}>{actionError}</Text>}
      <SheetButton title={actionBusy ? 'Saving…' : editMode === 'rename' ? 'Save name' : 'Delete sheet'} disabled={actionBusy || (editMode === 'rename' && !editName.trim())} onPress={saveEdit} />
      <SheetButton title="Cancel" secondary disabled={actionBusy} onPress={() => { setEditSheet(null); setActionError(''); }} />
    </View></View></Modal>
    <Modal visible={section !== null} transparent animationType="fade" onRequestClose={() => setSection(null)}><View style={styles.scrim}><View accessibilityViewIsModal style={styles.dialog}><SheetIcon name={section === 'Forms' ? 'description' : 'notifications'} size={36} color={accent} /><Text style={styles.emptyTitle}>{section}</Text><Text style={styles.emptyCopy}>{section === 'Forms' ? 'Sheet forms are not available yet. You can add and edit your data directly in a sheet.' : 'Sheet notifications are not available yet. You can check reminders inside your sheets.'}</Text><SheetButton title="Back to sheets" onPress={() => setSection(null)} /></View></View></Modal>
    <Modal visible={creating} animationType="slide" presentationStyle="pageSheet" onRequestClose={() => { if (!saving) setCreating(false); }}><View style={s.screen}><SheetHeader title="Create a sheet" onBack={() => { if (!saving) setCreating(false); }} /><View style={s.content}><Text style={s.text}>Sheet name</Text><TextInput autoFocus maxLength={255} placeholder="e.g. Project Tasks" style={s.input} value={name} onChangeText={setName} />{!!createError && <Text style={s.error}>{createError}</Text>}<SheetButton title={saving ? 'Creating…' : 'Create sheet'} disabled={!name.trim() || saving} onPress={() => void create()} /><SheetButton title="Cancel" secondary disabled={saving} onPress={() => setCreating(false)} /></View></View></Modal>
  </View>;
}

function relativeUpdate(value: string) {
  const updated = new Date(value).getTime();
  if (!Number.isFinite(updated)) return 'recently';
  const minutes = Math.max(0, Math.floor((Date.now() - updated) / 60000));
  if (minutes < 1) return 'just now';
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  return days < 30 ? `${days}d ago` : new Date(value).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
}
const badges = ['group', 'home', 'bar_chart', 'assignment', 'work'].map(icon => ({ icon }));
function sheetBadge(name: string, index: number) {
  if (/task|project|team/i.test(name)) return badges[0];
  if (/customer|feedback/i.test(name)) return badges[1];
  if (/sales|pipeline|report/i.test(name)) return badges[2];
  if (/event|registration/i.test(name)) return badges[3];
  if (/lead|business/i.test(name)) return badges[4];
  return badges[index % badges.length];
}
function createStyles(theme: ReturnType<typeof useSheetTheme>) {
  const { s } = theme;
  return StyleSheet.create({
  screen: { flex: 1, backgroundColor: s.screen.backgroundColor },
  header: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingBottom: 17 },
  brand: { flexDirection: 'row', alignItems: 'center', gap: 8, flex: 1 },
  logo: { width: 50, height: 48, alignItems: 'center', justifyContent: 'center' },
  logoOne: { position: 'absolute', fontSize: 25, fontWeight: '600', top: 12, left: 21 },
  brandName: { fontSize: 22, fontWeight: '600', letterSpacing: -0.5 },
  headerButton: { width: 40, height: 44, alignItems: 'center', justifyContent: 'center' },
  avatar: { width: 38, height: 38, borderRadius: 19, backgroundColor: `${theme.onMain}40`, borderWidth: 1, borderColor: `${theme.onMain}35`, alignItems: 'center', justifyContent: 'center' },
  initials: { fontSize: 14, fontWeight: '600' },
  tabs: { flexDirection: 'row', backgroundColor: s.card.backgroundColor, borderBottomWidth: 1, borderColor: s.tabs.borderColor },
  tab: { flex: 1, minHeight: 52, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 4 },
  tabLabel: { fontSize: 14, color: s.text.color, fontWeight: '500' },
  underline: { position: 'absolute', bottom: 0, left: 6, right: 6, height: 3, borderTopLeftRadius: 3, borderTopRightRadius: 3 },
  workspace: { flex: 1 }, searchRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingTop: 15, paddingBottom: 12 },
  search: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: s.input.backgroundColor, borderRadius: 28, paddingLeft: 16, paddingRight: 8 },
  searchInput: { flex: 1, minHeight: 48, fontSize: 15, color: s.input.color, paddingVertical: 10 }, clear: { width: 32, height: 40, alignItems: 'center', justifyContent: 'center' },
  filter: { width: 46, height: 48, borderRadius: 20, backgroundColor: theme.focus ?? s.badge.backgroundColor, alignItems: 'center', justifyContent: 'center' },
  sortOptions: { paddingHorizontal: 18, paddingBottom: 14, gap: 8, flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap' }, sortLabel: { fontSize: 12, color: s.muted.color }, sortChip: { padding: 10, borderRadius: 20, backgroundColor: s.card.backgroundColor, borderWidth: 1, borderColor: s.card.borderColor, minHeight: 40 },
  list: { gap: 10, paddingTop: 2, paddingBottom: 96, flexGrow: 1 },
  sheetCard: { flexDirection: 'row', alignItems: 'center', gap: 15, backgroundColor: s.card.backgroundColor, borderRadius: 19, paddingVertical: 9, paddingLeft: 10, paddingRight: 13, minHeight: 82, borderWidth: 1, borderColor: s.card.borderColor },
  sheetIcon: { width: 65, height: 63, borderRadius: 17, alignItems: 'center', justifyContent: 'center' },
  menuButton: { width: 44, height: 48, alignItems: 'center', justifyContent: 'center' },
  sheetNameButton: { minHeight: 36, justifyContent: 'center' },
  sheetCopy: { flex: 1, minWidth: 0, gap: 5 }, sheetName: { fontSize: 17, fontWeight: '600', color: s.title.color, letterSpacing: -0.3 }, sheetMeta: { fontSize: 13, color: s.muted.color },
  loader: { paddingVertical: 22 }, state: { gap: 12 }, empty: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 28, gap: 14 }, emptyTitle: { fontSize: 21, fontWeight: '600', color: s.title.color, textAlign: 'center' }, emptyCopy: { fontSize: 15, color: s.muted.color, lineHeight: 23, textAlign: 'center' },
  fab: { position: 'absolute', bottom: 16, width: 60, height: 60, borderRadius: 30, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: theme.onMain },
  navigation: { flexDirection: 'row', backgroundColor: s.card.backgroundColor, borderTopWidth: 1, borderColor: s.tabs.borderColor, paddingTop: 10 }, navItem: { flex: 1, minHeight: 48, alignItems: 'center', justifyContent: 'center', gap: 4 }, navLabel: { fontSize: 10, color: s.muted.color },
  pagination: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8, paddingTop: 14 }, pressed: { opacity: 0.65 },
  scrim: { flex: 1, backgroundColor: `${s.text.color}66`, padding: 24, alignItems: 'center', justifyContent: 'center' }, dialog: { width: '100%', maxWidth: 400, padding: 26, borderRadius: 24, backgroundColor: s.card.backgroundColor, alignItems: 'center', gap: 18 },
});
}
