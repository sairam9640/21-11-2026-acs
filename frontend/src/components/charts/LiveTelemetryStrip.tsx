import React, { useEffect, useRef, useState } from 'react';
import { Pause, Play, RefreshCw } from 'lucide-react';

interface LiveTelemetryStripProps {
  totalOnline: number;
  totalOffline: number;
  totalDevices: number;
  cwmpInformsCount?: number;
  rxMbps?: number;
  txMbps?: number;
  /** False until an SNMP switch or OLT has been added, so no traffic can be measured. */
  hasTraffic?: boolean;
  lastUpdated: Date;
  onSyncNow?: () => void;
}

const MAX_SAMPLES = 40;

/** One line of current network state. The curve is the measured traffic since this page was opened. */
export const LiveTelemetryStrip: React.FC<LiveTelemetryStripProps> = ({
  totalOnline,
  totalOffline,
  totalDevices,
  cwmpInformsCount = 0,
  rxMbps = 0,
  txMbps = 0,
  hasTraffic = false,
  lastUpdated,
  onSyncNow,
}) => {
  const [now, setNow] = useState(() => Date.now());
  const [paused, setPaused] = useState(false);
  const [samples, setSamples] = useState<number[]>([]);
  const lastSampleAt = useRef(0);
  const totalMbps = rxMbps + txMbps;

  useEffect(() => {
    if (paused) return;
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [paused]);

  useEffect(() => {
    if (paused || !hasTraffic || lastUpdated.getTime() === lastSampleAt.current) return;
    lastSampleAt.current = lastUpdated.getTime();
    setSamples((prev) => [...prev, totalMbps].slice(-MAX_SAMPLES));
  }, [lastUpdated, totalMbps, hasTraffic, paused]);

  const secondsAgo = Math.max(0, Math.floor((now - lastUpdated.getTime()) / 1000));
  const peak = Math.max(...samples, 1);
  const points = samples
    .map((v, i) => `${((i / Math.max(1, samples.length - 1)) * 200).toFixed(1)},${(30 - (v / peak) * 26).toFixed(1)}`)
    .join(' ');

  const facts = [
    { label: 'Online', value: `${totalOnline} of ${totalDevices}`, tone: 'text-emerald-700' },
    { label: 'Offline', value: totalOffline, tone: totalOffline > 0 ? 'text-rose-700' : 'text-slate-900' },
    { label: 'Router check-ins', value: cwmpInformsCount, tone: 'text-slate-900' },
  ];

  return (
    <div className="bg-white border border-slate-200 rounded-xl shadow-card px-4 py-3 flex flex-wrap items-center gap-x-8 gap-y-3">
      <div className="flex items-center gap-2.5 min-w-[11rem]">
        <span className={`w-2 h-2 rounded-full ${paused ? 'bg-amber-500' : 'bg-emerald-500'}`} />
        <div>
          <p className="text-xs font-semibold text-slate-900">{paused ? 'Updates paused' : 'Live'}</p>
          <p className="text-xs text-slate-500 tabular-nums">Updated {secondsAgo}s ago</p>
        </div>
      </div>

      {facts.map((f) => (
        <div key={f.label}>
          <p className="text-xs text-slate-500">{f.label}</p>
          <p className={`text-sm font-semibold tabular-nums ${f.tone}`}>{f.value}</p>
        </div>
      ))}

      <div className="flex items-center gap-3">
        <div>
          <p className="text-xs text-slate-500">Network traffic</p>
          <p className="text-sm font-semibold tabular-nums text-slate-900">
            {hasTraffic ? `${totalMbps.toFixed(1)} Mbps` : 'Add an OLT or switch to measure'}
          </p>
        </div>
        {samples.length > 1 && (
          <svg viewBox="0 0 200 32" className="w-40 h-8" role="img" aria-label="Measured traffic since this page was opened">
            <polyline points={points} fill="none" stroke="currentColor" strokeWidth="2" className="text-brand-600" />
          </svg>
        )}
      </div>

      <div className="flex items-center gap-2 ml-auto">
        <button
          type="button"
          onClick={() => setPaused((p) => !p)}
          className="p-2 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50"
          aria-label={paused ? 'Resume live updates' : 'Pause live updates'}
          title={paused ? 'Resume live updates' : 'Pause live updates'}
        >
          {paused ? <Play className="w-3.5 h-3.5" /> : <Pause className="w-3.5 h-3.5" />}
        </button>
        {onSyncNow && (
          <button
            type="button"
            onClick={onSyncNow}
            className="px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50 inline-flex items-center gap-1.5"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Refresh now
          </button>
        )}
      </div>
    </div>
  );
};
