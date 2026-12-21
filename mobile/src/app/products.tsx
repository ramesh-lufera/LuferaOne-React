import { BottomTabs, isAdminRole } from '@/components/bottom-tabs';
import { useCurrentUser } from '@/hooks/use-current-user';
import { type AppColors, useAppColors } from '@/hooks/use-app-colors';
import { router } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { SymbolView } from 'expo-symbols';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, FlatList, Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { cartRequest, type CartItem } from '../../services/cart';

const filters = ['All', 'Packages', 'Products'] as const;
type Group = Exclude<typeof filters[number], 'All'>;
type Term = { value: number; unit: string; price: string | number };
type Product = { id: number; name: string; price: Term['price']; duration_value: number; duration_unit: string };
type Package = { id: number; name: string; durations: Term[] };
type Entry = (Product | Package) & { category_name: string; page_slug: string };
type Row = { group: Group; item: Entry; category?: string };

async function list(path: string, signal: AbortSignal) {
  const entries: Entry[] = [];
  for (let page = 1; !signal.aborted; page++) {
    const result = await cartRequest<{ data: Entry[]; last_page: number }>(
      '/' + path + '?per_page=50&page=' + page, signal);
    entries.push(...result.data);
    if (page >= result.last_page || !result.data.length) break;
  }
  return entries;
}

export default function ProductsScreen() {
  const { user } = useCurrentUser();
  const isAdmin = isAdminRole(user?.role);
  const theme = useAppColors();
  const insets = useSafeAreaInsets();
  const { top, bottom, left, right } = insets;
  const { width, height } = useWindowDimensions();
  const unit = Math.max(1.5, Math.min(2, (width - left - right) / 212, (height - top - bottom) / 482));
  const s = styles(unit, theme);
  const [filter, setFilter] = useState<typeof filters[number]>('All');
  const [rows, setRows] = useState<Row[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [revision, setRevision] = useState(0);
  const refresh = () => setRevision(value => value + 1);

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    async function load() {
      setLoading(true);
      setError('');
      const results = await Promise.allSettled([list('packages', signal), list('products', signal)]);
      if (signal.aborted) return;
      const entries = results.flatMap(result => result.status === 'fulfilled' ? result.value : []);
      const base: Row[] = entries.map(item => ({
        item, category: item.category_name, group: 'durations' in item ? 'Packages' : 'Products',
      }));
      setRows(base);
      const failures = results.flatMap((result, i) => result.status === 'rejected' ? [filters[i + 1]] : []);
      if (failures.length) setError('Could not load all items in ' + failures.join(', ') + '.');
      setLoading(false);
    }
    void load();
    return () => controller.abort();
  }, [revision]);

  const request = useRef<AbortController | null>(null);
  const [buying, setBuying] = useState<{ item: Entry; selected: number } | null>(null);
  useEffect(() => () => request.current?.abort(), []);

  async function buy(item: Entry, selected: number) {
    if (request.current) return;
    const controller = new AbortController();
    const { signal } = controller;
    request.current = controller;
    setBuying({ item, selected });
    try {
      const kind = 'durations' in item ? 'packages' : 'products';
      const filename = item.page_slug;
      const { items } = await cartRequest<{ items: CartItem[] }>('/checkout/cart', signal);
      if (signal.aborted) return;
      const existing = items.find(entry => entry.kind === kind && entry.filename === filename);
      if (existing) existing.selected = selected;
      else items.push({ kind, filename, selected, addonIds: [] });
      await cartRequest('/checkout/draft', signal, { items });
      if (!signal.aborted) router.push({ pathname: '/cart', params: { source: 'products' } });
    } catch (error) {
      if (!signal.aborted) Alert.alert('Unable to open cart', error instanceof Error ? error.message : 'Please try again.');
    } finally {
      request.current = null;
      if (!signal.aborted) setBuying(null);
    }
  }

  function card({ group, item, category }: Row) {
    const terms = 'durations' in item ? item.durations :
      [{ value: item.duration_value, unit: item.duration_unit, price: item.price }];
    return (
      <View style={s.card}>
        <View style={s.icon}>
          <SymbolView name={group === 'Packages' ? { ios: 'shippingbox', android: 'inventory_2', web: 'inventory_2' }
            : { ios: 'bag', android: 'shopping_bag', web: 'shopping_bag' }}
            size={19 * unit} tintColor={theme.focusIcon ?? '#007376'} />
        </View>
        <View style={s.details}>
          <Text style={s.name}>{item.name}</Text>
          {category && <Text style={s.info}>{category}</Text>}
          {terms.map((term, index) => (
            <View key={index} style={s.term}>
              <Text style={[s.info, { flex: 1 }]}>
                ₹{Number(term.price).toLocaleString('en-IN', { maximumFractionDigits: 2 })} / {term.value} {term.unit}
              </Text>
              <Pressable accessibilityRole="button" disabled={buying !== null}
                accessibilityLabel={`Buy ${item.name} for ${term.value} ${term.unit}`}
                onPress={() => void buy(item, index)} style={s.buy}>
                {buying?.item === item && buying.selected === index
                  ? <ActivityIndicator color={theme.onMain} />
                  : <Text style={[s.label, s.selectedText, theme.buttonLabel]}>Buy</Text>}
              </Pressable>
            </View>
          ))}
        </View>
      </View>
    );
  }

  const visible = rows.filter(row => filter === 'All' || row.group === filter);
  return (
    <View style={s.page}>
      <StatusBar style={theme.status} />
      <View style={[s.header, { paddingTop: insets.top + 12, paddingLeft: insets.left + 18, paddingRight: insets.right + 18 }]}>
        <Pressable accessibilityRole="button" accessibilityLabel="Go back" style={s.headerButton}
          onPress={() => router.canGoBack() ? router.back() : router.replace('/more')}>
          <SymbolView name={{ ios: 'arrow.left', android: 'arrow_back', web: 'arrow_back' }} size={26} tintColor={theme.onMain} />
        </Pressable>
        <Text accessibilityRole="header" style={s.title}>Products &amp; Plans</Text>
        <Pressable accessibilityRole="button" accessibilityLabel="Open my profile" style={s.headerButton} onPress={() => router.push('/profile')}>
          <SymbolView name={{ ios: 'person.crop.circle', android: 'account_circle', web: 'account_circle' }} size={28} tintColor={theme.onMain} />
        </Pressable>
      </View>
      <View style={[s.sheet, { paddingLeft: left, paddingRight: right }]}>
        <View style={s.filters}>
          {filters.map(label => (
            <Pressable key={label} accessibilityRole="tab" accessibilityState={{ selected: label === filter }}
              onPress={() => setFilter(label)} style={[s.pill, filter === label && s.selected]}>
              <Text style={[s.label, filter === label && s.selectedText]}>{label}</Text>
            </Pressable>
          ))}
        </View>
        <FlatList
          data={visible}
          keyExtractor={row => row.group + row.item.id}
          contentContainerStyle={[s.content, { paddingBottom: (user ? 0 : bottom) + 20 }]}
          onRefresh={refresh}
          refreshing={loading && rows.length > 0}
          renderItem={({ item, index }) => (
            <View>
              {filter === 'All' && item.group !== visible[index - 1]?.group &&
                <Text style={s.heading}>{item.group}</Text>}
              {card(item)}
            </View>
          )}
          ListEmptyComponent={!loading && !error ? <Text style={s.info}>No items available.</Text> : undefined}
          ListFooterComponent={loading && !rows.length ? <ActivityIndicator color={theme.main} /> :
            error ? <Pressable accessibilityRole="button" onPress={refresh}>
              <Text style={s.info}>{error} <Text style={theme.buttonLabel}>Tap to retry.</Text></Text>
            </Pressable> : undefined}
        />
      </View>
      {user && <BottomTabs role={user.role} active={isAdmin ? 'More' : 'Products'} nested={isAdmin} disabled={!!buying} />}
    </View>
  );
}

const styles = (u: number, theme: AppColors) => StyleSheet.create({
  page: { flex: 1, backgroundColor: '#f6fafb' },
  header: { backgroundColor: theme.main, flexDirection: 'row', alignItems: 'center', paddingBottom: 18, gap: 8 },
  headerButton: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  title: { flex: 1, color: theme.onMain, fontSize: 24, fontWeight: '600' },
  sheet: { flex: 1 },
  filters: { flexDirection: 'row', gap: 7*u, padding: 10*u, borderBottomWidth: 1, borderColor: '#edf2f7' },
  pill: { flexGrow: 1, minHeight: 25*u, backgroundColor: '#eaf0f7', borderRadius: 20*u, alignItems: 'center', justifyContent: 'center' },
  selected: { backgroundColor: theme.main },
  label: { fontSize: 9*u, fontWeight: '500', color: '#101629' },
  selectedText: { color: theme.onMain },
  content: { paddingHorizontal: 10*u, paddingVertical: 7*u, gap: 8*u },
  card: { flexDirection: 'row', alignItems: 'center', minHeight: 42*u, padding: 6*u, gap: 8*u,
    borderRadius: 9*u, backgroundColor: 'white', borderWidth: 1, borderColor: '#eaf2fa',
    boxShadow: '0 3px 10px rgba(45, 123, 173, 0.08)' },
  icon: { width: 36*u, height: 36*u, borderRadius: 18*u, alignItems: 'center', justifyContent: 'center', backgroundColor: theme.focus ?? '#e8f7f7' },
  details: { flex: 1, gap: 1*u },
  term: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 5 },
  buy: { minHeight: 44, minWidth: 68, alignItems: 'center', justifyContent: 'center', borderRadius: 12, backgroundColor: theme.main },
  name: { color: '#0c1023', fontWeight: '700', fontSize: 10.6*u },
  info: { color: '#192b43', fontSize: 9.3*u, lineHeight: 12*u },
  heading: { fontSize: 12*u, fontWeight: '700', color: '#101427', marginVertical: 5*u },
});
