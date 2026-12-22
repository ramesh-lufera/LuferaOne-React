/* global jest, test, expect, afterEach */
/* eslint-disable react/prop-types */
import { render, screen, fireEvent, cleanup, within, waitFor } from '@testing-library/react';
import '@testing-library/jest-dom';
import { MemoryRouter, Routes, Route, useLocation } from 'react-router-dom';
import SubscriptionsPage from './SubscriptionsPage';
import { api } from '../services/api';

jest.mock('../masterLayout/MasterLayout', () => function Layout({ children }) { return <main>{children}</main>; });
jest.mock('@iconify/react/dist/iconify.js', () => ({ Icon: () => null }));
jest.mock('../services/api', () => ({ api: jest.fn() }));
afterEach(() => { cleanup(); jest.clearAllMocks(); });
const mockApi = (result) => api.mockImplementation((path, options) => path === '/currencies/active'
  ? Promise.resolve({ currency: { code: 'EUR', symbol: '€' } })
  : typeof result === 'function' ? result(path, options) : Promise.resolve(result));
const pending = { id: 1, name: 'Hosting', business_name: 'Example Business', checkout_reference: 'CHK-000001', status: 'pending', stored_status: 'pending', can_resume: true, can_manage: true, auto_renewal: false, total: '100.00', duration_value: 1, duration_unit: 'month' };
const details = { ...pending, components: [{ name: 'Hosting', total: '100.00', is_addon: false }], billing: { name: 'Customer', email: 'customer@example.com' }, payment_method: 'Bank Transfer', payment_status: 'unpaid' };
const page = (data = []) => ({ data, total: data.length, last_page: 1, from: data.length ? 1 : null, to: data.length || null });
const show = () => render(<MemoryRouter initialEntries={['/subscriptions']}><SubscriptionsPage /></MemoryRouter>);

function CartDestination() {
  const location = useLocation();
  return <p>{location.pathname}{location.search}</p>;
}

test('renders three tables, saved pending plans and a working continue link', async () => {
  mockApi((path) => Promise.resolve(page(path.includes('status=pending') ? [pending] : [])));
  show();
  expect(await screen.findByText('Example Business')).toBeInTheDocument();
  expect(screen.getByRole('link', { name: 'Continue to Cart' })).toHaveAttribute('href', '/cart?subscription=1');
  expect(screen.getByRole('region', { name: 'Active Plans' })).toHaveTextContent('No data available in table');
  expect(screen.getByRole('region', { name: 'Inactive Plans' })).toHaveTextContent('No data available in table');
});

test('tables search and paginate independently and can retry failures', async () => {
  let failActive = true;
  mockApi((path) => {
    if (path.includes('status=active') && failActive) return Promise.reject(new Error('Active plans unavailable'));
    return Promise.resolve(path.includes('status=pending') ? { ...page([pending]), last_page: 2, total: 11 } : page());
  });
  show();
  const pendingRegion = screen.getByRole('region', { name: 'Pending Plans' });
  await screen.findByText('Example Business');
  fireEvent.change(screen.getByLabelText('Search pending plans'), { target: { value: 'Example' } });
  await waitFor(() => expect(api).toHaveBeenCalledWith(expect.stringContaining('status=pending&search=Example'), expect.any(Object)));
  await waitFor(() => expect(within(pendingRegion).getByRole('button', { name: 'Next page' })).toBeEnabled());
  fireEvent.click(within(pendingRegion).getByRole('button', { name: 'Next page' }));
  await waitFor(() => expect(api).toHaveBeenCalledWith(expect.stringContaining('page=2'), expect.any(Object)));
  expect(screen.getByLabelText('Search active plans')).toHaveValue('');
  failActive = false;
  fireEvent.click(within(screen.getByRole('region', { name: 'Active Plans' })).getByRole('button', { name: 'Try again' }));
  await waitFor(() => expect(screen.queryByText('Active plans unavailable')).not.toBeInTheDocument());
});

test('admin confirms activation and sees the saved active plan details', async () => {
  let activated = false;
  mockApi((path, options) => {
    if (options?.method === 'PATCH') { activated = true; return Promise.resolve({ subscription: { ...details, status: 'active', stored_status: 'active', can_resume: false, expires_at: '2026-12-30T10:00:00+00:00' } }); }
    if (path === '/subscriptions/1') return Promise.resolve({ subscription: details });
    return Promise.resolve(page(path.includes(activated ? 'status=active' : 'status=pending') ? [{ ...pending, status: activated ? 'active' : 'pending' }] : []));
  });
  show();
  fireEvent.click(await screen.findByRole('button', { name: 'View Hosting (CHK-000001)' }));
  const dialog = await screen.findByRole('dialog', { name: 'Subscription details' });
  fireEvent.click(await within(dialog).findByRole('button', { name: 'Activate plan' }));
  expect(within(dialog).getByText(/will not mark the checkout as paid/)).toBeInTheDocument();
  fireEvent.click(within(dialog).getByRole('button', { name: 'Confirm' }));
  expect(await within(dialog).findByRole('button', { name: 'Deactivate plan' })).toBeInTheDocument();
  expect(api).toHaveBeenCalledWith('/subscriptions/1', expect.objectContaining({ method: 'PATCH', body: JSON.stringify({ action: 'activate' }) }));
});

test('customer detail view hides admin activation controls', async () => {
  mockApi((path) => Promise.resolve(path === '/subscriptions/1' ? { subscription: { ...details, can_manage: false } } : page(path.includes('status=pending') ? [{ ...pending, can_manage: false }] : [])));
  show();
  fireEvent.click(await screen.findByRole('button', { name: 'View Hosting (CHK-000001)' }));
  const dialog = await screen.findByRole('dialog', { name: 'Subscription details' });
  await within(dialog).findByText(/customer@example.com/);
  expect(within(dialog).queryByRole('button', { name: 'Activate plan' })).not.toBeInTheDocument();
  expect(within(dialog).getByRole('button', { name: 'Cancel plan' })).toBeInTheDocument();
});

test('syncs unsaved cart plans before loading subscription lists', async () => {
  localStorage.setItem('lufera-shopping-cart', JSON.stringify([{ kind: 'packages', filename: 'hosting', selected: 0 }]));
  mockApi((path) => Promise.resolve(path === '/checkout/draft' ? {} : page(path.includes('status=pending') ? [pending] : [])));
  show();
  await screen.findByText('Example Business');
  const requests = api.mock.calls.filter(([path]) => path !== '/currencies/active');
  expect(requests[0][0]).toBe('/checkout/draft');
  expect(JSON.parse(requests[0][1].body)).toEqual({ items: [{ kind: 'packages', filename: 'hosting', selected: 0, addonIds: [] }] });
  localStorage.clear();
});

test('unsaved cart drafts cannot be activated by an admin from the details dialog', async () => {
  mockApi((path) => Promise.resolve(path === '/subscriptions/1' ? { subscription: { ...details, payment_status: 'not_submitted' } } : page(path.includes('status=pending') ? [pending] : [])));
  show();
  fireEvent.click(await screen.findByRole('button', { name: 'View Hosting (CHK-000001)' }));
  const dialog = await screen.findByRole('dialog', { name: 'Subscription details' });
  await within(dialog).findByText('not_submitted');
  expect(within(dialog).queryByRole('button', { name: 'Activate plan' })).not.toBeInTheDocument();
});

test('pending actions open a popover and contact support submits the selected plan', async () => {
  mockApi((path) => Promise.resolve(path.endsWith('/support') ? { message: 'Your support request has been saved.', reference: 'SUP-000001' } : page(path.includes('status=pending') ? [pending] : [])));
  show();
  fireEvent.click(await screen.findByRole('button', { name: 'Actions for Hosting (CHK-000001)' }));
  fireEvent.click(await screen.findByRole('menuitem', { name: 'Contact support' }));
  const dialog = await screen.findByRole('dialog', { name: 'Contact Support' });
  expect(within(dialog).getByLabelText('Name')).toHaveAttribute('readonly');
  expect(within(dialog).getByLabelText('Email')).toHaveAttribute('readonly');
  fireEvent.change(within(dialog).getByLabelText(/Subject/), { target: { value: 'Checkout issue' } });
  fireEvent.change(within(dialog).getByLabelText(/Message/), { target: { value: 'Please help with this plan.' } });
  fireEvent.click(within(dialog).getByRole('button', { name: 'Send' }));
  expect(await within(dialog).findByRole('status')).toHaveTextContent('SUP-000001');
  expect(api).toHaveBeenCalledWith('/subscriptions/1/support', expect.objectContaining({ method: 'POST', body: JSON.stringify({ subject: 'Checkout issue', message: 'Please help with this plan.' }) }));
});

test('pending cancel order requires confirmation and refreshes plans', async () => {
  mockApi((path, options) => Promise.resolve(options?.method === 'PATCH' ? { subscription: { ...pending, status: 'inactive', stored_status: 'cancelled' } } : page(path.includes('status=pending') ? [pending] : [])));
  show();
  fireEvent.click(await screen.findByRole('button', { name: 'Actions for Hosting (CHK-000001)' }));
  fireEvent.click(await screen.findByRole('menuitem', { name: 'Cancel order' }));
  const dialog = await screen.findByRole('dialog', { name: 'Cancel order' });
  expect(api.mock.calls.some(([, options]) => options?.method === 'PATCH')).toBe(false);
  fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel order' }));
  await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Cancel order' })).not.toBeInTheDocument());
  expect(api).toHaveBeenCalledWith('/subscriptions/1', expect.objectContaining({ method: 'PATCH', body: JSON.stringify({ action: 'cancel' }) }));
});


test('pending action menu focuses without scrolling and returns focus on Escape', async () => {
  mockApi((path) => Promise.resolve(page(path.includes('status=pending') ? [pending] : [])));
  const focus = jest.spyOn(HTMLElement.prototype, 'focus');
  try {
    show();
    const trigger = await screen.findByRole('button', { name: 'Actions for Hosting (CHK-000001)' });
    fireEvent.click(trigger);
    const cancel = await screen.findByRole('menuitem', { name: 'Cancel order' });
    expect(cancel).not.toHaveAttribute('autofocus');
    expect(focus).toHaveBeenCalledWith({ preventScroll: true });
    expect(cancel).toHaveFocus();
    fireEvent.keyDown(cancel, { key: 'Escape' });
    expect(trigger).toHaveFocus();
    expect(focus).toHaveBeenLastCalledWith({ preventScroll: true });
  } finally { focus.mockRestore(); }
});

test('active plan summary opens and dismisses the renewal preview', async () => {
  const active = {
    ...details, status: 'active', stored_status: 'active', expires_at: '2026-12-30T10:00:00+00:00',
    can_resume: false, currency: 'INR', total: '125.00', preview_price: '120.00',
    renewal_durations: [
      { value: 1, unit: 'year', price: '1000.00', preview_price: null, total: '1180.00', expires_at: '2027-12-30' },
      { value: 1, unit: 'month', price: '100.00', preview_price: '120.00', total: '125.00', expires_at: '2027-01-30' },
      { value: 2, unit: 'year', price: '2000.00', preview_price: '2400.00', total: '2360.00', expires_at: '2028-12-30' },
    ],
    components: [
      { ...details.components[0], subtotal: '100.00', discount: '0.00' },
      { name: 'Priority Support', total: '25.00', is_addon: true },
    ],
  };
  mockApi((path) => Promise.resolve(path === '/subscriptions/1' ? { subscription: active } : page(path.includes('status=active') ? [active] : [])));
  render(<MemoryRouter initialEntries={['/subscriptions']}><Routes>
    <Route path="/subscriptions" element={<SubscriptionsPage />} />
    <Route path="/cart" element={<CartDestination />} />
  </Routes></MemoryRouter>);
  fireEvent.click(await screen.findByRole('button', { name: 'Details for Hosting (CHK-000001)' }));
  const dialog = await screen.findByRole('dialog', { name: 'Subscription details' });
  await within(dialog).findByRole('heading', { name: 'Payment Received' });
  expect(dialog.querySelector('.subscription-active-dialog')).toBeInTheDocument();
  expect(within(dialog).getByText('2026-12-30')).toBeInTheDocument();
  expect(within(dialog).getByText('1 Month')).toBeInTheDocument();
  expect(within(dialog).getByRole('heading', { name: 'ADD-ONS' })).toBeInTheDocument();
  expect(within(dialog).getByText('Priority Support')).toBeInTheDocument();
  expect(within(dialog).getByText('No payments found.')).toBeInTheDocument();
  expect(within(dialog).getByRole('heading', { name: 'Order Approvals Management' })).toBeInTheDocument();
  expect(within(dialog).getByRole('button', { name: 'Upgrade', exact: true })).toBeEnabled();
  expect(within(dialog).getByRole('button', { name: 'View More' })).toBeEnabled();
  fireEvent.click(within(dialog).getByRole('button', { name: 'Renew', exact: true }));
  const renewal = await screen.findByRole('dialog', { name: 'Renew your Business WordPress' });
  const renewalPeriod = within(renewal).getByRole('button', { name: 'Renewal period' });
  expect(renewalPeriod).toHaveTextContent('1 Month');
  expect(within(renewal).getByText('2027-01-30')).toBeInTheDocument();
  expect(within(renewal).getByText('₹120.00 /1 Month')).toBeInTheDocument();
  expect(within(renewal).getByText('₹100.00 /1 Month')).toBeInTheDocument();
  expect(within(renewal).getAllByText('₹125.00')).toHaveLength(2);
  fireEvent.click(renewalPeriod);
  expect(within(renewal).getByRole('button', { name: '1 Year' })).toBeVisible();
  expect(within(renewal).getByRole('button', { name: '1 Month' })).toBeVisible();
  fireEvent.click(within(renewal).getByRole('button', { name: '2 Years' }));
  expect(renewalPeriod).toHaveTextContent('2 Years');
  expect(within(renewal).getByText('2028-12-30')).toBeInTheDocument();
  expect(within(renewal).getByText('Daily Backup')).toBeInTheDocument();
  expect(within(renewal).getByText('Free')).toBeInTheDocument();
  expect(within(renewal).getByText('₹2,400.00 /2 Years')).toBeInTheDocument();
  expect(within(renewal).getByText('save 7%')).toBeInTheDocument();
  expect(within(renewal).getByText('₹2,000.00 /2 Years')).toBeInTheDocument();
  expect(within(renewal).getAllByText('₹2,360.00')).toHaveLength(2);
  const paymentMethod = within(renewal).getByRole('button', { name: 'Payment method' });
  expect(paymentMethod).toHaveTextContent('Visa ending 1234');
  fireEvent.click(paymentMethod);
  expect(within(renewal).getByRole('button', { name: 'Visa ending 1234' })).toBeVisible();
  expect(within(renewal).getByRole('button', { name: 'Choose a different payment method' })).toBeVisible();
  fireEvent.click(within(renewal).getByRole('button', { name: 'MasterCard ending 5678' }));
  expect(paymentMethod).toHaveTextContent('MasterCard ending 5678');
  expect(paymentMethod).toHaveAttribute('aria-expanded', 'false');
  expect(within(renewal).getByRole('button', { name: 'Complete Payment' })).toBeInTheDocument();
  fireEvent.click(within(renewal).getByRole('button', { name: 'Cancel' }));
  await waitFor(() => expect(renewal).not.toBeInTheDocument());
  expect(screen.getByRole('dialog', { name: 'Subscription details' })).toBe(dialog);
  fireEvent.click(within(dialog).getByRole('button', { name: 'Renew', exact: true }));
  const reopened = await screen.findByRole('dialog', { name: 'Renew your Business WordPress' });
  fireEvent.click(within(reopened).getByRole('button', { name: 'Renewal period' }));
  fireEvent.click(within(reopened).getByRole('button', { name: '2 Years' }));
  fireEvent.click(within(reopened).getByRole('button', { name: 'Complete Payment' }));
  expect(await screen.findByText('/cart?renewal=1&value=2&unit=year')).toBeInTheDocument();
});

test('record payment loads the real invoice and saves a receipt in the payment list', async () => {
  const active = { ...details, status: 'active', stored_status: 'active', invoice_id: null, invoice_number: null, can_resume: false, can_record_payment: true, can_manage: false };
  mockApi((path) => {
    if (path === '/subscriptions/1/payment-invoice') return Promise.resolve({ subscription: { ...active, invoice_id: 9, invoice_number: 'INV-009' } });
    if (path === '/payments') return Promise.resolve({ message: 'Payment recorded successfully.', payment: { id: 7, invoice_id: 9, amount: '25.00', date: '2026-12-02T10:00:00+00:00' } });
    return Promise.resolve(path === '/subscriptions/1' ? { subscription: active } : page(path.includes('status=active') ? [active] : []));
  });
  show();
  fireEvent.click(await screen.findByRole('button', { name: 'Details for Hosting (CHK-000001)' }));
  const detailPanel = await screen.findByRole('dialog', { name: 'Subscription details' });
  fireEvent.click(await within(detailPanel).findByRole('button', { name: 'Record Payment' }));
  const paymentDialog = await screen.findByRole('dialog', { name: 'Record Payment' });
  await within(paymentDialog).findByDisplayValue('INV-009');
  await waitFor(() => expect(within(paymentDialog).getByRole('button', { name: 'Save' })).toBeEnabled());
  expect(within(paymentDialog).getByLabelText(/Payment Method/)).toBeEnabled();
  fireEvent.change(within(paymentDialog).getByLabelText(/Payment Method/), { target: { value: 'Bank Transfer' } });
  expect(within(paymentDialog).getByLabelText(/Payment Method/)).toHaveValue('Bank Transfer');
  fireEvent.change(within(paymentDialog).getByLabelText(/Enter Amount/), { target: { value: '25' } });
  fireEvent.change(within(paymentDialog).getByLabelText(/Remarks/), { target: { value: 'Received transfer' } });
  expect(within(paymentDialog).getByRole('button', { name: 'Save' })).toBeEnabled();
  expect(within(paymentDialog).getByRole('button', { name: 'Save' }).closest('form').checkValidity()).toBe(true);
  fireEvent.click(within(paymentDialog).getByRole('button', { name: 'Save' }));
  await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Record Payment' })).not.toBeInTheDocument());
  const payload = JSON.parse(api.mock.calls.find(([path]) => path === '/payments')[1].body);
  expect(payload).toMatchObject({ invoice_id: 9, amount: '25', payment_method: 'Bank Transfer', remarks: 'Received transfer' });
  expect(payload.request_id).toBeTruthy();
  expect(within(detailPanel).getByText('€25.00')).toBeInTheDocument();
  expect(within(detailPanel).getByRole('status')).toHaveTextContent('Payment recorded successfully.');
});


test('invoice action creates the linked invoice when needed and opens its preview page', async () => {
  const active = { ...details, status: 'active', stored_status: 'active', can_resume: false, invoice_id: null };
  mockApi((path) => {
    if (path === '/subscriptions/1/payment-invoice') return Promise.resolve({ subscription: { ...active, invoice_id: 9 } });
    return Promise.resolve(path === '/subscriptions/1' ? { subscription: active } : page(path.includes('status=active') ? [active] : []));
  });
  render(<MemoryRouter initialEntries={['/subscriptions']}><Routes><Route path="/subscriptions" element={<SubscriptionsPage />} /><Route path="/invoice-preview" element={<h1>Invoice preview destination</h1>} /></Routes></MemoryRouter>);
  fireEvent.click(await screen.findByRole('button', { name: 'Details for Hosting (CHK-000001)' }));
  const dialog = await screen.findByRole('dialog', { name: 'Subscription details' });
  fireEvent.click(await within(dialog).findByRole('button', { name: 'Invoice' }));
  expect(await screen.findByRole('heading', { name: 'Invoice preview destination' })).toBeInTheDocument();
  expect(api).toHaveBeenCalledWith('/subscriptions/1/payment-invoice', { method: 'POST' });
});


test('view more opens the selected subscription order summary page', async () => {
  const active = { ...details, status: 'active', stored_status: 'active', can_resume: false };
  mockApi((path) => Promise.resolve(path === '/subscriptions/1' ? { subscription: active } : page(path.includes('status=active') ? [active] : [])));
  render(<MemoryRouter initialEntries={['/subscriptions']}><Routes><Route path="/subscriptions" element={<SubscriptionsPage />} /><Route path="/subscriptions/order-summary" element={<h1>Order summary destination</h1>} /></Routes></MemoryRouter>);
  fireEvent.click(await screen.findByRole('button', { name: 'Details for Hosting (CHK-000001)' }));
  const dialog = await screen.findByRole('dialog', { name: 'Subscription details' });
  fireEvent.click(await within(dialog).findByRole('button', { name: 'View More' }));
  expect(await screen.findByRole('heading', { name: 'Order summary destination' })).toBeInTheDocument();
});


test('active plan popup shows purchased add-on products and their saved amounts', async () => {
  const active = { ...details, status: 'active', stored_status: 'active', components: [...details.components, { id: 9, name: 'Backup Product', total: '59.00', is_addon: true }] };
  mockApi((path) => Promise.resolve(path === '/subscriptions/1' ? { subscription: active } : page(path.includes('status=active') ? [active] : [])));
  show();
  fireEvent.click(await screen.findByRole('button', { name: 'Details for Hosting (CHK-000001)' }));
  const dialog = await screen.findByRole('dialog', { name: 'Subscription details' });
  const addons = await within(dialog).findByRole('region', { name: 'ADD-ONS' });
  expect(within(addons).getByText('Backup Product')).toBeInTheDocument();
  expect(within(addons).getByText('€59.00')).toBeInTheDocument();
  expect(within(addons).queryByText('Hosting')).not.toBeInTheDocument();
});

test.each([
  ['pending', 'Approve', 'approve', 'approved', 'active', 'Approved'],
  ['active', 'Approve', 'approve', 'approved', 'active', 'Approved'],
  ['inactive', 'Approve', 'approve', 'approved', 'active', 'Approved'],
  ['active', 'Reject', 'reject', 'rejected', 'inactive', 'Rejected'],
  ['pending', 'Reject', 'reject', 'rejected', 'inactive', 'Rejected'],
  ['inactive', 'Reject', 'reject', 'rejected', 'inactive', 'Rejected'],
])('%s plan %s action saves the decision and updates the displayed status', async (section, label, action, approval, status, statusLabel) => {
  const plan = { ...details, status: section, stored_status: section, approval_status: section === 'inactive' && action === 'approve' ? 'rejected' : 'pending', can_manage: true, can_resume: false };
  mockApi((path, options) => Promise.resolve(options?.method === 'PATCH' ? { subscription: { ...plan, approval_status: approval, status, stored_status: status, status_label: statusLabel } } : path === '/subscriptions/1' ? { subscription: plan } : page(path.includes(`status=${section}`) ? [plan] : [])));
  show();
  const openLabel = section === 'pending' ? 'View Hosting (CHK-000001)' : 'Details for Hosting (CHK-000001)';
  fireEvent.click(await screen.findByRole('button', { name: openLabel }));
  const dialog = await screen.findByRole('dialog', { name: 'Subscription details' });
  fireEvent.click(await within(dialog).findByRole('button', { name: new RegExp(label) }));
  expect(await within(dialog).findByText(statusLabel)).toBeInTheDocument();
  expect(api).toHaveBeenCalledWith('/subscriptions/1', expect.objectContaining({ method: 'PATCH', body: JSON.stringify({ action }) }));
  const [, request] = api.mock.calls.find(([, options]) => options?.method === 'PATCH');
  expect(request.headers['X-Approval-Source']).toBe(section === 'pending' && action === 'approve' ? 'web-pending-plans' : 'web-plan-details');
  expect(within(dialog).getByRole('button', { name: new RegExp(label) })).toBeDisabled();
});

test('customer cannot approve or reject their own order from the popup', async () => {
  const active = { ...details, status: 'active', stored_status: 'active', can_manage: false };
  mockApi((path) => Promise.resolve(path === '/subscriptions/1' ? { subscription: active } : page(path.includes('status=active') ? [active] : [])));
  show();
  fireEvent.click(await screen.findByRole('button', { name: 'Details for Hosting (CHK-000001)' }));
  const dialog = await screen.findByRole('dialog', { name: 'Subscription details' });
  expect(await within(dialog).findByRole('button', { name: /Approve/ })).toBeDisabled();
  expect(within(dialog).getByRole('button', { name: /Reject/ })).toBeDisabled();
});


test('purchased plans stay pending and expose approval controls instead of continuing checkout', async () => {
  const purchased = { ...pending, can_resume: false, approval_status: 'pending', status_label: 'Pending' };
  mockApi((path) => Promise.resolve(path === '/subscriptions/1'
    ? { subscription: { ...details, ...purchased } }
    : page(path.includes('status=pending') ? [purchased] : [])));
  show();
  expect(await screen.findByText('Pending approval')).toBeInTheDocument();
  expect(screen.queryByRole('link', { name: 'Continue to Cart' })).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'View Hosting (CHK-000001)' }));
  const dialog = await screen.findByRole('dialog');
  expect(await within(dialog).findByRole('button', { name: /Approve/ })).toBeInTheDocument();
  expect(within(dialog).getByRole('button', { name: /Reject/ })).toBeInTheDocument();
  expect(within(dialog).getByText('Pending')).toBeInTheDocument();
});

test('Approve order appears below Cancel order and moves a purchased plan to Active Plans', async () => {
  let approved = false;
  const purchased = { ...pending, can_resume: false, approval_status: 'pending' };
  mockApi((path, options) => {
    if (options?.method === 'PATCH') {
      approved = true;
      return Promise.resolve({ subscription: { ...purchased, status: 'active', approval_status: 'approved' } });
    }
    return Promise.resolve(page(path.includes(approved ? 'status=active' : 'status=pending') ? [purchased] : []));
  });
  show();
  fireEvent.click(await screen.findByRole('button', { name: 'Actions for Hosting (CHK-000001)' }));
  const menu = await screen.findByRole('menu');
  expect(within(menu).getAllByRole('menuitem').map((item) => item.textContent)).toEqual(['Cancel order', 'Approve order', 'Contact support']);
  fireEvent.click(within(menu).getByRole('menuitem', { name: 'Approve order' }));
  const dialog = await screen.findByRole('dialog', { name: 'Approve order' });
  expect(dialog).toHaveTextContent('It will move to Active Plans.');
  expect(api.mock.calls.some(([, options]) => options?.method === 'PATCH')).toBe(false);
  fireEvent.click(within(dialog).getByRole('button', { name: 'Approve order' }));
  await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Approve order' })).not.toBeInTheDocument());
  expect(await within(screen.getByRole('region', { name: 'Active Plans' })).findByText('Hosting')).toBeInTheDocument();
  expect(within(screen.getByRole('region', { name: 'Pending Plans' })).queryByText('Hosting')).not.toBeInTheDocument();
  expect(api).toHaveBeenCalledWith('/subscriptions/1', expect.objectContaining({
    method: 'PATCH', body: JSON.stringify({ action: 'approve' }),
    headers: expect.objectContaining({ 'X-Approval-Source': 'web-pending-plans' }),
  }));
});

test('a failed menu approval keeps the confirmation open and allows retry', async () => {
  let attempts = 0;
  mockApi((path, options) => {
    if (options?.method === 'PATCH') return ++attempts === 1 ? Promise.reject(new Error('Please retry approval.')) : Promise.resolve({ subscription: { ...pending, status: 'active' } });
    return Promise.resolve(page(path.includes('status=pending') ? [{ ...pending, can_resume: false }] : []));
  });
  show();
  fireEvent.click(await screen.findByRole('button', { name: 'Actions for Hosting (CHK-000001)' }));
  fireEvent.click(await screen.findByRole('menuitem', { name: 'Approve order' }));
  const dialog = await screen.findByRole('dialog', { name: 'Approve order' });
  fireEvent.click(within(dialog).getByRole('button', { name: 'Approve order' }));
  expect(await within(dialog).findByRole('alert')).toHaveTextContent('Please retry approval.');
  fireEvent.click(within(dialog).getByRole('button', { name: 'Approve order' }));
  await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Approve order' })).not.toBeInTheDocument());
});

test.each([
  { ...pending, can_manage: false, can_resume: false },
  { ...pending, checkout_reference: 'CART-000001' },
])('menu approval is unavailable for customers or unsaved cart drafts', async (record) => {
  mockApi((path) => Promise.resolve(page(path.includes('status=pending') ? [record] : [])));
  show();
  fireEvent.click(await screen.findByRole('button', { name: `Actions for Hosting (${record.checkout_reference})` }));
  expect(await screen.findByRole('menuitem', { name: 'Approve order' })).toBeDisabled();
  expect(api.mock.calls.some(([, options]) => options?.method === 'PATCH')).toBe(false);
});


test('subscription payment amounts recover from a failed active-currency load', async () => {
  const active = { ...details, status: 'active', stored_status: 'active', payments: [{ id: 1, date: '2026-12-09T10:00:00Z', amount: '1250.50' }] };
  api.mockImplementation((path) => path === '/currencies/active' ? Promise.reject(new Error('Unavailable'))
    : Promise.resolve(path === '/subscriptions/1' ? { subscription: active } : page(path.includes('status=active') ? [active] : [])));
  show();
  expect(await screen.findByRole('alert')).toHaveTextContent('Unable to load the active currency');
  fireEvent.click(await screen.findByRole('button', { name: 'Details for Hosting (CHK-000001)' }));
  const dialog = await screen.findByRole('dialog', { name: 'Subscription details' });
  await within(dialog).findByRole('heading', { name: 'Payment Received' });
  expect(dialog).not.toHaveTextContent('₹');
  expect(dialog).not.toHaveTextContent('€');
  mockApi({});
  fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
  expect(await within(dialog).findByText('€1,250.50')).toBeInTheDocument();
  expect(dialog).not.toHaveTextContent('₹');
});
