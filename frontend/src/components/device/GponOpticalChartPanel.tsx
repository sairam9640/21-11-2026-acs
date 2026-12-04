import React, { useMemo, useState } from 'react';
import { Signal, Activity, Info, AlertTriangle, CheckCircle2 } from 'lucide-react';
import { Badge } from '../ui/Badge.js';

interface OpticalHistoryPoint {
  timestamp: string | Date;
  valueDbm: number;
  txPowerDbm?: number;
  temperatureC?: number;
}

interface GponOpticalChartPanelProps {
  rxPowerDbm?: number | null;
  txPowerDbm?: number | null;
  biasCurrentMa?: number | null;
  opticalVoltageV?: number | null;
  temperatureC?: number | null;
  deltaDbm?: number | null;
  source?: string;
  lastUpdated?: string | Date | null;
  history?: OpticalHistoryPoint[];
  historyFilter: '1h' | '6h' | '24h' | '7d' | '30d';
  onChangeFilter: (tf: '1h' | '6h' | '24h' | '7d' | '30d') => void;
}

type SignalHealthLevel = 'OPTIMAL' | 'WARNING' | 'CRITICAL' | 'OVERLOAD' | 'UNKNOWN';

function classifyRxHealth(rx?: number | null): {
  level: SignalHealthLevel;
  badgeText: string;
  summary: string;
  badgeClass: string;
} {
  if (rx === null || rx === undefined || !Number.isFinite(Number(rx))) {
    return {
      level: 'UNKNOWN',
      badgeText: 'NO DATA',
      summary: 'Awaiting optical Rx telemetry from CPE',
      badgeClass: 'bg-slate-100 text-slate-600 border-slate-200',
    };
  }
  const v = Number(rx);
  if (v > -8) {
    return {
      level: 'OVERLOAD',
      badgeText: 'OVERLOAD',
      summary: `Too strong (${v.toFixed(2).replace(/\.00$/, '')} dBm > -8 dBm). Optical saturation risk; use attenuator.`,
      badgeClass: 'bg-amber-50 text-amber-800 border-amber-300',
    };
  }
  if (v >= -24.5) {
    return {
      level: 'OPTIMAL',
      badgeText: 'OPTIMAL',
      summary: `Healthy GPON signal (${v.toFixed(2).replace(/\.00$/, '')} dBm within -8 to -24.5 dBm).`,
      badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    };
  }
  if (v > -27.5 && v >= -27.0) {
    return {
      level: 'WARNING',
      badgeText: 'LOW / WARN',
      summary: `Borderline low signal (${v.toFixed(2).replace(/\.00$/, '')} dBm, near -27 dBm limit). Inspect patch cord & splitter.`,
      badgeClass: 'bg-amber-50 text-amber-800 border-amber-300',
    };
  }
  return {
    level: 'CRITICAL',
    badgeText: 'CRITICAL LOSS',
    summary: `High fiber attenuation (${v.toFixed(2).replace(/\.00$/, '')} dBm < -27 dBm). Packet loss / LOS risk; check drop fiber.`,
    badgeClass: 'bg-rose-50 text-rose-800 border-rose-300',
  };
}

function classifyTxHealth(tx?: number | null): {
  level: SignalHealthLevel;
  badgeText: string;
  summary: string;
  badgeClass: string;
} {
  if (tx === null || tx === undefined || !Number.isFinite(Number(tx))) {
    return {
      level: 'UNKNOWN',
      badgeText: 'NO DATA',
      summary: 'TX laser level not reported',
      badgeClass: 'bg-slate-100 text-slate-600 border-slate-200',
    };
  }
  const v = Number(tx);
  if (v >= 0.5 && v <= 5.0) {
    return {
      level: 'OPTIMAL',
      badgeText: 'NORMAL',
      summary: `Healthy upstream TX laser (+${v.toFixed(2).replace(/\.00$/, '')} dBm within +0.5 to +5.0 dBm).`,
      badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    };
  }
  if (v >= -1.0 && v <= 6.0) {
    return {
      level: 'WARNING',
      badgeText: 'WARN',
      summary: `TX laser (${v > 0 ? `+${v}` : v} dBm) is near G.984 operating edge (+0.5..+5.0 dBm).`,
      badgeClass: 'bg-amber-50 text-amber-800 border-amber-300',
    };
  }
  return {
    level: 'CRITICAL',
    badgeText: 'FAULT',
    summary: `Abnormal TX laser output (${v > 0 ? `+${v}` : v} dBm). Inspect ONT optical transmitter.`,
    badgeClass: 'bg-rose-50 text-rose-800 border-rose-300',
  };
}

interface RangeTrackProps {
  label: string;
  helperText: string;
  value?: number | null;
  unit: string;
  min: number;
  max: number;
  optimalMin: number;
  optimalMax: number;
  warnMin?: number;
  specLabel: string;
  accentClass: string;
  customBadge?: { text: string; className: string; isHealthy: boolean };
}

const RangeTrackCard: React.FC<RangeTrackProps> = ({
  label,
  helperText,
  value,
  unit,
  min,
  max,
  optimalMin,
  optimalMax,
  warnMin,
  specLabel,
  accentClass,
  customBadge,
}) => {
  const hasValue = value !== null && value !== undefined && Number.isFinite(Number(value));
  const numVal = hasValue ? Number(value) : 0;
  const pct = hasValue ? Math.max(2, Math.min(98, ((numVal - min) / (max - min)) * 100)) : 0;
  const optStartPct = Math.max(0, Math.min(100, ((optimalMin - min) / (max - min)) * 100));
  const optWidthPct = Math.max(6, Math.min(100 - optStartPct, ((optimalMax - optimalMin) / (max - min)) * 100));
  const warnStartPct = warnMin !== undefined ? Math.max(0, Math.min(100, ((warnMin - min) / (max - min)) * 100)) : optStartPct;
  const warnWidthPct = warnMin !== undefined ? Math.max(0, optStartPct - warnStartPct) : 0;

  const isInOptimal = hasValue && numVal >= optimalMin && numVal <= optimalMax;
  const isInWarn = hasValue && !isInOptimal && warnMin !== undefined && numVal >= warnMin && numVal <= optimalMax;

  const badgeText = customBadge?.text || (isInOptimal ? 'OPTIMAL' : isInWarn ? 'LOW / WARN' : 'CRITICAL');
  const badgeClass =
    customBadge?.className ||
    (isInOptimal
      ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
      : isInWarn
      ? 'bg-amber-50 text-amber-800 border-amber-300'
      : 'bg-rose-50 text-rose-800 border-rose-300');

  const dotColor = isInOptimal ? 'bg-emerald-600' : isInWarn ? 'bg-amber-500' : 'bg-rose-600';

  return (
    <div className="p-3.5 bg-[#F8FAFC] rounded-xl border border-[#E2E8F0] space-y-2">
      <div className="flex items-start justify-between gap-2">
        <div>
          <span className="text-[11px] font-bold text-[#0F172A] block">{label}</span>
          <span className="text-[10px] text-[#64748B]">{helperText}</span>
        </div>
        {hasValue && (
          <span className={`text-[10px] font-mono font-bold px-1.5 py-0.5 rounded border shrink-0 ${badgeClass}`}>
            {badgeText}
          </span>
        )}
      </div>

      {hasValue ? (
        <div className="flex items-baseline space-x-1 tabular-nums">
          <span className={`text-xl font-mono font-bold ${accentClass}`}>
            {label.includes('TX') && numVal > 0 ? `+${numVal.toFixed(2).replace(/\.00$/, '')}` : numVal.toFixed(2).replace(/\.00$/, '')}
          </span>
          <span className="text-xs font-mono text-[#64748B]">{unit}</span>
        </div>
      ) : (
        <span className="text-xs text-[#94A3B8] italic block">Not available</span>
      )}

      {/* ITU-T G.984 Color-Zoned Track */}
      <div className="space-y-1">
        <div className="relative h-2.5 bg-rose-200/70 rounded-full overflow-hidden">
          {warnWidthPct > 0 && (
            <div
              className="absolute top-0 bottom-0 bg-amber-300/80"
              style={{ left: `${warnStartPct}%`, width: `${warnWidthPct}%` }}
            />
          )}
          <div
            className="absolute top-0 bottom-0 bg-emerald-400/75"
            style={{ left: `${optStartPct}%`, width: `${optWidthPct}%` }}
          />
          {hasValue && (
            <div
              className={`absolute top-1/2 -translate-y-1/2 w-3 h-3 rounded-full border-2 border-white shadow ${dotColor}`}
              style={{ left: `calc(${pct}% - 6px)` }}
            />
          )}
        </div>
        <div className="flex justify-between text-[9px] font-mono text-[#64748B] tabular-nums">
          <span>{min}{unit}</span>
          <span className="font-semibold text-[#334155]">Best: {specLabel}</span>
          <span>{max}{unit}</span>
        </div>
      </div>
    </div>
  );
};

const TIMEFRAME_MS: Record<'1h' | '6h' | '24h' | '7d' | '30d', number> = {
  '1h': 1 * 3600 * 1000,
  '6h': 6 * 3600 * 1000,
  '24h': 24 * 3600 * 1000,
  '7d': 7 * 24 * 3600 * 1000,
  '30d': 30 * 24 * 3600 * 1000,
};

export const GponOpticalChartPanel: React.FC<GponOpticalChartPanelProps> = ({
  rxPowerDbm,
  txPowerDbm,
  biasCurrentMa,
  opticalVoltageV,
  temperatureC,
  deltaDbm,
  source,
  lastUpdated,
  history = [],
  historyFilter,
  onChangeFilter,
}) => {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  const rxHealth = useMemo(() => classifyRxHealth(rxPowerDbm), [rxPowerDbm]);
  const txHealth = useMemo(() => classifyTxHealth(txPowerDbm), [txPowerDbm]);

  const { filteredPoints, usingFallbackHistory } = useMemo(() => {
    const valid = [...(history || [])]
      .filter((p) => p && Number.isFinite(Number(p.valueDbm)) && p.timestamp)
      .sort((a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime());

    // Ensure current live sample appears if history is empty
    if (valid.length === 0 && rxPowerDbm !== null && rxPowerDbm !== undefined && Number.isFinite(Number(rxPowerDbm))) {
      valid.push({
        timestamp: lastUpdated || new Date(),
        valueDbm: Number(rxPowerDbm),
        txPowerDbm: txPowerDbm !== null && txPowerDbm !== undefined ? Number(txPowerDbm) : undefined,
        temperatureC: temperatureC !== null && temperatureC !== undefined ? Number(temperatureC) : undefined,
      });
    }

    const cutoff = Date.now() - TIMEFRAME_MS[historyFilter];
    const inWindow = valid.filter((p) => new Date(p.timestamp).getTime() >= cutoff);

    if (inWindow.length > 0) {
      return { filteredPoints: inWindow.slice(-30), usingFallbackHistory: false };
    }
    return { filteredPoints: valid.slice(-30), usingFallbackHistory: valid.length > 0 };
  }, [history, historyFilter, rxPowerDbm, txPowerDbm, temperatureC, lastUpdated]);

  const rxLayout = useMemo(() => {
    const W = 720;
    const H = 165;
    const padL = 54;
    const padR = 20;
    const padT = 14;
    const padB = 24;
    const plotW = W - padL - padR;
    const plotH = H - padT - padB;

    const rxMin = -32;
    const rxMax = -8;
    const mapY = (val: number) => {
      const clamped = Math.max(rxMin, Math.min(rxMax, val));
      return padT + plotH - ((clamped - rxMin) / (rxMax - rxMin)) * plotH;
    };

    const yTop = mapY(-8);
    const yWarnStart = mapY(-24.5);
    const yCritStart = mapY(-27);
    const yBot = mapY(-32);

    const pts = filteredPoints.map((p, idx) => {
      const x = filteredPoints.length === 1 ? padL + plotW / 2 : padL + (idx / (filteredPoints.length - 1)) * plotW;
      const rx = Number(p.valueDbm);
      const tx = p.txPowerDbm != null && Number.isFinite(Number(p.txPowerDbm)) ? Number(p.txPowerDbm) : null;
      const dt = new Date(p.timestamp);
      const time =
        historyFilter === '7d' || historyFilter === '30d'
          ? dt.toLocaleDateString('en-IN', { day: '2-digit', month: 'short' }) +
            ' ' +
            dt.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })
          : dt.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' });
      return {
        x,
        rxY: mapY(rx),
        rx,
        tx,
        temp: p.temperatureC ?? null,
        time,
      };
    });

    const rxLine = pts.map((p) => `${p.x},${p.rxY}`).join(' ');
    return { W, H, padL, padR, padT, padB, plotW, plotH, pts, rxLine, yTop, yWarnStart, yCritStart, yBot, mapY };
  }, [filteredPoints, historyFilter]);

  const txLayout = useMemo(() => {
    const W = 720;
    const H = 104;
    const padL = 54;
    const padR = 20;
    const padT = 12;
    const padB = 22;
    const plotW = W - padL - padR;
    const plotH = H - padT - padB;

    const txMin = -2;
    const txMax = 7;
    const mapY = (val: number) => {
      const clamped = Math.max(txMin, Math.min(txMax, val));
      return padT + plotH - ((clamped - txMin) / (txMax - txMin)) * plotH;
    };

    const yOptTop = mapY(5.0);
    const yOptBot = mapY(0.5);

    const pts = filteredPoints.map((p, idx) => {
      const x = filteredPoints.length === 1 ? padL + plotW / 2 : padL + (idx / (filteredPoints.length - 1)) * plotW;
      const tx = p.txPowerDbm != null && Number.isFinite(Number(p.txPowerDbm)) ? Number(p.txPowerDbm) : null;
      return {
        x,
        txY: tx !== null ? mapY(tx) : null,
        tx,
      };
    });

    const validTxPts = pts.filter((p) => p.txY !== null);
    const txLine = validTxPts.map((p) => `${p.x},${p.txY}`).join(' ');
    return { W, H, padL, padR, padT, padB, plotW, plotH, pts, txLine, yOptTop, yOptBot, mapY };
  }, [filteredPoints]);

  const activePoint =
    hoverIdx !== null && rxLayout.pts[hoverIdx]
      ? rxLayout.pts[hoverIdx]
      : rxLayout.pts[rxLayout.pts.length - 1] || null;
  const activeRxHealth = classifyRxHealth(activePoint?.rx);
  const activeTxHealth = classifyTxHealth(activePoint?.tx);

  return (
    <div className="bg-white border border-[#E2E8F0] rounded-2xl p-5 shadow-sm space-y-4">
      <div className="flex flex-wrap justify-between items-center gap-2 border-b border-[#E2E8F0] pb-3">
        <div className="flex items-center space-x-2">
          <Signal className="w-4 h-4 text-[#047857]" />
          <h3 className="text-xs font-bold uppercase tracking-wider text-[#0F172A]">
            GPON Optical Transceiver (ITU-T G.984 Class B+/C+)
          </h3>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {deltaDbm != null && (
            <Badge variant={deltaDbm > 0 ? 'success' : deltaDbm < 0 ? 'warning' : 'neutral'}>
              {deltaDbm > 0 ? `+${deltaDbm}` : deltaDbm} dBm
              {deltaDbm > 0 ? ' ↑ (Improved)' : deltaDbm < 0 ? ' ↓ (Degraded)' : ' → (Stable)'}
            </Badge>
          )}
          <Badge variant="neutral">Source: {source || 'Physical CPE'}</Badge>
          <span className="text-xs text-[#64748B]">
            Updated:{' '}
            <span className="font-mono tabular-nums text-[#1E293B]">
              {lastUpdated ? new Date(lastUpdated).toLocaleTimeString() : 'Just now'}
            </span>
          </span>
        </div>
      </div>

      {/* Plain-English Optical Health Diagnosis Banner */}
      <div
        className={`p-3.5 rounded-xl border flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs ${
          rxHealth.level === 'OPTIMAL'
            ? 'bg-emerald-50/70 border-emerald-200 text-emerald-950'
            : rxHealth.level === 'WARNING' || rxHealth.level === 'OVERLOAD'
            ? 'bg-amber-50/80 border-amber-300 text-amber-950'
            : rxHealth.level === 'CRITICAL'
            ? 'bg-rose-50/80 border-rose-300 text-rose-950'
            : 'bg-slate-50 border-slate-200 text-slate-700'
        }`}
      >
        <div className="flex items-start sm:items-center space-x-2.5">
          {rxHealth.level === 'OPTIMAL' ? (
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5 sm:mt-0" />
          ) : rxHealth.level === 'UNKNOWN' ? (
            <Info className="w-4 h-4 text-slate-500 shrink-0 mt-0.5 sm:mt-0" />
          ) : (
            <AlertTriangle
              className={`w-4 h-4 shrink-0 mt-0.5 sm:mt-0 ${
                rxHealth.level === 'CRITICAL' ? 'text-rose-600' : 'text-amber-600'
              }`}
            />
          )}
          <div>
            <span className="font-bold">Signal Interpretation: </span>
            <span>{rxHealth.summary}</span>
            {txPowerDbm != null && (
              <span className="text-[#475569]"> ({txHealth.summary})</span>
            )}
          </div>
        </div>
        <span className={`px-2 py-0.5 rounded-md border font-mono text-[10px] font-bold shrink-0 ${rxHealth.badgeClass}`}>
          RX {rxHealth.badgeText}
        </span>
      </div>

      {/* 4 ITU-T G.984 Calibrated Range Tracks */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <RangeTrackCard
          label="RX Optical Power"
          helperText="Receive from OLT"
          value={rxPowerDbm}
          unit="dBm"
          min={-34}
          max={-6}
          optimalMin={-24.5}
          optimalMax={-8}
          warnMin={-27.0}
          specLabel="-24.5..-8"
          accentClass={
            rxHealth.level === 'OPTIMAL'
              ? 'text-[#047857]'
              : rxHealth.level === 'CRITICAL'
              ? 'text-rose-700'
              : 'text-amber-700'
          }
          customBadge={{ text: rxHealth.badgeText, className: rxHealth.badgeClass, isHealthy: rxHealth.level === 'OPTIMAL' }}
        />
        <RangeTrackCard
          label="TX Optical Power"
          helperText="Upload laser to OLT"
          value={txPowerDbm}
          unit="dBm"
          min={-2}
          max={7}
          optimalMin={0.5}
          optimalMax={5.0}
          warnMin={-1.0}
          specLabel="+0.5..+5.0"
          accentClass="text-[#2563EB]"
          customBadge={{ text: txHealth.badgeText, className: txHealth.badgeClass, isHealthy: txHealth.level === 'OPTIMAL' }}
        />
        <RangeTrackCard
          label="Laser Bias Current"
          helperText="SFP diode drive"
          value={biasCurrentMa}
          unit="mA"
          min={0}
          max={70}
          optimalMin={2}
          optimalMax={45}
          specLabel="2..45"
          accentClass="text-[#B45309]"
        />
        <RangeTrackCard
          label="Supply Voltage"
          helperText="Optical rail VCC"
          value={opticalVoltageV}
          unit="V"
          min={2.8}
          max={3.8}
          optimalMin={3.1}
          optimalMax={3.5}
          specLabel="3.1..3.5"
          accentClass="text-[#5B21B6]"
        />
      </div>

      {/* Separated RX & TX Color-Zoned Optical Timeline Charts */}
      <div className="pt-1 space-y-3">
        <div className="flex flex-wrap justify-between items-center gap-2">
          <div className="flex flex-wrap items-center gap-3 text-xs">
            <span className="font-semibold text-[#0F172A] flex items-center space-x-1.5">
              <Activity className="w-3.5 h-3.5 text-[#2563EB]" />
              <span>Optical Power History (RX Receive &amp; TX Laser)</span>
            </span>
            {usingFallbackHistory && (
              <span className="text-[10px] font-medium px-2 py-0.5 rounded bg-slate-100 text-slate-600 border border-slate-200">
                No samples in last {historyFilter}; showing latest {filteredPoints.length} recorded
              </span>
            )}
          </div>

          <div className="flex space-x-1">
            {(['1h', '6h', '24h', '7d', '30d'] as const).map((tf) => (
              <button
                key={tf}
                type="button"
                onClick={() => onChangeFilter(tf)}
                className={`px-2.5 py-1 rounded-md text-[11px] font-mono transition ${
                  historyFilter === tf
                    ? 'bg-[#0F172A] text-white font-bold'
                    : 'bg-[#F1F5F9] text-[#64748B] hover:text-[#0F172A]'
                }`}
              >
                {tf}
              </button>
            ))}
          </div>
        </div>

        {rxLayout.pts.length > 0 ? (
          <div className="p-3.5 bg-[#F8FAFC] rounded-xl border border-[#E2E8F0] space-y-3">
            {/* CHART 1: RX Receive Optical Power with Optimal / Warning / Critical Bands */}
            <div>
              <div className="flex items-center justify-between text-[11px] mb-1">
                <span className="font-bold text-[#0F172A]">1. RX Receive Level (dBm) — Fiber Light from OLT</span>
                <span className="font-mono text-[#64748B]">Optimal: -8 to -24.5 dBm • Warn: -24.5 to -27 • Crit: &lt;-27 dBm</span>
              </div>
              <svg viewBox={`0 0 ${rxLayout.W} ${rxLayout.H}`} className="w-full h-40 overflow-visible select-none">
                {/* Color-coded Health Zones */}
                <rect
                  x={rxLayout.padL}
                  y={rxLayout.yTop}
                  width={rxLayout.plotW}
                  height={Math.max(0, rxLayout.yWarnStart - rxLayout.yTop)}
                  fill="#10B981"
                  fillOpacity="0.09"
                />
                <rect
                  x={rxLayout.padL}
                  y={rxLayout.yWarnStart}
                  width={rxLayout.plotW}
                  height={Math.max(0, rxLayout.yCritStart - rxLayout.yWarnStart)}
                  fill="#F59E0B"
                  fillOpacity="0.14"
                />
                <rect
                  x={rxLayout.padL}
                  y={rxLayout.yCritStart}
                  width={rxLayout.plotW}
                  height={Math.max(0, rxLayout.yBot - rxLayout.yCritStart)}
                  fill="#F43F5E"
                  fillOpacity="0.13"
                />

                {/* Horizontal Guide Lines */}
                {[-8, -14, -20, -24.5, -27, -30].map((tick) => {
                  const y = rxLayout.mapY(tick);
                  const isCritLimit = tick === -27;
                  const isWarnLimit = tick === -24.5;
                  return (
                    <g key={tick}>
                      <line
                        x1={rxLayout.padL}
                        y1={y}
                        x2={rxLayout.W - rxLayout.padR}
                        y2={y}
                        stroke={isCritLimit ? '#E11D48' : isWarnLimit ? '#D97706' : '#CBD5E1'}
                        strokeDasharray={isCritLimit || isWarnLimit ? '5 3' : '3 3'}
                        strokeWidth={isCritLimit ? '1.3' : '1'}
                      />
                      <text
                        x={rxLayout.padL - 6}
                        y={y + 3}
                        textAnchor="end"
                        className={`text-[9px] font-mono ${
                          isCritLimit ? 'fill-rose-700 font-bold' : isWarnLimit ? 'fill-amber-700 font-bold' : 'fill-slate-600'
                        }`}
                      >
                        {tick} dBm
                      </text>
                    </g>
                  );
                })}

                {/* Zone Labels on Right Edge */}
                <text x={rxLayout.W - rxLayout.padR - 4} y={rxLayout.yTop + 13} textAnchor="end" className="fill-emerald-700 text-[9px] font-bold">
                  OPTIMAL (-8 to -24.5)
                </text>
                <text x={rxLayout.W - rxLayout.padR - 4} y={rxLayout.yCritStart - 3} textAnchor="end" className="fill-amber-700 text-[8.5px] font-bold">
                  LOW / WARN (-24.5 to -27)
                </text>
                <text x={rxLayout.W - rxLayout.padR - 4} y={rxLayout.yBot - 4} textAnchor="end" className="fill-rose-700 text-[8.5px] font-bold">
                  CRITICAL (&lt; -27 dBm)
                </text>

                {/* RX Trend Polyline */}
                {rxLayout.pts.length > 1 && (
                  <polyline fill="none" stroke="#059669" strokeWidth="2.4" strokeLinejoin="round" points={rxLayout.rxLine} />
                )}

                {/* Hover Crosshair */}
                {hoverIdx !== null && rxLayout.pts[hoverIdx] && (
                  <line
                    x1={rxLayout.pts[hoverIdx].x}
                    y1={rxLayout.padT}
                    x2={rxLayout.pts[hoverIdx].x}
                    y2={rxLayout.padT + rxLayout.plotH}
                    stroke="#0F172A"
                    strokeOpacity="0.25"
                    strokeDasharray="2 2"
                  />
                )}

                {/* Interactive RX Points */}
                {rxLayout.pts.map((p, i) => {
                  const ptColor = p.rx >= -24.5 ? '#059669' : p.rx >= -27 ? '#D97706' : '#E11D48';
                  return (
                    <g
                      key={i}
                      onMouseEnter={() => setHoverIdx(i)}
                      onMouseLeave={() => setHoverIdx(null)}
                      className="cursor-pointer"
                    >
                      <circle cx={p.x} cy={p.rxY} r={hoverIdx === i ? 6 : 4} fill={ptColor} stroke="#FFFFFF" strokeWidth="1.6" />
                      {(i === 0 || i === rxLayout.pts.length - 1 || i % Math.max(1, Math.floor(rxLayout.pts.length / 5)) === 0) && (
                        <text x={p.x} y={rxLayout.H - 5} textAnchor="middle" className="fill-slate-500 text-[9px] font-mono">
                          {p.time}
                        </text>
                      )}
                    </g>
                  );
                })}
              </svg>
            </div>

            {/* CHART 2: Dedicated TX Laser Power Track */}
            <div className="pt-2 border-t border-[#E2E8F0]">
              <div className="flex items-center justify-between text-[11px] mb-1">
                <span className="font-bold text-[#0F172A]">2. TX Transmit Laser (dBm) — ONT Upload to OLT</span>
                <span className="font-mono text-[#64748B]">Normal Spec: +0.5 to +5.0 dBm</span>
              </div>
              <svg viewBox={`0 0 ${txLayout.W} ${txLayout.H}`} className="w-full h-24 overflow-visible select-none">
                <rect
                  x={txLayout.padL}
                  y={txLayout.yOptTop}
                  width={txLayout.plotW}
                  height={Math.max(0, txLayout.yOptBot - txLayout.yOptTop)}
                  fill="#2563EB"
                  fillOpacity="0.09"
                />

                {[5, 2, 0.5, -1].map((tick) => {
                  const y = txLayout.mapY(tick);
                  return (
                    <g key={tick}>
                      <line
                        x1={txLayout.padL}
                        y1={y}
                        x2={txLayout.W - txLayout.padR}
                        y2={y}
                        stroke={tick === 0.5 || tick === 5 ? '#93C5FD' : '#CBD5E1'}
                        strokeDasharray="3 3"
                        strokeWidth="1"
                      />
                      <text x={txLayout.padL - 6} y={y + 3} textAnchor="end" className="fill-blue-700 text-[9px] font-mono">
                        {tick > 0 ? `+${tick}` : tick} dBm
                      </text>
                    </g>
                  );
                })}

                <text x={txLayout.W - txLayout.padR - 4} y={txLayout.yOptTop + 12} textAnchor="end" className="fill-blue-700 text-[8.5px] font-bold">
                  NORMAL TX (+0.5 to +5.0 dBm)
                </text>

                {txLayout.txLine && txLayout.txLine.includes(' ') && (
                  <polyline fill="none" stroke="#2563EB" strokeWidth="2.2" points={txLayout.txLine} />
                )}

                {hoverIdx !== null && txLayout.pts[hoverIdx] && (
                  <line
                    x1={txLayout.pts[hoverIdx].x}
                    y1={txLayout.padT}
                    x2={txLayout.pts[hoverIdx].x}
                    y2={txLayout.padT + txLayout.plotH}
                    stroke="#0F172A"
                    strokeOpacity="0.25"
                    strokeDasharray="2 2"
                  />
                )}

                {txLayout.pts.map((p, i) =>
                  p.txY !== null ? (
                    <circle
                      key={i}
                      cx={p.x}
                      cy={p.txY}
                      r={hoverIdx === i ? 5.5 : 3.5}
                      fill="#2563EB"
                      stroke="#FFFFFF"
                      strokeWidth="1.5"
                      onMouseEnter={() => setHoverIdx(i)}
                      onMouseLeave={() => setHoverIdx(null)}
                      className="cursor-pointer"
                    />
                  ) : null
                )}
              </svg>
            </div>

            {/* Active Sample Readout w/ Status Pills */}
            {activePoint && (
              <div className="pt-2.5 border-t border-[#E2E8F0] flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono tabular-nums text-[#334155]">
                <span>
                  Sample: <strong>{activePoint.time}</strong>
                </span>
                <div className="flex flex-wrap items-center gap-3">
                  <span className="inline-flex items-center space-x-1.5">
                    <strong className={activeRxHealth.level === 'OPTIMAL' ? 'text-emerald-700' : activeRxHealth.level === 'CRITICAL' ? 'text-rose-700' : 'text-amber-700'}>
                      RX: {activePoint.rx} dBm
                    </strong>
                    <span className={`text-[9px] px-1.5 py-0.5 rounded border font-bold ${activeRxHealth.badgeClass}`}>
                      {activeRxHealth.badgeText}
                    </span>
                  </span>

                  <span className="inline-flex items-center space-x-1.5">
                    <strong className="text-blue-700">
                      TX: {activePoint.tx != null ? `${activePoint.tx > 0 ? `+${activePoint.tx}` : activePoint.tx} dBm` : '—'}
                    </strong>
                    {activePoint.tx != null && (
                      <span className={`text-[9px] px-1.5 py-0.5 rounded border font-bold ${activeTxHealth.badgeClass}`}>
                        {activeTxHealth.badgeText}
                      </span>
                    )}
                  </span>

                  <span>Temp: {activePoint.temp != null ? `${activePoint.temp} °C` : '—'}</span>
                </div>
              </div>
            )}
          </div>
        ) : (
          <div className="p-6 bg-[#F8FAFC] rounded-xl border border-dashed border-[#CBD5E1] text-center text-xs text-[#94A3B8]">
            No historical optical samples stored yet. Samples automatically accumulate on Periodic Inform / Live Poll.
          </div>
        )}
      </div>
    </div>
  );
};
