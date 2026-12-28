import React, { useCallback, useEffect, useState } from 'react';
import { Shell } from '../../components/layout/Shell.js';
import { Badge } from '../../components/ui/Badge.js';
import { Button, Input } from '../../components/ui/Button.js';
import { confirmDialog, toast } from '../../components/ui/Feedback.js';
import { Modal } from '../../components/ui/Modal.js';
import { StateWrapper } from '../../components/ui/StateWrapper.js';
import { useLanguage } from '../../context/LanguageContext.js';
import { api } from '../../services/api.js';

type Choice = { id: string; en: string; te: string; many?: boolean; oneRouter?: boolean };
const TRIGGERS: Choice[] = [
  { id: 'OPTICAL_DROP_DETECTED', en: 'The fibre signal of a router drops', te: 'రూటర్ ఫైబర్ సిగ్నల్ పడిపోతే' },
  { id: 'OFFLINE_CLUSTER_DETECTED', en: 'Many routers go offline together', te: 'చాలా రూటర్లు ఒకేసారి ఆఫ్‌లైన్ అయితే', many: true },
  { id: 'ALARM_TRIGGERED', en: 'The network reports an alert', te: 'నెట్‌వర్క్ హెచ్చరిక వస్తే' },
  { id: 'TICKET_CREATED', en: 'A customer complains', te: 'కస్టమర్ కంప్లైంట్ ఇస్తే' },
  { id: 'COMMAND_FAILED', en: 'A change did not reach a router', te: 'రూటర్‌లో మార్పు కాకపోతే' },
];
const ACTIONS: Choice[] = [
  { id: 'SEND_WHATSAPP_NOTIFICATION', en: 'Send a WhatsApp message', te: 'WhatsApp మెసేజ్ పంపు' },
  { id: 'CREATE_TECHNICIAN_JOB', en: 'Give a technician a job', te: 'టెక్నీషియన్‌కు పని ఇవ్వు' },
  { id: 'RUN_REMOTE_DIAGNOSTIC', en: 'Test the line', te: 'లైన్ టెస్ట్ చేయి', oneRouter: true },
  { id: 'REQUEST_APPROVAL', en: 'Ask the admin to approve a restart', te: 'రీస్టార్ట్‌కు అడ్మిన్ అనుమతి అడుగు', oneRouter: true },
  { id: 'AUTO_REBOOT_ONT', en: 'Restart the router', te: 'రూటర్ రీస్టార్ట్ చేయి', oneRouter: true },
];
const EMPTY = { name: '', trigger: 'OFFLINE_CLUSTER_DETECTED', action: 'SEND_WHATSAPP_NOTIFICATION', cooldownMinutes: 60, conditions: { minOpticalDropDb: 3, minOfflineCount: 5 }, actionPayload: { sendTo: 'office', message: '' } };

export const AutomationRules: React.FC = () => {
  const { lang } = useLanguage();
  const te = lang === 'te';
  const tt = (en: string, tel: string) => (te ? tel : en);
  const [rules, setRules] = useState<any[] | null>(null);
  const [logs, setLogs] = useState<any[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [form, setForm] = useState<any>(null);
  const [formError, setFormError] = useState('');
  const [busy, setBusy] = useState('');
  const name = (list: Choice[], id: string) => list.find((x) => x.id === id)?.[te ? 'te' : 'en'] || id;
  const running = (r: any) => Boolean(r.isActive && r.startedAt);

  const load = useCallback(async () => {
    const res: any = await api.getAutomationRules();
    if (!res.success) return setError(res.error || 'Could not load the rules');
    setError(null);
    setRules(res.rules || []);
    setLogs(res.logs || []);
  }, []);
  useEffect(() => {
    void load();
  }, [load]);

  const toggle = async (r: any) => {
    setBusy(r._id);
    const res: any = await api.toggleAutomationRule(r._id);
    setBusy('');
    if (!res.success) return toast.error(res.error);
    void load();
  };
  const save = async () => {
    setBusy('save');
    setFormError('');
    const res: any = await api.saveAutomationRule(form._id, form);
    setBusy('');
    if (!res.success) return setFormError(res.error);
    setForm(null);
    toast.success(tt('Saved.', 'సేవ్ అయింది.'));
    void load();
  };
  const remove = async () => {
    if (!(await confirmDialog({ title: tt(`Delete "${form.name}"?`, `"${form.name}" తీసేయాలా?`), message: tt('It stops working at once.', 'అది వెంటనే ఆగిపోతుంది.'), confirmLabel: tt('Delete', 'తీసేయండి'), danger: true }))) return;
    const res: any = await api.deleteAutomationRule(form._id);
    if (!res.success) return toast.error(res.error);
    setForm(null);
    void load();
  };
  const open = (r?: any) => {
    setFormError('');
    setForm(r ? { ...EMPTY, ...r, conditions: { ...EMPTY.conditions, ...r.conditions }, actionPayload: { ...EMPTY.actionPayload, ...r.actionPayload } } : EMPTY);
  };
  const many = form && TRIGGERS.find((t) => t.id === form.trigger)?.many;
  const select = 'mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm';

  return (
    <Shell portalType="operator" title={tt('Automatic rules', 'ఆటోమేటిక్ నియమాలు')} subtitle={tt('When something happens, the server acts without waiting for you.', 'ఏదైనా జరిగితే, మీరు చూడకముందే సర్వర్ పని చేస్తుంది.')} primaryAction={<Button onClick={() => open()}>{tt('New rule', 'కొత్త నియమం')}</Button>}>
      <StateWrapper isLoading={!rules && !error} hasData={Boolean(rules)} error={rules ? null : error} onRetry={load}>
        <ul className="divide-y divide-slate-100 rounded-xl border border-slate-200 bg-white">
          {rules?.length === 0 && <li className="px-4 py-12 text-center text-sm text-slate-500">{tt('No rules yet. For example: when many routers go offline together, send a WhatsApp message.', 'ఇంకా నియమాలు లేవు. ఉదాహరణ: చాలా రూటర్లు ఒకేసారి ఆఫ్‌లైన్ అయితే, WhatsApp మెసేజ్ పంపు.')}</li>}
          {rules?.map((r) => (
            <li key={r._id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-4">
              <div className="min-w-0">
                <p className="font-medium text-slate-900">{r.name} <Badge variant={running(r) ? 'success' : 'neutral'}>{running(r) ? tt('On', 'ఆన్') : tt('Off', 'ఆఫ్')}</Badge></p>
                <p className="text-sm text-slate-600">{name(TRIGGERS, r.trigger)}: {name(ACTIONS, r.action)}</p>
                <p className="text-xs text-slate-500">{tt(`Worked ${r.executionCount || 0} times`, `${r.executionCount || 0} సార్లు పనిచేసింది`)}</p>
              </div>
              <div className="flex gap-2">
                <Button size="sm" variant="secondary" onClick={() => open(r)}>{tt('Change', 'మార్చండి')}</Button>
                <Button size="sm" variant={running(r) ? 'secondary' : 'success'} isLoading={busy === r._id} onClick={() => toggle(r)}>{running(r) ? tt('Turn off', 'ఆఫ్ చేయండి') : tt('Turn on', 'ఆన్ చేయండి')}</Button>
              </div>
            </li>
          ))}
        </ul>
        <section className="mt-6">
          <h2 className="mb-3 text-base font-semibold">{tt('What the rules did', 'నియమాలు ఏం చేశాయి')}</h2>
          <ul className="divide-y divide-slate-100 rounded-xl border border-slate-200 bg-white">
            {logs.length === 0 && <li className="px-4 py-8 text-center text-sm text-slate-500">{tt('Nothing yet.', 'ఇంకా ఏమీ లేదు.')}</li>}
            {logs.map((log) => (
              <li key={log._id} className="flex flex-wrap items-start justify-between gap-3 px-4 py-3 text-sm">
                <div className="min-w-0"><p className="font-medium text-slate-900">{log.ruleName}</p><p className={log.result === 'FAILED' ? 'text-rose-700' : 'text-slate-600'}>{log.message}</p></div>
                <p className="text-xs text-slate-500">{new Date(log.timestamp).toLocaleString('en-IN', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })}</p>
              </li>
            ))}
          </ul>
        </section>
      </StateWrapper>

      <Modal isOpen={Boolean(form)} onClose={() => setForm(null)} title={form?._id ? tt('Change the rule', 'నియమం మార్చండి') : tt('New rule', 'కొత్త నియమం')}>
        {form && (
          <div className="space-y-4">
            <Input label={tt('Name', 'పేరు')} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
            <label className="block text-sm font-medium text-slate-700">
              {tt('When this happens', 'ఇది జరిగితే')}
              <select className={select} value={form.trigger} onChange={(e) => {
                const trigger = e.target.value;
                const clash = TRIGGERS.find((t) => t.id === trigger)?.many && ACTIONS.find((a) => a.id === form.action)?.oneRouter;
                setForm({ ...form, trigger, ...(clash ? { action: 'SEND_WHATSAPP_NOTIFICATION' } : {}) });
              }}>
                {TRIGGERS.map((t) => <option key={t.id} value={t.id}>{te ? t.te : t.en}</option>)}
              </select>
            </label>
            {form.trigger === 'OPTICAL_DROP_DETECTED' && <Input type="number" min={0.5} max={30} step={0.5} label={tt('Signal drop of at least (dB)', 'కనీసం ఎంత పడిపోతే (dB)')} value={form.conditions.minOpticalDropDb} onChange={(e) => setForm({ ...form, conditions: { ...form.conditions, minOpticalDropDb: e.target.value } })} />}
            {many && <Input type="number" min={2} max={1000} label={tt('At least this many routers', 'కనీసం ఎన్ని రూటర్లు')} value={form.conditions.minOfflineCount} onChange={(e) => setForm({ ...form, conditions: { ...form.conditions, minOfflineCount: e.target.value } })} />}
            <label className="block text-sm font-medium text-slate-700">
              {tt('Do this', 'ఇది చేయి')}
              <select className={select} value={form.action} onChange={(e) => setForm({ ...form, action: e.target.value })}>
                {ACTIONS.filter((a) => !(many && a.oneRouter)).map((a) => <option key={a.id} value={a.id}>{te ? a.te : a.en}</option>)}
              </select>
            </label>
            {form.action === 'SEND_WHATSAPP_NOTIFICATION' && (
              <>
                <label className="block text-sm font-medium text-slate-700">
                  {tt('To whom', 'ఎవరికి')}
                  <select className={select} value={form.actionPayload.sendTo} onChange={(e) => setForm({ ...form, actionPayload: { ...form.actionPayload, sendTo: e.target.value } })}>
                    <option value="office">{tt('The owner', 'ఓనర్‌కు')}</option>
                    <option value="customer">{tt('The affected customers', 'సమస్య ఉన్న కస్టమర్లకు')}</option>
                  </select>
                </label>
                <label className="block text-sm font-medium text-slate-700">
                  {tt('Message (empty: a standard one)', 'మెసేజ్ (ఖాళీ అయితే మామూలు మెసేజ్)')}
                  <textarea rows={3} maxLength={1000} className={select} value={form.actionPayload.message} onChange={(e) => setForm({ ...form, actionPayload: { ...form.actionPayload, message: e.target.value } })} />
                  <span className="mt-1 block text-xs font-normal text-slate-500">{tt('{name} becomes the person, {problem} what happened.', '{name} అంటే పేరు, {problem} అంటే ఏం జరిగింది.')}</span>
                </label>
              </>
            )}
            <Input type="number" min={5} label={tt('Not again for the same place within (minutes)', 'అదే చోట మళ్ళీ ఎన్ని నిమిషాల తర్వాత')} value={form.cooldownMinutes} onChange={(e) => setForm({ ...form, cooldownMinutes: e.target.value })} />
            {formError && <p role="alert" className="text-sm text-rose-700">{formError}</p>}
            <div className="flex justify-end gap-2">
              {form._id && <Button className="mr-auto" variant="ghost" onClick={remove}>{tt('Delete', 'తీసేయండి')}</Button>}
              <Button variant="secondary" onClick={() => setForm(null)}>{tt('Close', 'మూసేయండి')}</Button>
              <Button isLoading={busy === 'save'} onClick={save}>{tt('Save', 'సేవ్')}</Button>
            </div>
          </div>
        )}
      </Modal>
    </Shell>
  );
};
