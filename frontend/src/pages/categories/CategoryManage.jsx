import { useState } from 'react';
import { Link } from 'react-router-dom';
import ModulePageHeader from '../../components/ModulePageHeader';
import { ModuleTablePagination } from '../../components/ModuleTable';

const pageSize = 10;
const expiryDate = new Intl.DateTimeFormat('en-GB', {
  day: '2-digit', month: '2-digit', year: 'numeric', timeZone: 'Asia/Kolkata',
});

// eslint-disable-next-line react/prop-types
export default function CategoryManage({ name, backTo, purchases = [], companyName }) {
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const query = search.trim().toLowerCase();
  // eslint-disable-next-line react/prop-types
  const matches = companyName?.toLowerCase().includes(query) ? purchases
    : purchases.filter((purchase) => purchase.name.toLowerCase().includes(query));
  const pages = Math.max(1, Math.ceil(matches.length / pageSize));
  const currentPage = Math.min(page, pages);
  const start = (currentPage - 1) * pageSize;
  const end = Math.min(start + pageSize, matches.length);

  return (
    <section className="category-manage">
      <ModulePageHeader title={name} backTo={backTo} hideBreadcrumb />
      <div className="category-manage-toolbar">
        <label className="category-manage-search">
          <span aria-hidden="true">🔍</span>
          <input
            type="search"
            aria-label={`Search ${name}`}
            placeholder={`Search ${name}...`}
            value={search}
            onChange={(event) => {
              setSearch(event.target.value);
              setPage(1);
            }}
          />
        </label>
      </div>
      {matches.length ? (
        <ul className="category-manage-purchases">
          {matches.slice(start, end).map((purchase) => (
            <li className="category-manage-purchase" key={purchase.id}>
              <div className="category-manage-purchase-plan">
                <h2>{purchase.name}</h2>
                {purchase.expires_at && <p>Expires: <time dateTime={purchase.expires_at}>{expiryDate.format(new Date(purchase.expires_at)).replaceAll('/', '-')}</time></p>}
              </div>
              <div className="category-manage-purchase-actions">
                {companyName && <p>{companyName}</p>}
                <Link className="btn category-manage-purchase-link"
                  to={`/subscriptions/order-summary?id=${purchase.id}`} aria-label={`Manage ${purchase.name}`}>Manage</Link>
              </div>
            </li>
          ))}
        </ul>
      ) : (
        <p className="category-manage-empty" role="status">No {name} found.</p>
      )}
      <ModuleTablePagination page={currentPage} pages={pages} loading={false}
        from={matches.length ? start + 1 : 0} to={end} total={matches.length}
        onPageChange={setPage} label="Purchase pages" />
    </section>
  );
}
