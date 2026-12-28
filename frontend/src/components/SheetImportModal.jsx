/* eslint-disable react/prop-types */
import { useRef, useState } from 'react';
import { Modal, Offcanvas } from 'react-bootstrap';
import { api } from '../services/api';
import { importContent, importComments } from '../helper/sheetImport';
import './Sheets.css';

export default function SheetImportModal({ sheet, onClose, onImported, beforeImport }) {
  const [workbook, setWorkbook] = useState(null);
  const [worksheet, setWorksheet] = useState('');
  const [columns, setColumns] = useState([]);
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const parserRef = useRef(null);
  const busyRef = useRef(false);
  function configure(book, title) {
    const matrix = parserRef.current.utils.sheet_to_json(book.Sheets[title], { header: 1, raw: false, defval: '', blankrows: true });
    const width = matrix.reduce((maximum, cells) => Math.max(maximum, cells.length), 0);
    setColumns(Array.from({ length: Math.min(width, 50) }, (_, index) => ({ index, name: String(matrix[0]?.[index] || `Column Field ${index + 1}`) })));
  }
  async function choose(event) {
    const file = event.target.files?.[0]; setWorkbook(null); setError(''); setConfirm(false);
    if (!file) return;
    if (!/\.(csv|xlsx|xls)$/i.test(file.name)) { setError('Choose a CSV, XLSX, or XLS file.'); return; }
    if (file.size > 5 * 1024 * 1024) { setError('Choose a file smaller than 5 MB.'); return; }
    setBusy(true); busyRef.current = true;
    try {
      const parser = await import('xlsx'); parserRef.current = parser;
      const buffer = await new Promise((resolve, reject) => { const reader = new FileReader(); reader.onload = () => resolve(reader.result); reader.onerror = () => reject(new Error('Unable to read this file.')); reader.readAsArrayBuffer(file); });
      const book = parser.read(buffer, { type: 'array', cellFormula: false, raw: true, cellDates: true });
      if (!book.SheetNames.length) throw new Error('No worksheets were found in this file.');
      const title = book.SheetNames.includes('Sheet1') ? 'Sheet1' : book.SheetNames.find((name) => name !== 'Comments') || book.SheetNames[0];
      setWorkbook(book); setWorksheet(title);
      configure(book, title);
    } catch { setError('Unable to read this file. Check that it is a valid, unencrypted CSV or Excel workbook.'); }
    finally { setBusy(false); busyRef.current = false; }
  }
  async function submit() {
    if (busyRef.current || !workbook || !columns.length) return;
    busyRef.current = true; setBusy(true); setError('');
    try {
      const parser = parserRef.current;
      const source = workbook.Sheets[worksheet];
      if (source['!ref'] && parser.utils.decode_range(source['!ref']).e.c >= 50) throw new Error('Import supports up to 50 data columns.');
      const matrix = parser.utils.sheet_to_json(source, { header: 1, raw: false, defval: '', blankrows: true });
      const ordered = columns;
      const hasComments = Boolean(workbook.Sheets.Comments && worksheet !== 'Comments');
      const sourceRows = matrix.slice(1).map((row, index) => ({ row, index })).filter(({ row }) => hasComments || ordered.some((column) => String(row[column.index] ?? '').trim()));
      const data = sourceRows.map(({ row }) => row);
      const content = importContent([ordered.map((column) => column.name.trim()), ...data.map((row) => ordered.map((column) => row[column.index] ?? ''))], true, hasComments);
      content.columnSettings = content.headers.map(() => ({ type: 'text' }));
      content.columnWidths = content.headers.map((_, index) => index ? 260 : 120);
      const comments = workbook.Sheets.Comments && worksheet !== 'Comments'
        ? importComments(parser.utils.sheet_to_json(workbook.Sheets.Comments, { header: 1, raw: true, defval: '', blankrows: true }), sourceRows.map(({ index }) => index), content.rows)
        : [];
      const current = beforeImport ? await beforeImport() : sheet;
      if (!current) throw new Error('Save the current sheet successfully before importing.');
      const result = await api(`/sheets/${sheet.id}`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ version: current.version, content, comments }) });
      onImported(result.sheet, result.row_activity);
    } catch (failure) { setConfirm(false); setError(failure.message); }
    finally { setBusy(false); busyRef.current = false; }
  }
  return <>
    <Offcanvas show placement="end" className="sheet-import-panel" backdrop={busy ? 'static' : true} onHide={() => { if (!busyRef.current) onClose(); }} aria-labelledby="sheet-import-title">
      <Offcanvas.Header closeButton={!busy}><Offcanvas.Title id="sheet-import-title">Import</Offcanvas.Title></Offcanvas.Header>
      <Offcanvas.Body className="d-flex flex-column gap-3">
        {error && <div className="alert alert-danger" role="alert">{error}</div>}
        <label className="form-label" htmlFor="sheet-import-file">CSV or Excel file</label>
        <input id="sheet-import-file" className="form-control" type="file" accept=".csv,.xlsx,.xls" onChange={choose} disabled={busy} />
        <div className="alert alert-warning mb-0">Importing will remove existing data from this sheet and replace it with data from the source worksheet.</div>
        <p className="small text-secondary">No fixed row limit. Up to 50 data columns and 5 MB. Values are imported; formulas and workbook formatting are not preserved. Unlock existing rows and columns before replacing data.</p>
        <div className="d-flex justify-content-end gap-2 mt-auto"><button className="btn btn-outline-secondary" disabled={busy} onClick={onClose}>Cancel</button><button className="btn btn-primary sheet-import-submit" disabled={busy || !workbook || !columns.length || columns.some((column) => !column.name.trim())} onClick={() => setConfirm(true)}>Import</button></div>
      </Offcanvas.Body>
    </Offcanvas>
    <Modal show={confirm} centered onHide={() => { if (!busy) setConfirm(false); }} aria-labelledby="sheet-replace-title"><Modal.Header closeButton={!busy}><Modal.Title id="sheet-replace-title">Replace sheet data?</Modal.Title></Modal.Header><Modal.Body>Importing will permanently replace all current rows, columns, cell formatting, and row reminders in “{sheet.name}”. This action cannot be undone. Comments from the Comments worksheet will be restored to their rows. Existing row comments and attachments will no longer be linked to the imported rows.</Modal.Body><Modal.Footer><button className="btn btn-outline-secondary" disabled={busy} onClick={() => setConfirm(false)}>Cancel</button><button className="btn btn-danger" disabled={busy} onClick={submit}>{busy ? 'Importing…' : 'Continue'}</button></Modal.Footer></Modal>
  </>;
}
