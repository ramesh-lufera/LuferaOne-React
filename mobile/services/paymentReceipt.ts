import { amountInWords, billingMoney, billingRequest, getInvoice, type Currency, type Invoice, type Payment } from './billing';
import { exportPdf, inlineLogos, printBillingHtml } from './invoiceExport';

export type PaymentReceipt = { payment: Payment; invoice: Invoice };
export async function loadPaymentReceipt(id: number, signal: AbortSignal): Promise<PaymentReceipt> {
  const { payment } = await billingRequest<{ payment: Payment }>(`/payments/${id}`, signal);
  const invoice = await getInvoice(payment.invoice_id, signal);
  if (payment.id !== id || invoice.id !== payment.invoice_id) throw new Error('Unable to match the payment to its invoice. Please try again.');
  return { payment, invoice };
}

function receiptDate(value: string) {
  if (!value) return '—';
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return value.split('-').reverse().join('/');
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '—' : new Intl.DateTimeFormat('en-GB', { day: '2-digit', month: '2-digit', year: 'numeric' }).format(date);
}

export function paymentReceiptHtml({ payment, invoice }: PaymentReceipt, currency: Currency) {
  const escape = (value: unknown) => String(value ?? '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]!);
  const money = (value: number) => escape(billingMoney(value, currency));
  const image = (url: string | null | undefined, alt: string) => url && /^(https?:\/\/|data:image\/(png|jpeg|webp);base64,)/i.test(url) ? `<img src="${escape(url)}" alt="${alt}">` : '';
  const company = invoice.company || {};
  const payer = payment.payer || {
    name: invoice.customer_name || payment.title, address: invoice.customer_address,
    email: invoice.customer_email, phone: invoice.customer_phone,
  };
  const address = [company.address, company.city, company.state, company.zip_code, company.country].filter(Boolean).join(', ');
  return `<!doctype html><html><head><meta charset="utf-8"><title>Payment Receipt ${escape(payment.reference)}</title><style>
    @page{size:A4;margin:15mm}*{box-sizing:border-box}body{margin:0;color:#263445;background:#fff;font-family:Arial,Helvetica,sans-serif;font-size:10pt;line-height:1.55}p,h1,h2,dl,dd{margin:0}.receipt{display:flex;flex-direction:column;min-height:266mm;width:100%}
    .company-header{display:flex;justify-content:space-between;align-items:center;gap:10mm;padding-bottom:8mm;border-bottom:1px solid #dce3e9;break-inside:avoid}.brand{width:44%;min-width:0}.brand img{max-width:65mm;max-height:22mm;object-fit:contain}.brand-name{font-size:19pt;line-height:1.3;font-weight:700;color:#007d83;overflow-wrap:anywhere}.company{width:52%;min-width:0;text-align:right;font-size:9pt;line-height:1.6;overflow-wrap:anywhere}.company h2{font-size:10pt;font-weight:700;margin-bottom:2mm}
    h1{text-align:center;font-size:16pt;letter-spacing:1.4px;font-weight:700;margin:9mm 0 10mm;color:#1d2d3d}.payment-summary{display:flex;align-items:flex-start;justify-content:space-between;gap:8mm;break-inside:avoid}.facts{flex:1;min-width:0}.fact{display:grid;grid-template-columns:34mm minmax(0,1fr);gap:4mm;align-items:start;margin-bottom:5mm}.fact dt{font-weight:400;color:#6b7786;font-size:9pt}.fact dd{padding-bottom:2mm;border-bottom:1px solid #e0e6ec;font-weight:600;overflow-wrap:anywhere;font-size:10pt}.amount-box{width:52mm;flex-shrink:0;background:#31934b;color:#fff;padding:8mm 4mm;border-radius:2mm;text-align:center}.amount-label{font-size:10pt;font-weight:600;margin-bottom:3mm}.amount{font-size:19pt;font-weight:700;line-height:1.25;overflow-wrap:anywhere}.currency{font-size:8pt;margin-top:2mm;letter-spacing:1px}
    .received{display:flex;justify-content:space-between;gap:12mm;align-items:flex-end;margin:8mm 0 10mm;break-inside:avoid}.payer{width:60%;min-width:0;overflow-wrap:anywhere}.section-label{font-size:10pt;color:#6b7786;font-weight:600;margin-bottom:3mm}.payer-name{font-size:11pt;font-weight:700;margin-bottom:2mm}.address{white-space:pre-wrap}.signature{width:51mm;text-align:center;color:#6b7786;font-size:9pt;padding-top:18mm}.signature-line{border-top:1px solid #aab5c0;padding-top:3mm}
    .payment-for{border-top:1px solid #dce3e9;padding-top:6mm;break-inside:avoid}.payment-for h2{font-size:11pt;font-weight:700;margin-bottom:5mm}table{width:100%;border-collapse:collapse;table-layout:fixed;font-size:9.5pt}th,td{padding:4mm 3mm;text-align:left;vertical-align:top;overflow-wrap:anywhere}th{font-weight:600;color:#536171;background:#f3f6f8;border-top:1px solid #e0e6ec;border-bottom:1px solid #dce3e9}td{border-bottom:1px solid #dce3e9}th:nth-child(1){width:27%}th:nth-child(2){width:23%}th:nth-child(3),th:nth-child(4){width:25%}th:nth-child(n+3),td:nth-child(n+3){text-align:right}tr{break-inside:avoid}.notes{padding-top:5mm;font-size:9pt;color:#6b7786;white-space:pre-wrap;overflow-wrap:anywhere}
    footer{margin-top:auto;padding-top:5mm;border-top:1px solid #dce3e9;display:flex;align-items:center;justify-content:center;gap:2mm;color:#82909d;font-size:8pt;break-inside:avoid}footer img{max-width:30mm;max-height:8mm;object-fit:contain}footer strong{color:#536171}.footer-space{height:12mm;flex-shrink:0}
  </style></head><body><article class="receipt">
    <header class="company-header"><div class="brand">${image(invoice.company_logo_url, 'Company logo') || `<div class="brand-name">${escape(company.full_name || 'LuferaOne')}</div>`}</div><div class="company"><h2>${escape(company.full_name || 'Company details not configured')}</h2>${address ? `<p>${escape(address)}</p>` : ''}${company.phone_number ? `<p>${escape([company.phone_country_code, company.phone_number].filter(Boolean).join(' '))}</p>` : ''}${company.email ? `<p>${escape(company.email)}</p>` : ''}${company.website ? `<p>${escape(company.website)}</p>` : ''}${company.gstin ? `<p>GSTIN: ${escape(company.gstin)}</p>` : ''}</div></header>
    <h1>PAYMENT RECEIPT</h1>
    <section class="payment-summary"><dl class="facts">${[['Payment Date', receiptDate(payment.paid_at)], ['Reference Number', payment.reference], ['Payment Mode', payment.payment_method || '—'], ['Amount Received in Words', amountInWords(payment.amount_cents)]].map(([label, value]) => `<div class="fact"><dt>${label}</dt><dd>${escape(value)}</dd></div>`).join('')}</dl><div class="amount-box"><div class="amount-label">Amount Received</div><div class="amount">${money(payment.amount_cents)}</div><div class="currency">${escape(currency.code)}</div></div></section>
    <section class="received"><div class="payer"><p class="section-label">Received From</p><p class="payer-name">${escape(payer.name)}</p>${payer.business_name && payer.business_name !== payer.name ? `<p>${escape(payer.business_name)}</p>` : ''}${payer.address ? `<p class="address">${escape(payer.address)}</p>` : ''}${payer.email ? `<p>${escape(payer.email)}</p>` : ''}${payer.phone ? `<p>${escape(payer.phone)}</p>` : ''}</div><div class="signature"><div class="signature-line">Authorized Signature</div></div></section>
    <section class="payment-for"><h2>Payment for</h2><table><thead><tr><th>Invoice Number</th><th>Invoice Date</th><th>Invoice Amount</th><th>Payment Amount</th></tr></thead><tbody><tr><td>${escape(invoice.invoice_number)}</td><td>${escape(receiptDate(invoice.issued_on))}</td><td>${money(invoice.total_cents)}</td><td>${money(payment.amount_cents)}</td></tr></tbody></table></section>
    ${payment.remarks ? `<p class="notes"><strong>Remarks:</strong> ${escape(payment.remarks)}</p>` : ''}
    <div class="footer-space"></div><footer>Crafted with ease using ${image(invoice.invoice_settings_logo_url, 'Invoice settings logo') || `<strong>${escape(company.site_title || company.full_name || 'LuferaOne')}</strong>`}</footer>
  </article></body></html>`;
}

export async function exportPaymentReceipt(receipt: PaymentReceipt, currency: Currency, email?: string) {
  const [invoice] = await inlineLogos([receipt.invoice]);
  const filename = `Payment-Receipt-${receipt.payment.reference.replace(/[^a-zA-Z0-9_-]/g, '-') || receipt.payment.id}.pdf`;
  return exportPdf(paymentReceiptHtml({ ...receipt, invoice }, currency), filename, email);
}

export async function printPaymentReceipt(receipt: PaymentReceipt, currency: Currency) {
  const [invoice] = await inlineLogos([receipt.invoice]);
  await printBillingHtml(paymentReceiptHtml({ ...receipt, invoice }, currency));
}
