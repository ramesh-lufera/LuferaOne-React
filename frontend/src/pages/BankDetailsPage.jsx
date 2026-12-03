import { useEffect, useRef, useState } from 'react';
import MasterLayout from '../masterLayout/MasterLayout';
import ModulePageHeader from '../components/ModulePageHeader';
import { api } from '../services/api';
import './BankDetailsPage.css';

const fields = [
  { name: 'bank_name', label: 'Bank Name', maxLength: 255, required: true },
  { name: 'account_name', label: 'Account Name', maxLength: 255, required: true },
  { name: 'account_number', label: 'Account Number', maxLength: 100, required: true },
  { name: 'branch', label: 'Branch', maxLength: 255, required: true },
  { name: 'ifsc_code', label: 'IFSC Code', maxLength: 11, pattern: '[A-Z]{4}0[A-Z0-9]{6}', title: 'Enter an 11-character IFSC code, such as SBIN0001234.', uppercase: true },
  { name: 'micr', label: 'MICR', maxLength: 9, pattern: '[0-9]{9}', title: 'Enter a 9-digit MICR code.', inputMode: 'numeric' },
  { name: 'swift_code', label: 'SWIFT Code', maxLength: 11, pattern: '[A-Z]{6}[A-Z0-9]{2}([A-Z0-9]{3})?', title: 'Enter an 8 or 11-character SWIFT code.', uppercase: true },
];
const empty = { ...Object.fromEntries(fields.map(({ name }) => [name, ''])), version: 0 };

export default function BankDetailsPage() {
  const [values, setValues] = useState(empty);
  const [loading, setLoading] = useState(true);
  const [loaded, setLoaded] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [errors, setErrors] = useState({});
  const [message, setMessage] = useState('');
  const [attempt, setAttempt] = useState(0);
  const busy = useRef(false);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setLoaded(false);
    setError('');
    setMessage('');
    api('/bank-details', { signal: controller.signal }).then(({ bank_details }) => {
      if (controller.signal.aborted) return;
      setValues({ ...empty, ...bank_details });
      setErrors({});
      setLoaded(true);
    }).catch((failure) => {
      if (!controller.signal.aborted) setError(failure.message);
    }).finally(() => {
      if (!controller.signal.aborted) setLoading(false);
    });
    return () => controller.abort();
  }, [attempt]);

  const save = async (event) => {
    event.preventDefault();
    if (busy.current || loading || !loaded) return;
    busy.current = true;
    setSaving(true);
    setError('');
    setErrors({});
    setMessage('');
    try {
      const result = await api('/bank-details', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(values) });
      setValues({ ...empty, ...result.bank_details });
      setMessage(result.message);
    } catch (failure) {
      setError(failure.message);
      setErrors(failure.errors || {});
    } finally {
      busy.current = false;
      setSaving(false);
    }
  };

  return <MasterLayout>
    <ModulePageHeader title="Bank Details" />
    <form className="card bank-details-page" onSubmit={save} autoComplete="off">
      <div className="card-body">
        {loading && <p role="status">Loading bank details…</p>}
        {error && <div className="alert alert-danger" role="alert">{error} <button type="button" className="btn btn-sm btn-outline-danger" disabled={loading || saving} onClick={() => setAttempt((value) => value + 1)}>Reload saved details</button></div>}
        {message && <div className="alert alert-success" role="status">{message}</div>}
        <fieldset disabled={loading || saving || !loaded}>
          {fields.map((field) => <div className="bank-details-field" key={field.name}>
            <label className="form-label fw-semibold text-sm" htmlFor={`bank-${field.name}`}>{field.label}</label>
            <input id={`bank-${field.name}`} name={field.name} type="text" className={`form-control${errors[field.name] ? ' is-invalid' : ''}`} value={values[field.name]} required={field.required} maxLength={field.maxLength} pattern={field.pattern} title={field.title} inputMode={field.inputMode} spellCheck={false} aria-invalid={Boolean(errors[field.name])} aria-describedby={errors[field.name] ? `bank-${field.name}-error` : undefined} onChange={(event) => {
              const value = field.uppercase ? event.target.value.toUpperCase() : event.target.value;
              setValues((current) => ({ ...current, [field.name]: value }));
              setErrors((current) => ({ ...current, [field.name]: undefined }));
              setMessage('');
            }} />
            {errors[field.name] && <div id={`bank-${field.name}-error`} className="invalid-feedback">{errors[field.name][0]}</div>}
          </div>)}
          <div className="bank-details-actions"><button type="submit" className="btn btn-primary" disabled={saving} aria-busy={saving}>{saving ? 'Updating…' : 'Update'}</button></div>
        </fieldset>
      </div>
    </form>
  </MasterLayout>;
}
