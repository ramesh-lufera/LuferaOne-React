import * as FileSystem from 'expo-file-system/legacy';
import { File } from 'expo-file-system';
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import { Platform } from 'react-native';

export type BillingDownload = { filename: string; uri: string; savedAt: number };
function folder(email: string) {
  if (!email || !FileSystem.documentDirectory) throw new Error('Unable to access your downloads.');
  const account = Array.from(email).map(char => char.charCodeAt(0).toString(16)).join('-');
  return `${FileSystem.documentDirectory}billing-downloads/${account}/`;
}
export async function saveBillingDownload(email: string, filename: string, base64: string): Promise<BillingDownload> {
  const directory = folder(email);
  await FileSystem.makeDirectoryAsync(directory, { intermediates: true });
  const savedAt = Date.now();
  const safeName = filename.replace(/[^a-zA-Z0-9_.-]/g, '-');
  const uri = `${directory}${savedAt}-${Math.random().toString(36).slice(2, 8)}--${safeName}`;
  try { await FileSystem.writeAsStringAsync(uri, base64, { encoding: FileSystem.EncodingType.Base64 }); }
  catch (failure) { await FileSystem.deleteAsync(uri, { idempotent: true }).catch(() => {}); throw failure; }
  return { filename: safeName, uri, savedAt };
}
export async function listBillingDownloads(email: string): Promise<BillingDownload[]> {
  if (Platform.OS === 'web') return [];
  const directory = folder(email);
  if (!(await FileSystem.getInfoAsync(directory)).exists) return [];
  const names = await FileSystem.readDirectoryAsync(directory);
  return names.filter(name => /^\d+-[a-z0-9]+--.+\.pdf$/i.test(name)).map(name => ({
    filename: name.slice(name.indexOf('--') + 2), savedAt: Number(name.split('-')[0]), uri: directory + name,
  })).sort((a, b) => b.savedAt - a.savedAt);
}
export async function openBillingDownload(file: BillingDownload) { await new File(file.uri).preview(); }
export async function printBillingDownload(file: BillingDownload) { await Print.printAsync({ uri: file.uri }); }
export async function shareBillingDownload(file: BillingDownload) {
  if (!(await Sharing.isAvailableAsync())) throw new Error('Sharing is unavailable on this device.');
  await Sharing.shareAsync(file.uri, { mimeType: 'application/pdf', UTI: 'com.adobe.pdf', dialogTitle: file.filename });
}
