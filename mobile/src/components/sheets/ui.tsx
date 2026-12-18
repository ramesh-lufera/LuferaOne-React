import { useAppColors, useAppStyles, type AppColors } from '@/hooks/use-app-colors';
import { router } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { SymbolView, type SymbolViewProps } from 'expo-symbols';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { ReactNode } from 'react';

const defaultMain = '#009e9a';
export function SheetIcon({ name, size = 24, color }: { name: string; size?: number; color?: string }) {
  const theme = useAppColors();
  const ios: Record<string, string> = { drag_indicator: 'line.3.horizontal', arrow_upward: 'arrow.up', arrow_downward: 'arrow.down', lock_open: 'lock.open', visibility_off: 'eye.slash', alternate_email: 'at', send: 'paperplane', forum: 'bubble.left.and.bubble.right', swap_vert: 'arrow.up.arrow.down', export_notes: 'doc.text', view_column: 'rectangle.split.3x1', help_outline: 'questionmark.circle', ios_share: 'square.and.arrow.up', link: 'link', image: 'photo', location_on: 'mappin.and.ellipse', barcode_scanner: 'barcode.viewfinder', format_indent_decrease: 'decrease.indent', format_indent_increase: 'increase.indent', content_cut: 'scissors', cloud_done: 'checkmark.icloud', arrow_drop_down: 'arrowtriangle.down.fill', auto_awesome: 'sparkles', edit: 'pencil', published_with_changes: 'arrow.trianglehead.2.clockwise.rotate.90', photo_camera: 'camera', vertical_align_top: 'rectangle.topthird.inset.filled', vertical_align_bottom: 'rectangle.bottomthird.inset.filled', content_paste: 'clipboard', expand_less: 'chevron.up', more_vert: 'ellipsis', mail: 'envelope', content_copy: 'plus.square.on.square', drive_file_rename_outline: 'character.cursor.ibeam', delete: 'trash', star: 'star', cloud: 'cloud', group: 'person.2.fill', bar_chart: 'chart.bar.fill', assignment: 'list.clipboard.fill', work: 'briefcase.fill', filter_alt: 'line.3.horizontal.decrease', dashboard: 'square.grid.2x2', description: 'doc.text', more_horiz: 'ellipsis', arrow_back: 'arrow.left', table_chart: 'tablecells', add: 'plus', chevron_right: 'chevron.right', chat_bubble_outline: 'bubble.left', attach_file: 'paperclip', notifications: 'bell', home: 'house', menu: 'line.3.horizontal', check_circle: 'checkmark.circle.fill', schedule: 'clock', search: 'magnifyingglass', close: 'xmark', person: 'person', lock: 'lock' };
  return <SymbolView name={{ ios: ios[name] || 'tablecells', android: name, web: name } as SymbolViewProps['name']} size={size} style={name === 'more_vert' && Platform.OS === 'ios' ? { transform: [{ rotate: '90deg' }] } : undefined} tintColor={color ?? theme.accent ?? defaultMain} />;
}
export function SheetHeader({ title, subtitle, right, onBack }: { title: string; subtitle?: string; right?: ReactNode; onBack?: () => void }) {
  const { s, onMain, status } = useSheetTheme();
  const insets = useSafeAreaInsets();
  return <View style={[s.header, { paddingTop: insets.top + 12, paddingLeft: insets.left + 16, paddingRight: insets.right + 16 }]}>
    <StatusBar style={status} /><Pressable accessibilityRole="button" accessibilityLabel="Go back" style={s.iconButton} onPress={onBack || (() => router.canGoBack() ? router.back() : router.replace('/dashboard'))}><SheetIcon name="arrow_back" color={onMain} /></Pressable>
    <View style={s.grow}><Text accessibilityRole="header" numberOfLines={1} style={s.headerTitle}>{title}</Text>{subtitle && <Text style={s.headerSubtitle}>{subtitle}</Text>}</View>{right}
  </View>;
}
export function SheetButton({ title, onPress, disabled, secondary = false }: { title: string; onPress: () => void; disabled?: boolean; secondary?: boolean }) {
  const { s } = useSheetTheme();
  return <Pressable accessibilityRole="button" disabled={disabled} onPress={onPress} style={[s.button, secondary && s.secondary, disabled && { opacity: 0.45 }]}><Text style={[s.buttonText, secondary && s.secondaryText]}>{title}</Text></Pressable>;
}
export function useSheetTheme() {
  return useAppStyles(createSheetTheme);
}

function createSheetTheme(theme: AppColors) {
  const { focus, onMain, buttonText } = theme;
  const main = theme.accent ?? defaultMain;
  const s = StyleSheet.create({
    screen: { flex: 1, backgroundColor: '#f5f9fb' },
    header: { backgroundColor: main, flexDirection: 'row', alignItems: 'center', gap: 12, paddingBottom: 20 },
    headerTitle: { color: onMain, fontWeight: '700', fontSize: 21 },
    headerSubtitle: { color: theme.accent ? onMain : '#d7fffa', fontSize: 12, marginTop: 4 },
    iconButton: { minHeight: 44, minWidth: 36, justifyContent: 'center', alignItems: 'center' },
    grow: { flex: 1 },
    content: { padding: 18, gap: 14 },
    title: { color: '#172d38', fontSize: 19, fontWeight: '700' },
    text: { color: '#203944', fontSize: 15 },
    muted: { color: '#6c7f88', fontSize: 13 },
    card: { backgroundColor: '#fff', padding: 16, borderRadius: 18, borderWidth: 1, borderColor: '#e7eef2', gap: 7 },
    row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
    input: { backgroundColor: '#fff', borderWidth: 1, borderColor: '#dce6eb', borderRadius: 12, padding: 13, color: '#172d38', fontSize: 15, minHeight: 48 },
    button: { backgroundColor: main, borderRadius: 24, paddingHorizontal: 20, paddingVertical: 14, alignItems: 'center', justifyContent: 'center', minHeight: 48 },
    buttonText: { color: buttonText ?? onMain, fontWeight: '700', fontSize: 15 },
    secondary: { backgroundColor: '#fff', borderWidth: 1, borderColor: main },
    error: { color: '#a32c38', backgroundColor: '#fff0f0', padding: 12, borderRadius: 12 },
    empty: { alignItems: 'center', padding: 35, gap: 12 },
    tabs: { flexDirection: 'row', backgroundColor: '#fff', borderBottomWidth: 1, borderColor: '#e6edef' },
    tab: { flex: 1, paddingVertical: 16, alignItems: 'center', borderBottomWidth: 3, borderColor: 'transparent' },
    activeTab: { borderColor: main },
    tabText: { color: '#54707b', fontWeight: '600', fontSize: 13 },
    secondaryText: { color: buttonText ?? theme.link ?? main },
    activeText: { color: theme.link ?? main },
    badge: { paddingVertical: 5, paddingHorizontal: 10, borderRadius: 20, backgroundColor: focus ?? '#e8f9f4' },
  });
  return { ...theme, main, s };
}
