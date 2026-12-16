import { type AppColors, useAppStyles } from '@/hooks/use-app-colors';
import { router, useLocalSearchParams } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { SymbolView } from 'expo-symbols';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import type { ActivityLog } from '../../services/activityLog';

function readRecord(value: string | string[] | undefined): ActivityLog | null {
  try {
    const record = JSON.parse(typeof value === 'string' ? value : '') as ActivityLog;
    if (!record || typeof record.id !== 'number' || typeof record.action !== 'string' || typeof record.module !== 'string' || typeof record.description !== 'string' || typeof record.date_time !== 'string' || typeof record.serial !== 'number' || (record.user_name !== null && typeof record.user_name !== 'string')) return null;
    return record;
  } catch { return null; }
}

export default function ActivityLogDetailsScreen() {
  const styles = useAppStyles(createStyles);
  const insets = useSafeAreaInsets();
  const params = useLocalSearchParams<{ record?: string; timezone?: string }>();
  const record = readRecord(params.record);
  const name = record?.user_name;
  const fields = record ? [
    ['S.No', String(record.serial)], ['Action', record.action], ['Module', record.module],
    ['Description', record.description], ['Performed By', name ? name.charAt(0).toLocaleUpperCase() + name.slice(1) : '—'],
    ['Date & Time', record.date_time], ['Timezone', typeof params.timezone === 'string' && params.timezone ? params.timezone : 'Server timezone'],
  ] : [];
  return <View style={styles.screen}>
    <StatusBar style="dark" />
    <View style={[styles.header, { paddingTop: insets.top + 12, paddingLeft: insets.left + 18, paddingRight: insets.right + 18 }]}>
      <Pressable accessibilityRole="button" accessibilityLabel="Back to Activity Log" onPress={() => router.canGoBack() ? router.back() : router.replace('/activity-log')} style={styles.back}><SymbolView name={{ ios: 'arrow.left', android: 'arrow_back', web: 'arrow_back' }} size={25} tintColor="#263d49" /></Pressable>
      <Text accessibilityRole="header" style={styles.title}>Activity Details</Text>
    </View>
    <ScrollView contentContainerStyle={[styles.content, { paddingLeft: insets.left + 24, paddingRight: insets.right + 24, paddingBottom: insets.bottom + 24 }]}>
      {record ? <>
        <View style={styles.summary}>
          <View style={styles.avatar}><Text style={styles.initial}>{record.module.trim().charAt(0).toLocaleUpperCase() || '?'}</Text></View>
          <Text accessibilityRole="header" style={styles.action}>{record.action}</Text>
          <Text style={styles.module}>{record.module}</Text>
        </View>
        <View style={styles.card}>{fields.map(([label, value]) => <View key={label} style={styles.field}><Text style={styles.label}>{label}</Text><Text selectable style={styles.value}>{value || '—'}</Text></View>)}</View>
      </> : <View style={styles.summary}><Text accessibilityRole="alert" style={styles.value}>This activity is unavailable. Return to Activity Log and select a record.</Text><Pressable accessibilityRole="button" onPress={() => router.replace('/activity-log')} style={styles.button}><Text style={styles.buttonText}>Open Activity Log</Text></Pressable></View>}
    </ScrollView>
  </View>;
}

const createStyles = (theme: AppColors) => StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#fafafd' },
  header: { flexDirection: 'row', alignItems: 'center', paddingBottom: 10, gap: 8, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: '#e0e4e8' },
  back: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }, title: { flex: 1, color: '#202c34', fontSize: 22, fontWeight: '500' },
  content: { paddingTop: 24, gap: 24 }, summary: { alignItems: 'center', gap: 10 },
  avatar: { width: 64, height: 64, borderRadius: 32, backgroundColor: theme.focus ?? '#e4f1f1', alignItems: 'center', justifyContent: 'center' }, initial: { color: '#007b80', fontSize: 30, fontWeight: '700' },
  action: { color: '#202c34', fontSize: 24, fontWeight: '700', textAlign: 'center' }, module: { color: '#697982', fontSize: 16, textAlign: 'center' },
  card: { paddingHorizontal: 20, backgroundColor: '#fff', borderRadius: 16, borderWidth: 1, borderColor: '#e7edef' }, field: { paddingVertical: 16, gap: 6, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: '#e7edef' },
  label: { color: '#697982', fontSize: 13, fontWeight: '600' }, value: { color: '#263d49', fontSize: 16, lineHeight: 24 },
  button: { minHeight: 44, padding: 14, borderRadius: 10, backgroundColor: theme.focus ?? '#e4f4f4' }, buttonText: { color: theme.buttonText ?? '#007b80', fontWeight: '600' },
});
