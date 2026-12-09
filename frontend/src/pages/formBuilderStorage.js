import { api } from '../services/api';

export function formStorageKeys(user) {
  const account = user?.id ?? user?.email ?? 'default';
  return {
    collection: `lufera:form-builder:forms:${account}`,
    legacy: `lufera:form-builder:draft:${account}`,
  };
}

function hasDraft(draft) {
  return typeof draft?.title === 'string' && typeof draft.description === 'string' && Array.isArray(draft.fields);
}

export function readLocalForms(keys) {
  const collection = localStorage.getItem(keys.collection);
  if (collection !== null) {
    const forms = JSON.parse(collection);
    if (!Array.isArray(forms) || forms.some((form) => !Number.isSafeInteger(form?.id) ||
      !hasDraft(form.draft) || (form.createdAt !== null && !Number.isFinite(Date.parse(form.createdAt))))) {
      throw new Error('Invalid form collection');
    }
    return forms;
  }

  const legacy = JSON.parse(localStorage.getItem(keys.legacy));
  return hasDraft(legacy)
    ? [{ id: 1, createdAt: null, draft: legacy }]
    : [];
}

export function finishLocalImport(keys, id) {
  const remaining = readLocalForms(keys).filter((record) => `local-${record.id}` !== id);
  localStorage.setItem(keys.collection, JSON.stringify(remaining));
}

export function fetchForms(id, signal) {
  return api(id ? `/builder-forms/${encodeURIComponent(id)}` : '/builder-forms', { signal, cache: 'no-store' });
}

export async function saveForm(id, draft) {
  const { form } = await api(id === null ? '/builder-forms' : `/builder-forms/${id}`, {
    method: id === null ? 'POST' : 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(draft),
  });
  notifyFormViewChanged(form.id);
  return form;
}

export function submitForm(id, body) {
  return api(`/builder-forms/${id}/submissions`, { method: 'POST', body });
}

export async function reviewFormField(id, fields, decision) {
  const { form } = await api(`/builder-forms/${id}/field-review`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(Array.isArray(fields) ? { bulk: true, fieldIds: fields, decision } : { fieldId: fields, decision }),
  });
  notifyFormViewChanged(id);
  return form;
}

export function emailForm(draft, details) {
  return api('/builder-forms/share-email', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ...draft, ...details }),
  });
}

export async function updateFormActive(id, active) {
  const result = await api(`/builder-forms/${id}/active`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ active }),
  });
  notifyFormViewChanged(id);
  return result;
}

export const formViewChangeKey = (id) => `lufera:form-builder:view-changed:${id}`;

function notifyFormViewChanged(id) {
  try {
    localStorage.setItem(formViewChangeKey(id), String(Date.now()));
  } catch {
    // Saved views also refresh when their tab regains focus.
  }
}

export const formSnapshotParam = 'view-form';

export function formSnapshotHash(draft) {
  return `#${new URLSearchParams({
    [formSnapshotParam]: JSON.stringify(draft, (key, value) =>
      ['emailAdmin', 'adminEmailRecipients', 'adminEmailMessage', 'savedFromWizard'].includes(key) ? undefined : value),
  })}`;
}

