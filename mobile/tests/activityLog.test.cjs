const { test } = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const ts = require('typescript');
class ApiError extends Error { constructor(status, message) { super(message); this.status = status; } }
function load(api = async () => ({}), token = 'token') {
  const context = { exports: {}, URLSearchParams, Date, require: name => name === './api' ? { ApiError, apiRequest: api } : { getAuthToken: async () => token } };
  vm.runInNewContext(ts.transpileModule(fs.readFileSync(`${__dirname}/../services/activityLog.ts`, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText, context);
  return context.exports;
}
test('query uses web API pagination, filters, search and sort contract', () => {
  const service = load();
  const params = new URLSearchParams(service.activityQuery({ ...service.emptyActivityFilters, module: 'Roles & Permissions', user: 'id:12', search: '  sign in  ', date_from: '2026-12-01' }, 3, 25, 4, 'asc'));
  assert.equal(params.get('start'), '50'); assert.equal(params.get('length'), '25');
  assert.equal(params.get('module'), 'Roles & Permissions'); assert.equal(params.get('user'), 'id:12');
  assert.equal(params.get('search[value]'), 'sign in'); assert.equal(params.get('date_from'), '2026-12-01');
  assert.equal(params.get('order[0][column]'), '4'); assert.equal(params.get('order[0][dir]'), 'asc');
  assert.equal(params.has('action'), false);
});
test('date validation rejects impossible and reversed dates while accepting open ranges', () => {
  const service = load();
  for (const date of ['2026-02-29', '2026-13-01', '12/11/2026']) assert.ok(service.validateActivityDates({ ...service.emptyActivityFilters, date_from: date }));
  assert.ok(service.validateActivityDates({ ...service.emptyActivityFilters, date_from: '2026-12-11', date_to: '2026-12-01' }));
  assert.equal(service.validateActivityDates({ ...service.emptyActivityFilters, date_to: '2026-12-11' }), '');
  assert.equal(service.validateActivityDates({ ...service.emptyActivityFilters, date_from: '2024-02-29', date_to: '2024-02-29' }), '');
});
test('requests pass authentication and cancellation to existing activity endpoints', async () => {
  const signal = new AbortController().signal;
  const service = load(async (path, options) => { assert.equal(path, '/activity-logs/filters'); assert.equal(options.token, 'token'); assert.equal(options.signal, signal); return { modules: [] }; });
  assert.ok(await service.activityRequest('/filters', signal));
});
test('missing session and denied permissions fail without fallback to other data', async () => {
  await assert.rejects(load(() => assert.fail('must not request without a token'), null).activityRequest('', new AbortController().signal), /Please sign in/);
  let calls = 0;
  const service = load(async () => { calls++; throw new ApiError(403, 'Forbidden'); });
  await assert.rejects(service.activityRequest('', new AbortController().signal), /do not have permission/);
  assert.equal(calls, 1);
});
