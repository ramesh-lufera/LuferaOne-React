const { test } = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const ts = require('typescript');
function load(overrides = {}) {
  const billingContext = { exports: {}, Intl, Date, require: () => ({}) };
  vm.runInNewContext(ts.transpileModule(fs.readFileSync(`${__dirname}/../services/billing.ts`, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText, billingContext);
  const context = { exports: {}, Intl, Date, require: name => name === './billing' ? { ...billingContext.exports, ...overrides } : { inlineLogos: async invoices => invoices, exportPdf: async (html, filename) => ({ html, filename, saved: true }) } };
  vm.runInNewContext(ts.transpileModule(fs.readFileSync(`${__dirname}/../services/paymentReceipt.ts`, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText, context);
  return context.exports;
}
const payment = { id: 12, reference: 'PAY-000012', invoice_id: 7, amount_cents: 179882, payment_method: 'Cash', paid_at: '2026-12-09T12:00:00Z', remarks: 'Payment <received>', title: 'Customer' };
const invoice = { id: 7, invoice_number: 'INV-007', issued_on: '2026-12-01', customer_name: 'A & B <script>alert(1)</script>', customer_address: '123 Test Street\nChennai', customer_email: 'test@example.com', customer_phone: '12345', total_cents: 1179882, paid_cents: 1179882, company: { full_name: 'Example Company', site_title: 'Example' } };
const currency = { symbol: '₹', code: 'INR' };
test('receipt follows reference sections and distinguishes transaction payment from invoice total', () => {
  const html = load().paymentReceiptHtml({ payment, invoice }, currency);
  for (const label of ['PAYMENT RECEIPT', 'Payment Date', 'Reference Number', 'Payment Mode', 'Amount Received in Words', 'Received From', 'Authorized Signature', 'Payment for', 'Invoice Number', 'Invoice Date', 'Invoice Amount', 'Payment Amount', 'Crafted with ease using']) assert.ok(html.includes(label), label);
  assert.ok(html.includes('₹1,798.82')); assert.ok(html.includes('₹11,798.82'));
  assert.ok(html.includes('One Thousand Seven Hundred Ninety Eight and Eighty Two Paise Only'));
  assert.ok(html.includes('01/12/2026')); assert.ok(html.includes('PAY-000012'));
  assert.ok(!html.includes('<script>')); assert.ok(html.includes('A &amp; B &lt;script&gt;'));
  assert.ok(html.includes('Payment &lt;received&gt;'));
});
test('receipt loads fresh selected payment and its authorized invoice with cancellation', async () => {
  const signal = new AbortController().signal;
  const service = load({ billingRequest: async (path, value) => { assert.equal(path, '/payments/12'); assert.equal(value, signal); return { payment }; }, getInvoice: async (id, value) => { assert.equal(id, 7); assert.equal(value, signal); return invoice; } });
  assert.equal((await service.loadPaymentReceipt(12, signal)).payment.id, 12);
});
test('receipt rejects a mismatched invoice and propagates denied access', async () => {
  await assert.rejects(load({ billingRequest: async () => ({ payment }), getInvoice: async () => ({ ...invoice, id: 99 }) }).loadPaymentReceipt(12, new AbortController().signal), /match the payment/);
  await assert.rejects(load({ billingRequest: async () => { throw new Error('Forbidden'); } }).loadPaymentReceipt(12, new AbortController().signal), /Forbidden/);
});
test('receipt exports a named PDF using the shared working download flow', async () => {
  const result = await load().exportPaymentReceipt({ payment, invoice }, currency);
  assert.equal(result.filename, 'Payment-Receipt-PAY-000012.pdf'); assert.equal(result.saved, true); assert.ok(result.html.includes('PAYMENT RECEIPT'));
});
test('receipt uses live company branding and the payer profile instead of old invoice billing fields', () => {
  const html = load().paymentReceiptHtml({ payment: { ...payment, payer: { name: 'Current Payer', business_name: 'Payer Business', address: 'Current Street', email: 'payer@example.test', phone: '9000012345' } }, invoice: { ...invoice, company_logo_url: 'data:image/png;base64,bG9nbw==', company: { full_name: 'Current Company', email: 'accounts@example.test', website: 'www.example.test' } } }, currency);
  for (const value of ['Current Payer', 'Payer Business', 'Current Street', 'payer@example.test', '9000012345', 'Current Company', 'accounts@example.test', 'data:image/png;base64,bG9nbw==']) assert.ok(html.includes(value), value);
  assert.ok(!html.includes('A &amp; B')); assert.ok(!html.includes('123 Test Street')); assert.ok(!html.includes('test@example.com'));
});
