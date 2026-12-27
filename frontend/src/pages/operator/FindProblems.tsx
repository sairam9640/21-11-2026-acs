import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Phone, RefreshCw } from 'lucide-react';
import { Shell } from '../../components/layout/Shell';
import { StateWrapper } from '../../components/ui/StateWrapper';
import { Button } from '../../components/ui/Button';
import { Check, checkFix, checkName, checkText, StateIcon } from '../../components/device/ProblemCheck';
import { useLanguage } from '../../context/LanguageContext';
import { api } from '../../services/api';

interface Row { customer: { _id: string; fullName: string; phone: string; accountNumber: string; area: string }; device: { _id: string; serialNumber: string } | null; cause: Check; others: number }

/** Every customer whose internet has a problem now, and why. */
export const FindProblems: React.FC = () => {
  const { lang } = useLanguage();
  const te = lang === 'te';
  const navigate = useNavigate();
  const [data, setData] = useState<{ checked: number; problems: Row[] } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [kind, setKind] = useState('all');
  const [search, setSearch] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    const res: any = await api.get('/operator/problems');
    if (res.success) { setData(res as any); setError(null); } else setError(res.error || 'Could not check');
    setLoading(false);
  }, []);
  useEffect(() => { load(); }, [load]);

  const kinds = useMemo(() => {
    const m = new Map<string, { check: Check; count: number }>();
    for (const p of data?.problems || []) m.set(p.cause.id, { check: p.cause, count: (m.get(p.cause.id)?.count || 0) + 1 });
    return [...m.entries()].sort((a, b) => b[1].count - a[1].count);
  }, [data]);
  const q = search.trim().toLowerCase();
  const rows = (data?.problems || []).filter((p) => (kind === 'all' || p.cause.id === kind) && (!q || `${p.customer.fullName} ${p.customer.phone} ${p.customer.accountNumber} ${p.customer.area} ${p.device?.serialNumber || ''}`.toLowerCase().includes(q)));
  const shown = rows.slice(0, 200);
  const chip = (on: boolean) => `rounded-lg border px-3 py-1.5 text-sm ${on ? 'border-brand-600 bg-brand-50 font-medium text-brand-800' : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'}`;

  return (
    <Shell
      portalType="operator"
      title={te ? 'ఎవరి ఇంటర్నెట్ పనిచేయట్లేదు?' : 'Whose internet is not working?'}
      breadcrumbs={[{ label: te ? 'సమస్యలు' : 'Problems' }]}
      primaryAction={<Button size="sm" variant="secondary" icon={RefreshCw} onClick={load} isLoading={loading}>{te ? 'మళ్లీ చూడు' : 'Check again'}</Button>}
    >
      <StateWrapper isLoading={loading && !data} hasData={Boolean(data)} error={error} onRetry={load}>
        {data && (
          <div className="space-y-4">
            <p className="text-sm text-slate-700">
              {te ? `${data.checked} మంది కస్టమర్లను చూశాం. ${data.problems.length} మందికి సమస్య ఉంది.` : `${data.checked} customers checked. ${data.problems.length} have a problem.`}
            </p>
            {data.problems.length > 0 && (
              <div className="flex flex-wrap items-center gap-2">
                <button type="button" onClick={() => setKind('all')} className={chip(kind === 'all')}>{te ? 'అన్నీ' : 'All'} {data.problems.length}</button>
                {kinds.map(([id, k]) => <button key={id} type="button" onClick={() => setKind(id)} className={chip(kind === id)}>{checkName(k.check, lang)} {k.count}</button>)}
                <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder={te ? 'పేరు, ఫోన్, సీరియల్' : 'Name, phone or serial'} aria-label={te ? 'వెతుకు' : 'Search'}
                  className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm focus:border-brand-600 focus:outline-none focus:ring-1 focus:ring-brand-600 sm:ml-auto sm:w-64" />
              </div>
            )}
            <ul className="divide-y divide-slate-200 rounded-xl border border-slate-200 bg-white">
              {shown.map((p) => (
                <li key={p.customer._id} className="flex flex-col gap-3 px-5 py-4 md:flex-row md:items-center">
                  <div className="min-w-0 md:w-64">
                    <button type="button" onClick={() => navigate(`/operator/customers/${p.customer._id}`)} className="block max-w-full truncate text-left text-sm font-semibold text-slate-900 hover:text-brand-700 hover:underline">{p.customer.fullName}</button>
                    <p className="truncate text-xs text-slate-600">{[p.customer.accountNumber, p.customer.area].filter(Boolean).join(' · ')}</p>
                  </div>
                  <div className="flex min-w-0 flex-1 items-start gap-2.5">
                    <StateIcon state={p.cause.state} className="mt-0.5 h-4 w-4" />
                    <div className="min-w-0 text-sm">
                      <p className="font-medium text-slate-900">{checkText(p.cause, lang)}</p>
                      <p className="text-slate-600">{checkFix(p.cause, lang)}{p.others > 0 && <span className="text-slate-500"> {te ? `మరో ${p.others} విషయం చూడాలి.` : `${p.others} more to look at.`}</span>}</p>
                    </div>
                  </div>
                  <div className="flex shrink-0 gap-2">
                    {p.customer.phone && <a href={`tel:${p.customer.phone}`} className="inline-flex items-center rounded-lg border border-slate-300 px-3 py-[7px] text-xs font-medium text-slate-900 hover:bg-slate-50"><Phone className="mr-1.5 h-3.5 w-3.5" />{te ? 'కాల్' : 'Call'}</a>}
                    {p.device
                      ? <Button size="sm" variant="secondary" onClick={() => navigate(`/operator/devices/${p.device!._id}`)}>{te ? 'రూటర్' : 'Open router'}</Button>
                      : <Button size="sm" variant="secondary" onClick={() => navigate(`/operator/customers/${p.customer._id}`)}>{te ? 'రూటర్ లింక్ చేయి' : 'Link router'}</Button>}
                  </div>
                </li>
              ))}
              {rows.length === 0 && <li className="px-5 py-12 text-center text-sm text-slate-600">{data.problems.length === 0 ? (te ? 'అందరి ఇంటర్నెట్ బాగానే ఉంది.' : 'Everything looks fine.') : (te ? 'ఎవరూ దొరకలేదు.' : 'Nobody matches this search.')}</li>}
            </ul>
            {rows.length > shown.length && <p className="text-sm text-slate-600">{te ? `మొదటి 200 మాత్రమే (${rows.length} లో).` : `Showing the first 200 of ${rows.length}.`}</p>}
          </div>
        )}
      </StateWrapper>
    </Shell>
  );
};
