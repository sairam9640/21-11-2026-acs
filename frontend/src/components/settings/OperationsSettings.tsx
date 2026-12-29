import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useLanguage } from '../../context/LanguageContext.js';
import { api } from '../../services/api.js';
import { Button, Input } from '../ui/Button.js';
import { toast } from '../ui/Feedback.js';

export const Section: React.FC<{ title: string; help: string; children: React.ReactNode; onSave?: () => void; saving?: boolean; changed?: boolean; saveText?: string; extra?: React.ReactNode }> = ({ title, help, children, onSave, saving, changed, saveText, extra }) => (
  <section className="rounded-xl border border-slate-200 bg-white p-6 shadow-card">
    <h3 className="text-base font-semibold text-slate-900">{title}</h3>
    <p className="mt-0.5 text-sm text-slate-500">{help}</p>
    <div className="mt-5 space-y-4">{children}</div>
    {onSave && (
      <div className="mt-5 flex flex-wrap items-center justify-end gap-2 border-t border-slate-100 pt-4">
        {extra}
        <Button onClick={onSave} isLoading={saving} disabled={!changed}>{saveText || 'Save'}</Button>
      </div>
    )}
  </section>
);

export const Switch: React.FC<{ on: boolean; onChange: (on: boolean) => void; label: string; help?: string; disabled?: boolean; name?: string }> = ({ on, onChange, label, help, disabled, name }) => {
  const id = React.useId();
  return (
    <div className="flex items-start justify-between gap-4">
      <div>
        <label htmlFor={id} className="text-sm font-medium text-slate-900">{label}</label>
        {help && <p className="text-xs text-slate-500">{help}</p>}
      </div>
      <button id={id} type="button" role="switch" aria-label={name} aria-checked={on} disabled={disabled} onClick={() => onChange(!on)} className={`relative mt-0.5 h-6 w-11 shrink-0 rounded-full transition-colors disabled:opacity-50 ${on ? 'bg-brand-600' : 'bg-slate-300'}`}>
        <span className={`absolute left-0.5 top-0.5 h-5 w-5 rounded-full bg-[#fff] shadow transition-transform ${on ? 'translate-x-5' : ''}`} />
      </button>
    </div>
  );
};

/** Bills, reminders, alarms and signal limits of this ISP. */
export const OperationsSettings: React.FC = () => {
  const { lang } = useLanguage();
  const tt = (en: string, te: string) => (lang === 'te' ? te : en);
  const [saved, setSaved] = useState<any>(null);
  const [form, setForm] = useState<any>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState('');

  const load = useCallback(async () => {
    const res: any = await api.getOperationSettings();
    if (!res.success) return setError(res.error || 'Could not load the settings');
    const state = {
      gstin: res.gstin || '',
      billing: res.billing,
      planReminders: res.planReminders,
      reminderDays: String(res.reminderDays),
      dailySummary: res.dailySummary,
      alarms: { ...res.alarms, phones: (res.alarms.phones || []).join(', '), routerOff: undefined },
      routerOff: { ...res.alarms.routerOff, afterMinutes: String(res.alarms.routerOff.afterMinutes) },
      planChange: res.planChange,
      photoToClose: res.photoToClose,
      warningDbm: String(res.opticalLevels.warningDbm),
      criticalDbm: String(res.opticalLevels.criticalDbm),
      payLinksReady: res.payLinksReady,
    };
    setError('');
    setSaved(state);
    setForm(state);
  }, []);
  useEffect(() => {
    void load();
  }, [load]);

  if (error) return <p className="text-sm text-rose-700">{error} <button type="button" className="font-medium underline" onClick={load}>{tt('Try again', 'మళ్ళీ')}</button></p>;
  if (!form) return <div className="h-40 animate-pulse rounded-xl bg-slate-100" />;

  const changed = (...keys: string[]) => keys.some((k) => JSON.stringify(form[k]) !== JSON.stringify(saved[k]));
  const set = (part: any) => setForm({ ...form, ...part });
  const bill = (part: any) => set({ billing: { ...form.billing, ...part } });
  const off = (part: any) => set({ routerOff: { ...form.routerOff, ...part } });
  const alarm = (part: any) => set({ alarms: { ...form.alarms, ...part } });
  const save = async (name: string, keys: string[], changes: Record<string, unknown>) => {
    setBusy(name);
    const res: any = await api.saveOperationSettings(changes);
    setBusy('');
    if (!res.success) return toast.error(res.error);
    // Only this section is saved now; the others keep what was typed
    setSaved((prev: any) => ({ ...prev, ...Object.fromEntries(keys.map((k) => [k, form[k]])) }));
    toast.success(tt('Saved.', 'సేవ్ అయింది.'));
  };
  const saveText = tt('Save', 'సేవ్');

  return (
    <div className="space-y-6">
      <Section
        title={tt('Bills', 'బిల్లులు')}
        help={tt('How invoices are made and sent.', 'ఇన్వాయిస్‌లు ఎలా తయారై వెళ్లాలి.')}
        saveText={saveText}
        saving={busy === 'bills'}
        changed={changed('gstin', 'billing')}
        onSave={() => save('bills', ['gstin', 'billing'], { gstin: form.gstin, billing: { ...form.billing, gstRate: Number(form.billing.gstRate), billDaysBefore: Number(form.billing.billDaysBefore) } })}
      >
        <Switch on={form.billing.sendInvoices} onChange={(v) => bill({ sendInvoices: v })} label={tt('Send every bill and receipt on WhatsApp', 'ప్రతి బిల్, రసీదు WhatsApp లో పంపాలి')} help={tt('The PDF goes out as soon as a bill is made or paid.', 'బిల్ తయారైన, కట్టిన వెంటనే PDF వెళ్తుంది.')} />
        <Switch on={form.billing.autoBill} onChange={(v) => bill({ autoBill: v })} label={tt('Make the next bill by itself', 'తర్వాతి బిల్ దానంతట అదే తయారవ్వాలి')} help={tt('For active customers, before their plan ends.', 'యాక్టివ్ కస్టమర్లకు, ప్లాన్ అయిపోకముందు.')} />
        {form.billing.autoBill && (
          <div className="max-w-xs"><Input type="number" min={1} max={20} label={tt('Days before the plan ends', 'ప్లాన్ అయిపోవడానికి ఎన్ని రోజుల ముందు')} value={form.billing.billDaysBefore} onChange={(e) => bill({ billDaysBefore: e.target.value })} /></div>
        )}
        <Switch on={form.billing.remindUnpaid} onChange={(v) => bill({ remindUnpaid: v })} label={tt('Remind customers about unpaid bills', 'కట్టని బిల్లులు గుర్తు చేయాలి')} help={tt('One day before the due date, then 2 and 7 days after it.', 'గడువుకు 1 రోజు ముందు, తర్వాత 2, 7 రోజులకు.')} />
        <Switch on={form.billing.payLinks} onChange={(v) => bill({ payLinks: v })} label={tt('Put a payment link in messages', 'మెసేజ్‌లలో పేమెంట్ లింక్ పెట్టాలి')} />
        {form.billing.payLinks && !form.payLinksReady && (
          <p className="text-sm text-amber-800">{tt('No link is sent yet: add a UPI ID or Razorpay in', 'ఇంకా లింక్ వెళ్లదు: UPI ID లేదా Razorpay పెట్టండి:')} <Link className="font-medium underline" to="/operator/payments/gateways">{tt('Payment setup', 'చెల్లింపు సెటప్')}</Link>.</p>
        )}
        <div className="grid gap-4 sm:grid-cols-2">
          <Input label={tt('GST number', 'GST నంబర్')} value={form.gstin} maxLength={15} onChange={(e) => set({ gstin: e.target.value.toUpperCase() })} helperText={tt('Without it, bills carry no GST.', 'ఇది లేకపోతే బిల్‌లో GST రాదు.')} />
          {form.gstin && (
            <label className="block text-sm font-medium text-slate-700">
              {tt('GST on the plan price', 'ప్లాన్ ధరపై GST')}
              <select className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm" value={form.billing.gstMode} onChange={(e) => bill({ gstMode: e.target.value })}>
                <option value="included">{tt('The price already includes GST', 'ధరలోనే GST ఉంది')}</option>
                <option value="extra">{tt('GST is added on top', 'ధరపై GST అదనం')}</option>
                <option value="none">{tt('No GST', 'GST వద్దు')}</option>
              </select>
            </label>
          )}
          {form.gstin && form.billing.gstMode !== 'none' && <Input type="number" min={0} max={40} label={tt('GST percent', 'GST శాతం')} value={form.billing.gstRate} onChange={(e) => bill({ gstRate: e.target.value })} />}
          <Input label={tt('Line at the bottom of the bill', 'బిల్ కింద రాసే మాట')} maxLength={300} value={form.billing.note} onChange={(e) => bill({ note: e.target.value })} />
        </div>
      </Section>

      <Section
        title={tt('Plan ending reminders', 'ప్లాన్ గడువు రిమైండర్లు')}
        help={tt('A WhatsApp message each day until the plan ends, with the payment link.', 'ప్లాన్ అయిపోయే వరకు రోజూ WhatsApp మెసేజ్, పేమెంట్ లింక్‌తో.')}
        saveText={saveText}
        saving={busy === 'plan'}
        changed={changed('planReminders', 'reminderDays')}
        onSave={() => save('plan', ['planReminders', 'reminderDays'], { planReminders: form.planReminders, reminderDays: Number(form.reminderDays) })}
      >
        <Switch on={form.planReminders} onChange={(v) => set({ planReminders: v })} label={tt('Send reminders', 'రిమైండర్లు పంపాలి')} help={tt('Between 9 in the morning and 8 in the evening.', 'ఉదయం 9 నుంచి రాత్రి 8 మధ్య.')} />
        {form.planReminders && (
          <div className="max-w-xs"><Input type="number" min={1} max={10} label={tt('Start how many days before', 'ఎన్ని రోజుల ముందు నుంచి')} value={form.reminderDays} onChange={(e) => set({ reminderDays: e.target.value })} /></div>
        )}
      </Section>

      <Section
        title={tt('Network alarms', 'నెట్‌వర్క్ అలారాలు')}
        help={tt('A WhatsApp message to your team when something big stops.', 'పెద్ద సమస్య వస్తే మీ టీమ్‌కు WhatsApp మెసేజ్.')}
        saveText={saveText}
        saving={busy === 'alarms'}
        changed={changed('alarms', 'dailySummary')}
        onSave={() => save('alarms', ['alarms', 'dailySummary'], { dailySummary: form.dailySummary, alarms: { ...form.alarms, phones: form.alarms.phones.split(/[,\n]/).map((x: string) => x.trim()).filter(Boolean) } })}
        extra={
          <Button variant="secondary" isLoading={busy === 'test'} disabled={changed('alarms')} onClick={async () => {
            setBusy('test');
            const res: any = await api.testNetworkAlarm();
            setBusy('');
            res.success ? toast.success(res.message) : toast.error(res.error);
          }}>{tt('Send a test', 'టెస్ట్ పంపండి')}</Button>
        }
      >
        <Switch on={form.alarms.oltDown} onChange={(v) => alarm({ oltDown: v })} label={tt('An OLT cannot be reached', 'OLT అందుబాటులో లేదు')} />
        <Switch on={form.alarms.areaDown} onChange={(v) => alarm({ areaDown: v })} label={tt('Many customers of one area went offline', 'ఒక ఏరియాలో చాలామందికి నెట్ పోయింది')} help={tt('Says whether it looks like a fibre cut or a power cut.', 'ఫైబర్ కట్ లాగా ఉందా, కరెంట్ పోయిందా చెప్తుంది.')} />
        <Switch on={form.alarms.tellCustomers} onChange={(v) => alarm({ tellCustomers: v })} label={tt('Also tell the affected customers', 'ఆ ఏరియా కస్టమర్లకు కూడా చెప్పాలి')} />
        <Switch on={form.dailySummary} onChange={(v) => set({ dailySummary: v })} label={tt('A summary every evening at 8', 'రోజూ రాత్రి 8 కి ఆ రోజు లెక్క')} help={tt('Money received, plans ending, offline routers and complaints.', 'వచ్చిన డబ్బు, అయిపోతున్న ప్లాన్లు, ఆఫ్‌లైన్ రూటర్లు, కంప్లైంట్లు.')} />
        <Input label={tt('Send alarms to these mobile numbers', 'అలారాలు ఈ మొబైల్ నంబర్లకు')} value={form.alarms.phones} onChange={(e) => alarm({ phones: e.target.value })} helperText={tt(`Separate with commas. Empty: the owner (${form.alarms.ownerPhone}).`, `కామాతో వేరు చేయండి. ఖాళీ అయితే: ఓనర్ (${form.alarms.ownerPhone}).`)} />
      </Section>

      <Section
        title={tt('When one customer’s router stays off', 'ఒక కస్టమర్ రూటర్ ఆగిపోయి ఉంటే')}
        help={tt('Nothing is sent until you switch it on here.', 'ఇక్కడ ఆన్ చేసే వరకు ఏదీ వెళ్ళదు.')}
        saveText={saveText}
        saving={busy === 'off'}
        changed={changed('routerOff')}
        onSave={() => save('off', ['routerOff'], { alarms: { routerOff: { ...form.routerOff, afterMinutes: Number(form.routerOff.afterMinutes) } } })}
      >
        <Switch on={form.routerOff.tellTechnician} onChange={(v) => off({ tellTechnician: v })} label={tt('WhatsApp message to the technician', 'టెక్నీషియన్‌కు WhatsApp మెసేజ్')} help={tt('With the likely reason: power, fibre or the router.', 'కారణంతో పాటు: కరెంట్, ఫైబర్ లేదా రూటర్.')} />
        <Switch on={form.routerOff.makeTicket} onChange={(v) => off({ makeTicket: v })} label={tt('Make a complaint by itself for the technician', 'టెక్నీషియన్‌కు కంప్లైంట్ దానంతట అదే తయారవ్వాలి')} />
        <Switch on={form.routerOff.tellCustomer} onChange={(v) => off({ tellCustomer: v })} label={tt('Also message the customer', 'కస్టమర్‌కు కూడా మెసేజ్ పంపాలి')} />
        <div className="max-w-xs"><Input type="number" min={15} max={1440} label={tt('After how many minutes off', 'ఎన్ని నిమిషాలు ఆగి ఉంటే')} value={form.routerOff.afterMinutes} onChange={(e) => off({ afterMinutes: e.target.value })} /></div>
      </Section>

      <Section
        title={tt('Customers and technicians', 'కస్టమర్లు, టెక్నీషియన్లు')}
        help={tt('What they may do in their own app.', 'వారి యాప్‌లో వారు ఏం చేయవచ్చు.')}
        saveText={saveText}
        saving={busy === 'app'}
        changed={changed('planChange', 'photoToClose')}
        onSave={() => save('app', ['planChange', 'photoToClose'], { planChange: form.planChange, photoToClose: form.photoToClose })}
      >
        <label className="block text-sm font-medium text-slate-700">
          {tt('Changing the plan in the customer app', 'కస్టమర్ యాప్‌లో ప్లాన్ మార్చుకోవడం')}
          <select className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm" value={form.planChange} onChange={(e) => set({ planChange: e.target.value })}>
            <option value="off">{tt('Not allowed', 'వద్దు')}</option>
            <option value="ask">{tt('The customer asks, your office decides', 'కస్టమర్ అడుగుతారు, ఆఫీస్ నిర్ణయిస్తుంది')}</option>
            <option value="pay">{tt('The customer pays online and the speed changes by itself', 'ఆన్‌లైన్‌లో కడితే స్పీడ్ దానంతట అదే మారుతుంది')}</option>
          </select>
        </label>
        <Switch on={form.photoToClose} onChange={(v) => set({ photoToClose: v })} label={tt('A photo is needed to close a job', 'పని ముగించాలంటే ఫోటో తప్పనిసరి')} help={tt('Off: the technician may add photos, but does not have to.', 'ఆఫ్ అయితే ఫోటో పెట్టవచ్చు, తప్పనిసరి కాదు.')} />
      </Section>

      <Section
        title={tt('Fibre signal limits', 'ఫైబర్ సిగ్నల్ హద్దులు')}
        help={tt('A signal below these values is shown as weak or bad.', 'దీనికంటే తక్కువ సిగ్నల్ బలహీనం, చెడు అని చూపిస్తుంది.')}
        saveText={saveText}
        saving={busy === 'signal'}
        changed={changed('warningDbm', 'criticalDbm')}
        onSave={() => save('signal', ['warningDbm', 'criticalDbm'], { opticalLevels: { warningDbm: form.warningDbm, criticalDbm: form.criticalDbm } })}
      >
        <div className="grid gap-4 sm:grid-cols-2">
          <Input label={tt('Weak below (dBm)', 'బలహీనం (dBm)')} value={form.warningDbm} onChange={(e) => set({ warningDbm: e.target.value })} />
          <Input label={tt('Bad below (dBm)', 'చెడు (dBm)')} value={form.criticalDbm} onChange={(e) => set({ criticalDbm: e.target.value })} />
        </div>
      </Section>
    </div>
  );
};
