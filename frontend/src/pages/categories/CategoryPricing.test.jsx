import { render, screen, cleanup, fireEvent } from '@testing-library/react';
import '@testing-library/jest-dom';
import { MemoryRouter } from 'react-router-dom';
import CategoryPackagePricing from './CategoryPackagePricing';
import CategoryProductPricing from './CategoryProductPricing';
import { api } from '../../services/api';

jest.mock('../../services/api', () => ({ api: jest.fn() }));
afterEach(() => { cleanup(); jest.clearAllMocks(); });
const packages = [{ id: 1, name: 'Hosting', page_path: '/packages/hosting', inclusions: ['Support'], durations: [{ value: 1, unit: 'month', price: '120', preview_price: '180' }] }];
const products = [{ id: 2, name: 'Backup', page_path: '/products/backup', price: '50', duration_value: 1, duration_unit: 'year' }];

test.each([false, true])('package prices and crossed-out prices use the active currency, external=%s', async (external) => {
  api.mockResolvedValue({ currency: { code: 'EUR', symbol: '€' } });
  const { container } = render(<MemoryRouter><CategoryPackagePricing packages={packages} external={external} /></MemoryRouter>);
  expect(await screen.findByText('€ 120')).toBeInTheDocument();
  expect(screen.getByText('€ 180').tagName).toBe('DEL');
  expect(container).not.toHaveTextContent('₹');
  expect(api).toHaveBeenCalledWith('/currencies/active', expect.objectContaining({ cache: 'no-store' }));
});

test.each([false, true])('product pricing uses the configured currency symbol, external=%s', async (external) => {
  api.mockResolvedValue({ currency: { code: 'GBP', symbol: '£' } });
  const { container } = render(<MemoryRouter><CategoryProductPricing products={products} external={external} /></MemoryRouter>);
  expect(await screen.findByText(/£50.00/)).toBeInTheDocument();
  expect(container).not.toHaveTextContent('₹');
});

test('currency errors can be retried without showing a hardcoded fallback symbol', async () => {
  api.mockRejectedValueOnce(new Error('Unavailable')).mockResolvedValueOnce({ currency: { code: 'USD', symbol: '$' } });
  const { container } = render(<MemoryRouter><CategoryProductPricing products={products} /></MemoryRouter>);
  expect(await screen.findByRole('alert')).toHaveTextContent('Unable to load the active currency');
  expect(container).not.toHaveTextContent('₹');
  fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
  expect(await screen.findByText(/\$50.00/)).toBeInTheDocument();
});

test('locked external products continue to hide pricing', async () => {
  api.mockResolvedValue({ currency: { code: 'EUR', symbol: '€' } });
  render(<MemoryRouter><CategoryProductPricing products={[{ ...products[0], price: null }]} external /></MemoryRouter>);
  expect(await screen.findByText('Sign in to view pricing')).toBeInTheDocument();
  expect(screen.queryByText(/€0.00/)).not.toBeInTheDocument();
});
