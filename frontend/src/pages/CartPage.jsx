import { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useSearchParams } from 'react-router-dom';
import { v4 as uuidv4 } from 'uuid';
import { api } from '../services/api';
import CheckoutPaymentInstructions from '../components/CheckoutPaymentInstructions';
import { CART_CHECKOUT_SAVED_EVENT, readCart, saveCart } from '../helper/shoppingCart';
import MasterLayout from '../masterLayout/MasterLayout';
import ModulePageHeader from '../components/ModulePageHeader';
import UpgradeCartPage from './UpgradeCartPage';
import useActiveCurrency from '../helper/useActiveCurrency';
import './CartPage.css';

const keyFor = (entry) => `${entry.kind}:${entry.filename}`;
const blankBilling = { name: '', email: '', phone: '', address: '', city: '', state: '', postal_code: '', country: '', business_name: '' };

export default function CartPage() {

  const [params] = useSearchParams();
  return params.has('upgrade')
    ? <UpgradeCartPage key={`${params.get('upgrade')}:${params.get('plan')}`} />
    : <ShoppingCartPage />;
}
 
function ShoppingCartPage() {
  const [params] = useSearchParams();
  const purchase = useLocation().state?.customerPurchase;
  const renewalId = params.get('renewal');
  if (renewalId !== null) {
    return <CheckoutCart key={JSON.stringify([renewalId, params.get('value'), params.get('unit')])} />;
  }
  return <CheckoutCart key={purchase?.id ?? 'personal'} purchase={purchase} />;
}

// eslint-disable-next-line react/prop-types
function CheckoutCart({ purchase }) {
  // eslint-disable-next-line react/prop-types
  const customerId = purchase?.customerId;
  const [params, setParams] = useSearchParams();
  const renewalId = purchase ? null : params.get('renewal');
  const renewalValue = params.get('value');
  const renewalUnit = params.get('unit');
  const isRenewal = renewalId !== null;
  const renewal = isRenewal ? { subscription_id: Number(renewalId), value: Number(renewalValue), unit: renewalUnit } : null;
  const { money: activeMoney, error: currencyError, retry: retryCurrency } = useActiveCurrency();
  // eslint-disable-next-line react/prop-types
  const [entries, setEntries] = useState(() => isRenewal ? [] : purchase?.entries ?? readCart());
  const [renewalCart, setRenewalCart] = useState(null);
  const [catalog, setCatalog] = useState({});
  const [payment, setPayment] = useState('Bank Transfer');
  // eslint-disable-next-line react/prop-types
  const [billing, setBilling] = useState(() => Object.fromEntries(Object.keys(blankBilling).map((key) => [key, purchase?.billing?.[key] ?? ''])));
  const [promoCode, setPromoCode] = useState('');
  const [appliedPromo, setAppliedPromo] = useState(null);
  const [promoError, setPromoError] = useState('');
  const [applying, setApplying] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState('');
  const [saved, setSaved] = useState(null);
  const [removing, setRemoving] = useState(false);
  const [removeError, setRemoveError] = useState('');
  const removePending = useRef(false);
  const draftPending = useRef(null);
  const [draftError, setDraftError] = useState('');
  const [draftRetry, setDraftRetry] = useState(0);
  const promoRequest = useRef(null);
  const savePending = useRef(false);
  const saveAttempt = useRef(null);
  const cartItems = entries.map(({ kind, filename, selected, addonIds }) => ({ kind, filename, selected, addonIds: Array.isArray(addonIds) ? addonIds : [] }));
  const renewalRequest = renewal ? JSON.stringify({ renewal }) : null;
  const cartSignature = renewalRequest ?? JSON.stringify(cartItems);
  const quote = appliedPromo?.signature === cartSignature ? appliedPromo.quote : null;
  const savedQuote = renewalCart?.quote;
  const priorRenewal = Boolean(renewalCart?.checkout && !renewalCart.checkout.renewal_applied);
  const money = savedQuote
    ? new Intl.NumberFormat('en-IN', { style: 'currency', currency: savedQuote.currency }).format
    : activeMoney;
  useEffect(() => () => promoRequest.current?.abort(), []);
  const kind = params.get('type') === 'product' ? 'products' : 'packages';
  const filename = purchase || isRenewal ? null : params.get('item');
  const resumeId = purchase || isRenewal ? null : params.get('subscription');
  const [resumeState, setResumeState] = useState(null);
  const [resumeRetry, setResumeRetry] = useState(0);
  const resumeReady = !resumeId || (resumeState?.id === resumeId && !resumeState.loading && !resumeState.error);
  const requestedTerm = Math.max(0, Math.floor(Number(params.get('term')) || 0));
  useEffect(() => {
    if (!renewalRequest) return;
    const controller = new AbortController();
    api('/checkout/quote', { method: 'POST', signal: controller.signal,
      headers: { 'Content-Type': 'application/json' }, body: renewalRequest })
      .then((data) => {
        if (controller.signal.aborted) return;
        setRenewalCart(data);
        setBilling({ ...blankBilling, ...data.renewal.billing });
        setPayment(data.renewal.payment_method);
        setSaved(data.checkout?.renewal_applied ? data.checkout : null);
      })
      .catch((error) => { if (!controller.signal.aborted) setRenewalCart({ error: Object.values(error.errors ?? {}).flat()[0] || error.message }); });
    return () => controller.abort();
  }, [renewalRequest]);
  useEffect(() => {
    if (!filename || resumeId) return;
    setEntries((current) => {
      const incoming = { kind, filename, selected: requestedTerm };
      const next = current.some((entry) => keyFor(entry) === keyFor(incoming))
        ? current.map((entry) => keyFor(entry) === keyFor(incoming) ? { ...entry, selected: requestedTerm } : entry)
        : [...current, incoming];
      saveCart(next);
      return next;
    });
    setParams((current) => {
      const next = new URLSearchParams(current);
      ['type', 'item', 'term'].forEach((key) => next.delete(key));
      return next;
    }, { replace: true });
  }, [filename, kind, requestedTerm, setParams, resumeId]);
  useEffect(() => {
    if (!resumeId) return;
    const controller = new AbortController();
    setResumeState({ id: resumeId, loading: true });
    api(`/subscriptions/${encodeURIComponent(resumeId)}/cart`, { signal: controller.signal }).then((data) => {
      if (controller.signal.aborted) return;
      const next = [data.item];
      saveCart(next);
      setEntries(next);
      setBilling({ ...blankBilling, ...data.billing });
      setPayment(data.payment_method);
      setPromoCode(data.promo_code || '');
      setAppliedPromo(null);
      setSaved(null);
      setSaveError('');
      setResumeState({ id: resumeId, loading: false });
    }).catch((error) => { if (!controller.signal.aborted) setResumeState({ id: resumeId, loading: false, error: Object.values(error.errors ?? {}).flat()[0] || error.message }); });
    return () => controller.abort();
  }, [resumeId, resumeRetry]);
  const identities = JSON.stringify(entries.map(({ kind, filename }) => ({ kind, filename })));
  useEffect(() => {
    const controller = new AbortController();
    setCatalog({});
    JSON.parse(identities).forEach((entry) => {
      api(`/external/${entry.kind}/${encodeURIComponent(entry.filename)}`, { signal: controller.signal })
        .then((data) => {
          if (controller.signal.aborted) return;
          const item = data[entry.kind === 'products' ? 'product' : 'package'];
          setCatalog((current) => ({ ...current, [keyFor(entry)]: item ? { item } : { error: 'Item is no longer available.' } }));
        })
        .catch((error) => {
          if (!controller.signal.aborted) setCatalog((current) => ({ ...current, [keyFor(entry)]: { error: error.message } }));
        });
    });
    return () => controller.abort();
  }, [identities]);
  async function removeItem(line) {
    if (removePending.current || savePending.current) return;
    if (purchase) {
      updateCart(entries.filter((entry) => keyFor(entry) !== keyFor(line)));
      return;
    }
    removePending.current = true;
    setRemoving(true);
    setRemoveError('');
    try {
      await draftPending.current;
      await api('/checkout/remove', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ kind: line.kind, filename: line.filename, ...(resumeId ? { subscription_id: Number(resumeId) } : {}) }) });
      const next = entries.filter((entry) => keyFor(entry) !== keyFor(line));
      updateCart(next);
      if (!next.length && resumeId) {
        setParams((current) => { const nextParams = new URLSearchParams(current); nextParams.delete('subscription'); return nextParams; }, { replace: true });
        setResumeState(null);
      }
    } catch (error) {
      setRemoveError(error.message || 'Unable to remove this item. Please try again.');
    } finally {
      removePending.current = false;
      setRemoving(false);
    }
  }
  function updateCart(next) {
    promoRequest.current?.abort();
    setApplying(false);
    if (appliedPromo) setPromoError('Your cart changed. Apply the promo code again to update the discount.');
    setAppliedPromo(null);
    setSaved(null);
    setSaveError('');
    if (!purchase) saveCart(next);
    setEntries(next);
  }
  const regularLines = entries.map((entry) => {
    const record = catalog[keyFor(entry)] || {};
    const item = record.item;
    const terms = item?.durations || [];
    const termIndex = terms[entry.selected] ? entry.selected : 0;
    const term = terms[termIndex];
    const price = Number(term?.price ?? item?.price ?? 0);
    const tax = item?.tax;
    const availableAddons = item?.addon_products || [];
    const selectedAddons = availableAddons.filter((addon) => !addon.pricing_locked && Array.isArray(entry.addonIds) && entry.addonIds.includes(addon.id));
    const addonTotal = selectedAddons.reduce((sum, addon) => sum + Math.round(Number(addon.total_amount ?? addon.price ?? 0) * 100), 0) / 100;
    return { ...entry, ...record, availableAddons, selectedAddons, addonTotal, terms, termIndex, term, tax,
      taxAmount: tax ? Number(term?.tax_amount ?? 0) : 0,
      baseAmount: tax ? Number(term?.base_amount ?? price) : price,
      total: (tax ? Number(term?.total_amount ?? price) : price) + addonTotal,
    };
  });
  const renewalPart = savedQuote?.items[0];
  const lines = renewalPart ? [{
    kind: renewalPart.kind, filename: renewalPart.key.slice(renewalPart.kind.length + 1),
    item: { name: renewalCart.renewal.name }, term: renewalCart.renewal.term, terms: [],
    tax: renewalPart.tax, taxAmount: Number(renewalPart.tax_amount),
    baseAmount: Number(renewalPart.base_amount), total: Number(savedQuote.total), availableAddons: [], selectedAddons: [],
  }] : regularLines;
  function toggleAddon(line, addon, checked) {
    updateCart(entries.map((entry) => {
      if (keyFor(entry) !== keyFor(line)) return entry;
      const ids = Array.isArray(entry.addonIds) ? entry.addonIds : [];
      return { ...entry, addonIds: checked ? [...new Set([...ids, addon.id])] : ids.filter((id) => id !== addon.id) };
    }));
  }
  const totalsReady = isRenewal ? Boolean(savedQuote) : resumeReady && lines.every((line) => line.item && !line.item.pricing_locked);
  useEffect(() => {
    if (!totalsReady || !entries.length || resumeId || saved || purchase) return;
    const controller = new AbortController();
    setDraftError('');
    draftPending.current = Promise.resolve(draftPending.current)
      .then(() => api('/checkout/draft', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ items: JSON.parse(cartSignature) }) }))
      .catch((error) => { if (!controller.signal.aborted) setDraftError(error.message); });
    return () => controller.abort();
  }, [cartSignature, totalsReady, resumeId, saved, draftRetry, entries.length, purchase]);
  const grandTotal = lines.reduce((sum, line) => sum + Math.round(line.total * 100), 0) / 100;
  const empty = !isRenewal && entries.length === 0 && !filename;
  async function applyPromo() {
    promoRequest.current?.abort();
    const controller = new AbortController();
    promoRequest.current = controller;
    setAppliedPromo(null);
    setSaved(null);
    setPromoError('');
    if (!promoCode.trim()) { setPromoError('Enter a promo code.'); return; }
    setApplying(true);
    try {
      const result = await api('/checkout/quote', { method: 'POST', signal: controller.signal,
        headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...(renewal ? { renewal } : { items: cartItems }), promo_code: promoCode.trim() }) });
      if (!controller.signal.aborted) {
        if (result.checkout) {
          setRenewalCart(result);
          setBilling({ ...blankBilling, ...result.renewal.billing });
          setPayment(result.renewal.payment_method);
          setSaved(result.checkout.renewal_applied ? result.checkout : null);
        } else setAppliedPromo({ signature: cartSignature, quote: result.quote });
      }
    } catch (error) {
      if (!controller.signal.aborted) setPromoError(Object.values(error.errors ?? {}).flat()[0] || error.message);
    } finally {
      if (!controller.signal.aborted) setApplying(false);
    }
  }
  async function saveDetails(event) {
    event.preventDefault();
    if (savePending.current || removePending.current || !totalsReady || empty || applying || saved) return;
    if (purchase && !customerId) {
      setSaveError('Return to Buy For Customer and select the customer again before saving.');
      return;
    }
    setSaveError('');
    if (!priorRenewal && promoCode.trim() && !quote) { setPromoError('Apply or clear the promo code before saving.'); return; }
    const payload = { ...(renewal ? { renewal: { ...renewal, ...renewalCart.renewal.term }, renewal_version: renewalCart.renewal.version } : { items: cartItems }), billing, payment_method: payment, promo_code: quote?.promo_code ?? null,
      ...(resumeId ? { resume_subscription_id: Number(resumeId) } : {}), ...(customerId ? { customer_id: customerId } : {}) };
    const signature = JSON.stringify(payload);
    if (saveAttempt.current?.signature !== signature) saveAttempt.current = { signature, key: uuidv4() };
    savePending.current = true;
    setSaving(true);
    try {
      await draftPending.current;
      const result = await api('/checkout', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Checkout-Source': 'web-cart' },
        body: JSON.stringify({ ...payload, request_key: saveAttempt.current.key }) });
      if (!purchase && !isRenewal) saveCart([]);
      if (isRenewal) {
        setRenewalCart(result);
        setAppliedPromo(null);
      }
      setSaved(result.checkout);
      window.dispatchEvent(new Event(CART_CHECKOUT_SAVED_EVENT));
    } catch (error) {
      setSaveError(Object.values(error.errors ?? {}).flat()[0] || error.message);
    } finally {
      savePending.current = false;
      setSaving(false);
    }
  }
  function changeBilling(key, value) {
    setBilling((current) => ({ ...current, [key]: value }));
    setSaved(null);
    setSaveError('');
  }
  const shoppingPath = isRenewal ? '/subscriptions' : purchase ? '/buy-for-customer' : '/external/marketplace';
  return <MasterLayout><ModulePageHeader title="Cart" backTo={purchase || isRenewal ? shoppingPath : undefined} /><div className="cart-page">
    {purchase && <p className="alert alert-info">Customer billing is prefilled. Saving checkout adds the purchase and its category to the selected customer’s account.</p>}
    {resumeId && <div className={`alert ${resumeState?.error ? 'alert-danger' : 'alert-info'}`} role={resumeState?.error ? 'alert' : 'status'}>{resumeState?.error ? <>{resumeState.error} <button type="button" onClick={() => setResumeRetry((value) => value + 1)}>Try again</button></> : !resumeReady ? 'Loading pending subscription…' : 'Continuing your pending subscription. Saving updates the same plan. Apply your promo code again if present.'} <Link to="/subscriptions">Back to Subscriptions</Link></div>}
    {isRenewal && <div className={`alert ${renewalCart?.error ? 'alert-danger' : 'alert-info'}`} role={renewalCart?.error ? 'alert' : 'status'}>{renewalCart?.error ?? (renewalCart ? 'Renewing your existing subscription.' : 'Loading your renewal…')} <Link to="/subscriptions">Back to Subscriptions</Link></div>}
    {!isRenewal && currencyError && <div className="alert alert-danger" role="alert">Unable to load the active currency. {currencyError} <button type="button" onClick={retryCurrency}>Try again</button></div>}
    {removeError && <div className="alert alert-danger" role="alert">{removeError}</div>}
    {draftError && <div className="alert alert-danger" role="alert">Unable to add cart items to Pending Plans. {draftError} <button type="button" onClick={() => setDraftRetry((value) => value + 1)}>Try again</button></div>}
    <form onSubmit={saveDetails}><fieldset className="cart-layout cart-form-fields" disabled={saving || removing}>
      <section className="cart-checkout" aria-labelledby="checkout-heading"><h1 id="checkout-heading">Checkout</h1>
        <div className="cart-panel">
          {!isRenewal && <><h2>Recommended Add-ons</h2>
          <div className="cart-addons">
            {lines.some((line) => line.availableAddons.length > 0) ? lines.filter((line) => line.availableAddons.length > 0).map((line) => <fieldset className="cart-addon-group" key={keyFor(line)} disabled={line.item?.pricing_locked}>
              <legend>{line.item?.name}</legend>
              {line.availableAddons.map((addon) => <label className="cart-addon-option" key={addon.id}>
                <input type="checkbox" checked={line.selectedAddons.some((selected) => selected.id === addon.id)} disabled={addon.pricing_locked} onChange={(event) => toggleAddon(line, addon, event.target.checked)} />
                <span>{addon.name}<small>{addon.duration_value} {addon.duration_unit}{Number(addon.duration_value) !== 1 ? 's' : ''}</small></span>
                <strong>{addon.pricing_locked ? 'Sign in to view pricing' : money(addon.total_amount ?? addon.price)}</strong>
              </label>)}
            </fieldset>) : <p>{!empty && lines.some((line) => !line.item && !line.error) ? 'Loading add-ons…' : 'There are no add-ons available for these items.'}</p>}
          </div></>}
          <h2 className="cart-billing-heading">Billing Information</h2>
          <div className="cart-billing-fields">
            {[['business_name', 'Business name (optional)', 'text', 150], ['name', 'Full name', 'text', 150], ['email', 'Email', 'email', 254], ['phone', 'Phone', 'tel', 30], ['address', 'Billing address', 'text', 1000], ['city', 'City', 'text', 100], ['state', 'State / Region (optional)', 'text', 100], ['postal_code', 'Postal code', 'text', 20], ['country', 'Country', 'text', 100]].map(([key, label, type, max]) => <label key={key} htmlFor={`billing-${key}`}>{label}<input id={`billing-${key}`} type={type} value={billing[key]} required={!['state', 'business_name'].includes(key)} maxLength={max} disabled={isRenewal && (!totalsReady || Boolean(saved) || priorRenewal)} onChange={(event) => changeBilling(key, event.target.value)} /></label>)}
          </div>

        </div>
      </section>
      <section className="cart-summary" aria-labelledby="cart-heading"><h2 id="cart-heading">Shopping Cart</h2>
        <div className="cart-panel">
          {empty ? <div className="cart-empty"><h3>Your cart is empty</h3><Link to={shoppingPath}>Continue shopping →</Link></div> : <>
            {lines.map((line) => {
              const { item, error, terms, termIndex, term, tax, taxAmount, baseAmount, total } = line;
              const name = item?.name || item?.title || line.filename;
              const quotedParts = quote?.items.filter((part) => part.key === keyFor(line));
              const itemSavings = quotedParts?.reduce((sum, part) => sum + Math.round(Number(part.discount) * 100), 0) / 100 || 0;
              const quotedTotal = quotedParts ? quotedParts.reduce((sum, part) => sum + Math.round(Number(part.total) * 100), 0) / 100 : undefined;
              return <section className="cart-item" key={keyFor(line)} aria-label={name}>
                <div className="cart-item-heading"><h3>{name}</h3>{!isRenewal && <button type="button" aria-label={`Remove ${name} from cart`} disabled={removing} onClick={() => removeItem(line)}><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true"><path d="M3 6h18M9 6V3h6v3M6 6l1 15h10l1-15M10 10v7m4-7v7" /></svg></button>}</div>
                {error ? <p role="alert">Unable to load this item: {error}</p> : !item ? <p role="status">Loading your cart…</p> : item.pricing_locked ? <p>Sign in to view pricing. <Link to="/sign-in">Sign in</Link></p> : <>
            {terms.length > 1 && <><p className="cart-term-label">CHOOSE YOUR TERM</p><div className={`cart-terms${terms.length > 4 ? ' cart-terms-scroll' : ''}`} role="group" aria-label="Choose your term">{terms.map((entry, index) => {
              const saving = Number(entry.preview_price) > Number(entry.price) ? Math.round((1 - Number(entry.price) / Number(entry.preview_price)) * 100) : 0;
              return <button type="button" key={index} className={index === termIndex ? 'is-selected' : ''} aria-pressed={index === termIndex} onClick={() => updateCart(entries.map((entry) => keyFor(entry) === keyFor(line) ? { ...entry, selected: index } : entry))}><strong>{entry.value} {entry.unit}{Number(entry.value) !== 1 ? 's' : ''}</strong><b>{money(entry.price)}</b>{Number(entry.preview_price) > 0 && <small><del>{money(entry.preview_price)}</del></small>}{saving > 0 && <span className="cart-saving">✓ Save {saving}%</span>}</button>;
            })}</div></>}
            <div className="cart-line cart-plan-line"><span>{term ? `${term.value} ${term.unit} plan` : 'Selected item'}</span><span>{money(baseAmount)}</span></div>
            {isRenewal && <><div className="cart-line"><span>Renewal expiration date</span><span>{renewalCart.renewal.expires_at}</span></div>
              {renewalCart.renewal.preview_price != null && <div className="cart-line"><span>Preview Price</span><del>{money(renewalCart.renewal.preview_price)}</del></div>}</>}
            {line.selectedAddons.map((addon) => <div className="cart-line" key={addon.id}><span>Add-on: {addon.name}</span><span>{money(addon.total_amount ?? addon.price)}</span></div>)}
            <hr /><div className="cart-line"><span>Tax: {tax ? `${tax.name} (${Number(tax.rate)}%${tax.type === 'inclusive' ? ', included' : ''}):` : 'Tax:'}</span><span>{money(taxAmount)}</span></div>
                {itemSavings > 0 && <div className="cart-line"><span>Promo savings (incl. tax)</span><span>−{money(itemSavings)}</span></div>}
                <div className="cart-line cart-total"><strong>Item Total:</strong><strong>{money(quotedTotal ?? total)}</strong></div>
                </>}
              </section>;
            })}
            {!isRenewal && <Link to={shoppingPath}>Continue shopping →</Link>}
            <hr />{quote && <><div className="cart-line"><span>Subtotal (incl. tax)</span><span>{money(quote.subtotal)}</span></div><div className="cart-line"><span>Promo: {quote.promo_code}</span><span>−{money(quote.discount)}</span></div></>}
            <div className="cart-line cart-total"><strong>Grand Total:</strong><strong>{totalsReady ? money(quote?.total ?? grandTotal) : 'Unavailable until all items load'}</strong></div>
            {(!isRenewal || (!saved && !priorRenewal)) && <div className="cart-promo"><input aria-label="Promo code" placeholder="Enter Promo Code" maxLength={150} value={promoCode} disabled={applying} onChange={(event) => { setPromoCode(event.target.value); setAppliedPromo(null); setPromoError(''); setSaved(null); }} /><button type="button" disabled={!totalsReady || applying} onClick={applyPromo}>{applying ? 'APPLYING…' : 'APPLY'}</button>{(promoCode || quote) && <button type="button" disabled={applying} onClick={() => { setPromoCode(''); setAppliedPromo(null); setPromoError(''); setSaved(null); }}>CLEAR</button>}</div>}
            {promoError && <p className="text-danger" role="alert">{promoError}</p>}
            {quote && <p className="text-success" role="status">{quote.promo_code} applied to eligible items. Taxes have been recalculated after discount.</p>}
            <p className="cart-legal">By clicking “Save Billing Details”, you agree to the <Link to="/terms-condition">Terms of Service</Link> and acknowledge receipt of our <Link to="/privacy-policy">Privacy Notice</Link>.</p>
            {saveError && <p className="text-danger" role="alert">{saveError}</p>}
            {saved && <p className="cart-saved" role="status">{isRenewal ? 'Subscription renewed.' : 'Billing details saved.'} Reference: {saved.reference}. Total: {money(saved.total)}. Payment method: {saved.payment_method}. {saved.status !== 'paid' && 'Status: unpaid. No payment has been taken.'} <Link to="/subscriptions">View subscriptions</Link></p>}
            <button className="cart-pay" type="submit" disabled={!totalsReady || applying || saving || Boolean(saved)}>{saving ? 'SAVING…' : saved ? 'DETAILS SAVED' : 'SAVE BILLING DETAILS'}</button><p className="cart-payment-note">{isRenewal ? 'This saves your billing details and renews your subscription. No payment will be processed.' : 'This saves your billing details and preferred payment method. No payment will be processed.'}</p>
          </>}
        </div>
      </section>
      {!empty && <section className="cart-payment-section" aria-label="Payment instructions">
        <h2 className="cart-payment-section-title">Select Payment Mode</h2>
        <fieldset className="cart-payment" disabled={isRenewal && (!totalsReady || Boolean(saved) || priorRenewal)}><legend>How would you like to make the payment? <span className="text-danger">*</span></legend>
          {['Bank Transfer', 'Direct Pay', 'PayPal'].map((method) => <label key={method}><input type="radio" name="payment" value={method} checked={payment === method} onChange={() => { setPayment(method); setSaved(null); setSaveError(''); }} /><span>{method}</span><span className="cart-payment-indicator" aria-hidden="true">⌄</span></label>)}
        </fieldset>
        <CheckoutPaymentInstructions method={payment} />
      </section>}
    </fieldset></form>
  </div></MasterLayout>;
}
