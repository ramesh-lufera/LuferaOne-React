/* global jest, test, expect, afterEach */
import { render, screen, fireEvent, waitFor, cleanup, act } from '@testing-library/react';
import '@testing-library/jest-dom';
import { MemoryRouter, Routes, Route, Link, useLocation } from 'react-router-dom';
import SubscriptionUpgradePage from './SubscriptionUpgradePage';
import { api, mockRequests } from '../services/api';
jest.mock('../masterLayout/MasterLayout', () => function Layout({ children }) { return <main>{children}</main>; });
jest.mock('@iconify/react', () => ({ Icon: () => null }));
jest.mock('../services/api', () => ({ api: jest.fn(), mockRequests: jest.fn() }));
beforeEach(() => { api.mockImplementation((path, ...args) => path === '/currencies/active' ? Promise.resolve({ currency: { code: 'EUR', symbol: '€' } }) : mockRequests(path, ...args)); });
jest.mock('uuid', () => ({ v4: () => '00000000-0000-4000-8000-000000000007' }));
afterEach(() => { cleanup(); jest.resetAllMocks(); });
const business = { id: 2, name: 'Sheets Business', features: ['Unlimited Sheets'], price_cents: 20000, tax_cents: 3600, total_cents: 23600, credit_cents: 5900, amount_due_cents: 17700, tax: { rate: 18 } };
const data = { current: { id: 7, name: 'Sheets Growth', features: ['50 Sheets'], price_cents: 10000, duration_value: 1, duration_unit: 'month' }, plans: [business, { ...business, id: 3, name: 'Sheets Enterprise', price_cents: 30000, total_cents: 35400, amount_due_cents: 29500 }], unused_days: 15, expires_at: '2027-01-07T00:00:00Z', pending_upgrade: null };
function CartDestination() { const { search } = useLocation(); return <h1>Cart{search}</h1>; }
function show() { return render(<MemoryRouter initialEntries={['/subscriptions/upgrade?id=7']}><Routes><Route path="/subscriptions/upgrade" element={<SubscriptionUpgradePage />} /><Route path="/cart" element={<CartDestination />} /></Routes></MemoryRouter>); }

test('compares current and eligible higher plans and updates the payment summary', async () => {
  mockRequests.mockResolvedValue(data);
  show();
  expect(await screen.findByText('Sheets Growth')).toBeInTheDocument();
  expect(screen.getByText('50 Sheets')).toBeInTheDocument();
  expect(screen.getByText('Unlimited Sheets')).toBeInTheDocument();
  expect(screen.getByText('€177.00')).toBeInTheDocument();
  expect(screen.getByText(/15 unused days/)).toBeInTheDocument();
  fireEvent.change(screen.getByLabelText('Upgrade to'), { target: { value: '3' } });
  expect(screen.getByRole('heading', { name: 'Upgrade to Sheets Enterprise' })).toBeInTheDocument();
  expect(screen.getByText('€295.00')).toBeInTheDocument();
});

test('redirects the selected upgrade to a separate cart without creating an invoice', async () => {
  mockRequests.mockResolvedValue(data);
  show();
  fireEvent.change(await screen.findByLabelText('Upgrade to'), { target: { value: '3' } });
  fireEvent.click(screen.getByRole('button', { name: 'Complete upgrade payment' }));
  expect(await screen.findByRole('heading', { name: 'Cart?upgrade=7&plan=3' })).toBeInTheDocument();
  expect(api.mock.calls.filter(([, options]) => options?.method === 'POST')).toHaveLength(0);
});

test('shows existing pending upgrade invoice and prevents another purchase', async () => {
  mockRequests.mockResolvedValue({ ...data, pending_upgrade: { id: 8, name: 'Sheets Business', invoice_id: 9 } });
  show();
  expect(await screen.findByRole('link', { name: 'View upgrade invoice' })).toHaveAttribute('href', '/invoice-preview?id=9');
  expect(screen.queryByRole('button', { name: 'Complete upgrade payment' })).not.toBeInTheDocument();
});

test('shows an empty state when no higher same-category plans exist', async () => {
  mockRequests.mockResolvedValue({ ...data, plans: [] });
  show();
  expect(await screen.findByRole('heading', { name: 'No higher plans available' })).toBeInTheDocument();
  expect(screen.queryByRole('combobox')).not.toBeInTheDocument();
});

test('zero-balance upgrades also go to the cart for review', async () => {
  mockRequests.mockResolvedValue({ ...data, plans: [{ ...business, amount_due_cents: 0 }] });
  show();
  fireEvent.click(await screen.findByRole('button', { name: 'Complete upgrade payment' }));
  expect(await screen.findByRole('heading', { name: 'Cart?upgrade=7&plan=2' })).toBeInTheDocument();
});

function UpgradeNavigation() {
  return <><Link to="/subscriptions/upgrade?id=7">First subscription</Link><Link to="/subscriptions/upgrade?id=8">Second subscription</Link><SubscriptionUpgradePage /></>;
}

test('switching subscriptions clears the first subscription pending message', async () => {
  mockRequests.mockImplementation(async (path) => path === '/subscriptions/7/upgrade'
    ? { ...data, pending_upgrade: { id: 11, name: 'Database Maintenance Review', invoice_id: 21 } }
    : { ...data, current: { ...data.current, id: 8, name: 'Other current plan' }, pending_upgrade: null });
  render(<MemoryRouter initialEntries={['/subscriptions/upgrade?id=7']}><UpgradeNavigation /></MemoryRouter>);
  expect(await screen.findByRole('heading', { name: 'An upgrade is already pending' })).toBeInTheDocument();
  fireEvent.click(screen.getByRole('link', { name: 'Second subscription' }));
  expect(await screen.findByText('Other current plan')).toBeInTheDocument();
  expect(screen.queryByText('Database Maintenance Review')).not.toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Complete upgrade payment' })).toBeEnabled();
});

test('a pending upgrade links back to its dedicated cart', async () => {
  mockRequests.mockResolvedValue({ ...data, pending_upgrade: { id: 11, target_plan_id: 2, name: 'Sheets Business', invoice_id: 21 } });
  show();
  expect(await screen.findByRole('link', { name: 'Continue upgrade payment' })).toHaveAttribute('href', '/cart?upgrade=7&plan=2');
});

test('an unpaid pending upgrade can be cancelled before selecting a replacement', async () => {
  let cancelled = false;
  mockRequests.mockImplementation(async (path, options) => {
    if (options?.method === 'PATCH') { cancelled = true; return { subscription: { id: 11, status: 'cancelled' } }; }
    return { ...data, pending_upgrade: cancelled ? null : { id: 11, name: 'Sheets Business', invoice_id: 21, target_plan_id: 2, can_cancel: true } };
  });
  show();
  fireEvent.click(await screen.findByRole('button', { name: 'Cancel unpaid upgrade' }));
  expect(screen.getByRole('group', { name: 'Confirm upgrade cancellation' })).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Keep pending upgrade' }));
  expect(api.mock.calls.filter(([, options]) => options?.method)).toHaveLength(0);
  fireEvent.click(screen.getByRole('button', { name: 'Cancel unpaid upgrade' }));
  fireEvent.click(screen.getByRole('button', { name: 'Cancel upgrade', exact: true }));
  expect(await screen.findByRole('button', { name: 'Complete upgrade payment' })).toBeEnabled();
  expect(screen.getByLabelText('Upgrade to')).toBeEnabled();
  expect(api).toHaveBeenCalledWith('/subscriptions/11', expect.objectContaining({ method: 'PATCH', body: JSON.stringify({ action: 'cancel' }) }));
  expect(screen.queryByRole('heading', { name: 'An upgrade is already pending' })).not.toBeInTheDocument();
});

test('a pending upgrade with payments has no cancel action and keeps the comparison visible', async () => {
  mockRequests.mockResolvedValue({ ...data, pending_upgrade: { id: 11, name: 'Sheets Business', invoice_id: 21, target_plan_id: 2, can_cancel: false, paid_cents: 1000 } });
  show();
  expect(await screen.findByRole('heading', { name: 'An upgrade is already pending' })).toBeInTheDocument();
  expect(screen.getByRole('region', { name: 'Plan comparison' })).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Upgrade pending' })).toBeDisabled();
  expect(screen.queryByRole('button', { name: 'Cancel unpaid upgrade' })).not.toBeInTheDocument();
});

test('late plan responses cannot replace the currently selected subscription', async () => {
  let finishFirst;
  mockRequests.mockImplementation((path) => path === '/subscriptions/7/upgrade'
    ? new Promise((resolve) => { finishFirst = resolve; })
    : Promise.resolve({ ...data, current: { ...data.current, id: 8, name: 'Other current plan' } }));
  render(<MemoryRouter initialEntries={['/subscriptions/upgrade?id=7']}><UpgradeNavigation /></MemoryRouter>);
  await waitFor(() => expect(finishFirst).toBeDefined());
  fireEvent.click(screen.getByRole('link', { name: 'Second subscription' }));
  await screen.findByText('Other current plan');
  await act(async () => { finishFirst({ ...data, pending_upgrade: { id: 11, name: 'Old pending upgrade', invoice_id: 21 } }); });
  expect(screen.getByText('Other current plan')).toBeInTheDocument();
  expect(screen.queryByText('Old pending upgrade')).not.toBeInTheDocument();
});
