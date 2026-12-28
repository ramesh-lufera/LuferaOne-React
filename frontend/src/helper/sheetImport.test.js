/* global test, expect */
import { read, write, utils } from 'xlsx';
import { importContent, importComments } from './sheetImport';

test('CSV imports quoted fields, newlines and leading zeroes without hiding the first data column', () => {
  const book = read('Name,Code,Notes\r\n"Alice, Smith",0012,"Line 1\nLine 2"', { type: 'string', raw: true });
  const result = importContent(utils.sheet_to_json(book.Sheets[book.SheetNames[0]], { header: 1, raw: false, defval: '' }));
  expect(result.headers).toEqual(['Tasks', 'Name', 'Code', 'Notes']);
  expect(result.rows[0].map((cell) => cell.value)).toEqual(['', 'Alice, Smith', '0012', 'Line 1\nLine 2']);
  expect(result.rows[0][0].rowId).toBeTruthy();
});

test.each(['xlsx', 'biff8'])('imports a real %s workbook with multiple columns', (bookType) => {
  const book = utils.book_new();
  utils.book_append_sheet(book, utils.aoa_to_sheet([['Name', 'Amount', 'Status', 'Owner', 'Notes'], ['Budget', 123, 'Open', 'Alice', 'Ready']]), 'Budget');
  const loaded = read(write(book, { bookType, type: 'array' }), { type: 'array' });
  const result = importContent(utils.sheet_to_json(loaded.Sheets.Budget, { header: 1, raw: false, defval: '' }));
  expect(result.headers).toHaveLength(6);
  expect(result.rows[0][1].value).toBe('Budget');
  expect(result.rows[0][2].value).toBe('123');
});

test('imports files without a header row, pads columns, and rejects oversized content', () => {
  expect(importContent([['Alice']], false).rows[0][1].value).toBe('Alice');
  expect(importContent([['Name']], true).rows).toHaveLength(1);
  expect(() => importContent([])).toThrow('empty');
  expect(() => importContent([Array(51).fill('Column')])).toThrow('50 data columns');
});


test('imports worksheets beyond 200 rows without truncating their data', () => {
  const values = Array.from({ length: 25000 }, (_, index) => [`Row ${index + 1}`, String(index)]);
  const result = importContent([['Name', 'Count'], ...values]);
  expect(result.rows).toHaveLength(25000);
  expect(result.rows[24999].map((cell) => cell.value)).toEqual(['', 'Row 25000', '24999', '']);
  expect(new Set(result.rows.map((cells) => cells[0].rowId)).size).toBe(25000);
});

test('preserves long cell values from an XLSX workbook', () => {
  const value = 'Long notes\n'.repeat(2500);
  const book = utils.book_new();
  utils.book_append_sheet(book, utils.aoa_to_sheet([['Notes'], [value]]), 'Notes');
  const loaded = read(write(book, { bookType: 'xlsx', type: 'array' }), { type: 'array' });
  const result = importContent(utils.sheet_to_json(loaded.Sheets.Notes, { header: 1, raw: false, defval: '' }));
  expect(result.rows[0][1].value).toBe(value);
});


test('maps comments and out-of-order replies to source rows and preserves timestamps', () => {
  const content = importContent([['Name'], ['First'], [''], ['Third']], true, true);
  const comments = importComments([
    ['Sheet Row', 'Excel Row', 'Type', 'Comment ID', 'Parent Comment ID', 'Comment', 'Created At'],
    [3, 4, 'Reply', 12, 10, 'Reply text', new Date('2020-01-02T03:04:05Z')],
    [3, 4, 'Comment', 10, '', 'Parent text', '2020-01-01 02:03:04'],
    [2, 3, 'Comment', 20, '', 'Blank row', '2020-01-01 02:03:04'],
  ], [0, 1, 2], content.rows);
  expect(comments[0]).toEqual({ source_id: '12', parent_source_id: '10', row_id: content.rows[2][0].rowId, body: 'Reply text', created_at: '2020-01-02T03:04:05.000Z' });
  expect(comments[1].created_at).toBe('2020-01-01 02:03:04');
  expect(comments[2].row_id).toBe(content.rows[1][0].rowId);
  expect(importComments([], [], [])).toEqual([]);
  expect(() => importComments([['Wrong']], [], [])).toThrow('column headings');
});
