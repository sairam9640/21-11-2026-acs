import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  Bell,
  CheckCircle2,
  Copy,
  Cpu,
  Download,
  Lock,
  Network,
  Plus,
  Radio,
  RefreshCw,
  Router,
  Server,
  ShieldCheck,
  Terminal,
  Thermometer,
  Trash2,
  WifiOff,
  Zap,
} from 'lucide-react';
import { Shell } from '../../components/layout/Shell.js';
import { Badge } from '../../components/ui/Badge.js';
import { Button, Input } from '../../components/ui/Button.js';
import { Modal } from '../../components/ui/Modal.js';
import { Tabs } from '../../components/ui/Tabs.js';
import { api } from '../../services/api.js';

interface SnmpInterface {
  ifIndex: number;
  name: string;
  descr?: string;
  alias?: string;
  adminStatus: 'up' | 'down' | 'testing';
  operStatus: 'up' | 'down' | 'unknown';
  speedMbps: number;
  rxMbps: number;
  txMbps: number;
  rxErrors: number;
  txErrors: number;
  isPonPort?: boolean;
  isUplink?: boolean;
  ponOpticalTxDbm?: number | null;
  activeOnuCount?: number;
  totalOnuCount?: number;
}

interface SnmpOnuSnapshot {
  ponPort: string;
  onuIndex: string;
  serialNumber?: string;
  macAddress?: string;
  rxPowerDbm?: number | null;
  txPowerDbm?: number | null;
  status: 'online' | 'los' | 'dying_gasp' | 'offline';
  distanceMeters?: number;
}

interface SnmpTargetItem {
  _id: string;
  oltId?: string;
  name: string;
  deviceRole: 'OLT' | 'CORE_ROUTER' | 'SWITCH' | 'BNG_MIKROTIK' | 'OTHER';
  vendor: string;
  ipAddress: string;
  snmpPort: number;
  collectionMode: 'DIRECT_POLL' | 'LOCAL_AGENT';
  snmpVersion: 'v1' | 'v2c' | 'v3';
  strictReadOnly: boolean;
  pollIntervalSeconds: number;
  enabled: boolean;
  locationName?: string;
  status: 'online' | 'degraded' | 'offline' | 'pending';
  lastPolledAt?: string;
  lastPollDurationMs?: number;
  lastError?: string | null;
  systemSummary?: {
    sysName?: string;
    sysDescr?: string;
    sysLocation?: string;
    sysUpTimeSeconds?: number;
    cpuPercent?: number | null;
    memoryPercent?: number | null;
    temperatureC?: number | null;
  };
  interfaces: SnmpInterface[];
  onuOpticalSnapshot: SnmpOnuSnapshot[];
}

interface SnmpAlarmItem {
  _id: string;
  targetId?: string;
  sourceIp: string;
  targetName: string;
  severity: 'info' | 'warning' | 'major' | 'critical';
  eventType: string;
  interfaceName?: string;
  areaTag?: string;
  splitterOrFatName?: string;
  affectedCount?: number;
  message: string;
  acknowledged: boolean;
  createdAt: string;
}

interface FiberOutageCluster {
  groupKey: string;
  nodeType: 'FAT_BOX' | 'SPLITTER' | 'PON_PORT';
  nodeName: string;
  areaLabel: string;
  customers: Array<{
    id: string;
    name: string;
    accountNumber: string;
    serial: string;
    status: string;
    rxDbm?: number;
  }>;
}

function formatUptime(seconds?: number): string {
  if (!seconds || seconds <= 0) return '—';
  const d = Math.floor(seconds / 86400);
  const h = Math.floor((seconds % 86400) / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  if (d > 0) return `${d}d ${h}h ${m}m`;
  if (h > 0) return `${h}h ${m}m`;
  return `${m}m`;
}

export const SnmpMonitoringPage: React.FC = () => {
  const [targets, setTargets] = useState<SnmpTargetItem[]>([]);
  const [summary, setSummary] = useState({
    totalTargets: 0,
    onlineTargets: 0,
    offlineTargets: 0,
    totalRxMbps: 0,
    totalTxMbps: 0,
    activeAlarmsCount: 0,
  });
  const [alarms, setAlarms] = useState<SnmpAlarmItem[]>([]);
  const [outages, setOutages] = useState<FiberOutageCluster[]>([]);
  const [olts, setOlts] = useState<any[]>([]);

  const [selectedTargetId, setSelectedTargetId] = useState<string>('');
  const [activeTab, setActiveTab] = useState<'interfaces' | 'optical' | 'outages' | 'alarms'>('interfaces');
  const [ifFilter, setIfFilter] = useState('');
  const [onlyUnacked, setOnlyUnacked] = useState(false);

  const [isLoading, setIsLoading] = useState(true);
  const [isPolling, setIsPolling] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  // Add Device Modal State
  const [isAddOpen, setIsAddOpen] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [form, setForm] = useState({
    name: '',
    deviceRole: 'OLT',
    vendor: 'SYROTECH',
    ipAddress: '',
    snmpPort: 161,
    collectionMode: 'DIRECT_POLL',
    snmpVersion: 'v2c',
    readOnlyCommunity: 'public',
    v3Username: '',
    v3AuthProtocol: 'sha',
    v3AuthKey: '',
    v3PrivProtocol: 'des',
    v3PrivKey: '',
    pollIntervalSeconds: 60,
    locationName: '',
    oltId: '',
  });

  // Agent Script Modal State
  const [agentModal, setAgentModal] = useState<{
    open: boolean;
    targetName: string;
    filename: string;
    ingestUrl: string;
    agentToken: string;
    script: string;
  }>({
    open: false,
    targetName: '',
    filename: '',
    ingestUrl: '',
    agentToken: '',
    script: '',
  });

  const showToast = (msg: string) => {
    setToastMsg(msg);
    setTimeout(() => setToastMsg(null), 4500);
  };

  const loadAll = useCallback(async (silent = false) => {
    if (!silent) setIsLoading(true);
    setErrorMsg(null);
    try {
      const [targetsRes, alarmsRes, outagesRes, oltsRes] = await Promise.all([
        api.getSnmpTargets(),
        api.getSnmpAlarms(),
        api.getSnmpFiberOutages(),
        api.getSnmpOlts().catch(() => ({ olts: [] })),
      ]);

      const nextTargets: SnmpTargetItem[] = targetsRes?.targets || [];
      setTargets(nextTargets);
      if (targetsRes?.summary) setSummary(targetsRes.summary);
      setAlarms(alarmsRes?.alarms || []);
      setOutages(outagesRes?.outages || []);
      setOlts(oltsRes?.olts || []);

      setSelectedTargetId((prev) => {
        if (prev && nextTargets.some((t) => t._id === prev)) return prev;
        return nextTargets[0]?._id || '';
      });
    } catch (err: any) {
      setErrorMsg(err?.message || 'Failed to load SNMP NMS data');
    } finally {
      if (!silent) setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    loadAll(false);
    const interval = setInterval(() => loadAll(true), 15000);
    return () => clearInterval(interval);
  }, [loadAll]);

  const selectedTarget = useMemo(
    () => targets.find((t) => t._id === selectedTargetId) || targets[0] || null,
    [targets, selectedTargetId]
  );

  const filteredInterfaces = useMemo(() => {
    if (!selectedTarget) return [];
    const q = ifFilter.trim().toLowerCase();
    const list = [...(selectedTarget.interfaces || [])];
    list.sort((a, b) => {
      const trafficA = (a.rxMbps || 0) + (a.txMbps || 0);
      const trafficB = (b.rxMbps || 0) + (b.txMbps || 0);
      if (trafficB !== trafficA) return trafficB - trafficA;
      return a.ifIndex - b.ifIndex;
    });
    if (!q) return list;
    return list.filter(
      (i) =>
        i.name.toLowerCase().includes(q) ||
        (i.descr || '').toLowerCase().includes(q) ||
        (i.alias || '').toLowerCase().includes(q)
    );
  }, [selectedTarget, ifFilter]);

  const visibleAlarms = useMemo(
    () => (onlyUnacked ? alarms.filter((a) => !a.acknowledged) : alarms),
    [alarms, onlyUnacked]
  );

  const handlePollNow = async () => {
    if (!selectedTarget) return;
    setIsPolling(true);
    try {
      const res = await api.pollSnmpTarget(selectedTarget._id);
      if (res?.mode === 'LOCAL_AGENT') {
        showToast(res.message);
      } else if (res?.success) {
        showToast(`Polled ${selectedTarget.name} (Read-Only) successfully.`);
      } else {
        showToast(`Poll warning: ${res?.error || 'Device unreachable'}`);
      }
      await loadAll(true);
    } catch (err: any) {
      showToast(err?.message || 'SNMP poll failed');
    } finally {
      setIsPolling(false);
    }
  };

  const handleOpenAgentScript = async (target: SnmpTargetItem) => {
    try {
      const res = await api.getSnmpAgentScript(target._id);
      setAgentModal({
        open: true,
        targetName: target.name,
        filename: res.filename,
        ingestUrl: res.ingestUrl,
        agentToken: res.agentToken,
        script: res.script,
      });
    } catch (err: any) {
      showToast(err?.message || 'Failed to load Local Agent script');
    }
  };

  const handleDownloadAgentScript = () => {
    const blob = new Blob([agentModal.script], { type: 'application/javascript;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = agentModal.filename || 'snmp-agent.js';
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleCreateTarget = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSaving(true);
    try {
      const res = await api.createSnmpTarget({
        ...form,
        snmpPort: Number(form.snmpPort) || 161,
        pollIntervalSeconds: Number(form.pollIntervalSeconds) || 60,
        oltId: form.oltId || undefined,
      });
      setIsAddOpen(false);
      setForm({
        ...form,
        name: '',
        ipAddress: '',
        locationName: '',
        oltId: '',
      });
      if (res?.target?._id) setSelectedTargetId(res.target._id);
      showToast('Read-Only SNMP device added.');
      await loadAll(true);
    } catch (err: any) {
      showToast(err?.message || 'Failed to add SNMP device');
    } finally {
      setIsSaving(false);
    }
  };

  const handleDeleteTarget = async (target: SnmpTargetItem) => {
    if (!window.confirm(`Remove SNMP monitor target "${target.name}" (${target.ipAddress})?`)) return;
    try {
      await api.deleteSnmpTarget(target._id);
      showToast(`Removed ${target.name}.`);
      await loadAll(true);
    } catch (err: any) {
      showToast(err?.message || 'Delete failed');
    }
  };

  const handleAcknowledgeAlarm = async (alarmId: string) => {
    try {
      await api.acknowledgeSnmpAlarm(alarmId);
      await loadAll(true);
    } catch (err: any) {
      showToast(err?.message || 'Failed to acknowledge alarm');
    }
  };

  return (
    <Shell
      portalType="operator"
      title="SNMP & OLT Network Monitor (Read-Only)"
      breadcrumbs={[{ label: 'Network' }, { label: 'SNMP & OLT Monitor' }]}
      primaryAction={
        <div className="flex items-center space-x-2">
          <Badge variant="success" dot>
            <span className="inline-flex items-center space-x-1">
              <Lock className="w-3 h-3" />
              <span>Strict Read-Only (No SNMP SET)</span>
            </span>
          </Badge>
          <Button variant="secondary" size="sm" icon={RefreshCw} onClick={() => loadAll(false)}>
            Refresh
          </Button>
          <Button variant="primary" size="sm" icon={Plus} onClick={() => setIsAddOpen(true)}>
            Add OLT / Switch
          </Button>
        </div>
      }
    >
      <div className="space-y-5">
        {toastMsg && (
          <div className="flex items-center justify-between px-4 py-2.5 rounded-xl bg-[#EFF6FF] border border-[#BFDBFE] text-sm text-[#1D4ED8]">
            <span>{toastMsg}</span>
            <button onClick={() => setToastMsg(null)} className="text-xs font-semibold hover:underline">
              Dismiss
            </button>
          </div>
        )}

        {errorMsg && (
          <div className="px-4 py-3 rounded-xl bg-[#FEF2F2] border border-[#FECACA] text-sm text-[#B91C1C]">
            {errorMsg}
          </div>
        )}

        {/* KPI Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="bg-white border border-[#E2E8F0] rounded-xl p-4 shadow-2xs">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-wider text-[#64748B]">
                Monitored Devices
              </span>
              <Server className="w-4 h-4 text-[#1677FF]" />
            </div>
            <div className="mt-2 flex items-baseline space-x-2">
              <span className="text-2xl font-bold text-[#0F172A]">{summary.onlineTargets}</span>
              <span className="text-sm text-[#64748B]">/ {summary.totalTargets} Online</span>
            </div>
            <div className="mt-1 text-xs text-[#64748B]">
              {summary.offlineTargets > 0 ? (
                <span className="text-[#B91C1C] font-medium">{summary.offlineTargets} Offline / Unreachable</span>
              ) : (
                <span className="text-[#047857]">All registered targets healthy</span>
              )}
            </div>
          </div>

          <div className="bg-white border border-[#E2E8F0] rounded-xl p-4 shadow-2xs">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-wider text-[#64748B]">
                Live Aggregate Traffic
              </span>
              <Activity className="w-4 h-4 text-[#10B981]" />
            </div>
            <div className="mt-2 flex items-center space-x-3">
              <span className="inline-flex items-center text-lg font-bold text-[#0F172A]">
                <ArrowDown className="w-4 h-4 text-[#10B981] mr-1" />
                {summary.totalRxMbps.toFixed(1)} Mbps
              </span>
              <span className="inline-flex items-center text-lg font-bold text-[#0F172A]">
                <ArrowUp className="w-4 h-4 text-[#1677FF] mr-1" />
                {summary.totalTxMbps.toFixed(1)} Mbps
              </span>
            </div>
            <div className="mt-1 text-xs text-[#64748B]">64-bit ifHCIn/OutOctets real-time rate</div>
          </div>

          <div className="bg-white border border-[#E2E8F0] rounded-xl p-4 shadow-2xs">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-wider text-[#64748B]">
                Active Port / LOS Alarms
              </span>
              <Bell className="w-4 h-4 text-[#F59E0B]" />
            </div>
            <div className="mt-2 flex items-baseline space-x-2">
              <span className="text-2xl font-bold text-[#0F172A]">{summary.activeAlarmsCount}</span>
              <span className="text-xs text-[#64748B]">Unacknowledged</span>
            </div>
            <div className="mt-1 text-xs text-[#64748B]">Link-Down, PON LOS &amp; Dying-Gasp traps</div>
          </div>

          <div className="bg-white border border-[#E2E8F0] rounded-xl p-4 shadow-2xs">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-wider text-[#64748B]">
                Fiber Splitter Outages
              </span>
              <AlertTriangle className="w-4 h-4 text-[#EF4444]" />
            </div>
            <div className="mt-2 flex items-baseline space-x-2">
              <span className="text-2xl font-bold text-[#0F172A]">{outages.length}</span>
              <span className="text-xs text-[#64748B]">Area Clusters</span>
            </div>
            <div className="mt-1 text-xs text-[#64748B]">FAT Box / Splitter / PON customer localization</div>
          </div>
        </div>

        {/* Main Workspace Split */}
        {isLoading ? (
          <div className="bg-white border border-[#E2E8F0] rounded-xl p-12 text-center text-sm text-[#64748B]">
            Loading tenant SNMP telemetry...
          </div>
        ) : targets.length === 0 ? (
          <div className="bg-white border border-[#E2E8F0] rounded-xl p-10 text-center space-y-3">
            <div className="mx-auto w-12 h-12 rounded-2xl bg-[#EFF6FF] flex items-center justify-center text-[#1677FF]">
              <Radio className="w-6 h-6" />
            </div>
            <h3 className="text-base font-semibold text-[#0F172A]">No SNMP Devices Registered Yet</h3>
            <p className="text-sm text-[#64748B] max-w-lg mx-auto">
              Add your OLT (Syrotech, V-SOL, Huawei, ZTE, BDCOM) or MikroTik/Switch in strict Read-Only mode. Supports
              both Public/VPN polling and Private-LAN Local Agents for NAT networks.
            </p>
            <Button variant="primary" icon={Plus} onClick={() => setIsAddOpen(true)}>
              Add Read-Only SNMP Target
            </Button>
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            {/* Left Device List */}
            <div className="lg:col-span-4 space-y-3">
              <div className="bg-white border border-[#E2E8F0] rounded-xl p-3 space-y-2">
                <div className="px-1 py-1 flex items-center justify-between">
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-[#64748B]">
                    OLT &amp; Switch Inventory ({targets.length})
                  </h3>
                  <ShieldCheck className="w-4 h-4 text-[#10B981]" />
                </div>

                <div className="space-y-2 max-h-[560px] overflow-y-auto">
                  {targets.map((t) => {
                    const isSelected = selectedTarget?._id === t._id;
                    const rx = (t.interfaces || []).reduce((s, i) => s + (i.rxMbps || 0), 0);
                    const tx = (t.interfaces || []).reduce((s, i) => s + (i.txMbps || 0), 0);
                    return (
                      <button
                        key={t._id}
                        onClick={() => setSelectedTargetId(t._id)}
                        className={`w-full text-left p-3 rounded-xl border transition ${
                          isSelected
                            ? 'bg-[#EFF6FF] border-[#1677FF] shadow-2xs'
                            : 'bg-white border-[#E2E8F0] hover:bg-[#F8FAFC]'
                        }`}
                      >
                        <div className="flex items-start justify-between">
                          <div>
                            <div className="flex items-center space-x-2">
                              <span className="font-semibold text-sm text-[#0F172A]">{t.name}</span>
                              <Badge variant="neutral">{t.vendor}</Badge>
                            </div>
                            <div className="text-xs text-[#64748B] mt-0.5 font-mono">
                              {t.ipAddress}:{t.snmpPort} • {t.snmpVersion.toUpperCase()}
                            </div>
                          </div>
                          <Badge
                            variant={
                              t.status === 'online'
                                ? 'success'
                                : t.status === 'degraded'
                                ? 'warning'
                                : t.status === 'offline'
                                ? 'danger'
                                : 'info'
                            }
                            dot
                          >
                            {t.status}
                          </Badge>
                        </div>

                        <div className="mt-2.5 flex items-center justify-between text-xs text-[#475569]">
                          <span>
                            {t.collectionMode === 'LOCAL_AGENT' ? 'Private LAN Agent' : 'Direct Poll'}
                          </span>
                          <span className="font-medium">
                            ↓ {rx.toFixed(1)} / ↑ {tx.toFixed(1)} Mbps
                          </span>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* Right Telemetry Workspace */}
            <div className="lg:col-span-8 space-y-4">
              {selectedTarget && (
                <div className="bg-white border border-[#E2E8F0] rounded-xl p-4 space-y-4">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <div className="flex items-center space-x-2">
                        <Router className="w-5 h-5 text-[#1677FF]" />
                        <h2 className="text-lg font-bold text-[#0F172A]">{selectedTarget.name}</h2>
                        <Badge variant="purple">{selectedTarget.deviceRole}</Badge>
                        <Badge variant="success">Read-Only</Badge>
                      </div>
                      <p className="text-xs text-[#64748B] mt-1">
                        {selectedTarget.systemSummary?.sysDescr || `${selectedTarget.vendor} @ ${selectedTarget.ipAddress}`}
                        {selectedTarget.locationName ? ` • Area: ${selectedTarget.locationName}` : ''}
                      </p>
                      {selectedTarget.lastError && (
                        <p className="text-xs text-[#B91C1C] mt-1">Last Error: {selectedTarget.lastError}</p>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <Button
                        size="sm"
                        variant="outline"
                        icon={Terminal}
                        onClick={() => handleOpenAgentScript(selectedTarget)}
                      >
                        Local Agent Script
                      </Button>
                      <Button
                        size="sm"
                        variant="primary"
                        icon={RefreshCw}
                        isLoading={isPolling}
                        onClick={handlePollNow}
                      >
                        Poll Now
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        icon={Trash2}
                        onClick={() => handleDeleteTarget(selectedTarget)}
                      >
                        Remove
                      </Button>
                    </div>
                  </div>

                  {/* System Health Pills */}
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-1">
                    <div className="bg-[#F8FAFC] border border-[#E2E8F0] rounded-lg px-3 py-2">
                      <div className="flex items-center text-xs text-[#64748B] space-x-1">
                        <Cpu className="w-3.5 h-3.5" />
                        <span>CPU Load</span>
                      </div>
                      <div className="text-sm font-bold text-[#0F172A] mt-0.5">
                        {selectedTarget.systemSummary?.cpuPercent != null
                          ? `${selectedTarget.systemSummary.cpuPercent}%`
                          : 'N/A'}
                      </div>
                    </div>

                    <div className="bg-[#F8FAFC] border border-[#E2E8F0] rounded-lg px-3 py-2">
                      <div className="flex items-center text-xs text-[#64748B] space-x-1">
                        <Thermometer className="w-3.5 h-3.5" />
                        <span>Temperature</span>
                      </div>
                      <div className="text-sm font-bold text-[#0F172A] mt-0.5">
                        {selectedTarget.systemSummary?.temperatureC != null
                          ? `${selectedTarget.systemSummary.temperatureC} °C`
                          : 'N/A'}
                      </div>
                    </div>

                    <div className="bg-[#F8FAFC] border border-[#E2E8F0] rounded-lg px-3 py-2">
                      <div className="flex items-center text-xs text-[#64748B] space-x-1">
                        <Zap className="w-3.5 h-3.5" />
                        <span>System Uptime</span>
                      </div>
                      <div className="text-sm font-bold text-[#0F172A] mt-0.5">
                        {formatUptime(selectedTarget.systemSummary?.sysUpTimeSeconds)}
                      </div>
                    </div>

                    <div className="bg-[#F8FAFC] border border-[#E2E8F0] rounded-lg px-3 py-2">
                      <div className="flex items-center text-xs text-[#64748B] space-x-1">
                        <Network className="w-3.5 h-3.5" />
                        <span>Last Snapshot</span>
                      </div>
                      <div className="text-xs font-semibold text-[#0F172A] mt-1">
                        {selectedTarget.lastPolledAt
                          ? new Date(selectedTarget.lastPolledAt).toLocaleTimeString()
                          : 'Awaiting first poll'}
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {/* Sub-Navigation Tabs */}
              <div className="bg-white border border-[#E2E8F0] rounded-xl overflow-hidden">
                <Tabs
                  activeTab={activeTab}
                  onChange={(id) => setActiveTab(id as any)}
                  tabs={[
                    {
                      id: 'interfaces',
                      label: 'Port Traffic & Interfaces',
                      count: selectedTarget?.interfaces?.length || 0,
                      icon: Activity,
                    },
                    {
                      id: 'optical',
                      label: 'ONU Optical Power',
                      count: selectedTarget?.onuOpticalSnapshot?.length || 0,
                      icon: Radio,
                    },
                    {
                      id: 'outages',
                      label: 'Fiber / Splitter Outages',
                      count: outages.length,
                      icon: WifiOff,
                    },
                    {
                      id: 'alarms',
                      label: 'Port-Down & Trap Alarms',
                      count: alarms.filter((a) => !a.acknowledged).length,
                      icon: Bell,
                    },
                  ]}
                />

                <div className="p-4">
                  {/* TAB 1: Port Traffic & Interfaces */}
                  {activeTab === 'interfaces' && (
                    <div className="space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="w-64">
                          <Input
                            placeholder="Filter interface (e.g. pon, sfp, ether)..."
                            value={ifFilter}
                            onChange={(e) => setIfFilter(e.target.value)}
                          />
                        </div>
                        <span className="text-xs text-[#64748B]">
                          Sorted by highest live traffic • 64-bit IF-MIB counters
                        </span>
                      </div>

                      {filteredInterfaces.length === 0 ? (
                        <div className="py-10 text-center text-sm text-[#64748B]">
                          No interface snapshots available yet. Run <strong>Poll Now</strong> or start the Local Agent.
                        </div>
                      ) : (
                        <div className="overflow-x-auto">
                          <table className="w-full text-sm">
                            <thead>
                              <tr className="border-b border-[#E2E8F0] text-left text-xs font-semibold text-[#64748B]">
                                <th className="py-2 pr-3">Interface</th>
                                <th className="py-2 px-3">Role</th>
                                <th className="py-2 px-3">State</th>
                                <th className="py-2 px-3">Speed</th>
                                <th className="py-2 px-3 text-right">Download (Rx)</th>
                                <th className="py-2 px-3 text-right">Upload (Tx)</th>
                                <th className="py-2 pl-3 text-right">Errors (Rx/Tx)</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-[#F1F5F9]">
                              {filteredInterfaces.map((inf) => (
                                <tr key={`${inf.ifIndex}-${inf.name}`} className="hover:bg-[#F8FAFC]">
                                  <td className="py-2.5 pr-3">
                                    <div className="font-semibold text-[#0F172A]">{inf.name}</div>
                                    {(inf.alias || inf.descr) && (
                                      <div className="text-xs text-[#64748B] truncate max-w-[220px]">
                                        {inf.alias || inf.descr}
                                      </div>
                                    )}
                                  </td>
                                  <td className="py-2.5 px-3">
                                    {inf.isPonPort ? (
                                      <Badge variant="purple">PON Port</Badge>
                                    ) : inf.isUplink ? (
                                      <Badge variant="info">Uplink</Badge>
                                    ) : (
                                      <Badge variant="neutral">Ethernet</Badge>
                                    )}
                                  </td>
                                  <td className="py-2.5 px-3">
                                    <Badge variant={inf.operStatus === 'up' ? 'success' : 'danger'} dot>
                                      {inf.operStatus.toUpperCase()}
                                    </Badge>
                                  </td>
                                  <td className="py-2.5 px-3 text-xs text-[#475569]">{inf.speedMbps} Mbps</td>
                                  <td className="py-2.5 px-3 text-right font-mono font-semibold text-[#047857]">
                                    {inf.rxMbps.toFixed(2)} Mbps
                                  </td>
                                  <td className="py-2.5 px-3 text-right font-mono font-semibold text-[#1D4ED8]">
                                    {inf.txMbps.toFixed(2)} Mbps
                                  </td>
                                  <td className="py-2.5 pl-3 text-right text-xs text-[#64748B]">
                                    {inf.rxErrors} / {inf.txErrors}
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      )}
                    </div>
                  )}

                  {/* TAB 2: ONU Optical Power */}
                  {activeTab === 'optical' && (
                    <div>
                      {(selectedTarget?.onuOpticalSnapshot || []).length === 0 ? (
                        <div className="py-10 text-center text-sm text-[#64748B]">
                          ONU SNMP optical table is empty for this device. Syrotech/VSOL/Huawei OLTs on Private LAN
                          populate live ONU Rx/Tx power &amp; LOS / Dying-Gasp via the Local Agent or TR-069 optical
                          snapshots.
                        </div>
                      ) : (
                        <div className="overflow-x-auto">
                          <table className="w-full text-sm">
                            <thead>
                              <tr className="border-b border-[#E2E8F0] text-left text-xs font-semibold text-[#64748B]">
                                <th className="py-2 pr-3">PON Port / Index</th>
                                <th className="py-2 px-3">Serial / MAC</th>
                                <th className="py-2 px-3">Status</th>
                                <th className="py-2 px-3 text-right">Rx Power (dBm)</th>
                                <th className="py-2 px-3 text-right">Tx Power (dBm)</th>
                                <th className="py-2 pl-3 text-right">Distance</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-[#F1F5F9]">
                              {selectedTarget?.onuOpticalSnapshot.map((onu, idx) => {
                                const rx = onu.rxPowerDbm;
                                const powerBad = rx !== null && rx !== undefined && (rx < -27 || rx > -8);
                                return (
                                  <tr key={`${onu.ponPort}-${onu.onuIndex}-${idx}`} className="hover:bg-[#F8FAFC]">
                                    <td className="py-2.5 pr-3 font-medium text-[#0F172A]">
                                      {onu.ponPort} / ONU-{onu.onuIndex}
                                    </td>
                                    <td className="py-2.5 px-3 font-mono text-xs text-[#475569]">
                                      {onu.serialNumber || onu.macAddress || '—'}
                                    </td>
                                    <td className="py-2.5 px-3">
                                      <Badge
                                        variant={
                                          onu.status === 'online'
                                            ? 'success'
                                            : onu.status === 'dying_gasp'
                                            ? 'warning'
                                            : 'danger'
                                        }
                                        dot
                                      >
                                        {onu.status === 'los'
                                          ? 'LOS (Fiber Cut)'
                                          : onu.status === 'dying_gasp'
                                          ? 'Dying-Gasp (Power Cut)'
                                          : onu.status.toUpperCase()}
                                      </Badge>
                                    </td>
                                    <td
                                      className={`py-2.5 px-3 text-right font-mono font-semibold ${
                                        powerBad ? 'text-[#B91C1C]' : 'text-[#047857]'
                                      }`}
                                    >
                                      {rx !== null && rx !== undefined ? `${rx} dBm` : '—'}
                                    </td>
                                    <td className="py-2.5 px-3 text-right font-mono text-xs text-[#475569]">
                                      {onu.txPowerDbm !== null && onu.txPowerDbm !== undefined
                                        ? `${onu.txPowerDbm} dBm`
                                        : '—'}
                                    </td>
                                    <td className="py-2.5 pl-3 text-right text-xs text-[#64748B]">
                                      {onu.distanceMeters ? `${onu.distanceMeters} m` : '—'}
                                    </td>
                                  </tr>
                                );
                              })}
                            </tbody>
                          </table>
                        </div>
                      )}
                    </div>
                  )}

                  {/* TAB 3: Fiber Mapping Area / Splitter Outage Radar */}
                  {activeTab === 'outages' && (
                    <div className="space-y-3">
                      <div className="flex items-center justify-between">
                        <p className="text-xs text-[#64748B]">
                          Groups offline or critical-optical customers by FAT Box, Splitter, or PON Port to pinpoint
                          exact area fiber cuts.
                        </p>
                        <Button size="sm" variant="secondary" icon={RefreshCw} onClick={() => loadAll(true)}>
                          Re-Correlate
                        </Button>
                      </div>

                      {outages.length === 0 ? (
                        <div className="py-10 text-center text-sm text-[#047857] bg-[#ECFDF5] rounded-xl border border-[#A7F3D0]">
                          Zero multi-customer FAT Box / Splitter outages detected across your tenant Fiber Mapping!
                        </div>
                      ) : (
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                          {outages.map((outage) => (
                            <div
                              key={outage.groupKey}
                              className="border border-[#FECACA] bg-[#FEF2F2]/60 rounded-xl p-4 space-y-2"
                            >
                              <div className="flex items-start justify-between">
                                <div>
                                  <div className="flex items-center space-x-2">
                                    <Badge variant="danger">{outage.nodeType}</Badge>
                                    <span className="font-bold text-sm text-[#0F172A]">{outage.nodeName}</span>
                                  </div>
                                  <div className="text-xs text-[#64748B] mt-0.5">{outage.areaLabel}</div>
                                </div>
                                <Badge variant="danger">{outage.customers.length} Customers Down</Badge>
                              </div>
                              <div className="space-y-1 max-h-36 overflow-y-auto pt-1">
                                {outage.customers.map((c, idx) => (
                                  <div
                                    key={`${c.serial}-${idx}`}
                                    className="flex items-center justify-between text-xs bg-white px-2.5 py-1.5 rounded-lg border border-[#E2E8F0]"
                                  >
                                    <div>
                                      <span className="font-semibold text-[#0F172A]">{c.name}</span>
                                      <span className="text-[#64748B] ml-1.5">({c.accountNumber})</span>
                                    </div>
                                    <span className="font-mono text-[#B91C1C]">
                                      {c.rxDbm !== undefined ? `${c.rxDbm} dBm` : c.status.toUpperCase()}
                                    </span>
                                  </div>
                                ))}
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}

                  {/* TAB 4: Port-Down & Trap Alarms */}
                  {activeTab === 'alarms' && (
                    <div className="space-y-3">
                      <div className="flex items-center justify-between">
                        <label className="inline-flex items-center space-x-2 text-xs text-[#334155] cursor-pointer">
                          <input
                            type="checkbox"
                            checked={onlyUnacked}
                            onChange={(e) => setOnlyUnacked(e.target.checked)}
                            className="rounded border-[#CBD5E1]"
                          />
                          <span>Show unacknowledged alarms only</span>
                        </label>
                        <span className="text-xs text-[#64748B]">{visibleAlarms.length} events</span>
                      </div>

                      {visibleAlarms.length === 0 ? (
                        <div className="py-10 text-center text-sm text-[#64748B]">No SNMP trap/port alarms recorded.</div>
                      ) : (
                        <div className="space-y-2 max-h-[420px] overflow-y-auto">
                          {visibleAlarms.map((alarm) => (
                            <div
                              key={alarm._id}
                              className={`flex flex-wrap items-center justify-between gap-3 p-3 rounded-xl border ${
                                alarm.acknowledged
                                  ? 'bg-[#F8FAFC] border-[#E2E8F0] opacity-75'
                                  : 'bg-white border-[#FECACA]'
                              }`}
                            >
                              <div className="space-y-1">
                                <div className="flex flex-wrap items-center gap-2">
                                  <Badge
                                    variant={
                                      alarm.severity === 'critical'
                                        ? 'danger'
                                        : alarm.severity === 'major' || alarm.severity === 'warning'
                                        ? 'warning'
                                        : 'info'
                                    }
                                  >
                                    {alarm.eventType}
                                  </Badge>
                                  <span className="text-sm font-semibold text-[#0F172A]">{alarm.targetName}</span>
                                  {alarm.interfaceName && (
                                    <span className="text-xs font-mono text-[#64748B]">[{alarm.interfaceName}]</span>
                                  )}
                                  {alarm.areaTag && <span className="text-xs text-[#64748B]">• {alarm.areaTag}</span>}
                                </div>
                                <p className="text-xs text-[#334155]">{alarm.message}</p>
                                <div className="text-[11px] text-[#64748B]">
                                  {new Date(alarm.createdAt).toLocaleString()} • Source: {alarm.sourceIp}
                                </div>
                              </div>

                              <div>
                                {alarm.acknowledged ? (
                                  <span className="inline-flex items-center text-xs text-[#047857] font-medium">
                                    <CheckCircle2 className="w-4 h-4 mr-1" /> Acknowledged
                                  </span>
                                ) : (
                                  <Button
                                    size="sm"
                                    variant="secondary"
                                    onClick={() => handleAcknowledgeAlarm(alarm._id)}
                                  >
                                    Acknowledge
                                  </Button>
                                )}
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Add Read-Only SNMP Target Modal */}
      <Modal
        isOpen={isAddOpen}
        onClose={() => setIsAddOpen(false)}
        title="Add Strictly Read-Only SNMP Device"
        subtitle="Monitors CPU, Port Traffic Mbps, Link-Down Alarms & Fiber Optical Status with zero write access."
        maxWidth="lg"
      >
        <form onSubmit={handleCreateTarget} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Input
              label="Device Display Name"
              placeholder="e.g. Syrotech Main OLT - Madhapur"
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              required
            />
            <div>
              <label className="block text-xs font-semibold text-[#334155] mb-1.5">Device Role</label>
              <select
                value={form.deviceRole}
                onChange={(e) => setForm({ ...form, deviceRole: e.target.value })}
                className="w-full bg-white border border-[#CBD5E1] rounded-lg px-3 py-2 text-sm text-[#0F172A]"
              >
                <option value="OLT">OLT (GPON / EPON)</option>
                <option value="BNG_MIKROTIK">MikroTik / BNG</option>
                <option value="CORE_ROUTER">Core Router</option>
                <option value="SWITCH">Managed L2/L3 Switch</option>
                <option value="OTHER">Other SNMP Target</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-semibold text-[#334155] mb-1.5">Vendor</label>
              <select
                value={form.vendor}
                onChange={(e) => setForm({ ...form, vendor: e.target.value })}
                className="w-full bg-white border border-[#CBD5E1] rounded-lg px-3 py-2 text-sm text-[#0F172A]"
              >
                <option value="SYROTECH">Syrotech</option>
                <option value="VSOL">V-SOL</option>
                <option value="HUAWEI">Huawei</option>
                <option value="ZTE">ZTE</option>
                <option value="BDCOM">BDCOM</option>
                <option value="MIKROTIK">MikroTik</option>
                <option value="CISCO">Cisco</option>
                <option value="GENERIC">Generic MIB-II</option>
              </select>
            </div>
            <Input
              label="IP Address (Public, VPN or LAN)"
              placeholder="e.g. 192.168.10.2 or Public IP"
              value={form.ipAddress}
              onChange={(e) => setForm({ ...form, ipAddress: e.target.value })}
              required
            />
            <Input
              label="SNMP UDP Port"
              type="number"
              value={form.snmpPort}
              onChange={(e) => setForm({ ...form, snmpPort: Number(e.target.value) })}
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-[#334155] mb-1.5">Collection Architecture</label>
              <select
                value={form.collectionMode}
                onChange={(e) => setForm({ ...form, collectionMode: e.target.value })}
                className="w-full bg-white border border-[#CBD5E1] rounded-lg px-3 py-2 text-sm text-[#0F172A]"
              >
                <option value="DIRECT_POLL">Direct Server Poll (Public IP / WireGuard VPN)</option>
                <option value="LOCAL_AGENT">Private LAN Local Agent (Behind ISP NAT)</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#334155] mb-1.5">
                Link to Fiber GIS OLT (Optional)
              </label>
              <select
                value={form.oltId}
                onChange={(e) => setForm({ ...form, oltId: e.target.value })}
                className="w-full bg-white border border-[#CBD5E1] rounded-lg px-3 py-2 text-sm text-[#0F172A]"
              >
                <option value="">-- Standalone / Unlinked --</option>
                {olts.map((o: any) => (
                  <option key={o._id} value={o._id}>
                    {o.name} ({o.ipAddress || o.vendor})
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-semibold text-[#334155] mb-1.5">SNMP Version</label>
              <select
                value={form.snmpVersion}
                onChange={(e) => setForm({ ...form, snmpVersion: e.target.value })}
                className="w-full bg-white border border-[#CBD5E1] rounded-lg px-3 py-2 text-sm text-[#0F172A]"
              >
                <option value="v2c">SNMP v2c (64-bit Recommended)</option>
                <option value="v1">SNMP v1</option>
                <option value="v3">SNMP v3 (Encrypted AuthPriv)</option>
              </select>
            </div>
            {form.snmpVersion !== 'v3' ? (
              <Input
                label="Read-Only Community String"
                placeholder="public"
                value={form.readOnlyCommunity}
                onChange={(e) => setForm({ ...form, readOnlyCommunity: e.target.value })}
              />
            ) : (
              <Input
                label="SNMPv3 Username"
                value={form.v3Username}
                onChange={(e) => setForm({ ...form, v3Username: e.target.value })}
              />
            )}
            <Input
              label="Area / POP Location Tag"
              placeholder="e.g. Kukatpally POP"
              value={form.locationName}
              onChange={(e) => setForm({ ...form, locationName: e.target.value })}
            />
          </div>

          {form.snmpVersion === 'v3' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 bg-[#F8FAFC] p-3 rounded-xl border border-[#E2E8F0]">
              <div>
                <label className="block text-xs font-semibold text-[#334155] mb-1.5">Auth Protocol</label>
                <select
                  value={form.v3AuthProtocol}
                  onChange={(e) => setForm({ ...form, v3AuthProtocol: e.target.value })}
                  className="w-full bg-white border border-[#CBD5E1] rounded-lg px-3 py-2 text-sm text-[#0F172A]"
                >
                  <option value="sha">SHA (SHA_AUTH)</option>
                  <option value="md5">MD5</option>
                </select>
              </div>
              <Input
                label="Auth Password"
                type="password"
                placeholder="Min 8 chars"
                value={form.v3AuthKey}
                onChange={(e) => setForm({ ...form, v3AuthKey: e.target.value })}
              />
              <div>
                <label className="block text-xs font-semibold text-[#334155] mb-1.5">Privacy Protocol</label>
                <select
                  value={form.v3PrivProtocol}
                  onChange={(e) => setForm({ ...form, v3PrivProtocol: e.target.value })}
                  className="w-full bg-white border border-[#CBD5E1] rounded-lg px-3 py-2 text-sm text-[#0F172A]"
                >
                  <option value="des">DES (DES_PRIV - Syrotech)</option>
                  <option value="aes">AES (AES-128)</option>
                </select>
              </div>
              <Input
                label="Privacy Password"
                type="password"
                placeholder="Min 8 chars"
                value={form.v3PrivKey}
                onChange={(e) => setForm({ ...form, v3PrivKey: e.target.value })}
              />
            </div>
          )}

          <div className="flex items-center justify-between pt-3 border-t border-[#E2E8F0]">
            <span className="inline-flex items-center text-xs text-[#047857] font-medium">
              <Lock className="w-3.5 h-3.5 mr-1" />
              Read-Only enforced: ACS never executes SNMP SET
            </span>
            <div className="flex space-x-2">
              <Button type="button" variant="secondary" onClick={() => setIsAddOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" variant="primary" isLoading={isSaving}>
                Save Read-Only Target
              </Button>
            </div>
          </div>
        </form>
      </Modal>

      {/* Local Agent Script Modal for Private-IP OLTs */}
      <Modal
        isOpen={agentModal.open}
        onClose={() => setAgentModal({ ...agentModal, open: false })}
        title={`Private-LAN Read-Only Agent: ${agentModal.targetName}`}
        subtitle="Run this tiny script on any PC/Raspberry Pi inside your OLT's private LAN to push telemetry over HTTPS."
        maxWidth="2xl"
      >
        <div className="space-y-4">
          <div className="bg-[#EFF6FF] border border-[#BFDBFE] rounded-xl p-3 text-xs text-[#1D4ED8] space-y-1">
            <p className="font-semibold">Quick Start on Local LAN Machine / NOC Server:</p>
            <p className="font-mono">
              1. npm install net-snmp &nbsp;|&nbsp; 2. Download {agentModal.filename} &nbsp;|&nbsp; 3. node{' '}
              {agentModal.filename}
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <div className="bg-[#F8FAFC] border border-[#E2E8F0] rounded-lg p-2.5">
              <div className="font-semibold text-[#64748B]">HTTPS Ingest Endpoint</div>
              <div className="font-mono text-[#0F172A] break-all mt-0.5">{agentModal.ingestUrl}</div>
            </div>
            <div className="bg-[#F8FAFC] border border-[#E2E8F0] rounded-lg p-2.5">
              <div className="font-semibold text-[#64748B]">Unique Target Agent Token</div>
              <div className="font-mono text-[#0F172A] break-all mt-0.5">{agentModal.agentToken}</div>
            </div>
          </div>

          <pre className="bg-[#0F172A] text-[#E2E8F0] p-3 rounded-xl text-xs overflow-x-auto max-h-64">
            {agentModal.script}
          </pre>

          <div className="flex justify-end space-x-2">
            <Button
              variant="secondary"
              icon={Copy}
              onClick={() => {
                navigator.clipboard.writeText(agentModal.script);
                showToast('Agent script copied to clipboard.');
              }}
            >
              Copy Script
            </Button>
            <Button variant="primary" icon={Download} onClick={handleDownloadAgentScript}>
              Download {agentModal.filename}
            </Button>
          </div>
        </div>
      </Modal>
    </Shell>
  );
};
