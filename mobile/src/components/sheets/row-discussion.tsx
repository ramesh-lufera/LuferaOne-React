import * as DocumentPicker from 'expo-document-picker';
import { useEffect, useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Modal, Platform, ScrollView, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { SheetButton, SheetHeader, SheetIcon, useSheetTheme } from './ui';
import { sheetDate, sheetRequest, type SheetAttachment, type SheetComment } from '../../../services/sheets';
import { downloadSheetAttachment, uploadSheetAttachment } from '../../../services/sheetFiles';

export function SheetRowDiscussion({ sheetId, rowId, title, onClose, onRecordsChange }: { sheetId: number; rowId: string; title: string; onClose: () => void; onRecordsChange: (row: string, type: 'comments' | 'attachments', count: number) => void }) {
  const theme = useSheetTheme();
  const { s } = theme;
  const insets = useSafeAreaInsets();
  const [comments, setComments] = useState<SheetComment[]>([]);
  const [attachments, setAttachments] = useState<SheetAttachment[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [body, setBody] = useState('');
  const [busy, setBusy] = useState(false);
  const [retry, setRetry] = useState(0);
  const path = `/${sheetId}/rows/${encodeURIComponent(rowId)}`;
  useEffect(() => {
    const controller = new AbortController();
    Promise.all([sheetRequest<{ comments: SheetComment[] }>(`${path}/comments`, { signal: controller.signal }), sheetRequest<{ attachments: SheetAttachment[] }>(`${path}/attachments`, { signal: controller.signal })])
      .then(([discussion, files]) => { if (!controller.signal.aborted) { setComments(discussion.comments); setAttachments(files.attachments); onRecordsChange(rowId, 'comments', discussion.comments.length); onRecordsChange(rowId, 'attachments', files.attachments.length); } })
      .catch(failure => { if (!controller.signal.aborted) setError(failure.message || 'Unable to load discussion.'); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [path, rowId, onRecordsChange, retry]);
  async function comment() {
    if (!body.trim() || busy) return;
    setBusy(true); setError('');
    try {
      const { comment: posted } = await sheetRequest<{ comment: SheetComment }>(`${path}/comments`, { method: 'POST', body: JSON.stringify({ body: body.trim() }) });
      setComments(current => [...current, posted]); onRecordsChange(rowId, 'comments', comments.length + 1); setBody('');
    } catch (failure) { setError(failure instanceof Error ? failure.message : 'Unable to add comment.'); }
    finally { setBusy(false); }
  }
  async function attach() {
    if (busy) return;
    setBusy(true); setError('');
    try {
      const result = await DocumentPicker.getDocumentAsync({ copyToCacheDirectory: Platform.OS !== 'android', multiple: false });
      if (result.canceled) return;
      const asset = result.assets[0];
      if ((asset.size || 0) > 20 * 1024 * 1024) throw new Error('Choose a file smaller than 20 MB.');
      const attachment = await uploadSheetAttachment(sheetId, rowId, asset);
      setAttachments(current => [attachment, ...current]); onRecordsChange(rowId, 'attachments', attachments.length + 1);
    } catch (failure) { setError(failure instanceof Error ? failure.message : 'Unable to attach file.'); }
    finally { setBusy(false); }
  }
  async function download(file: SheetAttachment) {
    setBusy(true); setError('');
    try { await downloadSheetAttachment(sheetId, rowId, file); }
    catch (failure) { setError(failure instanceof Error ? failure.message : 'Unable to download file.'); }
    finally { setBusy(false); }
  }
  return <Modal visible animationType="slide" presentationStyle="pageSheet" onRequestClose={() => { if (!busy) onClose(); }}><KeyboardAvoidingView style={s.screen} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
    <SheetHeader title="Comments & Attachments" subtitle={title} onBack={() => { if (!busy) onClose(); }} />
    <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={[s.content, { paddingBottom: insets.bottom + 20 }]}>
      {!!error && <View style={{ gap: 8 }}><Text style={s.error}>{error}</Text><SheetButton title="Refresh discussion" secondary disabled={busy} onPress={() => { setLoading(true); setError(''); setRetry(value => value + 1); }} /></View>}
      {loading && <ActivityIndicator color={theme.main} />}
      {!loading && !comments.length && !error && <View style={s.empty}><SheetIcon name="chat_bubble_outline" size={36} /><Text style={s.muted}>Start the conversation for this row.</Text></View>}
      {comments.map(item => <View key={item.id} style={[s.card, s.row]}><View style={{ width: 42, height: 42, borderRadius: 21, alignItems: 'center', justifyContent: 'center', backgroundColor: theme.focus ?? '#ddf7f4' }}><Text style={{ color: theme.main, fontWeight: '700' }}>{(item.user?.name || '?').split(/\s+/).map(word => word[0]).slice(0, 2).join('')}</Text></View><View style={s.grow}><Text style={[s.text, { fontWeight: '700' }]}>{item.user?.name || 'Team member'}</Text><Text style={[s.muted, { marginVertical: 4 }]}>{sheetDate(item.created_at)}{item.parent_id ? ' · Reply' : ''}</Text><Text style={s.text}>{item.body}</Text></View></View>)}
      <TextInput accessibilityLabel="Add a comment" placeholder="Add a comment…" style={[s.input, { minHeight: 75 }]} multiline maxLength={5000} value={body} editable={!busy && !loading} onChangeText={setBody} /><SheetButton title={busy ? 'Please wait…' : 'Post comment'} disabled={busy || loading || !body.trim()} onPress={() => void comment()} />
      <Text style={[s.title, { marginTop: 12 }]}>Attachments ({attachments.length})</Text>
      {!loading && !attachments.length && <Text style={s.muted}>No files attached to this row.</Text>}
      {attachments.map(file => <View key={file.id} style={[s.card, s.row]}><SheetIcon name="attach_file" /><View style={s.grow}><Text style={s.text}>{file.name}</Text><Text style={s.muted}>{file.size >= 1048576 ? `${(file.size / 1048576).toFixed(1)} MB` : `${Math.ceil(file.size / 1024)} KB`}{file.user?.name ? ` · ${file.user.name}` : ''}</Text></View><SheetButton title="Open" secondary disabled={busy} onPress={() => void download(file)} /></View>)}
      <SheetButton title="＋ Add attachment" secondary disabled={busy || loading} onPress={() => void attach()} /><Text style={s.muted}>Files up to 20 MB. Changes are also visible in the web app.</Text><SheetButton title="Done" disabled={busy} onPress={onClose} />
    </ScrollView>
  </KeyboardAvoidingView></Modal>;
}
