const { test } = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const ts = require('typescript');
function load() {
  const storage = new Map();
  const context = { exports: {}, Array, Number, JSON, require: name => name === 'react-native' ? { Platform: { OS: 'android' } } : {
    getItemAsync: async key => storage.get(key) || null,
    setItemAsync: async (key, value) => { assert.match(key, /^[\w.-]+$/); storage.set(key, value); },
  } };
  vm.runInNewContext(ts.transpileModule(fs.readFileSync(`${__dirname}/../services/sheetFavorites.ts`, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText, context);
  return { ...context.exports, storage };
}
test('favorite sheets persist independently for each account on the device', async () => {
  const service = load();
  await service.storeSheetFavorites('alice@example.com', [1, 8]);
  await service.storeSheetFavorites('bob@example.com', [5]);
  assert.deepEqual(await service.loadSheetFavorites('alice@example.com'), [1, 8]);
  assert.deepEqual(await service.loadSheetFavorites('bob@example.com'), [5]);
  assert.equal((await service.loadSheetFavorites('new@example.com')).length, 0);
  await service.storeSheetFavorites('alice@example.com', [8]);
  assert.deepEqual(await service.loadSheetFavorites('alice@example.com'), [8]);
  assert.deepEqual(await service.loadSheetFavorites('bob@example.com'), [5]);
});
