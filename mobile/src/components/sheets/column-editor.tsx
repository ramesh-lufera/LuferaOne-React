import { useMemo, useState } from 'react';
import { Alert, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, Switch, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { sheetContent, type ColumnAction, type Sheet } from '../../../services/sheets';
import { SheetButton, SheetHeader, SheetIcon, useSheetTheme } from './ui';

type Props = { sheet: Sheet; busy: boolean; error: string; onAction: (action: ColumnAction) => Promise<boolean>; onClose: () => void; onReload: () => void };
export function SheetColumnEditor({ sheet, busy, error, onAction, onClose, onReload }: Props) {
  const theme = useSheetTheme(); const { s } = theme;
  const styles = useMemo(() => createStyles(theme), [theme]);
  const insets = useSafeAreaInsets();
  const content = sheetContent(sheet);
  const structuralLock = content.rows.some(row => row[0].locked) || content.columnSettings.some(item => item.locked);
  const [newName, setNewName] = useState('');
  return <Modal visible animationType="slide" presentationStyle="fullScreen" onRequestClose={() => { if (!busy) onClose(); }}><KeyboardAvoidingView style={s.screen} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
    <SheetHeader title="Edit columns" onBack={() => { if (!busy) onClose(); }} />
    <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={[s.content, { paddingBottom: insets.bottom + 24 }]}>
      <Text style={s.muted}>Rename, resize, lock or show columns. The primary column keeps row identities and cannot be deleted.</Text>
      {!!error && <View style={{ gap: 10 }}><Text accessibilityRole="alert" style={s.error}>{error}</Text><SheetButton title="Reload latest sheet" secondary disabled={busy} onPress={onReload} /></View>}
      {content.headers.map((name, index) => <ColumnFields key={`${index}-${name}`} index={index} name={name} width={content.columnWidths[index]} hidden={!!content.columnSettings[index].hidden} locked={!!content.columnSettings[index].locked} busy={busy} canDelete={index > 0 && !structuralLock} onAction={onAction} onDelete={() => Alert.alert('Delete column?', `Delete “${name}” and all of its cell values? This cannot be undone.`, [{ text: 'Cancel', style: 'cancel' }, { text: 'Delete', style: 'destructive', onPress: () => { void onAction({ type: 'delete', index }); } }])} />)}

      {structuralLock && <Text style={s.muted}>Unlock rows and columns before adding or deleting columns.</Text>}
      <View style={s.card}><Text style={s.title}>New column</Text><TextInput accessibilityLabel="New column name" placeholder="Column name" placeholderTextColor={s.muted.color} maxLength={255} editable={!busy && !structuralLock} value={newName} onChangeText={setNewName} style={s.input} /><SheetButton title="Add column" disabled={busy || structuralLock || content.headers.length >= 51 || !newName.trim()} onPress={() => { void onAction({ type: 'add', name: newName }).then(saved => { if (saved) setNewName(''); }); }} /></View>
      <Pressable accessibilityRole="button" disabled={busy} onPress={onClose} style={styles.done}><Text style={s.activeText}>Done</Text></Pressable>
    </ScrollView>
  </KeyboardAvoidingView></Modal>;
}
function ColumnFields({ index, name, width, hidden, locked, busy, canDelete, onAction, onDelete }: { index: number; name: string; width: number; hidden: boolean; locked: boolean; busy: boolean; canDelete: boolean; onAction: Props['onAction']; onDelete: () => void }) {
  const theme = useSheetTheme(); const { s } = theme;
  const [draft, setDraft] = useState(name); const [draftWidth, setDraftWidth] = useState(String(width));
  return <View style={s.card}>
    <Text style={s.title}>{index === 0 ? 'Primary column' : `Column ${index + 1}`}</Text>
    <TextInput accessibilityLabel={`Name for column ${index + 1}`} maxLength={255} editable={!busy} value={draft} onChangeText={setDraft} style={s.input} />
    <SheetButton title="Save name" secondary disabled={busy || !draft.trim() || draft.trim() === name} onPress={() => { void onAction({ type: 'rename', index, name: draft }); }} />
    <Text style={s.text}>Width (120–1200)</Text><TextInput accessibilityLabel={`Width for column ${index + 1}`} keyboardType="number-pad" maxLength={4} editable={!busy} value={draftWidth} onChangeText={setDraftWidth} style={s.input} /><SheetButton title="Save width" secondary disabled={busy || Number(draftWidth) === width} onPress={() => { void onAction({ type: 'resize', index, width: Number(draftWidth) }); }} />
    <View style={[s.row, { justifyContent: 'space-between' }]}><Text style={s.text}>Visible</Text><Switch accessibilityLabel={`Show column ${index + 1}`} value={!hidden} disabled={busy} onValueChange={() => { void onAction({ type: 'hide', index }); }} trackColor={{ true: theme.main }} /></View>
    <View style={[s.row, { justifyContent: 'space-between' }]}><Text style={s.text}>Locked</Text><Switch accessibilityLabel={`Lock column ${index + 1}`} value={locked} disabled={busy} onValueChange={() => { void onAction({ type: 'lock', index }); }} trackColor={{ true: theme.main }} /></View>
    {index > 0 && <Pressable accessibilityRole="button" accessibilityLabel={`Delete column ${index + 1}`} disabled={busy || !canDelete} onPress={onDelete} style={[s.row, { minHeight: 44, opacity: canDelete ? 1 : 0.5 }]}><SheetIcon name="delete" color={s.error.color} size={22} /><Text style={{ color: s.error.color }}>Delete column</Text></Pressable>}
  </View>;
}
function createStyles(theme: ReturnType<typeof useSheetTheme>) { return StyleSheet.create({ done: { minHeight: 48, alignItems: 'center', justifyContent: 'center', borderColor: theme.main, borderWidth: 1, borderRadius: 20 } }); }
