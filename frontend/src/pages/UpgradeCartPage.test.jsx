import { render, screen, fireEvent, waitFor, cleanup, within } from '@testing-library/react';
import '@testing-library/jest-dom';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import CartPage from './CartPage';
import { api } from '../services/api';
import { CART_KEY } from '../helper/shoppingCart';

jest.mock('../masterLayout/MasterLayout', () => function Layout({ children }) { return <main>{children}</main>; });
jest.mock('@iconify/react', () => ({ Icon: () => null }));
jest.mock('../services/api', () => ({ api: jest.fn() }));
jest.mock('../components/CheckoutPaymentInstructions', () => function Instructions() { return <p>Payment instructions</p>; });
jest.mock('uuid', () => ({ v4: () => '00000000-0000-4000-8000-000000000007' }));
const plan = { id: 2, name: 'Business', price_cents: 20000, tax_cents: 3600, tax: { name: 'GST', rate: 18, type: 'exclusive' }, total_cents: 23600, credit_cents: 5900, amount_due_cents: 17700 };
const data = { current: { id: 7, name: 'Growth', duration_value: 1, duration_unit: 'month' }, plans: [plan], funding: { paid_cents: 10000, carried_credit_cents: 1800 }, credit_basis_cents: 11800, total_days: 30, unused_days: 15, expires_at: '2027-01-07T00:00:00Z', pending_upgrade: null };
const respond = (path) => {
  if (path === '/currencies/active') return Promise.resolve({ currency: { code: 'EUR', symbol: '€' } });
  if (path === '/subscriptions/7/upgrade') return Promise.resolve(data);
  if (path === '/subscriptions/7') return Promise.resolve({ subscription: { billing: { name: 'Customer', email: 'customer@example.com' }, payment_method: 'Direct Pay' } });
  if (path === '/invoices/9') return Promise.resolve({ invoice: { id: 9, invoice_number: 'INV-009', balance_cents: 17700 } });
  return Promise.resolve({});
};
beforeEach(() => { api.mockImplementation(respond); });
afterEach(() => { cleanup(); jest.clearAllMocks(); localStorage.clear(); });
const show = (url = '/cart?upgrade=7&plan=2') => render(<MemoryRouter initialEntries={[url]}><Routes><Route path="/cart" element={<CartPage />} /><Route path="/subscriptions" element={<h1>Subscriptions</h1>} /></Routes></MemoryRouter>);
const ready = () => screen.findByRole('heading', { name: 'Business' });

test('shows only the upgrade in the cart design, including tax and the source of its credit', async () => {
  const stored = JSON.stringify([{ kind: 'packages', filename: 'unrelated-item', selected: 0 }]);
  localStorage.setItem(CART_KEY, stored);
  const { container } = show();
  await ready();
  expect(container.querySelector('.cart-layout .cart-checkout .cart-panel')).toBeInTheDocument();
  expect(within(screen.getByRole('region', { name: 'Business' })).getByText('€200.00')).toBeInTheDocument();
  expect(within(screen.getByRole('region', { name: 'Business' })).getByText('€36.00')).toBeInTheDocument();
  expect(within(screen.getByRole('region', { name: 'Business' })).getByText('€236.00')).toBeInTheDocument();
  expect(screen.getByText(/Existing Plan Balance — Growth/)).toBeInTheDocument();
  expect(screen.getByText('−€59.00')).toBeInTheDocument();
  expect(screen.getByText(/Subscription #7/)).toBeInTheDocument();
  expect(screen.getByText('15')).toBeInTheDocument();
  expect(within(screen.getByText('Saved plan value').parentElement).getByText('€118.00')).toBeInTheDocument();
  expect(within(screen.getByText('Total billing days').parentElement).getByText('30')).toBeInTheDocument();
  expect(within(screen.getByText('Recorded payments for current plan').parentElement).getByText('€100.00')).toBeInTheDocument();
  expect(within(screen.getByText('Valid carried-forward credit').parentElement).getByText('€18.00')).toBeInTheDocument();
  expect(within(screen.getByText('Amount To Pay:').parentElement).getByText('€177.00')).toBeInTheDocument();
  expect(screen.getByLabelText('Full name')).toHaveValue('Customer');
  expect(screen.getByRole('radio', { name: 'Direct Pay' })).toBeChecked();
  expect(container).not.toHaveTextContent('₹');
  expect(container).not.toHaveTextContent('unrelated-item');
  expect(localStorage.getItem(CART_KEY)).toBe(stored);
  expect(api.mock.calls.some(([path]) => path.startsWith('/external/') || path === '/checkout/draft' || path === '/checkout')).toBe(false);
});

const confirmation = { status: 'sent', message: 'Your upgrade confirmation email has been sent.' };
const savedUpgrade = { subscription_id: 8, invoice_id: 9, confirmation_email: confirmation };

test('redirects to Subscriptions after saving the upgrade and sending email without opening a payment dialog', async () => {
  api.mockImplementation((path, options) => options?.method === 'POST' ? Promise.resolve(savedUpgrade) : respond(path));
  show();
  fireEvent.click(await screen.findByRole('button', { name: 'COMPLETE UPGRADE PAYMENT' }));
  expect(await screen.findByRole('heading', { name: 'Subscriptions' })).toBeInTheDocument();
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  expect(api.mock.calls.some(([path]) => path.startsWith('/invoices/') || path === '/payments')).toBe(false);
  expect(JSON.parse(api.mock.calls.find(([, options]) => options?.method === 'POST')[1].body)).toMatchObject({ target_plan_id: 2 });
});

test('waits for email confirmation before redirecting', async () => {
  let finish;
  api.mockImplementation((path, options) => options?.method === 'POST' ? new Promise((resolve) => { finish = resolve; }) : respond(path));
  show();
  fireEvent.click(await screen.findByRole('button', { name: 'COMPLETE UPGRADE PAYMENT' }));
  await waitFor(() => expect(finish).toBeDefined());
  expect(screen.queryByRole('heading', { name: 'Subscriptions' })).not.toBeInTheDocument();
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  finish(savedUpgrade);
  expect(await screen.findByRole('heading', { name: 'Subscriptions' })).toBeInTheDocument();
});

test('retries creation with the same request key after a network failure', async () => {
  let creates = 0;
  api.mockImplementation((path, options) => {
    if (options?.method === 'POST') return ++creates === 1 ? Promise.reject(new Error('Connection interrupted')) : Promise.resolve(savedUpgrade);
    return respond(path);
  });
  show();
  const button = await screen.findByRole('button', { name: 'COMPLETE UPGRADE PAYMENT' });
  fireEvent.click(button);
  expect(await screen.findByRole('alert')).toHaveTextContent('Connection interrupted');
  fireEvent.click(button);
  await screen.findByRole('heading', { name: 'Subscriptions' });
  const requests = api.mock.calls.filter(([, options]) => options?.method === 'POST');
  expect(requests).toHaveLength(2);
  expect(JSON.parse(requests[0][1].body)).toEqual(JSON.parse(requests[1][1].body));
});

test('resumes a pending upgrade, sends confirmation and redirects without another purchase', async () => {
  api.mockImplementation((path) => {
    if (path === '/subscriptions/7/upgrade') return Promise.resolve({ ...data, plans: [{ ...plan, amount_due_cents: 16700 }], pending_upgrade: { id: 8, target_plan_id: 2, invoice_id: 9, paid_cents: 1000 } });
    if (path === '/subscriptions/8/upgrade-confirmation') return Promise.resolve({ confirmation_email: confirmation });
    return respond(path);
  });
  show();
  await ready();
  expect(screen.getByText('−€10.00')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'COMPLETE UPGRADE PAYMENT' }));
  expect(await screen.findByRole('heading', { name: 'Subscriptions' })).toBeInTheDocument();
  expect(api.mock.calls.filter(([path, options]) => options?.method === 'POST' && path === '/subscriptions/7/upgrade')).toHaveLength(0);
  expect(api).toHaveBeenCalledWith('/subscriptions/8/upgrade-confirmation', expect.objectContaining({ method: 'POST' }));
});

test('keeps email retry available and redirects after successful retry without recreating the upgrade', async () => {
  api.mockImplementation((path, options) => {
    if (path === '/subscriptions/7/upgrade' && options?.method === 'POST') return Promise.resolve({ ...savedUpgrade, confirmation_email: { status: 'failed', message: 'The upgrade was saved, but the email could not be sent.' } });
    if (path === '/subscriptions/8/upgrade-confirmation') return Promise.resolve({ confirmation_email: confirmation });
    return respond(path);
  });
  show();
  fireEvent.click(await screen.findByRole('button', { name: 'COMPLETE UPGRADE PAYMENT' }));
  const retry = await screen.findByRole('button', { name: 'Retry confirmation email' });
  await waitFor(() => expect(retry).toBeEnabled());
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'UPGRADE SAVED' })).toBeDisabled();
  fireEvent.click(retry);
  expect(await screen.findByRole('heading', { name: 'Subscriptions' })).toBeInTheDocument();
  expect(api.mock.calls.filter(([path, options]) => options?.method === 'POST' && path === '/subscriptions/7/upgrade')).toHaveLength(1);
});

test('redirects zero-balance upgrades after email confirmation too', async () => {
  api.mockImplementation((path, options) => {
    if (options?.method === 'POST') return Promise.resolve(savedUpgrade);
    if (path === '/subscriptions/7/upgrade') return Promise.resolve({ ...data, plans: [{ ...plan, amount_due_cents: 0 }] });
    return respond(path);
  });
  show();
  fireEvent.click(await screen.findByRole('button', { name: 'COMPLETE UPGRADE PAYMENT' }));
  expect(await screen.findByRole('heading', { name: 'Subscriptions' })).toBeInTheDocument();
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
});

test('rejects missing upgrade context without showing regular cart items', async () => {
  show('/cart?upgrade=invalid');
  expect(await screen.findByRole('alert')).toHaveTextContent('Select a plan from the upgrade page');
  expect(api.mock.calls.some(([path]) => path.startsWith('/subscriptions/'))).toBe(false);
});

test('prevents a conflicting pending upgrade from being purchased', async () => {
  api.mockImplementation((path) => path === '/subscriptions/7/upgrade' ? Promise.resolve({ ...data, pending_upgrade: { id: 8, target_plan_id: 3, invoice_id: 9 } }) : respond(path));
  show();
  expect(await screen.findByRole('alert')).toHaveTextContent('A different upgrade is already pending');
  expect(screen.queryByRole('button', { name: 'COMPLETE UPGRADE PAYMENT' })).not.toBeInTheDocument();
});
