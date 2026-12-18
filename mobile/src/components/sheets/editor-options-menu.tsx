import { useEffect, useMemo, useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Switch, Text, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useCurrentUser } from '@/hooks/use-current-user';
import { loadSheetFavorites, storeSheetFavorites } from '../../../services/sheetFavorites';
import { SheetIcon, useSheetTheme } from './ui';

type Props = { visible: boolean; id: number; title: string; attachments: number; conversations: number; refreshedAt: number | null; onClose: () => void; onConversations: () => void; onEditColumns: () => void };
const options = [
  { label: 'Share', icon: 'group' },
  { label: 'Sort', icon: 'swap_vert' },
  { label: 'All attachments', icon: 'attach_file', count: 'attachments' },
  { label: 'All conversations', icon: 'chat_bubble_outline', count: 'conversations' },
  { label: 'Send', icon: 'mail' },
  { label: 'Export / print', icon: 'export_notes' },
  { label: 'Edit columns', icon: 'view_column' },
  { label: 'Add row', icon: 'add' },
  { label: 'Help', icon: 'help_outline' },
] as const;
export function EditorOptionsMenu({ visible, id, title, attachments, conversations, refreshedAt, onClose, onConversations, onEditColumns }: Props) {
  const theme = useSheetTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const { user } = useCurrentUser();
  const [favorites, setFavorites] = useState<{ email: string; ids: number[] } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => {
    let active = true;
    if (visible && user?.email) loadSheetFavorites(user.email).then(ids => {
      if (active) { setFavorites({ email: user.email, ids }); setError(''); }
    }).catch(() => { if (active) setError('Unable to load favorites.'); });
    return () => { active = false; };
  }, [visible, user?.email]);
  async function toggleFavorite(value: boolean) {
    if (busy || !user || favorites?.email !== user.email) return;
    setBusy(true); setError('');
    const ids = value ? [...new Set([...favorites.ids, id])] : favorites.ids.filter(item => item !== id);
    try { await storeSheetFavorites(user.email, ids); setFavorites({ email: user.email, ids }); }
    catch { setError('Unable to save favorites on this device.'); }
    finally { setBusy(false); }
  }
  const counts = { attachments, conversations };
  return <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
    <View style={[styles.overlay, { paddingTop: insets.top + 12, paddingBottom: insets.bottom + 38, paddingRight: insets.right + 9, paddingLeft: insets.left + 12 }]}>
      <Pressable accessibilityRole="button" accessibilityLabel="Close sheet options" style={StyleSheet.absoluteFill} onPress={onClose} />
      <View accessibilityViewIsModal style={[styles.menu, { width: Math.min(400, Math.max(260, width * 0.72)), maxWidth: '100%' }]}>
        <ScrollView bounces={false} contentContainerStyle={styles.content}>
          <Text accessibilityRole="header" style={styles.title}>{title}</Text>
          <View style={styles.option}>
            <SheetIcon name="star" color={theme.s.text.color} size={26} />
            <Text style={styles.label}>Favorite</Text>
            <Switch accessibilityLabel="Favorite sheet" value={favorites?.email === user?.email && !!favorites?.ids.includes(id)} disabled={busy || !user || favorites?.email !== user.email} onValueChange={value => { void toggleFavorite(value); }} trackColor={{ true: theme.main }} style={styles.switch} />
          </View>
          {!!error && <Text accessibilityRole="alert" style={styles.error}>{error}</Text>}
          {options.map(option => <Pressable key={option.label} disabled={option.label !== 'All conversations' && option.label !== 'Edit columns'} onPress={option.label === 'All conversations' ? onConversations : option.label === 'Edit columns' ? onEditColumns : undefined} accessibilityRole="button" accessibilityLabel={option.label} accessibilityState={{ disabled: option.label !== 'All conversations' && option.label !== 'Edit columns' }} style={styles.option}>
            <SheetIcon name={option.icon} color={theme.s.text.color} size={26} />
            <Text style={styles.label}>{option.label}</Text>
            {'count' in option && <Text style={styles.count}>{counts[option.count]}</Text>}
          </Pressable>)}
          <Text style={styles.refreshed}>Last refreshed {refreshedAt ? new Date(refreshedAt).toLocaleString('en-IN', { day: '2-digit', month: '2-digit', year: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false }) : '—'}</Text>
        </ScrollView>
      </View>
    </View>
  </Modal>;
}
function createStyles(theme: ReturnType<typeof useSheetTheme>) {
  return StyleSheet.create({
    overlay: { flex: 1, backgroundColor: `${theme.s.text.color}88`, alignItems: 'flex-end' },
    menu: { maxHeight: '100%', backgroundColor: theme.s.card.backgroundColor, borderRadius: 3, overflow: 'hidden' },
    content: { paddingHorizontal: 18, paddingBottom: 22 },
    title: { color: theme.s.title.color, fontSize: 23, lineHeight: 31, paddingTop: 19, paddingBottom: 22 },
    option: { flexDirection: 'row', minHeight: 55, alignItems: 'center', gap: 13, paddingVertical: 12 },
    label: { color: theme.s.text.color, fontSize: 16, flexShrink: 1 },
    count: { color: theme.link || theme.main, fontSize: 17, fontWeight: '600' },
    switch: { marginLeft: 'auto' },
    error: { color: theme.s.error.color, fontSize: 13, lineHeight: 19 },
    refreshed: { color: theme.s.muted.color, fontSize: 12, textAlign: 'center', paddingTop: 23, lineHeight: 19 },
  });
}
