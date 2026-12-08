function invoicePrintStyles() {
  const styles = [];
  for (const sheet of document.styleSheets) {
    let rules;
    try { rules = sheet.cssRules; } catch { continue; }
    for (const group of rules) {
      if (group.media?.mediaText !== 'print') continue;
      for (const rule of group.cssRules) {
        if (!rule.selectorText || rule.selectorText.includes('body:has(')) continue;
        const selector = rule.selectorText.replace(/\bbody\s+/g, '');
        styles.push(`.invoice-pdf-export:is(${selector}), .invoice-pdf-export :is(${selector}) { ${rule.style.cssText} }`);
      }
    }
  }
  return styles.join('\n');
}

export async function createInvoicePdf(paper, invoiceNumber, download = false) {
  const { default: html2pdf } = await import('html2pdf.js');
  await document.fonts?.ready;
  const style = document.createElement('style');
  style.textContent = invoicePrintStyles();
  const host = document.createElement('div');
  host.style.cssText = 'position: fixed; left: -100000px; top: 0; width: 194mm; background: white;';
  const copy = paper.cloneNode(true);
  copy.classList.add('invoice-pdf-export');
  host.append(copy);
  document.head.append(style);
  document.body.append(host);
  try {
    await Promise.all(Array.from(copy.querySelectorAll('img'), (image) => image.decode().catch(() => {})));
    const worker = html2pdf().set({
      margin: 8,
      filename: `${String(invoiceNumber || 'invoice').replace(/[^a-zA-Z0-9_-]/g, '-')}.pdf`,
      image: { type: 'jpeg', quality: 0.98 },
      html2canvas: { scale: 2, useCORS: true, backgroundColor: '#ffffff', windowWidth: 1120 },
      jsPDF: { unit: 'mm', format: 'a4', orientation: 'portrait', compress: true },
      pagebreak: { mode: ['css', 'legacy'], avoid: ['tr', '.invoice-paper-header', '.invoice-parties', '.invoice-totals', '.invoice-total-words', '.invoice-paper-footer'] },
    }).from(copy);
    return await (download ? worker.save() : worker.outputPdf('blob'));
  } finally {
    host.remove();
    style.remove();
  }
}

export default async function downloadInvoicePdf(paper, invoiceNumber) {
  await createInvoicePdf(paper, invoiceNumber, true);
}
