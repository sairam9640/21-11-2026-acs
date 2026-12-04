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
  macAddress?: string;
  adminStatus: 'up' | 'down' | 'testing';
  operStatus: 'up' | 'down' | 'unknown';
  speedMbps: number;
  rxMbps: number;
  txMbps: number;
  rxErrors: number;
  txErrors: number;
  inOctets?: number;
  outOctets?: number;
  isPonPort?: boolean;
  isUplink?: boolean;
  portMedia?: 'optical' | 'ethernet' | 'pon' | 'onu' | 'vlan' | 'other';
  portRole?: 'uplink' | 'downlink' | 'pon' | 'onu' | 'vlan';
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
  opticalTempC?: number | null;
  opticalVoltageV?: number | null;
  laserBiasMa?: number | null;
  status: 'online' | 'los' | 'dying_gasp' | 'offline';
  distanceMeters?: number | null;
  rttTimeQuanta?: number | null;
  propagationDelayUs?: number | null;
  expectedAttenuationDb?: number | null;
  rxMbps?: number;
  txMbps?: number;
  inOctets?: number;
  outOctets?: number;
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
  portRoleOverrides?: Record<string, 'uplink' | 'downlink'>;
  portBreakdown?: any;
  onuOpticalSnapshot: SnmpOnuSnapshot[];
  trafficHistory?: Array<{
    timestamp: string;
    totalRxMbps: number;
    totalTxMbps: number;
    cpuPercent?: number;
    temperatureC?: number;
    portsUp: number;
    portsDown: number;
  }>;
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

function formatBytesShort(bytes?: number): string {
  const b = Number(bytes || 0);
  if (!Number.isFinite(b) || b <= 0) return '0 B';
  if (b < 1024) return `${b} B`;
  if (b < 1_048_576) return `${(b / 1024).toFixed(1)} KB`;
  if (b < 1_073_741_824) return `${(b / 1_048_576).toFixed(2)} MB`;
  return `${(b / 1_073_741_824).toFixed(2)} GB`;
}

function getPortMediaAndRole(
  inf: SnmpInterface,
  overrides?: Record<string, 'uplink' | 'downlink'>
): {
  category: 'onu' | 'pon' | 'vlan' | 'uplink' | 'downlink';
  media: 'optical' | 'ethernet' | 'pon' | 'onu' | 'vlan';
} {
  const n = (inf.name || '').trim();
  const meta = `${n} ${inf.alias || ''} ${inf.descr || ''}`;
  if (/onu\d+|ont\d+/i.test(n) || /onu\d+|ont\d+/i.test(inf.descr || '')) {
    return { category: 'onu', media: 'onu' };
  }
  if (/^vlan|^default$|^br-|^loopback/i.test(n)) {
    return { category: 'vlan', media: 'vlan' };
  }
  if (inf.isPonPort || /^(?:epon|gpon|xgpon)\d+\/\d+/i.test(n)) {
    return { category: 'pon', media: 'pon' };
  }

  const override = overrides?.[n] || overrides?.[n.toUpperCase()];
  const geMatch = n.match(/^(?:ge|gi|gigabitethernet|g)\s*\d*\/?(\d+)$/i);
  if (geMatch) {
    const slotNum = parseInt(geMatch[1], 10);
    const media: 'optical' | 'ethernet' =
      inf.portMedia === 'optical' || inf.portMedia === 'ethernet'
        ? inf.portMedia
        : /sfp|optical|xge|10g|fiber/i.test(meta) || (slotNum >= 1 && slotNum <= 4)
        ? 'optical'
        : 'ethernet';
    const role: 'uplink' | 'downlink' =
      override ||
      (inf.portRole === 'uplink' || inf.portRole === 'downlink'
        ? inf.portRole
        : /downlink|lan|client/i.test(inf.alias || '')
        ? 'downlink'
        : /uplink/i.test(inf.alias || '')
        ? 'uplink'
        : media === 'optical'
        ? 'uplink'
        : 'downlink');
    return { category: role, media };
  }

  const media: 'optical' | 'ethernet' =
    inf.portMedia === 'optical' || /sfp|xg|10g|fiber/i.test(meta) ? 'optical' : 'ethernet';
  const role: 'uplink' | 'downlink' =
    override ||
    (inf.portRole === 'uplink' || inf.portRole === 'downlink'
      ? inf.portRole
      : inf.isUplink || /uplink|sfp|xg|10g|ether1\b/i.test(meta)
      ? 'uplink'
      : 'downlink');
  return { category: role, media };
}

function classifyInterface(
  inf: SnmpInterface,
  overrides?: Record<string, 'uplink' | 'downlink'>
): 'onu' | 'pon' | 'vlan' | 'uplink' | 'downlink' {
  return getPortMediaAndRole(inf, overrides).category;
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
  const [activeTab, setActiveTab] = useState<'chassis' | 'interfaces' | 'optical' | 'outages' | 'alarms'>('chassis');
  const [ifFilter, setIfFilter] = useState('');
  const [ifCategory, setIfCategory] = useState<'all' | 'uplink' | 'downlink' | 'active_data' | 'pon' | 'onu' | 'vlan'>('all');
  const [onlyUnacked, setOnlyUnacked] = useState(false);

  const [oidModal, setOidModal] = useState<{
    open: boolean;
    oid: string;
    loading: boolean;
    rows: Array<{ oid: string; text: string; num: number }>;
    discoveryJson?: any;
    error?: string;
  }>({ open: false, oid: '1.3.6.1.4.1.37950.1.1.5.12', loading: false, rows: [] });

  const [isLoading, setIsLoading] = useState(true);
  const [isPolling, setIsPolling] = useState(false);
  const [liveStreamEnabled, setLiveStreamEnabled] = useState(true);
  const [lastLiveTickAt, setLastLiveTickAt] = useState<string>('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  // Add Device Modal & Diagnostic Test State
  const [isAddOpen, setIsAddOpen] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [isTesting, setIsTesting] = useState(false);
  const [testResult, setTestResult] = useState<any>(null);
  const [isMikrotikOpen, setIsMikrotikOpen] = useState(false);
  const [mikrotikCfg, setMikrotikCfg] = useState({
    oltIp: '172.18.18.3',
    externalUdpPort: '2161',
    vpsIp: '',
  });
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

  // High-frequency auto-streaming loop (~4s) for dynamic Live Aggregate Traffic & G1/G2/G3/G4 Uplink flows without page refresh
  useEffect(() => {
    if (!liveStreamEnabled || !selectedTarget || selectedTarget.collectionMode !== 'DIRECT_POLL') return;
    let active = true;
    let inFlight = false;

    const tick = async () => {
      if (!active || inFlight || (typeof document !== 'undefined' && document.visibilityState === 'hidden')) {
        return;
      }
      inFlight = true;
      try {
        const res = await api.pollSnmpLiveTraffic(selectedTarget._id);
        if (active && res?.success && res?.target) {
          const updatedTarget: SnmpTargetItem = res.target;
          setTargets((prevList) => {
            const nextList = prevList.map((t) => (t._id === updatedTarget._id ? updatedTarget : t));
            let aggRx = 0;
            let aggTx = 0;
            for (const item of nextList) {
              for (const inf of item.interfaces || []) {
                aggRx += inf.rxMbps || 0;
                aggTx += inf.txMbps || 0;
              }
            }
            setSummary((prevSum) => ({
              ...prevSum,
              totalRxMbps: Number(aggRx.toFixed(2)),
              totalTxMbps: Number(aggTx.toFixed(2)),
            }));
            return nextList;
          });
          setLastLiveTickAt(new Date().toLocaleTimeString());
        }
      } catch {
        // Keep streaming silently resilient across transient timeouts
      } finally {
        inFlight = false;
      }
    };

    const initialTimer = setTimeout(tick, 1200);
    const liveTimer = setInterval(tick, 4000);
    return () => {
      active = false;
      clearTimeout(initialTimer);
      clearInterval(liveTimer);
    };
  }, [liveStreamEnabled, selectedTarget?._id, selectedTarget?.collectionMode]);

  const groupedInterfaces = useMemo(() => {
    const list = selectedTarget?.interfaces || [];
    const overrides = selectedTarget?.portRoleOverrides;
    const uplink = list.filter((i) => classifyInterface(i, overrides) === 'uplink');
    const downlink = list.filter((i) => classifyInterface(i, overrides) === 'downlink');
    const activeDataPorts = [...uplink, ...downlink].filter(
      (i) => i.operStatus === 'up' || (i.rxMbps || 0) > 0 || (i.txMbps || 0) > 0
    );
    return {
      uplink,
      downlink,
      activeDataPorts,
      pon: list.filter((i) => classifyInterface(i, overrides) === 'pon'),
      onu: list.filter((i) => classifyInterface(i, overrides) === 'onu'),
      vlan: list.filter((i) => classifyInterface(i, overrides) === 'vlan'),
    };
  }, [selectedTarget]);

  const filteredInterfaces = useMemo(() => {
    if (!selectedTarget) return [];
    const q = ifFilter.trim().toLowerCase();
    const overrides = selectedTarget.portRoleOverrides;
    let list = [...(selectedTarget.interfaces || [])];
    if (ifCategory === 'active_data') {
      list = list.filter((i) => {
        const c = classifyInterface(i, overrides);
        return (c === 'uplink' || c === 'downlink') && (i.operStatus === 'up' || (i.rxMbps || 0) > 0 || (i.txMbps || 0) > 0);
      });
    } else if (ifCategory !== 'all') {
      list = list.filter((i) => classifyInterface(i, overrides) === ifCategory);
    }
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
  }, [selectedTarget, ifFilter, ifCategory]);

  const handleTogglePortRole = async (portName: string, currentRole: 'uplink' | 'downlink') => {
    if (!selectedTarget) return;
    const nextRole = currentRole === 'uplink' ? 'downlink' : 'uplink';
    try {
      await api.updateSnmpPortRoles(selectedTarget._id, { [portName]: nextRole });
      showToast(`Port ${portName} classified as ${nextRole.toUpperCase()} in ACS view (Read-Only SNMP).`);
      await loadAll(true);
    } catch (err: any) {
      showToast(err?.message || 'Failed to update port role');
    }
  };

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

  const handleTestConnection = async () => {
    if (!form.ipAddress.trim()) {
      showToast('Enter IP Address first to test SNMP reachability.');
      return;
    }
    setIsTesting(true);
    setTestResult(null);
    try {
      const res = await api.testSnmpConnection({
        ...form,
        snmpPort: Number(form.snmpPort) || 161,
      });
      setTestResult(res);
    } catch (err: any) {
      setTestResult({
        success: false,
        diagnosis: 'REQUEST_FAILED',
        hint: err?.message || 'Failed to invoke SNMP test endpoint.',
      });
    } finally {
      setIsTesting(false);
    }
  };

  const handleProbeOid = async (customOid?: string) => {
    if (!selectedTarget) return;
    const oidToWalk = customOid || oidModal.oid || '1.3.6.1.4.1.37950.1.1.5.12';
    setOidModal((prev) => ({ ...prev, open: true, oid: oidToWalk, loading: true, error: undefined, discoveryJson: undefined }));
    try {
      const res = await api.probeSnmpOid(selectedTarget._id, oidToWalk, 120);
      setOidModal((prev) => ({
        ...prev,
        open: true,
        oid: oidToWalk,
        loading: false,
        rows: res?.rows || [],
      }));
    } catch (err: any) {
      setOidModal((prev) => ({
        ...prev,
        open: true,
        loading: false,
        rows: [],
        error: err?.message || 'OID probe failed',
      }));
    }
  };

  const handleFullDiscovery = async () => {
    if (!selectedTarget) return;
    setOidModal((prev) => ({
      ...prev,
      open: true,
      loading: true,
      error: undefined,
      discoveryJson: undefined,
      rows: [],
    }));
    try {
      const res = await api.discoverSnmpOlt(selectedTarget._id);
      const flatRows: Array<{ oid: string; text: string; num: number }> = [];
      for (const list of Object.values(res?.enterpriseWalks || {})) {
        for (const r of list as any[]) flatRows.push(r);
      }
      setOidModal((prev) => ({
        ...prev,
        open: true,
        loading: false,
        discoveryJson: res,
        rows: flatRows.slice(0, 250),
      }));
    } catch (err: any) {
      setOidModal((prev) => ({
        ...prev,
        open: true,
        loading: false,
        error: err?.message || 'Complete OLT discovery failed',
      }));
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
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant="success" dot>
            <span className="inline-flex items-center space-x-1">
              <Lock className="w-3 h-3" />
              <span>Strict Read-Only (No SNMP SET)</span>
            </span>
          </Badge>
          <Button variant="outline" size="sm" icon={Terminal} onClick={() => setIsMikrotikOpen(true)}>
            MikroTik NAT CLI
          </Button>
          <Button variant="secondary" size="sm" icon={RefreshCw} onClick={() => loadAll(false)}>
            Refresh
          </Button>
          <Button
            variant="primary"
            size="sm"
            icon={Plus}
            onClick={() => {
              setTestResult(null);
              setIsAddOpen(true);
            }}
          >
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

          <div className="bg-white border border-[#A7F3D0] rounded-xl p-4 shadow-2xs">
            <div className="flex items-center justify-between">
              <div className="flex items-center space-x-2">
                <span className="text-xs font-semibold uppercase tracking-wider text-[#64748B]">
                  Live Aggregate Traffic
                </span>
                <button
                  type="button"
                  onClick={() => setLiveStreamEnabled((v) => !v)}
                  className={`inline-flex items-center space-x-1 px-2 py-0.5 rounded-full text-[10px] font-bold border transition ${
                    liveStreamEnabled
                      ? 'bg-[#ECFDF5] border-[#6EE7B7] text-[#047857]'
                      : 'bg-[#F8FAFC] border-[#CBD5E1] text-[#64748B]'
                  }`}
                  title="Toggle automatic 4-second live interface traffic streaming"
                >
                  <span
                    className={`w-1.5 h-1.5 rounded-full ${
                      liveStreamEnabled ? 'bg-[#10B981] animate-pulse' : 'bg-[#94A3B8]'
                    }`}
                  />
                  <span>{liveStreamEnabled ? 'LIVE 4s' : 'PAUSED'}</span>
                </button>
              </div>
              <Activity className="w-4 h-4 text-[#10B981]" />
            </div>
            <div className="mt-2 flex items-center space-x-3 font-mono tabular-nums">
              <span className="inline-flex items-center text-xl font-extrabold text-[#047857]">
                <ArrowDown className="w-4 h-4 text-[#10B981] mr-1" />
                {summary.totalRxMbps.toFixed(2)} Mbps
              </span>
              <span className="inline-flex items-center text-xl font-extrabold text-[#1D4ED8]">
                <ArrowUp className="w-4 h-4 text-[#1677FF] mr-1" />
                {summary.totalTxMbps.toFixed(2)} Mbps
              </span>
            </div>
            <div className="mt-1 text-xs text-[#64748B] flex items-center justify-between">
              <span>Auto-streaming ifHCIn/OutOctets</span>
              {lastLiveTickAt && <span className="font-mono text-[10px] text-[#047857]">{lastLiveTickAt}</span>}
            </div>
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

        {/* Prominent Live Uplink Data Flow Matrix (G1 / G2 / G3 / G4) */}
        {selectedTarget && groupedInterfaces.uplink.length > 0 && (
          <div className="bg-white border border-[#BFDBFE] rounded-xl p-4 shadow-2xs space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center space-x-2">
                <span className="w-2.5 h-2.5 rounded-full bg-[#10B981] animate-pulse" />
                <h3 className="text-sm font-bold text-[#0F172A]">
                  Live Uplink Data Flow — {selectedTarget.name} (G1–G4 Optical Uplinks)
                </h3>
              </div>
              <span className="text-xs font-mono text-[#475569]">
                Total Uplink: ↓{' '}
                <strong className="text-[#047857]">
                  {groupedInterfaces.uplink.reduce((s, i) => s + (i.rxMbps || 0), 0).toFixed(2)} Mbps
                </strong>{' '}
                / ↑{' '}
                <strong className="text-[#1D4ED8]">
                  {groupedInterfaces.uplink.reduce((s, i) => s + (i.txMbps || 0), 0).toFixed(2)} Mbps
                </strong>
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              {groupedInterfaces.uplink.map((g) => {
                const info = getPortMediaAndRole(g, selectedTarget.portRoleOverrides);
                const shortLabel = g.name.replace(/^ge0\//i, 'G');
                const active = g.operStatus === 'up' || (g.rxMbps || 0) > 0 || (g.txMbps || 0) > 0;
                const utilPct = Math.min(
                  100,
                  Math.round((((g.rxMbps || 0) + (g.txMbps || 0)) / Math.max(100, g.speedMbps || 1000)) * 100)
                );
                return (
                  <div
                    key={g.ifIndex}
                    className={`rounded-xl border p-3.5 transition ${
                      active
                        ? 'bg-gradient-to-br from-[#EFF6FF] to-white border-[#60A5FA] shadow-xs'
                        : 'bg-[#F8FAFC] border-[#E2E8F0] opacity-80'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <div className="flex items-center space-x-2">
                        <span className="px-2 py-0.5 rounded-md bg-[#1677FF] text-white font-mono text-xs font-bold">
                          {shortLabel}
                        </span>
                        <span className="font-mono text-xs font-bold text-[#0F172A]">{g.name}</span>
                      </div>
                      <Badge variant={active ? 'success' : g.operStatus === 'down' ? 'danger' : 'neutral'} dot>
                        {active ? 'DATA ON' : g.operStatus.toUpperCase()}
                      </Badge>
                    </div>

                    <div className="mt-3 grid grid-cols-2 gap-2 font-mono tabular-nums">
                      <div>
                        <div className="text-[10px] font-sans uppercase font-semibold text-[#64748B]">Download (Rx)</div>
                        <div className="text-xl font-extrabold text-[#047857] leading-tight">
                          ↓ {g.rxMbps.toFixed(2)}
                        </div>
                        <div className="text-[11px] font-semibold text-[#047857]">Mbps</div>
                      </div>
                      <div>
                        <div className="text-[10px] font-sans uppercase font-semibold text-[#64748B]">Upload (Tx)</div>
                        <div className="text-xl font-extrabold text-[#1D4ED8] leading-tight">
                          ↑ {g.txMbps.toFixed(2)}
                        </div>
                        <div className="text-[11px] font-semibold text-[#1D4ED8]">Mbps</div>
                      </div>
                    </div>

                    <div className="mt-2.5 space-y-1">
                      <div className="w-full h-1.5 bg-[#E2E8F0] rounded-full overflow-hidden">
                        <div
                          className={`h-full rounded-full transition-all duration-500 ${
                            active ? 'bg-[#1677FF]' : 'bg-[#94A3B8]'
                          }`}
                          style={{ width: `${Math.max(active ? 4 : 0, utilPct)}%` }}
                        />
                      </div>
                      <div className="flex items-center justify-between text-[10px] text-[#64748B] font-mono">
                        <span>{info.media === 'optical' ? 'Optical SFP' : 'Ethernet'} • {g.speedMbps >= 1000 ? `${g.speedMbps / 1000}G` : `${g.speedMbps}M`}</span>
                        <span>{formatBytesShort(g.inOctets)} / {formatBytesShort(g.outOctets)}</span>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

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
                      {selectedTarget.collectionMode === 'DIRECT_POLL' && (
                        <Button
                          size="sm"
                          variant="outline"
                          icon={Radio}
                          onClick={() => handleProbeOid('1.3.6.1.4.1.37950.1.1.5.12')}
                        >
                          MIB Inspector
                        </Button>
                      )}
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
                      id: 'chassis',
                      label: 'OLT Chassis & Overview',
                      count: (groupedInterfaces.uplink.length || 0) + (groupedInterfaces.pon.length || 0),
                      icon: Server,
                    },
                    {
                      id: 'interfaces',
                      label: 'Port Traffic & Interfaces',
                      count: selectedTarget?.interfaces?.length || 0,
                      icon: Activity,
                    },
                    {
                      id: 'optical',
                      label: 'ONUs & Optical Ranging',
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
                  {/* TAB 0: Dedicated Managed OLT Chassis & Live Overview */}
                  {activeTab === 'chassis' && selectedTarget && (
                    <div className="space-y-4">
                      {/* Dark Hardware Front-Panel Chassis Strip */}
                      <div className="bg-[#0F172A] text-white rounded-xl p-4 space-y-4 border border-[#1E293B]">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div>
                            <div className="text-xs uppercase tracking-wider text-[#94A3B8] font-semibold">
                              Virtual OLT Front Panel • {selectedTarget.vendor} ({selectedTarget.ipAddress})
                            </div>
                            <div className="text-xs text-[#CBD5E1] mt-0.5">
                              {selectedTarget.systemSummary?.sysName || selectedTarget.name}
                            </div>
                          </div>
                          <div className="flex items-center space-x-3 text-xs">
                            <span className="inline-flex items-center space-x-1">
                              <span className="w-2 h-2 rounded-full bg-[#10B981]" />
                              <span>UP</span>
                            </span>
                            <span className="inline-flex items-center space-x-1">
                              <span className="w-2 h-2 rounded-full bg-[#EF4444]" />
                              <span>DOWN</span>
                            </span>
                            <span className="inline-flex items-center space-x-1">
                              <span className="w-2 h-2 rounded-full bg-[#64748B]" />
                              <span>UNKNOWN</span>
                            </span>
                          </div>
                        </div>

                        {/* PON Ports Matrix (EPON / GPON) */}
                        <div>
                          <div className="text-[11px] font-semibold uppercase tracking-wider text-[#94A3B8] mb-2">
                            PON SFP Slots ({groupedInterfaces.pon.length})
                          </div>
                          {groupedInterfaces.pon.length === 0 ? (
                            <div className="text-xs text-[#64748B] italic">No PON ports detected yet.</div>
                          ) : (
                            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                              {groupedInterfaces.pon.map((p) => {
                                const led =
                                  p.operStatus === 'up'
                                    ? 'bg-[#10B981] shadow-[0_0_8px_#10B981]'
                                    : p.operStatus === 'down'
                                    ? 'bg-[#EF4444]'
                                    : 'bg-[#64748B]';
                                return (
                                  <button
                                    key={p.ifIndex}
                                    onClick={() => {
                                      setIfFilter(p.name.replace('/', ''));
                                      setIfCategory('onu');
                                      setActiveTab('interfaces');
                                    }}
                                    className="text-left bg-[#1E293B] hover:bg-[#334155] border border-[#334155] rounded-lg p-2.5 transition"
                                  >
                                    <div className="flex items-center justify-between">
                                      <span className="font-mono text-xs font-bold text-white">{p.name}</span>
                                      <span className={`w-2.5 h-2.5 rounded-full ${led}`} />
                                    </div>
                                    <div className="mt-1.5 text-[11px] text-[#94A3B8] flex justify-between">
                                      <span>↓ {p.rxMbps.toFixed(1)}M</span>
                                      <span>↑ {p.txMbps.toFixed(1)}M</span>
                                    </div>
                                    <div className="mt-1 text-[10px] text-[#38BDF8] font-medium">
                                      {p.totalOnuCount !== undefined
                                        ? `ONUs: ${p.activeOnuCount ?? 0}/${p.totalOnuCount} Up`
                                        : p.operStatus.toUpperCase()}
                                    </div>
                                  </button>
                                );
                              })}
                            </div>
                          )}
                        </div>

                        {/* SECTION 1: Uplink Ports (Optical G1-G4 & Assigned Uplinks) */}
                        <div>
                          <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                            <div className="text-[11px] font-semibold uppercase tracking-wider text-[#38BDF8]">
                              Uplink Ports — Optical SFP / Assigned Uplinks ({groupedInterfaces.uplink.length}) •{' '}
                              {groupedInterfaces.uplink.filter((g) => g.operStatus === 'up' || (g.rxMbps + g.txMbps) > 0).length} Active
                            </div>
                            <div className="text-[11px] font-mono text-[#CBD5E1]">
                              Total Uplink: ↓ {groupedInterfaces.uplink.reduce((s, i) => s + (i.rxMbps || 0), 0).toFixed(2)} Mbps • ↑{' '}
                              {groupedInterfaces.uplink.reduce((s, i) => s + (i.txMbps || 0), 0).toFixed(2)} Mbps
                            </div>
                          </div>
                          {groupedInterfaces.uplink.length === 0 ? (
                            <div className="text-xs text-[#64748B] italic">No Uplink ports classified yet.</div>
                          ) : (
                            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                              {groupedInterfaces.uplink.map((g) => {
                                const info = getPortMediaAndRole(g, selectedTarget.portRoleOverrides);
                                const dataActive = g.operStatus === 'up' || (g.rxMbps || 0) > 0 || (g.txMbps || 0) > 0;
                                const led =
                                  g.operStatus === 'up'
                                    ? 'bg-[#10B981] shadow-[0_0_6px_#10B981]'
                                    : g.operStatus === 'down'
                                    ? 'bg-[#EF4444]'
                                    : (g.rxMbps + g.txMbps) > 0
                                    ? 'bg-[#38BDF8]'
                                    : 'bg-[#64748B]';
                                return (
                                  <div
                                    key={g.ifIndex}
                                    className={`rounded-lg p-2.5 border ${
                                      dataActive
                                        ? 'bg-[#0F2942] border-[#38BDF8]/60'
                                        : 'bg-[#1E293B] border-[#334155]'
                                    }`}
                                  >
                                    <div className="flex items-center justify-between">
                                      <span className="font-mono text-xs font-bold text-white">{g.name}</span>
                                      <div className="flex items-center space-x-1.5">
                                        <span className="px-1.5 py-0.5 rounded bg-[#1677FF]/20 text-[#93C5FD] text-[9px] font-semibold uppercase">
                                          {info.media === 'optical' ? 'Optical' : 'Ethernet'}
                                        </span>
                                        <span className={`w-2 h-2 rounded-full ${led}`} />
                                      </div>
                                    </div>
                                    <div className="text-[11px] text-[#E2E8F0] mt-1 font-mono">
                                      ↓ {g.rxMbps.toFixed(2)} / ↑ {g.txMbps.toFixed(2)} Mbps
                                    </div>
                                    <div className="flex items-center justify-between text-[10px] text-[#94A3B8] mt-1">
                                      <span>
                                        {g.speedMbps >= 1000 ? `${g.speedMbps / 1000}G` : `${g.speedMbps}M`} •{' '}
                                        {dataActive ? 'DATA ON' : g.operStatus.toUpperCase()}
                                      </span>
                                      <button
                                        type="button"
                                        onClick={() => handleTogglePortRole(g.name, 'uplink')}
                                        className="text-[#38BDF8] hover:underline"
                                        title="Switch display classification to Downlink (ACS DB only)"
                                      >
                                        &rarr; Downlink
                                      </button>
                                    </div>
                                  </div>
                                );
                              })}
                            </div>
                          )}
                        </div>

                        {/* SECTION 2: Ethernet / Downlink Ports (G5-G8 Copper RJ45 & Assigned Downlinks) */}
                        <div>
                          <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                            <div className="text-[11px] font-semibold uppercase tracking-wider text-[#34D399]">
                              Downlink / Ethernet Ports — Copper G5–G8 &amp; Aux ({groupedInterfaces.downlink.length}) •{' '}
                              {groupedInterfaces.downlink.filter((g) => g.operStatus === 'up' || (g.rxMbps + g.txMbps) > 0).length} Active with Data
                            </div>
                            <div className="text-[11px] font-mono text-[#CBD5E1]">
                              Total Downlink: ↓ {groupedInterfaces.downlink.reduce((s, i) => s + (i.rxMbps || 0), 0).toFixed(2)} Mbps • ↑{' '}
                              {groupedInterfaces.downlink.reduce((s, i) => s + (i.txMbps || 0), 0).toFixed(2)} Mbps
                            </div>
                          </div>
                          {groupedInterfaces.downlink.length === 0 ? (
                            <div className="text-xs text-[#64748B] italic">No Downlink Ethernet ports classified yet.</div>
                          ) : (
                            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                              {groupedInterfaces.downlink.map((g) => {
                                const info = getPortMediaAndRole(g, selectedTarget.portRoleOverrides);
                                const dataActive = g.operStatus === 'up' || (g.rxMbps || 0) > 0 || (g.txMbps || 0) > 0;
                                const led =
                                  g.operStatus === 'up'
                                    ? 'bg-[#10B981] shadow-[0_0_6px_#10B981]'
                                    : g.operStatus === 'down'
                                    ? 'bg-[#EF4444]'
                                    : (g.rxMbps + g.txMbps) > 0
                                    ? 'bg-[#34D399]'
                                    : 'bg-[#64748B]';
                                return (
                                  <div
                                    key={g.ifIndex}
                                    className={`rounded-lg p-2.5 border ${
                                      dataActive
                                        ? 'bg-[#062E25] border-[#10B981]/60'
                                        : 'bg-[#1E293B] border-[#334155]'
                                    }`}
                                  >
                                    <div className="flex items-center justify-between">
                                      <span className="font-mono text-xs font-bold text-white">{g.name}</span>
                                      <div className="flex items-center space-x-1.5">
                                        <span className="px-1.5 py-0.5 rounded bg-[#10B981]/20 text-[#6EE7B7] text-[9px] font-semibold uppercase">
                                          {info.media === 'optical' ? 'Optical' : 'Ethernet'}
                                        </span>
                                        <span className={`w-2 h-2 rounded-full ${led}`} />
                                      </div>
                                    </div>
                                    <div className="text-[11px] text-[#E2E8F0] mt-1 font-mono">
                                      ↓ {g.rxMbps.toFixed(2)} / ↑ {g.txMbps.toFixed(2)} Mbps
                                    </div>
                                    <div className="flex items-center justify-between text-[10px] text-[#94A3B8] mt-1">
                                      <span>
                                        {g.speedMbps >= 1000 ? `${g.speedMbps / 1000}G` : `${g.speedMbps}M`} •{' '}
                                        {dataActive ? 'DATA ON' : g.operStatus.toUpperCase()}
                                      </span>
                                      <button
                                        type="button"
                                        onClick={() => handleTogglePortRole(g.name, 'downlink')}
                                        className="text-[#6EE7B7] hover:underline"
                                        title="Switch display classification to Uplink (ACS DB only)"
                                      >
                                        &rarr; Uplink
                                      </button>
                                    </div>
                                  </div>
                                );
                              })}
                            </div>
                          )}
                        </div>

                        {/* VLAN / Management Sub-Interfaces */}
                        {groupedInterfaces.vlan.length > 0 && (
                          <div className="flex flex-wrap items-center gap-2 pt-1 border-t border-[#1E293B]">
                            <span className="text-[11px] font-semibold uppercase text-[#94A3B8]">VLANs:</span>
                            {groupedInterfaces.vlan.map((v) => (
                              <span
                                key={v.ifIndex}
                                className="inline-flex items-center space-x-1.5 px-2.5 py-1 rounded-md bg-[#1E293B] border border-[#334155] text-xs font-mono"
                              >
                                <span
                                  className={`w-1.5 h-1.5 rounded-full ${
                                    v.operStatus === 'up'
                                      ? 'bg-[#10B981]'
                                      : v.operStatus === 'down'
                                      ? 'bg-[#EF4444]'
                                      : 'bg-[#64748B]'
                                  }`}
                                />
                                <span>{v.name}</span>
                                <span className="text-[#94A3B8]">
                                  ({v.rxMbps.toFixed(1)}/{v.txMbps.toFixed(1)}M)
                                </span>
                              </span>
                            ))}
                          </div>
                        )}
                      </div>

                      {/* Inventory Breakdown + Live Traffic History Bars */}
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        <div className="border border-[#E2E8F0] rounded-xl p-4 space-y-3">
                          <div className="text-xs font-semibold uppercase tracking-wider text-[#64748B]">
                            OLT Logical Interface Summary
                          </div>
                          <div className="grid grid-cols-2 gap-2.5 text-xs">
                            <div className="bg-[#F8FAFC] p-2.5 rounded-lg border border-[#E2E8F0]">
                              <div className="text-[#64748B]">PON Ports Up</div>
                              <div className="text-base font-bold text-[#0F172A] mt-0.5">
                                {groupedInterfaces.pon.filter((i) => i.operStatus === 'up').length} /{' '}
                                {groupedInterfaces.pon.length}
                              </div>
                            </div>
                            <div className="bg-[#F8FAFC] p-2.5 rounded-lg border border-[#E2E8F0]">
                              <div className="text-[#64748B]">Optical Uplinks Up</div>
                              <div className="text-base font-bold text-[#1D4ED8] mt-0.5">
                                {groupedInterfaces.uplink.filter((i) => i.operStatus === 'up' || (i.rxMbps + i.txMbps) > 0).length} /{' '}
                                {groupedInterfaces.uplink.length}
                              </div>
                            </div>
                            <div className="bg-[#F8FAFC] p-2.5 rounded-lg border border-[#E2E8F0]">
                              <div className="text-[#64748B]">Ethernet / Downlinks Active</div>
                              <div className="text-base font-bold text-[#047857] mt-0.5">
                                {groupedInterfaces.downlink.filter((i) => i.operStatus === 'up' || (i.rxMbps + i.txMbps) > 0).length} /{' '}
                                {groupedInterfaces.downlink.length}
                              </div>
                            </div>
                            <div className="bg-[#F8FAFC] p-2.5 rounded-lg border border-[#E2E8F0]">
                              <div className="text-[#64748B]">ONUs Detected</div>
                              <div className="text-base font-bold text-[#047857] mt-0.5">
                                {(selectedTarget.onuOpticalSnapshot || []).filter((o) => o.status === 'online').length}{' '}
                                / {Math.max(groupedInterfaces.onu.length, (selectedTarget.onuOpticalSnapshot || []).length)}{' '}
                                Online
                              </div>
                            </div>
                            <div className="bg-[#F8FAFC] p-2.5 rounded-lg border border-[#E2E8F0]">
                              <div className="text-[#64748B]">Poll Latency</div>
                              <div className="text-base font-bold text-[#1D4ED8] mt-0.5">
                                {selectedTarget.lastPollDurationMs ? `${selectedTarget.lastPollDurationMs} ms` : '—'}
                              </div>
                            </div>
                          </div>
                        </div>

                        <div className="border border-[#E2E8F0] rounded-xl p-4 space-y-2">
                          <div className="flex items-center justify-between text-xs">
                            <span className="font-semibold uppercase tracking-wider text-[#64748B]">
                              Live Throughput History
                            </span>
                            <span className="text-[#64748B]">
                              {(selectedTarget.trafficHistory || []).length} samples
                            </span>
                          </div>
                          {(selectedTarget.trafficHistory || []).length === 0 ? (
                            <div className="py-8 text-center text-xs text-[#64748B]">
                              Traffic history populates automatically across poll cycles.
                            </div>
                          ) : (
                            <div className="h-28 flex items-end space-x-1.5 pt-2">
                              {(() => {
                                const samples = (selectedTarget.trafficHistory || []).slice(-20);
                                const peak = Math.max(
                                  1,
                                  ...samples.map((s) => Math.max(s.totalRxMbps || 0, s.totalTxMbps || 0))
                                );
                                return samples.map((s, idx) => {
                                  const rxPct = Math.max(6, Math.round(((s.totalRxMbps || 0) / peak) * 100));
                                  const txPct = Math.max(6, Math.round(((s.totalTxMbps || 0) / peak) * 100));
                                  return (
                                    <div
                                      key={idx}
                                      className="flex-1 flex items-end space-x-0.5 h-full"
                                      title={`${new Date(s.timestamp).toLocaleTimeString()} — ↓${s.totalRxMbps} / ↑${s.totalTxMbps} Mbps`}
                                    >
                                      <div
                                        className="flex-1 bg-[#10B981] rounded-t-xs"
                                        style={{ height: `${rxPct}%` }}
                                      />
                                      <div
                                        className="flex-1 bg-[#1677FF] rounded-t-xs"
                                        style={{ height: `${txPct}%` }}
                                      />
                                    </div>
                                  );
                                });
                              })()}
                            </div>
                          )}
                          <div className="flex items-center justify-between text-[11px] text-[#64748B]">
                            <span>Green: Download (Rx) • Blue: Upload (Tx)</span>
                            <button
                              onClick={() => setActiveTab('optical')}
                              className="text-[#1677FF] font-semibold hover:underline"
                            >
                              View ONU Matrix &rarr;
                            </button>
                          </div>
                        </div>
                      </div>
                    </div>
                  )}

                  {/* TAB 1: Port Traffic & Interfaces */}
                  {activeTab === 'interfaces' && (
                    <div className="space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-1.5">
                          {(
                            [
                              ['all', `All (${selectedTarget?.interfaces?.length || 0})`],
                              ['uplink', `Uplinks Optical/GE (${groupedInterfaces.uplink.length})`],
                              ['downlink', `Downlinks Ethernet (${groupedInterfaces.downlink.length})`],
                              ['active_data', `Active / Data ON (${groupedInterfaces.activeDataPorts.length})`],
                              ['pon', `PON Ports (${groupedInterfaces.pon.length})`],
                              ['onu', `ONUs (${groupedInterfaces.onu.length})`],
                              ['vlan', `VLANs (${groupedInterfaces.vlan.length})`],
                            ] as const
                          ).map(([cat, lbl]) => (
                            <button
                              key={cat}
                              onClick={() => setIfCategory(cat)}
                              className={`px-2.5 py-1 rounded-lg text-xs font-medium border transition ${
                                ifCategory === cat
                                  ? 'bg-[#EFF6FF] border-[#1677FF] text-[#1677FF]'
                                  : 'bg-white border-[#E2E8F0] text-[#64748B] hover:text-[#0F172A]'
                              }`}
                            >
                              {lbl}
                            </button>
                          ))}
                        </div>
                        <div className="w-60">
                          <Input
                            placeholder="Filter interface (e.g. GE0, EPON, ONU)..."
                            value={ifFilter}
                            onChange={(e) => setIfFilter(e.target.value)}
                          />
                        </div>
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
                                    {(() => {
                                      const info = getPortMediaAndRole(inf, selectedTarget?.portRoleOverrides);
                                      if (info.category === 'pon') return <Badge variant="purple">PON Port</Badge>;
                                      if (info.category === 'onu') return <Badge variant="success">ONU Link</Badge>;
                                      if (info.category === 'vlan') return <Badge variant="warning">VLAN</Badge>;
                                      const isUpRole = info.category === 'uplink';
                                      return (
                                        <div className="flex items-center space-x-1.5">
                                          <Badge variant={isUpRole ? 'info' : 'neutral'}>
                                            {info.media === 'optical' ? 'Optical' : 'Ethernet'} {isUpRole ? 'Uplink' : 'Downlink'}
                                          </Badge>
                                          <button
                                            type="button"
                                            onClick={() => handleTogglePortRole(inf.name, isUpRole ? 'uplink' : 'downlink')}
                                            className="text-[10px] text-[#1677FF] hover:underline"
                                            title="Toggle Uplink / Downlink"
                                          >
                                            Switch
                                          </button>
                                        </div>
                                      );
                                    })()}
                                  </td>
                                  <td className="py-2.5 px-3">
                                    <Badge
                                      variant={
                                        inf.operStatus === 'up' || (inf.rxMbps + inf.txMbps) > 0
                                          ? 'success'
                                          : inf.operStatus === 'down'
                                          ? 'danger'
                                          : 'neutral'
                                      }
                                      dot
                                    >
                                      {(inf.rxMbps + inf.txMbps) > 0 && inf.operStatus !== 'up'
                                        ? 'DATA ACTIVE'
                                        : inf.operStatus.toUpperCase()}
                                    </Badge>
                                  </td>
                                  <td className="py-2.5 px-3 text-xs text-[#475569]">{inf.speedMbps} Mbps</td>
                                  <td className="py-2.5 px-3 text-right font-mono">
                                    <div className="font-semibold text-[#047857]">{inf.rxMbps.toFixed(2)} Mbps</div>
                                    <div className="text-[10px] text-[#64748B]">{formatBytesShort(inf.inOctets)}</div>
                                  </td>
                                  <td className="py-2.5 px-3 text-right font-mono">
                                    <div className="font-semibold text-[#1D4ED8]">{inf.txMbps.toFixed(2)} Mbps</div>
                                    <div className="text-[10px] text-[#64748B]">{formatBytesShort(inf.outOctets)}</div>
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

                  {/* TAB 2: ONU Optical Power & Ranging Distance */}
                  {activeTab === 'optical' && (
                    <div>
                      {(selectedTarget?.onuOpticalSnapshot || []).length === 0 ? (
                        <div className="py-10 text-center text-sm text-[#64748B]">
                          ONU SNMP optical &amp; ranging table is empty for this device. Syrotech / V-SOL / BDCOM /
                          Huawei OLTs populate ONU Rx/Tx power, Fiber Distance (meters), and Propagation Delay via SNMP
                          Direct Poll or Private-LAN Local Agent.
                        </div>
                      ) : (
                        <div className="space-y-3">
                          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#475569] bg-[#F8FAFC] border border-[#E2E8F0] rounded-lg px-3 py-2">
                            <span>
                              Tracked ONUs: <strong>{selectedTarget?.onuOpticalSnapshot.length}</strong> &nbsp;•&nbsp;
                              Max Fiber Span:{' '}
                              <strong>
                                {Math.max(
                                  0,
                                  ...(selectedTarget?.onuOpticalSnapshot.map((o) => o.distanceMeters || 0) || [0])
                                )}{' '}
                                m
                              </strong>
                            </span>
                            <span>Ranging: G.652 SMF (~204.2 m/µs) • Est. Attenuation @ 0.35 dB/km</span>
                          </div>
                          <div className="overflow-x-auto">
                            <table className="w-full text-sm">
                              <thead>
                                <tr className="border-b border-[#E2E8F0] text-left text-xs font-semibold text-[#64748B]">
                                  <th className="py-2 pr-3">PON Port / Index</th>
                                  <th className="py-2 px-3">MAC / Serial</th>
                                  <th className="py-2 px-3">Status</th>
                                  <th className="py-2 px-3 text-right">Rx Power (dBm)</th>
                                  <th className="py-2 px-3 text-right">Tx Power (dBm)</th>
                                  <th className="py-2 px-3 text-right">Distance</th>
                                  <th className="py-2 px-3 text-right">Live Traffic (Mbps / Data)</th>
                                  <th className="py-2 pl-3 text-right">Delay / Loss</th>
                                </tr>
                              </thead>
                              <tbody className="divide-y divide-[#F1F5F9]">
                                {selectedTarget?.onuOpticalSnapshot.map((onu, idx) => {
                                  const rx = onu.rxPowerDbm;
                                  const powerBad = rx !== null && rx !== undefined && (rx < -27 || rx > -8);
                                  const distM = onu.distanceMeters;
                                  return (
                                    <tr key={`${onu.ponPort}-${onu.onuIndex}-${idx}`} className="hover:bg-[#F8FAFC]">
                                      <td className="py-2.5 pr-3 font-medium text-[#0F172A]">
                                        {onu.ponPort} / ONU-{onu.onuIndex}
                                      </td>
                                      <td className="py-2.5 px-3 font-mono text-xs text-[#475569]">
                                        <div className="font-semibold text-[#0F172A]">{onu.macAddress || '—'}</div>
                                        {onu.serialNumber && <div className="text-[11px] text-[#64748B]">{onu.serialNumber}</div>}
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
                                        {rx !== null && rx !== undefined ? `${rx} dBm` : <span className="text-[#94A3B8]">Unavailable</span>}
                                      </td>
                                      <td className="py-2.5 px-3 text-right font-mono text-xs text-[#475569]">
                                        {onu.txPowerDbm !== null && onu.txPowerDbm !== undefined
                                          ? `${onu.txPowerDbm} dBm`
                                          : <span className="text-[#94A3B8]">Unavailable</span>}
                                      </td>
                                      <td className="py-2.5 px-3 text-right font-mono text-xs font-semibold">
                                        {distM ? (
                                          <span className="inline-flex items-center px-2.5 py-0.5 rounded-md bg-[#ECFDF5] border border-[#6EE7B7] text-[#047857] text-sm font-extrabold">
                                            {distM >= 1000 ? `${(distM / 1000).toFixed(2)} km` : `${distM} m`}
                                          </span>
                                        ) : (
                                          <span className="text-[#94A3B8]">Unavailable</span>
                                        )}
                                      </td>
                                      <td className="py-2.5 px-3 text-right font-mono text-xs">
                                        <div className="text-[#047857] font-semibold">↓ {(onu.rxMbps || 0).toFixed(2)} Mbps</div>
                                        <div className="text-[#1D4ED8] font-semibold">↑ {(onu.txMbps || 0).toFixed(2)} Mbps</div>
                                        {((onu.inOctets || 0) > 0 || (onu.outOctets || 0) > 0) && (
                                          <div className="text-[10px] text-[#64748B]">
                                            {formatBytesShort(onu.inOctets)} / {formatBytesShort(onu.outOctets)}
                                          </div>
                                        )}
                                      </td>
                                      <td className="py-2.5 pl-3 text-right font-mono text-xs text-[#475569]">
                                        <div>
                                          {onu.propagationDelayUs
                                            ? `${onu.propagationDelayUs} µs`
                                            : '—'}
                                        </div>
                                        {onu.expectedAttenuationDb && (
                                          <div className="text-[10px] text-[#64748B]">~{onu.expectedAttenuationDb} dB</div>
                                        )}
                                      </td>
                                    </tr>
                                  );
                                })}
                              </tbody>
                            </table>
                          </div>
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
                <option value="DBC">DBC</option>
                <option value="NETLINK">Netlink</option>
                <option value="OPTILINK">Optilink</option>
                <option value="BDCOM">BDCOM</option>
                <option value="CDATA">C-Data</option>
                <option value="TPLINK">TP-Link (DS-P7001)</option>
                <option value="DASAN">Dasan Zhone (DZS)</option>
                <option value="FIBERHOME">FiberHome</option>
                <option value="UNIWAY">Uniway</option>
                <option value="NOKIA">Nokia</option>
                <option value="TEJAS">Tejas</option>
                <option value="OPTRONIX">Optronix</option>
                <option value="DIGISOL">Digisol</option>
                <option value="HUAWEI">Huawei</option>
                <option value="ZTE">ZTE</option>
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

          {testResult && (
            <div
              className={`rounded-xl border p-3 text-xs space-y-1 ${
                testResult.success
                  ? 'bg-[#ECFDF5] border-[#A7F3D0] text-[#047857]'
                  : 'bg-[#FEF2F2] border-[#FECACA] text-[#B91C1C]'
              }`}
            >
              <div className="flex items-center justify-between font-semibold">
                <span>
                  {testResult.success
                    ? `SNMP Connected (${testResult.latencyMs} ms) — ${testResult.sysName}`
                    : `${testResult.diagnosis}: ${testResult.error || 'Unreachable'}`}
                </span>
              </div>
              <p>{testResult.sysDescr || testResult.hint}</p>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-[#E2E8F0]">
            <span className="inline-flex items-center text-xs text-[#047857] font-medium">
              <Lock className="w-3.5 h-3.5 mr-1" />
              Read-Only SNMP only (No Telnet/SSH or SNMP SET)
            </span>
            <div className="flex flex-wrap gap-2">
              {form.collectionMode === 'DIRECT_POLL' && (
                <Button
                  type="button"
                  variant="outline"
                  isLoading={isTesting}
                  onClick={handleTestConnection}
                >
                  Test SNMP Connection
                </Button>
              )}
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
      {/* MikroTik Strictly Read-Only SNMP NAT CLI Generator */}
      <Modal
        isOpen={isMikrotikOpen}
        onClose={() => setIsMikrotikOpen(false)}
        title="MikroTik Strictly Read-Only SNMP Setup & NAT CLI"
        subtitle="Forward external UDP (e.g. 2161) to your OLT private LAN IP port 161 without exposing Telnet/SSH."
        maxWidth="2xl"
      >
        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <Input
              label="OLT Private VLAN IP"
              value={mikrotikCfg.oltIp}
              onChange={(e) => setMikrotikCfg({ ...mikrotikCfg, oltIp: e.target.value })}
              placeholder="e.g. 172.18.18.3"
            />
            <Input
              label="External Forwarded UDP Port"
              value={mikrotikCfg.externalUdpPort}
              onChange={(e) => setMikrotikCfg({ ...mikrotikCfg, externalUdpPort: e.target.value })}
              placeholder="e.g. 2161"
            />
            <Input
              label="ACS Server Public IP (Whitelist)"
              value={mikrotikCfg.vpsIp}
              onChange={(e) => setMikrotikCfg({ ...mikrotikCfg, vpsIp: e.target.value })}
              placeholder="<YOUR_ACS_VPS_IP>"
            />
          </div>

          <div className="bg-[#FFFBEB] border border-[#FDE68A] rounded-xl p-3 text-xs text-[#B45309] space-y-1">
            <p className="font-semibold">Why external UDP {mikrotikCfg.externalUdpPort || '2161'} instead of 161?</p>
            <p>
              Many upstream ISPs block incoming UDP 161 against DDoS scanners. Forwarding UDP{' '}
              <code>{mikrotikCfg.externalUdpPort || '2161'}</code> &rarr; <code>{mikrotikCfg.oltIp || '172.18.18.3'}:161</code>{' '}
              restricted to your ACS VPS IP avoids blocks and keeps Telnet/SSH closed. Also ensure OLT{' '}
              <strong>Login Access List</strong> permits the incoming source IP and click <strong>Save</strong> on the OLT.
            </p>
          </div>

          <pre className="bg-[#0F172A] text-[#E2E8F0] p-3 rounded-xl text-xs overflow-x-auto">
{`/ip firewall address-list
add list=acs-snmp-cloud address=${mikrotikCfg.vpsIp.trim() || '<YOUR_ACS_VPS_IP>'} comment="ACS Read-Only SNMP"

/ip firewall nat
add chain=dstnat action=dst-nat protocol=udp dst-port=${mikrotikCfg.externalUdpPort.trim() || '2161'} src-address-list=acs-snmp-cloud to-addresses=${mikrotikCfg.oltIp.trim() || '172.18.18.3'} to-ports=161 comment="OLT Read-Only SNMP"`}
          </pre>

          <div className="flex justify-end space-x-2">
            <Button
              variant="primary"
              icon={Copy}
              onClick={() => {
                const cmd = `/ip firewall address-list\nadd list=acs-snmp-cloud address=${mikrotikCfg.vpsIp.trim() || '<YOUR_ACS_VPS_IP>'} comment="ACS Read-Only SNMP"\n\n/ip firewall nat\nadd chain=dstnat action=dst-nat protocol=udp dst-port=${mikrotikCfg.externalUdpPort.trim() || '2161'} src-address-list=acs-snmp-cloud to-addresses=${mikrotikCfg.oltIp.trim() || '172.18.18.3'} to-ports=161 comment="OLT Read-Only SNMP"`;
                navigator.clipboard.writeText(cmd);
                showToast('MikroTik RouterOS Read-Only SNMP commands copied.');
              }}
            >
              Copy RouterOS Commands
            </Button>
          </div>
        </div>
      </Modal>
      {/* Read-Only MIB / OID Subtree Probe Modal */}
      <Modal
        isOpen={oidModal.open}
        onClose={() => setOidModal((p) => ({ ...p, open: false }))}
        title={`Read-Only SNMP MIB Inspector (${selectedTarget?.name || 'OLT'})`}
        subtitle="Walk any SNMP subtree (Read-Only GETNEXT/BULK) to inspect raw vendor OIDs."
        maxWidth="2xl"
      >
        <div className="space-y-3">
          <div className="flex flex-wrap items-end gap-2">
            <div className="flex-1 min-w-[240px]">
              <Input
                label="Base Enterprise / MIB OID"
                value={oidModal.oid}
                onChange={(e) => setOidModal((p) => ({ ...p, oid: e.target.value }))}
                placeholder="e.g. 1.3.6.1.4.1.37950.1.1.5.12"
              />
            </div>
            <Button variant="primary" isLoading={oidModal.loading} onClick={() => handleProbeOid()}>
              Walk OID Subtree
            </Button>
            <Button variant="success" isLoading={oidModal.loading} onClick={handleFullDiscovery}>
              Run Full OLT Discovery
            </Button>
          </div>
          <div className="flex flex-wrap gap-1.5 text-xs">
            {[
              ['VSOL/Syrotech ONU', '1.3.6.1.4.1.37950.1.1.5.12'],
              ['VSOL/Syrotech Root', '1.3.6.1.4.1.37950'],
              ['NSComm/CT-EPON', '1.3.6.1.4.1.17409'],
              ['IEEE EPON MIB', '1.3.6.1.2.1.155'],
              ['Bridge MACs', '1.3.6.1.2.1.17.7.1.2.2'],
            ].map(([lbl, oid]) => (
              <button
                key={oid}
                type="button"
                onClick={() => handleProbeOid(oid)}
                className="px-2 py-1 rounded-md bg-[#F8FAFC] border border-[#E2E8F0] hover:bg-[#EFF6FF] text-[#334155]"
              >
                {lbl} ({oid})
              </button>
            ))}
          </div>

          {oidModal.discoveryJson && (
            <div className="bg-[#ECFDF5] border border-[#A7F3D0] rounded-xl p-3 text-xs text-[#047857] space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div>
                    <strong>sysObjectID:</strong>{' '}
                    <span className="font-mono">{oidModal.discoveryJson.system?.sysObjectID || 'N/A'}</span>
                    {' | '}
                    <strong>Enterprise Root:</strong>{' '}
                    <span className="font-mono">{oidModal.discoveryJson.system?.detectedEnterpriseRoot || 'N/A'}</span>
                  </div>
                  <div className="mt-0.5">
                    <strong>sysDescr:</strong> {oidModal.discoveryJson.system?.sysDescr || 'N/A'}
                  </div>
                </div>
                <div className="flex gap-2">
                  <Button
                    size="sm"
                    variant="secondary"
                    icon={Copy}
                    onClick={() => {
                      navigator.clipboard.writeText(JSON.stringify(oidModal.discoveryJson, null, 2));
                      showToast('Complete OLT SNMP discovery JSON copied to clipboard.');
                    }}
                  >
                    Copy JSON
                  </Button>
                  <Button
                    size="sm"
                    variant="primary"
                    icon={Download}
                    onClick={() => {
                      const blob = new Blob([JSON.stringify(oidModal.discoveryJson, null, 2)], {
                        type: 'application/json;charset=utf-8',
                      });
                      const u = URL.createObjectURL(blob);
                      const a = document.createElement('a');
                      a.href = u;
                      a.download = `olt-discovery-${selectedTarget?.name || 'olt'}.json`;
                      a.click();
                      URL.revokeObjectURL(u);
                    }}
                  >
                    Download Discovery JSON
                  </Button>
                </div>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {Object.entries(oidModal.discoveryJson.tablePrefixes || {}).map(([p, cnt]: any) => (
                  <span key={p} className="bg-white px-2 py-0.5 rounded border border-[#A7F3D0] font-mono text-[11px]">
                    {p} ({cnt})
                  </span>
                ))}
              </div>
            </div>
          )}

          {oidModal.error && (
            <div className="p-2.5 rounded-lg bg-[#FEF2F2] border border-[#FECACA] text-xs text-[#B91C1C]">
              {oidModal.error}
            </div>
          )}

          <div className="bg-[#0F172A] text-[#E2E8F0] rounded-xl p-3 max-h-72 overflow-y-auto font-mono text-xs space-y-1">
            {oidModal.loading ? (
              <div className="text-[#94A3B8]">Walking {oidModal.oid} (Read-Only)...</div>
            ) : oidModal.rows.length === 0 ? (
              <div className="text-[#94A3B8]">No OID rows returned for {oidModal.oid}.</div>
            ) : (
              oidModal.rows.map((r, i) => (
                <div key={i} className="flex justify-between gap-3 border-b border-[#1E293B] pb-0.5">
                  <span className="text-[#38BDF8] break-all">{r.oid}</span>
                  <span className="text-[#A7F3D0] shrink-0">{r.text || r.num}</span>
                </div>
              ))
            )}
          </div>
        </div>
      </Modal>
    </Shell>
  );
};
