/* global jest, test, expect, afterEach */
import { render, screen, fireEvent, cleanup, within } from '@testing-library/react';
import '@testing-library/jest-dom';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import CategorySubscriptionPage from './CategorySubscriptionPage';
import CategoryManage from './CategoryManage';
import { api } from '../../services/api';
jest.mock('../../masterLayout/MasterLayout', () => function Layout({ children }) { return <main>{children}</main>; });
jest.mock('@iconify/react', () => ({ Icon: () => null }));
jest.mock('../../services/api', () => ({ api: jest.fn() }));
jest.mock('uuid', () => ({ v4: () => '00000000-0000-4000-8000-000000000007' }));
const record = { id: 7, name: 'Starter', business_name: 'Customer Business', status: 'active', status_label: 'Approved', approval_status: 'approved', expires_at: '2027-02-09T00:00:00Z', can_record_payment: true, invoice_id: 4, invoice_number: 'INV-0004' };
afterEach(() => { cleanup(); jest.resetAllMocks(); });
function show() { return render(<MemoryRouter initialEntries={['/categories/lufera/subscriptions/7']}><Routes><Route path="/categories/:filename/subscriptions/:id" element={<CategorySubscriptionPage />} /></Routes></MemoryRouter>); }

test('purchase Manage opens the category plan page', () => {
  render(<MemoryRouter><CategoryManage name="Lufera" backTo="/categories/lufera" purchases={[record]} /></MemoryRouter>);
  expect(screen.getByRole('link', { name: 'Manage Starter' })).toHaveAttribute('href', '/categories/lufera/subscriptions/7');
});

test('approved plan shows details, existing upgrade link, and enabled Renew and Wizard buttons', async () => {
  api.mockResolvedValue({ subscription: record });
  show();
  expect(await screen.findByRole('heading', { name: 'Customer Business' })).toBeInTheDocument();
  expect(screen.getByText('09-02-2027', { selector: 'dd' })).toBeInTheDocument();
  for (const label of ['Subscription Status', 'Active Plan', 'Renewal Date', 'Pricing Widget Status', 'Website Integration']) {
    expect(screen.getByLabelText(label)).toHaveValue('');
  }
  expect(screen.getByRole('button', { name: 'Record Payment' })).toBeEnabled();
  expect(screen.getByRole('link', { name: 'Upgrade' })).toHaveAttribute('href', '/subscriptions/upgrade?id=7');
  expect(screen.getByRole('button', { name: 'Renew' })).toBeEnabled();
  expect(screen.getByRole('button', { name: 'Wizard' })).toBeEnabled();
  expect(screen.getByRole('button', { name: 'Update' })).toBeEnabled();
});

test.each(['pending', 'rejected'])('hides payment, renewal and upgrade for %s plans', async (approval_status) => {
  api.mockResolvedValue({ subscription: { ...record, approval_status } });
  show();
  await screen.findByRole('heading', { name: 'Customer Business' });
  expect(screen.queryByRole('button', { name: 'Record Payment' })).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Renew' })).not.toBeInTheDocument();
  expect(screen.queryByRole('link', { name: 'Upgrade' })).not.toBeInTheDocument();
});

test('records a payment using the shared popup and existing invoice endpoint', async () => {
  api.mockImplementation((path) => path === '/payments' ? Promise.resolve({ message: 'Payment recorded.', subscription: record, payment: { amount: '10.00' } }) : Promise.resolve({ subscription: record }));
  show();
  fireEvent.click(await screen.findByRole('button', { name: 'Record Payment' }));
  const dialog = await screen.findByRole('dialog', { name: 'Record Payment' });
  expect(await within(dialog).findByDisplayValue('INV-0004')).toBeInTheDocument();
  fireEvent.change(within(dialog).getByLabelText(/Payment Method/), { target: { value: 'Bank Transfer' } });
  fireEvent.change(within(dialog).getByLabelText(/Enter Amount/), { target: { value: '10' } });
  fireEvent.change(within(dialog).getByLabelText(/Remarks/), { target: { value: 'Received' } });
  fireEvent.click(within(dialog).getByRole('button', { name: 'Save' }));
  expect(await screen.findByRole('status')).toHaveTextContent('Payment recorded.');
  expect(api).toHaveBeenCalledWith('/subscriptions/7/payment-invoice', expect.objectContaining({ method: 'POST' }));
  expect(api).toHaveBeenCalledWith('/payments', expect.objectContaining({ method: 'POST', body: expect.stringContaining('"invoice_id":4') }));
});


test('allows retry after loading details fails', async () => {
  api.mockRejectedValueOnce(new Error('Unable to load plan.')).mockResolvedValue({ subscription: record });
  show();
  expect(await screen.findByRole('alert')).toHaveTextContent('Unable to load plan.');
  fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
  expect(await screen.findByRole('heading', { name: 'Customer Business' })).toBeInTheDocument();
});


test('edits and saves all five settings, then reloads the persisted values', async () => {
  const settings = { subscription_status: 'Enabled', active_plan: 'Customer Plan', renewal_date: '2027-03-09', pricing_widget_status: 'Published', website_integration: 'https://example.test' };
  let saved = null;
  api.mockImplementation((path, options) => {
    if (options?.method === 'PUT') {
      saved = JSON.parse(options.body);
      return Promise.resolve({ message: 'Management settings updated successfully.', subscription: { ...record, management_settings: saved } });
    }
    return Promise.resolve({ subscription: { ...record, management_settings: saved } });
  });
  const view = show();
  await screen.findByRole('heading', { name: 'Customer Business' });
  for (const [label, key] of [['Subscription Status', 'subscription_status'], ['Active Plan', 'active_plan'], ['Renewal Date', 'renewal_date'], ['Pricing Widget Status', 'pricing_widget_status'], ['Website Integration', 'website_integration']]) {
    fireEvent.change(screen.getByLabelText(label), { target: { value: settings[key] } });
  }
  fireEvent.click(screen.getByRole('button', { name: 'Update' }));
  expect(await screen.findByRole('status')).toHaveTextContent('Management settings updated successfully.');
  expect(saved).toEqual(settings);
  expect(api).toHaveBeenCalledWith('/subscriptions/7/management-settings', expect.objectContaining({ method: 'PUT' }));
  view.unmount();
  show();
  expect(await screen.findByDisplayValue('Customer Plan')).toBeInTheDocument();
  expect(screen.getByLabelText('Website Integration')).toHaveValue('https://example.test');
});

test('keeps edits and displays field errors when saving fails', async () => {
  api.mockImplementation((path, options) => options?.method === 'PUT'
    ? Promise.reject(Object.assign(new Error('Check the settings.'), { errors: { website_integration: ['Value is too long.'] } }))
    : Promise.resolve({ subscription: record }));
  show();
  await screen.findByRole('heading', { name: 'Customer Business' });
  fireEvent.change(screen.getByLabelText('Website Integration'), { target: { value: 'Customer website' } });
  fireEvent.click(screen.getByRole('button', { name: 'Update' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('Check the settings.');
  expect(screen.getByLabelText('Website Integration')).toHaveValue('Customer website');
  expect(screen.getByText('Value is too long.')).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Update' })).toBeEnabled();
});
