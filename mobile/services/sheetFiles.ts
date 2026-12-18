import * as FileSystem from 'expo-file-system/legacy';
import { File } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { Platform } from 'react-native';
import type { DocumentPickerAsset } from 'expo-document-picker';
import { apiUrlForToken } from './api';
import { getAuthToken } from './authStorage';
import type { SheetAttachment } from './sheets';
async function access(sheet: number, row: string) {
  const token = await getAuthToken();
  const baseUrl = apiUrlForToken(token ?? undefined);
  if (!token || !baseUrl) throw new Error('Please sign in to access sheet files.');
  return { url: `${baseUrl}/sheets/${sheet}${row === ':sheet' ? '' : `/rows/${encodeURIComponent(row)}`}/attachments`, headers: { Accept: 'application/json', Authorization: `Bearer ${token}` } };
}
export async function uploadSheetAttachment(sheet: number, row: string, asset: DocumentPickerAsset & { base64?: string | null }, signal?: AbortSignal): Promise<SheetAttachment> {
  const { url, headers } = await access(sheet, row);
  const body = new FormData();
  if (Platform.OS === 'web' && asset.file) body.append('file', asset.file, asset.name);
  else if (asset.base64) {
    const bytes = Uint8Array.from(atob(asset.base64), character => character.charCodeAt(0));
    body.append('file', new Blob([bytes], { type: 'image/jpeg' }), asset.name.replace(/\.[^.]+$/, '') + '.jpg');
  } else body.append('file', new File(asset.uri), asset.name);
  const response = await fetch(url, { method: 'POST', headers, body, signal });
  const data = await response.json();
  if (!response.ok) throw new Error(data.message || 'Unable to upload attachment.');
  return data.attachment;
}
export async function downloadSheetAttachment(sheet: number, row: string, file: SheetAttachment) {
  const { url, headers } = await access(sheet, row);
  if (Platform.OS === 'web') {
    const response = await fetch(`${url}/${file.id}/file`, { headers });
    if (!response.ok) throw new Error(`Unable to download file (HTTP ${response.status}).`);
    const objectUrl = URL.createObjectURL(await response.blob());
    const link = document.createElement('a'); link.href = objectUrl; link.download = file.name; link.click();
    setTimeout(() => URL.revokeObjectURL(objectUrl), 1000); return;
  }
  if (!FileSystem.cacheDirectory || !await Sharing.isAvailableAsync()) throw new Error('File sharing is unavailable on this device.');
  const filename = file.name.replace(/[^a-zA-Z0-9._-]/g, '_') || 'attachment';
  const target = `${FileSystem.cacheDirectory}sheet-${sheet}-${file.id}-${filename}`;
  try {
    const result = await FileSystem.downloadAsync(`${url}/${file.id}/file`, target, { headers });
    if (result.status !== 200) throw new Error(`Unable to download file (HTTP ${result.status}).`);
    await Sharing.shareAsync(result.uri, { mimeType: file.mime_type, dialogTitle: file.name });
  } finally { await FileSystem.deleteAsync(target, { idempotent: true }).catch(() => {}); }
}
