import { useEffect, useRef, useState } from 'react';
import { Icon } from '@iconify/react';
import { useNavigate } from 'react-router-dom';
import { v4 as uuid } from 'uuid';
import MasterLayout from '../masterLayout/MasterLayout';
import ModulePageHeader from '../components/ModulePageHeader';
import { useAccessUser } from '../helper/AccessContext';
import { canAccessPath } from '../helper/moduleAccess';
import { isStrongPassword, passwordHelp } from '../helper/password';
import { api } from '../services/api';
import './BuyForCustomerPage.css';

const errorMessage = (error) => Object.values(error.errors ?? {}).flat()[0] || error.message;
const formatDuration = ({ value, unit }) => `${value} ${unit.charAt(0).toUpperCase()}${unit.slice(1)}`;

export default function BuyForCustomerPage() {
  const navigate = useNavigate();
  const canManageUsers = canAccessPath(useAccessUser(), '/users-list');
  const [users, setUsers] = useState(null);
  const [userError, setUserError] = useState('');
  const [userAttempt, setUserAttempt] = useState(0);
  const [customer, setCustomer] = useState(null);
  const [customerId, setCustomerId] = useState('');
  const [customerLoading, setCustomerLoading] = useState(false);
  const customerRequest = useRef(null);
  const creating = useRef(false);
  const [saving, setSaving] = useState(false);
  const [customerError, setCustomerError] = useState('');
  const [message, setMessage] = useState('');
  const [business, setBusiness] = useState('');
  const [phone, setPhone] = useState('');
  const [catalog, setCatalog] = useState(null);
  const [catalogError, setCatalogError] = useState('');
  const [catalogAttempt, setCatalogAttempt] = useState(0);
  const [category, setCategory] = useState('');
  const [packagePath, setPackagePath] = useState('');
  const [productPath, setProductPath] = useState('');
  const [term, setTerm] = useState(0);

  useEffect(() => () => customerRequest.current?.abort(), []);

  useEffect(() => {
    if (!canManageUsers) return;
    const controller = new AbortController();
    async function loadUsers() {
      try {
        const first = await api('/users?per_page=50', { signal: controller.signal });
        const results = [...first.data];
        for (let page = 2; page <= first.last_page; page += 1) {
          const next = await api(`/users?per_page=50&page=${page}`, { signal: controller.signal });
          results.push(...next.data);
        }
        if (!controller.signal.aborted) setUsers((current) => {
          const byId = new Map(results.map((user) => [user.id, user]));
          current?.forEach((user) => { if (!byId.has(user.id)) byId.set(user.id, user); });
          return [...byId.values()];
        });
      } catch (error) {
        if (!controller.signal.aborted) setUserError(errorMessage(error));
      }
    }
    loadUsers();
    return () => controller.abort();
  }, [canManageUsers, userAttempt]);

  useEffect(() => {
    const controller = new AbortController();
    api('/settings/marketplace/purchase-catalog', { signal: controller.signal }).then((result) => {
      if (!controller.signal.aborted) setCatalog(result);
    }).catch((error) => {
      if (!controller.signal.aborted) setCatalogError(errorMessage(error));
    });
    return () => controller.abort();
  }, [catalogAttempt]);

  const categoryType = catalog?.categories.find((entry) => String(entry.id) === category)?.type;
  const inCategory = (item) => !category || String(item.category_id) === category;
  const packages = (catalog?.packages ?? []).filter((item) => inCategory(item) && item.durations?.length);
  const products = (catalog?.products ?? []).filter(inCategory);
  const selectedPackage = packages.find((item) => item.page_slug === packagePath);
  const selectedProduct = products.find((item) => item.page_slug === productPath);
  const selectedItem = categoryType === 'package' ? selectedPackage : categoryType === 'product' ? selectedProduct : null;
  const canGoToCart = Boolean(customerId && customer && selectedItem && !saving);

  function applyCustomer(user) {
    setCustomer(user);
    setCustomerId(String(user.id));
    setBusiness(user.business_name ?? '');
    setPhone(user.phone ?? '');
  }

  async function selectCustomer(id) {
    customerRequest.current?.abort();
    setCustomerId(id);
    setCustomer(null);
    setBusiness('');
    setPhone('');
    setMessage('');
    setCustomerError('');
    setCustomerLoading(Boolean(id));
    if (!id) return;
    const controller = new AbortController();
    customerRequest.current = controller;
    try {
      const { user } = await api(`/users/${encodeURIComponent(id)}`, { signal: controller.signal });
      if (!controller.signal.aborted) applyCustomer(user);
    } catch (error) {
      if (!controller.signal.aborted) setCustomerError(errorMessage(error));
    } finally {
      if (!controller.signal.aborted) setCustomerLoading(false);
    }
  }

  async function createCustomer(event) {
    event.preventDefault();
    if (!canManageUsers || creating.current || customerLoading || customerId) return;
    const form = event.currentTarget;
    const values = new FormData(form);
    const email = String(values.get('email')).trim();
    const password = String(values.get('password') ?? '');
    setMessage('');
    setCustomerError('');
    if (!isStrongPassword(password)) {
      setCustomerError(passwordHelp);
      return;
    }
    creating.current = true;
    setSaving(true);
    try {
      const { user, email_sent: emailSent } = await api('/users/customer', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password, business_name: business.trim(), phone: phone.trim() }),
      });
      setUsers((current) => [...(current ?? []).filter(({ id }) => id !== user.id), user]);
      form.reset();
      applyCustomer({ ...user, business_name: business, phone });
      if (emailSent) {
        setMessage(`User ${user.name} created successfully. User ID: ${user.user_code}`);
      } else {
        setCustomerError('The user was created, but the welcome email could not be sent.');
      }
    } catch (error) {
      setCustomerError(errorMessage(error));
    } finally {
      creating.current = false;
      setSaving(false);
    }
  }

  function goToCart() {
    if (!canGoToCart) return;
    const entries = [{
      kind: categoryType === 'package' ? 'packages' : 'products',
      filename: selectedItem.page_slug,
      selected: categoryType === 'package' ? term : 0,
      addonIds: [],
    }];
    navigate('/cart', { state: { customerPurchase: {
      id: uuid(), customerId: customer.id, entries,
      billing: {
        name: customer.name, email: customer.email, phone: phone.trim(), business_name: business.trim(),
        address: customer.address, city: customer.city, state: customer.state,
        postal_code: customer.pincode, country: customer.country,
      },
    } } });
  }

  return <MasterLayout>
    <div className="buy-customer">
      <header className="buy-customer-header">
        <ModulePageHeader title="Buy For Customer" backTo="/" />
        <p>Create a customer purchase by selecting an existing customer or creating a new one.</p>
      </header>

      <section className="card buy-customer-card" aria-labelledby="customer-selection-title">
        <h2 id="customer-selection-title">Customer Selection</h2>
        <form onSubmit={createCustomer}>
          <fieldset disabled={!canManageUsers || saving || customerLoading}>
            <div className="buy-customer-account-grid">
              <div>
                <label htmlFor="buy-customer-user">Available Users</label>
                <select id="buy-customer-user" className="form-select" value={customerId} onChange={(event) => selectCustomer(event.target.value)}>
                  <option value="">{users || userError || !canManageUsers ? 'Select Existing User' : 'Loading users…'}</option>
                  {users?.map((user) => <option value={user.id} key={user.id}>{user.name} ({user.email})</option>)}
                </select>
                <p className="buy-customer-help">Select an existing customer from your dashboard.</p>
              </div>
              <div>
                <label htmlFor="buy-customer-email">Create User</label>
                <div className="buy-customer-create">
                  <input id="buy-customer-email" className="form-control" name="email" type="email" maxLength={254} autoComplete="off" required placeholder="Enter customer email address" />
                  <button className="btn btn-primary buy-customer-button" type="submit" disabled={Boolean(customerId)}>{saving ? 'Creating…' : 'Create User'}</button>
                </div>
                <p className="buy-customer-help">If the customer doesn’t exist, create an account using their email address and a password.</p>
              </div>
            </div>
            <div className="buy-customer-details-grid">
              <div><label htmlFor="buy-customer-business">Business Name</label>
                <input id="buy-customer-business" className="form-control" value={business} onChange={(event) => setBusiness(event.target.value)} maxLength={150} placeholder="Enter Business Name" /></div>
              <div><label htmlFor="buy-customer-phone">Phone</label>
                <input id="buy-customer-phone" className="form-control" type="tel" value={phone} onChange={(event) => setPhone(event.target.value)} maxLength={30} placeholder="Enter Phone Number" /></div>
              {!customerId && <div><label htmlFor="buy-customer-password">Password</label>
                <input id="buy-customer-password" className="form-control" name="password" type="password" autoComplete="new-password" minLength={12} maxLength={128} required placeholder="Enter Password" /></div>}
            </div>
          </fieldset>
        </form>
        {!canManageUsers && <p className="buy-customer-help" role="status">Selecting or creating a customer requires Users access.</p>}
        {userError && <p className="alert alert-danger" role="alert">{userError}{' '}
          <button className="btn btn-sm btn-outline-danger" type="button" onClick={() => { setUserError(''); setUserAttempt((value) => value + 1); }}>Try again</button></p>}
        {customerLoading && <p className="buy-customer-help" role="status">Loading customer details…</p>}
        {customerError && <p className="alert alert-danger" role="alert">{customerError}{customerId && !customer && <>
          {' '}<button className="btn btn-sm btn-outline-danger" type="button" onClick={() => selectCustomer(customerId)}>Try again</button>
        </>}</p>}
        {message && <div className="alert alert-success" role="status">{message}</div>}
      </section>

      <section className="card buy-customer-card" aria-labelledby="product-selection-title">
        <h2 id="product-selection-title">Product Selection</h2>
        <div className="buy-customer-product-grid">
          <div><label htmlFor="buy-customer-category">All Categories</label>
            <select id="buy-customer-category" className="form-select" value={category} disabled={!catalog?.categories.length} onChange={(event) => {
              setCategory(event.target.value); setPackagePath(''); setProductPath(''); setTerm(0);
            }}>
              <option value="">{catalogError ? 'Catalog unavailable' : !catalog ? 'Loading categories…' : 'Select Category'}</option>
              {catalog?.categories.map((entry) => <option key={entry.id} value={entry.id}>{entry.name}</option>)}
            </select>
          </div>
          {categoryType !== 'product' && <div><label htmlFor="buy-customer-package">All Packages</label>
            <select id="buy-customer-package" className="form-select" value={packagePath ? `${packagePath}:${term}` : ''} disabled={!packages.length} onChange={(event) => {
              const [slug, durationIndex = '0'] = event.target.value.split(':');
              setPackagePath(slug);
              setTerm(Number(durationIndex));
            }}>
              <option value="">Select Package</option>
              {packages.flatMap((entry) => entry.durations.map((duration, index) => {
                const optionValue = `${entry.page_slug}:${index}`;
                return <option key={optionValue} value={optionValue}>{entry.name} ({formatDuration(duration)})</option>;
              }))}
            </select>
          </div>}
          {categoryType !== 'package' && <div><label htmlFor="buy-customer-product">All Products</label>
            <select id="buy-customer-product" className="form-select" value={productPath} disabled={!products.length} onChange={(event) => setProductPath(event.target.value)}>
              <option value="">Select Product</option>
              {products.map((entry) => <option key={entry.page_slug} value={entry.page_slug}>{entry.name}</option>)}
            </select>
          </div>}
        </div>
        {catalogError && <p className="alert alert-danger" role="alert">{catalogError}{' '}
          <button className="btn btn-sm btn-outline-danger" type="button" onClick={() => { setCatalogError(''); setCatalogAttempt((value) => value + 1); }}>Try again</button></p>}
      </section>

      <section className="card buy-customer-card buy-customer-continue" aria-labelledby="customer-cart-title">
        <div>
          <h2 id="customer-cart-title">Continue to Cart</h2>
          <p className="buy-customer-help">Proceed to the shopping cart to review and complete the purchase.</p>
        </div>
        <button className="btn btn-primary buy-customer-button" type="button" disabled={!canGoToCart} onClick={goToCart}>
          Go to Cart <Icon icon="solar:arrow-right-linear" aria-hidden="true" />
        </button>
      </section>
    </div>
  </MasterLayout>;
}
