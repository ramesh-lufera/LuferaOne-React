import { type AppColors, useAppStyles, useAppColors } from '@/hooks/use-app-colors';
import { router, useFocusEffect } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { SymbolView } from 'expo-symbols';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, FlatList, Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { BillingPage, Currency, Invoice, Payment, invoiceHtml, billingMoney, billingRequest, invoicePage } from '../../services/billing';
import { useCurrentUser } from '@/hooks/use-current-user';
import { listBillingDownloads, openBillingDownload, printBillingDownload, shareBillingDownload, type BillingDownload } from '../../services/billingDownloads';
import { exportInvoices, inlineLogos, printBillingHtml } from '../../services/invoiceExport';
import { exportPaymentReceipt, loadPaymentReceipt, printPaymentReceipt } from '../../services/paymentReceipt';
import InvoicePreview from '@/components/invoice-preview';
import { canCreateInvoice } from '../../services/invoiceForm';
import { subscriptionDate } from '../../services/subscriptions';

type Tab = 'Invoices' | 'Payments';
type Row = { id: number; title: string; amount: number; date: string; status: string; invoice?: Invoice; payment?: Payment };

export default function BillingScreen() {
  const theme = useAppColors();
  const styles = useAppStyles(createStyles);
  const insets = useSafeAreaInsets();
  const [tab, setTab] = useState<Tab | 'Downloads'>('Invoices');
  const { user } = useCurrentUser();
  return <View style={styles.screen}>
    <StatusBar style={theme.status} />
    <View style={[styles.header, { paddingTop: insets.top + 14, paddingLeft: insets.left + 10, paddingRight: insets.right + 18 }]}>
      <Pressable accessibilityRole="button" accessibilityLabel="Back to More" onPress={() => router.canGoBack() ? router.back() : router.replace('/more')} style={styles.back}><SymbolView name={{ ios: 'arrow.left', android: 'arrow_back', web: 'arrow_back' }} size={25} tintColor={theme.onMain} /></Pressable>
      <Text accessibilityRole="header" style={styles.title}>Billing &amp; Invoices</Text>
    </View>
    <View style={[styles.body, { paddingLeft: insets.left + 20, paddingRight: insets.right + 20, paddingBottom: insets.bottom + 18 }]}>
      {tab === 'Invoices' && canCreateInvoice(user?.role) && <Pressable accessibilityRole="button" onPress={() => router.push('/invoice-create')} style={[styles.downloadButton, { marginBottom: 12 }]}><Text style={styles.downloadText}>Create invoice</Text></Pressable>}
      <View accessibilityRole="tablist" style={styles.tabs}>
        {(['Invoices', 'Payments', 'Downloads'] as const).map((item) => <Pressable accessibilityRole="tab" accessibilityState={{ selected: item === tab }} key={item} onPress={() => setTab(item)} style={[styles.tab, item === tab && styles.selectedTab]}><Text style={[styles.tabText, item === tab && styles.selectedText]}>{item}</Text></Pressable>)}
      </View>
      {tab === 'Downloads' ? <BillingDownloads /> : <BillingContent key={tab} tab={tab} />}
    </View>
  </View>;
}

function BillingContent({ tab }: { tab: Tab }) {
  const insets = useSafeAreaInsets();
  const theme = useAppColors();
  const styles = useAppStyles(createStyles);
  const { user } = useCurrentUser();
  const [rows, setRows] = useState<Row[]>([]);
  const [currency, setCurrency] = useState<Currency | null>(null);
  const [page, setPage] = useState(1);
  const [lastPage, setLastPage] = useState(1);
  const [retry, setRetry] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [downloading, setDownloading] = useState(false);
  const [exportError, setExportError] = useState('');
  const [progress, setProgress] = useState('');
  const [previewHtml, setPreviewHtml] = useState<string | null>(null);
  const [printingPreview, setPrintingPreview] = useState(false);
  const [selected, setSelected] = useState<Row | null>(null);
  const downloadRequest = useRef<AbortController | null>(null);
  const loadingRef = useRef(false);
  useEffect(() => () => downloadRequest.current?.abort(), []);

  useFocusEffect(useCallback(() => {
    void retry;
    const controller = new AbortController();
    setLoading(true); loadingRef.current = true; setError('');
    Promise.all([
      billingRequest<{ currency: Currency }>('/currencies/active', controller.signal),
      tab === 'Invoices' ? invoicePage(page, controller.signal) : billingRequest<BillingPage<Payment>>(`/payments?page=${page}&per_page=10`, controller.signal),
    ]).then(([active, result]) => {
      if (controller.signal.aborted) return;
      if (!active.currency?.symbol) throw new Error('No active billing currency is configured.');
      setCurrency(active.currency); setLastPage(result.last_page);
      const incoming: Row[] = tab === 'Invoices' ? (result.data as Invoice[]).map((invoice) => ({ id: invoice.id, title: invoice.invoice_number, amount: invoice.total_cents, date: invoice.issued_on, status: invoice.status, invoice })) : (result.data as Payment[]).map((payment) => ({ id: payment.id, title: payment.reference, amount: payment.amount_cents, date: payment.paid_at, status: 'Paid', payment }));
      setRows((current) => (page === 1 ? incoming : [...current, ...incoming]).filter((row, index, all) => all.findIndex((other) => other.id === row.id) === index));
    }).catch((failure) => { if (!controller.signal.aborted) setError(failure.message || 'Unable to load billing records.'); })
      .finally(() => { if (!controller.signal.aborted) { setLoading(false); loadingRef.current = false; } });
    return () => controller.abort();
  }, [tab, page, retry]));

  async function download(invoice?: Invoice, printing = false) {
    if (!currency || downloadRequest.current) return;
    const controller = new AbortController(); downloadRequest.current = controller;
    setDownloading(true); setExportError('');
    try {
      let invoices: Invoice[];
      if (invoice) invoices = [invoice];
      else {
        invoices = []; let next = 1; let last = 1;
        do {
          setProgress(`Preparing invoices · page ${next}`);
          const result = await invoicePage(next, controller.signal);
          invoices.push(...result.data); last = result.last_page; next++;
        } while (next <= last && !controller.signal.aborted);
        invoices = invoices.filter((record, index, all) => all.findIndex((other) => other.id === record.id) === index);
      }
      if (!controller.signal.aborted) {
        if (!invoices.length) throw new Error('No invoices to download.');
        setProgress('Preparing PDF…');
        if (printing) {
          const html = invoiceHtml(await inlineLogos(invoices), currency);
          if (!controller.signal.aborted) setPreviewHtml(html);
          return;
        }
        if (!user?.email) throw new Error('Your account is still loading. Please try again.');
        const result = await exportInvoices(invoices, currency, user.email);
        if (result.saved && !controller.signal.aborted) Alert.alert('PDF saved', `${result.filename} is available in Billing & Invoices → Downloads.`);
      }
    } catch (failure) {
      if (!controller.signal.aborted) setExportError(failure instanceof Error ? failure.message : 'Unable to export invoices. Please try again.');
    } finally {
      if (!controller.signal.aborted) { downloadRequest.current = null; setDownloading(false); setProgress(''); }
    }
  }

  async function downloadReceipt(payment: Payment, printing = false) {
    if (!currency || downloadRequest.current) return;
    const controller = new AbortController(); downloadRequest.current = controller;
    setDownloading(true); setExportError('');
    try {
      const receipt = await loadPaymentReceipt(payment.id, controller.signal);
      if (controller.signal.aborted) return;
      if (printing) { await printPaymentReceipt(receipt, currency); return; }
      if (!user?.email) throw new Error('Your account is still loading. Please try again.');
      const result = await exportPaymentReceipt(receipt, currency, user.email);
      if (result.saved && !controller.signal.aborted) Alert.alert('Receipt saved', `${result.filename} is available in Billing & Invoices → Downloads.`);
    } catch (failure) {
      if (!controller.signal.aborted) setExportError(failure instanceof Error ? failure.message : 'Unable to download the payment receipt. Please try again.');
    } finally {
      if (!controller.signal.aborted) { downloadRequest.current = null; setDownloading(false); }
    }
  }

  async function printPreview() {
    if (!previewHtml || printingPreview) return;
    setPrintingPreview(true); setExportError('');
    try { await printBillingHtml(previewHtml); }
    catch (failure) { setExportError(failure instanceof Error ? failure.message : 'Unable to print invoice. Please try again.'); }
    finally { setPrintingPreview(false); }
  }

  const money = (amount: number) => currency ? billingMoney(amount, currency) : '—';
  return <View style={styles.content}>
    {error ? <View style={styles.notice}><Text accessibilityRole="alert" style={styles.error}>{error}</Text><Pressable accessibilityRole="button" onPress={() => setRetry((value) => value + 1)} style={styles.retry}><Text style={styles.link}>Try again</Text></Pressable></View> : null}
    <FlatList data={rows} keyExtractor={(item) => String(item.id)} contentContainerStyle={styles.list} refreshing={loading && page === 1} onRefresh={() => { setPage(1); setRetry((value) => value + 1); }}
      ListEmptyComponent={<View style={styles.empty}>{loading ? <ActivityIndicator color={theme.main} /> : <Text style={styles.muted}>{error ? 'Billing records unavailable.' : `No ${tab.toLowerCase()} found.`}</Text>}</View>}
      renderItem={({ item }) => <Pressable accessibilityRole="button" accessibilityLabel={`View ${item.title}, ${item.status}`} onPress={() => { setSelected(item); setExportError(''); }} style={({ pressed }) => [styles.row, pressed && styles.pressed]}>
        <View style={styles.documentIcon}><SymbolView name={tab === 'Invoices' ? { ios: 'doc.text.fill', android: 'description', web: 'description' } : { ios: 'creditcard.fill', android: 'payments', web: 'payments' }} size={25} tintColor="#4e67be" /></View>
        <View style={styles.rowCopy}><Text style={styles.invoiceNumber}>{item.title}</Text><Text style={styles.summary}>{money(item.amount)} · {subscriptionDate(item.date)}</Text>{item.payment && <Text style={styles.paymentMethod}>{item.payment.payment_method}</Text>}</View>
        <View style={[styles.badge, item.status !== 'Paid' && styles.pendingBadge]}><Text style={[styles.status, item.status !== 'Paid' && styles.pendingText]}>{item.status}</Text></View>
        <SymbolView name={{ ios: 'chevron.right', android: 'chevron_right', web: 'chevron_right' }} size={21} tintColor="#485b68" />
      </Pressable>}
      ListFooterComponent={page < lastPage ? <Pressable accessibilityRole="button" disabled={loading} onPress={() => { if (!loadingRef.current) { loadingRef.current = true; setPage((value) => value + 1); } }} style={styles.loadMore}>{loading ? <ActivityIndicator color={theme.main} /> : <Text style={styles.link}>Load more</Text>}</Pressable> : undefined} />
    {tab === 'Invoices' && <View style={styles.downloadSection}>
      <View style={styles.downloadHint}><View style={styles.downloadIcon}><SymbolView name={{ ios: 'arrow.down.to.line', android: 'download', web: 'download' }} size={28} tintColor={theme.focusIcon ?? '#11b0af'} /></View><Text style={styles.hintText}>Download your invoices{ '\n' }in PDF format.</Text></View>
      {exportError ? <Text accessibilityRole="alert" style={styles.error}>{exportError}</Text> : null}
      <Pressable accessibilityRole="button" disabled={downloading || !currency || rows.length === 0 || loading} onPress={() => download()} style={({ pressed }) => [styles.downloadButton, (pressed || downloading || !currency || rows.length === 0 || loading) && styles.pressed]}><Text style={styles.downloadText}>{downloading ? progress || 'Preparing PDF…' : 'Download All'}</Text></Pressable>
    </View>}
    <Modal visible={selected !== null} transparent animationType="slide" onRequestClose={() => { if (!downloading && !printingPreview) { if (previewHtml) setPreviewHtml(null); else setSelected(null); } }}>
      {previewHtml ? <View style={[styles.previewScreen, { paddingTop: insets.top + 12, paddingBottom: insets.bottom + 12 }]}>
        <View style={styles.previewToolbar}><Text accessibilityRole="header" style={styles.dialogTitle}>Invoice preview</Text>
          <Pressable accessibilityRole="button" disabled={printingPreview} onPress={() => setPreviewHtml(null)} style={styles.close}><Text style={styles.link}>Back</Text></Pressable>
        </View>
        <InvoicePreview html={previewHtml} />
        <View style={styles.previewActions}>
          {exportError ? <Text accessibilityRole="alert" style={styles.error}>{exportError}</Text> : null}
          <Pressable accessibilityRole="button" disabled={printingPreview} onPress={() => void printPreview()} style={[styles.downloadButton, printingPreview && styles.pressed]}><Text style={styles.downloadText}>{printingPreview ? 'Opening print…' : 'Print'}</Text></Pressable>
        </View>
      </View> : <View style={styles.scrim}><View accessibilityViewIsModal style={styles.dialog}><ScrollView contentContainerStyle={styles.dialogContent}>
        <Text accessibilityRole="header" style={styles.dialogTitle}>{selected?.title}</Text>
        {selected?.invoice ? <>
          <Text style={styles.muted}>{selected.invoice.customer_name}</Text>
          {[['Issued', subscriptionDate(selected.invoice.issued_on)], ['Due', subscriptionDate(selected.invoice.due_on)], ['Status', selected.invoice.status], ['Total', money(selected.invoice.total_cents)], ['Paid', money(selected.invoice.paid_cents)], ['Balance', money(selected.invoice.balance_cents)]].map(([label, value]) => <View key={label} style={styles.fact}><Text style={styles.muted}>{label}</Text><Text style={styles.factValue}>{value}</Text></View>)}
          {selected.invoice.items.map((item, index) => <View key={index} style={styles.fact}><Text style={[styles.muted, styles.rowCopy]}>{item.description}</Text><Text style={styles.factValue}>{money(item.line_total_cents)}</Text></View>)}
          {exportError ? <Text accessibilityRole="alert" style={styles.error}>{exportError}</Text> : null}
          <Pressable accessibilityRole="button" disabled={downloading} onPress={() => download(selected.invoice)} style={styles.downloadButton}><Text style={styles.downloadText}>{downloading ? 'Preparing PDF…' : 'Download PDF'}</Text></Pressable>
          <Pressable accessibilityRole="button" disabled={downloading || !currency} onPress={() => download(selected.invoice, true)} style={styles.downloadButton}><Text style={styles.downloadText}>View and Print</Text></Pressable>
        </> : selected?.payment ? <>
          {[['Service', selected.payment.service || '—'], ['Invoice ID', selected.payment.invoice_number || String(selected.payment.invoice_id)], ['Customer', selected.payment.title], ['Amount', money(selected.payment.amount_cents)], ['Date', subscriptionDate(selected.payment.paid_at)], ['Method', selected.payment.payment_method], ['Remarks', selected.payment.remarks]].map(([label, value]) => <View key={label} style={styles.paymentFact}><Text style={styles.muted}>{label}</Text><Text style={styles.factValue}>{value}</Text></View>)}
          {exportError ? <Text accessibilityRole="alert" style={styles.error}>{exportError}</Text> : null}
          <Pressable accessibilityRole="button" disabled={downloading || !currency} onPress={() => downloadReceipt(selected.payment!)} style={({ pressed }) => [styles.downloadButton, (pressed || downloading || !currency) && styles.pressed]}><Text style={styles.downloadText}>{downloading ? 'Preparing receipt…' : 'Payment Receipt'}</Text></Pressable>
          <Pressable accessibilityRole="button" disabled={downloading || !currency} onPress={() => downloadReceipt(selected.payment!, true)} style={styles.downloadButton}><Text style={styles.downloadText}>Print receipt</Text></Pressable>
        </> : null}
      </ScrollView><Pressable accessibilityRole="button" disabled={downloading} onPress={() => setSelected(null)} style={styles.close}><Text style={styles.link}>Close</Text></Pressable></View></View>}
    </Modal>
  </View>;
}

function BillingDownloads() {
  const styles = useAppStyles(createStyles);
  const theme = useAppColors();
  const { user, error: accountError } = useCurrentUser();
  const [files, setFiles] = useState<BillingDownload[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [revision, setRevision] = useState(0);
  const [busy, setBusy] = useState(false);
  const operation = useRef(false);
  useEffect(() => {
    if (!user?.email) return;
    let active = true;
    listBillingDownloads(user.email).then(result => { if (active) { setFiles(result); setError(''); } })
      .catch(failure => { if (active) setError(failure.message || 'Unable to load downloads.'); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [user?.email, revision]);
  async function act(file: BillingDownload, action: 'Open' | 'Share' | 'Print') {
    if (operation.current) return;
    operation.current = true; setBusy(true);
    try { await (action === 'Open' ? openBillingDownload(file) : action === 'Print' ? printBillingDownload(file) : shareBillingDownload(file)); }
    catch (failure) { Alert.alert('PDF', failure instanceof Error ? failure.message : 'Unable to open PDF.'); }
    finally { operation.current = false; setBusy(false); }
  }
  return <View style={styles.content}>
    <Text style={styles.muted}>PDFs saved on this device. Open, share or print them anytime.</Text>
    {(error || accountError) && <Text accessibilityRole="alert" style={styles.error}>{error || 'Unable to load your account. Reopen this screen to try again.'}</Text>}
    <FlatList data={files} keyExtractor={file => file.uri} refreshing={loading && !accountError} onRefresh={() => { setLoading(true); setRevision(value => value + 1); }}
      ListEmptyComponent={<View style={styles.empty}>{loading && !accountError ? <ActivityIndicator color={theme.main} /> : <Text style={styles.muted}>No downloaded PDFs yet. Download an invoice or payment receipt to see it here.</Text>}</View>}
      renderItem={({ item }) => <View style={styles.downloadSection}>
        <Text style={styles.invoiceNumber}>{item.filename}</Text>
        <Text style={styles.summary}>{new Date(item.savedAt).toLocaleString()}</Text>
        <View style={styles.fact}>{(['Open', 'Share', 'Print'] as const).map(action => <Pressable key={action} accessibilityRole="button" accessibilityLabel={`${action} ${item.filename}`} disabled={busy} onPress={() => void act(item, action)} style={[styles.retry, busy && styles.pressed]}><Text style={styles.link}>{action}</Text></Pressable>)}</View>
      </View>} />
  </View>;
}

const createStyles = (theme: AppColors) => StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#fff' }, header: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingBottom: 31, backgroundColor: theme.main }, back: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }, title: { color: theme.onMain, fontSize: 23, fontWeight: '500' },
  body: { flex: 1, marginTop: -15, borderTopLeftRadius: 29, borderTopRightRadius: 29, backgroundColor: '#fff', paddingTop: 14 }, tabs: { backgroundColor: '#eef3f6', borderRadius: 22, flexDirection: 'row', marginBottom: 16 }, tab: { flex: 1, minHeight: 46, paddingVertical: 13, alignItems: 'center', justifyContent: 'center', borderRadius: 21, borderBottomWidth: 2, borderBottomColor: 'transparent' }, selectedTab: { backgroundColor: '#fff', borderBottomColor: '#008e91', boxShadow: '0px 1px 5px #263b4510' }, tabText: { fontSize: 16, color: '#263b45' }, selectedText: { color: '#007b84', fontWeight: '600' },
  content: { flex: 1 }, list: { paddingBottom: 12 }, row: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 84, paddingVertical: 17, borderBottomWidth: 1, borderBottomColor: '#e9eff2' }, documentIcon: { width: 43, height: 43, borderRadius: 22, backgroundColor: '#edf2fc', alignItems: 'center', justifyContent: 'center' }, rowCopy: { flex: 1, minWidth: 0, gap: 5 }, invoiceNumber: { fontSize: 15, color: '#14222c', fontWeight: '600' }, summary: { fontSize: 12, color: '#43545e' }, paymentMethod: { color: '#72818b', fontSize: 12 }, badge: { paddingVertical: 5, paddingHorizontal: 9, borderRadius: 20, backgroundColor: '#e4f9e8', maxWidth: 92 }, status: { color: '#247142', fontSize: 12 }, pendingBadge: { backgroundColor: '#fff4dd' }, pendingText: { color: '#926820' },
  downloadSection: { gap: 15, paddingTop: 16 }, downloadHint: { flexDirection: 'row', alignItems: 'center', gap: 12, borderRadius: 15, backgroundColor: theme.focus ?? '#e3f9f9', padding: 14 }, downloadIcon: { width: 42, height: 42, alignItems: 'center', justifyContent: 'center', borderRadius: 22, backgroundColor: theme.focus ?? '#d5f4f4' }, hintText: { flex: 1, color: '#25434d', fontSize: 14, lineHeight: 21 }, downloadButton: { minHeight: 48, borderWidth: 1, borderColor: theme.accent ?? '#009394', borderRadius: 18, padding: 13, alignItems: 'center', justifyContent: 'center' }, downloadText: { fontSize: 16, fontWeight: '600', color: theme.buttonText ?? '#00848b', textAlign: 'center' },
  empty: { paddingVertical: 45, alignItems: 'center' }, muted: { fontSize: 14, color: '#72818b', lineHeight: 21 }, error: { color: '#b63b35', fontSize: 14 }, notice: { padding: 12, gap: 6 }, retry: { paddingVertical: 10 }, link: { color: theme.buttonText ?? '#008e91', fontSize: 16, fontWeight: '600' }, loadMore: { minHeight: 50, alignItems: 'center', justifyContent: 'center' }, pressed: { opacity: 0.5 },
  previewScreen: { flex: 1, backgroundColor: '#fff', paddingTop: 32, paddingBottom: 24 }, previewToolbar: { paddingHorizontal: 20, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }, previewActions: { padding: 20, gap: 12 },
  scrim: { flex: 1, backgroundColor: '#14222c66', alignItems: 'center', justifyContent: 'center', padding: 24 }, dialog: { width: '100%', maxWidth: 440, maxHeight: '85%', backgroundColor: '#fff', padding: 22, borderRadius: 22, gap: 14 }, dialogContent: { gap: 18 }, dialogTitle: { fontSize: 22, color: '#14222c', fontWeight: '600' }, fact: { flexDirection: 'row', gap: 12, justifyContent: 'space-between', alignItems: 'center' }, factValue: { fontSize: 15, color: '#263b45', flexShrink: 1 }, paymentFact: { gap: 4 }, close: { minHeight: 44, alignItems: 'center', justifyContent: 'center' },
});
