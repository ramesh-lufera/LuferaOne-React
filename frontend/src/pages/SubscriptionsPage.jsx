/* eslint-disable react/prop-types */
import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Dropdown, Modal, Overlay, Popover } from 'react-bootstrap';
import MasterLayout from '../masterLayout/MasterLayout';
import ModulePageHeader from '../components/ModulePageHeader';
import ModuleTable, { ModuleTableToolbar, ModuleTablePagination } from '../components/ModuleTable';
import ModuleTableCell from '../components/ModuleTableCell';
import RecordPaymentModal from '../components/RecordPaymentModal';
import { api } from '../services/api';
import useActiveCurrency from '../helper/useActiveCurrency';
import { useAccessUser } from '../helper/AccessContext';
import { readCart, saveCart } from '../helper/shoppingCart';
import './SubscriptionsPage.css';

const date = (value) => value ? new Intl.DateTimeFormat('en-IN', { timeZone: 'Asia/Kolkata', day: '2-digit', month: 'short', year: 'numeric' }).format(new Date(value)) : '—';
const duration = (record) => `${record.duration_value} ${record.duration_unit}${Number(record.duration_value) === 1 ? '' : 's'}`;
const planPeriod = (record) => duration(record).replace(/\b[a-z]/, (letter) => letter.toUpperCase());

async function savePlanAction(id, payload, source) {
  const headers = { 'Content-Type': 'application/json' };
  const notify = source && ['approve', 'reject'].includes(payload.action);
  if (notify) headers['X-Approval-Source'] = source;
  const result = await api(`/subscriptions/${id}`, { method: 'PATCH', headers, body: JSON.stringify(payload) });
  if (notify) window.dispatchEvent(new Event('subscription-order-reviewed'));
  return result;
}

function PendingActions({ record, onCancel, onApprove, onSupport }) {
  const [open, setOpen] = useState(false);
  const target = useRef(null);
  const focusMenuItem = useCallback((element) => { element?.focus({ preventScroll: true }); }, []);
  return <>
    <button ref={target} className="module-table-action subscription-action" type="button" aria-haspopup="menu" aria-expanded={open} aria-controls={open ? `pending-actions-${record.id}` : undefined} aria-label={`Actions for ${record.name} (${record.checkout_reference})`} onClick={() => setOpen((value) => !value)} onKeyDown={(event) => { if (event.key === 'Escape') setOpen(false); if (event.key === 'ArrowDown') { event.preventDefault(); setOpen(true); } }}>⋮</button>
    <Overlay target={target.current} show={open} placement="bottom-end" rootClose onHide={() => setOpen(false)}>
      <Popover id={`pending-actions-${record.id}`} className="subscription-actions-popover" onKeyDown={(event) => { if (event.key === 'Escape') { setOpen(false); target.current?.focus({ preventScroll: true }); } }}>
        <Popover.Body><div role="menu" aria-label={`Pending plan actions for ${record.name}`}>
          <button role="menuitem" type="button" className="subscription-menu-cancel" ref={focusMenuItem} onClick={() => { setOpen(false); onCancel(record); }}>Cancel order</button>
          <button role="menuitem" type="button" disabled={!record.can_manage || !record.checkout_reference?.startsWith('CHK-')} title={!record.can_manage ? 'Only subscription administrators can approve orders' : !record.checkout_reference?.startsWith('CHK-') ? 'Complete and save checkout before approving this order' : undefined} onClick={() => { setOpen(false); onApprove(record); }}>Approve order</button>
          <button role="menuitem" type="button" onClick={() => { setOpen(false); onSupport(record); }}>Contact support</button>
        </div></Popover.Body>
      </Popover>
    </Overlay>
  </>;
}

const renewalPaymentMethods = [
  { label: 'Visa ending 1234', icon: '💳' },
  { label: 'MasterCard ending 5678', icon: '💳' },
  { label: 'Choose a different payment method' },
];

function RenewalSelect({ id, label, options, selection, onChange }) {
  const [localSelection, setLocalSelection] = useState(options[0]);
  const selected = selection ?? localSelection;
  const optionContent = (option) => <span className="subscription-renewal-select-value">
    {option.icon && <span aria-hidden="true">{option.icon}</span>}
    {option.label}
  </span>;

  return <Dropdown className="subscription-renewal-select">
    <Dropdown.Toggle id={id} aria-label={label} variant="light" data-theme-exempt>
      {optionContent(selected)}
    </Dropdown.Toggle>
    <Dropdown.Menu>
      {options.map((option) => <Dropdown.Item key={option.label} as="button" type="button" data-theme-exempt onClick={() => (onChange ?? setLocalSelection)(option)}>
        {optionContent(option)}
      </Dropdown.Item>)}
    </Dropdown.Menu>
  </Dropdown>;
}

function RenewalPreview({ detail, money, show, onHide, onCheckout }) {
  const [couponOpen, setCouponOpen] = useState(false);
  const [selectedPeriod, setSelectedPeriod] = useState(null);
  const period = planPeriod(detail);
  const durationOptions = (detail.renewal_durations || []).map((term) => ({
    ...term,
    label: planPeriod({ duration_value: term.value, duration_unit: term.unit }),
  }));
  const periodOptions = durationOptions.filter((term, index) => durationOptions.findIndex((option) => option.label === term.label) === index);
  const savedPlan = detail.components?.find((part) => !part.is_addon);
  const savedPeriod = { label: period, price: savedPlan?.total ?? detail.total, total: detail.total, preview_price: detail.preview_price, expires_at: detail.expires_at };
  const options = periodOptions.length ? periodOptions : [savedPeriod];
  const selection = options.find((option) => option.label === selectedPeriod)
    ?? options.find((option) => option.label === period) ?? options[0];
  const expiration = selection.expires_at?.slice(0, 10);
  const formatMoney = detail.currency
    ? new Intl.NumberFormat('en-IN', { style: 'currency', currency: detail.currency }).format
    : money;

  return <Modal show={show} onHide={onHide} onExited={() => { setCouponOpen(false); setSelectedPeriod(null); }} centered scrollable className="subscription-renewal-modal" dialogClassName="subscription-renewal-dialog" backdropClassName="subscription-renewal-backdrop" aria-labelledby="subscription-renewal-title" aria-describedby="subscription-renewal-description">
    <Modal.Body>
      <h2 id="subscription-renewal-title">Renew your Business WordPress</h2>
      <p id="subscription-renewal-description">Review the details and proceed to checkout</p>
      <div className="subscription-renewal-box subscription-renewal-term">
        <RenewalSelect id="subscription-renewal-period" label="Renewal period" options={options} selection={selection} onChange={(option) => setSelectedPeriod(option.label)} />
        <span className="subscription-renewal-saving">save 7%</span>
        <div className="subscription-renewal-price">
          {selection.preview_price != null && <s>{formatMoney(selection.preview_price)} /{selection.label}</s>}
          <strong>{formatMoney(selection.price)} /{selection.label}</strong>
        </div>
      </div>
      <div className="subscription-renewal-box subscription-renewal-single-addon">
        <strong className="subscription-renewal-addon-heading">Add-on services</strong>
        <span className="subscription-renewal-addon-name">Daily Backup</span>
        <strong className="subscription-renewal-free">Free</strong>
      </div>
      <div className="subscription-renewal-payment-label">Payment method</div>
      <RenewalSelect id="subscription-renewal-payment" label="Payment method" options={renewalPaymentMethods} />
      <div className="subscription-renewal-row subscription-renewal-line">
        <strong>Expiration date</strong>{expiration ? <time dateTime={expiration}>{expiration}</time> : <span>—</span>}
      </div>
      <div className="subscription-renewal-line">
        <div className="subscription-renewal-row">
          <div className="subscription-renewal-subtotal-label"><strong>Subtotal</strong><button type="button" className="subscription-renewal-coupon" aria-expanded={couponOpen} aria-controls={couponOpen ? 'subscription-renewal-coupon' : undefined} onClick={() => setCouponOpen(!couponOpen)}>Add coupon code</button></div>
          <strong>{formatMoney(selection.total)}</strong>
        </div>
        {couponOpen && <input id="subscription-renewal-coupon" type="text" aria-label="Coupon code" placeholder="Coupon code" />}
      </div>
      <div className="subscription-renewal-row subscription-renewal-total"><strong>Total</strong><strong>{formatMoney(selection.total)}</strong></div>
      <p className="subscription-renewal-terms">By checking out, you agree with our Terms of Service and confirm that you have read our Privacy Policy. You can cancel recurring payments at any time.</p>
    </Modal.Body>
    <Modal.Footer>
      <button type="button" className="subscription-renewal-cancel btn-outline-secondary" onClick={onHide}>Cancel</button>
      <button type="button" className="subscription-renewal-complete btn-primary" onClick={() => onCheckout(selection.value ?? detail.duration_value, selection.unit ?? detail.duration_unit)}>Complete Payment</button>
    </Modal.Footer>
  </Modal>;
}

function ActivePlanSummary({ money, detail, onViewMore, onRecordPayment, onInvoice, invoiceBusy, onReview, reviewBusy, onUpgrade, onRenew }) {
  const payments = detail.payments || [];
  const addons = (detail.components || []).filter((part) => part.is_addon);
  const period = planPeriod(detail);
  return <div className="subscription-active-summary">
    <h3>{detail.name}</h3>
    <p className="subscription-panel-business">{detail.business_name || '—'}</p>
    <dl className="subscription-panel-facts">
      <div><dt>Status</dt><dd className={`subscription-panel-status is-${detail.approval_status === 'rejected' ? 'rejected' : detail.approval_status === 'approved' && detail.status === 'active' ? 'approved' : detail.status}`}>{detail.status_label || (detail.stored_status === 'cancelled' ? 'Cancelled' : `${detail.status[0].toUpperCase()}${detail.status.slice(1)}`)}</dd></div>
      <div><dt>Expiration date</dt><dd>{detail.expires_at ? new Date(detail.expires_at).toISOString().slice(0, 10) : '—'}</dd></div>
      <div><dt>Period</dt><dd>{period}</dd></div>
      <div><dt>Auto renewal</dt><dd>{detail.auto_renewal ? 'On' : 'Off'}</dd></div>
    </dl>
    <section className="subscription-panel-addons" aria-labelledby="subscription-panel-addons-title"><h4 id="subscription-panel-addons-title">ADD-ONS</h4>{addons.length ? <ul>{addons.map((addon, index) => <li key={index}><span>{addon.name}</span><strong>{money(addon.total)}</strong></li>)}</ul> : <p>No add-ons selected</p>}</section>
    <section className="subscription-panel-payments" aria-labelledby="subscription-panel-payments-title"><h4 id="subscription-panel-payments-title">Payment Received</h4><table><thead><tr><th scope="col">Date</th><th scope="col">Amount</th></tr></thead><tbody>{payments.length ? payments.map((payment, index) => <tr key={index}><td>{date(payment.date)}</td><td>{money(payment.amount)}</td></tr>) : <tr><td colSpan={2}>No payments found.</td></tr>}</tbody></table></section>
    <div className="subscription-panel-actions">
      <button type="button" data-theme-exempt className="subscription-panel-button panel-payment" disabled={!(detail.can_record_payment ?? detail.can_manage)} onClick={onRecordPayment}>Record Payment</button>
      <button type="button" data-theme-exempt className="subscription-panel-button panel-renew" aria-haspopup="dialog" onClick={onRenew}>Renew</button>
      <button type="button" data-theme-exempt className="subscription-panel-button panel-upgrade" disabled={detail.status !== 'active'} onClick={onUpgrade}>Upgrade</button>
      <button type="button" data-theme-exempt className="subscription-panel-button panel-invoice" disabled={invoiceBusy} onClick={onInvoice}>Invoice</button>
      <button type="button" data-theme-exempt className="subscription-panel-button panel-more" onClick={onViewMore}>View More</button>
    </div>
    <section className="subscription-panel-approvals" aria-labelledby="subscription-panel-approvals-title"><h4 id="subscription-panel-approvals-title">Order Approvals Management</h4><p>Review this order to approve or reject it.</p><div className="subscription-panel-actions"><button type="button" data-theme-exempt className="subscription-panel-button panel-approve" disabled={reviewBusy || !detail.can_manage || detail.approval_status === 'approved'} title={!detail.can_manage ? 'Only subscription administrators can approve orders' : undefined} onClick={() => onReview('approve')}><span aria-hidden="true">✓</span> Approve</button><button type="button" data-theme-exempt className="subscription-panel-button panel-reject" disabled={reviewBusy || !detail.can_manage || detail.approval_status === 'rejected'} title={!detail.can_manage ? 'Only subscription administrators can reject orders' : undefined} onClick={() => onReview('reject')}><span aria-hidden="true">×</span> Reject</button></div></section>
  </div>;
}

function PlansTable({ status, title, refresh, onDetails, onCancel, onApprove, onSupport }) {
  const [search, setSearch] = useState('');
  const [limit, setLimit] = useState(10);
  const [page, setPage] = useState(1);
  const [result, setResult] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError('');
    const params = new URLSearchParams({ status, search, page, per_page: limit });
    api(`/subscriptions?${params}`, { signal: controller.signal }).then((data) => {
      if (controller.signal.aborted) return;
      if (page > data.last_page) { setPage(Math.max(1, data.last_page)); return; }
      setResult(data);
    }).catch((err) => { if (!controller.signal.aborted) setError(err.message); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [status, search, page, limit, refresh, retry]);
  const pending = status === 'pending';
  const columns = [
    { label: 'Subscription', width: 240 }, { label: 'Invoice / Reference', width: 190 }, { label: 'Business name', width: 300 },
    ...(pending ? [{ label: 'Continue', width: 200, align: 'center' }] : [{ label: 'Expiration date', width: 180 }, { label: 'Auto-renewal', width: 140, align: 'center' }]),
    { label: 'Action', width: 90, align: 'center' },
  ];
  return <section className="card subscriptions-card" aria-labelledby={`${status}-plans-title`}>
    <h2 id={`${status}-plans-title`}>{title}</h2>
    <ModuleTableToolbar id={`${status}-limit`} limit={limit} onLimitChange={(value) => { setLimit(value); setPage(1); }} search={search} searchMaxLength={255} searchLabel={`Search ${title.toLowerCase()}`} onSearchChange={(value) => { setSearch(value); setPage(1); }} />
    <div className="card-body">
      {error && <div className="alert alert-danger" role="alert">{error} <button type="button" className="btn btn-sm btn-outline-secondary" onClick={() => setRetry((value) => value + 1)}>Try again</button></div>}
      <ModuleTable columns={columns}>
        {!loading && !error && result?.data?.length ? result.data.map((record) => <tr key={record.id}>
          <td><ModuleTableCell id={`subscription-name-${record.id}`}><button type="button" className="subscription-name-button" aria-label={`View ${record.name} (${record.checkout_reference})`} onClick={() => onDetails(record.id)}>{record.name}</button></ModuleTableCell></td>
          <td><ModuleTableCell id={`subscription-reference-${record.id}`}>{record.invoice_number || record.checkout_reference}</ModuleTableCell></td>
          <td><ModuleTableCell id={`subscription-business-${record.id}`}>{record.business_name || '—'}</ModuleTableCell></td>
          {pending ? <td className="text-center">{record.can_resume ? <Link className="btn btn-primary subscription-continue" to={`/cart?subscription=${record.id}`}>Continue to Cart</Link> : <span className="text-secondary-light text-sm">{record.checkout_reference?.startsWith('CHK-') ? 'Pending approval' : 'Customer checkout'}</span>}</td>
            : <><td>{date(record.expires_at)}</td><td className="text-center">{record.auto_renewal ? 'On' : 'Off'}</td></>}
          <td className="text-center">{pending ? <PendingActions record={record} onCancel={onCancel} onApprove={onApprove} onSupport={onSupport} /> : <button className="module-table-action subscription-action" type="button" aria-haspopup="dialog" aria-label={`Details for ${record.name} (${record.checkout_reference})`} onClick={() => onDetails(record.id)}>›</button>}</td>
        </tr>) : <tr><td colSpan={columns.length} className="text-center py-24">{loading ? <span role="status">Loading {title.toLowerCase()}…</span> : error ? 'Plans unavailable.' : 'No data available in table'}</td></tr>}
      </ModuleTable>
      <ModuleTablePagination page={page} pages={result?.last_page || 1} loading={loading || Boolean(error)} from={!loading && !error ? result?.from || 0 : 0} to={!loading && !error ? result?.to || 0 : 0} total={!error ? result?.total || 0 : 0} onPageChange={setPage} label={`${title} pages`} />
    </div>
  </section>;
}

export default function SubscriptionsPage() {
  const { money, error: currencyError, retry: retryCurrency } = useActiveCurrency();
  const navigate = useNavigate();
  const user = useAccessUser();
  const [renewalOpen, setRenewalOpen] = useState(false);
  const [cancelRecord, setCancelRecord] = useState(null);
  const [approveRecord, setApproveRecord] = useState(null);
  const [supportRecord, setSupportRecord] = useState(null);
  const [actionError, setActionError] = useState('');
  const [actionBusy, setActionBusy] = useState(false);
  const actionPending = useRef(false);
  const [supportSubject, setSupportSubject] = useState('');
  const [supportMessage, setSupportMessage] = useState('');
  const [supportSuccess, setSupportSuccess] = useState('');
  const [supportErrors, setSupportErrors] = useState({});
  const [refresh, setRefresh] = useState(0);
  const [cartReady, setCartReady] = useState(false);
  const [cartError, setCartError] = useState('');
  const [cartRetry, setCartRetry] = useState(0);
  useEffect(() => {
    const items = readCart().map(({ kind, filename, selected, addonIds }) => ({ kind, filename, selected, addonIds: Array.isArray(addonIds) ? addonIds : [] }));
    if (!items.length) { setCartReady(true); return; }
    const controller = new AbortController();
    setCartReady(false);
    setCartError('');
    api('/checkout/draft', { method: 'POST', signal: controller.signal, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ items }) })
      .then(() => { if (!controller.signal.aborted) setRefresh((value) => value + 1); })
      .catch((failure) => { if (!controller.signal.aborted) setCartError(failure.message); })
      .finally(() => { if (!controller.signal.aborted) setCartReady(true); });
    return () => controller.abort();
  }, [cartRetry]);
  const [detailId, setDetailId] = useState(null);
  const [paymentOpen, setPaymentOpen] = useState(false);
  const [paymentInvoiceLoading, setPaymentInvoiceLoading] = useState(false);
  const [paymentInvoiceError, setPaymentInvoiceError] = useState('');
  const [paymentNotice, setPaymentNotice] = useState('');
  const paymentRequest = useRef(null);
  useEffect(() => () => paymentRequest.current?.abort(), []);
  const [detailSection, setDetailSection] = useState(null);
  const [detail, setDetail] = useState(null);
  const activePanel = detailSection === 'active' || detail?.approval_status === 'rejected' || (detail?.status === 'pending' && detail?.can_resume === false && detail?.payment_status && detail.payment_status !== 'not_submitted');
  const [error, setError] = useState('');
  const [detailRetry, setDetailRetry] = useState(0);
  const [confirm, setConfirm] = useState(null);
  const [saving, setSaving] = useState(false);
  const pending = useRef(false);
  useEffect(() => {
    if (!detailId) return;
    const controller = new AbortController();
    setDetail(null);
    setPaymentOpen(false);
    setPaymentNotice('');
    paymentRequest.current?.abort();
    setError('');
    setConfirm(null);
    api(`/subscriptions/${detailId}`, { signal: controller.signal }).then((data) => { if (!controller.signal.aborted) setDetail(data.subscription); })
      .catch((err) => { if (!controller.signal.aborted) setError(err.message); });
    return () => controller.abort();
  }, [detailId, detailRetry]);
  async function update(action, autoRenewal) {
    if (pending.current) return;
    pending.current = true;
    setSaving(true);
    setError('');
    try {
      const source = detailSection === 'pending' && action === 'approve' ? 'web-pending-plans' : 'web-plan-details';
      const result = await savePlanAction(detailId, {
        action, ...(action === 'auto_renewal' ? { auto_renewal: autoRenewal } : {}),
      }, source);
      setDetail(result.subscription);
      if (action === 'approve' || action === 'reject') setDetailSection('active');
      setConfirm(null);
      setRefresh((value) => value + 1);
    } catch (err) {
      setError(Object.values(err.errors ?? {}).flat()[0] || err.message);
    } finally {
      pending.current = false;
      setSaving(false);
    }
  }
  async function openInvoice() {
    if (pending.current) return;
    if (detail.invoice_id) { navigate(`/invoice-preview?id=${detail.invoice_id}`); return; }
    pending.current = true;
    setSaving(true);
    setError('');
    try {
      const result = await api(`/subscriptions/${detailId}/payment-invoice`, { method: 'POST' });
      navigate(`/invoice-preview?id=${result.subscription.invoice_id}`);
    } catch (failure) { setError(failure.message); }
    finally { pending.current = false; setSaving(false); }
  }
  async function openPayment() {
    paymentRequest.current?.abort();
    const controller = new AbortController();
    paymentRequest.current = controller;
    setPaymentOpen(true);
    setPaymentInvoiceLoading(true);
    setPaymentInvoiceError('');
    setPaymentNotice('');
    try {
      const result = await api(`/subscriptions/${detailId}/payment-invoice`, { method: 'POST', signal: controller.signal });
      if (!controller.signal.aborted) setDetail(result.subscription);
    } catch (failure) { if (!controller.signal.aborted) setPaymentInvoiceError(failure.message); }
    finally { if (!controller.signal.aborted) setPaymentInvoiceLoading(false); }
  }
  function paymentSaved(result) {
    setDetail((current) => ({ ...current, ...result.subscription, payments: [result.payment, ...(current.payments || [])] }));
    setPaymentNotice(result.message);
    setRefresh((value) => value + 1);
  }
  function clearCancelledCart(record, result) {
    if (record.can_resume && result.item_key) saveCart(readCart().filter((item) => `${item.kind}:${item.filename}` !== result.item_key));
  }
  async function changePendingOrder(action, record) {
    if (actionPending.current) return;
    actionPending.current = true;
    setActionBusy(true);
    setActionError('');
    try {
      const result = await savePlanAction(record.id, { action }, 'web-pending-plans');
      if (action === 'cancel') {
        clearCancelledCart(record, result.subscription);
        setCancelRecord(null);
      } else {
        setApproveRecord(null);
      }
      setRefresh((value) => value + 1);
    } catch (failure) { setActionError(failure.message); }
    finally { actionPending.current = false; setActionBusy(false); }
  }
  async function sendSupport(event) {
    event.preventDefault();
    if (actionPending.current) return;
    actionPending.current = true;
    setActionBusy(true);
    setActionError('');
    setSupportErrors({});
    try {
      const result = await api(`/subscriptions/${supportRecord.id}/support`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ subject: supportSubject, message: supportMessage }) });
      setSupportSuccess(`${result.message} Reference: ${result.reference}`);
    } catch (failure) { setActionError(failure.message); setSupportErrors(failure.errors || {}); }
    finally { actionPending.current = false; setActionBusy(false); }
  }
  return <MasterLayout>
    {currencyError && <div role="alert" className="alert alert-danger">Unable to load the active currency. <button type="button" className="btn btn-sm btn-outline-danger" onClick={retryCurrency}>Try again</button></div>}
    <ModulePageHeader title="Subscriptions" />
    <div className="subscriptions-page">
      {cartError && <div className="alert alert-danger" role="alert">Unable to load cart plans. {cartError} <button type="button" onClick={() => setCartRetry((value) => value + 1)}>Try again</button></div>}
      {!cartReady && <p role="status">Loading cart plans…</p>}
      {cartReady && ['pending', 'active', 'inactive'].map((status) => <PlansTable key={status} status={status} title={`${status[0].toUpperCase()}${status.slice(1)} Plans`} refresh={refresh} onDetails={(id) => { setDetailSection(status); setDetailId(id); }} onCancel={(record) => { setActionError(''); setCancelRecord(record); }} onApprove={(record) => { setActionError(''); setApproveRecord(record); }} onSupport={(record) => { setActionError(''); setSupportSuccess(''); setSupportErrors({}); setSupportSubject(''); setSupportMessage(''); setSupportRecord(record); }} />)}
    </div>
    <Modal show={Boolean(cancelRecord)} onHide={() => { if (!actionPending.current) setCancelRecord(null); }} centered aria-labelledby="cancel-order-title">
      <Modal.Header closeButton={!actionBusy}><Modal.Title id="cancel-order-title">Cancel order</Modal.Title></Modal.Header>
      <Modal.Body>{actionError && <div role="alert" className="alert alert-danger">{actionError}</div>}Cancel the order for <strong>{cancelRecord?.name}</strong>? It will move to Inactive Plans.</Modal.Body>
      <Modal.Footer><button type="button" className="btn btn-outline-secondary" disabled={actionBusy} onClick={() => setCancelRecord(null)}>Go back</button><button type="button" className="btn btn-danger" disabled={actionBusy} onClick={() => changePendingOrder('cancel', cancelRecord)}>{actionBusy ? 'Cancelling…' : 'Cancel order'}</button></Modal.Footer>
    </Modal>
    <Modal show={Boolean(approveRecord)} onHide={() => { if (!actionPending.current) setApproveRecord(null); }} centered aria-labelledby="approve-order-title">
      <Modal.Header closeButton={!actionBusy}><Modal.Title id="approve-order-title">Approve order</Modal.Title></Modal.Header>
      <Modal.Body>{actionError && <div role="alert" className="alert alert-danger">{actionError}</div>}Approve the order for <strong>{approveRecord?.name}</strong>? It will move to Active Plans.</Modal.Body>
      <Modal.Footer><button type="button" className="btn btn-outline-secondary" disabled={actionBusy} onClick={() => setApproveRecord(null)}>Go back</button><button type="button" className="btn btn-primary" disabled={actionBusy} onClick={() => changePendingOrder('approve', approveRecord)}>{actionBusy ? 'Approving…' : 'Approve order'}</button></Modal.Footer>
    </Modal>
    <Modal show={Boolean(supportRecord)} onHide={() => { if (!actionPending.current) setSupportRecord(null); }} dialogClassName="subscription-support-dialog" centered aria-labelledby="contact-support-title">
      <Modal.Header closeButton={!actionBusy}><Modal.Title id="contact-support-title">Contact Support</Modal.Title></Modal.Header>
      <form onSubmit={sendSupport}>
        <Modal.Body>
          {actionError && <div className="alert alert-danger" role="alert">{actionError}</div>}
          {supportSuccess ? <div className="alert alert-success" role="status">{supportSuccess}</div> : <fieldset disabled={actionBusy}>
            <div className="subscription-support-contact"><div><label className="form-label" htmlFor="support-name">Name</label><input id="support-name" className="form-control" value={user?.name || ''} readOnly /></div><div><label className="form-label" htmlFor="support-email">Email</label><input id="support-email" type="email" className="form-control" value={user?.email || ''} readOnly /></div></div>
            <div className="subscription-support-field"><label className="form-label" htmlFor="support-subject">Subject <span className="text-danger">*</span></label><input autoFocus id="support-subject" className="form-control" placeholder="e.g. Issue with my subscription" required maxLength={200} value={supportSubject} onChange={(event) => setSupportSubject(event.target.value)} aria-invalid={Boolean(supportErrors.subject)} />{supportErrors.subject && <p className="text-danger text-sm">{supportErrors.subject[0]}</p>}</div>
            <div className="subscription-support-field"><label className="form-label" htmlFor="support-message">Message <span className="text-danger">*</span></label><textarea id="support-message" className="form-control" placeholder="Please describe your issue in detail..." required maxLength={10000} rows={6} value={supportMessage} onChange={(event) => setSupportMessage(event.target.value)} aria-invalid={Boolean(supportErrors.message)} />{supportErrors.message && <p className="text-danger text-sm">{supportErrors.message[0]}</p>}</div>
            <p className="text-secondary-light text-sm mb-0">Our support team will get back to you soon.</p>
          </fieldset>}
        </Modal.Body>
        <Modal.Footer><button type="button" className="btn btn-secondary" disabled={actionBusy} onClick={() => setSupportRecord(null)}>{supportSuccess ? 'Close' : 'Cancel'}</button>{!supportSuccess && <button type="submit" className="btn btn-primary" disabled={actionBusy}>{actionBusy ? 'Sending…' : 'Send'}</button>}</Modal.Footer>
      </form>
    </Modal>
    <Modal show={detailId !== null} onHide={() => { if (!pending.current) setDetailId(null); }} size={activePanel ? undefined : 'lg'} dialogClassName={activePanel ? 'subscription-active-dialog' : undefined} scrollable={activePanel} enforceFocus={!paymentOpen && !renewalOpen} aria-labelledby="subscription-detail-title">
      <Modal.Header closeButton={!saving}><Modal.Title id="subscription-detail-title">Subscription details</Modal.Title></Modal.Header>
      <Modal.Body>
        {error && <div className="alert alert-danger" role="alert">{error}{!detail && <button type="button" className="btn btn-sm btn-outline-secondary ms-12" onClick={() => setDetailRetry((value) => value + 1)}>Try again</button>}</div>}
        {paymentNotice && <div className="alert alert-success" role="status">{paymentNotice}</div>}
        {detail && activePanel && <ActivePlanSummary money={money} detail={detail} onRenew={() => setRenewalOpen(true)} onUpgrade={() => navigate(`/subscriptions/upgrade?id=${detail.id}`)} onReview={update} reviewBusy={saving} onInvoice={openInvoice} invoiceBusy={saving} onRecordPayment={openPayment} onViewMore={() => navigate(`/subscriptions/order-summary?id=${detail.id}`)} />}
        {!detail ? !error && <p role="status">Loading subscription…</p> : (!activePanel) && <div id="subscription-expanded-details">
          <h3 className="text-lg">{detail.name}</h3>
          <dl className="subscription-details">
            {[['Business name', detail.business_name || '—'], ['Invoice', detail.invoice_number || 'Not issued'], ['Checkout reference', detail.checkout_reference], ['Status', detail.status_label || (detail.stored_status === 'cancelled' ? 'Cancelled' : detail.status)], ['Duration', duration(detail)], ['Start date', date(detail.starts_at)], ['Expiration date', date(detail.expires_at)], ['Auto-renewal', detail.auto_renewal ? 'On' : 'Off'], ['Payment method', detail.payment_method], ['Payment status', detail.payment_status], ['Promo code', detail.promo_code || '—'], ['Total', money(detail.total)]].map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}
          </dl>
          <h4 className="text-md mt-20">{activePanel ? 'Plan details' : 'Plan and add-ons'}</h4>
          <ul>{detail.components?.filter((part) => !activePanel || !part.is_addon).map((part, index) => <li key={index}>{part.is_addon ? 'Add-on: ' : ''}{part.name} — {money(part.total)}</li>)}</ul>
          <h4 className="text-md mt-20">Billing contact</h4>
          <p>{detail.billing?.name}<br />{detail.billing?.email}<br />{detail.billing?.phone}<br />{[detail.billing?.address, detail.billing?.city, detail.billing?.state, detail.billing?.postal_code, detail.billing?.country].filter(Boolean).join(', ')}</p>
          {detail.status === 'active' && <p className="text-sm text-secondary-light">Auto-renewal stores your preference only. Renewals and payment collection are not automated.</p>}
          {confirm && <div className="subscription-confirm" role="group" aria-label="Confirm subscription action"><p>{confirm === 'activate' ? `Activate this plan for ${duration(detail)} starting now? This will not mark the checkout as paid.` : confirm === 'cancel' ? 'Cancel this pending plan? It will move to Inactive Plans.' : 'Deactivate this active plan?'}</p><button type="button" className="btn btn-primary me-12" disabled={saving} onClick={() => update(confirm)}>{saving ? 'Saving…' : 'Confirm'}</button><button type="button" className="btn btn-outline-secondary" disabled={saving} onClick={() => setConfirm(null)}>Go back</button></div>}
        </div>}
      </Modal.Body>
      {(!activePanel) && <Modal.Footer>
        {detail && !confirm && <>
          {detail.can_resume && <Link className="btn btn-primary" to={`/cart?subscription=${detail.id}`}>Continue to Cart</Link>}
          {detail.can_manage && detail.payment_status !== 'not_submitted' && detail.status !== 'active' && detail.stored_status !== 'cancelled' && <button type="button" className="btn btn-primary" disabled={saving} onClick={() => setConfirm('activate')}>Activate plan</button>}
          {detailSection === 'inactive' && detail.status === 'inactive' && detail.can_manage && detail.payment_status !== 'not_submitted' && detail.stored_status !== 'cancelled' &&
            <button type="button" data-theme-exempt className="subscription-panel-button panel-reject" disabled={saving} onClick={() => update('reject')}><span aria-hidden="true">×</span> Reject</button>}
          {detail.can_manage && detail.status === 'active' && <button type="button" className="btn btn-outline-danger" disabled={saving} onClick={() => setConfirm('deactivate')}>Deactivate plan</button>}
          {detail.status === 'active' && <button type="button" className="btn btn-outline-primary" disabled={saving} onClick={() => update('auto_renewal', !detail.auto_renewal)}>{detail.auto_renewal ? 'Turn auto-renewal off' : 'Turn auto-renewal on'}</button>}
          {detail.status === 'pending' && <button type="button" className="btn btn-outline-danger" disabled={saving} onClick={() => setConfirm('cancel')}>Cancel plan</button>}
        </>}
        <button type="button" className="btn btn-outline-secondary" disabled={saving} onClick={() => setDetailId(null)}>Close</button>
      </Modal.Footer>}
    </Modal>
    {detail && <RenewalPreview key={detail.id} detail={detail} money={money} show={renewalOpen} onHide={() => setRenewalOpen(false)} onCheckout={(value, unit) => {
      const params = new URLSearchParams({ renewal: detail.id, value, unit });
      navigate(`/cart?${params}`);
    }} />}
    <RecordPaymentModal show={paymentOpen && Boolean(detail)} onHide={() => { paymentRequest.current?.abort(); setPaymentOpen(false); }} invoiceNumber={detail?.invoice_number || ''} invoiceId={detail?.invoice_id} invoiceLoading={paymentInvoiceLoading} invoiceError={paymentInvoiceError} onRetryInvoice={openPayment} onSave={(payload) => api('/payments', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) })} onSaved={paymentSaved} />
  </MasterLayout>;
}
