/* global jest, test, expect, afterEach */
import { render, screen, cleanup } from '@testing-library/react';
import '@testing-library/jest-dom';
import CheckoutPaymentInstructions from './CheckoutPaymentInstructions';
import useCompanyBranding from '../helper/useCompanyBranding';
jest.mock('../services/api', () => ({ api: jest.fn() }));
jest.mock('../helper/useCompanyBranding', () => jest.fn());
afterEach(() => { cleanup(); jest.clearAllMocks(); });

test('Direct Pay shows the saved company contact information', () => {
  useCompanyBranding.mockReturnValue({ contact: { phone_country_code: '+91', phone_number: '8680808204', email: 'accounts@example.com' } });
  render(<CheckoutPaymentInstructions method="Direct Pay" />);
  expect(screen.getByRole('heading', { name: 'Direct Pay' })).toBeInTheDocument();
  expect(screen.getByRole('link', { name: '+91 8680808204' })).toHaveAttribute('href', 'tel:+918680808204');
  expect(screen.getByRole('link', { name: 'accounts@example.com' })).toHaveAttribute('href', 'mailto:accounts@example.com');
  expect(screen.getByText('Please confirm your payment with one of our representatives.')).toBeInTheDocument();
});

test('PayPal shows the two payment buttons and makes unavailable checkout clear', () => {
  render(<CheckoutPaymentInstructions method="PayPal" />);
  expect(screen.getByRole('button', { name: 'PayPal' })).toBeDisabled();
  expect(screen.getByRole('button', { name: 'Debit or Credit Card' })).toBeDisabled();
  expect(screen.getByText(/PayPal checkout is not connected yet/)).toBeInTheDocument();
  expect(useCompanyBranding).not.toHaveBeenCalled();
});
