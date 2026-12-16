import { router } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { SymbolView, type SymbolViewProps } from 'expo-symbols';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { ReactNode } from 'react';

export const teal = '#009e9a';
export function SheetIcon({ name, size = 24, color = teal }: { name: string; size?: number; color?: string }) {
  const ios: Record<string, string> = { arrow_back: 'arrow.left', table_chart: 'tablecells', add: 'plus', chevron_right: 'chevron.right', chat_bubble_outline: 'bubble.left', attach_file: 'paperclip', notifications: 'bell', home: 'house', menu: 'line.3.horizontal', check_circle: 'checkmark.circle.fill', schedule: 'clock', search: 'magnifyingglass', close: 'xmark', person: 'person', lock: 'lock' };
  return <SymbolView name={{ ios: ios[name] || 'tablecells', android: name, web: name } as SymbolViewProps['name']} size={size} tintColor={color} />;
}
export function SheetHeader({ title, subtitle, right, onBack }: { title: string; subtitle?: string; right?: ReactNode; onBack?: () => void }) {
  const insets = useSafeAreaInsets();
  return <View style={[s.header, { paddingTop: insets.top + 12, paddingLeft: insets.left + 16, paddingRight: insets.right + 16 }]}>
    <StatusBar style="light" /><Pressable accessibilityRole="button" accessibilityLabel="Go back" style={s.iconButton} onPress={onBack || (() => router.canGoBack() ? router.back() : router.replace('/dashboard'))}><SheetIcon name="arrow_back" color="#fff" /></Pressable>
    <View style={s.grow}><Text accessibilityRole="header" numberOfLines={1} style={s.headerTitle}>{title}</Text>{subtitle && <Text style={s.headerSubtitle}>{subtitle}</Text>}</View>{right}
  </View>;
}
export function SheetButton({ title, onPress, disabled, secondary = false }: { title: string; onPress: () => void; disabled?: boolean; secondary?: boolean }) {
  return <Pressable accessibilityRole="button" disabled={disabled} onPress={onPress} style={[s.button, secondary && s.secondary, disabled && { opacity: 0.45 }]}><Text style={[s.buttonText, secondary && { color: teal }]}>{title}</Text></Pressable>;
}
export const s = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#f5f9fb' }, header: { backgroundColor: teal, flexDirection: 'row', alignItems: 'center', gap: 12, paddingBottom: 20 }, headerTitle: { color: '#fff', fontWeight: '700', fontSize: 21 }, headerSubtitle: { color: '#d7fffa', fontSize: 12, marginTop: 4 }, iconButton: { minHeight: 44, minWidth: 36, justifyContent: 'center', alignItems: 'center' }, grow: { flex: 1 },
  content: { padding: 18, gap: 14 }, title: { color: '#172d38', fontSize: 19, fontWeight: '700' }, text: { color: '#203944', fontSize: 15 }, muted: { color: '#6c7f88', fontSize: 13 }, card: { backgroundColor: '#fff', padding: 16, borderRadius: 18, borderWidth: 1, borderColor: '#e7eef2', gap: 7 }, row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  input: { backgroundColor: '#fff', borderWidth: 1, borderColor: '#dce6eb', borderRadius: 12, padding: 13, color: '#172d38', fontSize: 15, minHeight: 48 }, button: { backgroundColor: teal, borderRadius: 24, paddingHorizontal: 20, paddingVertical: 14, alignItems: 'center', justifyContent: 'center', minHeight: 48 }, buttonText: { color: '#fff', fontWeight: '700', fontSize: 15 }, secondary: { backgroundColor: '#fff', borderWidth: 1, borderColor: teal }, error: { color: '#a32c38', backgroundColor: '#fff0f0', padding: 12, borderRadius: 12 }, empty: { alignItems: 'center', padding: 35, gap: 12 }, tabs: { flexDirection: 'row', backgroundColor: '#fff', borderBottomWidth: 1, borderColor: '#e6edef' }, tab: { flex: 1, paddingVertical: 16, alignItems: 'center', borderBottomWidth: 3, borderColor: 'transparent' }, activeTab: { borderColor: teal }, tabText: { color: '#54707b', fontWeight: '600', fontSize: 13 }, activeText: { color: teal }, badge: { paddingVertical: 5, paddingHorizontal: 10, borderRadius: 20, backgroundColor: '#e8f9f4' },
});
