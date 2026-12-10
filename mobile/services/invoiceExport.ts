import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import { Platform } from 'react-native';
import { Currency, Invoice, invoiceHtml } from './billing';

export async function exportInvoices(invoices: Invoice[], currency: Currency) {
  const html = invoiceHtml(invoices, currency);
  if (Platform.OS === 'web') {
    const preview = window.open('', '_blank');
    if (!preview) throw new Error('Allow popups to save invoices as PDF.');
    preview.document.write(html); preview.document.close();
    preview.focus(); preview.print();
    return;
  }
  if (!(await Sharing.isAvailableAsync())) throw new Error('File sharing is unavailable on this device.');
  const { uri } = await Print.printToFileAsync({ html });
  await Sharing.shareAsync(uri, { mimeType: 'application/pdf', UTI: '.pdf', dialogTitle: invoices.length === 1 ? invoices[0].invoice_number : 'All invoices' });
}
