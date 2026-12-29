import React, { useCallback, useEffect, useState } from 'react';
import { Pencil, Plus, Trash2 } from 'lucide-react';
import { api } from '../../services/api.js';
import { useLanguage } from '../../context/LanguageContext.js';
import { Button, Input } from '../ui/Button.js';
import { Modal } from '../ui/Modal.js';
import { confirmDialog, toast } from '../ui/Feedback.js';
import { Switch } from '../settings/OperationsSettings.js';

interface Quiet { id?: string; name: string; kind: 'wifi' | 'device'; instance?: number; mac?: string; from: string; to: string; days: number[]; on: boolean; closed?: boolean; problem?: string | null }
interface Timers { restart: { on: boolean; time: string }; quiet: Quiet[]; wifi: Array<{ instance: number; ssid: string }>; canBlock: boolean; devices: Array<{ mac: string; name: string }> }

const DAYS: Array<[number, string, string]> = [[1, 'Mon', 'సోమ'], [2, 'Tue', 'మంగళ'], [3, 'Wed', 'బుధ'], [4, 'Thu', 'గురు'], [5, 'Fri', 'శుక్ర'], [6, 'Sat', 'శని'], [0, 'Sun', 'ఆది']];
const clock = (t: string) => new Date(`2000-01-01T${t}:00`).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit', hour12: true });

/** Times without internet for a Wi-Fi name or one device. The office can also set the night restart. */
export const RouterTimers: React.FC<{ deviceId?: string }> = ({ deviceId }) => {
  const { lang } = useLanguage();
  const tt = (en: string, te: string) => (lang === 'te' ? te : en);
  const path = deviceId ? `/operator/devices/${deviceId}/timers` : '/customer/timers';
  const [timers, setTimers] = useState<Timers | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [edit, setEdit] = useState<Quiet | null>(null);
  const [time, setTime] = useState('03:00');

  const show = (t: Timers) => {
    setTimers(t);
    setTime(t.restart.time);
  };
  const load = useCallback(async () => {
    const res: any = await api.get(path);
    if (!res.success) return setError(res.error || 'Could not load the times.');
    setError('');
    show(res.timers);
  }, [path]);
  useEffect(() => {
    setTimers(null);
    void load();
  }, [load]);

  const save = async (body: Record<string, unknown>) => {
    setBusy(true);
    const res: any = await api.put(path, body);
    setBusy(false);
    if (!res.success) {
      toast.error(res.error);
      return false;
    }
    show(res.timers);
    toast.success(tt('Saved.', 'సేవ్ అయింది.'));
    return true;
  };

  if (error) return <p className="text-sm text-rose-700">{error} <button type="button" className="font-medium underline" onClick={load}>{tt('Try again', 'మళ్ళీ')}</button></p>;
  if (!timers) return <div className="h-32 animate-pulse rounded-xl bg-slate-100" />;

  const target = (q: Quiet) => (q.kind === 'wifi' ? `Wi-Fi ${timers.wifi.find((w) => w.instance === q.instance)?.ssid || ''}` : timers.devices.find((d) => d.mac === q.mac)?.name || q.mac);
  const days = (list: number[]) => (list.length === 7 ? tt('Every day', 'రోజూ') : DAYS.filter(([d]) => list.includes(d)).map(([, en, te]) => tt(en, te)).join(', '));
  const saveOne = async () => {
    if (!edit) return;
    const rest = timers.quiet.filter((q) => q.id !== edit.id || !edit.id);
    if (await save({ quiet: [...rest, edit] })) setEdit(null);
  };
  const free = timers.wifi.length > 0 || timers.devices.length > 0;
  const choice = edit ? (edit.kind === 'wifi' ? `w${edit.instance}` : `d${edit.mac}`) : '';

  return (
    <section className="rounded-xl border border-slate-200 bg-white">
      <div className="flex flex-wrap items-start justify-between gap-3 p-5">
        <div>
          <h3 className="text-base font-semibold text-slate-900">{tt('Times without internet', 'ఇంటర్నెట్ ఆగే టైమ్‌లు')}</h3>
          <p className="text-sm text-slate-500">{tt('For children’s study or sleep. It turns off and on by itself.', 'పిల్లల చదువు, నిద్ర టైమ్ కోసం. దానంతట అదే ఆగి, మళ్ళీ వస్తుంది.')}</p>
        </div>
        <Button size="sm" variant="secondary" icon={Plus} disabled={!free || timers.quiet.length >= 10} onClick={() => setEdit({ name: '', kind: timers.devices.length ? 'device' : 'wifi', instance: timers.wifi[0]?.instance, mac: timers.devices[0]?.mac, from: '21:00', to: '06:00', days: [0, 1, 2, 3, 4, 5, 6], on: true })}>{tt('Add a time', 'టైమ్ పెట్టు')}</Button>
      </div>
      <ul className="divide-y divide-slate-100 border-t border-slate-100">
        {timers.quiet.map((q) => (
          <li key={q.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-3">
            <div className="min-w-0">
              <p className="text-sm font-medium text-slate-900">{q.name}{q.closed && <span className="ml-2 text-xs font-normal text-amber-800">{tt('stopped now', 'ఇప్పుడు ఆగి ఉంది')}</span>}</p>
              <p className="text-sm text-slate-600">{target(q)} · {clock(q.from)} – {clock(q.to)} · {days(q.days)}</p>
              {q.problem && <p className="text-sm text-rose-700">{q.problem}</p>}
            </div>
            <div className="flex items-center gap-1">
              <div className="mr-2"><Switch on={q.on} disabled={busy} label="" name={q.name} onChange={(on) => void save({ quiet: timers.quiet.map((x) => (x.id === q.id ? { ...x, on } : x)) })} /></div>
              <button type="button" className="rounded-lg p-2 text-slate-500 hover:bg-slate-100" aria-label={tt(`Change ${q.name}`, `${q.name} మార్చు`)} onClick={() => setEdit(q)}><Pencil className="h-4 w-4" /></button>
              <button type="button" className="rounded-lg p-2 text-slate-500 hover:bg-rose-50 hover:text-rose-700" aria-label={tt(`Delete ${q.name}`, `${q.name} తీసేయి`)} disabled={busy} onClick={async () => {
                if (await confirmDialog({ title: tt('Delete this time?', 'ఈ టైమ్ తీసేయాలా?'), message: `${q.name}: ${clock(q.from)} – ${clock(q.to)}`, confirmLabel: tt('Delete', 'తీసేయి'), danger: true })) void save({ quiet: timers.quiet.filter((x) => x.id !== q.id) });
              }}><Trash2 className="h-4 w-4" /></button>
            </div>
          </li>
        ))}
        {!timers.quiet.length && <li className="px-5 py-5 text-sm text-slate-500">{free ? tt('No time is set.', 'ఏ టైమ్ పెట్టలేదు.') : tt('The router has not reported its Wi-Fi names yet.', 'రూటర్ ఇంకా Wi-Fi పేర్లు చెప్పలేదు.')}</li>}
      </ul>
      {deviceId && (
        <div className="space-y-3 border-t border-slate-100 p-5">
          <Switch on={timers.restart.on} disabled={busy} label={tt('Restart the router every night', 'రోజూ రాత్రి రూటర్ రీస్టార్ట్ అవ్వాలి')} help={tt('The internet stops for 2 to 3 minutes at that time.', 'ఆ టైమ్‌లో 2–3 నిమిషాలు నెట్ ఆగుతుంది.')} onChange={(on) => void save({ restart: { on, time } })} />
          {timers.restart.on && (
            <div className="flex items-end gap-2">
              <div className="w-36"><Input type="time" label={tt('At', 'ఎన్ని గంటలకు')} value={time} onChange={(e) => setTime(e.target.value)} /></div>
              {time !== timers.restart.time && <Button isLoading={busy} onClick={() => void save({ restart: { on: true, time } })}>{tt('Save', 'సేవ్')}</Button>}
            </div>
          )}
        </div>
      )}
      <Modal isOpen={Boolean(edit)} onClose={() => setEdit(null)} title={tt('Time without internet', 'ఇంటర్నెట్ ఆగే టైమ్')}>
        {edit && (
          <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); void saveOne(); }}>
            <label className="block text-sm font-medium text-slate-700">
              {tt('For', 'దేనికి')}
              <select className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm" value={choice} onChange={(e) => setEdit(e.target.value[0] === 'w' ? { ...edit, kind: 'wifi', instance: Number(e.target.value.slice(1)), mac: undefined } : { ...edit, kind: 'device', mac: e.target.value.slice(1), instance: undefined })}>
                {timers.devices.length > 0 && <optgroup label={tt('One device', 'ఒక డివైజ్')}>{timers.devices.map((d) => <option key={d.mac} value={`d${d.mac}`}>{d.name}{d.name === d.mac ? '' : ` (${d.mac.slice(-5)})`}</option>)}</optgroup>}
                <optgroup label={tt('Everyone on a Wi-Fi name', 'ఒక Wi-Fi పేరులో అందరికీ')}>{timers.wifi.map((w) => <option key={w.instance} value={`w${w.instance}`}>{w.ssid}</option>)}</optgroup>
              </select>
              {!timers.canBlock && <span className="mt-1 block text-xs font-normal text-slate-500">{tt('This router can stop only a whole Wi-Fi name, not one device.', 'ఈ రూటర్ మొత్తం Wi-Fi పేరునే ఆపగలదు, ఒక్క డివైజ్‌ను కాదు.')}</span>}
            </label>
            <Input label={tt('Name', 'పేరు')} placeholder={tt('Study time', 'చదువు టైమ్')} maxLength={40} value={edit.name} onChange={(e) => setEdit({ ...edit, name: e.target.value })} />
            <div className="grid grid-cols-2 gap-3">
              <Input type="time" required label={tt('Stops at', 'ఆగే టైమ్')} value={edit.from} onChange={(e) => setEdit({ ...edit, from: e.target.value })} />
              <Input type="time" required label={tt('Comes back at', 'మళ్ళీ వచ్చే టైమ్')} value={edit.to} onChange={(e) => setEdit({ ...edit, to: e.target.value })} />
            </div>
            <fieldset>
              <legend className="mb-1.5 text-sm font-medium text-slate-700">{tt('Days', 'రోజులు')}</legend>
              <div className="flex flex-wrap gap-1.5">
                {DAYS.map(([d, en, te]) => {
                  const on = edit.days.includes(d);
                  return <button key={d} type="button" aria-pressed={on} onClick={() => setEdit({ ...edit, days: on ? edit.days.filter((x) => x !== d) : [...edit.days, d] })} className={`rounded-lg border px-3 py-1.5 text-sm ${on ? 'border-brand-600 bg-brand-50 font-medium text-brand-700' : 'border-slate-300 text-slate-600'}`}>{tt(en, te)}</button>;
                })}
              </div>
            </fieldset>
            <div className="flex justify-end gap-2"><Button type="button" variant="secondary" onClick={() => setEdit(null)}>{tt('Cancel', 'వద్దు')}</Button><Button type="submit" isLoading={busy} disabled={!edit.days.length}>{tt('Save', 'సేవ్')}</Button></div>
          </form>
        )}
      </Modal>
    </section>
  );
};
