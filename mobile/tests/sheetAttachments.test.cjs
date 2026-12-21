const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const ts = require('typescript');
function harness(upload, pickResult) {
  const slots = []; let cursor = 0; const effects = []; const calls = [];
  const jsx = (type, props) => ({ type, props });
  const theme = { main: '#123456', onMain: '#ffffff', s: new Proxy({}, { get: () => ({ color: '#111111', borderColor: '#cccccc', backgroundColor: '#ffffff' }) }) };
  const modules = {
    react: { useState: initial => { const index = cursor++; if (!(index in slots)) slots[index] = initial; return [slots[index], value => { slots[index] = typeof value === 'function' ? value(slots[index]) : value; }]; }, useRef: initial => { const index = cursor++; return slots[index] ||= { current: initial }; }, useCallback: fn => fn, useEffect: (fn, deps) => { const index = cursor++; if (!slots[index] || deps.some((value, i) => value !== slots[index][i])) { slots[index] = deps; effects.push(fn); } } },
    'react/jsx-runtime': { jsx, jsxs: jsx },
    'expo-router': { router: { canGoBack: () => true, back: () => calls.push('back') }, useLocalSearchParams: () => ({ id: '7', rowId: 'row-one' }) },
    'react-native': { ...Object.fromEntries(['View', 'Text', 'Pressable', 'ScrollView', 'ActivityIndicator', 'TextInput', 'Modal'].map(key => [key, key])), Platform: { OS: 'android' }, BackHandler: { addEventListener: () => ({ remove() {} }) }, Alert: { alert: () => {} } },
    'react-native-safe-area-context': { useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) },
    '@/components/sheets/ui': { useSheetTheme: () => theme, SheetButton: 'SheetButton', SheetIcon: 'SheetIcon' },
    '@/components/more-page-layout': { MorePageLayout: 'MorePageLayout' },
    'expo-document-picker': { getDocumentAsync: async options => { assert.equal(options.copyToCacheDirectory, false, 'Android must retain the granted content URI instead of using a cache outside the Expo project'); return pickResult; } },
    'expo-image-picker': { __esModule: true }, 'expo-file-system/legacy': {},
    '../../services/sheets': { sheetContent: sheet => sheet.content, sheetDate: value => value, sheetRequest: async path => { calls.push(path); return path.endsWith('attachments') ? { attachments: [] } : { sheet: { content: { rows: [[{ rowId: 'row-one' }]] } } }; } },
    '../../services/sheetFiles': { uploadSheetAttachment: async (...args) => { calls.push(args); return upload(...args); }, downloadSheetAttachment: async () => {} },
  };
  const context = { exports: {}, AbortController, URL, Date, require: name => { if (!(name in modules)) throw new Error(name); return modules[name]; } };
  const source = fs.readFileSync(`${__dirname}/../src/app/sheet-attachments.tsx`, 'utf8');
  vm.runInNewContext(ts.transpileModule(source, { fileName: 'sheet-attachments.tsx', compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX } }).outputText, context);
  let tree;
  const render = () => { cursor = 0; tree = context.exports.default(); while (effects.length) effects.shift()(); return tree; };
  function* nodes(node) { if (!node || typeof node !== 'object') return; if (Array.isArray(node)) { for (const child of node) yield* nodes(child); return; } yield node; yield* nodes(node.props?.children); }
  const find = (key, value) => [...nodes(tree)].find(node => node.props?.[key] === value);
  const settle = async () => { await new Promise(resolve => setImmediate(resolve)); render(); };
  render();
  return { render, find, settle, calls, modules };
}
test('attachment files are reviewed before uploading and appear after successful upload', async () => {
  const asset = { name: 'report.pdf', uri: 'file:///report.pdf', size: 1024 };
  const app = harness(async () => ({ id: 1, name: asset.name, size: 1024, user: { name: 'Owner' } }), { canceled: false, assets: [asset] });
  await app.settle();
  app.find('accessibilityLabel', 'Add attachment').props.onPress(); app.render();
  await app.find('accessibilityLabel', 'Choose files or photos').props.onPress(); await app.settle();
  assert.equal(app.calls.filter(Array.isArray).length, 0);
  assert.ok(app.find('title', 'UPLOAD'));
  assert.equal(app.render().props.disabled, true, 'Keep tabs disabled while files are pending');
  app.find('title', 'UPLOAD').props.onPress(); await app.settle();
  assert.equal(app.render().props.disabled, false, 'Re-enable tabs after upload');
  assert.equal(app.calls.filter(Array.isArray).length, 1);
  assert.equal(app.calls.find(Array.isArray)[0], 7);
  assert.equal(app.calls.find(Array.isArray)[1], 'row-one');
  assert.ok(app.find('accessibilityLabel', 'Open report.pdf'));
  assert.ok(app.find('children', 'Attachments successfully added'));
});
test('partial upload keeps only failed and remaining files queued for retry', async () => {
  let uploads = 0;
  const app = harness(async (_, __, asset) => { if (++uploads === 2) throw new Error('Connection lost'); return { id: uploads, name: asset.name, size: 1 }; }, { canceled: false, assets: [{ name: 'one.pdf', uri: 'file:///one' }, { name: 'two.pdf', uri: 'file:///two' }] });
  await app.settle(); app.find('accessibilityLabel', 'Add attachment').props.onPress(); app.render();
  await app.find('accessibilityLabel', 'Choose files or photos').props.onPress(); await app.settle();
  app.find('title', 'UPLOAD').props.onPress(); await app.settle();
  assert.ok(app.find('accessibilityLabel', 'Options for two.pdf'));
  assert.equal(app.find('accessibilityLabel', 'Options for one.pdf'), undefined);
  app.find('title', 'UPLOAD').props.onPress(); await app.settle();
  assert.equal(uploads, 3);
  assert.ok(app.find('accessibilityLabel', 'Open one.pdf'));
  assert.ok(app.find('accessibilityLabel', 'Open two.pdf'));
});

test('camera attachment requests permission and queues the captured photo before upload', async () => {
  const app = harness(async (_, __, asset) => ({ id: 9, name: asset.name, size: 200 }), { canceled: true });
  let permissions = 0;
  Object.assign(app.modules['expo-image-picker'], { requestCameraPermissionsAsync: async () => { permissions++; return { granted: true }; }, launchCameraAsync: async options => { assert.equal(options.base64, true); return { canceled: false, assets: [{ uri: 'file:///photo.jpg', base64: 'AQID', fileName: 'photo.jpg', fileSize: 200, mimeType: 'image/jpeg' }] }; } });
  await app.settle(); app.find('accessibilityLabel', 'Add attachment').props.onPress(); app.render();
  await app.find('accessibilityLabel', 'Camera').props.onPress(); await app.settle();
  assert.equal(permissions, 1); assert.equal(app.calls.filter(Array.isArray).length, 0);
  assert.ok(app.find('accessibilityLabel', 'Options for photo.jpg'));
  app.find('title', 'UPLOAD').props.onPress(); await app.settle();
  assert.ok(app.find('accessibilityLabel', 'Open photo.jpg'));
});
test('files over the upload limit never enter the upload queue', async () => {
  const app = harness(() => assert.fail('must not upload'), { canceled: false, assets: [{ name: 'large.zip', uri: 'file:///large', size: 21 * 1024 * 1024 }] });
  await app.settle(); app.find('accessibilityLabel', 'Add attachment').props.onPress(); app.render();
  await app.find('accessibilityLabel', 'Choose files or photos').props.onPress(); await app.settle();
  assert.equal(app.find('title', 'UPLOAD'), undefined);
  assert.ok(app.find('children', 'Choose files smaller than 20 MB each.'));
});
