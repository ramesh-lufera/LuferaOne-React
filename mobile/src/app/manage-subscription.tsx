import { BottomTabs } from '@/components/bottom-tabs';
import { useCurrentUser } from '@/hooks/use-current-user';
import { type AppColors, useAppStyles, useAppColors } from '@/hooks/use-app-colors';
import { router, useLocalSearchParams } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { SymbolView } from 'expo-symbols';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { SubscriptionDetail, subscriptionDate, subscriptionPrice, subscriptionRequest } from '../../services/subscriptions';

import { SubscriptionPaymentModal } from '@/components/subscription-payment-modal';
import { paymentMethods, type PaymentMethod } from '../../services/subscriptionPayments';

type ManageDetail = SubscriptionDetail;
const renewNotice = () => Alert.alert('Renew Subscription', 'Renewal is not available yet, just as in the web app.');

export default function ManageSubscriptionScreen() {
  const { user } = useCurrentUser();
  const canReviewOrders = !!user && user.role !== 'user';
  const theme = useAppColors();
  const styles = useAppStyles(createStyles);
  const { id } = useLocalSearchParams<{ id: string }>();
  const insets = useSafeAreaInsets();
  const [detail, setDetail] = useState<ManageDetail | null>(null);
  const [error, setError] = useState('');
  const [retry, setRetry] = useState(0);
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod | null>(null);
  const [review, setReview] = useState<'approve' | 'reject' | null>(null);
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState('');
  const [notice, setNotice] = useState('');
  const request = useRef<AbortController | null>(null);
  useEffect(() => () => request.current?.abort(), []);

  useEffect(() => {
    const controller = new AbortController();
    setDetail(null); setError('');
    if (!id || !/^\d+$/.test(id)) { setError('Invalid subscription.'); return; }
    subscriptionRequest<{ subscription: ManageDetail }>(`/${id}`, controller.signal)
      .then(({ subscription }) => {
        if (controller.signal.aborted) return;
        setDetail(subscription);
      })
      .catch((failure) => { if (!controller.signal.aborted) setError(failure.message || 'Unable to load subscription.'); });
    return () => controller.abort();
  }, [id, retry]);

  async function reviewOrder(action: 'approve' | 'reject') {
    if (!canReviewOrders || !detail || !detail.can_manage || request.current) return;
    const controller = new AbortController();
    request.current = controller; setBusy(true); setActionError(''); setNotice('');
    try {
      const result = await subscriptionRequest<{ subscription: ManageDetail }>(`/${detail.id}`, controller.signal, { method: 'PATCH', body: JSON.stringify({ action }) });
      if (!controller.signal.aborted) { setDetail(result.subscription); setReview(null); setNotice(action === 'approve' ? 'Subscription approved.' : 'Subscription rejected.'); }
    } catch (failure) {
      if (!controller.signal.aborted) setActionError(failure instanceof Error ? failure.message : 'Unable to review subscription.');
    } finally {
      if (!controller.signal.aborted) { request.current = null; setBusy(false); }
    }
  }
  const canReview = !!detail?.can_manage && detail.stored_status !== 'cancelled' && detail.checkout_reference.startsWith('CHK-');
  return <View style={styles.screen}>
    <StatusBar style={theme.status} />
    <View style={[styles.header, { paddingTop: insets.top + 14, paddingLeft: insets.left + 12, paddingRight: insets.right + 18 }]}>
      <Pressable accessibilityRole="button" accessibilityLabel="Back to subscription details" onPress={() => router.canGoBack() ? router.back() : router.replace({ pathname: '/subscription-details', params: { id } })} style={styles.back}>
        <SymbolView name={{ ios: 'arrow.left', android: 'arrow_back', web: 'arrow_back' }} size={26} tintColor={theme.onMain} />
      </Pressable>
      <Text accessibilityRole="header" style={styles.title}>Manage Subscription</Text>
    </View>
    <ScrollView style={styles.scroll} contentInsetAdjustmentBehavior="never" contentContainerStyle={[styles.content, { paddingLeft: insets.left + 24, paddingRight: insets.right + 24, paddingBottom: (user ? 0 : insets.bottom) + 24 }]}>
      {error ? <View accessibilityRole="alert" style={styles.state}><Text style={styles.error}>{error}</Text><Pressable accessibilityRole="button" onPress={() => setRetry((value) => value + 1)} style={styles.primary}><Text style={styles.buttonText}>Try again</Text></Pressable></View> : !detail ? <View style={styles.state}><ActivityIndicator color={theme.main} /><Text style={styles.subtitle}>Loading subscription…</Text></View> : <>
        <View style={styles.section}>
          <View style={styles.heading}><Text accessibilityRole="header" style={styles.sectionTitle}>Change Plan</Text><Text style={styles.subtitle}>Upgrade your plan</Text></View>
          <Pressable accessibilityRole="button" accessibilityLabel="Choose a subscription plan" disabled={busy || detail.status !== 'active'} onPress={() => router.push({ pathname: '/subscription-upgrade', params: { id: String(detail.id) } })} style={({ pressed }) => [styles.card, pressed && styles.pressed]}>
            <View style={styles.planIcon}><SymbolView name={{ ios: 'chart.bar.fill', android: 'bar_chart', web: 'bar_chart' }} size={41} tintColor="#09a9e1" /></View>
            <View style={styles.copy}><Text style={styles.planName}>{detail.name}</Text><Text style={styles.price}>{subscriptionPrice(detail)}</Text></View>
            <SymbolView name={{ ios: 'chevron.right', android: 'chevron_right', web: 'chevron_right' }} size={25} tintColor="#20343e" />
          </Pressable>
        </View>
        <View style={styles.divider} />
        <View style={styles.renewalCard}>
          <View style={styles.renewalHeading}>
            <View style={styles.renewalIcon}><SymbolView name={{ ios: 'arrow.clockwise', android: 'autorenew', web: 'autorenew' }} size={27} tintColor={theme.accent ?? '#008c83'} /></View>
            <View style={styles.copy}>
              <Text style={styles.renewalEyebrow}>KEEP YOUR PLAN GOING</Text>
              <Text accessibilityRole="header" style={styles.renewalTitle}>Renew Subscription</Text>
            </View>
          </View>
          <Text style={styles.renewalDescription}>Continue with the plan that works for you.</Text>
          <View style={styles.renewalFooter}>
            <View style={styles.renewalDate}>
              <Text style={styles.renewalDateLabel}>Expiration date</Text>
              <Text style={styles.renewalDateValue}>{detail.expires_at ? subscriptionDate(detail.expires_at) : 'Not scheduled'}</Text>
            </View>
            <Pressable accessibilityRole="button" accessibilityLabel="Renew subscription" onPress={renewNotice} style={({ pressed }) => [styles.renewalButton, pressed && styles.pressed]}>
              <Text style={styles.renewalButtonText}>Renew</Text>
              <SymbolView name={{ ios: 'arrow.right', android: 'arrow_forward', web: 'arrow_forward' }} size={18} tintColor={theme.onMain} />
            </Pressable>
          </View>
        </View>
        <View style={styles.divider} />
        <View style={styles.section}>
          <Text accessibilityRole="header" style={styles.sectionTitle}>Payment Method</Text>
          <Text style={styles.subtitle}>Select a method to record a payment</Text>
          {paymentMethods.map((method) => <Pressable key={method} accessibilityRole="button" disabled={!detail.can_record_payment || busy} onPress={() => { setPaymentMethod(method); setNotice(''); }} style={({ pressed }) => [styles.card, (pressed || !detail.can_record_payment || busy) && styles.pressed]}>
            <View style={styles.paymentIcon}><SymbolView name={method === 'Bank Transfer' ? { ios: 'building.columns', android: 'account_balance', web: 'account_balance' } : method === 'PayPal' ? { ios: 'p.circle', android: 'payments', web: 'payments' } : { ios: 'creditcard', android: 'credit_card', web: 'credit_card' }} size={29} tintColor="#2d5388" /></View>
            <Text style={[styles.copy, styles.addonName, theme.buttonLabel]}>{method}</Text>
            <SymbolView name={{ ios: 'chevron.right', android: 'chevron_right', web: 'chevron_right' }} size={22} tintColor="#53656d" />
          </Pressable>)}
          {!detail.can_record_payment && <Text style={styles.subtitle}>You do not have permission to record payments.</Text>}
        </View>
        {canReviewOrders && detail.can_manage && <>
        <View style={styles.divider} />
        <View style={styles.section}>
          <Text accessibilityRole="header" style={styles.sectionTitle}>Order Approvals Management</Text>
          <Text style={styles.subtitle}>Review this order to approve or reject it.</Text>
          {notice ? <Text accessibilityRole="alert" style={styles.success}>{notice}</Text> : null}
          {!detail.can_manage && <Text style={styles.subtitle}>Only subscription administrators can approve or reject orders.</Text>}
          {detail.can_manage && !canReview && <Text style={styles.subtitle}>Complete checkout before reviewing an order. Cancelled orders cannot be reviewed.</Text>}
          {actionError ? <Text accessibilityRole="alert" style={styles.error}>{actionError}</Text> : null}
          {review ? <View style={styles.section}>
            <Text style={styles.subtitle}>{review === 'approve' ? 'Approve' : 'Reject'} this subscription?</Text>
            <Pressable accessibilityRole="button" disabled={busy} onPress={() => reviewOrder(review)} style={[styles.primary, busy && styles.pressed]}><Text style={styles.buttonText}>{busy ? 'Saving…' : 'Confirm'}</Text></Pressable>
            <Pressable accessibilityRole="button" disabled={busy} onPress={() => { setReview(null); setActionError(''); }} style={styles.update}><Text style={styles.updateText}>Go back</Text></Pressable>
          </View> : <View style={styles.reviewButtons}>
            <Pressable accessibilityRole="button" disabled={!canReview || busy || detail.approval_status === 'approved'} onPress={() => { setReview('approve'); setActionError(''); }} style={[styles.primary, styles.reviewButton, (!canReview || busy || detail.approval_status === 'approved') && styles.pressed]}><Text style={styles.buttonText}>Approve</Text></Pressable>
            <Pressable accessibilityRole="button" disabled={!canReview || busy || detail.approval_status === 'rejected'} onPress={() => { setReview('reject'); setActionError(''); }} style={[styles.primary, styles.reviewButton, styles.reject, (!canReview || busy || detail.approval_status === 'rejected') && styles.pressed]}><Text style={styles.buttonText}>Reject</Text></Pressable>
          </View>}
        </View>
        </>}
      </>}
    </ScrollView>
    {user && <BottomTabs role={user.role} active="Subscriptions" nested disabled={busy} />}
    {paymentMethod && detail ? <SubscriptionPaymentModal subscriptionId={detail.id} method={paymentMethod} onClose={() => setPaymentMethod(null)} onSaved={() => { setPaymentMethod(null); setNotice('Payment recorded successfully.'); setRetry((value) => value + 1); }} /> : null}
  </View>;
}

const createStyles = (theme: AppColors) => StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#fff' },
  header: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingBottom: 33, backgroundColor: theme.main },
  back: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  title: { flex: 1, color: theme.onMain, fontSize: 23, fontWeight: '600' },
  scroll: { flex: 1, marginTop: -16, borderTopLeftRadius: 35, borderTopRightRadius: 35, backgroundColor: '#fff' },
  content: { flexGrow: 1, paddingTop: 28, gap: 21 },
  section: { gap: 15 }, heading: { gap: 4 },
  renewalCard: { backgroundColor: theme.focus ?? '#eef9f6', borderWidth: 1, borderColor: '#d6eee6', borderRadius: 24, padding: 20, gap: 15 },
  renewalHeading: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  renewalIcon: { width: 48, height: 48, borderRadius: 16, backgroundColor: '#d9f1e9', alignItems: 'center', justifyContent: 'center' },
  renewalEyebrow: { fontSize: 10, fontWeight: '700', letterSpacing: 1, color: '#568276' },
  renewalTitle: { fontSize: 20, fontWeight: '600', color: '#173f37' },
  renewalDescription: { fontSize: 15, lineHeight: 22, color: '#58776e' },
  renewalFooter: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 16, borderTopWidth: 1, borderTopColor: '#d6eee6', paddingTop: 16 },
  renewalDate: { gap: 5 }, renewalDateLabel: { fontSize: 12, color: '#658278' }, renewalDateValue: { fontSize: 17, fontWeight: '600', color: '#173f37' },
  renewalButton: { flexDirection: 'row', gap: 10, alignItems: 'center', justifyContent: 'center', minHeight: 46, paddingHorizontal: 19, paddingVertical: 12, borderRadius: 15, backgroundColor: theme.accent ?? '#008c83' },
  renewalButtonText: { fontSize: 16, fontWeight: '600', color: theme.buttonText ?? theme.onMain },
  sectionTitle: { fontSize: 21, fontWeight: '600', color: '#14222c' },
  subtitle: { fontSize: 16, color: '#72818b', lineHeight: 22 },
  card: { flexDirection: 'row', alignItems: 'center', gap: 13, minHeight: 87, padding: 14, borderRadius: 20, borderWidth: 1, borderColor: '#edf0f3', backgroundColor: '#fcfdff', boxShadow: '0px 2px 7px #203a4710' },
  planIcon: { width: 60, height: 60, borderRadius: 30, backgroundColor: theme.focus ?? '#eaf8fc', justifyContent: 'center', alignItems: 'center' },
  paymentIcon: { width: 47, height: 43, backgroundColor: '#f2f6fb', borderRadius: 8, justifyContent: 'center', alignItems: 'center' },
  copy: { flex: 1, minWidth: 0, gap: 5 }, planName: { fontSize: 22, color: '#14222c', fontWeight: '500' },
  price: { fontSize: 20, color: '#14222c', fontWeight: '500' }, addonName: { fontSize: 17, color: '#14222c', fontWeight: '500' },
  primary: { backgroundColor: theme.main, borderRadius: 23, minHeight: 54, padding: 15, alignItems: 'center', justifyContent: 'center' },
  buttonText: { color: theme.buttonText ?? theme.onMain, fontSize: 19, fontWeight: '500', textAlign: 'center' },
  divider: { height: 1, backgroundColor: '#f0f3f5' }, update: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 2 }, updateText: { fontSize: 16, color: theme.buttonText ?? '#00858d' },
  reviewButtons: { flexDirection: 'row', gap: 12 }, reviewButton: { flex: 1 }, reject: { backgroundColor: '#d85f50' }, success: { color: '#23703e', fontSize: 15 }, pressed: { opacity: 0.55 }, state: { paddingVertical: 50, alignItems: 'center', gap: 20 }, error: { color: '#b63b35', fontSize: 15 },
});
