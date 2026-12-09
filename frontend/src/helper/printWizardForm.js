export default function printWizardForm({ title, description, fields }) {
  const paper = document.createElement('article');
  paper.className = 'wizard-form-print';
  paper.style.cssText = 'background: #fff; color: #172033; font: 14px/1.5 Arial, sans-serif; overflow-wrap: anywhere;';

  function appendText(tag, text, styles) {
    const element = document.createElement(tag);
    element.textContent = text;
    element.style.cssText = styles;
    paper.append(element);
  }

  appendText('h1', title, 'font: bold 25px/1.25 Arial, sans-serif; color: #172033; margin: 0 0 12px;');
  if (description) appendText('p', description, 'white-space: pre-wrap; margin: 0 0 20px;');
  for (const { label, values } of fields) {
    appendText('h2', label, 'font: bold 14px/1.5 Arial, sans-serif; color: #172033; margin: 12px 0 4px; break-after: avoid;');
    appendText('p', values.join('\n') || '\u00a0',
      'white-space: pre-wrap; min-height: 26px; margin: 0; padding: 2px 0 8px; border-bottom: 1px solid #d9dee7;');
  }

  document.body.append(paper);
  const cleanup = () => paper.remove();
  window.addEventListener('afterprint', cleanup, { once: true });
  try {
    window.print();
  } catch (error) {
    window.removeEventListener('afterprint', cleanup);
    cleanup();
    throw error;
  }
}
