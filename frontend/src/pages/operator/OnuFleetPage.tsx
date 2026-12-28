import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  CheckCircle2,
  Cpu,
  Download,
  ExternalLink,
  HardDrive,
  Lock,
  MapPin,
  Network,
  Radio,
  RefreshCw,
  Router,
  Search,
  Server,
  Thermometer,
  WifiOff,
  Zap,
  ZapOff,
} from 'lucide-react';
import { Shell } from '../../components/layout/Shell.js';
import { Badge } from '../../components/ui/Badge.js';
import { Button, Input } from '../../components/ui/Button.js';
import { api } from '../../services/api.js';

interface PonPortSummary {
  ifIndex: number;
  name: string;
  descr?: string;
  operStatus: 'up' | 'down' | 'unknown';
  speedMbps: number;
  rxMbps: number;
  txMbps: number;
  rxErrors: number;
  txErrors: number;
  activeOnuCount: number;
  totalOnuCount: number;
}

interface EnrichedOnuRow {
  ponPort: string;
  onuIndex: string;
  serialNumber: string | null;
  macAddress: string | null;
  status: 'online' | 'los' | 'dying_gasp' | 'offline';
  healthBucket: 'stable' | 'warning' | 'critical' | 'overpowered' | 'offline';
  rxPowerDbm: number | null;
  txPowerDbm: number | null;
  opticalTempC?: number | null;
  opticalVoltageV?: number | null;
  laserBiasMa?: number | null;
  distanceMeters: number | null;
  rttTimeQuanta: number | null;
  propagationDelayUs: number | null;
  expectedAttenuationDb: number | null;
  rxMbps: number;
  txMbps: number;
  inOctets?: number;
  outOctets?: number;
  tr069Linked: boolean;
  tr069DeviceId: string | null;
  tr069Status: string | null;
  customerName: string | null;
  customerPhone: string | null;
  accountNumber: string | null;
  fatBoxName: string | null;
  splitterName: string | null;
  fiberCoreColor: string | null;
  gpsLat: number | null;
  gpsLng: number | null;
}

function formatBytesShort(bytes?: number): string {
  const b = Number(bytes || 0);
  if (!Number.isFinite(b) || b <= 0) return '0 B';
  if (b < 1024) return `${b} B`;
  if (b < 1_048_576) return `${(b / 1024).toFixed(1)} KB`;
  if (b < 1_073_741_824) return `${(b / 1_048_576).toFixed(2)} MB`;
  return `${(b / 1_073_741_824).toFixed(2)} GB`;
}

function formatUptime(seconds?: number): string {
  if (!seconds || seconds <= 0) return 'N/A';
  const d = Math.floor(seconds / 86400);
  const h = Math.floor((seconds % 86400) / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  if (d > 0) return `${d}d ${h}h ${m}m`;
  if (h > 0) return `${h}h ${m}m`;
  return `${m}m`;
}

export const OnuFleetPage: React.FC = () => {
  const [targets, setTargets] = useState<any[]>([]);
  const [selectedTargetId, setSelectedTargetId] = useState<string>('');
  const [targetDetail, setTargetDetail] = useState<any>(null);
  const [portBreakdown, setPortBreakdown] = useState<any>(null);
  const [ponPorts, setPonPorts] = useState<PonPortSummary[]>([]);
  const [onuFleet, setOnuFleet] = useState<EnrichedOnuRow[]>([]);
  const [fleetSummary, setFleetSummary] = useState({
    isEponTech: true,
    critThreshold: -25,
    totalOnus: 0,
    onlineOnus: 0,
    offlineOnus: 0,
    stableCount: 0,
    warningCount: 0,
    criticalCount: 0,
    overpoweredCount: 0,
    tr069LinkedCount: 0,
    maxDistanceMeters: 0,
  });

  // Filters
  const [selectedPon, setSelectedPon] = useState<string>('ALL');
  const [healthFilter, setHealthFilter] = useState<'all' | 'stable' | 'warning' | 'critical' | 'overpowered' | 'offline'>('all');
  const [tr069Only, setTr069Only] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');

  const [isLoading, setIsLoading] = useState(true);
  const [isPolling, setIsPolling] = useState(false);
  const [liveStreamEnabled, setLiveStreamEnabled] = useState(true);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  const loadTargets = useCallback(async () => {
    try {
      const res = await api.getSnmpTargets();
      const list = res?.targets || [];
      setTargets(list);
      setSelectedTargetId((prev) => {
        if (prev && list.some((t: any) => t._id === prev)) return prev;
        const firstOlt = list.find((t: any) => t.deviceRole === 'OLT') || list[0];
        return firstOlt?._id || '';
      });
    } catch {
      // Handled via empty state
    }
  }, []);

  const loadFleet = useCallback(async (targetId: string, silent = false) => {
    if (!targetId) {
      setIsLoading(false);
      return;
    }
    if (!silent) setIsLoading(true);
    try {
      const res = await api.getSnmpOnuFleet(targetId);
      setTargetDetail(res?.target || null);
      setPortBreakdown(res?.portBreakdown || null);
      setPonPorts(res?.ponPorts || []);
      setOnuFleet(res?.onuFleet || []);
      if (res?.fleetSummary) setFleetSummary(res.fleetSummary);
    } catch (err: any) {
      setStatusMsg(err?.message || 'Failed to load OLT PON & ONU fleet');
    } finally {
      if (!silent) setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    loadTargets();
  }, [loadTargets]);

  useEffect(() => {
    if (selectedTargetId) {
      loadFleet(selectedTargetId, false);
      const timer = setInterval(() => loadFleet(selectedTargetId, true), 15000);
      return () => clearInterval(timer);
    } else {
      setIsLoading(false);
    }
  }, [selectedTargetId, loadFleet]);

  // High-frequency live traffic auto-stream (4s) without manual page refresh
  useEffect(() => {
    if (!liveStreamEnabled || !selectedTargetId || targetDetail?.collectionMode !== 'DIRECT_POLL') return;
    let active = true;
    let inFlight = false;
    const tick = async () => {
      if (!active || inFlight || (typeof document !== 'undefined' && document.visibilityState === 'hidden')) return;
      inFlight = true;
      try {
        const res = await api.pollSnmpLiveTraffic(selectedTargetId);
        if (active && res?.success && res?.target) {
          if (res.target.portBreakdown) setPortBreakdown(res.target.portBreakdown);
          const updatedIfs: any[] = res.target.interfaces || [];
          const updatedOnus: any[] = res.target.onuOpticalSnapshot || [];
          setPonPorts((prev) =>
            prev.map((p) => {
              const hit = updatedIfs.find((i) => i.ifIndex === p.ifIndex);
              return hit ? { ...p, rxMbps: hit.rxMbps, txMbps: hit.txMbps, operStatus: hit.operStatus } : p;
            })
          );
          setOnuFleet((prev) =>
            prev.map((row) => {
              const hit = updatedOnus.find(
                (u) => u.ponPort?.toUpperCase() === row.ponPort.toUpperCase() && String(u.onuIndex) === String(row.onuIndex)
              );
              return hit
                ? {
                    ...row,
                    rxMbps: hit.rxMbps ?? row.rxMbps,
                    txMbps: hit.txMbps ?? row.txMbps,
                    inOctets: hit.inOctets ?? row.inOctets,
                    outOctets: hit.outOctets ?? row.outOctets,
                  }
                : row;
            })
          );
        }
      } catch {
        // Resilient live stream
      } finally {
        inFlight = false;
      }
    };
    const t0 = setTimeout(tick, 1500);
    const interval = setInterval(tick, 4000);
    return () => {
      active = false;
      clearTimeout(t0);
      clearInterval(interval);
    };
  }, [liveStreamEnabled, selectedTargetId, targetDetail?.collectionMode]);

  const handlePollNow = async () => {
    if (!selectedTargetId) return;
    setIsPolling(true);
    setStatusMsg(null);
    try {
      const res = await api.pollSnmpTarget(selectedTargetId);
      if (res?.success) {
        setStatusMsg('Live OLT SNMP poll completed (Read-Only).');
      } else {
        setStatusMsg(res?.error || res?.message || 'Poll warning');
      }
      await loadFleet(selectedTargetId, true);
    } catch (err: any) {
      setStatusMsg(err?.message || 'Poll failed');
    } finally {
      setIsPolling(false);
    }
  };

  const filteredOnus = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return onuFleet.filter((o) => {
      if (selectedPon !== 'ALL' && o.ponPort.toUpperCase() !== selectedPon.toUpperCase()) return false;
      if (healthFilter !== 'all' && o.healthBucket !== healthFilter) return false;
      if (tr069Only && !o.tr069Linked) return false;
      if (q) {
        const hay = [
          o.ponPort,
          `onu-${o.onuIndex}`,
          o.serialNumber,
          o.macAddress,
          o.customerName,
          o.customerPhone,
          o.accountNumber,
          o.fatBoxName,
          o.splitterName,
        ]
          .filter(Boolean)
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [onuFleet, selectedPon, healthFilter, tr069Only, searchQuery]);

  const handleExportCsv = () => {
    const headers = [
      'PON Port',
      'ONU Index',
      'Serial / Name',
      'MAC Address',
      'Status',
      'Health',
      'Rx Power (dBm)',
      'Tx Power (dBm)',
      'Distance (m)',
      'Prop Delay (us)',
      'Est Fiber Loss (dB)',
      'Rx (Mbps)',
      'Tx (Mbps)',
      'TR-069 Linked',
      'Customer Name',
      'Customer Phone',
      'FAT Box',
      'Splitter',
    ];
    const rows = filteredOnus.map((o) => [
      o.ponPort,
      o.onuIndex,
      o.serialNumber || '',
      o.macAddress || '',
      o.status,
      o.healthBucket,
      o.rxPowerDbm ?? '',
      o.txPowerDbm ?? '',
      o.distanceMeters ?? '',
      o.propagationDelayUs ?? '',
      o.expectedAttenuationDb ?? '',
      o.rxMbps.toFixed(2),
      o.txMbps.toFixed(2),
      o.tr069Linked ? 'YES' : 'NO',
      o.customerName || '',
      o.customerPhone || '',
      o.fatBoxName || '',
      o.splitterName || '',
    ]);
    const csv = [headers, ...rows]
      .map((r) => r.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(','))
      .join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `onu-fleet-${targetDetail?.name || 'olt'}-${selectedPon}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const extraMetrics: Array<{ label: string; oid: string; value: string }> =
    targetDetail?.systemSummary?.extraMetrics || [];

  return (
    <Shell
      portalType="operator"
      title="OLT ports and routers"
      breadcrumbs={[{ label: 'Network' }, { label: 'Fibre ports and their routers' }]}
      primaryAction={
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant="success" dot>
            <span className="inline-flex items-center space-x-1">
              <Lock className="w-3 h-3" />
              <span>Strictly Read-Only</span>
            </span>
          </Badge>
          <button
            type="button"
            onClick={() => setLiveStreamEnabled((v) => !v)}
            className={`inline-flex items-center space-x-1.5 px-2.5 py-1 rounded-full text-xs font-semibold border transition ${
              liveStreamEnabled
                ? 'bg-emerald-50 border-emerald-300 text-emerald-700'
                : 'bg-white border-slate-300 text-slate-500'
            }`}
          >
            <span className={`w-2 h-2 rounded-full ${liveStreamEnabled ? 'bg-emerald-600 animate-pulse' : 'bg-slate-400'}`} />
            <span>{liveStreamEnabled ? 'LIVE 4s' : 'Paused'}</span>
          </button>
          {targets.length > 0 && (
            <select
              value={selectedTargetId}
              onChange={(e) => {
                setSelectedTargetId(e.target.value);
                setSelectedPon('ALL');
              }}
              className="bg-white border border-slate-300 rounded-lg px-3 py-1.5 text-xs font-semibold text-slate-900"
            >
              {targets.map((t) => (
                <option key={t._id} value={t._id}>
                  {t.name} ({t.vendor} • {t.ipAddress})
                </option>
              ))}
            </select>
          )}
          <Button variant="secondary" size="sm" icon={Download} onClick={handleExportCsv} disabled={filteredOnus.length === 0}>
            Export CSV
          </Button>
          <Button variant="primary" size="sm" icon={RefreshCw} isLoading={isPolling} onClick={handlePollNow}>
            Poll OLT Now
          </Button>
        </div>
      }
    >
      <div className="space-y-5">
        {statusMsg && (
          <div className="flex items-center justify-between px-4 py-2.5 rounded-xl bg-brand-50 border border-brand-200 text-xs font-medium text-brand-700">
            <span>{statusMsg}</span>
            <button onClick={() => setStatusMsg(null)} className="hover:underline font-semibold">
              Dismiss
            </button>
          </div>
        )}

        {isLoading ? (
          <div className="bg-white border border-slate-200 rounded-xl p-12 text-center text-sm text-slate-500">
            Loading OLT hardware health &amp; PON ONU fleet...
          </div>
        ) : !targetDetail ? (
          <div className="bg-white border border-slate-200 rounded-xl p-10 text-center space-y-2">
            <Server className="w-8 h-8 mx-auto text-brand-600" />
            <h3 className="text-base font-semibold text-slate-900">No OLT Registered Yet</h3>
            <p className="text-sm text-slate-500">
              Add your OLT inside <strong>Network &rarr; SNMP &amp; OLT Monitor</strong> first to inspect per-PON ONUs here.
            </p>
          </div>
        ) : (
          <>
            {/* Dynamic OLT Hardware Telemetry Panel */}
            <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center space-x-2">
                  <Router className="w-5 h-5 text-brand-600" />
                  <div>
                    <div className="flex items-center space-x-2">
                      <h2 className="text-base font-semibold text-slate-900">{targetDetail.name}</h2>
                      <Badge variant="purple">{targetDetail.vendor}</Badge>
                      <Badge variant={targetDetail.status === 'online' ? 'success' : 'danger'} dot>
                        {targetDetail.status?.toUpperCase()}
                      </Badge>
                    </div>
                    <p className="text-xs text-slate-500 mt-0.5">
                      {targetDetail.systemSummary?.sysDescr || `${targetDetail.ipAddress}:${targetDetail.snmpPort}`}
                    </p>
                  </div>
                </div>
                <div className="text-xs text-slate-500">
                  Last Snapshot:{' '}
                  <strong className="text-slate-900">
                    {targetDetail.lastPolledAt ? new Date(targetDetail.lastPolledAt).toLocaleTimeString() : 'Never'}
                  </strong>
                  {targetDetail.lastPollDurationMs ? ` (${targetDetail.lastPollDurationMs} ms)` : ''}
                </div>
              </div>

              {/* Dynamic OLT System Gauges */}
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
                <div className="bg-slate-50 border border-slate-200 rounded-lg px-3 py-2">
                  <div className="flex items-center text-xs text-slate-500 space-x-1">
                    <Cpu className="w-3.5 h-3.5" />
                    <span>CPU Load</span>
                  </div>
                  <div className="text-sm font-semibold text-slate-900 mt-0.5">
                    {targetDetail.systemSummary?.cpuPercent != null
                      ? `${targetDetail.systemSummary.cpuPercent}%`
                      : 'Not Exposed by MIB'}
                  </div>
                </div>

                <div className="bg-slate-50 border border-slate-200 rounded-lg px-3 py-2">
                  <div className="flex items-center text-xs text-slate-500 space-x-1">
                    <HardDrive className="w-3.5 h-3.5" />
                    <span>Memory Used</span>
                  </div>
                  <div className="text-sm font-semibold text-slate-900 mt-0.5">
                    {targetDetail.systemSummary?.memoryPercent != null
                      ? `${targetDetail.systemSummary.memoryPercent}%`
                      : 'Not Exposed by MIB'}
                  </div>
                </div>

                <div className="bg-slate-50 border border-slate-200 rounded-lg px-3 py-2">
                  <div className="flex items-center text-xs text-slate-500 space-x-1">
                    <Thermometer className="w-3.5 h-3.5" />
                    <span>Temperature</span>
                  </div>
                  <div className="text-sm font-semibold text-slate-900 mt-0.5">
                    {targetDetail.systemSummary?.temperatureC != null
                      ? `${targetDetail.systemSummary.temperatureC} °C`
                      : 'Not Exposed by MIB'}
                  </div>
                </div>

                <div className="bg-slate-50 border border-slate-200 rounded-lg px-3 py-2">
                  <div className="flex items-center text-xs text-slate-500 space-x-1">
                    <Zap className="w-3.5 h-3.5" />
                    <span>Uptime</span>
                  </div>
                  <div className="text-sm font-semibold text-slate-900 mt-0.5">
                    {formatUptime(targetDetail.systemSummary?.sysUpTimeSeconds)}
                  </div>
                </div>

                <div className="bg-slate-50 border border-slate-200 rounded-lg px-3 py-2">
                  <div className="flex items-center text-xs text-slate-500 space-x-1">
                    <Radio className="w-3.5 h-3.5" />
                    <span>Total ONUs</span>
                  </div>
                  <div className="text-sm font-semibold text-emerald-700 mt-0.5">
                    {fleetSummary.onlineOnus} / {fleetSummary.totalOnus} Online
                  </div>
                </div>

                <div className="bg-slate-50 border border-slate-200 rounded-lg px-3 py-2">
                  <div className="flex items-center text-xs text-slate-500 space-x-1">
                    <Network className="w-3.5 h-3.5" />
                    <span>Max Span</span>
                  </div>
                  <div className="text-sm font-semibold text-slate-900 mt-0.5">
                    {fleetSummary.maxDistanceMeters > 0
                      ? fleetSummary.maxDistanceMeters >= 1000
                        ? `${(fleetSummary.maxDistanceMeters / 1000).toFixed(2)} km`
                        : `${fleetSummary.maxDistanceMeters} m`
                      : '—'}
                  </div>
                </div>
              </div>

              {/* Dynamic Discovered OLT Sensors / SysInfo */}
              {extraMetrics.length > 0 && (
                <div className="pt-2 border-t border-slate-100">
                  <div className="text-xs font-semibold text-slate-500 mb-1.5">
                    OLT hardware
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {extraMetrics.slice(0, 12).map((m, i) => (
                      <span
                        key={i}
                        className="inline-flex items-center px-2.5 py-1 rounded-md bg-slate-50 border border-slate-200 text-xs"
                        title={m.oid}
                      >
                        <span className="text-slate-500 mr-1">{m.label}:</span>
                        <span className="font-mono font-semibold text-slate-900">{m.value}</span>
                      </span>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* Separated Uplink vs Downlink / Ethernet Ports Strip */}
            {portBreakdown && (
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                <div className="bg-white border border-brand-200 rounded-xl p-4 space-y-2.5">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-brand-700">
                      Optical Uplinks (G1–G4 / Assigned Uplinks)
                    </span>
                    <span className="text-xs font-mono font-semibold text-slate-800">
                      ↓ {portBreakdown.totals?.uplink?.rxMbps?.toFixed(2) ?? '0.00'} / ↑{' '}
                      {portBreakdown.totals?.uplink?.txMbps?.toFixed(2) ?? '0.00'} Mbps
                    </span>
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    {(portBreakdown.uplinks || []).map((p: any) => {
                      const active = p.operStatus === 'up' || (p.rxMbps || 0) > 0 || (p.txMbps || 0) > 0;
                      return (
                        <div
                          key={p.ifIndex}
                          className={`p-2 rounded-lg border text-xs ${
                            active ? 'bg-brand-50 border-brand-300' : 'bg-slate-50 border-slate-200'
                          }`}
                        >
                          <div className="flex items-center justify-between font-mono font-semibold text-slate-900">
                            <span>{p.name}</span>
                            <span className="text-2xs text-brand-700">{p.portMedia}</span>
                          </div>
                          <div className="text-xs font-mono text-slate-700 mt-1">
                            ↓{p.rxMbps.toFixed(1)} ↑{p.txMbps.toFixed(1)} Mbps
                          </div>
                          <div className="text-2xs text-slate-500 mt-0.5">
                            {active ? 'ACTIVE / DATA ON' : p.operStatus.toUpperCase()}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>

                <div className="bg-white border border-emerald-200 rounded-xl p-4 space-y-2.5">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-emerald-700">
                      Ethernet / Downlink Ports (G5–G8 / Aux)
                    </span>
                    <span className="text-xs font-mono font-semibold text-slate-800">
                      ↓ {portBreakdown.totals?.downlink?.rxMbps?.toFixed(2) ?? '0.00'} / ↑{' '}
                      {portBreakdown.totals?.downlink?.txMbps?.toFixed(2) ?? '0.00'} Mbps
                    </span>
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    {(portBreakdown.downlinks || []).map((p: any) => {
                      const active = p.operStatus === 'up' || (p.rxMbps || 0) > 0 || (p.txMbps || 0) > 0;
                      return (
                        <div
                          key={p.ifIndex}
                          className={`p-2 rounded-lg border text-xs ${
                            active ? 'bg-emerald-50 border-emerald-300' : 'bg-slate-50 border-slate-200'
                          }`}
                        >
                          <div className="flex items-center justify-between font-mono font-semibold text-slate-900">
                            <span>{p.name}</span>
                            <span className="text-2xs text-emerald-700">{p.portMedia}</span>
                          </div>
                          <div className="text-xs font-mono text-slate-700 mt-1">
                            ↓{p.rxMbps.toFixed(1)} ↑{p.txMbps.toFixed(1)} Mbps
                          </div>
                          <div className="text-2xs text-slate-500 mt-0.5">
                            {active ? 'DATA ON' : p.operStatus.toUpperCase()}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>
            )}

            {/* Dynamic PON Port Selector (PON 1 / PON 2 / PON 3 / PON 4 ...) */}
            <div className="space-y-2">
              <div className="text-xs font-semibold text-slate-500">
                Select PON Port ({ponPorts.length} PON Ports Detected)
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
                <button
                  onClick={() => setSelectedPon('ALL')}
                  className={`text-left p-3 rounded-xl border transition ${
                    selectedPon === 'ALL'
                      ? 'bg-brand-50 border-brand-600 shadow-2xs'
                      : 'bg-white border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="text-sm font-semibold text-slate-900">All PON Ports</span>
                    <Badge variant="info">{ponPorts.length}</Badge>
                  </div>
                  <div className="mt-1.5 text-xs text-slate-600">
                    {fleetSummary.onlineOnus} / {fleetSummary.totalOnus} ONUs Online
                  </div>
                </button>

                {ponPorts.map((p, idx) => {
                  const active = selectedPon.toUpperCase() === p.name.toUpperCase();
                  return (
                    <button
                      key={p.ifIndex}
                      onClick={() => setSelectedPon(p.name)}
                      className={`text-left p-3 rounded-xl border transition ${
                        active
                          ? 'bg-brand-50 border-brand-600 shadow-2xs'
                          : p.totalOnuCount >= 3 && p.activeOnuCount * 2 < p.totalOnuCount
                          ? 'bg-rose-50 border-rose-300 hover:bg-rose-100'
                          : 'bg-white border-slate-200 hover:bg-slate-50'
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-sm font-semibold font-mono text-slate-900">
                          PON {idx + 1} ({p.name})
                        </span>
                        <Badge variant={p.operStatus === 'up' ? 'success' : p.operStatus === 'down' ? 'danger' : 'neutral'} dot>
                          {p.operStatus.toUpperCase()}
                        </Badge>
                      </div>
                      <div className="mt-1.5 flex items-center justify-between text-xs text-slate-600">
                        <span className="font-semibold text-emerald-700">
                          {p.activeOnuCount} / {p.totalOnuCount} ONUs
                          {p.totalOnuCount > p.activeOnuCount && <span className="ml-1.5 text-rose-700">{p.totalOnuCount - p.activeOnuCount} offline</span>}
                        </span>
                        <span className="font-mono">
                          ↓{p.rxMbps.toFixed(1)} ↑{p.txMbps.toFixed(1)} Mbps
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Optical Budget Quick Filters + Search Bar */}
            <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    onClick={() => setHealthFilter('all')}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition ${
                      healthFilter === 'all'
                        ? 'bg-slate-900 text-white border-slate-900'
                        : 'bg-white text-slate-700 border-slate-300'
                    }`}
                  >
                    All Units ({fleetSummary.totalOnus})
                  </button>
                  <button
                    onClick={() => setHealthFilter('stable')}
                    className={`inline-flex items-center space-x-1 px-3 py-1.5 rounded-lg text-xs font-semibold border transition ${
                      healthFilter === 'stable'
                        ? 'bg-emerald-50 text-emerald-700 border-emerald-600'
                        : 'bg-white text-emerald-700 border-emerald-200'
                    }`}
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>Stable ({fleetSummary.stableCount})</span>
                  </button>
                  <button
                    onClick={() => setHealthFilter('warning')}
                    className={`inline-flex items-center space-x-1 px-3 py-1.5 rounded-lg text-xs font-semibold border transition ${
                      healthFilter === 'warning'
                        ? 'bg-amber-50 text-amber-700 border-amber-500'
                        : 'bg-white text-amber-700 border-amber-200'
                    }`}
                  >
                    <Activity className="w-3.5 h-3.5" />
                    <span>Warning ({fleetSummary.warningCount})</span>
                  </button>
                  <button
                    onClick={() => setHealthFilter('critical')}
                    className={`inline-flex items-center space-x-1 px-3 py-1.5 rounded-lg text-xs font-semibold border transition ${
                      healthFilter === 'critical'
                        ? 'bg-rose-50 text-rose-700 border-rose-600'
                        : 'bg-white text-rose-700 border-rose-200'
                    }`}
                  >
                    <AlertTriangle className="w-3.5 h-3.5" />
                    <span>Critical &le;{fleetSummary.critThreshold} dBm ({fleetSummary.criticalCount})</span>
                  </button>
                  <button
                    onClick={() => setHealthFilter('overpowered')}
                    className={`inline-flex items-center space-x-1 px-3 py-1.5 rounded-lg text-xs font-semibold border transition ${
                      healthFilter === 'overpowered'
                        ? 'bg-brand-50 text-brand-700 border-brand-500'
                        : 'bg-white text-brand-700 border-brand-200'
                    }`}
                  >
                    <Zap className="w-3.5 h-3.5" />
                    <span>Overpowered &ge;-8 dBm ({fleetSummary.overpoweredCount})</span>
                  </button>
                  <button
                    onClick={() => setHealthFilter('offline')}
                    className={`inline-flex items-center space-x-1 px-3 py-1.5 rounded-lg text-xs font-semibold border transition ${
                      healthFilter === 'offline'
                        ? 'bg-slate-100 text-slate-700 border-slate-500'
                        : 'bg-white text-slate-500 border-slate-300'
                    }`}
                  >
                    <ZapOff className="w-3.5 h-3.5" />
                    <span>Offline ({fleetSummary.offlineOnus})</span>
                  </button>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    onClick={() => setTr069Only((v) => !v)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition ${
                      tr069Only
                        ? 'bg-violet-50 text-violet-700 border-violet-500'
                        : 'bg-white text-slate-500 border-slate-300'
                    }`}
                  >
                    TR-069 Linked ({fleetSummary.tr069LinkedCount})
                  </button>
                  <div className="w-64">
                    <Input
                      icon={Search}
                      placeholder="Search SN, MAC, Customer, FAT..."
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                    />
                  </div>
                </div>
              </div>

              {/* ONU Fleet Table */}
              {filteredOnus.length === 0 ? (
                <div className="py-12 text-center space-y-2 text-sm text-slate-500">
                  <WifiOff className="w-7 h-7 mx-auto text-slate-400" />
                  <div>
                    No ONUs match the selected filter ({selectedPon === 'ALL' ? 'All PON Ports' : selectedPon}).
                  </div>
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="border-b border-slate-200 text-left text-xs font-semibold text-slate-500">
                        <th className="py-2 pr-3">PON Port / ONU</th>
                        <th className="py-2 px-3">MAC / Serial</th>
                        <th className="py-2 px-3">Status</th>
                        <th className="py-2 px-3 text-right">Rx / Tx (dBm)</th>
                        <th className="py-2 px-3 text-right">Distance &amp; Ranging</th>
                        <th className="py-2 px-3 text-right">Live Traffic (Mbps / Data)</th>
                        <th className="py-2 pl-3">Customer and fibre map</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {filteredOnus.map((onu, idx) => (
                        <tr key={`${onu.ponPort}-${onu.onuIndex}-${idx}`} className="hover:bg-slate-50">
                          <td className="py-2.5 pr-3">
                            <div className="font-semibold text-slate-900 font-mono">
                              {onu.ponPort} / ONU-{onu.onuIndex}
                            </div>
                          </td>
                          <td className="py-2.5 px-3 font-mono text-xs text-slate-700">
                            <div className="font-semibold text-slate-900">{onu.macAddress || <span className="text-slate-400">Unavailable</span>}</div>
                            {onu.serialNumber && <div className="text-slate-500 text-xs">{onu.serialNumber}</div>}
                          </td>
                          <td className="py-2.5 px-3">
                            <Badge
                              variant={
                                onu.healthBucket === 'stable'
                                  ? 'success'
                                  : onu.healthBucket === 'warning'
                                  ? 'warning'
                                  : onu.healthBucket === 'overpowered'
                                  ? 'info'
                                  : 'danger'
                              }
                              dot
                            >
                              {onu.status === 'los'
                                ? 'LOS (Fiber Cut)'
                                : onu.status === 'dying_gasp'
                                ? 'Dying-Gasp'
                                : onu.status === 'online'
                                ? 'ONLINE'
                                : 'OFFLINE'}
                            </Badge>
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono">
                            <div
                              className={`font-semibold ${
                                onu.healthBucket === 'critical'
                                  ? 'text-rose-700'
                                  : onu.healthBucket === 'warning'
                                  ? 'text-amber-700'
                                  : onu.healthBucket === 'overpowered'
                                  ? 'text-brand-700'
                                  : 'text-emerald-700'
                              }`}
                            >
                              {onu.rxPowerDbm !== null ? `${onu.rxPowerDbm} dBm` : <span className="text-slate-400">Unavailable</span>}
                            </div>
                            {onu.txPowerDbm !== null && (
                              <div className="text-xs text-slate-500">Tx: {onu.txPowerDbm} dBm</div>
                            )}
                            {(onu.opticalTempC != null || onu.opticalVoltageV != null || onu.laserBiasMa != null) && (
                              <div className="text-2xs text-slate-500">
                                {onu.opticalTempC != null ? `${onu.opticalTempC}°C ` : ''}
                                {onu.opticalVoltageV != null ? `${onu.opticalVoltageV}V ` : ''}
                                {onu.laserBiasMa != null ? `${onu.laserBiasMa}mA` : ''}
                              </div>
                            )}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono text-xs">
                            <div>
                              {onu.distanceMeters ? (
                                <span className="inline-flex items-center px-2.5 py-1 rounded-md bg-emerald-50 border border-emerald-300 text-emerald-700 text-sm font-semibold">
                                  {onu.distanceMeters >= 1000
                                    ? `${onu.distanceMeters} m (${(onu.distanceMeters / 1000).toFixed(2)} km)`
                                    : `${onu.distanceMeters} m`}
                                </span>
                              ) : (
                                <span className="text-slate-400">Unavailable</span>
                              )}
                            </div>
                            {onu.rttTimeQuanta ? (
                              <div className="text-xs font-semibold text-emerald-700 mt-0.5">RTT: {onu.rttTimeQuanta} TQ</div>
                            ) : null}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono text-xs">
                            <div className="inline-flex items-center text-emerald-700 font-semibold">
                              <ArrowDown className="w-3 h-3 mr-0.5" />
                              {onu.rxMbps.toFixed(2)} Mbps
                            </div>
                            <div className="inline-flex items-center text-brand-700 font-semibold ml-2">
                              <ArrowUp className="w-3 h-3 mr-0.5" />
                              {onu.txMbps.toFixed(2)} Mbps
                            </div>
                            {((onu.inOctets || 0) > 0 || (onu.outOctets || 0) > 0) && (
                              <div className="text-2xs text-slate-500 mt-0.5">
                                Total: {formatBytesShort(onu.inOctets)} / {formatBytesShort(onu.outOctets)}
                              </div>
                            )}
                          </td>
                          <td className="py-2.5 pl-3 text-xs">
                            <div className="flex flex-wrap items-center gap-1.5">
                              {onu.tr069Linked && <Badge variant="purple">TR-069</Badge>}
                              {onu.customerName ? (
                                <span className="font-semibold text-slate-900">
                                  {onu.customerName}
                                  {onu.customerPhone ? ` (${onu.customerPhone})` : ''}
                                </span>
                              ) : (
                                <span className="text-slate-400">No customer linked</span>
                              )}
                            </div>
                            {(onu.fatBoxName || onu.splitterName || (onu.gpsLat && onu.gpsLng)) && (
                              <div className="flex flex-wrap items-center gap-2 mt-0.5 text-xs text-slate-500">
                                {onu.fatBoxName && <span>FAT: {onu.fatBoxName}</span>}
                                {onu.splitterName && <span>Splitter: {onu.splitterName}</span>}
                                {onu.fiberCoreColor && <span>Core: {onu.fiberCoreColor}</span>}
                                {onu.gpsLat && onu.gpsLng && (
                                  <a
                                    href={`https://maps.google.com/?q=${onu.gpsLat},${onu.gpsLng}`}
                                    target="_blank"
                                    rel="noreferrer"
                                    className="inline-flex items-center text-brand-600 hover:underline"
                                  >
                                    <MapPin className="w-3 h-3 mr-0.5" />
                                    Maps
                                    <ExternalLink className="w-2.5 h-2.5 ml-0.5" />
                                  </a>
                                )}
                              </div>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </>
        )}
      </div>
    </Shell>
  );
};
