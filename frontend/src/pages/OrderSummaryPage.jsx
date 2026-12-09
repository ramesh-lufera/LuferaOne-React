import { useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Icon } from '@iconify/react';
import MasterLayout from '../masterLayout/MasterLayout';
import ModulePageHeader from '../components/ModulePageHeader';
import RecordPaymentModal from '../components/RecordPaymentModal';
import ModuleTable, { ModuleTableToolbar, ModuleTablePagination } from '../components/ModuleTable';
import { api } from '../services/api';
import useActiveCurrency from '../helper/useActiveCurrency';
import './OrderSummaryPage.css';

const cents = (value) => Math.round(Number(value || 0) * 100);
const date = (value) => value ? new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Kolkata' }).format(new Date(value)) : '—';
const paymentColumns = [{ label: 'Date', width: 220 }, { label: 'Reference', width: 220 }, { label: 'Payment Mode', width: 280 }, { label: 'Amount', width: 200 }];

export default function OrderSummaryPage() {
  const { money: formatMoney, error: currencyError, retry: retryCurrency } = useActiveCurrency();
  const money = (value) => formatMoney(value / 100);
  const [params] = useSearchParams();
  const id = params.get('id');
  const [record, setRecord] = useState(null);
  const [error, setError] = useState('');
  const [retry, setRetry] = useState(0);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [historySearch, setHistorySearch] = useState('');
  const [historyLimit, setHistoryLimit] = useState(10);
  const [historyPage, setHistoryPage] = useState(1);
  const [paymentOpen, setPaymentOpen] = useState(false);
  const [invoiceLoading, setInvoiceLoading] = useState(false);
  const [invoiceError, setInvoiceError] = useState('');
  const [notice, setNotice] = useState('');
  const invoiceRequest = useRef(null);
  useEffect(() => {
    setRecord(null);
    setHistoryOpen(false);
    setPaymentOpen(false);
    setError('');
    setNotice('');
    invoiceRequest.current?.abort();
    if (!/^[1-9][0-9]*$/.test(id || '')) { setError('Select a subscription to view its order summary.'); return; }
    const controller = new AbortController();
    api(`/subscriptions/${id}`, { signal: controller.signal }).then((result) => {
      if (!controller.signal.aborted) setRecord(result.subscription);
    }).catch((failure) => { if (!controller.signal.aborted) setError(failure.message); });
    return () => { controller.abort(); invoiceRequest.current?.abort(); };
  }, [id, retry]);

  async function openPayment() {
    invoiceRequest.current?.abort();
    const controller = new AbortController();
    invoiceRequest.current = controller;
    setPaymentOpen(true);
    setInvoiceLoading(true);
    setInvoiceError('');
    setNotice('');
    try {
      const result = await api(`/subscriptions/${id}/payment-invoice`, { method: 'POST', signal: controller.signal });
      if (!controller.signal.aborted) setRecord(result.subscription);
    } catch (failure) { if (!controller.signal.aborted) setInvoiceError(failure.message); }
    finally { if (!controller.signal.aborted) setInvoiceLoading(false); }
  }
  function paymentSaved(result) {
    setRecord((current) => ({ ...current, ...result.subscription, payments: [result.payment, ...(current.payments || [])] }));
    setNotice(result.message);
    setHistoryOpen(true);
  }
  const payments = record?.payments || [];
  const filteredPayments = payments.filter((payment) => [date(payment.date), payment.reference || `PAY-${String(payment.id).padStart(6, '0')}`, payment.payment_method, payment.amount].join(' ').toLowerCase().includes(historySearch.toLowerCase()));
  const historyPages = Math.max(1, Math.ceil(filteredPayments.length / historyLimit));
  const currentHistoryPage = Math.min(historyPage, historyPages);
  const pagePayments = filteredPayments.slice((currentHistoryPage - 1) * historyLimit, currentHistoryPage * historyLimit);
  const upgrade = record?.upgrade;
  const components = upgrade?.original_components || record?.components || [];
  const baseTotal = components.reduce((sum, part) => sum + cents(part.base_amount ?? Number(part.total) - Number(part.tax_amount || 0)), 0);
  const paid = payments.reduce((sum, payment) => sum + cents(payment.amount), 0);
  const total = cents(record?.total);
  const recordPaymentAllowed = record?.can_record_payment && record?.payment_status !== 'not_submitted' && record?.stored_status !== 'cancelled';
  const period = record ? `${record.duration_value} ${record.duration_unit[0].toUpperCase()}${record.duration_unit.slice(1)}${Number(record.duration_value) === 1 ? '' : 's'}` : '';
  return <MasterLayout>
    <div className="order-summary-heading"><ModulePageHeader title="Order Summary" actions={<>
      <button type="button" data-theme-exempt className="order-summary-payment-button" disabled={!recordPaymentAllowed} onClick={openPayment}><Icon icon="lucide:edit" aria-hidden="true" />Record Payment</button>
    </>} /></div>
    {currencyError && <div role="alert" className="alert alert-danger">Unable to load the active currency. <button type="button" className="btn btn-sm btn-outline-danger" onClick={retryCurrency}>Try again</button></div>}
    {error ? <div role="alert" className="alert alert-danger">{error} <button type="button" className="btn btn-sm btn-outline-danger" onClick={() => setRetry((value) => value + 1)}>Try again</button> <Link to="/subscriptions">Back to Subscriptions</Link></div> : !record ? <p role="status">Loading order summary…</p> : <div className="order-summary-page">
      {notice && <div role="status" className="alert alert-success">{notice}</div>}
      <div className="order-summary-grid">
        <section className="card order-summary-card" aria-labelledby="order-plan-title"><h2 id="order-plan-title">Plan Details</h2><dl className="order-plan-details">
          <div><dt>Plan Name</dt><dd>{record.name}</dd></div><div><dt>Plan Duration</dt><dd>{period}</dd></div><div><dt>Validity</dt><dd>{record.starts_at && record.expires_at ? `${date(record.starts_at).replaceAll('/', '-')} to ${date(record.expires_at).replaceAll('/', '-')}` : 'Not started'}</dd></div><div><dt>Status</dt><dd>{record.status_label || (record.stored_status === 'cancelled' ? 'Cancelled' : record.status[0].toUpperCase() + record.status.slice(1))}</dd></div>
          {upgrade && <div><dt>Upgraded From</dt><dd><Link to={`/subscriptions/order-summary?id=${upgrade.from_subscription_id}`}>{upgrade.from_name}</Link></dd></div>}
        </dl></section>
        <section className="card order-summary-card" aria-labelledby="order-total-title"><h2 id="order-total-title">Sub Total <span>{money(baseTotal)}</span></h2><div className="order-summary-breakdown">
          {components.map((part, index) => <details className="order-summary-part" key={index}><summary><span>{part.is_addon ? 'Add-on: ' : ''}{part.name}</span><strong>{money(cents(part.total))}</strong></summary><dl><div><dt>Base Price</dt><dd>{money(cents(part.base_amount ?? Number(part.total) - Number(part.tax_amount || 0)))}</dd></div><div><dt>Tax</dt><dd>{money(cents(part.tax_amount))}</dd></div></dl></details>)}
          <dl className="order-summary-totals">{upgrade && <>
            <div><dt>Tax</dt><dd>{money(upgrade.tax_cents)}</dd></div>
            <div><dt>Original Plan Total</dt><dd>{money(upgrade.total_cents)}</dd></div>
            <div><dt>Upgrade credit from {upgrade.from_name}</dt><dd>−{money(upgrade.credit_cents)}</dd></div>
            <div><dt>After Upgrade Credit</dt><dd>{money(total)}</dd></div>
          </>}<div><dt>Payments</dt><dd>{money(paid)}</dd></div><div><dt>Total Payable</dt><dd>{money(Math.max(0, total - paid))}</dd></div></dl>
        </div></section>
      </div>
      <section className="order-payment-history" aria-labelledby="order-payment-title"><h2 id="order-payment-title"><button type="button" aria-expanded={historyOpen} aria-controls="order-payment-table" onClick={() => setHistoryOpen((value) => !value)}>Payment Received ({payments.length}) <Icon icon={historyOpen ? 'lucide:chevron-down' : 'lucide:chevron-right'} aria-hidden="true" /></button></h2>
        <div id="order-payment-table" hidden={!historyOpen}><ModuleTableToolbar id="order-payment-limit" limit={historyLimit} onLimitChange={(value) => { setHistoryLimit(value); setHistoryPage(1); }} search={historySearch} searchLabel="Search payment history" onSearchChange={(value) => { setHistorySearch(value); setHistoryPage(1); }} /><ModuleTable columns={paymentColumns}>{pagePayments.length ? pagePayments.map((payment) => <tr key={payment.id}><td>{date(payment.date)}</td><td>{payment.reference || `PAY-${String(payment.id).padStart(6, '0')}`}</td><td>{payment.payment_method}</td><td>{money(cents(payment.amount))}</td></tr>) : <tr><td colSpan={paymentColumns.length}>No payments found.</td></tr>}</ModuleTable><ModuleTablePagination page={currentHistoryPage} pages={historyPages} loading={false} from={filteredPayments.length ? (currentHistoryPage - 1) * historyLimit + 1 : 0} to={Math.min(currentHistoryPage * historyLimit, filteredPayments.length)} total={filteredPayments.length} onPageChange={setHistoryPage} label="Payment history pages" /></div>
      </section>
    </div>}
    <RecordPaymentModal balanceCents={record ? Math.max(0, total - paid) : undefined} show={paymentOpen && Boolean(record)} onHide={() => { invoiceRequest.current?.abort(); setPaymentOpen(false); }} invoiceId={record?.invoice_id} invoiceNumber={record?.invoice_number || ''} invoiceLoading={invoiceLoading} invoiceError={invoiceError} onRetryInvoice={openPayment} onSave={(payload) => api('/payments', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) })} onSaved={paymentSaved} />
  </MasterLayout>;
}
