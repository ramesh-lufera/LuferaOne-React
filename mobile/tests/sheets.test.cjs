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
  assert.equal(content.rows.length, 10); assert.equal(content.rows[0][0].rowId, 'legacy-8-0'); assert.equal(content.headers[0], 'Primary Column');
  const a = service.newSheetRow(4); const b = service.newSheetRow(4);
  assert.notEqual(a[0].rowId, b[0].rowId); assert.equal(a.length, 4); assert.equal(a[1].value, '');
});
test('unauthenticated requests never access backend sheets', async () => {
  await assert.rejects(load(() => assert.fail('must not send request'), null).sheetRequest(), /Please sign in/);
});

test('duplicating a sheet preserves cell content and formatting in a single creation request', async () => {
  const calls = [];
  const controller = new AbortController();
  const service = load(async (path, options) => {
    calls.push({ path, options });
    return path === '/sheets/21' ? { sheet: original } : { sheet: { ...original, id: 22 } };
  });
  const result = await service.duplicateSheet(21, controller.signal);
  assert.equal(result.sheet.id, 22);
  assert.equal(calls.length, 2);
  assert.equal(calls[0].path, '/sheets/21');
  assert.equal(calls[1].path, '/sheets/import');
  assert.equal(calls[1].options.method, 'POST');
  assert.equal(calls[1].options.signal, controller.signal);
  const payload = JSON.parse(calls[1].options.body);
  assert.equal(payload.name, 'Projects (copy)');
  assert.deepEqual(payload.content, original.content);
  assert.equal(original.name, 'Projects');
});
test('duplicating an empty sheet uses valid defaults and respects the name length limit', async () => {
  let payload;
  const service = load(async (path, options) => {
    if (path === '/sheets/9') return { sheet: { id: 9, name: 'A'.repeat(255), content: null } };
    payload = JSON.parse(options.body); return { sheet: { id: 10 } };
  });
  await service.duplicateSheet(9);
  assert.equal(payload.name.length, 255);
  assert.equal(payload.content.rows.length, 10);
  assert.equal(payload.content.headers.length, 4);
});

test('conversation paths keep row, sheet, and all requests separate', () => {
  const service = load();
  assert.equal(service.conversationPath(7, 'row-a'), '/7/rows/row-a/comments');
  assert.equal(service.conversationPath(7, ':sheet'), '/7/conversations');
  assert.equal(service.conversationListPath(7, 'row-a', 'Row'), '/7/rows/row-a/comments');
  assert.equal(service.conversationListPath(7, 'row-a', 'Sheet'), '/7/conversations?scope=sheet');
  assert.equal(service.conversationListPath(7, 'row-a', 'All'), '/7/conversations?scope=all');
});

test('sorting columns moves intact rows, retains row IDs and formatting, and keeps blanks last', () => {
  const service = load();
  const sheet = { id: 1, content: { headers: ['Task', 'Age'], rows: [
    [{ value: 'Ten', rowId: 'ten', reminderNote: 'Keep' }, { value: '10', bold: true }],
    [{ value: 'Blank', rowId: 'blank' }, { value: '' }],
    [{ value: 'Two', rowId: 'two', locked: true }, { value: '2' }],
  ] } };
  const asc = service.changeSheetColumn(sheet, { type: 'sort', index: 1 });
  assert.deepEqual(Array.from(asc.rows, row => row[0].rowId), ['two', 'ten', 'blank']);
  const desc = service.changeSheetColumn(sheet, { type: 'sort', index: 1, descending: true });
  assert.deepEqual(Array.from(desc.rows, row => row[0].rowId), ['ten', 'two', 'blank']);
  assert.equal(asc.rows[1][1].bold, true); assert.equal(asc.rows[1][0].reminderNote, 'Keep');
  assert.equal(sheet.content.rows[0][0].rowId, 'ten');
});
test('column settings persist through operations and deleting a secondary column preserves primary row metadata', async () => {
  const service = load();
  const sheet = { id: 2, version: 4, content: { headers: ['Task', 'Owner'], rows: [[{ value: 'Work', rowId: 'task', reminderAt: '2027-01-01' }, { value: 'Alice' }]], columnSettings: [{}, { hidden: true }] } };
  const locked = service.changeSheetColumn(sheet, { type: 'lock', index: 1 });
  assert.equal(locked.columnSettings[1].hidden, true); assert.equal(locked.columnSettings[1].locked, true);
  assert.throws(() => service.changeSheetColumn({ ...sheet, content: locked }, { type: 'delete', index: 1 }), /Unlock/);
  assert.throws(() => service.changeSheetColumn(sheet, { type: 'hide', index: 0 }), /at least one/);
  assert.throws(() => service.changeSheetColumn(sheet, { type: 'delete', index: 0 }), /primary/);
  const deleted = service.changeSheetColumn(sheet, { type: 'delete', index: 1 });
  assert.equal(deleted.rows[0][0].rowId, 'task'); assert.equal(deleted.rows[0][0].reminderAt, '2027-01-01');
  assert.equal(deleted.headers.length, 1); assert.equal(sheet.content.rows[0].length, 2);
});
test('column mutations use optimistic versioning and invalid changes never write', async () => {
  let sent;
  const service = load(async (path, options) => { sent = { path, body: JSON.parse(options.body) }; return { sheet: { id: 1, version: 3 } }; });
  const sheet = { id: 1, version: 2, content: null };
  await service.modifySheetColumn(sheet, { type: 'rename', index: 0, name: ' Name ' });
  assert.equal(sent.path, '/sheets/1'); assert.equal(sent.body.version, 2); assert.equal(sent.body.content.headers[0], 'Name');
  assert.throws(() => service.changeSheetColumn(sheet, { type: 'resize', index: 0, width: 20 }), /120/);
  assert.throws(() => service.changeSheetColumn(sheet, { type: 'rename', index: 0, name: ' ' }), /column name/);
  const content = service.changeSheetColumn(sheet, { type: 'lock', index: 1 });
  await assert.rejects(service.saveSheetRow({ ...sheet, content }, 0, content.rows[0].map((cell, column) => column === 1 ? { ...cell, value: 'Changed' } : cell)), /Unlock the column/);
});

test('dragging columns reorders headers, values, widths, and hidden settings together without moving row IDs', () => {
  const service = load();
  const sheet = { id: 3, content: { headers: ['Task', 'Owner', 'Age'], columnWidths: [180, 200, 300], columnSettings: [{}, { hidden: true }, {}], rows: [[{ value: 'Work', rowId: 'stable', reminderNote: 'Keep' }, { value: 'Alice', bold: true }, { value: '25' }]] } };
  const moved = service.changeSheetColumn(sheet, { type: 'move', index: 1, to: 2 });
  assert.deepEqual(Array.from(moved.headers), ['Task', 'Age', 'Owner']);
  assert.deepEqual(Array.from(moved.columnWidths), [180, 300, 200]);
  assert.equal(moved.columnSettings[2].hidden, true);
  assert.equal(moved.rows[0][2].value, 'Alice'); assert.equal(moved.rows[0][2].bold, true);
  assert.equal(moved.rows[0][0].rowId, 'stable'); assert.equal(moved.rows[0][0].reminderNote, 'Keep');
  assert.equal(sheet.content.rows[0][1].value, 'Alice');
  assert.throws(() => service.changeSheetColumn(sheet, { type: 'move', index: 0, to: 2 }), /primary/);
  assert.throws(() => service.changeSheetColumn(sheet, { type: 'move', index: 1, to: 0 }), /primary/);
  assert.throws(() => service.changeSheetColumn({ ...sheet, content: { ...sheet.content, columnSettings: [{}, { locked: true }, {}] } }, { type: 'move', index: 2, to: 1 }), /Unlock/);
});
test('column drop targets follow visible column widths and keep the primary column fixed', () => {
  const service = load();
  const content = service.sheetContent({ id: 1, content: { headers: ['Task', 'A', 'Hidden', 'B'], columnWidths: [180, 200, 300, 200], columnSettings: [{}, {}, { hidden: true }, {}], rows: [[{ value: '', rowId: 'row' }, { value: '' }, { value: '' }, { value: '' }]] } });
  assert.equal(service.columnDropIndex(content, 1, 200), 3);
  assert.equal(service.columnDropIndex(content, 3, -200), 1);
  assert.equal(service.columnDropIndex(content, 1, -1000), 1);
  assert.equal(service.columnDropIndex(content, 0, 1000), 0);
  assert.equal(service.columnDropIndex(content, 1, 0), 1);
});

test('edit row falls back to the first row when selection is missing or stale after reload', () => {
  const service = load();
  const rows = [[{ rowId: 'first', value: '' }], [{ rowId: 'second', value: '' }]];
  assert.equal(service.selectedSheetRowIndex(rows, 'second'), 1);
  assert.equal(service.selectedSheetRowIndex(rows, null), 0);
  assert.equal(service.selectedSheetRowIndex(rows, 'deleted-row'), 0);
  assert.equal(service.selectedSheetRowIndex([], null), -1);
});

test('saved legacy Tasks heading becomes Primary Column without changing cells or custom headings', () => {
  const service = load();
  const sheet = { ...original, content: { ...original.content, headers: ['Tasks', 'Owner', 'Tasks'] } };
  const content = service.sheetContent(sheet);
  assert.deepEqual(Array.from(content.headers), ['Primary Column', 'Owner', 'Tasks']);
  assert.equal(content.rows[0][0].value, 'Design');
  assert.equal(sheet.content.headers[0], 'Tasks');
  assert.equal(service.sheetContent(original).headers[0], 'Task');
});
test('modify row preserves metadata and enforces row and column locks', () => {
  const service = load();
  const id = 'legacy-21-0';
  const pasted = service.changeSheetRow(original, id, 1, 'paste', 'New owner');
  assert.equal(pasted.rows[0][1].value, 'New owner');
  assert.equal(pasted.rows[0][0].reminderNote, 'Review');
  assert.equal(original.content.rows[0][1].value, 'Alice');
  assert.throws(() => service.changeSheetRow(original, 'row-deploy', 1, 'delete'), /Unlock/);
  assert.equal(service.changeSheetRow(original, 'row-deploy', 0, 'lock').rows[1][0].locked, false);
  const indented = service.changeSheetRow(original, id, 0, 'indent');
  assert.equal(indented.rows[0][0].value, '  Design');
  assert.equal(service.changeSheetRow({ ...original, content: indented }, id, 0, 'outdent').rows[0][0].value, 'Design');
  const removed = service.changeSheetRow(original, id, 0, 'cut');
  assert.equal(removed.rows.length, 1);
  const restored = service.changeSheetRow({ ...original, content: removed }, 'row-deploy', 0, 'pasteRow', service.sheetContent(original).rows[0]);
  assert.equal(restored.rows[1][0].value, 'Design');
  assert.notEqual(restored.rows[1][0].rowId, id);
  assert.throws(() => service.changeSheetRow({ ...original, content: { ...pasted, columnSettings: [{}, { locked: true }, {}] } }, id, 1, 'paste', 'Blocked'), /Unlock/);
});
