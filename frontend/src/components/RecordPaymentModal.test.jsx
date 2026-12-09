/* global jest, test, expect */
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import '@testing-library/jest-dom';
import RecordPaymentModal from './RecordPaymentModal';

const fill = () => {
  fireEvent.change(screen.getByLabelText(/Payment Method/), { target: { value: 'Bank Transfer' } });
  fireEvent.change(screen.getByLabelText(/Enter Amount/), { target: { value: '125.50' } });
  fireEvent.change(screen.getByLabelText(/Remarks/), { target: { value: 'Received by bank transfer' } });
};

test('shared payment popup shows the supplied invoice and required fields', () => {
  render(<RecordPaymentModal show invoiceNumber="INV-002" onHide={jest.fn()} />);
  expect(screen.getByRole('dialog', { name: 'Record Payment' })).toBeInTheDocument();
  expect(screen.getByLabelText(/Invoice No/)).toHaveValue('INV-002');
  expect(screen.getByLabelText(/Invoice No/)).toHaveAttribute('readonly');
  for (const label of [/Payment Method/, /Enter Amount/, /Remarks/]) expect(screen.getByLabelText(label)).toBeRequired();
  expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled();
  expect(screen.getByRole('status')).toHaveTextContent('Payment saving is not enabled yet.');
});

test('calls the supplied save handler once and blocks closing while saving', async () => {
  let resolveSave;
  const onSave = jest.fn(() => new Promise((resolve) => { resolveSave = resolve; }));
  const onHide = jest.fn();
  const onSaved = jest.fn();
  render(<RecordPaymentModal show invoiceId={3} invoiceNumber="INV-003" onHide={onHide} onSave={onSave} onSaved={onSaved} />);
  fill();
  fireEvent.click(screen.getByRole('button', { name: 'Save' }));
  expect(onSave).toHaveBeenCalledWith({ invoice_id: 3, payment_method: 'Bank Transfer', amount: '125.50', remarks: 'Received by bank transfer', request_id: expect.any(String) });
  expect(screen.getByRole('button', { name: 'Saving…' })).toBeDisabled();
  expect(screen.getByRole('button', { name: 'Close' })).toBeDisabled();
  fireEvent.submit(screen.getByRole('button', { name: 'Saving…' }).closest('form'));
  expect(onSave).toHaveBeenCalledTimes(1);
  resolveSave({ id: 7 });
  await waitFor(() => expect(onSaved).toHaveBeenCalledWith({ id: 7 }));
  expect(onHide).toHaveBeenCalledTimes(1);
});

test('retains entered values when saving fails and permits a retry', async () => {
  const onHide = jest.fn();
  render(<RecordPaymentModal show invoiceId={4} invoiceNumber="INV-004" onHide={onHide} onSave={jest.fn().mockRejectedValue(new Error('Unable to save payment.'))} />);
  fill();
  fireEvent.click(screen.getByRole('button', { name: 'Save' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('Unable to save payment.');
  expect(screen.getByLabelText(/Enter Amount/)).toHaveValue(125.5);
  expect(screen.getByRole('button', { name: 'Save' })).toBeEnabled();
  expect(onHide).not.toHaveBeenCalled();
});

test('zero balance displays the completion alert inside the popup and blocks submission', () => {
  const onSave = jest.fn();
  render(<RecordPaymentModal show invoiceId={4} invoiceNumber="INV-004" balanceCents={0} onHide={jest.fn()} onSave={onSave} />);
  expect(screen.getByRole('alert')).toHaveTextContent('Full payment completed for this invoice. No balance is due.');
  expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled();
  expect(screen.getByLabelText(/Enter Amount/)).toBeDisabled();
  fireEvent.submit(screen.getByRole('button', { name: 'Save' }).closest('form'));
  expect(onSave).not.toHaveBeenCalled();
});
