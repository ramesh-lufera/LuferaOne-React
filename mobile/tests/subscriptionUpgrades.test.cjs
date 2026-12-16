const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const ts = require('typescript');
function load() {
  const calls = []; let token = 'session-token';
  class ApiError extends Error { constructor(message, errors) { super(message); this.errors = errors; } }
  const context = { exports: {}, Intl, Error, Object, require(name) {
    if (name === './api') return { ApiError, apiRequest: async (...args) => { calls.push(args); return {}; } };
    if (name === './authStorage') return { getAuthToken: async () => token };
    return { subscriptionRequest: async (...args) => { calls.push(args); return { subscription_id: 12, invoice_id: 20 }; } };
  } };
  vm.runInNewContext(ts.transpileModule(fs.readFileSync(`${__dirname}/../services/subscriptionUpgrades.ts`, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText, context);
  return { ...context.exports, calls, ApiError, signOut: () => { token = null; } };
}
test('upgrade submission uses the shared API and preserves the request key on retry', async () => {
  const service = load(); const signal = new AbortController().signal;
  for (let retry = 0; retry < 2; retry++) await service.saveUpgrade('7', 3, 'same-request-key', signal);
  assert.equal(service.calls.length, 2);
  for (const [path, usedSignal, options] of service.calls) {
    assert.equal(path, '/7/upgrade'); assert.equal(usedSignal, signal); assert.equal(options.method, 'POST');
    assert.deepEqual(JSON.parse(options.body), { target_plan_id: 3, request_key: 'same-request-key' });
  }
});
test('currency and bank requests authenticate, bypass cache, and reject signed-out access', async () => {
  const service = load(); const signal = new AbortController().signal;
  await service.upgradeResource('/currencies/active', signal);
  const [path, options] = service.calls[0];
  assert.equal(path, '/currencies/active'); assert.equal(options.token, 'session-token'); assert.equal(options.signal, signal); assert.equal(options.cache, 'no-store');
  service.signOut(); await assert.rejects(() => service.upgradeResource('/checkout/bank-details', signal), /Please sign in/);
  assert.equal(service.calls.length, 1);
});
test('validation failures retain the server field error', () => {
  const service = load();
  assert.equal(service.upgradeError(new service.ApiError('Validation failed', { target_plan_id: ['Plan no longer available.'] })), 'Plan no longer available.');
  assert.equal(service.upgradeError(new Error('An upgrade is already pending.')), 'An upgrade is already pending.');
});
