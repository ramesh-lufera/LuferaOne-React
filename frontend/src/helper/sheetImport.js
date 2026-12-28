export function importContent(matrix, useHeaders = true, includeEmpty = false) {
  const values = matrix.map((row) => Array.from(row, (cell) => String(cell ?? '')));
  while (!includeEmpty && values.length && values[values.length - 1].every((cell) => !cell.trim())) values.pop();
  if (!values.length) throw new Error('The selected worksheet is empty.');
  const width = values.reduce((maximum, row) => Math.max(maximum, row.length), 0);
  if (width > 50) throw new Error('Import supports up to 50 data columns.');
  const heading = useHeaders ? values.shift() : [];
  const columns = Math.max(3, width);
  const headers = ['Tasks', ...Array.from({ length: columns }, (_, index) => (heading[index] || '').trim() || `Column Field ${index + 1}`)];
  if (headers.some((header) => header.length > 255)) throw new Error('Column names must be 255 characters or fewer.');
  const rows = (values.length ? values : [[]]).map((row) => [
    { value: '', rowId: globalThis.crypto?.randomUUID?.() || `row-${Date.now()}-${Math.random().toString(36).slice(2)}` },
    ...Array.from({ length: columns }, (_, index) => ({ value: row[index] || '' })),
  ]);
  return { headers, rows };
}


// Exported row numbers refer to the source worksheet, before empty rows are removed.
export function importComments(matrix, sourceRows, rows) {
  if (!matrix?.length) return [];
  const required = ['Sheet Row', 'Excel Row', 'Type', 'Comment ID', 'Parent Comment ID', 'Comment', 'Created At'];
  const headings = matrix[0].map((value) => String(value ?? '').trim());
  if (required.some((name) => !headings.includes(name))) throw new Error('The Comments worksheet has invalid column headings.');
  const field = (row, name) => row[headings.indexOf(name)] ?? '';
  return matrix.slice(1).filter((row) => row.some((value) => String(value ?? '').trim())).map((row) => {
    const excelRow = Number(field(row, 'Excel Row'));
    const sheetRow = Number(field(row, 'Sheet Row'));
    const sourceIndex = excelRow ? excelRow - 2 : sheetRow - 1;
    const index = sourceRows.indexOf(sourceIndex);
    if (!Number.isInteger(sourceIndex) || index < 0) throw new Error('A comment refers to a row missing from the source worksheet.');
    const type = String(field(row, 'Type')).trim().toLowerCase();
    const parent = String(field(row, 'Parent Comment ID')).trim();
    if (!['comment', 'reply'].includes(type) || (type === 'reply' && (!parent || parent === '0')) || (type === 'comment' && parent && parent !== '0')) throw new Error('A comment has an invalid type or parent.');
    let createdAt = field(row, 'Created At');
    // Excel serial dates can decode just below the original whole second.
    if (createdAt instanceof Date) createdAt = new Date(Math.round(createdAt.getTime() / 1000) * 1000).toISOString();
    return {
      source_id: String(field(row, 'Comment ID')).trim(),
      parent_source_id: parent && parent !== '0' ? parent : null,
      row_id: rows[index][0].rowId,
      body: String(field(row, 'Comment')),
      created_at: String(createdAt),
    };
  });
}
