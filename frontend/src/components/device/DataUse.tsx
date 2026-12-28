import React, { useEffect, useState } from 'react';
import { api } from '../../services/api.js';
import { useLanguage } from '../../context/LanguageContext.js';

interface Day { day: string; down: number; up: number }
interface Use { source: 'line' | 'router' | null; days: Day[]; clients: Array<{ mac: string; name: string; down: number; up: number }> }
const DAY_MS = 86_400_000;
const H = 190;
const PAD = { left: 46, right: 8, top: 12, bottom: 24 };
const DOWN = '#1A52D6';

export const dataSize = (bytes: number) => {
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  let i = 0;
  let n = bytes;
  while (n >= 1000 && i < 4) { n /= 1000; i++; }
  return `${n >= 100 || i === 0 ? Math.round(n) : Number(n.toFixed(1))} ${units[i]}`;
};

/** Data used each day in the last 30 days, and which devices used it. */
export const DataUse: React.FC<{ deviceId?: string }> = ({ deviceId }) => {
  const { lang } = useLanguage();
  const tt = (en: string, te: string) => (lang === 'te' ? te : en);
  const [use, setUse] = useState<Use | null>(null);
  const [error, setError] = useState('');
  const [at, setAt] = useState<number | null>(null);
  const [asTable, setAsTable] = useState(false);
  const W = window.innerWidth < 640 ? 340 : 720;

  useEffect(() => {
    let live = true;
    setUse(null);
    setError('');
    api.get(deviceId ? `/operator/devices/${deviceId}/data-use` : '/customer/data-use').then((res: any) => live && (res.success ? setUse(res.use) : setError(res.error || 'Could not load')));
    return () => { live = false; };
  }, [deviceId]);

  if (error) return <p className="text-sm text-rose-700">{error}</p>;
  if (!use) return <div className="h-40 animate-pulse rounded-xl bg-slate-100" />;
  const title = <h3 className="text-base font-semibold text-slate-900">{tt('Data used', 'వాడిన డేటా')}</h3>;
  if (!use.days.length && !use.clients.length) {
    return <section className="rounded-xl border border-slate-200 bg-white p-5">{title}<p className="mt-1 text-sm text-slate-500">{tt('Nothing is counted yet. Counting starts from the router’s next reports; some routers do not report it.', 'ఇంకా లెక్క రాలేదు. రూటర్ తర్వాతి రిపోర్ట్‌ల నుంచి మొదలవుతుంది; కొన్ని రూటర్లు ఇది చెప్పవు.')}</p></section>;
  }

  const time = (day: string) => new Date(`${day}T00:00:00Z`).getTime();
  const date = (day: string) => new Date(`${day}T00:00:00Z`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', timeZone: 'UTC' });
  const days = use.days;
  const last = days.length ? time(days[days.length - 1].day) : 0;
  // At least a week is drawn, so that one or two days do not become giant blocks
  const slots = days.length ? Math.max(7, Math.round((last - time(days[0].day)) / DAY_MS) + 1) : 0;
  const first = last - (slots - 1) * DAY_MS;
  const total = (d: { down: number; up: number }) => d.down + d.up;
  const top = Math.max(1, ...days.map(total));
  const unit = 1000 ** Math.min(4, Math.floor(Math.log10(top) / 3));
  const rough = top / unit / 4;
  const power = 10 ** Math.floor(Math.log10(rough));
  const step = ([1, 2, 5, 10].find((k) => k * power >= rough) || 10) * power * unit;
  const max = Math.ceil(top / step) * step;
  const slot = (W - PAD.left - PAD.right) / Math.max(1, slots);
  const x = (d: Day) => PAD.left + ((time(d.day) - first) / DAY_MS) * slot;
  const y = (v: number) => PAD.top + (1 - v / max) * (H - PAD.top - PAD.bottom);
  const bar = Math.min(24, Math.max(3, slot - 2));
  const chosen = at === null ? null : days[at];
  const sum = days.reduce((s, d) => ({ down: s.down + d.down, up: s.up + d.up }), { down: 0, up: 0 });
  const topClient = Math.max(1, ...use.clients.map(total));
  const base = H - PAD.bottom;

  return (
    <section className="space-y-4 rounded-xl border border-slate-200 bg-white p-5">
      <div className="flex items-start justify-between gap-3">
        <div>{title}{days.length > 0 && <p className="text-sm text-slate-600">{tt(`${dataSize(total(sum))} in 30 days`, `30 రోజుల్లో ${dataSize(total(sum))}`)}</p>}</div>
        {days.length > 0 && <button type="button" onClick={() => setAsTable(!asTable)} className="text-sm font-medium text-brand-700 hover:underline">{asTable ? tt('Graph', 'గ్రాఫ్') : tt('Table', 'పట్టిక')}</button>}
      </div>
      {days.length > 0 && (asTable ? (
        <div className="max-h-56 overflow-y-auto"><table className="w-full text-left text-sm tabular-nums">
          <thead className="text-xs text-slate-500"><tr>{[tt('Day', 'రోజు'), tt('Download', 'డౌన్‌లోడ్'), tt('Upload', 'అప్‌లోడ్')].map((h) => <th key={h} className="py-1 font-medium">{h}</th>)}</tr></thead>
          <tbody className="divide-y divide-slate-100 text-slate-800">{[...days].reverse().map((d) => <tr key={d.day}><td className="py-1">{date(d.day)}</td><td>{dataSize(d.down)}</td><td>{dataSize(d.up)}</td></tr>)}</tbody>
        </table></div>
      ) : (
        <div>
          <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" tabIndex={0} aria-label={tt('Data used each day; use the left and right keys', 'రోజువారీ డేటా గ్రాఫ్')}
            onPointerLeave={() => setAt(null)}
            onPointerMove={(e) => {
              const box = e.currentTarget.getBoundingClientRect();
              const px = ((e.clientX - box.left) / box.width) * W;
              setAt(days.reduce((best, d, i) => (Math.abs(x(d) + slot / 2 - px) < Math.abs(x(days[best]) + slot / 2 - px) ? i : best), 0));
            }}
            onKeyDown={(e) => {
              const by = e.key === 'ArrowLeft' ? -1 : e.key === 'ArrowRight' ? 1 : 0;
              if (by) setAt(Math.min(days.length - 1, Math.max(0, (at ?? days.length - 1) + by)));
            }}>
            {Array.from({ length: Math.round(max / step) + 1 }, (_, i) => i * step).map((v) => (
              <g key={v}><line x1={PAD.left} x2={W - PAD.right} y1={y(v)} y2={y(v)} stroke="#E2E8F0" /><text x={PAD.left - 6} y={y(v) + 4} textAnchor="end" fontSize="11" fill="#64748B">{v ? dataSize(v) : '0'}</text></g>
            ))}
            {days.map((d, i) => {
              const h = Math.max(total(d) > 0 ? 1.5 : 0, base - y(total(d)));
              const left = x(d) + (slot - bar) / 2;
              const r = Math.min(4, h, bar / 2);
              return <path key={d.day} d={`M${left},${base} v${-(h - r)} q0,${-r} ${r},${-r} h${bar - 2 * r} q${r},0 ${r},${r} v${h - r} z`} fill={DOWN} opacity={at === null || at === i ? 1 : 0.45} />;
            })}
            <text x={x(days[0]) + slot / 2} y={H - 6} textAnchor={days.length > 3 ? 'start' : 'middle'} fontSize="11" fill="#64748B">{date(days[0].day)}</text>
            {days.length > 1 && <text x={W - PAD.right} y={H - 6} textAnchor="end" fontSize="11" fill="#64748B">{date(days[days.length - 1].day)}</text>}
          </svg>
          <p className="min-h-[1.25rem] text-sm text-slate-600" aria-live="polite">{(() => { const d = chosen || days[days.length - 1]; return <><b className="tabular-nums text-slate-900">{dataSize(total(d))}</b> · {date(d.day)} · {tt(`${dataSize(d.down)} down, ${dataSize(d.up)} up`, `డౌన్‌లోడ్ ${dataSize(d.down)}, అప్‌లోడ్ ${dataSize(d.up)}`)}</>; })()}</p>
        </div>
      ))}
      <div>
        <h4 className="text-sm font-semibold text-slate-900">{tt('By device', 'డివైజ్ వారీగా')}</h4>
        {use.clients.length ? (
          <ul className="mt-2 space-y-2">
            {use.clients.map((c) => (
              <li key={c.mac} className="text-sm">
                <div className="flex justify-between gap-3"><span className="min-w-0 truncate text-slate-900" title={c.mac}>{c.name}</span><span className="shrink-0 tabular-nums text-slate-700">{dataSize(total(c))}</span></div>
                <div className="mt-1 h-1.5 rounded-full bg-slate-100"><div className="h-full rounded-full" style={{ width: `${Math.max(1, (total(c) / topClient) * 100)}%`, background: DOWN }} /></div>
              </li>
            ))}
          </ul>
        ) : <p className="mt-1 text-sm text-slate-500">{tt('This router does not count data for each device.', 'ఈ రూటర్ ఒక్కో డివైజ్ డేటాను లెక్కపెట్టదు.')}</p>}
      </div>
    </section>
  );
};
