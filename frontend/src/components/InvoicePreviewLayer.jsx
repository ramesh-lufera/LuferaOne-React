import { useEffect, useRef, useState } from 'react';
import { Modal } from 'react-bootstrap';
import { Link, useSearchParams } from 'react-router-dom';
import { Icon } from '@iconify/react/dist/iconify.js';
import { api } from '../services/api';
import useActiveCurrency from '../helper/useActiveCurrency';
import RecordPaymentModal from './RecordPaymentModal';
import amountInWords from '../helper/amountInWords';
import downloadInvoicePdf, { createInvoicePdf } from '../helper/downloadInvoicePdf';
import './InvoicePreviewLayer.css';

const formatDate = (value) => /^\d{4}-\d{2}-\d{2}/.test(value || '') ? value.slice(0, 10).split('-').reverse().join('/') : '—';

export default function InvoicePreviewLayer() {
  const { currency, money: formatMoney, error: currencyError, retry: retryCurrency } = useActiveCurrency();
  const money = (cents) => formatMoney(Number(cents || 0) / 100);
  const [params] = useSearchParams();
  const id = params.get('id');
  const [invoice, setInvoice] = useState(null);
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);
  const [paymentOpen, setPaymentOpen] = useState(false);
  const [notice, setNotice] = useState('');
  const paperRef = useRef(null);
  const [downloading, setDownloading] = useState(false);
  const [sending, setSending] = useState(false);
  const [sendOpen, setSendOpen] = useState(false);
  const [recipientEmail, setRecipientEmail] = useState('');
  const [sendError, setSendError] = useState('');
  const [downloadError, setDownloadError] = useState('');
  useEffect(() => {
    setInvoice(null);
    setPaymentOpen(false);
    setSendOpen(false);
    setNotice('');
    if (!/^[1-9][0-9]*$/.test(id || '')) { setError('Select an invoice from the Invoice List.'); return; }
    const controller = new AbortController();
    setError('');
    api(`/invoices/${id}`, { signal: controller.signal }).then(({ invoice }) => {
      if (!controller.signal.aborted) setInvoice(invoice);
    }).catch((failure) => { if (!controller.signal.aborted) setError(failure.message); });
    return () => controller.abort();
  }, [id, attempt]);
  function paymentSaved(result) {
    setInvoice((current) => {
      const paid = Number(current.paid_cents || 0) + Math.round(Number(result.payment.amount) * 100);
      const balance = Math.max(0, Number(current.total_cents) - paid);
      return { ...current, paid_cents: paid, balance_cents: balance, status: balance === 0 ? 'Paid' : 'Partially paid' };
    });
    setNotice(result.message);
  }
  function printInvoice() {
    window.print();
  }
  async function sendInvoice(event) {
    event.preventDefault();
    if (!event.currentTarget.reportValidity() || !currency || sending || !paperRef.current) return;
    setSending(true);
    setSendError('');
    setNotice('');
    try {
      const pdf = await createInvoicePdf(paperRef.current, invoice.invoice_number);
      const body = new FormData();
      body.append('pdf', pdf, 'invoice.pdf');
      body.append('customer_email', recipientEmail.trim());
      const result = await api(`/invoices/${invoice.id}/send`, { method: 'POST', body });
      setNotice(result.message);
      setSendOpen(false);
    } catch (failure) {
      setSendError(failure.message || 'Unable to send the invoice. Please try again.');
    } finally {
      setSending(false);
    }
  }
  async function downloadPdf() {
    if (!currency || downloading || !paperRef.current) return;
    setDownloading(true);
    setDownloadError('');
    try {
      await downloadInvoicePdf(paperRef.current, invoice.invoice_number);
    } catch {
      setDownloadError('Unable to download the invoice PDF. Please try again.');
    } finally {
      setDownloading(false);
    }
  }
  if (error) return <div className="alert alert-danger" role="alert">{error} <Link to="/invoice-list">Invoice List</Link> <button type="button" className="btn btn-sm btn-outline-danger" onClick={() => setAttempt((value) => value + 1)}>Try again</button></div>;
  if (!invoice) return <p role="status" className="p-24">Loading invoice...</p>;
  const company = invoice.company || {};
  const address = [company.address, company.city, company.state, company.zip_code, company.country].filter(Boolean).join(', ');
  const paid = Number(invoice.paid_cents || 0);
  const balance = invoice.balance_cents ?? Math.max(0, invoice.total_cents - paid);
  const notes = (invoice.notes || '').split(/\r?\n/).filter((line) => !line.trimStart().startsWith('Subscription:')).join('\n').trim();
  return <div className="card invoice-preview-page">
    <div className="invoice-preview-toolbar">
      {invoice.can_edit && <Link className="btn btn-primary invoice-tool invoice-tool-edit" to={`/invoice-edit?id=${invoice.id}`}><Icon icon="lucide:edit" aria-hidden="true" />Edit Invoice</Link>}
      <button type="button" className="btn btn-primary invoice-tool invoice-tool-payment" disabled={!invoice.can_record_payment} onClick={() => { setNotice(''); setPaymentOpen(true); }}><Icon icon="lucide:clipboard" aria-hidden="true" />Record Payment</button>
      <button type="button" className="btn btn-primary invoice-tool invoice-tool-send" disabled={!currency || sending} onClick={() => { setRecipientEmail(''); setSendError(''); setNotice(''); setSendOpen(true); }}><Icon icon="lucide:send" aria-hidden="true" />{sending ? 'Sending...' : 'Send Invoice'}</button>
      <button type="button" className="btn btn-primary invoice-tool invoice-tool-print" disabled={!currency} onClick={() => printInvoice()}><Icon icon="lucide:printer" aria-hidden="true" />Print</button>
      <button type="button" className="btn btn-primary invoice-tool invoice-tool-pdf" disabled={!currency || downloading} onClick={downloadPdf}><Icon icon="lucide:file-down" aria-hidden="true" />{downloading ? 'Downloading...' : 'Download PDF'}</button>
    </div>
    {currencyError && <div role="alert" className="alert alert-danger m-24 invoice-preview-notice">Unable to load the active currency. <button type="button" className="btn btn-sm btn-outline-danger" onClick={retryCurrency}>Try again</button></div>}
    {notice && <div role="status" className="alert alert-success m-24 invoice-preview-notice">{notice}</div>}
    {downloadError && <div role="alert" className="alert alert-danger m-24 invoice-preview-notice">{downloadError}</div>}
    <div className="invoice-preview-content"><article ref={paperRef} className="invoice-preview-paper" aria-label={`Invoice ${invoice.invoice_number}`}>
      <header className="invoice-paper-header">
        <div className="invoice-paper-logo">{invoice.company_logo_url ? <img src={invoice.company_logo_url} alt="Company logo" /> : <strong>{company.full_name || 'Invoice'}</strong>}</div>
        <div className="invoice-company"><h2>{company.full_name || 'Company details not configured'}</h2>{address && <p>{address}</p>}{company.phone_number && <p>{company.phone_country_code} {company.phone_number}</p>}{company.website && <p>{company.website}</p>}{company.gstin && <p>GSTIN: {company.gstin}</p>}</div>
      </header>
      <div className="invoice-paper-heading"><span>{Number(balance) === 0 ? 'Tax Invoice' : 'Proforma Invoice'}</span></div>
      <div className="invoice-parties">
        <div className="invoice-bill-to"><p>Bill To:</p><strong>{invoice.customer_name}</strong><p className="invoice-address">{invoice.customer_address}</p>{invoice.customer_email && <p>{invoice.customer_email}</p>}{invoice.customer_phone && <p>{invoice.customer_phone}</p>}</div>
        <dl className="invoice-meta"><div><dt>Invoice#</dt><dd>{invoice.invoice_number}</dd></div><div><dt>Invoice Date</dt><dd>{formatDate(invoice.issued_on)}</dd></div><div><dt>Terms</dt><dd>{invoice.payment_method || '—'}</dd></div><div><dt>Status</dt><dd>{invoice.status || 'Pending'}</dd></div>{invoice.due_on && <div><dt>Due Date</dt><dd>{formatDate(invoice.due_on)}</dd></div>}</dl>
      </div>
      <div className="invoice-line-scroll"><table className="invoice-line-table"><thead><tr><th scope="col">S.No</th><th scope="col">Item</th><th scope="col">Rate</th><th scope="col">Tax</th><th scope="col">Amount</th></tr></thead><tbody>{invoice.items.map((item, index) => <tr key={index}><td>{index + 1}</td><td>{item.description}{item.quantity > 1 && <small className="invoice-item-quantity">Qty: {item.quantity}{item.unit ? ` ${item.unit}` : ''}</small>}</td><td>{money(item.rate_cents ?? Math.round(Number(item.unit_price) * 100))}</td><td>{money(item.tax_cents || 0)}</td><td>{money(item.line_total_cents)}</td></tr>)}</tbody></table></div>
      <dl className="invoice-totals"><div><dt>Total</dt><dd>{money(invoice.total_cents)}</dd></div><div><dt>Payment Made</dt><dd>{money(paid)}</dd></div><div><dt>Balance Due</dt><dd>{money(balance)}</dd></div></dl>
      <p className="invoice-total-words">Total In Words <strong><em>{amountInWords(invoice.total_cents)}</em></strong></p>
      {notes && <p className="invoice-paper-notes">{notes}</p>}
      <footer className="invoice-paper-footer">Crafted with ease using {invoice.invoice_settings_logo_url ? <img src={invoice.invoice_settings_logo_url} alt="Invoice settings logo" /> : <strong>{company.site_title || company.full_name || 'Lufera'}</strong>}</footer>
    </article></div>
    <Modal show={sendOpen} onHide={() => { if (!sending) setSendOpen(false); }} centered className="send-invoice-modal" aria-labelledby="send-invoice-title" backdrop={sending ? 'static' : true} keyboard={!sending}>
      <Modal.Header closeButton={!sending}><Modal.Title id="send-invoice-title">Send Invoice</Modal.Title></Modal.Header>
      <form onSubmit={sendInvoice}>
        <Modal.Body>
          {sendError && <div role="alert" className="alert alert-danger">{sendError}</div>}
          <label className="form-label" htmlFor="send-invoice-email">Enter the Email ID you want to send: <span className="text-danger">*</span></label>
          <input id="send-invoice-email" name="customer_email" type="email" className="form-control" required autoFocus maxLength={254} value={recipientEmail} disabled={sending} onChange={(event) => setRecipientEmail(event.target.value)} />
        </Modal.Body>
        <Modal.Footer><button type="button" className="btn btn-secondary" disabled={sending} onClick={() => setSendOpen(false)}>Close</button><button type="submit" className="btn btn-primary" disabled={sending}>{sending ? 'Sending...' : 'Send'}</button></Modal.Footer>
      </form>
    </Modal>
    <RecordPaymentModal balanceCents={balance} show={paymentOpen} onHide={() => setPaymentOpen(false)} invoiceId={invoice.id} invoiceNumber={invoice.invoice_number} onSave={(payload) => api('/payments', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) })} onSaved={paymentSaved} />
  </div>;
}
