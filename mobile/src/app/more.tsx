import { type AppColors, useAppStyles, useAppColors } from '@/hooks/use-app-colors';
import { useCurrentUser } from '@/hooks/use-current-user';
import { router } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { SymbolView, type SymbolViewProps } from 'expo-symbols';
import { useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

const icon = (ios: string, material: string) => ({ ios, android: material, web: material } as SymbolViewProps['name']);
type MoreItem = { label: string; symbol: SymbolViewProps['name']; description: string; adminOnly?: boolean };
const groups: { title: string; items: MoreItem[] }[] = [
  { title: 'Business', items: [
    { label: 'Marketplace', symbol: icon('storefront', 'storefront'), description: 'Discover products, compare plans and find your next tool' },
    { label: 'Sheets', adminOnly: true, symbol: icon('tablecells', 'table_chart'), description: 'Create sheets, edit rows and collaborate' },
    { label: 'Form Builder', adminOnly: true, symbol: icon('list.clipboard', 'assignment'), description: 'Build forms and collect responses in Sheets' },
    { label: 'Activity Log', symbol: icon('clock.arrow.circlepath', 'history'), description: 'Review account and business activity' },
    { label: 'Products', symbol: icon('shippingbox', 'inventory_2'), description: 'View plans and add-ons' },
    { label: 'Buy for Customer', adminOnly: true, symbol: icon('cart', 'shopping_cart'), description: 'Purchase on behalf of a customer' },
    { label: 'Roles and Permissions', adminOnly: true, symbol: icon('person.badge.key', 'admin_panel_settings'), description: 'Manage team access and permissions' },
  ] },
  { title: 'Preferences', items: [
    { label: 'Theme Colors', adminOnly: true, symbol: icon('paintpalette', 'palette'), description: 'Customize your app appearance' },
    { label: 'Currencies', adminOnly: true, symbol: icon('banknote', 'payments'), description: 'Manage currency preferences' },
  ] },
  { title: 'Legal', items: [
    { label: 'Terms and Conditions', symbol: icon('doc.text', 'description'), description: 'Terms for using LuferaOne' },
    { label: 'Privacy Policy', symbol: icon('hand.raised', 'privacy_tip'), description: 'How your information is handled' },
  ] },
];

const nonAdminGroups = groups
  .map(group => ({ ...group, items: group.items.filter(item => !item.adminOnly) }))
  .filter(group => group.items.length > 0);

export default function MoreScreen() {
  const { user } = useCurrentUser();
  const isAdmin = user?.role === 'super_admin' || user?.role === 'admin';
  const visibleGroups = isAdmin ? groups : nonAdminGroups;
  const theme = useAppColors();
  const styles = useAppStyles(createStyles);
  const insets = useSafeAreaInsets();
  const [section, setSection] = useState<string | null>(null);
  return (
    <View style={styles.screen}>
      <StatusBar style={theme.status} />
      <View style={[styles.header, { paddingTop: insets.top + 12, paddingLeft: insets.left + 18, paddingRight: insets.right + 18 }]}>
        <Pressable accessibilityRole="button" accessibilityLabel="Go back" onPress={() => router.canGoBack() ? router.back() : router.replace('/dashboard')} style={styles.iconButton}>
          <SymbolView name={icon('arrow.left', 'arrow_back')} size={26} tintColor={theme.onMain} />
        </Pressable>
        <Text accessibilityRole="header" style={styles.title}>More</Text>
        <Pressable accessibilityRole="button" accessibilityLabel="Open my profile" onPress={() => router.push('/profile')} style={styles.iconButton}>
          <SymbolView name={icon('person.crop.circle', 'account_circle')} size={28} tintColor={theme.onMain} />
        </Pressable>
      </View>
      <ScrollView contentContainerStyle={[styles.content, { paddingLeft: insets.left + 20, paddingRight: insets.right + 20, paddingBottom: insets.bottom + 24 }]}>
        <Text style={styles.intro}>Manage your business and app preferences.</Text>
        <View style={styles.card}>
          {[{ label: 'My Profile', symbol: icon('person', 'person_outline'), action: () => router.push('/profile') }, { label: 'Billing & Invoices', symbol: icon('doc.text', 'receipt_long'), action: () => router.push('/billing') }].map(item => (
            <Pressable key={item.label} accessibilityRole="button" onPress={item.action} style={({ pressed }) => [styles.row, pressed && styles.pressed]}>
              <SymbolView name={item.symbol} size={24} tintColor={theme.main} /><Text style={styles.label}>{item.label}</Text><SymbolView name={icon('chevron.right', 'chevron_right')} size={20} tintColor="#899298" />
            </Pressable>
          ))}
        </View>
        {visibleGroups.map(group => (
          <View key={group.title} style={styles.group}>
            <Text accessibilityRole="header" style={styles.groupTitle}>{group.title}</Text>
            <View style={styles.card}>
              {group.items.map(item => (
                <Pressable key={item.label} accessibilityRole="button" onPress={() => item.label === 'Marketplace' ? router.push('/marketplace') : item.label === 'Products' ? router.push('/products') : item.label === 'Buy for Customer' ? router.push('/buy-for-customer') : item.label === 'Currencies' ? router.push('/currencies') : item.label === 'Theme Colors' ? router.push('/theme-colors') : item.label === 'Sheets' ? router.push('/sheets') : item.label === 'Form Builder' ? router.push('/form-builder') : item.label === 'Activity Log' ? router.push('/activity-log') : item.label === 'Roles and Permissions' ? router.push('/roles-permissions') : item.label === 'Terms and Conditions' || item.label === 'Privacy Policy' ? router.push({ pathname: '/legal-policy', params: { kind: item.label === 'Privacy Policy' ? 'privacy-policy' : 'terms-conditions' } }) : setSection(item.label)} style={({ pressed }) => [styles.row, pressed && styles.pressed]}>
                  <View style={styles.icon}><SymbolView name={item.symbol} size={24} tintColor={theme.focusIcon ?? theme.main} /></View>
                  <View style={styles.copy}><Text style={styles.label}>{item.label}</Text><Text style={styles.description}>{item.description}</Text></View>
                  <SymbolView name={icon('chevron.right', 'chevron_right')} size={20} tintColor="#899298" />
                </Pressable>
              ))}
            </View>
          </View>
        ))}
      </ScrollView>
      <Modal visible={section !== null} transparent animationType="fade" onRequestClose={() => setSection(null)}>
        <View style={styles.scrim}><View accessibilityViewIsModal style={styles.dialog}>
          <Text accessibilityRole="header" style={styles.dialogTitle}>{section}</Text>
          <Text style={styles.dialogCopy}>{section} is not available in the mobile app yet.</Text>
          <Pressable accessibilityRole="button" onPress={() => setSection(null)} style={styles.close}><Text style={styles.closeText}>Close</Text></Pressable>
        </View></View>
      </Modal>
    </View>
  );
}

const createStyles = (theme: AppColors) => StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#f6fafb' },
  header: { backgroundColor: theme.main, flexDirection: 'row', alignItems: 'center', paddingBottom: 18, gap: 8 },
  iconButton: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  title: { flex: 1, color: theme.onMain, fontSize: 24, fontWeight: '600' },
  content: { paddingTop: 20, gap: 22 },
  intro: { color: '#52616c', fontSize: 15, lineHeight: 22 },
  group: { gap: 10 },
  groupTitle: { color: '#52616c', fontSize: 14, fontWeight: '700', paddingLeft: 4 },
  card: { backgroundColor: '#fff', borderRadius: 16, overflow: 'hidden', borderWidth: 1, borderColor: '#e7edef' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 14, padding: 16, minHeight: 64, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: '#e7edef' },
  icon: { width: 40, height: 40, backgroundColor: theme.focus ?? '#e8f7f7', borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  copy: { flex: 1, gap: 4 },
  label: { flexShrink: 1, flexGrow: 1, color: '#14222c', fontSize: 16, fontWeight: '600' },
  description: { color: '#697982', fontSize: 13, lineHeight: 19 },
  pressed: { opacity: 0.5 },
  scrim: { flex: 1, backgroundColor: '#14222c66', alignItems: 'center', justifyContent: 'center', padding: 28 },
  dialog: { width: '100%', maxWidth: 400, backgroundColor: '#fff', padding: 24, borderRadius: 20, gap: 18 },
  dialogTitle: { color: '#14222c', fontSize: 21, fontWeight: '600' },
  dialogCopy: { color: '#52616c', fontSize: 16, lineHeight: 24 },
  close: { backgroundColor: theme.main, padding: 14, borderRadius: 12, alignItems: 'center' },
  closeText: { color: '#fff', fontSize: 16, fontWeight: '600' },
});
