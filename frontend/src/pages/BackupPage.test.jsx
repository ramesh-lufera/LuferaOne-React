/* eslint-disable react/prop-types */
import '@testing-library/jest-dom';
/* global jest, test, expect, beforeEach */
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import BackupPage from './BackupPage';
import { api } from '../services/api';

jest.mock('@iconify/react', () => ({ Icon: () => null }));
jest.mock('../services/api', () => ({ api: jest.fn() }));
jest.mock('../masterLayout/MasterLayout', () => function Layout({ children }) { return <div>{children}</div>; });
jest.mock('../components/ModulePageHeader', () => function Header({ title }) { return <h1>{title}</h1>; });

beforeEach(() => jest.clearAllMocks());

test('exports an authenticated SQL download and disables duplicate requests', async () => {
  let finish;
  api.mockReturnValue(new Promise((resolve) => { finish = resolve; }));
  URL.createObjectURL = jest.fn(() => 'blob:backup');
  URL.revokeObjectURL = jest.fn();
  const click = jest.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
  render(<BackupPage />);
  fireEvent.click(screen.getByRole('button', { name: 'Export SQL file' }));
  expect(screen.getByRole('button', { name: 'Exporting database…' })).toBeDisabled();
  expect(api).toHaveBeenCalledWith('/backup/export', { method: 'POST', responseType: 'blob' });
  finish(new Blob(['CREATE TABLE example (id INT);']));
  await screen.findByRole('status');
  expect(click).toHaveBeenCalledTimes(1);
  expect(screen.getByRole('button', { name: 'Export SQL file' })).toBeEnabled();
  click.mockRestore();
});

test('shows an export error and allows retry', async () => {
  api.mockRejectedValue(new Error('Database export failed.'));
  render(<BackupPage />);
  fireEvent.click(screen.getByRole('button', { name: 'Export SQL file' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('Database export failed.');
  await waitFor(() => expect(screen.getByRole('button', { name: 'Export SQL file' })).toBeEnabled());
});
