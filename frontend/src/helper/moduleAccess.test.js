/* global test, expect */
import { canAccessPath, moduleForPath } from './moduleAccess';

test('module access handles direct URLs and route matching variants', () => {
  const user = { modules: ['dashboard'] };
  expect(canAccessPath(user, '/')).toBe(true);
  for (const path of ['/company', '/company/', '/COMPANY', '/%63ompany']) {
    expect(moduleForPath(path)).toBe('company');
    expect(canAccessPath(user, path)).toBe(false);
    expect(canAccessPath({ modules: ['company'] }, path)).toBe(true);
  }
  expect(canAccessPath({ modules: ['*'] }, '/roles-permissions')).toBe(true);
  expect(canAccessPath({ modules: [] }, '/company')).toBe(false);
  expect(canAccessPath(null, '/company')).toBe(false);
  expect(canAccessPath(user, '/unregistered-module')).toBe(false);
  expect(canAccessPath(user, '/%invalid')).toBe(false);
  expect(moduleForPath('/role-access')).toBe('roles');
  expect(moduleForPath('/assign-role')).toBe('roles');
});

test('self profile is available to every authenticated user', () => {
  expect(canAccessPath({ modules: [] }, '/view-profile')).toBe(true);
  expect(canAccessPath(null, '/view-profile')).toBe(false);
});

test('cart is available to authenticated shoppers and rejects guests', () => {
  expect(canAccessPath({ modules: [] }, '/cart')).toBe(true);
  expect(canAccessPath({ modules: ['products'] }, '/cart')).toBe(true);
  expect(canAccessPath(null, '/cart')).toBe(false);
});

test('subscriptions are available to authenticated customers without catalog management permissions', () => {
  expect(moduleForPath('/subscriptions')).toBe('subscriptions');
  expect(canAccessPath({ modules: [] }, '/subscriptions')).toBe(true);
  expect(canAccessPath(null, '/subscriptions')).toBe(false);
});


test('invoice preview is reachable by authenticated owners with access verified by the invoice API', () => {
  expect(canAccessPath({ modules: [] }, '/invoice-preview')).toBe(true);
  expect(canAccessPath(null, '/invoice-preview')).toBe(false);
  expect(canAccessPath({ modules: [] }, '/invoice-edit')).toBe(false);
});


test('order summary is available to authenticated users with record access checked by the API', () => {
  expect(canAccessPath({ modules: [] }, '/subscriptions/order-summary')).toBe(true);
  expect(canAccessPath(null, '/subscriptions/order-summary')).toBe(false);
});


test('payment pages allow authenticated users and reject guests', () => {
  for (const path of ['/payment-history', '/payment-details']) {
    expect(canAccessPath({ modules: [] }, path)).toBe(true);
    expect(canAccessPath(null, path)).toBe(false);
  }
});


test('category subscription details follow category permissions and reject unknown nested paths', () => {
  for (const path of ['/categories/lufera/subscriptions/7', '/categories/Lufera/subscriptions/7/']) {
    expect(moduleForPath(path)).toBe('categories');
    expect(canAccessPath({ modules: ['*'] }, path)).toBe(true);
    expect(canAccessPath({ modules: ['categories'] }, path)).toBe(true);
    expect(canAccessPath({ modules: ['category:2'] }, path)).toBe(true);
    expect(canAccessPath({ modules: [] }, path)).toBe(false);
    expect(canAccessPath(null, path)).toBe(false);
  }
  for (const path of ['/categories/lufera/subscriptions/invalid', '/categories/lufera/subscriptions/0', '/categories/lufera/subscriptions/7/edit']) {
    expect(canAccessPath({ modules: ['*'] }, path)).toBe(false);
  }
});
