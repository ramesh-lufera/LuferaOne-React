import * as DocumentPicker from 'expo-document-picker';
import { useEffect, useMemo, useRef, useState, type ComponentRef } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useCurrentUser } from '@/hooks/use-current-user';
import { conversationListPath, conversationPath, sheetContent, sheetConversationRow, sheetDate, sheetRequest, type ConversationScope, type SheetAttachment, type SheetComment, type SheetDetail } from '../../../services/sheets';
import { downloadSheetAttachment, uploadSheetAttachment } from '../../../services/sheetFiles';
import { SheetIcon, useSheetTheme } from './ui';

type Props = { detail: SheetDetail; rowId: string; initialScope: ConversationScope; onClose: () => void; onRecordsChange: (row: string, type: 'comments' | 'attachments', count: number) => void };
export function SheetConversations({ detail, rowId, initialScope, onClose, onRecordsChange }: Props) {
  const theme = useSheetTheme();
  const { s } = theme;
  const styles = useMemo(() => createStyles(theme), [theme]);
  const insets = useSafeAreaInsets();
  const { user, initials } = useCurrentUser();
  const [scope, setScope] = useState<ConversationScope>(initialScope);
  const [data, setData] = useState<{ comments: SheetComment[]; files: SheetAttachment[] } | null>(null);
  const [reply, setReply] = useState<SheetComment | null>(null);
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [retry, setRetry] = useState(0);
  const [mentions, setMentions] = useState(false);
  const action = useRef<AbortController | null>(null);
  const input = useRef<ComponentRef<typeof TextInput>>(null);
  const sheetId = detail.sheet.id;
  const rows = sheetContent(detail.sheet).rows;
  const target = reply?.row_id || (scope === 'Row' ? rowId : sheetConversationRow);
  const body = drafts[target] || '';
  const setBody = (value: string) => setDrafts(current => ({ ...current, [target]: value }));
  const titleFor = (row: string) => {
    if (row === sheetConversationRow) return 'Sheet';
    const index = rows.findIndex(cells => cells[0].rowId === row);
    return index < 0 ? 'Removed row' : `Row ${index + 1}${rows[index][0].value ? `: ${rows[index][0].value}` : ''}`;
  };
  useEffect(() => () => action.current?.abort(), []);
  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      setLoading(true); setError(''); setData(null);
      try {
        const attachmentPath = `/${sheetId}${target === sheetConversationRow ? '' : `/rows/${encodeURIComponent(target)}`}/attachments`;
        const [discussion, files] = await Promise.all([
          sheetRequest<{ comments: SheetComment[] }>(conversationListPath(sheetId, rowId, scope), { signal: controller.signal }),
          sheetRequest<{ attachments: SheetAttachment[] }>(attachmentPath, { signal: controller.signal }),
        ]);
        if (controller.signal.aborted) return;
        setData({ comments: discussion.comments, files: files.attachments });
        if (scope !== 'All') onRecordsChange(scope === 'Row' ? rowId : sheetConversationRow, 'comments', discussion.comments.length);
        onRecordsChange(target, 'attachments', files.attachments.length);
      } catch (failure) { if (!controller.signal.aborted) setError(failure instanceof Error ? failure.message : 'Unable to load conversations.'); }
      finally { if (!controller.signal.aborted) setLoading(false); }
    }
    void load();
    return () => controller.abort();
  }, [sheetId, rowId, scope, target, retry, onRecordsChange]);
  async function perform(task: (signal: AbortSignal) => Promise<void>) {
    if (action.current) return;
    const controller = new AbortController(); action.current = controller; setBusy(true); setError('');
    try { await task(controller.signal); }
    catch (failure) { if (!controller.signal.aborted) setError(failure instanceof Error ? failure.message : 'Unable to save changes.'); }
    finally { if (!controller.signal.aborted) { action.current = null; setBusy(false); } }
  }
  function post() {
    if (!body.trim() || body.trim().length > 5000 || loading || !data) return;
    void perform(async signal => {
      const { comment } = await sheetRequest<{ comment: SheetComment }>(conversationPath(sheetId, target), { method: 'POST', signal, body: JSON.stringify({ body: body.trim(), ...(reply ? { parent_id: reply.id } : {}) }) });
      if (signal.aborted) return;
      setData(current => current ? { ...current, comments: [...current.comments, comment] } : current);
      onRecordsChange(target, 'comments', data.comments.filter(item => (item.row_id || target) === target).length + 1);
      setBody(''); setReply(null); setRetry(value => value + 1);
    });
  }
  function attach() {
    if (loading || !data) return;
    void perform(async signal => {
      const picked = await DocumentPicker.getDocumentAsync({ copyToCacheDirectory: Platform.OS !== 'android', multiple: false });
      if (picked.canceled || signal.aborted) return;
      const asset = picked.assets[0];
      if ((asset.size || 0) > 20 * 1024 * 1024) throw new Error('Choose a file smaller than 20 MB.');
      const file = await uploadSheetAttachment(sheetId, target, asset, signal);
      if (signal.aborted) return;
      setData(current => current ? { ...current, files: [file, ...current.files] } : current);
      onRecordsChange(target, 'attachments', data.files.length + 1);
    });
  }
  const participants = [...new Set([user?.name, ...(data?.comments.map(item => item.user?.name) || [])].filter((name): name is string => !!name))];
  return <Modal visible animationType="slide" presentationStyle="fullScreen" onRequestClose={onClose}>
    <KeyboardAvoidingView style={styles.screen} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
      <View style={[styles.header, { paddingTop: insets.top + 12, paddingLeft: insets.left + 12, paddingRight: insets.right + 18 }]}><Pressable accessibilityRole="button" accessibilityLabel="Back to sheet" onPress={onClose} style={styles.iconButton}><SheetIcon name="arrow_back" color={theme.onMain} size={28} /></Pressable><Text accessibilityRole="header" style={styles.headerTitle}>Conversations</Text></View>
      <View accessibilityRole="tablist" style={styles.tabs}>{(['Row', 'Sheet', 'All'] as const).map(tab => <Pressable key={tab} accessibilityRole="tab" disabled={busy} accessibilityState={{ selected: scope === tab }} onPress={() => { setReply(null); setMentions(false); setScope(tab); }} style={[styles.tab, scope === tab && { borderColor: theme.main }]}><Text style={[styles.tabText, scope === tab && { color: theme.link || theme.main, fontWeight: '600' }]}>{tab}</Text></Pressable>)}</View>
      <Text numberOfLines={2} style={[styles.context, { paddingLeft: insets.left + 18 }]}>{scope === 'Row' ? `${titleFor(rowId)}:` : scope === 'Sheet' ? `${detail.sheet.name}:` : 'All conversations'}</Text>
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={[styles.messages, { paddingLeft: insets.left + 18, paddingRight: insets.right + 18 }]}>
        {loading && <ActivityIndicator color={theme.main} style={styles.loading} />}
        {!!error && <View style={styles.errorBox}><Text accessibilityRole="alert" style={s.error}>{error}</Text><Pressable accessibilityRole="button" disabled={busy} onPress={() => setRetry(value => value + 1)} style={styles.retry}><Text style={styles.link}>Try again</Text></Pressable></View>}
        {!loading && !error && !data?.comments.length && <View style={styles.empty}><View style={styles.illustration}><View style={styles.smallBubble}><SheetIcon name="chat_bubble_outline" size={31} color={theme.main} /></View><SheetIcon name="forum" size={90} color={theme.main} /><View style={styles.dots}><Text style={{ color: theme.main, fontSize: 25 }}>•••</Text></View></View><Text style={styles.emptyText}>Start the conversation</Text></View>}
        {data?.comments.map(item => <View key={item.id} style={[styles.message, !!item.parent_id && styles.replyMessage]}><View style={styles.messageAvatar}><Text style={styles.avatarText}>{(item.user?.name || '?').split(/\s+/).filter(Boolean).slice(0, 2).map(word => word[0]).join('')}</Text></View><View style={styles.messageCopy}><Text style={styles.author}>{item.user?.name || 'Team member'}</Text><Text style={styles.date}>{sheetDate(item.created_at)}{scope === 'All' ? ` · ${titleFor(item.row_id || sheetConversationRow)}` : ''}</Text>{!!item.parent_id && <Text style={styles.replyTo}>Reply to {data.comments.find(parent => parent.id === item.parent_id)?.user?.name || 'comment'}</Text>}<Text selectable style={styles.messageBody}>{item.body}</Text><Pressable accessibilityRole="button" disabled={busy || loading} onPress={() => { setReply(item); input.current?.focus(); }} style={styles.replyButton}><Text style={styles.link}>Reply</Text></Pressable></View></View>)}
        {!!data?.files.length && <View style={styles.files}><Text style={styles.author}>Attachments · {titleFor(target)}</Text>{data.files.map(file => <Pressable key={file.id} accessibilityRole="button" accessibilityLabel={`Open attachment ${file.name}`} disabled={busy} onPress={() => { void perform(async () => { await downloadSheetAttachment(sheetId, target, file); }); }} style={styles.file}><SheetIcon name="attach_file" color={theme.main} size={21} /><Text style={styles.fileName}>{file.name}</Text><Text style={styles.date}>{Math.max(1, Math.ceil(file.size / 1024))} KB</Text></Pressable>)}</View>}
      </ScrollView>
      <View style={[styles.composer, { paddingBottom: insets.bottom + 9, paddingLeft: insets.left + 18, paddingRight: insets.right + 18 }]}>
        {reply && <View style={styles.replyBanner}><Text numberOfLines={1} style={styles.replyBannerText}>Replying to {reply.user?.name || 'comment'}: {reply.body}</Text><Pressable accessibilityRole="button" accessibilityLabel="Cancel reply" disabled={busy} onPress={() => setReply(null)} style={styles.iconButton}><SheetIcon name="close" color={s.text.color} size={18} /></Pressable></View>}
        <View style={styles.composerRow}><View style={styles.avatar}><Text style={styles.avatarText}>{initials}</Text></View><View style={styles.composerCopy}><Text numberOfLines={1} style={styles.author}>{titleFor(target)}:</Text><TextInput ref={input} autoFocus accessibilityLabel="Add a comment" placeholder="Add a comment" placeholderTextColor={s.muted.color} multiline maxLength={5000} value={body} onChangeText={setBody} editable={!busy} style={styles.input} /></View></View>
        {mentions && <ScrollView horizontal keyboardShouldPersistTaps="handled" contentContainerStyle={styles.mentions}>{participants.map(name => <Pressable key={name} accessibilityRole="button" onPress={() => { setBody(`${body}${body && !/\s$/.test(body) ? ' ' : ''}@${name} `); setMentions(false); input.current?.focus(); }} style={styles.mention}><Text style={styles.link}>@{name}</Text></Pressable>)}</ScrollView>}
        <View style={styles.composerActions}><Pressable accessibilityRole="button" accessibilityLabel="Mention a participant" disabled={busy || loading || !data} onPress={() => { if (participants.length) setMentions(value => !value); else { setBody(`${body}@`); input.current?.focus(); } }} style={styles.iconButton}><SheetIcon name="alternate_email" color={s.text.color} size={28} /></Pressable><Pressable accessibilityRole="button" accessibilityLabel="Attach a file" disabled={busy || loading || !data} onPress={attach} style={styles.iconButton}><SheetIcon name="attach_file" color={s.text.color} size={28} /></Pressable><View style={styles.grow} />{busy ? <ActivityIndicator color={theme.main} style={styles.iconButton} /> : <Pressable accessibilityRole="button" accessibilityLabel="Send comment" disabled={loading || !body.trim() || !data} onPress={post} style={styles.iconButton}><SheetIcon name="send" color={body.trim() && data && !loading ? theme.main : s.muted.color} size={29} /></Pressable>}</View>
      </View>
    </KeyboardAvoidingView>
  </Modal>;
}
function createStyles(theme: ReturnType<typeof useSheetTheme>) {
  const { s } = theme;
  return StyleSheet.create({
    screen: { flex: 1, backgroundColor: s.screen.backgroundColor }, header: { flexDirection: 'row', alignItems: 'center', gap: 20, paddingBottom: 18, backgroundColor: theme.main }, headerTitle: { fontSize: 25, fontWeight: '600', color: theme.onMain }, iconButton: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
    tabs: { flexDirection: 'row', backgroundColor: s.card.backgroundColor, paddingHorizontal: 20, borderBottomWidth: 1, borderColor: s.card.borderColor }, tab: { flex: 1, minHeight: 55, alignItems: 'center', justifyContent: 'center', borderBottomWidth: 3, borderColor: 'transparent' }, tabText: { fontSize: 18, color: s.muted.color }, context: { backgroundColor: s.card.backgroundColor, paddingVertical: 15, fontSize: 17, fontWeight: '700', color: s.text.color },
    messages: { flexGrow: 1, gap: 15, paddingTop: 18, paddingBottom: 20 }, loading: { paddingVertical: 20 }, errorBox: { gap: 6 }, retry: { minHeight: 44, justifyContent: 'center' }, link: { fontSize: 14, color: theme.link || theme.main, fontWeight: '600' },
    empty: { flexGrow: 1, minHeight: 180, alignItems: 'center', justifyContent: 'center', gap: 15 }, illustration: { width: 160, height: 160, borderRadius: 80, backgroundColor: theme.focus ?? s.badge.backgroundColor, alignItems: 'center', justifyContent: 'center' }, smallBubble: { position: 'absolute', top: 6, right: 0, opacity: 0.5 }, dots: { position: 'absolute', top: 61, left: 65 }, emptyText: { fontSize: 15, color: s.muted.color },
    message: { flexDirection: 'row', gap: 10, backgroundColor: s.card.backgroundColor, borderRadius: 14, padding: 14 }, replyMessage: { marginLeft: 18, borderLeftWidth: 2, borderColor: theme.main }, messageAvatar: { width: 34, height: 34, borderRadius: 17, backgroundColor: theme.focus ?? s.badge.backgroundColor, alignItems: 'center', justifyContent: 'center' }, messageCopy: { flex: 1, gap: 5 }, author: { fontSize: 16, color: s.title.color, fontWeight: '700' }, date: { fontSize: 11, color: s.muted.color }, replyTo: { fontSize: 12, color: theme.link || theme.main }, messageBody: { fontSize: 15, lineHeight: 23, color: s.text.color }, replyButton: { minHeight: 36, justifyContent: 'center', alignSelf: 'flex-start' },
    files: { gap: 10 }, file: { flexDirection: 'row', alignItems: 'center', gap: 9, backgroundColor: s.card.backgroundColor, padding: 12, borderRadius: 10 }, fileName: { flex: 1, fontSize: 14, color: s.text.color },
    composer: { backgroundColor: s.card.backgroundColor, borderTopLeftRadius: 18, borderTopRightRadius: 18, paddingTop: 17, borderTopWidth: 1, borderColor: s.card.borderColor }, composerRow: { flexDirection: 'row', gap: 12 }, avatar: { width: 38, height: 38, borderRadius: 19, backgroundColor: theme.focus ?? s.badge.backgroundColor, alignItems: 'center', justifyContent: 'center' }, avatarText: { color: theme.focusIcon || theme.main, fontSize: 13, fontWeight: '700' }, composerCopy: { flex: 1 }, input: { minHeight: 72, maxHeight: 140, paddingVertical: 13, color: s.text.color, fontSize: 17, textAlignVertical: 'top' }, composerActions: { flexDirection: 'row', alignItems: 'center', gap: 9, paddingTop: 4 }, grow: { flex: 1 }, replyBanner: { flexDirection: 'row', alignItems: 'center', marginBottom: 8, paddingLeft: 10, borderLeftWidth: 2, borderColor: theme.main }, replyBannerText: { flex: 1, fontSize: 13, color: s.muted.color }, mentions: { gap: 8, paddingVertical: 8 }, mention: { padding: 10, backgroundColor: theme.focus ?? s.badge.backgroundColor, borderRadius: 16 },
  });
}
