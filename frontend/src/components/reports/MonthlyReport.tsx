import React, { useState } from 'react';
import { FileSpreadsheet, FileText } from 'lucide-react';
import { useLanguage } from '../../context/LanguageContext.js';
import { api } from '../../services/api.js';
import { Button, Input } from '../ui/Button.js';
import { toast } from '../ui/Feedback.js';

/** This month in India, as YYYY-MM */
const thisMonth = () => new Date(Date.now() + 5.5 * 3_600_000).toISOString().slice(0, 7);

/** Customers, routers, money and complaints of one month as a PDF or an Excel file. */
export const MonthlyReport: React.FC<{ from: '/operator' | '/company' }> = ({ from }) => {
  const { lang } = useLanguage();
  const tt = (en: string, te: string) => (lang === 'te' ? te : en);
  const [month, setMonth] = useState(thisMonth);
  const [busy, setBusy] = useState('');
  const get = async (format: 'pdf' | 'xlsx') => {
    setBusy(format);
    try {
      await api.downloadFile(`${from}/reports/monthly?month=${month}&format=${format}`, `report-${month}.${format}`);
    } catch (error: any) {
      toast.error(error.message);
    }
    setBusy('');
  };
  return (
    <section className="flex flex-wrap items-end gap-3 rounded-xl border border-slate-200 bg-white p-5 shadow-card">
      <div className="mr-auto">
        <h3 className="text-sm font-semibold text-slate-900">{tt('Monthly report', 'నెలవారీ రిపోర్ట్')}</h3>
        <p className="text-sm text-slate-500">{tt('Customers, routers, money and complaints of one month.', 'ఒక నెల కస్టమర్లు, రూటర్లు, డబ్బు, కంప్లైంట్లు.')}</p>
      </div>
      <div className="w-44"><Input type="month" label={tt('Month', 'నెల')} max={thisMonth()} value={month} onChange={(e) => setMonth(e.target.value)} /></div>
      <Button variant="secondary" icon={FileText} isLoading={busy === 'pdf'} disabled={!month || Boolean(busy)} onClick={() => get('pdf')}>PDF</Button>
      <Button variant="secondary" icon={FileSpreadsheet} isLoading={busy === 'xlsx'} disabled={!month || Boolean(busy)} onClick={() => get('xlsx')}>Excel</Button>
    </section>
  );
};
