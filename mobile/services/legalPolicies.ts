import { apiRequest } from './api';
import { getAuthToken } from './authStorage';

export type PolicyKind = 'terms-conditions' | 'privacy-policy';
export type LegalPolicy = { id: number; content: string; updated_at?: string };
export const policyTitles: Record<PolicyKind, string> = { 'terms-conditions': 'Terms and Conditions', 'privacy-policy': 'Privacy Policy' };
export function isPolicyKind(value: unknown): value is PolicyKind { return value === 'terms-conditions' || value === 'privacy-policy'; }
export async function loadPolicy(kind: PolicyKind, signal: AbortSignal, editing = false) {
  const token = editing ? await getAuthToken() : undefined;
  if (editing && !token) throw new Error('Please sign in to edit this page.');
  return (await apiRequest<{ policy: LegalPolicy }>(`${editing ? '/settings' : ''}/${kind}`, { token: token || undefined, signal, cache: 'no-store' })).policy;
}
export async function savePolicy(kind: PolicyKind, content: string) {
  const token = await getAuthToken();
  if (!token) throw new Error('Please sign in to edit this page.');
  return (await apiRequest<{ policy: LegalPolicy }>(`/settings/${kind}`, { token, method: 'PUT', body: JSON.stringify({ content }) })).policy;
}
