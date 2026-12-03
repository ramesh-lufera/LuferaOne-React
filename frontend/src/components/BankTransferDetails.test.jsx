/* global jest, test, expect, afterEach */
import { render, screen, cleanup, fireEvent } from '@testing-library/react';
import '@testing-library/jest-dom';
import BankTransferDetails from './BankTransferDetails';
import { api } from '../services/api';
jest.mock('../services/api', () => ({ api: jest.fn() }));
afterEach(() => { cleanup(); jest.resetAllMocks(); });
const bank = { bank_name: 'HDFC', account_name: 'Example Business', account_number: '00123456789', branch: 'Trichy', ifsc_code: 'HDFC0001234', micr: '001234567', swift_code: 'HDFCINBB' };

test('shows saved account and routing details with leading zeros intact', async () => {
  api.mockResolvedValue({ bank_details: bank });
  render(<BankTransferDetails />);
  expect(await screen.findByRole('table', { name: 'Bank account details' })).toBeInTheDocument();
  for (const value of Object.values(bank)) expect(screen.getByText(value)).toBeInTheDocument();
  expect(screen.getByText('Please let us know!')).toBeInTheDocument();
});

test('shows an error with retry instead of account details when loading fails', async () => {
  api.mockRejectedValueOnce(new Error('Unable to load bank details.')).mockResolvedValue({ bank_details: bank });
  render(<BankTransferDetails />);
  expect(await screen.findByRole('alert')).toHaveTextContent('Unable to load bank details.');
  fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
  expect(await screen.findByText('00123456789')).toBeInTheDocument();
});
