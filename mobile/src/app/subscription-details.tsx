import { BottomTabs } from '@/components/bottom-tabs';
import { useCurrentUser } from '@/hooks/use-current-user';
import { type AppColors, useAppStyles, useAppColors } from '@/hooks/use-app-colors';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { SymbolView } from 'expo-symbols';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Modal, Pressable, ScrollView, StyleSheet, Switch, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { SubscriptionDetail, subscriptionDate, subscriptionLabel, subscriptionPrice, subscriptionRequest } from '../../services/subscriptions';

import { SubscriptionSupportModal } from '@/components/subscription-support-modal';


export default function SubscriptionDetailsScreen() {
  const { user } = useCurrentUser();
  const canReviewOrders = !!user && user.role !== 'user';
  const theme = useAppColors();
  const styles = useAppStyles(createStyles);
  const { id } = useLocalSearchParams<{ id: string }>();
  const insets = useSafeAreaInsets();
  const [detail, setDetail] = useState<SubscriptionDetail | null>(null);
  const [supportOpen, setSupportOpen] = useState(false);
  const [error, setError] = useState('');
  const [retry, setRetry] = useState(0);
  const [panel, setPanel] = useState<'cancel' | 'approve' | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [actionError, setActionError] = useState('');
  const mutation = useRef<AbortController | null>(null);

  useFocusEffect(useCallback(() => {
    const controller = new AbortController();
    setDetail(null); setError('');
    if (!id || !/^\d+$/.test(id)) { setError('Invalid subscription.'); return; }
    subscriptionRequest<{ subscription: SubscriptionDetail }>(`/${id}`, controller.signal)
      .then((result) => { if (!controller.signal.aborted) setDetail(result.subscription); })
      .catch((failure) => { if (!controller.signal.aborted) setError(failure.message || 'Unable to load subscription.'); });
    return () => controller.abort();
  }, [id, retry]));
  useEffect(() => () => mutation.current?.abort(), []);

  async function update(action: 'cancel' | 'approve') {
    if (!detail || mutation.current) return;
    if (action === 'approve' && (!canReviewOrders || !detail.can_manage || detail.status !== 'pending' || !detail.checkout_reference.startsWith('CHK-'))) return;
    const controller = new AbortController();
    mutation.current = controller;
    setBusy(true); setActionError(''); setNotice('');
    try {
      const result = await subscriptionRequest<{ subscription: SubscriptionDetail }>(`/${detail.id}`, controller.signal, {
        method: 'PATCH', body: JSON.stringify({ action }),
      });
      if (!controller.signal.aborted) { setDetail(result.subscription); setPanel(null); if (action === 'approve') setNotice('Order approved. This subscription is now in Active plans.'); }
    } catch (failure) {
      if (!controller.signal.aborted) setActionError(failure instanceof Error ? failure.message : 'Unable to update subscription.');
    } finally {
      if (!controller.signal.aborted) { mutation.current = null; setBusy(false); }
    }
  }
  const close = () => { if (!busy) { setPanel(null); setActionError(''); } };
  const label = detail ? subscriptionLabel(detail) : '';
  const addons = detail?.components?.filter((part) => part.is_addon) || [];

  return <View style={styles.screen}>
    <StatusBar style={theme.status} />
    <View style={[styles.header, { paddingTop: insets.top + 14, paddingLeft: insets.left + 14, paddingRight: insets.right + 20 }]}>
      <Pressable accessibilityRole="button" accessibilityLabel="Back to subscriptions" onPress={() => router.canGoBack() ? router.back() : router.replace('/subscriptions')} style={styles.back}>
        <SymbolView name={{ ios: 'arrow.left', android: 'arrow_back', web: 'arrow_back' }} size={27} tintColor={theme.onMain} />
      </Pressable>
      <Text accessibilityRole="header" style={styles.headerTitle}>Subscription Details</Text>
    </View>
    <ScrollView style={styles.scroll} contentInsetAdjustmentBehavior="never" contentContainerStyle={[styles.content, { paddingLeft: insets.left + 24, paddingRight: insets.right + 24, paddingBottom: (user ? 0 : insets.bottom) + 20 }]}>
      {error ? <View accessibilityRole="alert" style={styles.state}><Text style={styles.error}>{error}</Text><Pressable accessibilityRole="button" onPress={() => setRetry((value) => value + 1)} style={styles.primary}><Text style={styles.primaryText}>Try again</Text></Pressable></View> : !detail ? <View style={styles.state}><ActivityIndicator color={theme.main} /><Text style={styles.muted}>Loading subscription…</Text></View> : <>
        <View style={styles.identity}>
          <View style={styles.planIcon}><SymbolView name={{ ios: 'crown.fill', android: 'workspace_premium', web: 'workspace_premium' }} size={49} tintColor={theme.onMain} /></View>
          <Text accessibilityRole="header" style={styles.planName}>{detail.name}</Text>
          <Text style={styles.business}>{detail.business_name || '—'}</Text>
          <View style={[styles.badge, detail.status === 'active' ? styles.activeBadge : detail.status === 'pending' ? styles.pendingBadge : styles.inactiveBadge]}><Text style={[styles.status, detail.status === 'active' && styles.activeText]}>{label}</Text></View>
        </View>
        <View style={styles.card}>
          {[
            ['Subscription ID', `SUB-${detail.id}`],
            ['Start Date', subscriptionDate(detail.starts_at)],
            [detail.status === 'active' && detail.auto_renewal ? 'Next Billing Date' : 'Expiration Date', subscriptionDate(detail.expires_at)],
            ['Amount', subscriptionPrice(detail)],
          ].map(([title, value]) => <View key={title} style={styles.fact}><Text style={styles.factTitle}>{title}</Text><Text style={styles.factValue}>{value}</Text></View>)}
        </View>
        <View style={styles.addons}>
          <Text accessibilityRole="header" style={styles.sectionTitle}>Add-ons</Text>
          {addons.length ? <>
            {addons.map((addon, index) => <View key={`${addon.key}-${addon.id}-${index}`} style={styles.addon}>
              <View style={styles.addonCopy}><Text style={styles.addonName}>{addon.name}</Text><Text style={styles.addonPrice}>{subscriptionPrice({ ...detail, total: addon.total, duration_value: addon.duration.value, duration_unit: addon.duration.unit })}</Text></View>
              <Switch accessibilityLabel={`${addon.name} included`} value disabled trackColor={{ false: '#dbe5e7', true: theme.main }} thumbColor="#fff" />
            </View>)}
            <Text style={styles.note}>Included in this subscription. Add-on changes are managed in the web app.</Text>
          </> : <Text style={styles.muted}>No add-ons included.</Text>}
        </View>
        <View style={styles.actions}>
          {notice ? <Text accessibilityRole="alert" style={styles.success}>{notice}</Text> : null}
          {detail.status === 'pending' ? <>
            {detail.can_resume ? <Pressable accessibilityRole="button" onPress={() => router.push({ pathname: '/cart', params: { subscription: String(detail.id) } })} style={({ pressed }) => [styles.primary, pressed && styles.pressed]}><Text style={styles.primaryText}>Continue to Cart</Text></Pressable> : <View style={styles.pendingOrder}><Text style={styles.pendingOrderTitle}>Pending Order</Text><Text style={styles.muted}>{detail.checkout_reference.startsWith('CHK-') ? 'Awaiting approval' : 'Customer checkout'}</Text></View>}
            {detail.upgrade && <Pressable accessibilityRole="button" onPress={() => router.push({ pathname: '/subscription-upgrade', params: { id: String(detail.upgrade!.from_subscription_id) } })} style={({ pressed }) => [styles.primary, pressed && styles.pressed]}><Text style={styles.primaryText}>Continue upgrade payment</Text></Pressable>}
            {canReviewOrders && detail.can_manage && !detail.can_resume && detail.checkout_reference.startsWith('CHK-') ? <>
              <Pressable accessibilityRole="button" disabled={!detail.can_manage || busy} onPress={() => { setActionError(''); setPanel('approve'); }} style={({ pressed }) => [styles.primary, (pressed || !detail.can_manage || busy) && styles.pressed]}><Text style={styles.primaryText}>Approve Order</Text></Pressable>
              {!detail.can_manage && <Text style={styles.note}>Only subscription administrators can approve orders.</Text>}
            </> : null}
            <Pressable accessibilityRole="button" onPress={() => { setActionError(''); setPanel('cancel'); }} style={({ pressed }) => [styles.secondary, pressed && styles.pressed]}><Text style={styles.secondaryText}>Cancel Order</Text></Pressable>
            <Pressable accessibilityRole="link" onPress={() => setSupportOpen(true)} style={styles.supportLink}><Text style={styles.supportLinkText}>Contact Support</Text></Pressable>
          </> : <>
            <Pressable accessibilityRole="button" onPress={() => router.push({ pathname: '/manage-subscription', params: { id: String(detail.id) } })} style={({ pressed }) => [styles.primary, pressed && styles.pressed]}><Text style={styles.primaryText}>Manage Subscription</Text></Pressable>
            <Pressable accessibilityRole="button" disabled={detail.stored_status === 'cancelled'} onPress={() => { setActionError(''); setPanel('cancel'); }} style={({ pressed }) => [styles.secondary, (pressed || detail.stored_status === 'cancelled') && styles.pressed]}><Text style={styles.secondaryText}>{detail.stored_status === 'cancelled' ? 'Subscription Cancelled' : 'Cancel Subscription'}</Text></Pressable>
          </>}
        </View>
      </>}
    </ScrollView>
    {user && <BottomTabs role={user.role} active="Subscriptions" nested disabled={busy} />}
    <Modal visible={panel !== null} transparent animationType="fade" onRequestClose={close}>
      <View style={styles.scrim}><View accessibilityViewIsModal style={styles.dialog}>
        <Text accessibilityRole="header" style={styles.sectionTitle}>{panel === 'approve' ? 'Approve Order' : detail?.status === 'pending' ? 'Cancel Order' : 'Cancel Subscription'}</Text>
        {actionError ? <Text accessibilityRole="alert" style={styles.error}>{actionError}</Text> : null}
        {panel === 'approve' ? <>
          <Text style={styles.dialogCopy}>Approve the order for {detail?.name}? It will move to Active plans.</Text>
          <Pressable accessibilityRole="button" disabled={busy} onPress={() => update('approve')} style={[styles.primary, busy && styles.pressed]}><Text style={styles.primaryText}>{busy ? 'Approving…' : 'Confirm Approval'}</Text></Pressable>
        </> : detail?.status === 'pending' ? <>
          <Text style={styles.dialogCopy}>Cancel the pending order for {detail.name}?</Text>
          <Pressable accessibilityRole="button" disabled={busy} onPress={() => update('cancel')} style={[styles.primary, busy && styles.pressed]}><Text style={styles.primaryText}>{busy ? 'Cancelling…' : 'Confirm Cancellation'}</Text></Pressable>
        </> : <Text style={styles.dialogCopy}>Only pending subscriptions can be cancelled. {detail?.status === 'active' ? 'You can turn off auto renewal in Manage Subscription.' : 'This subscription is already inactive.'}</Text>}
        <Pressable accessibilityRole="button" disabled={busy} onPress={close} style={styles.secondary}><Text style={styles.secondaryText}>Close</Text></Pressable>
      </View></View>
    </Modal>
    {supportOpen && detail?.status === 'pending' ? <SubscriptionSupportModal subscriptionId={detail.id} onClose={() => setSupportOpen(false)} /> : null}
  </View>;
}

const createStyles = (theme: AppColors) => StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#fff' },
  header: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingBottom: 42, backgroundColor: theme.main },
  back: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  headerTitle: { flex: 1, color: theme.onMain, fontSize: 23, fontWeight: '600' },
  scroll: { flex: 1, marginTop: -23, borderTopLeftRadius: 40, borderTopRightRadius: 85, backgroundColor: '#fff' },
  content: { flexGrow: 1, paddingTop: 20, gap: 22 },
  identity: { alignItems: 'center', gap: 8 },
  planIcon: { width: 90, height: 90, borderRadius: 45, alignItems: 'center', justifyContent: 'center', backgroundColor: '#ad30e6', borderWidth: 2, borderColor: '#9925d0', marginBottom: 4 },
  planName: { fontSize: 28, fontWeight: '700', color: '#14222c', textAlign: 'center' },
  business: { fontSize: 20, color: '#40545d', textAlign: 'center' },
  badge: { borderRadius: 22, paddingHorizontal: 15, paddingVertical: 6 },
  activeBadge: { backgroundColor: '#e0f8e5' }, pendingBadge: { backgroundColor: '#fff1cf' }, inactiveBadge: { backgroundColor: '#edf0f3' },
  status: { fontSize: 16, color: '#44525c' }, activeText: { color: '#23703e' },
  card: { backgroundColor: '#f0f4fa', borderRadius: 23, padding: 20, gap: 19 },
  fact: { gap: 3 }, factTitle: { color: '#53656d', fontSize: 16 }, factValue: { color: '#14222c', fontSize: 18, fontWeight: '500' },
  addons: { gap: 14 }, sectionTitle: { fontSize: 21, fontWeight: '600', color: '#14222c' },
  addon: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 7, borderBottomWidth: 1, borderBottomColor: '#f0f3f5' },
  addonCopy: { flex: 1, gap: 5 }, addonName: { fontSize: 17, color: '#14222c' }, addonPrice: { fontSize: 15, color: '#33454e' },
  note: { fontSize: 12, color: '#72818b', lineHeight: 18 }, muted: { fontSize: 15, color: '#72818b', lineHeight: 22 },
  pendingOrder: { backgroundColor: '#fff7e5', padding: 15, borderRadius: 20, alignItems: 'center', gap: 5 },
  pendingOrderTitle: { fontSize: 18, fontWeight: '600', color: '#946319' },
  supportLink: { minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  success: { color: '#23703e', fontSize: 15, lineHeight: 22, textAlign: 'center' },
  supportLinkText: { color: '#00868c', textDecorationLine: 'underline', fontSize: 15 },
  actions: { gap: 12, marginTop: 'auto', paddingTop: 4 },
  primary: { backgroundColor: theme.main, borderRadius: 22, minHeight: 51, padding: 14, justifyContent: 'center', alignItems: 'center' },
  primaryText: { color: theme.buttonText ?? theme.onMain, fontSize: 17, fontWeight: '600', textAlign: 'center' },
  secondary: { borderWidth: 1, borderColor: theme.main, borderRadius: 24, minHeight: 47, padding: 12, justifyContent: 'center', alignItems: 'center' },
  secondaryText: { color: theme.buttonText ?? '#00868c', fontSize: 16, fontWeight: '500', textAlign: 'center' },
  pressed: { opacity: 0.5 }, state: { paddingVertical: 60, gap: 20, alignItems: 'center' }, error: { color: '#b63b35', fontSize: 15, textAlign: 'center' },
  scrim: { flex: 1, backgroundColor: '#14222c66', alignItems: 'center', justifyContent: 'center', padding: 24 },
  dialog: { width: '100%', maxWidth: 440, backgroundColor: '#fff', borderRadius: 22, padding: 24, gap: 20 },
  dialogCopy: { fontSize: 16, color: '#40545d', lineHeight: 24 }, renewal: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
});
