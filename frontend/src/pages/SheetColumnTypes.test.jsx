/* global jest, test, expect, afterEach, __dirname */
/* eslint-disable react/prop-types */
import { readFileSync } from 'fs';
import { join } from 'path';
import { render, screen, fireEvent, cleanup, waitFor } from '@testing-library/react';
import '@testing-library/jest-dom';
import { MemoryRouter } from 'react-router-dom';
import SheetEditorPage from './SheetEditorPage';
import { api } from '../services/api';

jest.mock('../services/api', () => ({ api: jest.fn() }));
jest.mock('../masterLayout/MasterLayout', () => function MockLayout(props) { return <div>{props.children}</div>; });
jest.mock('../components/ModulePageHeader', () => function MockHeader(props) { return <h1>{props.title}</h1>; });
window.matchMedia = (query) => ({ matches: false, media: query, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {} });
afterEach(() => { cleanup(); jest.resetAllMocks(); });
async function show(content) {
  api.mockResolvedValueOnce({ sheet: { id: 7, name: 'Tasks', version: 0, content } });
  render(<MemoryRouter initialEntries={['/sheet?id=7']}><SheetEditorPage /></MemoryRouter>);
  await screen.findByRole('button', { name: 'Column 1 options' });
}

test('adds a typed column, requires dropdown options, and saves its selection with undo support', async () => {
  await show({ headers: ['Tasks', 'Name'], rows: [[{ value: '', rowId: 'a' }, { value: 'Alpha' }]] });
  fireEvent.click(screen.getByRole('button', { name: 'Column 2 options' }));
  fireEvent.click(await screen.findByRole('menuitem', { name: 'Add column' }));
  fireEvent.change(screen.getByLabelText('Column name'), { target: { value: 'Status' } });
  expect(screen.getByLabelText('Column type').options).toHaveLength(9);
  fireEvent.change(screen.getByLabelText('Column type'), { target: { value: 'dropdown' } });
  fireEvent.change(screen.getByLabelText('Dropdown options'), { target: { value: 'Open\nOpen' } });
  fireEvent.click(screen.getByRole('button', { name: 'Add', exact: true }));
  expect(await screen.findByRole('alert')).toHaveTextContent('unique dropdown options');
  fireEvent.change(screen.getByLabelText('Dropdown options'), { target: { value: 'Open\nDone' } });
  fireEvent.click(screen.getByRole('button', { name: 'Add', exact: true }));
  const select = await screen.findByLabelText('Status row 1');
  expect(select.tagName).toBe('SELECT');
  fireEvent.change(select, { target: { value: 'Done' } });
  fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
  expect(screen.getByLabelText('Status row 1')).toHaveValue('');
  fireEvent.click(screen.getByRole('button', { name: 'Redo' }));
  api.mockResolvedValueOnce({ sheet: { id: 7, name: 'Tasks', version: 1 }, message: 'Saved typed columns' });
  fireEvent.click(screen.getByRole('button', { name: 'Save Sheet' }));
  await screen.findByText('Saved typed columns');
  const request = api.mock.calls.find(([, options]) => options?.method === 'PUT');
  const { content } = JSON.parse(request[1].body);
  expect(content.columnSettings[2]).toEqual({ type: 'dropdown', options: ['Open', 'Done'] });
  expect(content.rows[0][2].value).toBe('Done');
});

test('restores input types, validates email, and saves checkbox values', async () => {
  const types = ['text', 'number', 'email', 'phone', 'checkbox', 'date', 'datetime'];
  await show({ headers: ['Tasks', ...types], columnSettings: [{}, ...types.map(type => ({ type }))], rows: [[{ value: '', rowId: 'a' }, ...types.map(() => ({ value: '' }))]] });
  for (const [name, type] of [['text', 'text'], ['number', 'number'], ['email', 'email'], ['phone', 'tel'], ['checkbox', 'checkbox'], ['date', 'date'], ['datetime', 'datetime-local']]) {
    expect(screen.getByLabelText(`${name} row 1`)).toHaveAttribute('type', type);
  }
  fireEvent.change(screen.getByLabelText('email row 1'), { target: { value: 'invalid' } });
  fireEvent.click(screen.getByRole('button', { name: 'Save Sheet' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('Enter a valid email address');
  expect(api).toHaveBeenCalledTimes(1);
  fireEvent.change(screen.getByLabelText('email row 1'), { target: { value: 'client@example.com' } });
  fireEvent.click(screen.getByLabelText('checkbox row 1'));
  api.mockResolvedValueOnce({ sheet: { id: 7, name: 'Tasks', version: 1 }, message: 'Saved inputs' });
  fireEvent.click(screen.getByRole('button', { name: 'Save Sheet' }));
  await screen.findByText('Saved inputs');
  const request = api.mock.calls.find(([, options]) => options?.method === 'PUT');
  expect(JSON.parse(request[1].body).content.rows[0][5].value).toBe('true');
});

test('uploads a file into its cell and saves a protected attachment reference', async () => {
  await show({ headers: ['Tasks', 'Document'], columnSettings: [{}, { type: 'file' }], rows: [[{ value: '', rowId: 'a' }, { value: '' }]] });
  api.mockResolvedValueOnce({ attachment: { id: 12, name: 'report.pdf' } });
  fireEvent.change(screen.getByLabelText('Document row 1'), { target: { files: [new File(['test'], 'report.pdf', { type: 'application/pdf' })] } });
  expect(await screen.findByRole('button', { name: 'report.pdf' })).toBeInTheDocument();
  expect(api).toHaveBeenCalledWith('/sheets/7/rows/a/attachments', expect.objectContaining({ method: 'POST', body: expect.any(FormData) }));
  await waitFor(() => expect(screen.getByRole('button', { name: 'Save Sheet' })).toBeEnabled());
  api.mockResolvedValueOnce({ sheet: { id: 7, name: 'Tasks', version: 1 }, message: 'Saved file' });
  fireEvent.click(screen.getByRole('button', { name: 'Save Sheet' }));
  await screen.findByText('Saved file');
  const request = api.mock.calls.find(([, options]) => options?.method === 'PUT');
  expect(JSON.parse(request[1].body).content.rows[0][1]).toEqual({ value: 'report.pdf', attachmentId: 12 });
});


test('new checkbox columns display native controls despite the global appearance reset and save their values', async () => {
  const style = document.createElement('style');
  const checkboxStyles = readFileSync(join(__dirname, '../components/Sheets.css'), 'utf8').split('\n').filter(line => line.includes('.sheet-checkbox-cell') && !line.includes(':focus-visible')).join('\n');
  style.textContent = 'input { appearance: none; }' + checkboxStyles;
  document.head.appendChild(style);
  try {
    await show({ headers: ['Tasks', 'Name'], rows: [[{ value: '', rowId: 'a' }, { value: 'Alpha' }]] });
    fireEvent.click(screen.getByRole('button', { name: 'Column 2 options' }));
    fireEvent.click(await screen.findByRole('menuitem', { name: 'Add column' }));
    fireEvent.change(screen.getByLabelText('Column name'), { target: { value: 'Done' } });
    fireEvent.change(screen.getByLabelText('Column type'), { target: { value: 'checkbox' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add', exact: true }));
    const checkbox = await screen.findByRole('checkbox', { name: 'Done row 1' });
    expect(checkbox).toBeVisible();
    expect(checkbox).not.toBeChecked();
    expect(window.getComputedStyle(checkbox).appearance).toBe('auto');
    expect(window.getComputedStyle(checkbox).width).toBe('16px');
    fireEvent.click(checkbox);
    expect(checkbox).toBeChecked();
    api.mockResolvedValueOnce({ sheet: { id: 7, name: 'Tasks', version: 1 }, message: 'Saved checkbox' });
    fireEvent.click(screen.getByRole('button', { name: 'Save Sheet' }));
    await screen.findByText('Saved checkbox');
    const request = api.mock.calls.find(([, options]) => options?.method === 'PUT');
    const { content } = JSON.parse(request[1].body);
    expect(content.columnSettings[2]).toEqual({ type: 'checkbox' });
    expect(content.rows[0][2].value).toBe('true');
  } finally { style.remove(); }
});
