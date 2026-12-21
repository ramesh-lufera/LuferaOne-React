import { MorePageLayout } from '@/components/more-page-layout';
import { type AppColors, useAppStyles, useAppColors } from '@/hooks/use-app-colors';
import { router } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { SymbolView } from 'expo-symbols';
import { useEffect, useRef, useState } from 'react';
import { FlatList, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ApiError } from '../../services/api';
import { cartRequest, customerDrafts, type Billing, type CartItem } from '../../services/cart';
import { newPaymentReference } from '../../services/subscriptionPayments';

type Customer = Partial<Billing> & { id: number; name: string; email: string; user_code?: string; pincode?: string };
type Product = { category_id: number; name: string; page_slug: string };
type Category = { id: number; name: string; type: 'package' | 'product' };
type Catalog = {
  categories: Category[];
  products: Product[];
  packages: (Product & { durations: { value: number; unit: string }[] })[];
};
type Option = { label: string; key: string; select: () => void };
const message = (e: unknown) => e instanceof ApiError ? Object.values(e.errors ?? {}).flat()[0] || e.message
  : e instanceof Error ? e.message : 'Unable to complete request.';

export default function BuyForCustomer() {
  const theme = useAppColors();
  const styles = useAppStyles(createStyles);
  const insets = useSafeAreaInsets();
  const [draftId] = useState(newPaymentReference);
  const [users, setUsers] = useState<Customer[]>([]);
  const [catalog, setCatalog] = useState<Catalog>();
  const [retry, setRetry] = useState(0);
  const [loadError, setLoadError] = useState('');
  const [customer, setCustomer] = useState<Customer>();
  const [creating, setCreating] = useState(false);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [business, setBusiness] = useState('');
  const [phone, setPhone] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [category, setCategory] = useState<Category>();
  const [choice, setChoice] = useState<{ label: string; item: CartItem }>();
  const [picker, setPicker] = useState<{ title: string; options: Option[] }>();
  const [query, setQuery] = useState('');
  const request = useRef<AbortController | null>(null);

  useEffect(() => () => {
    request.current?.abort();
    customerDrafts.delete(draftId);
  }, [draftId]);

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    async function load() {
      const results: Customer[] = [];
      for (let page = 1; !signal.aborted; page++) {
        const result = await cartRequest<{ data: Customer[]; last_page: number }>(`/users?per_page=50&page=${page}`, signal);
        results.push(...result.data);
        if (page >= result.last_page || !result.data.length) break;
      }
      return results;
    }
    Promise.all([load(), cartRequest<Catalog>('/settings/marketplace/purchase-catalog', signal)])
      .then(([people, data]) => {
        if (!signal.aborted) { setUsers(people); setCatalog(data); }
      }).catch(e => {
        if (!signal.aborted) {
          setLoadError(e instanceof ApiError && e.status === 403 ? 'This purchase requires access to Users and the purchase catalog.' : message(e));
          controller.abort();
        }
      });
    return () => controller.abort();
  }, [retry]);

  async function resolveCustomer(id?: number) {
    if (request.current) return;
    setNotice('');
    setError('');
    if (!id) {
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) return setError('Enter a valid customer email address.');
      if ([...password].length < 12 || !/\p{Lu}/u.test(password) || !/\p{Ll}/u.test(password) ||
          !/\p{N}/u.test(password) || !/[^\p{L}\p{N}\s]/u.test(password)) {
        return setError('Use 12–128 characters with uppercase and lowercase letters, a number and a symbol.');
      }
    }
    const controller = new AbortController();
    request.current = controller;
    setCustomer(undefined);
    setBusy(true);
    try {
      const { user, email_sent } = await cartRequest<{ user: Customer; email_sent?: boolean }>(
        id ? `/users/${id}` : '/users/customer', controller.signal,
        id ? undefined : { email: email.trim(), password, business_name: business.trim(), phone: phone.trim() }
      );
      if (controller.signal.aborted) return;
      setCustomer(user);
      if (id) {
        setBusiness(user.business_name ?? '');
        setPhone(user.phone ?? '');
      } else {
        setUsers(current => [user, ...current.filter(entry => entry.id !== user.id)]);
        setCreating(false);
        setEmail('');
        setPassword('');
        if (email_sent) setNotice(`Customer created · ${user.user_code || user.email}`);
        else setError('Customer created, but the welcome email could not be sent.');
      }
    } catch (e) {
      if (!controller.signal.aborted) setError(message(e));
    } finally {
      request.current = null;
      if (!controller.signal.aborted) setBusy(false);
    }
  }

  function checkout() {
    if (!customer || !choice || busy) return;
    const { id, name, email, address, city, state, country, pincode } = customer;
    customerDrafts.set(draftId, {
      customerId: id, item: choice.item,
      billing: { name, email, business_name: business.trim(), phone: phone.trim(), address: address ?? '',
        city: city ?? '', state: state ?? '', country: country ?? '', postal_code: pincode ?? '' },
    });
    router.push({ pathname: '/cart', params: { purchase: draftId } });
  }

  function items(): Option[] {
    if (!catalog || !category) return [];
    const packages = category.type === 'package';
    return (packages ? catalog.packages : catalog.products)
      .filter(entry => String(entry.category_id) === String(category.id))
      .flatMap(entry => {
        const terms = packages ? ((entry as Catalog['packages'][number]).durations ?? []) : [null];
        return terms.map((term, selected) => {
          const label = term ? `${entry.name} · ${term.value} ${term.unit}` : entry.name;
          return { key: entry.page_slug + ':' + selected, label, select: () => setChoice({ label,
            item: { kind: packages ? 'packages' : 'products', filename: entry.page_slug, selected, addonIds: [] } }) };
        });
      });
  }

  function select(title: string, value: string | undefined, options: () => Option[]) {
    return <View style={styles.field}>
      <Text style={styles.label}>{title}</Text>
      <Pressable accessibilityRole="button" disabled={busy} style={[styles.input, styles.row]}
        onPress={() => { setQuery(''); setPicker({ title, options: options() }); }}>
        <Text style={[value ? styles.name : styles.muted, styles.copy, theme.buttonLabel]}>{value || 'Select ' + title.toLowerCase()}</Text>
        <SymbolView name={{ ios: 'chevron.down', android: 'expand_more', web: 'expand_more' }} size={20} tintColor={theme.main} />
      </Pressable>
    </View>;
  }
  function field(label: string, value: string, change: (v: string) => void, max: number) {
    return <View style={styles.field}><Text style={styles.label}>{label}</Text>
      <TextInput accessibilityLabel={label} style={styles.input} editable={!busy} value={value} onChangeText={change}
        autoCapitalize="none" autoCorrect={false} maxLength={max} secureTextEntry={label === 'Password'}
        keyboardType={label === 'Email' ? 'email-address' : label === 'Phone' ? 'phone-pad' : 'default'} />
    </View>;
  }
  function button(label: string, action: () => void, disabled = false) {
    return <Pressable accessibilityRole="button" disabled={disabled} onPress={action} style={[styles.primary, disabled && styles.disabled]}>
      <Text style={styles.white}>{label}</Text>
    </Pressable>;
  }

  return <MorePageLayout disabled={busy}>
    <KeyboardAvoidingView style={styles.screen} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
    <StatusBar style={theme.status} />
    <View style={[styles.header, { paddingTop: insets.top + 14 }]}>
      <Pressable accessibilityRole="button" accessibilityLabel="Go back" disabled={busy} style={styles.back}
        onPress={() => router.canGoBack() ? router.back() : router.replace('/more')}>
        <SymbolView name={{ ios: 'arrow.left', android: 'arrow_back', web: 'arrow_back' }} size={26} tintColor={theme.onMain} />
      </Pressable>
      <Text accessibilityRole="header" style={styles.title}>Buy For Customer</Text>
    </View>
    <ScrollView keyboardShouldPersistTaps="handled" style={styles.scroll} contentContainerStyle={[styles.content,
      { paddingLeft: insets.left + 20, paddingRight: insets.right + 20, paddingBottom: insets.bottom + 24 }]}>
      {loadError ? <><Text accessibilityRole="alert" style={styles.error}>{loadError}</Text>
        {button('Try again', () => { setLoadError(''); setRetry(n => n + 1); })}</> :
      !catalog ? <Text style={styles.muted}>Loading customers and catalog…</Text> : <>
        <Text style={styles.heading}>Customer Selection</Text>
        <View style={styles.card}>
          <View style={styles.row}>{['Existing user', 'New user'].map((label, i) =>
            <Pressable key={label} accessibilityRole="button" accessibilityState={{ selected: creating === !!i }}
              disabled={busy || creating === !!i} style={[styles.copy, styles.tab, creating === !!i && styles.active]}
              onPress={() => {
                setCreating(!!i); setCustomer(undefined); setPassword(''); setBusiness(''); setPhone(''); setError(''); setNotice('');
              }}><Text style={[creating === !!i ? styles.white : styles.name, theme.buttonLabel]}>{label}</Text></Pressable>)}</View>
          {creating ? <>{field('Email', email, setEmail, 254)}{field('Password', password, setPassword, 128)}</> :
            select('Customer', customer && `${customer.name}\n${customer.email}`, () => users.map(user => ({
              key: String(user.id), label: `${user.name}\n${user.email}`, select: () => resolveCustomer(user.id),
            })))}
          {(creating || customer) && <>{field('Business name', business, setBusiness, 150)}{field('Phone', phone, setPhone, 30)}</>}
          {error && <Text accessibilityRole="alert" style={styles.error}>{error}</Text>}
          {notice && <Text style={styles.success}>{notice}</Text>}
          {creating ? <Pressable accessibilityRole="button" disabled={busy} onPress={() => resolveCustomer()}
            style={[styles.primary, busy && styles.disabled]}>
            <Text style={styles.white}>{busy ? 'Creating...' : 'Create User'}</Text>
          </Pressable> :
            busy && <Text style={styles.muted}>Loading customer details…</Text>}
        </View>
        <Text style={styles.heading}>Product Selection</Text>
        <View style={styles.card}>
          {select('Category', category?.name, () => catalog.categories.map(entry => ({
            key: String(entry.id), label: entry.name, select: () => { setCategory(entry); setChoice(undefined); },
          })))}
          {category && select(category.type === 'package' ? 'Package and duration' : 'Product', choice?.label, items)}
        </View>
        <Text style={styles.muted}>Review pricing and billing details in the cart before submitting the order.</Text>
        {button('Go to Cart →', checkout, !customer || !choice || busy)}
      </>}
    </ScrollView>
    <Modal visible={!!picker} animationType="slide" onRequestClose={() => setPicker(undefined)}>
      <View style={[styles.screen, styles.content, { paddingTop: insets.top + 20, paddingBottom: insets.bottom + 16, paddingHorizontal: 20 }]}>
        <View style={styles.row}><Text style={[styles.heading, styles.copy]}>{picker?.title}</Text>
          <Pressable accessibilityRole="button" hitSlop={10} onPress={() => setPicker(undefined)}><Text style={[styles.name, theme.buttonLabel]}>Cancel</Text></Pressable>
        </View>
        <TextInput accessibilityLabel="Search" placeholder="Search" placeholderTextColor="#72818b" style={styles.input} value={query} onChangeText={setQuery} />
        <FlatList keyboardShouldPersistTaps="handled" data={picker?.options.filter(o => o.label.toLowerCase().includes(query.trim().toLowerCase()))}
          ListEmptyComponent={<Text style={styles.muted}>No options found</Text>}
          renderItem={({ item }) => <Pressable accessibilityRole="button" style={styles.option}
            onPress={() => { setPicker(undefined); item.select(); }}><Text style={[styles.name, theme.buttonLabel]}>{item.label}</Text></Pressable>} />
      </View>
    </Modal>
    </KeyboardAvoidingView>
  </MorePageLayout>;
}

const createStyles = (theme: AppColors) => StyleSheet.create({
  tab: { alignItems: 'center', justifyContent: 'center', minHeight: 46, borderRadius: 14, backgroundColor: '#fff' },
  active: { backgroundColor: theme.main },
  option: { paddingVertical: 16, borderBottomWidth: 1, borderColor: '#e5ecef' },
  screen: { flex: 1, backgroundColor: '#fff' }, header: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 14, paddingBottom: 32, backgroundColor: theme.main }, back: { width: 44, height: 44, justifyContent: 'center', alignItems: 'center' }, title: { color: theme.onMain, fontSize: 24, fontWeight: '600' },
  scroll: { flex: 1, marginTop: -16, borderTopLeftRadius: 35, borderTopRightRadius: 35, backgroundColor: '#fff' }, content: { paddingTop: 28, gap: 18 }, section: { gap: 20 }, heading: { fontSize: 21, fontWeight: '600', color: '#14222c' },
  card: { padding: 18, borderRadius: 20, backgroundColor: '#f1f6fa', gap: 17 }, row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 }, copy: { flex: 1, minWidth: 0 }, name: { fontSize: 16, color: '#263b45' }, muted: { fontSize: 14, lineHeight: 22, color: '#72818b' }, total: { fontSize: 18, fontWeight: '700', color: '#14222c' },
  field: { gap: 7 }, label: { fontSize: 15, color: '#40545d' }, input: { backgroundColor: '#fff', minHeight: 48, borderWidth: 1, borderColor: '#d9e3e8', padding: 12, borderRadius: 12, color: '#14222c', fontSize: 16 }, apply: { minHeight: 48, padding: 12, justifyContent: 'center' }, link: { color: theme.buttonText ?? theme.main, fontSize: 16, fontWeight: '600' },
  method: { flexDirection: 'row', justifyContent: 'space-between', borderWidth: 1, borderColor: '#e5ecef', borderRadius: 14, minHeight: 52, padding: 15 }, selected: { borderColor: theme.main, backgroundColor: theme.focus ?? '#effaf8' }, primary: { padding: 15, minHeight: 52, backgroundColor: theme.main, borderRadius: 20, alignItems: 'center', justifyContent: 'center' }, white: { color: theme.buttonText ?? theme.onMain, fontSize: 17, fontWeight: '600' }, disabled: { opacity: 0.5 }, error: { color: '#b63b35', fontSize: 15 }, success: { color: '#23703e', fontSize: 16, lineHeight: 25 },
});
