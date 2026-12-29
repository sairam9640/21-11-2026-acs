import React, { useCallback, useEffect, useState } from 'react';
import { Shell } from '../../components/layout/Shell.js';
import { Section, Switch } from '../../components/settings/OperationsSettings.js';
import { Button, Input } from '../../components/ui/Button.js';
import { toast } from '../../components/ui/Feedback.js';
import { Modal } from '../../components/ui/Modal.js';
import { StateWrapper } from '../../components/ui/StateWrapper.js';
import { Tabs } from '../../components/ui/Tabs.js';
import { useAuth } from '../../context/AuthContext.js';
import { useLanguage } from '../../context/LanguageContext.js';
import { api } from '../../services/api.js';

const ACTIONS: Record<string, [string, string]> = {
  REBOOT_DEVICE: ['Restart a router', 'రూటర్ రీస్టార్ట్'],
  DELETE_WAN_PROFILE: ['Delete an internet connection', 'ఇంటర్నెట్ కనెక్షన్ తీసేయడం'],
  FIRMWARE_UPGRADE: ['Update router firmware', 'రూటర్ ఫర్మ్‌వేర్ అప్‌డేట్'],
  FACTORY_RESET: ['Factory reset a router', 'రూటర్ ఫ్యాక్టరీ రీసెట్'],
  BULK_CONFIGURATION: ['Change many routers together', 'ఒకేసారి చాలా రూటర్లు మార్చడం'],
  PON_PORT_RESET: ['Restart a PON port', 'PON పోర్ట్ రీస్టార్ట్'],
};
const SWITCHES: Array<[string, string]> = [
  ['requireApprovalForReboot', 'REBOOT_DEVICE'],
  ['requireApprovalForWanDelete', 'DELETE_WAN_PROFILE'],
  ['requireApprovalForFirmware', 'FIRMWARE_UPGRADE'],
  ['requireApprovalForReset', 'FACTORY_RESET'],
  ['requireApprovalForBulk', 'BULK_CONFIGURATION'],
];

export const ApprovalsWorkbench: React.FC = () => {
  const { lang } = useLanguage();
  const te = lang === 'te';
  const tt = (en: string, tel: string) => (te ? tel : en);
  const { user, isImpersonating } = useAuth();
  const admin = isImpersonating || user?.role === 'operator_admin';
  const [tab, setTab] = useState('pending');
  const [requests, setRequests] = useState<any[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState<any>(null);
  const [notes, setNotes] = useState('');
  const [busy, setBusy] = useState('');
  const [policy, setPolicy] = useState<any>(null);
  const [saved, setSaved] = useState('');
  const actionName = (id: string) => ACTIONS[id]?.[te ? 1 : 0] || id;

  const load = useCallback(async () => {
    if (tab === 'rules') return;
    const res: any = await api.getApprovals(tab);
    if (!res.success) return setError(res.error || 'Could not load');
    setError(null);
    setRequests(res.requests || []);
  }, [tab]);
  useEffect(() => {
    setRequests(null);
    void load();
  }, [load]);
  useEffect(() => {
    void api.getApprovalPolicy().then((res: any) => {
      if (!res.success) return;
      setPolicy(res.policy);
      setSaved(JSON.stringify(res.policy));
    });
  }, []);

  const decide = async (decision: 'approved' | 'rejected') => {
    setBusy(decision);
    const res: any = await api.decideApproval(open._id, decision, notes.trim() || undefined);
    setBusy('');
    if (!res.success) toast.error(res.error);
    else toast.success(decision === 'approved' ? tt('Approved. It was carried out.', 'అనుమతించారు. పని జరిగింది.') : tt('Refused. Nothing was changed.', 'తిరస్కరించారు. ఏదీ మారలేదు.'));
    setOpen(null);
    void load();
  };
  const savePolicy = async () => {
    setBusy('policy');
    const res: any = await api.saveApprovalPolicy({ ...policy, autoExpireHours: Number(policy.autoExpireHours) });
    setBusy('');
    if (!res.success) return toast.error(res.error);
    setSaved(JSON.stringify(policy));
    toast.success(tt('Saved.', 'సేవ్ అయింది.'));
  };

  return (
    <Shell portalType="operator" title={tt('Approvals', 'అనుమతులు')} subtitle={tt('Risky work of your staff waits here until an admin allows it.', 'సిబ్బంది చేసే ప్రమాదకర పనులు అడ్మిన్ ఒప్పుకునే వరకు ఇక్కడ ఆగుతాయి.')}>
      <Tabs activeTab={tab} onChange={setTab} tabs={[
        { id: 'pending', label: tt('Waiting', 'వేచి ఉన్నవి') },
        { id: 'approved', label: tt('Approved', 'అనుమతించినవి') },
        { id: 'rejected', label: tt('Refused', 'తిరస్కరించినవి') },
        { id: 'expired', label: tt('Too late', 'గడువు దాటినవి') },
        { id: 'rules', label: tt('What needs approval', 'వేటికి అనుమతి కావాలి') },
      ]} />
      {tab !== 'rules' && (
        <StateWrapper isLoading={!requests && !error} hasData={Boolean(requests)} error={requests ? null : error} onRetry={load}>
          <ul className="divide-y divide-slate-100 rounded-xl border border-slate-200 bg-white">
            {requests?.length === 0 && <li className="px-4 py-12 text-center text-sm text-slate-500">{tt('Nothing here.', 'ఇక్కడ ఏమీ లేవు.')}</li>}
            {requests?.map((r) => (
              <li key={r._id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
                <div className="min-w-0">
                  <p className="text-sm font-medium text-slate-900">{actionName(r.actionType)}: {r.targetIdentifier}</p>
                  <p className="text-xs text-slate-500">{r.requestedBy?.email} · {new Date(r.createdAt).toLocaleString('en-IN', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })}{r.reason ? ` · ${r.reason}` : ''}</p>
                  {r.executionError && <p className="text-xs text-rose-700">{tt('It was approved but did not work:', 'అనుమతించారు కానీ పని జరగలేదు:')} {r.executionError}</p>}
                  {r.decisionNotes && <p className="text-xs text-slate-600">{r.decisionNotes}</p>}
                </div>
                {tab === 'pending' && <Button size="sm" onClick={() => { setNotes(''); setOpen(r); }}>{tt('Decide', 'నిర్ణయించండి')}</Button>}
              </li>
            ))}
          </ul>
        </StateWrapper>
      )}
      {tab === 'rules' && policy && (
        <div className="max-w-2xl">
          <Section title={tt('Staff must ask before they', 'సిబ్బంది ఇవి చేసే ముందు అడగాలి')} help={tt('Your own admin login never has to ask.', 'అడ్మిన్ లాగిన్‌కు అనుమతి అవసరం లేదు.')} onSave={admin ? savePolicy : undefined} saving={busy === 'policy'} changed={JSON.stringify(policy) !== saved} saveText={tt('Save', 'సేవ్')}>
            {SWITCHES.map(([key, action]) => <Switch key={key} disabled={!admin} on={Boolean(policy[key])} onChange={(v) => setPolicy({ ...policy, [key]: v })} label={actionName(action)} />)}
            <Switch disabled={!admin} on={Boolean(policy.nocMayApprove)} onChange={(v) => setPolicy({ ...policy, nocMayApprove: v })} label={tt('Network staff may approve too', 'నెట్‌వర్క్ సిబ్బంది కూడా అనుమతించవచ్చు')} />
            <div className="max-w-xs"><Input type="number" min={1} max={720} disabled={!admin} label={tt('A request is too late after (hours)', 'ఎన్ని గంటల తర్వాత గడువు దాటుతుంది')} value={policy.autoExpireHours} onChange={(e) => setPolicy({ ...policy, autoExpireHours: e.target.value })} /></div>
          </Section>
        </div>
      )}
      <Modal isOpen={Boolean(open)} onClose={() => setOpen(null)} title={open ? actionName(open.actionType) : ''} subtitle={open?.targetIdentifier}>
        {open && (
          <div className="space-y-4">
            <p className="text-sm text-slate-700">{tt(`Asked by ${open.requestedBy?.email}.`, `అడిగింది: ${open.requestedBy?.email}.`)} {open.reason}</p>
            {Object.keys(open.parameters?.body || {}).length > 0 && (
              <dl className="divide-y divide-slate-100 rounded-lg border border-slate-200 text-sm">
                {Object.entries(open.parameters.body).map(([k, v]) => <div key={k} className="flex justify-between gap-4 px-3 py-2"><dt className="text-slate-500">{k}</dt><dd className="break-all text-right text-slate-900">{typeof v === 'object' ? JSON.stringify(v) : String(v)}</dd></div>)}
              </dl>
            )}
            <Input label={tt('Note (optional)', 'గమనిక (అవసరమైతే)')} value={notes} onChange={(e) => setNotes(e.target.value)} />
            <div className="flex justify-end gap-2">
              <Button variant="danger" isLoading={busy === 'rejected'} disabled={Boolean(busy)} onClick={() => decide('rejected')}>{tt('Refuse', 'తిరస్కరించండి')}</Button>
              <Button variant="success" isLoading={busy === 'approved'} disabled={Boolean(busy)} onClick={() => decide('approved')}>{tt('Approve and do it now', 'అనుమతించి ఇప్పుడే చేయండి')}</Button>
            </div>
          </div>
        )}
      </Modal>
    </Shell>
  );
};
