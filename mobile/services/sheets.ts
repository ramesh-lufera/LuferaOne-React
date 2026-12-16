import { apiRequest } from './api';
import { getAuthToken } from './authStorage';

export type SheetCell = {
  value: string | null; rowId?: string; locked?: boolean; reminderAt?: string | null; reminderNote?: string | null;
  bold?: boolean; italic?: boolean; underline?: boolean; strikethrough?: boolean;
  fontFamily?: string; fontSize?: number; color?: string; backgroundColor?: string; textAlign?: 'left' | 'center' | 'right';
};
export type SheetContent = { rows: SheetCell[][]; headers?: string[]; columnWidths?: number[] };
export type SheetSummary = { id: number; name: string; updated_at: string; created_at?: string };
export type Sheet = SheetSummary & { version: number; content: SheetContent | null };
export type SheetPage = { data: SheetSummary[]; current_page: number; last_page: number; total: number };
export type SheetDetail = { sheet: Sheet; row_activity: { comments: Record<string, number>; attachments: Record<string, number> } };
export type SheetComment = { id: number; body: string; created_at: string; parent_id?: number | null; user: { id: number; name: string } | null };
export type SheetAttachment = { id: number; name: string; size: number; mime_type: string; user: { name: string } | null };
export async function sheetRequest<T>(path = '', options: RequestInit = {}): Promise<T> {
  const token = await getAuthToken();
  if (!token) throw new Error('Please sign in to access your sheets.');
  return apiRequest<T>(`/sheets${path}`, { ...options, token });
}
export function newSheetRow(columns: number): SheetCell[] {
  return Array.from({ length: columns }, (_, index) => index === 0
    ? { value: '', rowId: `row-${Date.now()}-${Math.random().toString(36).slice(2)}` } : { value: '' });
}
export function sheetContent(sheet: Sheet): Required<SheetContent> {
  const original = sheet.content?.rows;
  const rows = original?.length ? original.map((row, index) => row.map((cell, column) => column === 0
    ? { ...cell, rowId: cell.rowId || `legacy-${sheet.id}-${index}` } : { ...cell }))
    : Array.from({ length: 10 }, (_, index) => [{ value: '', rowId: `legacy-${sheet.id}-${index}` }, { value: '' }, { value: '' }, { value: '' }]);
  const count = Math.max(...rows.map(row => row.length));
  const headers = Array.from({ length: count }, (_, index) => sheet.content?.headers?.[index] || (index === 0 ? 'Tasks' : `Column Field ${index}`));
  return { rows, headers, columnWidths: headers.map((_, index) => sheet.content?.columnWidths?.[index] || (index === 0 ? 180 : 260)) };
}
export function sheetDate(value: string) {
  const date = new Date(value);
  return Number.isFinite(date.getTime()) ? date.toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' }) : value;
}

export async function saveSheetRow(sheet: Sheet, index: number, cells: SheetCell[]): Promise<Sheet> {
  const content = sheetContent(sheet);
  if (index < 0 || index > content.rows.length || (index === content.rows.length && index >= 200)) throw new Error('This sheet has reached its row limit.');
  if (content.rows[index]?.[0].locked) throw new Error('Unlock this row in the web app before editing.');
  if (cells.length !== content.headers.length) throw new Error('The row does not match the sheet columns.');
  const rows = index === content.rows.length ? [...content.rows, cells] : content.rows.map((row, rowIndex) => rowIndex === index ? cells : row);
  const result = await sheetRequest<{ sheet: Sheet }>(`/${sheet.id}`, {
    method: 'PUT', body: JSON.stringify({ version: sheet.version, content: { ...content, rows } }),
  });
  return result.sheet;
}
