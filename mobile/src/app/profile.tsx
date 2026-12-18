import { type AppColors, useAppStyles, useAppColors } from '@/hooks/use-app-colors';
import { router } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { SymbolView, type SymbolViewProps } from 'expo-symbols';
import { useState } from 'react';
import { Alert, Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useCurrentUser } from '@/hooks/use-current-user';
import { apiRequest } from '../../services/api';
import { getAuthToken, removeAuthToken } from '../../services/authStorage';

type IconName = SymbolViewProps['name'];
const icon = (ios: string, material: string): IconName => ({ ios, android: material, web: material } as IconName);
const rows = [
  { label: 'Business Profile', icon: icon('person.crop.square', 'person_outline') },
  { label: 'Billing & Invoices', icon: icon('doc.text', 'description') },
  { label: 'Payment Methods', icon: icon('creditcard', 'credit_card') },
  { label: 'Notifications', icon: icon('bell', 'notifications_none') },
  { label: 'Team Members', icon: icon('person.2', 'group') },
  { label: 'Support', icon: icon('questionmark.circle', 'help_outline') },
  { label: 'About LuferaOne', icon: icon('info.circle', 'info_outline') },
];
const tabs = [
  { label: 'Home', icon: icon('house', 'home') },
  { label: 'Subscriptions', icon: icon('calendar', 'event') },
  { label: 'Customers', icon: icon('person', 'person_outline') },
  { label: 'More', icon: icon('line.3.horizontal', 'menu') },
];

export default function ProfileScreen() {
  const theme = useAppColors();
  const styles = useAppStyles(createStyles);
  const insets = useSafeAreaInsets();
  const { user, initials, error } = useCurrentUser();
  const [section, setSection] = useState<string | null>(null);
  const [signingOut, setSigningOut] = useState(false);

  async function signOut() {
    if (signingOut) return;
    setSigningOut(true);
    try {
      const token = await getAuthToken();
      if (token) await apiRequest('/logout', { method: 'POST', token });
      await removeAuthToken();
      router.replace('/sign-in');
    } catch {
      Alert.alert('Unable to sign out', 'Please check your connection and try again.');
    } finally {
      setSigningOut(false);
    }
  }

  return (
    <View style={styles.screen}>
      <StatusBar style={theme.status} />
      <View style={[styles.header, { paddingTop: insets.top + 12, paddingLeft: insets.left + 18, paddingRight: insets.right + 18 }]}>
        <Pressable accessibilityRole="button" accessibilityLabel="Go back" onPress={() => router.canGoBack() ? router.back() : router.replace('/dashboard')} style={styles.iconButton}>
          <SymbolView name={icon('arrow.left', 'arrow_back')} size={26} tintColor={theme.onMain} />
        </Pressable>
        <Text accessibilityRole="header" style={styles.headerTitle}>My Profile</Text>
        <Pressable accessibilityRole="button" accessibilityLabel="Settings" onPress={() => setSection('Settings')} style={styles.iconButton}>
          <SymbolView name={icon('gearshape', 'settings')} size={28} tintColor={theme.onMain} />
        </Pressable>
      </View>
      <ScrollView contentInsetAdjustmentBehavior="never" style={styles.scroll} contentContainerStyle={[styles.content, { paddingLeft: insets.left + 24, paddingRight: insets.right + 24 }]}>
        <View style={styles.identity}>
          <View style={styles.avatar}><Text style={styles.initials}>{initials}</Text></View>
          <Text accessibilityRole="header" style={styles.name}>{user?.name || (error ? 'My account' : 'Loading profile…')}</Text>
          <Text style={styles.email}>{user?.email || (error ? 'Unable to load your profile' : ' ')}</Text>
        </View>
        <View style={styles.rows}>
          {rows.map((row) => (
            <Pressable key={row.label} accessibilityRole="button" onPress={() => row.label === 'Billing & Invoices' ? router.push('/billing') : setSection(row.label)} style={({ pressed }) => [styles.row, pressed && styles.pressed]}>
              <SymbolView name={row.icon} size={27} tintColor="#5d6872" />
              <Text style={styles.rowLabel}>{row.label}</Text>
              <SymbolView name={icon('chevron.right', 'chevron_right')} size={20} tintColor="#899298" />
            </Pressable>
          ))}
        </View>
        <Pressable accessibilityRole="button" disabled={signingOut} onPress={signOut} style={({ pressed }) => [styles.signOut, (pressed || signingOut) && styles.pressed]}>
          <SymbolView name={icon('rectangle.portrait.and.arrow.right', 'logout')} size={25} tintColor="#df6555" />
          <Text style={styles.signOutText}>{signingOut ? 'Signing out…' : 'Sign Out'}</Text>
        </Pressable>
      </ScrollView>
      <View style={[styles.navigation, { paddingBottom: insets.bottom + 8, paddingLeft: insets.left, paddingRight: insets.right }]}>
        {tabs.filter(tab => tab.label !== 'Customers' || (!!user && user.role !== 'user')).map((tab) => (
          <Pressable key={tab.label} accessibilityRole="button" accessibilityState={{ selected: tab.label === 'More' }} onPress={() => tab.label === 'Home' ? router.replace('/dashboard') : tab.label === 'Subscriptions' ? router.replace('/subscriptions') : tab.label === 'More' ? router.replace('/more') : tab.label === 'Customers' ? router.replace('/customers') : setSection(tab.label)} style={styles.tab}>
            <SymbolView name={tab.icon} size={25} tintColor={tab.label === 'More' ? theme.main : '#5d6872'} />
            <Text style={[styles.tabLabel, tab.label === 'More' && styles.active]}>{tab.label}</Text>
          </Pressable>
        ))}
      </View>
      <Modal visible={section !== null} transparent animationType="fade" onRequestClose={() => setSection(null)}>
        <View style={styles.scrim}>
          <View accessibilityViewIsModal style={styles.dialog}>
            <Text accessibilityRole="header" style={styles.name}>{section}</Text>
            <Text style={styles.dialogCopy}>{section === 'About LuferaOne' ? 'LuferaOne helps you manage your business, subscriptions, and customers.' : `${section} is not available in the mobile app yet.`}</Text>
            <Pressable accessibilityRole="button" onPress={() => setSection(null)} style={styles.close}><Text style={styles.closeText}>Close</Text></Pressable>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const createStyles = (theme: AppColors) => StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#fff' },
  header: { backgroundColor: theme.main, flexDirection: 'row', alignItems: 'center', paddingBottom: 30, gap: 6 },
  iconButton: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  headerTitle: { flex: 1, color: theme.onMain, fontSize: 23, fontWeight: '500' },
  scroll: { flex: 1, marginTop: -15, borderTopLeftRadius: 55, borderTopRightRadius: 12, backgroundColor: '#fff' },
  content: { paddingTop: 22, paddingBottom: 18, flexGrow: 1 },
  identity: { alignItems: 'center', paddingBottom: 22, gap: 9 },
  avatar: { width: 88, height: 88, borderRadius: 44, backgroundColor: theme.focus ?? '#d5eff3', alignItems: 'center', justifyContent: 'center', marginBottom: 2 },
  initials: { fontSize: 36, fontWeight: '700', color: '#006c7b' },
  name: { fontSize: 21, fontWeight: '600', color: '#162126', textAlign: 'center' },
  email: { fontSize: 17, color: '#505b62', textAlign: 'center' },
  rows: { borderTopWidth: 1, borderTopColor: '#e7edef' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 22, minHeight: 59, paddingVertical: 14, paddingHorizontal: 10, borderBottomWidth: 1, borderBottomColor: '#f0f3f4' },
  rowLabel: { flex: 1, color: theme.buttonText ?? '#182125', fontSize: 18 },
  pressed: { opacity: 0.5 },
  signOut: { flexDirection: 'row', gap: 10, alignItems: 'center', justifyContent: 'center', minHeight: 52, borderWidth: 1, borderColor: '#929a9f', borderRadius: 19, marginTop: 18, padding: 10 },
  signOutText: { color: theme.buttonText ?? '#d85f50', fontSize: 19, fontWeight: '600' },
  navigation: { flexDirection: 'row', borderTopWidth: 1, borderTopColor: '#e7edef', paddingTop: 12, backgroundColor: '#fff' },
  tab: { flex: 1, alignItems: 'center', justifyContent: 'center', minHeight: 48, gap: 5 },
  tabLabel: { fontSize: 11, color: '#5d6872' },
  active: { color: theme.main, fontWeight: '700' },
  scrim: { flex: 1, backgroundColor: '#14222c66', alignItems: 'center', justifyContent: 'center', padding: 28 },
  dialog: { width: '100%', maxWidth: 400, backgroundColor: '#fff', padding: 24, borderRadius: 20, gap: 18 },
  dialogCopy: { fontSize: 16, lineHeight: 24, color: '#505b62', textAlign: 'center' },
  close: { backgroundColor: theme.main, padding: 14, borderRadius: 12, alignItems: 'center' },
  closeText: { color: theme.buttonText ?? theme.onMain, fontSize: 16, fontWeight: '600' },
});
