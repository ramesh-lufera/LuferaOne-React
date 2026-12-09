/* eslint-disable react/prop-types */
import { useLayoutEffect, useId, useRef, useState } from 'react';
import { v4 as uuidv4 } from 'uuid';
import { Modal } from 'react-bootstrap';
import './RecordPaymentModal.css';

const defaultPaymentMethods = ['Bank Transfer', 'Direct Pay', 'PayPal'];

export default function RecordPaymentModal({ show, onHide, invoiceNumber = '', invoiceId, invoiceLoading = false, invoiceError = '', onRetryInvoice, onSave, onSaved, paymentMethods = defaultPaymentMethods, currencySymbol = '', balanceCents }) {
  const id = useId();
  const fullyPaid = balanceCents != null && Number.isFinite(Number(balanceCents)) && Number(balanceCents) <= 0 && !invoiceLoading && !invoiceError;
  const pending = useRef(false);
  const attempt = useRef(null);
  const [paymentMethod, setPaymentMethod] = useState('');
  const [amount, setAmount] = useState('');
  const [remarks, setRemarks] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [errors, setErrors] = useState({});

  useLayoutEffect(() => {
    if (!show) return;
    attempt.current = null;
    setPaymentMethod('');
    setAmount('');
    setRemarks('');
    setError('');
    setErrors({});
  }, [show, invoiceNumber]);

  const close = () => { if (!pending.current) onHide(); };
  const save = async (event) => {
    event.preventDefault();
    if (fullyPaid || pending.current || !onSave || !invoiceId || invoiceLoading || invoiceError) return;
    if (!event.currentTarget.reportValidity()) return;
    pending.current = true;
    setSaving(true);
    setError('');
    setErrors({});
    try {
      const payload = { invoice_id: invoiceId, payment_method: paymentMethod, amount, remarks: remarks.trim() };
      const signature = JSON.stringify(payload);
      if (attempt.current?.signature !== signature) attempt.current = { signature, requestId: uuidv4() };
      const result = await onSave({ ...payload, request_id: attempt.current.requestId });
      onSaved?.(result);
      onHide();
    } catch (failure) {
      setError(failure.message || 'Unable to record the payment. Please try again.');
      setErrors(failure.errors || {});
    } finally {
      pending.current = false;
      setSaving(false);
    }
  };

  return <Modal className="record-payment-modal" backdropClassName="record-payment-backdrop" show={show} onHide={close} centered dialogClassName="record-payment-dialog" aria-labelledby={`${id}-title`} backdrop={saving ? 'static' : true} keyboard={!saving}>
    <Modal.Header closeButton={!saving}><Modal.Title id={`${id}-title`}>Record Payment</Modal.Title></Modal.Header>
    <form onSubmit={save}>
      <Modal.Body>
        {invoiceLoading && <p role="status">Loading invoice…</p>}
        {invoiceError && <div className="alert alert-danger" role="alert">{invoiceError} {onRetryInvoice && <button type="button" className="btn btn-sm btn-outline-danger" onClick={onRetryInvoice}>Try again</button>}</div>}
        {fullyPaid && <div className="alert alert-success" role="alert">Full payment completed for this invoice. No balance is due.</div>}
        {error && <div className="alert alert-danger" role="alert">{error}</div>}
        <fieldset className="record-payment-fields" disabled={fullyPaid || saving || invoiceLoading || Boolean(invoiceError)}>
          <div><label className="form-label" htmlFor={`${id}-invoice`}>Invoice No: <span className="text-danger">*</span></label><input id={`${id}-invoice`} className="form-control record-payment-invoice" name="invoice_number" value={invoiceNumber} placeholder={invoiceLoading ? 'Loading invoice…' : 'Not issued'} readOnly required /></div>
          <div><label className="form-label" htmlFor={`${id}-method`}>Payment Method <span className="text-danger">*</span></label><select id={`${id}-method`} className={`form-select${errors.payment_method ? ' is-invalid' : ''}`} name="payment_method" required value={paymentMethod} onChange={(event) => setPaymentMethod(event.target.value)} aria-invalid={Boolean(errors.payment_method)}><option value="" disabled>Select payment method</option>{paymentMethods.map((method) => <option value={method} key={method}>{method}</option>)}</select>{errors.payment_method && <div className="invalid-feedback">{errors.payment_method[0]}</div>}</div>
          <div><label className="form-label" htmlFor={`${id}-amount`}>Enter Amount{currencySymbol ? ` (${currencySymbol})` : ''} <span className="text-danger">*</span></label><input id={`${id}-amount`} className={`form-control${errors.amount ? ' is-invalid' : ''}`} name="amount" type="number" inputMode="decimal" min="0.01" max="99999999.99" step="0.01" required value={amount} onChange={(event) => setAmount(event.target.value)} aria-invalid={Boolean(errors.amount)} />{errors.amount && <div className="invalid-feedback">{errors.amount[0]}</div>}</div>
          <div><label className="form-label" htmlFor={`${id}-remarks`}>Remarks <span className="text-danger">*</span></label><input id={`${id}-remarks`} className={`form-control${errors.remarks ? ' is-invalid' : ''}`} name="remarks" required maxLength={2000} pattern=".*\S.*" value={remarks} onChange={(event) => setRemarks(event.target.value)} aria-invalid={Boolean(errors.remarks)} />{errors.remarks && <div className="invalid-feedback">{errors.remarks[0]}</div>}</div>
        </fieldset>
        {!onSave && <p className="record-payment-availability text-secondary-light text-sm" role="status">Payment saving is not enabled yet.</p>}
      </Modal.Body>
      <Modal.Footer><button type="button" className="btn btn-secondary" disabled={saving} onClick={close}>Close</button><button type="submit" className="btn btn-primary" disabled={fullyPaid || saving || !onSave || !invoiceNumber || !invoiceId || invoiceLoading || Boolean(invoiceError)}>{saving ? 'Saving…' : 'Save'}</button></Modal.Footer>
    </form>
  </Modal>;
}
