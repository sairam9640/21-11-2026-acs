import React, { useCallback, useEffect, useState } from 'react';
import { Search } from 'lucide-react';
import { Link } from 'react-router-dom';
import { BillActions, BillBadge, billState, dayText, rupees } from '../../components/billing/BillsAndPayments.js';
import { Shell } from '../../components/layout/Shell.js';
import { Button, Input } from '../../components/ui/Button.js';
import { Card } from '../../components/ui/Card.js';
import { StateWrapper } from '../../components/ui/StateWrapper.js';
import { Tabs } from '../../components/ui/Tabs.js';
import { useLanguage } from '../../context/LanguageContext.js';
import { api } from '../../services/api.js';

export const Invoices: React.FC = () => {
  const { lang } = useLanguage();
  const tt = (en: string, te: string) => (lang === 'te' ? te : en);
  const [status, setStatus] = useState('unpaid');
  const [search, setSearch] = useState('');
  const [typed, setTyped] = useState('');
  const [page, setPage] = useState(1);
  const [data, setData] = useState<any>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    const res: any = await api.getInvoices({ status: status === 'all' ? '' : status, search, page });
    if (res.success) {
      setData(res);
      setError(null);
    } else setError(res.error || 'Could not load the invoices');
  }, [status, search, page]);

  useEffect(() => {
    void load();
  }, [load]);
  useEffect(() => {
    const timer = setTimeout(() => {
      setSearch(typed.trim());
      setPage(1);
    }, 350);
    return () => clearTimeout(timer);
  }, [typed]);

  return (
    <Shell portalType="operator" title={tt('Invoices', 'ఇన్వాయిస్‌లు')} breadcrumbs={[{ label: tt('Billing', 'బిల్లింగ్') }]}>
      <StateWrapper isLoading={!data && !error} hasData={Boolean(data)} error={data ? null : error} onRetry={load}>
        <p className="text-sm text-slate-600">
          {tt('To collect:', 'రావాల్సింది:')} <strong className="text-slate-900">{rupees(data?.unpaid?.amount)}</strong> {tt(`from ${data?.unpaid?.count || 0} bills.`, `(${data?.unpaid?.count || 0} బిల్లులు).`)}{' '}
          {data?.unpaid?.overdue > 0 && <span className="text-rose-700">{tt(`${rupees(data.unpaid.overdue)} is past its due date.`, `${rupees(data.unpaid.overdue)} గడువు దాటింది.`)}</span>}
        </p>
        <Card className="mt-4 overflow-hidden">
          <div className="flex flex-wrap items-end justify-between gap-3 px-4 pt-3">
            <Tabs
              activeTab={status}
              onChange={(t) => { setStatus(t); setPage(1); }}
              tabs={[
                { id: 'unpaid', label: tt('To pay', 'కట్టాలి') },
                { id: 'overdue', label: tt('Late', 'గడువు దాటినవి') },
                { id: 'paid', label: tt('Paid', 'కట్టినవి') },
                { id: 'notsent', label: tt('Not sent', 'వెళ్లనివి') },
                { id: 'cancelled', label: tt('Cancelled', 'రద్దు') },
                { id: 'all', label: tt('All', 'అన్నీ') },
              ]}
            />
            <div className="w-full pb-3 sm:w-72">
              <Input icon={Search} aria-label={tt('Search', 'వెతకండి')} placeholder={tt('Name, mobile or bill number', 'పేరు, మొబైల్, బిల్ నంబర్')} value={typed} onChange={(e) => setTyped(e.target.value)} />
            </div>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="hidden border-y sm:table-header-group border-slate-200 bg-slate-50 text-xs text-slate-500">
                <tr>
                  {[tt('Bill', 'బిల్'), tt('Customer', 'కస్టమర్'), tt('Made on', 'తయారైన రోజు'), tt('Due', 'గడువు'), tt('Amount', 'మొత్తం'), tt('State', 'స్థితి')].map((h) => <th key={h} className="px-4 py-3 font-medium">{h}</th>)}
                  <th className="px-4 py-3" />
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data?.invoices?.length === 0 && (
                  <tr><td colSpan={7} className="px-4 py-12 text-center text-slate-500">{search ? tt('Nothing found.', 'ఏమీ దొరకలేదు.') : tt('No bills here.', 'ఇక్కడ బిల్లులు లేవు.')}</td></tr>
                )}
                {(data?.invoices || []).map((inv: any) => {
                  const state = billState(inv.status, inv.dueDate);
                  return (
                    <tr key={inv._id} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3 align-top sm:table-row sm:p-0">
                      <td className="w-full sm:w-auto sm:px-4 sm:py-3">
                        <p className="font-medium text-slate-900">{inv.invoiceNumber}</p>
                        <p className="max-w-xs text-xs text-slate-500">{inv.lineItems?.[0]?.description}</p>
                      </td>
                      <td className="w-full sm:w-auto sm:px-4 sm:py-3">
                        {inv.customerId ? <Link className="font-medium text-brand-700 hover:underline" to={`/operator/customers/${inv.customerId._id}`}>{inv.customerId.fullName}</Link> : tt('Deleted customer', 'తీసేసిన కస్టమర్')}
                        <p className="text-xs text-slate-500">{inv.customerId?.phone || inv.accountNumber}</p>
                      </td>
                      <td className="whitespace-nowrap sm:px-4 sm:py-3">
                        <span className="hidden sm:inline">{dayText(inv.issuedAt)}</span>
                        {inv.sendProblem && <p className="max-w-[14rem] whitespace-normal text-xs text-rose-700">{inv.sendProblem}</p>}
                      </td>
                      <td className="whitespace-nowrap sm:px-4 sm:py-3"><span className="sm:hidden">{tt('Due', 'గడువు')} </span>{dayText(inv.dueDate)}</td>
                      <td className="whitespace-nowrap sm:px-4 sm:py-3 font-semibold tabular-nums text-slate-900">{rupees(inv.totalPayable)}</td>
                      <td className="sm:px-4 sm:py-3"><BillBadge state={state} /></td>
                      <td className="sm:px-4 sm:py-3"><BillActions bill={{ invoiceId: inv.invoiceId, invoiceNumber: inv.invoiceNumber, amount: inv.totalPayable, state }} onChanged={load} /></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          {data?.pages > 1 && (
            <div className="flex items-center justify-between border-t border-slate-200 px-4 py-3 text-sm text-slate-600">
              <span>{tt(`Page ${data.page} of ${data.pages}`, `పేజీ ${data.page} / ${data.pages}`)}</span>
              <div className="flex gap-2">
                <Button size="sm" variant="secondary" disabled={page <= 1} onClick={() => setPage(page - 1)}>{tt('Back', 'వెనక్కి')}</Button>
                <Button size="sm" variant="secondary" disabled={page >= data.pages} onClick={() => setPage(page + 1)}>{tt('Next', 'తర్వాత')}</Button>
              </div>
            </div>
          )}
        </Card>
      </StateWrapper>
    </Shell>
  );
};
