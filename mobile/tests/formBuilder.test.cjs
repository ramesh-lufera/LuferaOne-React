/* global __dirname */
const { test } = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const ts = require('typescript');

function load(token = 'session', response = new Response('{}')) {
  const calls = [];
  const auth = { getAuthToken: async () => token, getSessionApiUrl: () => 'https://example.test/api' };
  function compile(name, imports) {
    const context = {
      exports: {}, URL, FormData, Error, process: { env: {} }, require: key => imports[key],
      fetch: async (url, options) => { calls.push({ url, ...options }); return response.clone(); },
    };
    const code = fs.readFileSync(`${__dirname}/../services/${name}.ts`, 'utf8');
    vm.runInNewContext(ts.transpileModule(code, {
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
    }).outputText, context);
    return context.exports;
  }
  const api = compile('api', { './authStorage': auth });
  class ExpoFile extends Blob {
    constructor(uri) {
      assert.equal(uri, 'file:///cache/report.pdf');
      super(['native file bytes'], { type: 'application/pdf' });
    }
  }
  return { ...compile('formBuilder', { './api': api, './authStorage': auth, 'expo-file-system': { File: ExpoFile } }), calls };
}

const draft = { title: 'Feedback', description: '', active: true, fields: [] };

test('forms use the current account and avoid requests without a session', async () => {
  const service = load(null);
  await assert.rejects(service.listForms(), /sign in/);
  assert.equal(service.calls.length, 0);
  const account = load();
  await account.listForms();
  await account.getForm(17);
  assert.equal(account.calls[0].url, 'https://example.test/api/builder-forms');
  assert.equal(account.calls[1].url, 'https://example.test/api/builder-forms/17');
  assert.equal(account.calls[1].headers.Authorization, 'Bearer session');
});

test('creation and editing preserve field IDs, options, review status and settings', async () => {
  const service = load();
  const field = { ...service.newField('checkbox'), wizardReview: 'approved' };
  assert.notEqual(field.id, service.newField('checkbox').id);
  const form = { ...draft, fields: [field], submissionRowPosition: 'top', savedFromWizard: true, submissionRedirectUrl: null };
  await service.saveForm(undefined, form);
  await service.saveForm(4, form);
  assert.equal(service.calls[0].method, 'POST');
  assert.equal(service.calls[1].method, 'PUT');
  assert.equal(service.calls[1].headers['Content-Type'], 'application/json');
  assert.deepEqual(JSON.parse(service.calls[1].body), form);
  assert.throws(() => service.saveForm(4, { ...form, submissionAction: 'link', submissionRedirectUrl: 'file:///tmp' }), /HTTP/);
  assert.equal(service.calls.length, 2);
});

test('reviews, activation and sharing use the web endpoint payloads', async () => {
  const service = load();
  await service.setActive(2, false);
  await service.reviewFields(2, 'a', 'approved');
  await service.reviewFields(2, ['a', 'b'], 'rejected');
  const details = { recipient: 'recipient@example.org', cc: true, subject: 'Form', message: 'Please review' };
  await service.emailForm(draft, details);
  assert.deepEqual(service.calls.map(call => [call.method, call.url.split('/builder-forms')[1], JSON.parse(call.body)]), [
    ['PATCH', '/2/active', { active: false }],
    ['PATCH', '/2/field-review', { fieldId: 'a', decision: 'approved' }],
    ['PATCH', '/2/field-review', { bulk: true, fieldIds: ['a', 'b'], decision: 'rejected' }],
    ['POST', '/share-email', { ...draft, ...details }],
  ]);
});

test('preview snapshots preserve the form but exclude private email and wizard settings', () => {
  const service = load();
  const original = { ...draft, title: 'A & B + #1', fields: [service.newField('signature')] };
  const link = new URL(service.previewUrl({ ...original, emailAdmin: true, savedFromWizard: true,
    adminEmailMessage: 'Private note', adminEmailRecipients: ['private@example.org'] }));
  assert.equal(link.pathname, '/form-builder');
  assert.equal(new URLSearchParams(link.hash.slice(1)).get('view-form'), JSON.stringify(original));
});

test('submissions allow fetch to generate the multipart boundary and preserve skipped positions', async () => {
  const service = load();
  const form = { id: 19, revision: 'x'.repeat(64), draft: { ...draft, fields: ['text', 'text', 'checkbox', 'file'].map(service.newField) } };
  await service.submitForm(form, [undefined, 'A', ['Red', 'Blue'], { name: 'file.txt', file: new Blob(['hello']) }], 'you@example.org');
  const { headers, body, url } = service.calls[0];
  assert.equal(url, 'https://example.test/api/builder-forms/19/submissions');
  assert.equal(headers['Content-Type'], undefined);
  assert.equal(body.get('revision'), form.revision);
  assert.equal(body.get('copyEmail'), 'you@example.org');
  assert.equal(body.has('answers[0]'), false);
  assert.equal(body.get('answers[1]'), 'A');
  assert.deepEqual(body.getAll('answers[2][]'), ['Red', 'Blue']);
  assert.equal(body.get('answers[3]').name, 'file.txt');
});

test('native document picker URIs are sent as readable files with the original name', async () => {
  const service = load();
  const form = { id: 8, revision: 'a'.repeat(64), draft: { ...draft, fields: [service.newField('file')] } };
  await service.submitForm(form, [{ uri: 'file:///cache/report.pdf', name: 'monthly report.pdf' }]);
  const file = service.calls[0].body.get('answers[0]');
  assert.equal(file.name, 'monthly report.pdf');
  assert.equal(file.type, 'application/pdf');
  assert.equal(await file.text(), 'native file bytes');
});

test('failed submissions surface server conflicts without duplicate writes', async () => {
  const service = load('session', Response.json({ message: 'This form changed.' }, { status: 409 }));
  await assert.rejects(service.submitForm({ id: 10, draft, revision: 'x'.repeat(64) }, []), /form changed/);
  assert.equal(service.calls.length, 1);
});

test('preview validation checks required choices, numbers, email, dates and upload limits', () => {
  const { answerError, newField, choices } = load();
  assert.ok(answerError({ ...newField('checkbox'), required: true }, []));
  assert.deepEqual([...choices({ ...newField('checkbox'), checkboxOptions: ' A\nA\n\n B ' })], ['A', 'B']);
  const range = { ...newField('number'), validation: 'range', min: '0', max: '10' };
  assert.ok(answerError(range, '-1'));
  assert.equal(answerError(range, '0'), '');
  assert.ok(answerError(newField('email'), 'abc'));
  assert.ok(answerError(newField('date'), '2026-02-29'));
  assert.equal(answerError(newField('datetime-local'), '2026-02-28T09:13'), '');
  assert.ok(answerError({ ...newField('file'), validation: 'size', maxFileSize: '2' }, { size: 2000001 }));
});
