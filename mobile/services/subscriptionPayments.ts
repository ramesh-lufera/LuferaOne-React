import { apiRequest } from './api';
import { getAuthToken } from './authStorage';

export const paymentMethods = ['Bank Transfer', 'Direct Pay', 'PayPal'] as const;
export type PaymentMethod = typeof paymentMethods[number];
export type PaymentPayload = { invoice_id: number; payment_method: PaymentMethod; amount: string; remarks: string };

export function paymentValidation(amount: string, remarks: string) {
  if (!/^[0-9]{1,8}(\.[0-9]{1,2})?$/.test(amount.trim()) || Number(amount) <= 0) return 'Enter an amount greater than zero with up to two decimal places.';
  if (!remarks.trim()) return 'Enter remarks for this payment.';
  if (remarks.trim().length > 2000) return 'Remarks must be 2,000 characters or fewer.';
  return '';
}

// Request references are used only for deduplication, never as credentials.
export function newPaymentReference() {
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (character) => {
    const value = Math.floor(Math.random() * 16);
    return (character === 'x' ? value : (value & 3) | 8).toString(16);
  });
}

export async function recordSubscriptionPayment(payload: PaymentPayload, requestId: string, signal: AbortSignal) {
  const token = await getAuthToken();
  if (!token) throw new Error('Please sign in to record a payment.');
  return apiRequest<{ message: string }>('/payments', {
    method: 'POST', token, signal, body: JSON.stringify({ ...payload, request_id: requestId }),
  });
}
