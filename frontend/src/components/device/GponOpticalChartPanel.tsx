import React, { useMemo, useState } from 'react';
import { Signal, Activity } from 'lucide-react';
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

interface RangeTrackProps {
  label: string;
  value?: number | null;
  unit: string;
  min: number;
  max: number;
  optimalMin: number;
  optimalMax: number;
  specLabel: string;
  accentClass: string;
}

const RangeTrackCard: React.FC<RangeTrackProps> = ({
  label,
  value,
  unit,
  min,
  max,
  optimalMin,
  optimalMax,
  specLabel,
  accentClass,
}) => {
  const hasValue = value !== null && value !== undefined && Number.isFinite(Number(value));
  const numVal = hasValue ? Number(value) : 0;
  const pct = hasValue ? Math.max(2, Math.min(98, ((numVal - min) / (max - min)) * 100)) : 0;
  const optStartPct = Math.max(0, Math.min(100, ((optimalMin - min) / (max - min)) * 100));
  const optWidthPct = Math.max(8, Math.min(100 - optStartPct, ((optimalMax - optimalMin) / (max - min)) * 100));
  const isInSpec = hasValue && numVal >= optimalMin && numVal <= optimalMax;

  return (
    <div className="p-3.5 bg-[#F8FAFC] rounded-xl border border-[#E2E8F0] space-y-2">
      <div className="flex items-center justify-between">
        <span className="text-[11px] font-medium text-[#64748B]">{label}</span>
        {hasValue && (
          <span
            className={`text-[10px] font-mono font-bold px-1.5 py-0.5 rounded border ${
              isInSpec
                ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                : 'bg-amber-50 text-amber-700 border-amber-200'
            }`}
          >
            {isInSpec ? 'G.984 OK' : 'WARN'}
          </span>
        )}
      </div>

      {hasValue ? (
        <div className="flex items-baseline space-x-1 tabular-nums">
          <span className={`text-xl font-mono font-bold ${accentClass}`}>{numVal.toFixed(2).replace(/\.00$/, '')}</span>
          <span className="text-xs font-mono text-[#64748B]">{unit}</span>
        </div>
      ) : (
        <span className="text-xs text-[#94A3B8] italic block">Not available</span>
      )}

      {/* ITU-T G.984 Range Track */}
      <div className="space-y-1">
        <div className="relative h-2 bg-slate-200 rounded-full overflow-hidden">
          <div
            className="absolute top-0 bottom-0 bg-emerald-400/50 rounded-full"
            style={{ left: `${optStartPct}%`, width: `${optWidthPct}%` }}
          />
          {hasValue && (
            <div
              className={`absolute top-1/2 -translate-y-1/2 w-2.5 h-2.5 rounded-full border-2 border-white shadow ${
                isInSpec ? 'bg-emerald-600' : 'bg-rose-600'
              }`}
              style={{ left: `calc(${pct}% - 5px)` }}
            />
          )}
        </div>
        <div className="flex justify-between text-[9px] font-mono text-[#64748B] tabular-nums">
          <span>{min}{unit}</span>
          <span>{specLabel}</span>
          <span>{max}{unit}</span>
        </div>
      </div>
    </div>
  );
};

export const GponOpticalChartPanel: React.FC<GponOpticalChartPanelProps> = ({
  rxPowerDbm,
  txPowerDbm,
  biasCurrentMa,
  opticalVoltageV,
  deltaDbm,
  source,
  lastUpdated,
  history = [],
  historyFilter,
  onChangeFilter,
}) => {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  const chartPoints = useMemo(() => {
    const valid = (history || []).filter((p) => p && Number.isFinite(Number(p.valueDbm)));
    return valid.slice(-24);
  }, [history]);

  const svgLayout = useMemo(() => {
    const W = 680;
    const H = 176;
    const padL = 44;
    const padR = 44;
    const padT = 18;
    const padB = 26;
    const plotW = W - padL - padR;
    const plotH = H - padT - padB;

    const rxMin = -32;
    const rxMax = -8;
    const txMin = -2;
    const txMax = 8;

    const mapRxY = (val: number) => {
      const clamped = Math.max(rxMin, Math.min(rxMax, val));
      return padT + plotH - ((clamped - rxMin) / (rxMax - rxMin)) * plotH;
    };
    const mapTxY = (val: number) => {
      const clamped = Math.max(txMin, Math.min(txMax, val));
      return padT + plotH - ((clamped - txMin) / (txMax - txMin)) * plotH;
    };

    const pts = chartPoints.map((p, idx) => {
      const x = chartPoints.length === 1 ? padL + plotW / 2 : padL + (idx / (chartPoints.length - 1)) * plotW;
      const rx = Number(p.valueDbm);
      const tx = p.txPowerDbm != null && Number.isFinite(Number(p.txPowerDbm)) ? Number(p.txPowerDbm) : null;
      return {
        x,
        rxY: mapRxY(rx),
        txY: tx !== null ? mapTxY(tx) : null,
        rx,
        tx,
        temp: p.temperatureC ?? null,
        time: new Date(p.timestamp).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' }),
      };
    });

    const rxLine = pts.map((p) => `${p.x},${p.rxY}`).join(' ');
    const txLine = pts.filter((p) => p.txY !== null).map((p) => `${p.x},${p.txY}`).join(' ');
    const rxArea =
      pts.length > 1
        ? `${pts[0].x},${padT + plotH} ${rxLine} ${pts[pts.length - 1].x},${padT + plotH}`
        : '';

    const warnLineY = mapRxY(-27);

    return { W, H, padL, padR, padT, padB, plotW, plotH, pts, rxLine, txLine, rxArea, warnLineY };
  }, [chartPoints]);

  const activePoint = hoverIdx !== null && svgLayout.pts[hoverIdx] ? svgLayout.pts[hoverIdx] : svgLayout.pts[svgLayout.pts.length - 1] || null;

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

      {/* 4 ITU-T G.984 Calibrated Range Tracks */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <RangeTrackCard
          label="RX Optical Power"
          value={rxPowerDbm}
          unit="dBm"
          min={-34}
          max={-6}
          optimalMin={-27}
          optimalMax={-8}
          specLabel="-27..-8"
          accentClass="text-[#047857]"
        />
        <RangeTrackCard
          label="TX Optical Power"
          value={txPowerDbm}
          unit="dBm"
          min={-2}
          max={7}
          optimalMin={0.5}
          optimalMax={5.0}
          specLabel="+0.5..+5.0"
          accentClass="text-[#2563EB]"
        />
        <RangeTrackCard
          label="Laser Bias Current"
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

      {/* Dual-Axis Optical Telemetry Timeline Chart */}
      <div className="pt-1">
        <div className="flex flex-wrap justify-between items-center gap-2 mb-2.5">
          <div className="flex items-center space-x-3 text-xs">
            <span className="font-semibold text-[#0F172A] flex items-center space-x-1.5">
              <Activity className="w-3.5 h-3.5 text-[#2563EB]" />
              <span>Dual-Axis Optical Attenuation Timeline</span>
            </span>
            <span className="inline-flex items-center space-x-1 text-[11px] font-mono text-emerald-700">
              <span className="w-2.5 h-0.5 bg-emerald-600 inline-block" />
              <span>RX (dBm)</span>
            </span>
            <span className="inline-flex items-center space-x-1 text-[11px] font-mono text-blue-600">
              <span className="w-2.5 h-0.5 bg-blue-600 inline-block" />
              <span>TX (dBm)</span>
            </span>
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

        {svgLayout.pts.length > 0 ? (
          <div className="p-3 bg-[#F8FAFC] rounded-xl border border-[#E2E8F0]">
            <svg viewBox={`0 0 ${svgLayout.W} ${svgLayout.H}`} className="w-full h-44 overflow-visible select-none">
              <defs>
                <linearGradient id="rxAreaGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#10B981" stopOpacity="0.22" />
                  <stop offset="100%" stopColor="#10B981" stopOpacity="0.01" />
                </linearGradient>
              </defs>

              {/* Horizontal Grid + Left (RX) & Right (TX) Axis Labels */}
              {[-10, -16, -22, -28].map((rxTick, idx) => {
                const y = svgLayout.padT + ((rxTick - -8) / (-32 - -8)) * svgLayout.plotH;
                const txTick = [6, 3.5, 1, -1.5][idx];
                return (
                  <g key={rxTick}>
                    <line
                      x1={svgLayout.padL}
                      y1={y}
                      x2={svgLayout.W - svgLayout.padR}
                      y2={y}
                      stroke="#CBD5E1"
                      strokeDasharray="3 3"
                      strokeWidth="1"
                    />
                    <text x={svgLayout.padL - 6} y={y + 3} textAnchor="end" className="fill-emerald-700 text-[9px] font-mono">
                      {rxTick}
                    </text>
                    <text x={svgLayout.W - svgLayout.padR + 6} y={y + 3} textAnchor="start" className="fill-blue-600 text-[9px] font-mono">
                      {txTick > 0 ? `+${txTick}` : txTick}
                    </text>
                  </g>
                );
              })}

              {/* G.984 -27 dBm Warning Threshold Line */}
              <line
                x1={svgLayout.padL}
                y1={svgLayout.warnLineY}
                x2={svgLayout.W - svgLayout.padR}
                y2={svgLayout.warnLineY}
                stroke="#F59E0B"
                strokeDasharray="4 3"
                strokeWidth="1"
              />

              {/* RX Area & Polyline */}
              {svgLayout.rxArea && <polygon points={svgLayout.rxArea} fill="url(#rxAreaGrad)" />}
              {svgLayout.pts.length > 1 && (
                <polyline fill="none" stroke="#10B981" strokeWidth="2.2" strokeLinejoin="round" points={svgLayout.rxLine} />
              )}
              {/* TX Polyline */}
              {svgLayout.txLine && svgLayout.txLine.includes(' ') && (
                <polyline fill="none" stroke="#2563EB" strokeWidth="1.8" strokeDasharray="4 2" points={svgLayout.txLine} />
              )}

              {/* Interactive Data Points */}
              {svgLayout.pts.map((p, i) => (
                <g
                  key={i}
                  onMouseEnter={() => setHoverIdx(i)}
                  onMouseLeave={() => setHoverIdx(null)}
                  className="cursor-pointer"
                >
                  <circle cx={p.x} cy={p.rxY} r={hoverIdx === i ? 5 : 3.2} fill="#10B981" stroke="#FFFFFF" strokeWidth="1.5" />
                  {p.txY !== null && (
                    <circle cx={p.x} cy={p.txY} r={hoverIdx === i ? 4.5 : 2.8} fill="#2563EB" stroke="#FFFFFF" strokeWidth="1.2" />
                  )}
                  {(i === 0 || i === svgLayout.pts.length - 1 || i % Math.max(1, Math.floor(svgLayout.pts.length / 5)) === 0) && (
                    <text x={p.x} y={svgLayout.H - 6} textAnchor="middle" className="fill-slate-500 text-[9px] font-mono">
                      {p.time}
                    </text>
                  )}
                </g>
              ))}
            </svg>

            {activePoint && (
              <div className="mt-2 pt-2 border-t border-[#E2E8F0] flex flex-wrap items-center justify-between text-[11px] font-mono tabular-nums text-[#334155]">
                <span>Sample: <strong>{activePoint.time}</strong></span>
                <span className="text-emerald-700 font-bold">RX: {activePoint.rx} dBm</span>
                <span className="text-blue-600 font-bold">TX: {activePoint.tx != null ? `${activePoint.tx} dBm` : '—'}</span>
                <span>Temp: {activePoint.temp != null ? `${activePoint.temp} °C` : '—'}</span>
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
