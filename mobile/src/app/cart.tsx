import { router, useLocalSearchParams } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { SymbolView } from 'expo-symbols';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ApiError } from '../../services/api';
import { Billing, CartItem, CartQuote, cartRequest, validateBilling } from '../../services/cart';
import { newPaymentReference, paymentMethods, type PaymentMethod } from '../../services/subscriptionPayments';
import { subscriptionRequest } from '../../services/subscriptions';

const fields: { key: keyof Billing; label: string; max: number; optional?: boolean }[] = [
  { key: 'name', label: 'Name', max: 150 }, { key: 'email', label: 'Email', max: 254 },
  { key: 'phone', label: 'Phone', max: 30 }, { key: 'business_name', label: 'Business name', max: 150, optional: true },
  { key: 'address', label: 'Address', max: 1000 }, { key: 'city', label: 'City', max: 100 },
  { key: 'state', label: 'State', max: 100, optional: true }, { key: 'postal_code', label: 'Postal code', max: 20 }, { key: 'country', label: 'Country', max: 100 },
];
const emptyBilling: Billing = { name: '', email: '', phone: '', address: '', city: '', state: '', postal_code: '', country: '', business_name: '' };
const messageFor = (failure: unknown) => failure instanceof ApiError ? Object.values(failure.errors || {}).flat()[0] || failure.message : failure instanceof Error ? failure.message : 'Unable to load cart.';

export default function CartScreen() {
  const { subscription } = useLocalSearchParams<{ subscription: string }>();
  const insets = useSafeAreaInsets();
  const [item, setItem] = useState<CartItem | null>(null);
  const [quote, setQuote] = useState<CartQuote | null>(null);
  const [billing, setBilling] = useState<Billing>(emptyBilling);
  const [method, setMethod] = useState<PaymentMethod>('Bank Transfer');
  const [promoInput, setPromoInput] = useState('');
  const [promo, setPromo] = useState('');
  const [error, setError] = useState('');
  const [quoteRetry, setQuoteRetry] = useState(0);
  const [quoteError, setQuoteError] = useState('');
  const [actionError, setActionError] = useState('');
  const [retry, setRetry] = useState(0);
  const [saving, setSaving] = useState(false);
  const [success, setSuccess] = useState('');
  const request = useRef<AbortController | null>(null);
  const attempt = useRef<{ signature: string; key: string } | null>(null);
  useEffect(() => () => request.current?.abort(), []);

  useEffect(() => {
    const controller = new AbortController();
    setItem(null); setError(''); setQuote(null);
    if (!subscription || !/^\d+$/.test(subscription)) { setError('Invalid subscription.'); return; }
    subscriptionRequest<{ item: CartItem; billing: Partial<Billing>; payment_method: string; promo_code: string | null }>(`/${subscription}/cart`, controller.signal)
      .then((result) => {
        if (controller.signal.aborted) return;
        setItem(result.item);
        setBilling(Object.fromEntries(Object.keys(emptyBilling).map((key) => [key, result.billing?.[key as keyof Billing] || ''])) as Billing);
        if (paymentMethods.includes(result.payment_method as PaymentMethod)) setMethod(result.payment_method as PaymentMethod);
        setPromo(result.promo_code || ''); setPromoInput(result.promo_code || '');
      }).catch((failure) => { if (!controller.signal.aborted) setError(messageFor(failure)); });
    return () => controller.abort();
  }, [subscription, retry]);

  useEffect(() => {
    if (!item) return;
    const controller = new AbortController(); setQuote(null); setQuoteError('');
    cartRequest<{ quote: CartQuote }>('/checkout/quote', controller.signal, { items: [item], promo_code: promo || null })
      .then((result) => { if (!controller.signal.aborted) setQuote(result.quote); })
      .catch((failure) => { if (!controller.signal.aborted) setQuoteError(messageFor(failure)); });
    return () => controller.abort();
  }, [item, promo, quoteRetry]);

  async function submit() {
    if (!item || !quote || request.current) return;
    const validation = validateBilling(billing);
    if (validation) { setActionError(validation); return; }
    const data = { items: [item], resume_subscription_id: Number(subscription), billing: Object.fromEntries(Object.entries(billing).map(([key, value]) => [key, value.trim()])), payment_method: method, promo_code: promo || null };
    const signature = JSON.stringify(data);
    if (attempt.current?.signature !== signature) attempt.current = { signature, key: newPaymentReference() };
    const controller = new AbortController(); request.current = controller; setSaving(true); setActionError('');
    try {
      const result = await cartRequest<{ message: string }>('/checkout', controller.signal, { ...data, request_key: attempt.current.key });
      if (!controller.signal.aborted) setSuccess(result.message);
    } catch (failure) {
      if (!controller.signal.aborted) setActionError(messageFor(failure));
    } finally {
      if (!controller.signal.aborted) { request.current = null; setSaving(false); }
    }
  }
  const money = (amount: string) => {
    try { return new Intl.NumberFormat('en-IN', { style: 'currency', currency: quote?.currency || 'INR' }).format(Number(amount)); }
    catch { return `${quote?.currency || ''} ${amount}`; }
  };

  return <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={styles.screen}>
    <StatusBar style="light" />
    <View style={[styles.header, { paddingTop: insets.top + 14 }]}>
      <Pressable accessibilityRole="button" accessibilityLabel="Back to subscription" disabled={saving} onPress={() => router.canGoBack() ? router.back() : router.replace('/subscriptions')} style={styles.back}><SymbolView name={{ ios: 'arrow.left', android: 'arrow_back', web: 'arrow_back' }} size={26} tintColor="#fff" /></Pressable>
      <Text accessibilityRole="header" style={styles.title}>Cart</Text>
    </View>
    <ScrollView keyboardShouldPersistTaps="handled" style={styles.scroll} contentContainerStyle={[styles.content, { paddingLeft: insets.left + 24, paddingRight: insets.right + 24, paddingBottom: insets.bottom + 24 }]}>
      {success ? <View style={styles.section}><Text accessibilityRole="header" style={styles.heading}>Order submitted</Text><Text accessibilityRole="alert" style={styles.success}>{success}</Text><Text style={styles.muted}>Your order is pending approval. You can review its status from Subscriptions.</Text><Pressable accessibilityRole="button" onPress={() => router.replace({ pathname: '/subscription-details', params: { id: subscription } })} style={styles.primary}><Text style={styles.white}>View Order</Text></Pressable></View> : error ? <View style={styles.section}><Text accessibilityRole="alert" style={styles.error}>{error}</Text><Pressable accessibilityRole="button" onPress={() => setRetry((value) => value + 1)} style={styles.primary}><Text style={styles.white}>Try again</Text></Pressable></View> : !item ? <ActivityIndicator color="#009fa5" /> : <>
        <Text accessibilityRole="header" style={styles.heading}>Order Summary</Text>
        {quoteError ? <View style={styles.field}><Text accessibilityRole="alert" style={styles.error}>{quoteError}</Text><Pressable accessibilityRole="button" onPress={() => setQuoteRetry((value) => value + 1)} style={styles.apply}><Text style={styles.link}>Try again</Text></Pressable></View> : !quote ? <ActivityIndicator color="#009fa5" /> : <View style={styles.card}>
          {quote.items.map((part, index) => <View key={`${part.key}-${index}`} style={styles.row}><View style={styles.copy}><Text style={styles.name}>{part.is_addon ? 'Add-on: ' : ''}{part.name}</Text><Text style={styles.muted}>{part.duration.value} {part.duration.unit}{part.duration.value === 1 ? '' : 's'}</Text></View><Text style={styles.name}>{money(part.total)}</Text></View>)}
          {[['Subtotal', quote.subtotal], ['Discount', quote.discount], ['Tax included', quote.tax], ['Total', quote.total]].map(([label, amount]) => <View key={label} style={styles.row}><Text style={label === 'Total' ? styles.total : styles.muted}>{label}</Text><Text style={label === 'Total' ? styles.total : styles.muted}>{money(amount)}</Text></View>)}
        </View>}
        <View style={styles.row}><TextInput accessibilityLabel="Promo code" placeholder="Promo code" placeholderTextColor="#82919a" value={promoInput} onChangeText={setPromoInput} autoCapitalize="characters" editable={!saving} style={[styles.input, styles.copy]} maxLength={100} /><Pressable accessibilityRole="button" disabled={saving} onPress={() => setPromo(promoInput.trim())} style={styles.apply}><Text style={styles.link}>Apply</Text></Pressable></View>
        <Text accessibilityRole="header" style={styles.heading}>Billing Details</Text>
        {fields.map((field) => <View key={field.key} style={styles.field}><Text style={styles.label}>{field.label}{field.optional ? '' : ' *'}</Text><TextInput accessibilityLabel={field.label} value={billing[field.key]} onChangeText={(value) => setBilling((current) => ({ ...current, [field.key]: value }))} editable={!saving} maxLength={field.max} keyboardType={field.key === 'email' ? 'email-address' : field.key === 'phone' ? 'phone-pad' : 'default'} autoCapitalize={field.key === 'email' ? 'none' : 'sentences'} style={styles.input} /></View>)}
        <Text accessibilityRole="header" style={styles.heading}>Payment Method</Text>
        {paymentMethods.map((option) => <Pressable key={option} accessibilityRole="radio" accessibilityState={{ checked: option === method }} disabled={saving} onPress={() => setMethod(option)} style={[styles.method, option === method && styles.selected]}><Text style={styles.name}>{option}</Text>{option === method && <Text style={styles.link}>✓</Text>}</Pressable>)}
        <Text style={styles.muted}>Submitting saves your order and billing details. No payment is taken.</Text>
        {actionError ? <Text accessibilityRole="alert" style={styles.error}>{actionError}</Text> : null}
        <Pressable accessibilityRole="button" disabled={saving || !quote} onPress={submit} style={[styles.primary, (saving || !quote) && styles.disabled]}><Text style={styles.white}>{saving ? 'Submitting…' : 'Submit Order'}</Text></Pressable>
      </>}
    </ScrollView>
  </KeyboardAvoidingView>;
}
const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#fff' }, header: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 14, paddingBottom: 32, backgroundColor: '#009fa5' }, back: { width: 44, height: 44, justifyContent: 'center', alignItems: 'center' }, title: { color: '#fff', fontSize: 24, fontWeight: '600' },
  scroll: { flex: 1, marginTop: -16, borderTopLeftRadius: 35, borderTopRightRadius: 35, backgroundColor: '#fff' }, content: { paddingTop: 28, gap: 18 }, section: { gap: 20 }, heading: { fontSize: 21, fontWeight: '600', color: '#14222c' },
  card: { padding: 18, borderRadius: 20, backgroundColor: '#f1f6fa', gap: 17 }, row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 }, copy: { flex: 1, minWidth: 0 }, name: { fontSize: 16, color: '#263b45' }, muted: { fontSize: 14, lineHeight: 22, color: '#72818b' }, total: { fontSize: 18, fontWeight: '700', color: '#14222c' },
  field: { gap: 7 }, label: { fontSize: 15, color: '#40545d' }, input: { minHeight: 48, borderWidth: 1, borderColor: '#d9e3e8', padding: 12, borderRadius: 12, color: '#14222c', fontSize: 16 }, apply: { minHeight: 48, padding: 12, justifyContent: 'center' }, link: { color: '#009fa5', fontSize: 16, fontWeight: '600' },
  method: { flexDirection: 'row', justifyContent: 'space-between', borderWidth: 1, borderColor: '#e5ecef', borderRadius: 14, minHeight: 52, padding: 15 }, selected: { borderColor: '#009fa5', backgroundColor: '#effaf8' }, primary: { padding: 15, minHeight: 52, backgroundColor: '#009fa5', borderRadius: 20, alignItems: 'center', justifyContent: 'center' }, white: { color: '#fff', fontSize: 17, fontWeight: '600' }, disabled: { opacity: 0.5 }, error: { color: '#b63b35', fontSize: 15 }, success: { color: '#23703e', fontSize: 16, lineHeight: 25 },
});
