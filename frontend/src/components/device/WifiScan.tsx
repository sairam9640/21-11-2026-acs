import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Radar } from 'lucide-react';
import { api } from '../../services/api.js';
import { useLanguage } from '../../context/LanguageContext.js';
import { runRouterTest, type RouterTestView } from '../../utils/routerTest.js';
import { Button } from '../ui/Button.js';
import { confirmDialog, toast } from '../ui/Feedback.js';

interface Network { ssid: string; bssid: string; band: string | null; channel: number | null; widthMhz: number | null; signalDbm: number | null; signalPercent: number | null; security: string | null; own: boolean }
interface Advice { band: '2.4GHz' | '5GHz'; networks: number; current: number | null; best: number; change: boolean; crowding: Array<{ channel: number; load: number }> }
interface Scan { at: string; passes: number; networks: Network[]; advice: Advice[] }

const bandName = (band: string | null) => (band ? band.replace('GHz', ' GHz') : '—');

/** Lets the router listen for other Wi-Fi networks and says which channel is quiet. */
export const WifiScan: React.FC<{ deviceId: string; online: boolean; onChanged?: () => void }> = ({ deviceId, online, onChanged }) => {
  const { lang } = useLanguage();
  const tt = (en: string, te: string) => (lang === 'te' ? te : en);
  const [scan, setScan] = useState<Scan | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [test, setTest] = useState<RouterTestView | null>(null);
  const [error, setError] = useState('');
  const [startedAt, setStartedAt] = useState<number | null>(null);
  const [now, setNow] = useState(Date.now());
  const [moving, setMoving] = useState('');
  const [sent, setSent] = useState<Record<string, number>>({});
  const abort = useRef<AbortController | null>(null);

  const load = useCallback(async () => {
    const res: any = await api.get(`/operator/devices/${deviceId}/wifi-scan`);
    if (res.success) setScan(res.scan);
    else setError(res.error || 'Could not load the last scan.');
    setLoaded(true);
  }, [deviceId]);
  useEffect(() => {
    setScan(null);
    setLoaded(false);
    setError('');
    setSent({});
    void load();
    return () => abort.current?.abort();
  }, [load]);
  useEffect(() => {
    if (!startedAt) return;
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [startedAt]);

  const start = async () => {
    const ok = await confirmDialog({
      title: tt('Scan the Wi-Fi around this house?', 'ఈ ఇంటి చుట్టూ Wi-Fi స్కాన్ చేయాలా?'),
      message: tt('It takes about 2 minutes. The Wi-Fi of this house may stop during that time.', 'సుమారు 2 నిమిషాలు పడుతుంది. ఆ టైమ్‌లో ఈ ఇంటి Wi-Fi ఆగిపోవచ్చు.'),
      confirmLabel: tt('Start the scan', 'స్కాన్ మొదలుపెట్టు'),
    });
    if (!ok) return;
    const ctrl = new AbortController();
    abort.current = ctrl;
    setError('');
    setSent({});
    setTest(null);
    setStartedAt(Date.now());
    setNow(Date.now());
    try {
      const last = await runRouterTest(deviceId, { type: 'wifi_survey' }, setTest, ctrl.signal);
      if (ctrl.signal.aborted) return;
      if (last.state === 'failed') setError(last.message || tt('The router did not complete the scan.', 'రూటర్ స్కాన్ పూర్తి చేయలేదు.'));
      else if (last.state !== 'done') setError(tt('The router has not answered yet. The report will appear here when it does.', 'రూటర్ ఇంకా సమాధానం ఇవ్వలేదు. వచ్చాక రిపోర్ట్ ఇక్కడ కనిపిస్తుంది.'));
      else if (last.result?.success === false) setError(last.result.rawOutput || last.result.error || tt('The scan failed.', 'స్కాన్ ఫెయిల్ అయింది.'));
      await load();
    } catch (err: any) {
      if (!ctrl.signal.aborted) setError(err.message);
    } finally {
      if (!ctrl.signal.aborted) setStartedAt(null);
    }
  };

  const move = async (a: Advice) => {
    const ok = await confirmDialog({
      title: tt(`Move ${bandName(a.band)} Wi-Fi to channel ${a.best}?`, `${bandName(a.band)} Wi-Fi ని ఛానెల్ ${a.best} కి మార్చాలా?`),
      message: tt('Phones and TVs will lose Wi-Fi for a few seconds and join again.', 'ఫోన్లు, టీవీలకు కొన్ని సెకన్లు Wi-Fi పోయి మళ్ళీ వస్తుంది.'),
      confirmLabel: tt('Change the channel', 'ఛానెల్ మార్చు'),
    });
    if (!ok) return;
    setMoving(a.band);
    const res: any = await api.put(`/operator/devices/${deviceId}/configuration`, { [a.band === '5GHz' ? 'wifi5g' : 'wifi24']: { channel: a.best } });
    setMoving('');
    if (!res.success) return toast.error(res.error);
    setSent((s) => ({ ...s, [a.band]: a.best }));
    toast.success(tt(`Channel ${a.best} was sent to the router.`, `ఛానెల్ ${a.best} రూటర్‌కు పంపాం.`));
    onChanged?.();
  };

  const seconds = startedAt ? Math.floor((now - startedAt) / 1000) : 0;
  const passes = (test as any)?.passes || 0;
  const signal = (n: Network) => (n.signalDbm !== null ? `${n.signalDbm} dBm` : n.signalPercent !== null ? `${n.signalPercent}%` : '—');

  return (
    <section className="space-y-4 rounded-xl border border-slate-200 bg-white p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="text-base font-semibold text-slate-900">{tt('Wi-Fi around the house', 'ఇంటి చుట్టూ ఉన్న Wi-Fi')}</h3>
          <p className="text-sm text-slate-500">{scan ? tt(`Last scan ${new Date(scan.at).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })}`, `చివరి స్కాన్ ${new Date(scan.at).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })}`) : tt('Finds the quiet channel for this router.', 'ఈ రూటర్‌కు ఖాళీగా ఉన్న ఛానెల్ చూపిస్తుంది.')}</p>
        </div>
        <Button icon={Radar} onClick={start} isLoading={Boolean(startedAt)} disabled={!online}>{startedAt ? tt('Scanning', 'స్కాన్ అవుతోంది') : scan ? tt('Scan again', 'మళ్ళీ స్కాన్') : tt('Scan now', 'స్కాన్ చేయి')}</Button>
      </div>
      {!online && <p className="text-sm text-amber-800">{tt('The router is offline. It can scan only when it is online.', 'రూటర్ ఆఫ్‌లైన్‌లో ఉంది. ఆన్‌లైన్‌లో ఉంటేనే స్కాన్ అవుతుంది.')}</p>}
      {startedAt && (
        <div role="status" className="rounded-lg bg-slate-50 p-4">
          <div className="flex justify-between gap-3 text-sm">
            <span className="font-medium text-slate-900">
              {test?.state === 'running' || passes ? tt('The router is listening', 'రూటర్ వింటోంది') : tt('Calling the router', 'రూటర్‌ను పిలుస్తోంది')}
              {passes > 0 && ` · ${tt(`${passes} rounds done`, `${passes} సార్లు అయింది`)}`}
            </span>
            <span className="tabular-nums text-slate-600">{Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, '0')}</span>
          </div>
          <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-slate-200"><div className="h-full rounded-full bg-brand-600 transition-[width] duration-1000" style={{ width: `${Math.min(96, (seconds / 120) * 100)}%` }} /></div>
          <p className="mt-2 text-xs text-slate-500">{tt('About 2 minutes. You can leave this page; the report is kept.', 'సుమారు 2 నిమిషాలు. ఈ పేజీ వదిలి వెళ్ళినా రిపోర్ట్ ఉంటుంది.')}</p>
        </div>
      )}
      {error && <p role="alert" className="rounded-lg border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800">{error}</p>}
      {loaded && !scan && !startedAt && !error && <p className="rounded-lg bg-slate-50 px-4 py-8 text-center text-sm text-slate-600">{tt('No scan has been made yet. Some routers cannot scan; then the reason is shown here.', 'ఇంకా స్కాన్ చేయలేదు. కొన్ని రూటర్లు స్కాన్ చేయలేవు; అప్పుడు కారణం ఇక్కడ చూపిస్తుంది.')}</p>}

      {scan && scan.advice.length > 0 && (
        <div className="grid gap-4 lg:grid-cols-2">
          {scan.advice.map((a) => {
            const most = Math.max(1, ...a.crowding.map((c) => c.load));
            const done = sent[a.band];
            return (
              <div key={a.band} className="rounded-lg border border-slate-200 p-4">
                <h4 className="text-sm font-semibold text-slate-900">{bandName(a.band)}</h4>
                <p className="mt-1 text-sm text-slate-700">
                  {done ? tt(`Channel ${done} was sent. Scan again after a minute to check.`, `ఛానెల్ ${done} పంపాం. ఒక నిమిషం తర్వాత మళ్ళీ స్కాన్ చేసి చూడండి.`)
                    : a.change ? tt(`Channel ${a.current} is crowded. Channel ${a.best} is quieter.`, `ఛానెల్ ${a.current} లో రద్దీ ఉంది. ఛానెల్ ${a.best} ఖాళీగా ఉంది.`)
                    : a.current ? tt(`Channel ${a.current} is fine. No change is needed.`, `ఛానెల్ ${a.current} బాగుంది. మార్చాల్సిన పని లేదు.`)
                    : tt(`The quietest channel is ${a.best}. The router does not say which one it uses.`, `ఛానెల్ ${a.best} ఖాళీగా ఉంది. రూటర్ ఏ ఛానెల్‌లో ఉందో చెప్పట్లేదు.`)}
                </p>
                <ul className="mt-3 space-y-1.5" aria-label={tt('How crowded each channel is', 'ఒక్కో ఛానెల్‌లో ఎంత రద్దీ')}>
                  {a.crowding.map((c) => (
                    <li key={c.channel} className="grid grid-cols-[3rem_1fr_7rem] items-center gap-2 text-xs">
                      <span className="tabular-nums font-medium text-slate-900">{c.channel}</span>
                      <span className="h-2 rounded-full bg-slate-100"><span className="block h-full rounded-full bg-[#1A52D6]" style={{ width: `${Math.max(2, (c.load / most) * 100)}%` }} /></span>
                      <span className="text-slate-600">{c.channel === a.current ? tt('used now', 'ఇప్పుడు ఇదే') : c.channel === a.best ? tt('quietest', 'ఖాళీ ఛానెల్') : c.load === 0 ? tt('empty', 'ఎవరూ లేరు') : ''}</span>
                    </li>
                  ))}
                </ul>
                {a.current !== a.best && !done && <Button className="mt-4" size="sm" variant={a.change ? 'primary' : 'secondary'} disabled={!online || Boolean(startedAt)} isLoading={moving === a.band} onClick={() => move(a)}>{tt(`Use channel ${a.best}`, `ఛానెల్ ${a.best} వాడు`)}</Button>}
              </div>
            );
          })}
        </div>
      )}

      {scan && (scan.networks.length ? (
        <div className="overflow-x-auto">
          <h4 className="mb-2 text-sm font-semibold text-slate-900">{tt(`${scan.networks.length} networks, strongest first`, `${scan.networks.length} నెట్‌వర్క్‌లు, బలమైనవి ముందు`)}</h4>
          <table className="w-full min-w-[34rem] text-left text-sm">
            <thead className="border-b border-slate-200 text-xs text-slate-500">
              <tr>{[tt('Name', 'పేరు'), tt('Band', 'బ్యాండ్'), tt('Channel', 'ఛానెల్'), tt('Signal', 'సిగ్నల్'), tt('Security', 'సెక్యూరిటీ')].map((h) => <th key={h} className="py-2 pr-4 font-medium">{h}</th>)}</tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-slate-700">
              {scan.networks.map((n, i) => (
                <tr key={`${n.bssid}-${i}`}>
                  <td className="py-2 pr-4"><span className="font-medium text-slate-900">{n.ssid || tt('Hidden name', 'పేరు దాచారు')}</span>{n.own && <span className="ml-2 text-xs text-brand-700">{tt('this router', 'ఈ రూటర్')}</span>}<span className="block font-mono text-xs text-slate-500">{n.bssid}</span></td>
                  <td className="py-2 pr-4">{bandName(n.band)}</td>
                  <td className="py-2 pr-4 tabular-nums">{n.channel ?? '—'}{n.widthMhz ? <span className="text-xs text-slate-500"> · {n.widthMhz} MHz</span> : null}</td>
                  <td className="py-2 pr-4 tabular-nums">{signal(n)}</td>
                  <td className="py-2 pr-4">{n.security || '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : <p className="text-sm text-slate-600">{tt('The router heard no other Wi-Fi network.', 'రూటర్‌కు వేరే Wi-Fi ఏదీ వినిపించలేదు.')}</p>)}
    </section>
  );
};
