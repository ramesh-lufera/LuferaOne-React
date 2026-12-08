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
const data = { current: { id: 7, name: 'Growth', duration_value: 1, duration_unit: 'month' }, plans: [plan], unused_days: 15, expires_at: '2027-01-07T00:00:00Z', pending_upgrade: null };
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
  expect(within(screen.getByText('Amount To Pay:').parentElement).getByText('€177.00')).toBeInTheDocument();
  expect(screen.getByLabelText('Full name')).toHaveValue('Customer');
  expect(screen.getByRole('radio', { name: 'Direct Pay' })).toBeChecked();
  expect(container).not.toHaveTextContent('₹');
  expect(container).not.toHaveTextContent('unrelated-item');
  expect(localStorage.getItem(CART_KEY)).toBe(stored);
  expect(api.mock.calls.some(([path]) => path.startsWith('/external/') || path === '/checkout/draft' || path === '/checkout')).toBe(false);
});

test('creates the upgrade only on cart confirmation, then records payment against its invoice', async () => {
  api.mockImplementation((path, options) => {
    if (path === '/subscriptions/7/upgrade' && options?.method === 'POST') return Promise.resolve({ subscription_id: 8, invoice_id: 9 });
    if (path === '/payments') return Promise.resolve({ subscription: { status: 'active' } });
    return respond(path);
  });
  show();
  fireEvent.click(await screen.findByRole('button', { name: 'COMPLETE UPGRADE PAYMENT' }));
  expect(await screen.findByRole('dialog', { name: 'Record Payment' })).toBeInTheDocument();
  expect(screen.getByLabelText(/Enter Amount/)).toHaveAccessibleName(/€/);
  fireEvent.change(screen.getByLabelText(/Payment Method/), { target: { value: 'Direct Pay' } });
  fireEvent.change(screen.getByLabelText(/Enter Amount/), { target: { value: '177' } });
  fireEvent.change(screen.getByLabelText(/Remarks/), { target: { value: 'Upgrade payment' } });
  fireEvent.click(screen.getByRole('button', { name: 'Save', exact: true }));
  expect(await screen.findByRole('heading', { name: 'Subscriptions' })).toBeInTheDocument();
  expect(JSON.parse(api.mock.calls.find(([path]) => path === '/payments')[1].body)).toMatchObject({ invoice_id: 9, amount: '177', payment_method: 'Direct Pay' });
});

test('retries creation with the same request key after a network failure', async () => {
  let creates = 0;
  api.mockImplementation((path, options) => {
    if (options?.method === 'POST') return ++creates === 1 ? Promise.reject(new Error('Connection interrupted')) : Promise.resolve({ subscription_id: 8, invoice_id: 9 });
    return respond(path);
  });
  show();
  const button = await screen.findByRole('button', { name: 'COMPLETE UPGRADE PAYMENT' });
  fireEvent.click(button);
  expect(await screen.findByRole('alert')).toHaveTextContent('Connection interrupted');
  fireEvent.click(button);
  await screen.findByRole('dialog');
  const createsRequests = api.mock.calls.filter(([, options]) => options?.method === 'POST');
  expect(createsRequests).toHaveLength(2);
  expect(JSON.parse(createsRequests[0][1].body)).toEqual(JSON.parse(createsRequests[1][1].body));
});

test('reuses an already created upgrade when invoice loading fails', async () => {
  let invoiceReads = 0;
  api.mockImplementation((path, options) => {
    if (options?.method === 'POST') return Promise.resolve({ subscription_id: 8, invoice_id: 9 });
    if (path === '/invoices/9' && ++invoiceReads === 1) return Promise.reject(new Error('Invoice unavailable'));
    return respond(path);
  });
  show();
  const button = await screen.findByRole('button', { name: 'COMPLETE UPGRADE PAYMENT' });
  fireEvent.click(button);
  expect(await screen.findByRole('alert')).toHaveTextContent('Invoice unavailable');
  fireEvent.click(button);
  await screen.findByRole('dialog');
  expect(api.mock.calls.filter(([, options]) => options?.method === 'POST')).toHaveLength(1);
});

test('resumes a pending upgrade and shows prior payments without creating another upgrade', async () => {
  api.mockImplementation((path) => path === '/subscriptions/7/upgrade'
    ? Promise.resolve({ ...data, plans: [{ ...plan, amount_due_cents: 16700 }], pending_upgrade: { id: 8, target_plan_id: 2, invoice_id: 9, paid_cents: 1000 } }) : respond(path));
  show();
  await ready();
  expect(screen.getByText('−€10.00')).toBeInTheDocument();
  expect(within(screen.getByText('Amount To Pay:').parentElement).getByText('€167.00')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'COMPLETE UPGRADE PAYMENT' }));
  await screen.findByRole('dialog');
  expect(api.mock.calls.filter(([, options]) => options?.method === 'POST')).toHaveLength(0);
});

test('zero-balance upgrades finish without asking to record a payment', async () => {
  api.mockImplementation((path, options) => {
    if (options?.method === 'POST') return Promise.resolve({ subscription_id: 8, invoice_id: 9 });
    if (path === '/invoices/9') return Promise.resolve({ invoice: { id: 9, balance_cents: 0 } });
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
  api.mockImplementation((path) => path === '/subscriptions/7/upgrade'
    ? Promise.resolve({ ...data, pending_upgrade: { id: 8, target_plan_id: 3, invoice_id: 9 } }) : respond(path));
  show();
  expect(await screen.findByRole('alert')).toHaveTextContent('A different upgrade is already pending');
  expect(screen.queryByRole('button', { name: 'COMPLETE UPGRADE PAYMENT' })).not.toBeInTheDocument();
});
