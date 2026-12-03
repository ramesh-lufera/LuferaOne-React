/* global jest, test, expect, afterEach */
/* eslint-disable react/prop-types */
import { render, screen, fireEvent, cleanup, waitFor } from '@testing-library/react';
import '@testing-library/jest-dom';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import PaymentHistoryPage from './PaymentHistoryPage';
import PaymentDetailsPage from './PaymentDetailsPage';
import { api } from '../services/api';
jest.mock('../services/api', () => ({ api: jest.fn() }));
jest.mock('../masterLayout/MasterLayout', () => function Layout({ children }) { return <main>{children}</main>; });
jest.mock('@iconify/react', () => ({ Icon: () => null }));
jest.mock('@iconify/react/dist/iconify.js', () => ({ Icon: () => null }));
afterEach(() => { cleanup(); jest.clearAllMocks(); });
const payment = { id: 9, reference: 'PAY-000009', invoice_id: 4, invoice_number: 'INV-000004', service: 'Sheets Growth', title: 'Business Test', paid_at: '2026-12-02T10:00:00+00:00', amount_cents: 100000, payment_method: 'Bank Transfer', items: [{ name: 'Sheets Growth', tax_cents: 17982, price_cents: 99900 }], subtotal_cents: 99900, total_cents: 117882, paid_cents: 100000, balance_cents: 17882 };
const page = { data: [payment], total: 1, from: 1, to: 1, last_page: 1 };

test('payment row arrow opens the matching details with saved totals and receipt action', async () => {
  api.mockImplementation((path) => Promise.resolve(path === '/payments/9' ? { payment } : page));
  render(<MemoryRouter initialEntries={['/payment-history']}><Routes><Route path="/payment-history" element={<PaymentHistoryPage />} /><Route path="/payment-details" element={<PaymentDetailsPage />} /></Routes></MemoryRouter>);
  expect(await screen.findByText('PAY-000009')).toBeInTheDocument();
  expect(screen.getByRole('link', { name: 'View payment PAY-000009' })).toHaveAttribute('href', '/payment-details?id=9');
  fireEvent.click(screen.getByRole('link', { name: 'View payment PAY-000009' }));
  expect(await screen.findByRole('heading', { name: 'Payment Details' })).toBeInTheDocument();
  await screen.findByText('Payment summary');
  expect(screen.getByText('₹178.82')).toBeInTheDocument();
  expect(screen.getByText('₹179.82')).toBeInTheDocument();
  expect(api).toHaveBeenCalledWith('/payments/9', expect.any(Object));
  const print = jest.spyOn(window, 'print').mockImplementation(() => {});
  fireEvent.click(screen.getByRole('button', { name: 'Payment Receipt' }));
  expect(print).toHaveBeenCalledTimes(1);
  print.mockRestore();
});

test('history search and page size request the selected filters', async () => {
  api.mockResolvedValue(page);
  render(<MemoryRouter><PaymentHistoryPage /></MemoryRouter>);
  await screen.findByText('PAY-000009');
  fireEvent.change(screen.getByLabelText('Search payments'), { target: { value: 'Sheets' } });
  await waitFor(() => expect(api).toHaveBeenCalledWith(expect.stringContaining('search=Sheets'), expect.any(Object)));
  fireEvent.change(screen.getByLabelText('Show'), { target: { value: '20' } });
  await waitFor(() => expect(api).toHaveBeenCalledWith(expect.stringContaining('per_page=20'), expect.any(Object)));
});

test('invalid payment links show an error without fetching a record', () => {
  render(<MemoryRouter initialEntries={['/payment-details?id=bad']}><PaymentDetailsPage /></MemoryRouter>);
  expect(screen.getByRole('alert')).toHaveTextContent('Select a payment');
  expect(api).not.toHaveBeenCalled();
});
