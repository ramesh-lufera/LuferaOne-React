import { MorePageLayout } from '@/components/more-page-layout';
import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, Text, View } from 'react-native';
import { SheetRowEditor } from '@/components/sheets/row-editor';
import { SheetButton, SheetHeader, useSheetTheme } from '@/components/sheets/ui';
import { ApiError } from '../../services/api';
import { newSheetRow, saveSheetRow, sheetContent, sheetRequest, type SheetCell, type SheetDetail } from '../../services/sheets';

type Draft = { detail: SheetDetail; index: number; cells: SheetCell[] };
export default function SheetRowEditorPage() {
  const { id, rowId, add } = useLocalSearchParams<{ id: string; rowId?: string; add?: string }>();
  return <RowEditorPage key={`${id}-${rowId}-${add}`} id={id} rowId={rowId} adding={add === '1'} />;
}
function RowEditorPage({ id, rowId, adding }: { id: string; rowId?: string; adding: boolean }) {
  const { s } = useSheetTheme();
  const [draft, setDraft] = useState<Draft | null>(null);
  const [loadError, setLoadError] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [conflict, setConflict] = useState(false);
  const [retry, setRetry] = useState(0);
  const [reminderEnabled, setReminderEnabled] = useState(false);
  const [reminderDate, setReminderDate] = useState('');
  const [reminderNote, setReminderNote] = useState('');
  const mutation = useRef<AbortController | null>(null);
  const close = useCallback(() => { if (router.canGoBack()) router.back(); else router.replace({ pathname: '/sheet-editor', params: { id } }); }, [id]);
  useEffect(() => () => mutation.current?.abort(), []);
  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      try {
        if (!/^[1-9][0-9]*$/.test(id || '')) throw new Error('Invalid sheet.');
        const detail = await sheetRequest<SheetDetail>(`/${id}`, { signal: controller.signal });
        if (controller.signal.aborted) return;
        const content = sheetContent(detail.sheet);
        const index = adding ? content.rows.length : rowId ? content.rows.findIndex(row => row[0].rowId === rowId) : 0;
        if (index < 0) throw new Error('This row was removed. Return to the sheet and select another row.');
        if (adding && index >= 200) throw new Error('This sheet has reached its row limit.');
        const cells = adding ? newSheetRow(content.headers.length) : content.rows[index].map(cell => ({ ...cell }));
        setDraft({ detail, index, cells });
        setReminderEnabled(!!cells[0].reminderAt); setReminderNote(cells[0].reminderNote || '');
        const date = cells[0].reminderAt ? new Date(cells[0].reminderAt) : null;
        setReminderDate(date && Number.isFinite(date.getTime()) ? `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')} ${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}` : '');
      } catch (failure) { if (!controller.signal.aborted) setLoadError(failure instanceof Error ? failure.message : 'Unable to load row.'); }
    }
    void load(); return () => controller.abort();
  }, [id, rowId, adding, retry]);
  async function save() {
    if (!draft || mutation.current || conflict || draft.cells[0].locked) return;
    const content = sheetContent(draft.detail.sheet);
    let reminder: string | null = null;
    if (reminderEnabled) {
      const parts = /^(\d{4})-(\d{2})-(\d{2}) (\d{2}):(\d{2})$/.exec(reminderDate.trim());
      const date = parts ? new Date(Number(parts[1]), Number(parts[2]) - 1, Number(parts[3]), Number(parts[4]), Number(parts[5])) : null;
      if (!date || !Number.isFinite(date.getTime()) || date.getFullYear() !== Number(parts![1]) || date.getMonth() !== Number(parts![2]) - 1 || date.getDate() !== Number(parts![3]) || date.getHours() !== Number(parts![4]) || date.getMinutes() !== Number(parts![5])) { setError('Enter a valid local date and time: YYYY-MM-DD HH:mm.'); return; }
      reminder = date.toISOString();
    }
    const cells = draft.cells.map((cell, column) => column === 0 && !content.columnSettings[0].locked ? { ...cell, reminderAt: reminder, reminderNote: reminderEnabled ? reminderNote.trim() : null } : cell);
    const controller = new AbortController(); mutation.current = controller; setBusy(true); setError('');
    try {
      await saveSheetRow(draft.detail.sheet, draft.index, cells, controller.signal);
      if (!controller.signal.aborted) close();
    } catch (failure) { if (!controller.signal.aborted) { setError(failure instanceof Error ? failure.message : 'Unable to save row.'); if (failure instanceof ApiError && failure.status === 409) setConflict(true); } }
    finally { if (!controller.signal.aborted) { mutation.current = null; setBusy(false); } }
  }
  const refreshActivity = useCallback((row: string, type: 'comments' | 'attachments', count: number) => {
    setDraft(current => current ? { ...current, detail: { ...current.detail, row_activity: { ...current.detail.row_activity, [type]: { ...current.detail.row_activity[type], [row]: count } } } } : current);
  }, []);
  if (!draft) return <MorePageLayout><View style={s.screen}><SheetHeader title="Edit row" onBack={close} /><View style={s.content}>{loadError ? <><Text accessibilityRole="alert" style={s.error}>{loadError}</Text><SheetButton title="Try again" onPress={() => { setLoadError(''); setRetry(value => value + 1); }} /></> : <Text style={s.muted}>Opening row editor…</Text>}</View></View></MorePageLayout>;
  const content = sheetContent(draft.detail.sheet);
  return <MorePageLayout disabled={busy}>
    <SheetRowEditor presentation="screen" index={draft.index} rowCount={content.rows.length} cells={draft.cells} original={content.rows[draft.index]} headers={content.headers} columnSettings={content.columnSettings} sheetId={draft.detail.sheet.id} attachmentCount={draft.detail.row_activity.attachments[draft.cells[0].rowId!] || 0} busy={busy} error={error} conflict={conflict} reminderEnabled={reminderEnabled} reminderDate={reminderDate} reminderNote={reminderNote} onReminderEnabled={setReminderEnabled} onReminderDate={setReminderDate} onReminderNote={setReminderNote} onChange={(column, value) => setDraft(current => current ? { ...current, cells: current.cells.map((cell, index) => index === column ? { ...cell, value } : cell) } : null)} onSave={() => void save()} onClose={close} onReload={() => Alert.alert('Reload row?', 'Your unsaved changes will be discarded.', [{ text: 'Cancel', style: 'cancel' }, { text: 'Reload', onPress: () => { setDraft(null); setError(''); setLoadError(''); setConflict(false); setRetry(value => value + 1); } }])} onRecordsChange={refreshActivity} />
  </MorePageLayout>;
}
