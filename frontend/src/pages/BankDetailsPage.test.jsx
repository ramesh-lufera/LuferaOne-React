/* global jest, test, expect, beforeEach */
/* eslint-disable react/prop-types */
import '@testing-library/jest-dom';
import { render, screen, fireEvent } from '@testing-library/react';
import BankDetailsPage from './BankDetailsPage';
import { api } from '../services/api';
jest.mock('../services/api', () => ({ api: jest.fn() }));
jest.mock('../masterLayout/MasterLayout', () => function Layout({ children }) { return <main>{children}</main>; });
jest.mock('../components/ModulePageHeader', () => function Header({ title }) { return <h1>{title}</h1>; });
const details = { bank_name: 'Example Bank', account_name: 'Lufera', account_number: '00123', branch: 'Main', ifsc_code: '', micr: '', swift_code: '', version: 0 };
beforeEach(() => jest.resetAllMocks());

test('loads and updates bank details without losing leading zeroes', async () => {
  api.mockResolvedValueOnce({ bank_details: details }).mockResolvedValueOnce({ bank_details: { ...details, branch: 'City', version: 1 }, message: 'Bank details updated successfully.' });
  render(<BankDetailsPage />);
  expect(await screen.findByDisplayValue('00123')).toBeInTheDocument();
  fireEvent.change(screen.getByLabelText('Branch'), { target: { value: 'City' } });
  fireEvent.click(screen.getByRole('button', { name: 'Update' }));
  expect(await screen.findByText('Bank details updated successfully.')).toBeInTheDocument();
  expect(JSON.parse(api.mock.calls[1][1].body)).toMatchObject({ account_number: '00123', branch: 'City', version: 0 });
});

test('blocks saving when load fails and supports retry', async () => {
  api.mockRejectedValueOnce(new Error('Unable to load.')).mockResolvedValueOnce({ bank_details: details });
  render(<BankDetailsPage />);
  await screen.findByRole('alert');
  expect(screen.getByLabelText('Bank Name')).toBeDisabled();
  fireEvent.click(screen.getByRole('button', { name: 'Reload saved details' }));
  expect(await screen.findByDisplayValue('Example Bank')).toBeEnabled();
});

test('keeps entered values and shows server validation errors', async () => {
  api.mockResolvedValueOnce({ bank_details: details }).mockRejectedValueOnce(Object.assign(new Error('Invalid details.'), { errors: { account_number: ['Invalid account number.'] } }));
  render(<BankDetailsPage />);
  await screen.findByDisplayValue('00123');
  fireEvent.click(screen.getByRole('button', { name: 'Update' }));
  expect(await screen.findByText('Invalid account number.')).toBeInTheDocument();
  expect(screen.getByLabelText('Account Number')).toHaveValue('00123');
});
