import { CustomerDashboard } from '@/components/customer-dashboard';
import { fromByteArray } from 'base64-js';
import { type AppColors, readable, useAppStyles, useAppColors } from '@/hooks/use-app-colors';
import { Image } from 'expo-image';
import { Link, router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { StatusBar } from 'expo-status-bar';
import { SymbolView, type SymbolViewProps } from 'expo-symbols';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { getAuthToken } from '../../../services/authStorage';
import { ApiError, apiRequest } from '../../../services/api';
import { billingMoney, billingRequest, type BillingPage, type Currency, type Payment } from '../../../services/billing';
import { subscriptionDate, subscriptionRequest, type SubscriptionPage } from '../../../services/subscriptions';

const background = '#f6fafb';
const headerWave = require('@/assets/images/dashboard-wave.svg');

type IconName = SymbolViewProps['name'];
type Metric = 'products' | 'customers' | 'subscriptions' | 'revenue' | 'pending' | 'inactive';
const metrics: { label: string; key: Metric; icon: IconName; hue: string; surface: string; badge: string }[] = [
  { label: 'Total Products', key: 'products', icon: { ios: 'cart.fill', android: 'shopping_cart', web: 'shopping_cart' }, hue: '#137cb5', surface: '#f1f8fc', badge: '#e4f4fb' },
  { label: 'Total Customers', key: 'customers', icon: { ios: 'person.2.fill', android: 'group', web: 'group' }, hue: '#00988d', surface: '#eefbfa', badge: '#ddf7f2' },
  { label: 'Active Subscriptions', key: 'subscriptions', icon: { ios: 'arrow.trianglehead.clockwise.rotate.90', android: 'sync', web: 'sync' }, hue: '#973bd0', surface: '#faf5fc', badge: '#f3e5fb' },
  { label: 'Revenue (MTD)', key: 'revenue', icon: { ios: 'indianrupeesign.square.fill', android: 'currency_rupee', web: 'currency_rupee' }, hue: '#e78012', surface: '#fcf8f0', badge: '#fff0d8' },
];

const countFormat = new Intl.NumberFormat('en-IN');
const monthFormat = new Intl.DateTimeFormat('en-IN', { year: 'numeric', month: 'numeric', timeZone: 'Asia/Kolkata' });

async function allRows<T>(loadPage: (page: number) => Promise<BillingPage<T>>) {
  const first = await loadPage(1);
  const rows = [...first.data];
  for (let page = 2; page <= first.last_page; page++) {
    rows.push(...(await loadPage(page)).data);
  }
  return rows;
}

const navigation = [
  { label: 'Home', href: null, icon: { ios: 'house.fill', android: 'home', web: 'home' } },
  { label: 'Customers', href: '/customers', icon: { ios: 'person', android: 'person', web: 'person' } },
  { label: 'Subscriptions', href: '/subscriptions', icon: { ios: 'calendar', android: 'event', web: 'event' } },
  { label: 'Invoices', href: '/billing', icon: { ios: 'doc.text', android: 'description', web: 'description' } },
  { label: 'More', href: '/more', icon: { ios: 'ellipsis', android: 'more_horiz', web: 'more_horiz' } },
] as const;

const actions = [
  { label: 'Products', href: '/products', surface: '#edf1fe', hue: '#128de4', icon: { ios: 'shippingbox.fill', android: 'inventory_2', web: 'inventory_2' } },
  { label: 'Manage Customers', href: '/customers', surface: '#e5f8fc', hue: '#04afca', icon: { ios: 'person.2.fill', android: 'group', web: 'group' } },
  { label: 'View Invoices', href: '/billing', surface: '#fdf2f5', hue: '#128de4', icon: { ios: 'doc.text.fill', android: 'description', web: 'description' } },
  { label: 'Subscriptions', href: '/subscriptions', surface: '#f3ecfc', hue: '#8046db', icon: { ios: 'calendar', android: 'event', web: 'event' } },
  { label: 'Add Customer', href: '/customer-form', surface: '#e2f9f5', hue: '#00a994', icon: { ios: 'person.badge.plus', android: 'person_add', web: 'person_add' } },
  { label: 'View All', href: '/more', surface: '#fff2e7', hue: '#ed8419', icon: { ios: 'square.grid.2x2.fill', android: 'apps', web: 'apps' } },
] as const;

const bellIcon: IconName = { ios: 'bell', android: 'notifications', web: 'notifications' };
const paymentIcon: IconName = { ios: 'creditcard.fill', android: 'payments', web: 'payments' };
const subscriptionStatuses: { key: 'subscriptions' | 'pending' | 'inactive'; label: string; icon: IconName }[] = [
  { key: 'subscriptions', label: 'Active', icon: { ios: 'checkmark.circle', android: 'check_circle', web: 'check_circle' } },
  { key: 'pending', label: 'Pending', icon: { ios: 'clock', android: 'schedule', web: 'schedule' } },
  { key: 'inactive', label: 'Inactive', icon: { ios: 'minus.circle', android: 'remove_circle', web: 'remove_circle' } },
];

type DashboardUser = { name: string; role: string; modules: string[] };

export default function DashboardScreen() {
  const [attempt, setAttempt] = useState(0);
  return <DashboardAccess key={attempt} retry={() => setAttempt(value => value + 1)} />;
}

function DashboardAccess({ retry }: { retry: () => void }) {
  const theme = useAppColors();
  const [user, setUser] = useState<DashboardUser | null>(null);
  const [failed, setFailed] = useState(false);

  useFocusEffect(useCallback(() => {
    const controller = new AbortController();
    const { signal } = controller;
    setFailed(false);

    async function checkAccess() {
      try {
        const token = await getAuthToken();
        if (signal.aborted) return;
        if (!token) return router.replace('/sign-in');
        const { user } = await apiRequest<{ user: DashboardUser }>('/user', { token, signal });
        if (signal.aborted) return;
        if (!user?.name) throw new Error('Missing account');
        setUser(user);
      } catch (error) {
        if (signal.aborted) return;
        if (error instanceof ApiError && error.status === 401) router.replace('/sign-in');
        else setFailed(true);
      }
    }

    void checkAccess();
    return () => {
      controller.abort();
      setUser(null);
    };
  }, []));

  if (user) {
    if (user.role === 'super_admin' || user.role === 'admin') return <AdminDashboard user={user} />;
    return <CustomerDashboard user={user} />;
  }
  return (
    <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: background }}>
      {failed ? (
        <Pressable accessibilityRole="button" onPress={retry} style={{ padding: 16 }}>
          <Text style={{ color: theme.link ?? '#167798' }}>Could not verify Dashboard access. Try again</Text>
        </Pressable>
      ) : <ActivityIndicator color={theme.main} />}
    </View>
  );
}

function AdminDashboard({ user }: { user: DashboardUser }) {
  const theme = useAppColors();
  const styles = useAppStyles(createStyles);
  const buttonColor = theme.buttonText ? readable(theme.buttonText, theme.main) : theme.onMain;
  const insets = useSafeAreaInsets();
  const initials = user.name.trim().split(/\s+/).slice(0, 2).map(part => part[0]).join('').toUpperCase() || '?';
  const [logo, setLogo] = useState<string | null>(null);
  const [values, setValues] = useState<Partial<Record<Metric, string>>>({});
  const [recentPayments, setRecentPayments] = useState<{ rows: Payment[]; now: number; currency: Currency } | null>(null);
  const [rolling, setRolling] = useState(false);
  const [loading, setLoading] = useState(true);

  useFocusEffect(useCallback(() => {
    const controller = new AbortController();
    const { signal } = controller;
    void apiRequest<{ images?: { logo_url?: string | null } }>('/auth/branding', { signal })
      .then(({ images }) => {
        if (!signal.aborted) setLogo(images?.logo_url || null);
      })
      .catch(() => {
        if (!signal.aborted) setLogo(null);
      });
    setLoading(true);
    setValues({});
    setRecentPayments(null);

    function setMetric(key: Metric, value: string) {
      if (!signal.aborted) setValues((current) => ({ ...current, [key]: value }));
    }

    void Promise.allSettled([
      ...(['pending', 'inactive'] as const).map((status) =>
        subscriptionRequest<SubscriptionPage>(`?status=${status}&per_page=10`, signal)
          .then(({ total }) => setMetric(status, countFormat.format(total))),
      ),
      billingRequest<{ total: number }>('/products?per_page=10', signal)
        .then(({ total }) => setMetric('products', countFormat.format(total))),
      allRows((page) => billingRequest<BillingPage<{ role: string }>>(`/users?per_page=50&page=${page}`, signal))
        .then((rows) => setMetric('customers', countFormat.format(rows.filter(({ role }) => role === 'user').length))),
      subscriptionRequest<SubscriptionPage>('?status=active&per_page=10', signal)
        .then(({ total }) => setMetric('subscriptions', countFormat.format(total))),
      Promise.all([
        billingRequest<{ currency: Currency | null }>('/currencies/active', signal),
        allRows((page) => billingRequest<BillingPage<Payment>>(`/payments?per_page=50&page=${page}`, signal)),
      ]).then(([{ currency }, payments]) => {
        if (!currency) return;
        const now = new Date();
        const month = monthFormat.format(now);
        const cents = payments.reduce((total, payment) => {
          const paidAt = new Date(payment.paid_at);
          return paidAt <= now && monthFormat.format(paidAt) === month ? total + payment.amount_cents : total;
        }, 0);
        setMetric('revenue', billingMoney(cents, currency));
        if (!signal.aborted) {
          const rows = payments
            .filter(({ paid_at }) => Number.isFinite(Date.parse(paid_at)))
            .sort((first, second) => Date.parse(second.paid_at) - Date.parse(first.paid_at));
          setRecentPayments({ rows, currency, now: now.getTime() });
        }
      }),
    ]).then(() => {
      if (!signal.aborted) setLoading(false);
    });

    return () => controller.abort();
  }, []));

  return (
    <View style={styles.screen}>
      <StatusBar style={theme.status} />
      <View style={[styles.header, { paddingTop: insets.top, paddingLeft: insets.left + 20, paddingRight: insets.right + 20 }]}>
        <Link href="/more" asChild>
          <Pressable accessibilityLabel="Open menu" style={styles.menu}>
            {logo ? (
              <Image source={logo} accessibilityLabel="Company logo" style={styles.companyLogo}
                contentFit="contain" contentPosition="left" onError={() => setLogo(null)} />
            ) : (
              <SymbolView name={{ ios: 'line.3.horizontal', android: 'menu', web: 'menu' }} size={26} tintColor={theme.onMain} />
            )}
          </Pressable>
        </Link>
        <View style={styles.headerRight}>
          <SymbolView name={bellIcon} size={23} tintColor={theme.onMain} />
          <Link href="/profile" asChild>
            <Pressable accessibilityRole="button" accessibilityLabel="Open my profile" hitSlop={8} style={styles.avatar}>
              <Text style={styles.avatarText}>{initials}</Text>
            </Pressable>
          </Link>
        </View>
        <Image source={headerWave} style={styles.wave} contentFit="fill" accessible={false} />
      </View>

      <ScrollView
        style={styles.scroll}
        contentInsetAdjustmentBehavior="never"
        contentContainerStyle={[styles.content, { paddingLeft: insets.left + 18, paddingRight: insets.right + 18 }]}>
        <View style={styles.greeting}>
          <Text accessibilityRole="header" style={styles.title}>Hello{user?.name ? `, ${user.name.trim().split(/\s+/)[0]}` : ''} 👋</Text>
          <Text style={styles.subtitle}>Here&apos;s your business at a glance</Text>
        </View>

        <View style={styles.grid}>
          {[metrics.slice(0, 2), metrics.slice(2)].map((row) => (
            <View key={row[0].label} style={styles.metricRow}>
              {row.map(({ label, key, icon, hue, surface, badge }) => (
                <View key={label} style={[styles.metric, { backgroundColor: theme.accent ? theme.accent + '0D' : surface }]}>
                  <View style={[styles.metricIcon, { backgroundColor: theme.focus ?? badge }]}>
                    <SymbolView name={icon} size={30} tintColor={theme.focusIcon ?? hue} />
                  </View>
                  <Text style={styles.metricLabel}>{label}</Text>
                  <Text numberOfLines={1} adjustsFontSizeToFit style={styles.metricValue}>{values[key] ?? (loading ? '…' : '—')}</Text>
                </View>
              ))}
            </View>
          ))}
        </View>

        <View style={styles.section}>
          <View style={styles.sectionHeader}>
            <Text accessibilityRole="header" style={styles.sectionTitle}>Revenue Overview</Text>
            <Pressable accessibilityRole="button" accessibilityHint="Switch between this month and the last 30 days"
              hitSlop={8} onPress={() => setRolling(value => !value)} style={styles.period}>
              <Text style={styles.periodText}>{rolling ? 'Last 30 Days' : 'This Month'} ?</Text>
            </Pressable>
          </View>
          {recentPayments ? <RevenueChart {...recentPayments} rolling={rolling} /> :
            <Text style={styles.renewalDate}>{loading ? 'Loading revenue?' : 'Revenue unavailable.'}</Text>}
        </View>

        <View style={styles.section}>
          <Text accessibilityRole="header" style={styles.sectionTitle}>Quick Actions</Text>
          <View style={styles.actions}>
            {actions.map(({ label, href, icon, hue, surface }) => (
              <Link key={href} href={href} asChild>
                <Pressable style={StyleSheet.flatten([styles.action, { backgroundColor: theme.focus ?? surface }])}
                  android_ripple={{ color: theme.accent ?? hue + '25' }}>
                  {({ pressed }) => (
                    <View style={[styles.actionContent, pressed && { backgroundColor: theme.accent ?? hue + '25' }]}>
                      <SymbolView name={icon} size={25} tintColor={pressed && theme.accent ? buttonColor : theme.focusIcon ?? hue} />
                      <Text style={[styles.actionLabel, pressed && theme.accent && { color: buttonColor }]}>{label}</Text>
                    </View>
                  )}
                </Pressable>
              </Link>
            ))}
          </View>
        </View>

        <View style={styles.renewals}>
          <View style={styles.sectionHeader}>
            <Text accessibilityRole="header" style={styles.sectionTitle}>Recent Payments</Text>
            <Link href="/billing" style={styles.viewAll}>View Billing →</Link>
          </View>
          {!recentPayments?.rows.length && (
            <Text style={styles.renewalDate}>
              {recentPayments ? 'No payments recorded.' : loading ? 'Loading payments…' : 'Payments unavailable.'}
            </Text>
          )}
          {recentPayments?.rows.slice(0, 3).map((payment) => (
            <View key={payment.id} style={styles.renewal}>
              <View style={styles.renewalIcon}>
                <SymbolView name={paymentIcon} size={20} tintColor={theme.focusIcon ?? '#1183b3'} />
              </View>
              <View style={styles.renewalCopy}>
                <Text style={styles.renewalTitle}>{payment.invoice_number || payment.reference}</Text>
                <Text style={styles.renewalDate}>{subscriptionDate(payment.paid_at)} · {payment.payment_method}</Text>
              </View>
              <Text style={styles.renewalTitle}>{billingMoney(payment.amount_cents, recentPayments.currency)}</Text>
            </View>
          ))}
        </View>
        <View style={styles.renewals}>
          <View style={styles.sectionHeader}>
            <Text accessibilityRole="header" style={styles.sectionTitle}>Subscription Status</Text>
            <Link href="/subscriptions" style={styles.viewAll}>View All →</Link>
          </View>
          {subscriptionStatuses.map(({ key, label, icon }) => (
            <View key={key} style={styles.renewal}>
              <View style={styles.renewalIcon}>
                <SymbolView name={icon} size={20} tintColor={theme.focusIcon ?? '#1183b3'} />
              </View>
              <View style={styles.renewalCopy}>
                <Text style={styles.renewalTitle}>{label}</Text>
              </View>
              <Text accessibilityLabel={`${label} subscriptions: ${values[key] ?? (loading ? 'loading' : 'unavailable')}`} style={styles.renewalTitle}>
                {values[key] ?? (loading ? '…' : '—')}
              </Text>
            </View>
          ))}
        </View>
      </ScrollView>

      <View style={[styles.navigation, { paddingBottom: insets.bottom + 7, paddingLeft: insets.left, paddingRight: insets.right }]}>
        {navigation.map(({ label, icon, href }) => {
          const active = label === 'Home';
          const item = (
            <>
              <SymbolView name={icon} size={22} tintColor={active ? theme.main : '#5d6872'} />
              <Text numberOfLines={1} adjustsFontSizeToFit style={[styles.navLabel, active && styles.activeLabel]}>{label}</Text>
            </>
          );

          return href ? (
            <Link key={label} href={href} asChild>
              <Pressable style={styles.navItem}>{item}</Pressable>
            </Link>
          ) : (
            <View key={label} style={styles.navItem}>{item}</View>
          );
        })}
      </View>
    </View>
  );
}

const createStyles = (theme: AppColors) => StyleSheet.create({
  section: { gap: 8 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', columnGap: '2%', rowGap: 8 },
  action: { width: '32%', borderRadius: 12, overflow: 'hidden' },
  actionContent: { flex: 1, minHeight: 68, paddingVertical: 7, paddingHorizontal: 3, alignItems: 'center', justifyContent: 'center', gap: 3 },
  actionLabel: { textAlign: 'center', color: theme.focusIcon ?? '#14222c', fontSize: 12, lineHeight: 14, fontWeight: '500' },
  period: { paddingHorizontal: 9, paddingVertical: 6, borderRadius: 14, backgroundColor: theme.accent ?? '#eaf3f8' },
  periodText: { color: theme.buttonText ? readable(theme.buttonText, theme.main) : '#26343e', fontSize: 12, fontWeight: '600' },
  screen: { flex: 1, backgroundColor: background },
  header: {
    minHeight: 90, paddingBottom: 22, backgroundColor: theme.main, flexDirection: 'row',
    alignItems: 'center', justifyContent: 'space-between',
  },
  companyLogo: { width: '100%', height: 40 },
  menu: { width: 165, flexShrink: 1, minHeight: 44, justifyContent: 'center' },
  headerRight: { flexDirection: 'row', alignItems: 'center', gap: 20 },
  avatar: {
    width: 35, height: 35, borderRadius: 18, alignItems: 'center',
    justifyContent: 'center', backgroundColor: theme.focus ?? '#ffffff',
  },
  avatarText: { color: theme.focusIcon ?? theme.main, fontSize: 13, fontWeight: '700' },
  wave: { position: 'absolute', bottom: 0, left: 0, right: 0, height: 26 },
  scroll: { flex: 1 },
  content: { gap: 14, paddingTop: 4, paddingBottom: 16 },
  greeting: { gap: 2, paddingHorizontal: 3 },
  title: { fontSize: 25, fontWeight: '800', color: '#111820' },
  subtitle: { fontSize: 16, color: '#33444f' },
  grid: { gap: 12 },
  metricRow: { flexDirection: 'row', gap: 12 },
  metric: {
    flex: 1, minWidth: 0, minHeight: 98, padding: 7, borderRadius: 16, gap: 3,
    alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: '#f0f5f6',
    boxShadow: '0px 2px 5px #1538450b',
  },
  metricIcon: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  metricLabel: { color: '#26343e', fontSize: 13, textAlign: 'center' },
  metricValue: { color: '#14222c', fontSize: 23, fontWeight: '700', textAlign: 'center' },
  renewals: {
    borderRadius: 16, padding: 13, gap: 10, backgroundColor: '#fff',
    borderWidth: 1, borderColor: '#edf3f5', boxShadow: '0px 2px 5px #1538450b',
  },
  sectionHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  sectionTitle: { color: '#14222c', fontSize: 17, fontWeight: '800', flexShrink: 1 },
  viewAll: { color: theme.link ?? '#167798', fontSize: 13, fontWeight: '600' },
  renewal: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 40 },
  renewalIcon: {
    width: 36, height: 36, borderRadius: 12, backgroundColor: theme.focus ?? '#e4f8fa',
    alignItems: 'center', justifyContent: 'center',
  },
  renewalCopy: { flex: 1, gap: 2 },
  renewalTitle: { color: '#14222c', fontSize: 14, fontWeight: '700' },
  renewalDate: { color: '#50616d', fontSize: 13 },
  navigation: {
    flexDirection: 'row', backgroundColor: '#fff', borderTopColor: '#e6eef1', borderTopWidth: 1, paddingTop: 8,
  },
  navItem: { flex: 1, minWidth: 0, minHeight: 45, alignItems: 'center', justifyContent: 'center', gap: 4 },
  navLabel: { fontSize: 10, color: '#52616c', textAlign: 'center' },
  activeLabel: { color: theme.link ?? theme.main, fontWeight: '700' },
});

const dayMs = 86400000;
// Shift timestamps to the same Kolkata business day used for MTD revenue.
const businessDay = (time: number) => Math.floor((time + 330 * 60000) / dayMs);
const dayLabel = new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short', timeZone: 'UTC' });

function RevenueChart({ rows, currency, rolling, now }: { rows: Payment[]; now: number; currency: Currency; rolling: boolean }) {
  const theme = useAppColors();
  const styles = useAppStyles(createStyles);
  const today = businessDay(now);
  const days = rolling ? 30 : new Date(today * dayMs).getUTCDate();
  const start = today - days + 1;
  const amounts = Array<number>(days).fill(0);
  for (const payment of rows) {
    const time = Date.parse(payment.paid_at);
    const index = businessDay(time) - start;
    if (index >= 0 && time <= now) amounts[index] += Number(payment.amount_cents);
  }

  const cumulative = [...amounts];
  for (let i = 1; i < days; i++) cumulative[i] += cumulative[i - 1];
  const total = cumulative[days - 1];
  const peak = Math.max(1, ...cumulative);
  const points = cumulative.map((amount, i) => ({
    x: 4 + 312 * i / Math.max(1, days - 1),
    y: 100 - 92 * amount / peak,
  }));
  const line = points.map(({ x, y }) => x + ',' + y).join(' ');
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="320" height="105" viewBox="0 0 320 105" preserveAspectRatio="none">
    <defs><linearGradient id="fill" x2="0%" y2="100%">
      <stop stop-color="${theme.main}" stop-opacity=".4"/>
      <stop offset="1" stop-color="${theme.main}" stop-opacity=".03"/>
    </linearGradient></defs>
    <path d="M4 8H316M4 54H316M4 100H316" stroke="#dde8ed"/>
    <polygon points="4,100 ${line} ${points[days - 1].x},100" fill="url(#fill)"/>
    <polyline points="${line}" fill="none" stroke="${theme.main}" stroke-width="2.3" stroke-linejoin="round"/>
    ${points.map(({ x, y }) => `<circle cx="${x}" cy="${y}" r="2.3" fill="white" stroke="${theme.main}" stroke-width="1.6"/>`).join('')}
  </svg>`;
  const ticks = Math.min(days, 5);
  return (
    <View>
      <Text style={[styles.viewAll, { textAlign: 'right' }]}>{billingMoney(total, currency)}</Text>
      <Image accessible accessibilityLabel="Cumulative revenue for the selected period"
        source={{ uri: 'data:image/svg+xml;base64,' + fromByteArray(new TextEncoder().encode(svg)) }}
        contentFit="fill" style={{ width: '100%', height: 106 }} />
      <View style={styles.sectionHeader}>
        {Array.from({ length: ticks }, (_, i) => {
          const day = start + Math.round(i * (days - 1) / Math.max(1, ticks - 1));
          return <Text key={day} style={styles.navLabel}>{dayLabel.format(day * dayMs)}</Text>;
        })}
      </View>
    </View>
  );
}
