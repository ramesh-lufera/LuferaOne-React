import { type AppColors, useAppStyles, useAppColors } from '@/hooks/use-app-colors';
import { router } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { SymbolView } from 'expo-symbols';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, FlatList, Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ApiError } from '../../services/api';
import { assignAllCategories, categoryKey, loadRolePermissions, protectedRole, roleTitle, saveRolePermissions, type Role, type RolesData } from '../../services/rolePermissions';

type Draft = { role: Role; modules: string[] };
export default function RolesPermissionsScreen() {
  const theme = useAppColors();
  const styles = useAppStyles(createStyles);
  const insets = useSafeAreaInsets();
  const [data, setData] = useState<RolesData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [revision, setRevision] = useState(0);
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState<'all' | 'active' | 'inactive'>('all');
  const [draft, setDraft] = useState<Draft | null>(null);
  const [moduleSearch, setModuleSearch] = useState('');
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);
  const saveInProgress = useRef(false);
  const alive = useRef(true);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  useEffect(() => {
    const controller = new AbortController();
    setLoading(true); setError(''); setData(null);
    loadRolePermissions(controller.signal).then(value => { if (!controller.signal.aborted) setData(value); })
      .catch(failure => { if (!controller.signal.aborted) setError(failure instanceof Error ? failure.message : 'Unable to load roles.'); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [revision]);

  function open(role: Role) {
    if (protectedRole(role)) return;
    setDraft({ role, modules: [...role.modules] }); setModuleSearch(''); setFormError(''); setNotice('');
  }
  async function save() {
    if (!draft || !data || saveInProgress.current) return;
    saveInProgress.current = true; setSaving(true); setFormError('');
    try {
      const response = await saveRolePermissions(draft.role, draft.modules, data.categories);
      if (alive.current) { setNotice(response.message || 'Permissions updated.'); setDraft(null); setRevision(value => value + 1); }
    } catch (failure) {
      if (alive.current) setFormError(failure instanceof ApiError ? Object.values(failure.errors || {}).flat().join(' ') || failure.message : failure instanceof Error ? failure.message : 'Unable to save permissions.');
    } finally { saveInProgress.current = false; if (alive.current) setSaving(false); }
  }
  const categories = data?.categories ?? [];
  const visibleCategories = categories.filter(category => category.name.toLowerCase().includes(moduleSearch.toLowerCase()));
  const allSelected = categories.length > 0 && categories.every(category => draft?.modules.includes(categoryKey(category.id)));
  const selectedCount = categories.filter(category => draft?.modules.includes(categoryKey(category.id))).length;
  const roles = (data?.roles ?? []).filter(role => `${role.name} ${role.description || ''}`.toLowerCase().includes(search.toLowerCase()) && (status === 'all' || role.active === (status === 'active')));
  const names = new Map(categories.map(category => [categoryKey(category.id), category.name]));
  const button = (label: string, action: () => void, disabled = false) => <Pressable accessibilityRole="button" disabled={disabled} onPress={action} style={({ pressed }) => [styles.button, (pressed || disabled) && styles.disabled]}><Text style={styles.buttonText}>{label}</Text></Pressable>;
  const checkbox = (label: string, selected: boolean, action: () => void) => <Pressable accessibilityRole="checkbox" accessibilityLabel={label} accessibilityState={{ checked: selected, disabled: saving }} disabled={saving} onPress={action} style={({ pressed }) => [styles.choice, pressed && styles.disabled]}><View style={[styles.checkbox, selected && styles.checked]}>{selected && <SymbolView name={{ ios: 'checkmark', android: 'check', web: 'check' }} size={18} tintColor={theme.onMain} />}</View><Text style={styles.choiceText}>{label}</Text></Pressable>;

  return <View style={styles.screen}>
    <StatusBar style={theme.status} />
    <View style={[styles.header, { paddingTop: insets.top + 12, paddingLeft: insets.left + 12, paddingRight: insets.right + 18 }]}>
      <Pressable accessibilityRole="button" accessibilityLabel="Back to More" onPress={() => router.canGoBack() ? router.back() : router.replace('/more')} style={styles.iconButton}><SymbolView name={{ ios: 'arrow.left', android: 'arrow_back', web: 'arrow_back' }} size={25} tintColor={theme.onMain} /></Pressable>
      <Text accessibilityRole="header" style={styles.title}>Roles & Permissions</Text>
    </View>
    <FlatList data={roles} keyExtractor={role => String(role.id)} refreshing={loading} onRefresh={() => setRevision(value => value + 1)} contentContainerStyle={[styles.content, { paddingLeft: insets.left + 20, paddingRight: insets.right + 20, paddingBottom: insets.bottom + 24 }]}
      ListHeaderComponent={<View style={styles.toolbar}>
        <Text style={styles.muted}>Assign module access to your available roles.</Text>
        <TextInput accessibilityLabel="Search roles" value={search} onChangeText={setSearch} placeholder="Search roles" placeholderTextColor="#697982" style={styles.input} />
        <View style={styles.statuses}>{(['all', 'active', 'inactive'] as const).map(value => <Pressable key={value} accessibilityRole="button" accessibilityState={{ selected: status === value }} onPress={() => setStatus(value)} style={[styles.chip, status === value && styles.selectedChip]}><Text style={[styles.chipText, status === value && styles.selectedText]}>{value === 'all' ? 'All roles' : value === 'active' ? 'Active' : 'Inactive'}</Text></Pressable>)}</View>
        {notice ? <Text accessibilityRole="alert" style={styles.success}>{notice}</Text> : null}
        {error ? <View style={styles.toolbar}><Text accessibilityRole="alert" style={styles.error}>{error}</Text>{button('Try again', () => setRevision(value => value + 1))}</View> : null}
      </View>}
      ListEmptyComponent={<View style={styles.empty}>{loading ? <><ActivityIndicator color={theme.main} /><Text style={styles.muted}>Loading roles…</Text></> : <Text style={styles.muted}>{error ? 'Roles unavailable.' : 'No roles found.'}</Text>}</View>}
      renderItem={({ item }) => {
        const labels = item.modules.includes('*') ? 'All modules' : item.modules.map(key => names.get(key) || data?.modules[key]?.label || key).join(', ') || 'No modules assigned';
        return <View style={styles.card}>
          <View style={styles.roleHeading}><View style={styles.avatar}><Text style={styles.initial}>{roleTitle(item.name).charAt(0)}</Text></View><View style={styles.roleCopy}><Text style={styles.roleName}>{roleTitle(item.name)}</Text><Text style={styles.muted}>{item.users_count} {item.users_count === 1 ? 'user' : 'users'}</Text></View><Text style={[styles.badge, !item.active && styles.inactive]}>{item.active ? 'Active' : 'Inactive'}</Text></View>
          {item.description ? <Text style={styles.description}>{item.description}</Text> : null}
          <Text style={styles.label}>Modules</Text><Text style={styles.description}>{labels}</Text>
          {protectedRole(item) ? <Text style={styles.muted}>Administrator permissions are protected.</Text> : button('Assign modules', () => open(item))}
        </View>;
      }} />
    <Modal visible={draft !== null} transparent animationType="slide" onRequestClose={() => { if (!saveInProgress.current) setDraft(null); }}>
      <View style={[styles.scrim, { paddingTop: insets.top + 24, paddingBottom: insets.bottom + 24 }]}><View accessibilityViewIsModal style={styles.dialog}>
        <View style={styles.modalHeader}><View style={styles.roleCopy}><Text accessibilityRole="header" style={styles.roleName}>Assign modules</Text><Text style={styles.muted}>{draft ? roleTitle(draft.role.name) : ''}</Text></View><Pressable accessibilityRole="button" accessibilityLabel="Close module picker" disabled={saving} onPress={() => setDraft(null)} style={[styles.iconButton, saving && styles.disabled]}><SymbolView name={{ ios: 'xmark', android: 'close', web: 'close' }} size={23} tintColor="#647681" /></Pressable></View>
        <TextInput accessibilityLabel="Search modules" value={moduleSearch} onChangeText={setModuleSearch} editable={!saving} placeholder="Search modules" placeholderTextColor="#697982" style={styles.input} />
        <Text style={styles.muted}>{selectedCount} of {categories.length} modules selected</Text>
        {categories.length > 0 && checkbox('Select all modules', allSelected, () => setDraft(previous => previous ? { ...previous, modules: assignAllCategories(previous.modules, categories, !allSelected) } : null))}
        <ScrollView keyboardShouldPersistTaps="handled" style={styles.moduleList}>
          {visibleCategories.map(category => <View key={category.id}>{checkbox(category.name, Boolean(draft?.modules.includes(categoryKey(category.id))), () => setDraft(previous => previous ? { ...previous, modules: previous.modules.includes(categoryKey(category.id)) ? previous.modules.filter(key => key !== categoryKey(category.id)) : [...previous.modules, categoryKey(category.id)] } : null))}</View>)}
          {!visibleCategories.length && <Text style={styles.emptyCopy}>{categories.length ? 'No modules match your search.' : 'No categories found.'}</Text>}
        </ScrollView>
        {formError ? <Text accessibilityRole="alert" style={styles.error}>{formError}</Text> : null}
        {button(saving ? 'Saving…' : 'Save permissions', save, saving || !data)}
      </View></View>
    </Modal>
  </View>;
}

const createStyles = (theme: AppColors) => StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#fafafd' }, header: { flexDirection: 'row', alignItems: 'center', paddingBottom: 12, gap: 8, backgroundColor: theme.main, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: theme.main }, iconButton: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }, title: { flex: 1, color: theme.onMain, fontSize: 21, fontWeight: '600' },
  content: { paddingTop: 20, gap: 14, flexGrow: 1 }, toolbar: { gap: 12, paddingBottom: 8 }, input: { minHeight: 48, borderWidth: 1, borderColor: '#cddde1', borderRadius: 10, backgroundColor: '#fff', paddingHorizontal: 12, color: '#14222c', fontSize: 15 }, statuses: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 }, chip: { paddingHorizontal: 16, minHeight: 44, justifyContent: 'center', borderRadius: 22, borderWidth: 1, borderColor: '#dce7e9' }, selectedChip: { backgroundColor: theme.focus ?? '#e4f4f4', borderColor: theme.main }, chipText: { color: theme.buttonText ?? '#647681', fontSize: 14 }, selectedText: { color: theme.buttonText ?? '#007b80', fontWeight: '600' },
  card: { padding: 18, gap: 12, borderRadius: 16, borderWidth: 1, borderColor: '#e0eaed', backgroundColor: '#fff' }, roleHeading: { flexDirection: 'row', alignItems: 'center', gap: 12 }, avatar: { width: 44, height: 44, borderRadius: 22, backgroundColor: theme.focus ?? '#e4f4f4', alignItems: 'center', justifyContent: 'center' }, initial: { fontSize: 22, fontWeight: '700', color: '#007b80' }, roleCopy: { flex: 1, gap: 3 }, roleName: { color: '#202c34', fontSize: 18, fontWeight: '700' }, badge: { color: '#087557', backgroundColor: '#e5f5ee', fontSize: 12, padding: 7, borderRadius: 8, overflow: 'hidden' }, inactive: { color: '#ad5145', backgroundColor: '#fbeae6' }, label: { color: '#263d49', fontSize: 13, fontWeight: '700' }, description: { color: '#455e6b', fontSize: 14, lineHeight: 22 }, muted: { color: '#647681', fontSize: 13, lineHeight: 20 }, success: { color: '#087557', fontSize: 14 }, error: { color: '#b63b35', fontSize: 14, lineHeight: 21 }, button: { minHeight: 46, padding: 12, backgroundColor: theme.focus ?? '#e4f4f4', borderRadius: 10, justifyContent: 'center', alignItems: 'center' }, buttonText: { color: theme.buttonText ?? '#007b80', fontSize: 15, fontWeight: '600' }, disabled: { opacity: 0.45 }, empty: { paddingVertical: 40, alignItems: 'center', gap: 14 },
  scrim: { flex: 1, backgroundColor: '#14222c66', justifyContent: 'center', paddingHorizontal: 20 }, dialog: { maxHeight: '90%', width: '100%', maxWidth: 520, alignSelf: 'center', padding: 20, gap: 12, borderRadius: 20, backgroundColor: '#fff' }, modalHeader: { flexDirection: 'row', alignItems: 'center', gap: 8 }, moduleList: { flexShrink: 1 }, choice: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 52, paddingVertical: 10, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: '#e7edef' }, checkbox: { width: 24, height: 24, borderRadius: 6, borderWidth: 1.5, borderColor: '#b2c5ce', alignItems: 'center', justifyContent: 'center' }, checked: { backgroundColor: theme.main, borderColor: theme.main }, choiceText: { flex: 1, color: '#263d49', fontSize: 15, lineHeight: 22 }, emptyCopy: { color: '#647681', paddingVertical: 24, fontSize: 14 },
});
