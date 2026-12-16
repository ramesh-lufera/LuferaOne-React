import { apiRequest } from './api';
import { getAuthToken } from './authStorage';

export type CartItem = { kind: 'packages' | 'products'; filename: string; selected: number; addonIds?: number[] };
export type Billing = { name: string; email: string; phone: string; address: string; city: string; state: string; postal_code: string; country: string; business_name: string };
export type CartQuote = { currency: string; subtotal: string; discount: string; tax: string; total: string; items: { key: string; name: string; total: string; is_addon: boolean; duration: { value: number; unit: string } }[] };

export async function cartRequest<T>(path: string, signal: AbortSignal, body?: unknown) {
  const token = await getAuthToken();
  if (!token) throw new Error('Please sign in to continue to cart.');
  return apiRequest<T>(path, { token, signal, ...(body === undefined ? {} : { method: 'POST', body: JSON.stringify(body) }) });
}
export function validateBilling(billing: Billing) {
  for (const field of ['name', 'email', 'phone', 'address', 'city', 'postal_code', 'country'] as const) {
    if (!billing[field].trim()) return `Enter your ${field.replace('_', ' ')}.`;
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(billing.email.trim())) return 'Enter a valid email address.';
  return '';
}

// Keep customer details out of route URLs. The purchase screen owns each draft.
export const customerDrafts = new Map<string, { customerId: number; item: CartItem; billing: Billing }>();
