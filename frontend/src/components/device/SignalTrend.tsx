import React, { useEffect, useState } from 'react';
import { api } from '../../services/api.js';
import { useLanguage } from '../../context/LanguageContext.js';

interface Day { day: string; average: number; worst: number; best: number }
const H = 170;
const PAD = { left: 40, right: 12, top: 12, bottom: 24 };

/** Daily fibre signal of one router: the line is the day's average, the pale band runs from its worst to its best reading. */
export const SignalTrend: React.FC<{ deviceId: string; back?: number; narrow?: boolean }> = ({ deviceId, back = 90, narrow }) => {
  const { lang } = useLanguage();
  // Drawn for the width it gets, so that the text stays readable
  const W = narrow || window.innerWidth < 640 ? 320 : 640;
  const tt = (en: string, te: string) => (lang === 'te' ? te : en);
  const [data, setData] = useState<{ days: Day[]; levels: { warningDbm: number; criticalDbm: number } } | null>(null);
  const [problem, setProblem] = useState('');
  const [at, setAt] = useState<number | null>(null);
  const [asTable, setAsTable] = useState(false);

  useEffect(() => {
    let live = true;
    setData(null);
    setProblem('');
    setAt(null);
    api.getSignalDays(deviceId, back).then((res: any) => live && (res?.success ? setData(res) : setProblem(res?.error || 'Could not load')));
    return () => { live = false; };
  }, [deviceId, back]);

  const date = (day: string) => new Date(`${day}T00:00:00`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
  if (problem) return <p className="text-xs text-rose-700">{problem}</p>;
  if (!data) return <p className="text-xs text-slate-500">{tt('Reading the signal history…', 'సిగ్నల్ చరిత్ర చదువుతోంది…')}</p>;
  const { days, levels } = data;
  if (days.length < 2) {
    return <p className="text-xs text-slate-500">{tt('The daily graph starts after two days of readings.', 'రెండు రోజుల రీడింగ్‌లు వచ్చాక రోజువారీ గ్రాఫ్ కనిపిస్తుంది.')}</p>;
  }

  const time = (day: string) => new Date(`${day}T00:00:00`).getTime();
  const first = time(days[0].day);
  const last = time(days[days.length - 1].day);
  const low = Math.floor(Math.min(...days.map((d) => d.worst)) - 1);
  const high = Math.ceil(Math.max(...days.map((d) => d.best)) + 1);
  const x = (d: Day) => PAD.left + ((time(d.day) - first) / (last - first)) * (W - PAD.left - PAD.right);
  const y = (v: number) => PAD.top + ((high - v) / (high - low)) * (H - PAD.top - PAD.bottom);
  // A day without readings leaves a gap; no line is drawn across it
  const runs = days.reduce<Day[][]>((all, d, i) => {
    if (i && time(d.day) - time(days[i - 1].day) < 1.5 * 86_400_000) all[all.length - 1].push(d);
    else all.push([d]);
    return all;
  }, []);
  const step = Math.max(1, Math.ceil((high - low) / 4));
  const ticks = Array.from({ length: Math.floor((high - low) / step) + 1 }, (_, i) => low + i * step);
  const chosen = at === null ? null : days[at];
  const move = (clientX: number, box: DOMRect) => {
    const px = ((clientX - box.left) / box.width) * W;
    setAt(days.reduce((best, d, i) => (Math.abs(x(d) - px) < Math.abs(x(days[best]) - px) ? i : best), 0));
  };

  return (
    <div className="space-y-1">
      <div className="flex items-center justify-between gap-2 text-xs">
        <span className="font-semibold text-slate-800">{tt(`Signal, last ${back} days (dBm)`, `సిగ్నల్, గత ${back} రోజులు (dBm)`)}</span>
        <button type="button" onClick={() => setAsTable(!asTable)} className="font-semibold text-brand-700 hover:underline">{asTable ? tt('Graph', 'గ్రాఫ్') : tt('Table', 'పట్టిక')}</button>
      </div>
      {asTable ? (
        <div className="max-h-44 overflow-y-auto">
          <table className="w-full text-left text-xs tabular-nums">
            <thead className="text-slate-500"><tr><th className="py-1 font-medium">{tt('Day', 'రోజు')}</th><th className="font-medium">{tt('Average', 'సగటు')}</th><th className="font-medium">{tt('Worst', 'కనిష్ఠం')}</th><th className="font-medium">{tt('Best', 'గరిష్ఠం')}</th></tr></thead>
            <tbody className="divide-y divide-slate-100 text-slate-800">{[...days].reverse().map((d) => <tr key={d.day}><td className="py-1">{date(d.day)}</td><td>{d.average}</td><td>{d.worst}</td><td>{d.best}</td></tr>)}</tbody>
          </table>
        </div>
      ) : (
        <>
          <svg
            viewBox={`0 0 ${W} ${H}`}
            className="w-full touch-pan-y"
            role="img"
            tabIndex={0}
            aria-label={tt('Daily signal graph; use the left and right keys', 'రోజువారీ సిగ్నల్ గ్రాఫ్')}
            onPointerMove={(e) => move(e.clientX, e.currentTarget.getBoundingClientRect())}
            onPointerLeave={() => setAt(null)}
            onKeyDown={(e) => {
              const by = e.key === 'ArrowLeft' ? -1 : e.key === 'ArrowRight' ? 1 : 0;
              if (by) setAt(Math.min(days.length - 1, Math.max(0, (at ?? days.length - 1) + by)));
            }}
          >
            {ticks.map((t) => (
              <g key={t}>
                <line x1={PAD.left} x2={W - PAD.right} y1={y(t)} y2={y(t)} stroke="#E2E8F0" />
                <text x={PAD.left - 6} y={y(t) + 4} textAnchor="end" fontSize="12" fill="#64748B">{t}</text>
              </g>
            ))}
            {([[levels.criticalDbm, '#B91C1C', tt('Too weak', 'చాలా బలహీనం')], [levels.warningDbm, '#B45309', tt('Low', 'తక్కువ')]] as const).filter(([v]) => v > low && v < high).map(([v, colour, name]) => (
              <g key={name}>
                <line x1={PAD.left} x2={W - PAD.right} y1={y(v)} y2={y(v)} stroke={colour} strokeDasharray="4 4" />
                <text x={W - PAD.right} y={y(v) - 4} textAnchor="end" fontSize="11" fill="#475569">{name} {v}</text>
              </g>
            ))}
            {runs.map((run) => (
              <g key={run[0].day}>
                <polygon points={[...run.map((d) => `${x(d)},${y(d.best)}`), ...[...run].reverse().map((d) => `${x(d)},${y(d.worst)}`)].join(' ')} fill="#1A52D6" opacity="0.12" />
                {run.length > 1
                  ? <polyline points={run.map((d) => `${x(d)},${y(d.average)}`).join(' ')} fill="none" stroke="#1A52D6" strokeWidth="2" strokeLinejoin="round" />
                  : <circle cx={x(run[0])} cy={y(run[0].average)} r="4" fill="#1A52D6" />}
              </g>
            ))}
            {chosen && (
              <g>
                <line x1={x(chosen)} x2={x(chosen)} y1={PAD.top} y2={H - PAD.bottom} stroke="#94A3B8" />
                <circle cx={x(chosen)} cy={y(chosen.average)} r="5" fill="#1A52D6" stroke="#fff" strokeWidth="2" />
              </g>
            )}
            <text x={PAD.left} y={H - 6} fontSize="12" fill="#64748B">{date(days[0].day)}</text>
            <text x={W - PAD.right} y={H - 6} textAnchor="end" fontSize="12" fill="#64748B">{date(days[days.length - 1].day)}</text>
          </svg>
          <p className="min-h-[1rem] text-xs text-slate-600" aria-live="polite">
            {(() => {
              const d = chosen || days[days.length - 1];
              return <><b className="text-slate-900 tabular-nums">{d.average} dBm</b> · {date(d.day)} · {tt(`from ${d.worst} to ${d.best}`, `${d.worst} నుంచి ${d.best} వరకు`)}</>;
            })()}
          </p>
        </>
      )}
    </div>
  );
};
