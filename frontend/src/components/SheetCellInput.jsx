/* eslint-disable react/prop-types */
import { useState } from 'react';
import { api } from '../services/api';
import { cellValidationError } from '../helper/sheetColumnTypes';

export default function SheetCellInput({ cell, settings = {}, label, disabled, style, onSelect, onChange, onUpload, sheetId, rowId }) {
  const [downloadError, setDownloadError] = useState('');
  const [downloading, setDownloading] = useState(false);
  const type = settings.type || 'text';
  const invalid = cellValidationError(cell.value, settings);
  const shared = { 'aria-label': label, disabled, style, onFocus: onSelect, onClick: onSelect, 'aria-invalid': Boolean(invalid), title: invalid || undefined };
  if (type === 'dropdown') return <select {...shared} value={cell.value || ''} onChange={(event) => onChange(event.target.value)}><option value="">Select…</option>{(settings.options || []).map((option) => <option key={option} value={option}>{option}</option>)}</select>;
  if (type === 'checkbox') return <div className="sheet-checkbox-cell" style={style}><input {...shared} style={undefined} type="checkbox" checked={cell.value === 'true'} onChange={(event) => onChange(event.target.checked ? 'true' : 'false')} /></div>;
  if (type === 'file') {
    async function download() {
      setDownloading(true); setDownloadError('');
      try {
        const blob = await api(`/sheets/${sheetId}/rows/${encodeURIComponent(rowId)}/attachments/${cell.attachmentId}/file`, { responseType: 'blob' });
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a'); link.href = url; link.download = cell.value;
        document.body.appendChild(link); link.click(); link.remove();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
      } catch (failure) { setDownloadError(failure.message); }
      finally { setDownloading(false); }
    }
    return <div className="sheet-file-cell" style={style}>
      {cell.attachmentId && <button type="button" className="sheet-cell-file-name" title={cell.value} disabled={downloading} onClick={download}>{downloading ? 'Downloading…' : cell.value}</button>}
      <label className={`sheet-cell-upload${disabled ? ' disabled' : ''}`}>
        {cell.attachmentId ? 'Replace' : 'Upload file'}
        <input aria-label={label} type="file" disabled={disabled} className="visually-hidden" onFocus={onSelect} onChange={(event) => { const file = event.target.files?.[0]; event.target.value = ''; if (file) onUpload(file); }} />
      </label>
      {cell.attachmentId && <button type="button" aria-label={`Remove file from ${label}`} disabled={disabled} onClick={() => onChange('', null)}>×</button>}
      {downloadError && <span role="alert">{downloadError}</span>}
    </div>;
  }
  return <input {...shared} type={{ number: 'number', email: 'email', phone: 'tel', date: 'date', datetime: 'datetime-local' }[type] || 'text'} step={type === 'number' ? 'any' : undefined} maxLength={type === 'phone' ? 30 : type === 'email' ? 254 : undefined} value={cell.value || ''} onChange={(event) => onChange(event.target.value)} />;
}
