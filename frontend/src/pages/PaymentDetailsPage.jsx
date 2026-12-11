import { useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Icon } from '@iconify/react';
import MasterLayout from '../masterLayout/MasterLayout';
import ModulePageHeader from '../components/ModulePageHeader';
import { api } from '../services/api';
import useActiveCurrency from '../helper/useActiveCurrency';
import downloadPaymentReceiptPdf from '../helper/downloadPaymentReceiptPdf';
import './PaymentsPage.css';

const date = (value) => new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Kolkata' }).format(new Date(value));

export default function PaymentDetailsPage() {
  const { currency, money: formatMoney, error: currencyError, retry: retryCurrency } = useActiveCurrency();
  const money = (cents) => formatMoney(Number(cents || 0) / 100);
  const [params] = useSearchParams();
  const id = params.get('id');
  const [payment, setPayment] = useState(null);
  const [error, setError] = useState('');
  const [retry, setRetry] = useState(0);
  const [downloading, setDownloading] = useState(false);
  const [downloadError, setDownloadError] = useState('');
  const downloadRequest = useRef(null);
  useEffect(() => {
    setPayment(null);
    setError(''); setDownloadError(''); setDownloading(false);
    if (!/^[1-9][0-9]*$/.test(id || '')) { setError('Select a payment from Payment History.'); return; }
    const controller = new AbortController();
    api(`/payments/${id}`, { signal: controller.signal }).then((data) => {
      if (!controller.signal.aborted) setPayment(data.payment);
    }).catch((failure) => { if (!controller.signal.aborted) setError(failure.message); });
    return () => { controller.abort(); downloadRequest.current?.abort(); downloadRequest.current = null; };
  }, [id, retry]);
  async function downloadReceipt() {
    if (!payment || !currency || downloadRequest.current) return;
    const controller = new AbortController(); downloadRequest.current = controller;
    setDownloading(true); setDownloadError('');
    try {
      const { payment: record } = await api(`/payments/${payment.id}`, { signal: controller.signal, cache: 'no-store' });
      const { invoice } = await api(`/invoices/${record.invoice_id}`, { signal: controller.signal, cache: 'no-store' });
      if (record.id !== payment.id || invoice.id !== record.invoice_id) throw new Error('Unable to match this payment to its invoice.');
      if (!controller.signal.aborted) await downloadPaymentReceiptPdf({ payment: record, invoice }, currency, controller.signal);
    } catch (failure) {
      if (!controller.signal.aborted) setDownloadError(failure.message || 'Unable to download the payment receipt. Please try again.');
    } finally {
      if (downloadRequest.current === controller) { downloadRequest.current = null; if (!controller.signal.aborted) setDownloading(false); }
    }
  }
  return <MasterLayout>
    <ModulePageHeader title="Payment Details" />
    {currencyError && <div role="alert" className="alert alert-danger">Unable to load the active currency. <button type="button" className="btn btn-sm btn-outline-danger" onClick={retryCurrency}>Try again</button></div>}
    {error ? <div role="alert" className="alert alert-danger">{error} <button type="button" className="btn btn-sm btn-outline-danger" onClick={() => setRetry((value) => value + 1)}>Try again</button> <Link to="/payment-history">Payment History</Link></div> : !payment ? <p role="status">Loading payment details…</p> : <article className="card payment-details-card" aria-label={`Payment ${payment.reference}`}>
      <p className="payment-details-reference">Payment ID: <strong>{payment.reference}</strong></p>
      <p className="payment-details-receipt-info">{date(payment.paid_at)} · {payment.payment_method} · Received {money(payment.amount_cents)}</p>
      <div className="payment-services-scroll"><table className="payment-services-table"><thead><tr><th scope="col">Services</th><th scope="col">Tax</th><th scope="col">Price</th></tr></thead><tbody>{payment.items.map((item, index) => <tr key={index}><td>{item.name}</td><td>{money(item.tax_cents)}</td><td>{money(item.price_cents)}</td></tr>)}</tbody></table></div>
      <section className="payment-details-summary" aria-labelledby="payment-summary-title"><h2 id="payment-summary-title">Payment summary</h2><dl>
        {[['Subtotal', payment.subtotal_cents], ['Total', payment.total_cents], ['Payment Made', payment.paid_cents], ['Balance Due', payment.balance_cents]].map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{money(value)}</dd></div>)}
      </dl><button type="button" className="btn btn-outline-primary payment-receipt-button" disabled={!currency || downloading} onClick={downloadReceipt}><Icon icon="lucide:file-down" aria-hidden="true" />{downloading ? 'Preparing receipt…' : 'Payment Receipt'}</button>{downloadError && <div role="alert" className="alert alert-danger mt-3">{downloadError}</div>}</section>
    </article>}
  </MasterLayout>;
}
