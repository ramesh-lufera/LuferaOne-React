import { isRunningInExpoGo, requireOptionalNativeModule } from 'expo';
import { getBundleOrigin } from 'expo/internal/bundle-origin';
import * as Linking from 'expo-linking';
import * as WebBrowser from 'expo-web-browser';
import { AppState, Platform } from 'react-native';

import { apiRequest } from './api';
import { browserGoogleSignIn, googleLoginOptions } from './browserGoogle';

export type SocialProvider = 'Facebook' | 'Google';
type SignUp = { terms: boolean };
const WEB_ORIGIN = 'https://reactapp.luferatech.com';
const HEX_VALUE = /^[a-f0-9]{64}$/;

function googlePage(state: string, remember: boolean, signUp?: SignUp) {
  const params = new URLSearchParams({ state, provider: 'google', remember: remember ? '1' : '0' });
  if (signUp) {
    params.set('mode', 'signup');
    params.set('terms', signUp.terms ? '1' : '0');
  }
  return WEB_ORIGIN + '/mobile-sign-in#' + params;
}

function googleCode(url: string, callback: string, state: string) {
  if (!url.startsWith(callback + '?')) return null;
  const params = new URLSearchParams(url.slice(callback.length + 1));
  const code = params.get('code');
  if (params.has('error') || params.getAll('state').length !== 1 || params.get('state') !== state ||
      params.getAll('code').length !== 1 || !code || !HEX_VALUE.test(code)) return null;
  return code;
}

// undefined means the Auth Tab is unavailable. A cancelled tab must never reopen the browser.
async function googleAuthTab(state: string, remember: boolean, signUp?: SignUp) {
  const launcher = requireOptionalNativeModule<{
    startActivity: typeof import('expo-intent-launcher').startActivityAsync;
  }>('ExpoIntentLauncher');
  if (!launcher) return undefined;
  const expoGo = isRunningInExpoGo();
  const result = await launcher.startActivity('android.intent.action.VIEW', {
    className: 'com.luferatech.luferaone.auth.GoogleAuthTabActivity',
    ...(expoGo && { packageName: 'com.luferatech.luferaone.auth.preview' }),
    extra: { state, remember, ...(signUp && { terms: signUp.terms }) },
  }).catch(error => {
    // The separate development activity may not be installed alongside Expo Go.
    if (expoGo && /ActivityNotFoundException|unable to find explicit activity/i.test(error.message)) return undefined;
    throw error;
  });
  if (!result || result.resultCode === 1) return undefined;
  if (result.resultCode !== -1) return null;
  const url = (result.extra as { returnUrl?: unknown })?.returnUrl;
  return typeof url === 'string' ? url : '';
}

// Fallback for Expo Go when only a LuferaOne development build can receive the link.
async function openGoogleFromExpoGo(state: string, signal: AbortSignal, remember: boolean, signUp?: SignUp) {
  const action = signUp ? 'sign-up' : 'sign-in';
  const callback = Linking.createURL(action);
  const launch = new URLSearchParams({ expoGoogle: state });
  if (signUp) launch.set('expoTerms', signUp.terms ? '1' : '0');
  if (remember) launch.set('expoRemember', '1');
  return new Promise<string | null>((resolve, reject) => {
    let resumeTimer: ReturnType<typeof setTimeout> | undefined;
    const timer = setTimeout(() => finish(null), 5 * 60 * 1000);
    const cancel = () => finish(null);
    const links = Linking.addEventListener('url', ({ url }) => {
      if (!url.startsWith(callback + '?')) return;
      const params = new URLSearchParams(url.slice(callback.length + 1));
      if (params.get('state') !== state) return;
      finish(googleCode(url, callback, state));
    });
    const changes = AppState.addEventListener('change', status => {
      clearTimeout(resumeTimer);
      if (status === 'active') resumeTimer = setTimeout(cancel, 1500);
    });
    function finish(code: string | null, error?: Error) {
      links.remove();
      changes.remove();
      clearTimeout(timer);
      clearTimeout(resumeTimer);
      signal.removeEventListener('abort', cancel);
      if (error) reject(error);
      else resolve(code);
    }
    signal.addEventListener('abort', cancel, { once: true });
    Linking.openURL('luferaone://' + action + '?' + launch).catch(() => {
      finish(null, new Error('Google sign-in in Expo Go requires the LuferaOne development app on this device.'));
    });
  });
}

let activeGoogleState: string | undefined;

export async function handleExpoGoogleSignIn(state: string, signUp?: SignUp, remember = false) {
  if (!__DEV__ || Platform.OS !== 'android' || isRunningInExpoGo() || activeGoogleState ||
      !HEX_VALUE.test(state)) return;
  // Return only to this project's Metro server, never to a URL supplied by a link.
  const origin = getBundleOrigin();
  if (!origin) return;
  const action = signUp ? 'sign-up' : 'sign-in';
  const callback = 'luferaone://' + action;
  const expoUrl = origin.replace(/^http/, 'exp') + '/--/' + action;
  const reply = new URLSearchParams({ state });
  activeGoogleState = state;
  try {
    let url = await googleAuthTab(state, remember, signUp);
    if (url === undefined) {
      const result = await WebBrowser.openAuthSessionAsync(
        googlePage(state, remember, signUp), callback, { createTask: false },
      );
      url = result.type === 'success' ? result.url : null;
    }
    const code = url && googleCode(url, callback, state);
    if (code) reply.set('code', code);
  } finally {
    activeGoogleState = undefined;
    await Linking.openURL(expoUrl + '?' + reply);
  }
}

// The website's Google handler saves the user and sends the first welcome email.
// Confirm that session against the same API without registering or emailing again.
async function verifiedGoogleSession(token: string, signal: AbortSignal, baseUrl?: string, expectedId?: number) {
  if (typeof token !== 'string' || !token.trim()) throw new Error('Google sign-in did not complete.');
  const account = await apiRequest<{ user?: { id: number } }>('/user', {
    baseUrl, token, signal, cache: 'no-store',
  });
  if (signal.aborted) return null;
  if (!account?.user?.id || (expectedId !== undefined && account.user.id !== expectedId)) {
    throw new Error('Unable to verify the Google account. Please try again.');
  }
  return { token, apiUrl: baseUrl };
}

export async function signInWithProvider(
  provider: SocialProvider,
  remember: boolean,
  signal: AbortSignal,
  signUp?: SignUp,
): Promise<{ token: string; apiUrl?: string } | null> {
  const action = signUp ? 'sign-up' : 'sign-in';
  const callbackUrl = 'luferaone://' + action;
  const isGoogle = provider === 'Google';
  if (Platform.OS === 'web') {
    if (!isGoogle) throw new Error('Open the LuferaOne mobile app to continue with ' + provider + '.');
    const login = await browserGoogleSignIn(remember, signal, signUp);
    if (!login || signal.aborted) return null;
    return verifiedGoogleSession(login.token, signal, undefined, login.userId);
  }

  // The browser authorizes against the hosted API, which stores the one-time state.
  const baseUrl = isGoogle ? WEB_ORIGIN + '/api' : undefined;
  const options = isGoogle
    ? googleLoginOptions(remember, signUp)
    : { remember, ...(signUp && { mode: 'signup', terms: signUp.terms }) };
  const attempt = await apiRequest<{ url: string; state: string; verifier: string }>('/auth/mobile/start', {
    baseUrl,
    method: 'POST',
    body: JSON.stringify({ provider: provider.toLowerCase(), ...options }),
    signal,
  });
  if (signal.aborted) return null;

  if (isGoogle && (!HEX_VALUE.test(attempt.state) || !HEX_VALUE.test(attempt.verifier))) {
    throw new Error('Unable to start Google sign-in. Please try again.');
  }
  let code: string | null = null;
  const tabUrl = isGoogle && Platform.OS === 'android'
    ? await googleAuthTab(attempt.state, remember, signUp) : undefined;
  if (signal.aborted || tabUrl === null) return null;
  if (tabUrl !== undefined) {
    code = googleCode(tabUrl, callbackUrl, attempt.state);
  } else if (__DEV__ && isGoogle && Platform.OS === 'android' && isRunningInExpoGo()) {
    code = await openGoogleFromExpoGo(attempt.state, signal, remember, signUp);
    if (!code) return null;
  } else {
    const authUrl = isGoogle
      ? googlePage(attempt.state, remember, signUp)
      : attempt.url.replace(/^https?:\/\/localhost:5173\//i, WEB_ORIGIN + '/');
    const browserOptions = isGoogle && Platform.OS === 'android' ? { createTask: false } : undefined;
    const result = await WebBrowser.openAuthSessionAsync(authUrl, callbackUrl, browserOptions);
    if (signal.aborted || result.type !== 'success') return null;
    if (isGoogle) {
      code = googleCode(result.url, callbackUrl, attempt.state);
    } else if (result.url.startsWith(callbackUrl + '?')) {
      const params = new URLSearchParams(result.url.slice(callbackUrl.length + 1));
      if (params.get('state') === attempt.state) code = params.get('code');
    }
  }
  if (signal.aborted) return null;
  if (!code) {
    throw new Error(`This mobile ${action} is invalid or has expired. Please try again.`);
  }

  const { token } = await apiRequest<{ token: string }>('/auth/mobile/exchange', {
    baseUrl,
    method: 'POST',
    body: JSON.stringify({ state: attempt.state, verifier: attempt.verifier, code }),
    signal,
  });
  if (signal.aborted) return null;
  if (isGoogle) return verifiedGoogleSession(token, signal, baseUrl);
  return { token, apiUrl: baseUrl };
}
