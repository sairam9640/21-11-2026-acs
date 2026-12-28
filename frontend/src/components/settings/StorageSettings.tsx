import React, { useCallback, useEffect, useState } from 'react';
import { useLanguage } from '../../context/LanguageContext.js';
import { api } from '../../services/api.js';
import { Button, Input } from '../ui/Button.js';
import { toast } from '../ui/Feedback.js';
import { Section, Switch } from './OperationsSettings.js';

/** Addresses change with the region; the owner copies the exact one from the store. */
const EXAMPLES = 'Backblaze B2, Wasabi, AWS S3, Cloudflare R2, MinIO';

export const StorageSettings: React.FC = () => {
  const { lang } = useLanguage();
  const tt = (en: string, te: string) => (lang === 'te' ? te : en);
  const [saved, setSaved] = useState<any>(null);
  const [form, setForm] = useState<any>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState('');

  const take = (s: any) => {
    setSaved(s);
    setForm({ keepDays: s.keepDays, remote: { ...s.remote, password: '' } });
  };
  const load = useCallback(async () => {
    const res: any = await api.storage();
    if (!res.success) return setError(res.error);
    setError('');
    take(res.storage);
  }, []);
  useEffect(() => {
    void load();
  }, [load]);

  if (error) return <p className="text-sm text-rose-700">{error} <button type="button" className="font-medium underline" onClick={load}>{tt('Try again', 'మళ్ళీ')}</button></p>;
  if (!form) return <div className="h-40 animate-pulse rounded-xl bg-slate-100" />;

  const r = form.remote;
  const set = (part: any) => setForm({ ...form, remote: { ...r, ...part } });
  const act = async (name: string, action: string, body: any, done: string) => {
    setBusy(name);
    const res: any = await api.storage(action, body);
    setBusy('');
    if (!res.success) return toast.error(res.error);
    if (name === 'keep') { setSaved(res.storage); setForm({ ...form, keepDays: res.storage.keepDays }); } else take(res.storage);
    toast.success(done);
  };
  const days = (n: number) => (n === 365 ? tt('1 year', '1 సంవత్సరం') : n === 1095 ? tt('3 years', '3 సంవత్సరాలు') : tt(`${n} days`, `${n} రోజులు`));
  const select = 'mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm';
  const { hasSecret: _h, ...before } = saved.remote;
  const { hasSecret: _g, password, ...now } = r;

  return (
    <div className="grid items-start gap-6 xl:grid-cols-2">
      <Section
        title={tt('Copy to a cloud or another server', 'క్లౌడ్ లేదా ఇంకో సర్వర్‌కి కాపీ')}
        help={tt(`Every daily backup is also sent there. Works with ${EXAMPLES}.`, `రోజూ బ్యాకప్ అక్కడికి కూడా వెళ్తుంది. ${EXAMPLES} తో పనిచేస్తుంది.`)}
        saveText={r.on ? tt('Test and save', 'టెస్ట్ చేసి సేవ్') : tt('Save', 'సేవ్')}
        saving={busy === 'remote'}
        changed={Boolean(password) || JSON.stringify(before) !== JSON.stringify(now)}
        onSave={() => act('remote', '', { remote: r }, tt('Saved. The store works.', 'సేవ్ అయింది. స్టోరేజ్ పనిచేస్తోంది.'))}
        extra={saved.remote.on && <Button variant="secondary" isLoading={busy === 'send'} onClick={() => act('send', '/send', {}, tt('The newest backup is there.', 'కొత్త బ్యాకప్ అక్కడ ఉంది.'))}>{tt('Send now', 'ఇప్పుడే పంపు')}</Button>}
      >
        <Switch on={r.on} onChange={(on) => set({ on })} label={tt('Send copies', 'కాపీలు పంపాలి')} />
        {r.on && (
          <div className="grid gap-4 sm:grid-cols-2">
            <Input label={tt('Address of the store (endpoint)', 'స్టోరేజ్ అడ్రస్ (endpoint)')} value={r.endpoint} onChange={(e) => set({ endpoint: e.target.value })} placeholder="s3.ap-south-1.amazonaws.com" />
            <Input label={tt('Region', 'రీజియన్')} value={r.region} onChange={(e) => set({ region: e.target.value })} placeholder="ap-south-1" />
            <Input label={tt('Bucket name', 'బకెట్ పేరు')} value={r.bucket} onChange={(e) => set({ bucket: e.target.value })} helperText={tt('It must be private.', 'ఇది private గా ఉండాలి.')} />
            <Input label={tt('Folder (optional)', 'ఫోల్డర్ (ఐచ్ఛికం)')} value={r.folder} onChange={(e) => set({ folder: e.target.value })} />
            <Input label={tt('Key ID', 'కీ ID')} autoComplete="off" value={r.keyId} onChange={(e) => set({ keyId: e.target.value })} />
            <Input label={tt('Secret key', 'సీక్రెట్ కీ')} type="password" autoComplete="new-password" value={password} onChange={(e) => set({ password: e.target.value })} helperText={saved.remote.hasSecret ? tt('Saved. Empty: it stays.', 'సేవ్ అయి ఉంది. ఖాళీ అయితే పాతదే.') : tt('Stored encrypted.', 'లాక్ చేసి దాచబడుతుంది.')} />
            <label className="block text-sm font-medium text-slate-700">
              {tt('Keep copies there for', 'అక్కడ ఎంత కాలం ఉంచాలి')}
              <select className={select} value={r.keepDays} onChange={(e) => set({ keepDays: Number(e.target.value) })}>{saved.choices.there.map((n: number) => <option key={n} value={n}>{days(n)}</option>)}</select>
            </label>
          </div>
        )}
        {saved.remote.on && (
          <p role="status" className={`text-sm ${saved.error ? 'text-rose-700' : 'text-slate-600'}`}>
            {saved.error || (saved.last ? tt(`Last copy sent ${new Date(saved.last.at).toLocaleString('en-GB')}, ${saved.copies} copies there.`, `చివరి కాపీ ${new Date(saved.last.at).toLocaleString('en-GB')} కి వెళ్ళింది, అక్కడ ${saved.copies} కాపీలు ఉన్నాయి.`) : tt('No copy sent yet. It goes within half an hour of the daily backup.', 'ఇంకా కాపీ వెళ్ళలేదు. రోజువారీ బ్యాకప్ తర్వాత అరగంటలో వెళ్తుంది.'))}
          </p>
        )}
      </Section>

      <Section
        title={tt('Old data on this server', 'ఈ సర్వర్‌లో పాత డేటా')}
        help={tt('Router logs, signal readings, usage graphs and sent messages take most of the space.', 'రూటర్ లాగ్‌లు, సిగ్నల్ రీడింగ్‌లు, డేటా వాడకం గ్రాఫ్‌లు, పంపిన మెసేజ్‌లే ఎక్కువ చోటు తీసుకుంటాయి.')}
        saveText={tt('Save', 'సేవ్')}
        saving={busy === 'keep'}
        changed={form.keepDays !== saved.keepDays}
        onSave={() => act('keep', '', { keepDays: form.keepDays }, tt('Saved.', 'సేవ్ అయింది.'))}
      >
        <label className="block text-sm font-medium text-slate-700">
          {tt('Keep them here for', 'ఇక్కడ ఎంత కాలం ఉంచాలి')}
          <select className={select} value={form.keepDays} onChange={(e) => setForm({ ...form, keepDays: Number(e.target.value) })}>
            {saved.choices.here.map((n: number) => <option key={n} value={n}>{n ? days(n) : tt('The normal time', 'మామూలు సమయం')}</option>)}
          </select>
        </label>
        <p className="text-sm text-slate-600">{tt('Customers, bills, payments, complaints and audit logs are never removed. With cloud copies on, old data is removed only after a fresh copy is there.', 'కస్టమర్లు, బిల్లులు, పేమెంట్లు, కంప్లైంట్లు, ఆడిట్ లాగ్‌లు ఎప్పుడూ తొలగవు. క్లౌడ్ కాపీ ఆన్‌లో ఉంటే, కొత్త కాపీ అక్కడికి చేరాకే పాతది తొలగుతుంది.')}</p>
      </Section>
    </div>
  );
};
