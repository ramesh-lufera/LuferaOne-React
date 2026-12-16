import { apiRequest } from './api';
import { getAuthToken } from './authStorage';

export type SubscriptionStatus = 'active' | 'pending' | 'inactive';
export type Subscription = {
  id: number; name: string; business_name: string | null;
  status: SubscriptionStatus; status_label: string; stored_status: string;
  approval_status: string; expires_at: string | null; starts_at: string | null;
  duration_value: number; duration_unit: string; total: string; currency: string;
  can_resume: boolean;
  auto_renewal: boolean; checkout_reference: string; invoice_number: string | null;
};
export type SubscriptionDetail = Subscription & {
  upgrade?: { from_subscription_id: number; from_name: string; total_cents: number; tax_cents: number; credit_cents: number } | null;
  invoice_id: number | null;
  can_manage: boolean;
  can_record_payment: boolean;
  payment_method: string;
  payments: { id: number; amount: string; date: string; payment_method: string; remarks: string }[];
  components: { key: string; id: number; name: string; is_addon: boolean; total: string; duration: { value: number; unit: string } }[];
};
export type SubscriptionPage = { data: Subscription[]; total: number; current_page: number; last_page: number };

export async function subscriptionRequest<T>(path: string, signal: AbortSignal, options: { method?: 'PATCH' | 'POST'; body?: string } = {}) {
  const token = await getAuthToken();
  if (!token) throw new Error('Please sign in to view your subscriptions.');
  return apiRequest<T>(`/subscriptions${path}`, { ...options, token, signal });
}

export function subscriptionLabel(record: Subscription) {
  if (record.stored_status === 'cancelled') return 'Cancelled';
  if (record.approval_status === 'rejected') return 'Rejected';
  if (record.status === 'active') return record.approval_status === 'approved' ? 'Approved' : 'Active';
  if (record.status === 'pending') return 'Pending';
  return record.expires_at && new Date(record.expires_at).getTime() <= Date.now() ? 'Expired' : 'Inactive';
}

export function subscriptionPrice(record: Subscription) {
  let amount: string;
  try {
    amount = new Intl.NumberFormat('en-IN', { style: 'currency', currency: record.currency }).format(Number(record.total));
  } catch {
    amount = `${record.currency} ${record.total}`;
  }
  return `${amount} / ${record.duration_value === 1 ? '' : `${record.duration_value} `}${record.duration_unit}${record.duration_value === 1 ? '' : 's'}`;
}

export function subscriptionDate(value: string | null) {
  if (!value) return '—';
  return new Intl.DateTimeFormat('en-IN', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'Asia/Kolkata' }).format(new Date(value));
}
