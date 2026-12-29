import React, { useCallback, useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { Checkout, type PayItem } from '../components/billing/Checkout.js';
import { Button } from '../components/ui/Button.js';
import { ThemeButton } from '../context/ThemeContext.js';
import { useLanguage } from '../context/LanguageContext.js';
import { api } from '../services/api.js';

const day = (d?: string) => (d ? new Date(d).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }) : '');

/** Opened from WhatsApp: no sign-in, only this customer's bills. */
export const PayPage: React.FC = () => {
  const { token = '' } = useParams();
  const { lang, setLang } = useLanguage();
  const te = lang === 'te';
  const tt = (en: string, tel: string) => (te ? tel : en);
  const [data, setData] = useState<any>(null);
  const [error, setError] = useState('');
  const [item, setItem] = useState<PayItem | null>(null);

  const load = useCallback(async () => {
    setError('');
    const res: any = await api.payLink(token);
    if (res.success) setData(res);
    else setError(res.error || 'This page could not be opened.');
  }, [token]);
  useEffect(() => {
    void load();
  }, [load]);

  const provider = data?.provider;
  return (
    <div className="min-h-screen bg-page px-4 py-6 sm:py-12">
      <main className="mx-auto max-w-md">
        <div className="mb-5 flex items-center justify-between gap-3">
          <h1 className="text-xl font-semibold text-slate-900">{provider?.name || tt('Pay your bill', 'మీ బిల్ కట్టండి')}</h1>
          <div className="flex items-center gap-1">
            <button type="button" onClick={() => setLang(te ? 'en' : 'te')} className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm text-slate-700 hover:bg-slate-100">{te ? 'English' : 'తెలుగు'}</button>
            <ThemeButton />
          </div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-card">
          {!data && !error && <div className="mx-auto my-10 h-8 w-8 animate-spin rounded-full border-2 border-brand-600 border-t-transparent" role="status" aria-label="Loading" />}
          {error && (
            <div className="py-6 text-center">
              <p className="text-sm text-slate-700">{error}</p>
              <Button className="mt-4" variant="secondary" onClick={load}>{tt('Try again', 'మళ్ళీ ప్రయత్నించండి')}</Button>
            </div>
          )}
          {data && !error && (item ? (
            <Checkout
              item={item}
              gateways={data.gateways}
              provider={provider.name}
              te={te}
              start={(gateway, invoiceId) => api.payLink(token, 'start', { gateway, invoiceId })}
              reference={(transactionId, reference) => api.payLink(token, 'reference', { transactionId, reference })}
              check={(transactionId) => api.payLink(token, 'check', { transactionId })}
              onBack={() => setItem(null)}
              onDone={() => { setItem(null); void load(); }}
            />
          ) : (
            <>
              <p className="text-sm text-slate-600">
                {tt(`Hello ${data.customer.firstName}`, `నమస్తే ${data.customer.firstName}`)} · {tt('customer', 'కస్టమర్')} {data.customer.account}
                {data.planEnds && <><br />{tt(`Your plan ${new Date(data.planEnds) < new Date() ? 'ended' : 'ends'} on ${day(data.planEnds)}.`, `మీ ప్లాన్ గడువు: ${day(data.planEnds)}.`)}</>}
              </p>
              {data.waiting && (
                <p className="mt-4 rounded-lg bg-amber-50 p-3 text-sm text-amber-900">
                  {tt(`Your payment of ₹${data.waiting.amount} (${data.waiting.reference}) is being checked. Do not pay it again.`, `మీ ₹${data.waiting.amount} పేమెంట్ (${data.waiting.reference}) చూస్తున్నారు. అదే మళ్ళీ కట్టకండి.`)}
                </p>
              )}
              <ul className="mt-4 divide-y divide-slate-200 border-y border-slate-200">
                {data.items.map((i: PayItem) => (
                  <li key={i.invoiceId || 'plan'} className="flex items-center justify-between gap-3 py-4">
                    <div className="min-w-0">
                      <p className="text-lg font-semibold tabular-nums text-slate-900">₹{Number(i.amount).toLocaleString('en-IN')}</p>
                      <p className="text-sm text-slate-700">{i.label}</p>
                      <p className="text-xs text-slate-500">
                        {i.invoiceId ? `${i.number} · ${tt('due', 'గడువు')} ${day(i.dueDate)}` : tt('Next period, paid in advance', 'తర్వాతి నెల, ముందుగా')}
                      </p>
                      {i.invoiceId && <a className="text-xs font-medium text-brand-700 hover:underline" href={`/api/v1/pay/${token}/invoices/${i.invoiceId}`} target="_blank" rel="noreferrer">{tt('See the bill (PDF)', 'బిల్ చూడండి (PDF)')}</a>}
                    </div>
                    <Button variant={i.invoiceId || !data.unpaidBills ? 'primary' : 'secondary'} onClick={() => setItem(i)}>{tt('Pay', 'కట్టండి')}</Button>
                  </li>
                ))}
              </ul>
              {data.items.length === 0 && <p className="py-6 text-center text-sm text-slate-600">{tt('Nothing to pay now.', 'ఇప్పుడు కట్టాల్సింది ఏమీ లేదు.')}</p>}
              {provider.phone && <p className="mt-4 text-center text-sm text-slate-600">{tt('Questions? Call', 'సందేహాలు ఉంటే కాల్ చేయండి:')} <a className="font-medium text-brand-700" href={`tel:${provider.phone}`}>{provider.phone}</a></p>}
            </>
          ))}
        </div>
      </main>
    </div>
  );
};
