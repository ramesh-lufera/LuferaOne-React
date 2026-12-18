import * as FileSystem from 'expo-file-system/legacy';
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import { Platform } from 'react-native';
import { saveBillingDownload } from './billingDownloads';
import { Currency, Invoice, invoiceHtml } from './billing';

export function invoiceFilename(invoices: Invoice[]) {
  return `${(invoices.length === 1 ? invoices[0].invoice_number : 'All-invoices').replace(/[^a-zA-Z0-9_-]/g, '-') || 'Invoice'}.pdf`;
}

export async function inlineLogos(invoices: Invoice[]) {
  const images = new Map<string, Promise<string | null>>();
  function load(url?: string | null) {
    if (!url) return Promise.resolve(null);
    if (url.startsWith('data:image/')) return Promise.resolve(url);
    if (!images.has(url)) images.set(url, (async () => {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 8000);
      try {
        const response = await fetch(url, { signal: controller.signal });
        if (!response.ok) return null;
        const type = response.headers.get('Content-Type')?.split(';')[0];
        if (!type || !['image/png', 'image/jpeg', 'image/webp'].includes(type)) return null;
        const bytes = new Uint8Array(await response.arrayBuffer());
        let binary = '';
        for (let offset = 0; offset < bytes.length; offset += 8192) binary += String.fromCharCode(...bytes.subarray(offset, offset + 8192));
        return `data:${type};base64,${btoa(binary)}`;
      } catch { return null; }
      finally { clearTimeout(timeout); }
    })());
    return images.get(url)!;
  }
  return Promise.all(invoices.map(async invoice => ({ ...invoice, company_logo_url: await load(invoice.company_logo_url), invoice_settings_logo_url: await load(invoice.invoice_settings_logo_url) })));
}

export async function exportInvoices(invoices: Invoice[], currency: Currency, email?: string): Promise<{ saved: boolean; filename: string }> {
  if (!invoices.length) throw new Error('No invoices to download.');
  const filename = invoiceFilename(invoices);
  const prepared = Platform.OS === 'web' ? invoices : await inlineLogos(invoices);
  return exportPdf(invoiceHtml(prepared, currency), filename, email);
}

export async function exportPdf(html: string, filename: string, email?: string): Promise<{ saved: boolean; filename: string }> {
  if (Platform.OS === 'web') {
    const preview = window.open('', '_blank');
    if (!preview) throw new Error('Allow popups to save invoices as PDF.');
    preview.document.write(html); preview.document.close();
    preview.focus(); preview.print();
    return { saved: false, filename };
  }
  // The print module's temporary path may be outside Expo Go's readable scope.
  // Use the returned bytes instead of handing that path to the sharing module.
  const result = await Print.printToFileAsync({ html, base64: true, width: 595.28, height: 841.89 });
  if (!result.base64) throw new Error('Unable to generate the PDF. Please try again.');
  if (email) {
    await saveBillingDownload(email, filename, result.base64);
    return { saved: true, filename };
  }
  if (Platform.OS === 'android') {
    const permission = await FileSystem.StorageAccessFramework.requestDirectoryPermissionsAsync();
    if (!permission.granted) return { saved: false, filename };
    const uri = await FileSystem.StorageAccessFramework.createFileAsync(permission.directoryUri, filename, 'application/pdf');
    try { await FileSystem.writeAsStringAsync(uri, result.base64, { encoding: FileSystem.EncodingType.Base64 }); }
    catch (failure) { await FileSystem.deleteAsync(uri, { idempotent: true }).catch(() => {}); throw failure; }
    return { saved: true, filename };
  }
  if (!(await Sharing.isAvailableAsync())) throw new Error('File sharing is unavailable on this device.');
  if (!FileSystem.cacheDirectory) throw new Error('Unable to access the PDF export folder.');
  const uri = `${FileSystem.cacheDirectory}${Date.now()}-${filename}`;
  try {
    await FileSystem.writeAsStringAsync(uri, result.base64, { encoding: FileSystem.EncodingType.Base64 });
    await Sharing.shareAsync(uri, { mimeType: 'application/pdf', UTI: 'com.adobe.pdf', dialogTitle: filename });
  } finally { await FileSystem.deleteAsync(uri, { idempotent: true }).catch(() => {}); }
  return { saved: false, filename };
}

export async function printBillingHtml(html: string) {
  if (Platform.OS === 'web') {
    const preview = window.open('', '_blank');
    if (!preview) throw new Error('Allow popups to print this document.');
    preview.document.write(html); preview.document.close(); preview.focus(); preview.print();
    return;
  }
  await Print.printAsync({ html });
}
export async function printInvoices(invoices: Invoice[], currency: Currency) {
  const prepared = Platform.OS === 'web' ? invoices : await inlineLogos(invoices);
  await printBillingHtml(invoiceHtml(prepared, currency));
}
