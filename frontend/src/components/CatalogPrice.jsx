/* eslint-disable react/prop-types */
import useActiveCurrency from '../helper/useActiveCurrency';

export default function CatalogPrice({ price, previewPrice }) {
  const { money, error, retry } = useActiveCurrency();
  return <>
    {error && <div role="alert" className="alert alert-danger">Unable to load the active currency. <button type="button" className="btn btn-sm btn-outline-danger" onClick={retry}>Try again</button></div>}
    <p className="package-price"><span>{money(price)}</span> {previewPrice != null && previewPrice !== '' && <del>{money(previewPrice)}</del>}</p>
  </>;
}
