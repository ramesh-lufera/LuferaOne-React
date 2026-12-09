/* eslint-disable react/prop-types */
import { useState } from 'react';
import { Link } from 'react-router-dom';
import useActiveCurrency from '../../helper/useActiveCurrency';

const amount = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 2 });
const units = ['day', 'week', 'month', 'year'];
const durationKey = ({ value, unit }) => `${value}-${unit}`;
const durationLabel = ({ value, unit }) =>
  `${value} ${unit[0].toUpperCase()}${unit.slice(1)}${Number(value) === 1 ? '' : 's'}`;

export default function CategoryPackagePricing({ packages, external = false, signInPath }) {
  const [duration, setDuration] = useState('');
  const { currency, error: currencyError, retry: retryCurrency } = useActiveCurrency();
  const priceLabel = (value) => currency ? `${currency.symbol} ${amount.format(value)}` : '—';
  const options = [...new Map(packages.flatMap((item) =>
    item.durations.map((entry) => [durationKey(entry), entry])
  )).values()].sort((first, second) =>
    units.indexOf(first.unit) - units.indexOf(second.unit) || first.value - second.value
  );
  const selected = options.some((entry) => durationKey(entry) === duration)
    ? duration
    : options[0] && durationKey(options[0]);

  const visiblePackages = packages.flatMap((item) => {
    const term = item.durations.findIndex((entry) => durationKey(entry) === selected);
    return term >= 0 || item.pricing_locked ? [{ item, term, price: item.durations[term] }] : [];
  });

  if (!visiblePackages.length) {
    return <div className="category-detail-pricing"><p>No packages available.</p></div>;
  }

  return (
    <div className={`category-package-pricing${external ? ' category-package-pricing-external' : ''}`}>
      {currencyError && <div className="alert alert-danger" role="alert">Unable to load the active currency. <button type="button" className="btn btn-sm btn-outline-danger" onClick={retryCurrency}>Try again</button></div>}
      {options.length > 0 && (
        <div className="category-package-durations" role="group" aria-label="Package duration">
          {options.map((entry) => (
            <button key={durationKey(entry)} type="button" aria-pressed={selected === durationKey(entry)}
              onClick={() => setDuration(durationKey(entry))}>
              {durationLabel(entry)}
            </button>
          ))}
        </div>
      )}
      <div key={selected} className="category-package-track" tabIndex={external ? undefined : 0} role="region" aria-label="Package pricing cards">
        {visiblePackages.map(({ item, term, price }, index) => {
          const filename = item.page_path.split('/').pop();

          return (
            <article key={item.id} className={`category-package-card${!external && index % 2 === 1 ? ' category-package-featured' : ''}`}>
              <h3><Link className="category-package-title-link" to={item.page_path}>{item.title || item.name}</Link></h3>
              {item.subtitle && <p className="category-package-subtitle">{item.subtitle}</p>}
              {price ? <p className="category-package-price">
                {Number(price.preview_price) > Number(price.price) && <del>{priceLabel(price.preview_price)}</del>}
                <span className="category-package-current-price">
                  <strong>{priceLabel(price.price)}</strong>
                  <span>/{external ? ' ' : ''}{durationLabel(price)}</span>
                </span>
              </p> : <p className="category-package-price"><Link to={signInPath}>Sign in to view pricing</Link></p>}
              {external && item.short_description && <p className="category-package-summary">{item.short_description}</p>}
              {!external && price && <Link className="category-package-choose" to={`/cart?${new URLSearchParams({ type: 'package', item: filename, term })}`}>
                Choose Package <span className="category-package-arrow" aria-hidden="true" />
              </Link>}
              {item.inclusions.length > 0 && (
                <ul>
                  {(external ? item.inclusions : item.inclusions.slice(0, 5)).map((feature, position) => (
                    <li key={position}><span aria-hidden="true">{external ? null : '✓'}</span>{feature}</li>
                  ))}
                </ul>
              )}
              {external ? (
                <Link className="category-package-more" to={item.page_path}>Get started</Link>
              ) : (
                <Link className="category-package-more" to={item.page_path}>
                  View More <span className="category-package-arrow" aria-hidden="true" />
                </Link>
              )}
            </article>
          );
        })}
      </div>
    </div>
  );
}
