import { useEffect, useRef, useState } from 'react';
import { Modal } from 'react-bootstrap';
import { Icon } from '@iconify/react';
import MasterLayout from '../masterLayout/MasterLayout';
import ModulePageHeader from '../components/ModulePageHeader';
import ModuleTable, { ModuleTableToolbar, ModuleTablePagination } from '../components/ModuleTable';
import ModuleTableCell from '../components/ModuleTableCell';
import { api } from '../services/api';
import './PromotionPage.css';

const columns = [
  { label: 'Promotion Name', width: 220 }, { label: 'Coupon Code', width: 170 },
  { label: 'Discount', width: 130 }, { label: 'Period', width: 230 },
  { label: 'Applied to', width: 220 }, { label: 'Status', width: 110, align: 'center' },
  { label: 'Action', width: 100, align: 'center' },
];
const catalogTargets = { Packages: 'packages', Products: 'products' };
const targets = ['Packages', 'Products', 'Add-on Services'];
export default function PromotionPage() {
  const [items, setItems] = useState([]);
  const [listError, setListError] = useState('');
  const [loading, setLoading] = useState(true);
  const [listRefresh, setListRefresh] = useState(0);
  const [saving, setSaving] = useState(false);
  const savePending = useRef(false);
  const [editor, setEditor] = useState(null);
  const [catalogs, setCatalogs] = useState({});
  const [catalogRefresh, setCatalogRefresh] = useState(0);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [limit, setLimit] = useState(10);
  const [page, setPage] = useState(1);
  const filtered = items.filter((item) => `${item.name} ${item.code} ${appliedLabels(item)}`.toLowerCase().includes(search.toLowerCase()));
  const pages = Math.max(1, Math.ceil(filtered.length / limit));
  const currentPage = Math.min(page, pages);
  const visible = filtered.slice((currentPage - 1) * limit, currentPage * limit);
  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setListError('');
    api('/promotions', { signal: controller.signal })
      .then(({ data }) => { if (!controller.signal.aborted) setItems(data); })
      .catch((err) => { if (!controller.signal.aborted) setListError(err.message); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [listRefresh]);
  const packagesSelected = editor?.applies?.includes('Packages') ?? false;
  const productsSelected = editor?.applies?.includes('Products') ?? false;
  useEffect(() => {
    if (!packagesSelected && !productsSelected) return;
    const controller = new AbortController();
    Object.entries(catalogTargets).forEach(([target, resource]) => {
      if (!(target === 'Packages' ? packagesSelected : productsSelected)) return;
      setCatalogs((previous) => ({ ...previous, [resource]: { loading: true, items: [] } }));
      async function load() {
        try {
          const entries = [];
          let page = 1;
          let lastPage = 1;
          do {
            const result = await api(`/promotions/options/${resource}?page=${page}`, { signal: controller.signal });
            entries.push(...result.data);
            lastPage = result.last_page;
            page += 1;
          } while (page <= lastPage && !controller.signal.aborted);
          if (!controller.signal.aborted) setCatalogs((previous) => ({ ...previous, [resource]: { items: entries, loading: false } }));
        } catch (err) {
          if (!controller.signal.aborted) setCatalogs((previous) => ({ ...previous, [resource]: { items: [], loading: false, error: err.message } }));
        }
      }
      load();
    });
    return () => controller.abort();
  }, [packagesSelected, productsSelected, catalogRefresh]);
  function open(item = {}) { setError(''); setEditor({ ...item, type: item.type || 'Percentage', applies: item.applies || [], packageIds: item.packageIds || [], productIds: item.productIds || [] }); }
  function toggleTarget(target, checked) {
    setEditor((previous) => ({ ...previous, applies: checked ? [...previous.applies, target] : previous.applies.filter((value) => value !== target),
      ...(target === 'Packages' && !checked ? { packageIds: [] } : {}), ...(target === 'Products' && !checked ? { productIds: [] } : {}) }));
  }
  function toggleItem(key, id, checked) {
    setEditor((previous) => ({ ...previous, [key]: checked ? [...previous[key], id] : previous[key].filter((value) => value !== id) }));
  }
  function appliedLabels(item) {
    return item.applies.map((target) => catalogTargets[target] ? `${target}: ${(item[target === 'Packages' ? 'selectedPackages' : 'selectedProducts'] || []).map((entry) => entry.name).join(', ')}` : target).join('; ');
  }
  async function save(event) {
    event.preventDefault();
    if (savePending.current) return;
    const form = new FormData(event.currentTarget);
    const record = { name: form.get('name').trim(), code: form.get('code').trim(), description: form.get('description').trim(), discount: Number(form.get('discount')), type: form.get('type'), start: form.get('start'), end: form.get('end'), applies: form.getAll('applies'), active: form.has('active') };
    if (!record.name || !record.code) return setError('Enter a promotion name and coupon code.');
    if (items.some((item) => item.id !== editor.id && item.code.toLowerCase() === record.code.toLowerCase())) return setError('This coupon code is already in use.');
    if (!record.start || !record.end || record.end <= record.start) return setError('End date must be after the start date.');
    if (!Number.isFinite(record.discount) || record.discount <= 0 || (record.type === 'Percentage' && record.discount > 100)) return setError('Enter a positive discount, up to 100 for percentage discounts.');
    if (!record.applies.length) return setError('Select at least one option under Applies To.');
    for (const [target, resource] of Object.entries(catalogTargets)) {
      const key = target === 'Packages' ? 'packageIds' : 'productIds';
      record[key] = record.applies.includes(target) ? editor[key] : [];
      if (record.applies.includes(target) && (catalogs[resource]?.loading || catalogs[resource]?.error || !catalogs[resource])) return setError(`Wait for ${resource} to load successfully before saving.`);
      const selected = (catalogs[resource]?.items || []).filter((item) => record[key].includes(String(item.id)));
      if (record.applies.includes(target) && (!selected.length || selected.length !== record[key].length)) return setError(`Select at least one available item under ${target}.`);
    }
    savePending.current = true;
    setSaving(true);
    setError('');
    try {
      const { promotion } = await api(editor.id ? `/promotions/${editor.id}` : '/promotions', {
        method: editor.id ? 'PUT' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(record),
      });
      setItems((previous) => editor.id
        ? previous.map((item) => item.id === promotion.id ? promotion : item)
        : [promotion, ...previous]);
      setEditor(null);
    } catch (err) {
      setError(Object.values(err.errors ?? {}).flat()[0] || err.message);
    } finally {
      savePending.current = false;
      setSaving(false);
    }
  }
  return <MasterLayout>
    <ModulePageHeader title="Promotion" />
    {listError && <div className="alert alert-danger" role="alert">{listError} <button type="button" onClick={() => setListRefresh((value) => value + 1)}>Try again</button></div>}
    <div className="d-flex justify-content-end mb-24"><button className="btn btn-primary d-flex align-items-center gap-2" disabled={loading || Boolean(listError)} onClick={() => open()}><Icon icon="ic:round-plus" />Add New Promo</button></div>
    <div className="card">
      <ModuleTableToolbar id="promotion-limit" limit={limit} onLimitChange={(value) => { setLimit(value); setPage(1); }} search={search} searchLabel="Search promotions" onSearchChange={(value) => { setSearch(value); setPage(1); }} />
      <div className="card-body"><ModuleTable columns={columns}>
        {visible.length ? visible.map((item) => <tr key={item.id}>
          <td><ModuleTableCell id={`promotion-name-${item.id}`}>{item.name}</ModuleTableCell></td><td><ModuleTableCell id={`promotion-code-${item.id}`}>{item.code}</ModuleTableCell></td>
          <td>{item.discount}{item.type === 'Percentage' ? '%' : ' (Fixed)'}</td><td>{item.start} – {item.end}</td>
          <td><ModuleTableCell id={`promotion-applies-${item.id}`}>{appliedLabels(item)}</ModuleTableCell></td><td className="text-center"><span className={`badge ${item.active ? 'bg-success-focus text-success-main' : 'bg-neutral-200 text-secondary-light'}`}>{item.active ? 'Active' : 'Inactive'}</span></td>
          <td className="text-center"><button type="button" className="module-table-action bg-success-focus text-success-600 w-40-px h-40-px rounded-circle" aria-haspopup="dialog" aria-label={`Edit ${item.name}`} onClick={() => open(item)}><Icon icon="lucide:edit" /></button></td>
        </tr>) : <tr><td colSpan={7} className="text-center py-24">{loading ? 'Loading promotions…' : listError ? 'Promotions unavailable.' : 'No promotions found.'}</td></tr>}
      </ModuleTable><ModuleTablePagination page={currentPage} pages={pages} from={filtered.length ? (currentPage - 1) * limit + 1 : 0} to={Math.min(currentPage * limit, filtered.length)} total={filtered.length} onPageChange={setPage} label="Promotion pages" /></div>
    </div>
    <Modal show={editor !== null} onHide={() => { if (!savePending.current) setEditor(null); }} dialogClassName="promotion-editor-dialog" aria-labelledby="promotion-title">
      <Modal.Header closeButton={!saving}><Modal.Title id="promotion-title">{editor?.id ? 'Edit Promotion' : 'Add New Promotion'}</Modal.Title></Modal.Header>
      {editor && <form onSubmit={save}><Modal.Body>
        {error && <div className="alert alert-danger" role="alert">{error}</div>}
        <fieldset disabled={saving}>
        {[['name', 'Promotion Name'], ['code', 'Coupon Code'], ['description', 'Description'], ['type', 'Type'], ['discount', 'Discount'], ['start', 'Start Date'], ['end', 'End Date']].map(([key, label]) => <div className="promotion-field" key={key}>
          <label className="form-label" htmlFor={`promotion-${key}`}>{label}</label>
          {key === 'description' ? <textarea className="form-control" id={`promotion-${key}`} name={key} defaultValue={editor[key] || ''} maxLength={2000} /> : key === 'type' ? <select className="form-select" id={`promotion-${key}`} name={key} value={editor.type} onChange={(event) => setEditor({ ...editor, type: event.target.value })}><option>Percentage</option><option>Fixed Amount</option></select> : <input className="form-control" id={`promotion-${key}`} name={key} type={['start', 'end'].includes(key) ? 'date' : key === 'discount' ? 'number' : 'text'} defaultValue={editor[key] ?? ''} required maxLength={key === 'discount' ? undefined : 150} max={key === 'discount' && editor.type === 'Percentage' ? 100 : undefined} min={key === 'discount' ? '0.01' : undefined} step={key === 'discount' ? '0.01' : undefined} />}
        </div>)}
        <fieldset className="promotion-field"><legend className="form-label">Applies To</legend><div className="promotion-targets">{targets.map((target) => <label key={target}><input type="checkbox" name="applies" value={target} checked={editor.applies.includes(target)} onChange={(event) => toggleTarget(target, event.target.checked)} />{target}</label>)}</div></fieldset>
        {Object.entries(catalogTargets).filter(([target]) => editor.applies.includes(target)).map(([target, resource]) => {
          const catalog = catalogs[resource];
          const key = target === 'Packages' ? 'packageIds' : 'productIds';
          return <fieldset className="promotion-field" key={resource}><legend className="form-label">Select {target}</legend>
            {catalog?.loading || !catalog ? <p role="status">Loading {resource}…</p> : catalog.error ? <div role="alert">{catalog.error} <button type="button" className="btn btn-sm btn-secondary" onClick={() => setCatalogRefresh((value) => value + 1)}>Try again</button></div> : catalog.items.length ? <div className="promotion-catalog">{catalog.items.map((item) => <label key={item.id}><input type="checkbox" checked={editor[key].includes(String(item.id))} onChange={(event) => toggleItem(key, String(item.id), event.target.checked)} />{item.name}</label>)}</div> : <p>No {resource} available.</p>}
          </fieldset>;
        })}
        <p className="text-sm">Select the packages or products that this code can discount. Add-on Services includes selected package add-ons. Customers enter the code in the cart; only eligible items are discounted. Fixed amounts apply once across eligible items. Valid dates include the end date (India time).</p>
        <label className="promotion-active"><input type="checkbox" name="active" defaultChecked={editor.active ?? true} />Active</label>
        </fieldset>
      </Modal.Body><Modal.Footer><button type="button" className="btn btn-secondary" disabled={saving} onClick={() => setEditor(null)}>Close</button><button type="submit" className="btn btn-primary" disabled={saving}>{saving ? 'Saving…' : 'Save Promotion'}</button></Modal.Footer></form>}
    </Modal>
  </MasterLayout>;
}
