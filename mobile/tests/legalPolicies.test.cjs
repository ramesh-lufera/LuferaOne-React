const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const ts = require('typescript');
function load(api, token = 'session') {
  const context = { exports: {}, require: name => name === './api' ? { apiRequest: api } : { getAuthToken: async () => token } };
  vm.runInNewContext(ts.transpileModule(fs.readFileSync(`${__dirname}/../services/legalPolicies.ts`, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText, context);
  return context.exports;
}
for (const kind of ['privacy-policy', 'terms-conditions']) {
  test(`${kind}: preview uses public content and edit uses authorized settings endpoint`, async () => {
    const signal = new AbortController().signal;
    const calls = [];
    const service = load(async (path, options) => { calls.push({ path, options }); return { policy: { content: '<h1>Saved</h1>' } }; });
    await service.loadPolicy(kind, signal);
    await service.loadPolicy(kind, signal, true);
    assert.equal(calls[0].path, `/${kind}`); assert.equal(calls[0].options.token, undefined);
    assert.equal(calls[1].path, `/settings/${kind}`); assert.equal(calls[1].options.token, 'session');
    assert.equal(calls[1].options.signal, signal); assert.equal(calls[0].options.cache, 'no-store');
  });
  test(`${kind}: saves HTML unchanged to shared API and returns sanitized server content`, async () => {
    const service = load(async (path, options) => {
      assert.equal(path, `/settings/${kind}`); assert.equal(options.method, 'PUT'); assert.equal(options.token, 'session');
      assert.equal(JSON.parse(options.body).content, '<h2>Terms</h2><p><strong>Bold</strong></p>');
      return { policy: { content: '<p>Sanitized</p>' } };
    });
    assert.equal((await service.savePolicy(kind, '<h2>Terms</h2><p><strong>Bold</strong></p>')).content, '<p>Sanitized</p>');
  });
}
test('editing without a session makes no API calls', async () => {
  const service = load(() => assert.fail('should not request'), null);
  await assert.rejects(service.loadPolicy('privacy-policy', new AbortController().signal, true), /sign in/);
  await assert.rejects(service.savePolicy('terms-conditions', '<p>Text</p>'), /sign in/);
});
test('permission and validation errors propagate without retrying a write', async () => {
  const failure = Object.assign(new Error('Forbidden'), { status: 403 }); let calls = 0;
  const service = load(async () => { calls++; throw failure; });
  await assert.rejects(service.savePolicy('privacy-policy', '<p>Text</p>'), error => error === failure);
  assert.equal(calls, 1);
});

test('native policy document escapes embedded content and produces valid editor JavaScript', () => {
  const source = ts.transpileModule(fs.readFileSync(`${__dirname}/../src/components/legal-policy-content.native.tsx`, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX } }).outputText;
  const context = { exports: {}, require: () => ({}) };
  vm.runInNewContext(`${source};exports.build = documentHtml;`, context);
  const html = context.exports.build('<p>Text</p><script>alert("test")</script>', 'Terms and Conditions', true);
  assert.equal((html.match(/<script>/g) || []).length, 1);
  const script = html.match(/<script>([\s\S]*)<\/script>/)[1];
  assert.doesNotThrow(() => new vm.Script(script));
  assert.ok(script.includes('window.policySaved'));
  const embedded = JSON.parse(script.match(/const data=(.*?); const editor=/)[1]);
  assert.equal(embedded.content, '<p>Text</p><script>alert("test")</script>');
});
