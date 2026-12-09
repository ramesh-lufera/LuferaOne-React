import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { v4 as uuidv4 } from 'uuid';
import MasterLayout from '../masterLayout/MasterLayout';
import ModulePageHeader from '../components/ModulePageHeader';
import CheckoutPaymentInstructions from '../components/CheckoutPaymentInstructions';
import useActiveCurrency from '../helper/useActiveCurrency';
import { api } from '../services/api';
import './CartPage.css';

const failureMessage = (failure) => Object.values(failure.errors || {}).flat()[0] || failure.message;
const billingFields = [['business_name', 'Business name'], ['name', 'Full name'], ['email', 'Email'], ['phone', 'Phone'], ['address', 'Billing address'], ['city', 'City'], ['state', 'State / Region'], ['postal_code', 'Postal code'], ['country', 'Country']];

export default function UpgradeCartPage() {
  const [params] = useSearchParams();
  const id = params.get('upgrade');
  const target = params.get('plan');
  const navigate = useNavigate();
  const { currency, money: formatMoney, error: currencyError, retry: retryCurrency } = useActiveCurrency();
  const money = (cents) => formatMoney(Number(cents || 0) / 100);
  const [data, setData] = useState(null);
  const [billing, setBilling] = useState(null);
  const [payment, setPayment] = useState('Bank Transfer');
  const [error, setError] = useState('');
  const [emailNotice, setEmailNotice] = useState(null);
  const [sendingEmail, setSendingEmail] = useState(false);
  const emailPending = useRef(false);
  const [loadError, setLoadError] = useState('');
  const [attempt, setAttempt] = useState(0);
  const [saving, setSaving] = useState(false);
  const [completed, setCompleted] = useState(false);
  const actionRequest = useRef(null);
  const pending = useRef(false);
  const requestKey = useRef(null);
  const saved = useRef(null);
  const selection = data?.plans.find((plan) => String(plan.id) === target);
  const conflictingUpgrade = data?.pending_upgrade && String(data.pending_upgrade.target_plan_id) !== target;

  useEffect(() => {
    const controller = new AbortController();
    setLoadError('');
    if (!/^[1-9][0-9]*$/.test(id || '') || !/^[1-9][0-9]*$/.test(target || '')) {
      setLoadError('Select a plan from the upgrade page.');
      return;
    }
    Promise.all([
      api(`/subscriptions/${id}/upgrade`, { signal: controller.signal, cache: 'no-store' }),
      api(`/subscriptions/${id}`, { signal: controller.signal, cache: 'no-store' }),
    ]).then(([options, { subscription }]) => {
      if (controller.signal.aborted) return;
      setData(options);
      setBilling(subscription.billing || {});
      setPayment(subscription.payment_method || 'Bank Transfer');
    }).catch((failure) => { if (!controller.signal.aborted) setLoadError(failureMessage(failure)); });
    return () => { controller.abort(); actionRequest.current?.abort(); };
  }, [id, target, attempt]);

  async function complete() {
    if (pending.current || !selection || conflictingUpgrade || !currency) return;
    const controller = new AbortController();
    actionRequest.current = controller;
    pending.current = true;
    setSaving(true);
    setError('');
    try {
      if (!requestKey.current) requestKey.current = uuidv4();
      const result = saved.current || (data.pending_upgrade
        ? { subscription_id: data.pending_upgrade.id, invoice_id: data.pending_upgrade.invoice_id }
        : await api(`/subscriptions/${id}/upgrade`, { method: 'POST', signal: controller.signal, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ target_plan_id: Number(target), request_key: requestKey.current }) }));
      if (controller.signal.aborted) return;
      saved.current = result;
      setCompleted(true);
      if (result.confirmation_email) {
        handleConfirmation(result.confirmation_email);
      } else {
        await sendConfirmation(result.subscription_id, controller.signal);
      }
    } catch (failure) { if (!controller.signal.aborted) setError(failureMessage(failure)); }
    finally { if (!controller.signal.aborted) { pending.current = false; setSaving(false); } }
  }
  function handleConfirmation(notice) {
    saved.current = { ...saved.current, confirmation_email: notice };
    setEmailNotice(notice);
    if (notice?.status === 'sent') navigate('/subscriptions');
  }
  async function sendConfirmation(subscriptionId, signal) {
    if (emailPending.current) return;
    emailPending.current = true;
    setSendingEmail(true);
    try {
      const result = await api(`/subscriptions/${subscriptionId}/upgrade-confirmation`, { method: 'POST', signal });
      if (!signal?.aborted) {
        handleConfirmation(result.confirmation_email);
      }
    } catch (failure) {
      if (!signal?.aborted) setEmailNotice({ status: 'failed', message: failure.message });
    } finally {
      emailPending.current = false;
      if (!signal?.aborted) setSendingEmail(false);
    }
  }
  const period = data ? `${data.current.duration_value} ${data.current.duration_unit}${Number(data.current.duration_value) === 1 ? '' : 's'}` : '';
  return <MasterLayout><ModulePageHeader title="Cart" /><div className="cart-page">
    {emailNotice && <div className={`alert ${emailNotice.status === 'sent' ? 'alert-success' : 'alert-warning'}`} role={emailNotice.status === 'sent' ? 'status' : 'alert'}>{emailNotice.message} {emailNotice.status !== 'sent' && <button type="button" disabled={sendingEmail || saving} onClick={() => sendConfirmation(saved.current.subscription_id, actionRequest.current?.signal)}>{sendingEmail ? 'Sending…' : 'Retry confirmation email'}</button>}</div>}
    {currencyError && <div className="alert alert-danger" role="alert">Unable to load the active currency. {currencyError} <button type="button" onClick={retryCurrency}>Try again</button></div>}
    {loadError ? <div className="alert alert-danger" role="alert">{loadError} <button type="button" onClick={() => setAttempt((value) => value + 1)}>Try again</button> <Link to="/subscriptions">Back to Subscriptions</Link></div>
      : !data ? <p role="status">Loading your upgrade…</p>
        : !selection || conflictingUpgrade ? <div className="alert alert-warning" role="alert">{conflictingUpgrade ? 'A different upgrade is already pending for this plan.' : 'This upgrade plan is no longer available.'} <Link to={`/subscriptions/upgrade?id=${id}`}>Review upgrade plans</Link></div>
          : <div className="cart-layout">
            <section className="cart-checkout" aria-labelledby="upgrade-checkout-heading"><h1 id="upgrade-checkout-heading">Checkout</h1><div className="cart-panel">
              <h2>Plan upgrade</h2><p>Upgrade <strong>{data.current.name}</strong> to <strong>{selection.name}</strong>.</p>
              <div className="cart-line"><span>Billing period</span><strong>{period}</strong></div>
              <div className="cart-line"><span>New plan expires</span><strong>{data.expires_at.slice(0, 10)}</strong></div>
              <h2 className="cart-billing-heading">Existing plan balance</h2>
              <p>Credit from <strong>{data.current.name}</strong> · Subscription #{data.current.id}</p>
              {data.credit_basis_cents != null && <div className="cart-line"><span>Saved plan value</span><strong>{money(data.purchase_value_cents ?? data.credit_basis_cents)}</strong></div>}
              {data.funding && <>
                <div className="cart-line"><span>Recorded payments for current plan</span><strong>{money(data.funding.paid_cents)}</strong></div>
                <div className="cart-line"><span>Valid carried-forward credit</span><strong>{money(data.funding.carried_credit_cents)}</strong></div>
              </>}
              {data.credit_basis_cents != null && <div className="cart-line"><span>Funded plan value</span><strong>{money(data.credit_basis_cents)}</strong></div>}
              {data.total_days != null && <div className="cart-line"><span>Total billing days</span><strong>{data.total_days}</strong></div>}
              <div className="cart-line"><span>Unused days</span><strong>{data.unused_days}</strong></div>
              <div className="cart-line"><span>Available credit</span><strong>{money(selection.credit_cents)}</strong></div>
              <p className="cart-payment-note">Credit covers the unused days of your funded current plan, based on recorded payments and valid carried-forward credit. Current add-ons are not carried over. Your current plan moves to Inactive Plans when the upgrade order is saved. The new plan can be activated when the upgrade order is approved.</p>
              <h2 className="cart-billing-heading">Billing Information</h2><p>Billing details from your current subscription.</p>
              <div className="cart-billing-fields">{billingFields.map(([key, label]) => <label key={key} htmlFor={`upgrade-billing-${key}`}>{label}<input id={`upgrade-billing-${key}`} value={billing?.[key] || ''} readOnly /></label>)}</div>
              <Link to={`/subscriptions/upgrade?id=${id}`}>Back to upgrade plans</Link>
            </div></section>
            <section className="cart-summary" aria-labelledby="upgrade-cart-heading"><h2 id="upgrade-cart-heading">Shopping Cart</h2><div className="cart-panel">
              <section className="cart-item" aria-label={selection.name}><div className="cart-item-heading"><h3>{selection.name}</h3></div>
                <div className="cart-line cart-plan-line"><span>{period} plan</span><span>{money(selection.price_cents)}</span></div>
                <div className="cart-line"><span>Tax{selection.tax ? `: ${selection.tax.name || 'Tax'} (${Number(selection.tax.rate)}%${selection.tax.type === 'inclusive' ? ', included' : ''})` : ''}</span><span>{money(selection.tax_cents)}</span></div>
                <div className="cart-line cart-total"><strong>New plan total:</strong><strong>{money(selection.total_cents)}</strong></div>
              </section><hr />
              <div className="cart-line"><span>Existing Plan Balance — {data.current.name}</span><span>−{money(selection.credit_cents)}</span></div>
              {data.pending_upgrade?.paid_cents > 0 && <div className="cart-line"><span>Payment received</span><span>−{money(data.pending_upgrade.paid_cents)}</span></div>}
              <div className="cart-line cart-total"><strong>Amount To Pay:</strong><strong>{money(selection.amount_due_cents)}</strong></div>
              <p className="cart-legal">By continuing, you agree to the <Link to="/terms-condition">Terms of Service</Link> and acknowledge receipt of our <Link to="/privacy-policy">Privacy Notice</Link>.</p>
              {error && <p className="text-danger" role="alert">{error}</p>}
              <button className="cart-pay" type="button" disabled={saving || !currency || completed} onClick={complete}>{completed ? 'UPGRADE SAVED' : saving ? 'PREPARING PAYMENT…' : 'COMPLETE UPGRADE PAYMENT'}</button>
              {completed && <p className="cart-saved" role="status">Your upgrade order has been saved. <Link to="/subscriptions">View subscriptions</Link></p>}
              <p className="cart-payment-note">Your upgrade order will be saved and a confirmation emailed to you.</p>
            </div></section>
            <section className="cart-payment-section" aria-label="Payment instructions"><h2 className="cart-payment-section-title">Select Payment Mode</h2>
              <fieldset className="cart-payment" disabled={saving}><legend>How would you like to make the payment? <span className="text-danger">*</span></legend>{['Bank Transfer', 'Direct Pay', 'PayPal'].map((method) => <label key={method}><input type="radio" name="upgrade-payment" value={method} checked={payment === method} onChange={() => setPayment(method)} /><span>{method}</span><span className="cart-payment-indicator" aria-hidden="true">⌄</span></label>)}</fieldset>
              <CheckoutPaymentInstructions method={payment} />
            </section>
          </div>}

  </div></MasterLayout>;
}
