import { useMemo, useRef, useState, type ComponentRef } from 'react';
import { ActivityIndicator, Alert, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, Switch, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import { SheetButton, SheetIcon, useSheetTheme } from './ui';
import type { SheetCell, SheetColumnSettings } from '../../../services/sheets';

type Props = {
  presentation?: 'screen' | 'modal'; index: number; rowCount: number; cells: SheetCell[]; original: SheetCell[] | undefined;
  headers: string[]; columnSettings: SheetColumnSettings[]; sheetId: number; attachmentCount: number;
  busy: boolean; error: string; conflict: boolean;
  reminderEnabled: boolean; reminderDate: string; reminderNote: string;
  onReminderEnabled: (value: boolean) => void; onReminderDate: (value: string) => void; onReminderNote: (value: string) => void;
  onChange: (column: number, value: string) => void; onSave: () => void; onClose: () => void; onReload: () => void;
  onRecordsChange: (rowId: string, type: 'comments' | 'attachments', count: number) => void;
};
export function SheetRowEditor(props: Props) {
  const theme = useSheetTheme(); const { s } = theme;
  const styles = useMemo(() => createStyles(theme), [theme]);
  const insets = useSafeAreaInsets();
  const [menu, setMenu] = useState(false);
  const [remindersOpen, setRemindersOpen] = useState(false);
  const firstEditable = props.cells[0].locked ? -1 : props.headers.findIndex((_, index) => !props.columnSettings[index]?.locked);
  const [focused, setFocused] = useState(firstEditable);
  const inputs = useRef<Record<number, ComponentRef<typeof TextInput> | null>>({});
  const existing = props.index < props.rowCount;
  const readonly = props.busy || props.conflict || !!props.cells[0].locked;
  function close() {
    if (props.busy) return;
    const changed = JSON.stringify(props.cells) !== JSON.stringify(props.original) || props.reminderEnabled !== !!props.original?.[0].reminderAt || (props.reminderEnabled && props.reminderNote !== (props.original?.[0].reminderNote || '')) || (props.reminderEnabled && props.reminderDate !== localDate(props.original?.[0].reminderAt));
    if (!changed && existing) { props.onClose(); return; }
    Alert.alert('Unsaved changes', 'Save your row changes before leaving?', [
      { text: 'Keep editing', style: 'cancel' },
      { text: 'Discard', style: 'destructive', onPress: props.onClose },
      ...(!props.conflict && !props.cells[0].locked ? [{ text: 'Save', onPress: props.onSave }] : []),
    ]);
  }
  function fieldOptions(column: number) {
    if (readonly || props.columnSettings[column]?.locked) return;
    Alert.alert(props.headers[column], 'Cell options', [
      { text: 'Edit value', onPress: () => inputs.current[column]?.focus() },
      { text: 'Clear value', onPress: () => { props.onChange(column, ''); inputs.current[column]?.focus(); } },
      { text: 'Cancel', style: 'cancel' },
    ]);
  }
  const editor = <KeyboardAvoidingView style={styles.screen} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
      <View style={[styles.header, { paddingTop: insets.top + 10, paddingLeft: insets.left + 10, paddingRight: insets.right + 8 }]}>
        <Pressable accessibilityRole="button" accessibilityLabel="Back to sheet" disabled={props.busy} onPress={close} style={styles.iconButton}><SheetIcon name="arrow_back" size={28} color={theme.onMain} /></Pressable>
        <Text accessibilityRole="header" numberOfLines={1} style={styles.title}>Row {props.index + 1} of {Math.max(props.rowCount, props.index + 1)}</Text>
        <Pressable accessibilityRole="button" accessibilityLabel="Camera" accessibilityState={{ disabled: true }} disabled style={styles.iconButton}><SheetIcon name="photo_camera" size={27} color={theme.onMain} /></Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel={`Row attachments, ${props.attachmentCount}`} disabled={props.busy || !existing} onPress={() => router.push({ pathname: '/sheet-attachments', params: { id: String(props.sheetId), rowId: props.cells[0].rowId! } })} style={styles.attachmentButton}><SheetIcon name="attach_file" size={27} color={theme.onMain} /><Text style={styles.attachmentCount}>{props.attachmentCount}</Text></Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel="Row editor options" disabled={props.busy} onPress={() => setMenu(true)} style={styles.iconButton}><SheetIcon name="more_vert" size={27} color={theme.onMain} /></Pressable>
      </View>
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingBottom: insets.bottom + 25 }}>
        {props.busy && <ActivityIndicator color={theme.main} style={styles.notice} />}
        {!!props.cells[0].locked && <Text style={[s.error, styles.notice]}>This row is locked. Unlock it before editing.</Text>}
        {!!props.error && <Text accessibilityRole="alert" style={[s.error, styles.notice]}>{props.error}</Text>}
        {props.conflict && <View style={styles.notice}><SheetButton title="Reload latest sheet" secondary onPress={props.onReload} /></View>}
        {props.headers.map((header, column) => <View key={column} style={[styles.field, { paddingLeft: insets.left + 12, paddingRight: insets.right + 6 }]}>
          <Text numberOfLines={3} style={styles.label}>{header}</Text>
          <TextInput ref={value => { inputs.current[column] = value; }} autoFocus={column === firstEditable} accessibilityLabel={header} value={props.cells[column]?.value || ''} maxLength={2000} multiline editable={!readonly && !props.columnSettings[column]?.locked} onChangeText={value => props.onChange(column, value)} onFocus={() => setFocused(column)} onBlur={() => setFocused(-1)} style={[styles.input, focused === column && { borderBottomColor: theme.main, borderBottomWidth: 2 }]} selectionColor={theme.main} />
          <Pressable accessibilityRole="button" accessibilityLabel={`Options for ${header}`} disabled={readonly || !!props.columnSettings[column]?.locked} onPress={() => fieldOptions(column)} style={styles.fieldMenu}><SheetIcon name={props.columnSettings[column]?.locked ? 'lock' : 'more_vert'} size={24} color={s.muted.color} /></Pressable>
        </View>)}
        {remindersOpen && <View style={[s.card, styles.notice]}>
          <View style={[s.row, { justifyContent: 'space-between' }]}><Text style={s.title}>Reminder</Text><Switch accessibilityLabel="Enable row reminder" value={props.reminderEnabled} disabled={readonly || !!props.columnSettings[0]?.locked} trackColor={{ true: theme.main }} onValueChange={props.onReminderEnabled} /></View>
          {props.reminderEnabled && <><Text style={s.muted}>Local date and time (YYYY-MM-DD HH:mm)</Text><TextInput accessibilityLabel="Reminder date and time" placeholder="2026-12-20 10:00" placeholderTextColor={s.muted.color} style={s.input} value={props.reminderDate} editable={!readonly && !props.columnSettings[0]?.locked} onChangeText={props.onReminderDate} /><TextInput accessibilityLabel="Reminder note" maxLength={1000} placeholder="Reminder note" placeholderTextColor={s.muted.color} style={s.input} value={props.reminderNote} editable={!readonly && !props.columnSettings[0]?.locked} onChangeText={props.onReminderNote} multiline /></>}
        </View>}
        <View style={styles.saveArea}><SheetButton title={props.busy ? 'Saving…' : 'Save row'} disabled={readonly} onPress={props.onSave} /></View>
      </ScrollView>
      <Modal visible={menu} transparent animationType="fade" onRequestClose={() => setMenu(false)}>
        <View style={[styles.menuOverlay, { paddingTop: insets.top + 14, paddingRight: insets.right + 10 }]}><Pressable accessibilityRole="button" accessibilityLabel="Close row options" onPress={() => setMenu(false)} style={StyleSheet.absoluteFill} /><View accessibilityViewIsModal style={styles.menu}>
          <Pressable accessibilityRole="button" disabled={readonly} onPress={() => { setMenu(false); props.onSave(); }} style={styles.menuItem}><SheetIcon name="check_circle" color={theme.main} /><Text style={s.text}>Save row</Text></Pressable>
          <Pressable accessibilityRole="button" onPress={() => { setMenu(false); setRemindersOpen(value => !value); }} style={styles.menuItem}><SheetIcon name="schedule" color={theme.main} /><Text style={s.text}>Reminder</Text></Pressable>
          <Pressable accessibilityRole="button" onPress={() => { setMenu(false); close(); }} style={styles.menuItem}><SheetIcon name="arrow_back" color={theme.main} /><Text style={s.text}>Back to sheet</Text></Pressable>
        </View></View>
      </Modal>
    </KeyboardAvoidingView>;
  return props.presentation === 'screen' ? editor : <Modal visible animationType="slide" presentationStyle="fullScreen" onRequestClose={close}>{editor}</Modal>;
}
function localDate(value?: string | null) {
  if (!value) return '';
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return '';
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')} ${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
}
function createStyles(theme: ReturnType<typeof useSheetTheme>) {
  const { s } = theme;
  return StyleSheet.create({
    screen: { flex: 1, backgroundColor: s.screen.backgroundColor }, header: { flexDirection: 'row', alignItems: 'center', gap: 5, backgroundColor: theme.main, paddingBottom: 14 }, iconButton: { width: 40, height: 48, alignItems: 'center', justifyContent: 'center' }, title: { flex: 1, color: theme.onMain, fontSize: 23, fontWeight: '500', marginLeft: 8 }, attachmentButton: { minWidth: 40, height: 53, alignItems: 'center', justifyContent: 'center' }, attachmentCount: { color: theme.onMain, fontSize: 12 },
    field: { flexDirection: 'row', alignItems: 'center', gap: 9, minHeight: 63, borderBottomWidth: 1, borderColor: s.input.borderColor, backgroundColor: s.card.backgroundColor, paddingVertical: 10 }, label: { width: '32%', fontSize: 16, lineHeight: 23, color: s.text.color }, input: { flex: 1, minHeight: 42, maxHeight: 180, paddingHorizontal: 2, paddingVertical: 8, color: s.text.color, fontSize: 16, borderBottomWidth: 1, borderBottomColor: s.input.borderColor }, fieldMenu: { width: 34, height: 44, alignItems: 'center', justifyContent: 'center' },
    notice: { margin: 16 }, saveArea: { padding: 18 }, menuOverlay: { flex: 1, backgroundColor: `${s.text.color}77`, alignItems: 'flex-end' }, menu: { width: 235, backgroundColor: s.card.backgroundColor, borderRadius: 8, paddingVertical: 6 }, menuItem: { minHeight: 55, paddingHorizontal: 17, flexDirection: 'row', alignItems: 'center', gap: 13 },
  });
}
