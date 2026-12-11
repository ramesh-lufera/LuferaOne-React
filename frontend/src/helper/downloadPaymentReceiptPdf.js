import { paymentReceiptHtml } from './paymentReceiptTemplate';

export default async function downloadPaymentReceiptPdf(receipt, currency, signal) {
  const { default: html2pdf } = await import('html2pdf.js');
  await document.fonts?.ready;
  if (signal?.aborted) return;
  const parsed = new DOMParser().parseFromString(paymentReceiptHtml(receipt, currency), 'text/html');
  const style = document.createElement('style');
  const host = document.createElement('div');
  host.id = 'payment-receipt-pdf-export';
  host.style.cssText = 'width:180mm;background:#fff;';
  const stage = document.createElement('div');
  stage.style.cssText = 'position:fixed;left:-100000px;top:0;width:180mm;';
  stage.append(host);
  // Scope the print template so application themes cannot affect the PDF or page.
  style.textContent = parsed.querySelector('style').textContent.replace(/([^{}]+)\{([^{}]*)\}/g, (_, selector, declarations) => {
    if (selector.trim().startsWith('@')) return '';
    const scoped = selector.split(',').map(value => value.trim() === 'body' ? `#${host.id}` : `#${host.id} ${value.trim()}`).join(',');
    return `${scoped}{${declarations.split(';').filter(value => value.trim()).map(value => `${value} !important`).join(';')}}`;
  });
  // html2canvas supports flex layouts consistently across browsers.
  style.textContent += `#${host.id} .fact{display:flex !important}#${host.id} .fact dt{width:34mm !important;flex-shrink:0 !important}#${host.id} .fact dd{flex:1 !important;min-width:0 !important}`;
  host.append(document.importNode(parsed.querySelector('article'), true));
  document.head.append(style);
  document.body.append(stage);
  try {
    await Promise.all(Array.from(host.querySelectorAll('img'), async image => {
      try { if (image.decode) await image.decode(); }
      catch {
        const fallback = document.createElement('strong');
        const company = receipt.invoice.company || {};
        fallback.textContent = image.closest('.brand') ? company.full_name || 'LuferaOne' : company.site_title || company.full_name || 'LuferaOne';
        image.replaceWith(fallback);
      }
    }));
    if (signal?.aborted) return;
    const reference = String(receipt.payment.reference || receipt.payment.id).replace(/[^a-zA-Z0-9_-]/g, '-');
    await html2pdf().set({
      filename: `Payment-Receipt-${reference}.pdf`, margin: 15,
      image: { type: 'jpeg', quality: 0.98 },
      html2canvas: { scale: 3, useCORS: true, backgroundColor: '#ffffff', windowWidth: 1120 },
      jsPDF: { unit: 'mm', format: 'a4', orientation: 'portrait', compress: true },
      pagebreak: { mode: ['css', 'legacy'], avoid: ['.company-header', '.payment-summary', '.received', '.payment-for', 'tr', 'footer'] },
    }).from(host).save();
  } finally { stage.remove(); style.remove(); }
}
