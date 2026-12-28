/* global jest, test, expect, afterEach */
import { render, screen, fireEvent, cleanup, waitFor } from '@testing-library/react';
import '@testing-library/jest-dom';
import { utils, write } from 'xlsx';
import SheetImportModal from './SheetImportModal';
import { api } from '../services/api';
jest.mock('../services/api', () => ({ api: jest.fn() }));
Object.defineProperty(window, 'matchMedia', { writable: true, value: () => ({ matches: false, addListener() {}, removeListener() {} }) });
afterEach(() => { cleanup(); jest.resetAllMocks(); });

test('replaces the current sheet after confirmation and preserves a failed import for retry', async () => {
  const onImported = jest.fn();
  const beforeImport = jest.fn().mockResolvedValue({ id: 7, version: 3 });
  api.mockRejectedValueOnce(new Error('Please retry.')).mockResolvedValueOnce({ sheet: { id: 99 } });
  render(<SheetImportModal sheet={{ id: 7, name: "Existing sheet", version: 2 }} onClose={jest.fn()} beforeImport={beforeImport} onImported={onImported} />);
  fireEvent.change(screen.getByLabelText('CSV or Excel file'), { target: { files: [new File(['Name,Count\nAlpha,12'], 'Budget.csv', { type: 'text/csv' })] } });
  await waitFor(() => expect(screen.getByRole('button', { name: 'Import', exact: true })).toBeEnabled());
  expect(screen.queryByText('Import Details')).not.toBeInTheDocument();
  expect(screen.queryByText(/columns ready for import/)).not.toBeInTheDocument();
  expect(screen.queryByLabelText('Column 1 name')).not.toBeInTheDocument();
  expect(api).toHaveBeenCalledTimes(0);
  fireEvent.click(screen.getByRole('button', { name: 'Import', exact: true }));
  fireEvent.click(screen.getByRole('button', { name: 'Continue', exact: true }));
  expect(await screen.findByRole('alert')).toHaveTextContent('Please retry.');
  expect(screen.getByRole('button', { name: 'Import', exact: true })).toBeEnabled();
  expect(screen.queryByText('From:')).not.toBeInTheDocument();
  expect(screen.queryByText('To:')).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Import', exact: true }));
  fireEvent.click(screen.getByRole('button', { name: 'Continue', exact: true }));
  await waitFor(() => expect(onImported).toHaveBeenCalledWith({ id: 99 }, undefined));
  const body = JSON.parse(api.mock.calls[0][1].body);
  expect(api.mock.calls[0][0]).toBe('/sheets/7');
  expect(api.mock.calls[0][1].method).toBe('PUT');
  expect(body.version).toBe(3);
  expect(body).not.toHaveProperty('name');
  expect(body.content.headers).toEqual(['Tasks', 'Name', 'Count', 'Column Field 3']);
  expect(body.content.rows[0][1].value).toBe('Alpha');
  expect(beforeImport).toHaveBeenCalledTimes(2);
});


test('closes the import panel when its backdrop is clicked', async () => {
  const onClose = jest.fn();
  render(<SheetImportModal sheet={{ id: 7, name: 'Tasks', version: 0 }} onClose={onClose} onImported={jest.fn()} />);
  fireEvent.click(document.querySelector('.offcanvas-backdrop'));
  await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
});


test('imports a CSV with more than 200 rows into the existing sheet', async () => {
  const onImported = jest.fn();
  api.mockResolvedValueOnce({ sheet: { id: 7, version: 1 } });
  render(<SheetImportModal sheet={{ id: 7, name: 'Large sheet', version: 0 }} onClose={jest.fn()} onImported={onImported} />);
  const csv = 'Name,Count\n' + Array.from({ length: 500 }, (_, index) => `Row ${index + 1},${index}`).join('\n');
  fireEvent.change(screen.getByLabelText('CSV or Excel file'), { target: { files: [new File([csv], 'Large.csv', { type: 'text/csv' })] } });
  await waitFor(() => expect(screen.getByRole('button', { name: 'Import', exact: true })).toBeEnabled());
  fireEvent.click(screen.getByRole('button', { name: 'Import', exact: true }));
  fireEvent.click(screen.getByRole('button', { name: 'Continue', exact: true }));
  await waitFor(() => expect(onImported).toHaveBeenCalledWith({ id: 7, version: 1 }, undefined));
  const body = JSON.parse(api.mock.calls[0][1].body);
  expect(body.content.rows).toHaveLength(500);
  expect(body.content.rows[499][1].value).toBe('Row 500');
});


test('imports an Excel Comments worksheet with blank rows, replies and Excel date cells', async () => {
  const onImported = jest.fn();
  const rowActivity = { comments: { restored: 2 }, attachments: {} };
  api.mockResolvedValueOnce({ sheet: { id: 7 }, row_activity: rowActivity });
  const book = utils.book_new();
  utils.book_append_sheet(book, utils.aoa_to_sheet([
    ['Sheet Row', 'Excel Row', 'Type', 'Comment ID', 'Parent Comment ID', 'Comment', 'Created At'],
    [3, 4, 'Reply', 11, 10, 'Original reply', new Date('2020-02-03T04:05:06Z')],
    [3, 4, 'Comment', 10, '', 'Original parent', '2020-01-01 12:00:00'],
  ]), 'Comments');
  utils.book_append_sheet(book, utils.aoa_to_sheet([['Name'], ['First'], [''], ['Third']]), 'Sheet1');
  const file = new File([write(book, { type: 'array', bookType: 'xlsx' })], 'Legacy.xlsx');
  render(<SheetImportModal sheet={{ id: 7, name: 'Tasks', version: 0 }} onClose={jest.fn()} onImported={onImported} />);
  fireEvent.change(screen.getByLabelText('CSV or Excel file'), { target: { files: [file] } });
  await waitFor(() => expect(screen.getByRole('button', { name: 'Import', exact: true })).toBeEnabled());
  fireEvent.click(screen.getByRole('button', { name: 'Import', exact: true }));
  fireEvent.click(screen.getByRole('button', { name: 'Continue', exact: true }));
  await waitFor(() => expect(onImported).toHaveBeenCalledWith({ id: 7 }, rowActivity));
  const body = JSON.parse(api.mock.calls[0][1].body);
  expect(body.content.rows).toHaveLength(3);
  expect(body.content.rows[2][1].value).toBe('Third');
  expect(body.comments[0]).toMatchObject({ source_id: '11', parent_source_id: '10', row_id: body.content.rows[2][0].rowId, body: 'Original reply', created_at: '2020-02-03T04:05:06.000Z' });
  expect(body.comments[1].created_at).toBe('2020-01-01 12:00:00');
});
