import { useMemo } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { SheetIcon, useSheetTheme } from './ui';
import type { SheetSummary } from '../../../services/sheets';

export type SheetAction = 'favorite' | 'share' | 'send' | 'duplicate' | 'rename' | 'delete';
type Props = { sheet: SheetSummary | null; favorite: boolean; onClose: () => void; onAction: (action: SheetAction) => void };
export function SheetActionsMenu({ sheet, favorite, onClose, onAction }: Props) {
  const theme = useSheetTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const insets = useSafeAreaInsets();
  const actions: { key: SheetAction; label: string; icon: string }[] = [
    { key: 'favorite', label: favorite ? 'Remove from favorites' : 'Add to favorites', icon: 'star' },
    { key: 'share', label: 'Share', icon: 'group' },
    { key: 'send', label: 'Send', icon: 'mail' },
    { key: 'duplicate', label: 'Duplicate', icon: 'content_copy' },
    { key: 'rename', label: 'Rename', icon: 'drive_file_rename_outline' },
    { key: 'delete', label: 'Delete', icon: 'delete' },
  ];
  return <Modal visible={sheet !== null} transparent animationType="slide" onRequestClose={onClose}>
    <View style={styles.overlay}>
      <Pressable accessibilityRole="button" accessibilityLabel="Close sheet menu" onPress={onClose} style={StyleSheet.absoluteFill} />
      <View accessibilityViewIsModal style={[styles.panel, { paddingBottom: insets.bottom + 12, paddingLeft: insets.left, paddingRight: insets.right }]}>
        <View style={styles.heading}><SheetIcon name="description" size={29} color={theme.main} /><Text accessibilityRole="header" numberOfLines={2} style={styles.title}>{sheet?.name}</Text><Pressable accessibilityRole="button" accessibilityLabel="Close sheet menu" onPress={onClose} style={styles.close}><SheetIcon name="close" color={theme.s.muted.color} size={22} /></Pressable></View>
        <ScrollView bounces={false}>
          {actions.map(action => <Pressable accessibilityRole="button" key={action.key} onPress={() => onAction(action.key)} style={({ pressed }) => [styles.action, pressed && styles.pressed]}>
            <SheetIcon name={action.icon} size={27} color={action.key === 'delete' ? theme.s.error.color : theme.s.text.color} />
            <Text style={[styles.label, action.key === 'delete' && { color: theme.s.error.color }]}>{action.label}</Text>
          </Pressable>)}
        </ScrollView>
      </View>
    </View>
  </Modal>;
}
function createStyles(theme: ReturnType<typeof useSheetTheme>) {
  return StyleSheet.create({
    overlay: { flex: 1, backgroundColor: `${theme.s.text.color}99`, justifyContent: 'flex-end' },
    panel: { maxHeight: '85%', backgroundColor: theme.s.card.backgroundColor, borderTopLeftRadius: 22, borderTopRightRadius: 22, overflow: 'hidden' },
    heading: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingLeft: 23, paddingRight: 10, paddingVertical: 19, borderBottomWidth: 1, borderColor: theme.s.card.borderColor },
    title: { flex: 1, color: theme.s.title.color, fontSize: 21, fontWeight: '700' },
    close: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
    action: { minHeight: 60, paddingHorizontal: 25, paddingVertical: 16, flexDirection: 'row', alignItems: 'center', gap: 19 },
    label: { color: theme.s.text.color, fontSize: 19, flexShrink: 1 },
    pressed: { backgroundColor: theme.focus ?? theme.s.badge.backgroundColor },
  });
}
