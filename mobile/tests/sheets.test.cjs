const { test } = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const ts = require('typescript');
function load(api = async () => ({}), token = 'session') {
  const context = { exports: {}, Date, Math, require: name => name === './api' ? { apiRequest: api } : { getAuthToken: async () => token } };
  vm.runInNewContext(ts.transpileModule(fs.readFileSync(`${__dirname}/../services/sheets.ts`, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText, context);
  return context.exports;
}
const original = { id: 21, version: 4, name: 'Projects', content: { headers: ['Task', 'Owner', 'Status'], columnWidths: [180, 240, 120], rows: [[{ value: 'Design', bold: true, reminderAt: '2026-12-20T04:30:00Z', reminderNote: 'Review', color: '#001122' }, { value: 'Alice' }, { value: 'Pending' }], [{ value: 'Deploy', rowId: 'row-deploy', locked: true }, { value: 'Bob' }, { value: 'Done' }]] } };
test('editing a legacy web row preserves IDs, formats, other rows and version', async () => {
  let received;
  const service = load(async (path, options) => { received = { path, options, body: JSON.parse(options.body) }; return { sheet: { ...original, version: 5 } }; });
  const normalized = service.sheetContent(original);
  assert.equal(normalized.rows[0][0].rowId, 'legacy-21-0');
  const cells = normalized.rows[0].map(cell => ({ ...cell })); cells[1].value = 'Carol';
  const saved = await service.saveSheetRow(original, 0, cells);
  assert.equal(saved.version, 5); assert.equal(received.path, '/sheets/21'); assert.equal(received.options.token, 'session'); assert.equal(received.body.version, 4);
  assert.deepEqual(received.body.content.headers, original.content.headers); assert.deepEqual(received.body.content.columnWidths, original.content.columnWidths);
  assert.deepEqual(received.body.content.rows[1], original.content.rows[1]);
  assert.equal(received.body.content.rows[0][0].reminderNote, 'Review'); assert.equal(received.body.content.rows[0][0].bold, true); assert.equal(received.body.content.rows[0][1].value, 'Carol');
  assert.equal(original.content.rows[0][1].value, 'Alice'); assert.equal(original.content.rows[0][0].rowId, undefined);
});
test('locked rows are rejected before a write, even if the edited cells remove the lock', async () => {
  const service = load(() => assert.fail('must not write locked rows'));
  await assert.rejects(service.saveSheetRow(original, 1, [{ value: 'Changed' }, { value: 'Bob' }, { value: 'Done' }]), /Unlock/);
});
test('optimistic concurrency conflicts propagate without retrying or overwriting', async () => {
  const conflict = Object.assign(new Error('Reload before saving'), { status: 409 }); let requests = 0;
  const service = load(async () => { requests++; throw conflict; });
  await assert.rejects(service.saveSheetRow(original, 0, service.sheetContent(original).rows[0]), error => error === conflict);
  assert.equal(requests, 1);
});
test('new sheets use web-compatible defaults and unique row IDs', () => {
  const service = load(); const content = service.sheetContent({ id: 8, content: null });
  assert.equal(content.rows.length, 10); assert.equal(content.rows[0][0].rowId, 'legacy-8-0'); assert.equal(content.headers[0], 'Tasks');
  const a = service.newSheetRow(4); const b = service.newSheetRow(4);
  assert.notEqual(a[0].rowId, b[0].rowId); assert.equal(a.length, 4); assert.equal(a[1].value, '');
});
test('unauthenticated requests never access backend sheets', async () => {
  await assert.rejects(load(() => assert.fail('must not send request'), null).sheetRequest(), /Please sign in/);
});
