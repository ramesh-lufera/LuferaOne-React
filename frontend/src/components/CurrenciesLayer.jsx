import { useEffect, useState } from 'react';
import { Icon } from '@iconify/react/dist/iconify.js';
import { Modal } from 'react-bootstrap';
import { api } from '../services/api';
import ModuleTable, { ModuleTablePagination, ModuleTableToolbar } from './ModuleTable';
import ModuleTableCell from './ModuleTableCell';
import './CurrenciesLayer.css';

const columns = [
  { label: 'Currency', width: 195 },
  { label: 'Code', width: 84 },
  { label: 'Symbol', width: 76, align: 'center' },
  { label: 'Type', width: 146 },
  { label: 'Status', width: 126, align: 'center' },
  { label: 'Actions', width: 112, align: 'center' },
];

export default function CurrenciesLayer() {
  const [currencies, setCurrencies] = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [loadFailed, setLoadFailed] = useState(false);
  const [search, setSearch] = useState('');
  const [limit, setLimit] = useState(10);
  const [page, setPage] = useState(1);
  const [dialog, setDialog] = useState(null);
  const [activation, setActivation] = useState(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  useEffect(() => {
    const controller = new AbortController();
    api('/currencies', { signal: controller.signal, cache: 'no-store' })
      .then(({ data }) => setCurrencies(data))
      .catch((failure) => {
        if (controller.signal.aborted) return;
        setLoadFailed(true);
        setError(failure.message);
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, []);

  const query = search.trim().toLowerCase();
  const filtered = currencies.filter(({ name, code, symbol, type }) =>
    [name, code, symbol, type].some((field) => field.toLowerCase().includes(query)),
  );
  const pages = Math.max(1, Math.ceil(filtered.length / limit));
  const currentPage = Math.min(page, pages);
  const offset = (currentPage - 1) * limit;
  const defaultCurrency = currencies.find((currency) => currency.isDefault);
  const selected = dialog?.currency;
  const editing = dialog?.mode === 'edit';
  const deleting = dialog?.mode === 'delete';

  function openDialog(mode, currency) {
    setError('');
    setNotice('');
    setDialog({ mode, currency });
  }

  function closeDialog() {
    setError('');
    setDialog(null);
    setActivation(null);
  }

  async function persist(method, id, fields, message, confirmed = false) {
    if (saving) return;
    if (!confirmed && fields?.active && currencies.some((currency) => currency.active && currency.id !== id)) {
      const code = fields.code || currencies.find((currency) => currency.id === id)?.code;
      setError('');
      setActivation({ method, id, fields, message, code });
      return;
    }
    setSaving(true);
    setError('');
    setNotice('');
    try {
      const { data } = await api(id ? `/currencies/${id}` : '/currencies', {
        method,
        ...(fields && {
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(fields),
        }),
      });
      setCurrencies(data);
      setPage(method === 'POST' ? Math.ceil(data.length / limit) : currentPage);
      if (method === 'POST') setSearch('');
      setNotice(message);
      setDialog(null);
      setActivation(null);
    } catch (failure) {
      setError(failure.message);
    } finally {
      setSaving(false);
    }
  }

  function saveCurrency(event) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const name = form.get('name').trim();
    const code = form.get('code').trim().toUpperCase();
    const symbol = form.get('symbol').trim();

    if (!name || !symbol || !/^[A-Z0-9]{2,10}$/.test(code)) {
      setError('Enter a name, a symbol, and a code with 2 to 10 letters or digits.');
      return;
    }
    if (currencies.some((currency) => currency.code === code && currency.code !== selected?.code)) {
      setError(`Currency code ${code} is already in use.`);
      return;
    }

    const currency = {
      name, code, symbol,
      type: form.get('type'),
      active: form.has('active'),
    };
    persist(editing ? 'PATCH' : 'POST', selected?.id, currency, `Currency ${code} ${editing ? 'updated' : 'saved'} successfully.`);
  }

  return (
    <>
      {notice && <div className="alert alert-success" role="status">{notice}</div>}
      <div className="currency-overview">
        {[
          ['Default currency', defaultCurrency?.code, 'lucide:badge-dollar-sign', defaultCurrency?.name],
          ['Active currencies', currencies.filter((currency) => currency.active).length, 'lucide:circle-check'],
          ['Total currencies', currencies.length, 'lucide:coins'],
        ].map(([label, value, icon, detail]) => (
          <div className="card radius-12 currency-stat" key={label}>
            <span className="currency-stat-icon text-xl"><Icon icon={icon} aria-hidden="true" /></span>
            <div className="currency-stat-content">
              <div className="text-secondary-light text-sm">{label}</div>
              <div className="d-flex flex-wrap align-items-baseline column-gap-2">
                <span className="text-primary-light text-xl fw-semibold">{value}</span>
                {detail && <span className="text-secondary-light text-sm">{detail}</span>}
              </div>
            </div>
          </div>
        ))}
      </div>

      <section className="card radius-12 currency-directory" aria-labelledby="currency-directory-title">
        <div className="currency-directory-heading">
          <h2 className="text-xl fw-semibold mb-1" id="currency-directory-title">Currency directory</h2>
          <p className="text-secondary-light text-sm mb-0">Manage currency codes, symbols, and availability.</p>
        </div>
        <ModuleTableToolbar
          id="currency-page-size"
          limit={limit}
          onLimitChange={(value) => { setLimit(value); setPage(1); }}
          search={search}
          searchLabel="Search currencies"
          onSearchChange={(value) => { setSearch(value); setPage(1); }}
          actions={
            <button type="button" className="btn btn-primary radius-8 d-inline-flex align-items-center gap-2" disabled={loading || saving || loadFailed} onClick={() => openDialog('add')}>
              <Icon icon="lucide:plus" aria-hidden="true" /> Add Currency
            </button>
          }
        />
        <div className="card-body currency-directory-body">
          {error && !dialog && !activation && <p className="alert alert-danger" role="alert">{error}</p>}
          <div className="currency-table-region" role="region" aria-label="Currencies table" tabIndex={0}>
            <ModuleTable columns={columns}>
              {filtered.length === 0 && (
                <tr><td colSpan={columns.length} className="text-center py-24">
                  {loading ? 'Loading currencies…' : loadFailed ? 'Currencies are unavailable.' : 'No currencies match your search.'}
                </td></tr>
              )}
              {filtered.slice(offset, offset + limit).map((currency) => (
                <tr key={currency.id}>
                  <td>
                    <div className="d-flex align-items-center gap-2">
                      <div className="currency-name fw-semibold"><ModuleTableCell id={`currency-name-${currency.code}`}>{currency.name}</ModuleTableCell></div>
                      {currency.isDefault && <span className="currency-default text-sm fw-medium">Default</span>}
                    </div>
                  </td>
                  <td className="fw-semibold">{currency.code}</td>
                  <td className="text-center">{currency.symbol}</td>
                  <td>{currency.type}</td>
                  <td className="text-center">
                    <span className="currency-status">
                      <span className="form-switch switch-primary">
                        <input
                          className="form-check-input"
                          type="checkbox"
                          role="switch"
                          aria-label={`${currency.code} active`}
                          checked={currency.active}
                          disabled={currency.isDefault || saving}
                          onChange={() => persist(
                            'PATCH',
                            currency.id,
                            { active: !currency.active },
                            `${currency.code} ${currency.active ? 'deactivated' : 'activated'}.`,
                          )}
                        />
                      </span>
                      <span className="text-sm">{currency.active ? 'Active' : 'Inactive'}</span>
                    </span>
                  </td>
                  <td className="text-center">
                    <div className="d-flex justify-content-center gap-2">
                      <button type="button" className="module-table-action bg-success-focus text-success-600 w-40-px h-40-px rounded-circle" aria-label={`Edit ${currency.code}`} disabled={currency.isDefault || saving} onClick={() => openDialog('edit', currency)}>
                        <Icon icon="lucide:pencil" aria-hidden="true" />
                      </button>
                      <button type="button" className="module-table-action bg-danger-focus text-danger-600 w-40-px h-40-px rounded-circle" aria-label={`Delete ${currency.code}`} disabled={currency.isDefault || saving} onClick={() => openDialog('delete', currency)}>
                        <Icon icon="lucide:trash-2" aria-hidden="true" />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </ModuleTable>
          </div>
          <ModuleTablePagination
            page={currentPage}
            pages={pages}
            from={filtered.length ? offset + 1 : 0}
            to={Math.min(offset + limit, filtered.length)}
            total={filtered.length}
            onPageChange={setPage}
            label="Currency pages"
          />
        </div>
      </section>

      <Modal show={Boolean(dialog || activation)} onHide={() => {
        if (saving) return;
        if (activation) { setActivation(null); setError(''); }
        else closeDialog();
      }} centered scrollable aria-labelledby={activation ? 'currency-activation-title' : 'currency-dialog-title'}>
        {activation && <>
          <Modal.Header closeButton={!saving}>
            <Modal.Title as="h2" id="currency-activation-title" className="fs-5">Activate currency</Modal.Title>
          </Modal.Header>
          <Modal.Body>
            {error && <p className="alert alert-danger" role="alert">{error}</p>}
            <p>Activate <strong>{activation.code}</strong> as the only active currency?</p>
            <div className="alert alert-warning mb-0 d-flex align-items-center gap-2" role="alert">
              <Icon icon="lucide:triangle-alert" className="flex-shrink-0" aria-hidden="true" />
              <span>All other currencies will be deactivated.</span>
            </div>
          </Modal.Body>
          <Modal.Footer>
            <button type="button" className="btn btn-outline-secondary" disabled={saving} onClick={() => { setActivation(null); setError(''); }}>Cancel</button>
            <button type="button" className="btn btn-primary" disabled={saving} onClick={() => persist(activation.method, activation.id, activation.fields, activation.message, true)}>{saving ? 'Activating…' : 'Activate currency'}</button>
          </Modal.Footer>
        </>}

        {dialog && (
          <form onSubmit={deleting ? (event) => {
            event.preventDefault();
            persist('DELETE', selected.id, null, `${selected.code} deleted.`);
          } : saveCurrency} className="currency-dialog-form" style={activation ? { display: 'none' } : undefined}>
            <Modal.Header closeButton={!saving}>
              <Modal.Title as="h2" id="currency-dialog-title" className="fs-5">
                {deleting ? 'Delete currency' : editing ? 'Edit currency' : 'Add currency'}
              </Modal.Title>
            </Modal.Header>
            <Modal.Body>
              {error && <p className="alert alert-danger" role="alert">{error}</p>}
              {deleting ? (
                <p className="mb-0">Remove {selected.name} ({selected.code}) from the currency directory?</p>
              ) : (
                <div className="row g-3">
                  <div className="col-12">
                    <label className="form-label" htmlFor="currency-name">Currency name</label>
                    <input className="form-control" id="currency-name" name="name" defaultValue={selected?.name} maxLength={80} required />
                  </div>
                  <div className="col-12 col-sm-6">
                    <label className="form-label" htmlFor="currency-code">Code</label>
                    <input className="form-control" id="currency-code" name="code" defaultValue={selected?.code} maxLength={10} required readOnly={selected?.isDefault} />
                  </div>
                  <div className="col-12 col-sm-6">
                    <label className="form-label" htmlFor="currency-symbol">Symbol</label>
                    <input className="form-control" id="currency-symbol" name="symbol" defaultValue={selected?.symbol} maxLength={8} required />
                  </div>
                  <div className="col-12 col-sm-6">
                    <label className="form-label" htmlFor="currency-type">Currency type</label>
                    <select className="form-select" id="currency-type" name="type" defaultValue={selected?.type ?? 'Fiat'}>
                      <option>Fiat</option>
                      <option>Cryptocurrency</option>
                    </select>
                  </div>
                  <div className="col-12">
                    <div className="currency-dialog-active d-flex align-items-center gap-2">
                      <input className="form-check-input" id="currency-active" type="checkbox" name="active" defaultChecked={selected?.active ?? false} />
                      <label className="form-check-label" htmlFor="currency-active">Active</label>
                    </div>
                  </div>
                </div>
              )}
            </Modal.Body>
            <Modal.Footer>
              <button type="button" className="btn btn-outline-secondary" disabled={saving} onClick={closeDialog}>Cancel</button>
              <button type="submit" className={deleting ? 'btn btn-danger' : 'btn btn-primary'} disabled={saving}>
                {deleting ? 'Delete currency' : 'Save currency'}
              </button>
            </Modal.Footer>
          </form>
        )}
      </Modal>
    </>
  );
}
