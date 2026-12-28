import React, { useCallback, useEffect, useState } from 'react';
import { CompanyAdmins } from '../../components/company/CompanyAdmins.js';
import { CompanyTotals, OperatorTable } from '../../components/company/OperatorTable.js';
import { BrandFields, BrandSettings } from '../../components/settings/BrandSettings.js';
import { Shell } from '../../components/layout/Shell.js';
import { rupees } from '../../components/billing/BillsAndPayments.js';
import { Badge } from '../../components/ui/Badge.js';
import { Button, Input } from '../../components/ui/Button.js';
import { confirmDialog, toast } from '../../components/ui/Feedback.js';
import { Modal } from '../../components/ui/Modal.js';
import { StateWrapper } from '../../components/ui/StateWrapper.js';
import { useLanguage } from '../../context/LanguageContext.js';
import { api } from '../../services/api.js';

const NEW = { name: '', city: '', gstin: '', contactName: '', contactPhone: '', contactEmail: '', password: '', brand: {}, operators: '0', customers: '0', devices: '0', monthlyFee: '0' };

/** Platform owner: every company, with its operators and logins. */
export const Companies: React.FC = () => {
  const { lang } = useLanguage();
  const tt = (en: string, te: string) => (lang === 'te' ? te : en);
  const [list, setList] = useState<any[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState<any>(null);
  const [free, setFree] = useState<any[]>([]);
  const [pick, setPick] = useState('');
  const [form, setForm] = useState<any>(null);
  const [formError, setFormError] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const res: any = await api.companies();
    if (!res.success) return setError(res.error || 'Could not load');
    setError(null);
    setList(res.companies);
  }, []);
  useEffect(() => {
    void load();
  }, [load]);
  const show = async (id: string) => {
    const [res, tenants]: any[] = await Promise.all([api.companies(`/${id}`), api.getTenants({})]);
    if (!res.success) return toast.error(res.error);
    setOpen(res);
    setPick('');
    setFree((tenants.tenants || []).filter((t: any) => !t.companyId));
  };
  const after = async (res: any, id?: string) => {
    if (!res.success) return toast.error(res.error);
    await load();
    if (id) await show(id);
  };

  const save = async () => {
    setBusy(true);
    setFormError('');
    const contact = { name: form.contactName, phone: form.contactPhone, email: form.contactEmail };
    const body = {
      name: form.name, city: form.city, gstin: form.gstin, contact, monthlyFee: form.monthlyFee, limits: { operators: form.operators, customers: form.customers, devices: form.devices },
      ...(form._id ? {} : { brand: form.brand, admin: { fullName: form.contactName, phone: form.contactPhone, email: form.contactEmail, password: form.password || undefined } }),
    };
    const res: any = form._id ? await api.companies(`/${form._id}`, body, 'PUT') : await api.companies('', body);
    setBusy(false);
    if (!res.success) return setFormError(res.error);
    setForm(null);
    toast.success(tt('Saved.', 'సేవ్ అయింది.'));
    await after(res, String(res.company._id));
  };
  const toggle = async (c: any) => {
    const stop = c.status === 'active';
    if (stop && !(await confirmDialog({ title: tt(`Stop ${c.name}?`, `${c.name} ఆపాలా?`), message: tt('The company, all of its operators and their customers cannot sign in until you start it again. Internet keeps working.', 'మళ్ళీ మొదలుపెట్టే వరకు కంపెనీ, దాని ఆపరేటర్లు, వారి కస్టమర్లు లాగిన్ చేయలేరు. ఇంటర్నెట్ ఆగదు.'), confirmLabel: tt('Stop', 'ఆపండి'), danger: true }))) return;
    await after(await api.companies(`/${c._id}`, { status: stop ? 'suspended' : 'active' }, 'PUT'), c._id);
  };
  const remove = async (c: any) => {
    if (!(await confirmDialog({ title: tt(`Delete ${c.name}?`, `${c.name} తీసేయాలా?`), message: tt('Its logins are deleted too. This cannot be undone.', 'దాని లాగిన్లు కూడా పోతాయి. తిరిగి రావు.'), confirmLabel: tt('Delete', 'తీసేయండి'), danger: true }))) return;
    const res: any = await api.companies(`/${c._id}`, undefined, 'DELETE');
    if (res.success) setOpen(null);
    await after(res);
  };
  const field = (key: string, label: string, more: any = {}) => <Input label={label} value={form[key]} onChange={(e) => setForm({ ...form, [key]: e.target.value })} {...more} />;
  const c = open?.company;

  return (
    <Shell
      portalType="superadmin"
      title={c ? c.name : tt('Companies', 'కంపెనీలు')}
      subtitle={c ? undefined : tt('Each company sees only its own operators. You see all of them.', 'ప్రతి కంపెనీకి తన ఆపరేటర్లే కనిపిస్తారు. మీకు అందరూ కనిపిస్తారు.')}
      primaryAction={
        c ? (
          <>
            <Button variant="secondary" onClick={() => setOpen(null)}>{tt('All companies', 'అన్ని కంపెనీలు')}</Button>
            <Button variant="secondary" onClick={() => { setFormError(''); setForm({ ...NEW, _id: c._id, name: c.name, city: c.city || '', gstin: c.gstin || '', contactName: c.contact?.name || '', contactPhone: c.contact?.phone || '', contactEmail: c.contact?.email || '', operators: String(c.limits?.operators || 0), customers: String(c.limits?.customers || 0), devices: String(c.limits?.devices || 0), monthlyFee: String(c.monthlyFee || 0) }); }}>{tt('Change', 'మార్చండి')}</Button>
            <Button variant={c.status === 'active' ? 'danger' : 'success'} onClick={() => toggle(c)}>{c.status === 'active' ? tt('Stop', 'ఆపండి') : tt('Start', 'మొదలుపెట్టండి')}</Button>
          </>
        ) : (
          <Button onClick={() => { setFormError(''); setForm(NEW); }}>{tt('Add a company', 'కొత్త కంపెనీ')}</Button>
        )
      }
    >
      <StateWrapper isLoading={!list && !error} hasData={Boolean(list)} error={list ? null : error} onRetry={load}>
        {!c && (
          <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-card">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50 text-xs text-slate-500">
                <tr>{[tt('Company', 'కంపెనీ'), tt('Operators', 'ఆపరేటర్లు'), tt('Customers', 'కస్టమర్లు'), tt('Routers online', 'ఆన్‌లైన్ రూటర్లు'), tt('Collected this month', 'ఈ నెల వసూలు')].map((h) => <th key={h} className="px-4 py-3 font-medium">{h}</th>)}<th /></tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {list?.length === 0 && <tr><td colSpan={6} className="px-4 py-12 text-center text-slate-500">{tt('No companies yet. Add one, then put its operators under it.', 'ఇంకా కంపెనీలు లేవు. ఒకటి చేర్చి, దాని కింద ఆపరేటర్లను పెట్టండి.')}</td></tr>}
                {list?.map((x) => (
                  <tr key={x._id}>
                    <td className="px-4 py-3"><p className="font-medium text-slate-900">{x.name} {x.status !== 'active' && <Badge variant="danger">{tt('Stopped', 'ఆపేశారు')}</Badge>}</p><p className="text-xs text-slate-500">{[x.city, x.contact?.phone].filter(Boolean).join(' · ')}</p></td>
                    <td className="px-4 py-3 tabular-nums">{x.stats.operators}{x.limits?.operators > 0 && <span className="text-slate-500"> / {x.limits.operators}</span>}</td>
                    <td className="px-4 py-3 tabular-nums">{x.stats.customers}{x.limits?.customers > 0 && <span className="text-slate-500"> / {x.limits.customers}</span>}</td>
                    <td className="px-4 py-3 tabular-nums">{x.stats.online} / {x.stats.routers}</td>
                    <td className="px-4 py-3 tabular-nums">{rupees(x.stats.collected)}</td>
                    <td className="px-4 py-3 text-right"><Button size="sm" onClick={() => show(x._id)}>{tt('Open', 'తెరవండి')}</Button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {c && (
          <div className="space-y-6">
            <CompanyTotals totals={open.totals} />
            <section>
              <h2 className="mb-3 text-base font-semibold">{tt('Operators', 'ఆపరేటర్లు')}</h2>
              <OperatorTable
                operators={open.operators}
                empty={tt('No operators yet. The company can add them, or put an existing one here.', 'ఇంకా ఆపరేటర్లు లేరు. కంపెనీ చేర్చవచ్చు, లేదా ఉన్నవారిని ఇక్కడ పెట్టండి.')}
                actions={(o) => <Button size="sm" variant="secondary" onClick={async () => after(await api.moveOperatorToCompany(o._id, null), c._id)}>{tt('Take out', 'బయటకు తీయండి')}</Button>}
              />
              {free.length > 0 && (
                <div className="mt-3 flex flex-wrap items-center gap-2">
                  <select aria-label={tt('Operator without a company', 'కంపెనీ లేని ఆపరేటర్')} value={pick} onChange={(e) => setPick(e.target.value)} className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm">
                    <option value="">{tt('Choose an operator without a company', 'కంపెనీ లేని ఆపరేటర్‌ను ఎంచుకోండి')}</option>
                    {free.map((t) => <option key={t._id} value={t._id}>{t.displayName || t.name}</option>)}
                  </select>
                  <Button variant="secondary" disabled={!pick} onClick={async () => after(await api.moveOperatorToCompany(pick, c._id), c._id)}>{tt('Put under this company', 'ఈ కంపెనీ కింద పెట్టండి')}</Button>
                </div>
              )}
            </section>
            <BrandSettings path={`/superadmin/companies/${c._id}/brand`} />
            <section className="max-w-2xl">
              <h2 className="mb-3 text-base font-semibold">{tt('Company admins', 'కంపెనీ అడ్మిన్లు')}</h2>
              <CompanyAdmins admins={open.admins} save={(p) => api.companies(`/${c._id}/admins`, p)} onSaved={() => show(c._id)} />
            </section>
            {open.operators.length === 0 && <Button variant="ghost" onClick={() => remove(c)}>{tt('Delete this company', 'ఈ కంపెనీని తీసేయండి')}</Button>}
          </div>
        )}
      </StateWrapper>

      <Modal isOpen={Boolean(form)} onClose={() => setForm(null)} title={form?._id ? form.name : tt('Add a company', 'కొత్త కంపెనీ')}>
        {form && (
          <div className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              {field('name', tt('Company name', 'కంపెనీ పేరు'))}
              {field('city', tt('Town', 'ఊరు'))}
              {field('contactName', form._id ? tt('Contact person', 'సంప్రదించే వ్యక్తి') : tt('Company admin name', 'కంపెనీ అడ్మిన్ పేరు'))}
              {field('contactPhone', tt('Mobile', 'మొబైల్'), { type: 'tel' })}
              {field('contactEmail', tt('E-mail', 'ఈమెయిల్'), { type: 'email' })}
              {form._id ? field('gstin', tt('GST number', 'GST నంబర్')) : field('password', tt('Password', 'పాస్‌వర్డ్'), { type: 'password', autoComplete: 'new-password', helperText: tt('At least 8 characters. Empty: sign in with a code.', 'కనీసం 8 అక్షరాలు. ఖాళీ అయితే కోడ్‌తో లాగిన్.') })}
            </div>
            <p className="text-sm text-slate-600">{tt('Limits for the whole company. 0 means no limit.', 'మొత్తం కంపెనీకి హద్దులు. 0 అంటే హద్దు లేదు.')}</p>
            <div className="grid grid-cols-2 gap-4">
              {field('operators', tt('Operators', 'ఆపరేటర్లు'), { type: 'number', min: 0 })}
              {field('customers', tt('Customers', 'కస్టమర్లు'), { type: 'number', min: 0 })}
              {field('devices', tt('Routers', 'రూటర్లు'), { type: 'number', min: 0 })}
              {field('monthlyFee', tt('Monthly fee to you (₹)', 'మీకు నెలవారీ ఫీజు (₹)'), { type: 'number', min: 0 })}
            </div>
            {!form._id && <BrandFields value={form.brand} onChange={(brand) => setForm({ ...form, brand })} />}
            {formError && <p role="alert" className="text-sm text-rose-700">{formError}</p>}
            <div className="flex justify-end gap-2">
              <Button variant="secondary" onClick={() => setForm(null)}>{tt('Close', 'మూసేయండి')}</Button>
              <Button isLoading={busy} onClick={save}>{tt('Save', 'సేవ్')}</Button>
            </div>
          </div>
        )}
      </Modal>
    </Shell>
  );
};
