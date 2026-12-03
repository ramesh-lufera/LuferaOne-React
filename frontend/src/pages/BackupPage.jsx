import { useRef, useState } from 'react';
import { Icon } from '@iconify/react';
import MasterLayout from '../masterLayout/MasterLayout';
import ModulePageHeader from '../components/ModulePageHeader';
import { api } from '../services/api';
import './BackupPage.css';

export default function BackupPage() {
  const busy = useRef(false);
  const [exporting, setExporting] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  const exportBackup = async () => {
    if (busy.current) return;
    busy.current = true;
    setExporting(true);
    setError('');
    setMessage('');
    try {
      const blob = await api('/backup/export', { method: 'POST', responseType: 'blob' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `lufera-backup-${new Date().toISOString().replace(/[:.]/g, '-')}.sql`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 60000);
      setMessage('Your SQL backup download has started.');
    } catch (err) {
      setError(err.message || 'Unable to export the database. Please try again.');
    } finally {
      busy.current = false;
      setExporting(false);
    }
  };

  return <MasterLayout>
    <ModulePageHeader title="Backup" />
    <div className="card">
      <div className="card-body p-24">
        <div className="d-flex align-items-center gap-3 mb-16">
          <Icon icon="solar:database-bold-duotone" className="text-primary-600 text-4xl" aria-hidden="true" />
          <h6 className="mb-0">Database backup</h6>
        </div>
        <p>Download a SQL file containing the complete database structure and records.</p>
        <p className="text-secondary-light">This backup includes sensitive account and business data. Store it securely. Uploaded files, images, database routines, and scheduled database events are not included.</p>
        {error && <div className="alert alert-danger" role="alert">{error}</div>}
        {message && <div className="alert alert-success" role="status">{message}</div>}
        <button type="button" className="btn btn-primary d-inline-flex align-items-center gap-2" disabled={exporting} aria-busy={exporting} onClick={exportBackup}>
          <i className="backup-export-icon fa-solid fa-download" aria-hidden="true" />
          {exporting ? 'Exporting database…' : 'Export SQL file'}
        </button>
      </div>
    </div>
  </MasterLayout>;
}
