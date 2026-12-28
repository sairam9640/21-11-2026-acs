import React from 'react';
import { useLanguage } from '../../context/LanguageContext.js';
import { rupees } from '../billing/BillsAndPayments.js';
import { Badge } from '../ui/Badge.js';

/** What the number of issues is made of */
const issueText = (o: any, tt: (en: string, te: string) => string) =>
  [
    o.complaints && tt(`${o.complaints} complaints`, `${o.complaints} కంప్లైంట్లు`),
    o.weakSignal && tt(`${o.weakSignal} weak signal`, `${o.weakSignal} బలహీన సిగ్నల్`),
    o.alarms && tt(`${o.alarms} alarms`, `${o.alarms} అలారాలు`),
  ].filter(Boolean).join(', ') || undefined;

export const CompanyTotals: React.FC<{ totals: any }> = ({ totals: t }) => {
  const { lang } = useLanguage();
  const tt = (en: string, te: string) => (lang === 'te' ? te : en);
  const items: Array<[string, string, string?]> = [
    [tt('Operators', 'ఆపరేటర్లు'), String(t.operators)],
    [tt('Customers', 'కస్టమర్లు'), t.customers.toLocaleString('en-IN'), tt(`${t.activeCustomers} active`, `${t.activeCustomers} యాక్టివ్`)],
    [tt('Routers online', 'ఆన్‌లైన్ రూటర్లు'), `${t.online} / ${t.routers}`],
    [tt('Routers offline', 'ఆఫ్‌లైన్ రూటర్లు'), String(t.offline)],
    [tt('Issues', 'సమస్యలు'), String(t.issues), issueText(t, tt)],
    [tt('Collected this month', 'ఈ నెల వసూలు'), rupees(t.collected), t.companyShare ? tt(`Company share ${rupees(t.companyShare)}`, `కంపెనీ వాటా ${rupees(t.companyShare)}`) : undefined],
    [tt('Still to collect', 'రావాల్సింది'), rupees(t.unpaid)],
  ];
  return (
    <dl className="grid grid-cols-2 gap-x-6 gap-y-5 rounded-xl border border-slate-200 bg-white p-5 shadow-card sm:grid-cols-4 xl:grid-cols-7">
      {items.map(([label, value, small]) => (
        <div key={label}>
          <dt className="text-xs text-slate-500">{label}</dt>
          <dd className="mt-1 text-xl font-semibold tabular-nums text-slate-900">{value}</dd>
          {small && <dd className="text-xs text-slate-500">{small}</dd>}
        </div>
      ))}
    </dl>
  );
};

export const OperatorTable: React.FC<{ operators: any[]; actions?: (operator: any) => React.ReactNode; empty: string }> = ({ operators, actions, empty }) => {
  const { lang } = useLanguage();
  const tt = (en: string, te: string) => (lang === 'te' ? te : en);
  return (
    <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-card">
      <table className="w-full text-left text-sm">
        <thead className="border-b border-slate-200 bg-slate-50 text-xs text-slate-500">
          <tr>
            {[tt('Operator', 'ఆపరేటర్'), tt('Customers', 'కస్టమర్లు'), tt('Routers online', 'ఆన్‌లైన్ రూటర్లు'), tt('Offline', 'ఆఫ్‌లైన్'), tt('Issues', 'సమస్యలు'), tt('Collected this month', 'ఈ నెల వసూలు'), tt('Still to collect', 'రావాల్సింది')].map((h) => <th key={h} className="px-4 py-3 font-medium">{h}</th>)}
            {actions && <th className="px-4 py-3" />}
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {operators.length === 0 && <tr><td colSpan={8} className="px-4 py-12 text-center text-slate-500">{empty}</td></tr>}
          {operators.map((o) => (
            <tr key={o._id}>
              <td className="px-4 py-3">
                <p className="font-medium text-slate-900">
                  {o.displayName} {['suspended', 'archived'].includes(o.status) && <Badge variant="danger">{tt('Stopped', 'ఆపేశారు')}</Badge>} {o.alarms > 0 && <Badge variant="warning">{tt(`${o.alarms} alarms`, `${o.alarms} అలారాలు`)}</Badge>}
                </p>
                <p className="text-xs text-slate-500">{[o.slug, o.city, o.owner?.phone].filter(Boolean).join(' · ')}</p>
              </td>
              <td className="px-4 py-3 tabular-nums">{o.customers}{o.limits.customers > 0 && <span className="text-slate-500"> / {o.limits.customers}</span>}</td>
              <td className="px-4 py-3 tabular-nums">{o.online} / {o.routers}</td>
              <td className={`px-4 py-3 tabular-nums ${o.offline ? 'font-medium text-rose-700' : ''}`}>{o.offline}</td>
              <td className="px-4 py-3 tabular-nums">{o.issues}{o.issues > 0 && <p className="text-xs text-slate-500">{issueText(o, tt)}</p>}</td>
              <td className="px-4 py-3 tabular-nums">{rupees(o.collected)}{o.sharePercent > 0 && <p className="text-xs text-slate-500">{tt('share', 'వాటా')} {rupees(o.companyShare)} ({o.sharePercent}%)</p>}</td>
              <td className="px-4 py-3 tabular-nums">{rupees(o.unpaid)}</td>
              {actions && <td className="px-4 py-3"><div className="flex flex-wrap justify-end gap-1.5">{actions(o)}</div></td>}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
};
