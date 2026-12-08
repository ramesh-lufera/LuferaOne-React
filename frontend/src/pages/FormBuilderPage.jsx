/* eslint-disable react/prop-types */
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useHref, useLocation, useNavigate } from 'react-router-dom';
import ModulePageHeader from '../components/ModulePageHeader';
import AuthBrandingImage from '../components/AuthBrandingImage';
import FormShareDialog from '../components/FormShareDialog';
import { useAccessUser } from '../helper/AccessContext';
import useCompanyBranding from '../helper/useCompanyBranding';
import MasterLayout from '../masterLayout/MasterLayout';
import FormBuilderOverview from './FormBuilderOverview';
import { fetchForms, finishLocalImport, formSnapshotHash, formSnapshotParam, formStorageKeys, formViewChangeKey, readLocalForms, saveForm, submitForm, updateFormActive } from './formBuilderStorage';
import './FormBuilderPage.css';

const fieldTypes = {
  text: 'Text (single line)',
  textarea: 'Paragraph',
  number: 'Number',
  email: 'Email',
  tel: 'Phone',
  select: 'Dropdown',
  radio: 'Radio',
  checkbox: 'Checkbox',
  file: 'File Upload',
  'datetime-local': 'Date / Time',
  signature: 'Digital Signature',
};

const fieldLabel = (type) => type === 'date' ? 'Date' : fieldTypes[type];

const defaultSubmissionSettings = {
  action: 'confirmation',
  link: '',
  confirmation: "Success! We've captured your response.",
  rowPosition: 'bottom',
  emailSubmitter: false,
  submitterEmailMessage: 'Thank you for submitting your entry.',
  emailAdmin: false,
  adminEmailRecipients: '',
  adminEmailMessage: '',
};

function redirectUrl(value) {
  try {
    const url = new URL(value);
    return ['http:', 'https:'].includes(url.protocol) ? url.href : null;
  } catch {
    return null;
  }
}

let nextFieldId = 0;
const defaultOptions = 'Option 1\nOption 2';

function makeField(type) {
  return {
    id: `${Date.now()}-${nextFieldId++}`,
    type,
    label: fieldLabel(type),
    required: false,
    options: defaultOptions,
    ...(type === 'checkbox' && { checkboxOptions: defaultOptions }),
  };
}

function parseDraft(json) {
  try {
    const draft = JSON.parse(json);
    if (typeof draft?.title === 'string' && typeof draft.description === 'string' &&
        Array.isArray(draft.fields) && draft.fields.every((field) =>
          field && (field.type === 'date' || Object.hasOwn(fieldTypes, field.type)) &&
          typeof field.id === 'string' && typeof field.label === 'string' &&
          typeof field.options === 'string' && typeof field.required === 'boolean' &&
          (field.checkboxOptions === undefined || typeof field.checkboxOptions === 'string') &&
          (field.dateOnly === undefined || typeof field.dateOnly === 'boolean'))) {
      return { ...draft, active: draft.active !== false };
    }
  } catch {
    return null;
  }
  return null;
}

function FieldInput({ field, preview = false, position }) {
  const [hasCheckedOption, setHasCheckedOption] = useState(false);
  const { id, type, label, required, options } = field;
  const caption = <>{label.trim() || fieldLabel(type)}{required && <span aria-hidden="true"> *</span>}</>;
  const optionText = type === 'checkbox' ? field.checkboxOptions ?? '' : options;
  const choices = [...new Set(optionText.split('\n').map((option) => option.trim()).filter(Boolean))];
  const input = {
    id: `form-input-${id}`, name: preview ? `answers[${position}]` : undefined,
    required: preview && required, disabled: !preview,
  };
  const dateType = type === 'datetime-local' && field.dateOnly ? 'date' : type;
  const inputType = field.validation === 'email' ? 'email' : type === 'signature' ? 'text' : dateType;
  const range = field.validation === 'range' ? { min: field.min || undefined, max: field.max || undefined } : {};

  function validateFile(event) {
    const file = event.target.files?.[0];
    const limit = Number(field.maxFileSize);
    event.target.setCustomValidity(file && limit > 0 && file.size > limit * 1_000_000
      ? `Choose a file no larger than ${limit} MB.` : '');
  }

  if (type === 'radio') {
    return (
      <fieldset className="form-builder-input">
        <legend>{caption}</legend>
        {choices.map((choice) => (
          <label className="form-builder-check" key={choice}>
            <input type="radio" name={input.name ?? input.id} value={choice} required={input.required} disabled={input.disabled} />{choice}
          </label>
        ))}
      </fieldset>
    );
  }
  if (type === 'checkbox' && choices.length) {
    return (
      <fieldset className="form-builder-input" onChange={(event) => {
        setHasCheckedOption(Boolean(event.currentTarget.querySelector('input:checked')));
      }}>
        <legend>{caption}</legend>
        {choices.map((choice, index) => (
          <label className="form-builder-check" key={choice}>
            <input type="checkbox" name={preview ? `${input.name}[]` : undefined} value={choice} disabled={input.disabled}
              required={input.required && index === 0 && !hasCheckedOption} />{choice}
          </label>
        ))}
      </fieldset>
    );
  }
  if (type === 'checkbox') {
    return <label className="form-builder-check"><input {...input} type="checkbox" value="Yes" />{caption}</label>;
  }
  return (
    <div className="form-builder-input">
      <label htmlFor={input.id}>{caption}</label>
      {type === 'textarea' && <textarea {...input} rows={2} placeholder={field.placeholder} />}
      {type === 'select' && (
        <select {...input} defaultValue="">
          <option value="">{field.placeholder || 'Select an option'}</option>
          {choices.map((choice) => <option key={choice}>{choice}</option>)}
        </select>
      )}
      {type !== 'textarea' && type !== 'select' && (
        <input {...input} {...range} type={inputType} placeholder={field.placeholder || (type === 'signature' ? 'Type your full name' : undefined)}
          onChange={preview && field.validation === 'size' ? validateFile : undefined} />
      )}
    </div>
  );
}

function SubmissionConfirmation({ message, warning, logo, siteLogo }) {
  const heading = useRef(null);
  useEffect(() => {
    heading.current?.focus();
  }, []);

  return (
    <main className="form-builder form-builder-view form-builder-confirmation">
      <div className="form-confirmation-brand">
        <AuthBrandingImage src={logo} alt="Company logo" />
      </div>
      <section className="form-confirmation-card" aria-labelledby="form-confirmation-title">
        <div className="form-confirmation-illustration" aria-hidden="true">
          <span /><span /><span /><span /><strong>✓</strong>
        </div>
        <h1 id="form-confirmation-title" tabIndex={-1} ref={heading}>Success!</h1>
        <p className="form-confirmation-message">{message}</p>
        {warning && <p role="status">{warning}</p>}
        <div className="form-confirmation-footer">
          <p>Put work on easy mode with work management that adapts to your needs.</p>
          <p><strong>Powered by <AuthBrandingImage src={siteLogo} alt="Site logo" /> Lufera Infotech</strong></p>
        </div>
      </section>
    </main>
  );
}

function ResponseCopyOption() {
  const [checked, setChecked] = useState(false);
  return (
    <div className="form-builder-response-copy">
      <label className="form-builder-check">
        <input type="checkbox" checked={checked} onChange={(event) => setChecked(event.target.checked)} />
        Send me a copy of my responses
      </label>
      {checked && (
        <label className="form-builder-input">
          Email address
          <input type="email" name="copyEmail" required maxLength={254} placeholder="you@example.com" />
        </label>
      )}
    </div>
  );
}

function FormPreview({ draft, message, record }) {
  const [result, setResult] = useState(null);
  const [confirmation, setConfirmation] = useState(null);
  const [sending, setSending] = useState(false);
  const [responseCount, setResponseCount] = useState(0);
  const sendingRef = useRef(false);
  const branding = useCompanyBranding();

  useEffect(() => {
    if (!result?.toast) return;
    document.scrollingElement?.scrollTo({ top: 0 });
    const timer = window.setTimeout(() => setResult(null), 3000);
    return () => window.clearTimeout(timer);
  }, [result]);

  async function submit(event) {
    event.preventDefault();
    if (!record) {
      setResult({ text: 'Preview passed validation. No response was saved.' });
      return;
    }
    if (sendingRef.current) return;
    sendingRef.current = true;
    const body = new FormData(event.currentTarget);
    body.set('revision', record.revision);
    setSending(true);
    setResult(null);
    try {
      const response = await submitForm(record.id, body);
      const destination = draft.submissionAction === 'link' ? redirectUrl(draft.submissionRedirectUrl) : null;
      if (destination) {
        window.location.assign(destination);
        return;
      }
      const confirmationText = draft.confirmationMessage?.trim() ? draft.confirmationMessage : defaultSubmissionSettings.confirmation;
      if ((draft.submissionAction ?? 'confirmation') === 'confirmation') {
        setConfirmation({ message: confirmationText, warning: response.emailWarning });
      } else {
        setResult(draft.submissionAction === 'reload'
          ? { text: [confirmationText, response.emailWarning].filter(Boolean).join('\n'), toast: true }
          : { text: response.emailWarning ?? response.message });
        setResponseCount((count) => count + 1);
      }
    } catch (error) {
      setResult({ error: true, text: Object.values(error.errors ?? {})[0]?.[0] || error.message });
    } finally {
      sendingRef.current = false;
      setSending(false);
    }
  }
  if (confirmation) return <SubmissionConfirmation {...confirmation} logo={branding.logo_url} siteLogo={branding.site_logo_url} />;

  if (record && draft?.active === false && !message) {
    return (
      <main className="form-builder form-builder-view form-builder-inactive">
        <section className="form-builder-panel form-builder-inactive-card" aria-labelledby="form-builder-inactive-title">
          <h1 id="form-builder-inactive-title">Form Inactive</h1>
          <p>The form you are attempting to access is no longer active.</p>
        </section>
      </main>
    );
  }

  return (
    <main className="form-builder form-builder-view">
      {result?.toast && createPortal(
        <div className="form-builder-status form-builder-active-notice form-builder-reload-notice" role="status">{result.text}</div>,
        document.body,
      )}
      <div className="form-builder-view-surface">
        <section className="form-builder-panel form-builder-preview" aria-labelledby="form-builder-preview-title">
          <AuthBrandingImage className="form-builder-view-logo" src={branding.logo_url} alt="Company logo" />
          <h1 id="form-builder-preview-title">{draft?.title.trim() || 'Untitled form'}</h1>
          {draft?.description && <p>{draft.description}</p>}
          {message || !draft?.active ? <p role="status">{message || 'This form is unavailable.'}</p> : (
            <form key={responseCount} onInput={() => setResult(null)} onSubmit={submit}>
              {draft.fields.map((field, position) => <FieldInput key={field.id} field={field} position={position} preview />)}
              {record && draft.emailSubmitter && <ResponseCopyOption />}
              <button className="form-builder-save" type="submit" disabled={sending}>{sending ? 'Submitting…' : 'Submit'}</button>
              {result && !result.toast && <p role={result.error ? 'alert' : 'status'}>{result.text}</p>}
            </form>
          )}
        </section>
      </div>
    </main>
  );
}

const validationOptions = [
  ['email', 'Email format', ['email', 'text']],
  ['range', 'Number range', ['number']],
  ['size', 'File size', ['file']],
];

function Properties({ field, onChange }) {
  return (
    <aside className="form-builder-panel form-builder-properties" aria-labelledby="form-builder-properties">
      <h2 id="form-builder-properties">Properties</h2>
      {field ? (
        <div className="form-builder-properties-body">
          <label className="form-builder-input">
            Label
            <input value={field.label} onChange={(event) => onChange({ label: event.target.value })} />
          </label>
          <label className="form-builder-input">
            Placeholder
            <input value={field.placeholder ?? ''} disabled={['radio', 'checkbox', 'file', 'date', 'datetime-local'].includes(field.type)}
              onChange={(event) => onChange({ placeholder: event.target.value })} />
          </label>
          {field.type === 'datetime-local' && (
            <label className="form-builder-active">
              <input type="checkbox" role="switch" checked={field.dateOnly === true}
                onChange={(event) => onChange({ dateOnly: event.target.checked })} />
              Restrict to dates only
            </label>
          )}
          <fieldset className="form-builder-property-group">
            <legend>Required / Optional</legend>
            <div className="form-builder-requirement">
              <label className="form-builder-check">
                <input type="radio" name="field-requirement" checked={field.required} onChange={() => onChange({ required: true })} /> Required
              </label>
              <label className="form-builder-check">
                <input type="radio" name="field-requirement" checked={!field.required} onChange={() => onChange({ required: false })} /> Optional
              </label>
            </div>
          </fieldset>
          {['select', 'radio', 'checkbox'].includes(field.type) && (
            <label className="form-builder-input">
              Options (one per line)
              <textarea rows={4}
                value={field.type === 'checkbox' ? field.checkboxOptions ?? '' : field.options}
                onChange={(event) => onChange({ [field.type === 'checkbox' ? 'checkboxOptions' : 'options']: event.target.value })} />
            </label>
          )}
          <div className="form-builder-validation">
            <fieldset className="form-builder-property-group">
              <legend>Validation</legend>
              {validationOptions.map(([value, label, types]) => (
                <label className="form-builder-check" key={value}>
                  <input type="radio" name="field-validation" checked={field.validation === value} disabled={!types.includes(field.type)}
                    onChange={() => onChange({ validation: value })} /> {label}
                </label>
              ))}
            </fieldset>
            {field.validation === 'range' && (
              <div className="form-builder-range">
                <label className="form-builder-input">Minimum<input type="number" value={field.min ?? ''} onChange={(event) => onChange({ min: event.target.value })} /></label>
                <label className="form-builder-input">Maximum<input type="number" value={field.max ?? ''} onChange={(event) => onChange({ max: event.target.value })} /></label>
              </div>
            )}
            {field.validation === 'size' && (
              <label className="form-builder-input">Maximum size (MB)<input type="number" min="0" step="any" value={field.maxFileSize ?? ''}
                onChange={(event) => onChange({ maxFileSize: event.target.value })} /></label>
            )}
            {field.validation && <button className="form-builder-clear-validation" type="button" onClick={() => onChange({ validation: '' })}>Clear validation</button>}
          </div>
        </div>
      ) : <p>Select a field to edit</p>}
    </aside>
  );
}

function FormSettings({ settings, onChange }) {
  return (
    <section className="form-builder-settings" aria-label="Form settings">
      <section aria-labelledby="form-submission-heading">
        <h2 id="form-submission-heading">Form Submission</h2>
        <label className="form-builder-submission-action">
          What should happen after form is submitted
          <select value={settings.action} onChange={(event) => onChange({ ...settings, action: event.target.value })}>
            <option value="confirmation">Display this confirmation message</option>
            <option value="reload">Reload the same form for another entry</option>
            <option value="link">Send the user to link (dropdown)</option>
          </select>
        </label>
        {settings.action === 'link' ? (
          <input className="form-builder-submission-link" type="url" aria-label="Redirect URL" value={settings.link ?? ''}
            onChange={(event) => onChange({ ...settings, link: event.target.value })} />
        ) : (
          <textarea aria-label="Confirmation message" rows={5} value={settings.confirmation}
            onChange={(event) => onChange({ ...settings, confirmation: event.target.value })} />
        )}
      </section>
      <fieldset>
        <legend>New submissions should appear on the</legend>
        {['bottom', 'top'].map((position) => (
          <label className="form-builder-check" key={position}>
            <input type="radio" name="submission-row-position" checked={settings.rowPosition === position}
              onChange={() => onChange({ ...settings, rowPosition: position })} />
            {position === 'bottom' ? 'Bottom of the sheet' : 'Top of the sheet'}
          </label>
        ))}
      </fieldset>
      <section aria-labelledby="submission-email-user">
        <h2 id="submission-email-user">Send Email of Submissions to User</h2>
        <label className="form-builder-check">
          <input type="checkbox" checked={settings.emailSubmitter}
            onChange={(event) => onChange({ ...settings, emailSubmitter: event.target.checked })} />
          Allow submitter to email a copy of form submission
        </label>
        {settings.emailSubmitter && (
          <label className="form-builder-email-setting">
            Email Message
            <textarea rows={5} value={settings.submitterEmailMessage ?? defaultSubmissionSettings.submitterEmailMessage}
              onChange={(event) => onChange({ ...settings, submitterEmailMessage: event.target.value })} />
          </label>
        )}
      </section>
      <section aria-labelledby="submission-email-admin">
        <h2 id="submission-email-admin">Send Email of Submissions to Admin</h2>
        <label className="form-builder-check">
          <input type="checkbox" checked={settings.emailAdmin}
            onChange={(event) => onChange({ ...settings, emailAdmin: event.target.checked })} />
          Allow admin to email a copy of form submission
        </label>
        {settings.emailAdmin && (
          <>
            <label className="form-builder-email-setting">
              Admin Email
              <input type="email" multiple placeholder="admin1@email.com, admin2@email.com and etc.."
                value={settings.adminEmailRecipients ?? ''}
                onChange={(event) => onChange({ ...settings, adminEmailRecipients: event.target.value })} />
            </label>
            <label className="form-builder-email-setting">
              Email Message
              <textarea rows={5} value={settings.adminEmailMessage ?? ''}
                onChange={(event) => onChange({ ...settings, adminEmailMessage: event.target.value })} />
            </label>
          </>
        )}
      </section>
    </section>
  );
}

function FormWorkspace({ storageKeys, record }) {
  const user = useAccessUser();
  const navigate = useNavigate();
  const location = useLocation();
  const [draft, setDraft] = useState(() => record
    ? { ...record.draft, active: record.draft.active !== false }
    : { title: '', description: '', fields: [], active: true });
  const [submissionSettings, setSubmissionSettings] = useState(() => location.state?.submissionSettings ?? {
    ...defaultSubmissionSettings,
    action: record?.draft.submissionAction ?? defaultSubmissionSettings.action,
    link: record?.draft.submissionRedirectUrl ?? defaultSubmissionSettings.link,
    rowPosition: record?.draft.submissionRowPosition ?? defaultSubmissionSettings.rowPosition,
    confirmation: record?.draft.confirmationMessage ?? defaultSubmissionSettings.confirmation,
    emailSubmitter: record?.draft.emailSubmitter ?? defaultSubmissionSettings.emailSubmitter,
    submitterEmailMessage: record?.draft.submitterEmailMessage ?? defaultSubmissionSettings.submitterEmailMessage,
    emailAdmin: record?.draft.emailAdmin ?? defaultSubmissionSettings.emailAdmin,
    adminEmailRecipients: record?.draft.adminEmailRecipients?.join(', ') ?? defaultSubmissionSettings.adminEmailRecipients,
    adminEmailMessage: record?.draft.adminEmailMessage ?? defaultSubmissionSettings.adminEmailMessage,
  });
  const [saving, setSaving] = useState(false);
  const savingRef = useRef(false);
  const [savedView, setSavedView] = useState(null);
  const [savedSheet, setSavedSheet] = useState(null);
  const [settingsNotice, setSettingsNotice] = useState(() => location.state?.settingsSaved ? 1 : 0);
  const [savingActive, setSavingActive] = useState(false);
  const [view, setView] = useState(() => location.state?.settingsSaved ? 'settings' : 'form');
  const [selected, setSelected] = useState(null);
  const [status, setStatus] = useState(() => location.state?.formSaved ? 'Form saved.' : '');
  const [shareOpen, setShareOpen] = useState(false);
  const { fields } = draft;
  const { sheetId, sheetName } = savedSheet ?? record ?? {};
  const index = fields.findIndex((field) => field.id === selected);
  const shareHref = useHref(`/form-builder${formSnapshotHash(draft)}`);
  const overviewHref = useHref('/form-builder');

  useEffect(() => {
    if (!settingsNotice) return;
    const timeout = window.setTimeout(() => setSettingsNotice(0), 3000);
    return () => window.clearTimeout(timeout);
  }, [settingsNotice]);

  function showSettingsNotice() {
    setSettingsNotice((notice) => notice + 1);
  }

  async function changeActive(active) {
    if (Number.isSafeInteger(record?.id)) {
      setSavingActive(true);
      try {
        await updateFormActive(record.id, active);
      } catch (error) {
        setStatus(error.message || 'Form settings could not be saved.');
        return;
      } finally {
        setSavingActive(false);
      }
    }
    setDraft((current) => ({ ...current, active }));
    setShareOpen(false);
    showSettingsNotice();
  }
  const shareUrl = new URL(shareHref, window.location.href).href;

  async function saveDraft() {
    if (savingRef.current) return;
    const destination = submissionSettings.action === 'link' ? redirectUrl(submissionSettings.link) : null;
    if (submissionSettings.action === 'link' && !destination) {
      setView('settings');
      setStatus('Enter a valid HTTP or HTTPS redirect URL.');
      return;
    }
    const fromSettings = view === 'settings';
    savingRef.current = true;
    setSaving(true);
    setStatus('');
    setSavedView(null);
    const tab = fromSettings ? null : window.open('about:blank', '_blank');
    if (tab) tab.opener = null;
    try {
      const local = typeof record?.id === 'string' && record.id.startsWith('local-');
      const saved = await saveForm(local ? null : record?.id ?? null, {
        ...draft,
        submissionAction: submissionSettings.action,
        submissionRedirectUrl: destination,
        submissionRowPosition: submissionSettings.rowPosition,
        emailSubmitter: submissionSettings.emailSubmitter,
        submitterEmailMessage: submissionSettings.submitterEmailMessage,
        emailAdmin: submissionSettings.emailAdmin,
        adminEmailRecipients: submissionSettings.adminEmailRecipients.split(',').map((address) => address.trim()).filter(Boolean),
        adminEmailMessage: submissionSettings.adminEmailMessage,
        confirmationMessage: submissionSettings.confirmation,
      });
      if (local) {
        try {
          finishLocalImport(storageKeys, record.id);
        } catch {
          // The server copy is already saved if browser storage cannot be updated.
        }
      }
      const url = new URL(overviewHref, window.location.href);
      url.searchParams.set('view', saved.id);
      const opened = tab && !tab.closed;
      if (opened) tab.location.replace(url.href);
      if (!record || local) {
        navigate(`/form-builder?edit=${saved.id}`, {
          replace: true,
          state: {
            formSaved: !fromSettings,
            settingsSaved: fromSettings,
            submissionSettings: fromSettings ? submissionSettings : undefined,
            savedView: fromSettings || opened ? null : url.href,
          },
        });
      } else {
        setSavedSheet({ sheetId: saved.sheetId, sheetName: saved.sheetName });
        if (fromSettings) showSettingsNotice();
        if (!fromSettings) {
          setStatus('Form saved.');
          if (!opened) setSavedView(url.href);
        }
      }
    } catch (error) {
      tab?.close();
      setStatus(Object.values(error.errors ?? {})[0]?.[0] || error.message || 'The form could not be saved.');
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  }

  function addField(type) {
    const field = makeField(type);
    setDraft({ ...draft, fields: [...fields, field] });
    setSelected(field.id);
  }

  function moveField(from, direction) {
    const to = from + direction;
    if (to < 0 || to >= fields.length) return;
    const reordered = [...fields];
    const [field] = reordered.splice(from, 1);
    reordered.splice(to, 0, field);
    setDraft({ ...draft, fields: reordered });
  }

  function removeField(id) {
    setDraft({ ...draft, fields: fields.filter((field) => field.id !== id) });
    if (selected === id) setSelected(null);
  }

  return (
    <div className="form-builder">
      <header className="form-builder-toolbar">
        <nav className="form-builder-tabs" aria-label="Form Builder">
          <button type="button" aria-pressed={view === 'form'} onClick={() => setView('form')}>Form</button>
          <button type="button" aria-pressed={view === 'settings'} onClick={() => setView('settings')}>Settings</button>
        </nav>
        <div className="form-builder-toolbar-actions">
          <label className="form-builder-active">
            <input type="checkbox" role="switch" checked={draft.active} disabled={savingActive || saving}
              onChange={(event) => changeActive(event.target.checked)} />
            Active
          </label>
          <a href={Number.isSafeInteger(record?.id) ? `${overviewHref}?view=${record.id}` : shareHref} target="_blank" rel="noopener">Open Form</a>
          <button type="button" disabled={!draft.active} aria-haspopup="dialog" onClick={() => setShareOpen(true)}>Share Form</button>
          <button className="form-builder-save" type="button" disabled={saving || savingActive}
            onClick={saveDraft}>{saving ? 'Saving…' : 'Save'}</button>
        </div>
      </header>
      {shareOpen && (
        <FormShareDialog url={shareUrl} draft={draft} email={user?.email}
          onClose={() => setShareOpen(false)} />
      )}
      {view === 'form' ? (
        <div className="form-builder-grid">
          <aside className="form-builder-panel form-builder-toolbox" aria-labelledby="form-builder-toolbox">
            <h2 id="form-builder-toolbox">Field toolbox</h2>
            <div className="form-builder-library">
              {Object.entries(fieldTypes).map(([type, label]) => (
                <button key={type} type="button" data-theme-exempt aria-label={`Add ${label} field`} onClick={() => addField(type)}>
                  {label}<span aria-hidden="true">+</span>
                </button>
              ))}
            </div>
          </aside>
          <section className="form-builder-panel form-builder-canvas" aria-label="Form canvas">
            {sheetId != null && sheetName && (
              <section className="form-builder-panel form-builder-sheet-details" aria-labelledby="form-builder-sheet-details">
                <h2 id="form-builder-sheet-details">Sheet Details</h2>
                <dl>
                  <div><dt>Sheet Id:</dt><dd>{sheetId}</dd></div>
                  <div><dt>Sheet Name:</dt><dd>{sheetName}</dd></div>
                </dl>
              </section>
            )}
            <input aria-label="Form title" placeholder="Form title" value={draft.title} onChange={(event) => setDraft({ ...draft, title: event.target.value })} />
            <div className="form-builder-drop-zone">
              {fields.map((field, position) => (
                <div className="form-builder-field" key={field.id} data-selected={field.id === selected}>
                  <FieldInput field={field} />
                  <button className="form-builder-field-select" type="button" aria-label={`Edit ${field.label.trim() || fieldLabel(field.type)} field`}
                    aria-pressed={field.id === selected} aria-keyshortcuts="Alt+ArrowUp Alt+ArrowDown"
                    onClick={() => setSelected(field.id)} onKeyDown={(event) => {
                      if (event.altKey && ['ArrowUp', 'ArrowDown'].includes(event.key)) {
                        event.preventDefault();
                        moveField(position, event.key === 'ArrowUp' ? -1 : 1);
                      }
                    }} />
                  <button className="form-builder-field-remove" type="button" aria-label={`Remove ${field.label.trim() || fieldLabel(field.type)} field`}
                    onClick={() => removeField(field.id)}>×</button>
                </div>
              ))}
            </div>
          </section>
          <Properties field={fields[index]}
            onChange={(changes) => setDraft({ ...draft, fields: fields.map((field) => field.id === selected ? { ...field, ...changes } : field) })} />
        </div>
      ) : <FormSettings settings={submissionSettings} onChange={setSubmissionSettings} />}
      {settingsNotice > 0 && createPortal(
        <div className="form-builder-status form-builder-active-notice" role="status">Form settings saved</div>,
        document.body,
      )}
      {status && <div className="form-builder-status" role="status">{status}
        {(savedView || location.state?.savedView) && <a href={savedView || location.state.savedView} target="_blank" rel="noopener">Open saved form</a>}
        <button type="button" onClick={() => setStatus('')} aria-label="Dismiss notification">×</button></div>}
    </div>
  );
}

export default function FormBuilderPage() {
  const user = useAccessUser();
  const location = useLocation();
  const snapshot = new URLSearchParams(location.hash.slice(1)).get(formSnapshotParam);
  const params = new URLSearchParams(location.search);
  const edit = params.get('edit');
  const view = params.get('view');
  const storageKeys = formStorageKeys(user);
  const overview = snapshot === null && edit === null && view === null;
  const id = view ?? edit;
  const local = id?.startsWith('local-');
  const lookup = snapshot === null && !local && /^\d+$/.test(id ?? '');
  const savedView = lookup && view !== null;
  const requestKey = overview || lookup ? `${storageKeys.collection}:${location.key}:${id ?? ''}` : null;
  const [request, setRequest] = useState(null);

  useEffect(() => {
    if (!requestKey) return;
    let currentRequest;
    function refresh() {
      currentRequest?.abort();
      const controller = new AbortController();
      currentRequest = controller;
      fetchForms(lookup ? id : null, controller.signal)
        .then((data) => {
          if (!controller.signal.aborted) setRequest({ key: requestKey, data });
        })
        .catch((error) => {
          if (!controller.signal.aborted) setRequest({ key: requestKey, error });
        });
    }
    function refreshOnStorage(event) {
      if (event.key === formViewChangeKey(id)) refresh();
    }
    refresh();
    if (savedView) {
      window.addEventListener('storage', refreshOnStorage);
      window.addEventListener('focus', refresh);
    }
    return () => {
      currentRequest?.abort();
      window.removeEventListener('storage', refreshOnStorage);
      window.removeEventListener('focus', refresh);
    };
  }, [requestKey, lookup, id, savedView]);

  let localForms = [];
  try {
    if (overview || local) {
      localForms = readLocalForms(storageKeys)
        .filter(({ draft }) => !['Untitled form', 'Test Form'].includes(draft.title.trim() || 'Untitled form'))
        .map((record) => ({ ...record, id: `local-${record.id}` }));
    }
  } catch {
    // Browser storage does not affect access to database-backed forms.
  }

  const result = request?.key === requestKey ? request : null;
  if (overview) {
    return <MasterLayout><FormBuilderOverview
      forms={[...(result?.data?.forms ?? []), ...localForms]}
      loading={!result} unavailable={Boolean(result?.error)} /></MasterLayout>;
  }

  const record = localForms.find((item) => item.id === id) ?? result?.data?.form;
  const loading = lookup && !result && !record;
  const failure = result?.error && result.error.status !== 404 ? result.error.message : null;
  if (snapshot !== null || view !== null) {
    const draft = snapshot !== null ? parseDraft(snapshot) : record?.draft;
    return <FormPreview key={snapshot ?? view} draft={draft} record={snapshot === null && !local ? record : undefined}
      message={loading ? 'Loading form…' : failure} />;
  }

  return (
    <MasterLayout>
      <ModulePageHeader title="Form Builder" backTo="/form-builder" />
      {edit === 'new' || record ? (
        <FormWorkspace key={`${storageKeys.collection}:${edit}`} storageKeys={storageKeys} record={record} />
      ) : <p role="status">{loading ? 'Loading form…' : failure || 'This form could not be found.'}</p>}
    </MasterLayout>
  );
}

