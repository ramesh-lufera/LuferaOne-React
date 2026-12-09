/* global jest, test, expect, afterEach */
import {
  render,
  screen,
  fireEvent,
  waitFor,
  cleanup,
  within,
} from '@testing-library/react';
import '@testing-library/jest-dom';
import { MemoryRouter } from 'react-router-dom';
import InvoiceAddLayer from './InvoiceAddLayer';
import InvoiceEditLayer from './InvoiceEditLayer';
import InvoicePreviewLayer from './InvoicePreviewLayer';
import InvoiceListLayer from './InvoiceListLayer';
import { api } from '../services/api';
import downloadInvoicePdf, { createInvoicePdf } from '../helper/downloadInvoicePdf';
jest.mock('../helper/downloadInvoicePdf', () => ({ __esModule: true, default: jest.fn(), createInvoicePdf: jest.fn() }));
jest.mock('../services/api', () => ({ api: jest.fn() }));
jest.mock('@iconify/react/dist/iconify.js', () => ({ Icon: () => null }));
jest.mock('uuid', () => ({ v4: () => '00000000-0000-4000-8000-000000000001' }));
afterEach(() => {
  cleanup();
  jest.clearAllMocks();
});
const mockApi = (result) => api.mockImplementation((path, options) => path === '/currencies/active'
  ? Promise.resolve({ currency: { code: 'EUR', symbol: '€' } })
  : typeof result === 'function' ? result(path, options) : Promise.resolve(result));
const invoice = {
  id: 4,
  invoice_number: 'INV-0001-2026',
  plan_name: 'Sheets Growth',
  customer_name: 'Saved Customer',
  customer_email: '',
  customer_phone: '',
  customer_address: 'Saved address',
  issued_on: '2026-11-17',
  due_on: '',
  notes: '',
  logo_url: '/historical-logo',
  company_logo_url: '/company-logo',
  invoice_settings_logo_url: '/settings-logo',
  items: [
    {
      description: 'Service',
      quantity: 2,
      unit: 'PC',
      unit_price: '19.99',
      line_total_cents: 3998,
    },
  ],
  total_cents: 3998,
};

test('creates through the billing page and reuses the request key on a failed save retry', async () => {
  let attempts = 0;
  mockApi(async (path, options) => {
    if (!options?.method)
      return { next_invoice_number: 'INV-0001-2026', logo_url: null };
    attempts += 1;
    if (attempts === 1) throw new Error('Connection interrupted.');
    return { invoice: { ...invoice, invoice_number: 'INV-0002-2026' } };
  });
  render(
    <MemoryRouter>
      <InvoiceAddLayer />
    </MemoryRouter>,
  );
  await screen.findByLabelText(/Customer Name/);
  fireEvent.change(screen.getByLabelText(/Customer Name/), {
    target: { value: 'New Customer' },
  });
  fireEvent.change(screen.getByLabelText('Item 1'), {
    target: { value: 'Service' },
  });
  fireEvent.change(screen.getByLabelText('Unit Price 1'), {
    target: { value: '19.99' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Save Invoice' }));
  expect(await screen.findByRole('alert')).toHaveTextContent(
    'Connection interrupted.',
  );
  fireEvent.click(screen.getByRole('button', { name: 'Save Invoice' }));
  expect(
    await screen.findByText('Invoice INV-0002-2026 created successfully.'),
  ).toBeInTheDocument();
  const saves = api.mock.calls.filter(([, options]) => options?.method);
  expect(JSON.parse(saves[0][1].body).request_id).toBe(
    JSON.parse(saves[1][1].body).request_id,
  );
  expect(JSON.parse(saves[1][1].body)).not.toHaveProperty('invoice_number');
  expect(screen.getByRole('link', { name: 'View Invoice' })).toHaveAttribute(
    'href',
    '/invoice-preview?id=4',
  );
});

test('edits saved invoice content while keeping its original number and historical logo', async () => {
  mockApi(async (path, options) =>
    options?.method ? { invoice } : { invoice },
  );
  render(
    <MemoryRouter initialEntries={['/invoice-edit?id=4']}>
      <InvoiceEditLayer />
    </MemoryRouter>,
  );
  expect(await screen.findByDisplayValue('Saved Customer')).toBeInTheDocument();
  expect(screen.getByText('INV-0001-2026')).toBeInTheDocument();
  expect(screen.getByAltText('Invoice logo')).toHaveAttribute(
    'src',
    '/historical-logo',
  );
  fireEvent.change(screen.getByLabelText('Unit Price 1'), {
    target: { value: '29.99' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Update Invoice' }));
  await screen.findByText('Invoice INV-0001-2026 updated successfully.');
  const [path, options] = api.mock.calls.find(([, options]) => options?.method);
  expect(path).toBe('/invoices/4');
  expect(options.method).toBe('PUT');
  expect(JSON.parse(options.body)).not.toHaveProperty('invoice_number');
  expect(JSON.parse(options.body)).not.toHaveProperty('request_id');
  expect(JSON.parse(options.body).items[0].unit_price).toBe('29.99');
});

test('list and preview display the persisted invoice number with working record links', async () => {
  mockApi({
    data: [invoice],
    from: 1,
    to: 1,
    total: 1,
    last_page: 1,
  });
  const list = render(
    <MemoryRouter>
      <InvoiceListLayer />
    </MemoryRouter>,
  );
  expect(await screen.findByText('INV-0001-2026')).toBeInTheDocument();
  expect(
    screen.getByRole('link', { name: 'View INV-0001-2026' }),
  ).toHaveAttribute('href', '/invoice-preview?id=4');
  expect(
    screen.getByRole('link', { name: 'Edit INV-0001-2026' }),
  ).toHaveAttribute('href', '/invoice-edit?id=4');
  expect(screen.getByRole('columnheader', { name: 'Plan' })).toBeInTheDocument();
  expect(screen.getByText('Sheets Growth')).toBeInTheDocument();
  expect(await screen.findByText('€39.98')).toBeInTheDocument();
  list.unmount();
  mockApi({ invoice });
  render(
    <MemoryRouter initialEntries={['/invoice-preview?id=4']}>
      <InvoicePreviewLayer />
    </MemoryRouter>,
  );
  expect(await screen.findByText('INV-0001-2026')).toBeInTheDocument();
  expect(screen.getByText('Saved Customer')).toBeInTheDocument();
  expect(screen.getByText('Balance Due')).toBeInTheDocument();
  expect(screen.getAllByText('€39.98').length).toBeGreaterThan(0);
  expect(screen.getByText('Thirty Nine and Ninety Eight Paise Only')).toBeInTheDocument();
  expect(screen.getByAltText('Company logo')).toHaveAttribute(
    'src',
    '/company-logo',
  );
  expect(screen.getByAltText('Invoice settings logo')).toHaveAttribute('src', '/settings-logo');
  await waitFor(() =>
    expect(api).toHaveBeenCalledWith('/invoices/4', expect.any(Object)),
  );
});


test.each([[3998, 0, 'Proforma Invoice'], [1000, 2998, 'Proforma Invoice'], [0, 3998, 'Tax Invoice']])('invoice heading follows remaining balance %s', async (balance, paid, title) => {
  mockApi({ invoice: { ...invoice, balance_cents: balance, paid_cents: paid } });
  render(<MemoryRouter initialEntries={['/invoice-preview?id=4']}><InvoicePreviewLayer /></MemoryRouter>);
  expect(await screen.findByText(title)).toBeInTheDocument();
  expect(screen.queryByText(title === 'Tax Invoice' ? 'Proforma Invoice' : 'Tax Invoice')).not.toBeInTheDocument();
});

test('downloads only the invoice paper and prevents duplicate downloads while saving', async () => {
  let finishDownload;
  downloadInvoicePdf.mockImplementationOnce(() => new Promise((resolve) => { finishDownload = resolve; }));
  mockApi({ invoice });
  render(<MemoryRouter initialEntries={['/invoice-preview?id=4']}><InvoicePreviewLayer /></MemoryRouter>);
  fireEvent.click(await screen.findByRole('button', { name: 'Download PDF' }));
  expect(downloadInvoicePdf).toHaveBeenCalledWith(screen.getByRole('article', { name: 'Invoice INV-0001-2026' }), 'INV-0001-2026');
  expect(screen.getByRole('button', { name: 'Downloading...' })).toBeDisabled();
  finishDownload();
  await waitFor(() => expect(screen.getByRole('button', { name: 'Download PDF' })).toBeEnabled());
});

test('shows a recoverable error when PDF download fails', async () => {
  downloadInvoicePdf.mockRejectedValueOnce(new Error('PDF export failed'));
  downloadInvoicePdf.mockResolvedValueOnce();
  mockApi({ invoice });
  render(<MemoryRouter initialEntries={['/invoice-preview?id=4']}><InvoicePreviewLayer /></MemoryRouter>);
  fireEvent.click(await screen.findByRole('button', { name: 'Download PDF' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('Unable to download the invoice PDF. Please try again.');
  fireEvent.click(screen.getByRole('button', { name: 'Download PDF' }));
  await waitFor(() => expect(screen.getByRole('button', { name: 'Download PDF' })).toBeEnabled());
  expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  expect(downloadInvoicePdf).toHaveBeenCalledTimes(2);
});


test('sends the preview PDF and prevents repeat clicks while sending', async () => {
  let finishSend;
  const pdf = new Blob(['%PDF-1.4'], { type: 'application/pdf' });
  createInvoicePdf.mockResolvedValueOnce(pdf);
  mockApi((path, options) => options?.method
    ? new Promise((resolve) => { finishSend = resolve; })
    : Promise.resolve({ invoice: { ...invoice, customer_email: 'customer@example.test', recipient_email: 'updated@example.test' } }));
  render(<MemoryRouter initialEntries={['/invoice-preview?id=4']}><InvoicePreviewLayer /></MemoryRouter>);
  fireEvent.click(await screen.findByRole('button', { name: 'Send Invoice' }));
  const dialog = await screen.findByRole('dialog', { name: 'Send Invoice' });
  expect(within(dialog).getByLabelText(/Enter the Email ID/)).toHaveValue('');
  fireEvent.change(within(dialog).getByLabelText(/Enter the Email ID/), { target: { value: 'other@example.test' } });
  fireEvent.click(within(dialog).getByRole('button', { name: 'Send' }));
  expect(within(dialog).getByRole('button', { name: 'Sending...' })).toBeDisabled();
  await waitFor(() => expect(api).toHaveBeenCalledWith('/invoices/4/send', expect.objectContaining({ method: 'POST' })));
  expect(createInvoicePdf).toHaveBeenCalledWith(screen.getByRole('article'), invoice.invoice_number);
  const body = api.mock.calls.find(([path]) => path.endsWith('/send'))[1].body;
  expect(body.get('pdf').size).toBe(pdf.size);
  expect(body.get('pdf').type).toBe('application/pdf');
  expect(body.get('customer_email')).toBe('other@example.test');
  finishSend({ message: 'Invoice emailed successfully.' });
  expect(await screen.findByRole('status')).toHaveTextContent('Invoice emailed successfully.');
  expect(screen.getByRole('button', { name: 'Send Invoice' })).toBeEnabled();
});

test('opens an empty recipient field without a saved customer email', async () => {
  mockApi({ invoice });
  render(<MemoryRouter initialEntries={['/invoice-preview?id=4']}><InvoicePreviewLayer /></MemoryRouter>);
  fireEvent.click(await screen.findByRole('button', { name: 'Send Invoice' }));
  const dialog = await screen.findByRole('dialog', { name: 'Send Invoice' });
  expect(within(dialog).getByLabelText(/Enter the Email ID/)).toHaveValue('');
  expect(api.mock.calls.some(([, options]) => options?.method === 'POST')).toBe(false);
});

test.each(['pdf', 'mail'])('shows a recoverable send error after %s failure', async (stage) => {
  createInvoicePdf.mockImplementationOnce(() => stage === 'pdf'
    ? Promise.reject(new Error('PDF failed.'))
    : Promise.resolve(new Blob(['%PDF-1.4'], { type: 'application/pdf' })));
  mockApi(async (path, options) => {
    if (options?.method) throw new Error('Mail failed.');
    return { invoice: { ...invoice, customer_email: 'customer@example.test' } };
  });
  render(<MemoryRouter initialEntries={['/invoice-preview?id=4']}><InvoicePreviewLayer /></MemoryRouter>);
  fireEvent.click(await screen.findByRole('button', { name: 'Send Invoice' }));
  const dialog = await screen.findByRole('dialog', { name: 'Send Invoice' });
  fireEvent.change(within(dialog).getByLabelText(/Enter the Email ID/), { target: { value: 'recipient@example.test' } });
  fireEvent.click(within(dialog).getByRole('button', { name: 'Send' }));
  expect(await screen.findByRole('alert')).toHaveTextContent(stage === 'pdf' ? 'PDF failed.' : 'Mail failed.');
  expect(within(dialog).getByRole('button', { name: 'Send' })).toBeEnabled();
  expect(screen.queryByRole('status')).not.toBeInTheDocument();
  if (stage === 'pdf') expect(api.mock.calls.filter(([, options]) => options?.method)).toHaveLength(0);
});

test.each([
  { balance_cents: 0, paid_cents: 3998 },
  { paid_cents: 3998 },
  { total_cents: 0, paid_cents: 0, balance_cents: 0 },
])('Record Payment shows a completed-payment alert for an invoice with no balance due', async (amounts) => {
  mockApi({ invoice: { ...invoice, ...amounts, can_record_payment: true } });
  render(<MemoryRouter initialEntries={['/invoice-preview?id=4']}><InvoicePreviewLayer /></MemoryRouter>);
  fireEvent.click(await screen.findByRole('button', { name: 'Record Payment' }));
  const dialog = await screen.findByRole('dialog', { name: 'Record Payment' });
  expect(within(dialog).getByRole('alert')).toHaveTextContent('Full payment completed for this invoice. No balance is due.');
  expect(within(dialog).getByRole('button', { name: 'Save' })).toBeDisabled();
  expect(within(dialog).getByLabelText(/Enter Amount/)).toBeDisabled();
  expect(api.mock.calls.some(([, options]) => options?.method === 'POST')).toBe(false);
});

test('Record Payment opens the payment form when the invoice still has a balance due', async () => {
  mockApi({ invoice: { ...invoice, balance_cents: 2998, paid_cents: 1000, can_record_payment: true } });
  render(<MemoryRouter initialEntries={['/invoice-preview?id=4']}><InvoicePreviewLayer /></MemoryRouter>);
  fireEvent.click(await screen.findByRole('button', { name: 'Record Payment' }));
  expect(await screen.findByRole('dialog', { name: 'Record Payment' })).toBeInTheDocument();
  expect(screen.queryByText(/Full payment completed/)).not.toBeInTheDocument();
});


test('active currency formats every invoice amount and retries failures before export', async () => {
  api.mockImplementation((path) => path === '/currencies/active'
    ? Promise.reject(new Error('Currency unavailable'))
    : Promise.resolve({ invoice: { ...invoice, customer_email: 'customer@example.test', paid_cents: 1000, balance_cents: 2998,
      items: [{ ...invoice.items[0], rate_cents: 1800, tax_cents: 398 }] } }));
  const { container } = render(<MemoryRouter initialEntries={['/invoice-preview?id=4']}><InvoicePreviewLayer /></MemoryRouter>);
  expect(await screen.findByRole('alert')).toHaveTextContent('Unable to load the active currency');
  expect(screen.getByRole('button', { name: 'Download PDF' })).toBeDisabled();
  expect(screen.getByRole('button', { name: 'Send Invoice' })).toBeDisabled();
  expect(screen.getByRole('button', { name: 'Print' })).toBeDisabled();
  expect(container).not.toHaveTextContent('₹');
  api.mockImplementation((path) => path === '/currencies/active' ? Promise.resolve({ currency: { code: 'EUR', symbol: '€' } }) : Promise.resolve({ invoice }));
  fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
  expect(await screen.findByText('€18.00')).toBeInTheDocument();
  for (const amount of ['€3.98', '€39.98', '€10.00', '€29.98']) expect(screen.getAllByText(amount).length).toBeGreaterThan(0);
  expect(screen.getByRole('button', { name: 'Download PDF' })).toBeEnabled();
  expect(container).not.toHaveTextContent('₹');
});
