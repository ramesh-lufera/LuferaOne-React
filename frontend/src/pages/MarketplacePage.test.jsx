/* global jest, test, expect, afterEach, beforeEach */
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';
import '@testing-library/jest-dom';
import { MemoryRouter } from 'react-router-dom';
import MarketplacePage from './MarketplacePage';
import ExternalMarketplacePage from './ExternalMarketplacePage';
import { api } from '../services/api';
import { getToken } from '../helper/auth';

jest.mock('../services/api', () => ({ api: jest.fn() }));
jest.mock('../helper/useCompanyBranding', () => () => ({}));
jest.mock('../helper/auth', () => ({ apiUrl: '/api', getToken: jest.fn(() => 'test-token') }));
jest.mock('../components/SignInLayer', () => function SignIn() { return <div>Sign in form</div>; });
// eslint-disable-next-line react/prop-types
jest.mock('../masterLayout/MasterLayout', () => function Layout({ children }) { return <main>{children}</main>; });
jest.mock('@iconify/react', () => ({ Icon: () => null }));
beforeEach(() => getToken.mockReturnValue('test-token'));
afterEach(() => { cleanup(); jest.clearAllMocks(); });
const mockApi = (result) => api.mockImplementation((path, options) => path === '/currencies/active'
  ? Promise.resolve({ currency: { code: 'EUR', symbol: '€' } })
  : typeof result === 'function' ? result(path, options) : Promise.resolve(result));
const data = { sliders: [{ id: 1, category_id: 7, category_name: 'Software', type: 'product', slider: null }, { id: 2, category_id: 8, category_name: 'Hosting', type: 'package', slider: 2 }], banners: [], categories: [{ id: 7, name: 'Software', type: 'product' }, { id: 8, name: 'Hosting', type: 'package' }, { id: 9, name: 'Office', type: 'product' }] };
function show() {
  mockApi((path, options) => Promise.resolve(options?.method ? { message: 'Saved.' } : data));
  render(<MemoryRouter><MarketplacePage /></MemoryRouter>);
}
test('adds an available category with a slider and saves it', async () => {
  show();
  await screen.findByText('Software');
  fireEvent.click(screen.getByRole('button', { name: 'Add New' }));
  fireEvent.change(screen.getByLabelText('Select Category'), { target: { value: '9' } });
  fireEvent.change(screen.getByLabelText('Slider'), { target: { value: '3' } });
  fireEvent.submit(screen.getByRole('button', { name: 'Save' }).closest('form'));
  await waitFor(() => expect(api).toHaveBeenCalledWith('/settings/marketplace/sliders', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ category_id: 9, slider: 3 }) }));
});
test('reorders categories with accessible controls and saves the full order', async () => {
  show();
  await screen.findByText('Software');
  fireEvent.click(screen.getByRole('button', { name: 'Swap Marketplace' }));
  fireEvent.click(screen.getByRole('button', { name: 'Move Hosting up' }));
  fireEvent.click(screen.getByRole('button', { name: 'Update Order' }));
  await waitFor(() => expect(api).toHaveBeenCalledWith('/settings/marketplace/sliders/order', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ids: [2, 1] }) }));
});
test('banner form contains three complete slides and deletion requires confirmation', async () => {
  show();
  await screen.findByText('Software');
  fireEvent.click(screen.getByRole('tab', { name: 'Marketplace Banner' }));
  fireEvent.click(screen.getByRole('button', { name: 'Add Banner' }));
  expect(screen.getAllByLabelText('Title')).toHaveLength(3);
  expect(screen.getByLabelText(/Slide 3 Image/)).toBeRequired();
  fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
  fireEvent.click(screen.getByRole('tab', { name: 'Marketplace Slider' }));
  fireEvent.click(screen.getByRole('button', { name: 'Delete Software' }));
  expect(api.mock.calls.some(([, options]) => options?.method === 'DELETE')).toBe(false);
  fireEvent.click(screen.getByRole('button', { name: 'Delete', exact: true }));
  await waitFor(() => expect(api).toHaveBeenCalledWith('/settings/marketplace/sliders/1', { method: 'DELETE' }));
});

test('public marketplace navigates banners and links to configured categories', async () => {
  mockApi({ sliders: [{ id: 1, category_name: 'Software', type: 'product', page_path: '/external/categories/software' }], banners: [{ id: 1, slides: [{ title: 'First campaign', description: 'Welcome', image_url: '/one.png', button_text: 'Explore', button_link: '#marketplace-products' }, { title: 'Second campaign', image_url: '/two.png', button_text: 'Browse', button_link: '/external/categories/software' }] }] });
  render(<MemoryRouter><ExternalMarketplacePage /></MemoryRouter>);
  expect(await screen.findByRole('heading', { name: 'First campaign' })).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Next banner' }));
  expect(screen.getByRole('heading', { name: 'Second campaign' })).toBeInTheDocument();
  expect(screen.getByRole('link', { name: /Software/ })).toHaveAttribute('href', '/external/categories/software');
  fireEvent.click(screen.getByRole('button', { name: 'Previous banner' }));
  expect(screen.getByRole('heading', { name: 'First campaign' })).toBeInTheDocument();
});

test('marketplace requires sign in before interacting with the page', async () => {
  getToken.mockReturnValueOnce(null);
  mockApi({ sliders: [], banners: [] });
  render(<MemoryRouter><ExternalMarketplacePage /></MemoryRouter>);
  expect(await screen.findByRole('dialog')).toHaveTextContent('Sign in form');
});

test('package duration controls hide unavailable plans and restore them when switching back', async () => {
  mockApi({ banners: [], sliders: [{ id: 1, category_name: 'Hosting', type: 'package', page_path: '/external/categories/hosting', items: [
    { id: 1, type: 'package', name: 'Starter', title: 'Starter', page_path: '/external/packages/starter', inclusions: ['Support', 'Updates', 'Reports', 'Backups', 'Training', 'Priority setup'], exclusions: ['Hardware'], durations: [{ duration: '1 month', price: '100', preview_price: '150' }, { duration: '1 year', price: '1000' }] },
    { id: 2, type: 'package', name: 'Pro', title: 'Pro', page_path: '/external/packages/pro', inclusions: [], durations: [{ duration: '1 month', price: '200' }] },
  ] }] });
  render(<MemoryRouter><ExternalMarketplacePage /></MemoryRouter>);
  fireEvent.click(await screen.findByRole('button', { name: '1 year' }));
  expect(screen.getByText(/€\s*1,000/)).toBeInTheDocument();
  expect(screen.queryByText('Unavailable for 1 year')).not.toBeInTheDocument();
  expect(screen.queryByRole('heading', { name: 'Pro' })).not.toBeInTheDocument();
  expect(screen.getAllByRole('link', { name: /Choose Package/ })).toHaveLength(1);
  expect(screen.getByRole('link', { name: /Choose Package/ })).toHaveAttribute('href', '/cart?type=package&item=starter&term=1');
  expect(screen.queryByText('Priority setup')).not.toBeInTheDocument();
  expect(screen.queryByText('Hardware')).not.toBeInTheDocument();
  fireEvent.click(screen.getAllByRole('button', { name: 'Show More' })[0]);
  expect(screen.getByText('Priority setup')).toBeInTheDocument();
  expect(screen.getByText('Hardware')).toBeInTheDocument();
  expect(screen.getByLabelText('Excluded')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Show Less' }));
  expect(screen.queryByText('Priority setup')).not.toBeInTheDocument();
  expect(screen.queryByText('Hardware')).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: '1 month' }));
  expect(screen.getByRole('heading', { name: 'Pro' })).toBeInTheDocument();
  expect(screen.getAllByRole('link', { name: /Choose Package/ })).toHaveLength(2);
});

test('marketplace duration tabs are sorted from shortest to longest across units', async () => {
  mockApi({ banners: [], sliders: [{ id: 1, category_name: 'Plans', type: 'package', page_path: '/external/categories/plans', items: [
    { id: 1, name: 'Plan', title: 'Plan', page_path: '/external/packages/plan', durations: ['1 year', '3 week', '2 month', '2 day', '1 month', '1 week'].map((duration) => ({ duration, price: 100 })) },
  ] }] });
  render(<MemoryRouter><ExternalMarketplacePage /></MemoryRouter>);
  const tabs = await screen.findByRole('group', { name: 'Plans duration' });
  expect(Array.from(tabs.querySelectorAll('button'), (button) => button.textContent)).toEqual(['2 day', '1 week', '3 week', '1 month', '2 month', '1 year']);
  expect(screen.getByRole('button', { name: '2 day' })).toHaveAttribute('aria-pressed', 'true');
  expect(screen.getByRole('link', { name: /Choose Package/ })).toHaveAttribute('href', '/cart?type=package&item=plan&term=3');
});

test.each([2, 3])('product slider %s shows product details and navigation beside the category description', async (slider) => {
  const item = { id: 1, type: 'product', name: 'Hosting', short_description: 'Hosting consultation and setup.', price: 2500, preview_price: 2999, tags: 'Hosting', image_url: '/hosting.png', page_path: '/external/products/hosting' };
  mockApi({ banners: [], sliders: [{ id: 1, category_name: 'Digital Essentials', type: 'product', slider, page_path: '/external/categories/digital', description: 'Services for your business.', items: [item, { ...item, id: 2, name: 'Email' }] }] });
  render(<MemoryRouter><ExternalMarketplacePage /></MemoryRouter>);
  const next = await screen.findByRole('button', { name: 'Next Digital Essentials' });
  expect(next.closest('.marketplace-category-bottom')).toHaveTextContent('Services for your business.');
  expect(screen.getByRole('heading', { name: 'Description' })).toBeInTheDocument();
  expect(screen.getAllByRole('link', { name: 'Buy Now' })).toHaveLength(2);
  expect(screen.getAllByRole('link', { name: 'Buy Now' })[0]).toHaveAttribute('href', '/cart?type=product&item=hosting&term=0');
  expect(screen.getAllByRole('link', { name: 'View More' })[0]).toHaveAttribute('href', '/external/products/hosting');
  expect(screen.getAllByText(/€2,999/)[0].tagName).toBe('DEL');
  expect(screen.getByRole('img', { name: 'Hosting' })).toHaveAttribute('src', '/hosting.png');
});


test.each([1, 2, 3])('product layout %s uses active symbols for current and previous prices', async (slider) => {
  mockApi({ banners: [], sliders: [{ id: 1, category_name: 'Products', type: 'product', slider, page_path: '/external/categories/products', items: [
    { id: 1, type: 'product', name: 'Product', page_path: '/external/products/product', price: 1250.5, preview_price: 1500 },
  ] }] });
  const { container } = render(<MemoryRouter><ExternalMarketplacePage /></MemoryRouter>);
  expect(await screen.findByText('€1,250.50')).toBeInTheDocument();
  expect(screen.getByText('€1,500.00').tagName).toBe('DEL');
  expect(container).not.toHaveTextContent('₹');
});

test('package prices retry currency loading without a hardcoded symbol', async () => {
  const catalogue = { banners: [], sliders: [{ id: 1, category_name: 'Plans', type: 'package', page_path: '/external/categories/plans', items: [
    { id: 1, name: 'Plan', page_path: '/external/packages/plan', durations: [{ duration: '1 month', price: 100, preview_price: 150 }] },
  ] }] };
  api.mockImplementation((path) => path === '/currencies/active' ? Promise.reject(new Error('Unavailable')) : Promise.resolve(catalogue));
  const { container } = render(<MemoryRouter><ExternalMarketplacePage /></MemoryRouter>);
  expect(await screen.findByRole('alert')).toHaveTextContent('Unable to load the active currency');
  expect(container).not.toHaveTextContent('₹');
  expect(container).not.toHaveTextContent('€');
  mockApi(catalogue);
  fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
  expect(await screen.findByText('€100.00')).toBeInTheDocument();
  expect(screen.getByText('€150.00').tagName).toBe('DEL');
  expect(container).not.toHaveTextContent('₹');
});
