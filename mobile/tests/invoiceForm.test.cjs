const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const ts = require('typescript');
function load({ token = 'session', api = async () => ({ invoice: { id: 1 } }) } = {}) {
  const context = { exports: {}, Date, require: name => name === './api' ? { apiRequest: api } : { getAuthToken: async () => token } };
  vm.runInNewContext(ts.transpileModule(fs.readFileSync(`${__dirname}/../services/invoiceForm.ts`, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText, context);
  return context.exports;
}
const fields = { customer_name: 'Customer', customer_email: 'customer@example.test', customer_phone: '', customer_address: '', issued_on: '2026-12-22', due_on: '', notes: '' };
const line = { key: 'local-only', description: 'Service', quantity: '3', unit: 'hours', unit_price: '19.99' };
test('only admin and super_admin are allowed to open invoice creation', () => {
  const service = load();
  for (const role of ['admin', 'super_admin']) assert.equal(service.canCreateInvoice(role), true);
  for (const role of ['user', 'auditor', 'manager', undefined, 'ADMIN']) assert.equal(service.canCreateInvoice(role), false);
});
test('line totals use exact cents and whole quantities with the web invoice limits', () => {
  const service = load();
  assert.equal(service.invoiceLineCents(line), 5997);
  assert.equal(service.invoiceLineCents({ ...line, unit_price: '0.29', quantity: '3' }), 87);
  assert.equal(service.invoiceLineCents({ ...line, unit_price: '1.2' }), 360);
  assert.equal(service.invoiceLineCents({ ...line, unit_price: '9999999.99', quantity: '10000' }), 9999999990000);
  assert.equal(service.invoiceLineCents({ ...line, unit_price: '1.001' }), 0);
});
test('invoice validation rejects impossible dates, reversed due dates, and invalid line inputs', () => {
  const service = load();
  assert.deepEqual(Object.keys(service.validateInvoice(fields, [line])), []);
  const errors = service.validateInvoice({ ...fields, issued_on: '2026-02-30', due_on: '2025-01-01', customer_name: ' ', customer_email: 'bad' }, [{ ...line, description: '', quantity: '1.5', unit_price: '-1' }]);
  for (const key of ['issued_on', 'due_on', 'customer_name', 'customer_email', 'items.0.description', 'items.0.quantity', 'items.0.unit_price']) assert.ok(errors[key], key);
  assert.ok(service.validateInvoice(fields, []).items);
  assert.ok(service.validateInvoice(fields, Array(101).fill(line)).items);
  assert.ok(service.validateInvoice(fields, [{ ...line, quantity: '10001', unit: 'x'.repeat(31) }])['items.0.quantity']);
  assert.deepEqual(Object.keys(service.validateInvoice({ ...fields, issued_on: '2028-02-29', due_on: '2028-02-29' }, [line])), []);
});
test('payload omits editable invoice numbers, client totals, and local item keys', () => {
  const service = load();
  const payload = JSON.parse(JSON.stringify(service.invoicePayload(fields, [line], 'stable-id')));
  assert.deepEqual(payload, { ...fields, request_id: 'stable-id', items: [{ description: 'Service', quantity: 3, unit: 'hours', unit_price: '19.99' }] });
});
test('save uses authenticated web endpoint and preserves the request ID for retries', async () => {
  const calls = [];
  const service = load({ api: async (path, options) => { calls.push({ path, options }); return { invoice: { id: 7, invoice_number: 'INV-0007', total_cents: 5997 } }; } });
  const payload = service.invoicePayload(fields, [line], 'stable-id');
  const signal = new AbortController().signal;
  const saved = await service.createInvoice(payload, signal);
  await service.createInvoice(payload, signal);
  assert.equal(saved.invoice_number, 'INV-0007');
  assert.equal(calls[0].path, '/invoices');
  assert.equal(calls[0].options.method, 'POST');
  assert.equal(calls[0].options.token, 'session');
  assert.equal(calls[0].options.signal, signal);
  assert.equal(calls[0].options.body, calls[1].options.body);
  assert.equal(JSON.parse(calls[0].options.body).request_id, 'stable-id');
});
test('signed-out saves never send requests and server validation errors propagate', async () => {
  const guest = load({ token: null, api: () => assert.fail('must not send') });
  await assert.rejects(guest.createInvoice({}, new AbortController().signal), /sign in/);
  const failure = Object.assign(new Error('Invalid invoice'), { status: 422, errors: { customer_name: ['Required'] } });
  const service = load({ api: async () => { throw failure; } });
  await assert.rejects(service.createInvoice({}, new AbortController().signal), error => error === failure);
});
