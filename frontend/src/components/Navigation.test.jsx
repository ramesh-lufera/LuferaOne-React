import { readFileSync } from 'fs';
import { join } from 'path';
/* global jest, test, expect, beforeEach, afterEach, __dirname */
import { act, render, screen, cleanup, fireEvent, waitFor, within } from '@testing-library/react';
import '@testing-library/jest-dom';
import { MemoryRouter } from 'react-router-dom';
import useCompanyBranding from '../helper/useCompanyBranding';
import MasterLayout from '../masterLayout/MasterLayout';
import { AccessContext } from '../helper/AccessContext';
import { completedPaths, navigationTarget } from '../helper/navigation';
import routes from '../data/routes.json';
import { moduleForPath } from '../helper/moduleAccess';
import { listSidebarCategories } from '../pages/categories/categories';
import { api } from '../services/api';

jest.mock('@iconify/react/dist/iconify.js', () => ({ Icon: function MockIcon() { return null; } }));
jest.mock('../helper/auth', () => ({ signOut: jest.fn().mockResolvedValue() }));
jest.mock('../services/api', () => ({ api: jest.fn() }));
jest.mock('../helper/ThemeToggleButton', () => function MockTheme() { return null; });
jest.mock('../helper/useCompanyBranding', () => jest.fn(() => ({})));
jest.mock('../pages/categories/categories', () => ({ categoriesChangedEvent: 'categories-changed', listSidebarCategories: jest.fn() }));
beforeEach(() => {
  useCompanyBranding.mockReturnValue({});
  listSidebarCategories.mockReset().mockResolvedValue([]);
  api.mockReset().mockResolvedValue({ total: 0, notifications: [] });
});
afterEach(() => { cleanup(); useCompanyBranding.mockReturnValue({}); });
function show(modules, path = '/', role = 'admin') {
  return render(<MemoryRouter initialEntries={[path]}><AccessContext.Provider value={{ name: 'Admin', role, modules }}><MasterLayout><p>Module content</p></MasterLayout></AccessContext.Provider></MemoryRouter>);
}

test('shows a selected category without requiring Categories management access', async () => {
  listSidebarCategories.mockResolvedValue([{ id: 12, name: 'Hosting Plans', page_path: '/categories/hosting-plans' }]);
  const view = show(['category:12'], '/categories/hosting-plans', 'manager');
  const sidebar = within(view.container.querySelector('aside'));
  expect(await sidebar.findByRole('link', { name: 'Hosting Plans' })).toHaveAttribute('aria-current', 'page');
  expect(sidebar.queryByRole('link', { name: 'Category', exact: true })).not.toBeInTheDocument();
});
 
test('a management grant alone does not load sidebar category links for other roles', () => {
  show(['categories'], '/', 'manager');
  expect(listSidebarCategories).not.toHaveBeenCalled();
});

test('sidebar, account menu, and footer contain valid links with placeholders pointing to 404', () => {
  const view = show(['*']);
  for (const link of view.container.querySelectorAll('a[href]')) {
    const href = link.getAttribute('href');
    if (href === '/#') continue;
    expect(completedPaths).toContain(href);
  }
  expect(screen.getByRole('link', { name: 'Currencies' })).toHaveAttribute('href', '/currencies');
  expect(screen.getByRole('link', { name: 'Marketplace' })).toHaveAttribute('href', '/marketplace');
  expect(screen.queryByText('Inbox')).not.toBeInTheDocument();
  expect(screen.queryByPlaceholderText('Search')).not.toBeInTheDocument();
  expect(screen.queryByText('Widgets')).not.toBeInTheDocument();
  const footer = screen.getByRole('contentinfo');
  expect(within(footer).getByRole('link', { name: 'Privacy Policy' })).toHaveAttribute('href', '/privacy-policy');
  expect(within(footer).getByRole('link', { name: 'Terms and Conditions' })).toHaveAttribute('href', '/terms-condition');
});

test('sidebar and account settings remain filtered by existing module permissions', () => {
  const view = show(['users']);
  const sidebar = within(view.container.querySelector('aside'));
  expect(sidebar.queryByRole('link', { name: 'Users' })).not.toBeInTheDocument();
  expect(sidebar.queryByRole('link', { name: 'Company' })).not.toBeInTheDocument();
  expect(sidebar.queryByRole('link', { name: 'Settings' })).not.toBeInTheDocument();
  expect(sidebar.queryByRole('link', { name: 'Invoice' })).not.toBeInTheDocument();
});

test('sidebar submenu opens for the current page and can be collapsed', () => {
  show(['*'], '/company');
  const toggle = screen.getByRole('button', { name: 'Settings' });
  expect(toggle).toHaveAttribute('aria-expanded', 'true');
  fireEvent.click(toggle);
  expect(toggle).toHaveAttribute('aria-expanded', 'false');
});

test('completed protected routes all retain a module permission and route paths are unique', () => {
  expect(new Set(completedPaths).size).toBe(completedPaths.length);
  for (const route of routes.filter(({ access }) => access === 'protected')) {
    expect(moduleForPath(route.path)).toBeDefined();
  }
  expect(navigationTarget('/invoice-preview?id=42')).toBe('/invoice-preview?id=42');
  expect(navigationTarget('/taxes')).toBe('/taxes');
  expect(navigationTarget('/packages')).toBe('/packages');
  expect(navigationTarget('/packages/new?category=7&module=CRM')).toBe('/packages/new?category=7&module=CRM');
  expect(navigationTarget('/currencies')).toBe('/currencies');
});

test('all screenshot menus are retained in order with future modules linked to 404', () => {
  const view = show(['*']);
  const sidebar = view.container.querySelector('aside');
  const menu = sidebar.querySelector('#sidebar-menu');
  const labels = Array.from(menu.children).map((item) => item.querySelector('a')?.textContent);
  expect(labels).toEqual(['Dashboard', 'LuferaSheets', 'Billing', 'Inventory', 'Settings', 'Log-Out']);
  expect(within(sidebar).getByRole('link', { name: 'Form Builder' })).toHaveAttribute('href', '/form-builder');
  expect(within(sidebar).getByRole('link', { name: 'Buy For Customer' })).toHaveAttribute('href', '/buy-for-customer');
  expect(within(sidebar).getByRole('link', { name: 'Sheets' })).toHaveAttribute('href', '/sheets');
  expect(within(sidebar).getByRole('link', { name: 'Subscriptions' })).toHaveAttribute('href', '/subscriptions');
  expect(within(sidebar).getByRole('link', { name: 'Invoice' })).toHaveAttribute('href', '/invoice-list');
  expect(within(sidebar).getByRole('link', { name: 'Promotion' })).toHaveAttribute('href', '/promotion');
  expect(within(sidebar).getByRole('link', { name: 'Taxes' })).toHaveAttribute('href', '/taxes');
  expect(within(sidebar).getByRole('link', { name: 'Product' })).toHaveAttribute('href', '/products');
  expect(within(sidebar).getByRole('link', { name: 'Package' })).toHaveAttribute('href', '/packages');
  expect(within(sidebar).getByRole('link', { name: 'Category' })).toHaveAttribute('href', '/categories');
  expect(within(sidebar).getByRole('link', { name: 'Roles' })).toHaveAttribute('href', '/roles-permissions');
  expect(menu.firstElementChild).toHaveClass('sidebar-dashboard');
  expect(menu.children[1]).toHaveClass('sidebar-bottom-start');
});

test('404 does not expand every group sharing a placeholder destination', () => {
  show(['*'], '/404');
  for (const title of ['LuferaSheets', 'Billing', 'Inventory', 'Settings']) {
    expect(screen.getByRole('button', { name: title })).toHaveAttribute('aria-expanded', 'false');
  }
});

test('expanded sidebar uses Company Logo and minimized sidebar uses Site Logo with fallbacks', () => {
  useCompanyBranding.mockReturnValue({ logo_url: '/company-logo.png', site_logo_url: '/site-logo.png' });
  const view = show(['*']);
  const logos = view.container.querySelectorAll('.sidebar-logo img');
  expect(logos).toHaveLength(3);
  expect(logos[0]).toHaveAttribute('src', '/company-logo.png');
  expect(logos[1]).toHaveAttribute('src', '/company-logo.png');
  expect(logos[2]).toHaveAttribute('src', '/site-logo.png');
  fireEvent.error(logos[2]);
  expect(view.container.querySelector('.sidebar-logo .logo-icon')).toHaveAttribute('src', '/assets/images/logo-icon.png');
  fireEvent.error(logos[0]);
  expect(view.container.querySelector('.sidebar-logo .light-logo')).toHaveAttribute('src', '/assets/images/logo.png');
});

test.each(['user', 'auditor', 'manager'])('hides the bell and skips notification requests for %s', (role) => {
  show(['*'], '/', role);
  expect(screen.queryByRole('button', { name: 'Notifications' })).not.toBeInTheDocument();
  expect(api).not.toHaveBeenCalled();
});

test.each(['admin', 'super_admin'])('shows payment requests and older entries in the %s topbar', async (role) => {
  const entry = { buyer_name: 'Test Buyer', created_at: new Date(Date.now() - 23 * 60000).toISOString() };
  api.mockResolvedValueOnce({ total: 6, notifications: [6, 5, 4, 3, 2].map((id) => ({ ...entry, id })) })
    .mockResolvedValueOnce({ total: 6, notifications: [{ ...entry, id: 1, buyer_name: 'First Buyer' }] });
  const view = show(['*'], '/', role);
  const topbar = within(view.container.querySelector('.navbar-header'));
  expect(topbar.getByRole('button', { name: 'Notifications' })).toBeInTheDocument();
  expect(await topbar.findByText('06')).toBeInTheDocument();
  expect(topbar.getAllByText('23 Mins ago')).toHaveLength(5);
  expect(topbar.getAllByText('TB')).toHaveLength(5);
  expect(topbar.getAllByText('Test Buyer')[0].parentElement).toHaveTextContent('Test Buyer has send a payment request');
  fireEvent.click(topbar.getByRole('button', { name: 'See All Notification' }));
  expect(await topbar.findByText('First Buyer')).toBeInTheDocument();
  expect(api).toHaveBeenLastCalledWith('/checkout/notifications?before=2', expect.anything());
});

test('only visible rows are marked viewed and disappear after closing the bell', async () => {
  const originalObserver = window.IntersectionObserver;
  let onVisibility;
  const observe = jest.fn();
  window.IntersectionObserver = jest.fn((callback) => {
    onVisibility = callback;
    return { observe, disconnect: jest.fn() };
  });
  try {
    const created_at = new Date().toISOString();
    const visible = { id: 2, buyer_name: 'Visible Buyer', created_at };
    const older = { id: 1, buyer_name: 'Older Buyer', created_at };
    api.mockResolvedValue({ total: 2, notifications: [visible, older] });
    show(['*']);
    const bell = screen.getByRole('button', { name: 'Notifications' });
    await screen.findByText('Visible Buyer');
    expect(window.IntersectionObserver).not.toHaveBeenCalled();
    expect(api).toHaveBeenCalledTimes(1);
    fireEvent(bell, new Event('shown.bs.dropdown'));
    await waitFor(() => expect(observe).toHaveBeenCalledTimes(2));
    const rows = observe.mock.calls.map(([target]) => target);
    await act(async () => {
      onVisibility([{ target: rows[0], intersectionRatio: 1 }, { target: rows[1], intersectionRatio: 0 }]);
    });
    expect(api).toHaveBeenLastCalledWith('/checkout/notifications/viewed', expect.objectContaining({
      method: 'POST', body: JSON.stringify({ ids: [2] }),
    }));
    expect(bell).toHaveTextContent('1');
    expect(screen.getByText('Visible Buyer')).toBeInTheDocument();
    api.mockResolvedValue({ total: 1, notifications: [older] });
    fireEvent(bell, new Event('hidden.bs.dropdown'));
    await screen.findByText('01');
    fireEvent(bell, new Event('shown.bs.dropdown'));
    await waitFor(() => expect(observe).toHaveBeenCalledTimes(3));
    expect(screen.queryByText('Visible Buyer')).not.toBeInTheDocument();
    expect(screen.getByText('Older Buyer')).toBeInTheDocument();
  } finally {
    window.IntersectionObserver = originalObserver;
  }
});

test('restoring the sidebar preserves the topbar notifications and profile menu', async () => {
  const view = show(['*']);
  const topbar = within(view.container.querySelector('.navbar-header'));
  expect(topbar.getByText('Notifications')).toBeInTheDocument();
  expect(await topbar.findByText('No notifications yet.')).toBeInTheDocument();
  expect(topbar.getByRole('button', { name: 'See All Notification' })).toBeDisabled();
  expect(topbar.getByAltText('Profile')).toBeInTheDocument();
  const settings = within(view.container.querySelector('.sidebar-submenu#sidebar-settings'));
  const labels = settings.getAllByRole('link').map((link) => link.textContent.trim());
  expect(labels.indexOf('Assign Role')).toBe(labels.indexOf('Activity Log') + 1);
  expect(labels).not.toContain('Users');
});

test.each(['LuferaSheets', 'Billing', 'Inventory', 'Settings'])('%s expands beyond the template zero-height rule', (title) => {
  const style = document.createElement('style');
  const legacyCss = readFileSync(join(__dirname, '../../public/assets/css/extra.css'), 'utf8');
  const zeroHeightRule = legacyCss.match(/\.sidebar-menu \.dropdown \.sidebar-submenu \{[^}]*\}/)[0];
  style.textContent = zeroHeightRule + readFileSync(join(__dirname, '../masterLayout/Sidebar.css'), 'utf8');
  document.head.appendChild(style);
  try {
    const view = show(['*']);
    const toggle = within(view.container.querySelector('aside')).getByRole('button', { name: title });
    const submenu = document.getElementById(toggle.getAttribute('aria-controls'));
    expect(window.getComputedStyle(submenu).display).toBe('none');
    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    expect(window.getComputedStyle(submenu).display).toBe('block');
    expect(window.getComputedStyle(submenu).maxHeight).toBe('none');
    fireEvent.click(toggle);
    expect(window.getComputedStyle(submenu).display).toBe('none');
  } finally { style.remove(); }
});
