import { type AppColors, useAppStyles, useAppColors } from '@/hooks/use-app-colors';
import { router } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { SymbolView, type SymbolViewProps } from 'expo-symbols';
import { useEffect, useState } from 'react';
import { ActivityIndicator, FlatList, Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useCurrentUser } from '@/hooks/use-current-user';
import { useSubscriptions } from '@/hooks/use-subscriptions';
import { SubscriptionStatus, subscriptionDate, subscriptionLabel, subscriptionPrice } from '../../services/subscriptions';

const icon = (ios: string, material: string) => ({ ios, android: material, web: material } as SymbolViewProps['name']);
type Filter = SubscriptionStatus | 'all';
const filters: { label: string; value: Filter }[] = [{ label: 'All', value: 'all' }, { label: 'Active', value: 'active' }, { label: 'Pending', value: 'pending' }, { label: 'Inactive', value: 'inactive' }];
const themes = [
  { color: '#e6ad16', backgroundColor: '#fff8db', symbol: icon('crown.fill', 'workspace_premium') },
  { color: '#9c47c5', backgroundColor: '#f7eafb', symbol: icon('building.2.fill', 'domain') },
  { color: '#00a9c1', backgroundColor: '#e2fafd', symbol: icon('diamond.fill', 'diamond') },
];

export default function SubscriptionsScreen() {
  const { user } = useCurrentUser();
  const theme = useAppColors();
  const styles = useAppStyles(createStyles);
  const insets = useSafeAreaInsets();
  const [search, setSearch] = useState('');
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<Filter>('all');
  const [filterOpen, setFilterOpen] = useState(false);
  const { pages, loading, moreLoading, error, loadMore, refresh } = useSubscriptions(query);
  useEffect(() => { const timer = setTimeout(() => setQuery(search.trim()), 300); return () => clearTimeout(timer); }, [search]);
  const groups = Object.entries(pages).filter(([status]) => filter === 'all' || filter === status);
  const records = groups.flatMap(([, page]) => page!.data).sort((a, b) => b.id - a.id);
  const hasMore = groups.some(([, page]) => page!.current_page < page!.last_page);
  const count = (value: Filter) => value === 'all' ? Object.values(pages).reduce((sum, page) => sum + (page?.total || 0), 0) : pages[value]?.total || 0;

  return <View style={styles.screen}>
    <StatusBar style={theme.status} />
    <View style={[styles.header, { paddingTop: insets.top + 20, paddingLeft: insets.left + 24, paddingRight: insets.right + 18 }]}>
      <Text accessibilityRole="header" style={styles.title}>Subscriptions</Text>
      <Pressable accessibilityRole="button" accessibilityLabel="Filter subscriptions" onPress={() => setFilterOpen(true)} style={styles.iconButton}><SymbolView name={icon('line.3.horizontal.decrease', 'filter_alt')} size={29} tintColor={theme.onMain} /></Pressable>
    </View>
    <View style={[styles.body, { paddingLeft: insets.left + 20, paddingRight: insets.right + 20 }]}>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.filterScroll} contentContainerStyle={styles.filters}>
        {filters.map(({ label, value }) => <Pressable key={value} accessibilityRole="button" accessibilityState={{ selected: value === filter }} onPress={() => setFilter(value)} style={[styles.chip, value === filter && styles.selectedChip]}><Text style={[styles.chipText, value === filter && styles.selectedText]}>{label} ({loading ? '…' : count(value)})</Text></Pressable>)}
      </ScrollView>
      <View style={styles.search}>
        <SymbolView name={icon('magnifyingglass', 'search')} size={23} tintColor="#788891" />
        <TextInput accessibilityLabel="Search subscriptions" placeholder="Search subscriptions..." placeholderTextColor="#788891" value={search} onChangeText={setSearch} maxLength={255} autoCorrect={false} returnKeyType="search" style={styles.searchInput} />
        {!!search && <Pressable accessibilityRole="button" accessibilityLabel="Clear search" onPress={() => setSearch('')} hitSlop={8}><SymbolView name={icon('xmark.circle.fill', 'cancel')} size={20} tintColor="#788891" /></Pressable>}
      </View>
      {error ? <View accessibilityRole="alert" style={styles.notice}><Text style={styles.error}>{error}</Text><Pressable accessibilityRole="button" onPress={records.length ? () => loadMore(filter) : refresh} style={styles.retry}><Text style={[styles.link, theme.buttonLabel]}>Try again</Text></Pressable></View> : null}
      <FlatList data={records} keyExtractor={(record) => String(record.id)} contentContainerStyle={styles.list} keyboardShouldPersistTaps="handled" refreshing={loading} onRefresh={refresh}
        ListEmptyComponent={<View style={styles.empty}>{loading ? <ActivityIndicator color={theme.main} /> : <Text style={styles.muted}>{error ? 'Subscriptions unavailable.' : 'No subscriptions found.'}</Text>}</View>}
        renderItem={({ item }) => {
          const theme = themes[item.id % themes.length];
          const label = subscriptionLabel(item);
          return <Pressable accessibilityRole="button" accessibilityLabel={`View ${item.name}, ${label}`} onPress={() => router.push({ pathname: '/subscription-details', params: { id: String(item.id) } })} style={({ pressed }) => [styles.row, pressed && styles.pressed]}>
            <View style={[styles.planIcon, { backgroundColor: theme.backgroundColor }]}><SymbolView name={theme.symbol} size={31} tintColor={theme.color} /></View>
            <View style={styles.rowCopy}>
              <View style={styles.rowHeading}><Text style={styles.planName}>{item.name}</Text><View style={[styles.badge, item.status === 'active' ? styles.activeBadge : item.status === 'pending' ? styles.pendingBadge : styles.inactiveBadge]}><Text style={[styles.badgeText, item.status === 'active' && styles.activeText]}>{label}</Text></View></View>
              <Text style={styles.business}>{item.business_name || '—'}</Text>
              <Text style={styles.price}>{subscriptionPrice(item)}</Text>
              {item.expires_at && <Text style={styles.date}>{label === 'Expired' ? 'Ended' : 'Expires'}: {subscriptionDate(item.expires_at)}</Text>}
            </View>
            <SymbolView name={icon('chevron.right', 'chevron_right')} size={23} tintColor="#46555e" />
          </Pressable>;
        }}
        ListFooterComponent={hasMore ? <Pressable accessibilityRole="button" disabled={moreLoading || loading} onPress={() => loadMore(filter)} style={styles.loadMore}>{moreLoading ? <ActivityIndicator color={theme.main} /> : <Text style={[styles.link, theme.buttonLabel]}>Load more subscriptions</Text>}</Pressable> : undefined} />
    </View>
    <View style={[styles.navigation, { paddingBottom: insets.bottom + 9, paddingLeft: insets.left, paddingRight: insets.right }]}>
      {[
        { label: 'Home', symbol: icon('house', 'home'), action: () => router.replace('/dashboard') },
        { label: 'Subscriptions', symbol: icon('calendar', 'event'), action: () => {} },
        { label: 'Customers', symbol: icon('person', 'person_outline'), action: () => router.replace('/customers') },
        { label: 'More', symbol: icon('line.3.horizontal', 'menu'), action: () => router.replace('/more') },
      ].filter(tab => tab.label !== 'Customers' || (!!user && user.role !== 'user')).map((tab) => <Pressable key={tab.label} accessibilityRole="button" accessibilityState={{ selected: tab.label === 'Subscriptions' }} onPress={tab.action} style={styles.tab}><SymbolView name={tab.symbol} size={25} tintColor={tab.label === 'Subscriptions' ? theme.main : '#5d6872'} /><Text style={[styles.tabLabel, tab.label === 'Subscriptions' && styles.link]}>{tab.label}</Text></Pressable>)}
    </View>
    <Modal visible={filterOpen} transparent animationType="fade" onRequestClose={() => setFilterOpen(false)}><View style={styles.scrim}><View accessibilityViewIsModal style={styles.dialog}><Text accessibilityRole="header" style={styles.dialogTitle}>Filter subscriptions</Text>{filters.map((option) => <Pressable key={option.value} accessibilityRole="button" accessibilityState={{ selected: filter === option.value }} onPress={() => { setFilter(option.value); setFilterOpen(false); }} style={styles.filterOption}><Text style={[styles.optionText, filter === option.value && styles.link, theme.buttonLabel]}>{option.label} ({count(option.value)})</Text>{filter === option.value && <Text style={styles.link}>✓</Text>}</Pressable>)}<Pressable accessibilityRole="button" onPress={() => setFilterOpen(false)} style={styles.close}><Text style={styles.selectedText}>Close</Text></Pressable></View></View></Modal>

  </View>;
}

const createStyles = (theme: AppColors) => StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#fff' },
  header: { backgroundColor: theme.main, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingBottom: 32 },
  title: { color: theme.onMain, fontSize: 25, fontWeight: '600' },
  iconButton: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  body: { flex: 1, backgroundColor: '#fff', marginTop: -14, borderTopLeftRadius: 40, borderTopRightRadius: 8, paddingTop: 25 },
  filterScroll: { flexGrow: 0, flexShrink: 0, marginBottom: 20 },
  filters: { flexDirection: 'row', gap: 8, flexGrow: 1 },
  chip: { flexGrow: 1, minHeight: 43, paddingHorizontal: 14, paddingVertical: 11, borderRadius: 24, backgroundColor: '#f0f3f5', alignItems: 'center', justifyContent: 'center' },
  selectedChip: { backgroundColor: theme.accent ?? '#00ad9f', boxShadow: '0px 2px 5px #009fa52a' },
  chipText: { fontSize: 14, color: theme.buttonText ?? '#28353d', textAlign: 'center' },
  selectedText: { color: theme.buttonText ?? theme.onMain, fontWeight: '600', fontSize: 15 },
  search: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 15, backgroundColor: '#f0f5fa', borderRadius: 24, minHeight: 49, marginBottom: 14 },
  searchInput: { flex: 1, minWidth: 0, fontSize: 16, color: '#26343e', paddingVertical: 12 },
  list: { flexGrow: 1, paddingBottom: 12 },
  row: { flexDirection: 'row', gap: 13, alignItems: 'center', paddingVertical: 24, minHeight: 133, borderTopWidth: 1, borderTopColor: '#e6edef' },
  planIcon: { width: 57, height: 57, borderRadius: 29, alignItems: 'center', justifyContent: 'center', alignSelf: 'flex-start', marginTop: 5 },
  rowCopy: { flex: 1, gap: 4 },
  rowHeading: { flexDirection: 'row', alignItems: 'flex-start', flexWrap: 'wrap', gap: 7 },
  planName: { flexGrow: 1, flexShrink: 1, color: '#14222c', fontSize: 18, fontWeight: '600' },
  badge: { paddingHorizontal: 10, paddingVertical: 5, borderRadius: 18 },
  activeBadge: { backgroundColor: '#e0f8e5' }, inactiveBadge: { backgroundColor: '#edf0f3' }, pendingBadge: { backgroundColor: '#fff1cf' },
  badgeText: { fontSize: 12, color: '#44525c' }, activeText: { color: '#23703e' },
  business: { color: '#34444e', fontSize: 15 }, price: { color: '#14222c', fontWeight: '500', fontSize: 16 }, date: { color: '#77848d', fontSize: 13, marginTop: 2 },
  pressed: { opacity: 0.55 }, empty: { paddingVertical: 45, alignItems: 'center' },
  muted: { color: '#72818b', fontSize: 14 }, notice: { padding: 12, gap: 6 }, error: { color: '#b63b35', fontSize: 14 },
  retry: { paddingVertical: 10 }, link: { color: '#008e91', fontWeight: '600' }, loadMore: { padding: 18, alignItems: 'center', minHeight: 54 },
  navigation: { flexDirection: 'row', borderTopWidth: 1, borderTopColor: '#e7edef', paddingTop: 12, backgroundColor: '#fff' },
  tab: { flex: 1, alignItems: 'center', justifyContent: 'center', minHeight: 48, gap: 5 }, tabLabel: { fontSize: 11, color: '#5d6872' },
  scrim: { flex: 1, backgroundColor: '#14222c66', alignItems: 'center', justifyContent: 'center', padding: 24 },
  dialog: { width: '100%', maxWidth: 440, maxHeight: '85%', backgroundColor: '#fff', borderRadius: 22, padding: 24, gap: 18 },
  dialogTitle: { fontSize: 22, color: '#14222c', fontWeight: '600', marginBottom: 16 },
  filterOption: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 14, borderBottomWidth: 1, borderBottomColor: '#eef2f4' }, optionText: { color: '#34444e', fontSize: 16 },
  close: { alignItems: 'center', backgroundColor: theme.main, borderRadius: 12, padding: 14 },
});
