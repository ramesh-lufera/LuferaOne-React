const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const ts = require('typescript');

const local = 'http://localhost:8000/api';
const hosted = 'https://reactapp.luferatech.com/api';
const attempt = 'a'.repeat(64);
const grant = 'b'.repeat(64);
const verifier = 'c'.repeat(64);

function load(callbackState = attempt, { expoGo = false, dev = true, state = attempt, os = 'android', browser, open, tab, oauth2, token = 'session', user = { id: 42 }, sessionUser = user, failure } = {}) {
  const listeners = {};
  function addEventListener(type, fn) {
    listeners[type] = fn;
    return { remove: () => delete listeners[type] };
  }
  const calls = [];
  const modules = {
    'react-native': { Platform: { OS: os }, AppState: { addEventListener } },
    expo: {
      isRunningInExpoGo: () => expoGo,
      requireOptionalNativeModule: name => name === 'ExpoIntentLauncher' && tab ? { startActivity: tab } : null,
    },
    'expo/internal/bundle-origin': { getBundleOrigin: () => 'http://127.0.0.1:8081' },
    'expo-linking': {
      addEventListener,
      createURL: path => 'exp://127.0.0.1:8081/--/' + path,
      openURL: async url => open(url, listeners),
    },
    'expo-secure-store': { deleteItemAsync: async () => {}, getItemAsync: async () => null },
    'expo-web-browser': {
      async openAuthSessionAsync(url, callback, options) {
        if (browser) return browser(url, callback, options);
        const { provider, mode, terms } = calls.at(-1).body;
        assert.equal(options?.createTask, os === 'android' && provider === 'google' ? false : undefined);
        const signup = mode === 'signup' ? '&mode=signup&terms=' + Number(terms) : '';
        assert.equal(url, 'https://reactapp.luferatech.com/mobile-sign-in#state=' + state + '&provider=' + provider + '&remember=0' + signup);
        assert.equal(callback, mode === 'signup' ? 'luferaone://sign-up' : 'luferaone://sign-in');
        if (callbackState === null) return { type: 'dismiss' };
        return { type: 'success', url: callback + '?state=' + callbackState + '&code=' + grant };
      },
    },
  };
  async function fetch(url, options) {
    const body = options.body && JSON.parse(options.body);
    calls.push({ url, body, authorization: options.headers.Authorization, requestedWith: options.headers['X-Requested-With'] });
    if (failure && url.endsWith(failure)) return { ok: false, status: 401, text: async () => '{"message":"Rejected"}' };
    if (url.endsWith('/user')) return { ok: true, text: async () => JSON.stringify({ user: sessionUser }) };
    if (url.endsWith('/settings')) return { ok: true, text: async () => JSON.stringify({ googleClientId: 'web-client' }) };
    if (url.endsWith('/nonce')) return { ok: true, text: async () => JSON.stringify({ nonce: 'nonce' }) };
    const origin = url.startsWith(hosted) ? 'https://reactapp.luferatech.com' : 'http://localhost:5173';
    const signup = body?.mode === 'signup' ? '&mode=signup&terms=' + Number(body.terms) : '';
    const response = url.endsWith('/start')
      ? { url: origin + '/mobile-sign-in#state=' + state + '&provider=' + body.provider + '&remember=0' + signup, state, verifier }
      : { token, user };
    return { ok: true, text: async () => JSON.stringify(response) };
  }
  for (const name of ['authStorage', 'api', 'browserGoogle', 'socialSignIn']) {
    const source = fs.readFileSync(require.resolve('../services/' + name + '.ts'), 'utf8');
    const { outputText } = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } });
    const exports = {};
    vm.runInNewContext(outputText, {
      exports, require: id => modules[id], fetch, URLSearchParams, __DEV__: dev, setTimeout, clearTimeout,
      window: { google: { accounts: { oauth2 } } }, process: { env: { EXPO_PUBLIC_API_URL: local } },
    });
    modules['./' + name] = exports;
  }
  return { calls, listeners, ...modules['./authStorage'], ...modules['./api'], ...modules['./socialSignIn'] };
}

test('Google sign-in starts, exchanges and uses the session on the hosted API only', async () => {
  const app = load();
  const result = await app.signInWithProvider('Google', false, new AbortController().signal);
  await app.saveAuthToken(result.token, false, result.apiUrl);
  const token = await app.getAuthToken();
  await app.apiRequest('/logout', { token, method: 'POST' });
  assert.deepEqual(app.calls.map(call => call.url), [
    hosted + '/auth/mobile/start', hosted + '/auth/mobile/exchange', hosted + '/user', hosted + '/logout',
  ]);
  assert.deepEqual(app.calls[0].body, { provider: 'google', mode: 'signin', remember: false });
  assert.deepEqual(app.calls[1].body, { state: attempt, verifier, code: grant });
  assert.equal(app.calls[2].authorization, 'Bearer session');
  assert.equal(app.apiUrlForToken('different-token'), local);
  assert.equal(app.apiUrlForToken(), local);
  await app.removeAuthToken();
  assert.equal(await app.getAuthToken(), null);
  assert.equal(app.apiUrlForToken(token), local);
});

for (const signUp of [undefined, { terms: false }, { terms: true }]) {
  const screen = signUp ? 'sign-up' : 'sign-in';
  const scenario = screen + (signUp ? ' terms=' + signUp.terms : '');
  test('Android Google Auth Tab verifies ' + scenario + ' in Expo Go, development and release builds', async () => {
    for (const [expoGo, dev] of [[true, true], [false, true], [false, false]]) {
      const app = load(null, {
        expoGo, dev,
        tab: async (action, params) => {
          assert.equal(action, 'android.intent.action.VIEW');
          assert.equal(params.packageName, expoGo ? 'com.luferatech.luferaone.auth.preview' : undefined);
          assert.equal(params.className, 'com.luferatech.luferaone.auth.GoogleAuthTabActivity');
          assert.deepEqual({ ...params.extra }, { state: attempt, remember: true, ...signUp });
          return { resultCode: -1, extra: { returnUrl: 'luferaone://' + screen + '?state=' + attempt + '&code=' + grant } };
        },
      });
      const session = await app.signInWithProvider('Google', true, new AbortController().signal, signUp);
      assert.equal(session.token, 'session');
      assert.equal(session.apiUrl, hosted);
      assert.deepEqual(app.calls[1].body, { state: attempt, verifier, code: grant });
      assert.equal(app.calls[2].url, hosted + '/user');
      assert.equal(app.calls[2].authorization, 'Bearer session');
    }
  });

  test('iOS Google ' + scenario + ' validates the matching callback and handles cancellation', async () => {
    for (const expoGo of [true, false]) {
      const options = { os: 'ios', expoGo, dev: expoGo, tab: () => assert.fail('unexpected Android tab') };
      const authenticate = app => app.signInWithProvider('Google', false, new AbortController().signal, signUp);
      const success = await authenticate(load(attempt, options));
      assert.equal(success.apiUrl, hosted);
      assert.equal(await authenticate(load(null, options)), null);
      await assert.rejects(authenticate(load('stale', options)), /invalid or has expired/);
    }
  });
}

test('closing the Auth Tab or receiving an invalid result never starts another browser or exchanges a code', async () => {
  const browser = () => assert.fail('unexpected browser fallback');
  const signIn = app => app.signInWithProvider('Google', false, new AbortController().signal);
  const cancelled = load(null, { tab: async () => ({ resultCode: 0 }), browser });
  assert.equal(await signIn(cancelled), null);
  assert.equal(cancelled.calls.length, 1);
  for (const returnUrl of [
    undefined, 'luferaone://sign-in?state=stale&code=' + grant,
    'luferaone://sign-up?state=' + attempt + '&code=' + grant,
    'luferaone://sign-in?state=' + attempt + '&code=' + grant + '&error=denied',
  ]) {
    const app = load(null, { tab: async () => ({ resultCode: -1, extra: { returnUrl } }), browser });
    await assert.rejects(signIn(app), /invalid or has expired/);
    assert.equal(app.calls.length, 1);
  }
});

test('both Google buttons fall back for unsupported Chrome and Facebook never requests an Auth Tab', async () => {
  let launches = 0;
  const app = load(attempt, { tab: async () => { launches++; return { resultCode: 1 }; } });
  for (const provider of ['Google', 'Facebook']) {
    for (const signUp of [undefined, { terms: true }]) {
      const session = await app.signInWithProvider(provider, false, new AbortController().signal, signUp);
      assert.equal(session.token, 'session');
      assert.equal(launches, provider === 'Facebook' || signUp ? 2 : 1);
    }
  }
});

test('Android Google sign-up rejects a sign-in callback, a cancelled tab and an unverified account', async () => {
  for (const expoGo of [true, false]) {
    const authenticate = app => app.signInWithProvider('Google', false, new AbortController().signal, { terms: true });
    const browser = () => assert.fail('unexpected browser fallback');
    const tab = screen => async () => ({
      resultCode: -1, extra: { returnUrl: 'luferaone://' + screen + '?state=' + attempt + '&code=' + grant },
    });
    const wrongScreen = load(null, { expoGo, browser, tab: tab('sign-in') });
    await assert.rejects(authenticate(wrongScreen), /invalid or has expired/);
    assert.equal(wrongScreen.calls.length, 1);
    const cancelled = load(null, { expoGo, browser, tab: async () => ({ resultCode: 0 }) });
    assert.equal(await authenticate(cancelled), null);
    assert.equal(cancelled.calls.length, 1);
    const denied = load(null, { expoGo, browser, tab: tab('sign-up'), user: null });
    await assert.rejects(authenticate(denied), /verify/);
    assert.equal(await denied.getAuthToken(), null);
  }
});

test('Facebook sign-in and sign-up keep the configured API', async () => {
  for (const signup of [false, true]) {
    const app = load();
    const result = await app.signInWithProvider('Facebook', false, new AbortController().signal, signup ? { terms: true } : undefined);
    assert.deepEqual(app.calls.map(call => call.url), [local + '/auth/mobile/start', local + '/auth/mobile/exchange']);
    assert.equal(result.apiUrl, undefined);
  }
});

test('Google sign-in rejects a mismatched callback before exchanging the code', async () => {
  const app = load('wrong-state');
  await assert.rejects(app.signInWithProvider('Google', false, new AbortController().signal), /invalid or has expired/);
  assert.equal(app.calls.length, 1);
});

test('Google sign-up keeps both terms choices and verifies the hosted account before returning a session', async () => {
  for (const terms of [true, false]) {
    const app = load();
    const result = await app.signInWithProvider('Google', false, new AbortController().signal, { terms });
    assert.deepEqual(app.calls[0].body, { provider: 'google', remember: false, mode: 'signup', terms });
    assert.deepEqual(app.calls.map(call => call.url), [hosted + '/auth/mobile/start', hosted + '/auth/mobile/exchange', hosted + '/user']);
    assert.equal(app.calls[2].authorization, 'Bearer session');
    await app.saveAuthToken(result.token, false, result.apiUrl);
    assert.equal(app.apiUrlForToken(await app.getAuthToken()), hosted);
  }
});

test('Google cancellation, invalid returns, rejected exchanges and unverified users cannot create sessions on either screen', async () => {
  for (const signup of [undefined, { terms: true }]) {
    const authenticate = app => app.signInWithProvider('Google', false, new AbortController().signal, signup);
    const cancelled = load(null);
    assert.equal(await authenticate(cancelled), null);
    assert.equal(cancelled.calls.length, 1);
    for (const options of [
      { failure: '/exchange' }, { failure: '/user' }, { token: '  ' }, { user: null },
      { browser: async (_, callback) => ({ type: 'success', url: callback + '?state=' + attempt + '&error=access_denied&code=' + grant }) },
      { browser: async () => ({ type: 'success', url: 'luferaone://dashboard?state=' + attempt + '&code=' + grant }) },
    ]) {
      const app = load(attempt, options);
      await assert.rejects(authenticate(app), /Rejected|did not complete|verify|invalid/);
      assert.equal(await app.getAuthToken(), null);
      if (options.browser) assert.equal(app.calls.length, 1);
    }
  }
});

test('Android Expo Go sign-up returns to sign-up with the original state and code', async () => {
  const app = load(attempt, {
    expoGo: true,
    open: async (url, listeners) => {
      assert.equal(url, 'luferaone://sign-up?expoGoogle=' + attempt + '&expoTerms=1');
      const preview = load(null, {
        browser: async (page, callback) => {
          assert.equal(page, 'https://reactapp.luferatech.com/mobile-sign-in#state=' + attempt + '&provider=google&remember=0&mode=signup&terms=1');
          assert.equal(callback, 'luferaone://sign-up');
          return { type: 'success', url: callback + '?state=' + attempt + '&code=' + grant };
        },
        open: async reply => {
          assert.equal(reply, 'exp://127.0.0.1:8081/--/sign-up?state=' + attempt + '&code=' + grant);
          listeners.url({ url: reply });
        },
      });
      await preview.handleExpoGoogleSignIn(attempt, { terms: true });
    },
  });
  const result = await app.signInWithProvider('Google', false, new AbortController().signal, { terms: true });
  assert.equal(result.token, 'session');
  assert.equal(result.apiUrl, hosted);
  assert.deepEqual(app.listeners, {});
});

test('Android Expo Go exchanges only the code returned by the preview for its own state', async () => {
  const state = 'a'.repeat(64);
  const code = 'b'.repeat(64);
  const app = load(null, {
    expoGo: true, state,
    open: async (url, listeners) => {
      assert.equal(url, 'luferaone://sign-in?expoGoogle=' + state);
      const preview = load(null, {
        browser: async (target, callback, options) => {
          assert.equal(target, 'https://reactapp.luferatech.com/mobile-sign-in#state=' + state + '&provider=google&remember=0');
          assert.equal(callback, 'luferaone://sign-in');
          assert.equal(options.createTask, false);
          return { type: 'success', url: callback + '?state=' + state + '&code=' + code };
        },
        open: async reply => {
          assert.equal(reply, 'exp://127.0.0.1:8081/--/sign-in?state=' + state + '&code=' + code);
          listeners.url({ url: reply.replace(state, 'wrong') });
          listeners.url({ url: reply });
        },
      });
      await preview.handleExpoGoogleSignIn(state);
      assert.equal(preview.calls.length, 0);
    },
  });
  const result = await app.signInWithProvider('Google', false, new AbortController().signal);
  assert.equal(result.token, 'session');
  assert.deepEqual(app.calls[1].body, { state, verifier, code });
  assert.equal(app.calls[1].url, hosted + '/auth/mobile/exchange');
  assert.deepEqual(app.listeners, {});
});

test('cancelling in the preview or getting a stale callback never forwards a code', async () => {
  const state = 'a'.repeat(64);
  for (const result of [{ type: 'dismiss' }, { type: 'success', url: 'luferaone://sign-in?state=stale&code=' + 'b'.repeat(64) }]) {
    const replies = [];
    const preview = load(null, { browser: async () => result, open: async url => replies.push(url) });
    await preview.handleExpoGoogleSignIn(state);
    assert.deepEqual(replies, ['exp://127.0.0.1:8081/--/sign-in?state=' + state]);
  }
});

test('a missing Android preview fails clearly and cleans up Expo Go listeners', async () => {
  const app = load(null, { expoGo: true, open: async () => { throw new Error('unavailable'); } });
  await assert.rejects(app.signInWithProvider('Google', false, new AbortController().signal), /development app/);
  assert.deepEqual(app.listeners, {});
  assert.equal(app.calls.length, 1);
});

test('release builds and iOS use the direct browser callback and ignore preview requests', async () => {
  for (const options of [{ dev: false }, { os: 'ios' }, { os: 'ios', expoGo: true }]) {
    const app = load(attempt, options);
    await app.handleExpoGoogleSignIn('a'.repeat(64));
    const result = await app.signInWithProvider('Google', false, new AbortController().signal);
    assert.equal(result.token, 'session');
    assert.equal(app.calls.length, 3);
  }
});

test('mobile web uses the website Google popup and code endpoint', async () => {
  const oauth2 = { initCodeClient(options) {
    assert.equal(options.client_id, 'web-client');
    assert.equal(options.ux_mode, 'popup');
    assert.equal(options.select_account, true);
    return { requestCode: () => options.callback({ code: 'web-grant' }) };
  } };
  const app = load(null, { os: 'web', oauth2 });
  const result = await app.signInWithProvider('Google', false, new AbortController().signal);
  assert.equal(result.token, 'session');
  assert.deepEqual(app.calls.map(call => call.url), [
    local + '/auth/settings', local + '/auth/google/nonce', local + '/auth/google/code', local + '/user',
  ]);
  assert.deepEqual(app.calls[2].body, { code: 'web-grant', nonce: 'nonce', mode: 'signin', remember: false });
  assert.equal(app.calls[2].requestedWith, 'XMLHttpRequest');
  assert.equal(app.calls[3].authorization, 'Bearer session');
});

test('both mobile Google popup flows reject a session for a different account without registering again', async () => {
  const oauth2 = { initCodeClient: options => ({ requestCode: () => options.callback({ code: 'web-grant' }) }) };
  for (const signUp of [undefined, { terms: true }]) {
    const app = load(null, { os: 'web', oauth2, sessionUser: { id: 43 } });
    await assert.rejects(app.signInWithProvider('Google', false, new AbortController().signal, signUp), /verify/);
    assert.deepEqual(app.calls.filter(call => call.body).map(call => call.url), [local + '/auth/google/code']);
  }
});

test('closing the Google popup cancels mobile web sign-in', async () => {
  const oauth2 = { initCodeClient: options => ({ requestCode: () => options.error_callback({ type: 'popup_closed' }) }) };
  const app = load(null, { os: 'web', oauth2 });
  assert.equal(await app.signInWithProvider('Google', false, new AbortController().signal), null);
  assert.equal(app.calls.length, 1);
});

test('mobile browser Google sign-up passes terms and requires a confirmed user', async () => {
  const oauth2 = { initCodeClient: options => ({ requestCode: () => options.callback({ code: 'web-grant' }) }) };
  for (const terms of [false, true]) {
    const app = load(null, { os: 'web', oauth2 });
    const result = await app.signInWithProvider('Google', false, new AbortController().signal, { terms });
    assert.equal(result.token, 'session');
    assert.deepEqual(app.calls[2].body, { code: 'web-grant', nonce: 'nonce', mode: 'signup', remember: false, terms });
  }
  const invalid = load(null, { os: 'web', oauth2, user: null });
  await assert.rejects(invalid.signInWithProvider('Google', false, new AbortController().signal, { terms: false }), /verify/);
});

