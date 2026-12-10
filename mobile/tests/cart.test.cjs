const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const ts = require('typescript');
function loadCart() {
  let token = 'token'; const calls = [];
  const context = { exports: {}, require: (name) => name === './api' ? { apiRequest: async (...args) => { calls.push(args); return { message: 'Saved' }; } } : { getAuthToken: async () => token } };
  vm.runInNewContext(ts.transpileModule(fs.readFileSync(`${__dirname}/../services/cart.ts`, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText, context);
  return { ...context.exports, calls, signOut: () => { token = null; } };
}
const billing = { name: 'Customer', email: 'customer@example.com', phone: '12345', address: 'Street 1', city: 'Chennai', state: '', postal_code: '600001', country: 'India', business_name: '' };
test('billing requires checkout fields and a valid email; optional fields can be blank', () => {
  const { validateBilling } = loadCart();
  assert.equal(validateBilling(billing), '');
  for (const key of ['name', 'email', 'phone', 'address', 'city', 'postal_code', 'country']) assert.notEqual(validateBilling({ ...billing, [key]: '  ' }), '');
  assert.notEqual(validateBilling({ ...billing, email: 'invalid' }), '');
});
test('checkout preserves the resumed subscription, quote items, billing, method and idempotency key', async () => {
  const service = loadCart(); const signal = new AbortController().signal;
  const body = { resume_subscription_id: 42, items: [{ kind: 'packages', filename: 'plan', selected: 0, addonIds: [] }], billing, payment_method: 'Bank Transfer', request_key: 'same-key' };
  await service.cartRequest('/checkout', signal, body);
  await service.cartRequest('/checkout', signal, body);
  assert.equal(service.calls.length, 2);
  for (const [path, options] of service.calls) {
    assert.equal(path, '/checkout'); assert.equal(options.method, 'POST'); assert.equal(options.token, 'token'); assert.equal(options.signal, signal); assert.deepEqual(JSON.parse(options.body), body);
  }
});
test('cart requests require a signed-in session', async () => {
  const service = loadCart(); service.signOut();
  await assert.rejects(() => service.cartRequest('/checkout', new AbortController().signal, {}), /Please sign in/);
  assert.equal(service.calls.length, 0);
});
