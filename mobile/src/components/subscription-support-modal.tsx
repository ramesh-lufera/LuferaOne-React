import { type AppColors, useAppStyles } from '@/hooks/use-app-colors';
import { useEffect, useRef, useState } from 'react';
import { KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';

import { useCurrentUser } from '@/hooks/use-current-user';
import { ApiError } from '../../services/api';
import { subscriptionRequest } from '../../services/subscriptions';

type Props = { subscriptionId: number; onClose: () => void };
export function SubscriptionSupportModal({ subscriptionId, onClose }: Props) {
  const styles = useAppStyles(createStyles);
  const { user } = useCurrentUser();
  const [subject, setSubject] = useState('');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [busy, setBusy] = useState(false);
  const request = useRef<AbortController | null>(null);
  useEffect(() => () => request.current?.abort(), []);
  async function send() {
    if (request.current) return;
    if (!subject.trim() || !message.trim()) { setError('Enter a subject and message.'); return; }
    if (/[\r\n]/.test(subject)) { setError('The subject must be a single line.'); return; }
    const controller = new AbortController();
    request.current = controller; setBusy(true); setError('');
    try {
      const result = await subscriptionRequest<{ message: string; reference: string }>(`/${subscriptionId}/support`, controller.signal, { method: 'POST', body: JSON.stringify({ subject: subject.trim(), message: message.trim() }) });
      if (!controller.signal.aborted) setSuccess(`${result.message}\nReference: ${result.reference}`);
    } catch (failure) {
      if (!controller.signal.aborted) setError(failure instanceof ApiError ? Object.values(failure.errors || {}).flat()[0] || failure.message : failure instanceof Error ? failure.message : 'Unable to send your support request.');
    } finally {
      if (!controller.signal.aborted) { request.current = null; setBusy(false); }
    }
  }
  return <Modal transparent animationType="fade" onRequestClose={() => { if (!request.current) onClose(); }}>
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={styles.scrim}>
      <View accessibilityViewIsModal style={styles.dialog}>
        <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.fields}>
          <Text accessibilityRole="header" style={styles.title}>Contact Support</Text>
          {error ? <Text accessibilityRole="alert" style={styles.error}>{error}</Text> : null}
          {success ? <Text accessibilityRole="alert" style={styles.success}>{success}</Text> : <>
            <Text style={styles.label}>Name</Text><Text style={styles.readonly}>{user?.name || '—'}</Text>
            <Text style={styles.label}>Email</Text><Text style={styles.readonly}>{user?.email || '—'}</Text>
            <Text style={styles.label}>Subject *</Text><TextInput accessibilityLabel="Support subject" value={subject} onChangeText={setSubject} editable={!busy} maxLength={200} placeholder="e.g. Issue with my subscription" placeholderTextColor="#82919a" style={styles.input} />
            <Text style={styles.label}>Message *</Text><TextInput accessibilityLabel="Support message" value={message} onChangeText={setMessage} editable={!busy} maxLength={10000} multiline placeholder="Please describe your issue in detail..." placeholderTextColor="#82919a" style={[styles.input, styles.message]} />
            <Text style={styles.note}>Our support team will get back to you soon.</Text>
          </>}
        </ScrollView>
        <View style={styles.buttons}>
          <Pressable accessibilityRole="button" disabled={busy} onPress={onClose} style={styles.close}><Text style={styles.link}>{success ? 'Close' : 'Cancel'}</Text></Pressable>
          {!success && <Pressable accessibilityRole="button" disabled={busy} onPress={send} style={[styles.primary, busy && styles.disabled]}><Text style={styles.white}>{busy ? 'Sending…' : 'Send'}</Text></Pressable>}
        </View>
      </View>
    </KeyboardAvoidingView>
  </Modal>;
}
const createStyles = (theme: AppColors) => StyleSheet.create({
  scrim: { flex: 1, backgroundColor: '#14222c66', alignItems: 'center', justifyContent: 'center', padding: 24 }, dialog: { width: '100%', maxWidth: 440, maxHeight: '90%', backgroundColor: '#fff', padding: 22, borderRadius: 22, gap: 20 },
  fields: { gap: 12 }, title: { fontSize: 23, fontWeight: '600', color: '#14222c', marginBottom: 5 }, label: { fontSize: 15, color: '#40545d', fontWeight: '500' },
  readonly: { color: '#53656d', backgroundColor: '#f1f5f8', fontSize: 16, padding: 12, borderRadius: 10 }, input: { minHeight: 48, borderWidth: 1, borderColor: '#d9e3e8', borderRadius: 10, padding: 12, fontSize: 16, color: '#14222c' }, message: { minHeight: 120, textAlignVertical: 'top' },
  note: { fontSize: 13, color: '#72818b' }, buttons: { flexDirection: 'row', gap: 12, justifyContent: 'flex-end' }, close: { padding: 14, minHeight: 48, justifyContent: 'center' }, link: { color: theme.buttonText ?? theme.main, fontSize: 16, fontWeight: '600' },
  primary: { flex: 1, backgroundColor: theme.main, padding: 14, borderRadius: 15, alignItems: 'center', justifyContent: 'center' }, white: { color: theme.buttonText ?? theme.onMain, fontSize: 16, fontWeight: '600' }, disabled: { opacity: 0.5 }, error: { color: '#b63b35', fontSize: 15 }, success: { color: '#23703e', fontSize: 16, lineHeight: 25 },
});
