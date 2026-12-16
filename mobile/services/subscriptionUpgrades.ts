import { ApiError, apiRequest } from './api';
import { getAuthToken } from './authStorage';
import { subscriptionRequest } from './subscriptions';

export type UpgradePlan = { id: number; name: string; features: string[]; price_cents: number; tax_cents: number; total_cents: number; credit_cents: number; amount_due_cents: number; tax: { name: string; rate: number; type: string } | null };
export type UpgradeOptions = {
  current: { id: number; name: string; features: string[]; price_cents: number; duration_value: number; duration_unit: string };
  plans: UpgradePlan[]; expires_at: string; unused_days: number; total_days: number;
  credit_basis_cents: number; purchase_value_cents: number;
  funding: { paid_cents: number; carried_credit_cents: number };
  pending_upgrade: { id: number; name: string; invoice_id: number; target_plan_id: number; can_cancel: boolean; paid_cents: number } | null;
};
export type ConfirmationNotice = { status: string; message: string };
export type UpgradeResult = { subscription_id: number; invoice_id: number; confirmation_email?: ConfirmationNotice };
export const upgradeNotice = 'Credit covers the unused days of your funded current plan, based on recorded payments and valid carried-forward credit. Current add-ons are not carried over. Your current plan moves to Inactive Plans when the upgrade order is saved. The new plan can be activated when the upgrade order is approved.';
export const upgradeError = (error: unknown) => error instanceof ApiError ? Object.values(error.errors || {}).flat()[0] || error.message : error instanceof Error ? error.message : 'Unable to process upgrade.';
export async function upgradeResource<T>(path: string, signal: AbortSignal) {
  const token = await getAuthToken();
  if (!token) throw new Error('Please sign in to upgrade your subscription.');
  return apiRequest<T>(path, { token, signal, cache: 'no-store' });
}
export function saveUpgrade(id: string, target: number, requestKey: string, signal: AbortSignal) {
  return subscriptionRequest<UpgradeResult>(`/${id}/upgrade`, signal, { method: 'POST', body: JSON.stringify({ target_plan_id: target, request_key: requestKey }) });
}
