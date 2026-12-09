/* global jest, test, expect, afterEach, beforeEach */
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import '@testing-library/jest-dom';
import { MemoryRouter } from 'react-router-dom';
import { AccessContext } from '../helper/AccessContext';
import { api } from '../services/api';
import FormBuilderPage from './FormBuilderPage';
import WizardPage from './WizardPage';
import { formViewChangeKey, saveForm } from './formBuilderStorage';

jest.mock('@iconify/react', () => ({ Icon: () => null }));
jest.mock('@iconify/react/dist/iconify.js', () => ({ Icon: () => null }));
jest.mock('../helper/auth', () => ({ signOut: jest.fn(), apiUrl: '', getToken: () => null }));
jest.mock('../helper/useCompanyBranding', () => () => ({ logo_url: '/uploads/company-logo.png', site_logo_url: '/uploads/site-logo.png' }));
jest.mock('../services/api', () => ({ api: jest.fn() }));

const formsKey = 'lufera:form-builder:forms:27';
const legacyKey = 'lufera:form-builder:draft:27';
const replaceTab = jest.fn();

beforeEach(() => {
  const forms = new Map();
  jest.spyOn(window, 'open').mockImplementation(() => ({ location: { replace: replaceTab }, close: jest.fn() }));
  api.mockImplementation(async (path, options) => {
    if (path.endsWith('/share-email')) return { message: 'Form email sent.' };
    const id = Number(path.split('/')[2]);
    if (path.endsWith('/field-review')) {
      const { fieldId, fieldIds, decision } = JSON.parse(options.body);
      const form = forms.get(id);
      const fields = form.draft.fields.map((field) => fieldIds?.includes(field.id) || field.id === fieldId ? { ...field, wizardReview: decision } : field);
      const updated = { ...form, draft: { ...form.draft, fields } };
      forms.set(id, updated);
      return { form: updated };
    }
    if (path.endsWith('/submissions')) return { message: 'Your response was saved to the linked sheet.' };
    if (path.endsWith('/active')) {
      forms.get(id).draft.active = JSON.parse(options.body).active;
      return { message: 'Form settings saved' };
    }
    if (options.method === 'POST' || options.method === 'PUT') {
      const form = { id: id || forms.size + 1, sheetId: 20, sheetName: 'Feedback sheet', revision: 'saved-revision', createdAt: '2026-12-07T00:00:00Z', draft: JSON.parse(options.body) };
      forms.set(form.id, form);
      return { form };
    }
    return id ? { form: forms.get(id) } : { forms: [...forms.values()] };
  });
});

afterEach(() => {
  jest.restoreAllMocks();
  replaceTab.mockClear();
  localStorage.removeItem(formsKey);
  localStorage.removeItem(legacyKey);
  localStorage.removeItem(formViewChangeKey(1));
  localStorage.removeItem(formViewChangeKey(2));
});

function openPage(path = '/form-builder', Page = FormBuilderPage) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <AccessContext.Provider value={{ id: 27, name: 'Test User', email: 'owner@example.test', modules: ['sheets'] }}>
        <Page />
      </AccessContext.Provider>
    </MemoryRouter>,
  );
}

test('lists forms saved from the Wizard tab only on the Wizard page', async () => {
  await saveForm(null, { title: 'Regular form', description: '', active: true, fields: [] });
  const builder = openPage('/form-builder?edit=new');
  fireEvent.click(screen.getByRole('button', { name: 'Wizard' }));
  fireEvent.change(screen.getByLabelText('Wizard title'), { target: { value: 'Wizard intake' } });
  fireEvent.click(screen.getByRole('button', { name: 'Add Email field' }));
  fireEvent.click(screen.getByRole('button', { name: 'Select Email field' }));
  fireEvent.change(screen.getByLabelText('Label', { exact: true }), { target: { value: 'Contact email' } });
  expect(screen.queryByRole('button', { name: 'Edit Contact email field' })).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Approve Contact email field' })).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Reject Contact email field' })).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Export PDF' })).not.toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Remove Contact email field' })).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Add Phone field' }));
  fireEvent.click(screen.getByRole('button', { name: 'Remove Phone field' }));
  expect(screen.queryByRole('button', { name: 'Select Phone field' })).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Add Checkbox field' }));
  fireEvent.click(screen.getByRole('button', { name: 'Save' }));
  expect(await screen.findByText('Form saved.')).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Wizard' })).toHaveAttribute('aria-pressed', 'true');
  builder.unmount();

  const wizard = openPage('/wizard', WizardPage);
  const saved = within(screen.getByRole('region', { name: 'Saved wizard forms' }));
  expect(await saved.findByRole('heading', { name: 'Wizard intake' })).toBeInTheDocument();
  expect(saved.queryByRole('heading', { name: 'Regular form' })).not.toBeInTheDocument();
  wizard.unmount();

  const preview = openPage('/form-builder?view=2');
  expect(await screen.findByRole('link', { name: 'Edit Contact email field' })).toHaveAttribute('href', '/form-builder?edit=2');
  expect(within(preview.container.querySelector('.application-sidebar')).getByRole('link', { name: 'Form Builder' })).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Toggle Theme' })).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Approve Contact email field' })).toBeInTheDocument();
  const progress = screen.getByRole('progressbar', { name: 'Form completion' });
  expect(progress.closest('.form-builder-preview')).toBeNull();
  expect(progress).toHaveAttribute('aria-valuenow', '0');
  const contact = screen.getByRole('textbox', { name: 'Contact email' });
  fireEvent.change(contact, { target: { value: 'contact@example.test' } });
  expect(progress).toHaveAttribute('aria-valuenow', '50');
  const print = jest.spyOn(window, 'print').mockImplementation(() => {
    const paper = document.querySelector('.wizard-form-print');
    expect(paper).toHaveTextContent('Wizard intake');
    expect(paper).toHaveTextContent('contact@example.test');
  });
  fireEvent.click(screen.getByRole('button', { name: 'Export PDF' }));
  expect(print).toHaveBeenCalledTimes(1);
  window.dispatchEvent(new Event('afterprint'));
  expect(document.querySelector('.wizard-form-print')).toBeNull();
  fireEvent.click(screen.getByRole('checkbox', { name: 'Option 1' }));
  expect(progress).toHaveAttribute('aria-valuenow', '100');
  fireEvent.click(screen.getByRole('checkbox', { name: 'Option 2' }));
  fireEvent.change(contact, { target: { value: '' } });
  expect(progress).toHaveAttribute('aria-valuenow', '50');
  fireEvent.click(screen.getByRole('button', { name: 'Reject Contact email field' }));
  expect(await screen.findByText('Field rejected.')).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Reject Contact email field' })).toHaveAttribute('aria-pressed', 'true');
  const bulkActions = screen.getByRole('group', { name: 'Wizard form actions' });
  expect(bulkActions.closest('.form-builder-preview')).toBeNull();
  const selectAll = within(bulkActions).getByRole('checkbox', { name: 'Select / Deselect All' });
  expect(selectAll).not.toBeChecked();
  expect(within(bulkActions).getByRole('button', { name: 'Bulk Approve' })).toBeDisabled();
  fireEvent.click(selectAll);
  fireEvent.click(within(bulkActions).getByRole('button', { name: 'Bulk Approve' }));
  expect(await screen.findByText('All fields approved.')).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Approve Contact email field' })).toHaveAttribute('aria-pressed', 'true');
  expect(screen.getByRole('button', { name: 'Approve Checkbox field' })).toHaveAttribute('aria-pressed', 'true');
  fireEvent.click(screen.getByRole('button', { name: 'Bulk Reject' }));
  expect(await screen.findByText('All fields rejected.')).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Reject Contact email field' })).toHaveAttribute('aria-pressed', 'true');
  expect(screen.getByRole('button', { name: 'Reject Checkbox field' })).toHaveAttribute('aria-pressed', 'true');
  expect(selectAll).toBeChecked();
  fireEvent.click(selectAll);
  expect(selectAll).not.toBeChecked();
  expect(within(bulkActions).getByRole('button', { name: 'Bulk Approve' })).toBeDisabled();
  const contactSelection = screen.getByRole('checkbox', { name: 'Select Contact email field for bulk review' });
  const checkboxSelection = screen.getByRole('checkbox', { name: 'Select Checkbox field for bulk review' });
  expect(contactSelection).not.toBeChecked();
  fireEvent.click(contactSelection);
  expect(selectAll).toBePartiallyChecked();
  fireEvent.click(within(bulkActions).getByRole('button', { name: 'Bulk Approve' }));
  expect(await screen.findByText('Selected fields approved.')).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Approve Contact email field' })).toHaveAttribute('aria-pressed', 'true');
  expect(screen.getByRole('button', { name: 'Reject Checkbox field' })).toHaveAttribute('aria-pressed', 'true');
  fireEvent.click(selectAll);
  expect(selectAll).toBeChecked();
  expect(contactSelection).toBeChecked();
  expect(checkboxSelection).toBeChecked();
  fireEvent.click(screen.getByRole('link', { name: 'Edit Contact email field' }));
  expect(await screen.findByDisplayValue('Contact email')).toBeInTheDocument();
  preview.unmount();

  openPage();
  expect(await screen.findByRole('heading', { name: 'Regular form' })).toBeInTheDocument();
  expect(screen.queryByRole('heading', { name: 'Wizard intake' })).not.toBeInTheDocument();
});

test('saves the edited form and opens the database-backed form in a standalone tab', async () => {
  const storageKey = formsKey;
  try {
    const page = openPage();
    const sidebar = within(page.container.querySelector('.application-sidebar'));
    expect(sidebar.getByRole('link', { name: 'Form Builder' })).toHaveAttribute('aria-current', 'page');
    expect(screen.getByRole('button', { name: 'Toggle Theme' })).toBeInTheDocument();
    expect(within(screen.getByRole('contentinfo')).getByRole('link', { name: 'Privacy Policy' })).toBeInTheDocument();
    expect(await screen.findByText(/No forms yet/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('link', { name: 'Create Form' }));
    expect(screen.getByLabelText('Form title')).toHaveValue('');
    expect(screen.queryByRole('region', { name: 'Sheet Details' })).not.toBeInTheDocument();
    expect(screen.getByText('Select a field to edit')).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Form title'), { target: { value: 'Customer feedback' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add Dropdown field' }));
    fireEvent.change(screen.getByLabelText('Label', { exact: true }), { target: { value: 'How was your experience?' } });
    fireEvent.change(screen.getByLabelText('Options (one per line)'), { target: { value: 'Good\nFair' } });
    fireEvent.click(screen.getByRole('radio', { name: 'Required', exact: true }));
    fireEvent.click(screen.getByRole('button', { name: 'Add Paragraph field' }));
    fireEvent.change(screen.getByLabelText('Label', { exact: true }), { target: { value: 'What could we improve?' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add Email field' }));
    fireEvent.change(screen.getByLabelText('Label', { exact: true }), { target: { value: 'Contact email' } });
    fireEvent.change(screen.getByLabelText('Placeholder', { exact: true }), { target: { value: 'you@example.com' } });
    fireEvent.click(screen.getByRole('radio', { name: 'Required', exact: true }));
    fireEvent.keyDown(screen.getByRole('button', { name: 'Edit Contact email field' }), { altKey: true, key: 'ArrowUp' });
    fireEvent.click(screen.getByRole('button', { name: 'Add Phone field' }));
    fireEvent.click(screen.getByRole('button', { name: 'Remove Phone field' }));
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(window.open).toHaveBeenCalledWith('about:blank', '_blank');
    await waitFor(() => expect(replaceTab).toHaveBeenCalledWith(expect.stringContaining('/form-builder?view=1')));
    page.unmount();

    const opened = openPage('/form-builder?view=1');
    const preview = within(await screen.findByRole('region', { name: 'Customer feedback' }));
    expect(preview.getByRole('heading', { name: 'Customer feedback' })).toBeInTheDocument();
    expect(preview.getAllByRole('textbox').map((input) => input.tagName)).toEqual(['INPUT', 'TEXTAREA']);
    expect(preview.getByLabelText('How was your experience?', { exact: false })).toBeRequired();
    expect(preview.getByPlaceholderText('you@example.com')).toBeRequired();
    expect(preview.getByRole('img', { name: 'Company logo' })).toHaveAttribute('src', '/uploads/company-logo.png');
    expect(preview.getByRole('button', { name: 'Submit' })).toBeInTheDocument();
    expect(screen.queryByRole('contentinfo')).not.toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Sheet Details' })).not.toBeInTheDocument();
    fireEvent.change(preview.getByLabelText('How was your experience?', { exact: false }), { target: { value: 'Good' } });
    fireEvent.change(preview.getByPlaceholderText('you@example.com'), { target: { value: 'contact@example.com' } });
    fireEvent.click(preview.getByRole('button', { name: 'Submit' }));
    const success = await screen.findByRole('heading', { name: 'Success!' });
    expect(screen.getByRole('img', { name: 'Company logo' })).toHaveAttribute('src', '/uploads/company-logo.png');
    expect(screen.getByRole('img', { name: 'Site logo' })).toHaveAttribute('src', '/uploads/site-logo.png');
    expect(success.nextElementSibling).toHaveTextContent("Success! We've captured your response.");
    const [, submission] = api.mock.calls.find(([path]) => path === '/builder-forms/1/submissions');
    expect(submission.body.get('answers[0]')).toBe('Good');
    expect(submission.body.get('answers[1]')).toBe('contact@example.com');
    expect(submission.body.get('revision')).toBe('saved-revision');
    expect(screen.queryByRole('button', { name: 'Submit' })).not.toBeInTheDocument();
    opened.unmount();

    const editor = openPage();
    expect(await screen.findByRole('link', { name: 'View Customer feedback' })).toHaveAttribute('target', '_blank');
    fireEvent.click(screen.getByRole('link', { name: 'Edit Customer feedback' }));
    expect(await screen.findByLabelText('Form title')).toHaveValue('Customer feedback');
    const canvas = within(screen.getByRole('region', { name: 'Form canvas' }));
    const details = within(canvas.getByRole('region', { name: 'Sheet Details' }));
    expect(details.getByText('20')).toBeInTheDocument();
    expect(details.getByText('Feedback sheet')).toBeInTheDocument();
    expect(within(screen.getByRole('region', { name: 'Form canvas' })).getAllByRole('button', { name: /^Edit / }).map((button) => button.getAttribute('aria-label'))).toEqual([
      'Edit How was your experience? field', 'Edit Contact email field', 'Edit What could we improve? field',
    ]);
    const savedTab = within(openPage('/form-builder?view=1').container);
    expect(await savedTab.findByRole('button', { name: 'Submit' })).toBeInTheDocument();
    await saveForm(null, { title: 'Another form', description: '', fields: [], active: true });
    const otherTab = within(openPage('/form-builder?view=2').container);
    expect(await otherTab.findByRole('heading', { name: 'Another form' })).toBeInTheDocument();
    const active = within(editor.container).getByRole('switch', { name: 'Active' });
    expect(active).toBeChecked();
    fireEvent.click(active);
    await waitFor(() => expect(active).not.toBeChecked());
    expect(localStorage.getItem(formViewChangeKey(1))).not.toBeNull();
    fireEvent(window, new StorageEvent('storage', { key: formViewChangeKey(1) }));
    expect(await savedTab.findByRole('heading', { name: 'Form Inactive' })).toBeInTheDocument();
    expect(savedTab.queryByRole('button', { name: 'Submit' })).not.toBeInTheDocument();
    expect(otherTab.getByRole('button', { name: 'Submit' })).toBeInTheDocument();
    fireEvent.click(active);
    await waitFor(() => expect(active).toBeChecked());
    fireEvent.focus(window);
    expect(await savedTab.findByRole('button', { name: 'Submit' })).toBeInTheDocument();
    expect(otherTab.getByRole('button', { name: 'Submit' })).toBeInTheDocument();
  } finally {
    localStorage.removeItem(storageKey);
  }
});

test('shows only the submission settings sections and keeps edits while switching tabs', () => {
  openPage('/form-builder?edit=new');
  fireEvent.click(screen.getByRole('button', { name: 'Settings' }));
  const settings = within(screen.getByRole('region', { name: 'Form settings' }));
  expect(settings.getByRole('combobox')).toHaveDisplayValue('Display this confirmation message');
  expect(settings.getByLabelText('Confirmation message')).toHaveValue("Success! We've captured your response.");
  fireEvent.change(settings.getByRole('combobox'), { target: { value: 'link' } });
  expect(settings.getByRole('textbox', { name: 'Redirect URL' })).toHaveAttribute('type', 'url');
  expect(settings.queryByLabelText('Confirmation message')).not.toBeInTheDocument();
  fireEvent.change(settings.getByRole('combobox'), { target: { value: 'reload' } });
  expect(settings.getByLabelText('Confirmation message')).toBeInTheDocument();
  expect(settings.getByRole('radio', { name: 'Bottom of the sheet' })).toBeChecked();
  expect(settings.getAllByRole('checkbox')).toHaveLength(2);
  const submitter = within(settings.getByRole('region', { name: 'Send Email of Submissions to User' }));
  const admin = within(settings.getByRole('region', { name: 'Send Email of Submissions to Admin' }));
  expect(submitter.queryByLabelText('Email Message')).not.toBeInTheDocument();
  expect(admin.queryByLabelText('Admin Email')).not.toBeInTheDocument();
  fireEvent.click(admin.getByRole('checkbox'));
  expect(admin.getByLabelText('Admin Email')).toHaveAttribute('multiple');
  expect(admin.getByLabelText('Email Message')).toHaveValue('');
  fireEvent.click(admin.getByRole('checkbox'));
  expect(admin.queryByLabelText('Email Message')).not.toBeInTheDocument();
  expect(settings.queryByLabelText('Description')).not.toBeInTheDocument();
  expect(settings.queryByLabelText('Start from a template')).not.toBeInTheDocument();
  fireEvent.click(settings.getByRole('radio', { name: 'Top of the sheet' }));
  fireEvent.click(settings.getByRole('checkbox', { name: /allow submitter/i }));
  expect(submitter.getByLabelText('Email Message')).toHaveValue('Thank you for submitting your entry.');
  fireEvent.click(screen.getByRole('button', { name: 'Form', exact: true }));
  fireEvent.click(screen.getByRole('button', { name: 'Settings' }));
  expect(screen.getByRole('radio', { name: 'Top of the sheet' })).toBeChecked();
  expect(screen.getByRole('checkbox', { name: /allow submitter/i })).toBeChecked();
});

test('creates and updates a form directly from Settings without opening a new tab', async () => {
  const editor = openPage('/form-builder?edit=new');
  fireEvent.click(screen.getByRole('button', { name: 'Settings' }));
  fireEvent.change(screen.getByLabelText('Confirmation message'), { target: { value: 'Thank you for your feedback.' } });
  fireEvent.click(screen.getByRole('radio', { name: 'Top of the sheet' }));
  fireEvent.click(screen.getByRole('checkbox', { name: /allow submitter/i }));
  const admin = within(screen.getByRole('region', { name: 'Send Email of Submissions to Admin' }));
  fireEvent.click(admin.getByRole('checkbox'));
  fireEvent.change(admin.getByLabelText('Admin Email'), { target: { value: 'first-admin@example.test, second-admin@example.test' } });
  fireEvent.change(admin.getByLabelText('Email Message'), { target: { value: 'Good Day.' } });
  fireEvent.click(screen.getByRole('button', { name: 'Save', exact: true }));
  expect(await screen.findByText('Form settings saved')).toBeInTheDocument();
  expect(screen.getByRole('region', { name: 'Form settings' })).toBeInTheDocument();
  expect(window.open).not.toHaveBeenCalled();
  expect(api).toHaveBeenCalledWith('/builder-forms', expect.objectContaining({ method: 'POST' }));
  const [, saved] = api.mock.calls.find(([path, options]) => path === '/builder-forms' && options.method === 'POST');
  expect(JSON.parse(saved.body).submissionRowPosition).toBe('top');
  expect(JSON.parse(saved.body)).toMatchObject({
    emailAdmin: true,
    adminEmailRecipients: ['first-admin@example.test', 'second-admin@example.test'],
    adminEmailMessage: 'Good Day.',
  });

  fireEvent.click(screen.getByRole('button', { name: 'Save', exact: true }));
  await waitFor(() => expect(api).toHaveBeenCalledWith('/builder-forms/1', expect.objectContaining({ method: 'PUT' })));
  await waitFor(() => expect(screen.getByRole('button', { name: 'Save', exact: true })).toBeEnabled());
  expect(window.open).not.toHaveBeenCalled();
  editor.unmount();

  openPage('/form-builder?view=1');
  const copy = await screen.findByRole('checkbox', { name: 'Send me a copy of my responses' });
  expect(screen.queryByLabelText('Email address')).not.toBeInTheDocument();
  fireEvent.click(copy);
  fireEvent.change(screen.getByLabelText('Email address'), { target: { value: 'recipient@example.test' } });
  fireEvent.click(screen.getByRole('button', { name: 'Submit' }));
  const success = await screen.findByRole('heading', { name: 'Success!' });
  expect(success.nextElementSibling).toHaveTextContent('Thank you for your feedback.');
  const [, request] = api.mock.calls.find(([path]) => path === '/builder-forms/1/submissions');
  expect(request.body.get('copyEmail')).toBe('recipient@example.test');
});

test('resets the saved form in place and shows the reload toast after a successful submission', async () => {
  await saveForm(null, {
    title: 'Demo Form', description: '', active: true, submissionAction: 'reload',
    confirmationMessage: 'Thanks! You can submit another entry now.',
    fields: [{ id: 'email', type: 'email', label: 'Email address', required: true, options: '' }],
  });
  openPage('/form-builder?view=1');
  const email = await screen.findByLabelText('Email address', { exact: false });
  fireEvent.change(email, { target: { value: 'contact@example.test' } });
  fireEvent.click(screen.getByRole('button', { name: 'Submit' }));
  const toast = await screen.findByText('Thanks! You can submit another entry now.');
  expect(toast).toHaveClass('form-builder-reload-notice');
  expect(screen.getByLabelText('Email address', { exact: false })).toHaveValue('');
  expect(screen.getByRole('heading', { name: 'Demo Form' })).toBeInTheDocument();
  expect(window.open).not.toHaveBeenCalled();
});

test('saves the redirect in Settings and navigates the same tab only after submission', async () => {
  const originalUrl = window.location.href;
  const target = new URL('#form-submitted', originalUrl).href;
  try {
    const editor = openPage('/form-builder?edit=new');
    fireEvent.click(screen.getByRole('button', { name: 'Settings' }));
    fireEvent.change(screen.getByRole('combobox'), { target: { value: 'link' } });
    fireEvent.change(screen.getByRole('textbox', { name: 'Redirect URL' }), { target: { value: target } });
    fireEvent.click(screen.getByRole('button', { name: 'Save', exact: true }));
    await screen.findByText('Form settings saved');
    editor.unmount();

    openPage('/form-builder?view=1');
    const submit = await screen.findByRole('button', { name: 'Submit' });
    expect(window.location.href).toBe(originalUrl);
    fireEvent.click(submit);
    await waitFor(() => expect(window.location.href).toBe(target));
    expect(window.open).not.toHaveBeenCalled();
  } finally {
    window.history.replaceState(null, '', originalUrl);
  }
});

test('disables sharing when the form is inactive', () => {
  const page = openPage('/form-builder?edit=new');
  const active = screen.getByRole('switch', { name: 'Active' });
  fireEvent.click(active);
  expect(screen.getByRole('status')).toHaveTextContent('Form settings saved');
  expect(screen.getByRole('status').parentElement).toBe(document.body);
  expect(screen.getByRole('button', { name: 'Share Form' })).toBeDisabled();
  fireEvent.click(active);
  expect(screen.getByRole('status')).toHaveTextContent('Form settings saved');
  fireEvent.click(active);
  const snapshot = screen.getByRole('link', { name: 'Open Form' }).getAttribute('href');
  page.unmount();

  openPage(snapshot);
  expect(screen.getByText('This form is unavailable.')).toBeInTheDocument();
});

test('shows email, link and resizable embed options in the Share Form dialog', async () => {
  openPage('/form-builder?edit=new');
  fireEvent.change(screen.getByLabelText('Form title'), { target: { value: 'Team survey' } });
  fireEvent.click(screen.getByRole('button', { name: 'Share Form' }));
  const dialog = within(screen.getByRole('dialog', { name: 'Share Form' }));
  expect(dialog.getByRole('tab', { name: 'Email' })).toHaveAttribute('aria-selected', 'true');
  expect(dialog.getByLabelText('Subject')).toHaveValue('Team survey');
  fireEvent.change(dialog.getByLabelText('To'), { target: { value: 'recipient@example.test' } });
  fireEvent.click(dialog.getByRole('checkbox', { name: 'CC me' }));
  fireEvent.click(dialog.getByRole('button', { name: 'Send' }));
  expect(await dialog.findByText('Form email sent.')).toBeInTheDocument();
  const [, emailRequest] = api.mock.calls.find(([path]) => path === '/builder-forms/share-email');
  expect(JSON.parse(emailRequest.body)).toMatchObject({ recipient: 'recipient@example.test', subject: 'Team survey', message: '', cc: true });
  fireEvent.click(dialog.getByRole('tab', { name: 'Link' }));
  expect(dialog.getByLabelText('Form Link').value).toContain('/form-builder#view-form=');
  fireEvent.click(dialog.getByRole('tab', { name: 'Embed' }));
  expect(dialog.getByLabelText('Embed HTML').value).toContain('width="900" height="600"');
  fireEvent.change(dialog.getByLabelText('Width'), { target: { value: '720' } });
  expect(dialog.getByLabelText('Embed HTML').value).toContain('width="720" height="600"');
  fireEvent.click(dialog.getByRole('button', { name: 'Copy' }));
  expect(await dialog.findByText('The text is selected. Copy it from the field.')).toHaveAttribute('role', 'status');
  fireEvent.click(dialog.getByRole('button', { name: 'Cancel' }));
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
});

test('provides the saved form link if the browser blocks the new tab', async () => {
  window.open.mockReturnValueOnce(null);
  openPage('/form-builder?edit=new');
  fireEvent.change(screen.getByLabelText('Form title'), { target: { value: 'Blocked tab fallback' } });
  fireEvent.click(screen.getByRole('button', { name: 'Save' }));
  const link = await screen.findByRole('link', { name: 'Open saved form' });
  expect(link).toHaveAttribute('href', expect.stringContaining('/form-builder?view=1'));
  expect(link).toHaveAttribute('target', '_blank');
});

test('toggles Date / Time input type and preserves date-only mode in the saved form', async () => {
  const page = openPage('/form-builder?edit=new');
  fireEvent.click(screen.getByRole('button', { name: 'Add Date / Time field' }));
  const toggle = screen.getByRole('switch', { name: 'Restrict to dates only' });
  const field = screen.getByLabelText('Date / Time', { exact: true });
  expect(toggle).not.toBeChecked();
  expect(field).toHaveAttribute('type', 'datetime-local');
  fireEvent.click(toggle);
  expect(field).toHaveAttribute('type', 'date');
  fireEvent.click(toggle);
  expect(field).toHaveAttribute('type', 'datetime-local');
  fireEvent.click(toggle);
  fireEvent.click(screen.getByRole('button', { name: 'Save' }));
  await waitFor(() => expect(replaceTab).toHaveBeenCalled());
  page.unmount();

  openPage('/form-builder?view=1');
  expect(await screen.findByLabelText('Date / Time', { exact: true })).toHaveAttribute('type', 'date');
});

test('supports multiple checkbox choices and requires at least one when configured', () => {
  const page = openPage('/form-builder?edit=new');
  fireEvent.click(screen.getByRole('button', { name: 'Add Checkbox field' }));
  const options = screen.getByLabelText('Options (one per line)');
  expect(options).toHaveValue('Option 1\nOption 2');
  fireEvent.change(options, { target: { value: 'Email\nPhone' } });
  fireEvent.click(screen.getByRole('radio', { name: 'Required', exact: true }));
  const canvas = within(screen.getByRole('region', { name: 'Form canvas' }));
  expect(canvas.getByRole('checkbox', { name: 'Phone' })).toBeDisabled();
  const snapshot = screen.getByRole('link', { name: 'Open Form' }).getAttribute('href');
  page.unmount();

  openPage(snapshot);
  const email = screen.getByRole('checkbox', { name: 'Email' });
  const phone = screen.getByRole('checkbox', { name: 'Phone' });
  expect(email.form.checkValidity()).toBe(false);
  fireEvent.click(phone);
  expect(email.form.checkValidity()).toBe(true);
  fireEvent.click(email);
  expect(email).toBeChecked();
  expect(phone).toBeChecked();
});

test('includes the legacy saved form and keeps newly created forms separate when editing', async () => {
  localStorage.setItem(legacyKey, JSON.stringify({ title: 'Original form', description: '', active: true, fields: [] }));
  openPage();
  expect(await screen.findByRole('heading', { name: 'Original form' })).toBeInTheDocument();
  fireEvent.click(screen.getByRole('link', { name: 'Create Form' }));
  fireEvent.change(screen.getByLabelText('Form title'), { target: { value: 'New form' } });
  fireEvent.click(screen.getByRole('button', { name: 'Save' }));
  await screen.findByText('Form saved.');
  fireEvent.change(await screen.findByLabelText('Form title'), { target: { value: 'Updated form' } });
  fireEvent.click(screen.getByRole('button', { name: 'Save' }));
  await waitFor(() => expect(replaceTab).toHaveBeenCalledTimes(2));
  fireEvent.click(screen.getByRole('button', { name: 'Back' }));
  expect(await screen.findByRole('link', { name: 'View Updated form' })).toHaveAttribute('href', '/form-builder?view=1');
  expect(screen.getAllByRole('article')).toHaveLength(2);
  fireEvent.click(screen.getByRole('link', { name: 'Edit Original form' }));
  fireEvent.click(screen.getByRole('button', { name: 'Save' }));
  await waitFor(() => expect(replaceTab).toHaveBeenCalledWith(expect.stringContaining('/form-builder?view=2')));
  fireEvent.click(screen.getByRole('button', { name: 'Back' }));
  expect(await screen.findByRole('link', { name: 'View Original form' })).toHaveAttribute('href', '/form-builder?view=2');
  expect(screen.getAllByRole('article')).toHaveLength(2);
});

test('excludes the two browser drafts while retaining matching database forms', async () => {
  const draft = (title) => ({ title, description: '', active: true, fields: [] });
  const createdAt = '2026-12-07T00:00:00Z';
  localStorage.setItem(formsKey, JSON.stringify([
    { id: 1, createdAt, draft: draft('') },
    { id: 2, createdAt, draft: draft('Test Form') },
    { id: 3, createdAt, draft: draft('Keep this draft') },
  ]));
  const forms = [
    { id: 1, createdAt, draft: draft('Untitled form') },
    { id: 2, createdAt, draft: draft('Test Form') },
  ];
  api.mockImplementation(async (path) => path === '/builder-forms' ? { forms } : {});

  openPage();
  expect(await screen.findByRole('link', { name: 'View Untitled form' })).toHaveAttribute('href', '/form-builder?view=1');
  expect(screen.getByRole('link', { name: 'View Test Form' })).toHaveAttribute('href', '/form-builder?view=2');
  expect(screen.getByRole('link', { name: 'View Keep this draft' })).toHaveAttribute('href', '/form-builder?view=local-3');
  expect(screen.getAllByRole('article')).toHaveLength(3);
});
