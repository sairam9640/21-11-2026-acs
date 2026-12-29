import React, { useCallback, useEffect, useState } from 'react';
import { useLanguage } from '../../context/LanguageContext.js';
import { api } from '../../services/api.js';
import { Badge } from '../ui/Badge.js';
import { Button, Input } from '../ui/Button.js';
import { toast } from '../ui/Feedback.js';
import { Modal } from '../ui/Modal.js';
import { Section, Switch } from './OperationsSettings.js';

const ROLES: Array<[string, string, string, string, string]> = [
  ['operator_admin', 'Admin', 'అడ్మిన్', 'Everything', 'అన్నీ'],
  ['noc_operator', 'Network staff', 'నెట్‌వర్క్ సిబ్బంది', 'Routers, OLTs, map, complaints', 'రూటర్లు, OLT లు, మ్యాప్, కంప్లైంట్లు'],
  ['support_agent', 'Support staff', 'సపోర్ట్ సిబ్బంది', 'Customers and complaints', 'కస్టమర్లు, కంప్లైంట్లు'],
  ['technician', 'Technician', 'టెక్నీషియన్', 'Own jobs in the technician app', 'టెక్నీషియన్ యాప్‌లో తన పనులు'],
  ['accountant', 'Accountant', 'అకౌంటెంట్', 'Bills, payments, plans', 'బిల్లులు, పేమెంట్లు, ప్లాన్లు'],
  ['fiber_planner', 'Fibre planner', 'ఫైబర్ ప్లానర్', 'Map and network, no customers’ money', 'మ్యాప్, నెట్‌వర్క్ మాత్రమే'],
];

/** People who work for this ISP. */
export const StaffSettings: React.FC = () => {
  const { lang } = useLanguage();
  const tt = (en: string, te: string) => (lang === 'te' ? te : en);
  const [staff, setStaff] = useState<any[] | null>(null);
  const [edit, setEdit] = useState<any>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const roleName = (role: string) => ROLES.find(([id]) => id === role)?.[lang === 'te' ? 2 : 1] || role;

  const load = useCallback(async () => {
    const res: any = await api.getStaff();
    if (res.success) setStaff(res.staff);
    else toast.error(res.error);
  }, []);
  useEffect(() => {
    void load();
  }, [load]);

  const save = async () => {
    setBusy(true);
    setError('');
    const { _id, fullName, email, phone, role, password, status, twoStepOff } = edit;
    const res: any = await api.saveStaff(_id, { fullName, email, phone, role, ...(_id ? { status } : {}), ...(password ? { password } : {}), ...(twoStepOff ? { twoStepOff } : {}) });
    setBusy(false);
    if (!res.success) return setError(res.error);
    toast.success(tt('Saved.', 'సేవ్ అయింది.'));
    setEdit(null);
    void load();
  };

  return (
    <Section title={tt('Staff', 'సిబ్బంది')} help={tt('Each person signs in with their own account and sees only their work.', 'ప్రతి ఒక్కరికీ సొంత లాగిన్, తన పని మాత్రమే కనిపిస్తుంది.')}>
      <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200">
        {(staff || []).map((p) => (
          <li key={p._id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
            <div>
              <p className="text-sm font-medium text-slate-900">{p.fullName} {p.status !== 'active' && <Badge variant="neutral">{tt('Blocked', 'ఆపేశారు')}</Badge>}</p>
              <p className="text-xs text-slate-500">{roleName(p.role)} · {p.phone} · {p.email}</p>
            </div>
            <Button size="sm" variant="secondary" onClick={() => { setError(''); setEdit({ ...p, password: '' }); }}>{tt('Change', 'మార్చండి')}</Button>
          </li>
        ))}
        {staff?.length === 0 && <li className="px-4 py-6 text-center text-sm text-slate-500">{tt('Nobody added yet.', 'ఇంకా ఎవరినీ చేర్చలేదు.')}</li>}
        {!staff && <li className="h-14 animate-pulse bg-slate-50" />}
      </ul>
      <Button variant="secondary" onClick={() => { setError(''); setEdit({ fullName: '', email: '', phone: '', role: 'support_agent', password: '', status: 'active' }); }}>{tt('Add a person', 'కొత్త వ్యక్తి')}</Button>

      <Modal isOpen={Boolean(edit)} onClose={() => setEdit(null)} title={edit?._id ? edit.fullName : tt('Add a person', 'కొత్త వ్యక్తి')}>
        {edit && (
          <div className="space-y-4">
            <Input label={tt('Name', 'పేరు')} value={edit.fullName} onChange={(e) => setEdit({ ...edit, fullName: e.target.value })} />
            <div className="grid gap-4 sm:grid-cols-2">
              <Input label={tt('Mobile', 'మొబైల్')} type="tel" value={edit.phone} onChange={(e) => setEdit({ ...edit, phone: e.target.value })} />
              <Input label={tt('E-mail', 'ఈమెయిల్')} type="email" value={edit.email} onChange={(e) => setEdit({ ...edit, email: e.target.value })} />
            </div>
            <label className="block text-sm font-medium text-slate-700">
              {tt('Work', 'పని')}
              <select className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm" value={edit.role} onChange={(e) => setEdit({ ...edit, role: e.target.value })}>
                {ROLES.map(([id, en, te]) => <option key={id} value={id}>{tt(en, te)}</option>)}
              </select>
              <span className="mt-1.5 block text-xs font-normal text-slate-500">{(() => { const r = ROLES.find(([id]) => id === edit.role); return r ? tt(r[3], r[4]) : ''; })()}</span>
            </label>
            <Input label={edit._id ? tt('New password (empty = keep)', 'కొత్త పాస్‌వర్డ్ (ఖాళీ = పాతదే)') : tt('Password', 'పాస్‌వర్డ్')} type="password" autoComplete="new-password" value={edit.password} onChange={(e) => setEdit({ ...edit, password: e.target.value })} />
            {edit._id && <Switch on={edit.status === 'active'} onChange={(v) => setEdit({ ...edit, status: v ? 'active' : 'inactive' })} label={tt('May sign in', 'లాగిన్ చేయవచ్చు')} />}
            {edit._id && edit.twoFactorEnabled && <Switch on={Boolean(edit.twoStepOff)} onChange={(v) => setEdit({ ...edit, twoStepOff: v })} label={tt('Remove their second sign-in code', 'రెండో లాగిన్ కోడ్ తీసేయాలి')} help={tt('Only when they lost their phone and recovery codes.', 'వారి ఫోన్, రికవరీ కోడ్‌లు పోయినప్పుడు మాత్రమే.')} />}
            {error && <p role="alert" className="text-sm text-rose-700">{error}</p>}
            <div className="flex justify-end gap-2">
              <Button variant="secondary" onClick={() => setEdit(null)}>{tt('Close', 'మూసేయండి')}</Button>
              <Button isLoading={busy} onClick={save} disabled={!edit.fullName.trim() || !edit.phone.trim()}>{tt('Save', 'సేవ్')}</Button>
            </div>
          </div>
        )}
      </Modal>
    </Section>
  );
};
