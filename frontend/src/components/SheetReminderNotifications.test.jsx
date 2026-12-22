/* global jest, test, expect, afterEach */
import { render, screen, fireEvent, cleanup, waitFor } from '@testing-library/react';
import '@testing-library/jest-dom';
import { MemoryRouter } from 'react-router-dom';
import SheetReminderNotifications from './SheetReminderNotifications';
import { api } from '../services/api';

jest.mock('../services/api', () => ({ api: jest.fn() }));
afterEach(() => { cleanup(); jest.resetAllMocks(); });

test('shows upcoming reminder time and notes, links to its sheet, and marks it read', async () => {
  const onCount = jest.fn();
  api.mockResolvedValueOnce({ total: 1, notifications: [{ id: 9, sheet_id: 8, sheet_name: 'Follow-ups', note: 'Call the client', reminder_at: new Date(Date.now() + 3600000).toISOString() }] })
    .mockResolvedValueOnce({}).mockResolvedValueOnce({ total: 0, notifications: [] });
  render(<MemoryRouter><SheetReminderNotifications onCount={onCount} /></MemoryRouter>);
  expect(await screen.findByText(/Your reminder is due in 1 hour/)).toBeInTheDocument();
  expect(screen.getByText('Call the client')).toBeInTheDocument();
  expect(screen.getByRole('link', { name: 'Follow-ups' })).toHaveAttribute('href', '/sheet?id=8');
  expect(onCount).toHaveBeenCalledWith(1);
  fireEvent.click(screen.getByRole('button', { name: 'Mark reminder for Follow-ups as read' }));
  await waitFor(() => expect(screen.queryByText('Call the client')).not.toBeInTheDocument());
  expect(api).toHaveBeenCalledWith('/sheets/reminder-notifications/viewed', expect.objectContaining({ method: 'POST', body: JSON.stringify({ ids: [9] }) }));
  expect(onCount).toHaveBeenLastCalledWith(0);
});
