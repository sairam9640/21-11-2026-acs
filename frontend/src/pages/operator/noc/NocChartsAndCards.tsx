import React from 'react';

export const fmtOrUnavailable = (val: any, suffix = '') => {
  if (val === null || val === undefined || val === '') return 'Unavailable';
  return `${val}${suffix}`;
};

export const fmtDateTime = (val?: string | null) => {
  if (!val) return 'Unavailable';
  const d = new Date(val);
  return isNaN(d.getTime()) ? 'Unavailable' : d.toLocaleString();
};

export const STATUS_COLORS: Record<string, string> = {
  online: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  offline: 'bg-rose-50 text-rose-700 border-rose-200',
  los: 'bg-amber-50 text-amber-800 border-amber-200',
  dying_gasp: 'bg-purple-50 text-purple-700 border-purple-200',
  degraded: 'bg-amber-50 text-amber-800 border-amber-200',
};

export const OntStatusBadge: React.FC<{ status?: string }> = ({ status }) => {
  const s = String(status || 'offline').toLowerCase();
  return (
    <span
      className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold border uppercase tracking-wide ${
        STATUS_COLORS[s] || STATUS_COLORS.offline
      }`}
    >
      {s.replace(/_/g, ' ')}
    </span>
  );
};

export const OpticalPowerBadge: React.FC<{ value?: number | null; bucket?: string }> = ({ value, bucket }) => {
  if (value === null || value === undefined) {
    return <span className="text-[11px] text-slate-400 font-medium">Unavailable</span>;
  }
  const color =
    bucket === 'critical' || value < -27
      ? 'bg-rose-50 text-rose-700 border-rose-200'
      : bucket === 'warning' || value < -25
      ? 'bg-amber-50 text-amber-800 border-amber-200'
      : bucket === 'overpowered' || value >= -8
      ? 'bg-sky-50 text-sky-700 border-sky-200'
      : 'bg-emerald-50 text-emerald-700 border-emerald-200';
  return (
    <span className={`inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-bold border tabular-nums ${color}`}>
      {value.toFixed(2)} dBm
    </span>
  );
};

export const DistanceBadge: React.FC<{ meters?: number | null }> = ({ meters }) => {
  if (!meters || meters <= 0) {
    return <span className="text-[11px] text-slate-400 font-medium">Unavailable</span>;
  }
  return (
    <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-extrabold bg-emerald-100 text-emerald-700 border border-emerald-300 tabular-nums">
      {meters} m
    </span>
  );
};

export const DonutRingChart: React.FC<{
  segments: Array<{ label: string; value: number; color: string }>;
  centerTitle: string;
  centerSub: string;
}> = ({ segments, centerTitle, centerSub }) => {
  const total = segments.reduce((acc, s) => acc + Math.max(0, s.value), 0);
  const r = 36;
  const c = 2 * Math.PI * r;
  let offsetAcc = 0;

  return (
    <div className="flex items-center gap-3">
      <div className="relative w-24 h-24 shrink-0">
        <svg viewBox="0 0 100 100" className="w-full h-full -rotate-90">
          <circle cx="50" cy="50" r={r} fill="none" stroke="#E2E8F0" strokeWidth="14" />
          {total > 0 &&
            segments.map((seg, idx) => {
              const frac = Math.max(0, seg.value) / total;
              const dash = frac * c;
              const dashOffset = -offsetAcc;
              offsetAcc += dash;
              if (dash <= 0) return null;
              return (
                <circle
                  key={idx}
                  cx="50"
                  cy="50"
                  r={r}
                  fill="none"
                  stroke={seg.color}
                  strokeWidth="14"
                  strokeDasharray={`${dash} ${c}`}
                  strokeDashoffset={dashOffset}
                />
              );
            })}
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center text-center leading-tight pointer-events-none">
          <span className="text-sm font-extrabold text-slate-900 tabular-nums">{centerTitle}</span>
          <span className="text-[10px] font-semibold text-slate-500">{centerSub}</span>
        </div>
      </div>

      <div className="flex-1 min-w-0 space-y-1.5">
        {segments.map((s) => {
          const pct = total > 0 ? ((s.value / total) * 100).toFixed(1) : '0.0';
          return (
            <div key={s.label} className="flex items-center justify-between gap-2 text-[11px]">
              <span className="inline-flex items-center space-x-1.5 text-slate-700 font-semibold truncate">
                <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: s.color }} />
                <span className="truncate">{s.label}</span>
              </span>
              <span className="font-bold text-slate-900 tabular-nums shrink-0">
                {s.value} <span className="text-slate-400 font-normal">({pct}%)</span>
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
};

export const OpticalDistributionBarChart: React.FC<{
  buckets: Array<{ label: string; value: number; color: string; shortLabel: string }>;
}> = ({ buckets }) => {
  const max = Math.max(1, ...buckets.map((b) => b.value));
  return (
    <div className="grid grid-cols-4 gap-2.5 items-end pt-3">
      {buckets.map((b) => {
        const pct = Math.max(12, Math.round((b.value / max) * 100));
        return (
          <div key={b.shortLabel} className="flex flex-col items-center text-center">
            <span className="text-xs font-extrabold text-slate-900 tabular-nums mb-1">{b.value}</span>
            <div className="w-full h-20 flex items-end justify-center bg-slate-50 rounded-lg px-2 py-1 border border-slate-100">
              <div
                className="w-full max-w-[36px] rounded-t-md transition-all"
                style={{ height: `${b.value > 0 ? pct : 6}%`, backgroundColor: b.color }}
                title={`${b.label}: ${b.value}`}
              />
            </div>
            <span className="text-[10px] font-semibold text-slate-600 mt-1.5 leading-tight">{b.shortLabel}</span>
          </div>
        );
      })}
    </div>
  );
};

export const AvailabilitySparkline: React.FC<{
  points: Array<{ label?: string; pct: number }>;
}> = ({ points }) => {
  if (!points.length) {
    return (
      <div className="mt-2 pt-2 border-t border-slate-100 text-[10px] text-slate-400 text-center">
        Availability history accumulates automatically from live polls
      </div>
    );
  }
  const W = 280;
  const H = 64;
  const padX = 12;
  const padY = 10;
  const plotW = W - padX * 2;
  const plotH = H - padY * 2;
  const coords = points.map((p, idx) => {
    const x = points.length === 1 ? padX + plotW / 2 : padX + (idx / (points.length - 1)) * plotW;
    const clamped = Math.max(0, Math.min(100, p.pct));
    const y = padY + ((100 - clamped) / 100) * plotH;
    return { x, y, pct: clamped };
  });
  const d = coords.map((c, idx) => `${idx === 0 ? 'M' : 'L'} ${c.x.toFixed(1)},${c.y.toFixed(1)}`).join(' ');

  return (
    <div className="mt-2 pt-2 border-t border-slate-100">
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-14">
        <line x1={padX} x2={W - padX} y1={padY} y2={padY} stroke="#E2E8F0" strokeDasharray="2 2" />
        <line x1={padX} x2={W - padX} y1={padY + plotH / 2} y2={padY + plotH / 2} stroke="#E2E8F0" strokeDasharray="2 2" />
        <path d={d} fill="none" stroke="#1D6BE4" strokeWidth="2.2" strokeLinecap="round" />
        {coords.map((c, idx) => (
          <circle key={idx} cx={c.x} cy={c.y} r="2.6" fill="#1D6BE4" stroke="#FFFFFF" strokeWidth="1" />
        ))}
      </svg>
      <div className="flex justify-between text-[10px] text-slate-400 font-semibold px-1">
        <span>24h ago</span>
        <span>12h</span>
        <span>6h</span>
        <span>Now</span>
      </div>
    </div>
  );
};
