import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  Activity,
  ArrowLeft,
  CheckCircle2,
  Clock,
  Cpu,
  ExternalLink,
  Gauge,
  Globe,
  History,
  RefreshCw,
  Router,
  Signal,
  Thermometer,
  User,
  Wifi,
  Zap,
  AlertTriangle,
} from 'lucide-react';
import { Shell } from '../../components/layout/Shell.js';
import { api } from '../../services/api.js';
import { formatDbm } from '../../utils/format.js';

type TabId = 'overview' | 'optical' | 'device' | 'network' | 'events';
type RangeId = '1h' | '6h' | '24h' | '7d' | '30d';

const valOrUnavailable = (v: any, suffix = '') => {
  if (v === null || v === undefined || v === '') return 'Unavailable';
  return `${v}${suffix}`;
};

const fmtDate = (d?: string | null) => {
  if (!d) return 'Unavailable';
  const dt = new Date(d);
  return isNaN(dt.getTime()) ? 'Unavailable' : dt.toLocaleString();
};

const fmtUptime = (sec?: number | null) => {
  if (!sec || sec <= 0) return 'Unavailable';
  const d = Math.floor(sec / 86400);
  const h = Math.floor((sec % 86400) / 3600);
  const m = Math.floor((sec % 3600) / 60);
  return `${d}d ${h}h ${m}m`;
};

const STATUS_BADGE: Record<string, string> = {
  online: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  offline: 'bg-rose-50 text-rose-700 border-rose-200',
  los: 'bg-amber-50 text-amber-800 border-amber-200',
  dying_gasp: 'bg-violet-50 text-violet-700 border-violet-200',
};

function MultiSeriesOpticalSvg({
  points,
}: {
  points: Array<{
    timestamp: string;
    ontRxPowerDbm?: number | null;
    ontTxPowerDbm?: number | null;
    oltRxPowerDbm?: number | null;
    oltTxPowerDbm?: number | null;
  }>;
}) {
  if (!points.length) {
    return (
      <div className="h-52 flex flex-col items-center justify-center bg-[#F8FBFF] border border-dashed border-brand-200 rounded-xl text-xs text-slate-500">
        <Activity className="w-6 h-6 text-brand-300 mb-1.5" />
        <span>No historical optical readings recorded in this time window yet.</span>
      </div>
    );
  }

  const W = 720;
  const H = 220;
  const padL = 44;
  const padR = 16;
  const padT = 18;
  const padB = 28;
  const plotW = W - padL - padR;
  const plotH = H - padT - padB;

  const allVals: number[] = [];
  for (const p of points) {
    [p.ontRxPowerDbm, p.ontTxPowerDbm, p.oltRxPowerDbm, p.oltTxPowerDbm].forEach((v) => {
      if (typeof v === 'number' && !isNaN(v)) allVals.push(v);
    });
  }
  const minVal = allVals.length ? Math.floor(Math.min(...allVals) - 2) : -35;
  const maxVal = allVals.length ? Math.ceil(Math.max(...allVals) + 2) : 6;
  const span = Math.max(4, maxVal - minVal);

  const xOf = (idx: number) =>
    points.length === 1 ? padL + plotW / 2 : padL + (idx / (points.length - 1)) * plotW;
  const yOf = (val: number) => padT + ((maxVal - val) / span) * plotH;

  const buildSegments = (key: 'ontRxPowerDbm' | 'ontTxPowerDbm' | 'oltRxPowerDbm' | 'oltTxPowerDbm') => {
    const segments: string[] = [];
    let current = '';
    points.forEach((p, idx) => {
      const val = p[key];
      if (typeof val === 'number' && !isNaN(val)) {
        const pt = `${xOf(idx).toFixed(1)},${yOf(val).toFixed(1)}`;
        current = current ? `${current} L ${pt}` : `M ${pt}`;
      } else if (current) {
        segments.push(current);
        current = '';
      }
    });
    if (current) segments.push(current);
    return segments;
  };

  const seriesMeta = [
    { key: 'ontRxPowerDbm' as const, label: 'ONT RX', color: '#10B981' },
    { key: 'ontTxPowerDbm' as const, label: 'ONT TX', color: '#2563EB' },
    { key: 'oltRxPowerDbm' as const, label: 'OLT RX', color: '#F59E0B' },
    { key: 'oltTxPowerDbm' as const, label: 'OLT TX', color: '#8B5CF6' },
  ];

  const yTicks = [maxVal, Math.round((maxVal + minVal) / 2), minVal];
  const firstTs = new Date(points[0].timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  const midTs = new Date(points[Math.floor(points.length / 2)].timestamp).toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
  });
  const lastTs = new Date(points[points.length - 1].timestamp).toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
  });

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-3 text-xs font-semibold text-slate-600">
        {seriesMeta.map((s) => (
          <span key={s.key} className="inline-flex items-center space-x-1.5">
            <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: s.color }} />
            <span>{s.label} (dBm)</span>
          </span>
        ))}
      </div>
      <div className="w-full overflow-x-auto">
        <svg viewBox={`0 0 ${W} ${H}`} className="w-full min-w-[420px] h-52 select-none">
          {yTicks.map((tick) => {
            const y = yOf(tick);
            return (
              <g key={tick}>
                <line x1={padL} x2={W - padR} y1={y} y2={y} stroke="#E2E8F0" strokeDasharray="3 3" />
                <text x={padL - 6} y={y + 4} textAnchor="end" fontSize="10" fill="#64748B">
                  {tick}
                </text>
              </g>
            );
          })}
          {seriesMeta.map((s) =>
            buildSegments(s.key).map((d, idx) => (
              <path
                key={`${s.key}-${idx}`}
                d={d}
                fill="none"
                stroke={s.color}
                strokeWidth="2.2"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            ))
          )}
          <text x={padL} y={H - 6} fontSize="10" fill="#64748B">
            {firstTs}
          </text>
          <text x={padL + plotW / 2} y={H - 6} textAnchor="middle" fontSize="10" fill="#64748B">
            {midTs}
          </text>
          <text x={W - padR} y={H - 6} textAnchor="end" fontSize="10" fill="#64748B">
            {lastTs}
          </text>
        </svg>
      </div>
    </div>
  );
}

export const NocOntProfilePage: React.FC = () => {
  const { targetId = '', ponPort = '', onuIndex = '' } = useParams();
  const navigate = useNavigate();

  const [tab, setTab] = useState<TabId>('overview');
  const [range, setRange] = useState<RangeId>('24h');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [ont, setOnt] = useState<any>(null);
  const [customer, setCustomer] = useState<any>(null);
  const [tr069Network, setTr069Network] = useState<any>(null);
  const [opticalHistory, setOpticalHistory] = useState<any[]>([]);
  const [eventHistory, setEventHistory] = useState<any[]>([]);

  const loadDetail = useCallback(async () => {
    if (!targetId || !ponPort || !onuIndex) return;
    setLoading(true);
    setError('');
    const res = await api.getNocOntDetail(targetId, ponPort, Number(onuIndex), range);
    if (res.success) {
      setOnt(res.ont);
      setCustomer(res.customer || null);
      setTr069Network(res.tr069Network || null);
      setOpticalHistory(res.opticalHistory || []);
      setEventHistory(res.eventHistory || []);
    } else {
      setError(res.error || 'Failed to load ONT profile');
    }
    setLoading(false);
  }, [targetId, ponPort, onuIndex, range]);

  useEffect(() => {
    loadDetail();
  }, [loadDetail]);

  const statusKey = String(ont?.status || 'offline').toLowerCase();
  const tabs: Array<{ id: TabId; label: string; icon: any }> = useMemo(
    () => [
      { id: 'overview', label: 'Overview', icon: User },
      { id: 'optical', label: 'Optical Info', icon: Signal },
      { id: 'device', label: 'Device Info', icon: Cpu },
      { id: 'network', label: 'Network & TR-069', icon: Globe },
      { id: 'events', label: 'Event History', icon: History },
    ],
    []
  );

  return (
    <Shell
      portalType="operator"
      title={ont ? `ONT ${ont.ontName || `${ponPort} #${onuIndex}`}` : 'ONT Detailed Profile'}
      subtitle="Optical power in both directions, matched with TR-069"
      breadcrumbs={[
        { label: 'NOC Monitoring', href: '/operator/noc' },
        { label: 'ONT Monitoring', href: '/operator/noc/onts' },
        { label: `${decodeURIComponent(ponPort)} / #${onuIndex}` },
      ]}
    >
      <div className="space-y-4">
        {/* Top Action Bar */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => navigate('/operator/noc/onts')}
            className="inline-flex items-center space-x-1.5 px-3 py-1.5 rounded-xl bg-white border border-brand-200 text-xs font-semibold text-brand-600 shadow-2xs hover:bg-brand-50 transition"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Back to ONT Inventory</span>
          </button>

          <button
            type="button"
            onClick={loadDetail}
            className="inline-flex items-center space-x-1.5 px-3 py-1.5 rounded-xl bg-brand-600 text-white text-xs font-semibold shadow-2xs hover:bg-brand-700 transition"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Refresh Telemetry</span>
          </button>
        </div>

        {error && (
          <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-semibold flex items-center space-x-2">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {ont && (
          <>
            {/* Hero Profile Card matching App Aesthetic */}
            <div className="bg-white rounded-xl border border-brand-100 shadow-sm overflow-hidden">
              <div className="px-4 py-3 text-white flex flex-wrap items-center justify-between gap-2 bg-brand-600">
                <div className="min-w-0">
                  <div className="flex items-center space-x-2">
                    <Router className="w-4 h-4 text-brand-300 shrink-0" />
                    <h2 className="text-sm sm:text-base font-semibold truncate">
                      {ont.customerName || ont.ontName || `${ont.ponPort} / ONU-${ont.ontId}`}
                    </h2>
                  </div>
                  <p className="text-xs text-brand-100 mt-0.5 truncate">
                    {ont.oltName} • {ont.ponPort} • ONT #{ont.ontId} • SN: {valOrUnavailable(ont.serialNumber)} • MAC:{' '}
                    {valOrUnavailable(ont.macAddress)}
                  </p>
                </div>
                <span
                  className={`px-2.5 py-1 rounded-full text-xs font-semibold border uppercase ${
                    STATUS_BADGE[statusKey] || STATUS_BADGE.offline
                  }`}
                >
                  {statusKey.replace('_', ' ')}
                </span>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-slate-100 text-center">
                <div className="p-3">
                  <p className="text-xs text-slate-500 font-semibold">ONT RX Power</p>
                  <p
                    className={`text-sm sm:text-base font-semibold tabular-nums mt-0.5 ${
                      ont.ontRxPowerDbm == null
                        ? 'text-slate-400'
                        : ont.ontRxPowerDbm < -27
                        ? 'text-rose-600'
                        : ont.ontRxPowerDbm < -25
                        ? 'text-amber-600'
                        : 'text-emerald-600'
                    }`}
                  >
                    {formatDbm(ont.ontRxPowerDbm, 'Unavailable')}
                  </p>
                </div>
                <div className="p-3">
                  <p className="text-xs text-slate-500 font-semibold">Fiber Distance</p>
                  <p className="mt-0.5">
                    {ont.distanceMeters && ont.distanceMeters > 0 ? (
                      <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold bg-emerald-100 text-emerald-700 border border-emerald-300">
                        {ont.distanceMeters} m
                      </span>
                    ) : (
                      <span className="text-sm font-semibold text-slate-400">Unavailable</span>
                    )}
                  </p>
                </div>
                <div className="p-3">
                  <p className="text-xs text-slate-500 font-semibold">Live Traffic</p>
                  <p className="text-xs sm:text-sm font-semibold text-slate-800 tabular-nums mt-0.5">
                    ↓ {Number(ont.rxMbps || 0).toFixed(2)} / ↑ {Number(ont.txMbps || 0).toFixed(2)} Mbps
                  </p>
                </div>
                <div className="p-3">
                  <p className="text-xs text-slate-500 font-semibold">Last Polled</p>
                  <p className="text-xs font-semibold text-slate-700 mt-0.5">{fmtDate(ont.lastPollTime)}</p>
                </div>
              </div>
            </div>

            {/* Scrollable Tabs */}
            <div className="flex items-center space-x-2 overflow-x-auto pb-1">
              {tabs.map((item) => {
                const Icon = item.icon;
                const active = tab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setTab(item.id)}
                    className={`shrink-0 inline-flex items-center space-x-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold border transition ${
                      active
                        ? 'bg-brand-600 text-white border-brand-600 shadow-sm'
                        : 'bg-white text-slate-700 border-brand-100 hover:bg-brand-50'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5" />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </div>

            {/* Tab Panels */}
            {tab === 'overview' && (
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                <div className="bg-white rounded-xl border border-brand-100 shadow-sm overflow-hidden">
                  <div className="bg-brand-700 text-white px-4 py-2.5 text-xs font-semibold">
                    ONT Identity & OLT Placement
                  </div>
                  <dl className="divide-y divide-slate-100 text-xs">
                    {[
                      ['Serial Number', valOrUnavailable(ont.serialNumber)],
                      ['MAC Address', valOrUnavailable(ont.macAddress)],
                      ['ONT Name / Alias', valOrUnavailable(ont.ontName)],
                      ['OLT Name', `${ont.oltName} (${ont.oltIp})`],
                      ['Technology', ont.oltType],
                      ['PON Port', ont.ponPort],
                      ['ONT ID / Index', String(ont.ontId)],
                      ['Vendor / Model', `${valOrUnavailable(ont.vendor)} / ${valOrUnavailable(ont.ontModel)}`],
                      ['Last Online Time', fmtDate(ont.lastOnlineAt)],
                      ['Last Offline Time', fmtDate(ont.lastOfflineAt)],
                    ].map(([k, v]) => (
                      <div key={k} className="px-4 py-2.5 flex items-center justify-between gap-4">
                        <dt className="text-slate-500 font-medium">{k}</dt>
                        <dd className="font-semibold text-slate-900 text-right break-all">{v}</dd>
                      </div>
                    ))}
                  </dl>
                </div>

                <div className="bg-white rounded-xl border border-brand-100 shadow-sm overflow-hidden">
                  <div className="bg-brand-700 text-white px-4 py-2.5 text-xs font-semibold flex items-center justify-between">
                    <span>Customer & Subscriber Correlation</span>
                    {customer?._id && (
                      <Link
                        to={`/operator/customers/${customer._id}`}
                        className="inline-flex items-center space-x-1 text-brand-200 hover:text-white"
                      >
                        <span>Customer 360</span>
                        <ExternalLink className="w-3 h-3" />
                      </Link>
                    )}
                  </div>
                  <dl className="divide-y divide-slate-100 text-xs">
                    {[
                      ['Customer Name', valOrUnavailable(ont.customerName)],
                      ['Customer Account ID', valOrUnavailable(ont.customerAccountNumber || ont.customerId)],
                      ['PPPoE Username', valOrUnavailable(ont.pppoeUsername)],
                      ['Phone', valOrUnavailable(customer?.phone)],
                      ['Status', customer?.status || (ont.matchedCustomer ? 'Linked' : 'Unmatched ONT')],
                      ['Installation Address', valOrUnavailable(customer?.address?.line1 || customer?.areaTag)],
                    ].map(([k, v]) => (
                      <div key={k} className="px-4 py-2.5 flex items-center justify-between gap-4">
                        <dt className="text-slate-500 font-medium">{k}</dt>
                        <dd className="font-semibold text-slate-900 text-right break-all">{v}</dd>
                      </div>
                    ))}
                  </dl>
                </div>
              </div>
            )}

            {tab === 'optical' && (
              <div className="space-y-4">
                <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                  {[
                    { label: 'ONT RX Power', val: ont.ontRxPowerDbm, unit: 'dBm', accent: 'text-emerald-600' },
                    { label: 'ONT TX Power', val: ont.ontTxPowerDbm, unit: 'dBm', accent: 'text-brand-600' },
                    { label: 'OLT RX Power', val: ont.oltRxPowerDbm, unit: 'dBm', accent: 'text-amber-600' },
                    { label: 'OLT TX Power', val: ont.oltTxPowerDbm, unit: 'dBm', accent: 'text-violet-600' },
                  ].map((card) => (
                    <div key={card.label} className="bg-white rounded-xl border border-brand-100 p-3.5 shadow-2xs">
                      <p className="text-xs font-semibold text-slate-500">{card.label}</p>
                      <p className={`text-lg font-semibold mt-1 tabular-nums ${card.val != null ? card.accent : 'text-slate-400'}`}>
                        {card.val != null ? `${card.val} ${card.unit}` : 'Not Supported'}
                      </p>
                    </div>
                  ))}
                </div>

                <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                  <div className="bg-white rounded-xl border border-brand-100 p-3.5 flex items-center space-x-3">
                    <Gauge className="w-5 h-5 text-emerald-600 shrink-0" />
                    <div>
                      <p className="text-xs text-slate-500 font-semibold">Distance</p>
                      <p className="text-sm font-semibold text-emerald-700">
                        {ont.distanceMeters && ont.distanceMeters > 0 ? `${ont.distanceMeters} m` : 'Unavailable'}
                      </p>
                    </div>
                  </div>
                  <div className="bg-white rounded-xl border border-brand-100 p-3.5 flex items-center space-x-3">
                    <Thermometer className="w-5 h-5 text-amber-500 shrink-0" />
                    <div>
                      <p className="text-xs text-slate-500 font-semibold">Temperature</p>
                      <p className="text-sm font-semibold text-slate-900">
                        {ont.opticalTempC != null ? `${ont.opticalTempC} °C` : 'Unavailable'}
                      </p>
                    </div>
                  </div>
                  <div className="bg-white rounded-xl border border-brand-100 p-3.5 flex items-center space-x-3">
                    <Zap className="w-5 h-5 text-brand-600 shrink-0" />
                    <div>
                      <p className="text-xs text-slate-500 font-semibold">Supply Voltage</p>
                      <p className="text-sm font-semibold text-slate-900">
                        {ont.opticalVoltageV != null ? `${ont.opticalVoltageV} V` : 'Unavailable'}
                      </p>
                    </div>
                  </div>
                  <div className="bg-white rounded-xl border border-brand-100 p-3.5 flex items-center space-x-3">
                    <Activity className="w-5 h-5 text-brand-600 shrink-0" />
                    <div>
                      <p className="text-xs text-slate-500 font-semibold">Laser Bias Current</p>
                      <p className="text-sm font-semibold text-slate-900">
                        {ont.laserBiasMa != null ? `${ont.laserBiasMa} mA` : 'Unavailable'}
                      </p>
                    </div>
                  </div>
                </div>

                <div className="bg-white rounded-xl border border-brand-100 shadow-sm overflow-hidden">
                  <div className="bg-brand-700 text-white px-4 py-2.5 flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-semibold">Historical Optical Power Trend</span>
                    <div className="flex items-center space-x-1">
                      {(['1h', '6h', '24h', '7d', '30d'] as RangeId[]).map((r) => (
                        <button
                          key={r}
                          type="button"
                          onClick={() => setRange(r)}
                          className={`px-2 py-0.5 rounded text-xs font-semibold transition ${
                            range === r ? 'bg-white text-brand-700' : 'bg-white/10 text-brand-100 hover:bg-white/20'
                          }`}
                        >
                          {r}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div className="p-4">
                    <MultiSeriesOpticalSvg points={opticalHistory} />
                  </div>
                </div>
              </div>
            )}

            {tab === 'device' && (
              <div className="bg-white rounded-xl border border-brand-100 shadow-sm overflow-hidden">
                <div className="bg-brand-700 text-white px-4 py-2.5 text-xs font-semibold flex items-center justify-between">
                  <span>Hardware & Firmware Details</span>
                  {tr069Network?.deviceId && (
                    <Link
                      to={`/operator/devices/${tr069Network.deviceId}`}
                      className="inline-flex items-center space-x-1 text-brand-200 hover:text-white"
                    >
                      <span>Open TR-069 Device</span>
                      <ExternalLink className="w-3 h-3" />
                    </Link>
                  )}
                </div>
                <dl className="divide-y divide-slate-100 text-xs">
                  {[
                    ['Manufacturer / Vendor', valOrUnavailable(tr069Network?.manufacturer || ont.vendor)],
                    ['Model Name', valOrUnavailable(tr069Network?.modelName || ont.ontModel)],
                    ['Hardware Version', valOrUnavailable(tr069Network?.hardwareVersion)],
                    ['Software / Firmware', valOrUnavailable(tr069Network?.softwareVersion)],
                    ['TR-069 Device Uptime', fmtUptime(tr069Network?.uptimeSeconds)],
                    ['OLT Data Staleness', ont.staleData ? 'Stale (Last poll failed)' : 'Fresh Live Poll'],
                  ].map(([k, v]) => (
                    <div key={k} className="px-4 py-2.5 flex items-center justify-between gap-4">
                      <dt className="text-slate-500 font-medium">{k}</dt>
                      <dd className="font-semibold text-slate-900 text-right">{v}</dd>
                    </div>
                  ))}
                </dl>
              </div>
            )}

            {tab === 'network' && (
              <div className="space-y-4">
                {!tr069Network ? (
                  <div className="bg-white rounded-xl border border-brand-100 p-6 text-center text-xs text-slate-500">
                    No TR-069 CWMP CPE matched to this ONT yet (matching uses Serial Number or MAC Address).
                  </div>
                ) : (
                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                    <div className="bg-white rounded-xl border border-brand-100 shadow-sm overflow-hidden">
                      <div className="bg-brand-700 text-white px-4 py-2.5 text-xs font-semibold">
                        WAN / PPPoE / IP Telemetry
                      </div>
                      <dl className="divide-y divide-slate-100 text-xs">
                        {[
                          ['WAN IP Address', valOrUnavailable(tr069Network.ipAddress)],
                          ['WAN VLAN', valOrUnavailable(tr069Network.wanVlan)],
                          ['PPPoE Username', valOrUnavailable(tr069Network.pppoeUsername)],
                          ['Connected LAN/Wi-Fi Clients', String(tr069Network.connectedClientsCount ?? 0)],
                        ].map(([k, v]) => (
                          <div key={k} className="px-4 py-2.5 flex items-center justify-between">
                            <dt className="text-slate-500 font-medium">{k}</dt>
                            <dd className="font-semibold text-slate-900">{v}</dd>
                          </div>
                        ))}
                      </dl>
                    </div>

                    <div className="bg-white rounded-xl border border-brand-100 shadow-sm overflow-hidden">
                      <div className="bg-brand-700 text-white px-4 py-2.5 text-xs font-semibold flex items-center space-x-2">
                        <Wifi className="w-3.5 h-3.5" />
                        <span>Wi-Fi & Active WAN Interfaces</span>
                      </div>
                      <div className="p-4 space-y-3 text-xs">
                        <div className="grid grid-cols-2 gap-2">
                          <div className="p-2.5 rounded-xl bg-brand-50/60 border border-brand-100">
                            <p className="text-[11px] font-semibold text-slate-500 uppercase">Wi-Fi 2.4 GHz</p>
                            <p className="font-semibold text-slate-900 truncate mt-0.5">
                              {valOrUnavailable(tr069Network.wifi24?.ssid)}
                            </p>
                          </div>
                          <div className="p-2.5 rounded-xl bg-brand-50/60 border border-brand-100">
                            <p className="text-[11px] font-semibold text-slate-500 uppercase">Wi-Fi 5 GHz</p>
                            <p className="font-semibold text-slate-900 truncate mt-0.5">
                              {valOrUnavailable(tr069Network.wifi5g?.ssid)}
                            </p>
                          </div>
                        </div>
                        {(tr069Network.wanProfiles || []).map((w: any, idx: number) => (
                          <div key={idx} className="p-2.5 rounded-xl border border-slate-100 flex items-center justify-between">
                            <div>
                              <p className="font-semibold text-slate-900">{w.name || w.connectionType || `WAN ${idx + 1}`}</p>
                              <p className="text-xs text-slate-500">
                                VLAN {valOrUnavailable(w.vlanId)} • {valOrUnavailable(w.ipAddress)} •{' '}
                                {valOrUnavailable(w.pppoeUsername)}
                              </p>
                            </div>
                            <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
                              {valOrUnavailable(w.status)}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>
                )}
              </div>
            )}

            {tab === 'events' && (
              <div className="bg-white rounded-xl border border-brand-100 shadow-sm overflow-hidden">
                <div className="bg-brand-700 text-white px-4 py-2.5 text-xs font-semibold flex items-center justify-between">
                  <span>ONT State & Optical Transition Events</span>
                  <span className="text-xs text-brand-200">{eventHistory.length} records</span>
                </div>
                {eventHistory.length === 0 ? (
                  <div className="p-6 text-center text-xs text-slate-500">
                    No ONT state transitions or optical events recorded yet.
                  </div>
                ) : (
                  <div className="divide-y divide-slate-100">
                    {eventHistory.map((ev: any) => (
                      <div key={ev._id} className="px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs">
                        <div className="flex items-start space-x-2.5">
                          <span
                            className={`mt-1 w-2.5 h-2.5 rounded-full shrink-0 ${
                              ev.severity === 'critical'
                                ? 'bg-rose-500'
                                : ev.severity === 'warning'
                                ? 'bg-amber-500'
                                : 'bg-emerald-500'
                            }`}
                          />
                          <div>
                            <p className="font-semibold text-slate-900">{ev.eventType.replace(/_/g, ' ')}</p>
                            <p className="text-slate-600">{ev.message}</p>
                            {(ev.previousRxDbm != null || ev.newRxDbm != null) && (
                              <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
                                RX: {valOrUnavailable(ev.previousRxDbm, ' dBm')} →{' '}
                                {valOrUnavailable(ev.newRxDbm, ' dBm')}
                              </p>
                            )}
                          </div>
                        </div>
                        <span className="text-xs text-slate-500 font-medium inline-flex items-center space-x-1">
                          <Clock className="w-3 h-3" />
                          <span>{fmtDate(ev.timestamp)}</span>
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </>
        )}
      </div>
    </Shell>
  );
};
