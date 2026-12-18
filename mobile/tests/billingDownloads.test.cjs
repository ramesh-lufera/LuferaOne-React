const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const ts = require('typescript');
test('PDF downloads persist per account and can be printed from the saved file', async () => {
  const files = new Map(); const calls = [];
  const modules = {
    'react-native': { Platform: { OS: 'android' } },
    'expo-file-system/legacy': {
      documentDirectory: 'file:///documents/', EncodingType: { Base64: 'base64' },
      makeDirectoryAsync: async () => {},
      writeAsStringAsync: async (uri, bytes) => files.set(uri, bytes),
      getInfoAsync: async uri => ({ exists: [...files.keys()].some(key => key.startsWith(uri)) }),
      readDirectoryAsync: async uri => [...files.keys()].filter(key => key.startsWith(uri)).map(key => key.slice(uri.length)),
    },
    'expo-file-system': { File: class { constructor(uri) { this.uri = uri; } async preview() { calls.push(['open', this.uri]); } } },
    'expo-print': { printAsync: async options => calls.push(['print', options.uri]) },
    'expo-sharing': { isAvailableAsync: async () => true, shareAsync: async uri => calls.push(['share', uri]) },
  };
  const context = { exports: {}, require: name => modules[name], Date, Math };
  vm.runInNewContext(ts.transpileModule(fs.readFileSync(`${__dirname}/../services/billingDownloads.ts`, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText, context);
  const service = context.exports;
  const first = await service.saveBillingDownload('one@example.com', 'INV-1.pdf', 'pdf-bytes');
  await service.saveBillingDownload('two@example.com', 'Receipt-2.pdf', 'receipt-bytes');
  const downloads = await service.listBillingDownloads('one@example.com');
  assert.equal(downloads.length, 1); assert.equal(downloads[0].filename, 'INV-1.pdf');
  assert.equal(files.get(first.uri), 'pdf-bytes');
  assert.ok(first.uri.startsWith('file:///documents/'));
  await service.openBillingDownload(first); await service.shareBillingDownload(first); await service.printBillingDownload(first);
  assert.deepEqual(calls, [['open', first.uri], ['share', first.uri], ['print', first.uri]]);
});
