/* global jest, test, expect, afterEach */
/* eslint-disable react/prop-types */
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import '@testing-library/jest-dom';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import PackagePage from './packages/PackagePage';
import ProductPage from './products/ProductPage';
import { api } from '../services/api';

jest.mock('@iconify/react/dist/iconify.js', () => ({ Icon: () => null }));
jest.mock('@iconify/react', () => ({ Icon: () => null }));
jest.mock('../helper/auth', () => ({ apiUrl: '/api', getToken: () => null }));
jest.mock('../services/api', () => ({ api: jest.fn() }));
jest.mock('../masterLayout/MasterLayout', () => function Layout({ children }) { return <main>{children}</main>; });
jest.mock('../components/CatalogApiDetails', () => () => null);
jest.mock('./packages/PackageGallery', () => () => null);
afterEach(() => { cleanup(); jest.clearAllMocks(); });
const item = { name: 'Starter', title: 'Starter plan', page_path: '/packages/starter', inclusions: [], exclusions: [],
  durations: [{ value: 1, unit: 'month', price: '1250.50', preview_price: '1500.00' }, { value: 1, unit: 'year', price: '12000.00' }] };
function show(kind) {
  return render(<MemoryRouter initialEntries={[`/${kind}/starter`]}><Routes>
    <Route path="/packages/:filename" element={<PackagePage />} />
    <Route path="/products/:filename" element={<ProductPage />} />
  </Routes></MemoryRouter>);
}

test.each(['packages', 'products'])('internal %s uses active currency for prices and duration changes', async (kind) => {
  api.mockImplementation((path) => Promise.resolve(path === '/currencies/active'
    ? { currency: { code: 'EUR', symbol: '€' } } : { [kind === 'packages' ? 'package' : 'product']: item }));
  const { container } = show(kind);
  expect(await screen.findByText('€1,250.50')).toBeInTheDocument();
  expect(screen.getByText('€1,500.00').tagName).toBe('DEL');
  fireEvent.change(screen.getByLabelText('Duration'), { target: { value: '1' } });
  expect(screen.getByText('€12,000.00')).toBeInTheDocument();
  expect(screen.queryByText('€1,500.00')).not.toBeInTheDocument();
  expect(screen.getByRole('link', { name: /Shop now/ })).toHaveAttribute('href', `/cart?type=${kind === 'packages' ? 'package' : 'product'}&item=starter&term=1`);
  expect(container).not.toHaveTextContent('₹');
});

test.each(['packages', 'products'])('internal %s retries currency loading without a hardcoded symbol', async (kind) => {
  api.mockImplementation((path) => path === '/currencies/active' ? Promise.reject(new Error('Unavailable'))
    : Promise.resolve({ [kind === 'packages' ? 'package' : 'product']: item }));
  const { container } = show(kind);
  expect(await screen.findByRole('alert')).toHaveTextContent('Unable to load the active currency');
  expect(container).not.toHaveTextContent('₹');
  expect(container).not.toHaveTextContent('€');
  api.mockImplementation(() => Promise.resolve({ currency: { code: 'EUR', symbol: '€' } }));
  fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
  expect(await screen.findByText('€1,250.50')).toBeInTheDocument();
  expect(screen.queryByRole('alert')).not.toBeInTheDocument();
});
