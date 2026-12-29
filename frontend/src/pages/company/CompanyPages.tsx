import React, { useCallback, useEffect, useState } from 'react';
import { Navigate, useNavigate, useParams } from 'react-router-dom';
import { CompanyAdmins } from '../../components/company/CompanyAdmins.js';
import { CompanyTotals, OperatorTable } from '../../components/company/OperatorTable.js';
import { BrandFields, BrandSettings } from '../../components/settings/BrandSettings.js';
import { MonthlyReport } from '../../components/reports/MonthlyReport.js';
import { Shell } from '../../components/layout/Shell.js';
import { Button, Input } from '../../components/ui/Button.js';
import { confirmDialog, toast } from '../../components/ui/Feedback.js';
import { Modal } from '../../components/ui/Modal.js';
import { StateWrapper } from '../../components/ui/StateWrapper.js';
import { useAuth } from '../../context/AuthContext.js';
import { useLanguage } from '../../context/LanguageContext.js';
import { api } from '../../services/api.js';

const NEW = { name: '', slug: '', city: '', ownerName: '', ownerPhone: '', ownerEmail: '', ownerPassword: '', maxCustomers: '1000', maxDevices: '1000', monthlyFee: '0', sharePercent: '0', brand: {} };

/** What a company admin sees: their operators and nothing of any other company. */
export const CompanyPages: React.FC = () => {
  const { page } = useParams();
  const navigate = useNavigate();
  const { impersonateTenant } = useAuth();
  const { lang } = useLanguage();
  const tt = (en: string, te: string) => (lang === 'te' ? te : en);
  const [data, setData] = useState<any>(null);
  const [admins, setAdmins] = useState<any[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [form, setForm] = useState<any>(null);
  const [formError, setFormError] = useState('');
  const [setup, setSetup] = useState<any>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const [res, people]: any[] = await Promise.all([api.company('overview'), api.company('admins')]);
    if (!res.success) return setError(res.error || 'Could not load');
    setError(null);
    setData(res);
    setAdmins(people.admins || []);
  }, []);
  useEffect(() => {
    void load();
    const timer = setInterval(load, 60_000);
    return () => clearInterval(timer);
  }, [load]);

  if (!['dashboard', 'operators', 'admins'].includes(page || '')) return <Navigate to="/company/dashboard" replace />;

  const open = (o: any) => {
    impersonateTenant({ id: o._id, name: o.name, displayName: o.displayName, slug: o.slug, branding: o.branding });
    navigate('/operator/dashboard');
  };
  const showSetup = async (id: string, name: string) => {
    const res: any = await api.company(`operators/${id}/router-setup`);
    res.success ? setSetup({ ...res, name }) : toast.error(res.error);
  };
  const save = async () => {
    setBusy(true);
    setFormError('');
    const numbers = { maxCustomers: form.maxCustomers, maxDevices: form.maxDevices, monthlyFee: form.monthlyFee, sharePercent: form.sharePercent };
    const res: any = form._id
      ? await api.company(`operators/${form._id}`, { name: form.name, ...numbers }, 'PUT')
      : await api.company('operators', {
          name: form.name, slug: form.slug.trim().toLowerCase(), address: { city: form.city }, owner: { name: form.ownerName, phone: form.ownerPhone, email: form.ownerEmail.trim() }, ownerPassword: form.ownerPassword || undefined, brand: form.brand, ...numbers,
        });
    setBusy(false);
    if (!res.success) return setFormError(res.error);
    toast.success(tt('Saved.', 'సేవ్ అయింది.'));
    setForm(null);
    void load();
    if (res.operator) void showSetup(res.operator._id, res.operator.displayName);
  };
  const toggle = async (o: any) => {
    const stop = o.status !== 'suspended';
    if (stop && !(await confirmDialog({ title: tt(`Stop ${o.displayName}?`, `${o.displayName} ఆపాలా?`), message: tt('Its staff and customers cannot sign in until you start it again. Internet of its customers keeps working.', 'మళ్ళీ మొదలుపెట్టే వరకు వారి సిబ్బంది, కస్టమర్లు లాగిన్ చేయలేరు. కస్టమర్ల ఇంటర్నెట్ ఆగదు.'), confirmLabel: tt('Stop', 'ఆపండి'), danger: true }))) return;
    const res: any = await api.company(`operators/${o._id}`, { status: stop ? 'suspended' : 'active' }, 'PUT');
    if (!res.success) return toast.error(res.error);
    void load();
  };
  const field = (key: string, label: string, more: any = {}) => <Input label={label} value={form[key]} onChange={(e) => setForm({ ...form, [key]: e.target.value })} {...more} />;

  const table = (
    <OperatorTable
      operators={data?.operators || []}
      empty={tt('No operators yet. Add the first one.', 'ఇంకా ఆపరేటర్లు లేరు. మొదటి వారిని చేర్చండి.')}
      actions={(o) => (
        <>
          <Button size="sm" disabled={['suspended', 'archived'].includes(o.status)} onClick={() => open(o)}>{tt('Open', 'తెరవండి')}</Button>
          {page === 'operators' && (
            <>
              <Button size="sm" variant="secondary" onClick={() => showSetup(o._id, o.displayName)}>{tt('Router setup', 'రూటర్ సెటప్')}</Button>
              <Button size="sm" variant="secondary" onClick={() => { setFormError(''); setForm({ ...NEW, _id: o._id, name: o.displayName, maxCustomers: String(o.limits.customers), maxDevices: String(o.limits.devices), monthlyFee: String(o.monthlyFee), sharePercent: String(o.sharePercent) }); }}>{tt('Change', 'మార్చండి')}</Button>
              <Button size="sm" variant="ghost" onClick={() => toggle(o)}>{o.status === 'suspended' ? tt('Start', 'మొదలుపెట్టండి') : tt('Stop', 'ఆపండి')}</Button>
            </>
          )}
        </>
      )}
    />
  );

  return (
    <Shell
      portalType="company"
      title={page === 'dashboard' ? data?.company?.name || tt('Company', 'కంపెనీ') : page === 'operators' ? tt('Operators', 'ఆపరేటర్లు') : tt('Company admins', 'కంపెనీ అడ్మిన్లు')}
      subtitle={page === 'dashboard' ? tt('All of your operators together', 'మీ ఆపరేటర్లందరి మొత్తం') : page === 'admins' ? tt('These people can open every operator of this company.', 'వీరు ఈ కంపెనీ ఆపరేటర్లన్నిటినీ తెరవగలరు.') : undefined}
      primaryAction={page === 'operators' ? <Button onClick={() => { setFormError(''); setForm(NEW); }}>{tt('Add an operator', 'కొత్త ఆపరేటర్')}</Button> : undefined}
    >
      <StateWrapper isLoading={!data && !error} hasData={Boolean(data)} error={data ? null : error} onRetry={load}>
        {data && page === 'admins' && <div className="max-w-2xl"><CompanyAdmins admins={admins} save={(p) => api.company('admins', p)} onSaved={load} /></div>}
        {data && page !== 'admins' && (
          <div className="space-y-5">
            {page === 'dashboard' && <CompanyTotals totals={data.totals} />}
            {page === 'dashboard' && <MonthlyReport from="/company" />}
            {table}
            {page === 'dashboard' && <BrandSettings path="/company/brand" />}
          </div>
        )}
      </StateWrapper>

      <Modal isOpen={Boolean(form)} onClose={() => setForm(null)} title={form?._id ? form.name : tt('Add an operator', 'కొత్త ఆపరేటర్')}>
        {form && (
          <div className="space-y-4">
            {field('name', tt('Operator name', 'ఆపరేటర్ పేరు'))}
            {!form._id && (
              <>
                <div className="grid gap-4 sm:grid-cols-2">
                  {field('slug', tt('Web name', 'వెబ్ పేరు'), { helperText: tt('Small letters and numbers. It becomes part of the router address.', 'చిన్న ఇంగ్లీష్ అక్షరాలు, అంకెలు. రూటర్ అడ్రస్‌లో వస్తుంది.') })}
                  {field('city', tt('Town', 'ఊరు'))}
                  {field('ownerName', tt('Owner name', 'ఓనర్ పేరు'))}
                  {field('ownerPhone', tt('Owner mobile', 'ఓనర్ మొబైల్'), { type: 'tel' })}
                  {field('ownerEmail', tt('Owner e-mail', 'ఓనర్ ఈమెయిల్'), { type: 'email' })}
                  {field('ownerPassword', tt('Password for the owner', 'ఓనర్‌కు పాస్‌వర్డ్'), { type: 'password', autoComplete: 'new-password', helperText: tt('Empty: they sign in with a code.', 'ఖాళీ అయితే కోడ్‌తో లాగిన్.') })}
                </div>
              </>
            )}
            <div className="grid grid-cols-2 gap-4">
              {field('maxCustomers', tt('Customers allowed', 'ఎంతమంది కస్టమర్లు'), { type: 'number', min: 0 })}
              {field('maxDevices', tt('Routers allowed', 'ఎన్ని రూటర్లు'), { type: 'number', min: 0 })}
              {field('monthlyFee', tt('Monthly fee to you (₹)', 'మీకు నెలవారీ ఫీజు (₹)'), { type: 'number', min: 0 })}
              {field('sharePercent', tt('Your share of collections (%)', 'వసూళ్లలో మీ వాటా (%)'), { type: 'number', min: 0, max: 100 })}
            </div>
            {!form._id && <BrandFields value={form.brand} onChange={(brand) => setForm({ ...form, brand })} />}
            {form._id && <BrandSettings path={`/company/operators/${form._id}/brand`} />}
            {formError && <p role="alert" className="text-sm text-rose-700">{formError}</p>}
            <div className="flex justify-end gap-2">
              <Button variant="secondary" onClick={() => setForm(null)}>{tt('Close', 'మూసేయండి')}</Button>
              <Button isLoading={busy} onClick={save}>{tt('Save', 'సేవ్')}</Button>
            </div>
          </div>
        )}
      </Modal>
      <Modal isOpen={Boolean(setup)} onClose={() => setSetup(null)} title={tt('Router setup', 'రూటర్ సెటప్')} subtitle={setup?.name}>
        {setup && (
          <div className="space-y-4">
            <p className="text-sm text-slate-600">{tt('Type these into the TR-069 page of each router of this operator.', 'ఈ ఆపరేటర్ రూటర్లలో TR-069 పేజీలో ఇవి ఇవ్వండి.')}</p>
            {([[tt('Address (ACS URL)', 'అడ్రస్ (ACS URL)'), setup.cwmpUrl], [tt('User name', 'యూజర్ పేరు'), setup.acsUsername], [tt('Password', 'పాస్‌వర్డ్'), setup.acsPassword]] as const).map(([label, value]) => (
              <div key={label}>
                <p className="text-xs text-slate-500">{label}</p>
                <p className="select-all break-all rounded-lg bg-slate-100 px-3 py-2 font-mono text-sm">{value}</p>
              </div>
            ))}
          </div>
        )}
      </Modal>
    </Shell>
  );
};
