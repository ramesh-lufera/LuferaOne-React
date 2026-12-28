/* global jest, test, expect, afterEach */
import { render, screen, fireEvent, cleanup, within, waitFor } from '@testing-library/react';
import '@testing-library/jest-dom';
import { MemoryRouter } from 'react-router-dom';
import PromotionPage from './PromotionPage';
import { api } from '../services/api';

jest.mock('../services/api', () => ({ api: jest.fn() }));
// eslint-disable-next-line react/prop-types
jest.mock('../masterLayout/MasterLayout', () => function Layout({ children }) { return <main>{children}</main>; });
jest.mock('@iconify/react', () => ({ Icon: () => null }));
afterEach(() => { cleanup(); jest.clearAllMocks(); });
async function openForm() {
  const view = render(<MemoryRouter><PromotionPage /></MemoryRouter>);
  await waitFor(() => expect(screen.getByText('Add New Promo')).toBeEnabled());
  fireEvent.click(screen.getByText('Add New Promo'));
  fireEvent.change(screen.getByLabelText('Promotion Name'), { target: { value: 'Summer sale' } });
  fireEvent.change(screen.getByLabelText('Coupon Code'), { target: { value: 'SUMMER' } });
  fireEvent.change(screen.getByLabelText('Discount'), { target: { value: '10' } });
  fireEvent.change(screen.getByLabelText('Start Date'), { target: { value: '2026-06-01' } });
  fireEvent.change(screen.getByLabelText('End Date'), { target: { value: '2026-06-10' } });
  return view;
}
function save() { fireEvent.submit(screen.getByText('Save Promotion').closest('form')); }

function mockPersistence(catalog = () => Promise.reject(new Error('Unable to load packages'))) {
  let saved = [];
  api.mockImplementation(async (path, options) => {
    if (options?.method === 'POST' || options?.method === 'PUT') {
      const record = JSON.parse(options.body);
      const promotion = {
        ...record,
        id: 1,
        selectedPackages: record.packageIds.includes('2') ? [{ id: 2, name: 'Premium package' }] : [],
        selectedProducts: record.productIds.includes('5') ? [{ id: 5, name: 'CRM product' }] : [],
      };
      saved = [promotion];
      return { promotion };
    }
    if (path === '/promotions') return { data: saved };
    return catalog(path);
  });
}

test('places type before discount, limits percentages and requires strictly increasing dates', async () => {
  mockPersistence(() => Promise.resolve({ data: [{ id: 2, name: 'Premium package' }], last_page: 1 }));
  await openForm();
  expect(screen.queryByLabelText('Add-on Services')).not.toBeInTheDocument();
  expect(screen.getByLabelText('Type').compareDocumentPosition(screen.getByLabelText('Discount')) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  expect(screen.getByLabelText('Discount')).toHaveAttribute('max', '100');
  fireEvent.change(screen.getByLabelText('Discount'), { target: { value: '101' } });
  save();
  expect(screen.getByRole('alert')).toHaveTextContent('up to 100');
  fireEvent.change(screen.getByLabelText('Type'), { target: { value: 'Fixed Amount' } });
  expect(screen.getByLabelText('Discount')).not.toHaveAttribute('max');
  fireEvent.click(screen.getByLabelText('Packages'));
  fireEvent.click(await screen.findByLabelText('Premium package'));
  for (const end of ['2026-06-01', '2026-05-31']) {
    fireEvent.change(screen.getByLabelText('End Date'), { target: { value: end } });
    save();
    expect(screen.getByRole('alert')).toHaveTextContent('End date must be after');
  }
  fireEvent.change(screen.getByLabelText('End Date'), { target: { value: '2026-06-10' } });
  save();
  expect(await screen.findByText('Summer sale')).toBeInTheDocument();
});

test('loads all catalog pages and retains only checked packages and products when editing', async () => {
  mockPersistence((path) => Promise.resolve(path.startsWith('/promotions/options/packages')
    ? { data: [{ id: path.endsWith('page=2') ? 2 : 1, name: path.endsWith('page=2') ? 'Premium package' : 'Basic package' }], last_page: 2 }
    : { data: [{ id: 5, name: 'CRM product' }, { id: 6, name: 'Other product' }], last_page: 1 }));
  const view = await openForm();
  fireEvent.click(screen.getByLabelText('Packages'));
  await screen.findByLabelText('Premium package');
  save();
  expect(screen.getByRole('alert')).toHaveTextContent('Select at least one available item under Packages');
  fireEvent.click(screen.getByLabelText('Premium package'));
  fireEvent.click(screen.getByLabelText('Products'));
  fireEvent.click(await screen.findByLabelText('CRM product'));
  save();
  const created = await screen.findByText('Summer sale');
  expect(created.closest('tr')).toHaveTextContent('Packages: Premium package; Products: CRM product');
  const create = api.mock.calls.find(([, options]) => options?.method === 'POST');
  expect(JSON.parse(create[1].body)).toMatchObject({ packageIds: ['2'], productIds: ['5'] });
  view.unmount();
  render(<MemoryRouter><PromotionPage /></MemoryRouter>);
  const row = (await screen.findByText('Summer sale')).closest('tr');
  expect(row).toHaveTextContent('Packages: Premium package; Products: CRM product');
  expect(row).not.toHaveTextContent('Basic package');
  fireEvent.click(within(row).getByRole('button', { name: 'Edit Summer sale' }));
  expect(await screen.findByLabelText('Premium package')).toBeChecked();
  expect(await screen.findByLabelText('CRM product')).toBeChecked();
  expect(screen.getByLabelText('Other product')).not.toBeChecked();
  fireEvent.click(screen.getByLabelText('Packages'));
  await waitFor(() => expect(screen.queryByText('Loading products…')).not.toBeInTheDocument());
  save();
  expect(screen.getByText('Summer sale').closest('tr')).toHaveTextContent('Products: CRM product');
  await waitFor(() => expect(screen.getByText('Summer sale').closest('tr')).not.toHaveTextContent('Premium package'));
  expect(api).toHaveBeenCalledWith('/promotions/1', expect.objectContaining({ method: 'PUT' }));
});

test('shows catalog failures and prevents saving an unavailable selection', async () => {
  mockPersistence();
  await openForm();
  fireEvent.click(screen.getByLabelText('Packages'));
  await screen.findByText('Unable to load packages');
  save();
  expect(screen.getByText('Wait for packages to load successfully before saving.')).toBeInTheDocument();
  expect(screen.getByText('Save Promotion')).toBeInTheDocument();
});
