import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import MasterLayout from '../masterLayout/MasterLayout';
import ModulePageHeader from '../components/ModulePageHeader';
import useActiveCurrency from '../helper/useActiveCurrency';
import { api } from '../services/api';
import './SubscriptionUpgradePage.css';

const failureMessage = (failure) => Object.values(failure.errors || {}).flat()[0] || failure.message;

export default function SubscriptionUpgradePage() {
  const [params] = useSearchParams();
  const id = params.get('id');
  const navigate = useNavigate();
  const { money: formatMoney, error: currencyError, retry: retryCurrency } = useActiveCurrency();
  const money = (cents) => formatMoney(Number(cents || 0) / 100);
  const [response, setData] = useState(null);
  const data = String(response?.current?.id) === id ? response : null;
  const [selected, setSelected] = useState('');
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);
  const [saving, setSaving] = useState(false);
  const pending = useRef(false);
  const actionRequest = useRef(null);
  const currentId = useRef(id);
  currentId.current = id;
  const [confirmCancel, setConfirmCancel] = useState(false);
  const selection = data?.plans.find((plan) => String(plan.id) === selected);
  useEffect(() => {
    const controller = new AbortController();
    actionRequest.current?.abort(); pending.current = false; setSaving(false); setConfirmCancel(false);
    setData(null); setSelected(''); setError('');
    if (!/^[1-9][0-9]*$/.test(id || '')) { setError('Select a subscription to upgrade.'); return; }
    api(`/subscriptions/${id}/upgrade`, { signal: controller.signal }).then((result) => {
      if (controller.signal.aborted) return;
      setData(result);
      setSelected(String(result.plans.find((plan) => plan.id === result.pending_upgrade?.target_plan_id)?.id || result.plans[0]?.id || ''));
    }).catch((failure) => { if (!controller.signal.aborted) setError(failureMessage(failure)); });
    return () => { controller.abort(); actionRequest.current?.abort(); };
  }, [id, attempt]);
  function complete() {
    if (!selection || data?.pending_upgrade) return;
    navigate(`/cart?upgrade=${id}&plan=${selected}`);
  }
  async function cancelUpgrade() {
    if (pending.current || !data?.pending_upgrade?.can_cancel) return;
    const controller = new AbortController();
    actionRequest.current = controller;
    pending.current = true; setSaving(true); setError('');
    try {
      await api(`/subscriptions/${data.pending_upgrade.id}`, { method: 'PATCH', signal: controller.signal, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'cancel' }) });
      if (!controller.signal.aborted && currentId.current === id) setAttempt((value) => value + 1);
    } catch (failure) {
      if (!controller.signal.aborted && currentId.current === id) setError(failureMessage(failure));
    } finally {
      if (actionRequest.current === controller) { pending.current = false; setSaving(false); }
    }
  }
  const period = data ? `${data.current.duration_value} ${data.current.duration_unit}${Number(data.current.duration_value) === 1 ? '' : 's'}` : '';
  return <MasterLayout>
    <ModulePageHeader title="Upgrade your plan" />
    {currencyError && <div className="alert alert-danger" role="alert">Unable to load the active currency. {currencyError} <button type="button" onClick={retryCurrency}>Try again</button></div>}
    {error && <div className="alert alert-danger" role="alert">{error} <button type="button" className="btn btn-sm btn-outline-danger" disabled={saving} onClick={() => setAttempt((value) => value + 1)}>Try again</button></div>}
    {data?.pending_upgrade && <section className="alert alert-info" aria-labelledby="pending-upgrade-title">
      <h2 id="pending-upgrade-title" className="text-lg">An upgrade is already pending</h2>
      <p>Current plan: <strong>{data.current.name}</strong><br />Upgrade to: <strong>{data.pending_upgrade.name}</strong></p>
      <div className="d-flex gap-2 flex-wrap"><Link className="btn btn-primary" to={`/cart?upgrade=${id}&plan=${data.pending_upgrade.target_plan_id}`}>Continue upgrade payment</Link><Link className="btn btn-primary" to={`/invoice-preview?id=${data.pending_upgrade.invoice_id}`}>View upgrade invoice</Link>
        {data.pending_upgrade.can_cancel && <button type="button" className="btn btn-outline-danger" disabled={saving} onClick={() => setConfirmCancel(true)}>Cancel unpaid upgrade</button>}
      </div>
      {confirmCancel && <div className="mt-16" role="group" aria-label="Confirm upgrade cancellation"><p>Cancel this unpaid upgrade to choose another plan? Your previous plan will be restored if it has not expired.</p><button type="button" className="btn btn-danger me-8" disabled={saving} onClick={cancelUpgrade}>{saving ? 'Cancelling…' : 'Cancel upgrade'}</button><button type="button" className="btn btn-outline-secondary" disabled={saving} onClick={() => setConfirmCancel(false)}>Keep pending upgrade</button></div>}
    </section>}
    {!data ? !error && <p role="status">Loading upgrade plans…</p> : !selection ? <div className="card p-24"><h2 className="text-lg">No higher plans available</h2><p className="mb-0">There are no higher plans in this category for your current billing period.</p></div> : <div className="subscription-upgrade-page card">
      <section className="upgrade-comparison" aria-label="Plan comparison">
        <div className="upgrade-plan"><h2>Current plan</h2><div className="upgrade-plan-content"><h3>{data.current.name}</h3><p className="upgrade-price">{money(data.current.price_cents)}<small> / {period}</small></p><ul>{data.current.features.map((feature, index) => <li key={index}><span aria-hidden="true">✓</span>{feature}</li>)}</ul></div></div>
        <div className="upgrade-plan upgrade-target"><h2>Upgrade to</h2><div className="upgrade-plan-content"><label className="visually-hidden" htmlFor="upgrade-plan">Upgrade to</label><select id="upgrade-plan" className="form-select" value={selected} disabled={saving || Boolean(data.pending_upgrade)} onChange={(event) => { setSelected(event.target.value); setError(''); }}>{data.plans.map((plan) => <option key={plan.id} value={plan.id}>{plan.name}</option>)}</select><p className="upgrade-price">{money(selection.price_cents)}<small> / {period}</small></p><ul>{selection.features.map((feature, index) => <li key={index}><span aria-hidden="true">✓</span>{feature}</li>)}</ul></div></div>
      </section>
      <section className="upgrade-summary" aria-labelledby="upgrade-summary-title"><h2 id="upgrade-summary-title">Upgrade to {selection.name}</h2>
        <div className="upgrade-summary-totals"><dl><div><dt>Expiration Date</dt><dd>{data.expires_at.slice(0, 10)}</dd></div></dl><details open><summary><span>Total</span><strong>{money(selection.total_cents)}</strong></summary><dl><div><dt>Price</dt><dd>{money(selection.price_cents)}</dd></div><div><dt>Tax{selection.tax ? ` (${Number(selection.tax.rate).toFixed(2)}%)` : ''}</dt><dd>{money(selection.tax_cents)}</dd></div></dl></details><dl><div><dt>Existing Plan Balance</dt><dd>{money(selection.credit_cents)}</dd></div>{data.pending_upgrade?.paid_cents > 0 && <div><dt>Payment Received</dt><dd>{money(data.pending_upgrade.paid_cents)}</dd></div>}<div className="upgrade-amount-due"><dt>Amount To Pay</dt><dd>{money(selection.amount_due_cents)}</dd></div></dl></div>
        <button type="button" className="btn btn-primary w-100" disabled={saving || Boolean(data.pending_upgrade)} onClick={complete}>{data.pending_upgrade ? 'Upgrade pending' : 'Complete upgrade payment'}</button>
        {data.funding && <p className="upgrade-credit-note">Current plan funding: {money(data.funding.paid_cents)} recorded payments + {money(data.funding.carried_credit_cents)} valid carried-forward credit. Approval alone does not create upgrade credit.</p>}
        <p className="upgrade-credit-note">Credit covers {data.unused_days} unused days of the funded current plan, based on recorded payments and valid carried-forward credit. Current add-ons are not carried over. Your current plan moves to Inactive Plans when the upgrade order is saved. The new plan can be activated when the upgrade order is approved.</p>
      </section>
    </div>}

  </MasterLayout>;
}
