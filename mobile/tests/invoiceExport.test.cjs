const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const ts = require('typescript');
function load(platform, overrides = {}) {
  const calls = [];
  const fileSystem = { cacheDirectory: 'file:///scoped-cache/', EncodingType: { Base64: 'base64' }, StorageAccessFramework: {
    requestDirectoryPermissionsAsync: async () => ({ granted: true, directoryUri: 'content://selected-folder' }),
    createFileAsync: async (...args) => { calls.push(['create', ...args]); return 'content://selected-folder/invoice.pdf'; },
  }, writeAsStringAsync: async (...args) => calls.push(['write', ...args]), deleteAsync: async (...args) => calls.push(['delete', ...args]), ...overrides.fs };
  const modules = {
    'react-native': { Platform: { OS: platform } }, 'expo-file-system/legacy': fileSystem,
    'expo-print': { printToFileAsync: async options => { calls.push(['print', options]); return { uri: 'file:///unreadable-print-path.pdf', base64: 'JVBERi0xLjQ=' }; }, ...overrides.print },
    'expo-sharing': { isAvailableAsync: async () => true, shareAsync: async (...args) => calls.push(['share', ...args]) },
    './billing': { invoiceHtml: () => '<html>Invoice</html>' },
  };
  const context = { exports: {}, require: name => modules[name], Date, Map, Promise, AbortController, setTimeout, clearTimeout };
  vm.runInNewContext(ts.transpileModule(fs.readFileSync(`${__dirname}/../services/invoiceExport.ts`, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText, context);
  return { service: context.exports, calls };
}
const invoice = { invoice_number: 'INV/001', items: [] };
const currency = { code: 'INR', symbol: '₹' };
test('Android writes generated PDF bytes to selected folder and never shares unreadable print path', async () => {
  const { service, calls } = load('android');
  const result = await service.exportInvoices([invoice], currency);
  assert.equal(result.saved, true); assert.equal(result.filename, 'INV-001.pdf');
  assert.equal(calls[0][1].base64, true); assert.equal(calls[0][1].width, 595.28);
  assert.equal(calls.find(call => call[0] === 'create')[1], 'content://selected-folder');
  const write = calls.find(call => call[0] === 'write'); assert.equal(write[1], 'content://selected-folder/invoice.pdf'); assert.equal(write[2], 'JVBERi0xLjQ='); assert.equal(write[3].encoding, 'base64');
  assert.equal(calls.some(call => call[0] === 'share'), false);
});
test('canceling Android folder picker creates no file and reports no saved download', async () => {
  const { service, calls } = load('android', { fs: { StorageAccessFramework: { requestDirectoryPermissionsAsync: async () => ({ granted: false }) } } });
  assert.equal((await service.exportInvoices([invoice], currency)).saved, false);
  assert.equal(calls.some(call => call[0] === 'write'), false);
});
test('iOS shares a file written in scoped cache, then cleans it up', async () => {
  const { service, calls } = load('ios');
  await service.exportInvoices([invoice], currency);
  const share = calls.find(call => call[0] === 'share');
  assert.ok(share[1].startsWith('file:///scoped-cache/')); assert.ok(share[1].endsWith('INV-001.pdf'));
  assert.equal(calls.find(call => call[0] === 'delete')[1], share[1]);
});
test('missing generated PDF bytes and empty selections fail clearly', async () => {
  const { service } = load('android', { print: { printToFileAsync: async () => ({ uri: 'file:///unreadable.pdf' }) } });
  await assert.rejects(service.exportInvoices([invoice], currency), /Unable to generate/);
  await assert.rejects(service.exportInvoices([], currency), /No invoices/);
});
