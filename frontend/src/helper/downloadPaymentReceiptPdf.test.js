/* global jest, test, expect, afterEach */
import downloadPaymentReceiptPdf from './downloadPaymentReceiptPdf';
import { paymentReceiptHtml } from './paymentReceiptTemplate';
import html2pdf from 'html2pdf.js';
jest.mock('html2pdf.js', () => ({ __esModule: true, default: jest.fn() }));
afterEach(() => { jest.clearAllMocks(); document.querySelectorAll('#payment-receipt-pdf-export').forEach(node => node.parentElement.remove()); });
const payment = { id: 12, reference: 'PAY/000012', paid_at: '2026-12-09T12:00:00Z', payment_method: 'Bank Transfer', amount_cents: 179882, remarks: 'Received <bank>' };
const invoice = { id: 4, invoice_number: 'INV-004', issued_on: '2026-12-01', total_cents: 1179882, customer_name: 'A & B <script>bad()</script>', customer_address: 'Chennai', company: { full_name: 'Example Company' } };
const currency = { symbol: '₹', code: 'INR' };
const receipt = { payment, invoice };

test('receipt preserves reference sections and separates payment amount from invoice total', () => {
  const html = paymentReceiptHtml(receipt, currency);
  for (const label of ['PAYMENT RECEIPT', 'Received From', 'Authorized Signature', 'Payment for', 'Invoice Number', 'Payment Amount', 'One Thousand Seven Hundred Ninety Eight and Eighty Two Paise Only']) expect(html).toContain(label);
  expect(html).toContain('₹1,798.82'); expect(html).toContain('₹11,798.82'); expect(html).toContain('01/12/2026');
  expect(html).not.toContain('<script>'); expect(html).toContain('A &amp; B &lt;script&gt;');
});

test('downloads only the scoped receipt with a named A4 PDF and removes temporary content', async () => {
  const save = jest.fn().mockResolvedValue();
  const from = jest.fn().mockReturnValue({ save });
  const set = jest.fn().mockReturnValue({ from });
  html2pdf.mockReturnValue({ set });
  await downloadPaymentReceiptPdf(receipt, currency);
  expect(set).toHaveBeenCalledWith(expect.objectContaining({ filename: 'Payment-Receipt-PAY-000012.pdf', margin: 15, jsPDF: expect.objectContaining({ format: 'a4' }), html2canvas: expect.objectContaining({ scale: 3 }) }));
  const paper = from.mock.calls[0][0];
  expect(paper.id).toBe('payment-receipt-pdf-export'); expect(paper.querySelector('article')).not.toBeNull();
  expect(paper.textContent).toContain('PAYMENT RECEIPT'); expect(paper.textContent).toContain('PAY/000012');
  expect(save).toHaveBeenCalledTimes(1); expect(document.getElementById(paper.id)).toBeNull();
});

test('failed downloads clean up staged receipt and preserve the error for retry', async () => {
  html2pdf.mockReturnValue({ set: () => ({ from: () => ({ save: async () => { throw new Error('Export failed'); } }) }) });
  await expect(downloadPaymentReceiptPdf(receipt, currency)).rejects.toThrow('Export failed');
  expect(document.getElementById('payment-receipt-pdf-export')).toBeNull();
});

test('aborted requests do not trigger a file download', async () => {
  const controller = new AbortController(); controller.abort();
  await downloadPaymentReceiptPdf(receipt, currency, controller.signal);
  expect(html2pdf).not.toHaveBeenCalled();
});

test('receipt header uses current company branding and received-from uses the paid customer profile', () => {
  const html = paymentReceiptHtml({ payment: { ...payment, payer: { name: 'Current Payer', business_name: 'Payer Business', address: 'Current Street', email: 'payer@example.test', phone: '9000012345' } }, invoice: { ...invoice, company_logo_url: 'data:image/png;base64,bG9nbw==', company: { full_name: 'Current Company', email: 'accounts@example.test' } } }, currency);
  for (const value of ['Current Company', 'accounts@example.test', 'data:image/png;base64,bG9nbw==', 'Current Payer', 'Payer Business', 'Current Street', 'payer@example.test', '9000012345']) expect(html).toContain(value);
  expect(html).not.toContain('A &amp; B');
});
