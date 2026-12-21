import { render, screen, fireEvent, cleanup, within, waitFor } from '@testing-library/react';
import '@testing-library/jest-dom';
import { MemoryRouter } from 'react-router-dom';
import CartPage from './CartPage';
import { api, mockRequests } from '../services/api';
import { CART_CHECKOUT_SAVED_EVENT, readCart, saveCart } from '../helper/shoppingCart';
jest.mock('../masterLayout/MasterLayout', () => function LayoutStub({ children }) { return <div data-testid="shared-layout">{children}</div>; });
jest.mock('@iconify/react', () => ({ Icon: () => null }));
jest.mock('../services/api', () => {
  const mockRequests = jest.fn();
  return { mockRequests, api: jest.fn((path, ...args) => path === '/currencies/active'
    ? Promise.resolve({ currency: { code: 'USD', symbol: '$' } })
    : mockRequests(path, ...args)) };
});
jest.mock('uuid', () => ({ v4: () => '11111111-1111-4111-8111-111111111111' }));
beforeEach(() => { api.mockImplementation((path, ...args) => path === '/currencies/active' ? Promise.resolve({ currency: { code: 'USD', symbol: '$' } }) : mockRequests(path, ...args)); });
afterEach(() => { cleanup(); jest.clearAllMocks(); localStorage.clear(); });
test('saves a renewal for the selected subscription without changing the regular cart', async () => {
  const regularItem = { kind: 'packages', filename: 'regular-item', selected: 0 };
  saveCart([regularItem]);
  const billing = { name: 'Customer', email: 'customer@example.com', phone: '9876543210', address: 'Main Street', city: 'Chennai', postal_code: '600001', country: 'India' };
  const term = { value: 2, unit: 'year' };
  const data = {
    quote: { currency: 'INR', total: '1000.00', items: [{ kind: 'packages', key: 'packages:hosting', duration: term, base_amount: '1000.00', tax_amount: '0.00', total: '1000.00' }] },
    renewal: { name: 'Hosting', billing, payment_method: 'Bank Transfer', term, version: 'renewal-version', expires_at: '2028-12-31' },
  };
  mockRequests.mockImplementation(async (path) => {
    if (path === '/checkout/bank-details') return { bank_details: null };
    if (path === '/checkout/quote') return data;
    if (path === '/checkout') return { ...data, checkout: { reference: 'RENEWAL-1', total: '1000.00', payment_method: 'Bank Transfer', status: 'unpaid', renewal_applied: true } };
    throw new Error(`Unexpected request: ${path}`);
  });
  render(<MemoryRouter initialEntries={['/cart?renewal=7&value=2&unit=year']}><CartPage /></MemoryRouter>);
  await screen.findByRole('heading', { name: 'Hosting' });
  expect(screen.getByText('2028-12-31')).toBeInTheDocument();
  expect(screen.getByLabelText('Email')).toHaveValue(billing.email);
  fireEvent.click(screen.getByRole('button', { name: 'SAVE BILLING DETAILS' }));
  expect(await screen.findByText(/Subscription renewed/)).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Record Payment' })).not.toBeInTheDocument();
  const [, options] = mockRequests.mock.calls.find(([path]) => path === '/checkout');
  expect(JSON.parse(options.body)).toMatchObject({ renewal: { subscription_id: 7, ...term }, renewal_version: 'renewal-version', billing });
  expect(mockRequests.mock.calls.map(([path]) => path)).not.toContain('/checkout/draft');
  expect(readCart()).toEqual([regularItem]);
});
test('loads selected term, updates totals and removes the item', async () => {
  mockRequests.mockResolvedValue({ package: { name: 'Starter Hosting', durations: [
    { value: 1, unit: 'month', price: '549', preview_price: '599' },
    { value: 1, unit: 'year', price: '2508', preview_price: '5460' },
  ] } });
  render(<MemoryRouter initialEntries={['/cart?type=package&item=starter&term=1']}><CartPage /></MemoryRouter>);
  expect(await screen.findByText('Starter Hosting')).toBeInTheDocument();
  expect(api).toHaveBeenCalledWith('/external/packages/starter', expect.any(Object));
  expect(screen.getByRole('button', { name: /1 year/ })).toHaveAttribute('aria-pressed', 'true');
  fireEvent.click(screen.getByRole('button', { name: /1 month/ }));
  expect(screen.getByText('1 month plan')).toBeInTheDocument();
  expect(within(screen.getByText('Item Total:').parentElement).getByText('$549.00')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('radio', { name: /PayPal/ }));
  expect(screen.getByRole('radio', { name: /PayPal/ })).toBeChecked();
  expect(screen.getByRole('button', { name: 'SAVE BILLING DETAILS' })).toBeEnabled();
  fireEvent.click(screen.getByRole('button', { name: 'Remove Starter Hosting from cart' }));
  expect(await screen.findByText('Your cart is empty')).toBeInTheDocument();
});
test('direct empty cart does not request a catalog item', () => {
  render(<MemoryRouter initialEntries={['/cart']}><CartPage /></MemoryRouter>);
  expect(screen.getByTestId('shared-layout')).toBeInTheDocument();
  expect(screen.getByText('Your cart is empty')).toBeInTheDocument();
  expect(mockRequests).not.toHaveBeenCalled();
});

test('checks out a customer purchase with prefilled billing through the standard cart', async () => {
  const item = { kind: 'packages', filename: 'hosting', selected: 1, addonIds: [] };
  const billing = {
    name: 'Customer', email: 'customer@example.com', phone: '9876543210', address: '1 Main Street',
    city: 'Chennai', postal_code: '600001', country: 'India',
  };
  api.mockImplementation(async (path) => {
    if (path === '/checkout') return { checkout: { reference: 'CUSTOMER-1', total: '200.00', payment_method: 'PayPal' } };
    return { package: { name: 'Hosting', durations: [
      { value: 1, unit: 'month', price: '100' }, { value: 1, unit: 'year', price: '200' },
    ] } };
  });
  render(<MemoryRouter initialEntries={[{
    pathname: '/cart', state: { customerPurchase: { id: 'customer-order', customerId: 42, entries: [item], billing } },
  }]}><CartPage /></MemoryRouter>);
  await screen.findByRole('heading', { name: 'Hosting' });
  expect(screen.getByText('1 year plan')).toBeInTheDocument();
  expect(screen.getByLabelText('Email')).toHaveValue(billing.email);
  fireEvent.click(screen.getByRole('radio', { name: 'PayPal' }));
  fireEvent.click(screen.getByRole('button', { name: 'SAVE BILLING DETAILS' }));
  await screen.findByText(/Reference: CUSTOMER-1/);
  const [, options] = api.mock.calls.find(([path]) => path === '/checkout');
  expect(JSON.parse(options.body)).toMatchObject({ items: [item], billing, payment_method: 'PayPal', customer_id: 42 });
});
 
test.each([
  ['exclusive', '100.00', '18.00', '118.00', '$118.00'],
  ['inclusive', '84.75', '15.25', '100.00', '$100.00'],
])('uses package %s tax and updates it when the term changes', async (type, base, tax, total, displayedTotal) => {
  mockRequests.mockResolvedValue({ package: { name: 'Taxed Hosting', tax: { name: 'GST', rate: '18.00', type }, durations: [
    { value: 1, unit: 'month', price: '100', base_amount: base, tax_amount: tax, total_amount: total },
    { value: 1, unit: 'year', price: '200', base_amount: String(Number(base) * 2), tax_amount: String(Number(tax) * 2), total_amount: String(Number(total) * 2) },
  ] } });
  render(<MemoryRouter initialEntries={['/cart?type=package&item=taxed']}><CartPage /></MemoryRouter>);
  await screen.findByText('Taxed Hosting');
  const taxLine = screen.getByText(type === 'inclusive' ? 'Tax: GST (18%, included):' : 'Tax: GST (18%):').parentElement;
  expect(within(taxLine).getByText(`$${tax}`)).toBeInTheDocument();
  const totalLine = screen.getByText('Grand Total:').parentElement;
  expect(within(totalLine).getByText(displayedTotal)).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: /1 year/ }));
  expect(within(taxLine).getByText(`$${(Number(tax) * 2).toFixed(2)}`)).toBeInTheDocument();
  expect(within(totalLine).getByText(`$${(Number(total) * 2).toFixed(2)}`)).toBeInTheDocument();
});

test('does not add tax when the package has no applied tax', async () => {
  mockRequests.mockResolvedValue({ package: { name: 'Untaxed Hosting', tax: null, durations: [{ value: 1, unit: 'month', price: '100' }] } });
  render(<MemoryRouter initialEntries={['/cart?type=package&item=untaxed']}><CartPage /></MemoryRouter>);
  await screen.findByText('Untaxed Hosting');
  expect(within(screen.getByText('Tax: Tax:').parentElement).getByText('$0.00')).toBeInTheDocument();
  expect(within(screen.getByText('Grand Total:').parentElement).getByText('$100.00')).toBeInTheDocument();
});

test('persists multiple packages, their terms and tax-inclusive grand total across navigation', async () => {
  mockRequests.mockImplementation((path) => Promise.resolve({ package: path.endsWith('/first') ? {
    name: 'First Package', tax: { name: 'GST', rate: '18', type: 'exclusive' }, durations: [
      { value: 1, unit: 'month', price: '100', base_amount: '100', tax_amount: '18', total_amount: '118' },
      { value: 1, unit: 'year', price: '200', base_amount: '200', tax_amount: '36', total_amount: '236' },
    ],
  } : { name: 'Second Package', durations: [{ value: 1, unit: 'month', price: '50' }] } }));
  const open = (url) => render(<MemoryRouter initialEntries={[url]}><CartPage /></MemoryRouter>);
  let view = open('/cart?type=package&item=first');
  await screen.findByRole('heading', { name: 'First Package' });
  fireEvent.click(screen.getByRole('button', { name: /1 year/ }));
  view.unmount();
  view = open('/cart?type=package&item=second');
  await screen.findByRole('heading', { name: 'Second Package' });
  await screen.findByRole('heading', { name: 'First Package' });
  expect(within(screen.getByText('Grand Total:').parentElement).getByText('$286.00')).toBeInTheDocument();
  expect(within(screen.getByRole('region', { name: 'First Package' })).getByRole('button', { name: /1 year/ })).toHaveAttribute('aria-pressed', 'true');
  view.unmount();
  view = open('/cart');
  await screen.findByRole('heading', { name: 'First Package' });
  await screen.findByRole('heading', { name: 'Second Package' });
  expect(within(screen.getByText('Grand Total:').parentElement).getByText('$286.00')).toBeInTheDocument();
  fireEvent.click(within(screen.getByRole('region', { name: 'First Package' })).getByRole('button', { name: /1 month/ }));
  expect(within(screen.getByText('Grand Total:').parentElement).getByText('$168.00')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Remove First Package from cart' }));
  await waitFor(() => expect(within(screen.getByText('Grand Total:').parentElement).getByText('$50.00')).toBeInTheDocument());
  view.unmount();
  open('/cart');
  await screen.findByRole('heading', { name: 'Second Package' });
  expect(screen.queryByRole('heading', { name: 'First Package' })).not.toBeInTheDocument();
});

test('adding the same package updates its term without duplicating it', async () => {
  mockRequests.mockResolvedValue({ package: { name: 'Hosting', durations: [
    { value: 1, unit: 'month', price: '100' }, { value: 1, unit: 'year', price: '200' },
  ] } });
  const first = render(<MemoryRouter initialEntries={['/cart?item=hosting']}><CartPage /></MemoryRouter>);
  await screen.findByRole('heading', { name: 'Hosting' });
  first.unmount();
  render(<MemoryRouter initialEntries={['/cart?item=hosting&term=1']}><CartPage /></MemoryRouter>);
  await screen.findByRole('heading', { name: 'Hosting' });
  expect(screen.getAllByRole('region', { name: 'Hosting' })).toHaveLength(1);
  expect(within(screen.getByText('Grand Total:').parentElement).getByText('$200.00')).toBeInTheDocument();
});

test('does not show a partial grand total when a saved package fails to load', async () => {
  localStorage.setItem('lufera-shopping-cart', JSON.stringify([
    { kind: 'packages', filename: 'missing', selected: 0 },
    { kind: 'packages', filename: 'available', selected: 0 },
  ]));
  mockRequests.mockImplementation((path) => path.endsWith('/missing') ? Promise.reject(new Error('Not found')) : Promise.resolve({ package: { name: 'Available Package', durations: [{ price: '100', value: 1, unit: 'month' }] } }));
  render(<MemoryRouter initialEntries={['/cart']}><CartPage /></MemoryRouter>);
  await screen.findByRole('alert');
  await screen.findByRole('heading', { name: 'Available Package' });
  expect(within(screen.getByText('Grand Total:').parentElement).getByText('Unavailable until all items load')).toBeInTheDocument();
});

test.each(['packages', 'products'])('selects add-ons for %s and persists their tax-inclusive totals', async (kind) => {
  mockRequests.mockResolvedValue({ [kind === 'packages' ? 'package' : 'product']: { name: 'Hosting', durations: [{ value: 1, unit: 'month', price: '100' }],
    addon_products: [{ id: 7, name: 'Backup', price: '50', total_amount: '59', duration_value: 1, duration_unit: 'month' }],
  } });
  const open = () => render(<MemoryRouter initialEntries={['/cart']}><CartPage /></MemoryRouter>);
  localStorage.setItem('lufera-shopping-cart', JSON.stringify([{ kind, filename: 'hosting', selected: 0 }]));
  const view = open();
  fireEvent.click(await screen.findByRole('checkbox'));
  expect(within(screen.getByText('Grand Total:').parentElement).getByText('$159.00')).toBeInTheDocument();
  expect(screen.getByText('Add-on: Backup')).toBeInTheDocument();
  view.unmount();
  open();
  expect(await screen.findByRole('checkbox')).toBeChecked();
  fireEvent.click(screen.getByRole('checkbox'));
  expect(within(screen.getByText('Grand Total:').parentElement).getByText('$100.00')).toBeInTheDocument();
});

const fillBilling = () => {
  for (const [label, value] of [['Full name', 'Customer'], ['Email', 'customer@example.com'], ['Phone', '9876543210'], ['Billing address', '1 Main Street'], ['City', 'Chennai'], ['Postal code', '600001'], ['Country', 'India']]) {
    fireEvent.change(screen.getByLabelText(label), { target: { value } });
  }
};

test('applies a promo to eligible items, updates the total and clears it when the cart changes', async () => {
  mockRequests.mockImplementation((path) => Promise.resolve(path === '/checkout/quote' ? { quote: {
    promo_code: 'SAVE10', subtotal: '100.00', discount: '10.00', total: '90.00',
    items: [{ key: 'packages:hosting', discount: '10.00', total: '90.00' }],
  } } : { package: { name: 'Hosting', durations: [{ value: 1, unit: 'month', price: '100' }, { value: 1, unit: 'year', price: '200' }] } }));
  render(<MemoryRouter initialEntries={['/cart?item=hosting']}><CartPage /></MemoryRouter>);
  await screen.findByRole('heading', { name: 'Hosting' });
  fireEvent.change(screen.getByLabelText('Promo code'), { target: { value: 'SAVE10' } });
  fireEvent.click(screen.getByRole('button', { name: 'APPLY' }));
  await screen.findByText(/SAVE10 applied to eligible items/);
  expect(within(screen.getByText('Grand Total:').parentElement).getByText('$90.00')).toBeInTheDocument();
  expect(JSON.parse(api.mock.calls.find(([path]) => path === '/checkout/quote')[1].body).promo_code).toBe('SAVE10');
  fireEvent.click(screen.getByRole('button', { name: /1 year/ }));
  expect(screen.getByRole('alert')).toHaveTextContent('Apply the promo code again');
  expect(within(screen.getByText('Grand Total:').parentElement).getByText('$200.00')).toBeInTheDocument();
});

test('shows invalid promo errors and saves billing and method without payment processing', async () => {
  mockRequests.mockImplementation((path) => {
    if (path === '/checkout/quote') return Promise.reject(Object.assign(new Error('Invalid'), { errors: { promo_code: ['This code does not apply.'] } }));
    if (path === '/checkout') return Promise.resolve({ checkout: { reference: 'CHECKOUT-1', status: 'unpaid', payment_method: 'PayPal', total: '100.00' } });
    return Promise.resolve({ package: { name: 'Hosting', durations: [{ value: 1, unit: 'week', price: '100' }] } });
  });
  render(<MemoryRouter initialEntries={['/cart?item=hosting']}><CartPage /></MemoryRouter>);
  await screen.findByRole('heading', { name: 'Hosting' });
  expect(screen.queryByRole('group', { name: 'Choose your term' })).not.toBeInTheDocument();
  expect(screen.getByText('1 week plan')).toBeInTheDocument();
  fireEvent.change(screen.getByLabelText('Promo code'), { target: { value: 'BAD' } });
  fireEvent.click(screen.getByRole('button', { name: 'APPLY' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('This code does not apply.');
  fireEvent.click(screen.getByRole('button', { name: 'CLEAR' }));
  fillBilling();
  fireEvent.click(screen.getByRole('radio', { name: 'PayPal' }));
  fireEvent.click(screen.getByRole('button', { name: 'SAVE BILLING DETAILS' }));
  await screen.findByText(/Reference: CHECKOUT-1/);
  const [, request] = api.mock.calls.find(([path]) => path === '/checkout');
  expect(request.headers['X-Checkout-Source']).toBe('web-cart');
  const payload = JSON.parse(request.body);
  expect(payload.payment_method).toBe('PayPal');
  expect(payload.billing.email).toBe('customer@example.com');
  expect(payload.items[0].filename).toBe('hosting');
  expect(payload).not.toHaveProperty('total');
  expect(screen.getByRole('button', { name: 'DETAILS SAVED' })).toBeDisabled();
});

test('retains billing details and uses the same request key when retrying a failed save', async () => {
  const onSaved = jest.fn();
  window.addEventListener(CART_CHECKOUT_SAVED_EVENT, onSaved);
  let saves = 0;
  mockRequests.mockImplementation((path) => {
    if (path === '/checkout') {
      saves += 1;
      return saves === 1 ? Promise.reject(new Error('Please retry.')) : Promise.resolve({ checkout: { reference: 'RETRY-1', total: '100', payment_method: 'Bank Transfer' } });
    }
    return Promise.resolve({ package: { name: 'Hosting', durations: [{ value: 1, unit: 'month', price: '100' }] } });
  });
  render(<MemoryRouter initialEntries={['/cart?item=hosting']}><CartPage /></MemoryRouter>);
  await screen.findByRole('heading', { name: 'Hosting' });
  fillBilling();
  fireEvent.click(screen.getByRole('button', { name: 'SAVE BILLING DETAILS' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('Please retry.');
  expect(onSaved).not.toHaveBeenCalled();
  expect(screen.getByLabelText('Email')).toHaveValue('customer@example.com');
  fireEvent.click(screen.getByRole('button', { name: 'SAVE BILLING DETAILS' }));
  await screen.findByText(/Reference: RETRY-1/);
  window.removeEventListener(CART_CHECKOUT_SAVED_EVENT, onSaved);
  expect(onSaved).toHaveBeenCalledTimes(1);
  const bodies = api.mock.calls.filter(([path]) => path === '/checkout').map(([, options]) => JSON.parse(options.body));
  expect(bodies[0].request_key).toBe(bodies[1].request_key);
});

test('continues a saved pending subscription with billing details and saves the same plan', async () => {
  mockRequests.mockImplementation((path) => {
    if (path === '/subscriptions/7/cart') return Promise.resolve({ item: { kind: 'packages', filename: 'hosting', selected: 0, addonIds: [] }, billing: { name: 'Customer', business_name: 'Example Business', email: 'customer@example.com', phone: '9876543210', address: '1 Main Street', city: 'Chennai', postal_code: '600001', country: 'India' }, payment_method: 'Direct Pay', promo_code: null });
    if (path === '/checkout') return Promise.resolve({ checkout: { reference: 'RESUMED-1', total: '100.00', payment_method: 'Direct Pay' } });
    return Promise.resolve({ package: { name: 'Hosting', durations: [{ value: 1, unit: 'month', price: '100' }] } });
  });
  render(<MemoryRouter initialEntries={['/cart?subscription=7']}><CartPage /></MemoryRouter>);
  await screen.findByRole('heading', { name: 'Hosting' });
  expect(screen.getByLabelText('Business name (optional)')).toHaveValue('Example Business');
  expect(screen.getByRole('radio', { name: 'Direct Pay' })).toBeChecked();
  fireEvent.click(screen.getByRole('button', { name: 'SAVE BILLING DETAILS' }));
  await screen.findByText(/Reference: RESUMED-1/);
  expect(JSON.parse(api.mock.calls.find(([path]) => path === '/checkout')[1].body).resume_subscription_id).toBe(7);
});

test('removing a resumed plan clears the cart and its pending subscription', async () => {
  const item = { kind: 'products', filename: 'backup', selected: 0 };
  mockRequests.mockImplementation((path) => {
    if (path === '/subscriptions/42/cart') return Promise.resolve({ item, billing: {}, payment_method: 'Bank Transfer' });
    if (path === '/external/products/backup') return Promise.resolve({ product: { name: 'Backup', price: '50', duration_value: 1, duration_unit: 'month' } });
    return Promise.resolve({});
  });
  render(<MemoryRouter initialEntries={['/cart?subscription=42']}><CartPage /></MemoryRouter>);
  fireEvent.click(await screen.findByRole('button', { name: 'Remove Backup from cart' }));
  expect(await screen.findByText('Your cart is empty')).toBeInTheDocument();
  expect(api).toHaveBeenCalledWith('/checkout/remove', expect.objectContaining({ method: 'POST', body: JSON.stringify({ kind: 'products', filename: 'backup', subscription_id: 42 }) }));
  expect(JSON.parse(localStorage.getItem('lufera-shopping-cart'))).toEqual([]);
  expect(screen.queryByText(/Continuing your pending subscription/)).not.toBeInTheDocument();
});

test('a failed pending-plan removal keeps the cart item available for retry', async () => {
  localStorage.setItem('lufera-shopping-cart', JSON.stringify([{ kind: 'packages', filename: 'hosting', selected: 0 }]));
  mockRequests.mockImplementation((path) => {
    if (path === '/checkout/remove') return Promise.reject(new Error('Unable to remove pending plan.'));
    return Promise.resolve({ package: { name: 'Hosting', durations: [{ value: 1, unit: 'month', price: '100' }] } });
  });
  render(<MemoryRouter initialEntries={['/cart']}><CartPage /></MemoryRouter>);
  fireEvent.click(await screen.findByRole('button', { name: 'Remove Hosting from cart' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('Unable to remove pending plan.');
  expect(screen.getByRole('heading', { name: 'Hosting' })).toBeInTheDocument();
  expect(JSON.parse(localStorage.getItem('lufera-shopping-cart'))).toHaveLength(1);
});

test('bank transfer shows saved bank details and hides them for other payment methods', async () => {
  mockRequests.mockImplementation((path) => Promise.resolve(path === '/checkout/bank-details' ? { bank_details: { bank_name: 'HDFC', account_name: 'Example Business', account_number: '00123456789', branch: 'Trichy', ifsc_code: 'HDFC0001234' } } : { product: { name: 'Hosting', price: '100', duration_value: 1, duration_unit: 'month' } }));
  localStorage.setItem('lufera-shopping-cart', JSON.stringify([{ kind: 'products', filename: 'hosting', selected: 0 }]));
  render(<MemoryRouter initialEntries={['/cart']}><CartPage /></MemoryRouter>);
  expect(await screen.findByRole('table', { name: 'Bank account details' })).toBeInTheDocument();
  fireEvent.click(screen.getByRole('radio', { name: 'PayPal' }));
  expect(screen.queryByRole('table', { name: 'Bank account details' })).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('radio', { name: 'Bank Transfer' }));
  expect(await screen.findByText('00123456789')).toBeInTheDocument();
});

test('uses the configured symbol throughout the cart and saved confirmation', async () => {
  api.mockImplementation((path, ...args) => path === '/currencies/active' ? Promise.resolve({ currency: { code: 'EUR', symbol: '€' } }) : mockRequests(path, ...args));
  mockRequests.mockImplementation((path) => {
    if (path === '/checkout/quote') return Promise.resolve({ quote: { promo_code: 'SAVE10', subtotal: '177', discount: '10', total: '167', items: [{ key: 'packages:hosting', discount: '10', total: '167' }] } });
    if (path === '/checkout') return Promise.resolve({ checkout: { reference: 'EURO-1', total: '167', payment_method: 'Bank Transfer' } });
    return Promise.resolve({ package: { name: 'Euro Hosting', tax: { name: 'VAT', rate: '18', type: 'exclusive' }, durations: [
      { value: 1, unit: 'month', price: '100', preview_price: '150', base_amount: '100', tax_amount: '18', total_amount: '118' },
      { value: 1, unit: 'year', price: '200', preview_price: '250', base_amount: '200', tax_amount: '36', total_amount: '236' },
    ], addon_products: [{ id: 7, name: 'Backup', price: '50', total_amount: '59', duration_value: 1, duration_unit: 'month' }] } });
  });
  const { container } = render(<MemoryRouter initialEntries={['/cart?item=hosting']}><CartPage /></MemoryRouter>);
  await screen.findByRole('heading', { name: 'Euro Hosting' });
  expect(screen.getByRole('button', { name: /1 month/ })).toHaveTextContent('€100.00€150.00');
  expect(screen.getByText('€59.00')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('checkbox'));
  expect(within(screen.getByText('Tax: VAT (18%):').parentElement).getByText('€18.00')).toBeInTheDocument();
  expect(within(screen.getByText('Grand Total:').parentElement).getByText('€177.00')).toBeInTheDocument();
  fireEvent.change(screen.getByLabelText('Promo code'), { target: { value: 'SAVE10' } });
  fireEvent.click(screen.getByRole('button', { name: 'APPLY' }));
  await screen.findByText(/SAVE10 applied/);
  expect(within(screen.getByText('Promo: SAVE10').parentElement).getByText('−€10.00')).toBeInTheDocument();
  expect(within(screen.getByText('Grand Total:').parentElement).getByText('€167.00')).toBeInTheDocument();
  fillBilling();
  fireEvent.click(screen.getByRole('button', { name: 'SAVE BILLING DETAILS' }));
  expect(await screen.findByText(/Reference: EURO-1/)).toHaveTextContent('Total: €167.00');
  expect(container).not.toHaveTextContent('₹');
  expect(container).not.toHaveTextContent('$');
});

test('retries currency loading without displaying a hardcoded symbol', async () => {
  let attempts = 0;
  api.mockImplementation((path, ...args) => path !== '/currencies/active' ? mockRequests(path, ...args) : ++attempts === 1 ? Promise.reject(new Error('Currency unavailable')) : Promise.resolve({ currency: { code: 'USD', symbol: '$' } }));
  mockRequests.mockResolvedValue({ package: { name: 'Hosting', price: '100' } });
  render(<MemoryRouter initialEntries={['/cart?item=hosting']}><CartPage /></MemoryRouter>);
  expect(await screen.findByRole('alert')).toHaveTextContent('Unable to load the active currency');
  expect(within(screen.getByText('Grand Total:').parentElement).getByText('—')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
  await waitFor(() => expect(within(screen.getByText('Grand Total:').parentElement).getByText('$100.00')).toBeInTheDocument());
});

test('finishes account cart writes before checkout so a late draft cannot restore checked-out items', async () => {
  let finishDraft;
  mockRequests.mockImplementation((path) => {
    if (path === '/checkout/draft') return new Promise((resolve) => { finishDraft = resolve; });
    if (path === '/checkout') return Promise.resolve({ checkout: { reference: 'ORDERED-1', total: '100', payment_method: 'Bank Transfer' } });
    return Promise.resolve({ package: { name: 'Hosting', price: '100' } });
  });
  render(<MemoryRouter initialEntries={['/cart?item=hosting']}><CartPage /></MemoryRouter>);
  await screen.findByRole('heading', { name: 'Hosting' });
  await waitFor(() => expect(finishDraft).toBeDefined());
  expect(api.mock.calls.find(([path]) => path === '/checkout/draft')[1]).not.toHaveProperty('signal');
  fillBilling();
  fireEvent.click(screen.getByRole('button', { name: 'SAVE BILLING DETAILS' }));
  expect(api.mock.calls.some(([path]) => path === '/checkout')).toBe(false);
  finishDraft({});
  await screen.findByText(/Reference: ORDERED-1/);
});
