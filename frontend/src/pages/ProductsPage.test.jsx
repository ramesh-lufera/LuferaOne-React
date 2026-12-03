/* global jest, test, expect, afterEach */
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';
import '@testing-library/jest-dom';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import ProductsPage from './ProductsPage';
import ProductFormPage from './products/ProductFormPage';
import ProductPage from './products/ProductPage';
import PackagePage from './packages/PackagePage';
import ExternalCategoryPage from './categories/external/ExternalCategoryPage';
import { api } from '../services/api';
import { getToken, hasVerifiedToken, markTokenVerified, saveToken } from '../helper/auth';
import { canAccessPath } from '../helper/moduleAccess';

jest.mock('../helper/auth', () => ({
  apiUrl: '/api', getToken: jest.fn(), hasVerifiedToken: jest.fn(), markTokenVerified: jest.fn(), saveToken: jest.fn(),
}));
jest.mock('../services/api', () => ({ api: jest.fn() }));
// eslint-disable-next-line react/prop-types
jest.mock('../masterLayout/MasterLayout', () => function MasterLayoutStub({ children }) { return <main>{children}</main>; });
jest.mock('@iconify/react', () => ({ Icon: () => null }));
afterEach(() => {
  cleanup();
  getToken.mockReset();
  hasVerifiedToken.mockReset();
  markTokenVerified.mockReset();
  saveToken.mockReset();
  jest.clearAllMocks();
});
const product = { id: 12, name: 'CRM', module: 'Sales', title: 'CRM product', subtitle: 'For teams', description: 'Full description', short_description: 'Short description', category_id: 7, category_name: 'Software', price: '200.00', preview_price: '240.00', duration_value: 30, duration_unit: 'day', tags: 'CRM, software', is_featured: 1, requires_login: 1, inclusions: ['Support'], exclusions: ['Hardware'], gallery_image_urls: [], product_image_url: '/cover.png', breadcrumb_image_url: '/banner.png', page_path: '/products/crm' };
function show(path = '/products') {
  render(<MemoryRouter initialEntries={[path]}><Routes>
    <Route path="/products" element={<ProductsPage />} />
    <Route path="/products/new" element={<ProductFormPage />} />
    <Route path="/product-edit" element={<ProductFormPage />} />
    <Route path="/products/:filename" element={<h1>Saved product page</h1>} />
    <Route path="/external/products/:filename" element={<ProductPage external />} />
    <Route path="/external/packages/:filename" element={<PackagePage external />} />
    <Route path="/external/categories/:filename" element={<ExternalCategoryPage />} />
  </Routes></MemoryRouter>);
}
function mockForm() {
  api.mockImplementation((path, options) => {
    if (options?.method === 'POST') return Promise.resolve({ page_path: '/products/crm', message: 'Saved' });
    if (path === '/products/categories') return Promise.resolve({ categories: [{ id: 7, name: 'Software' }] });
    if (path === '/products/options/taxes') return Promise.resolve({ taxes: [] });
    if (path === '/products/crm') return Promise.resolve({ product });
    return Promise.resolve({ data: [], total: 0, last_page: 1 });
  });
}

test('asks for category and module before opening the product form', async () => {
  mockForm();
  show();
  fireEvent.click(screen.getByRole('button', { name: /Add New Product/ }));
  await screen.findByRole('option', { name: 'Software' });
  fireEvent.change(screen.getByLabelText('Category'), { target: { value: '7' } });
  fireEvent.change(screen.getByLabelText('Module'), { target: { value: 'Sales' } });
  fireEvent.submit(screen.getByRole('button', { name: 'Continue' }).closest('form'));
  expect(await screen.findByLabelText(/Product name/)).toBeInTheDocument();
  expect(screen.getByLabelText(/^Price/)).toBeRequired();
  expect(screen.getByLabelText(/Preview Price/)).toBeRequired();
  expect(screen.getByLabelText(/^Tags/)).toBeRequired();
  expect(screen.getByLabelText('Mark as featured product')).not.toBeChecked();
  expect(screen.getByLabelText('Require login to purchase')).not.toBeChecked();
  expect(screen.queryByLabelText(/^Module/)).not.toBeInTheDocument();
  expect(screen.getByLabelText(/^Category/)).toHaveValue('');
});

test('prefills product fields and submits updates with explicit boolean flags', async () => {
  mockForm();
  show('/product-edit?product=crm');
  expect(await screen.findByLabelText(/Product name/)).toHaveValue('CRM');
  expect(screen.getByLabelText(/^Price/)).toHaveValue(200);
  expect(screen.getByLabelText(/^Tags/)).toHaveValue('CRM, software');
  fireEvent.change(screen.getByLabelText(/^Category/), { target: { value: 'Business software' } });
  fireEvent.click(screen.getByLabelText('Mark as featured product'));
  fireEvent.click(screen.getByLabelText('Require login to purchase'));
  fireEvent.submit(screen.getByRole('button', { name: 'Save Changes' }).closest('form'));
  await waitFor(() => expect(api).toHaveBeenCalledWith('/products/12', expect.objectContaining({ method: 'POST' })));
  const body = api.mock.calls.find(([path, options]) => path === '/products/12' && options?.method === 'POST')[1].body;
  expect(body.get('category')).toBe('Business software');
  expect(body.get('category_id')).toBe('7');
  expect(body.get('_method')).toBe('PUT');
  expect(body.get('is_featured')).toBe('0');
  expect(body.get('requires_login')).toBe('0');
  expect(body.has('product_image')).toBe(false);
  expect(await screen.findByRole('heading', { name: 'Saved product page' })).toBeInTheDocument();
});

test('confirms deletion before sending the request', async () => {
  api.mockImplementation((path, options) => Promise.resolve(options?.method === 'DELETE' ? { message: 'Product deleted successfully.' } : { data: [{ ...product, page_slug: 'crm' }], total: 1, last_page: 1 }));
  show();
  fireEvent.click(await screen.findByRole('button', { name: 'Delete CRM' }));
  expect(api.mock.calls.some(([, options]) => options?.method === 'DELETE')).toBe(false);
  fireEvent.click(screen.getByRole('button', { name: 'Delete Product' }));
  await waitFor(() => expect(api).toHaveBeenCalledWith('/products/12', { method: 'DELETE' }));
});

test('external product shows information without the purchase section', async () => {
  api.mockResolvedValue({ product: { ...product, pricing_locked: true, durations: [], price: null, preview_price: null } });
  show('/external/products/crm');
  const signIn = await screen.findByRole('button', { name: 'Sign-In to See the Products' });
  expect(screen.getByRole('heading', { name: 'Products Pricing Table' })).toBeInTheDocument();
  expect(await screen.findByText('Full description')).toBeInTheDocument();
  expect(screen.queryByRole('link', { name: 'Shop now' })).not.toBeInTheDocument();
  expect(screen.queryByLabelText('Duration')).not.toBeInTheDocument();
  expect(screen.queryByText('₹200.00')).not.toBeInTheDocument();
  fireEvent.click(signIn);
  expect(await screen.findByRole('dialog', { name: 'Sign In' })).toBeInTheDocument();
  expect(screen.getByRole('textbox', { name: 'Email' })).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Close' }));
  await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
});

test('external product shows the pricing table for a verified session', async () => {
  getToken.mockReturnValue('session-token');
  api.mockImplementation(async (path) => {
    if (path === '/user') return { id: 1 };
    if (path === '/external/products/crm') return { product };
    return {};
  });
  show('/external/products/crm');
  expect(await screen.findByRole('link', { name: 'CRM' })).toBeInTheDocument();
  expect(screen.getByRole('heading', { name: 'Products Pricing Table' })).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Sign-In to See the Products' })).not.toBeInTheDocument();
});

test.each([
  ['/external/products/crm', 'Products', 'CRM'],
  ['/external/packages/starter', 'Packages', 'Starter package'],
  ['/external/categories/software', 'Products', 'CRM'],
  ['/external/categories/hosting', 'Packages', 'Starter package'],
])('signing in from %s replaces the pricing prompt with its existing cards', async (path, items, card) => {
  const packageItem = {
    ...product, name: 'Starter', title: 'Starter package', page_path: '/packages/starter',
    durations: [{ value: 1, unit: 'month', price: '200.00' }],
  };
  const category = {
    name: 'Catalog', page_path: path.replace('/external', ''), description: 'Category description',
    inclusions: [], exclusions: [], type: items === 'Products' ? 'product' : 'package',
    ...(items === 'Products'
      ? { products: [{ ...product, page_path: '/external/products/crm' }] }
      : { packages: [{ ...packageItem, page_path: '/external/packages/starter' }] }),
  };
  const pricingRequest = path.includes('/categories/') ? `${path}?include=packages,products&view=page` : path;
  api.mockImplementation(async (request) => {
    if (request !== pricingRequest) return {};
    const signedIn = Boolean(getToken());
    if (path.includes('/categories/')) {
      return { category: signedIn ? category : { ...category, products: undefined, packages: undefined } };
    }
    if (items === 'Products') return { product: signedIn ? product : { ...product, price: null } };
    return { package: signedIn ? packageItem : { ...packageItem, durations: [], pricing_locked: true } };
  });
  saveToken.mockImplementation((token) => getToken.mockReturnValue(token));
  markTokenVerified.mockImplementation(() => hasVerifiedToken.mockReturnValue(true));
  const originalFetch = globalThis.fetch;
  globalThis.fetch = jest.fn(async () => ({ ok: true, json: async () => ({ token: 'session-token' }) }));
  try {
    show(path);
    const prompt = `Sign-In to See the ${items}`;
    fireEvent.click(await screen.findByRole('button', { name: prompt }));
    fireEvent.change(screen.getByRole('textbox', { name: 'Email' }), { target: { value: 'test@example.com' } });
    fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'example-password' } });
    fireEvent.click(screen.getByRole('button', { name: 'Sign In' }));
    expect(await screen.findByRole('link', { name: card })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: `${items} Pricing Table` })).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: prompt })).not.toBeInTheDocument();
    expect(api.mock.calls.filter(([request]) => request === pricingRequest)).toHaveLength(2);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('product permissions apply to listing, forms and dynamic detail routes', () => {
  for (const path of ['/products', '/products/new', '/product-edit', '/products/crm']) {
    expect(canAccessPath({ modules: ['products'] }, path)).toBe(true);
    expect(canAccessPath({ modules: ['packages'] }, path)).toBe(false);
  }
});

test('table displays one row per product and omits price and duration columns', async () => {
  api.mockResolvedValue({ data: [{ ...product, durations: [{ value: 1, unit: 'month', price: '200' }, { value: 1, unit: 'year', price: '2000' }] }], total: 1, last_page: 1 });
  show();
  await screen.findByRole('link', { name: 'Edit CRM' });
  expect(screen.getAllByRole('row')).toHaveLength(2);
  expect(screen.getAllByRole('link', { name: 'Edit CRM' })).toHaveLength(1);
  expect(screen.getAllByRole('columnheader').map((header) => header.textContent)).toEqual(['Name', 'Title', 'Category', 'Module', 'Status', 'Action']);
  expect(screen.getByRole('cell', { name: 'Software' })).toBeInTheDocument();
  expect(screen.getByRole('cell', { name: 'Sales' })).toBeInTheDocument();
});
 
 
test('product add-ons load checked, exclude the current product, and can be cleared', async () => {
  api.mockImplementation((path) => {
    if (path === '/products/categories') return Promise.resolve({ categories: [{ id: 7, name: 'Software' }] });
    if (path === '/products/options/products') return Promise.resolve({ products: [{ id: 4, name: 'Backup', price: '50' }, { id: 12, name: 'CRM', price: '200' }] });
    if (path === '/products/options/taxes') return Promise.resolve({ taxes: [] });
    if (path === '/products/crm') return Promise.resolve({ product: { ...product, addon_product_ids: [4] } });
    return Promise.resolve({ page_path: '/products/crm' });
  });
  show('/product-edit?product=crm');
  const checkbox = await screen.findByRole('checkbox', { name: /Backup/ });
  expect(checkbox).toBeChecked();
  expect(screen.queryByRole('checkbox', { name: /CRM/ })).not.toBeInTheDocument();
  fireEvent.click(checkbox);
  fireEvent.click(screen.getByRole('button', { name: 'Save Changes' }));
  await screen.findByText('Saved product page');
  const body = api.mock.calls.find(([path]) => path === '/products/12')[1].body;
  expect(body.get('addon_product_ids')).toBe('');
  expect(body.getAll('addon_product_ids[]')).toEqual([]);
});
