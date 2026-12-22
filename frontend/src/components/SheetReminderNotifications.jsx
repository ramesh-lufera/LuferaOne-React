/* eslint-disable react/prop-types */
import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Bell } from '@phosphor-icons/react';
import { api } from '../services/api';

export default function SheetReminderNotifications({ onCount, open = false }) {
  const [items, setItems] = useState([]);
  const [total, setTotal] = useState(0);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const load = useCallback(async (signal, before) => {
    setLoading(true);
    try {
      const result = await api('/sheets/reminder-notifications' + (before ? `?before=${before}` : ''), { signal });
      if (signal?.aborted) return;
      setItems((current) => before ? [...current, ...result.notifications] : result.notifications);
      setTotal(result.total); onCount(result.total); setError('');
    } catch (failure) {
      if (!signal?.aborted) setError([401, 403].includes(failure.status) ? '' : 'Unable to load reminder notifications.');
    } finally { if (!signal?.aborted) setLoading(false); }
  }, [onCount]);
  useEffect(() => {
    const controller = new AbortController();
    const refresh = () => { if (!document.hidden) load(controller.signal); };
    refresh();
    const timer = window.setInterval(refresh, 30000);
    document.addEventListener('visibilitychange', refresh);
    return () => { controller.abort(); window.clearInterval(timer); document.removeEventListener('visibilitychange', refresh); };
  }, [load, open]);
  async function viewed(id) {
    try {
      await api('/sheets/reminder-notifications/viewed', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ids: [id] }),
      });
      await load();
    } catch { setError('Unable to mark the reminder as read.'); }
  }
  return <section aria-label="Sheet reminders">
    {items.slice(0, expanded ? items.length : 5).map((item) => {
      const minutes = Math.max(0, Math.ceil((Date.parse(item.reminder_at) - Date.now()) / 60000));
      const due = minutes >= 60 ? 'in 1 hour' : minutes > 0 ? `in ${minutes} minute${minutes === 1 ? '' : 's'}` : 'now or overdue';
      return <div key={item.id} className="notification-row" data-reminder="true">
        <span className="notification-avatar" aria-hidden="true"><Bell size={22} /></span>
        <div className="notification-message text-secondary-light text-sm">
          <Link to={`/sheet?id=${item.sheet_id}`} onClick={() => viewed(item.id)}><strong className="text-primary-light text-md fw-semibold">{item.sheet_name}</strong></Link>
          Your reminder is due {due}: {new Date(item.reminder_at).toLocaleString()}.
          {item.note && <div className="sheet-reminder-notification-note">{item.note}</div>}
        </div>
        <button type="button" className="notification-more text-sm" aria-label={`Mark reminder for ${item.sheet_name} as read`} onClick={() => viewed(item.id)}>Read</button>
      </div>;
    })}
    {error && <div role="alert" className="text-center py-12 text-sm">{error} <button type="button" className="notification-more" onClick={() => load()}>Retry</button></div>}
    {total > (expanded ? items.length : 5) && <div className="text-center py-12"><button type="button" className="notification-more text-sm" disabled={loading} onClick={() => { setExpanded(true); if (expanded || items.length <= 5) load(undefined, items[items.length - 1]?.id); }}>More reminders</button></div>}
  </section>;
}
