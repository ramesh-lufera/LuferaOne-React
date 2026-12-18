import { useCallback, useEffect, useRef, useState } from 'react';
import { router } from 'expo-router';
import * as Linking from 'expo-linking';
import { Alert } from 'react-native';
import { ApiError } from '../../services/api';
import { addMarketItem, marketplaceRequest, type CatalogKind, type MarketCurrency, type MarketItem } from '../../services/marketplace';

export function useMarketData<T>(path: string) {
  const [result, setResult] = useState<{ path: string; data?: T; error?: string; auth?: boolean } | null>(null);
  const [currency, setCurrency] = useState<MarketCurrency | null>(null);
  const [currencyError, setCurrencyError] = useState('');
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      setResult(null); setCurrency(null); setCurrencyError('');
      try {
        await marketplaceRequest('/user', controller.signal);
        const results = await Promise.allSettled([
          marketplaceRequest<T>(path, controller.signal),
          marketplaceRequest<{ currency: MarketCurrency }>('/currencies/active', controller.signal),
        ]);
        if (controller.signal.aborted) return;
        const [catalog, active] = results;
        if (catalog.status === 'rejected') throw catalog.reason;
        setResult({ path, data: catalog.value });
        if (active.status === 'fulfilled' && active.value.currency?.symbol) setCurrency(active.value.currency);
        else setCurrencyError('Pricing is unavailable. Pull down to retry.');
      } catch (failure) {
        if (!controller.signal.aborted) setResult({ path, error: failure instanceof Error ? failure.message : 'Unable to load marketplace.', auth: (failure instanceof ApiError && failure.status === 401) || (failure instanceof Error && /sign in/i.test(failure.message)) });
      }
    }
    void load();
    return () => controller.abort();
  }, [path, revision]);
  const current = result?.path === path ? result : null;
  return { data: current?.data, error: current?.error, auth: current?.auth, loading: !current, currency, currencyError, retry: () => setRevision(value => value + 1) };
}
export function useMarketPurchase() {
  const request = useRef<AbortController | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => () => request.current?.abort(), []);
  const buy = useCallback(async (item: MarketItem, kind: CatalogKind, term: number, addonIds?: number[]) => {
    if (request.current) return;
    const controller = new AbortController(); request.current = controller; setBusy(true);
    try {
      await addMarketItem(kind, item.page_path, term, controller.signal, addonIds);
      if (!controller.signal.aborted) router.push('/cart');
    } catch (failure) {
      if (!controller.signal.aborted) Alert.alert('Unable to open cart', failure instanceof Error ? failure.message : 'Please try again.');
    } finally { if (!controller.signal.aborted) { request.current = null; setBusy(false); } }
  }, []);
  return { busy, buy };
}
export async function enquireMarket(name: string) {
  try { await Linking.openURL(`mailto:info@luferatech.com?subject=${encodeURIComponent(`Purchase enquiry: ${name}`)}`); }
  catch { Alert.alert('Contact us', 'Email info@luferatech.com for help with your enquiry.'); }
}
