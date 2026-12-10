const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const ts = require('typescript');

function loadPayments() {
  const calls = [];
  let token = 'session-token';
  const context = {
    exports: {}, Math,
    require: (name) => name === './api'
      ? { apiRequest: async (...args) => { calls.push(args); return { message: 'Payment recorded successfully.' }; } }
      : { getAuthToken: async () => token },
  };
  vm.runInNewContext(ts.transpileModule(fs.readFileSync(`${__dirname}/../services/subscriptionPayments.ts`, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText, context);
  return { ...context.exports, calls, signOut: () => { token = null; } };
}

test('payment form accepts supported amounts and rejects invalid or missing fields', () => {
  const { paymentValidation: validate } = loadPayments();
  for (const amount of ['0.01', '299', '299.50', '99999999.99', ' 20.50 ']) assert.equal(validate(amount, 'Payment received'), '', amount);
  for (const amount of ['', '0', '0.00', '-1', '1.001', '1e3', '100000000', 'abc']) assert.notEqual(validate(amount, 'Payment received'), '', amount);
  assert.notEqual(validate('299', '   '), '');
  assert.notEqual(validate('299', 'x'.repeat(2001)), '');
});

test('all methods post to the shared payment API with authentication and a reusable request reference', async () => {
  const service = loadPayments();
  const signal = new AbortController().signal;
  const reference = service.newPaymentReference();
  assert.match(reference, /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/);
  for (const method of service.paymentMethods) {
    const payload = { invoice_id: 42, payment_method: method, amount: '299.50', remarks: 'Received' };
    await service.recordSubscriptionPayment(payload, reference, signal);
    const [path, options] = service.calls.at(-1);
    assert.equal(path, '/payments'); assert.equal(options.method, 'POST');
    assert.equal(options.token, 'session-token'); assert.equal(options.signal, signal);
    assert.deepEqual(JSON.parse(options.body), { ...payload, request_id: reference });
  }
});

test('signed-out sessions cannot submit payments', async () => {
  const service = loadPayments(); service.signOut();
  await assert.rejects(() => service.recordSubscriptionPayment({}, 'reference', new AbortController().signal), /Please sign in/);
  assert.equal(service.calls.length, 0);
});
