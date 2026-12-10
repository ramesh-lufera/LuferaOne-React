import { useFocusEffect } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { SubscriptionPage, SubscriptionStatus, subscriptionRequest } from '../../services/subscriptions';

const statuses: SubscriptionStatus[] = ['active', 'pending', 'inactive'];
export function useSubscriptions(search: string) {
  const [pages, setPages] = useState<Partial<Record<SubscriptionStatus, SubscriptionPage>>>({});
  const [loading, setLoading] = useState(true);
  const [moreLoading, setMoreLoading] = useState(false);
  const [error, setError] = useState('');
  const [revision, setRevision] = useState(0);
  const request = useRef<AbortController | null>(null);
  const busy = useRef(false);

  useFocusEffect(useCallback(() => {
    const controller = new AbortController();
    request.current = controller;
    busy.current = true;
    setLoading(true); setMoreLoading(false); setError(''); setPages({});
    Promise.all(statuses.map(async (status) => {
      const params = new URLSearchParams({ status, search, page: '1', per_page: '20' });
      return [status, await subscriptionRequest<SubscriptionPage>(`?${params}`, controller.signal)] as const;
    })).then((results) => {
      if (!controller.signal.aborted) setPages(Object.fromEntries(results));
    }).catch((failure) => {
      if (!controller.signal.aborted) setError(failure.message || 'Unable to load subscriptions.');
    }).finally(() => {
      if (!controller.signal.aborted) { setLoading(false); busy.current = false; }
    });
    return () => controller.abort();
  }, [search, revision]));

  const loadMore = useCallback(async (filter: SubscriptionStatus | 'all') => {
    if (busy.current || !request.current) return;
    const controller = request.current;
    const next = statuses.filter((status) => (filter === 'all' || status === filter) && pages[status] && pages[status]!.current_page < pages[status]!.last_page);
    if (!next.length) return;
    busy.current = true; setMoreLoading(true); setError('');
    try {
      const results = await Promise.all(next.map(async (status) => {
        const params = new URLSearchParams({ status, search, page: String(pages[status]!.current_page + 1), per_page: '20' });
        return [status, await subscriptionRequest<SubscriptionPage>(`?${params}`, controller.signal)] as const;
      }));
      if (!controller.signal.aborted) setPages((current) => {
        const updated = { ...current };
        for (const [status, result] of results) updated[status] = { ...result, data: [...(current[status]?.data || []), ...result.data].filter((item, index, all) => all.findIndex((other) => other.id === item.id) === index) };
        return updated;
      });
    } catch (failure) {
      if (!controller.signal.aborted) setError(failure instanceof Error ? failure.message : 'Unable to load more subscriptions.');
    } finally {
      if (!controller.signal.aborted) { busy.current = false; setMoreLoading(false); }
    }
  }, [pages, search]);

  return { pages, loading, moreLoading, error, loadMore, refresh: () => setRevision((value) => value + 1) };
}
