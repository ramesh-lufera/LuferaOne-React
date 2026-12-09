import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Icon } from '@iconify/react';
import MasterLayout from '../masterLayout/MasterLayout';
import ModulePageHeader from '../components/ModulePageHeader';
import { api } from '../services/api';
import useActiveCurrency from '../helper/useActiveCurrency';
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
  useEffect(() => {
    setPayment(null);
    setError('');
    if (!/^[1-9][0-9]*$/.test(id || '')) { setError('Select a payment from Payment History.'); return; }
    const controller = new AbortController();
    api(`/payments/${id}`, { signal: controller.signal }).then((data) => {
      if (!controller.signal.aborted) setPayment(data.payment);
    }).catch((failure) => { if (!controller.signal.aborted) setError(failure.message); });
    return () => controller.abort();
  }, [id, retry]);
  return <MasterLayout>
    <ModulePageHeader title="Payment Details" />
    {currencyError && <div role="alert" className="alert alert-danger">Unable to load the active currency. <button type="button" className="btn btn-sm btn-outline-danger" onClick={retryCurrency}>Try again</button></div>}
    {error ? <div role="alert" className="alert alert-danger">{error} <button type="button" className="btn btn-sm btn-outline-danger" onClick={() => setRetry((value) => value + 1)}>Try again</button> <Link to="/payment-history">Payment History</Link></div> : !payment ? <p role="status">Loading payment details…</p> : <article className="card payment-details-card" aria-label={`Payment ${payment.reference}`}>
      <p className="payment-details-reference">Payment ID: <strong>{payment.reference}</strong></p>
      <p className="payment-details-receipt-info">{date(payment.paid_at)} · {payment.payment_method} · Received {money(payment.amount_cents)}</p>
      <div className="payment-services-scroll"><table className="payment-services-table"><thead><tr><th scope="col">Services</th><th scope="col">Tax</th><th scope="col">Price</th></tr></thead><tbody>{payment.items.map((item, index) => <tr key={index}><td>{item.name}</td><td>{money(item.tax_cents)}</td><td>{money(item.price_cents)}</td></tr>)}</tbody></table></div>
      <section className="payment-details-summary" aria-labelledby="payment-summary-title"><h2 id="payment-summary-title">Payment summary</h2><dl>
        {[['Subtotal', payment.subtotal_cents], ['Total', payment.total_cents], ['Payment Made', payment.paid_cents], ['Balance Due', payment.balance_cents]].map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{money(value)}</dd></div>)}
      </dl><button type="button" className="btn btn-outline-primary payment-receipt-button" disabled={!currency} onClick={() => window.print()}><Icon icon="lucide:printer" aria-hidden="true" />Payment Receipt</button></section>
    </article>}
  </MasterLayout>;
}
