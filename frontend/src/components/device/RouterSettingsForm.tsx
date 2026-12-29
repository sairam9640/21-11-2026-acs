import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, CheckCircle2, ChevronDown, Eye, EyeOff, Loader2, Lock, Phone, RefreshCw } from 'lucide-react';
import { api } from '../../services/api';
import { Button } from '../ui/Button';
import { Badge } from '../ui/Badge';
import { StateWrapper } from '../ui/StateWrapper';

interface Field {
  path: string; label: string; kind: 'text' | 'number' | 'switch' | 'choice' | 'secret'; value: string; editable: boolean;
  options?: Array<{ value: string; label: string }>; help?: string; min?: number; max?: number; other?: boolean;
}
interface Group { id: string; title: string; fields: Field[] }
interface Line { index: string; number: string; status: string; registered: boolean | null; groups: Group[] }
interface Step { state: 'done' | 'waiting' | 'failed'; status: string; message?: string; at?: string }

const isOn = (v: string) => /^(?:1|true|enabled|up)$/i.test(v);
const onOff = (field: Field, on: boolean) => (/^(?:true|false)$/i.test(field.value) ? String(on) : /^(?:enabled|disabled)$/i.test(field.value) ? (on ? 'Enabled' : 'Disabled') : on ? '1' : '0');
const box = 'w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-brand-600 focus:outline-none focus:ring-1 focus:ring-brand-600 disabled:bg-slate-50 disabled:text-slate-500';

const Value: React.FC<{ field: Field; value: string; onChange: (v: string) => void; disabled: boolean }> = ({ field, value, onChange, disabled }) => {
  const [shown, setShown] = useState(false);
  const id = `set-${field.path}`;
  if (!field.editable && field.kind !== 'secret') {
    return <p className="break-words text-sm font-medium text-slate-900">{field.kind === 'switch' ? (isOn(value) ? 'On' : 'Off') : field.options?.find((o) => o.value === value)?.label || value || '—'}</p>;
  }
  if (field.kind === 'switch') {
    const on = isOn(value);
    return (
      <button id={id} type="button" role="switch" aria-checked={on} aria-label={field.label} disabled={disabled} onClick={() => onChange(onOff(field, !on))} className="flex items-center gap-2 py-1.5 disabled:opacity-50">
        <span className={`relative h-5 w-9 rounded-full transition-colors ${on ? 'bg-brand-600' : 'bg-slate-300'}`}>
          <span className={`absolute left-0.5 top-0.5 h-4 w-4 rounded-full bg-[#fff] transition-transform ${on ? 'translate-x-4' : ''}`} />
        </span>
        <span className="text-sm text-slate-700">{on ? 'On' : 'Off'}</span>
      </button>
    );
  }
  if (field.kind === 'choice') {
    const options = field.options || [];
    return (
      <select id={id} className={box} value={value} disabled={disabled} onChange={(e) => onChange(e.target.value)}>
        {!options.some((o) => o.value === value) && <option value={value}>{value || 'Not set'}</option>}
        {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
      </select>
    );
  }
  if (field.kind === 'secret') {
    return (
      <div className="relative">
        <input id={id} className={`${box} pr-10`} type={shown ? 'text' : 'password'} autoComplete="new-password" value={value} disabled={disabled} placeholder="Type only to change it" onChange={(e) => onChange(e.target.value)} />
        <button type="button" onClick={() => setShown(!shown)} aria-label={shown ? 'Hide password' : 'Show password'} className="absolute inset-y-0 right-0 px-3 text-slate-500 hover:text-slate-900">
          {shown ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
        </button>
      </div>
    );
  }
  return <input id={id} className={box} type={field.kind === 'number' ? 'number' : 'text'} min={field.min} max={field.max} value={value} disabled={disabled} onChange={(e) => onChange(e.target.value)} />;
};

const Fields: React.FC<{ group: Group; changes: Record<string, string>; set: (f: Field, v: string) => void; disabled: boolean }> = ({ group, changes, set, disabled }) => {
  const [open, setOpen] = useState(group.id !== 'other' && group.id !== 'sound');
  const changed = group.fields.filter((f) => f.path in changes).length;
  return (
    <section className="border-t border-slate-200 first:border-t-0">
      <button type="button" onClick={() => setOpen(!open)} aria-expanded={open} className="flex w-full items-center justify-between px-5 py-3.5 text-left hover:bg-slate-50">
        <span className="text-sm font-semibold text-slate-900">
          {group.title}
          {changed > 0 && <span className="ml-2 font-normal text-brand-700">{changed} changed</span>}
        </span>
        <ChevronDown className={`h-4 w-4 text-slate-500 transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>
      {open && (
        <div className="grid grid-cols-1 gap-x-6 gap-y-4 px-5 pb-5 sm:grid-cols-2 xl:grid-cols-3">
          {[...group.fields].sort((a, b) => Number(a.kind === 'secret') - Number(b.kind === 'secret')).map((f) => (
            <div key={f.path} title={f.path}>
              <label htmlFor={`set-${f.path}`} className="mb-1 block break-words text-xs text-slate-600">
                {f.label}
                {f.path in changes && <span className="ml-1.5 text-brand-700">changed</span>}
              </label>
              <Value field={f} value={changes[f.path] ?? f.value} onChange={(v) => set(f, v)} disabled={disabled} />
              {f.help && <p className="mt-1 text-2xs text-slate-500">{f.help}</p>}
            </div>
          ))}
        </div>
      )}
    </section>
  );
};

/**
 * The router's own settings page: shows only what this router really has, with its own values,
 * and sends back only what was changed.
 */
export const RouterSettingsForm: React.FC<{
  deviceId: string;
  area: 'voice' | 'wan';
  connection?: string;
  onChanged?: () => void;
  onAddVoiceWan?: () => void;
}> = ({ deviceId, area, connection, onChanged, onAddVoiceWan }) => {
  const url = `/operator/devices/${deviceId}/router-settings/${area}`;
  const query = connection ? `?connection=${encodeURIComponent(connection)}` : '';
  const [data, setData] = useState<any>(null);
  const [error, setError] = useState<string | null>(null);
  const [changes, setChanges] = useState<Record<string, string>>({});
  const [lineIndex, setLineIndex] = useState<string | null>(null);
  const [busy, setBusy] = useState<'read' | 'save' | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [review, setReview] = useState(false);
  const key = `${url}${query}`;
  const current = useRef(key);
  current.current = key;

  const load = useCallback(async () => {
    const res: any = await api.get(key);
    if (current.current !== key) return null; // another connection was opened meanwhile
    if (res.success) { setData(res); setError(null); } else setError(res.error || 'Could not load the settings');
    return res;
  }, [key]);

  const read = useCallback(async () => {
    setBusy('read');
    setMessage(null);
    const res: any = await api.post(`${url}/read${query}`, {});
    if (!res.success) setMessage(res.error || 'Could not read the router');
    await load();
    setBusy(null);
  }, [url, query, load]);

  useEffect(() => {
    let live = true;
    setData(null); setChanges({}); setMessage(null); setReview(false);
    load().then((res) => {
      // Nothing known yet: ask the router straight away instead of showing an empty page
      if (live && res?.success && res.online && !res.settings && !res.read && !res.unsupported) read();
    });
    return () => { live = false; };
  }, [load, read]);

  const waiting = data?.read?.state === 'waiting' || data?.change?.state === 'waiting';
  const wasWaiting = useRef(false);
  useEffect(() => {
    if (!waiting) {
      if (wasWaiting.current) onChanged?.();
      wasWaiting.current = false;
      return;
    }
    wasWaiting.current = true;
    const t = setInterval(load, 3000);
    return () => clearInterval(t);
  }, [waiting, load]);

  const settings = data?.settings;
  const lines: Line[] = settings?.lines || [];
  const line = lines.find((l) => l.index === lineIndex) || lines[0];
  const groups: Group[] = useMemo(() => (settings ? (area === 'voice' ? settings.server : settings.groups) : []), [settings, area]);
  const allFields = useMemo(() => [...groups, ...lines.flatMap((l) => l.groups)].flatMap((g) => g.fields), [groups, lines]);
  const changed = allFields.filter((f) => f.path in changes);

  const set = (f: Field, v: string) => {
    setMessage(null);
    setChanges((old) => {
      const next = { ...old };
      if (v === f.value) delete next[f.path];
      else next[f.path] = v;
      return next;
    });
  };
  const save = async () => {
    setBusy('save');
    const res: any = await api.put(`${url}${query}`, { changes });
    setReview(false);
    if (res.success) { setChanges({}); await load(); onChanged?.(); }
    else setMessage(res.error || (res.errors || []).map((e: any) => e.message).join(' ') || 'The change was not sent');
    setBusy(null);
  };

  const step: Step | null = data?.change && (data.change.state !== 'done' || Date.now() - new Date(data.change.at).getTime() < 600_000) ? data.change : null;
  const locked = Boolean(data?.locked);
  const disabled = !data?.online || locked || busy !== null || data?.change?.state === 'waiting';
  const show = (f: Field, v: string) => (f.kind === 'secret' ? (v ? 'New password' : 'Empty') : f.kind === 'switch' ? (isOn(v) ? 'On' : 'Off') : f.options?.find((o) => o.value === v)?.label || v || 'Empty');

  return (
    <StateWrapper isLoading={!data && !error} hasData={Boolean(data)} error={error} onRetry={load}>
      {data && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="flex items-center gap-2 text-sm text-slate-600" role="status">
              {data.read?.state === 'waiting' ? <><Loader2 className="h-4 w-4 animate-spin text-brand-600" /> Reading from the router…</>
                : data.readAt ? <>Read from the router {new Date(data.readAt).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })}</>
                : 'Not read from the router yet'}
            </p>
            <Button size="sm" variant="secondary" onClick={read} isLoading={busy === 'read'} disabled={!data.online || data.read?.state === 'waiting'} icon={RefreshCw}>Read again</Button>
          </div>

          {!data.online && <Note tone="warn">The router is offline. These are the values it last sent; they can be changed when it is online again.</Note>}
          {locked && <Note tone="warn" icon={Lock}>The server reaches the router through this connection, so it is locked here. Changing it could cut the router off for good.</Note>}
          {data.read?.state === 'failed' && !data.unsupported && <Note tone="bad">The router did not give its settings{data.read.message ? `: ${data.read.message}` : '.'}</Note>}
          {step?.state === 'waiting' && <Note tone="info">Sent. Waiting for the router to take the change and confirm it…</Note>}
          {step?.state === 'done' && <Note tone="good">The router took the change and confirmed it.</Note>}
          {step?.state === 'failed' && <Note tone="bad">The router did not take the last change{step.message ? `: ${step.message}` : '.'}</Note>}
          {message && <Note tone="bad">{message}</Note>}
          {area === 'voice' && data.hasVoiceWan === false && settings && (
            <Note tone="info">
              This router has no separate internet connection for phone calls. If your phone server needs its own VLAN, add one.
              {onAddVoiceWan && <button type="button" onClick={onAddVoiceWan} className="ml-1 font-semibold text-brand-700 underline">Add phone connection</button>}
            </Note>
          )}

          {!settings && data.read?.state !== 'waiting' && (
            <div className="rounded-xl border border-slate-200 bg-white px-6 py-12 text-center">
              {area === 'voice' && <Phone className="mx-auto mb-3 h-6 w-6 text-slate-400" />}
              <p className="text-sm font-semibold text-slate-900">
                {data.unsupported ? 'This router has no phone settings' : 'No settings from this router yet'}
              </p>
              <p className="mx-auto mt-1 max-w-md text-sm text-slate-600">
                {data.unsupported ? 'It answered that it does not know them. Models without a phone (POTS) port usually do not have them.'
                  : data.online ? 'Press “Read again” to get them.' : 'They will be read when the router is online.'}
              </p>
            </div>
          )}

          {settings && (
            <>
              {area === 'voice' && lines.length > 0 && (
                <div className="rounded-xl border border-slate-200 bg-white">
                  <div className="flex flex-wrap gap-2 border-b border-slate-200 p-3">
                    {lines.map((l, i) => (
                      <button key={l.index} type="button" onClick={() => setLineIndex(l.index)} className={`flex items-center gap-3 rounded-lg border px-3.5 py-2 text-left ${line?.index === l.index ? 'border-brand-600 bg-brand-50' : 'border-slate-200 hover:bg-slate-50'}`}>
                        <Phone className="h-4 w-4 text-slate-600" />
                        <span>
                          <span className="block text-sm font-semibold text-slate-900">Phone {i + 1}{l.number ? `: ${l.number}` : ''}</span>
                          <Badge variant={l.registered ? 'success' : l.registered === null || /^disabled$/i.test(l.status) ? 'neutral' : 'danger'} dot>{l.registered ? 'Working' : /^disabled$/i.test(l.status) ? 'Off' : l.status || 'Not reported'}</Badge>
                        </span>
                      </button>
                    ))}
                  </div>
                  {line?.groups.map((g) => <Fields key={`${line.index}-${g.id}`} group={g} changes={changes} set={set} disabled={disabled} />)}
                </div>
              )}
              {groups.length > 0 && (
                <div className="rounded-xl border border-slate-200 bg-white">
                  {groups.map((g) => <Fields key={g.id} group={g} changes={changes} set={set} disabled={disabled} />)}
                </div>
              )}

              {changed.length > 0 && (
                <div className="sticky bottom-3 z-10 rounded-xl border border-slate-300 bg-white p-4 shadow-elevated">
                  {review && (
                    <ul className="mb-3 max-h-56 space-y-1 overflow-y-auto text-sm">
                      {changed.map((f) => (
                        <li key={f.path} className="flex flex-wrap gap-x-2">
                          <span className="text-slate-600">{f.label}:</span>
                          <span className="text-slate-500 line-through">{f.kind === 'secret' ? 'Old password' : show(f, f.value)}</span>
                          <span className="font-semibold text-slate-900">{show(f, changes[f.path])}</span>
                        </li>
                      ))}
                    </ul>
                  )}
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <p className="text-sm text-slate-700">{changed.length === 1 ? '1 change' : `${changed.length} changes`} not sent yet</p>
                    <div className="flex gap-2">
                      <Button size="sm" variant="ghost" onClick={() => { setChanges({}); setReview(false); }}>Undo all</Button>
                      {review
                        ? <Button size="sm" onClick={save} isLoading={busy === 'save'} disabled={disabled}>Send to router</Button>
                        : <Button size="sm" onClick={() => setReview(true)} disabled={disabled}>Check changes</Button>}
                    </div>
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      )}
    </StateWrapper>
  );
};

const TONE = {
  info: 'border-brand-200 bg-brand-50 text-brand-900',
  good: 'border-emerald-200 bg-emerald-50 text-emerald-900',
  warn: 'border-amber-200 bg-amber-50 text-amber-900',
  bad: 'border-rose-200 bg-rose-50 text-rose-900',
};
export const Note: React.FC<{ tone: keyof typeof TONE; icon?: React.ComponentType<{ className?: string }>; children: React.ReactNode }> = ({ tone, icon, children }) => {
  const Icon = icon || (tone === 'good' ? CheckCircle2 : AlertTriangle);
  return (
    <div className={`flex items-start gap-2.5 rounded-lg border px-3.5 py-2.5 text-sm ${TONE[tone]}`} role={tone === 'bad' ? 'alert' : 'status'}>
      {tone === 'info' ? null : <Icon className="mt-0.5 h-4 w-4 shrink-0" />}
      <div>{children}</div>
    </div>
  );
};
