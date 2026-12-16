import { type AppColors, useAppStyles, useAppColors } from '@/hooks/use-app-colors';
import { Image } from 'expo-image';
import { Link, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { StatusBar } from 'expo-status-bar';
import { SymbolView, type SymbolViewProps } from 'expo-symbols';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useCurrentUser } from '@/hooks/use-current-user';
import { billingMoney, billingRequest, type BillingPage, type Currency, type Payment } from '../../../services/billing';
import { subscriptionDate, subscriptionRequest, type SubscriptionPage } from '../../../services/subscriptions';

const background = '#f6fafb';
const headerWave = require('@/assets/images/dashboard-wave.svg');

type IconName = SymbolViewProps['name'];
type Metric = 'products' | 'customers' | 'subscriptions' | 'revenue' | 'pending' | 'inactive';
const metrics: { label: string; key: Metric; icon: IconName; hue: string; surface: string; badge: string }[] = [
  { label: 'Total Products', key: 'products', icon: { ios: 'cart.fill', android: 'shopping_cart', web: 'shopping_cart' }, hue: '#137cb5', surface: '#f1f8fc', badge: '#e4f4fb' },
  { label: 'Customers', key: 'customers', icon: { ios: 'person.2.fill', android: 'group', web: 'group' }, hue: '#00988d', surface: '#eefbfa', badge: '#ddf7f2' },
  { label: 'Active Subscriptions', key: 'subscriptions', icon: { ios: 'arrow.trianglehead.clockwise.rotate.90', android: 'sync', web: 'sync' }, hue: '#973bd0', surface: '#faf5fc', badge: '#f3e5fb' },
  { label: 'Payments (MTD)', key: 'revenue', icon: { ios: 'indianrupeesign.square.fill', android: 'currency_rupee', web: 'currency_rupee' }, hue: '#e78012', surface: '#fcf8f0', badge: '#fff0d8' },
];

type Renewal = { id: number; title: string; expiresAt: string };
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

const navigation: { label: string; icon: IconName }[] = [
  { label: 'Home', icon: { ios: 'house.fill', android: 'home', web: 'home' } },
  { label: 'Subscriptions', icon: { ios: 'calendar', android: 'event', web: 'event' } },
  { label: 'Customers', icon: { ios: 'person', android: 'person', web: 'person' } },
  { label: 'More', icon: { ios: 'line.3.horizontal', android: 'menu', web: 'menu' } },
];

const menuIcon: IconName = { ios: 'line.3.horizontal', android: 'menu', web: 'menu' };
const bellIcon: IconName = { ios: 'bell', android: 'notifications', web: 'notifications' };
const renewalIcon: IconName = { ios: 'doc.text.fill', android: 'description', web: 'description' };
const paymentIcon: IconName = { ios: 'creditcard.fill', android: 'payments', web: 'payments' };
const subscriptionStatuses: { key: 'subscriptions' | 'pending' | 'inactive'; label: string; icon: IconName }[] = [
  { key: 'subscriptions', label: 'Active', icon: { ios: 'checkmark.circle', android: 'check_circle', web: 'check_circle' } },
  { key: 'pending', label: 'Pending', icon: { ios: 'clock', android: 'schedule', web: 'schedule' } },
  { key: 'inactive', label: 'Inactive', icon: { ios: 'minus.circle', android: 'remove_circle', web: 'remove_circle' } },
];

export default function DashboardScreen() {
  const theme = useAppColors();
  const styles = useAppStyles(createStyles);
  const insets = useSafeAreaInsets();
  const { user, initials } = useCurrentUser();
  const [values, setValues] = useState<Partial<Record<Metric, string>>>({});
  const [renewals, setRenewals] = useState<Renewal[] | null>(null);
  const [recentPayments, setRecentPayments] = useState<{ rows: Payment[]; currency: Currency } | null>(null);
  const [loading, setLoading] = useState(true);

  useFocusEffect(useCallback(() => {
    const controller = new AbortController();
    const { signal } = controller;
    setLoading(true);
    setValues({});
    setRenewals(null);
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
      allRows(async (page) => {
        const result = await subscriptionRequest<SubscriptionPage>(`?status=active&per_page=50&page=${page}`, signal);
        if (page === 1) setMetric('subscriptions', countFormat.format(result.total));
        return result;
      }).then((rows) => {
        const now = Date.now();
        const upcoming = rows.flatMap(({ id, name, business_name, expires_at }) =>
          expires_at && Date.parse(expires_at) > now
            ? [{ id, title: business_name ? `${name} - ${business_name}` : name, expiresAt: expires_at }]
            : []);
        upcoming.sort((first, second) => Date.parse(first.expiresAt) - Date.parse(second.expiresAt));
        if (!signal.aborted) setRenewals(upcoming.slice(0, 3));
      }),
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
            .sort((first, second) => Date.parse(second.paid_at) - Date.parse(first.paid_at))
            .slice(0, 3);
          setRecentPayments({ rows, currency });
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
            <SymbolView name={menuIcon} size={27} tintColor={theme.onMain} />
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
          <Text style={styles.subtitle}>Here's your business at a glance</Text>
        </View>

        <View style={styles.grid}>
          {[metrics.slice(0, 2), metrics.slice(2)].map((row) => (
            <View key={row[0].label} style={styles.metricRow}>
              {row.map(({ label, key, icon, hue, surface, badge }) => (
                <View key={label} style={[styles.metric, { backgroundColor: surface }]}>
                  <View style={[styles.metricIcon, { backgroundColor: badge }]}>
                    <SymbolView name={icon} size={30} tintColor={hue} />
                  </View>
                  <Text style={styles.metricLabel}>{label}</Text>
                  <Text style={styles.metricValue}>{values[key] ?? (loading ? '…' : '—')}</Text>
                </View>
              ))}
            </View>
          ))}
        </View>

        <View style={styles.renewals}>
          <View style={styles.sectionHeader}>
            <Text accessibilityRole="header" style={styles.sectionTitle}>Upcoming Renewals</Text>
            <Link href="/subscriptions" style={styles.viewAll}>View All →</Link>
          </View>
          {!renewals?.length && (
            <Text style={styles.renewalDate}>
              {renewals ? 'No upcoming renewals.' : loading ? 'Loading renewals…' : 'Renewals unavailable.'}
            </Text>
          )}
          {renewals?.map(({ id, title, expiresAt }) => (
            <View key={id} style={styles.renewal}>
              <View style={styles.renewalIcon}>
                <SymbolView name={renewalIcon} size={20} tintColor={theme.focusIcon ?? '#1183b3'} />
              </View>
              <View style={styles.renewalCopy}>
                <Text style={styles.renewalTitle}>{title}</Text>
                <Text style={styles.renewalDate}>Due on {subscriptionDate(expiresAt)}</Text>
              </View>
            </View>
          ))}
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
          {recentPayments?.rows.map((payment) => (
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
        {navigation.map(({ label, icon }) => {
          const active = label === 'Home';
          const item = (
            <>
              <SymbolView name={icon} size={22} tintColor={active ? theme.main : '#5d6872'} />
              <Text style={[styles.navLabel, active && styles.activeLabel]}>{label}</Text>
            </>
          );

          return label === 'More' || label === 'Subscriptions' || label === 'Customers' ? (
            <Link key={label} href={label === 'Customers' ? '/customers' : label === 'Subscriptions' ? '/subscriptions' : '/more'} asChild>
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
  screen: { flex: 1, backgroundColor: background },
  header: {
    minHeight: 90, paddingBottom: 22, backgroundColor: theme.main, flexDirection: 'row',
    alignItems: 'center', justifyContent: 'space-between',
  },
  menu: { minWidth: 44, minHeight: 44, justifyContent: 'center' },
  headerRight: { flexDirection: 'row', alignItems: 'center', gap: 20 },
  avatar: {
    width: 35, height: 35, borderRadius: 18, alignItems: 'center',
    justifyContent: 'center', backgroundColor: theme.focus ?? '#67cdcc',
  },
  avatarText: { color: '#fff', fontSize: 13, fontWeight: '700' },
  wave: { position: 'absolute', bottom: 0, left: 0, right: 0, height: 26 },
  scroll: { flex: 1 },
  content: { gap: 18, paddingTop: 9, paddingBottom: 16 },
  greeting: { gap: 2, paddingHorizontal: 3 },
  title: { fontSize: 25, fontWeight: '800', color: '#111820' },
  subtitle: { fontSize: 16, color: '#33444f' },
  grid: { gap: 12 },
  metricRow: { flexDirection: 'row', gap: 12 },
  metric: {
    flex: 1, minWidth: 0, minHeight: 116, padding: 10, borderRadius: 16, gap: 3,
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
  viewAll: { color: theme.buttonText ?? '#167798', fontSize: 13, fontWeight: '600' },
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
  navLabel: { fontSize: 11, color: theme.buttonText ?? '#52616c', textAlign: 'center' },
  activeLabel: { color: theme.buttonText ?? '#008b91', fontWeight: '700' },
});
