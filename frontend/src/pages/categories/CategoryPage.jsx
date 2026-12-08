import { useCallback, useEffect, useState } from 'react';
import { Modal } from 'react-bootstrap';
import { Link, Navigate, useLocation, useParams } from 'react-router-dom';
import { apiUrl } from '../../helper/auth';
import usePageTabTitle from '../../helper/usePageTabTitle';
import MasterLayout from '../../masterLayout/MasterLayout';
import { api } from '../../services/api';
import CategoryApiDetailsDialog from './CategoryApiDetailsDialog';
import CategoryManage from './CategoryManage';
import CategoryPackagePricing from './CategoryPackagePricing';
import CategoryProductPricing from './CategoryProductPricing';
import ExternalPricingGate from './external/ExternalPricingGate';
import './CategoryPage.css';

export default function CategoryPage() {
  return <MasterLayout><CategoryDetails /></MasterLayout>;
}

// eslint-disable-next-line react/prop-types
export function CategoryDetails({ external = false, children }) {
  const { filename } = useParams();
  const { pathname, search } = useLocation();
  const managing = !external && new URLSearchParams(search).has('manage');
  const [result, setResult] = useState(null);
  const [attempt, setAttempt] = useState(0);
  const refreshPricing = useCallback(() => setAttempt((value) => value + 1), []);
  const [showApi, setShowApi] = useState(false);
  const categoryName = result?.filename === filename && result.attempt === attempt ? result.category?.name : null;
  usePageTabTitle(categoryName);

  useEffect(() => {
    const controller = new AbortController();
    const categoryPath = `/categories/${encodeURIComponent(filename)}`;
    const include = managing ? 'purchased_packages,purchased_products' : 'packages,products';
    const path = external ? `/external${categoryPath}?include=${include}&view=page` : `${categoryPath}?include=${include}`;
    api(path, { signal: controller.signal })
      .then(({ category }) => {
        if (!controller.signal.aborted) setResult({ filename, attempt, managing, category });
      })
      .catch((error) => {
        if (!controller.signal.aborted) setResult({ filename, attempt, managing, error });
      });
    return () => controller.abort();
  }, [external, filename, attempt, managing]);

  if (result?.filename !== filename || result.attempt !== attempt || result.managing !== managing) {
    return <div className="category-detail"><p role="status">Loading category…</p></div>;
  }
  if (result.error?.status === 404) {
    return external ? <p className="py-16" role="status">Category not found.</p> : <Navigate to="/404" replace />;
  }
  if (result.error) {
    return (
      <div className="category-detail">
        <div className="alert alert-danger" role="alert">
          {result.error.message}{' '}
          <button type="button" className="btn btn-sm btn-outline-danger" onClick={() => setAttempt((value) => value + 1)}>
            Try again
          </button>
        </div>
      </div>
    );
  }

  const { category } = result;
  const canonicalPath = external ? `/external${category.page_path}` : category.page_path;
  if (pathname !== canonicalPath) return <Navigate to={managing ? canonicalPath + search : canonicalPath} replace />;
  const pricingItems = category.type === 'product' ? 'products' : 'packages';
  if (managing) {
    return <CategoryManage key={canonicalPath} name={category.name} backTo={canonicalPath}
      purchases={category[`purchased_${pricingItems}`]} companyName={category.company_full_name} />;
  }
  const isInlineProductCategory = !external && category.type === 'product';
  const hasProducts = category.type === 'product' && category.products?.length > 0;
  const isInlinePackageCategory = !external && category.type === 'package';

  const pricingTable = (
    <section className={`category-detail-panel category-detail-pricing-panel${isInlinePackageCategory ? ' category-package-panel' : ''}${hasProducts ? ' category-product-panel' : ''}`}>
      <h2>{category.type === 'product' ? 'Products Pricing Table' : 'Packages Pricing Table'}</h2>
      {category.type === 'package' && category.packages?.length ? (
        <CategoryPackagePricing key={category.page_path} packages={category.packages}
          external={external} signInPath={`/sign-in?returnTo=${encodeURIComponent(pathname)}`} />
      ) : hasProducts ? (
        <CategoryProductPricing products={category.products} external={external} />
      ) : (
        <div className="category-detail-pricing">
          <p>No {pricingItems} available.</p>
        </div>
      )}
    </section>
  );

  return (
    <article className={external ? 'category-detail' : 'category-detail category-detail-internal'}>
      {external ? (
        <header className="category-external-hero">
          {category.featured_image_url && <img src={category.featured_image_url} alt="" />}
          <h1>{category.name}</h1>
        </header>
      ) : (
        <header className="category-detail-header">
          <div className="category-detail-heading">
            <h1>{category.name}</h1>
            <nav aria-label="Breadcrumb">
            <span className="category-detail-breadcrumb-label">Categories</span>
            <span aria-hidden="true">/</span>
              <span aria-current="page">{category.name}</span>
            </nav>
          </div>
          <div className="category-detail-actions">
            <button type="button" aria-haspopup="dialog" onClick={() => setShowApi(true)}>API</button>
            <Link to="?manage">Manage</Link>
          </div>
        </header>
      )}

      {!external && category.featured_image_url && (
        <div className="category-detail-panel category-detail-image">
          <img src={category.featured_image_url} alt={category.name} />
        </div>
      )}

      <section className="category-detail-panel category-detail-description-panel">
        <h2>Description</h2>
        <p className="category-detail-description">{category.description || 'No description available.'}</p>
      </section>

      <section className="category-detail-panel category-detail-features-panel">
        <h2>Features</h2>
        <div className="category-detail-features">
          {[
            ['Inclusions', '✓', category.inclusions],
            ['Exclusions', '×', category.exclusions],
          ].map(([label, symbol, items]) => (
            <ul key={label} aria-label={label}>
              {items.map((item, index) => (
                <li key={index}>
                  <span className="category-detail-feature-mark" aria-hidden="true">{symbol}</span>
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          ))}
          {!category.inclusions.length && !category.exclusions.length && <p>No features available.</p>}
        </div>
      </section>

      {external ? (
        <ExternalPricingGate items={category.type === 'product' ? 'Products' : 'Packages'} refreshPricing={refreshPricing}>
          {pricingTable}
        </ExternalPricingGate>
      ) : pricingTable}

      {external && children}
      {!external && (isInlinePackageCategory || isInlineProductCategory ? (
        <CategoryApiDetailsDialog category={category} show={showApi} onHide={() => setShowApi(false)} />
      ) : (
        <Modal show={showApi} onHide={() => setShowApi(false)} centered aria-labelledby="category-api-title">
          <Modal.Header closeButton>
            <Modal.Title id="category-api-title">Category API</Modal.Title>
          </Modal.Header>
          <Modal.Body>
            <code className="text-break">GET {apiUrl}/categories/{encodeURIComponent(filename)}</code>
            <div className="mt-12">
              <Link to={`/external${category.page_path}`} className="text-primary-600">Open external category page</Link>
            </div>
          </Modal.Body>
        </Modal>
      ))}
    </article>
  );
}
