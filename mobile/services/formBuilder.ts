import type { DocumentPickerAsset } from 'expo-document-picker';
import { ApiError, apiRequest } from './api';
import { getAuthToken } from './authStorage';

export const fieldTypes = {
  text: 'Single line', textarea: 'Paragraph', number: 'Number', email: 'Email', tel: 'Phone',
  select: 'Dropdown', radio: 'Radio', checkbox: 'Checkbox', file: 'File upload',
  date: 'Date', 'datetime-local': 'Date / Time', signature: 'Digital signature',
};
export type FieldType = keyof typeof fieldTypes;
export type Decision = 'approved' | 'rejected';
export type Field = {
  id: string;
  type: FieldType;
  label: string;
  required: boolean;
  options: string;
  checkboxOptions?: string;
  placeholder?: string;
  validation?: '' | 'email' | 'range' | 'size';
  min?: string;
  max?: string;
  maxFileSize?: string;
  dateOnly?: boolean;
  wizardReview?: Decision;
};
export type Draft = {
  title: string;
  description: string;
  fields: Field[];
  active: boolean;
  savedFromWizard?: boolean;
  submissionAction?: 'confirmation' | 'link' | 'reload';
  submissionRedirectUrl?: string | null;
  confirmationMessage?: string | null;
  submissionRowPosition?: 'bottom' | 'top';
  emailSubmitter?: boolean;
  submitterEmailMessage?: string | null;
  emailAdmin?: boolean;
  adminEmailRecipients?: string[];
  adminEmailMessage?: string | null;
};
export type BuilderForm = {
  id: number;
  createdAt: string;
  draft: Draft;
  revision: string;
  sheetId: number | null;
  sheetName?: string | null;
};
export type Answer = string | string[] | DocumentPickerAsset | undefined;
export type ShareDetails = { recipient: string; subject: string; message: string; cc: boolean };
export const confirmation = "Success! We've captured your response.";
export const copyMessage = 'Thank you for submitting your entry.';
export const formTitle = (draft: Draft) => draft.title.trim() || 'Untitled form';
export const fieldLabel = (field: Field) => field.label.trim() || fieldTypes[field.type];

let sequence = 0;
export function newField(type: FieldType): Field {
  const options = 'Option 1\nOption 2';
  return {
    id: `${Date.now()}-${sequence++}`, type, label: fieldTypes[type], required: false, options,
    ...(type === 'checkbox' && { checkboxOptions: options }),
  };
}

export function choices(field: Field) {
  const text = field.type === 'checkbox' ? field.checkboxOptions ?? '' : field.options;
  return [...new Set(text.split('\n').map(option => option.trim()).filter(Boolean))];
}

export function redirect(value?: string | null) {
  try {
    const url = new URL(value ?? '');
    return ['https:', 'http:'].includes(url.protocol) ? url.href : null;
  } catch { return null; }
}

export function previewUrl(draft: Draft) {
  const origin = process.env.EXPO_PUBLIC_WEB_URL?.trim().replace(/\/+$/, '') || 'https://reactapp.luferatech.com';
  const snapshot = JSON.stringify(draft, (key, value) =>
    ['emailAdmin', 'adminEmailRecipients', 'adminEmailMessage', 'savedFromWizard'].includes(key) ? undefined : value);
  return `${origin}/form-builder#view-form=${encodeURIComponent(snapshot)}`;
}

export function errorText(error: unknown) {
  if (error instanceof ApiError) {
    if (error.status === 401) return 'Please sign in again to access your forms.';
    return Object.values(error.errors ?? {})[0]?.[0] || error.message;
  }
  return error instanceof Error ? error.message : 'Could not complete this action. Try again.';
}

async function request<T>(path: string, options: RequestInit = {}) {
  const token = await getAuthToken();
  if (!token) throw new Error('Please sign in to access your forms.');
  return apiRequest<T>(`/builder-forms${path}`, { token, ...options });
}

export const listForms = (signal: AbortSignal) => request<{ forms: BuilderForm[] }>('', { signal, cache: 'no-store' });
export const getForm = (id: number, signal?: AbortSignal) =>
  request<{ form: BuilderForm }>(`/${id}`, { signal, cache: 'no-store' });

export function saveForm(id: number | undefined, draft: Draft) {
  const destination = draft.submissionAction === 'link' ? redirect(draft.submissionRedirectUrl) : null;
  if (draft.submissionAction === 'link' && !destination) throw new Error('Enter a valid HTTP or HTTPS redirect URL in Settings.');
  return request<{ form: BuilderForm }>(id ? `/${id}` : '', {
    method: id ? 'PUT' : 'POST',
    body: JSON.stringify({ ...draft, submissionRedirectUrl: destination }),
  });
}

export const setActive = (id: number, active: boolean) =>
  request(`/${id}/active`, { method: 'PATCH', body: JSON.stringify({ active }) });

export const reviewFields = (id: number, fields: string | string[], decision: Decision) =>
  request<{ form: BuilderForm }>(`/${id}/field-review`, {
    method: 'PATCH',
    body: JSON.stringify(Array.isArray(fields) ? { bulk: true, fieldIds: fields, decision } : { fieldId: fields, decision }),
  });

export const emailForm = (draft: Draft, details: ShareDetails) =>
  request<{ message: string }>('/share-email', { method: 'POST', body: JSON.stringify({ ...draft, ...details }) });

export function answerError(field: Field, answer: Answer) {
  if (!answer || (typeof answer === 'string' && !answer.trim()) || (Array.isArray(answer) && !answer.length)) {
    return field.required ? 'This field is required.' : '';
  }
  if (typeof answer === 'string') {
    const value = answer.trim();
    if ((field.type === 'email' || field.validation === 'email') && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) return 'Enter a valid email address.';
    if (field.type === 'number') {
      if (!Number.isFinite(Number(value))) return 'Enter a number.';
      if (field.validation === 'range') {
        if (field.min && Number(value) < Number(field.min)) return `Enter at least ${field.min}.`;
        if (field.max && Number(value) > Number(field.max)) return `Enter no more than ${field.max}.`;
      }
    }
    if (field.type === 'date' || field.type === 'datetime-local') {
      const dateOnly = field.type === 'date' || field.dateOnly;
      const date = new Date(value.slice(0, 10) + 'T00:00:00Z');
      if (!Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== value.slice(0, 10) ||
        (dateOnly ? value.length !== 10 : !/^[\d-]{10}T([01]\d|2[0-3]):[0-5]\d$/.test(value))) {
        return dateOnly ? 'Use YYYY-MM-DD.' : 'Use YYYY-MM-DD HH:mm.';
      }
    }
  } else if (!Array.isArray(answer)) {
    const limit = field.validation === 'size' ? Number(field.maxFileSize) : 0;
    if (answer.size && limit > 0 && answer.size > limit * 1_000_000) return `Choose a file no larger than ${limit} MB.`;
    if (answer.size && answer.size > 20480 * 1024) return 'Choose a file no larger than 20 MiB.';
  }
  return '';
}

export function submitForm(form: BuilderForm, answers: Answer[], copyEmail?: string) {
  const body = new FormData();
  body.append('revision', form.revision);
  if (copyEmail) body.append('copyEmail', copyEmail.trim());
  // The sheet maps answers by field position, including gaps for skipped optional fields.
  form.draft.fields.forEach((field, index) => {
    const key = `answers[${index}]`;
    const answer = answers[index];
    if (!answer) return;
    if (Array.isArray(answer)) answer.forEach(item => body.append(key + '[]', item));
    else if (typeof answer === 'string') body.append(key, answer);
    else if (answer.file) body.append(key, answer.file, answer.name);
    else body.append(key, { uri: answer.uri, name: answer.name, type: answer.mimeType || 'application/octet-stream' } as unknown as Blob);
  });
  return request<{ message: string; emailWarning?: string }>(`/${form.id}/submissions`, { method: 'POST', body });
}
