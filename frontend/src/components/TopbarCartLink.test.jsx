/* global jest, test, expect, afterEach */
import { render, screen, act, cleanup, fireEvent } from '@testing-library/react';
import '@testing-library/jest-dom';
import { MemoryRouter } from 'react-router-dom';
import TopbarCartLink from './TopbarCartLink';
import { CART_KEY, saveCart } from '../helper/shoppingCart';
jest.mock('@iconify/react/dist/iconify.js', () => ({ Icon: () => null }));
afterEach(() => { cleanup(); localStorage.clear(); });
const item = { kind: 'packages', filename: 'growth', selected: 0 };
const show = () => render(<MemoryRouter><TopbarCartLink /></MemoryRouter>);

test('links to the cart and displays the saved number of valid unique plans', () => {
  saveCart([item, item, { kind: 'products', filename: 'hosting', selected: 0 }, null]);
  show();
  expect(screen.getByRole('link', { name: 'Cart, 2 items' })).toHaveAttribute('href', '/cart');
  expect(screen.getByText('2')).toBeInTheDocument();
});

test('updates when items are added, removed or checked out in the same tab', () => {
  show();
  expect(screen.queryByRole('link', { name: /Cart,/ })).not.toBeInTheDocument();
  act(() => saveCart([item]));
  expect(screen.getByRole('link', { name: 'Cart, 1 item' })).toBeInTheDocument();
  act(() => saveCart([]));
  expect(screen.queryByRole('link', { name: /Cart,/ })).not.toBeInTheDocument();
});

test('updates for cart changes and storage clearing in another tab', () => {
  show();
  localStorage.setItem(CART_KEY, JSON.stringify([item]));
  fireEvent(window, new StorageEvent('storage', { key: CART_KEY }));
  expect(screen.getByRole('link', { name: 'Cart, 1 item' })).toBeInTheDocument();
  localStorage.clear();
  fireEvent(window, new StorageEvent('storage', { key: null }));
  expect(screen.queryByRole('link', { name: /Cart,/ })).not.toBeInTheDocument();
});

test('invalid saved cart data hides the cart icon', () => {
  localStorage.setItem(CART_KEY, 'invalid json');
  show();
  expect(screen.queryByRole('link', { name: /Cart,/ })).not.toBeInTheDocument();
});
