import { Icon } from '@iconify/react';
import { Link, useNavigate } from 'react-router-dom';

// eslint-disable-next-line react/prop-types
export default function ModulePageHeader({ title, actions, backTo, hideBreadcrumb = false }) {
  const navigate = useNavigate();
  return (
    <div
      className="d-grid align-items-center gap-3 mb-24"
      style={{ gridTemplateColumns: '1fr auto 1fr' }}
    >
      <button
        type="button"
        data-theme-exempt
        className="d-inline-flex align-items-center gap-2 bg-transparent border-0 p-0 text-black"
        style={{ justifySelf: 'start' }}
        onClick={() => backTo ? navigate(backTo) : navigate(-1)}
      >
        <Icon
          icon="solar:arrow-left-linear"
          className="text-xl"
          aria-hidden="true"
        />
        Back
      </button>
      <h6 className="fw-semibold mb-0 text-center">{title}</h6>
      {actions ? <div className="d-flex flex-wrap justify-content-end gap-2" style={{ justifySelf: 'end' }}>{actions}</div> : !hideBreadcrumb && <nav aria-label="Breadcrumb" style={{ justifySelf: 'end' }}>
        <ul className="d-flex flex-wrap align-items-center justify-content-end gap-2 mb-0">
          <li className="fw-medium">
            <Link
              to="/"
              className="d-flex align-items-center gap-1 hover-text-primary"
            >
              <Icon
                icon="solar:home-smile-angle-outline"
                className="icon text-lg"
                aria-hidden="true"
              />
              Dashboard
            </Link>
          </li>
          <li aria-hidden="true"> - </li>
          <li className="fw-medium" aria-current="page">
            {title}
          </li>
        </ul>
      </nav>}
    </div>
  );
}
