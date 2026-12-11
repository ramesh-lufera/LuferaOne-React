import { ApiError, apiRequest } from './api';
import { getAuthToken } from './authStorage';

export type ActivityLog = {
  id: number; serial: number; action: string; module: string; description: string;
  user_name: string | null; date_time: string; date: string; time: string;
};
export type ActivityPage = { data: ActivityLog[]; recordsTotal: number; recordsFiltered: number; timezone: string };
export type ActivityChoices = { modules: string[]; actions: string[]; users: { value: string; name: string | null }[]; timezone: string };
export type ActivityFilters = { date_from: string; date_to: string; module: string; action: string; user: string; search: string };
export const emptyActivityFilters: ActivityFilters = { date_from: '', date_to: '', module: '', action: '', user: '', search: '' };

export function validateActivityDates(filters: ActivityFilters): string {
  for (const value of [filters.date_from, filters.date_to]) {
    if (!value) continue;
    const parsed = new Date(`${value}T00:00:00Z`);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== value) return 'Enter valid dates in YYYY-MM-DD format.';
  }
  return filters.date_from && filters.date_to && filters.date_to < filters.date_from ? 'To date must be on or after From date.' : '';
}

export function activityQuery(filters: ActivityFilters, page: number, length: number, column = 5, direction: 'asc' | 'desc' = 'desc') {
  const params = new URLSearchParams({ start: String((page - 1) * length), length: String(length), 'search[value]': filters.search.trim(), 'order[0][column]': String(column), 'order[0][dir]': direction });
  for (const key of ['date_from', 'date_to', 'module', 'action', 'user'] as const) if (filters[key]) params.set(key, filters[key]);
  return params.toString();
}

export async function activityRequest<T>(path: string, signal: AbortSignal): Promise<T> {
  const token = await getAuthToken();
  if (!token) throw new Error('Please sign in to view activity logs.');
  try {
    return await apiRequest<T>(`/activity-logs${path}`, { token, signal });
  } catch (error) {
    if (error instanceof ApiError && error.status === 403) throw new ApiError(403, 'You do not have permission to view activity logs.');
    throw error;
  }
}
