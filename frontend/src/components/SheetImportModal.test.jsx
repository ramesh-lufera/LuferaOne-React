/* global jest, test, expect, afterEach */
import { render, screen, fireEvent, cleanup, waitFor } from '@testing-library/react';
import '@testing-library/jest-dom';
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
  await waitFor(() => expect(onImported).toHaveBeenCalledWith({ id: 99 }));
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
