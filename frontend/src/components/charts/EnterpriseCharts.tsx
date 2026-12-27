import React, { useMemo, useState } from 'react';
import { Globe, Home, Server, ArrowRight, Activity } from 'lucide-react';

export interface TelemetrySeriesPoint {
  label: string;
  informs: number;
  rpcs: number;
  faults?: number;
  avgLatencyMs: number;
}

export interface PerformanceLineChartProps {
  data: TelemetrySeriesPoint[];
  timeframe: '1H' | '24H' | '7D' | '30D';
  onTimeframeChange?: (tf: '1H' | '24H' | '7D' | '30D') => void;
  title?: string;
}

export const PerformanceLineChart: React.FC<PerformanceLineChartProps> = ({
  data,
  timeframe,
  onTimeframeChange,
  title = 'Network Performance',
}) => {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  const [visibleSeries, setVisibleSeries] = useState({
    informs: true,
    rpcs: true,
    latency: true,
  });

  const displayData = useMemo(() => {
    const safe = Array.isArray(data) ? data : [];
    if (timeframe === '1H' && safe.length > 2) return safe.slice(-2);
    return safe;
  }, [data, timeframe]);

  const hasSignal = displayData.some(
    (d) => d.informs > 0 || d.rpcs > 0 || d.avgLatencyMs > 0
  );

  const width = 680;
  const height = 210;
  const pad = { top: 18, right: 42, bottom: 28, left: 36 };
  const plotW = width - pad.left - pad.right;
  const plotH = height - pad.top - pad.bottom;

  const maxCount = useMemo(() => {
    let maxVal = 10;
    for (const d of displayData) {
      if (d.informs > maxVal) maxVal = d.informs;
      if (d.rpcs > maxVal) maxVal = d.rpcs;
    }
    return Math.ceil(maxVal * 1.15);
  }, [displayData]);

  const maxLat = useMemo(() => {
    let maxVal = 50;
    for (const d of displayData) {
      if (d.avgLatencyMs > maxVal) maxVal = d.avgLatencyMs;
    }
    return Math.ceil(maxVal * 1.15);
  }, [displayData]);

  const getX = (idx: number) => {
    if (displayData.length <= 1) return pad.left + plotW / 2;
    return pad.left + (idx / (displayData.length - 1)) * plotW;
  };
  const getYCount = (val: number) => pad.top + plotH - (val / maxCount) * plotH;
  const getYLat = (val: number) => pad.top + plotH - (val / maxLat) * plotH;

  const buildPath = (getter: (d: TelemetrySeriesPoint) => number, yFn: (v: number) => number) => {
    if (displayData.length === 0) return '';
    return displayData
      .map((d, idx) => `${idx === 0 ? 'M' : 'L'} ${getX(idx).toFixed(1)} ${yFn(getter(d)).toFixed(1)}`)
      .join(' ');
  };

  const labelStep = Math.max(1, Math.floor(displayData.length / 6));
  const hovered = hoverIdx !== null && displayData[hoverIdx] ? displayData[hoverIdx] : null;

  return (
    <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-[0_1px_3px_rgba(15,23,42,0.05)] flex flex-col justify-between h-full">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-2">
        <div className="flex items-center space-x-2">
          <div className="w-7 h-7 rounded-lg bg-brand-50 border border-brand-200 flex items-center justify-center text-brand-600">
            <Activity className="w-4 h-4" />
          </div>
          <div>
            <h3 className="text-sm font-semibold text-slate-900">
              {title}{' '}
              <span className="text-xs font-normal text-slate-500">
                ({timeframe === '1H' ? 'Last Hour' : timeframe === '24H' ? 'Last 24 Hours' : `Window: ${timeframe}`})
              </span>
            </h3>
          </div>
        </div>

        <div className="flex items-center bg-slate-50 border border-slate-200 rounded-lg p-0.5 self-start sm:self-auto">
          {(['1H', '24H', '7D', '30D'] as const).map((tf) => (
            <button
              key={tf}
              type="button"
              onClick={() => onTimeframeChange?.(tf)}
              className={`px-2.5 py-1 text-xs font-semibold rounded-md transition ${
                timeframe === tf
                  ? 'bg-brand-600 text-white shadow-2xs'
                  : 'text-slate-500 hover:text-slate-900'
              }`}
            >
              {tf}
            </button>
          ))}
        </div>
      </div>

      {/* Interactive Legend */}
      <div className="flex flex-wrap items-center justify-center gap-4 py-1 text-xs">
        <button
          type="button"
          onClick={() => setVisibleSeries((s) => ({ ...s, informs: !s.informs }))}
          className={`inline-flex items-center space-x-1.5 transition ${
            visibleSeries.informs ? 'text-slate-700 font-medium' : 'text-slate-400 line-through'
          }`}
        >
          <span className="w-2.5 h-2.5 rounded-full bg-brand-600" />
          <span>Informs</span>
        </button>
        <button
          type="button"
          onClick={() => setVisibleSeries((s) => ({ ...s, rpcs: !s.rpcs }))}
          className={`inline-flex items-center space-x-1.5 transition ${
            visibleSeries.rpcs ? 'text-slate-700 font-medium' : 'text-slate-400 line-through'
          }`}
        >
          <span className="w-2.5 h-2.5 rounded-full bg-emerald-600" />
          <span>CWMP RPCs</span>
        </button>
        <button
          type="button"
          onClick={() => setVisibleSeries((s) => ({ ...s, latency: !s.latency }))}
          className={`inline-flex items-center space-x-1.5 transition ${
            visibleSeries.latency ? 'text-slate-700 font-medium' : 'text-slate-400 line-through'
          }`}
        >
          <span className="w-2.5 h-2.5 rounded-full bg-violet-500" />
          <span>Avg Latency (ms)</span>
        </button>
      </div>

      {!hasSignal ? (
        <div className="h-[200px] flex flex-col items-center justify-center border border-dashed border-slate-200 rounded-lg bg-slate-50/60 text-center px-4 mt-1">
          <Activity className="w-6 h-6 text-slate-400 mb-1.5" />
          <p className="text-xs font-medium text-slate-700">No CWMP telemetry recorded yet</p>
          <p className="text-xs text-slate-500 mt-0.5">
            Real Inform, RPC execution, and session latency series will render automatically as CPEs check in.
          </p>
        </div>
      ) : (
        <div className="relative w-full mt-1">
          <svg
            viewBox={`0 0 ${width} ${height}`}
            className="w-full h-auto overflow-visible"
            onMouseLeave={() => setHoverIdx(null)}
          >
            {[0, 0.25, 0.5, 0.75, 1].map((ratio, i) => {
              const y = pad.top + plotH * (1 - ratio);
              const countVal = Math.round(maxCount * ratio);
              const latVal = Math.round(maxLat * ratio);
              return (
                <g key={i}>
                  <line
                    x1={pad.left}
                    y1={y}
                    x2={width - pad.right}
                    y2={y}
                    stroke="#EEF2F7"
                    strokeDasharray="3 3"
                    strokeWidth="1"
                  />
                  <text
                    x={pad.left - 8}
                    y={y + 3}
                    textAnchor="end"
                    className="fill-slate-400 text-[11px] tabular-nums"
                  >
                    {countVal}
                  </text>
                  <text
                    x={width - pad.right + 8}
                    y={y + 3}
                    textAnchor="start"
                    className="fill-slate-400 text-[11px] tabular-nums"
                  >
                    {latVal}
                  </text>
                </g>
              );
            })}

            {displayData.map((d, idx) => {
              if (idx % labelStep !== 0 && idx !== displayData.length - 1) return null;
              return (
                <text
                  key={d.label + idx}
                  x={getX(idx)}
                  y={height - 6}
                  textAnchor="middle"
                  className="fill-slate-500 text-[11px] tabular-nums"
                >
                  {d.label}
                </text>
              );
            })}

            {visibleSeries.informs && (
              <>
                <path
                  d={buildPath((d) => d.informs, getYCount)}
                  fill="none"
                  stroke="#2563EB"
                  strokeWidth="2.2"
                  strokeLinejoin="round"
                />
                {displayData.map((d, idx) => (
                  <circle
                    key={`inf-${idx}`}
                    cx={getX(idx)}
                    cy={getYCount(d.informs)}
                    r={hoverIdx === idx ? 4.5 : 2.5}
                    fill="#2563EB"
                    stroke="#FFFFFF"
                    strokeWidth="1"
                  />
                ))}
              </>
            )}

            {visibleSeries.rpcs && (
              <>
                <path
                  d={buildPath((d) => d.rpcs, getYCount)}
                  fill="none"
                  stroke="#10B981"
                  strokeWidth="2.2"
                  strokeLinejoin="round"
                />
                {displayData.map((d, idx) => (
                  <circle
                    key={`rpc-${idx}`}
                    cx={getX(idx)}
                    cy={getYCount(d.rpcs)}
                    r={hoverIdx === idx ? 4.5 : 2.5}
                    fill="#10B981"
                    stroke="#FFFFFF"
                    strokeWidth="1"
                  />
                ))}
              </>
            )}

            {visibleSeries.latency && (
              <>
                <path
                  d={buildPath((d) => d.avgLatencyMs, getYLat)}
                  fill="none"
                  stroke="#8B5CF6"
                  strokeWidth="2"
                  strokeLinejoin="round"
                />
                {displayData.map((d, idx) => (
                  <circle
                    key={`lat-${idx}`}
                    cx={getX(idx)}
                    cy={getYLat(d.avgLatencyMs)}
                    r={hoverIdx === idx ? 4 : 2.2}
                    fill="#8B5CF6"
                    stroke="#FFFFFF"
                    strokeWidth="1"
                  />
                ))}
              </>
            )}

            {hoverIdx !== null && (
              <line
                x1={getX(hoverIdx)}
                y1={pad.top}
                x2={getX(hoverIdx)}
                y2={pad.top + plotH}
                stroke="#CBD5E1"
                strokeDasharray="3 3"
              />
            )}

            {displayData.map((_, idx) => {
              const colW = displayData.length > 1 ? plotW / displayData.length : plotW;
              return (
                <rect
                  key={`hit-${idx}`}
                  x={getX(idx) - colW / 2}
                  y={pad.top}
                  width={Math.max(14, colW)}
                  height={plotH}
                  fill="transparent"
                  onMouseEnter={() => setHoverIdx(idx)}
                />
              );
            })}
          </svg>

          {hovered && (
            <div className="mt-1 px-3 py-1.5 bg-slate-900 text-white rounded-lg text-xs flex items-center justify-between shadow-sm">
              <span className="font-semibold font-mono">{hovered.label} UTC</span>
              <div className="flex items-center space-x-3 tabular-nums">
                <span className="text-brand-300">Informs: <strong>{hovered.informs}</strong></span>
                <span className="text-emerald-300">RPCs: <strong>{hovered.rpcs}</strong></span>
                <span className="text-violet-300">Latency: <strong>{hovered.avgLatencyMs} ms</strong></span>
                {hovered.faults ? <span className="text-rose-300">Faults: <strong>{hovered.faults}</strong></span> : null}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};

export interface DeviceHealthDonutProps {
  online: number;
  offline: number;
  provisioning: number;
  error: number;
  title?: string;
}

export const DeviceHealthDonutChart: React.FC<DeviceHealthDonutProps> = ({
  online,
  offline,
  provisioning,
  error,
  title = 'Device Health',
}) => {
  const total = online + offline + provisioning + error;
  const radius = 56;
  const circumference = 2 * Math.PI * radius;

  const segments = [
    { label: 'Online', value: online, color: '#10B981', dot: 'bg-emerald-600' },
    { label: 'Offline', value: offline, color: '#EF4444', dot: 'bg-rose-600' },
    { label: 'Provisioning', value: provisioning, color: '#F59E0B', dot: 'bg-amber-500' },
    { label: 'Error', value: error, color: '#8B5CF6', dot: 'bg-violet-500' },
  ];

  let cumulativeOffset = 0;

  return (
    <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-[0_1px_3px_rgba(15,23,42,0.05)] flex flex-col justify-between h-full">
      <div className="flex items-center space-x-2 pb-2">
        <span className="w-6 h-6 rounded-full bg-emerald-50 border border-emerald-200 flex items-center justify-center text-emerald-600 text-xs font-semibold">
          ♥
        </span>
        <h3 className="text-sm font-semibold text-slate-900">{title}</h3>
      </div>

      <div className="flex items-center justify-between gap-4 my-auto py-2">
        <div className="relative w-36 h-36 shrink-0 mx-auto sm:mx-0">
          <svg viewBox="0 0 148 148" className="w-full h-full -rotate-90">
            <circle
              cx="74"
              cy="74"
              r={radius}
              fill="none"
              stroke="#EEF2F7"
              strokeWidth="16"
            />
            {total > 0 &&
              segments.map((seg) => {
                if (seg.value <= 0) return null;
                const sliceLen = (seg.value / total) * circumference;
                const dashArray = `${Math.max(2, sliceLen - 1.5)} ${circumference}`;
                const dashOffset = -cumulativeOffset;
                cumulativeOffset += sliceLen;
                return (
                  <circle
                    key={seg.label}
                    cx="74"
                    cy="74"
                    r={radius}
                    fill="none"
                    stroke={seg.color}
                    strokeWidth="16"
                    strokeDasharray={dashArray}
                    strokeDashoffset={dashOffset}
                  />
                );
              })}
          </svg>
          <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
            <span className="text-2xl font-semibold text-slate-900 tabular-nums leading-none">
              {total.toLocaleString()}
            </span>
            <span className="text-xs text-slate-500 mt-1">Total</span>
          </div>
        </div>

        <div className="flex-1 space-y-2.5 min-w-0">
          {segments.map((seg) => {
            const pct = total > 0 ? ((seg.value / total) * 100).toFixed(1) : '0.0';
            return (
              <div key={seg.label} className="flex items-center justify-between text-xs">
                <div className="flex items-center space-x-2 min-w-0">
                  <span className={`w-2.5 h-2.5 rounded-full shrink-0 ${seg.dot}`} />
                  <span className="text-slate-700 font-medium truncate">{seg.label}</span>
                </div>
                <span className="font-semibold text-slate-900 tabular-nums shrink-0">
                  {seg.value}{' '}
                  <span className="text-slate-500 font-normal">({pct}%)</span>
                </span>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};

export interface OpticalPowerGaugeProps {
  avgRxDbm: number | null | undefined;
  goodCount: number;
  warningCount: number;
  criticalCount: number;
  onViewDetails?: () => void;
}

export const OpticalPowerGauge: React.FC<OpticalPowerGaugeProps> = ({
  avgRxDbm,
  goodCount,
  warningCount,
  criticalCount,
  onViewDetails,
}) => {
  const totalMeasured = goodCount + warningCount + criticalCount;
  const goodPct = totalMeasured > 0 ? Math.round((goodCount / totalMeasured) * 100) : 0;
  const warnPct = totalMeasured > 0 ? Math.round((warningCount / totalMeasured) * 100) : 0;
  const critPct = totalMeasured > 0 ? Math.round((criticalCount / totalMeasured) * 100) : 0;

  // Map optical range -32 dBm (0%) .. -8 dBm (100%)
  const clamped =
    typeof avgRxDbm === 'number' && !Number.isNaN(avgRxDbm)
      ? Math.max(-32, Math.min(-8, avgRxDbm))
      : null;
  const ratio = clamped !== null ? (clamped - -32) / (-8 - -32) : 0;

  const arcLen = Math.PI * 66;
  const strokeDash = clamped !== null ? `${(ratio * arcLen).toFixed(1)} ${arcLen}` : `0 ${arcLen}`;
  const arcColor =
    clamped === null
      ? '#CBD5E1'
      : clamped >= -24.5
      ? '#10B981'
      : clamped >= -27
      ? '#F59E0B'
      : '#EF4444';

  return (
    <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-[0_1px_3px_rgba(15,23,42,0.05)] flex flex-col justify-between h-full">
      <div className="flex items-center justify-between pb-2">
        <h3 className="text-sm font-semibold text-slate-900 flex items-center space-x-2">
          <span className="inline-flex items-end space-x-0.5 text-emerald-600">
            <span className="w-1 h-2 bg-emerald-600 rounded-xs" />
            <span className="w-1 h-3 bg-emerald-600 rounded-xs" />
            <span className="w-1 h-4 bg-emerald-600 rounded-xs" />
          </span>
          <span>Optical Power Monitoring</span>
        </h3>
        {onViewDetails && (
          <button
            type="button"
            onClick={onViewDetails}
            className="text-xs font-medium text-brand-600 hover:text-brand-700 flex items-center space-x-1"
          >
            <span>View Details</span>
            <ArrowRight className="w-3 h-3" />
          </button>
        )}
      </div>

      <div className="flex items-center justify-between gap-3 my-auto py-1">
        {/* Semi-Circle Arc Gauge */}
        <div className="relative w-40 h-28 shrink-0 flex items-center justify-center">
          <svg viewBox="0 0 164 100" className="w-full h-full">
            <path
              d="M 16 84 A 66 66 0 0 1 148 84"
              fill="none"
              stroke="#E2E8F0"
              strokeWidth="14"
              strokeLinecap="round"
            />
            <path
              d="M 16 84 A 66 66 0 0 1 148 84"
              fill="none"
              stroke={arcColor}
              strokeWidth="14"
              strokeLinecap="round"
              strokeDasharray={strokeDash}
            />
          </svg>
          <div className="absolute bottom-2 text-center">
            <p className="text-xl font-semibold text-slate-900 tabular-nums">
              {typeof avgRxDbm === 'number' ? `${avgRxDbm.toFixed(1)} dBm` : 'N/A'}
            </p>
            <p className="text-xs text-slate-500">Avg RX</p>
          </div>
        </div>

        {/* Tier Breakdown + Proportional Bars */}
        <div className="flex-1 space-y-2 min-w-0">
          <div className="flex items-center justify-between text-xs">
            <span className="flex items-center space-x-1.5 text-slate-700">
              <span className="w-2 h-2 rounded-full bg-emerald-600" />
              <span>Good Signal</span>
            </span>
            <span className="font-semibold text-slate-900 tabular-nums">
              {goodPct}% <span className="text-slate-500 font-normal">({goodCount})</span>
            </span>
          </div>
          <div className="flex items-center justify-between text-xs">
            <span className="flex items-center space-x-1.5 text-slate-700">
              <span className="w-2 h-2 rounded-full bg-amber-500" />
              <span>Low Signal</span>
            </span>
            <span className="font-semibold text-slate-900 tabular-nums">
              {warnPct}% <span className="text-slate-500 font-normal">({warningCount})</span>
            </span>
          </div>
          <div className="flex items-center justify-between text-xs">
            <span className="flex items-center space-x-1.5 text-slate-700">
              <span className="w-2 h-2 rounded-full bg-rose-600" />
              <span>Very Low / LOS</span>
            </span>
            <span className="font-semibold text-slate-900 tabular-nums">
              {critPct}% <span className="text-slate-500 font-normal">({criticalCount})</span>
            </span>
          </div>

          <div className="pt-1 flex items-end space-x-1.5 h-8">
            <div className="flex-1 bg-emerald-50 rounded-xs h-full flex items-end overflow-hidden">
              <div className="w-full bg-emerald-600 transition-all" style={{ height: `${goodPct}%` }} />
            </div>
            <div className="flex-1 bg-amber-50 rounded-xs h-full flex items-end overflow-hidden">
              <div className="w-full bg-amber-500 transition-all" style={{ height: `${warnPct}%` }} />
            </div>
            <div className="flex-1 bg-rose-50 rounded-xs h-full flex items-end overflow-hidden">
              <div className="w-full bg-rose-600 transition-all" style={{ height: `${critPct}%` }} />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export interface OltNodeSummary {
  _id: string;
  name: string;
  ipAddress?: string;
  vendor?: string;
  model?: string;
  status?: string;
  ponPorts?: number;
}

export interface NetworkTopologyChainProps {
  tenantName?: string;
  olts: OltNodeSummary[];
  totalOnts: number;
  onlineOnts: number;
  onOpenNetwork?: () => void;
}

export const NetworkTopologyChain: React.FC<NetworkTopologyChainProps> = ({
  tenantName = 'ACS Core',
  olts,
  totalOnts,
  onlineOnts,
  onOpenNetwork,
}) => {
  const primaryOlt = olts && olts.length > 0 ? olts[0] : null;
  const extraOlts = olts && olts.length > 1 ? olts.length - 1 : 0;

  return (
    <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-[0_1px_3px_rgba(15,23,42,0.05)] flex flex-col justify-between h-full">
      <div className="flex items-center justify-between pb-2">
        <h3 className="text-sm font-semibold text-slate-900 flex items-center space-x-2">
          <span className="w-2.5 h-2.5 rounded-full bg-emerald-600" />
          <span>Network Topology</span>
        </h3>
        {onOpenNetwork && (
          <button
            type="button"
            onClick={onOpenNetwork}
            className="text-xs font-medium text-brand-600 hover:text-brand-700"
          >
            OLT Map &rarr;
          </button>
        )}
      </div>

      <div className="flex items-center justify-around gap-2 my-auto py-4">
        {/* Upstream / Core */}
        <div className="flex flex-col items-center text-center max-w-[92px]">
          <div className="w-12 h-12 rounded-full bg-brand-50 border border-brand-300 flex items-center justify-center text-brand-600">
            <Globe className="w-6 h-6" />
          </div>
          <p className="text-xs font-semibold text-slate-900 mt-2 truncate w-full">{tenantName}</p>
          <p className="text-[11px] text-slate-500">Core ACS</p>
        </div>

        <ArrowRight className="w-4 h-4 text-brand-600 shrink-0" />

        {/* OLT Node */}
        <div className="flex flex-col items-center text-center max-w-[110px]">
          <div className="w-16 h-10 rounded-lg bg-slate-900 border border-slate-700 flex items-center justify-between px-2 text-white shadow-2xs">
            <Server className="w-4 h-4 text-brand-400" />
            <div className="flex space-x-1">
              <span className={`w-1.5 h-1.5 rounded-full ${primaryOlt?.status === 'offline' ? 'bg-rose-400' : 'bg-emerald-400'}`} />
              <span className="w-1.5 h-1.5 rounded-full bg-amber-400" />
            </div>
          </div>
          <p className="text-xs font-semibold text-slate-900 mt-2 truncate w-full">
            {primaryOlt ? primaryOlt.name : 'No OLT Added'}
          </p>
          <p className="text-[11px] text-slate-500 font-mono truncate w-full">
            {primaryOlt?.ipAddress
              ? `(${primaryOlt.ipAddress})${extraOlts > 0 ? ` +${extraOlts}` : ''}`
              : 'Add in Network'}
          </p>
        </div>

        <ArrowRight className="w-4 h-4 text-brand-600 shrink-0" />

        {/* ONTs */}
        <div className="flex flex-col items-center text-center max-w-[92px]">
          <div className="w-12 h-12 rounded-xl bg-brand-50 border border-brand-300 flex items-center justify-center text-brand-600">
            <Home className="w-6 h-6" />
          </div>
          <p className="text-xs font-semibold text-slate-900 mt-2">
            ONTs ({totalOnts.toLocaleString()})
          </p>
          <p className="text-[11px] text-emerald-600 font-medium tabular-nums">
            {onlineOnts.toLocaleString()} online
          </p>
        </div>
      </div>
    </div>
  );
};
