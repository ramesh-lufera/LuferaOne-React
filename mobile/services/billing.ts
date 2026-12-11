import { ApiError, apiRequest } from './api';
import { getAuthToken } from './authStorage';
import { Subscription, SubscriptionPage, subscriptionRequest } from './subscriptions';

export type Invoice = {
  id: number; invoice_number: string; customer_name: string; customer_address: string;
  customer_email: string; customer_phone: string; issued_on: string; due_on: string;
  total_cents: number; paid_cents: number; balance_cents: number; status: string; notes?: string; payment_method?: string; company_logo_url?: string | null; invoice_settings_logo_url?: string | null;
  items: { description: string; quantity: number; unit_price: string; line_total_cents: number; rate_cents?: number; tax_cents?: number; unit?: string }[];
  company?: { full_name?: string; email?: string; address?: string; city?: string; state?: string; zip_code?: string; country?: string; gstin?: string; website?: string; phone_number?: string; phone_country_code?: string; site_title?: string };
};
export type InvoiceSummary = Pick<Invoice, 'id' | 'invoice_number' | 'issued_on' | 'total_cents'>;
export type Payment = { service: string; id: number; reference: string; invoice_id: number; invoice_number: string; paid_at: string; amount_cents: number; payment_method: string; remarks: string; title: string; payer?: { name: string; business_name?: string | null; address?: string | null; email?: string | null; phone?: string | null } };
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
export function amountInWords(cents: number): string {
  const small = ['Zero', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen'];
  const tens = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];
  function words(value: number): string {
    if (value < 20) return small[value];
    if (value < 100) return `${tens[Math.floor(value / 10)]}${value % 10 ? ` ${small[value % 10]}` : ''}`;
    for (const [size, label] of [[10000000, 'Crore'], [100000, 'Lakh'], [1000, 'Thousand'], [100, 'Hundred']] as const) {
      if (value >= size) return `${words(Math.floor(value / size))} ${label}${value % size ? ` ${words(value % size)}` : ''}`;
    }
    return '';
  }
  const value = Math.max(0, Math.round(Number(cents) || 0));
  return `${words(Math.floor(value / 100))}${value % 100 ? ` and ${words(value % 100)} Paise` : ''} Only`;
}

export function invoiceHtml(invoices: Invoice[], currency: Currency) {
  const escape = (value: unknown) => String(value ?? '').replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]!);
  const money = (value: number) => escape(billingMoney(Number(value || 0), currency));
  const date = (value: string) => /^\d{4}-\d{2}-\d{2}/.test(value || '') ? value.slice(0, 10).split('-').reverse().join('/') : '—';
  const image = (url: string | null | undefined, alt: string) => url && /^(https?:\/\/|data:image\/(png|jpeg|webp);base64,)/i.test(url) ? `<img src="${escape(url)}" alt="${alt}">` : '';
  const pages = invoices.map(invoice => {
    const company = invoice.company || {};
    const address = [company.address, company.city, company.state, company.zip_code, company.country].filter(Boolean).join(', ');
    const paid = Number(invoice.paid_cents || 0);
    const balance = invoice.balance_cents ?? Math.max(0, invoice.total_cents - paid);
    const notes = (invoice.notes || '').split(/\r?\n/).filter(line => !line.trimStart().startsWith('Subscription:')).join('\n').trim();
    return `<article>
      <header class="invoice-paper-header"><div class="invoice-paper-logo">${image(invoice.company_logo_url, 'Company logo') || `<strong>${escape(company.full_name || 'Invoice')}</strong>`}</div>
        <div class="invoice-company"><h2>${escape(company.full_name || 'Company details not configured')}</h2>${address ? `<p>${escape(address)}</p>` : ''}${company.phone_number ? `<p>${escape(company.phone_country_code || '')} ${escape(company.phone_number)}</p>` : ''}${company.website ? `<p>${escape(company.website)}</p>` : ''}${company.gstin ? `<p>GSTIN: ${escape(company.gstin)}</p>` : ''}</div></header>
      <div class="invoice-paper-heading"><span>${Number(balance) === 0 ? 'Tax Invoice' : 'Proforma Invoice'}</span></div>
      <div class="invoice-parties"><div class="invoice-bill-to"><p>Bill To:</p><strong>${escape(invoice.customer_name)}</strong><p class="invoice-address">${escape(invoice.customer_address)}</p>${invoice.customer_email ? `<p>${escape(invoice.customer_email)}</p>` : ''}${invoice.customer_phone ? `<p>${escape(invoice.customer_phone)}</p>` : ''}</div>
      <dl class="invoice-meta">${[['Invoice#', invoice.invoice_number], ['Invoice Date', date(invoice.issued_on)], ['Terms', invoice.payment_method || '—'], ['Status', invoice.status || 'Pending'], ...(invoice.due_on ? [['Due Date', date(invoice.due_on)]] : [])].map(([label, value]) => `<div><dt>${label}</dt><dd>${escape(value)}</dd></div>`).join('')}</dl></div>
      <div class="invoice-line-scroll"><table class="invoice-line-table"><thead><tr><th>S.No</th><th>Item</th><th>Rate</th><th>Tax</th><th>Amount</th></tr></thead><tbody>${invoice.items.map((item, index) => `<tr><td>${index + 1}</td><td>${escape(item.description)}${item.quantity > 1 ? `<small class="invoice-item-quantity">Qty: ${escape(item.quantity)}${item.unit ? ` ${escape(item.unit)}` : ''}</small>` : ''}</td><td>${money(item.rate_cents ?? Math.round(Number(item.unit_price) * 100))}</td><td>${money(item.tax_cents || 0)}</td><td>${money(item.line_total_cents)}</td></tr>`).join('')}</tbody></table></div>
      <dl class="invoice-totals">${[['Total', invoice.total_cents], ['Payment Made', paid], ['Balance Due', balance]].map(([label, value]) => `<div><dt>${label}</dt><dd>${money(Number(value))}</dd></div>`).join('')}</dl>
      <p class="invoice-total-words">Total In Words <strong><em>${escape(amountInWords(invoice.total_cents))}</em></strong></p>
      ${notes ? `<p class="invoice-paper-notes">${escape(notes)}</p>` : ''}
      <footer class="invoice-paper-footer">Crafted with ease using ${image(invoice.invoice_settings_logo_url, 'Invoice settings logo') || `<strong>${escape(company.site_title || company.full_name || 'Lufera')}</strong>`}</footer>
    </article>`;
  }).join('');
  return `<!doctype html><html><head><meta charset="utf-8"><title>Invoices</title><style>
    @page{size:A4;margin:8mm}*{box-sizing:border-box}body{margin:0;background:#fff;color:#000;font-family:Arial,sans-serif;font-size:9pt;line-height:1.5}article{display:flex;flex-direction:column;width:100%;min-height:280mm;margin:0;padding:2mm 0 4mm;break-after:page}article:last-child{break-after:auto}p{margin:0}h2{margin:0;font-size:10pt;font-weight:600}dl{margin:0}dt{font-weight:600}dd{margin:0}img{object-fit:contain}
    .invoice-paper-header{display:flex;justify-content:space-between;align-items:center;gap:6mm;padding-bottom:8mm;border-bottom:1px solid #ccc;break-inside:avoid}.invoice-paper-logo{max-width:42%;overflow-wrap:anywhere}.invoice-paper-logo img{width:55mm;max-width:100%;max-height:22mm}.invoice-company{text-align:right;max-width:55%;font-size:9pt;line-height:1.35;overflow-wrap:anywhere}.invoice-paper-heading{display:flex;align-items:center;gap:8px;margin:2mm 18mm 4mm;font-size:13pt}.invoice-paper-heading:before,.invoice-paper-heading:after{content:'';flex:1;border-top:1px solid #ccc}
    .invoice-parties{display:flex;justify-content:space-between;align-items:flex-start;gap:8mm;margin:0 18mm 12mm;break-inside:avoid}.invoice-bill-to{max-width:55%;font-size:9pt;line-height:1.65;overflow-wrap:anywhere}.invoice-address,.invoice-paper-notes{white-space:pre-wrap;overflow-wrap:anywhere}.invoice-meta{min-width:43mm;margin-top:3mm}.invoice-meta>div{display:grid;grid-template-columns:19mm 1fr;gap:2mm;margin-bottom:1mm}.invoice-meta dd{overflow-wrap:anywhere}
    .invoice-line-scroll{margin:0 18mm}.invoice-line-table{width:100%;border-collapse:collapse;font-size:9pt;color:#000}.invoice-line-table th,.invoice-line-table td{border:1px solid #ddd;padding:2mm}.invoice-line-table th{background:#fff;font-weight:600}.invoice-line-table th:first-child,.invoice-line-table td:first-child{width:11mm;text-align:center}.invoice-line-table th:nth-child(n+3),.invoice-line-table td:nth-child(n+3){text-align:right;white-space:nowrap}.invoice-line-table td:nth-child(2){width:36%;overflow-wrap:anywhere}.invoice-line-table thead{display:table-header-group}.invoice-line-table tr{break-inside:avoid}.invoice-item-quantity{display:block;color:#687585}
    .invoice-totals{width:max-content;margin:2mm 18mm 0 auto;break-inside:avoid}.invoice-totals>div{display:flex;justify-content:space-between;padding:1mm 2mm;gap:4mm}.invoice-totals dt{flex:1;text-align:right}.invoice-totals dd{min-width:15mm;text-align:right}.invoice-total-words{text-align:right;margin:2mm 20mm 10mm;break-inside:avoid}.invoice-paper-notes{margin:0 18mm 5mm;font-size:9pt}.invoice-paper-footer{display:flex;justify-content:center;flex-wrap:wrap;gap:5px;align-items:center;border-top:1px solid #dce1e9;margin-top:auto;padding:3mm 0 0;font-size:9pt;break-inside:avoid}.invoice-paper-footer img{max-width:30mm;max-height:8mm}
  </style></head><body>${pages}</body></html>`;
}
