import React, { useEffect, useRef, useState } from 'react';
import { Copy, KeyRound } from 'lucide-react';
import { useLanguage } from '../../context/LanguageContext.js';
import { api } from '../../services/api.js';
import { Button, Input } from '../ui/Button.js';
import { toast } from '../ui/Feedback.js';
import { Modal } from '../ui/Modal.js';

const useTt = () => {
  const { lang } = useLanguage();
  return (en: string, te: string) => (lang === 'te' ? te : en);
};

/** Asks for the second code while someone signs in. Shown once for the whole website. */
export const TwoStepQuestion: React.FC = () => {
  const tt = useTt();
  const [ask, setAsk] = useState<{ wrong: string | null } | null>(null);
  const [code, setCode] = useState('');
  const answer = useRef<((code: string | null) => void) | null>(null);
  useEffect(() => {
    api.askSecondCode = (wrong) => new Promise((resolve) => {
      answer.current = resolve;
      setCode('');
      setAsk({ wrong });
    });
    return () => { api.askSecondCode = null; };
  }, []);
  const done = (value: string | null) => {
    setAsk(null);
    answer.current?.(value);
    answer.current = null;
  };
  return (
    <Modal isOpen={Boolean(ask)} onClose={() => done(null)} title={tt('Second code', 'రెండో కోడ్')} maxWidth="sm">
      <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); done(code.trim()); }}>
        <Input label={tt('Code from your authenticator app', 'మీ Authenticator యాప్‌లోని కోడ్')} autoFocus required autoComplete="one-time-code" maxLength={16} value={code} onChange={(e) => setCode(e.target.value)} helperText={tt('No phone with you? Use one of your recovery codes.', 'ఫోన్ దగ్గర లేదా? మీరు దాచుకున్న రికవరీ కోడ్ ఇవ్వండి.')} />
        {ask?.wrong && <p role="alert" className="text-sm text-rose-700">{ask.wrong}</p>}
        <Button type="submit" className="w-full" disabled={!code.trim()}>{tt('Sign in', 'లాగిన్')}</Button>
      </form>
    </Modal>
  );
};

/** Turns the second sign-in step on or off for the person who is signed in. */
export const TwoStepButton: React.FC<{ className?: string; icon?: boolean }> = ({ className, icon }) => {
  const tt = useTt();
  const [open, setOpen] = useState(false);
  const [state, setState] = useState<{ on: boolean; recoveryLeft: number } | null>(null);
  const [setup, setSetup] = useState<{ key: string; qr: string } | null>(null);
  const [codes, setCodes] = useState<string[] | null>(null);
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const label = tt('Two-step sign-in', 'రెండు దశల లాగిన్');

  const load = async () => {
    const res: any = await api.get('/auth/two-step');
    res.success ? setState({ on: res.on, recoveryLeft: res.recoveryLeft }) : setError(res.error);
  };
  const show = () => {
    setSetup(null);
    setCodes(null);
    setCode('');
    setError('');
    setState(null);
    setOpen(true);
    void load();
  };
  const send = async (step: 'start' | 'confirm' | 'off') => {
    setBusy(true);
    setError('');
    const res: any = await api.post(`/auth/two-step/${step}`, step === 'start' ? {} : { code: code.trim() });
    setBusy(false);
    if (!res.success) return setError(res.error);
    setCode('');
    if (step === 'start') return setSetup({ key: res.key, qr: res.qr });
    setSetup(null);
    if (step === 'confirm') setCodes(res.recoveryCodes);
    else toast.success(tt('Two-step sign-in is off.', 'రెండు దశల లాగిన్ ఆఫ్ అయింది.'));
    void load();
  };
  const codeField = <Input label={tt('6-digit code from the app', 'యాప్‌లోని 6 అంకెల కోడ్')} required autoComplete="one-time-code" maxLength={16} value={code} onChange={(e) => setCode(e.target.value)} />;

  return (
    <>
      <button type="button" className={className} onClick={show} title={icon ? label : undefined} aria-label={icon ? label : undefined}>{icon ? <KeyRound className="h-4 w-4" /> : label}</button>
      <Modal isOpen={open} onClose={() => setOpen(false)} title={label} maxWidth="sm">
        <div className="space-y-4 text-sm text-slate-700">
          {!state && !error && <div className="h-16 animate-pulse rounded-lg bg-slate-100" />}
          {codes ? (
            <>
              <p>{tt('It is on. Keep these recovery codes in a safe place. Each works once, if you lose your phone. They are not shown again.', 'ఆన్ అయింది. ఈ రికవరీ కోడ్‌లు భద్రంగా దాచుకోండి. ఫోన్ పోతే ఒక్కోటి ఒక్కసారి పనిచేస్తుంది. ఇవి మళ్ళీ కనిపించవు.')}</p>
              <ul className="grid grid-cols-2 gap-1 rounded-lg bg-slate-50 p-3 font-mono text-slate-900">{codes.map((c) => <li key={c}>{c}</li>)}</ul>
              <div className="flex justify-end gap-2">
                <Button variant="secondary" icon={Copy} onClick={() => navigator.clipboard?.writeText(codes.join('\n')).then(() => toast.success(tt('Copied.', 'కాపీ అయింది.')), () => toast.error(tt('Write them down; copying did not work.', 'కాపీ అవ్వలేదు; రాసుకోండి.')))}>{tt('Copy', 'కాపీ')}</Button>
                <Button onClick={() => setOpen(false)}>{tt('I kept them', 'దాచుకున్నాను')}</Button>
              </div>
            </>
          ) : setup ? (
            <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); void send('confirm'); }}>
              <p>{tt('Scan this with Google Authenticator or a similar app, then type the code it shows.', 'Google Authenticator లాంటి యాప్‌తో దీన్ని స్కాన్ చేసి, అందులో వచ్చే కోడ్ ఇవ్వండి.')}</p>
              <img src={setup.qr} alt={tt('Code to scan', 'స్కాన్ చేసే కోడ్')} className="mx-auto h-48 w-48" />
              <p className="break-all text-center font-mono text-xs text-slate-600">{setup.key}</p>
              {codeField}
              <Button type="submit" className="w-full" isLoading={busy} disabled={code.trim().length < 6}>{tt('Turn on', 'ఆన్ చేయి')}</Button>
            </form>
          ) : state?.on ? (
            <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); void send('off'); }}>
              <p>{tt(`It is on. ${state.recoveryLeft} recovery codes are left.`, `ఆన్‌లో ఉంది. ${state.recoveryLeft} రికవరీ కోడ్‌లు మిగిలాయి.`)}</p>
              {codeField}
              <Button type="submit" variant="danger" className="w-full" isLoading={busy} disabled={code.trim().length < 6}>{tt('Turn off', 'ఆఫ్ చేయి')}</Button>
            </form>
          ) : state ? (
            <>
              <p>{tt('After your password or WhatsApp code, a second code from your phone is asked. Someone who learns your password still cannot get in.', 'పాస్‌వర్డ్ లేదా WhatsApp కోడ్ తర్వాత మీ ఫోన్‌లోని రెండో కోడ్ అడుగుతుంది. పాస్‌వర్డ్ ఎవరికైనా తెలిసినా లోపలికి రాలేరు.')}</p>
              <Button className="w-full" isLoading={busy} onClick={() => void send('start')}>{tt('Set it up', 'మొదలుపెట్టు')}</Button>
            </>
          ) : null}
          {error && <p role="alert" className="text-rose-700">{error}</p>}
        </div>
      </Modal>
    </>
  );
};
