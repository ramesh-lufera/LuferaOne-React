import { type AppColors, useAppStyles, useAppColors } from '@/hooks/use-app-colors';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';

import { ApiError } from '../../services/api';
import { SubscriptionDetail, subscriptionRequest } from '../../services/subscriptions';
import { newPaymentReference, PaymentMethod, paymentValidation, recordSubscriptionPayment } from '../../services/subscriptionPayments';

type Props = { subscriptionId: number; method: PaymentMethod; onClose: () => void; onSaved: () => void };

export function SubscriptionPaymentModal({ subscriptionId, method, onClose, onSaved }: Props) {
  const theme = useAppColors();
  const styles = useAppStyles(createStyles);
  const [invoice, setInvoice] = useState<SubscriptionDetail | null>(null);
  const [invoiceError, setInvoiceError] = useState('');
  const [retry, setRetry] = useState(0);
  const [amount, setAmount] = useState('');
  const [remarks, setRemarks] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const pending = useRef<AbortController | null>(null);
  const attempt = useRef<{ signature: string; requestId: string } | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    setInvoice(null); setInvoiceError('');
    subscriptionRequest<{ subscription: SubscriptionDetail }>(`/${subscriptionId}/payment-invoice`, controller.signal, { method: 'POST' })
      .then((result) => { if (!controller.signal.aborted) setInvoice(result.subscription); })
      .catch((failure) => { if (!controller.signal.aborted) setInvoiceError(failure.message || 'Unable to load invoice.'); });
    return () => controller.abort();
  }, [subscriptionId, retry]);
  useEffect(() => () => pending.current?.abort(), []);

  async function save() {
    if (pending.current || !invoice?.invoice_id || !invoice.invoice_number) return;
    const validation = paymentValidation(amount, remarks);
    if (validation) { setError(validation); return; }
    const payload = { invoice_id: invoice.invoice_id, payment_method: method, amount: amount.trim(), remarks: remarks.trim() };
    const signature = JSON.stringify(payload);
    if (attempt.current?.signature !== signature) attempt.current = { signature, requestId: newPaymentReference() };
    const controller = new AbortController();
    pending.current = controller; setSaving(true); setError('');
    try {
      await recordSubscriptionPayment(payload, attempt.current.requestId, controller.signal);
      if (!controller.signal.aborted) onSaved();
    } catch (failure) {
      if (!controller.signal.aborted) setError(failure instanceof ApiError ? Object.values(failure.errors || {}).flat()[0] || failure.message : failure instanceof Error ? failure.message : 'Unable to record payment.');
    } finally {
      if (!controller.signal.aborted) { pending.current = null; setSaving(false); }
    }
  }

  return <Modal transparent animationType="slide" onRequestClose={() => { if (!pending.current) onClose(); }}>
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={styles.scrim}>
      <View accessibilityViewIsModal style={styles.dialog}>
        <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.fields}>
          <Text accessibilityRole="header" style={styles.title}>Record Payment</Text>
          {invoiceError ? <View><Text accessibilityRole="alert" style={styles.error}>{invoiceError}</Text><Pressable accessibilityRole="button" onPress={() => setRetry((value) => value + 1)} style={styles.close}><Text style={styles.link}>Try again</Text></Pressable></View> : !invoice ? <ActivityIndicator color={theme.main} /> : null}
          {error ? <Text accessibilityRole="alert" style={styles.error}>{error}</Text> : null}
          <Text style={styles.label}>Invoice No.</Text><Text style={styles.readonly}>{invoice?.invoice_number || (!invoice ? 'Loading invoice…' : 'Not issued')}</Text>
          <Text style={styles.label}>Payment Method</Text><Text style={styles.readonly}>{method}</Text>
          <Text style={styles.label}>Enter Amount {invoice?.currency ? `(${invoice.currency})` : ''} *</Text>
          <TextInput accessibilityLabel="Enter Amount" keyboardType="decimal-pad" value={amount} onChangeText={setAmount} editable={!saving && !!invoice} style={styles.input} placeholder="0.00" placeholderTextColor="#82919a" maxLength={11} />
          <Text style={styles.label}>Remarks *</Text>
          <TextInput accessibilityLabel="Remarks" value={remarks} onChangeText={setRemarks} editable={!saving && !!invoice} multiline maxLength={2000} style={[styles.input, styles.remarks]} placeholder="Enter payment remarks" placeholderTextColor="#82919a" />
        </ScrollView>
        <View style={styles.buttons}>
          <Pressable accessibilityRole="button" disabled={saving} onPress={onClose} style={styles.close}><Text style={styles.link}>Close</Text></Pressable>
          <Pressable accessibilityRole="button" disabled={saving || !invoice?.invoice_id || !invoice.invoice_number} onPress={save} style={[styles.primary, (saving || !invoice?.invoice_id || !invoice.invoice_number) && styles.disabled]}><Text style={styles.white}>{saving ? 'Saving…' : 'Save Payment'}</Text></Pressable>
        </View>
      </View>
    </KeyboardAvoidingView>
  </Modal>;
}
const createStyles = (theme: AppColors) => StyleSheet.create({
  scrim: { flex: 1, backgroundColor: '#14222c66', alignItems: 'center', justifyContent: 'center', padding: 24 },
  dialog: { width: '100%', maxWidth: 440, maxHeight: '90%', backgroundColor: '#fff', padding: 22, borderRadius: 22, gap: 20 },
  fields: { gap: 12 }, title: { fontSize: 23, fontWeight: '600', color: '#14222c', marginBottom: 5 },
  label: { fontSize: 15, color: '#40545d', fontWeight: '500' }, readonly: { color: '#33454e', fontSize: 16, backgroundColor: '#f1f5f8', padding: 12, borderRadius: 10 },
  input: { minHeight: 48, borderWidth: 1, borderColor: '#d9e3e8', borderRadius: 10, padding: 12, fontSize: 16, color: '#14222c' }, remarks: { minHeight: 90, textAlignVertical: 'top' },
  buttons: { flexDirection: 'row', gap: 12 }, close: { padding: 14, minHeight: 48, justifyContent: 'center' }, link: { color: theme.buttonText ?? theme.main, fontSize: 16, fontWeight: '600' },
  primary: { flex: 1, backgroundColor: theme.main, padding: 14, borderRadius: 15, alignItems: 'center', justifyContent: 'center' }, white: { color: theme.buttonText ?? theme.onMain, fontSize: 16, fontWeight: '600' }, disabled: { opacity: 0.5 }, error: { color: '#b63b35', fontSize: 15 },
});
