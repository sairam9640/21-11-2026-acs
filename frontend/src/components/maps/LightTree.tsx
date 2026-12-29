import React, { useEffect, useState } from 'react';
import { ChevronDown, ChevronRight, Plug, Router, Scissors } from 'lucide-react';
import { api } from '../../services/api.js';
import { useText } from './FiberPanels.js';
import { SignalTrend } from '../device/SignalTrend.js';

const dbm = (v?: number | null) => (v == null ? '—' : `${v} dBm`);

const Leaf: React.FC<{ r: any; onOpen: (id: string) => void }> = ({ r, onOpen }) => {
  const tt = useText();
  const off = r.status === 'offline';
  const Icon = off && r.why === 'power' ? Plug : off && r.why === 'fibre' ? Scissors : Router;
  const state = off
    ? r.why === 'power' ? tt('Power off', 'కరెంట్ లేదు') : r.why === 'fibre' ? tt('Fibre cut', 'ఫైబర్ తెగింది') : tt('Off', 'ఆఫ్')
    : r.status === 'online' ? '' : tt('Not known', 'తెలియదు');
  return (
    <button type="button" onClick={() => onOpen(r.id)} className={`flex w-full flex-wrap items-center gap-x-3 gap-y-0.5 rounded-lg px-2.5 py-2 text-left text-sm hover:bg-slate-50 ${r.verdict === 'EXTRA_LOSS' ? 'bg-amber-50' : ''}`}>
      <Icon className={`h-4 w-4 shrink-0 ${off ? (r.why === 'power' ? 'text-amber-600' : 'text-rose-600') : r.status === 'online' ? 'text-emerald-600' : 'text-slate-400'}`} />
      <span className="min-w-0 flex-1 truncate text-slate-900">{r.name}</span>
      {state && <span className="text-xs font-semibold text-slate-600">{state}</span>}
      <span className="w-full pl-7 text-xs tabular-nums text-slate-600 sm:w-auto sm:pl-0">
        {tt('Should be', 'రావాల్సింది')} {dbm(r.expected)} · {off ? tt('last', 'చివరిగా') : tt('is', 'వస్తోంది')} <b className="text-slate-900">{dbm(r.rx)}</b>
        {r.verdict === 'EXTRA_LOSS' && <b className="text-amber-800"> · {Math.abs(r.delta)} dB {tt('lost on the way', 'దారిలో పోతోంది')}</b>}
      </span>
    </button>
  );
};

const BoxRow: React.FC<{ box: any; onOpen: (id: string) => void; depth: number }> = ({ box, onOpen, depth }) => {
  const tt = useText();
  const [open, setOpen] = useState(depth < 2);
  return (
    <div className={depth ? 'ml-3 border-l-2 border-slate-200 pl-3' : ''}>
      <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className="flex w-full flex-wrap items-center gap-x-3 gap-y-1 rounded-lg px-2 py-2 text-left text-sm hover:bg-slate-50">
        {open ? <ChevronDown className="h-4 w-4 shrink-0 text-slate-400" /> : <ChevronRight className="h-4 w-4 shrink-0 text-slate-400" />}
        {box.ratio > 0 && <span className="rounded-md bg-violet-100 px-1.5 py-0.5 text-xs font-bold text-violet-800">1:{box.ratio}</span>}
        <span className="min-w-0 flex-1 truncate font-semibold text-slate-900">{box.name} <span className="font-normal text-slate-500">{box.code}</span></span>
        {['fault', 'maintenance'].includes(box.condition) && <span className="text-xs font-semibold text-rose-700">{box.condition === 'fault' ? tt('Faulty', 'పాడైంది') : tt('Being repaired', 'రిపేర్‌లో ఉంది')}</span>}
        {box.total > 0 && <span className={`text-xs ${box.off ? 'font-semibold text-rose-700' : 'text-slate-500'}`}>{box.total - box.off}/{box.total} {tt('on', 'ఆన్')}</span>}
        <span className="text-xs tabular-nums text-slate-600">{box.expected != null ? `${tt('gives', 'ఇక్కడి నుంచి')} ${dbm(box.expected)}` : ''}</span>
      </button>
      {box.missing.length > 0 && <p className="pl-9 text-xs text-amber-800">{box.missing.join('. ')}</p>}
      {open && (
        <div className="pb-1">
          {box.boxes.map((b: any) => <BoxRow key={b.id} box={b} onOpen={onOpen} depth={depth + 1} />)}
          {box.routers.length > 0 && <div className="ml-3 border-l-2 border-slate-200 pl-3">{box.routers.map((r: any) => <Leaf key={r.id} r={r} onOpen={onOpen} />)}</div>}
        </div>
      )}
    </div>
  );
};

/** OLT port > splitters > boxes > customers, with the light that should arrive and the light that does. */
export const LightTree: React.FC<{ ports: any[]; onOpen: (routerId: string) => void }> = ({ ports, onOpen }) => {
  const tt = useText();
  if (!ports.length) {
    return <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-600">{tt('Add your splitters and boxes on the map and connect them to the OLT. The light at every step then shows here.', 'మ్యాప్‌లో స్ప్లిటర్లు, బాక్సులు పెట్టి OLT కి కలపండి. అప్పుడు ప్రతి చోట ఎంత సిగ్నల్ ఉండాలో ఇక్కడ కనిపిస్తుంది.')}</div>;
  }
  return (
    <div className="space-y-4">
      {ports.map((p) => (
        <section key={p.id} className="rounded-xl border border-slate-200 bg-white">
          <header className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-4 py-3">
            <h3 className="text-sm font-semibold text-slate-900">{p.olt ? `${p.olt}${p.port ? ` · PON ${p.port}` : ''}` : tt('Not connected to an OLT', 'OLT కి కలపనివి')}</h3>
            {p.launch != null && <span className="text-xs text-slate-600">{tt('OLT sends', 'OLT పంపేది')} {dbm(p.launch)}{p.launchKnown ? '' : ` (${tt('usual value', 'సాధారణ విలువ')})`}</span>}
          </header>
          <div className="p-2">{p.boxes.map((b: any) => <BoxRow key={b.id} box={b} onOpen={onOpen} depth={0} />)}</div>
        </section>
      ))}
    </div>
  );
};

/** Lines that lose light little by little, so they can be repaired before the customer calls. */
export const FallingSignal: React.FC<{ stamp: any; onOpen: (routerId: string) => void }> = ({ stamp, onOpen }) => {
  const tt = useText();
  const [rows, setRows] = useState<any[] | null>(null);
  const [problem, setProblem] = useState('');
  const [open, setOpen] = useState('');
  useEffect(() => {
    api.getFallingSignal().then((res: any) => (res?.success ? setRows(res.routers) : setProblem(res?.error || 'Could not load')));
  }, [stamp]);
  if (problem) return <p className="text-sm text-rose-700">{problem}</p>;
  if (!rows) return <p className="text-sm text-slate-500">{tt('Reading the signal history…', 'సిగ్నల్ చరిత్ర చదువుతోంది…')}</p>;
  return (
    <section className="rounded-xl border border-slate-200 bg-white">
      <header className="border-b border-slate-100 px-4 py-3">
        <h3 className="text-sm font-semibold text-slate-900">{tt('Signal is falling', 'సిగ్నల్ తగ్గుతోంది')}</h3>
        <p className="text-xs text-slate-500">{tt('The last 3 days are at least 2 dB weaker than the weeks before.', 'గత 3 రోజుల సిగ్నల్, అంతకు ముందు వారాల కన్నా కనీసం 2 dB తక్కువ.')}</p>
      </header>
      {!rows.length && <p className="px-4 py-8 text-center text-sm text-slate-600">{tt('No line is getting weaker. A line needs a few days of readings before it can show here.', 'ఏ లైన్ తగ్గట్లేదు. కొన్ని రోజుల రీడింగ్‌లు వచ్చాకే ఇక్కడ కనిపిస్తుంది.')}</p>}
      <ul className="divide-y divide-slate-100">
        {rows.map((r) => (
          <li key={r.deviceId} className="px-4 py-3">
            <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 text-sm">
              <button type="button" onClick={() => onOpen(r.deviceId)} className="text-left font-semibold text-brand-700 hover:underline">{r.customerName || r.serialNumber}</button>
              <span className="text-xs text-slate-500">{[r.area, r.phone].filter(Boolean).join(' · ')}</span>
              <span className="tabular-nums text-slate-700">{r.before} → <b className="text-slate-900">{r.now} dBm</b> <span className="text-rose-700">({r.drop} dB {tt('weaker', 'తగ్గింది')})</span></span>
              <button type="button" aria-expanded={open === r.deviceId} onClick={() => setOpen(open === r.deviceId ? '' : r.deviceId)} className="text-xs font-semibold text-brand-700 hover:underline">{tt('Graph', 'గ్రాఫ్')}</button>
            </div>
            {open === r.deviceId && <div className="mt-2 max-w-2xl"><SignalTrend deviceId={r.deviceId} back={30} /></div>}
          </li>
        ))}
      </ul>
    </section>
  );
};
