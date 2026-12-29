import React, { useState } from 'react';
import { useLanguage } from '../../context/LanguageContext.js';
import { Switch } from '../settings/OperationsSettings.js';
import { Badge } from '../ui/Badge.js';
import { Button, Input } from '../ui/Button.js';
import { toast } from '../ui/Feedback.js';
import { Modal } from '../ui/Modal.js';

/** Logins that open one company. Used by the company itself and by the platform owner. */
export const CompanyAdmins: React.FC<{ admins: any[]; save: (person: any) => Promise<any>; onSaved: () => void }> = ({ admins, save, onSaved }) => {
  const { lang } = useLanguage();
  const tt = (en: string, te: string) => (lang === 'te' ? te : en);
  const [edit, setEdit] = useState<any>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const submit = async () => {
    setBusy(true);
    setError('');
    const res = await save({ ...edit, password: edit.password || undefined });
    setBusy(false);
    if (!res.success) return setError(res.error);
    toast.success(tt('Saved.', 'సేవ్ అయింది.'));
    setEdit(null);
    onSaved();
  };
  return (
    <div>
      <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200 bg-white">
        {admins.map((p) => (
          <li key={p._id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
            <div>
              <p className="text-sm font-medium text-slate-900">{p.fullName} {p.status !== 'active' && <Badge variant="neutral">{tt('Blocked', 'ఆపేశారు')}</Badge>}</p>
              <p className="text-xs text-slate-500">{p.phone} · {p.email}</p>
            </div>
            <Button size="sm" variant="secondary" onClick={() => { setError(''); setEdit({ ...p, password: '' }); }}>{tt('Change', 'మార్చండి')}</Button>
          </li>
        ))}
        {admins.length === 0 && <li className="px-4 py-6 text-center text-sm text-slate-500">{tt('No login yet. Nobody can open this company.', 'ఇంకా లాగిన్ లేదు. ఈ కంపెనీని ఎవరూ తెరవలేరు.')}</li>}
      </ul>
      <Button className="mt-3" variant="secondary" onClick={() => { setError(''); setEdit({ fullName: '', email: '', phone: '', password: '', status: 'active' }); }}>{tt('Add an admin', 'కొత్త అడ్మిన్')}</Button>
      <Modal isOpen={Boolean(edit)} onClose={() => setEdit(null)} title={edit?._id ? edit.fullName : tt('Add an admin', 'కొత్త అడ్మిన్')}>
        {edit && (
          <div className="space-y-4">
            <Input label={tt('Name', 'పేరు')} value={edit.fullName} onChange={(e) => setEdit({ ...edit, fullName: e.target.value })} />
            <div className="grid gap-4 sm:grid-cols-2">
              <Input label={tt('Mobile', 'మొబైల్')} type="tel" value={edit.phone} onChange={(e) => setEdit({ ...edit, phone: e.target.value })} />
              <Input label={tt('E-mail', 'ఈమెయిల్')} type="email" value={edit.email} onChange={(e) => setEdit({ ...edit, email: e.target.value })} />
            </div>
            <Input label={edit._id ? tt('New password (empty = keep)', 'కొత్త పాస్‌వర్డ్ (ఖాళీ = పాతదే)') : tt('Password', 'పాస్‌వర్డ్')} type="password" autoComplete="new-password" value={edit.password} onChange={(e) => setEdit({ ...edit, password: e.target.value })} />
            {edit._id && <Switch on={edit.status === 'active'} onChange={(v) => setEdit({ ...edit, status: v ? 'active' : 'inactive' })} label={tt('May sign in', 'లాగిన్ చేయవచ్చు')} />}
            {error && <p role="alert" className="text-sm text-rose-700">{error}</p>}
            <div className="flex justify-end gap-2">
              <Button variant="secondary" onClick={() => setEdit(null)}>{tt('Close', 'మూసేయండి')}</Button>
              <Button isLoading={busy} onClick={submit}>{tt('Save', 'సేవ్')}</Button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
};
