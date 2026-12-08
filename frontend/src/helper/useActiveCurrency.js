import { useEffect, useState } from 'react';
import { api } from '../services/api';

export default function useActiveCurrency() {
  const [currency, setCurrency] = useState(null);
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    setError('');
    api('/currencies/active', { signal: controller.signal, cache: 'no-store' })
      .then(({ currency: active }) => { if (!controller.signal.aborted) setCurrency(active); })
      .catch((failure) => { if (!controller.signal.aborted) setError(failure.message); });
    return () => controller.abort();
  }, [attempt]);
  const money = (value) => currency
    ? `${currency.symbol}${new Intl.NumberFormat('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(Number(value || 0))}`
    : '—';
  return { currency, money, error, retry: () => setAttempt((value) => value + 1) };
}
