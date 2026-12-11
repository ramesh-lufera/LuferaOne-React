const { test } = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const ts = require('typescript');
class ApiError extends Error { constructor(status, message) { super(message); this.status = status; } }
function load(api = async () => ({}), token = 'session') {
  const context = { exports: {}, require: name => name === './api' ? { ApiError, apiRequest: api } : { getAuthToken: async () => token } };
  vm.runInNewContext(ts.transpileModule(fs.readFileSync(`${__dirname}/../services/rolePermissions.ts`, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText, context);
  return context.exports;
}
const categories = [{ id: 12, name: 'Hosting' }, { id: 15, name: 'Websites' }];
const role = { id: 7, name: 'manager', description: 'Operations', active: false, users_count: 2, modules: ['company', 'category:12'] };
test('select all and clear all preserve system grants and unrelated categories', () => {
  const service = load();
  const selected = service.assignAllCategories(['company', 'category:12', 'category:99'], categories, true);
  assert.deepEqual(Array.from(selected), ['company', 'category:99', 'category:12', 'category:15']);
  assert.deepEqual(Array.from(service.assignAllCategories(selected, categories, false)), ['company', 'category:99']);
});
test('save payload retains role details, deduplicates modules and removes deleted categories', () => {
  const payload = load().rolePermissionPayload(role, ['company', 'widgets', 'category:12', 'category:99', 'category:12'], categories);
  assert.deepEqual(JSON.parse(JSON.stringify(payload)), { name: 'manager', description: 'Operations', active: false, modules: ['company', 'widgets', 'category:12'] });
});
test('fetch includes category permissions and passes cancellation and authentication', async () => {
  const signal = new AbortController().signal;
  const service = load(async (path, options) => { assert.equal(path, '/roles?include_categories=1'); assert.equal(options.token, 'session'); assert.equal(options.signal, signal); return { roles: [role], categories }; });
  assert.equal((await service.loadRolePermissions(signal)).roles[0].id, 7);
});
test('assignment updates only selected role through the web endpoint', async () => {
  const service = load(async (path, options) => {
    assert.equal(path, '/roles/7'); assert.equal(options.method, 'PUT'); assert.equal(options.token, 'session');
    assert.deepEqual(JSON.parse(options.body), { name: 'manager', description: 'Operations', active: false, modules: ['company', 'category:15'] });
    return { message: 'Role updated.' };
  });
  assert.equal((await service.saveRolePermissions(role, ['company', 'category:15'], categories)).message, 'Role updated.');
});
test('administrator roles are protected and missing sessions cannot write', async () => {
  const service = load(() => assert.fail('must not call API'), null);
  for (const name of ['admin', 'super_admin']) assert.throws(() => service.saveRolePermissions({ ...role, name }, [], categories), /protected/);
  await assert.rejects(service.saveRolePermissions(role, [], categories), /sign in/);
});
test('authorization and validation failures propagate without retrying writes', async () => {
  let calls = 0;
  const service = load(async () => { calls++; throw new ApiError(403, 'Forbidden'); });
  await assert.rejects(service.saveRolePermissions(role, [], categories), /do not have permission/); assert.equal(calls, 1);
  const validation = Object.assign(new ApiError(422, 'Invalid'), { errors: { modules: ['Choose a valid module.'] } });
  await assert.rejects(load(async () => { throw validation; }).saveRolePermissions(role, [], categories), error => error === validation);
});
