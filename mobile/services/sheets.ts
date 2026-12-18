import { apiRequest } from './api';
import { getAuthToken } from './authStorage';

export type SheetCell = {
  value: string | null; rowId?: string; locked?: boolean; reminderAt?: string | null; reminderNote?: string | null;
  bold?: boolean; italic?: boolean; underline?: boolean; strikethrough?: boolean;
  fontFamily?: string; fontSize?: number; color?: string; backgroundColor?: string; textAlign?: 'left' | 'center' | 'right';
};
export type SheetColumnSettings = { locked?: boolean; hidden?: boolean };
export type SheetContent = { columnSettings?: SheetColumnSettings[]; rows: SheetCell[][]; headers?: string[]; columnWidths?: number[] };
export type SheetSummary = { id: number; name: string; updated_at: string; row_count?: number; created_at?: string };
export type Sheet = SheetSummary & { version: number; content: SheetContent | null };
export type SheetPage = { data: SheetSummary[]; current_page: number; last_page: number; total: number };
export type SheetDetail = { sheet: Sheet; row_activity: { comments: Record<string, number>; attachments: Record<string, number> } };
export type SheetComment = { id: number; body: string; created_at: string; row_id?: string; parent_id?: number | null; user: { id: number; name: string } | null };
export type SheetAttachment = { created_at?: string; id: number; name: string; size: number; mime_type: string; user: { name: string } | null };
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
  const headers = Array.from({ length: count }, (_, index) => {
    const saved = sheet.content?.headers?.[index];
    if (index === 0 && (!saved || saved.trim().toLowerCase() === 'tasks')) return 'Primary Column';
    return saved || `Column Field ${index}`;
  });
  return { rows, headers, columnWidths: headers.map((_, index) => sheet.content?.columnWidths?.[index] || (index === 0 ? 180 : 260)), columnSettings: headers.map((_, index) => ({ ...sheet.content?.columnSettings?.[index] })) };
}
export function sheetDate(value: string) {
  const date = new Date(value);
  return Number.isFinite(date.getTime()) ? date.toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' }) : value;
}

export async function saveSheetRow(sheet: Sheet, index: number, cells: SheetCell[], signal?: AbortSignal): Promise<Sheet> {
  const content = sheetContent(sheet);
  if (index < 0 || index > content.rows.length || (index === content.rows.length && index >= 200)) throw new Error('This sheet has reached its row limit.');
  if (content.rows[index]?.[0].locked) throw new Error('Unlock this row in the web app before editing.');
  for (const [column, settings] of content.columnSettings.entries()) {
    if (settings.locked && JSON.stringify(cells[column]) !== JSON.stringify(content.rows[index]?.[column] ?? { value: '' })) throw new Error('Unlock the column before editing its cells.');
  }
  if (cells.length !== content.headers.length) throw new Error('The row does not match the sheet columns.');
  const rows = index === content.rows.length ? [...content.rows, cells] : content.rows.map((row, rowIndex) => rowIndex === index ? cells : row);
  const result = await sheetRequest<{ sheet: Sheet }>(`/${sheet.id}`, {
    method: 'PUT', signal, body: JSON.stringify({ version: sheet.version, content: { ...content, rows } }),
  });
  return result.sheet;
}

export async function duplicateSheet(id: number, signal?: AbortSignal) {
  const { sheet } = await sheetRequest<SheetDetail>(`/${id}`, { signal });
  // The import endpoint creates the new sheet and its content in a single write.
  return sheetRequest<{ sheet: Sheet }>('/import', {
    method: 'POST', signal,
    body: JSON.stringify({ name: `${sheet.name.slice(0, 248)} (copy)`, content: sheet.content ?? sheetContent(sheet) }),
  });
}

export type ConversationScope = 'Row' | 'Sheet' | 'All';
export const sheetConversationRow = ':sheet';
export function conversationPath(sheetId: number, rowId: string) {
  return rowId === sheetConversationRow ? `/${sheetId}/conversations` : `/${sheetId}/rows/${encodeURIComponent(rowId)}/comments`;
}
export function conversationListPath(sheetId: number, rowId: string, scope: ConversationScope) {
  return scope === 'Row' ? conversationPath(sheetId, rowId) : `/${sheetId}/conversations?scope=${scope === 'All' ? 'all' : 'sheet'}`;
}

export type ColumnAction =
  | { type: 'sort'; index: number; descending?: boolean }
  | { type: 'lock' | 'hide' | 'delete'; index: number }
  | { type: 'rename'; index: number; name: string }
  | { type: 'resize'; index: number; width: number }
  | { type: 'add'; name: string }
  | { type: 'move'; index: number; to: number };
export function changeSheetColumn(sheet: Sheet, action: ColumnAction): Required<SheetContent> {
  const content = sheetContent(sheet);
  const { headers, rows, columnWidths, columnSettings } = content;
  if (action.type !== 'add' && (!Number.isInteger(action.index) || action.index < 0 || action.index >= headers.length)) throw new Error('Select a valid column.');
  if (action.type === 'move') {
    if (!Number.isInteger(action.to) || action.to < 1 || action.to >= headers.length || action.index === 0) throw new Error('The primary column must stay first.');
    if (rows.some(row => row[0].locked) || columnSettings.some(item => item.locked)) throw new Error('Unlock rows and columns before reordering columns.');
    const move = <T>(items: T[]) => { const [item] = items.splice(action.index, 1); items.splice(action.to, 0, item); };
    move(headers); move(columnWidths); move(columnSettings); rows.forEach(move);
  }
  if (action.type === 'sort') {
    const sorted = rows.map((row, index) => ({ row, index })).sort((a, b) => {
      const av = a.row[action.index]?.value?.trim() || '';
      const bv = b.row[action.index]?.value?.trim() || '';
      if (!av || !bv) return av === bv ? a.index - b.index : av ? -1 : 1;
      const order = av.localeCompare(bv, 'en', { numeric: true, sensitivity: 'base' });
      return (action.descending ? -order : order) || a.index - b.index;
    });
    return { ...content, rows: sorted.map(item => item.row) };
  }
  if (action.type === 'lock') columnSettings[action.index].locked = !columnSettings[action.index].locked;
  if (action.type === 'hide') {
    if (!columnSettings[action.index].hidden && columnSettings.filter(item => !item.hidden).length === 1) throw new Error('Keep at least one column visible.');
    columnSettings[action.index].hidden = !columnSettings[action.index].hidden;
  }
  if (action.type === 'rename' || action.type === 'add') {
    if (!action.name.trim() || action.name.trim().length > 255) throw new Error('Enter a column name with up to 255 characters.');
    if (action.type === 'rename') headers[action.index] = action.name.trim();
  }
  if (action.type === 'resize') {
    if (!Number.isInteger(action.width) || action.width < 120 || action.width > 1200) throw new Error('Column width must be between 120 and 1200.');
    columnWidths[action.index] = action.width;
  }
  if (action.type === 'add' || action.type === 'delete') {
    if (rows.some(row => row[0].locked) || columnSettings.some(item => item.locked)) throw new Error('Unlock rows and columns before changing the column structure.');
    if (action.type === 'add') {
      if (headers.length >= 51) throw new Error('A sheet can have up to 51 columns.');
      headers.push(action.name.trim()); columnWidths.push(260); columnSettings.push({});
      rows.forEach(row => row.push({ value: '' }));
    } else {
      if (action.index === 0) throw new Error('The primary column cannot be deleted.');
      headers.splice(action.index, 1); columnWidths.splice(action.index, 1); columnSettings.splice(action.index, 1);
      rows.forEach(row => row.splice(action.index, 1));
      if (columnSettings.every(item => item.hidden)) columnSettings[0].hidden = false;
    }
  }
  return content;
}
export async function modifySheetColumn(sheet: Sheet, action: ColumnAction, signal?: AbortSignal) {
  const content = changeSheetColumn(sheet, action);
  const result = await sheetRequest<{ sheet: Sheet }>(`/${sheet.id}`, { method: 'PUT', signal, body: JSON.stringify({ version: sheet.version, content }) });
  return result.sheet;
}

export function columnDropIndex(content: Required<SheetContent>, index: number, offset: number): number {
  const visible = content.headers.map((_, column) => column).filter(column => !content.columnSettings[column]?.hidden);
  if (index === 0 || !visible.includes(index) || !Number.isFinite(offset)) return index;
  let left = 0;
  const centers = visible.map(column => { const center = left + content.columnWidths[column] / 2; left += content.columnWidths[column]; return { column, center }; });
  const start = centers.find(item => item.column === index)!.center;
  const candidates = centers.filter(item => item.column !== 0);
  return candidates.reduce((closest, item) => Math.abs(item.center - start - offset) < Math.abs(closest.center - start - offset) ? item : closest).column;
}

export function selectedSheetRowIndex(rows: SheetCell[][], rowId: string | null): number {
  const index = rows.findIndex(row => row[0]?.rowId === rowId);
  return index >= 0 ? index : rows.length ? 0 : -1;
}

export type RowModifyAction = 'paste' | 'indent' | 'outdent' | 'lock' | 'delete' | 'cut' | 'pasteRow';
export function changeSheetRow(sheet: Sheet, rowId: string, column: number, action: RowModifyAction, copied?: string | SheetCell[]): Required<SheetContent> {
  const content = sheetContent(sheet);
  const index = content.rows.findIndex(row => row[0]?.rowId === rowId);
  if (index < 0) throw new Error('Select a valid row.');
  const row = content.rows[index];
  if (action !== 'lock' && action !== 'pasteRow' && row[0].locked) throw new Error('Unlock the row before modifying it.');
  if (action === 'delete' || action === 'cut') {
    if (content.columnSettings.some(item => item.locked)) throw new Error('Unlock columns before deleting rows.');
    if (content.rows.length === 1) throw new Error('Keep at least one row in the sheet.');
    content.rows.splice(index, 1);
  } else if (action === 'pasteRow') {
    if (!Array.isArray(copied) || copied.length !== content.headers.length) throw new Error('The cut row does not match this sheet.');
    if (content.rows.length >= 200) throw new Error('This sheet has reached its row limit.');
    if (content.columnSettings.some(item => item.locked)) throw new Error('Unlock columns before pasting a row.');
    const cells = copied.map(cell => ({ ...cell }));
    cells[0] = { ...cells[0], rowId: newSheetRow(1)[0].rowId, locked: false };
    content.rows.splice(index + 1, 0, cells);
  } else {
    const target = action === 'paste' ? column : 0;
    if (!row[target]) throw new Error('Select a valid cell.');
    if (content.columnSettings[target]?.locked) throw new Error('Unlock the column before modifying it.');
    if (action === 'lock') row[0].locked = !row[0].locked;
    else if (action === 'paste') {
      if (typeof copied !== 'string') throw new Error('Copy a cell first.');
      row[target].value = copied;
    } else {
      const value = row[0].value || '';
      row[0].value = action === 'indent' ? '  ' + value : value.replace(/^( {1,2}|\t)/, '');
    }
    if ((row[target].value?.length || 0) > 2000) throw new Error('Cell text cannot exceed 2000 characters.');
  }
  return content;
}
export async function modifySheetRow(sheet: Sheet, rowId: string, column: number, action: RowModifyAction, copied?: string | SheetCell[], signal?: AbortSignal) {
  const content = changeSheetRow(sheet, rowId, column, action, copied);
  const result = await sheetRequest<{ sheet: Sheet }>(`/${sheet.id}`, { method: 'PUT', signal, body: JSON.stringify({ version: sheet.version, content }) });
  return result.sheet;
}
