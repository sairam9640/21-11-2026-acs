import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowRight, Network } from 'lucide-react';
import { canOpenOperatorPage } from '../../config/access.js';
import { useAuth } from '../../context/AuthContext.js';
import { useLanguage } from '../../context/LanguageContext.js';
import { api } from '../../services/api.js';
import { NetworkLayers, isDown, routersPerDot, type LayerData, type LayerPort } from './NetworkLayers.js';

type Port = LayerPort & { powerOff: number; noLight: number };
interface NetworkMap { olts: Array<{ id: string; name: string; down: boolean; reported: boolean }>; ports: Port[]; unlinked: { total: number; online: number } }
/** More ports than this cannot be told apart in the picture; the ones with trouble are kept first */
const MOST_PORTS = 48;

/** The operator's own network in 3D, from what the OLTs and routers report */
export const NetworkCard: React.FC = () => {
  const navigate = useNavigate();
  const { user } = useAuth();
  const te = useLanguage().lang === 'te';
  const tt = (en: string, t: string) => (te ? t : en);
  const [map, setMap] = useState<NetworkMap | null>(null);
  const [problem, setProblem] = useState('');
  const [flat, setFlat] = useState(false);
  useEffect(() => {
    let gone = false;
    const load = () => {
      if (document.hidden) return;
      api.get('/operator/dashboard/network')
        .then((res: any) => { if (gone) return; if (res?.success) { setMap(res.network); setProblem(''); } else setProblem(res?.error || 'error'); })
        .catch((e: any) => { if (!gone) setProblem(e?.message || 'error'); });
    };
    load();
    const timer = setInterval(load, 30_000);
    return () => { gone = true; clearInterval(timer); };
  }, []);

  const data = useMemo<LayerData>(() => {
    if (!map) return { olts: [], ports: [] };
    if (!map.ports.length) return { olts: map.olts, ports: map.unlinked.total ? [{ id: 'all', olt: '', name: '', ...map.unlinked }] : [] };
    const kept = map.ports.length <= MOST_PORTS ? map.ports : [...map.ports].sort((a, b) => Number(isDown(b)) - Number(isDown(a)) || (b.total - b.online) - (a.total - a.online)).slice(0, MOST_PORTS);
    return { olts: map.olts, ports: map.ports.filter((p) => kept.includes(p)) };
  }, [map]);
  const names = new Map((map?.olts || []).map((o) => [o.id, o]));
  const total = data.ports.reduce((n, p) => n + p.total, 0);
  const perDot = routersPerDot(data);
  const left = map ? map.ports.length - data.ports.length : 0;
  const describe = (p: LayerPort) => {
    const where = p.olt ? `${names.get(p.olt)?.name || 'OLT'}, PON ${p.name}` : tt('All routers', 'అన్ని రూటర్లు');
    if (!isDown(p)) return tt(`${where}: ${p.online} of ${p.total} online`, `${where}: ${p.total}లో ${p.online} ఆన్‌లైన్`);
    const full = p as Port;
    if (full.noLight > 0) return tt(`No light in the fibre: ${where}, ${p.total} offline`, `ఫైబర్‌లో లైట్ లేదు: ${where}, ${p.total} ఆఫ్‌లైన్`);
    if (full.powerOff === p.total) return tt(`No power: ${where}, ${p.total} offline`, `కరెంట్ లేదు: ${where}, ${p.total} ఆఫ్‌లైన్`);
    return tt(`${where}: all ${p.total} offline`, `${where}: మొత్తం ${p.total} ఆఫ్‌లైన్`);
  };
  const open = (p: LayerPort) => {
    const list = names.get(p.olt)?.reported ? `/operator/noc/onts?targetId=${encodeURIComponent(p.olt)}&ponPort=${encodeURIComponent(p.name)}` : '/operator/devices';
    if (canOpenOperatorPage(user?.role, list.split('?')[0])) navigate(list);
  };
  const key = (look: string, text: string) => <span className="flex items-center gap-1.5"><i className={`h-2.5 w-2.5 rounded-[3px] ${look}`} />{text}</span>;

  return (
    <section className="flex h-full flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-card">
      <header className="flex flex-wrap items-center gap-x-5 gap-y-1.5 px-4 pt-3.5">
        <h3 className="text-base font-semibold text-slate-900">{tt('Live network', 'లైవ్ నెట్‌వర్క్')}</h3>
        <p className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-600">
          {key('bg-[#2563eb] dark:bg-[#19d3c5]', tt('Online', 'ఆన్‌లైన్'))}{key('bg-rose-500', tt('Offline', 'ఆఫ్‌లైన్'))}{key('bg-amber-500', tt('No power', 'కరెంట్ లేదు'))}
        </p>
        {canOpenOperatorPage(user?.role, '/operator/network') && (
          <button type="button" onClick={() => navigate('/operator/network')} className="ml-auto flex items-center gap-1 text-xs font-medium text-brand-600 hover:text-brand-700">
            {tt('OLTs and ports', 'OLTలు, పోర్టులు')} <ArrowRight className="h-3 w-3" />
          </button>
        )}
      </header>
      {total === 0 ? (
        <div className="flex min-h-[260px] flex-1 flex-col items-center justify-center gap-3 p-6 text-center text-sm text-slate-600">
          <Network className="h-8 w-8 text-slate-400" />
          <p className="max-w-sm">{problem ? tt(`The network could not be read: ${problem}`, `నెట్‌వర్క్ చదవలేకపోయాం: ${problem}`) : map ? tt('Your network appears here when the first router reports or an OLT is added.', 'మొదటి రూటర్ రిపోర్ట్ చేసినప్పుడు లేదా OLT పెట్టినప్పుడు మీ నెట్‌వర్క్ ఇక్కడ కనిపిస్తుంది.') : tt('Loading…', 'లోడ్ అవుతోంది…')}</p>
        </div>
      ) : flat ? (
        <ul className="max-h-[420px] flex-1 divide-y divide-slate-100 overflow-y-auto px-4 py-2 text-sm">
          {data.ports.map((p) => (
            <li key={p.id}><button type="button" onClick={() => open(p)} className={`w-full py-2.5 text-left hover:underline ${isDown(p) ? 'font-medium text-rose-700' : 'text-slate-700'}`}>{describe(p)}</button></li>
          ))}
        </ul>
      ) : (
        <NetworkLayers
          className="min-h-[340px] flex-1 sm:min-h-[440px]"
          data={data}
          onPort={open}
          onFail={() => setFlat(true)}
          describe={describe}
          label={tt(`Your network in 3D: ${data.olts.length} OLTs, ${data.ports.length} PON ports, ${total} routers`, `మీ నెట్‌వర్క్ 3D చిత్రం: ${data.olts.length} OLTలు, ${data.ports.length} PON పోర్టులు, ${total} రూటర్లు`)}
          names={{
            olts: data.olts.length === 1 ? data.olts[0].name : tt(`${data.olts.length} OLTs`, `${data.olts.length} OLTలు`),
            ports: map?.ports.length ? tt(`${data.ports.length} PON ports`, `${data.ports.length} PON పోర్టులు`) : 'ACS',
            routers: tt(`${total} routers`, `${total} రూటర్లు`),
          }}
        />
      )}
      {total > 0 && (
        <footer className="flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-slate-100 px-4 py-2.5 text-xs text-slate-500">
          {!flat && <span>{tt('Drag to turn; click a port to see its routers', 'తిప్పడానికి లాగండి; రూటర్ల కోసం పోర్ట్ నొక్కండి')}</span>}
          {perDot > 1 && !flat && <span>{tt(`One dot is up to ${perDot} routers`, `ఒక చుక్క అంటే ${perDot} రూటర్ల వరకు`)}</span>}
          {left > 0 && <span>{tt(`${left} more ports are not in the picture`, `ఇంకా ${left} పోర్టులు ఈ చిత్రంలో లేవు`)}</span>}
          {Boolean(map?.ports.length && map.unlinked.total) && <span>{tt(`${map!.unlinked.total} routers are not linked to a PON port`, `${map!.unlinked.total} రూటర్లు ఏ PON పోర్ట్‌కీ లింక్ కాలేదు`)}</span>}
        </footer>
      )}
    </section>
  );
};
