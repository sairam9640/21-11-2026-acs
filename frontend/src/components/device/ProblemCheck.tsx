import React, { useCallback, useEffect, useState } from 'react';
import { AlertTriangle, CheckCircle2, HelpCircle, RefreshCw, XCircle } from 'lucide-react';
import { api } from '../../services/api';
import { useLanguage } from '../../context/LanguageContext';

export interface Check { id: string; state: 'ok' | 'warn' | 'bad' | 'unknown'; code: string; values?: Record<string, any> }
type Say = { en: string; te: string };
type Text = Say & { fix?: Say };

const NAMES: Record<string, Say> = {
  account: { en: 'Plan and account', te: 'ప్లాన్, అకౌంట్' },
  link: { en: 'Router linked', te: 'రూటర్ లింక్' },
  router: { en: 'Router power and connection', te: 'రూటర్ కనెక్షన్' },
  signal: { en: 'Fibre signal', te: 'ఫైబర్ సిగ్నల్' },
  login: { en: 'Internet login', te: 'ఇంటర్నెట్ లాగిన్ (PPPoE)' },
  vlan: { en: 'VLAN', te: 'VLAN' },
  address: { en: 'Internet address', te: 'IP అడ్రస్' },
  wifi: { en: 'Wi-Fi', te: 'వైఫై' },
  others: { en: 'Neighbours on the same fibre', te: 'అదే ఫైబర్‌లో పక్కవాళ్లు' },
  change: { en: 'Last change sent', te: 'చివరగా పంపిన మార్పు' },
};
const t = (en: string, te: string, fixEn?: string, fixTe?: string): Text => ({ en, te, ...(fixEn ? { fix: { en: fixEn, te: fixTe! } } : {}) });
const TEXT: Record<string, Text> = {
  'account.active': t('Active', 'యాక్టివ్'),
  'account.suspended': t('The customer is suspended', 'కస్టమర్ సస్పెండ్ అయి ఉన్నారు', 'Take the payment, then activate the customer.', 'డబ్బు తీసుకుని కస్టమర్‌ను యాక్టివేట్ చేయండి.'),
  'account.left': t('The customer has left', 'కస్టమర్ కనెక్షన్ మానేశారు'),
  'account.plan_over': t('The plan ended {days} days ago', 'ప్లాన్ అయిపోయి {days} రోజులు అయింది', 'Renew the plan.', 'ప్లాన్ రెన్యూ చేయండి.'),
  'link.no_router': t('No router is linked to this customer', 'ఈ కస్టమర్‌కు రూటర్ లింక్ కాలేదు', 'Link the router with its serial number.', 'సీరియల్ నంబర్‌తో రూటర్‌ను లింక్ చేయండి.'),
  'link.other_customer': t('The router is linked to another customer', 'రూటర్ వేరే కస్టమర్‌కు లింక్ అయి ఉంది', 'Check the serial number on the router and link it again.', 'రూటర్ మీద సీరియల్ నంబర్ చూసి మళ్లీ లింక్ చేయండి.'),
  'router.online': t('Online', 'ఆన్‌లైన్'),
  'router.no_power': t('The router lost power', 'రూటర్‌కు కరెంట్ పోయింది', 'Ask the customer to check the adapter and the power.', 'అడాప్టర్, కరెంట్ చూడమని కస్టమర్‌కు చెప్పండి.'),
  'router.no_light': t('No light on the fibre (LOS)', 'ఫైబర్‌లో లైట్ రావట్లేదు (LOS)', 'The fibre is cut, bent or unplugged. Send a technician.', 'ఫైబర్ కట్ అయి ఉండొచ్చు లేదా ఊడిపోయి ఉండొచ్చు. టెక్నీషియన్‌ను పంపండి.'),
  'router.never_seen': t('The router has never connected to the server', 'రూటర్ ఒక్కసారి కూడా సర్వర్‌కు కనెక్ట్ కాలేదు', 'Check the ACS address and login in the router.', 'రూటర్‌లో ACS అడ్రస్, లాగిన్ చూడండి.'),
  'router.silent': t('The router stopped answering {ago} ago', 'రూటర్ {ago} నుంచి సమాధానం ఇవ్వట్లేదు', 'Ask if the power is on and if the LOS light is red.', 'కరెంట్ ఉందా, LOS లైట్ ఎర్రగా ఉందా అని అడగండి.'),
  'router.olt_down': t('The OLT {olt} does not answer', 'OLT {olt} సమాధానం ఇవ్వట్లేదు', 'Check the power and the network of the OLT. All its customers are affected.', 'OLT కరెంట్, నెట్‌వర్క్ చూడండి. దాని కస్టమర్లందరికీ సమస్య ఉంటుంది.'),
  'router.silent_light_ok': t('Power and fibre are fine, but the router has not reported for {ago}', 'కరెంట్, ఫైబర్ బాగున్నాయి, కానీ రూటర్ {ago} నుంచి రిపోర్ట్ చేయట్లేదు', 'Check the internet login, the VLAN and the ACS address. A restart of the router may help.', 'ఇంటర్నెట్ లాగిన్, VLAN, ACS అడ్రస్ చూడండి. రూటర్ రీస్టార్ట్ చేసినా రావచ్చు.'),
  'others.area_power': t('Power cut in the area: {count} customers off, {place}', 'ఏరియాలో కరెంట్ పోయింది: {count} మంది ఆఫ్, {place}', 'Wait for the power. No visit is needed.', 'కరెంట్ వచ్చే వరకు ఆగండి. ఎవరినీ పంపాల్సిన పని లేదు.'),
  'others.area_fibre': t('Fibre cable cut: {count} customers off, {place}', 'ఫైబర్ కేబుల్ కట్: {count} మంది ఆఫ్, {place}', 'Send the cable team. The fibre map shows where to look.', 'కేబుల్ టీమ్‌ను పంపండి. ఎక్కడ చూడాలో ఫైబర్ మ్యాప్‌లో ఉంటుంది.'),
  'others.area_down': t('Many are off together: {count} customers, {place}', 'చాలామందికి ఒకేసారి పోయింది: {count} మంది, {place}', 'The problem is in the line or the OLT, not in this house.', 'సమస్య లైన్‌లో లేదా OLT లో ఉంది, ఈ ఇంట్లో కాదు.'),
  'others.many': t('{off} of {total} are off, {place}', '{total} మందిలో {off} మంది ఆఫ్, {place}', 'The problem is in the shared cable or box, not in this house.', 'సమస్య అందరికీ కలిసిన కేబుల్ లేదా బాక్స్‌లో ఉంది, ఈ ఇంట్లో కాదు.'),
  'others.some': t('{off} of {total} are off, {place}', '{total} మందిలో {off} మంది ఆఫ్, {place}'),
  'others.only_one': t('Only this house is off; {working} others work, {place}', 'ఈ ఇంటికి మాత్రమే పోయింది; మిగతా {working} మందికి వస్తోంది, {place}'),
  'signal.good': t('Good: {rx} dBm', 'బాగుంది: {rx} dBm'),
  'signal.low': t('A little low: {rx} dBm', 'కొంచెం తక్కువ: {rx} dBm', 'Clean the connector before it gets worse.', 'ఇంకా తగ్గకముందే కనెక్టర్ క్లీన్ చేయండి.'),
  'signal.weak': t('Too weak: {rx} dBm', 'చాలా బలహీనం: {rx} dBm', 'Check the connector, joints and splitter.', 'కనెక్టర్, జాయింట్, స్ప్లిటర్ చూడండి.'),
  'signal.too_strong': t('Too strong: {rx} dBm', 'చాలా ఎక్కువ: {rx} dBm', 'Add an attenuator.', 'అటెన్యుయేటర్ పెట్టండి.'),
  'signal.old_reading': t('Last reading before it went offline: {rx} dBm', 'ఆఫ్‌లైన్ అయ్యే ముందు రీడింగ్: {rx} dBm'),
  'signal.no_reading': t('The router does not report it', 'రూటర్ చెప్పట్లేదు'),
  'login.connected': t('Connected', 'కనెక్ట్ అయింది'),
  'login.no_connection': t('The router has no internet connection set up', 'రూటర్‌లో ఇంటర్నెట్ కనెక్షన్ (WAN) లేదు', 'Add the connection on the Internet page.', 'ఇంటర్నెట్ పేజీలో కనెక్షన్ యాడ్ చేయండి.'),
  'login.other_user': t('The router uses {router}, the customer record says {record}', 'రూటర్‌లో {router} ఉంది, రికార్డులో {record} ఉంది', 'Put the right user name in the router.', 'రూటర్‌లో సరైన యూజర్ నేమ్ పెట్టండి.'),
  'login.wrong_password': t('Wrong PPPoE user name or password', 'PPPoE యూజర్ నేమ్ లేదా పాస్‌వర్డ్ తప్పు', 'Send the right login to the router.', 'సరైన లాగిన్ రూటర్‌కు పంపండి.'),
  'login.server_silent': t('The internet server does not answer', 'ఇంటర్నెట్ సర్వర్ సమాధానం ఇవ్వట్లేదు', 'Check the VLAN and the BNG.', 'VLAN, BNG చూడండి.'),
  'login.turned_off': t('The connection is turned off in the router', 'రూటర్‌లో కనెక్షన్ ఆఫ్ చేసి ఉంది', 'Turn it on, on the Internet page.', 'ఇంటర్నెట్ పేజీలో ఆన్ చేయండి.'),
  'login.not_connected': t('Not connected {error}', 'కనెక్ట్ కాలేదు {error}', 'Check the login and the VLAN.', 'లాగిన్, VLAN చూడండి.'),
  'login.offline': t('Cannot tell while the router is offline', 'రూటర్ ఆఫ్‌లైన్‌లో ఉంది కాబట్టి తెలియదు'),
  'login.not_reported': t('The router does not report it', 'రూటర్ చెప్పట్లేదు'),
  'vlan.match': t('{router}, same as the customer record', '{router}, రికార్డుతో సరిపోయింది'),
  'vlan.router_only': t('{router} in the router; no VLAN in the customer record', 'రూటర్‌లో {router}; రికార్డులో VLAN లేదు'),
  'vlan.different': t('The router has {router}, the customer record says {record}', 'రూటర్‌లో {router}, రికార్డులో {record}', 'Find out which one is right and correct the other.', 'ఏది కరెక్టో చూసి రెండోది సరిచేయండి.'),
  'vlan.not_reported': t('The router does not report it', 'రూటర్ చెప్పట్లేదు'),
  'address.has_ip': t('{ip}', '{ip}'),
  'address.no_ip': t('No address from the internet server', 'సర్వర్ నుంచి IP రాలేదు', 'Check the login and the VLAN.', 'లాగిన్, VLAN చూడండి.'),
  'address.not_reported': t('The router does not report it', 'రూటర్ చెప్పట్లేదు'),
  'wifi.on': t('On: {name}', 'ఆన్: {name}'),
  'wifi.off': t('Wi-Fi is turned off', 'వైఫై ఆఫ్ చేసి ఉంది', 'Turn it on, on the Wi-Fi page.', 'వైఫై పేజీలో ఆన్ చేయండి.'),
  'wifi.open': t('{name} has no password', '{name} కు పాస్‌వర్డ్ లేదు', 'Set a password so that others cannot use it.', 'వేరేవాళ్లు వాడకుండా పాస్‌వర్డ్ పెట్టండి.'),
  'wifi.not_reported': t('The router does not report it', 'రూటర్ చెప్పట్లేదు'),
  'change.last_failed': t('The router refused the last change', 'చివరి మార్పును రూటర్ తీసుకోలేదు', 'Open the task list to see why, then send it again.', 'కారణం టాస్క్ లిస్ట్‌లో చూసి మళ్లీ పంపండి.'),
  'change.waiting': t('A change is waiting for the router', 'ఒక మార్పు రూటర్ కోసం వేచి ఉంది'),
};
const fill = (s: string, values?: Record<string, any>) => s.replace(/\{(\w+)\}/g, (_, k) => String(values?.[k] ?? '')).trim();

export const checkName = (c: Check, lang: 'en' | 'te') => NAMES[c.id]?.[lang] || c.id;
const span = (minutes: number, lang: 'en' | 'te') => {
  const [count, en, te] = minutes < 120 ? [minutes, 'minutes', 'నిమిషాల'] : minutes < 2880 ? [Math.round(minutes / 60), 'hours', 'గంటల'] : [Math.round(minutes / 1440), 'days', 'రోజుల'];
  return `${count} ${lang === 'te' ? te : en}`;
};
export const checkText = (c: Check, lang: 'en' | 'te') => fill(TEXT[`${c.id}.${c.code}`]?.[lang] || c.code, c.id === 'others' ? { ...c.values, place: c.values?.place || (lang === 'te' ? 'అదే బాక్స్' : 'same box') } : c.values?.minutes != null ? { ...c.values, ago: span(Number(c.values.minutes), lang) } : c.values);
export const checkFix = (c: Check, lang: 'en' | 'te') => TEXT[`${c.id}.${c.code}`]?.fix?.[lang] || '';

export const StateIcon: React.FC<{ state: Check['state']; className?: string }> = ({ state, className = 'h-4 w-4' }) =>
  state === 'ok' ? <CheckCircle2 className={`${className} shrink-0 text-emerald-600`} />
    : state === 'bad' ? <XCircle className={`${className} shrink-0 text-rose-600`} />
    : state === 'warn' ? <AlertTriangle className={`${className} shrink-0 text-amber-600`} />
    : <HelpCircle className={`${className} shrink-0 text-slate-400`} />;

/** "Why is it not working?" for one customer or one router. */
export const ProblemCheck: React.FC<{ kind: 'customer' | 'device'; id: string; refreshKey?: any }> = ({ kind, id, refreshKey }) => {
  const { lang: language } = useLanguage();
  const [data, setData] = useState<{ checks: Check[]; cause: Check | null } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const load = useCallback(async () => {
    setLoading(true);
    const res: any = await api.get(`/operator/problems/${kind}/${id}`);
    if (res.success) { setData(res as any); setError(null); } else setError(res.error || 'Could not check');
    setLoading(false);
  }, [kind, id]);
  useEffect(() => { load(); }, [load, refreshKey]);
  const te = language === 'te';
  const cause = data?.cause;
  return (
    <div className="rounded-xl border border-slate-200 bg-white">
      <div className="flex items-start justify-between gap-3 border-b border-slate-200 px-5 py-4">
        <div className="min-w-0">
          {error ? <p className="text-sm text-rose-700">{error}</p>
            : !data ? <p className="text-sm text-slate-500">{te ? 'చూస్తోంది…' : 'Checking…'}</p>
            : cause ? (
              <>
                <p className="flex items-start gap-2 text-base font-semibold text-slate-900"><StateIcon state={cause.state} className="mt-0.5 h-5 w-5" />{checkText(cause, language)}</p>
                {checkFix(cause, language) && <p className="mt-1 pl-7 text-sm text-slate-600">{checkFix(cause, language)}</p>}
              </>
            ) : <p className="flex items-center gap-2 text-base font-semibold text-slate-900"><StateIcon state="ok" className="h-5 w-5" />{te ? 'ఏ సమస్యా కనిపించలేదు' : 'No problem found'}</p>}
        </div>
        <button type="button" onClick={load} aria-label={te ? 'మళ్లీ చూడు' : 'Check again'} title={te ? 'మళ్లీ చూడు' : 'Check again'} className="rounded-lg p-2 text-slate-500 hover:bg-slate-100 hover:text-slate-900">
          <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
        </button>
      </div>
      {data && (
        <ul className="grid grid-cols-1 md:grid-cols-2">
          {data.checks.map((c) => (
            <li key={c.id} className="flex items-start gap-2.5 border-b border-slate-100 px-5 py-2.5 text-sm">
              <StateIcon state={c.state} className="mt-0.5 h-4 w-4" />
              <span className="min-w-0 break-words"><span className="text-slate-500">{checkName(c, language)}: </span><span className="text-slate-900">{checkText(c, language)}</span></span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
};
