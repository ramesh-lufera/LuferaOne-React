import { render, screen, cleanup, fireEvent } from '@testing-library/react';
import '@testing-library/jest-dom';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import RequireAuth from './RequireAuth';
import { CART_KEY, readCart, saveCart } from '../helper/shoppingCart';

jest.mock('../helper/auth', () => ({ apiUrl: '/api', getToken: () => 'test-token', clearToken: jest.fn() }));
const originalFetch = window.fetch;
const item = { kind: 'packages', filename: 'hosting', selected: 1, addonIds: [7] };
const show = () => render(<MemoryRouter initialEntries={['/cart']}><Routes><Route element={<RequireAuth />}><Route path="/cart" element={<h1>Cart ready</h1>} /></Route></Routes></MemoryRouter>);
beforeEach(() => {
  window.fetch = jest.fn((url) => Promise.resolve({ ok: true, json: async () => url.endsWith('/user') ? { user: { id: 1, modules: ['*'] } } : { items: [item] } }));
});
afterEach(() => { cleanup(); localStorage.clear(); window.fetch = originalFetch; });

test('restores the account cart in a fresh browser before opening the page', async () => {
  show();
  expect(await screen.findByRole('heading', { name: 'Cart ready' })).toBeInTheDocument();
  expect(readCart()).toEqual([item]);
  expect(window.fetch).toHaveBeenCalledWith('/api/checkout/cart', expect.objectContaining({ headers: expect.objectContaining({ Authorization: 'Bearer test-token' }), cache: 'no-store' }));
});

test('merges a guest selection on first sign-in and preserves its selected term', async () => {
  saveCart([{ ...item, selected: 0 }, { kind: 'products', filename: 'backup', selected: 0 }]);
  show();
  await screen.findByRole('heading', { name: 'Cart ready' });
  expect(readCart()).toEqual([{ ...item, selected: 0 }, { kind: 'products', filename: 'backup', selected: 0 }]);
});

test.each(['1', '2'])('uses the server cart instead of stale local records owned by account %s', async (owner) => {
  localStorage.setItem(`${CART_KEY}-owner`, owner);
  saveCart([{ kind: 'products', filename: 'old-item', selected: 0 }]);
  show();
  await screen.findByRole('heading', { name: 'Cart ready' });
  expect(readCart()).toEqual([item]);
  expect(localStorage.getItem(`${CART_KEY}-owner`)).toBe('1');
});

test('retains local records if restoration fails and allows a retry', async () => {
  saveCart([item]);
  let attempts = 0;
  window.fetch = jest.fn((url) => Promise.resolve(url.endsWith('/user')
    ? { ok: true, json: async () => ({ user: { id: 1, modules: ['*'] } }) }
    : ++attempts === 1 ? { ok: false } : { ok: true, json: async () => ({ items: [item] }) }));
  show();
  expect(await screen.findByRole('alert')).toBeInTheDocument();
  expect(screen.queryByRole('heading', { name: 'Cart ready' })).not.toBeInTheDocument();
  expect(readCart()).toEqual([item]);
  fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
  expect(await screen.findByRole('heading', { name: 'Cart ready' })).toBeInTheDocument();
});
