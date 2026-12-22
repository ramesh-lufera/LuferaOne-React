import { apiRequest } from './api';
import { getAuthToken } from './authStorage';
import type { Invoice } from './billing';

export type InvoiceFields = {
  customer_name: string; customer_email: string; customer_phone: string; customer_address: string;
  issued_on: string; due_on: string; notes: string;
};
export type InvoiceLine = { key: string; description: string; quantity: string; unit: string; unit_price: string };
export type InvoicePayload = InvoiceFields & { request_id: string; items: { description: string; quantity: number; unit: string; unit_price: string }[] };
export const canCreateInvoice = (role?: string) => role === 'admin' || role === 'super_admin';
export function invoiceLineCents(item: Pick<InvoiceLine, 'quantity' | 'unit_price'>): number {
  if (!/^[0-9]{1,7}(\.[0-9]{1,2})?$/.test(item.unit_price) || !/^[0-9]+$/.test(item.quantity)) return 0;
  const [whole, fraction = ''] = item.unit_price.split('.');
  return (Number(whole) * 100 + Number(fraction.padEnd(2, '0'))) * Number(item.quantity);
}
function validDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}
export function validateInvoice(fields: InvoiceFields, items: InvoiceLine[]): Record<string, string[]> {
  const errors: Record<string, string[]> = {};
  const add = (key: string, message: string) => { errors[key] = [message]; };
  if (!fields.customer_name.trim()) add('customer_name', 'Enter the customer name.');
  for (const [key, limit] of Object.entries({ customer_name: 255, customer_email: 255, customer_phone: 30, customer_address: 2000, notes: 2000 })) {
    if (fields[key as keyof InvoiceFields].length > limit) add(key, `Use no more than ${limit} characters.`);
  }
  if (fields.customer_email.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(fields.customer_email.trim())) add('customer_email', 'Enter a valid email address.');
  if (!validDate(fields.issued_on)) add('issued_on', 'Enter the issue date as YYYY-MM-DD.');
  if (fields.due_on && (!validDate(fields.due_on) || fields.due_on < fields.issued_on)) add('due_on', 'Enter a valid due date on or after the issue date.');
  if (!items.length || items.length > 100) add('items', 'Add between 1 and 100 items.');
  items.forEach((item, index) => {
    if (!item.description.trim() || item.description.length > 500) add(`items.${index}.description`, 'Enter an item description of up to 500 characters.');
    if (!/^[0-9]+$/.test(item.quantity) || Number(item.quantity) < 1 || Number(item.quantity) > 10000) add(`items.${index}.quantity`, 'Enter a whole quantity from 1 to 10,000.');
    if (item.unit.length > 30) add(`items.${index}.unit`, 'Use no more than 30 characters for units.');
    if (!/^[0-9]{1,7}(\.[0-9]{1,2})?$/.test(item.unit_price)) add(`items.${index}.unit_price`, 'Enter a price from 0 to 9,999,999.99 with at most two decimal places.');
  });
  return errors;
}
export function invoicePayload(fields: InvoiceFields, items: InvoiceLine[], requestId: string): InvoicePayload {
  return { ...fields, request_id: requestId, items: items.map(({ description, quantity, unit, unit_price }) => ({ description, quantity: Number(quantity), unit, unit_price })) };
}
export async function createInvoice(payload: InvoicePayload, signal: AbortSignal): Promise<Invoice> {
  const token = await getAuthToken();
  if (!token) throw new Error('Please sign in to create an invoice.');
  return (await apiRequest<{ invoice: Invoice }>('/invoices', { token, signal, method: 'POST', body: JSON.stringify(payload) })).invoice;
}
