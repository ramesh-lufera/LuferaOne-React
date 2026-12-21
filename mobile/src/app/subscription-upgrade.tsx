import { BottomTabs } from '@/components/bottom-tabs';
import { useCurrentUser } from '@/hooks/use-current-user';
import { useAppColors } from '@/hooks/use-app-colors';
import { router, useLocalSearchParams } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { getInvoice } from '../../services/billing';
import { exportInvoices } from '../../services/invoiceExport';
import { subscriptionDate, subscriptionRequest } from '../../services/subscriptions';
import { newPaymentReference, paymentMethods, PaymentMethod } from '../../services/subscriptionPayments';
import { ConfirmationNotice, saveUpgrade, UpgradeOptions, UpgradeResult, upgradeError, upgradeNotice, upgradeResource } from '../../services/subscriptionUpgrades';

type Loaded = { options: UpgradeOptions; billing: Record<string, string>; currency: { symbol: string; code: string }; payment: string };
const billingFields = [['business_name', 'Business name'], ['name', 'Full name'], ['email', 'Email'], ['phone', 'Phone'], ['address', 'Billing address'], ['city', 'City'], ['state', 'State / Region'], ['postal_code', 'Postal code'], ['country', 'Country']];
export default function SubscriptionUpgradeScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <UpgradeFlow key={id} id={id} />;
}
function UpgradeFlow({ id }: { id: string }) {
  const insets = useSafeAreaInsets();
  const { user } = useCurrentUser();
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [selected, setSelected] = useState<number | null>(null);
  const [checkout, setCheckout] = useState(false);
  const [retry, setRetry] = useState(0);
  const [loadError, setLoadError] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [confirmCancel, setConfirmCancel] = useState(false);
  const [saved, setSaved] = useState<UpgradeResult | null>(null);
  const [notice, setNotice] = useState<ConfirmationNotice | null>(null);
  const [method, setMethod] = useState<PaymentMethod>('Bank Transfer');
  const action = useRef<AbortController | null>(null);
  const requestKey = useRef<string | null>(null);
  useEffect(() => () => action.current?.abort(), []);
  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      try {
        if (!/^[1-9][0-9]*$/.test(id || '')) throw new Error('Select a subscription to upgrade.');
        const [options, detail, { currency }] = await Promise.all([
          subscriptionRequest<UpgradeOptions>(`/${id}/upgrade`, controller.signal),
          subscriptionRequest<{ subscription: { billing: Record<string, string>; payment_method: string } }>(`/${id}`, controller.signal),
          upgradeResource<{ currency: { symbol: string; code: string } }>('/currencies/active', controller.signal),
        ]);
        if (controller.signal.aborted) return;
        if (!currency) throw new Error('Unable to load the active currency.');
        setLoaded({ options, billing: detail.subscription.billing || {}, currency, payment: detail.subscription.payment_method });
        setSelected(options.plans.find(plan => plan.id === options.pending_upgrade?.target_plan_id)?.id ?? options.plans[0]?.id ?? null);
        if (paymentMethods.includes(detail.subscription.payment_method as PaymentMethod)) setMethod(detail.subscription.payment_method as PaymentMethod);
      } catch (failure) { if (!controller.signal.aborted) setLoadError(upgradeError(failure)); }
    }
    void load();
    return () => controller.abort();
  }, [id, retry]);
  const data = loaded?.options;
  const plan = data?.plans.find(option => option.id === selected);
  const money = (cents: number) => loaded ? `${loaded.currency.symbol}${new Intl.NumberFormat('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(cents / 100)}` : '—';
  const period = data ? `${data.current.duration_value} ${data.current.duration_unit}${data.current.duration_value === 1 ? '' : 's'}` : '';
  const conflict = !!data?.pending_upgrade && data.pending_upgrade.target_plan_id !== selected;
  async function run(task: (signal: AbortSignal) => Promise<void>) {
    if (action.current) return;
    const controller = new AbortController(); action.current = controller; setBusy(true); setError('');
    try { await task(controller.signal); }
    catch (failure) { if (!controller.signal.aborted) setError(upgradeError(failure)); }
    finally { if (!controller.signal.aborted) { action.current = null; setBusy(false); } }
  }
  async function confirmation(result: UpgradeResult, signal: AbortSignal) {
    let email = result.confirmation_email;
    try {
      if (!email) email = (await subscriptionRequest<{ confirmation_email: ConfirmationNotice }>(`/${result.subscription_id}/upgrade-confirmation`, signal, { method: 'POST' })).confirmation_email;
    } catch (failure) { email = { status: 'failed', message: upgradeError(failure) }; }
    if (signal.aborted) return;
    setNotice(email);
    if (email.status === 'sent') router.replace('/subscriptions');
  }
  function complete() {
    if (!plan || !loaded || conflict || saved) return;
    void run(async signal => {
      requestKey.current ??= newPaymentReference();
      const result = data?.pending_upgrade ? { subscription_id: data.pending_upgrade.id, invoice_id: data.pending_upgrade.invoice_id } : await saveUpgrade(id, plan.id, requestKey.current!, signal);
      if (signal.aborted) return;
      setSaved(result);
      await confirmation(result, signal);
    });
  }
  function cancel() {
    if (!data?.pending_upgrade?.can_cancel || saved) return;
    void run(async signal => {
      await subscriptionRequest(`/${data.pending_upgrade!.id}`, signal, { method: 'PATCH', body: JSON.stringify({ action: 'cancel' }) });
      if (signal.aborted) return;
      setLoaded(null); setConfirmCancel(false); setCheckout(false); requestKey.current = null; setRetry(value => value + 1);
    });
  }

  const row = (label: string, value: string) => <View key={label} style={styles.row}><Text style={styles.muted}>{label}</Text><Text selectable style={styles.value}>{value}</Text></View>;
  return <View style={styles.screen}>
    <StatusBar style="light" />
    <View style={[styles.header, { paddingTop: insets.top + 12, paddingLeft: insets.left + 16 }]}>
      {<ActionButton label={'‹ Back'} onPress={() => checkout && !saved ? setCheckout(false) : router.canGoBack() ? router.back() : router.replace('/subscriptions')} disabled={busy} secondary={true} />}
      <Text accessibilityRole="header" style={styles.title}>{checkout ? 'Upgrade Checkout' : 'Upgrade your plan'}</Text>
    </View>
    <ScrollView contentContainerStyle={[styles.content, { paddingBottom: (user ? 0 : insets.bottom) + 28, paddingLeft: insets.left + 22, paddingRight: insets.right + 22 }]}>
      {loadError ? <><Text accessibilityRole="alert" style={styles.error}>{loadError}</Text>{<ActionButton label={'Try again'} onPress={() => { setLoadError(''); setLoaded(null); setRetry(value => value + 1); }} />}</> : !data ? <ActivityIndicator color="#009fa5" /> : <>
        {data.pending_upgrade && !saved && <View style={styles.card}>
          <Text style={styles.heading}>An upgrade is already pending</Text><Text style={styles.body}>{data.current.name} → {data.pending_upgrade.name}</Text>
          {!checkout && <ActionButton label={'Continue upgrade payment'} onPress={() => { setSelected(data.pending_upgrade!.target_plan_id); setCheckout(true); }} />}
          {<ActionButton label={'View upgrade invoice'} onPress={() => { void run(async signal => { const invoice = await getInvoice(data.pending_upgrade!.invoice_id, signal); if (!signal.aborted && loaded) await exportInvoices([invoice], loaded.currency); }); }} disabled={busy} secondary={true} />}
          {data.pending_upgrade.can_cancel && !confirmCancel && <ActionButton label={'Cancel unpaid upgrade'} onPress={() => setConfirmCancel(true)} disabled={busy} secondary={true} />}
          {confirmCancel && <><Text style={styles.body}>Cancel this unpaid upgrade to choose another plan? Your previous plan will be restored if it has not expired.</Text>{<ActionButton label={'Cancel upgrade'} onPress={cancel} disabled={busy} />}{<ActionButton label={'Keep pending upgrade'} onPress={() => setConfirmCancel(false)} disabled={busy} secondary={true} />}</>}
        </View>}
        {!checkout && <View style={styles.card}><Text style={styles.eyebrow}>CURRENT PLAN</Text><Text style={styles.heading}>{data.current.name}</Text><Text style={styles.price}>{money(data.current.price_cents)} / {period}</Text>{data.current.features.map((feature, index) => <Text key={index} style={styles.body}>✓ {feature}</Text>)}</View>}
        {!plan ? <Text style={styles.body}>There are no higher plans in this category for your current billing period.</Text> : <>
          {!checkout && <><Text style={styles.heading}>Upgrade to</Text>{data.plans.map(option => <Pressable key={option.id} accessibilityRole="radio" accessibilityState={{ checked: selected === option.id }} disabled={busy || !!data.pending_upgrade} onPress={() => { setSelected(option.id); setError(''); }} style={[styles.card, option.id === selected && styles.selected]}><Text style={styles.heading}>{selected === option.id ? '● ' : '○ '}{option.name}</Text><Text style={styles.price}>{money(option.price_cents)} / {period}</Text>{option.features.map((feature, index) => <Text key={index} style={styles.body}>✓ {feature}</Text>)}</Pressable>)}</>}
          <View style={styles.card}><Text style={styles.heading}>{checkout ? `${data.current.name} → ${plan.name}` : `Upgrade to ${plan.name}`}</Text>
            {row('Expiration date', subscriptionDate(data.expires_at))}{row('Price', money(plan.price_cents))}{row(`Tax${plan.tax ? ` (${plan.tax.rate}%${plan.tax.type === 'inclusive' ? ', included' : ''})` : ''}`, money(plan.tax_cents))}{row('New plan total', money(plan.total_cents))}{row('Existing Plan Balance', `−${money(plan.credit_cents)}`)}
            {!!data.pending_upgrade?.paid_cents && row('Payment received', `−${money(data.pending_upgrade.paid_cents)}`)}{row('Amount To Pay', money(plan.amount_due_cents))}
          </View>
          {checkout && <>
            <View style={styles.card}><Text style={styles.heading}>Existing plan balance</Text>{row('Saved plan value', money(data.purchase_value_cents))}{row('Recorded payments', money(data.funding.paid_cents))}{row('Valid carried-forward credit', money(data.funding.carried_credit_cents))}{row('Funded plan value', money(data.credit_basis_cents))}{row('Total billing days', String(data.total_days))}{row('Unused days', String(data.unused_days))}</View>
            <View style={styles.card}><Text style={styles.heading}>Billing Information</Text><Text style={styles.muted}>Billing details from your current subscription.</Text>{billingFields.map(([key, label]) => row(label, loaded?.billing[key] || '—'))}</View>
            <Text style={styles.heading}>Select Payment Mode</Text>{paymentMethods.map(option => <Pressable key={option} accessibilityRole="radio" accessibilityState={{ checked: option === method }} disabled={busy || !!saved} onPress={() => setMethod(option)} style={[styles.card, option === method && styles.selected]}><Text style={styles.body}>{option === method ? '● ' : '○ '}{option}</Text></Pressable>)}
            <PaymentInstructions method={method} />
            <Text style={styles.muted}>By continuing, you agree to the <Text style={styles.link} onPress={() => router.push({ pathname: '/legal-policy', params: { kind: 'terms-conditions' } })}>Terms of Service</Text> and acknowledge receipt of our <Text style={styles.link} onPress={() => router.push({ pathname: '/legal-policy', params: { kind: 'privacy-policy' } })}>Privacy Notice</Text>.</Text>
          </>}
          <Text style={styles.muted}>{upgradeNotice}</Text>
          {conflict ? <Text accessibilityRole="alert" style={styles.error}>A different upgrade is already pending for this plan.</Text> : null}
          {error ? <Text accessibilityRole="alert" style={styles.error}>{error}</Text> : null}
          {notice ? <><Text accessibilityRole="alert" style={styles.body}>{notice.message}</Text>{notice.status !== 'sent' && <ActionButton label={'Retry confirmation email'} onPress={() => { if (saved) void run(signal => confirmation({ ...saved, confirmation_email: undefined }, signal)); }} disabled={busy} />}</> : null}
          {saved ? <><Text style={styles.heading}>Your upgrade order has been saved.</Text>{<ActionButton label={'View subscriptions'} onPress={() => router.replace('/subscriptions')} disabled={busy} />}</> : checkout ? <>{<ActionButton label={busy ? 'Preparing payment…' : 'Complete upgrade payment'} onPress={complete} disabled={busy || conflict} />}<Text style={styles.muted}>Your upgrade order will be saved and a confirmation emailed to you. No payment is taken.</Text></> : <ActionButton label={data.pending_upgrade ? 'Upgrade pending' : 'Complete upgrade payment'} onPress={() => setCheckout(true)} disabled={busy || !!data.pending_upgrade} />}
        </>}
      </>}
    </ScrollView>
    {user && <BottomTabs role={user.role} active="Subscriptions" nested disabled={busy} />}
  </View>;
}
function PaymentInstructions({ method }: { method: PaymentMethod }) {
  const { buttonLabel } = useAppColors();
  const [bank, setBank] = useState<Record<string, string> | null>(null);
  const [error, setError] = useState('');
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    if (method === 'Bank Transfer') upgradeResource<{ bank_details: Record<string, string> | null }>('/checkout/bank-details', controller.signal).then(result => { if (!controller.signal.aborted) setBank(result.bank_details || {}); }).catch(failure => { if (!controller.signal.aborted) setError(upgradeError(failure)); });
    return () => controller.abort();
  }, [method, retry]);
  return <View style={styles.card}><Text style={styles.heading}>{method}</Text>{method === 'PayPal' ? <Text style={styles.body}>PayPal checkout is not connected yet. Please choose Bank Transfer or Direct Pay.</Text> : method === 'Direct Pay' ? <Text style={styles.body}>Please confirm your payment with your relationship manager.</Text> : error ? <><Text style={styles.error}>{error}</Text><Pressable accessibilityRole="button" onPress={() => { setError(''); setRetry(value => value + 1); }}><Text style={[styles.link, buttonLabel]}>Try again</Text></Pressable></> : !bank ? <ActivityIndicator color="#009fa5" /> : !bank.bank_name || !bank.account_name || !bank.account_number ? <Text style={styles.body}>Bank transfer details have not been configured. Please contact support for payment instructions.</Text> : <>{[['bank_name', 'Bank Name'], ['account_name', 'Account Name'], ['account_number', 'Account No'], ['branch', 'Account Branch'], ['ifsc_code', 'IFSC'], ['micr', 'MICR'], ['swift_code', 'Swift Code']].map(([key, label]) => <Text selectable key={key} style={styles.body}>{label}: {bank[key] || '—'}</Text>)}<Text style={styles.muted}>Once you are done with your payment please let us know.</Text></>}</View>;
}
const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#fff' }, header: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingBottom: 18, paddingRight: 18, backgroundColor: '#009fa5' }, title: { color: '#fff', fontSize: 22, fontWeight: '600', flex: 1 }, content: { paddingTop: 24, gap: 18 }, card: { padding: 18, borderWidth: 1, borderColor: '#e0e9ed', borderRadius: 20, backgroundColor: '#f6fafb', gap: 12 }, selected: { borderColor: '#009fa5', backgroundColor: '#effaf8' }, heading: { fontSize: 20, fontWeight: '600', color: '#14222c' }, eyebrow: { fontSize: 12, fontWeight: '700', color: '#64808b', letterSpacing: 1 }, price: { fontSize: 22, fontWeight: '600', color: '#008c83' }, body: { fontSize: 16, lineHeight: 24, color: '#334b56' }, muted: { fontSize: 14, lineHeight: 22, color: '#627781', flexShrink: 1 }, row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', gap: 18 }, value: { fontSize: 15, fontWeight: '600', color: '#263b45', flexShrink: 1, textAlign: 'right' }, button: { minHeight: 48, padding: 14, backgroundColor: '#009fa5', borderRadius: 16, alignItems: 'center', justifyContent: 'center' }, secondary: { backgroundColor: '#e9f7f5' }, buttonText: { color: '#fff', fontSize: 16, fontWeight: '600', textAlign: 'center' }, link: { color: '#007e83', fontSize: 16 }, disabled: { opacity: 0.5 }, error: { color: '#b63b35', fontSize: 15, lineHeight: 22 },
});

function ActionButton({ label, onPress, disabled = false, secondary = false }: { label: string; onPress: () => void; disabled?: boolean; secondary?: boolean }) {
  const { buttonLabel } = useAppColors();
  return <Pressable accessibilityRole="button" disabled={disabled} onPress={onPress} style={[styles.button, secondary && styles.secondary, disabled && styles.disabled]}><Text style={[styles.buttonText, secondary && styles.link, buttonLabel]}>{label}</Text></Pressable>;
}
