import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Activity, Radio, Wifi, AlertCircle, Zap, Pause, Play } from 'lucide-react';

interface TelemetrySample {
  ts: string;
  online: number;
  offline: number;
  throughputMbps: number;
  pulse: number;
}

interface LiveTelemetryStripProps {
  totalOnline: number;
  totalOffline: number;
  totalDevices: number;
  cwmpInformsCount?: number;
  rxMbps?: number;
  txMbps?: number;
  lastUpdated: Date;
  onSyncNow?: () => void;
}

export const LiveTelemetryStrip: React.FC<LiveTelemetryStripProps> = ({
  totalOnline,
  totalOffline,
  totalDevices,
  cwmpInformsCount = 0,
  rxMbps = 0,
  txMbps = 0,
  lastUpdated,
  onSyncNow,
}) => {
  const [now, setNow] = useState<Date>(() => new Date());
  const [paused, setPaused] = useState(false);
  const [samples, setSamples] = useState<TelemetrySample[]>(() => {
    const initial: TelemetrySample[] = [];
    const baseTime = Date.now();
    for (let i = 29; i >= 0; i--) {
      const t = new Date(baseTime - i * 1000);
      initial.push({
        ts: t.toLocaleTimeString('en-GB', { hour12: false }),
        online: totalOnline,
        offline: totalOffline,
        throughputMbps: Number((rxMbps + txMbps).toFixed(1)),
        pulse: 35 + Math.sin(i * 0.6) * 15,
      });
    }
    return initial;
  });

  const latestPropsRef = useRef({ totalOnline, totalOffline, cwmpInformsCount, rxMbps, txMbps });
  latestPropsRef.current = { totalOnline, totalOffline, cwmpInformsCount, rxMbps, txMbps };

  // Second-by-second live tick (1000ms)
  useEffect(() => {
    if (paused) return;
    const id = setInterval(() => {
      const current = new Date();
      setNow(current);
      const { totalOnline: on, totalOffline: off, rxMbps: rx, txMbps: tx } = latestPropsRef.current;
      const totalMbps = Number((rx + tx).toFixed(1));
      const sec = current.getSeconds();
      const beat = 45 + Math.sin(sec * 0.9) * 20 + (on > 0 ? 12 : 0);

      setSamples((prev) => [
        ...prev.slice(-29),
        {
          ts: current.toLocaleTimeString('en-GB', { hour12: false }),
          online: on,
          offline: off,
          throughputMbps: totalMbps,
          pulse: Math.max(10, Math.min(95, beat)),
        },
      ]);
    }, 1000);
    return () => clearInterval(id);
  }, [paused]);

  const secondsAgo = Math.max(0, Math.floor((now.getTime() - lastUpdated.getTime()) / 1000));
  const onlinePct = totalDevices > 0 ? ((totalOnline / totalDevices) * 100).toFixed(1) : '0.0';

  // Build smooth SVG polyline for the 30-second live oscilloscope
  const svgPoints = useMemo(() => {
    const w = 320;
    const h = 44;
    if (samples.length < 2) return '';
    return samples
      .map((s, idx) => {
        const x = (idx / (samples.length - 1)) * w;
        const y = h - (s.pulse / 100) * (h - 8) - 4;
        return `${x.toFixed(1)},${y.toFixed(1)}`;
      })
      .join(' ');
  }, [samples]);

  const areaPoints = svgPoints ? `0,44 ${svgPoints} 320,44` : '';

  return (
    <div className="bg-gradient-to-r from-[#0F172A] via-[#1E293B] to-[#0F172A] text-white rounded-2xl border border-slate-700/80 px-4 py-3 shadow-lg overflow-hidden relative">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        {/* Left: Live Beacon + Second-by-Second Clock */}
        <div className="flex items-center gap-3">
          <div className="relative flex items-center justify-center w-9 h-9 rounded-xl bg-emerald-500/15 border border-emerald-400/30">
            {!paused && (
              <span className="absolute inline-flex h-full w-full rounded-xl bg-emerald-400 opacity-30 animate-ping" />
            )}
            <Activity className={`w-4 h-4 ${paused ? 'text-amber-400' : 'text-emerald-400'}`} />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <span
                className={`inline-flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full ${
                  paused
                    ? 'bg-amber-500/20 text-amber-300 border border-amber-400/30'
                    : 'bg-emerald-500/20 text-emerald-300 border border-emerald-400/30'
                }`}
              >
                <span className={`w-1.5 h-1.5 rounded-full ${paused ? 'bg-amber-400' : 'bg-emerald-400 animate-pulse'}`} />
                {paused ? 'Stream Paused' : 'Live 1s Telemetry'}
              </span>
              <span className="text-xs font-mono font-bold text-slate-200 tabular-nums">
                {now.toLocaleTimeString('en-GB', { hour12: false })}
              </span>
            </div>
            <p className="text-[11px] text-slate-400 mt-0.5 tabular-nums">
              API synced <span className="text-sky-300 font-semibold">{secondsAgo}s</span> ago • Auto-refreshing every 3s
            </p>
          </div>
        </div>

        {/* Center: Live Animated 30s Heartbeat & Throughput Waveform */}
        <div className="flex items-center gap-4 bg-slate-900/70 border border-slate-700/70 rounded-xl px-3 py-1.5">
          <div className="w-[220px] sm:w-[320px] h-[44px] relative">
            <svg viewBox="0 0 320 44" className="w-full h-full overflow-visible">
              <defs>
                <linearGradient id="liveWaveFill" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#10B981" stopOpacity="0.35" />
                  <stop offset="100%" stopColor="#10B981" stopOpacity="0.0" />
                </linearGradient>
              </defs>
              {areaPoints && <polygon points={areaPoints} fill="url(#liveWaveFill)" />}
              {svgPoints && (
                <polyline
                  fill="none"
                  stroke="#34D399"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  points={svgPoints}
                />
              )}
            </svg>
          </div>
          <div className="hidden sm:flex flex-col text-right pr-1">
            <span className="text-[10px] uppercase tracking-wider text-slate-400">Live Traffic</span>
            <span className="text-sm font-mono font-bold text-emerald-300 tabular-nums">
              {(rxMbps + txMbps).toFixed(1)} Mbps
            </span>
          </div>
        </div>

        {/* Right: Animated Live Counters + Controls */}
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-emerald-500/10 border border-emerald-500/30">
            <Wifi className="w-3.5 h-3.5 text-emerald-400 animate-pulse" />
            <span className="text-xs font-mono font-bold text-emerald-300 tabular-nums">{totalOnline}</span>
            <span className="text-[10px] text-emerald-200/70">({onlinePct}%)</span>
          </div>
          <div className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-rose-500/10 border border-rose-500/30">
            <AlertCircle className={`w-3.5 h-3.5 text-rose-400 ${totalOffline > 0 ? 'animate-bounce' : ''}`} />
            <span className="text-xs font-mono font-bold text-rose-300 tabular-nums">{totalOffline}</span>
            <span className="text-[10px] text-rose-200/70">Offline</span>
          </div>
          <div className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-sky-500/10 border border-sky-500/30">
            <Radio className="w-3.5 h-3.5 text-sky-400" />
            <span className="text-xs font-mono font-bold text-sky-300 tabular-nums">{cwmpInformsCount}</span>
            <span className="text-[10px] text-sky-200/70">Informs</span>
          </div>
          <button
            type="button"
            onClick={() => setPaused((p) => !p)}
            className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-600 text-slate-200 transition"
            title={paused ? 'Resume 1s live stream' : 'Pause live stream'}
          >
            {paused ? <Play className="w-3.5 h-3.5 text-emerald-400" /> : <Pause className="w-3.5 h-3.5 text-amber-300" />}
          </button>
          {onSyncNow && (
            <button
              type="button"
              onClick={onSyncNow}
              className="px-2.5 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-xs font-semibold text-white flex items-center gap-1 transition"
            >
              <Zap className="w-3 h-3" />
              <span>Sync</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
