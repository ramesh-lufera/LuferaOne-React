import { useEffect, useRef, useState } from 'react';
import { Link, Navigate, Outlet, useLocation } from 'react-router-dom';
import { apiUrl, getToken, clearToken } from '../helper/auth';
import { canAccessPath } from '../helper/moduleAccess';
import usePageTabTitle from '../helper/usePageTabTitle';
import { restoreAccountCart } from '../helper/shoppingCart';

import {
  AccessContext,
  UpdateAccessUserContext,
} from '../helper/AccessContext';

// eslint-disable-next-line react/prop-types
export default function RequireAuth({ allowGuest = false }) {
  const [status, setStatus] = useState('loading');
  const [user, setUser] = useState(null);
  const [attempt, setAttempt] = useState(0);
  const verifiedToken = useRef(null);
  const { pathname, search } = useLocation();
  const accessDenied = status === 'authenticated' && !canAccessPath(user, pathname);
  usePageTabTitle(accessDenied ? 'Access Denied' : null);
  useEffect(() => {
    const controller = new AbortController();
    const token = getToken();
    if (!token) {
      verifiedToken.current = null;
      setStatus('unauthenticated');
      return;
    }
    const isVerifiedSession = verifiedToken.current === token;
    if (!isVerifiedSession) verifiedToken.current = null;
    setStatus((current) => isVerifiedSession && current === 'authenticated' ? current : 'loading');
    fetch(apiUrl + '/user', {
      headers: { Accept: 'application/json', Authorization: 'Bearer ' + token },
      signal: controller.signal,
    })
      .then(async (response) => {
        if (controller.signal.aborted) return;
        if (response.status === 401) {
          verifiedToken.current = null;
          clearToken();
          setStatus('unauthenticated');
        } else if (response.ok) {
          const data = await response.json();
          if (controller.signal.aborted) return;
          if (data.user?.id && !isVerifiedSession) {
            const cartResponse = await fetch(apiUrl + '/checkout/cart', {
              headers: { Accept: 'application/json', Authorization: 'Bearer ' + token },
              signal: controller.signal,
              cache: 'no-store',
            });
            if (!cartResponse.ok) throw new Error('Unable to restore your cart.');
            const cart = await cartResponse.json();
            if (controller.signal.aborted) return;
            if (!Array.isArray(cart.items)) throw new Error('Unable to restore your cart.');
            restoreAccountCart(data.user.id, cart.items);
          }
          verifiedToken.current = data.user ? token : null;
          setUser(data.user);
          setStatus(data.user ? 'authenticated' : 'error');
        } else setStatus('error');
      })
      .catch((error) => {
        if (!controller.signal.aborted && error.name !== 'AbortError') setStatus('error');
      });
    return () => controller.abort();
  }, [attempt, pathname]);
  if (status === 'unauthenticated') return allowGuest ? <Outlet /> : <Navigate to={pathname === '/invoice-preview' ? `/sign-in?returnTo=${encodeURIComponent(pathname + search)}` : '/sign-in'} replace />;
  if (status === 'loading') return null;
  if (status === 'error')
    return (
      <div className="p-24" role="alert">
        Unable to verify your access.{' '}
        <button onClick={() => setAttempt(attempt + 1)}>Try again</button>
      </div>
    );
  if (accessDenied)
    return (
      <div className="p-24" role="alert">
        <h1>Access denied</h1>
        <p>
          Your role does not have access to this module. Contact your
          administrator.
        </p>
        <Link to="/">Dashboard</Link> <Link to="/sign-in">Sign in</Link>
      </div>
    );
  return (
    <AccessContext.Provider value={user}>
      <UpdateAccessUserContext.Provider value={setUser}>
        <Outlet />
      </UpdateAccessUserContext.Provider>
    </AccessContext.Provider>
  );
}
