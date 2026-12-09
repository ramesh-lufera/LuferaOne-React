import { useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import MasterLayout from '../../masterLayout/MasterLayout';
import ModulePageHeader from '../../components/ModulePageHeader';
import RecordPaymentModal from '../../components/RecordPaymentModal';
import { api } from '../../services/api';
import './CategorySubscriptionPage.css';

const date = (value) => value ? new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Kolkata' }).format(new Date(value)).replaceAll('/', '-') : '—';

const managementValues = (subscription) => {
  const defaults = {
    subscription_status: '',
    active_plan: '',
    renewal_date: '',
    pricing_widget_status: '',
    website_integration: '',
  };
  return Object.fromEntries(Object.entries({ ...defaults, ...subscription.management_settings }).map(([key, value]) => [key, value ?? '']));
};

export default function CategorySubscriptionPage() {
  const { filename, id } = useParams();
  const [record, setRecord] = useState(null);
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);
  const [paymentOpen, setPaymentOpen] = useState(false);
  const [invoiceLoading, setInvoiceLoading] = useState(false);
  const [invoiceError, setInvoiceError] = useState('');
  const [fields, setFields] = useState({});
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState('');
  const [fieldErrors, setFieldErrors] = useState({});
  const saveRequest = useRef(null);
  const savingPending = useRef(false);
  const [notice, setNotice] = useState('');
  const paymentRequest = useRef(null);
  const detail = String(record?.id) === id ? record : null;
  useEffect(() => {
    const controller = new AbortController();
    paymentRequest.current?.abort();
    saveRequest.current?.abort(); savingPending.current = false; setSaving(false); setSaveError(''); setFieldErrors({});
    setRecord(null); setError(''); setPaymentOpen(false); setNotice('');
    api(`/subscriptions/${id}`, { signal: controller.signal })
      .then(({ subscription }) => { if (!controller.signal.aborted) { setRecord(subscription); setFields(managementValues(subscription)); } })
      .catch((failure) => { if (!controller.signal.aborted) setError(failure.message); });
    return () => { controller.abort(); paymentRequest.current?.abort(); saveRequest.current?.abort(); };
  }, [id, attempt]);
  async function openPayment() {
    paymentRequest.current?.abort();
    const controller = new AbortController();
    paymentRequest.current = controller;
    setPaymentOpen(true); setInvoiceLoading(true); setInvoiceError(''); setNotice('');
    try {
      const { subscription } = await api(`/subscriptions/${id}/payment-invoice`, { method: 'POST', signal: controller.signal });
      if (!controller.signal.aborted) setRecord(subscription);
    } catch (failure) {
      if (!controller.signal.aborted) setInvoiceError(failure.message);
    } finally {
      if (!controller.signal.aborted) setInvoiceLoading(false);
    }
  }
  async function saveSettings(event) {
    event.preventDefault();
    if (savingPending.current || !detail) return;
    const controller = new AbortController();
    saveRequest.current = controller; savingPending.current = true;
    setSaving(true); setSaveError(''); setFieldErrors({}); setNotice('');
    try {
      const result = await api(`/subscriptions/${id}/management-settings`, { method: 'PUT', signal: controller.signal, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(fields) });
      if (!controller.signal.aborted) { setRecord(result.subscription); setFields(managementValues(result.subscription)); setNotice(result.message); }
    } catch (failure) {
      if (!controller.signal.aborted) { setSaveError(failure.message || 'Unable to save management settings.'); setFieldErrors(failure.errors || {}); }
    } finally {
      if (saveRequest.current === controller) { savingPending.current = false; setSaving(false); }
    }
  }
  function field(name, label, type = 'text', maxLength = 255) {
    return <><label className="visually-hidden" htmlFor={`management-${name}`}>{label}</label><input id={`management-${name}`} name={name} type={type} maxLength={type === 'text' ? maxLength : undefined} className={`form-control${fieldErrors[name] ? ' is-invalid' : ''}`} value={fields[name] ?? ''} disabled={saving} onChange={(event) => setFields((current) => ({ ...current, [name]: event.target.value }))} aria-invalid={Boolean(fieldErrors[name])} aria-describedby={fieldErrors[name] ? `management-${name}-error` : undefined} />{fieldErrors[name] && <div id={`management-${name}-error`} className="invalid-feedback">{fieldErrors[name][0]}</div>}</>;
  }
  const approved = detail?.approval_status === 'approved';
  const active = detail?.status === 'active';
  const balanceCents = detail?.total != null ? Math.max(0, Math.round(Number(detail.total) * 100) - (detail.payments || []).reduce((sum, payment) => sum + Math.round(Number(payment.amount) * 100), 0)) : undefined;
  return <MasterLayout>
    <div className="category-subscription-page">
      <ModulePageHeader title={detail?.business_name || detail?.billing?.name || 'Plan Management'} backTo={`/categories/${encodeURIComponent(filename)}?manage`} actions={<>
        {approved && <>
          <button type="button" className="btn category-subscription-payment" data-theme-exempt disabled={!detail.can_record_payment} onClick={openPayment}>Record Payment</button>
          <button type="button" className="btn category-subscription-renew" data-theme-exempt>Renew</button>
          {active ? <Link className="btn category-subscription-upgrade" data-theme-exempt to={`/subscriptions/upgrade?id=${id}`}>Upgrade</Link> : <button type="button" className="btn category-subscription-upgrade" data-theme-exempt disabled title="Upgrade requires an active plan">Upgrade</button>}
        </>}
        <button type="button" className="btn btn-primary category-subscription-wizard">Wizard</button>
      </>} />
      {error && <div className="alert alert-danger" role="alert">{error} <button type="button" className="btn btn-sm btn-outline-danger" onClick={() => setAttempt((value) => value + 1)}>Try again</button></div>}
      {notice && <div className="alert alert-success" role="status">{notice}</div>}
      {!detail ? !error && <p role="status">Loading plan details…</p> : <>
        <form className="category-subscription-grid" onSubmit={saveSettings}>
          <section className="card category-subscription-card" aria-labelledby="category-plan-title">
            <h2 id="category-plan-title">Plan Details:</h2>
            <dl><div><dt>Plan Name</dt><dd>{detail.name}</dd></div><div><dt>Validity Till</dt><dd>{date(detail.expires_at)}</dd></div><div><dt>Status</dt><dd className={approved ? 'category-subscription-approved' : ''}>{approved ? 'Approved' : detail.approval_status === 'rejected' ? 'Rejected' : 'Pending'}</dd></div></dl>
          </section>
          <section className="card category-subscription-card" aria-labelledby="category-subscription-title">
            <h2 id="category-subscription-title">Subscription Details:</h2>
            <dl className="category-subscription-values"><div><dt>Subscription Status</dt><dd>{field('subscription_status', 'Subscription Status', 'text', 100)}</dd></div><div><dt>Active Plan</dt><dd>{field('active_plan', 'Active Plan')}</dd></div><div><dt>Renewal Date</dt><dd>{field('renewal_date', 'Renewal Date', 'date')}</dd></div></dl>
          </section>
          <section className="card category-subscription-card" aria-labelledby="category-integration-title">
            <h2 id="category-integration-title">Website Integration:</h2>
            <dl className="category-subscription-values"><div><dt>Pricing Widget Status</dt><dd>{field('pricing_widget_status', 'Pricing Widget Status', 'text', 100)}</dd></div><div><dt>Website Integration</dt><dd>{field('website_integration', 'Website Integration', 'text', 2000)}</dd></div></dl>
          </section>
          <div className="category-subscription-update">{saveError && <div className="alert alert-danger" role="alert">{saveError}</div>}<button type="submit" className="btn btn-primary" disabled={saving}>{saving ? 'Updating…' : 'Update'}</button></div>
        </form>
      </>}
      <RecordPaymentModal balanceCents={balanceCents} show={paymentOpen && Boolean(detail)} onHide={() => { paymentRequest.current?.abort(); setPaymentOpen(false); }} invoiceNumber={detail?.invoice_number || ''} invoiceId={detail?.invoice_id} invoiceLoading={invoiceLoading} invoiceError={invoiceError} onRetryInvoice={openPayment} onSave={(payload) => api('/payments', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) })} onSaved={(result) => { setRecord((current) => ({ ...current, ...result.subscription, payments: [result.payment, ...(current.payments || [])] })); setNotice(result.message); }} />
    </div>
  </MasterLayout>;
}
