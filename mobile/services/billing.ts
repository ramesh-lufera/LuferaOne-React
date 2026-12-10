import { ApiError, apiRequest } from './api';
import { getAuthToken } from './authStorage';
import { Subscription, SubscriptionPage, subscriptionRequest } from './subscriptions';

export type Invoice = {
  id: number; invoice_number: string; customer_name: string; customer_address: string;
  customer_email: string; customer_phone: string; issued_on: string; due_on: string;
  total_cents: number; paid_cents: number; balance_cents: number; status: string; notes?: string;
  items: { description: string; quantity: number; unit_price: string; line_total_cents: number; rate_cents?: number; tax_cents?: number }[];
  company?: { full_name?: string; address?: string; city?: string; state?: string; zip_code?: string; country?: string; gstin?: string; website?: string; phone_number?: string };
};
export type InvoiceSummary = Pick<Invoice, 'id' | 'invoice_number' | 'issued_on' | 'total_cents'>;
export type Payment = { service: string; id: number; reference: string; invoice_id: number; invoice_number: string; paid_at: string; amount_cents: number; payment_method: string; remarks: string; title: string };
export type BillingPage<T> = { data: T[]; current_page: number; last_page: number; total: number };
export type Currency = { code: string; symbol: string };

export async function billingRequest<T>(path: string, signal: AbortSignal) {
  const token = await getAuthToken();
  if (!token) throw new Error('Please sign in to view billing.');
  return apiRequest<T>(path, { token, signal });
}
export async function getInvoice(id: number, signal: AbortSignal) {
  return (await billingRequest<{ invoice: Invoice }>(`/invoices/${id}`, signal)).invoice;
}

export async function invoicePage(page: number, signal: AbortSignal): Promise<BillingPage<Invoice>> {
  try {
    const result = await billingRequest<BillingPage<InvoiceSummary>>(`/invoices?page=${page}&per_page=10`, signal);
    return { ...result, data: await Promise.all(result.data.map((invoice) => getInvoice(invoice.id, signal))) };
  } catch (failure) {
    if (!(failure instanceof ApiError) || failure.status !== 403) throw failure;
  }
  // Customers cannot access the administrative invoice index; use their authorized subscriptions.
  const ids = new Set<number>();
  await Promise.all(['active', 'pending', 'inactive'].map(async (status) => {
    let next = 1;
    let last = 1;
    do {
      const result = await subscriptionRequest<SubscriptionPage>(`?status=${status}&page=${next}&per_page=50`, signal);
      for (const record of result.data as (Subscription & { invoice_id?: number | null })[]) if (record.invoice_id) ids.add(record.invoice_id);
      last = result.last_page; next++;
    } while (next <= last);
  }));
  const all = [...ids].sort((a, b) => b - a);
  const data = await Promise.all(all.slice((page - 1) * 10, page * 10).map((id) => getInvoice(id, signal)));
  return { data, current_page: page, last_page: Math.max(1, Math.ceil(all.length / 10)), total: all.length };
}
export function billingMoney(cents: number, currency: Currency) {
  return `${currency.symbol}${new Intl.NumberFormat('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(cents / 100)}`;
}
export function invoiceHtml(invoices: Invoice[], currency: Currency) {
  const escape = (value: unknown) => String(value ?? '').replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]!);
  const money = (value: number) => escape(billingMoney(value, currency));
  const pages = invoices.map((invoice) => `<article><header><h1>${escape(invoice.company?.full_name || 'Invoice')}</h1><p>${escape([invoice.company?.address, invoice.company?.city, invoice.company?.state, invoice.company?.zip_code, invoice.company?.country].filter(Boolean).join(', '))}</p>${invoice.company?.gstin ? `<p>GSTIN: ${escape(invoice.company.gstin)}</p>` : ''}</header><h2>Invoice ${escape(invoice.invoice_number)}</h2><p>Issued: ${escape(invoice.issued_on)} · Due: ${escape(invoice.due_on)}</p><p>Status: ${escape(invoice.status)}</p><h3>Bill To</h3><p>${escape(invoice.customer_name)}<br>${escape(invoice.customer_address)}<br>${escape(invoice.customer_email)}<br>${escape(invoice.customer_phone)}</p><table><thead><tr><th>Item</th><th>Qty</th><th>Rate</th><th>Tax</th><th>Amount</th></tr></thead><tbody>${invoice.items.map((item) => `<tr><td>${escape(item.description)}</td><td>${escape(item.quantity)}</td><td>${money(item.rate_cents ?? Math.round(Number(item.unit_price) * 100))}</td><td>${money(item.tax_cents || 0)}</td><td>${money(item.line_total_cents)}</td></tr>`).join('')}</tbody></table><section><p>Total: <strong>${money(invoice.total_cents)}</strong></p><p>Paid: ${money(invoice.paid_cents)}</p><p>Balance: ${money(invoice.balance_cents)}</p></section>${invoice.notes ? `<p class="notes">${escape(invoice.notes)}</p>` : ''}</article>`).join('');
  return `<!doctype html><html><head><meta charset="utf-8"><title>Invoices</title><style>@page{size:A4;margin:18mm}body{font-family:Arial,sans-serif;color:#20343e;font-size:12px}article{break-after:page}article:last-child{break-after:auto}header{border-bottom:3px solid #009fa5;padding-bottom:10px}h1{color:#00868c}p{line-height:1.6}table{width:100%;border-collapse:collapse;margin:25px 0}th,td{text-align:left;padding:10px 6px;border-bottom:1px solid #dbe5e8}th{background:#eef7f7}tr{break-inside:avoid}section{text-align:right}.notes{white-space:pre-wrap}</style></head><body>${pages}</body></html>`;
}
