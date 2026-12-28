import React, { useState } from 'react';
import { CheckCircle2 } from 'lucide-react';
import { Button, Input } from '../ui/Button.js';

const loadRazorpay = () =>
  new Promise<void>((resolve, reject) => {
    if ((window as any).Razorpay) return resolve();
    const script = document.createElement('script');
    script.src = 'https://checkout.razorpay.com/v1/checkout.js';
    script.onload = () => resolve();
    script.onerror = () => reject(new Error('Could not open the payment window. Check your internet connection.'));
    document.body.appendChild(script);
  });

export interface PayItem {
  invoiceId?: string;
  number?: string;
  label: string;
  amount: number;
  dueDate?: string;
}

interface Props {
  item: PayItem;
  gateways: Array<{ gateway: string; displayName: string }>;
  provider: string;
  prefill?: Record<string, string | undefined>;
  te: boolean;
  start: (gateway: string, invoiceId?: string) => Promise<any>;
  reference: (transactionId: string, reference: string) => Promise<any>;
  check: (transactionId: string) => Promise<any>;
  onDone: () => void;
  onBack: () => void;
}

/** Paying one bill: the same steps in the customer portal and on the payment link. */
export const Checkout: React.FC<Props> = ({ item, gateways, provider, prefill, te, start, reference, check, onDone, onBack }) => {
  const tt = (en: string, tel: string) => (te ? tel : en);
  const [gateway, setGateway] = useState(gateways[0]?.gateway || '');
  const [order, setOrder] = useState<any>(null);
  const [utr, setUtr] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState<'paid' | 'waiting' | 'checking' | null>(null);
  const amount = `₹${Number(item.amount).toLocaleString('en-IN')}`;

  const waitForMoney = async (transactionId: string) => {
    setResult('checking');
    for (let i = 0; i < 10; i++) {
      const res = await check(transactionId);
      if (res?.paid) {
        setResult('paid');
        return;
      }
      await new Promise((r) => setTimeout(r, 5000));
    }
    setResult('waiting');
  };

  const pay = async () => {
    setBusy(true);
    setError('');
    try {
      const res = await start(gateway, item.invoiceId);
      if (!res?.success) throw new Error(res?.error || tt('Could not start the payment.', 'పేమెంట్ మొదలవలేదు.'));
      if (res.gateway === 'UPI_DIRECT') setOrder(res);
      else {
        await loadRazorpay();
        new (window as any).Razorpay({
          key: res.gatewayData?.razorpayKey,
          order_id: res.orderId,
          amount: Math.round(res.amount * 100),
          currency: 'INR',
          name: provider,
          description: item.label,
          prefill,
          handler: () => void waitForMoney(res.transactionId),
        }).open();
      }
    } catch (err: any) {
      setError(err.message);
    }
    setBusy(false);
  };

  const sendReference = async () => {
    setBusy(true);
    setError('');
    const res = await reference(order.transactionId, utr.trim());
    setBusy(false);
    if (res?.success) setResult('waiting');
    else setError(res?.error || tt('Could not save the number.', 'నంబర్ సేవ్ కాలేదు.'));
  };

  if (result) {
    return (
      <div className="py-4 text-center" role="status">
        {result === 'checking' ? (
          <div className="mx-auto h-9 w-9 animate-spin rounded-full border-2 border-brand-600 border-t-transparent" />
        ) : (
          <CheckCircle2 className={`mx-auto h-11 w-11 ${result === 'paid' ? 'text-emerald-600' : 'text-amber-600'}`} />
        )}
        <p className="mt-3 text-lg font-semibold text-slate-900">
          {result === 'paid' ? tt(`${amount} received. Thank you.`, `${amount} అందింది. ధన్యవాదాలు.`) : result === 'checking' ? tt('Checking your payment', 'మీ పేమెంట్ చూస్తున్నాం') : tt('Waiting for confirmation', 'నిర్ధారణ కోసం చూస్తున్నాం')}
        </p>
        <p className="mx-auto mt-1 max-w-sm text-sm text-slate-600">
          {result === 'paid'
            ? tt('The receipt comes to your WhatsApp.', 'రసీదు మీ WhatsApp కు వస్తుంది.')
            : result === 'checking'
              ? tt('This takes a few seconds. Keep this page open.', 'కొన్ని సెకన్లు పడుతుంది. ఈ పేజీ మూయకండి.')
              : tt(`${provider} will check the payment and confirm it. Do not pay again.`, `${provider} పేమెంట్ చూసి నిర్ధారిస్తారు. మళ్ళీ కట్టకండి.`)}
        </p>
        {result !== 'checking' && <Button className="mt-5" onClick={onDone}>{tt('Done', 'సరే')}</Button>}
      </div>
    );
  }

  if (order) {
    return (
      <div className="space-y-5">
        <div className="flex flex-col items-center gap-3 text-center">
          <a href={order.upiLink} className="inline-flex w-full items-center justify-center rounded-lg bg-brand-600 px-4 py-3 text-base font-medium text-white hover:bg-brand-700 sm:hidden">{tt(`Pay ${amount} in your UPI app`, `UPI యాప్‌లో ${amount} కట్టండి`)}</a>
          <img src={order.qrCodeDataUrl} alt="UPI QR" className="h-48 w-48" />
          <p className="text-sm text-slate-600">{tt('Scan with any UPI app, or pay to', 'ఏ UPI యాప్‌తోనైనా స్కాన్ చేయండి, లేదా దీనికి కట్టండి:')} <strong className="select-all text-slate-900">{order.upiId}</strong></p>
        </div>
        <Input
          label={tt('After paying, enter the UPI reference (UTR) number', 'కట్టాక, UPI రిఫరెన్స్ (UTR) నంబర్ ఇవ్వండి')}
          inputMode="numeric"
          value={utr}
          onChange={(e) => setUtr(e.target.value)}
          helperText={tt('The 12-digit number in your UPI app.', 'మీ UPI యాప్‌లో ఉన్న 12 అంకెల నంబర్.')}
          error={error || undefined}
        />
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={() => { setOrder(null); setError(''); }}>{tt('Back', 'వెనక్కి')}</Button>
          <Button onClick={sendReference} isLoading={busy} disabled={utr.trim().length < 8}>{tt('I have paid', 'కట్టేశాను')}</Button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex items-start justify-between gap-4 rounded-lg bg-slate-50 p-4">
        <div><p className="font-medium text-slate-900">{item.label}</p>{item.number && <p className="text-xs text-slate-500">{item.number}</p>}</div>
        <p className="text-lg font-semibold tabular-nums text-slate-900">{amount}</p>
      </div>
      {gateways.length === 0 ? (
        <p className="text-sm text-slate-600">{tt(`${provider} has not turned on online payment yet. Please contact them.`, `${provider} ఇంకా ఆన్‌లైన్ పేమెంట్ పెట్టలేదు. వారిని సంప్రదించండి.`)}</p>
      ) : (
        <fieldset className="space-y-2">
          <legend className="mb-2 text-sm font-medium text-slate-700">{tt('How do you want to pay?', 'ఎలా కడతారు?')}</legend>
          {gateways.map((g) => (
            <label key={g.gateway} className={`flex cursor-pointer items-center gap-3 rounded-lg border p-3 text-sm font-medium text-slate-900 ${gateway === g.gateway ? 'border-brand-600 bg-brand-50' : 'border-slate-200 hover:bg-slate-50'}`}>
              <input type="radio" name="gateway" checked={gateway === g.gateway} onChange={() => setGateway(g.gateway)} />
              {g.gateway === 'RAZORPAY' ? tt('Card, net banking, UPI or wallet', 'కార్డ్, నెట్ బ్యాంకింగ్, UPI, వాలెట్') : g.displayName}
            </label>
          ))}
        </fieldset>
      )}
      {error && <p role="alert" className="text-sm text-rose-700">{error}</p>}
      <div className="flex justify-end gap-2">
        <Button variant="secondary" onClick={onBack}>{tt('Back', 'వెనక్కి')}</Button>
        <Button onClick={pay} isLoading={busy} disabled={!gateway}>{tt(`Pay ${amount}`, `${amount} కట్టండి`)}</Button>
      </div>
    </div>
  );
};
