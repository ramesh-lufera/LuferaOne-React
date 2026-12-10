import { Image } from 'expo-image';
import { Link } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { SymbolView, type SymbolViewProps } from 'expo-symbols';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useCurrentUser } from '@/hooks/use-current-user';

const teal = '#009fa5';
const ink = '#14222c';
const background = '#f6fafb';
const headerWave = require('@/assets/images/dashboard-wave.svg');

type IconName = SymbolViewProps['name'];
const metrics: { label: string; value: string; icon: IconName; hue: string; surface: string; badge: string }[] = [
  { label: 'Total Products', value: '24', icon: { ios: 'cart.fill', android: 'shopping_cart', web: 'shopping_cart' }, hue: '#137cb5', surface: '#f1f8fc', badge: '#e4f4fb' },
  { label: 'Active Customers', value: '1,250', icon: { ios: 'person.2.fill', android: 'group', web: 'group' }, hue: '#00988d', surface: '#eefbfa', badge: '#ddf7f2' },
  { label: 'Active Subscriptions', value: '892', icon: { ios: 'arrow.trianglehead.clockwise.rotate.90', android: 'sync', web: 'sync' }, hue: '#973bd0', surface: '#faf5fc', badge: '#f3e5fb' },
  { label: 'Revenue (MTD)', value: '₹4.8L', icon: { ios: 'indianrupeesign.square.fill', android: 'currency_rupee', web: 'currency_rupee' }, hue: '#e78012', surface: '#fcf8f0', badge: '#fff0d8' },
];

const renewals = [
  { title: 'Pro Plan - John Doe', date: '25 Nov 2026' },
  { title: 'Business Plan - Acme Co', date: '28 Nov 2026' },
  { title: 'Enterprise Plan - Global IT', date: '30 Nov 2026' },
];

const navigation: { label: string; icon: IconName }[] = [
  { label: 'Home', icon: { ios: 'house.fill', android: 'home', web: 'home' } },
  { label: 'Subscriptions', icon: { ios: 'calendar', android: 'event', web: 'event' } },
  { label: 'Customers', icon: { ios: 'person', android: 'person', web: 'person' } },
  { label: 'More', icon: { ios: 'line.3.horizontal', android: 'menu', web: 'menu' } },
];

const menuIcon: IconName = { ios: 'line.3.horizontal', android: 'menu', web: 'menu' };
const bellIcon: IconName = { ios: 'bell', android: 'notifications', web: 'notifications' };
const renewalIcon: IconName = { ios: 'doc.text.fill', android: 'description', web: 'description' };

export default function DashboardScreen() {
  const insets = useSafeAreaInsets();
  const { user, initials } = useCurrentUser();

  return (
    <View style={styles.screen}>
      <StatusBar style="light" />
      <View style={[styles.header, { paddingTop: insets.top, paddingLeft: insets.left + 20, paddingRight: insets.right + 20 }]}>
        <Link href="/explore" asChild>
          <Pressable accessibilityLabel="Open menu" style={styles.menu}>
            <SymbolView name={menuIcon} size={27} tintColor="#fff" />
          </Pressable>
        </Link>
        <View style={styles.headerRight}>
          <SymbolView name={bellIcon} size={23} tintColor="#e4fcfb" />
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
              {row.map(({ label, value, icon, hue, surface, badge }) => (
                <View key={label} style={[styles.metric, { backgroundColor: surface }]}>
                  <View style={[styles.metricIcon, { backgroundColor: badge }]}>
                    <SymbolView name={icon} size={30} tintColor={hue} />
                  </View>
                  <Text style={styles.metricLabel}>{label}</Text>
                  <Text style={styles.metricValue}>{value}</Text>
                </View>
              ))}
            </View>
          ))}
        </View>

        <View style={styles.renewals}>
          <View style={styles.sectionHeader}>
            <Text accessibilityRole="header" style={styles.sectionTitle}>Upcoming Renewals</Text>
            <Text style={styles.viewAll}>View All →</Text>
          </View>
          {renewals.map(({ title, date }) => (
            <View key={title} style={styles.renewal}>
              <View style={styles.renewalIcon}>
                <SymbolView name={renewalIcon} size={20} tintColor="#1183b3" />
              </View>
              <View style={styles.renewalCopy}>
                <Text style={styles.renewalTitle}>{title}</Text>
                <Text style={styles.renewalDate}>Due on {date}</Text>
              </View>
            </View>
          ))}
        </View>
      </ScrollView>

      <View style={[styles.navigation, { paddingBottom: insets.bottom + 7, paddingLeft: insets.left, paddingRight: insets.right }]}>
        {navigation.map(({ label, icon }) => {
          const active = label === 'Home';
          const item = (
            <>
              <SymbolView name={icon} size={22} tintColor={active ? teal : '#5d6872'} />
              <Text style={[styles.navLabel, active && styles.activeLabel]}>{label}</Text>
            </>
          );

          return label === 'More' || label === 'Subscriptions' ? (
            <Link key={label} href={label === 'Subscriptions' ? '/subscriptions' : '/profile'} asChild>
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

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: background },
  header: {
    minHeight: 90, paddingBottom: 22, backgroundColor: teal, flexDirection: 'row',
    alignItems: 'center', justifyContent: 'space-between',
  },
  menu: { minWidth: 44, minHeight: 44, justifyContent: 'center' },
  headerRight: { flexDirection: 'row', alignItems: 'center', gap: 20 },
  avatar: {
    width: 35, height: 35, borderRadius: 18, alignItems: 'center',
    justifyContent: 'center', backgroundColor: '#67cdcc',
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
  metricValue: { color: ink, fontSize: 23, fontWeight: '700', textAlign: 'center' },
  renewals: {
    borderRadius: 16, padding: 13, gap: 10, backgroundColor: '#fff',
    borderWidth: 1, borderColor: '#edf3f5', boxShadow: '0px 2px 5px #1538450b',
  },
  sectionHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  sectionTitle: { color: ink, fontSize: 17, fontWeight: '800', flexShrink: 1 },
  viewAll: { color: '#167798', fontSize: 13, fontWeight: '600' },
  renewal: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 40 },
  renewalIcon: {
    width: 36, height: 36, borderRadius: 12, backgroundColor: '#e4f8fa',
    alignItems: 'center', justifyContent: 'center',
  },
  renewalCopy: { flex: 1, gap: 2 },
  renewalTitle: { color: ink, fontSize: 14, fontWeight: '700' },
  renewalDate: { color: '#50616d', fontSize: 13 },
  navigation: {
    flexDirection: 'row', backgroundColor: '#fff', borderTopColor: '#e6eef1', borderTopWidth: 1, paddingTop: 8,
  },
  navItem: { flex: 1, minWidth: 0, minHeight: 45, alignItems: 'center', justifyContent: 'center', gap: 4 },
  navLabel: { fontSize: 11, color: '#52616c', textAlign: 'center' },
  activeLabel: { color: '#008b91', fontWeight: '700' },
});
