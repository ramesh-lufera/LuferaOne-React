import { useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActivityIndicator, Alert, KeyboardAvoidingView, Modal, Platform, Pressable, RefreshControl, ScrollView, Switch, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { SheetButton, SheetHeader, SheetIcon, useSheetTheme } from '@/components/sheets/ui';
import { SheetRowDiscussion } from '@/components/sheets/row-discussion';
import { ApiError } from '../../services/api';
import { newSheetRow, saveSheetRow, sheetContent, sheetDate, sheetRequest, type SheetCell, type SheetDetail } from '../../services/sheets';

type Tab = 'Sheet' | 'Comments' | 'Reminders';
export default function SheetEditorScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const theme = useSheetTheme();
  const { s } = theme;
  const insets = useSafeAreaInsets();
  const [detail, setDetail] = useState<SheetDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [revision, setRevision] = useState(0);
  const [tab, setTab] = useState<Tab>('Sheet');
  const [selected, setSelected] = useState<string | null>(null);
  const [edit, setEdit] = useState<{ index: number; cells: SheetCell[] } | null>(null);
  const [discussion, setDiscussion] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [editError, setEditError] = useState('');
  const [conflict, setConflict] = useState(false);
  const [reminderDate, setReminderDate] = useState('');
  const [reminderNote, setReminderNote] = useState('');
  const [reminderEnabled, setReminderEnabled] = useState(false);
  useFocusEffect(useCallback(() => {
    void revision;
    const controller = new AbortController(); setLoading(true); setError('');
    if (!/^\d+$/.test(id || '')) { setError('Invalid sheet.'); setLoading(false); return; }
    sheetRequest<SheetDetail>(`/${id}`, { signal: controller.signal })
      .then(data => { if (!controller.signal.aborted) { setDetail(data); setConflict(false); } })
      .catch(failure => { if (!controller.signal.aborted) setError(failure.message || 'Unable to open sheet.'); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [id, revision]));
  const content = detail ? sheetContent(detail.sheet) : null;
  const rows = content?.rows || [];
  const statusColumn = content?.headers.findIndex(header => /^(status|state)$/i.test(header.trim())) ?? -1;
  const completed = statusColumn < 0 ? null : rows.filter(row => /^(done|completed|complete)$/i.test(row[statusColumn]?.value?.trim() || '')).length;
  const pending = statusColumn < 0 ? null : rows.filter(row => /^pending$/i.test(row[statusColumn]?.value?.trim() || '')).length;
  const comments = Object.values(detail?.row_activity.comments || {}).reduce((sum, count) => sum + Number(count), 0);
  const reminders = rows.filter(row => row[0].reminderAt);
  const activeRow = rows.find(row => row[0].rowId === selected);
  function openEditor(index: number) {
    if (!content) return;
    const cells = index < rows.length ? rows[index].map(cell => ({ ...cell })) : newSheetRow(content.headers.length);
    setEdit({ index, cells }); setEditError(''); setConflict(false);
    const date = cells[0].reminderAt ? new Date(cells[0].reminderAt) : null;
    setReminderDate(date && Number.isFinite(date.getTime()) ? `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')} ${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}` : '');
    setReminderEnabled(Boolean(cells[0].reminderAt)); setReminderNote(cells[0].reminderNote || '');
  }
  async function save() {
    if (!edit || !detail || !content || saving || conflict) return;
    setEditError('');
    let reminder: string | null = null;
    if (reminderEnabled) {
      const match = /^(\d{4})-(\d{2})-(\d{2}) (\d{2}):(\d{2})$/.exec(reminderDate.trim());
      const date = match ? new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]), Number(match[4]), Number(match[5])) : null;
      if (!date || !Number.isFinite(date.getTime()) || date.getFullYear() !== Number(match![1]) || date.getMonth() !== Number(match![2]) - 1 || date.getDate() !== Number(match![3]) || date.getHours() !== Number(match![4]) || date.getMinutes() !== Number(match![5])) { setEditError('Enter a valid local date and time: YYYY-MM-DD HH:mm.'); return; }
      reminder = date.toISOString();
    }
    const cells = edit.cells.map((cell, column) => column === 0 && !edit.cells[0].locked ? { ...cell, reminderAt: reminder, reminderNote: reminderEnabled ? reminderNote.trim() : null } : cell);
    setSaving(true);
    try {
      const sheet = await saveSheetRow(detail.sheet, edit.index, cells);
      setDetail(current => current ? { ...current, sheet } : current); setSelected(cells[0].rowId!); setEdit(null);
    } catch (failure) {
      setEditError(failure instanceof Error ? failure.message : 'Unable to save row.');
      if (failure instanceof ApiError && failure.status === 409) setConflict(true);
    } finally { setSaving(false); }
  }
  const refreshActivity = useCallback((rowId: string, type: 'comments' | 'attachments', count: number) => {
    setDetail(current => current ? { ...current, row_activity: { ...current.row_activity, [type]: { ...current.row_activity[type], [rowId]: count } } } : current);
  }, []);
  return <View style={s.screen}>
    <SheetHeader title={detail?.sheet.name || 'Sheet'} subtitle="View, edit & collaborate" right={<SheetIcon name="table_chart" color={theme.onMain} size={30} />} />
    {loading ? <ActivityIndicator color={theme.main} style={{ margin: 30 }} /> : error ? <View style={s.content}><Text style={s.error}>{error}</Text><SheetButton title="Retry" onPress={() => setRevision(value => value + 1)} /></View> : detail && content && <>
      <View style={[s.row, { padding: 14, gap: 9 }]}>{[{ label: 'Total Rows', value: rows.length, color: '#e5f3fd', icon: 'table_chart' }, { label: 'Completed', value: completed ?? '—', color: '#e9f9ee', icon: 'check_circle' }, { label: 'Pending', value: pending ?? '—', color: '#fff1e3', icon: 'schedule' }].map(metric => <View key={metric.label} style={{ flex: 1, alignItems: 'center', gap: 7, backgroundColor: theme.focus ?? metric.color, borderRadius: 18, paddingVertical: 16 }}><SheetIcon name={metric.icon} color={theme.focusIcon ?? theme.main} /><Text style={[s.title, { fontSize: 23 }]}>{metric.value}</Text><Text style={[s.muted, { fontSize: 12 }]}>{metric.label}</Text></View>)}</View>
      <View style={s.tabs}>{(['Sheet', 'Comments', 'Reminders'] as const).map(label => <Pressable accessibilityRole="tab" accessibilityState={{ selected: tab === label }} key={label} style={[s.tab, tab === label && s.activeTab]} onPress={() => setTab(label)}><Text style={[s.tabText, tab === label && s.activeText]}>{label}{label === 'Comments' ? ` (${comments})` : label === 'Reminders' ? ` (${reminders.length})` : ''}</Text></Pressable>)}</View>
      <ScrollView contentContainerStyle={{ padding: 16, gap: 13, paddingBottom: insets.bottom + 20 }} refreshControl={<RefreshControl refreshing={loading} onRefresh={() => setRevision(value => value + 1)} tintColor={theme.main} colors={[theme.main]} />}>
        {tab === 'Sheet' && <>
          <Text style={s.muted}>Tap a row to select it. Tap again to edit.</Text>
          <ScrollView horizontal><View style={{ backgroundColor: '#fff', borderRadius: 14, overflow: 'hidden' }}>
            <View style={[s.row, { backgroundColor: theme.focus ?? '#eaf0f4', gap: 0 }]}><Text style={{ width: 42, padding: 12, color: '#59707b' }}>#</Text>{content.headers.map((header, index) => <Text key={index} style={{ width: index === 0 ? 190 : 150, padding: 12, fontWeight: '700', color: '#314b58' }}>{header}</Text>)}</View>
            {rows.map((row, index) => <Pressable key={row[0].rowId} accessibilityRole="button" accessibilityLabel={`Row ${index + 1}: ${row[0].value || 'Empty row'}`} style={[s.row, { gap: 0, minHeight: 54, borderTopWidth: 1, borderColor: '#edf2f5', backgroundColor: selected === row[0].rowId ? theme.focus ?? '#e5f8f5' : '#fff' }]} onPress={() => selected === row[0].rowId ? openEditor(index) : setSelected(row[0].rowId!)}>
              <Text style={{ width: 42, padding: 12, color: '#71838b' }}>{index + 1}</Text>{content.headers.map((_, column) => { const cell = row[column]; return <View key={column} style={{ width: column === 0 ? 190 : 150, padding: 12 }}><Text numberOfLines={2} style={{ color: cell?.color || '#203944', backgroundColor: cell?.backgroundColor, fontWeight: cell?.bold ? '700' : '400', fontStyle: cell?.italic ? 'italic' : 'normal', textAlign: cell?.textAlign, textDecorationLine: cell?.strikethrough ? 'line-through' : cell?.underline ? 'underline' : 'none' }}>{cell?.value || '—'}{column === 0 && row[0].locked ? ' 🔒' : ''}</Text></View>; })}
            </Pressable>)}
          </View></ScrollView>
          <SheetButton title="＋ Add Row" secondary disabled={rows.length >= 200} onPress={() => openEditor(rows.length)} />
          {activeRow && <View style={s.card}><Text style={s.title}>{activeRow[0].value || `Row ${rows.indexOf(activeRow) + 1}`}</Text><View style={s.row}><View style={s.grow}><SheetButton title="Edit row" secondary onPress={() => openEditor(rows.indexOf(activeRow))} /></View><View style={s.grow}><SheetButton title="Comments & files" onPress={() => setDiscussion(selected)} /></View></View></View>}
        </>}
        {tab === 'Comments' && <><Text style={s.muted}>Comments and attachments belong to a row.</Text>{rows.map((row, index) => <Pressable key={row[0].rowId} style={[s.card, s.row]} onPress={() => setDiscussion(row[0].rowId!)}><SheetIcon name="chat_bubble_outline" /><View style={s.grow}><Text style={s.text}>{row[0].value || `Row ${index + 1}`}</Text><Text style={s.muted}>{detail.row_activity.comments[row[0].rowId!] || 0} comments · {detail.row_activity.attachments[row[0].rowId!] || 0} attachments</Text></View><SheetIcon name="chevron_right" /></Pressable>)}</>}
        {tab === 'Reminders' && <><View style={[s.card, s.row, { backgroundColor: theme.focus ?? '#e4f3ff' }]}><SheetIcon name="schedule" color={theme.focusIcon ?? theme.main} size={38} /><View><Text style={[s.title]}>{reminders.length} Reminders</Text><Text style={[s.muted]}>Row reminders shared with your web workspace</Text></View></View>{!reminders.length && <View style={s.empty}><Text style={s.title}>Stay on track</Text><Text style={s.muted}>Edit a row to set its reminder date and note.</Text></View>}{reminders.map(row => <Pressable key={row[0].rowId} style={[s.card, s.row]} onPress={() => openEditor(rows.indexOf(row))}><SheetIcon name="notifications" /><View style={s.grow}><Text style={s.title}>{row[0].value || 'Untitled row'}</Text>{!!row[0].reminderNote && <Text style={s.text}>{row[0].reminderNote}</Text>}<Text style={s.muted}>Due: {sheetDate(row[0].reminderAt!)}</Text></View><SheetIcon name="chevron_right" /></Pressable>)}</>}
      </ScrollView>
    </>}
    <Modal visible={!!edit} animationType="slide" presentationStyle="pageSheet" onRequestClose={() => { if (!saving) setEdit(null); }}><KeyboardAvoidingView style={s.screen} behavior={Platform.OS === 'ios' ? 'padding' : undefined}><SheetHeader onBack={() => { if (!saving) setEdit(null); }} title={edit && edit.index >= rows.length ? 'Add New Row' : 'Edit Row'} right={<Pressable accessibilityRole="button" accessibilityLabel="Close row editor" disabled={saving} onPress={() => setEdit(null)} style={s.iconButton}><SheetIcon name="close" color={theme.onMain} /></Pressable>} /><ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={[s.content, { paddingBottom: insets.bottom + 25 }]}>
      {edit?.cells[0].locked && <Text style={s.error}>This row is locked in the web app. Unlock it there before editing.</Text>}
      {content?.headers.map((header, column) => <View key={column} style={{ gap: 7 }}><Text style={[s.text, { fontWeight: '600' }]}>{header}</Text><TextInput accessibilityLabel={header} style={s.input} value={edit?.cells[column]?.value || ''} maxLength={2000} editable={!saving && !edit?.cells[0].locked && !conflict} multiline onChangeText={value => setEdit(current => current ? { ...current, cells: current.cells.map((cell, index) => index === column ? { ...cell, value } : cell) } : null)} /></View>)}
      <View style={[s.row, { justifyContent: 'space-between' }]}><Text style={s.title}>Reminder</Text><Switch accessibilityLabel="Enable row reminder" value={reminderEnabled} disabled={saving || edit?.cells[0].locked || conflict} trackColor={{ true: theme.main }} onValueChange={setReminderEnabled} /></View>
      {reminderEnabled && <><Text style={s.muted}>Local date and time (YYYY-MM-DD HH:mm)</Text><TextInput accessibilityLabel="Reminder date and time" placeholder="2026-12-20 10:00" style={s.input} value={reminderDate} editable={!saving && !edit?.cells[0].locked && !conflict} onChangeText={setReminderDate} /><TextInput accessibilityLabel="Reminder note" maxLength={1000} placeholder="Reminder note" style={s.input} value={reminderNote} editable={!saving && !edit?.cells[0].locked && !conflict} onChangeText={setReminderNote} multiline /></>}
      {!!editError && <Text style={s.error}>{editError}</Text>}
      {conflict && <SheetButton title="Reload latest sheet" secondary onPress={() => Alert.alert('Reload sheet?', 'Your unsaved row changes will be discarded.', [{ text: 'Keep editing', style: 'cancel' }, { text: 'Reload', onPress: () => { setEdit(null); setRevision(value => value + 1); } }])} />}
      <View style={s.row}><View style={s.grow}><SheetButton title="Cancel" secondary disabled={saving} onPress={() => setEdit(null)} /></View><View style={s.grow}><SheetButton title={saving ? 'Saving…' : 'Save Row'} disabled={saving || !!edit?.cells[0].locked || conflict} onPress={() => void save()} /></View></View>
    </ScrollView></KeyboardAvoidingView></Modal>
    {discussion && detail && <SheetRowDiscussion sheetId={detail.sheet.id} rowId={discussion} title={rows.find(row => row[0].rowId === discussion)?.[0].value || 'Row discussion'} onClose={() => setDiscussion(null)} onRecordsChange={refreshActivity} />}
  </View>;
}
