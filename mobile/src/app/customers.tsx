import { type AppColors, useAppColors, useAppStyles } from '@/hooks/use-app-colors';
import { router, useFocusEffect } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { SymbolView, type SymbolViewProps } from 'expo-symbols';
import { useCallback, useState } from 'react';
import { ActivityIndicator, FlatList, Modal, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { apiRequest } from '../../services/api';
import { getAuthToken } from '../../services/authStorage';

type Customer = { id: number; name: string; email: string; phone: string | null; user_code: string; role: string };
type Page = { data: Customer[]; last_page: number };
const icon = (ios: string, material: string) => ({ ios, android: material, web: material } as SymbolViewProps['name']);
const initials = (name: string) => name.trim().split(/\s+/).slice(0, 2).map(part => part[0]).join('').toUpperCase();

export default function CustomersScreen() {
  const theme = useAppColors();
  const styles = useAppStyles(createStyles);
  const insets = useSafeAreaInsets();
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [revision, setRevision] = useState(0);
  const [selected, setSelected] = useState<Customer | null>(null);
  const [filterOpen, setFilterOpen] = useState(false);
  useFocusEffect(useCallback(() => {
    const controller = new AbortController();
    setLoading(true); setError('');
    void (async () => {
      try {
        const token = await getAuthToken();
        if (!token) throw new Error('Please sign in to view customers.');
        const rows: Customer[] = [];
        let lastPage = 1;
        for (let page = 1; page <= lastPage; page++) {
          const result = await apiRequest<Page>(`/users?per_page=50&page=${page}`, { token, signal: controller.signal });
          rows.push(...result.data.filter(user => user.role === 'user'));
          lastPage = result.last_page;
        }
        if (!controller.signal.aborted) setCustomers(rows);
      } catch (err) {
        if (!controller.signal.aborted) setError(err instanceof Error ? err.message : 'Unable to load customers.');
      } finally { if (!controller.signal.aborted) setLoading(false); }
    })();
    return () => controller.abort();
  }, [revision]));
  const query = search.trim().toLowerCase();
  const visible = customers.filter(customer => [customer.name, customer.email, customer.phone, customer.user_code].some(value => value?.toLowerCase().includes(query)));
  return <View style={styles.screen}>
    <StatusBar style={theme.status} />
    <View style={[styles.header, { paddingTop: insets.top + 14, paddingLeft: insets.left + 22, paddingRight: insets.right + 12 }]}>
      <Text accessibilityRole="header" style={styles.title}>Customers</Text>
      <Pressable accessibilityRole="button" accessibilityLabel="Add user" onPress={() => router.push('/customer-form')} style={styles.addButton}><Text style={styles.addText}>+ Add User</Text></Pressable>
      <Pressable accessibilityRole="button" accessibilityLabel="Filter customers" onPress={() => setFilterOpen(true)} style={styles.iconButton}><SymbolView name={icon('line.3.horizontal.decrease', 'filter_alt')} tintColor={theme.onMain} size={28} /></Pressable>
    </View>
    <View style={[styles.body, { paddingLeft: insets.left + 18, paddingRight: insets.right + 18 }]}>
      <View style={styles.search}><SymbolView name={icon('magnifyingglass', 'search')} size={22} tintColor="#536775" /><TextInput accessibilityLabel="Search customers" value={search} onChangeText={setSearch} placeholder="Search customers..." placeholderTextColor="#6b7b87" autoCorrect={false} style={styles.input} />{!!search && <Pressable accessibilityRole="button" accessibilityLabel="Clear search" onPress={() => setSearch('')} hitSlop={8}><SymbolView name={icon('xmark.circle.fill', 'cancel')} size={20} tintColor="#6b7b87" /></Pressable>}</View>
      <View style={styles.stats}>
        {[{ label: 'Total', value: loading || error ? '—' : customers.length.toLocaleString(), symbol: icon('person.3.fill', 'groups'), color: theme.focusIcon ?? '#14b696' }, { label: 'Active', value: '—', symbol: icon('checkmark.circle.fill', 'check_circle'), color: '#14b696' }, { label: 'Inactive', value: '—', symbol: icon('clock', 'schedule'), color: '#e9a332' }].map((stat, index) => <View key={stat.label} style={[styles.stat, index > 0 && styles.statBorder]}><SymbolView name={stat.symbol} size={29} tintColor={stat.color} /><Text style={styles.count}>{stat.value}</Text><Text style={styles.statLabel}>{stat.label}</Text></View>)}
      </View>
      {!!error && <View accessibilityRole="alert" style={styles.notice}><Text style={styles.error}>{error}</Text><Pressable onPress={() => setRevision(value => value + 1)} accessibilityRole="button" style={styles.iconButton}><Text style={[styles.link, theme.buttonLabel]}>Retry</Text></Pressable></View>}
      <FlatList data={visible} keyExtractor={item => String(item.id)} refreshing={loading} onRefresh={() => setRevision(value => value + 1)} keyboardShouldPersistTaps="handled" contentContainerStyle={styles.list}
        ListEmptyComponent={<View style={styles.empty}>{loading ? <ActivityIndicator color={theme.accent ?? '#00aaa9'} /> : <Text style={styles.muted}>{error ? 'Customers unavailable.' : query ? 'No matching customers.' : 'No customers yet.'}</Text>}</View>}
        renderItem={({ item }) => <Pressable accessibilityRole="button" accessibilityLabel={`View ${item.name}`} onPress={() => setSelected(item)} style={({ pressed }) => [styles.row, pressed && { opacity: 0.6 }]}><View style={styles.avatar}><Text style={styles.initials}>{initials(item.name)}</Text></View><View style={styles.copy}><Text numberOfLines={1} style={styles.name}>{item.name}</Text><Text numberOfLines={1} style={styles.email}>{item.email}</Text></View><SymbolView name={icon('chevron.right', 'chevron_right')} size={22} tintColor="#445660" /></Pressable>} />
    </View>
    <View style={[styles.navigation, { paddingBottom: insets.bottom + 8, paddingLeft: insets.left, paddingRight: insets.right }]}>{[
      { label: 'Home', symbol: icon('house', 'home'), action: () => router.replace('/dashboard') },
      { label: 'Subscriptions', symbol: icon('calendar', 'event'), action: () => router.replace('/subscriptions') },
      { label: 'Customers', symbol: icon('person.2.fill', 'group'), action: () => {} },
      { label: 'More', symbol: icon('ellipsis', 'more_horiz'), action: () => router.replace('/more') },
    ].map(tab => <Pressable key={tab.label} accessibilityRole="button" accessibilityState={{ selected: tab.label === 'Customers' }} onPress={tab.action} style={styles.tab}><SymbolView name={tab.symbol} size={25} tintColor={tab.label === 'Customers' ? theme.accent ?? '#00aaa9' : '#78838e'} /><Text style={[styles.tabLabel, tab.label === 'Customers' && styles.link]}>{tab.label}</Text></Pressable>)}</View>
    <Modal visible={!!selected || filterOpen} transparent animationType="fade" onRequestClose={() => { setSelected(null); setFilterOpen(false); }}><View style={styles.scrim}><View accessibilityViewIsModal style={styles.dialog}><Text accessibilityRole="header" style={styles.dialogTitle}>{filterOpen ? 'Customer filters' : selected?.name}</Text>{filterOpen ? <Text style={styles.detail}>All customers are shown. Active and inactive filters will be available when customer status is supported.</Text> : <><Text selectable style={styles.detail}>{selected?.email}</Text><Text selectable style={styles.detail}>{selected?.phone || 'No phone number'}</Text><Text selectable style={styles.detail}>Customer ID: {selected?.user_code || selected?.id}</Text><Pressable accessibilityRole="button" onPress={() => { const id = selected!.id; setSelected(null); router.push({ pathname: '/customer-form', params: { id: String(id) } }); }} style={styles.close}><Text style={styles.closeText}>Edit User</Text></Pressable></>}<Pressable accessibilityRole="button" onPress={() => { setSelected(null); setFilterOpen(false); }} style={styles.close}><Text style={styles.closeText}>Close</Text></Pressable></View></View></Modal>
  </View>;
}
const createStyles = (theme: AppColors) => {
  const buttonText = theme.buttonText ?? theme.onMain;
  return StyleSheet.create({
    addButton: { marginLeft: 'auto', minHeight: 44, justifyContent: 'center', paddingHorizontal: 12 }, addText: { color: buttonText, fontSize: 14, fontWeight: '600' },
    screen: { flex: 1, backgroundColor: '#fff' }, header: { backgroundColor: theme.accent ?? '#00aaa9', paddingBottom: 27, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }, title: { color: theme.onMain, fontSize: 25, fontWeight: '600' }, iconButton: { minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' },
    body: { flex: 1, marginTop: -14, borderTopLeftRadius: 28, borderTopRightRadius: 28, backgroundColor: '#fff', paddingTop: 17 }, search: { flexDirection: 'row', alignItems: 'center', gap: 9, backgroundColor: '#edf3f8', borderRadius: 24, paddingHorizontal: 14, minHeight: 45 }, input: { flex: 1, paddingVertical: 10, fontSize: 15, color: '#21343e' },
    stats: { flexDirection: 'row', backgroundColor: theme.focus ?? '#edfbfd', borderRadius: 18, paddingVertical: 18, marginTop: 16, marginBottom: 18, borderWidth: 1, borderColor: theme.accent ?? '#e3f4f7' }, stat: { flex: 1, alignItems: 'center', gap: 5 }, statBorder: { borderLeftWidth: 1, borderLeftColor: theme.focusIcon ?? '#dbecef' }, count: { fontSize: 22, fontWeight: '700', color: '#17232d' }, statLabel: { fontSize: 14, color: '#374957' },
    list: { flexGrow: 1, paddingBottom: 15 }, row: { minHeight: 79, flexDirection: 'row', alignItems: 'center', gap: 13, borderBottomWidth: 1, borderBottomColor: '#eff2f4', paddingVertical: 14 }, avatar: { width: 47, height: 47, borderRadius: 24, backgroundColor: theme.focus ?? '#d5f1f8', alignItems: 'center', justifyContent: 'center' }, initials: { color: theme.focusIcon ?? '#00729c', fontSize: 18, fontWeight: '600' }, copy: { flex: 1, gap: 4 }, name: { color: '#15222d', fontSize: 16, fontWeight: '600' }, email: { color: '#536473', fontSize: 13 },
    navigation: { flexDirection: 'row', backgroundColor: '#fff', borderTopWidth: 1, borderTopColor: '#e8eef1', paddingTop: 10 }, tab: { flex: 1, minHeight: 48, alignItems: 'center', justifyContent: 'center', gap: 4 }, tabLabel: { color: '#78838e', fontSize: 11 }, link: { color: theme.link ?? '#009a9d', fontWeight: '600' }, empty: { padding: 35, alignItems: 'center' }, muted: { color: '#6b7b87' }, notice: { paddingVertical: 10 }, error: { color: '#b43c36' },
    scrim: { flex: 1, justifyContent: 'center', padding: 24, backgroundColor: '#12252d66' }, dialog: { backgroundColor: '#fff', borderRadius: 24, padding: 24, gap: 15, width: '100%', maxWidth: 440, alignSelf: 'center' }, dialogTitle: { color: '#15222d', fontSize: 22, fontWeight: '600' }, detail: { color: '#536473', fontSize: 16, lineHeight: 24 }, close: { backgroundColor: theme.accent ?? '#00aaa9', padding: 14, alignItems: 'center', borderRadius: 12 }, closeText: { color: buttonText, fontWeight: '600' },
  });
};
