import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { cartRequest } from '../../services/cart';
import { type PaymentMethod } from '../../services/subscriptionPayments';

const fields = [['bank_name', 'Bank name'], ['account_name', 'Account name'], ['account_number', 'Account number'], ['branch', 'Branch'], ['ifsc_code', 'IFSC'], ['micr', 'MICR'], ['swift_code', 'SWIFT']] as const;
export function CheckoutPaymentInstructions({ method }: { method: PaymentMethod }) {
  if (method === 'Bank Transfer') return <BankInstructions />;
  return <View style={s.card}><Text style={s.title}>{method}</Text><Text style={s.copy}>{method === 'PayPal' ? 'PayPal checkout is not connected yet. Choose Bank Transfer or Direct Pay.' : 'Please confirm your payment with your relationship manager or one of our representatives. Contact support for further help.'}</Text></View>;
}
function BankInstructions() {
  const [result, setResult] = useState<{ details?: Record<string, string> | null; error?: string } | null>(null);
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      setResult(null);
      try {
        const data = await cartRequest<{ bank_details: Record<string, string> | null }>('/checkout/bank-details', controller.signal);
        if (!controller.signal.aborted) setResult({ details: data.bank_details });
      } catch (failure) { if (!controller.signal.aborted) setResult({ error: failure instanceof Error ? failure.message : 'Unable to load bank details.' }); }
    }
    void load();
    return () => controller.abort();
  }, [retry]);
  const details = result?.details;
  const configured = details?.bank_name && details?.account_name && details?.account_number;
  return <View style={s.card}><Text style={s.title}>Bank transfer details</Text><Text style={s.copy}>Order summary includes discounts and taxes.</Text>
    {!result ? <ActivityIndicator color="#075e55" /> : result.error ? <><Text accessibilityRole="alert" style={s.error}>{result.error}</Text><Pressable accessibilityRole="button" style={s.retry} onPress={() => setRetry(value => value + 1)}><Text style={s.title}>Try again</Text></Pressable></> : !configured ? <Text style={s.copy}>Bank details have not been configured. Contact support for payment instructions.</Text> : <>
      {fields.map(([key, label]) => <View key={key} style={{ gap: 4 }}><Text style={s.copy}>{label}</Text><Text selectable style={s.value}>{details[key] || '—'}</Text></View>)}
      <Text style={s.copy}>Once you have completed your payment, please let your representative know. Thank you.</Text>
    </>}
  </View>;
}
const s = StyleSheet.create({ card: { backgroundColor: '#f1f6fa', borderRadius: 20, padding: 18, gap: 14 }, title: { fontSize: 16, fontWeight: '700', color: '#142c30' }, copy: { color: '#61756e', fontSize: 14, lineHeight: 22 }, value: { color: '#142c30', fontSize: 16, fontWeight: '600' }, error: { color: '#a12b31' }, retry: { minHeight: 44, justifyContent: 'center' } });
