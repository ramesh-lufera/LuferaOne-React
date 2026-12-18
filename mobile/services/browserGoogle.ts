import { apiRequest } from './api';

type GoogleOAuth = {
  initCodeClient(options: {
    client_id: string;
    scope: string;
    ux_mode: 'popup';
    select_account: boolean;
    callback: (response: { code?: string }) => void;
    error_callback: (error: { type: string }) => void;
  }): { requestCode(): void };
};

let google: Promise<GoogleOAuth> | undefined;
let settings: Promise<{ googleClientId: string }> | undefined;

function loadGoogle() {
  const readClient = () => (window as Window & { google?: { accounts?: { oauth2?: GoogleOAuth } } }).google?.accounts?.oauth2;
  const client = readClient();
  if (client) return Promise.resolve(client);
  return new Promise<GoogleOAuth>((resolve, reject) => {
    const script = document.createElement('script');
    const fail = () => {
      clearTimeout(timer);
      script.remove();
      reject(new Error('Unable to load Google sign-in. Please try again.'));
    };
    const timer = setTimeout(fail, 15000);
    script.src = 'https://accounts.google.com/gsi/client';
    script.async = true;
    script.onerror = fail;
    script.onload = () => {
      clearTimeout(timer);
      const oauth = readClient();
      if (oauth) resolve(oauth);
      else fail();
    };
    document.head.appendChild(script);
  });
}

// Preload on the browser sign-in screen so requestCode runs during the user's click.
export async function prepareBrowserGoogle() {
  google ??= loadGoogle().catch(error => { google = undefined; throw error; });
  settings ??= apiRequest<{ googleClientId: string }>('/auth/settings', { cache: 'no-store' })
    .catch(error => { settings = undefined; throw error; });
  const [oauth, { googleClientId }] = await Promise.all([google, settings]);
  if (!googleClientId) throw new Error('Google sign-in is not configured.');
  return { oauth, googleClientId };
}

// Keep the same account creation options for the hosted handoff and the Google popup.
export function googleLoginOptions(remember: boolean, signUp?: { terms: boolean }) {
  return signUp
    ? { mode: 'signup', remember, terms: signUp.terms }
    : { mode: 'signin', remember };
}

export async function browserGoogleSignIn(remember: boolean, signal: AbortSignal, signUp?: { terms: boolean }) {
  const { oauth, googleClientId } = await prepareBrowserGoogle();
  if (signal.aborted) return null;
  const code = await new Promise<string | null>((resolve, reject) => {
    const cancel = () => resolve(null);
    signal.addEventListener('abort', cancel, { once: true });
    oauth.initCodeClient({
      client_id: googleClientId,
      scope: 'openid email profile',
      ux_mode: 'popup',
      select_account: true,
      callback: response => resolve(response.code || null),
      error_callback: error => {
        if (error.type === 'popup_closed') cancel();
        else reject(new Error('Unable to open Google. Please allow popups and try again.'));
      },
    }).requestCode();
  });
  if (!code || signal.aborted) return null;
  const { nonce } = await apiRequest<{ nonce: string }>('/auth/google/nonce', { signal, cache: 'no-store' });
  const result = await apiRequest<{ token: string; user?: { id: number } }>('/auth/google/code', {
    method: 'POST',
    headers: { 'X-Requested-With': 'XMLHttpRequest' },
    body: JSON.stringify({ code, nonce, ...googleLoginOptions(remember, signUp) }),
    signal,
  });
  if (signal.aborted) return null;
  if (typeof result?.token !== 'string' || !result.token.trim() || !result.user?.id) {
    throw new Error('Unable to verify the Google account. Please try again.');
  }
  return { token: result.token, userId: result.user.id };
}
