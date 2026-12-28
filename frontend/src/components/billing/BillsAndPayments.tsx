import React, { useState } from 'react';
import { Ban, CreditCard, Download, FilePlus2, Link2, Send } from 'lucide-react';
import { useLanguage } from '../../context/LanguageContext.js';
import { api } from '../../services/api.js';
import { copyToClipboard } from '../../utils/clipboard.js';
import { Badge } from '../ui/Badge.js';
import { Button, Input } from '../ui/Button.js';
import { Card } from '../ui/Card.js';
import { toast } from '../ui/Feedback.js';
import { Modal } from '../ui/Modal.js';

export const rupees = (n: unknown) => `₹${Number(n || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;
export const dayText = (d?: string | null) => (d ? new Date(d).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }) : '-');

/** ISSUED and PENDING bills become "due" or "overdue" by their date. */
export const billState = (status?: string, dueDate?: string): string => {
  const s = String(status || '').toUpperCase();
  if (s === 'PAID') return 'paid';
  if (s === 'CANCELLED' || s === 'VOID') return 'cancelled';
  if (s === 'ISSUED' || s === 'PENDING') return dueDate && new Date(dueDate) < new Date() ? 'overdue' : 'due';
  return String(status || '').toLowerCase();
};

const STATES: Record<string, { en: string; te: string; variant: 'success' | 'warning' | 'danger' | 'neutral' | 'info' }> = {
  paid: { en: 'Paid', te: 'కట్టారు', variant: 'success' },
  due: { en: 'To pay', te: 'కట్టాలి', variant: 'warning' },
  overdue: { en: 'Late', te: 'గడువు దాటింది', variant: 'danger' },
  cancelled: { en: 'Cancelled', te: 'రద్దు', variant: 'neutral' },
  checking: { en: 'Checking payment', te: 'పేమెంట్ చూస్తున్నాం', variant: 'info' },
  refunded: { en: 'Money returned', te: 'డబ్బు తిరిగిచ్చారు', variant: 'neutral' },
};
export const BillBadge: React.FC<{ state: string }> = ({ state }) => {
  const { lang } = useLanguage();
  const known = STATES[state];
  return <Badge variant={known?.variant || 'neutral'}>{known ? known[lang === 'te' ? 'te' : 'en'] : state || '-'}</Badge>;
};

const MODES: Record<string, string> = { CASH: 'Cash', UPI: 'UPI', UPI_DIRECT: 'UPI', RAZORPAY: 'Razorpay', BANK_TRANSFER: 'Bank transfer', CARD: 'Card', CHEQUE: 'Cheque', CASH_OFFLINE: 'Cash' };
export const modeText = (mode?: string) => (mode ? MODES[mode] || mode.replace(/_/g, ' ') : '');

export interface BillLike {
  invoiceId?: string;
  invoiceNumber?: string;
  amount: number;
  state: string;
  receiptUrl?: string;
}

/** What can be done with one bill. The same on every page that shows bills. */
export const BillActions: React.FC<{ bill: BillLike; onChanged: () => void }> = ({ bill, onChanged }) => {
  const { lang } = useLanguage();
  const tt = (en: string, te: string) => (lang === 'te' ? te : en);
  const [ask, setAsk] = useState<'pay' | 'cancel' | null>(null);
  const [busy, setBusy] = useState('');
  const [mode, setMode] = useState('CASH');
  const [reference, setReference] = useState('');
  const [reason, setReason] = useState('');
  const open = bill.state === 'due' || bill.state === 'overdue';
  const id = bill.invoiceId;

  const run = async (name: string, work: () => Promise<any>, done: string) => {
    setBusy(name);
    const res = await work();
    setBusy('');
    if (!res?.success) return toast.error(res?.error || tt('It did not work. Please try again.', 'కుదరలేదు. మళ్ళీ ప్రయత్నించండి.'));
    toast.success(res.message || done);
    setAsk(null);
    onChanged();
  };
  const download = async () => {
    try {
      await api.openInvoiceReceipt(`${bill.receiptUrl || `/api/v1/operator/billing/invoices/${encodeURIComponent(id || '')}/download`}?format=pdf`, bill.invoiceNumber);
    } catch (err: any) {
      toast.error(err?.message || tt('The PDF could not be opened.', 'PDF తెరవలేకపోయాం.'));
    }
  };

  return (
    <div className="flex flex-wrap justify-end gap-1.5">
      {open && id && <Button size="sm" variant="success" onClick={() => setAsk('pay')}>{tt('Paid', 'కట్టారు')}</Button>}
      {(id || bill.receiptUrl) && (
        <Button size="sm" variant="secondary" onClick={download} title={tt('Open the PDF', 'PDF తెరవండి')}><Download className="mr-1 h-3.5 w-3.5" />PDF</Button>
      )}
      {id && bill.state !== 'cancelled' && (
        <Button size="sm" variant="secondary" isLoading={busy === 'send'} onClick={() => run('send', () => api.sendInvoice(id), 'Sent')} title={tt('Send on WhatsApp', 'WhatsApp లో పంపండి')}>
          <Send className="mr-1 h-3.5 w-3.5" />{tt('Send', 'పంపండి')}
        </Button>
      )}
      {open && id && (
        <Button size="sm" variant="ghost" onClick={() => setAsk('cancel')} aria-label={tt('Cancel this bill', 'ఈ బిల్ రద్దు')} title={tt('Cancel this bill', 'ఈ బిల్ రద్దు')}><Ban className="h-3.5 w-3.5" /></Button>
      )}

      <Modal isOpen={ask === 'pay'} onClose={() => setAsk(null)} title={tt(`${rupees(bill.amount)} received?`, `${rupees(bill.amount)} అందిందా?`)} subtitle={bill.invoiceNumber}>
        <div className="space-y-4 text-left">
          <label className="block text-sm font-medium text-slate-700">
            {tt('How was it paid?', 'ఎలా కట్టారు?')}
            <select value={mode} onChange={(e) => setMode(e.target.value)} className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm">
              {['CASH', 'UPI', 'BANK_TRANSFER', 'CARD', 'CHEQUE'].map((m) => <option key={m} value={m}>{modeText(m)}</option>)}
            </select>
          </label>
          <Input label={tt('Payment number (if there is one)', 'పేమెంట్ నంబర్ (ఉంటే)')} value={reference} onChange={(e) => setReference(e.target.value)} />
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setAsk(null)}>{tt('Close', 'మూసేయండి')}</Button>
            <Button variant="success" isLoading={busy === 'pay'} onClick={() => run('pay', () => api.settleInvoice(id!, { paymentMethod: mode, transactionReference: reference.trim() || undefined }), tt('Payment saved.', 'పేమెంట్ సేవ్ అయింది.'))}>
              {tt('Save payment', 'పేమెంట్ సేవ్ చేయండి')}
            </Button>
          </div>
        </div>
      </Modal>
      <Modal isOpen={ask === 'cancel'} onClose={() => setAsk(null)} title={tt('Cancel this bill?', 'ఈ బిల్ రద్దు చేయాలా?')} subtitle={`${bill.invoiceNumber} · ${rupees(bill.amount)}`}>
        <div className="space-y-4 text-left">
          <Input label={tt('Why?', 'ఎందుకు?')} value={reason} onChange={(e) => setReason(e.target.value)} helperText={tt('The bill stays in the list as cancelled.', 'బిల్ లిస్ట్‌లో "రద్దు" అని ఉంటుంది.')} />
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setAsk(null)}>{tt('Keep it', 'ఉంచండి')}</Button>
            <Button variant="danger" disabled={!reason.trim()} isLoading={busy === 'cancel'} onClick={() => run('cancel', () => api.cancelInvoice(id!, reason.trim()), 'Cancelled')}>{tt('Cancel bill', 'బిల్ రద్దు')}</Button>
          </div>
        </div>
      </Modal>
    </div>
  );
};

interface Props {
  customerId: string;
  history: any[];
  summary?: any;
  onRecordPayment: () => void;
  onChanged: () => void;
}

export const BillsAndPayments: React.FC<Props> = ({ customerId, history, summary, onRecordPayment, onChanged }) => {
  const { lang } = useLanguage();
  const tt = (en: string, te: string) => (lang === 'te' ? te : en);
  const [form, setForm] = useState<{ kind: 'plan' | 'other'; description: string; amount: string } | null>(null);
  const [busy, setBusy] = useState('');
  const [date, setDate] = useState<string | null>(null);

  const makeBill = async () => {
    if (!form) return;
    setBusy('bill');
    const res: any = await api.generateInvoice({
      customerId,
      ...(form.kind === 'other' ? { description: form.description.trim(), amount: Number(form.amount) } : {}),
    });
    setBusy('');
    if (!res.success) return toast.error(res.error);
    const number = res.invoice?.invoiceNumber;
    if (res.sent) toast.success(tt(`${number} made and sent on WhatsApp.`, `${number} తయారైంది, WhatsApp లో వెళ్లింది.`));
    else if (res.sendProblem) toast.error(tt(`${number} is made, but WhatsApp did not send it: ${res.sendProblem}`, `${number} తయారైంది, కానీ WhatsApp లో వెళ్లలేదు: ${res.sendProblem}`));
    else toast.success(tt(`${number} made.`, `${number} తయారైంది.`));
    setForm(null);
    onChanged();
  };
  const copyLink = async () => {
    setBusy('link');
    const res: any = await api.getPayLink(customerId);
    setBusy('');
    if (!res.success) return toast.error(res.error);
    await copyToClipboard(res.url);
    toast.success(tt('Payment link copied.', 'పేమెంట్ లింక్ కాపీ అయింది.'));
  };
  const saveDate = async () => {
    setBusy('date');
    const res: any = await api.updateCustomer(customerId, { connectedOn: date || null });
    setBusy('');
    if (!res.success) return toast.error(res.error);
    setDate(null);
    onChanged();
  };

  const facts: Array<[string, React.ReactNode, string?]> = [
    [
      tt('Connection since', 'కనెక్షన్ ఎప్పటి నుంచి'),
      <button key="since" type="button" className="underline decoration-dotted underline-offset-4 hover:text-brand-700" title={tt('Change the date', 'తేదీ మార్చండి')} onClick={() => setDate(String(summary?.connectedOn || '').slice(0, 10))}>
        {dayText(summary?.connectedOn)}
      </button>,
      summary && !summary.connectedOnKnown ? tt('Day the record was made', 'రికార్డ్ పెట్టిన రోజు') : undefined,
    ],
    [tt('Plan ends', 'ప్లాన్ గడువు'), dayText(summary?.planEnds)],
    [tt('First payment', 'మొదటి పేమెంట్'), dayText(summary?.firstPayment)],
    [tt('Last payment', 'చివరి పేమెంట్'), dayText(summary?.lastPayment)],
    [tt('Paid in total', 'మొత్తం కట్టింది'), rupees(summary?.paidTotal), tt(`${summary?.paidCount || 0} payments`, `${summary?.paidCount || 0} సార్లు`)],
    [tt('Still to pay', 'బాకీ'), <span key="due" className={summary?.unpaidTotal > 0 ? 'text-rose-700' : ''}>{rupees(summary?.unpaidTotal)}</span>, summary?.unpaidCount ? tt(`${summary.unpaidCount} bills`, `${summary.unpaidCount} బిల్లులు`) : undefined],
    [tt('Paid on time', 'టైమ్‌కు కట్టింది'), `${summary?.paidOnTime || 0}`, tt(`${summary?.paidLate || 0} times late`, `${summary?.paidLate || 0} సార్లు ఆలస్యం`)],
  ];

  return (
    <Card className="overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-5 py-4">
        <h3 className="text-base font-semibold text-slate-900">{tt('Bills and payments', 'బిల్లులు, పేమెంట్లు')}</h3>
        <div className="flex flex-wrap gap-2">
          <Button size="sm" variant="secondary" isLoading={busy === 'link'} onClick={copyLink}><Link2 className="mr-1.5 h-3.5 w-3.5" />{tt('Copy payment link', 'పేమెంట్ లింక్ కాపీ')}</Button>
          <Button size="sm" variant="secondary" onClick={() => setForm({ kind: 'plan', description: '', amount: '' })}><FilePlus2 className="mr-1.5 h-3.5 w-3.5" />{tt('Make a bill', 'బిల్ చేయండి')}</Button>
          <Button size="sm" onClick={onRecordPayment}><CreditCard className="mr-1.5 h-3.5 w-3.5" />{tt('Record payment', 'పేమెంట్ నమోదు')}</Button>
        </div>
      </div>

      {summary && (
        <dl className="grid grid-cols-2 gap-x-6 gap-y-4 border-b border-slate-200 px-5 py-4 sm:grid-cols-4 lg:grid-cols-7">
          {facts.map(([label, value, small]) => (
            <div key={label}>
              <dt className="text-xs text-slate-500">{label}</dt>
              <dd className="mt-0.5 text-sm font-semibold text-slate-900">{value}</dd>
              {small && <dd className="text-xs text-slate-500">{small}</dd>}
            </div>
          ))}
        </dl>
      )}

      <div className="overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-slate-200 bg-slate-50 text-xs text-slate-500">
            <tr>
              {[tt('Bill', 'బిల్'), tt('Made on', 'తయారైన రోజు'), tt('Due', 'గడువు'), tt('Paid on', 'కట్టిన రోజు'), tt('Amount', 'మొత్తం'), tt('State', 'స్థితి')].map((h) => <th key={h} className="px-4 py-3 font-medium">{h}</th>)}
              <th className="px-4 py-3" />
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {history.length === 0 && (
              <tr><td colSpan={7} className="px-4 py-10 text-center text-slate-500">{tt('No bills yet. Make the first one with "Make a bill".', 'ఇంకా బిల్లులు లేవు. "బిల్ చేయండి" నొక్కి మొదటిది చేయండి.')}</td></tr>
            )}
            {history.map((b) => (
              <tr key={b.invoiceId || b.referenceNumber} className="align-top">
                <td className="px-4 py-3">
                  <p className="font-medium text-slate-900">{b.invoiceNumber || b.referenceNumber}</p>
                  <p className="max-w-xs text-xs text-slate-500">{b.description}{b.periodStart ? ` · ${dayText(b.periodStart)} - ${dayText(b.periodEnd)}` : ''}</p>
                </td>
                <td className="whitespace-nowrap px-4 py-3">
                  {dayText(b.date)}
                  {b.invoiceId && b.status !== 'cancelled' && (
                    <p className={`text-xs ${b.sendProblem ? 'text-rose-700' : 'text-slate-500'}`} title={b.sendProblem || undefined}>
                      {b.sentAt || b.receiptSentAt ? tt('Sent on WhatsApp', 'WhatsApp లో వెళ్లింది') : b.sendProblem ? tt('Not sent', 'వెళ్లలేదు') : ''}
                    </p>
                  )}
                </td>
                <td className="whitespace-nowrap px-4 py-3">
                  {dayText(b.dueDate)}
                  {b.daysLate > 0 && <p className="text-xs text-rose-700">{tt(`${b.daysLate} days late`, `${b.daysLate} రోజులు ఆలస్యం`)}</p>}
                </td>
                <td className="whitespace-nowrap px-4 py-3">
                  {dayText(b.paidAt)}
                  {b.paidAt && b.paymentMode && <p className="text-xs text-slate-500">{modeText(b.paymentMode)}</p>}
                </td>
                <td className="whitespace-nowrap px-4 py-3 font-semibold tabular-nums text-slate-900">{rupees(b.amount)}</td>
                <td className="px-4 py-3"><BillBadge state={b.status} />{b.cancelReason && <p className="mt-1 text-xs text-slate-500">{b.cancelReason}</p>}</td>
                <td className="px-4 py-3"><BillActions bill={{ ...b, state: b.status }} onChanged={onChanged} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <Modal isOpen={Boolean(form)} onClose={() => setForm(null)} title={tt('Make a bill', 'బిల్ చేయండి')} subtitle={tt('The customer gets the PDF on WhatsApp at once.', 'కస్టమర్‌కు PDF వెంటనే WhatsApp లో వెళ్తుంది.')}>
        {form && (
          <div className="space-y-4">
            {([['plan', tt('Next period of the plan', 'ప్లాన్ తర్వాతి నెల'), tt('Paying it extends the plan.', 'కడితే ప్లాన్ పొడుగుతుంది.')], ['other', tt('Something else', 'వేరే ఖర్చు'), tt('Installation, router, cable, repair.', 'ఇన్‌స్టలేషన్, రూటర్, కేబుల్, రిపేర్.')]] as const).map(([kind, label, help]) => (
              <label key={kind} className={`flex cursor-pointer gap-3 rounded-lg border p-3 text-sm ${form.kind === kind ? 'border-brand-600 bg-brand-50' : 'border-slate-200'}`}>
                <input type="radio" name="bill-kind" checked={form.kind === kind} onChange={() => setForm({ ...form, kind })} />
                <span><span className="block font-medium text-slate-900">{label}</span><span className="text-xs text-slate-500">{help}</span></span>
              </label>
            ))}
            {form.kind === 'other' && (
              <div className="grid gap-3 sm:grid-cols-[1fr_9rem]">
                <Input label={tt('What for', 'దేనికి')} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
                <Input label={tt('Amount (₹)', 'మొత్తం (₹)')} type="number" min={1} value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} />
              </div>
            )}
            <div className="flex justify-end gap-2">
              <Button variant="secondary" onClick={() => setForm(null)}>{tt('Close', 'మూసేయండి')}</Button>
              <Button isLoading={busy === 'bill'} disabled={form.kind === 'other' && (!form.description.trim() || !(Number(form.amount) > 0))} onClick={makeBill}>{tt('Make and send', 'చేసి పంపండి')}</Button>
            </div>
          </div>
        )}
      </Modal>
      <Modal isOpen={date !== null} onClose={() => setDate(null)} title={tt('Connection since', 'కనెక్షన్ ఎప్పటి నుంచి')}>
        <div className="space-y-4">
          <Input type="date" label={tt('First day of the connection', 'కనెక్షన్ మొదలైన రోజు')} value={date || ''} max={new Date().toISOString().slice(0, 10)} onChange={(e) => setDate(e.target.value)} />
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setDate(null)}>{tt('Close', 'మూసేయండి')}</Button>
            <Button isLoading={busy === 'date'} onClick={saveDate}>{tt('Save', 'సేవ్')}</Button>
          </div>
        </div>
      </Modal>
    </Card>
  );
};
