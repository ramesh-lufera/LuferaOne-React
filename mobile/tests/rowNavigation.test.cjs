const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const ts = require('typescript');
const compile = file => ts.transpileModule(fs.readFileSync(`${__dirname}/../${file}`, 'utf8'), { fileName: file, compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX } }).outputText;

test('bottom pencil and expanded Edit row navigate with the selected stable row ID', async () => {
  const slots = []; let cursor = 0; let started = false; const pushes = [];
  const detail = { sheet: { id: 7, name: 'Tasks', content: { headers: ['Task'], columnWidths: [180], rows: [[{ value: 'First', rowId: 'first' }], [{ value: 'Second', rowId: 'second' }]] } }, row_activity: { comments: {}, attachments: {} } };
  const serviceContext = { exports: {}, Date, Math, require: name => name === './api' ? { apiRequest: async () => detail } : { getAuthToken: async () => 'token' } };
  vm.runInNewContext(compile('services/sheets.ts'), serviceContext);
  const styles = new Proxy({}, { get: () => ({ color: '#111111', backgroundColor: '#ffffff', borderColor: '#cccccc' }) });
  const jsx = (type, props) => ({ type, props });
  const modules = {
    react: { useState: value => { const index = cursor++; if (!(index in slots)) slots[index] = value; return [slots[index], next => { slots[index] = typeof next === 'function' ? next(slots[index]) : next; }]; }, useRef: value => { const index = cursor++; return slots[index] ||= { current: value }; }, useMemo: fn => fn(), useCallback: fn => fn, useEffect: () => {} },
    'react/jsx-runtime': { jsx, jsxs: jsx },
    'expo-router': { router: { push: value => pushes.push(value) }, useLocalSearchParams: () => ({ id: '7' }), useFocusEffect: fn => { if (!started) { started = true; fn(); } } },
    'react-native': { StyleSheet: { create: value => value }, Alert: { alert: () => assert.fail('Unexpected alert') }, ...Object.fromEntries(['View', 'Text', 'Pressable', 'ScrollView', 'RefreshControl', 'ActivityIndicator'].map(name => [name, name])) },
    'react-native-safe-area-context': { useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) },
    '@/components/sheets/ui': { useSheetTheme: () => ({ s: styles, main: '#111111', onMain: '#ffffff' }) },
    '../../services/sheets': serviceContext.exports,
  };
  const context = { exports: {}, AbortController, Date, require: name => modules[name] || new Proxy({}, { get: (_, key) => String(key) }) };
  vm.runInNewContext(compile('src/app/sheet-editor.tsx'), context);
  const render = () => { cursor = 0; return context.exports.default(); };
  render(); await new Promise(resolve => setImmediate(resolve));
  let tree = render();
  const nodes = function* (node) { if (!node || typeof node !== 'object') return; if (Array.isArray(node)) { for (const child of node) yield* nodes(child); return; } yield node; yield* nodes(node.props?.children); };
  const find = predicate => [...nodes(tree)].find(predicate);
  // Select the second row before pressing the actual rendered pencil control.
  find(node => node.props?.accessibilityLabel === 'Row 2, Task: Second').props.onPress();
  tree = render();
  const pencil = find(node => node.props?.label === 'Edit row');
  const button = pencil.type(pencil.props);
  assert.equal(button.props.disabled, false);
  button.props.onPress();
  find(node => typeof node.props?.onEditRow === 'function').props.onEditRow();
  assert.equal(pushes.length, 2);
  for (const destination of pushes) { assert.equal(destination.pathname, '/sheet-row-editor'); assert.equal(destination.params.id, '7'); assert.equal(destination.params.rowId, 'second'); }
  const attachmentTool = find(node => node.props?.label === 'Row attachments');
  attachmentTool.type(attachmentTool.props).props.onPress();
  find(node => typeof node.props?.onAttachments === 'function').props.onAttachments();
  assert.equal(pushes.length, 4);
  for (const destination of pushes.slice(2)) { assert.equal(destination.pathname, '/sheet-attachments'); assert.equal(destination.params.rowId, 'second'); }
});
