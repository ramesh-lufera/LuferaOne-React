import { useEffect, useState } from 'react';
import { api } from '../services/api';
import './BankTransferDetails.css';

const fields = [['bank_name', 'Bank Name'], ['account_name', 'Account Name'], ['account_number', 'Account No'], ['branch', 'Account Branch'], ['ifsc_code', 'IFSC'], ['micr', 'MICR'], ['swift_code', 'Swift Code']];

export default function BankTransferDetails() {
  const [details, setDetails] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError('');
    api('/checkout/bank-details', { signal: controller.signal, cache: 'no-store' }).then((data) => {
      if (!controller.signal.aborted) setDetails(data.bank_details || null);
    }).catch((failure) => { if (!controller.signal.aborted) setError(failure.message); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [retry]);
  const configured = details?.bank_name && details?.account_name && details?.account_number;
  return <section className="bank-transfer-details" aria-labelledby="bank-transfer-title">
    <header><h2 id="bank-transfer-title">Bank Transfer</h2><p>Order Summary includes discounts &amp; taxes</p></header>
    {loading ? <p className="bank-transfer-state" role="status">Loading bank details…</p> : error ? <div className="bank-transfer-state alert alert-danger" role="alert">{error} <button type="button" className="btn btn-sm btn-outline-danger" onClick={() => setRetry((value) => value + 1)}>Try again</button></div> : !configured ? <p className="bank-transfer-state">Bank transfer details have not been configured. Please contact support for payment instructions.</p> : <div className="bank-transfer-content">
      <div><h3>Bank A/C Details:</h3><table aria-label="Bank account details"><tbody>{fields.map(([key, label]) => <tr key={key}><th scope="row">{label}</th><td>{details[key] || '—'}</td></tr>)}</tbody></table></div>
      <div className="bank-transfer-note"><h3>Please let us know!</h3><p>Once you are done with your payment please let us know.</p><p>Thank You.</p></div>
    </div>}
  </section>;
}
