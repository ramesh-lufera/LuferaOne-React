
import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';

const TOKEN_KEY = 'luferaone_auth_token';
let session: { token: string; apiUrl?: string } | null = null;

export function getSessionApiUrl(token?: string) {
  return session && session.token === token ? session.apiUrl : undefined;
}

export async function saveAuthToken(token: string, remember = true, apiUrl?: string) {
  await removeAuthToken();
  if (Platform.OS === 'web') {
    (remember ? localStorage : sessionStorage).setItem(TOKEN_KEY, token);
  } else if (remember) {
    await SecureStore.setItemAsync(TOKEN_KEY, token);
  } else {
    session = { token, apiUrl };
  }
}

export async function getAuthToken() {
  if (Platform.OS === 'web') {
    return typeof window === 'undefined' ? null : sessionStorage.getItem(TOKEN_KEY) || localStorage.getItem(TOKEN_KEY);
  }
  return session?.token ?? await SecureStore.getItemAsync(TOKEN_KEY);
}

export async function removeAuthToken() {
  session = null;
  if (Platform.OS === 'web') {
    sessionStorage.removeItem(TOKEN_KEY);
    localStorage.removeItem(TOKEN_KEY);
  } else {
    await SecureStore.deleteItemAsync(TOKEN_KEY);
  }
}
