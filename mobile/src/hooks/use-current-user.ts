import { createContext, useContext, useEffect, useState } from 'react';

import { apiRequest } from '../../services/api';
import { getAuthToken } from '../../services/authStorage';

type CurrentUser = { name: string; email: string; role: string };
type Account = { user: CurrentUser | null; initials: string; error: boolean };
export const CurrentUserContext = createContext<Account | null>(null);

export function useCurrentUser(): Account {
  const account = useContext(CurrentUserContext);
  const [user, setUser] = useState<CurrentUser | null>(null);
  const [error, setError] = useState(false);

  useEffect(() => {
    if (account) return;
    const controller = new AbortController();
    (async () => {
      try {
        const token = await getAuthToken();
        if (!token) throw new Error('No active session');
        const result = await apiRequest<{ user: CurrentUser }>('/user', { token, signal: controller.signal });
        if (!controller.signal.aborted) setUser(result.user);
      } catch {
        if (!controller.signal.aborted) setError(true);
      }
    })();
    return () => controller.abort();
  }, [account]);

  if (account) return account;
  const initials = user?.name.trim().split(/\s+/).filter(Boolean).map((part) => part[0]).slice(0, 2).join('').toUpperCase() || '?';
  return { user, initials, error };
}
