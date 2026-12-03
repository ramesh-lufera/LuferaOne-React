/* eslint-disable react/prop-types */
import { useId, useState } from 'react';
import { Modal } from 'react-bootstrap';
import { createPortal } from 'react-dom';
import { ToastContainer, toast } from 'react-toastify';
import './CatalogApiDetails.css';

const copyAlertId = 'category-package-copy';
const showCopyAlert = () => toast.success('🦄 Copied!', { containerId: copyAlertId });

export default function CatalogApiDetails({ item, kind }) {
  const [show, setShow] = useState(false);
  return <>
    <button type="button" className="btn catalog-api-button" aria-haspopup="dialog" onClick={() => setShow(true)}>API</button>
    <CatalogApiDetailsDialog pagePath={item.page_path} categoryId={item.category_id} kind={kind}
      items={[item]} show={show} onHide={() => setShow(false)} />
  </>;
}

export function CatalogApiDetailsDialog({ pagePath, categoryId, kind, items, show, onHide }) {
  const titleId = useId();
  const shortcodesTitleId = useId();
  const path = pagePath.startsWith('/external/') ? pagePath : `/external${pagePath}`;
  const landingUrl = new URL(path, window.location.origin).href;
  const itemLabel = kind === 'Product' ? 'Product' : 'Plan';

  return (
    <Modal show={show} onHide={onHide} centered scrollable
      aria-labelledby={titleId} dialogClassName="category-package-api-dialog">
      {show && createPortal(
        <ToastContainer containerId={copyAlertId} position="top-right" autoClose={5000} closeOnClick theme="light" />,
        document.body,
      )}
      <Modal.Header closeButton>
        <Modal.Title as="h2" id={titleId}>API Details</Modal.Title>
      </Modal.Header>
      <Modal.Body>
        <CopyField label="Landing URL" value={landingUrl} onCopied={showCopyAlert} />
        <section className="category-package-api-shortcodes" aria-labelledby={shortcodesTitleId}>
          <h3 id={shortcodesTitleId}>Shortcodes</h3>
          <CopyField label="Category Shortcode" value={`Category-Shortcode-${categoryId}`} onCopied={showCopyAlert} />
          <CopyField label={`Full ${itemLabel} Shortcode`} value={`${kind}-Shortcode-${categoryId}`} onCopied={showCopyAlert} />
          <h4>Individual {itemLabel} Shortcodes</h4>
          <div className="category-package-api-plans">
            {items.map((item) => (
              <CopyField key={item.id} label={item.name} accessibleLabel={`${item.name} shortcode`} onCopied={showCopyAlert}
                value={`${kind}-${item.name.trim().replace(/\s+/g, '-')}-Shortcode-${item.id}`} />
            ))}
            {!items.length && <p>No {kind === 'Product' ? 'products' : 'packages'} available.</p>}
          </div>
        </section>
      </Modal.Body>
    </Modal>
  );
}

export function CopyField({ label, value, accessibleLabel = label, onCopied }) {
  const inputId = useId();
  const [status, setStatus] = useState('');
  return <div className="catalog-api-field">
    <label className="form-label" htmlFor={inputId}>{label}</label>
    <div className="input-group"><input id={inputId} className="form-control" aria-label={accessibleLabel} value={value} readOnly onFocus={(event) => event.target.select()} /><button type="button" className="btn catalog-api-copy" aria-label={`Copy ${accessibleLabel}`} onClick={async () => {
      try {
        await navigator.clipboard.writeText(value);
        setStatus(onCopied ? '' : 'Copied');
        onCopied?.();
      }
      catch { setStatus('Select and copy the value above.'); }
    }}>{status === 'Copied' ? 'Copied' : 'Copy'}</button></div>
    {status && <p className="text-sm mt-8 mb-0" role="status">{status}</p>}
  </div>;
}
