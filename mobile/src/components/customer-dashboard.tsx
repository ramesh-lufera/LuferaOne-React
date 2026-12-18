import { fromByteArray } from 'base64-js';
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { SymbolView, type SymbolViewProps } from 'expo-symbols';
import { useEffect, useState } from 'react';
import { Alert, Linking, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useAppColors } from '@/hooks/use-app-colors';
import { apiRequest } from '../../services/api';
import { getInvoice, type Invoice } from '../../services/billing';
import { exportInvoices } from '../../services/invoiceExport';
import { subscriptionDate, subscriptionPrice, subscriptionRequest, type Subscription, type SubscriptionPage } from '../../services/subscriptions';

type Plan = Subscription & { item_key: string; invoice_id: number | null; can_manage: boolean };
type Branding = { images?: { logo_url?: string }; contact?: { email?: string; phone_number?: string; phone_country_code?: string } };
type Bill = { invoice: Invoice; code: string };
type Account = { name: string; modules: string[] };

async function personalPlans(signal: AbortSignal) {
  const groups = await Promise.all(['active', 'pending', 'inactive'].map(async status => {
    const plans: Plan[] = [];
    let page = 1;
    while (true) {
      const result = await subscriptionRequest<Omit<SubscriptionPage, 'data'> & { data: Plan[] }>(
        '?status=' + status + '&per_page=50&page=' + page, signal);
      if (result.data.some(plan => plan.can_manage !== false)) throw new Error('Unscoped subscriptions');
      plans.push(...result.data);
      if (++page > result.last_page) return plans;
    }
  }));
  return groups.flat();
}

function money(cents: number, code: string) {
  return new Intl.NumberFormat('en-IN', { style: 'currency', currency: code }).format(cents / 100);
}

const icon = (ios: string, android: string) => ({ ios, android, web: android } as SymbolViewProps['name']);
const crown = icon('crown.fill', 'workspace_premium');
const documentIcon = icon('doc.text.fill', 'description');
const downloadIcon = icon('arrow.down.to.line', 'download');
const tabs = [
  ['Home', icon('house.fill', 'home'), null],
  ['Subscriptions', icon('calendar', 'event'), '/subscriptions'],
  ['Invoices', documentIcon, '/billing'],
  ['Profile', icon('person', 'person'), '/profile'],
] as const;

export function CustomerDashboard({ user }: { user: Account }) {
  const theme = useAppColors();
  const insets = useSafeAreaInsets();
  const [branding, setBranding] = useState<Branding>({});
  const [plans, setPlans] = useState<Plan[]>();
  const [bills, setBills] = useState<Bill[]>();
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [retry, setRetry] = useState(0);
  const scoped = Array.isArray(user.modules) && !user.modules.some(key => key === '*' || key === 'subscriptions');

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    void apiRequest<Branding>('/auth/branding?include_contact=1', { signal })
      .then(data => { if (!signal.aborted) setBranding(data); }).catch(() => {});
    async function load() {
      if (!scoped) {
        setError('Personal totals are unavailable for this account.');
        return;
      }
      setError('');
      const rows = await personalPlans(signal);
      if (signal.aborted) return;
      setPlans(rows);
      const ids = new Map<number, string>();
      for (const plan of rows) if (plan.invoice_id) ids.set(plan.invoice_id, plan.currency);
      const entries = [...ids];
      const invoices: Bill[] = [];
      for (let i = 0; i < entries.length; i += 5) {
        if (signal.aborted) return;
        invoices.push(...await Promise.all(entries.slice(i, i + 5).map(async ([id, code]) =>
          ({ invoice: await getInvoice(id, signal), code }))));
      }
      invoices.sort((a, b) => b.invoice.issued_on.localeCompare(a.invoice.issued_on) || b.invoice.id - a.invoice.id);
      if (!signal.aborted) setBills(invoices);
    }
    void load().catch(() => { if (!signal.aborted) setError('Could not load account details. Tap to retry.'); });
    return () => controller.abort();
  }, [scoped, retry]);

  const active = plans?.filter(item => item.status === 'active')
    .sort((a, b) => Date.parse(a.expires_at!) - Date.parse(b.expires_at!));
  const plan = active?.[0];
  const latest = bills?.[0];
  const due = bills?.filter(({ invoice }) => invoice.balance_cents > 0 && invoice.due_on)
    .sort((a, b) => a.invoice.due_on.localeCompare(b.invoice.due_on))[0]?.invoice.due_on;
  const nextBilling = due ?? active?.find(item => item.auto_renewal)?.expires_at;
  const placeholder = error ? '—' : '…';
  const totals = new Map<string, number>();
  for (const { invoice, code } of bills ?? []) totals.set(code, (totals.get(code) ?? 0) + Number(invoice.paid_cents));
  const spent = [...totals].map(([code, cents]) => money(cents, code)).join(' · ');
  const initials = user.name.trim().split(/\s+/).slice(0, 2).map(word => word[0]).join('').toUpperCase();
  const link = theme.link ?? '#057c98';
  const details = (item: Plan) => router.push({ pathname: '/subscription-details', params: { id: String(item.id) } });
  const manage = () => active?.length === 1 && plan ? router.push({ pathname: '/manage-subscription', params: { id: String(plan.id) } }) : router.push('/subscriptions');
  const support = () => {
    const contact = branding.contact;
    const url = contact?.email ? 'mailto:' + contact.email : contact?.phone_number ?
      'tel:' + (contact.phone_country_code ?? '') + contact.phone_number : null;
    if (url) void Linking.openURL(url).catch(() => Alert.alert('Contact support', url.split(':')[1]));
    else Alert.alert('Contact support', 'No support contact is available.');
  };
  async function download() {
    if (!latest) return router.push('/billing');
    if (saving) return;
    setSaving(true);
    try {
      const code = latest.code;
      const symbol = new Intl.NumberFormat('en-IN', { style: 'currency', currency: code })
        .formatToParts(0).find(part => part.type === 'currency')?.value ?? code;
      const result = await exportInvoices([latest.invoice], { code, symbol });
      if (result.saved) Alert.alert('Invoice saved', result.filename);
    } catch {
      Alert.alert('Could not download invoice', 'Please try again.');
    } finally { setSaving(false); }
  }
  const stats = [
    ['Products', plans ? new Set(active?.map(item => item.item_key)).size : placeholder, icon('shippingbox.fill', 'inventory_2'), '#f2ecff', '#8646da'],
    ['Invoices', bills?.length ?? placeholder, documentIcon, '#e3faf4', '#00a771'],
    ['Total Spent', spent || (bills ? '0' : placeholder), icon('creditcard.fill', 'payments'), '#fff2e2', '#e88b19'],
    ['Next Billing', bills ? subscriptionDate(nextBilling ?? null) : placeholder, icon('calendar', 'event'), '#e7f5ff', '#098bd5'],
  ] as const;
  const actions = [
    ['Renew Plan', icon('arrow.clockwise', 'sync'), manage],
    ['Make Payment', icon('creditcard.fill', 'credit_card'), manage],
    ['Download Invoice', downloadIcon, download],
    ['Contact Support', icon('headphones', 'headset_mic'), support],
  ] as const;
  const heading = (title: string, path: '/subscriptions' | '/billing' | '/products') => (
    <View style={s.row}>
      <Text style={s.heading}>{title}</Text>
      <Pressable accessibilityRole="link" hitSlop={8} onPress={() => router.push(path)}>
        <Text style={[s.bold, { color: link }]}>{path === '/products' ? 'Browse Products' : 'View All'} →</Text>
      </Pressable>
    </View>
  );
  return (
    <View style={s.screen}>
      <StatusBar style={theme.status} />
      <View style={[s.header, { paddingTop: insets.top + 5, backgroundColor: theme.main }]}>
        <Pressable accessibilityLabel="Open menu" onPress={() => router.push('/more')} style={s.brand}>
          {branding.images?.logo_url ? <Image source={branding.images.logo_url} contentFit="contain" contentPosition="left"
            style={s.logo} onError={() => setBranding(current => ({ ...current, images: undefined }))} /> :
            <Text style={[s.title, { color: theme.onMain }]}>LuferaOne</Text>}
        </Pressable>
        <SymbolView name={icon('bell', 'notifications')} size={22} tintColor={theme.onMain} />
        <Pressable accessibilityLabel="Profile" style={[s.avatar, { backgroundColor: theme.focus ?? '#fff' }]} onPress={() => router.push('/profile')}>
          <Text style={[s.bold, { color: theme.focusIcon ?? link }]}>{initials}</Text>
        </Pressable>
        <Image source={require('@/assets/images/dashboard-wave.svg')} style={s.wave} contentFit="fill" />
      </View>
      <ScrollView contentContainerStyle={s.content}>
        <View style={s.copy}>
          <Text style={s.title}>Hello, {user.name} 👋</Text>
          <Text style={s.caption}>Manage your subscriptions easily</Text>
        </View>
        <Pressable accessibilityRole="button" onPress={() => active?.length === 1 ? details(active[0]) : router.push('/subscriptions')}
          style={[s.hero, { backgroundColor: theme.main }]}>
          <Image style={StyleSheet.absoluteFill} contentFit="fill" source={{ uri: 'data:image/svg+xml;base64,' + fromByteArray(new TextEncoder().encode(
            '<svg xmlns="http://www.w3.org/2000/svg" width="400" height="140" preserveAspectRatio="none"><linearGradient id="g" x2="1" y2=".3"><stop stop-color="#002e65" stop-opacity=".28"/><stop offset="1" stop-color="' + (theme.focus ?? '#21f3bc') + '" stop-opacity=".55"/></linearGradient><rect width="100%" height="100%" fill="url(#g)"/></svg>')) }} />
          <View style={s.crown}><SymbolView name={crown} size={40} tintColor="#ffcf32" /></View>
          <View style={s.copy}>
            <Text style={{ color: theme.onMain }}>Active Subscriptions</Text>
            <Text style={[s.title, { color: theme.onMain }]}>{active?.length === 1 ? plan?.name : active?.length ?? placeholder}</Text>
            {active?.length === 1 && plan && <Text style={{ color: theme.onMain }}>Valid till {subscriptionDate(plan.expires_at)}</Text>}
          </View>
          <Text style={[s.pill, { color: theme.onMain }]}>{active?.length === 1 ? 'Active' : 'View Details'} ›</Text>
        </Pressable>
        {!!error && <Pressable disabled={!scoped} onPress={() => setRetry(value => value + 1)}><Text style={s.caption}>{error}</Text></Pressable>}
        <View style={s.grid}>
          {stats.map(([label, value, name, bg, color]) => (
            <View key={label} style={[s.stat, { backgroundColor: theme.focus ?? bg }]}>
              <SymbolView name={name} size={25} tintColor={theme.focusIcon ?? color} />
              <Text style={[s.small, { color: theme.focusIcon ?? '#25354a' }]}>{label}</Text>
              <Text style={[s.value, { color: theme.focusIcon ?? '#14222c' }]}>{value}</Text>
            </View>
          ))}
        </View>
        {heading('Quick Actions', '/products')}
        <View style={s.row}>
          {actions.map(([label, name, run]) => (
            <Pressable key={label} accessibilityRole="button" style={[s.card, s.action]} onPress={run}>
              <SymbolView name={name} size={25} tintColor={theme.main} />
              <Text style={s.small}>{label}</Text>
            </Pressable>
          ))}
        </View>
        {heading('My Subscriptions', '/subscriptions')}
        {(active?.length ? active : plans)?.slice(0, 2).map(item => (
          <Pressable key={item.id} onPress={() => details(item)} style={[s.card, s.row]}>
            <SymbolView name={crown} size={30} tintColor="#edb224" />
            <View style={s.copy}>
              <Text style={s.bold}>{item.name}</Text>
              <Text style={s.caption}>{subscriptionPrice(item)}</Text>
              {item.expires_at && <Text style={s.caption}>Valid till {subscriptionDate(item.expires_at)}</Text>}
            </View>
            <Text style={s.status}>{item.status === 'active' ? 'Active' : item.status_label}</Text>
            <Text style={s.title}>›</Text>
          </Pressable>
        ))}
        {!plans?.length && <Text style={s.caption}>{plans ? 'No subscriptions yet.' : placeholder}</Text>}
        {heading('Recent Invoices', '/billing')}
        {latest ? <Pressable accessibilityRole="button" accessibilityLabel={'Download ' + latest.invoice.invoice_number}
          style={[s.card, s.row]} onPress={download} disabled={saving}>
          <SymbolView name={documentIcon} size={28} tintColor={theme.main} />
          <View style={s.copy}>
            <Text style={s.bold}>{latest.invoice.invoice_number}</Text>
            <Text style={s.caption}>{money(latest.invoice.total_cents, latest.code)} · {subscriptionDate(latest.invoice.issued_on)}</Text>
          </View>
          <SymbolView name={downloadIcon} size={24} tintColor={theme.main} />
        </Pressable> : <Text style={s.caption}>{bills ? 'No invoices yet.' : placeholder}</Text>}
      </ScrollView>
      <View style={[s.row, s.nav, { paddingBottom: insets.bottom + 6 }]}>
        {tabs.map(([label, name, path]) => (
          <Pressable accessibilityRole="tab" accessibilityState={{ selected: !path }} key={label} style={s.tab} onPress={() => path && router.push(path)}>
            <SymbolView name={name} size={22} tintColor={path ? '#647284' : theme.main} />
            <Text style={[s.small, { color: path ? '#52616c' : link }]} adjustsFontSizeToFit numberOfLines={1}>{label}</Text>
          </Pressable>
        ))}
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#f6fafb' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 9 },
  header: { flexDirection: 'row', alignItems: 'center', gap: 16, paddingHorizontal: 20, paddingBottom: 24 },
  brand: { flex: 1 },
  logo: { width: '100%', maxWidth: 165, height: 40 },
  avatar: { width: 35, height: 35, borderRadius: 18, justifyContent: 'center', alignItems: 'center' },
  wave: { position: 'absolute', bottom: 0, left: 0, right: 0, height: 26 },
  content: { paddingHorizontal: 18, paddingTop: 6, paddingBottom: 24, gap: 13 },
  copy: { flex: 1, gap: 4 },
  title: { color: '#111827', fontWeight: '800', fontSize: 22 },
  heading: { flex: 1, color: '#111827', fontWeight: '800', fontSize: 17 },
  caption: { color: '#425267', fontSize: 14 },
  bold: { fontSize: 14, fontWeight: '700', color: '#14222c' },
  hero: { borderRadius: 17, overflow: 'hidden', flexDirection: 'row', gap: 10, alignItems: 'center', minHeight: 116, padding: 14 },
  crown: { backgroundColor: '#ffffff30', borderRadius: 30, padding: 8 },
  pill: { backgroundColor: '#ffffff40', borderRadius: 15, fontSize: 12, padding: 6, fontWeight: '600' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', columnGap: '3%', rowGap: 10 },
  stat: { width: '48.5%', borderRadius: 15, padding: 10, alignItems: 'center', gap: 3 },
  small: { fontSize: 12, fontWeight: '500', textAlign: 'center', color: '#14222c' },
  value: { fontSize: 17, fontWeight: '700', textAlign: 'center' },
  card: { backgroundColor: '#fff', borderRadius: 14, padding: 13, boxShadow: '0px 2px 8px #15384512' },
  action: { flex: 1, paddingHorizontal: 3, alignItems: 'center', alignSelf: 'stretch', gap: 6 },
  status: { backgroundColor: '#d3f8df', color: '#146331', padding: 6, borderRadius: 16, fontSize: 12 },
  nav: { paddingTop: 10, backgroundColor: '#fff', borderTopWidth: 1, borderTopColor: '#e6eef1' },
  tab: { flex: 1, alignItems: 'center', gap: 4, minHeight: 44 },
});
