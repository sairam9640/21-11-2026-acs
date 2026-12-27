import React, { useMemo, useState } from 'react';
import { Signal, Activity, Info, AlertTriangle, CheckCircle2, ArrowUpRight, ArrowDownRight, Minus, ListOrdered, LineChart } from 'lucide-react';
import { Badge } from '../ui/Badge.js';

interface OpticalHistoryPoint {
  timestamp: string | Date;
  valueDbm: number;
  txPowerDbm?: number | null;
  biasCurrentMa?: number | null;
  voltageV?: number | null;
  temperatureC?: number | null;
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
  if (v >= -27.0) {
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
    <div className="p-3.5 bg-slate-50 rounded-xl border border-slate-200 space-y-2">
      <div className="flex items-start justify-between gap-2">
        <div>
          <span className="text-xs font-semibold text-slate-900 block">{label}</span>
          <span className="text-[11px] text-slate-500">{helperText}</span>
        </div>
        {hasValue && (
          <span className={`text-[11px] font-mono font-semibold px-1.5 py-0.5 rounded border shrink-0 ${badgeClass}`}>
            {badgeText}
          </span>
        )}
      </div>

      {hasValue ? (
        <div className="flex items-baseline space-x-1 tabular-nums">
          <span className={`text-xl tabular-nums font-semibold ${accentClass}`}>
            {label.includes('TX') && numVal > 0 ? `+${numVal.toFixed(2).replace(/\.00$/, '')}` : numVal.toFixed(2).replace(/\.00$/, '')}
          </span>
          <span className="text-xs font-mono text-slate-500">{unit}</span>
        </div>
      ) : (
        <span className="text-xs text-slate-400 italic block">Not available</span>
      )}

      {/* ITU-T G.984 Color-Zoned Track (only shown when sensor returns a value) */}
      {hasValue ? (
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
            <div
              className={`absolute top-1/2 -translate-y-1/2 w-3 h-3 rounded-full border-2 border-white shadow ${dotColor}`}
              style={{ left: `calc(${pct}% - 6px)` }}
            />
          </div>
          <div className="flex justify-between text-[11px] font-mono text-slate-500 tabular-nums">
            <span>{min}{unit}</span>
            <span className="font-semibold text-slate-700">Normal: {specLabel}</span>
            <span>{max}{unit}</span>
          </div>
        </div>
      ) : (
        <div className="pt-1 text-[11px] font-mono text-slate-500">
          Normal spec: <span className="font-semibold text-slate-700">{specLabel} {unit}</span>
        </div>
      )}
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
  const [viewMode, setViewMode] = useState<'changes' | 'all' | 'graphs'>('changes');

  const rxHealth = useMemo(() => classifyRxHealth(rxPowerDbm), [rxPowerDbm]);
  const txHealth = useMemo(() => classifyTxHealth(txPowerDbm), [txPowerDbm]);

  const { windowSamples, filteredPoints, usingFallbackHistory } = useMemo(() => {
    const valid = [...(history || [])]
      .filter((p) => p && Number.isFinite(Number(p.valueDbm)) && p.timestamp)
      .sort((a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime());

    // Ensure current live sample appears if history is empty
    if (valid.length === 0 && rxPowerDbm !== null && rxPowerDbm !== undefined && Number.isFinite(Number(rxPowerDbm))) {
      valid.push({
        timestamp: lastUpdated || new Date(),
        valueDbm: Number(rxPowerDbm),
        txPowerDbm: txPowerDbm !== null && txPowerDbm !== undefined ? Number(txPowerDbm) : undefined,
        biasCurrentMa: biasCurrentMa !== null && biasCurrentMa !== undefined ? Number(biasCurrentMa) : undefined,
        voltageV: opticalVoltageV !== null && opticalVoltageV !== undefined ? Number(opticalVoltageV) : undefined,
        temperatureC: temperatureC !== null && temperatureC !== undefined ? Number(temperatureC) : undefined,
      });
    }

    const cutoff = Date.now() - TIMEFRAME_MS[historyFilter];
    const inWindow = valid.filter((p) => new Date(p.timestamp).getTime() >= cutoff);

    if (inWindow.length > 0) {
      return {
        windowSamples: inWindow,
        filteredPoints: inWindow.slice(-30),
        usingFallbackHistory: false,
      };
    }
    return {
      windowSamples: valid,
      filteredPoints: valid.slice(-30),
      usingFallbackHistory: valid.length > 0,
    };
  }, [history, historyFilter, rxPowerDbm, txPowerDbm, biasCurrentMa, opticalVoltageV, temperatureC, lastUpdated]);

  const round2 = (n: number) => Math.round(n * 100) / 100;

  const { changeRows, allRows } = useMemo(() => {
    const rows: Array<{
      id: string;
      dateStr: string;
      timeStr: string;
      rx: number;
      tx: number | null;
      bias: number | null;
      volt: number | null;
      temp: number | null;
      rxDelta: number | null;
      txDelta: number | null;
      voltDelta: number | null;
      biasDelta: number | null;
      isBaseline: boolean;
      isLatest: boolean;
      hasChange: boolean;
      changeNote: string;
    }> = [];

    let prev: { rx: number; tx: number | null; bias: number | null; volt: number | null } | null = null;

    windowSamples.forEach((p, idx) => {
      const rx = round2(Number(p.valueDbm));
      const tx = p.txPowerDbm != null && Number.isFinite(Number(p.txPowerDbm)) ? round2(Number(p.txPowerDbm)) : null;
      const bias =
        p.biasCurrentMa != null && Number.isFinite(Number(p.biasCurrentMa))
          ? round2(Number(p.biasCurrentMa))
          : idx === windowSamples.length - 1 && biasCurrentMa != null && Number.isFinite(Number(biasCurrentMa))
          ? round2(Number(biasCurrentMa))
          : null;
      const volt =
        p.voltageV != null && Number.isFinite(Number(p.voltageV))
          ? round2(Number(p.voltageV))
          : idx === windowSamples.length - 1 && opticalVoltageV != null && Number.isFinite(Number(opticalVoltageV))
          ? round2(Number(opticalVoltageV))
          : null;
      const temp = p.temperatureC != null && Number.isFinite(Number(p.temperatureC)) ? round2(Number(p.temperatureC)) : null;

      const rxDelta = prev ? round2(rx - prev.rx) : null;
      const txDelta = prev && tx !== null && prev.tx !== null ? round2(tx - prev.tx) : null;
      const biasDelta = prev && bias !== null && prev.bias !== null ? round2(bias - prev.bias) : null;
      const voltDelta = prev && volt !== null && prev.volt !== null ? round2(volt - prev.volt) : null;

      const rxChanged = rxDelta !== null && Math.abs(rxDelta) >= 0.05;
      const txChanged = txDelta !== null && Math.abs(txDelta) >= 0.05;
      const biasChanged = biasDelta !== null && Math.abs(biasDelta) >= 0.5;
      const voltChanged = voltDelta !== null && Math.abs(voltDelta) >= 0.05;
      const isBaseline = idx === 0;
      const isLatest = idx === windowSamples.length - 1;
      const hasChange = rxChanged || txChanged || biasChanged || voltChanged;

      const notes: string[] = [];
      if (isBaseline) notes.push('Starting reading');
      if (rxChanged && rxDelta !== null) {
        notes.push(rxDelta > 0 ? `RX Up +${rxDelta} dBm` : `RX Down ${rxDelta} dBm`);
      }
      if (txChanged && txDelta !== null) {
        notes.push(txDelta > 0 ? `TX Up +${txDelta} dBm` : `TX Down ${txDelta} dBm`);
      }
      if (voltChanged && voltDelta !== null) {
        notes.push(voltDelta > 0 ? `Volt +${voltDelta}V` : `Volt ${voltDelta}V`);
      }
      if (biasChanged && biasDelta !== null) {
        notes.push(biasDelta > 0 ? `Bias +${biasDelta}mA` : `Bias ${biasDelta}mA`);
      }
      if (!isBaseline && !hasChange) {
        notes.push(isLatest ? 'Latest reading (No change)' : 'Stable (No change)');
      }

      const dt = new Date(p.timestamp);
      const dateStr = dt.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
      const timeStr = dt.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', second: '2-digit' });

      rows.push({
        id: `${dt.getTime()}-${idx}`,
        dateStr,
        timeStr,
        rx,
        tx,
        bias,
        volt,
        temp,
        rxDelta,
        txDelta,
        voltDelta,
        biasDelta,
        isBaseline,
        isLatest,
        hasChange,
        changeNote: notes.join(' • '),
      });

      if (isBaseline || hasChange) {
        prev = { rx, tx, bias, volt };
      }
    });

    const chronological = rows;
    const onlyChangesNewestFirst = [...chronological]
      .filter((r) => r.isBaseline || r.hasChange || r.isLatest)
      .reverse();
    const allNewestFirst = [...chronological].reverse();

    return { changeRows: onlyChangesNewestFirst, allRows: allNewestFirst };
  }, [windowSamples, biasCurrentMa, opticalVoltageV]);

  const rxLayout = useMemo(() => {
    const rxMin = -32;
    const rxMax = -8;
    const mapYPct = (val: number) => {
      const clamped = Math.max(rxMin, Math.min(rxMax, val));
      return ((rxMax - clamped) / (rxMax - rxMin)) * 100;
    };

    const yTopPct = mapYPct(-8);
    const yWarnStartPct = mapYPct(-24.5);
    const yCritStartPct = mapYPct(-27);
    const yBotPct = mapYPct(-32);

    const pts = filteredPoints.map((p, idx) => {
      // Keep 2%..98% horizontal padding inside full-width plot so edge dots aren't clipped
      const xPct = filteredPoints.length === 1 ? 50 : 2 + (idx / (filteredPoints.length - 1)) * 96;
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
        xPct,
        rxYPct: mapYPct(rx),
        rx,
        tx,
        temp: p.temperatureC ?? null,
        time,
      };
    });

    const rxLine = pts.map((p) => `${(p.xPct * 10).toFixed(1)},${p.rxYPct.toFixed(2)}`).join(' ');
    return { pts, rxLine, yTopPct, yWarnStartPct, yCritStartPct, yBotPct, mapYPct };
  }, [filteredPoints, historyFilter]);

  const txLayout = useMemo(() => {
    const txMin = -2;
    const txMax = 7;
    const mapYPct = (val: number) => {
      const clamped = Math.max(txMin, Math.min(txMax, val));
      return ((txMax - clamped) / (txMax - txMin)) * 100;
    };

    const yOptTopPct = mapYPct(5.0);
    const yOptBotPct = mapYPct(0.5);

    const pts = filteredPoints.map((p, idx) => {
      const xPct = filteredPoints.length === 1 ? 50 : 2 + (idx / (filteredPoints.length - 1)) * 96;
      const tx = p.txPowerDbm != null && Number.isFinite(Number(p.txPowerDbm)) ? Number(p.txPowerDbm) : null;
      return {
        xPct,
        txYPct: tx !== null ? mapYPct(tx) : null,
        tx,
      };
    });

    const validTxPts = pts.filter((p) => p.txYPct !== null);
    const txLine = validTxPts.map((p) => `${(p.xPct * 10).toFixed(1)},${p.txYPct!.toFixed(2)}`).join(' ');
    return { pts, txLine, yOptTopPct, yOptBotPct, mapYPct };
  }, [filteredPoints]);

  const activePoint =
    hoverIdx !== null && rxLayout.pts[hoverIdx]
      ? rxLayout.pts[hoverIdx]
      : rxLayout.pts[rxLayout.pts.length - 1] || null;
  const activeRxHealth = classifyRxHealth(activePoint?.rx);
  const activeTxHealth = classifyTxHealth(activePoint?.tx);

  return (
    <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-sm space-y-4">
      <div className="flex flex-wrap justify-between items-center gap-2 border-b border-slate-200 pb-3">
        <div className="flex items-center space-x-2">
          <Signal className="w-4 h-4 text-emerald-700" />
          <h3 className="text-xs font-semibold text-slate-900">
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
          <span className="text-xs text-slate-500">
            Updated:{' '}
            <span className="font-mono tabular-nums text-slate-800">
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
            <span className="font-semibold">Signal Interpretation: </span>
            <span>{rxHealth.summary}</span>
            {txPowerDbm != null && (
              <span className="text-slate-600"> ({txHealth.summary})</span>
            )}
          </div>
        </div>
        <span className={`px-2 py-0.5 rounded-md border font-mono text-[11px] font-semibold shrink-0 ${rxHealth.badgeClass}`}>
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
              ? 'text-emerald-700'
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
          accentClass="text-brand-600"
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
          accentClass="text-amber-700"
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
          accentClass="text-violet-800"
        />
      </div>

      {/* Line-by-Line Change Log + Full-Width Signal Graphs */}
      <div className="pt-1 space-y-3">
        <div className="flex flex-wrap justify-between items-center gap-2">
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="font-semibold text-slate-900 flex items-center space-x-1.5">
              <Activity className="w-3.5 h-3.5 text-brand-600" />
              <span>Optical Power Readings Log</span>
            </span>
            <span className="text-[11px] font-medium px-2 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200">
              {changeRows.length} change events / {allRows.length} polls
            </span>
            {usingFallbackHistory && (
              <span className="text-[11px] font-medium px-2 py-0.5 rounded bg-slate-100 text-slate-600 border border-slate-200">
                No samples in last {historyFilter}; showing latest {allRows.length}
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Simple Mode Selector: Line-by-Line Changes vs All Readings vs Graphs */}
            <div className="flex bg-slate-100 p-0.5 rounded-lg border border-slate-200">
              <button
                type="button"
                onClick={() => setViewMode('changes')}
                className={`px-2.5 py-1 rounded-md text-xs font-semibold flex items-center space-x-1 transition ${
                  viewMode === 'changes' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500 hover:text-slate-900'
                }`}
              >
                <ListOrdered className="w-3 h-3" />
                <span>Changes Only</span>
              </button>
              <button
                type="button"
                onClick={() => setViewMode('all')}
                className={`px-2.5 py-1 rounded-md text-xs font-semibold transition ${
                  viewMode === 'all' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500 hover:text-slate-900'
                }`}
              >
                All ({allRows.length})
              </button>
              <button
                type="button"
                onClick={() => setViewMode('graphs')}
                className={`px-2.5 py-1 rounded-md text-xs font-semibold flex items-center space-x-1 transition ${
                  viewMode === 'graphs' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500 hover:text-slate-900'
                }`}
              >
                <LineChart className="w-3 h-3" />
                <span>Graphs</span>
              </button>
            </div>

            <div className="flex space-x-1">
              {(['1h', '6h', '24h', '7d', '30d'] as const).map((tf) => (
                <button
                  key={tf}
                  type="button"
                  onClick={() => onChangeFilter(tf)}
                  className={`px-2.5 py-1 rounded-md text-xs font-mono transition ${
                    historyFilter === tf
                      ? 'bg-slate-900 text-white font-semibold'
                      : 'bg-slate-100 text-slate-500 hover:text-slate-900'
                  }`}
                >
                  {tf}
                </button>
              ))}
            </div>
          </div>
        </div>

        {allRows.length === 0 ? (
          <div className="p-6 bg-slate-50 rounded-xl border border-dashed border-slate-300 text-center text-xs text-slate-400">
            No historical optical samples stored yet. Samples automatically accumulate on Periodic Inform / Live Poll.
          </div>
        ) : viewMode !== 'graphs' ? (
          <div className="bg-slate-50 rounded-xl border border-slate-200 overflow-hidden">
            <div className="px-4 py-2 bg-white border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
              <span>
                {viewMode === 'changes'
                  ? 'Showing line-by-line log only when RX, TX, Voltage, or Bias goes UP or DOWN (newest first).'
                  : 'Showing every recorded optical reading line-by-line (newest first).'}
              </span>
              <span className="font-mono text-[11px] text-slate-500">
                RX Best: -8..-24.5 dBm • TX Best: +0.5..+5.0 dBm
              </span>
            </div>

            <div className="max-h-72 overflow-y-auto overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead className="sticky top-0 bg-slate-100 text-[11px] text-slate-600 border-b border-slate-200">
                  <tr>
                    <th className="py-2 px-3 font-semibold">Date &amp; Time</th>
                    <th className="py-2 px-3 font-semibold">RX Power (Receive)</th>
                    <th className="py-2 px-3 font-semibold">TX Power (Upload)</th>
                    <th className="py-2 px-3 font-semibold">Volt / Bias / Temp</th>
                    <th className="py-2 px-3 font-semibold">Up / Down Change</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 bg-white">
                  {(viewMode === 'changes' ? changeRows : allRows).map((row) => {
                    const rowRx = classifyRxHealth(row.rx);
                    const rowTx = classifyTxHealth(row.tx);
                    const rxDeltaSignificant = row.rxDelta !== null && Math.abs(row.rxDelta) >= 0.05;
                    const txDeltaSignificant = row.txDelta !== null && Math.abs(row.txDelta) >= 0.05;

                    return (
                      <tr
                        key={row.id}
                        className={
                          row.isLatest
                            ? 'bg-emerald-50/40'
                            : row.hasChange
                            ? 'bg-amber-50/20 hover:bg-slate-50'
                            : 'hover:bg-slate-50'
                        }
                      >
                        <td className="py-2.5 px-3 font-mono whitespace-nowrap">
                          <div className="font-semibold text-slate-900 text-xs">{row.timeStr}</div>
                          <div className="text-[11px] text-slate-500 flex items-center gap-1.5">
                            <span>{row.dateStr}</span>
                            {row.isLatest && (
                              <span className="px-1 py-0 rounded bg-slate-900 text-white text-[11px] font-semibold">
                                LATEST
                              </span>
                            )}
                          </div>
                        </td>

                        <td className="py-2.5 px-3 whitespace-nowrap">
                          <div className="flex items-center gap-1.5 font-mono tabular-nums">
                            <span className="font-semibold text-slate-900 text-xs">{row.rx} dBm</span>
                            <span className={`text-[11px] px-1.5 py-0.5 rounded border font-semibold ${rowRx.badgeClass}`}>
                              {rowRx.badgeText}
                            </span>
                            {rxDeltaSignificant && row.rxDelta !== null && (
                              <span
                                className={`inline-flex items-center text-[11px] font-semibold px-1 py-0.5 rounded ${
                                  row.rxDelta > 0
                                    ? 'bg-emerald-100 text-emerald-800'
                                    : 'bg-rose-100 text-rose-800'
                                }`}
                              >
                                {row.rxDelta > 0 ? (
                                  <ArrowUpRight className="w-3 h-3 mr-0.5" />
                                ) : (
                                  <ArrowDownRight className="w-3 h-3 mr-0.5" />
                                )}
                                {row.rxDelta > 0 ? `+${row.rxDelta}` : row.rxDelta}
                              </span>
                            )}
                          </div>
                        </td>

                        <td className="py-2.5 px-3 whitespace-nowrap">
                          {row.tx !== null ? (
                            <div className="flex items-center gap-1.5 font-mono tabular-nums">
                              <span className="font-semibold text-brand-700 text-xs">
                                {row.tx > 0 ? `+${row.tx}` : row.tx} dBm
                              </span>
                              <span className={`text-[11px] px-1.5 py-0.5 rounded border font-semibold ${rowTx.badgeClass}`}>
                                {rowTx.badgeText}
                              </span>
                              {txDeltaSignificant && row.txDelta !== null && (
                                <span
                                  className={`inline-flex items-center text-[11px] font-semibold px-1 py-0.5 rounded ${
                                    row.txDelta > 0
                                      ? 'bg-brand-100 text-brand-800'
                                      : 'bg-amber-100 text-amber-800'
                                  }`}
                                >
                                  {row.txDelta > 0 ? `+${row.txDelta}` : row.txDelta}
                                </span>
                              )}
                            </div>
                          ) : (
                            <span className="text-slate-400">—</span>
                          )}
                        </td>

                        <td className="py-2.5 px-3 font-mono text-xs text-slate-700 whitespace-nowrap">
                          <div className="flex flex-wrap items-center gap-2">
                            <span>Volt: {row.volt !== null ? `${row.volt}V` : '—'}</span>
                            <span className="text-slate-300">|</span>
                            <span>Bias: {row.bias !== null ? `${row.bias}mA` : '—'}</span>
                            <span className="text-slate-300">|</span>
                            <span>Temp: {row.temp !== null ? `${row.temp}°C` : '—'}</span>
                          </div>
                        </td>

                        <td className="py-2.5 px-3 text-xs">
                          {row.hasChange ? (
                            <span className="font-semibold text-slate-900">{row.changeNote}</span>
                          ) : (
                            <span className="text-slate-500 inline-flex items-center gap-1">
                              <Minus className="w-3 h-3 text-slate-400" />
                              {row.changeNote}
                            </span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        ) : (
          <div className="p-4 bg-slate-50 rounded-xl border border-slate-200 space-y-4">
            {/* CHART 1: Full-Width RX Receive Optical Power with Optimal / Warning / Critical Bands */}
            <div>
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs mb-2">
                <span className="font-semibold text-slate-900">1. RX Receive Level (dBm) — Fiber Light from OLT</span>
                <span className="font-mono text-slate-500">Optimal: -8 to -24.5 dBm • Warn: -24.5 to -27 • Crit: &lt;-27 dBm</span>
              </div>

              <div className="flex items-stretch">
                {/* Crisp Non-Stretched Y-Axis Labels */}
                <div className="w-16 shrink-0 relative h-44 select-none mr-1">
                  {[-8, -14, -20, -24.5, -27, -31].map((tick) => {
                    const topPct = rxLayout.mapYPct(tick);
                    const isCritLimit = tick === -27;
                    const isWarnLimit = tick === -24.5;
                    return (
                      <span
                        key={tick}
                        style={{ top: `${topPct}%` }}
                        className={`absolute right-1 -translate-y-1/2 text-[11px] font-mono tabular-nums whitespace-nowrap ${
                          isCritLimit ? 'text-rose-700 font-semibold' : isWarnLimit ? 'text-amber-700 font-semibold' : 'text-slate-600'
                        }`}
                      >
                        {tick} dBm
                      </span>
                    );
                  })}
                </div>

                {/* Full-Width Responsive RX Plot Area */}
                <div className="flex-1 min-w-0">
                  <div className="relative h-44 w-full rounded-lg overflow-hidden border border-slate-200/80 bg-white">
                    <svg
                      viewBox="0 0 1000 100"
                      preserveAspectRatio="none"
                      className="absolute inset-0 w-full h-full pointer-events-none"
                    >
                      <rect
                        x="0"
                        y={rxLayout.yTopPct}
                        width="1000"
                        height={Math.max(0, rxLayout.yWarnStartPct - rxLayout.yTopPct)}
                        fill="#10B981"
                        fillOpacity="0.10"
                      />
                      <rect
                        x="0"
                        y={rxLayout.yWarnStartPct}
                        width="1000"
                        height={Math.max(0, rxLayout.yCritStartPct - rxLayout.yWarnStartPct)}
                        fill="#F59E0B"
                        fillOpacity="0.16"
                      />
                      <rect
                        x="0"
                        y={rxLayout.yCritStartPct}
                        width="1000"
                        height={Math.max(0, rxLayout.yBotPct - rxLayout.yCritStartPct)}
                        fill="#F43F5E"
                        fillOpacity="0.14"
                      />

                      {[-8, -14, -20, -24.5, -27, -31].map((tick) => {
                        const y = rxLayout.mapYPct(tick);
                        const isCritLimit = tick === -27;
                        const isWarnLimit = tick === -24.5;
                        return (
                          <line
                            key={tick}
                            x1="0"
                            y1={y}
                            x2="1000"
                            y2={y}
                            vectorEffect="non-scaling-stroke"
                            stroke={isCritLimit ? '#E11D48' : isWarnLimit ? '#D97706' : '#E2E8F0'}
                            strokeDasharray={isCritLimit || isWarnLimit ? '5 4' : '3 3'}
                            strokeWidth={isCritLimit || isWarnLimit ? '1.3' : '1'}
                          />
                        );
                      })}

                      {hoverIdx !== null && rxLayout.pts[hoverIdx] && (
                        <line
                          x1={rxLayout.pts[hoverIdx].xPct * 10}
                          y1="0"
                          x2={rxLayout.pts[hoverIdx].xPct * 10}
                          y2="100"
                          vectorEffect="non-scaling-stroke"
                          stroke="#0F172A"
                          strokeOpacity="0.3"
                          strokeDasharray="3 3"
                          strokeWidth="1.2"
                        />
                      )}

                      {rxLayout.pts.length > 1 && (
                        <polyline
                          fill="none"
                          stroke="#059669"
                          strokeWidth="2.4"
                          strokeLinejoin="round"
                          vectorEffect="non-scaling-stroke"
                          points={rxLayout.rxLine}
                        />
                      )}
                    </svg>

                    {/* Zone Labels */}
                    <span
                      style={{ top: '6%' }}
                      className="absolute right-2 px-1.5 py-0.5 rounded bg-emerald-50/90 text-emerald-700 text-[11px] font-semibold pointer-events-none"
                    >
                      OPTIMAL (-8 to -24.5)
                    </span>
                    <span
                      style={{ top: `${(rxLayout.yWarnStartPct + rxLayout.yCritStartPct) / 2}%` }}
                      className="absolute right-2 -translate-y-1/2 px-1.5 rounded bg-amber-50/90 text-amber-800 text-[11px] font-semibold pointer-events-none"
                    >
                      LOW / WARN (-24.5 to -27)
                    </span>
                    <span
                      style={{ bottom: '4%' }}
                      className="absolute right-2 px-1.5 py-0.5 rounded bg-rose-50/90 text-rose-700 text-[11px] font-semibold pointer-events-none"
                    >
                      CRITICAL (&lt; -27 dBm)
                    </span>

                    {/* Crisp Circular Data Markers + Wide Hover Targets */}
                    {rxLayout.pts.map((p, i) => {
                      const ptColor = p.rx >= -24.5 ? 'bg-emerald-700' : p.rx >= -27 ? 'bg-amber-600' : 'bg-[#E11D48]';
                      const isHovered = hoverIdx === i;
                      const halfSlice = rxLayout.pts.length > 1 ? 96 / (rxLayout.pts.length - 1) / 2 : 50;
                      return (
                        <React.Fragment key={i}>
                          <div
                            onMouseEnter={() => setHoverIdx(i)}
                            onMouseLeave={() => setHoverIdx(null)}
                            style={{
                              left: `${Math.max(0, p.xPct - halfSlice)}%`,
                              width: `${Math.min(100, halfSlice * 2)}%`,
                            }}
                            className="absolute inset-y-0 z-10 cursor-pointer"
                          />
                          <div
                            style={{ left: `${p.xPct}%`, top: `${p.rxYPct}%` }}
                            className={`absolute -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white shadow-sm pointer-events-none transition-transform ${ptColor} ${
                              isHovered ? 'w-3.5 h-3.5 scale-110 ring-2 ring-emerald-300' : 'w-2.5 h-2.5'
                            }`}
                          />
                        </React.Fragment>
                      );
                    })}
                  </div>

                  {/* X-Axis Timestamps */}
                  <div className="relative h-5 mt-1 select-none">
                    {rxLayout.pts.map((p, i) => {
                      const show =
                        i === 0 ||
                        i === rxLayout.pts.length - 1 ||
                        i % Math.max(1, Math.floor(rxLayout.pts.length / 5)) === 0;
                      if (!show) return null;
                      const alignClass =
                        i === 0 ? 'translate-x-0' : i === rxLayout.pts.length - 1 ? '-translate-x-full' : '-translate-x-1/2';
                      return (
                        <span
                          key={i}
                          style={{ left: `${p.xPct}%` }}
                          className={`absolute top-0 ${alignClass} text-[11px] font-mono text-slate-500 whitespace-nowrap`}
                        >
                          {p.time}
                        </span>
                      );
                    })}
                  </div>
                </div>
              </div>
            </div>

            {/* CHART 2: Full-Width TX Laser Power Track */}
            <div className="pt-3 border-t border-slate-200">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs mb-2">
                <span className="font-semibold text-slate-900">2. TX Transmit Laser (dBm) — ONT Upload to OLT</span>
                <span className="font-mono text-slate-500">Normal Spec: +0.5 to +5.0 dBm</span>
              </div>

              <div className="flex items-stretch">
                {/* Crisp Non-Stretched TX Y-Axis Labels */}
                <div className="w-16 shrink-0 relative h-28 select-none mr-1">
                  {[6, 4, 2, 0.5, -1.5].map((tick) => {
                    const topPct = txLayout.mapYPct(tick);
                    return (
                      <span
                        key={tick}
                        style={{ top: `${topPct}%` }}
                        className="absolute right-1 -translate-y-1/2 text-[11px] font-mono tabular-nums text-brand-700 whitespace-nowrap"
                      >
                        {tick > 0 ? `+${tick}` : tick} dBm
                      </span>
                    );
                  })}
                </div>

                {/* Full-Width Responsive TX Plot Area */}
                <div className="flex-1 min-w-0">
                  <div className="relative h-28 w-full rounded-lg overflow-hidden border border-slate-200/80 bg-white">
                    <svg
                      viewBox="0 0 1000 100"
                      preserveAspectRatio="none"
                      className="absolute inset-0 w-full h-full pointer-events-none"
                    >
                      <rect
                        x="0"
                        y={txLayout.yOptTopPct}
                        width="1000"
                        height={Math.max(0, txLayout.yOptBotPct - txLayout.yOptTopPct)}
                        fill="#2563EB"
                        fillOpacity="0.10"
                      />

                      {[6, 4, 2, 0.5, -1.5].map((tick) => {
                        const y = txLayout.mapYPct(tick);
                        return (
                          <line
                            key={tick}
                            x1="0"
                            y1={y}
                            x2="1000"
                            y2={y}
                            vectorEffect="non-scaling-stroke"
                            stroke={tick === 0.5 ? '#93C5FD' : '#E2E8F0'}
                            strokeDasharray="3 3"
                            strokeWidth="1"
                          />
                        );
                      })}

                      <line
                        x1="0"
                        y1={txLayout.yOptTopPct}
                        x2="1000"
                        y2={txLayout.yOptTopPct}
                        vectorEffect="non-scaling-stroke"
                        stroke="#93C5FD"
                        strokeDasharray="4 3"
                        strokeWidth="1"
                      />

                      {hoverIdx !== null && txLayout.pts[hoverIdx] && (
                        <line
                          x1={txLayout.pts[hoverIdx].xPct * 10}
                          y1="0"
                          x2={txLayout.pts[hoverIdx].xPct * 10}
                          y2="100"
                          vectorEffect="non-scaling-stroke"
                          stroke="#0F172A"
                          strokeOpacity="0.3"
                          strokeDasharray="3 3"
                          strokeWidth="1.2"
                        />
                      )}

                      {txLayout.txLine && txLayout.txLine.includes(' ') && (
                        <polyline
                          fill="none"
                          stroke="#2563EB"
                          strokeWidth="2.2"
                          vectorEffect="non-scaling-stroke"
                          points={txLayout.txLine}
                        />
                      )}
                    </svg>

                    <span
                      style={{ top: `${txLayout.yOptTopPct + 4}%` }}
                      className="absolute right-2 px-1.5 py-0.5 rounded bg-brand-50/90 text-brand-700 text-[11px] font-semibold pointer-events-none"
                    >
                      NORMAL TX (+0.5 to +5.0 dBm)
                    </span>

                    {txLayout.pts.map((p, i) => {
                      if (p.txYPct === null) return null;
                      const isHovered = hoverIdx === i;
                      const halfSlice = txLayout.pts.length > 1 ? 96 / (txLayout.pts.length - 1) / 2 : 50;
                      return (
                        <React.Fragment key={i}>
                          <div
                            onMouseEnter={() => setHoverIdx(i)}
                            onMouseLeave={() => setHoverIdx(null)}
                            style={{
                              left: `${Math.max(0, p.xPct - halfSlice)}%`,
                              width: `${Math.min(100, halfSlice * 2)}%`,
                            }}
                            className="absolute inset-y-0 z-10 cursor-pointer"
                          />
                          <div
                            style={{ left: `${p.xPct}%`, top: `${p.txYPct}%` }}
                            className={`absolute -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white bg-brand-600 shadow-sm pointer-events-none transition-transform ${
                              isHovered ? 'w-3.5 h-3.5 scale-110 ring-2 ring-brand-300' : 'w-2.5 h-2.5'
                            }`}
                          />
                        </React.Fragment>
                      );
                    })}
                  </div>
                </div>
              </div>
            </div>

            {/* Active Sample Readout w/ Status Pills */}
            {activePoint && (
              <div className="pt-2.5 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2 text-xs font-mono tabular-nums text-slate-700">
                <span>
                  Sample: <strong>{activePoint.time}</strong>
                </span>
                <div className="flex flex-wrap items-center gap-3">
                  <span className="inline-flex items-center space-x-1.5">
                    <strong className={activeRxHealth.level === 'OPTIMAL' ? 'text-emerald-700' : activeRxHealth.level === 'CRITICAL' ? 'text-rose-700' : 'text-amber-700'}>
                      RX: {activePoint.rx} dBm
                    </strong>
                    <span className={`text-[11px] px-1.5 py-0.5 rounded border font-semibold ${activeRxHealth.badgeClass}`}>
                      {activeRxHealth.badgeText}
                    </span>
                  </span>

                  <span className="inline-flex items-center space-x-1.5">
                    <strong className="text-brand-700">
                      TX: {activePoint.tx != null ? `${activePoint.tx > 0 ? `+${activePoint.tx}` : activePoint.tx} dBm` : '—'}
                    </strong>
                    {activePoint.tx != null && (
                      <span className={`text-[11px] px-1.5 py-0.5 rounded border font-semibold ${activeTxHealth.badgeClass}`}>
                        {activeTxHealth.badgeText}
                      </span>
                    )}
                  </span>

                  <span>Temp: {activePoint.temp != null ? `${activePoint.temp} °C` : '—'}</span>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
