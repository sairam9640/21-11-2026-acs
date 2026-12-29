import React, { useCallback, useEffect, useState } from 'react';
import { CheckCircle2, Copy, ExternalLink, ImagePlus } from 'lucide-react';
import { useLanguage } from '../../context/LanguageContext.js';
import { api } from '../../services/api.js';
import { Button, Input } from '../ui/Button.js';
import { toast } from '../ui/Feedback.js';
import { Section } from './OperationsSettings.js';

export interface BrandValue { domain?: string; color?: string; logo?: string | null }

const COLORS = ['#1a52d6', '#0f766e', '#15803d', '#7c3aed', '#be185d', '#b91c1c', '#c2410c', '#334155'];

/** The picture is made small here: a logo is never shown larger than this. */
async function smallLogo(file: File): Promise<string> {
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    const scale = Math.min(1, 320 / Math.max(image.naturalWidth || 320, image.naturalHeight || 320));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round((image.naturalWidth || 320) * scale));
    canvas.height = Math.max(1, Math.round((image.naturalHeight || 320) * scale));
    canvas.getContext('2d')!.drawImage(image, 0, 0, canvas.width, canvas.height);
    const png = canvas.toDataURL('image/png');
    return png.length < 260_000 ? png : canvas.toDataURL('image/webp', 0.85);
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** Web address, logo and colour. Used while registering and later. */
export const BrandFields: React.FC<{ value: BrandValue; onChange: (value: BrandValue) => void; savedLogo?: string }> = ({ value, onChange, savedLogo }) => {
  const { lang } = useLanguage();
  const tt = (en: string, te: string) => (lang === 'te' ? te : en);
  const logo = value.logo === undefined ? savedLogo : value.logo || '';
  const pick = async (input: HTMLInputElement) => {
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    try {
      onChange({ ...value, logo: await smallLogo(file) });
    } catch {
      toast.error(tt('This picture could not be read. Choose a PNG or JPG.', 'ఈ ఫోటో తెరవలేకపోయాం. PNG లేదా JPG ఎంచుకోండి.'));
    }
  };
  return (
    <div className="space-y-4">
      <Input
        label={tt('Own web address (optional)', 'సొంత వెబ్ అడ్రస్ (ఐచ్ఛికం)')}
        placeholder="portal.mybroadband.com"
        autoCapitalize="none"
        spellCheck={false}
        value={value.domain || ''}
        onChange={(e) => onChange({ ...value, domain: e.target.value.trim() })}
        helperText={tt('Customers and staff open this instead of the platform address. After saving, this page shows what to enter where the domain was bought.', 'కస్టమర్లు, సిబ్బంది దీన్నే తెరుస్తారు. సేవ్ చేశాక, డొమైన్ కొన్న చోట ఏం పెట్టాలో ఇక్కడే కనిపిస్తుంది.')}
      />
      <div className="flex flex-wrap items-start gap-8">
        <div>
          <p className="text-sm font-medium text-slate-700">{tt('Logo', 'లోగో')}</p>
          <div className="mt-1.5 flex items-center gap-3">
            {logo && <img src={logo} alt={tt('Logo', 'లోగో')} className="h-12 w-12 rounded-lg border border-slate-200 bg-[#fff] object-contain" />}
            <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-300 px-3 py-2 text-sm font-medium text-slate-700 focus-within:border-brand-600 hover:bg-slate-50">
              <ImagePlus className="h-4 w-4" />{logo ? tt('Change', 'మార్చండి') : tt('Choose', 'ఎంచుకోండి')}
              <input type="file" accept="image/png,image/jpeg,image/webp" className="sr-only" onChange={(e) => void pick(e.target)} />
            </label>
            {logo && <button type="button" onClick={() => onChange({ ...value, logo: null })} className="text-sm text-slate-600 hover:text-rose-700">{tt('Remove', 'తీసేయండి')}</button>}
          </div>
        </div>
        <fieldset>
          <legend className="text-sm font-medium text-slate-700">{tt('Colour', 'రంగు')}</legend>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            {COLORS.map((c) => (
              <button key={c} type="button" aria-label={c} aria-pressed={value.color === c} onClick={() => onChange({ ...value, color: value.color === c ? '' : c })} className={`h-8 w-8 rounded-full ring-offset-2 ${value.color === c ? 'ring-2 ring-slate-900' : 'hover:ring-2 hover:ring-slate-300'}`} style={{ background: c }} />
            ))}
            <input type="color" aria-label={tt('Another colour', 'వేరే రంగు')} title={tt('Another colour', 'వేరే రంగు')} value={value.color || '#1a52d6'} onChange={(e) => onChange({ ...value, color: e.target.value })} className="h-8 w-10 cursor-pointer rounded border border-slate-300 bg-white" />
          </div>
        </fieldset>
      </div>
    </div>
  );
};

/** Brand of an operator or a company that exists already, with the steps to connect its web address. */
export const BrandSettings: React.FC<{ path: string }> = ({ path }) => {
  const { lang } = useLanguage();
  const tt = (en: string, te: string) => (lang === 'te' ? te : en);
  const [saved, setSaved] = useState<any>(null);
  const [value, setValue] = useState<BrandValue>({});
  const [error, setError] = useState('');
  const [busy, setBusy] = useState('');

  const take = (brand: any) => {
    setSaved(brand);
    setValue({ domain: brand.domain, color: brand.color });
  };
  const load = useCallback(async () => {
    const res: any = await api.get(path);
    if (!res.success) return setError(res.error);
    setError('');
    take(res.brand);
  }, [path]);
  useEffect(() => {
    void load();
  }, [load]);

  const save = async () => {
    setBusy('save');
    const res: any = await api.put(path, value);
    setBusy('');
    if (!res.success) return toast.error(res.error);
    take(res.brand);
    window.dispatchEvent(new Event('brand:changed'));
    toast.success(tt('Saved.', 'సేవ్ అయింది.'));
  };
  const check = async () => {
    setBusy('check');
    await load();
    setBusy('');
  };
  const copy = (text: string) => navigator.clipboard?.writeText(text).then(() => toast.success(tt('Copied.', 'కాపీ అయింది.')), () => undefined);

  if (error) return <p className="text-sm text-rose-700">{error} <button type="button" className="font-medium underline" onClick={load}>{tt('Try again', 'మళ్ళీ')}</button></p>;
  if (!saved) return <div className="h-40 animate-pulse rounded-xl bg-slate-100" />;
  const changed = (value.domain || '') !== saved.domain || (value.color || '') !== saved.color || value.logo !== undefined;
  const state = saved.working && (saved.pointsHere || !saved.dns.value)
    ? tt('Working', 'పనిచేస్తోంది')
    : saved.pointsHere
    ? tt('The domain points here. Open it once; the first time it can take a minute.', 'డొమైన్ ఇక్కడికే చూపిస్తోంది. ఒకసారి తెరవండి; మొదటిసారి ఒక నిమిషం పట్టవచ్చు.')
    : saved.pointsTo.length
    ? tt(`Now it points to ${saved.pointsTo.join(', ')}.`, `ఇప్పుడు ఇది ${saved.pointsTo.join(', ')} కు చూపిస్తోంది.`)
    : tt('Nothing is entered at the domain yet. A change there can take up to a few hours.', 'డొమైన్ దగ్గర ఇంకా ఏమీ పెట్టలేదు. పెట్టాక కొన్ని గంటలు పట్టవచ్చు.');

  return (
    <Section title={tt('Name on the web, logo and colour', 'వెబ్ అడ్రస్, లోగో, రంగు')} help={tt('Shown on the sign-in pages and in the apps of staff and customers.', 'లాగిన్ పేజీల్లో, సిబ్బంది, కస్టమర్ల యాప్‌లో కనిపిస్తాయి.')} saveText={tt('Save', 'సేవ్')} saving={busy === 'save'} changed={changed} onSave={save}>
      <BrandFields value={value} onChange={setValue} savedLogo={saved.logoUrl} />
      {saved.domain && (
        <div className="rounded-lg border border-slate-200 p-4">
          <p className="text-sm font-medium text-slate-900">{tt('Enter this where the domain was bought (GoDaddy, Hostinger, Cloudflare…), on its DNS page', 'డొమైన్ కొన్న చోట (GoDaddy, Hostinger, Cloudflare…) DNS పేజీలో ఇది పెట్టండి')}</p>
          <dl className="mt-3 grid gap-x-6 gap-y-3 text-sm sm:grid-cols-3">
            {([[tt('Type', 'రకం'), saved.dns.type], [tt('Name', 'పేరు'), saved.dns.name], [tt('Value (IP address)', 'విలువ (IP అడ్రస్)'), saved.dns.value]] as const).map(([label, text]) => (
              <div key={label} className="min-w-0">
                <dt className="text-xs text-slate-500">{label}</dt>
                <dd className="flex items-center gap-1 font-mono text-slate-900">
                  <span className="break-all">{text || tt('The internet address (public IP) of this server', 'ఈ సర్వర్ పబ్లిక్ IP అడ్రస్')}</span>
                  {text && <button type="button" onClick={() => copy(text)} aria-label={tt(`Copy ${text}`, `${text} కాపీ`)} className="rounded p-1.5 text-slate-500 hover:bg-slate-100"><Copy className="h-3.5 w-3.5" /></button>}
                </dd>
              </div>
            ))}
          </dl>
          <p className="mt-3 text-xs text-slate-500">{tt('No keys are needed: the secure https lock is made and renewed by this server.', 'కీస్ ఏమీ అవసరం లేదు: https తాళం ఈ సర్వరే తయారుచేసి, రెన్యూ చేస్తుంది.')}</p>
          <div className="mt-3 flex flex-wrap items-center gap-2" role="status">
            <p className={`mr-auto flex items-center gap-1.5 text-sm ${saved.working ? 'text-emerald-700' : 'text-amber-800'}`}>{saved.working && <CheckCircle2 className="h-4 w-4 shrink-0" />}{state}</p>
            <Button size="sm" variant="secondary" isLoading={busy === 'check'} onClick={check}>{tt('Check', 'చెక్ చేయండి')}</Button>
            {(saved.pointsHere || saved.working) && <a href={`https://${saved.domain}`} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 rounded-lg px-3 py-1.5 text-sm font-medium text-brand-700 hover:bg-brand-50">{tt('Open', 'తెరవండి')}<ExternalLink className="h-3.5 w-3.5" /></a>}
          </div>
        </div>
      )}
    </Section>
  );
};
