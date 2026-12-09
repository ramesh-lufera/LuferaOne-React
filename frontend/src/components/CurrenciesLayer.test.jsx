import { render, screen, fireEvent, cleanup, waitFor, within } from '@testing-library/react';
import '@testing-library/jest-dom';
import CurrenciesLayer from './CurrenciesLayer';
import { api } from '../services/api';

jest.mock('../services/api', () => ({ api: jest.fn() }));
jest.mock('@iconify/react/dist/iconify.js', () => ({ Icon: () => null }));
const currencies = [
  { id: 1, name: 'US Dollar', code: 'USD', symbol: '$', type: 'Fiat', active: false, isDefault: true },
  { id: 2, name: 'Euro', code: 'EUR', symbol: '€', type: 'Fiat', active: true, isDefault: false },
  { id: 3, name: 'British Pound', code: 'GBP', symbol: '£', type: 'Fiat', active: false, isDefault: false },
];
beforeEach(() => { api.mockResolvedValue({ data: currencies }); });
afterEach(() => { cleanup(); jest.clearAllMocks(); });

test('switching active currency asks for confirmation and updates the directory after approval', async () => {
  api.mockImplementation((path, options) => Promise.resolve({ data: options?.method === 'PATCH'
    ? currencies.map((currency) => ({ ...currency, active: currency.code === 'GBP' })) : currencies }));
  render(<CurrenciesLayer />);
  fireEvent.click(await screen.findByRole('switch', { name: 'GBP active' }));
  const dialog = await screen.findByRole('dialog', { name: 'Activate currency' });
  expect(within(dialog).getByRole('alert')).toHaveTextContent('All other currencies will be deactivated.');
  expect(api.mock.calls.some(([, options]) => options?.method)).toBe(false);
  fireEvent.click(within(dialog).getByRole('button', { name: 'Activate currency' }));
  await waitFor(() => expect(screen.getByRole('switch', { name: 'GBP active' })).toBeChecked());
  expect(screen.getByRole('switch', { name: 'EUR active' })).not.toBeChecked();
  expect(api).toHaveBeenCalledWith('/currencies/3', expect.objectContaining({ method: 'PATCH', body: JSON.stringify({ active: true }) }));
});

test('cancelling currency activation keeps the previous currency active without a request', async () => {
  render(<CurrenciesLayer />);
  fireEvent.click(await screen.findByRole('switch', { name: 'GBP active' }));
  const dialog = await screen.findByRole('dialog', { name: 'Activate currency' });
  fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));
  expect(screen.getByRole('switch', { name: 'EUR active' })).toBeChecked();
  expect(screen.getByRole('switch', { name: 'GBP active' })).not.toBeChecked();
  expect(api.mock.calls.some(([, options]) => options?.method)).toBe(false);
});

test('saving a new active currency requires confirmation and preserves entered fields on cancel', async () => {
  render(<CurrenciesLayer />);
  await waitFor(() => expect(screen.getByRole('button', { name: 'Add Currency' })).toBeEnabled());
  fireEvent.click(screen.getByRole('button', { name: 'Add Currency' }));
  fireEvent.change(screen.getByLabelText('Currency name'), { target: { value: 'Canadian Dollar' } });
  fireEvent.change(screen.getByLabelText('Code'), { target: { value: 'CAD' } });
  fireEvent.change(screen.getByLabelText('Symbol'), { target: { value: 'C$' } });
  fireEvent.click(screen.getByLabelText('Active'));
  fireEvent.click(screen.getByRole('button', { name: 'Save currency' }));
  const dialog = await screen.findByRole('dialog', { name: 'Activate currency' });
  expect(dialog).toHaveTextContent('Activate CAD as the only active currency?');
  fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));
  expect(screen.getByLabelText('Currency name')).toHaveValue('Canadian Dollar');
  expect(api.mock.calls.some(([, options]) => options?.method)).toBe(false);
  fireEvent.click(screen.getByRole('button', { name: 'Save currency' }));
  const confirmation = await screen.findByRole('dialog', { name: 'Activate currency' });
  fireEvent.click(within(confirmation).getByRole('button', { name: 'Activate currency' }));
  await waitFor(() => expect(api).toHaveBeenCalledWith('/currencies', expect.objectContaining({ method: 'POST', body: expect.stringContaining('"active":true') })));
});

test('activating through the edit form also shows the confirmation', async () => {
  render(<CurrenciesLayer />);
  fireEvent.click(await screen.findByRole('button', { name: 'Edit GBP' }));
  fireEvent.click(screen.getByLabelText('Active'));
  fireEvent.click(screen.getByRole('button', { name: 'Save currency' }));
  const dialog = await screen.findByRole('dialog', { name: 'Activate currency' });
  expect(dialog).toHaveTextContent('Activate GBP as the only active currency?');
  fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));
  expect(api.mock.calls.some(([, options]) => options?.method)).toBe(false);
});

test('failed activation stays in the confirmation popup and can be retried', async () => {
  let attempts = 0;
  api.mockImplementation((path, options) => {
    if (options?.method === 'PATCH') return ++attempts === 1
      ? Promise.reject(new Error('Unable to activate currency.'))
      : Promise.resolve({ data: currencies.map((currency) => ({ ...currency, active: currency.code === 'GBP' })) });
    return Promise.resolve({ data: currencies });
  });
  render(<CurrenciesLayer />);
  fireEvent.click(await screen.findByRole('switch', { name: 'GBP active' }));
  const dialog = await screen.findByRole('dialog', { name: 'Activate currency' });
  fireEvent.click(within(dialog).getByRole('button', { name: 'Activate currency' }));
  expect(await within(dialog).findByText('Unable to activate currency.')).toBeInTheDocument();
  expect(screen.getByRole('switch', { name: 'EUR active' })).toBeChecked();
  fireEvent.click(within(dialog).getByRole('button', { name: 'Activate currency' }));
  await waitFor(() => expect(screen.getByRole('switch', { name: 'GBP active' })).toBeChecked());
});
