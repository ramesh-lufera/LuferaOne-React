const { test } = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const ts = require('typescript');
class ApiError extends Error { constructor(status) { super(`HTTP ${status}`); this.status = status; } }
function loadBilling(api, subscription = async () => ({ data: [], last_page: 1 })) {
  const context = { exports: {}, Intl, Date, require: (name) => name === './api' ? { ApiError, apiRequest: api } : name === './authStorage' ? { getAuthToken: async () => 'token' } : { subscriptionRequest: subscription } };
  vm.runInNewContext(ts.transpileModule(fs.readFileSync(`${__dirname}/../services/billing.ts`, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText, context);
  return context.exports;
}
const invoice = { id: 1, invoice_number: 'INV-1', customer_name: '<script>alert(1)</script>', customer_address: 'A & B', issued_on: '2026-12-10', due_on: '2026-12-20', total_cents: 249900, paid_cents: 249900, balance_cents: 0, status: 'Paid', items: [{ description: 'Plan <pro>', quantity: 1, unit_price: '2499', line_total_cents: 249900 }] };
test('invoice rows use server-calculated payment status', async () => {
  const service = loadBilling(async (path) => path.startsWith('/invoices?') ? { data: [{ id: 1 }], current_page: 1, last_page: 1, total: 1 } : { invoice });
  const page = await service.invoicePage(1, new AbortController().signal);
  assert.equal(page.data[0].status, 'Paid'); assert.equal(page.data[0].balance_cents, 0);
});
test('customer fallback includes only invoice IDs from authorized subscriptions and removes duplicates', async () => {
  const detailIds = [];
  const service = loadBilling(async (path) => {
    if (path.startsWith('/invoices?')) throw new ApiError(403);
    detailIds.push(path); return { invoice: { ...invoice, id: Number(path.split('/').at(-1)) } };
  }, async (path) => ({ data: path.includes('status=active') ? [{ invoice_id: 2 }, { invoice_id: 2 }] : path.includes('status=pending') ? [{ invoice_id: 1 }, { invoice_id: null }] : [], last_page: 1 }));
  const page = await service.invoicePage(1, new AbortController().signal);
  assert.equal(page.total, 2); assert.deepEqual(detailIds.sort(), ['/invoices/1', '/invoices/2']);
});
test('network and authentication errors are reported without a fallback', async () => {
  let fallback = false;
  const service = loadBilling(async () => { throw new ApiError(401); }, async () => { fallback = true; });
  await assert.rejects(() => service.invoicePage(1, new AbortController().signal), /HTTP 401/);
  assert.equal(fallback, false);
});
test('invoice export escapes customer content and preserves amounts and multiple invoices', () => {
  const service = loadBilling(async () => ({}));
  const html = service.invoiceHtml([invoice, { ...invoice, id: 2, invoice_number: 'INV-2' }], { symbol: '₹', code: 'INR' });
  assert.ok(!html.includes('<script>')); assert.ok(html.includes('&lt;script&gt;'));
  assert.ok(html.includes('A &amp; B')); assert.ok(html.includes('₹2,499.00'));
  assert.equal((html.match(/<article>/g) || []).length, 2); assert.ok(html.includes('INV-2'));
});
test('PDF matches web invoice labels, branding, paid heading, words, quantity and public notes', () => {
  const service = loadBilling(async () => ({}));
  const html = service.invoiceHtml([{ ...invoice, payment_method: 'Bank transfer', company: { full_name: 'Example Co', site_title: 'Example' }, company_logo_url: 'data:image/png;base64,cG5n', notes: 'Subscription: internal\nThank you', items: [{ ...invoice.items[0], quantity: 2, unit: 'months' }] }], { symbol: '₹', code: 'INR' });
  for (const value of ['Tax Invoice', 'Invoice#', 'Invoice Date', 'Terms', 'Bank transfer', 'Payment Made', 'Balance Due', 'Total In Words', 'Two Thousand Four Hundred Ninety Nine Only', 'Crafted with ease using', 'Qty: 2 months', 'Thank you', 'data:image/png;base64,cG5n']) assert.ok(html.includes(value), value);
  assert.ok(!html.includes('Subscription: internal'));
  assert.ok(service.invoiceHtml([{ ...invoice, balance_cents: 100 }], { symbol: '₹', code: 'INR' }).includes('Proforma Invoice'));
});
