import { apiRequest } from './api';
import { getAuthToken } from './authStorage';
import { cartRequest, type CartItem } from './cart';

export type CatalogKind = 'products' | 'packages';
export type MarketTerm = { value: number; unit: string; duration?: string; price: string | number; preview_price?: string | number | null; total_amount?: string | number };
export type MarketItem = {
  id: number; type?: 'product' | 'package'; name: string; title?: string; subtitle?: string; short_description?: string;
  description?: string; tags?: string; category_name?: string; page_path: string; pricing_locked?: boolean;
  price?: string | number | null; preview_price?: string | number | null; duration_value?: number; duration_unit?: string;
  durations?: MarketTerm[]; inclusions?: string[]; exclusions?: string[]; image_url?: string | null; banner_url?: string | null;
  product_image_url?: string | null; package_image_url?: string | null; breadcrumb_image_url?: string | null;
  gallery_image_urls?: string[]; addon_products?: { id: number; name: string; price: string | number; total_amount?: string | number; pricing_locked?: boolean; duration_value: number; duration_unit: string }[];
};
export type MarketCategory = { id: number; category_name: string; type: 'product' | 'package'; slider?: number; page_path: string; description?: string; image_url?: string | null; requires_login?: boolean; items: MarketItem[] };
export type MarketBanner = { title: string; description: string; image_url: string; button_text: string; button_link: string };
export type Marketplace = { banners: { id: number; slides: MarketBanner[] }[]; sliders: MarketCategory[] };
export type MarketCurrency = { code: string; symbol: string };
export type CategoryDetail = { name: string; description: string; type: 'product' | 'package'; featured_image_url?: string; inclusions: string[]; exclusions: string[]; products?: MarketItem[]; packages?: MarketItem[] };

export async function marketplaceRequest<T>(path: string, signal: AbortSignal): Promise<T> {
  const token = await getAuthToken();
  if (!token) throw new Error('Please sign in to explore the marketplace.');
  return apiRequest<T>(path, { token, signal });
}
export function catalogSlug(path: string) {
  const slug = path.split(/[?#]/)[0].split('/').filter(Boolean).pop() || '';
  if (!/^[a-z0-9-]+$/.test(slug)) throw new Error('This catalogue link is unavailable.');
  return slug;
}
export function termLabel(term: MarketTerm) { return term.duration || `${term.value} ${term.unit}`; }
export function marketDurations(items: MarketItem[]) {
  const values = [...new Set(items.flatMap(item => (item.durations || []).map(termLabel)))];
  const days = (value: string) => {
    const match = value.trim().match(/^(\d+(?:\.\d+)?)\s*(day|week|month|year)s?$/i);
    return match ? Number(match[1]) * ({ day: 1, week: 7, month: 30, year: 365 }[match[2].toLowerCase()] || 1) : Infinity;
  };
  return values.sort((a, b) => days(a) - days(b) || a.localeCompare(b, undefined, { numeric: true }));
}
export function marketMoney(value: string | number | null | undefined, currency: MarketCurrency | null) {
  if (!currency || value === null || value === undefined || !Number.isFinite(Number(value))) return '—';
  return `${currency.symbol}${Number(value).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}
export function mergeMarketCart(items: CartItem[], incoming: CartItem): CartItem[] {
  const exists = items.some(item => item.kind === incoming.kind && item.filename === incoming.filename);
  return exists ? items.map(item => item.kind === incoming.kind && item.filename === incoming.filename ? { ...item, ...incoming, addonIds: incoming.addonIds ?? item.addonIds ?? [] } : item) : [...items, { ...incoming, addonIds: incoming.addonIds || [] }];
}
export async function addMarketItem(kind: CatalogKind, path: string, selected: number, signal: AbortSignal, addonIds?: number[]) {
  if (!Number.isInteger(selected) || selected < 0) throw new Error('Choose an available duration.');
  const filename = catalogSlug(path);
  const { items } = await cartRequest<{ items: CartItem[] }>('/checkout/cart', signal);
  if (signal.aborted) return;
  await cartRequest('/checkout/draft', signal, { items: mergeMarketCart(items, { kind, filename, selected, ...(addonIds ? { addonIds } : {}) }) });
}
