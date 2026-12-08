/* global jest, test, expect, afterEach */
/* eslint-disable react/prop-types */
import { render, screen, fireEvent, within, waitFor, cleanup } from '@testing-library/react';
import '@testing-library/jest-dom';
import { MemoryRouter } from 'react-router-dom';
import OrderSummaryPage from './OrderSummaryPage';
import { api } from '../services/api';
jest.mock('../services/api', () => ({ api: jest.fn() }));
jest.mock('../masterLayout/MasterLayout', () => function Layout({ children }) { return <main>{children}</main>; });
jest.mock('@iconify/react', () => ({ Icon: () => null }));
jest.mock('@iconify/react/dist/iconify.js', () => ({ Icon: () => null }));
afterEach(() => { cleanup(); jest.clearAllMocks(); });
const record = { id: 42, name: 'Growth', duration_value: 1, duration_unit: 'month', status: 'active', stored_status: 'active', starts_at: '2026-11-02T00:00:00+00:00', expires_at: '2026-12-02T00:00:00+00:00', total: '1178.82', can_record_payment: true, components: [{ name: 'Growth', base_amount: '999.00', tax_amount: '179.82', total: '1178.82' }], payments: [{ id: 1, amount: '1000.00', date: '2026-12-02T10:00:00+00:00', payment_method: 'Bank Transfer' }] };
const show = (path = '/subscriptions/order-summary?id=42') => render(<MemoryRouter initialEntries={[path]}><OrderSummaryPage /></MemoryRouter>);

test('loads plan details, tax breakdown and payment balance from the selected subscription', async () => {
  api.mockResolvedValue({ subscription: record });
  show();
  await screen.findByText('1 Month');
  expect(api).toHaveBeenCalledWith('/subscriptions/42', expect.any(Object));
  expect(screen.getByText('02-11-2026 to 02-12-2026')).toBeInTheDocument();
  expect(screen.getByText('₹178.82')).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Payment History' })).not.toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Payment Received (1)' })).toHaveAttribute('aria-expanded', 'false');
  expect(screen.getByText('Base Price').closest('details')).not.toHaveAttribute('open');
  expect(document.getElementById('order-payment-table')).not.toBeVisible();
  fireEvent.click(screen.getByRole('button', { name: 'Payment Received (1)' }));
  expect(screen.getByText('PAY-000001')).toBeVisible();
  expect(screen.getByText('Payment Received (1)')).toBeInTheDocument();
  fireEvent.change(screen.getByLabelText('Search payment history'), { target: { value: 'missing' } });
  expect(screen.getByText('No payments found.')).toBeInTheDocument();
});

test('records a payment through the common popup and updates the remaining balance', async () => {
  api.mockImplementation((path) => {
    if (path.endsWith('/payment-invoice')) return Promise.resolve({ subscription: { ...record, invoice_id: 7, invoice_number: 'INV-007' } });
    if (path === '/payments') return Promise.resolve({ message: 'Payment recorded successfully.', payment: { id: 2, amount: '178.82', date: '2026-12-02T12:00:00+00:00', payment_method: 'Bank Transfer' } });
    return Promise.resolve({ subscription: record });
  });
  show();
  await screen.findByText('1 Month');
  fireEvent.click(screen.getByRole('button', { name: 'Record Payment' }));
  const dialog = await screen.findByRole('dialog', { name: 'Record Payment' });
  await within(dialog).findByDisplayValue('INV-007');
  await waitFor(() => expect(within(dialog).getByRole('button', { name: 'Save' })).toBeEnabled());
  fireEvent.change(within(dialog).getByLabelText(/Payment Method/), { target: { value: 'Bank Transfer' } });
  fireEvent.change(within(dialog).getByLabelText(/Enter Amount/), { target: { value: '178.82' } });
  fireEvent.change(within(dialog).getByLabelText(/Remarks/), { target: { value: 'Balance received' } });
  fireEvent.click(within(dialog).getByRole('button', { name: 'Save' }));
  await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  expect(screen.getByText('Payment Received (2)')).toBeInTheDocument();
  expect(screen.getByText('₹0.00')).toBeInTheDocument();
  const payload = JSON.parse(api.mock.calls.find(([path]) => path === '/payments')[1].body);
  expect(payload.invoice_id).toBe(7);
});

test('invalid record links do not request unrelated data', () => {
  show('/subscriptions/order-summary?id=invalid');
  expect(screen.getByRole('alert')).toHaveTextContent('Select a subscription');
  expect(api).not.toHaveBeenCalled();
});

test.each([['unpaid', true], ['not_submitted', false]])('pending order payment availability follows checkout status %s', async (paymentStatus, enabled) => {
  api.mockResolvedValue({ subscription: { ...record, status: 'pending', stored_status: 'pending', payment_status: paymentStatus } });
  show();
  await screen.findByText('1 Month');
  const button = screen.getByRole('button', { name: 'Record Payment' });
  if (enabled) expect(button).toBeEnabled();
  else expect(button).toBeDisabled();
});
