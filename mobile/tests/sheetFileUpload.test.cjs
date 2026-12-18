const { test } = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const ts = require('typescript');
function load(platform, response = { ok: true, json: async () => ({ attachment: { id: 8, name: 'report.pdf' } }) }) {
  const calls = []; const parts = [];
  class ExpoFile { constructor(uri) { this.uri = uri; } async bytes() { return new Uint8Array([1, 2, 3]); } }
  class Multipart { append(key, part, filename) { if (platform !== 'web') assert.equal(typeof part.bytes, 'function', 'native uploads must contain a readable file, not a URI descriptor'); parts.push({ key, part, filename }); } }
  const context = { exports: {}, process: { env: { EXPO_PUBLIC_API_URL: 'http://192.168.1.5:8000/api' } }, Blob, Uint8Array, atob, FormData: Multipart, fetch: async (...args) => { calls.push(args); return response; }, require: name => {
    if (name === 'expo-file-system') return { File: ExpoFile };
    if (name === 'react-native') return { Platform: { OS: platform } };
    if (name === './authStorage') return { getAuthToken: async () => 'session' };
    return {};
  } };
  vm.runInNewContext(ts.transpileModule(fs.readFileSync(`${__dirname}/../services/sheetFiles.ts`, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText, context);
  return { service: context.exports, calls, parts, ExpoFile };
}
test('native upload sends an Expo File with filename, authorization and cancellation', async () => {
  const { service, calls, parts, ExpoFile } = load('android');
  const controller = new AbortController();
  const result = await service.uploadSheetAttachment(4, 'row-one', { uri: 'file:///cache/report.pdf', name: 'report.pdf', mimeType: 'application/pdf' }, controller.signal);
  assert.equal(result.id, 8);
  assert.ok(parts[0].part instanceof ExpoFile); assert.equal(parts[0].filename, 'report.pdf'); assert.equal(parts[0].key, 'file');
  assert.equal(calls[0][0], 'http://192.168.1.5:8000/api/sheets/4/rows/row-one/attachments');
  assert.equal(calls[0][1].headers.Authorization, 'Bearer session'); assert.equal(calls[0][1].headers['Content-Type'], undefined); assert.equal(calls[0][1].signal, controller.signal);
});
test('web upload preserves the browser File and sheet attachment endpoint', async () => {
  const { service, calls, parts } = load('web'); const file = { name: 'browser.pdf' };
  await service.uploadSheetAttachment(4, ':sheet', { file, uri: 'blob:browser', name: 'browser.pdf' });
  assert.equal(parts[0].part, file); assert.equal(calls[0][0], 'http://192.168.1.5:8000/api/sheets/4/attachments');
});
test('server upload failures propagate and do not report success', async () => {
  const { service } = load('ios', { ok: false, json: async () => ({ message: 'File too large' }) });
  await assert.rejects(service.uploadSheetAttachment(4, 'row-one', { uri: 'file:///report', name: 'report' }), /File too large/);
});

test('camera upload uses returned image bytes without reading an inaccessible camera cache file', async () => {
  const { service, parts, ExpoFile } = load('android');
  await service.uploadSheetAttachment(4, 'row-one', { uri: 'file:///outside-project/photo.png', name: 'photo.png', base64: 'AQID' });
  assert.equal(parts[0].part instanceof ExpoFile, false);
  assert.equal(parts[0].filename, 'photo.jpg');
  assert.equal(parts[0].part.type, 'image/jpeg');
  assert.deepEqual(Array.from(await parts[0].part.bytes()), [1, 2, 3]);
});
