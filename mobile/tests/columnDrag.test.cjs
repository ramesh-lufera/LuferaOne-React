const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const ts = require('typescript');
function render(overrides = {}) {
  const gestures = []; const previews = []; const saves = []; const moves = []; const drops = [];
  const theme = { main: '#123456', onMain: '#ffffff', s: { input: { backgroundColor: '#ffffff', borderColor: '#eeeeee' }, text: { color: '#111111' } } };
  const context = { exports: {}, Math, require(name) {
    if (name === 'react') return { useMemo: factory => factory() };
    if (name === 'react-native') return { PanResponder: { create: handlers => { gestures.push(handlers); return { panHandlers: {} }; } }, StyleSheet: { create: styles => styles } };
    if (name === 'react/jsx-runtime') return { jsx: () => null, jsxs: () => null };
    return { useSheetTheme: () => theme };
  } };
  vm.runInNewContext(ts.transpileModule(fs.readFileSync(`${__dirname}/../src/components/sheets/draggable-column-header.tsx`, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX } }).outputText, context);
  context.exports.DraggableColumnHeader({ name: 'Age', index: 1, width: 220, originalWidth: 180, disabled: false, moveDisabled: false, onBegin() {}, onResize: value => previews.push(value), onResizeEnd: value => saves.push(value), onMove: value => moves.push(value), onMoveEnd: value => drops.push(value), onCancel() {}, ...overrides });
  return { resize: gestures[0], move: gestures[1], previews, saves, moves, drops };
}
test('resize previews use the starting width, stay within limits, and commit on release', () => {
  const view = render();
  view.resize.onPanResponderGrant();
  view.resize.onPanResponderMove(null, { dx: 40 });
  view.resize.onPanResponderMove(null, { dx: 50 });
  view.resize.onPanResponderMove(null, { dx: -1000 });
  view.resize.onPanResponderMove(null, { dx: 2000 });
  assert.deepEqual(view.previews, [220, 230, 120, 1200]);
  assert.deepEqual(view.saves, []);
  view.resize.onPanResponderRelease(null, { dx: 50 });
  assert.deepEqual(view.saves, [230]);
});
test('reorder handles respect disabled states and pass the final drag offset', () => {
  const blocked = render({ moveDisabled: true });
  assert.equal(blocked.move.onStartShouldSetPanResponder(), false);
  const view = render();
  assert.equal(view.move.onStartShouldSetPanResponder(), true);
  view.move.onPanResponderMove(null, { dx: 220 });
  view.move.onPanResponderRelease(null, { dx: 250 });
  assert.deepEqual(view.moves, [220]); assert.deepEqual(view.drops, [250]);
  assert.equal(render({ disabled: true }).resize.onStartShouldSetPanResponder(), false);
});
