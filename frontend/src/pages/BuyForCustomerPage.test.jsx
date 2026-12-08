/* global jest, test, expect */
import '@testing-library/jest-dom';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { useNavigate } from 'react-router-dom';
import { AccessContext } from '../helper/AccessContext';
import { api } from '../services/api';
import BuyForCustomerPage from './BuyForCustomerPage';

jest.mock('@iconify/react', () => ({ Icon: () => null }));
jest.mock('../masterLayout/MasterLayout', () => ({ default: ({ children }) => children, __esModule: true }));
jest.mock('../services/api', () => ({ api: jest.fn() }));
jest.mock('react-router-dom', () => ({ ...jest.requireActual('react-router-dom'), useNavigate: jest.fn() }));

test('submits the required email and password with the optional details and shows the standard success alert', async () => {
  api.mockImplementation(async (path) => {
    if (path === '/users?per_page=50') return { data: [], last_page: 1 };
    if (path === '/settings/marketplace/purchase-catalog') return { categories: [], packages: [], products: [] };
    return { user: { id: 42, user_code: 'U0042', name: 'customer', email: 'customer@example.com' }, email_sent: true };
  });
  render(<MemoryRouter><AccessContext.Provider value={{ modules: ['users', 'marketplace'] }}>
    <BuyForCustomerPage />
  </AccessContext.Provider></MemoryRouter>);

  expect(screen.getByLabelText('Password')).toHaveAttribute('type', 'password');
  expect(screen.getByLabelText('Password')).toBeRequired();
  fireEvent.change(screen.getByLabelText('Create User'), { target: { value: 'customer@example.com' } });
  fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'Example-Password-123' } });
  fireEvent.change(screen.getByLabelText('Business Name'), { target: { value: 'Example Co' } });
  fireEvent.change(screen.getByLabelText('Phone'), { target: { value: '+919876543210' } });
  fireEvent.click(screen.getByRole('button', { name: 'Create User' }));

  const alert = await screen.findByText('User customer created successfully. User ID: U0042');
  expect(alert).toHaveClass('alert-success');
  expect(api).toHaveBeenCalledWith('/users/customer', expect.objectContaining({
    method: 'POST', body: JSON.stringify({
      email: 'customer@example.com', password: 'Example-Password-123', business_name: 'Example Co', phone: '+919876543210',
    }),
  }));
});

test('hands selected customer billing and package duration to checkout', async () => {
  const navigate = jest.fn();
  useNavigate.mockReturnValue(navigate);
  const customer = { id: 42, name: 'Example Customer', email: 'customer@example.com', role: 'user', pincode: '12345' };
  const packageSlug = 'example';
  const responses = {
    '/users?per_page=50': { data: [customer], last_page: 2 },
    '/users?per_page=50&page=2': {
      data: [{ id: 43, name: 'Example Admin', email: 'admin@example.com', role: 'admin' }],
    },
    '/users/42': { user: { ...customer, phone: '1234567890', business_name: 'Example Co' } },
    '/settings/marketplace/purchase-catalog': {
      categories: [{ id: 1, name: 'Hosting', type: 'package' }, { id: 2, name: 'Software', type: 'product' }],
      packages: [{ category_id: 1, name: 'Example package', page_slug: packageSlug, durations: [{ value: 1, unit: 'month' }, { value: 1, unit: 'year' }] }],
      products: [{ category_id: 2, name: 'Example product', page_slug: 'example-product' }],
    },
  };
  api.mockImplementation(async (path) => responses[path]);
  render(<MemoryRouter><AccessContext.Provider value={{ modules: ['users', 'marketplace'] }}>
    <BuyForCustomerPage />
  </AccessContext.Provider></MemoryRouter>);

  const breadcrumb = within(screen.getByRole('navigation', { name: 'Breadcrumb' }));
  expect(breadcrumb.getByRole('link', { name: 'Dashboard' })).toHaveAttribute('href', '/');
  expect(breadcrumb.getByText('Buy For Customer')).toHaveAttribute('aria-current', 'page');
  fireEvent.click(screen.getByRole('button', { name: 'Back' }));
  expect(navigate).toHaveBeenCalledWith('/');

  await screen.findByRole('option', { name: 'Example Customer (customer@example.com)' });
  expect(screen.getByRole('option', { name: 'Example Admin (admin@example.com)' })).toBeInTheDocument();
  fireEvent.change(screen.getByLabelText('Available Users'), { target: { value: '42' } });
  await waitFor(() => expect(screen.getByLabelText('Business Name')).toHaveValue('Example Co'));
  expect(screen.queryByLabelText('Password')).not.toBeInTheDocument();
  fireEvent.change(screen.getByLabelText('Available Users'), { target: { value: '' } });
  expect(screen.getByLabelText('Password')).toBeInTheDocument();
  fireEvent.change(screen.getByLabelText('Available Users'), { target: { value: '42' } });
  await waitFor(() => expect(screen.getByLabelText('Business Name')).toHaveValue('Example Co'));
  expect(screen.getByRole('option', { name: 'Software' })).toBeInTheDocument();
  expect(screen.getByRole('option', { name: 'Example product' })).toBeInTheDocument();
  const cartButton = screen.getByRole('button', { name: 'Go to Cart' });
  fireEvent.change(screen.getByLabelText('All Products'), { target: { value: 'example-product' } });
  expect(cartButton).toBeDisabled();
  fireEvent.change(screen.getByLabelText('All Categories'), { target: { value: '2' } });
  expect(screen.queryByLabelText('All Packages')).not.toBeInTheDocument();
  expect(cartButton).toBeDisabled();
  fireEvent.change(screen.getByLabelText('All Products'), { target: { value: 'example-product' } });
  expect(cartButton).toBeEnabled();
  fireEvent.click(cartButton);
  expect(navigate).toHaveBeenLastCalledWith('/cart', { state: { customerPurchase: expect.objectContaining({
    entries: [{ kind: 'products', filename: 'example-product', selected: 0, addonIds: [] }],
  }) } });
  fireEvent.change(screen.getByLabelText('All Categories'), { target: { value: '1' } });
  expect(cartButton).toBeDisabled();
  expect(screen.queryByLabelText('All Products')).not.toBeInTheDocument();
  expect(screen.getByRole('option', { name: 'Example package (1 Month)' })).toBeInTheDocument();
  const yearlyOption = screen.getByRole('option', { name: 'Example package (1 Year)' });
  fireEvent.change(screen.getByLabelText('All Packages'), { target: { value: yearlyOption.value } });
  expect(screen.queryByLabelText('Package Duration')).not.toBeInTheDocument();
  expect(screen.queryByLabelText('All Add-On Services')).not.toBeInTheDocument();
  fireEvent.click(cartButton);

  expect(navigate).toHaveBeenCalledWith('/cart', { state: { customerPurchase: {
    id: expect.any(String),
    customerId: 42,
    entries: [{ kind: 'packages', filename: 'example', selected: 1, addonIds: [] }],
    billing: expect.objectContaining({ name: customer.name, email: customer.email, postal_code: '12345', business_name: 'Example Co' }),
  } } });
});
