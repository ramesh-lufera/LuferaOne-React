import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Icon } from '@iconify/react';
import MasterLayout from '../masterLayout/MasterLayout';
import ModulePageHeader from '../components/ModulePageHeader';
import ModuleTable, { ModuleTableToolbar, ModuleTablePagination } from '../components/ModuleTable';
import ModuleTableCell from '../components/ModuleTableCell';
import { api } from '../services/api';
import useActiveCurrency from '../helper/useActiveCurrency';
import './PaymentsPage.css';

const columns = [{ label: 'Payment ID', width: 210 }, { label: 'Invoice ID', width: 210 }, { label: 'Service', width: 260 }, { label: 'Title', width: 240 }, { label: 'Paid at', width: 160 }, { label: 'Amount', width: 150 }, { label: 'Action', width: 80, align: 'center' }];
const date = (value) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(value));

export default function PaymentHistoryPage() {
  const { money: formatMoney, error: currencyError, retry: retryCurrency } = useActiveCurrency();
  const money = (cents) => formatMoney(Number(cents || 0) / 100);
  const [search, setSearch] = useState('');
  const [limit, setLimit] = useState(10);
  const [page, setPage] = useState(1);
  const [result, setResult] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError('');
    api(`/payments?${new URLSearchParams({ search, page, per_page: limit })}`, { signal: controller.signal }).then((data) => {
      if (controller.signal.aborted) return;
      if (page > data.last_page) { setPage(Math.max(1, data.last_page)); return; }
      setResult(data);
    }).catch((failure) => { if (!controller.signal.aborted) setError(failure.message); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [search, limit, page, retry]);
  return <MasterLayout>
    <ModulePageHeader title="Payment History" />
    {currencyError && <div role="alert" className="alert alert-danger">Unable to load the active currency. <button type="button" className="btn btn-sm btn-outline-danger" onClick={retryCurrency}>Try again</button></div>}
    <section className="card payment-history-card" aria-label="Payment history">
      <ModuleTableToolbar id="payment-history-limit" limit={limit} onLimitChange={(value) => { setLimit(value); setPage(1); }} search={search} searchMaxLength={255} searchLabel="Search payments" onSearchChange={(value) => { setSearch(value); setPage(1); }} />
      <div className="card-body p-24">
        {error && <div className="alert alert-danger" role="alert">{error} <button type="button" className="btn btn-sm btn-outline-danger" onClick={() => setRetry((value) => value + 1)}>Try again</button></div>}
        <ModuleTable columns={columns}>
          {!loading && !error && result?.data?.length ? result.data.map((payment) => <tr key={payment.id}>
            <td><ModuleTableCell id={`payment-reference-${payment.id}`}>{payment.reference}</ModuleTableCell></td>
            <td><ModuleTableCell id={`payment-invoice-${payment.id}`}><Link to={`/invoice-preview?id=${payment.invoice_id}`}>{payment.invoice_number}</Link></ModuleTableCell></td>
            <td><ModuleTableCell id={`payment-service-${payment.id}`}>{payment.service}</ModuleTableCell></td>
            <td><ModuleTableCell id={`payment-title-${payment.id}`}>{payment.title}</ModuleTableCell></td>
            <td>{date(payment.paid_at)}</td><td>{money(payment.amount_cents)}</td>
            <td className="text-center"><Link className="module-table-action payment-details-link" to={`/payment-details?id=${payment.id}`} aria-label={`View payment ${payment.reference}`}><Icon icon="lucide:chevron-right" aria-hidden="true" /></Link></td>
          </tr>) : <tr><td colSpan={columns.length} className="text-center py-24">{loading ? <span role="status">Loading payments…</span> : error ? 'Payments unavailable.' : 'No payments found.'}</td></tr>}
        </ModuleTable>
        <ModuleTablePagination page={page} pages={result?.last_page || 1} loading={loading || Boolean(error)} from={!loading && !error ? result?.from || 0 : 0} to={!loading && !error ? result?.to || 0 : 0} total={!error ? result?.total || 0 : 0} onPageChange={setPage} label="Payment history pages" />
      </div>
    </section>
  </MasterLayout>;
}
