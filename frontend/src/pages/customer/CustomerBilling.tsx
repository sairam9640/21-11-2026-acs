import React, { useEffect, useState } from 'react';
import { Download } from 'lucide-react';
import { Shell } from '../../components/layout/Shell.js';
import { StateWrapper } from '../../components/ui/StateWrapper.js';
import { Card } from '../../components/ui/Card.js';
import { Button } from '../../components/ui/Button.js';
import { Modal } from '../../components/ui/Modal.js';
import { toast } from '../../components/ui/Feedback.js';
import { BillBadge, billState, dayText, modeText, rupees } from '../../components/billing/BillsAndPayments.js';
import { Checkout, type PayItem } from '../../components/billing/Checkout.js';
import { useLanguage } from '../../context/LanguageContext.js';
import { api } from '../../services/api.js';

export const CustomerBilling: React.FC = () => {
  const [data, setData] = useState<any>(null);
  const [invoices, setInvoices] = useState<any[]>([]);
  const [gateways, setGateways] = useState<any[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [items, setItems] = useState<PayItem[]>([]);
  const [waiting, setWaiting] = useState<any>(null);
  const [paying, setPaying] = useState<(PayItem & { changePlanId?: string }) | null>(null);
  const [other, setOther] = useState<{ mode: string; plans: any[] }>({ mode: 'off', plans: [] });
  const [asking, setAsking] = useState('');

  const fetchBillingData = async (silent = false) => {
    if (!silent) setIsLoading(true);
    setError(null);
    try {
      const [homeRes, invRes, gwRes, planRes]: any = await Promise.all([
        api.getCustomerHome(),
        api.getCustomerInvoices(),
        api.getCustomerPaymentGateways(),
        api.get('/customer/plan-options'),
      ]);

      if (!silent) setIsLoading(false);
      if (planRes.success) setOther(planRes);
      if (homeRes.success) setData(homeRes);
      else if (!silent) setError(homeRes.error || 'Failed to fetch billing info');
      if (invRes.success) setInvoices(invRes.invoices || []);
      if (gwRes.success) {
        setGateways(gwRes.gateways || []);
        setItems(gwRes.items || []);
        setWaiting(gwRes.waiting || null);
      }
    } catch (err: any) {
      if (!silent) {
        setIsLoading(false);
        setError(err.message || 'Failed to fetch billing info');
      }
    }
  };

  useEffect(() => {
    fetchBillingData();
  }, []);

  const plan = data?.customer?.plan;
  const { lang } = useLanguage();
  const tt = (en: string, te: string) => (lang === 'te' ? te : en);

  return (
    <Shell
      portalType="customer"
      title="Billing"
      breadcrumbs={[{ label: 'Home', href: '/customer' }, { label: 'Billing & Invoices' }]}
    >
      <StateWrapper isLoading={isLoading && !data} hasData={Boolean(data)} error={error} onRetry={() => fetchBillingData(false)}>
        <div className="space-y-6 max-w-5xl mx-auto pb-12">
          {/* Active Plan Card */}
          <div className="p-6 text-white rounded-xl shadow-card space-y-4 bg-slate-900">
            <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
              <div>
                <span className="text-xs font-semibold text-slate-300">Your plan</span>
                <h2 className="text-2xl font-semibold mt-1">{plan?.name || 'No plan assigned'}</h2>
                <p className="text-xs text-slate-300 font-mono mt-0.5">Account #: {data?.customer?.accountNumber}</p>
              </div>

              {plan?.endDate && <p className="text-sm text-slate-300">{tt('Ends on', 'గడువు')} {dayText(plan.endDate)}</p>}
            </div>
          </div>

          <Card className="overflow-hidden">
            <h3 className="border-b border-slate-100 px-4 py-3 text-sm font-semibold text-slate-900">{tt('To pay', 'కట్టాల్సినవి')}</h3>
            {waiting && (
              <p className="bg-amber-50 px-4 py-3 text-sm text-amber-900">
                {tt(`Your payment of ₹${waiting.amount} (${waiting.reference}) is being checked. Do not pay it again.`, `మీ ₹${waiting.amount} పేమెంట్ (${waiting.reference}) చూస్తున్నారు. అదే మళ్ళీ కట్టకండి.`)}
              </p>
            )}
            <ul className="divide-y divide-slate-100">
              {items.map((item) => (
                <li key={item.invoiceId || 'plan'} className="flex items-center justify-between gap-3 px-4 py-4">
                  <div>
                    <p className="text-lg font-semibold tabular-nums text-slate-900">{rupees(item.amount)}</p>
                    <p className="text-sm text-slate-700">{item.label}</p>
                    <p className="text-xs text-slate-500">{item.invoiceId ? `${item.number} · ${tt('due', 'గడువు')} ${dayText(item.dueDate)}` : tt('Next period, paid in advance', 'తర్వాతి నెల, ముందుగా')}</p>
                  </div>
                  <Button onClick={() => setPaying(item)}>{tt('Pay', 'కట్టండి')}</Button>
                </li>
              ))}
              {items.length === 0 && <li className="px-4 py-6 text-center text-sm text-slate-500">{tt('Nothing to pay now.', 'ఇప్పుడు కట్టాల్సింది ఏమీ లేదు.')}</li>}
            </ul>
          </Card>

          {other.mode !== 'off' && other.plans.length > 0 && (
            <Card className="overflow-hidden">
              <h3 className="border-b border-slate-100 px-4 py-3 text-sm font-semibold text-slate-900">{tt('Change the plan', 'ప్లాన్ మార్చుకోండి')}</h3>
              <ul className="divide-y divide-slate-100">
                {other.plans.map((p) => (
                  <li key={p.id} className="flex items-center justify-between gap-3 px-4 py-4">
                    <div>
                      <p className="text-sm font-semibold text-slate-900">{p.name}</p>
                      <p className="text-sm text-slate-700">{[p.down ? `${p.down} Mbps` : '', p.dataGb ? `${p.dataGb} GB` : '', `${rupees(p.price)} / ${p.days} ${tt('days', 'రోజులు')}`].filter(Boolean).join(' · ')}</p>
                      {p.extraDays > 0 && <p className="text-xs text-emerald-700">{tt(`Your unused days give ${p.extraDays} extra days on this plan.`, `మీ పాత ప్లాన్‌లో మిగిలిన రోజులకు ఇందులో ${p.extraDays} రోజులు అదనంగా వస్తాయి.`)}</p>}
                    </div>
                    {other.mode === 'pay' ? (
                      <Button variant="secondary" disabled={Boolean(waiting)} onClick={() => setPaying({ label: p.name, amount: p.price, changePlanId: p.id })}>{tt('Pay and change', 'కట్టి మార్చుకో')}</Button>
                    ) : (
                      <Button variant="secondary" isLoading={asking === p.id} onClick={async () => {
                        setAsking(p.id);
                        const res: any = await api.post('/customer/plan-request', { planId: p.id });
                        setAsking('');
                        res.success ? toast.success(tt(`We got your request (${res.ticketNumber}). We will call you.`, `మీ రిక్వెస్ట్ అందింది (${res.ticketNumber}). మేము కాల్ చేస్తాం.`)) : toast.error(res.error);
                      }}>{tt('Ask for it', 'ఇది కావాలి')}</Button>
                    )}
                  </li>
                ))}
              </ul>
            </Card>
          )}

          {/* Invoices Ledger */}
          <Card className="overflow-hidden border border-slate-200 bg-white rounded-xl shadow-xs">
            <div className="p-4 border-b border-slate-100 flex items-center justify-between">
              <h3 className="font-semibold text-slate-900 text-sm">Invoices and receipts</h3>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-500 font-semibold ">
                    <th className="py-3 px-4">Invoice #</th>
                    <th className="py-3 px-4">Description</th>
                    <th className="py-3 px-4">Amount</th>
                    <th className="py-3 px-4">Payment Mode</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-4">Date</th>
                    <th className="py-3 px-4 text-right">PDF</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 font-sans">
                  {invoices.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="py-8 text-center text-slate-400 ">
                        No past invoices available.
                      </td>
                    </tr>
                  ) : (
                    invoices.map((inv: any) => {
                      return (
                        <tr key={inv.invoiceId || inv.transactionId} className="hover:bg-slate-50">
                          <td className="py-3 px-4 font-mono font-semibold text-slate-900">{inv.invoiceId}</td>
                          <td className="py-3 px-4 font-semibold text-slate-800">{inv.planName}</td>
                          <td className="py-3 px-4 font-mono font-semibold text-emerald-700">{rupees(inv.amount)}</td>
                          <td className="py-3 px-4 text-slate-600 font-mono">{inv.paymentMode === 'INVOICE' ? '-' : modeText(inv.paymentMode)}</td>
                          <td className="py-3 px-4">
                            <BillBadge state={/success|settled/i.test(String(inv.status)) ? 'paid' : billState(inv.status, inv.dueDate)} />
                          </td>
                          <td className="py-3 px-4 font-mono text-slate-500 text-xs">
                            {dayText(inv.date)}
                          </td>
                          <td className="py-3 px-4 text-right">
                            <button
                              type="button"
                              onClick={async () => {
                                try {
                                  await api.openInvoiceReceipt(
                                    `${inv.receiptUrl || `/api/v1/customer/invoices/${inv.rawInvoiceId || inv.transactionId || inv.invoiceId}/download`}?format=pdf`,
                                    inv.invoiceId
                                  );
                                } catch (err: any) {
                                  toast.error(err?.message || 'Unable to download invoice');
                                }
                              }}
                              className="inline-flex items-center text-xs font-semibold text-brand-700 hover:underline cursor-pointer"
                            >
                              <Download className="w-3.5 h-3.5 mr-1" />
                              PDF
                            </button>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </Card>
        </div>
      </StateWrapper>

      <Modal isOpen={Boolean(paying)} onClose={() => setPaying(null)} title={paying?.changePlanId ? tt('Change your plan', 'ప్లాన్ మార్చుకోండి') : tt('Pay your bill', 'మీ బిల్ కట్టండి')}>
        {paying && (
          <Checkout
            item={paying}
            gateways={gateways}
            provider={data?.customer?.ispName || tt('Your internet provider', 'మీ ఇంటర్నెట్ సంస్థ')}
            prefill={{ name: data?.customer?.fullName, contact: data?.customer?.phone, email: data?.customer?.email }}
            te={lang === 'te'}
            start={(gateway, invoiceId) => api.initiateCustomerPayment({ gateway, invoiceId, changePlanId: paying.changePlanId })}
            reference={(transactionId, reference) => api.submitPaymentReference({ transactionId, reference })}
            check={(transactionId) => api.checkCustomerPayment(transactionId)}
            onBack={() => setPaying(null)}
            onDone={() => { setPaying(null); void fetchBillingData(true); }}
          />
        )}
      </Modal>
    </Shell>
  );
};
