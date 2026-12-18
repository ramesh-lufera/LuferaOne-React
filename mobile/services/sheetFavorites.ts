import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';

function keyFor(email: string) {
  return `sheet_favorites_${Array.from(email).map(character => character.charCodeAt(0).toString(16)).join('_')}`;
}
export async function loadSheetFavorites(email: string): Promise<number[]> {
  const key = keyFor(email);
  const value = Platform.OS === 'web' ? localStorage.getItem(key) : await SecureStore.getItemAsync(key);
  if (!value) return [];
  const parsed: unknown = JSON.parse(value);
  return Array.isArray(parsed) ? parsed.filter((id): id is number => Number.isSafeInteger(id) && id > 0) : [];
}
export async function storeSheetFavorites(email: string, ids: number[]) {
  const key = keyFor(email);
  const value = JSON.stringify(ids);
  if (Platform.OS === 'web') localStorage.setItem(key, value);
  else await SecureStore.setItemAsync(key, value);
}
