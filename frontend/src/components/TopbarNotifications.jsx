import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../services/api';
import { useAccessUser } from '../helper/AccessContext';
import { CART_CHECKOUT_SAVED_EVENT } from '../helper/shoppingCart';
import AuthBrandingImage from './AuthBrandingImage';
import SheetReminderNotifications from './SheetReminderNotifications';
import './TopbarNotifications.css';

function timeAgo(timestamp) {
  const minutes = Math.floor((Date.now() - Date.parse(timestamp)) / 60000);
  if (minutes < 1) return 'Just now';
  if (minutes < 60) return `${minutes} Min${minutes === 1 ? '' : 's'} ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} Hr${hours === 1 ? '' : 's'} ago`;
  const days = Math.floor(hours / 24);
  return `${days} Day${days === 1 ? '' : 's'} ago`;
}

function initials(name) {
  return name.trim().split(/\s+/).slice(0, 2).map((word) => Array.from(word)[0]).join('').toUpperCase();
}

export default function TopbarNotifications() {
  const user = useAccessUser();
  const [reminderCount, setReminderCount] = useState(0);
  const [items, setItems] = useState([]);
  const [total, setTotal] = useState(0);
  const [unread, setUnread] = useState(0);
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [denied, setDenied] = useState(false);
  const bell = useRef(null);
  const list = useRef(null);
  const pending = useRef(null);
  const viewed = useRef(new Set());
  const saving = useRef(new Set());

  const load = useCallback(async (before) => {
    if (denied) return;
    pending.current?.abort();
    const controller = new AbortController();
    pending.current = controller;
    setLoading(true);
    setError(null);
    try {
      if (!before && saving.current.size) {
        await Promise.all(saving.current);
        if (controller.signal.aborted) return;
      }
      const path = '/checkout/notifications' + (before ? `?before=${before}` : '');
      const result = await api(path, { signal: controller.signal });
      if (controller.signal.aborted) return;
      setItems((current) => before ? [...current, ...result.notifications] : result.notifications);
      if (!before) {
        setTotal(result.total);
        setUnread(result.total);
      }
    } catch (failure) {
      if (controller.signal.aborted) return;
      if ([401, 403].includes(failure.status)) {
        setItems([]);
        setTotal(0);
        setUnread(0);
        setDenied(true);
        return;
      }
      setError({ before });
    } finally {
      if (!controller.signal.aborted) setLoading(false);
    }
  }, [denied]);

  useEffect(() => {
    const button = bell.current;
    const refresh = () => {
      if (!document.hidden && !button.classList.contains('show')) load();
    };
    const show = () => {
      setOpen(true);
      load();
    };
    const collapse = () => {
      setOpen(false);
      viewed.current.clear();
      list.current.scrollTop = 0;
      setItems([]);
      load();
    };
    refresh();
    const timer = window.setInterval(refresh, 30000);
    window.addEventListener(CART_CHECKOUT_SAVED_EVENT, refresh);
    window.addEventListener('subscription-order-reviewed', refresh);
    button.addEventListener('shown.bs.dropdown', show);
    button.addEventListener('hidden.bs.dropdown', collapse);
    return () => {
      pending.current?.abort();
      window.clearInterval(timer);
      window.removeEventListener(CART_CHECKOUT_SAVED_EVENT, refresh);
      window.removeEventListener('subscription-order-reviewed', refresh);
      button.removeEventListener('shown.bs.dropdown', show);
      button.removeEventListener('hidden.bs.dropdown', collapse);
    };
  }, [load, denied]);

  useEffect(() => {
    if (!open || loading || !items.length || denied) return;
    const container = list.current;
    function markVisible(entries) {
      if (document.hidden) return;
      const ids = entries.filter((entry) => entry.intersectionRatio >= 0.5)
        .map((entry) => Number(entry.target.dataset.id)).filter((id) => !viewed.current.has(id));
      if (!ids.length) return;
      ids.forEach((id) => viewed.current.add(id));
      const request = api('/checkout/notifications/viewed', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ids }), keepalive: true,
      }).then(() => setUnread((count) => Math.max(0, count - ids.length)))
        .catch(() => ids.forEach((id) => viewed.current.delete(id)))
        .finally(() => saving.current.delete(request));
      saving.current.add(request);
    }

    const observer = new IntersectionObserver(markVisible, { threshold: 0.5 });
    const observe = () => {
      observer.disconnect();
      if (!document.hidden) container.querySelectorAll('.notification-row:not([data-reminder])').forEach((row) => observer.observe(row));
    };
    observe();
    document.addEventListener('visibilitychange', observe);
    return () => {
      observer.disconnect();
      document.removeEventListener('visibilitychange', observe);
    };
  }, [open, loading, items, denied]);

  function showMore() {
    load(items[items.length - 1].id);
  }

  return <div className="dropdown topbar-notifications">
    <button ref={bell} type="button" aria-label="Notifications" aria-expanded="false"
      className="has-indicator w-40-px h-40-px bg-neutral-200 rounded-circle d-flex justify-content-center align-items-center"
      data-bs-toggle="dropdown" data-bs-auto-close="outside">
      <svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" className="text-primary-light" aria-hidden="true">
        <path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9Z" /><path d="M10 21h4" />
      </svg>
      {unread + reminderCount > 0 && <span className="topbar-cart-count" aria-hidden="true">{unread + reminderCount > 99 ? '99+' : unread + reminderCount}</span>}
    </button>
    <div className="dropdown-menu to-top dropdown-menu-lg p-0">
      <div className="notification-heading m-16 py-12 px-16 radius-8 d-flex align-items-center justify-content-between">
        <h6 className="text-lg text-primary-light fw-semibold mb-0">Notifications</h6>
        <span className="fw-semibold text-lg h-40-px rounded-circle bg-base d-flex justify-content-center align-items-center">{String(total + reminderCount).padStart(2, '0')}</span>
      </div>
      <div ref={list} className="notification-list overflow-y-auto scroll-sm pe-4" aria-live="polite">
        <SheetReminderNotifications onCount={setReminderCount} open={open} />
        {items.map(({ id, type, buyer_name: name, profile_image_url: photo, created_at: created }) =>
          <Link key={id} data-id={id} className="notification-row" to="/subscriptions"
            onClick={() => { if (open) bell.current?.click(); }}>
            {type === 'payment_approved' || type === 'order_rejected' ? <>
              <span className="notification-avatar" aria-hidden="true">{initials(user?.name?.trim() || user?.username || 'User')}</span>
              <div className="notification-message text-primary-light text-md fw-semibold">
                {type === 'order_rejected' ? 'Your order has been cancelled.' : 'Your payment has been approved.'}
              </div>
            </> : <>
              <AuthBrandingImage className="notification-avatar" src={photo} alt="">
                <span className="notification-avatar" aria-hidden="true">{initials(name)}</span>
              </AuthBrandingImage>
              <div className="notification-message text-secondary-light text-sm">
                <strong className="text-primary-light text-md fw-semibold" title={name}>{name}</strong>{' '}
                has send a payment request
              </div>
            </>}
            <time className="text-secondary-light text-sm" dateTime={created} title={new Date(created).toLocaleString()}>{timeAgo(created)}</time>
          </Link>)}
        {error && <div className="text-center py-12 text-sm" role="alert">Unable to load notifications.</div>}
        {!items.length && !reminderCount && !error && <div className="text-center py-12 text-sm text-secondary-light">{loading ? 'Loading…' : 'No notifications yet.'}</div>}
      </div>
      <div className="text-center py-12 px-16">
        <button type="button" className="notification-more fw-semibold text-md"
          disabled={loading || (!error && items.length >= total)}
          onClick={() => error ? load(error.before) : showMore()}>
          {error ? 'Retry' : items.length > 5 && items.length < total ? 'Load more' : 'See All Notification'}
        </button>
      </div>
    </div>
  </div>;
}
