import { ApiError, apiRequest } from './api';
import { getAuthToken } from './authStorage';

export type Role = { id: number; name: string; description: string | null; active: boolean; modules: string[]; users_count: number };
export type RoleCategory = { id: number; name: string };
export type RolesData = { roles: Role[]; modules: Record<string, { label: string }>; categories: RoleCategory[] };
export const categoryKey = (id: number) => `category:${id}`;
export const protectedRole = (role: Role) => ['admin', 'super_admin'].includes(role.name);
export const roleTitle = (name: string) => name === 'super_admin' ? 'Super Admin' : name.charAt(0).toLocaleUpperCase() + name.slice(1);
export function assignAllCategories(modules: string[], categories: RoleCategory[], selected: boolean) {
  const keys = new Set(categories.map(category => categoryKey(category.id)));
  return [...modules.filter(key => !keys.has(key)), ...(selected ? keys : [])];
}
export function rolePermissionPayload(role: Role, modules: string[], categories: RoleCategory[]) {
  const keys = new Set(categories.map(category => categoryKey(category.id)));
  return { name: role.name, description: role.description || '', active: role.active, modules: [...new Set(modules)].filter(key => !key.startsWith('category:') || keys.has(key)) };
}
async function request<T>(path: string, options: RequestInit = {}) {
  const token = await getAuthToken();
  if (!token) throw new Error('Please sign in to manage roles and permissions.');
  try { return await apiRequest<T>(path, { ...options, token }); }
  catch (failure) {
    if (failure instanceof ApiError && failure.status === 403) throw new ApiError(403, 'You do not have permission to manage roles.');
    throw failure;
  }
}
export function loadRolePermissions(signal: AbortSignal) {
  return request<RolesData>('/roles?include_categories=1', { signal });
}
export function saveRolePermissions(role: Role, modules: string[], categories: RoleCategory[]) {
  if (protectedRole(role)) throw new Error('The administrator role is protected.');
  return request<{ message: string }>(`/roles/${role.id}`, { method: 'PUT', body: JSON.stringify(rolePermissionPayload(role, modules, categories)) });
}
