/* eslint-disable react/prop-types */
import { useState } from 'react';
import { Icon } from '@iconify/react';
import { Link, useHref } from 'react-router-dom';
import ModulePageHeader from '../components/ModulePageHeader';
import { formSnapshotHash } from './formBuilderStorage';
import './FormBuilderOverview.css';

const dateFormat = new Intl.DateTimeFormat('en-GB', {
  day: '2-digit', month: 'short', year: 'numeric',
});

export default function FormBuilderOverview({ forms, loading, unavailable, wizard = false }) {
  const [notice, setNotice] = useState(null);
  const overviewHref = useHref('/form-builder');

  async function copyPreview(record) {
    const url = new URL(overviewHref, window.location.href);
    url.hash = formSnapshotHash(record.draft);
    try {
      await navigator.clipboard.writeText(url.href);
      setNotice({ text: 'Form preview link copied.' });
    } catch {
      setNotice({ text: 'Copy the form preview link below.', url: url.href });
    }
  }

  return (
    <section className="forms-overview" aria-label={wizard ? 'Saved wizard forms' : 'Forms overview'}>
      {wizard ? <h2 className="h5 mb-3">Saved wizard forms</h2> : <ModulePageHeader title="Forms" backTo="/" actions={
        <Link className="forms-overview-create" to="/form-builder?edit=new">
          <Icon icon="solar:add-square-linear" aria-hidden="true" /> Create Form
        </Link>
      } />}
      {notice && (
        <div className="forms-overview-notice" role="status">
          {notice.text}
          {notice.url && <input aria-label="Form preview link" value={notice.url} readOnly onFocus={(event) => event.target.select()} />}
        </div>
      )}
      {unavailable && <p className="forms-overview-empty" role="alert">Database forms could not be loaded.</p>}
      {loading && <p className="forms-overview-empty" role="status">Loading forms…</p>}
      {!loading && !unavailable && forms.length === 0 && (
        <p className="forms-overview-empty">{wizard ? 'No forms have been saved from the Wizard tab yet.' : 'No forms yet. Select Create Form to get started.'}</p>
      )}
      {forms.length > 0 && (
        <div className="forms-overview-grid">
          {forms.map((record) => {
            const { id, createdAt, draft } = record;
            const title = draft.title.trim() || 'Untitled form';
            return (
              <article className="forms-overview-card" key={id}>
                <h2>{title}</h2>
                {draft.description.trim() && <p>{draft.description}</p>}
                <button className="forms-overview-copy" type="button" onClick={() => copyPreview(record)}
                  aria-label={`Copy preview link for ${title}`}>
                  <span>{String(id).startsWith('local-') ? 'Browser draft' : `Form #${id}`}</span>
                  <Icon icon="solar:copy-linear" aria-hidden="true" />
                </button>
                <div className="forms-overview-card-footer">
                  <span>{createdAt ? <>Created <time dateTime={createdAt}>{dateFormat.format(new Date(createdAt))}</time></> : 'Creation date unavailable'}</span>
                  <Link to={`/form-builder?view=${id}`} target="_blank" rel="noopener" aria-label={`View ${title}`}>View</Link>
                  <Link to={`/form-builder?edit=${id}`} aria-label={`Edit ${title}`}>Edit</Link>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}
