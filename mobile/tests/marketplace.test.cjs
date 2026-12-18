const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const ts = require('typescript');
function load({ token = 'session', items = [], failDraft = false } = {}) {
  const calls = [];
  const modules = {
    './api': { apiRequest: async (path, options) => { calls.push([path, options]); return { sliders: [] }; } },
    './authStorage': { getAuthToken: async () => token },
    './cart': { cartRequest: async (path, signal, body) => { calls.push([path, signal, body]); if (failDraft && body) throw new Error('Conflict'); return { items }; } },
  };
  const context = { exports: {}, require: name => modules[name] };
  vm.runInNewContext(ts.transpileModule(fs.readFileSync(`${__dirname}/../services/marketplace.ts`, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText, context);
  return { ...context.exports, calls };
}
test('marketplace requires a session and sends it to public catalog endpoints', async () => {
  const signal = new AbortController().signal;
  const service = load();
  await service.marketplaceRequest('/external/marketplace', signal);
  assert.equal(service.calls[0][1].token, 'session'); assert.equal(service.calls[0][1].signal, signal);
  const guest = load({ token: null });
  await assert.rejects(guest.marketplaceRequest('/external/marketplace', signal), /sign in/);
  assert.equal(guest.calls.length, 0);
});
test('package duration tabs sort chronologically without changing the original purchase indices', () => {
  const service = load();
  const items = [{ durations: [{ value: 1, unit: 'year', price: 100 }, { value: 1, unit: 'month', price: 10 }] }, { durations: [{ value: 2, unit: 'week', price: 5 }, { value: 1, unit: 'month', price: 12 }] }];
  assert.deepEqual(Array.from(service.marketDurations(items)), ['2 week', '1 month', '1 year']);
  assert.equal(items[0].durations.findIndex(term => service.termLabel(term) === '1 month'), 1);
});
test('adding a plan preserves other cart items and add-ons, and persists the selected duration', async () => {
  const items = [{ kind: 'products', filename: 'tool', selected: 0, addonIds: [] }, { kind: 'packages', filename: 'starter', selected: 0, addonIds: [9] }];
  const service = load({ items });
  await service.addMarketItem('packages', '/external/packages/starter', 2, new AbortController().signal);
  const body = JSON.parse(JSON.stringify(service.calls[1][2]));
  assert.deepEqual(body.items, [items[0], { ...items[1], selected: 2 }]);
  assert.equal(items[1].selected, 0);
  const next = service.mergeMarketCart(items, { kind: 'packages', filename: 'starter', selected: 1, addonIds: [4, 5] });
  assert.deepEqual(Array.from(next[1].addonIds), [4, 5]);
});
test('invalid purchase selections do not write, and draft errors propagate', async () => {
  const service = load({ failDraft: true }); const signal = new AbortController().signal;
  await assert.rejects(service.addMarketItem('packages', '/external/packages/starter', -1, signal), /duration/);
  assert.equal(service.calls.length, 0);
  assert.throws(() => service.catalogSlug('/external/products/invalid%2Fslug'), /unavailable/);
  await assert.rejects(service.addMarketItem('products', '/external/products/tool', 0, signal), /Conflict/);
});
test('currency formatting uses the active currency and avoids invented prices', () => {
  const service = load();
  assert.equal(service.marketMoney(null, { symbol: '$', code: 'USD' }), '—');
  assert.equal(service.marketMoney('12.5', null), '—');
  assert.equal(service.marketMoney('12.5', { symbol: '$', code: 'USD' }), '$12.50');
});
