/* global jest, test, expect, afterEach, global */
import { api } from './api';
import { clearToken } from '../helper/auth';

jest.mock('../helper/auth', () => ({ apiUrl: '/api', getToken: () => 'test-token', clearToken: jest.fn() }));
afterEach(() => jest.restoreAllMocks());

test('downloads binary data with authentication without forwarding responseType to fetch', async () => {
  const blob = new Blob(['file']);
  global.fetch = jest.fn().mockResolvedValue({ ok: true, blob: () => Promise.resolve(blob) });
  expect(await api('/file', { responseType: 'blob' })).toBe(blob);
  expect(fetch).toHaveBeenCalledWith('/api/file', { headers: { Accept: 'application/json', Authorization: 'Bearer test-token' } });
});

test('binary downloads handle expired authentication as a JSON API error', async () => {
  global.fetch = jest.fn().mockResolvedValue({ ok: false, status: 401, json: () => Promise.resolve({ message: 'Unauthenticated.' }) });
  await expect(api('/file', { responseType: 'blob' })).rejects.toMatchObject({ status: 401, message: 'Unauthenticated.' });
  expect(clearToken).toHaveBeenCalled();
});

test('shows an actionable backup failure without exposing other server errors', async () => {
  global.fetch = jest.fn().mockResolvedValue({ ok: false, status: 503, json: () => Promise.resolve({ code: 'BACKUP_EXPORT_FAILED', message: 'Database export failed. Check the dump utility.' }) });
  await expect(api('/backup/export', { method: 'POST', responseType: 'blob' })).rejects.toThrow('Database export failed. Check the dump utility.');
});


test.each(['INVOICE_EMAIL_NOT_CONFIGURED', 'INVOICE_EMAIL_SEND_FAILED'])('shows the actionable invoice email error %s', async (code) => {
  global.fetch = jest.fn().mockResolvedValue({ ok: false, status: 503, json: () => Promise.resolve({ code, message: 'Check email settings on the Credentials page.' }) });
  await expect(api('/invoices/5/send', { method: 'POST' })).rejects.toThrow('Check email settings on the Credentials page.');
});

test('keeps unexpected server errors private', async () => {
  global.fetch = jest.fn().mockResolvedValue({ ok: false, status: 500, json: () => Promise.resolve({ message: 'Internal SMTP secret' }) });
  await expect(api('/invoices/5/send', { method: 'POST' })).rejects.toThrow('The server could not complete this request. Please try again.');
});
