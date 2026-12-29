import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Shell } from '../../components/layout/Shell.js';
import { Section, Switch } from '../../components/settings/OperationsSettings.js';
import { Badge } from '../../components/ui/Badge.js';
import { Button, Input } from '../../components/ui/Button.js';
import { confirmDialog, toast } from '../../components/ui/Feedback.js';
import { Modal } from '../../components/ui/Modal.js';
import { StateWrapper } from '../../components/ui/StateWrapper.js';
import { Tabs } from '../../components/ui/Tabs.js';
import { useAuth } from '../../context/AuthContext.js';
import { useLanguage } from '../../context/LanguageContext.js';
import { api } from '../../services/api.js';
import { copyToClipboard } from '../../utils/clipboard.js';

const REASONS: Record<string, [string, string]> = {
  UNKNOWN_NAME: ['No customer has this PPPoE name', 'ఈ PPPoE పేరుతో కస్టమర్ లేరు'],
  NAME_USED_TWICE: ['Two customers have this PPPoE name', 'ఇద్దరు కస్టమర్లకు ఇదే PPPoE పేరు ఉంది'],
  NO_PASSWORD_SAVED: ['The PPPoE password is not saved in the customer', 'కస్టమర్ దగ్గర PPPoE పాస్‌వర్డ్ సేవ్ కాలేదు'],
  WRONG_PASSWORD: ['Wrong PPPoE password in the router', 'రూటర్‌లో PPPoE పాస్‌వర్డ్ తప్పు'],
  METHOD_NOT_SUPPORTED: ['Allow pap, chap or mschap2 in the MikroTik PPPoE server', 'MikroTik PPPoE సర్వర్‌లో pap, chap లేదా mschap2 పెట్టండి'],
  BLOCKED: ['This customer is blocked', 'ఈ కస్టమర్‌ను ఆపేశారు'],
  PLAN_ENDED: ['The plan has ended', 'ప్లాన్ అయిపోయింది'],
};
const NAS_PROBLEMS: Record<string, [string, string]> = {
  WRONG_SECRET: ['The secret in the MikroTik is wrong. Paste the commands again.', 'MikroTik లో secret తప్పు. కమాండ్లు మళ్ళీ పెట్టండి.'],
  NOT_SIGNED: ['Its RouterOS is too old to sign requests. Update it, or allow unsigned requests here.', 'దీని RouterOS పాతది. అప్‌డేట్ చేయండి, లేదా ఇక్కడ "సంతకం లేని" వాటిని అనుమతించండి.'],
};
const ago = (d: string | undefined, te: boolean) => {
  if (!d) return te ? 'ఇంకా రాలేదు' : 'never';
  const min = Math.round((Date.now() - new Date(d).getTime()) / 60000);
  if (min < 2) return te ? 'ఇప్పుడే' : 'just now';
  if (min < 120) return te ? `${min} నిమిషాల క్రితం` : `${min} min ago`;
  return new Date(d).toLocaleString('en-IN', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' });
};
const gb = (n: number) => (n >= 1e9 ? `${(n / 1e9).toFixed(1)} GB` : `${Math.round((n || 0) / 1e6)} MB`);

/** PPPoE sign-in through this server: who is online, and what happens when a plan ends. */
export const Radius: React.FC = () => {
  const { lang } = useLanguage();
  const te = lang === 'te';
  const tt = (en: string, tel: string) => (te ? tel : en);
  const { user, isImpersonating } = useAuth();
  const admin = isImpersonating || user?.role === 'operator_admin' || user?.role === 'super_admin';
  const [tab, setTab] = useState('setup');
  const [data, setData] = useState<any>(null);
  const [error, setError] = useState<string | null>(null);
  const [rules, setRules] = useState<any>(null);
  const [form, setForm] = useState<any>(null);
  const [formError, setFormError] = useState('');
  const [setup, setSetup] = useState<any>(null);
  const [busy, setBusy] = useState('');
  const [sessions, setSessions] = useState<any>(null);
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);

  const load = useCallback(async () => {
    const res: any = await api.radius();
    if (!res.success) return setError(res.error || 'Could not load');
    setError(null);
    setData(res);
    setRules((prev: any) => prev || res.settings);
  }, []);
  const loadSessions = useCallback(async () => {
    const res: any = await api.radius(`/sessions?page=${page}&search=${encodeURIComponent(search.trim())}`);
    if (res.success) setSessions(res);
    else toast.error(res.error);
  }, [page, search]);
  useEffect(() => {
    void load();
    const timer = setInterval(load, 30_000);
    return () => clearInterval(timer);
  }, [load]);
  useEffect(() => {
    if (tab !== 'online') return;
    const timer = setTimeout(loadSessions, 300);
    return () => clearTimeout(timer);
  }, [tab, loadSessions]);

  const saveRules = async () => {
    setBusy('rules');
    const body = { ...rules, graceDays: Number(rules.graceDays), limitKbps: Number(rules.limitKbps) };
    let res: any = await api.radius('/settings', body, 'PUT');
    if (res.code === 'CONFIRM_CUT') {
      const sure = await confirmDialog({
        title: tt(`${res.count} customers are affected now`, `ఇప్పుడే ${res.count} కస్టమర్లపై ప్రభావం`),
        message: rules.whenExpired === 'stop'
          ? tt('Their plan has ended. Their internet stops within a minute, until they pay.', 'వారి ప్లాన్ అయిపోయింది. ఒక నిమిషంలో వారి ఇంటర్నెట్ ఆగుతుంది, కట్టే వరకు రాదు.')
          : tt('Their plan has ended. Their internet becomes slow within a minute, until they pay.', 'వారి ప్లాన్ అయిపోయింది. ఒక నిమిషంలో వారి ఇంటర్నెట్ స్లో అవుతుంది, కట్టే వరకు అలాగే ఉంటుంది.'),
        confirmLabel: tt('Turn it on', 'ఆన్ చేయండి'),
        danger: true,
      });
      res = sure ? await api.radius('/settings', { ...body, confirmCount: res.count }, 'PUT') : null;
    }
    setBusy('');
    if (!res) return;
    if (!res.success) return toast.error(res.error);
    setRules(res.settings);
    toast.success(tt('Saved.', 'సేవ్ అయింది.'));
    void load();
  };
  const showSetup = async (id: string) => {
    const res: any = await api.radius(`/nas/${id}/setup`, {});
    res.success ? setSetup(res) : toast.error(res.error);
  };
  const saveNas = async () => {
    setBusy('nas');
    setFormError('');
    const res: any = await api.radius(form._id ? `/nas/${form._id}` : '/nas', form, form._id ? 'PUT' : 'POST');
    setBusy('');
    if (!res.success) return setFormError(res.error);
    const isNew = !form._id;
    setForm(null);
    await load();
    if (isNew) await showSetup(res.nas._id);
  };
  const removeNas = async () => {
    if (!(await confirmDialog({ title: tt(`Remove ${form.name}?`, `${form.name} తీసేయాలా?`), message: tt('Customers on it cannot sign in through this server any more.', 'దానిపై ఉన్న కస్టమర్లు ఇక ఈ సర్వర్ ద్వారా కనెక్ట్ కాలేరు.'), confirmLabel: tt('Remove', 'తీసేయండి'), danger: true }))) return;
    const res: any = await api.radius(`/nas/${form._id}`, undefined, 'DELETE');
    if (!res.success) return toast.error(res.error);
    setForm(null);
    void load();
  };
  const disconnect = async (s: any) => {
    setBusy(s._id);
    const res: any = await api.radius(`/sessions/${s._id}/disconnect`, {});
    setBusy('');
    res.success ? toast.success(tt('Disconnected. The router signs in again by itself.', 'డిస్‌కనెక్ట్ అయింది. రూటర్ మళ్ళీ తనే కనెక్ట్ అవుతుంది.')) : toast.error(res.error);
    void loadSessions();
  };

  const c = data?.counts;
  const changed = JSON.stringify(rules) !== JSON.stringify(data?.settings);
  return (
    <Shell portalType="operator" title={tt('PPPoE sign-in (RADIUS)', 'PPPoE లాగిన్ (RADIUS)')} subtitle={tt('Your MikroTik asks this server who may go online.', 'ఎవరికి నెట్ ఇవ్వాలో మీ MikroTik ఈ సర్వర్‌ను అడుగుతుంది.')}>
      <StateWrapper isLoading={!data && !error} hasData={Boolean(data)} error={data ? null : error} onRetry={load}>
        {data && (
          <>
            {(!data.server.auth || data.server.problem) && <p role="alert" className="rounded-lg bg-rose-50 p-4 text-sm text-rose-900">{tt('Sign-in is not running on the server.', 'సర్వర్‌లో RADIUS నడవడం లేదు.')} {data.server.problem}</p>}
            <p className="text-sm text-slate-700">
              <strong className="text-slate-900">{c.online}</strong> {tt('online now', 'ఇప్పుడు ఆన్‌లైన్')}
              {c.limited > 0 && <>, {c.limited} {tt('of them slowed down', 'స్లో చేయబడ్డారు')}</>}. {tt(`${c.ready} of ${c.customers} customers have a PPPoE name and password saved here.`, `${c.customers} లో ${c.ready} మందికి PPPoE పేరు, పాస్‌వర్డ్ ఇక్కడ ఉన్నాయి.`)}
            </p>
            <Tabs activeTab={tab} onChange={setTab} tabs={[
              { id: 'setup', label: tt('Setup', 'సెటప్') },
              { id: 'online', label: tt('Online customers', 'ఆన్‌లైన్ కస్టమర్లు') },
              { id: 'refused', label: tt('Refused', 'తిరస్కరించినవి'), count: data.refusals.length },
            ]} />

            {tab === 'setup' && (
              <div className="grid items-start gap-6 xl:grid-cols-2">
                <Section title={tt('MikroTik routers', 'MikroTik రూటర్లు')} help={tt('Each PPPoE server that asks this server.', 'ఈ సర్వర్‌ను అడిగే ప్రతి PPPoE సర్వర్.')}>
                  <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200">
                    {data.nas.map((n: any) => (
                      <li key={n._id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
                        <div className="min-w-0">
                          <p className="text-sm font-medium text-slate-900">{n.name} {!n.active && <Badge variant="neutral">{tt('Off', 'ఆఫ్')}</Badge>}</p>
                          <p className="text-xs text-slate-500">{n.ip} · {tt('last heard', 'చివరిగా')} {ago(n.lastSeenAt, te)}</p>
                          {n.lastProblem && <p className="text-xs text-rose-700">{NAS_PROBLEMS[n.lastProblem]?.[te ? 1 : 0] || n.lastProblem}</p>}
                        </div>
                        {admin && (
                          <div className="flex gap-1.5">
                            <Button size="sm" variant="secondary" onClick={() => showSetup(n._id)}>{tt('Commands', 'కమాండ్లు')}</Button>
                            <Button size="sm" variant="secondary" onClick={() => { setFormError(''); setForm({ ...n }); }}>{tt('Change', 'మార్చండి')}</Button>
                          </div>
                        )}
                      </li>
                    ))}
                    {data.nas.length === 0 && <li className="px-4 py-6 text-center text-sm text-slate-500">{tt('No MikroTik yet. Add one and paste the commands into it.', 'ఇంకా MikroTik లేదు. ఒకటి చేర్చి, వచ్చే కమాండ్లు దానిలో పెట్టండి.')}</li>}
                  </ul>
                  {admin && <Button variant="secondary" onClick={() => { setFormError(''); setForm({ name: '', ip: '', coaPort: 3799, allowUnsigned: false, active: true }); }}>{tt('Add a MikroTik', 'MikroTik చేర్చండి')}</Button>}
                  {(c.noName > 0 || c.noPassword > 0) && (
                    <p className="text-sm text-amber-800">
                      {tt(`${c.noName} customers have no PPPoE name and ${c.noPassword} have no password here. They cannot connect through RADIUS until you add it.`, `${c.noName} మందికి PPPoE పేరు, ${c.noPassword} మందికి పాస్‌వర్డ్ ఇక్కడ లేవు. అవి పెట్టే వరకు వారు RADIUS ద్వారా కనెక్ట్ కాలేరు.`)}
                    </p>
                  )}
                </Section>

                {rules && (
                  <Section title={tt('When a plan ends', 'ప్లాన్ అయిపోయినప్పుడు')} help={tt('After a payment full internet returns by itself within a minute.', 'కట్టగానే ఒక నిమిషంలో పూర్తి ఇంటర్నెట్ దానంతట అదే వస్తుంది.')} onSave={admin ? saveRules : undefined} saving={busy === 'rules'} changed={changed} saveText={tt('Save', 'సేవ్')}>
                    <Switch disabled={!admin} on={rules.cutExpired} onChange={(v) => setRules({ ...rules, cutExpired: v })} label={tt('Act by itself when a plan ends', 'ప్లాన్ అయిపోతే దానంతట అదే చర్య')} help={!data.settings.cutExpired ? tt(`Off now. ${data.wouldCut} customers have an ended plan.`, `ఇప్పుడు ఆఫ్. ${data.wouldCut} మంది ప్లాన్ అయిపోయింది.`) : undefined} />
                    {rules.cutExpired && (
                      <>
                        <fieldset className="space-y-2">
                          {([['limit', tt('Make it slow', 'స్లో చేయండి'), tt('The customer can still open WhatsApp and pay.', 'కస్టమర్ WhatsApp తెరిచి కట్టగలరు.')], ['stop', tt('Stop it', 'పూర్తిగా ఆపండి'), tt('No internet at all until the payment.', 'కట్టే వరకు ఇంటర్నెట్ ఉండదు.')]] as const).map(([id, label, help]) => (
                            <label key={id} className={`flex cursor-pointer gap-3 rounded-lg border p-3 text-sm ${rules.whenExpired === id ? 'border-brand-600 bg-brand-50' : 'border-slate-200'}`}>
                              <input type="radio" name="expired" disabled={!admin} checked={rules.whenExpired === id} onChange={() => setRules({ ...rules, whenExpired: id })} />
                              <span><span className="block font-medium text-slate-900">{label}</span><span className="text-xs text-slate-500">{help}</span></span>
                            </label>
                          ))}
                        </fieldset>
                        <div className="grid grid-cols-2 gap-4">
                          <Input type="number" min={0} max={15} label={tt('Extra days after the end', 'గడువు తర్వాత అదనపు రోజులు')} value={rules.graceDays} onChange={(e) => setRules({ ...rules, graceDays: e.target.value === '' ? '' : Number(e.target.value) })} />
                          {rules.whenExpired === 'limit' && <Input type="number" min={64} max={10000} label={tt('Slow speed (kbps)', 'స్లో స్పీడ్ (kbps)')} value={rules.limitKbps} onChange={(e) => setRules({ ...rules, limitKbps: e.target.value === '' ? '' : Number(e.target.value) })} />}
                        </div>
                      </>
                    )}
                    {c.cutProblems > 0 && <p className="text-sm text-rose-700">{tt(`${c.cutProblems} lines could not be changed: the MikroTik does not answer on its disconnect port. See Commands.`, `${c.cutProblems} లైన్లు మారలేదు: MikroTik డిస్‌కనెక్ట్ పోర్ట్ జవాబు ఇవ్వడం లేదు. కమాండ్లు చూడండి.`)}</p>}
                  </Section>
                )}
              </div>
            )}

            {tab === 'online' && (
              <div className="space-y-3">
                <div className="max-w-sm"><Input aria-label={tt('Search', 'వెతకండి')} placeholder={tt('PPPoE name, IP or MAC', 'PPPoE పేరు, IP, MAC')} value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} /></div>
                <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
                  <table className="w-full text-left text-sm">
                    <thead className="border-b border-slate-200 bg-slate-50 text-xs text-slate-500"><tr>{[tt('Customer', 'కస్టమర్'), 'IP', tt('Online since', 'ఎప్పటి నుంచి'), tt('Download / upload', 'డౌన్‌లోడ్ / అప్‌లోడ్'), tt('Speed', 'స్పీడ్')].map((h) => <th key={h} className="px-4 py-3 font-medium">{h}</th>)}<th /></tr></thead>
                    <tbody className="divide-y divide-slate-100">
                      {!sessions?.sessions?.length && <tr><td colSpan={6} className="px-4 py-12 text-center text-slate-500">{sessions ? tt('Nobody is online through this server.', 'ఈ సర్వర్ ద్వారా ఎవరూ ఆన్‌లైన్‌లో లేరు.') : '...'}</td></tr>}
                      {sessions?.sessions?.map((s: any) => (
                        <tr key={s._id}>
                          <td className="px-4 py-3">{s.customerId ? <Link className="font-medium text-brand-700 hover:underline" to={`/operator/customers/${s.customerId._id}`}>{s.customerId.fullName}</Link> : '-'}<p className="text-xs text-slate-500">{s.username}</p></td>
                          <td className="px-4 py-3">{s.ip || '-'}<p className="text-xs text-slate-500">{s.mac}</p></td>
                          <td className="whitespace-nowrap px-4 py-3">{ago(s.startedAt, te)}</td>
                          <td className="whitespace-nowrap px-4 py-3 tabular-nums">{gb(s.downloadBytes)} / {gb(s.uploadBytes)}</td>
                          <td className="px-4 py-3">{s.mode === 'limited' ? <Badge variant="warning">{tt('Slow, plan ended', 'స్లో, ప్లాన్ అయిపోయింది')}</Badge> : <Badge variant="success">{tt('Full', 'పూర్తి')}</Badge>}{s.cutProblem && <p className="mt-1 text-xs text-rose-700">{s.cutProblem}</p>}</td>
                          <td className="px-4 py-3 text-right"><Button size="sm" variant="secondary" isLoading={busy === s._id} onClick={() => disconnect(s)}>{tt('Disconnect', 'డిస్‌కనెక్ట్')}</Button></td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                {sessions?.pages > 1 && <div className="flex items-center justify-end gap-2 text-sm"><span>{page} / {sessions.pages}</span><Button size="sm" variant="secondary" disabled={page <= 1} onClick={() => setPage(page - 1)}>{tt('Back', 'వెనక్కి')}</Button><Button size="sm" variant="secondary" disabled={page >= sessions.pages} onClick={() => setPage(page + 1)}>{tt('Next', 'తర్వాత')}</Button></div>}
              </div>
            )}

            {tab === 'refused' && (
              <ul className="divide-y divide-slate-100 rounded-xl border border-slate-200 bg-white">
                {data.refusals.length === 0 && <li className="px-4 py-12 text-center text-sm text-slate-500">{tt('Nobody was refused in the last week.', 'గత వారంలో ఎవరినీ తిరస్కరించలేదు.')}</li>}
                {data.refusals.map((r: any) => (
                  <li key={r._id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-sm">
                    <div><p className="font-medium text-slate-900">{r.username}{r.customerId && <> · <Link className="text-brand-700 hover:underline" to={`/operator/customers/${r.customerId._id}`}>{r.customerId.fullName}</Link></>}</p><p className="text-slate-600">{REASONS[r.reason]?.[te ? 1 : 0] || r.reason}</p></div>
                    <p className="text-xs text-slate-500">{tt(`${r.count} times`, `${r.count} సార్లు`)}, {ago(r.lastAt, te)}</p>
                  </li>
                ))}
              </ul>
            )}
          </>
        )}
      </StateWrapper>

      <Modal isOpen={Boolean(form)} onClose={() => setForm(null)} title={form?._id ? form.name : tt('Add a MikroTik', 'MikroTik చేర్చండి')}>
        {form && (
          <div className="space-y-4">
            <Input label={tt('Name', 'పేరు')} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
            <Input label={tt('Its IP address', 'దాని IP అడ్రస్')} value={form.ip} onChange={(e) => setForm({ ...form, ip: e.target.value })} helperText={tt('The public address from which it reaches this server.', 'ఈ సర్వర్‌కు కనిపించే పబ్లిక్ IP.')} />
            <Input type="number" label={tt('Disconnect port', 'డిస్‌కనెక్ట్ పోర్ట్')} value={form.coaPort} onChange={(e) => setForm({ ...form, coaPort: e.target.value })} />
            <Switch on={form.active} onChange={(v) => setForm({ ...form, active: v })} label={tt('In use', 'వాడుకలో ఉంది')} />
            <Switch on={form.allowUnsigned} onChange={(v) => setForm({ ...form, allowUnsigned: v })} label={tt('Allow unsigned requests', 'సంతకం లేని వాటిని అనుమతించు')} help={tt('Only for an old RouterOS that cannot be updated. It is less safe.', 'అప్‌డేట్ చేయలేని పాత RouterOS కు మాత్రమే. భద్రత తక్కువ.')} />
            {formError && <p role="alert" className="text-sm text-rose-700">{formError}</p>}
            <div className="flex justify-end gap-2">
              {form._id && <Button className="mr-auto" variant="ghost" onClick={removeNas}>{tt('Remove', 'తీసేయండి')}</Button>}
              <Button variant="secondary" onClick={() => setForm(null)}>{tt('Close', 'మూసేయండి')}</Button>
              <Button isLoading={busy === 'nas'} onClick={saveNas}>{tt('Save', 'సేవ్')}</Button>
            </div>
          </div>
        )}
      </Modal>
      <Modal isOpen={Boolean(setup)} onClose={() => setSetup(null)} title={tt('Paste into the MikroTik terminal', 'MikroTik టెర్మినల్‌లో పెట్టండి')}>
        {setup && (
          <div className="space-y-4">
            <pre className="overflow-x-auto whitespace-pre-wrap break-all rounded-lg bg-slate-900 p-4 text-xs leading-relaxed text-slate-100">{setup.commands.join('\n')}</pre>
            {setup.serverIsName && <p className="text-sm text-amber-800">{tt('Older RouterOS versions want the IP address of this server in place of its name. Put it in the last command too.', 'పాత RouterOS లో పేరు బదులు ఈ సర్వర్ IP పెట్టాలి. చివరి కమాండ్‌లో కూడా IP పెట్టండి.')}</p>}
            <p className="text-sm text-slate-600">{tt('Try it with one customer first. A customer who still has an entry under PPP > Secrets in the MikroTik is not controlled from here: remove that entry once the sign-in works.', 'ముందు ఒక కస్టమర్‌తో చూడండి. MikroTik లో PPP > Secrets లో పేరు ఉన్న కస్టమర్‌ను ఇక్కడి నుంచి నియంత్రించలేం: లాగిన్ పనిచేశాక ఆ ఎంట్రీ తీసేయండి.')}</p>
            <div className="flex justify-end"><Button onClick={async () => { await copyToClipboard(setup.commands.join('\n')); toast.success(tt('Copied.', 'కాపీ అయింది.')); }}>{tt('Copy all', 'అన్నీ కాపీ')}</Button></div>
          </div>
        )}
      </Modal>
    </Shell>
  );
};
