import { BottomTabs, isAdminRole } from '@/components/bottom-tabs';
import { type AppColors, useAppStyles, useAppColors } from '@/hooks/use-app-colors';
import { useCurrentUser } from '@/hooks/use-current-user';
import { router, useLocalSearchParams } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { SymbolView } from 'expo-symbols';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { CheckoutPaymentInstructions } from '@/components/checkout-payment-instructions';
import { ApiError } from '../../services/api';
import { customerDrafts, Billing, CartItem, CartQuote, cartRequest, validateBilling } from '../../services/cart';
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
  const { user } = useCurrentUser();
  const isAdmin = isAdminRole(user?.role);
  const theme = useAppColors();
  const styles = useAppStyles(createStyles);
  const { subscription, purchase, source } = useLocalSearchParams<{ subscription?: string; purchase?: string; source?: string }>();
  const activeTab = subscription && !purchase ? 'Subscriptions' : !isAdmin && !purchase && source === 'products' ? 'Products' : 'More';
  const [draft] = useState(() => purchase ? customerDrafts.get(purchase) : undefined);
  const insets = useSafeAreaInsets();
  const [items, setItems] = useState<CartItem[] | null>(null);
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
  const [success, setSuccess] = useState<{ message: string; checkout: { reference: string; total: string; currency: string } } | null>(null);
  const [removeError, setRemoveError] = useState('');
  const scroll = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const request = useRef<AbortController | null>(null);
  const attempt = useRef<{ signature: string; key: string } | null>(null);
  useEffect(() => () => request.current?.abort(), []);

  useEffect(() => {
    const controller = new AbortController();
    setItems(null); setError(''); setQuote(null);
    if (purchase) {
      if (!draft) { setError('Customer selection expired. Return to Buy For Customer.'); return; }
      setItems([draft.item]);
      setBilling(draft.billing);
      return;
    }
    if (!subscription) {
      cartRequest<{ items: CartItem[] }>('/checkout/cart', controller.signal)
        .then((result) => { if (!controller.signal.aborted) setItems(result.items); })
        .catch((failure) => { if (!controller.signal.aborted) setError(messageFor(failure)); });
      return () => controller.abort();
    }
    if (!/^\d+$/.test(subscription)) { setError('Invalid subscription.'); return; }
    subscriptionRequest<{ item: CartItem; billing: Partial<Billing>; payment_method: string; promo_code: string | null }>(`/${subscription}/cart`, controller.signal)
      .then((result) => {
        if (controller.signal.aborted) return;
        setItems([result.item]);
        setBilling(Object.fromEntries(Object.keys(emptyBilling).map((key) => [key, result.billing?.[key as keyof Billing] || ''])) as Billing);
        if (paymentMethods.includes(result.payment_method as PaymentMethod)) setMethod(result.payment_method as PaymentMethod);
        setPromo(result.promo_code || ''); setPromoInput(result.promo_code || '');
      }).catch((failure) => { if (!controller.signal.aborted) setError(messageFor(failure)); });
    return () => controller.abort();
  }, [subscription, retry, purchase, draft]);

  useEffect(() => {
    if (!items?.length) return;
    const controller = new AbortController(); setQuote(null); setQuoteError('');
    cartRequest<{ quote: CartQuote }>('/checkout/quote', controller.signal, { items, promo_code: promo || null })
      .then((result) => { if (!controller.signal.aborted) setQuote(result.quote); })
      .catch((failure) => { if (!controller.signal.aborted) setQuoteError(messageFor(failure)); });
    return () => controller.abort();
  }, [items, promo, quoteRetry]);

  async function remove(item: CartItem) {
    if (request.current || !items) return;
    const controller = new AbortController();
    request.current = controller;
    setSaving(true);
    setRemoveError('');
    try {
      await cartRequest('/checkout/remove', controller.signal, {
        kind: item.kind, filename: item.filename,
        ...(subscription ? { subscription_id: Number(subscription) } : {}),
      });
      if (controller.signal.aborted) return;
      setQuote(null);
      setItems(items.filter((entry) => entry !== item));
      setActionError('');
    } catch (failure) {
      if (!controller.signal.aborted) setRemoveError(messageFor(failure));
    } finally {
      request.current = null;
      if (!controller.signal.aborted) setSaving(false);
    }
  }

  function removeButton(item: CartItem, name: string) {
    if (draft) return null;
    return <Pressable accessibilityRole="button" accessibilityLabel={`Remove ${name}`} disabled={saving}
      style={styles.remove} onPress={() => Alert.alert('Remove item?', `Remove ${name} and its add-ons from your cart and pending plans?`, [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Remove', style: 'destructive', onPress: () => void remove(item) },
      ])}>
      <Text style={[styles.error, theme.buttonLabel]}>Remove</Text>
    </Pressable>;
  }

  async function submit() {
    if (!items?.length || !quote || request.current) return;
    const validation = validateBilling(billing);
    if (validation) { setActionError(validation); return; }
    const data = { items, ...(draft ? { customer_id: draft.customerId } : subscription ? { resume_subscription_id: Number(subscription) } : {}), billing: Object.fromEntries(Object.entries(billing).map(([key, value]) => [key, value.trim()])), payment_method: method, promo_code: promo || null };
    const signature = JSON.stringify(data);
    if (attempt.current?.signature !== signature) attempt.current = { signature, key: newPaymentReference() };
    const controller = new AbortController(); request.current = controller; setSaving(true); setActionError('');
    try {
      const result = await cartRequest<NonNullable<typeof success>>('/checkout', controller.signal, { ...data, request_key: attempt.current.key });
      if (!controller.signal.aborted) {
        setSuccess(result);
        scroll.current?.scrollTo({ y: 0, animated: false });
      }
    } catch (failure) {
      if (!controller.signal.aborted) setActionError(messageFor(failure));
    } finally {
      if (!controller.signal.aborted) { request.current = null; setSaving(false); }
    }
  }
  const money = (amount: string, currency = quote?.currency || 'INR') => {
    try { return new Intl.NumberFormat('en-IN', { style: 'currency', currency }).format(Number(amount)); }
    catch { return `${currency} ${amount}`; }
  };

  return <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={styles.screen}>
    <StatusBar style={theme.status} />
    <View style={[styles.header, { paddingTop: insets.top + 14 }]}>
      <Pressable accessibilityRole="button" accessibilityLabel="Go back" disabled={saving} onPress={() => router.canGoBack() ? router.back() : router.replace('/subscriptions')} style={styles.back}><SymbolView name={{ ios: 'arrow.left', android: 'arrow_back', web: 'arrow_back' }} size={26} tintColor={theme.onMain} /></Pressable>
      <Text accessibilityRole="header" style={styles.title}>Cart</Text>
    </View>
    <ScrollView ref={scroll} keyboardShouldPersistTaps="handled" style={styles.scroll} contentContainerStyle={[styles.content, { paddingLeft: insets.left + 24, paddingRight: insets.right + 24, paddingBottom: (user ? 0 : insets.bottom) + 24 }]}>
      {success ? <View style={styles.section}>
        <Text accessibilityRole="header" style={styles.heading}>Order submitted</Text>
        <Text accessibilityRole="alert" style={styles.success}>{success.message}</Text>
        <View style={styles.card}>
          <Text selectable style={styles.name}>Reference: {success.checkout.reference}</Text>
          <Text style={styles.name}>{method}</Text>
          <Text style={styles.total}>{money(success.checkout.total, success.checkout.currency)}</Text>
        </View>
        <Pressable accessibilityRole="button" onPress={() => draft ? router.dismissTo('/more') : subscription
          ? router.replace({ pathname: '/subscription-details', params: { id: subscription } })
          : router.replace('/subscriptions')} style={styles.primary}>
          <Text style={styles.white}>{draft ? 'Done' : subscription ? 'View Order' : 'View Subscriptions'}</Text>
        </Pressable>
      </View> : error ? <View style={styles.section}>
        <Text accessibilityRole="alert" style={styles.error}>{error}</Text>
        <Pressable accessibilityRole="button" onPress={() => purchase && !draft ? router.replace('/buy-for-customer') : setRetry(value => value + 1)} style={styles.primary}>
          <Text style={styles.white}>{purchase && !draft ? 'Buy For Customer' : 'Try again'}</Text>
        </Pressable>
      </View> : !items ? <ActivityIndicator color={theme.main} /> : !items.length ? <View style={styles.empty}>
        <SymbolView name={{ ios: 'cart', android: 'shopping_cart', web: 'shopping_cart' }} size={48} tintColor={theme.main} />
        <Text accessibilityRole="header" style={styles.heading}>Your cart is empty</Text>
        <Text style={styles.muted}>Your pending plans will appear here.</Text>
        <Pressable accessibilityRole="button" style={styles.primary} onPress={() => router.replace('/marketplace')}>
          <Text style={styles.white}>Explore Marketplace</Text>
        </Pressable>
      </View> : <>
        <View style={styles.row}>
          <Text accessibilityRole="header" style={styles.heading}>Order Summary</Text>
          <Text style={styles.muted}>{items.length} {items.length === 1 ? 'item' : 'items'}</Text>
        </View>
        {draft && <Text style={styles.name}>For {draft.billing.name} · {draft.billing.email}</Text>}
        {removeError ? <Text accessibilityRole="alert" style={styles.error}>{removeError}</Text> : null}
        {quoteError ? <View style={styles.card}>
          <Text accessibilityRole="alert" style={styles.error}>{quoteError}</Text>
          {!draft && !promo && items.map(item => <View key={item.kind + ':' + item.filename} style={styles.row}>
            <Text style={[styles.name, styles.copy]}>{item.filename}</Text>{removeButton(item, item.filename)}
          </View>)}
          <Pressable accessibilityRole="button" onPress={() => setQuoteRetry(value => value + 1)} style={styles.apply}>
            <Text style={[styles.link, theme.buttonLabel]}>Try again</Text>
          </Pressable>
        </View> : !quote ? <ActivityIndicator color={theme.main} /> : <View style={styles.card}>
          {quote.items.map((part, index) => {
            const item = items.find(entry => entry.kind + ':' + entry.filename === part.key);
            return <View key={part.key + index} style={[styles.row, part.is_addon && styles.addon]}>
              <View style={styles.copy}>
                <Text style={styles.name}>{part.is_addon ? '+ ' : ''}{part.name}</Text>
                <Text style={styles.muted}>{part.duration.value} {part.duration.unit}{Number(part.duration.value) === 1 ? '' : 's'}</Text>
              </View>
              <View style={styles.price}>
                <Text style={styles.name}>{money(part.total)}</Text>
                {!part.is_addon && item && removeButton(item, part.name)}
              </View>
            </View>;
          })}
          <View style={styles.divider} />
          {[['Subtotal', quote.subtotal], ['Discount', quote.discount], ['Tax included', quote.tax]].map(([label, amount]) =>
            <View key={label} style={styles.row}>
              <Text style={styles.muted}>{label}</Text>
              <Text style={styles.name}>{label === 'Discount' && Number(amount) > 0 ? '-' : ''}{money(amount)}</Text>
            </View>)}
          <View style={[styles.row, styles.balance]}>
            <Text style={styles.total}>Total</Text><Text style={styles.total}>{money(quote.total)}</Text>
          </View>
        </View>}
        <View style={styles.row}>
          <TextInput accessibilityLabel="Promo code" placeholder="Promo code" placeholderTextColor="#687983"
            value={promoInput} onChangeText={setPromoInput} autoCapitalize="characters" editable={!saving && !promo}
            style={[styles.input, styles.copy]} maxLength={100} />
          <Pressable accessibilityRole="button" disabled={saving || (!promo && !promoInput.trim())}
            onPress={() => {
              setQuote(null);
              setPromo(promo ? '' : promoInput.trim());
              if (promo) setPromoInput('');
            }} style={styles.apply}>
            <Text style={[styles.link, theme.buttonLabel]}>{promo ? 'Clear' : 'Apply'}</Text>
          </Pressable>
        </View>
        {promo && quote && <Text style={styles.success}>Promo code applied</Text>}
        <Text accessibilityRole="header" style={styles.heading}>Billing Details</Text>
        {fields.map((field) => <View key={field.key} style={styles.field}><Text style={styles.label}>{field.label}{field.optional ? '' : ' *'}</Text><TextInput accessibilityLabel={field.label} value={billing[field.key]} onChangeText={(value) => setBilling((current) => ({ ...current, [field.key]: value }))} editable={!saving} maxLength={field.max} keyboardType={field.key === 'email' ? 'email-address' : field.key === 'phone' ? 'phone-pad' : 'default'} autoCapitalize={field.key === 'email' ? 'none' : 'sentences'} style={styles.input} /></View>)}
        <Text accessibilityRole="header" style={styles.heading}>Payment Method</Text>
        {paymentMethods.map((option) => <Pressable key={option} accessibilityRole="radio" accessibilityState={{ checked: option === method }} disabled={saving} onPress={() => setMethod(option)} style={[styles.method, option === method && styles.selected]}><Text style={styles.name}>{option}</Text>{option === method && <Text style={styles.link}>✓</Text>}</Pressable>)}
        <CheckoutPaymentInstructions method={method} />
        <Text style={styles.muted}>Submitting saves your order and billing details. No payment is taken.</Text>
        {actionError ? <Text accessibilityRole="alert" style={styles.error}>{actionError}</Text> : null}
        <Pressable accessibilityRole="button" disabled={saving || !quote} onPress={submit} style={[styles.primary, (saving || !quote) && styles.disabled]}><Text style={styles.white}>{saving ? 'Submitting…' : quote ? 'Submit Order · ' + money(quote.total) : 'Submit Order'}</Text></Pressable>
      </>}
    </ScrollView>
    {user && <BottomTabs role={user.role} active={activeTab} nested disabled={saving} />}
  </KeyboardAvoidingView>;
}
const createStyles = (theme: AppColors) => StyleSheet.create({
  empty: { alignItems: 'center', gap: 16, paddingVertical: 56 },
  price: { alignItems: 'flex-end', maxWidth: '50%' },
  remove: { minHeight: 44, justifyContent: 'center' },
  addon: { paddingLeft: 14, borderLeftWidth: 2, borderColor: theme.main },
  divider: { height: 1, backgroundColor: '#d9e3e8' },
  balance: { paddingTop: 14, borderTopWidth: 1, borderColor: '#d9e3e8' },
  screen: { flex: 1, backgroundColor: '#fff' }, header: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 14, paddingBottom: 32, backgroundColor: theme.main }, back: { width: 44, height: 44, justifyContent: 'center', alignItems: 'center' }, title: { color: theme.onMain, fontSize: 24, fontWeight: '600' },
  scroll: { flex: 1, marginTop: -16, borderTopLeftRadius: 35, borderTopRightRadius: 35, backgroundColor: '#fff' }, content: { paddingTop: 28, gap: 18 }, section: { gap: 20 }, heading: { fontSize: 21, fontWeight: '600', color: '#14222c' },
  card: { padding: 18, borderRadius: 20, backgroundColor: '#f1f6fa', gap: 17 }, row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 }, copy: { flex: 1, minWidth: 0 }, name: { fontSize: 16, color: '#263b45' }, muted: { fontSize: 14, lineHeight: 22, color: '#72818b' }, total: { fontSize: 18, fontWeight: '700', color: '#14222c' },
  field: { gap: 7 }, label: { fontSize: 15, color: '#40545d' }, input: { minHeight: 48, borderWidth: 1, borderColor: '#d9e3e8', padding: 12, borderRadius: 12, color: '#14222c', fontSize: 16 }, apply: { minHeight: 48, padding: 12, justifyContent: 'center' }, link: { color: theme.main, fontSize: 16, fontWeight: '600' },
  method: { flexDirection: 'row', justifyContent: 'space-between', borderWidth: 1, borderColor: '#e5ecef', borderRadius: 14, minHeight: 52, padding: 15 }, selected: { borderColor: theme.main, backgroundColor: theme.focus ?? '#effaf8' }, primary: { padding: 15, minHeight: 52, backgroundColor: theme.main, borderRadius: 20, alignItems: 'center', justifyContent: 'center' }, white: { color: theme.buttonText ?? theme.onMain, fontSize: 17, fontWeight: '600' }, disabled: { opacity: 0.5 }, error: { color: '#b63b35', fontSize: 15 }, success: { color: '#23703e', fontSize: 16, lineHeight: 25 },
});
