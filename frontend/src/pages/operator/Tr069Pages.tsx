import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  Cpu,
  Play,
  RefreshCw,
  Search,
  RotateCcw,
  AlertTriangle,
  Wifi,
  Globe,
  Terminal,
  Copy,
  Check,
  Clock,
  CheckCircle2,
  XCircle,
  Radio,
  ArrowRight,
  Sliders,
  ShieldAlert,
  Link2,
  Activity,
} from 'lucide-react';
import { Shell } from '../../components/layout/Shell.js';
import { StatCard } from '../../components/ui/StatCard.js';
import { DataTable, Column } from '../../components/ui/DataTable.js';
import { Badge } from '../../components/ui/Badge.js';
import { Button } from '../../components/ui/Button.js';
import { Modal } from '../../components/ui/Modal.js';
import { Card } from '../../components/ui/Card.js';
import { api } from '../../services/api.js';
import { useAuth } from '../../context/AuthContext.js';
import { copyToClipboard } from '../../utils/clipboard.js';
import { formatDbm } from '../../utils/format.js';
import { toast } from '../../components/ui/Feedback.js';

/* ============================================================================
 * 1. TR-069 Overview (/operator/tr069/overview)
 * ============================================================================ */
export const Tr069Overview: React.FC = () => {
  const [summary, setSummary] = useState<any>(null);
  const [cwmpStats, setCwmpStats] = useState<any>(null);
  const [unmatchedCount, setUnmatchedCount] = useState<number>(0);
  const [isLoading, setIsLoading] = useState(true);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const navigate = useNavigate();
  const { tenant } = useAuth();

  const loadData = useCallback(async () => {
    setIsLoading(true);
    try {
      const [dashRes, cwmpRes, pendRes] = await Promise.all([
        api.getOperatorDashboard(),
        api.getCwmpStatus(),
        api.getOperatorPendingMappings({ status: 'pending', limit: 1 }).catch(() => null),
      ]);
      if (dashRes?.success) setSummary(dashRes.summary);
      if (cwmpRes?.success) setCwmpStats(cwmpRes);
      if (pendRes?.success) setUnmatchedCount(pendRes.total ?? pendRes.mappings?.length ?? 0);
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const activeHost = window.location.hostname || 'localhost';
  const tenantSlug = (tenant?.slug || '').trim().toLowerCase();
  const endpoints = [
    {
      label: 'Alt CWMP Port 9090 (Primary ONT Endpoint)',
      url: cwmpStats?.port9090CwmpUrl || `http://${activeHost}:9090/tr069/${tenantSlug}`,
      key: '9090',
    },
    {
      label: 'Standard CWMP Port 7547',
      url: cwmpStats?.port7547CwmpUrl || `http://${activeHost}:7547/tr069/${tenantSlug}`,
      key: '7547',
    },
    {
      label: 'HTTP Proxy Path (Port 80)',
      url: cwmpStats?.port80CwmpUrl || `http://${activeHost}/tr069/${tenantSlug}`,
      key: '80',
    },
  ];

  const handleCopy = async (txt: string, key: string) => {
    await copyToClipboard(txt);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 1800);
  };

  return (
    <Shell
      portalType="operator"
      title="ACS overview"
      subtitle="TR-069 Issue 1 Amendment 1 & Amendment 4 (CWMP v1.0 / v1.1 / v1.2 / v1.3) Engine"
      breadcrumbs={[{ label: 'TR-069' }, { label: 'Overview' }]}
      cwmpOnline={cwmpStats ? cwmpStats.status !== 'offline' : undefined}
      primaryAction={
        <Button size="sm" variant="secondary" icon={RefreshCw} isLoading={isLoading} onClick={loadData}>
          Refresh Engine Stats
        </Button>
      }
    >
      <div className="space-y-5">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <StatCard
            title="Managed ONTs"
            value={summary?.totalDevices ?? 0}
            subtitle={`${summary?.onlineDevices ?? 0} online now`}
            icon={Cpu}
            variant="sky"
            onClick={() => navigate('/operator/devices')}
          />
          <StatCard
            title="Pending CWMP Tasks"
            value={summary?.pendingTasksCount ?? 0}
            subtitle="Queued / awaiting Inform"
            icon={Clock}
            variant="purple"
            onClick={() => navigate('/operator/tr069/tasks?status=pending')}
          />
          <StatCard
            title="CWMP Faults"
            value={summary?.cwmpFaultsCount ?? 0}
            subtitle="Failed / Fault 9000–9032"
            icon={ShieldAlert}
            variant="rose"
            onClick={() => navigate('/operator/tr069/tasks?status=faults')}
          />
          <StatCard
            title="Unmatched Devices"
            value={unmatchedCount}
            subtitle="Awaiting tenant claim"
            icon={Link2}
            variant="amber"
            onClick={() => navigate('/operator/tr069/unmatched')}
          />
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          <Card className="lg:col-span-7 p-5 space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-sm font-semibold text-slate-900">Active CWMP ACS Endpoints</h3>
                <p className="text-xs text-slate-500">
                  Configure on subscriber ONTs — supports HTTP Digest/Basic auth &amp; dynamic Connection Request
                </p>
              </div>
              <Badge variant="success" dot>
                Ports: {(cwmpStats?.listeningPorts || [7547, 9090]).join(', ')}
              </Badge>
            </div>

            <div className="space-y-2.5">
              {endpoints.map((ep) => (
                <div
                  key={ep.key}
                  className="flex items-center justify-between bg-slate-50 border border-slate-200 rounded-lg px-3.5 py-2.5"
                >
                  <div className="min-w-0 pr-3">
                    <p className="text-xs font-semibold text-slate-500">{ep.label}</p>
                    <p className="text-xs font-mono text-slate-900 truncate">{ep.url}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleCopy(ep.url, ep.key)}
                    className="px-2.5 py-1 text-xs font-medium bg-white border border-slate-200 rounded-md hover:border-brand-600 flex items-center space-x-1 shrink-0"
                  >
                    {copiedKey === ep.key ? (
                      <Check className="w-3.5 h-3.5 text-emerald-600" />
                    ) : (
                      <Copy className="w-3.5 h-3.5 text-slate-500" />
                    )}
                    <span>{copiedKey === ep.key ? 'Copied' : 'Copy'}</span>
                  </button>
                </div>
              ))}
            </div>
          </Card>

          <Card className="lg:col-span-5 p-5 space-y-3">
            <h3 className="text-sm font-semibold text-slate-900">TR-069 Protocol &amp; Operations Launchpad</h3>
            <p className="text-xs text-slate-500">
              CWMP v1.0 strict session fallback, v1.1 GPN/GPV/SPV &amp; v1.3 (cwmp-1-2) RPCs (`AutonomousTransferComplete`, `ScheduleDownload`, `CancelTransfer`, `GetAllQueuedTransfers`, `ChangeDUState`).
            </p>
            <div className="grid grid-cols-2 gap-2.5 pt-1">
              {[
                { label: 'Remote Actions', path: '/operator/tr069/actions', icon: Play },
                { label: 'Parameter Explorer', path: '/operator/tr069/parameters', icon: Terminal },
                { label: 'Task History', path: '/operator/tr069/tasks', icon: Clock },
                { label: 'Inform & Faults', path: '/operator/tr069/informs', icon: Activity },
              ].map((item) => {
                const Icon = item.icon;
                return (
                  <button
                    key={item.path}
                    type="button"
                    onClick={() => navigate(item.path)}
                    className="p-3 text-left rounded-xl border border-slate-200 bg-slate-50 hover:bg-brand-50 hover:border-brand-200 transition flex items-center justify-between"
                  >
                    <span className="flex items-center space-x-2 text-xs font-semibold text-slate-900">
                      <Icon className="w-4 h-4 text-brand-600" />
                      <span>{item.label}</span>
                    </span>
                    <ArrowRight className="w-3.5 h-3.5 text-slate-400" />
                  </button>
                );
              })}
            </div>
          </Card>
        </div>
      </div>
    </Shell>
  );
};

/* ============================================================================
 * 2. Remote Actions Console (/operator/tr069/actions)
 * ============================================================================ */
export const Tr069RemoteActions: React.FC = () => {
  const [devices, setDevices] = useState<any[]>([]);
  const [selectedId, setSelectedId] = useState<string>('');
  const [search, setSearch] = useState('');
  const [pingHost, setPingHost] = useState('8.8.8.8');
  const [isLoading, setIsLoading] = useState(true);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [confirmModal, setConfirmModal] = useState<'reboot' | 'factory-reset' | null>(null);
  const [confirmText, setConfirmText] = useState('');

  useEffect(() => {
    setIsLoading(true);
    api
      .getDevices({ limit: 200 })
      .then((res) => {
        if (res?.success && Array.isArray(res.devices)) {
          setDevices(res.devices);
          if (res.devices.length > 0 && !selectedId) {
            setSelectedId(res.devices[0]._id);
          }
        }
      })
      .finally(() => setIsLoading(false));
  }, []);

  const filteredDevices = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return devices;
    return devices.filter((d) =>
      [d.serialNumber, d.macAddress, d.modelName, d.ipAddress]
        .filter(Boolean)
        .join(' ')
        .toLowerCase()
        .includes(q)
    );
  }, [devices, search]);

  const selectedDevice = devices.find((d) => d._id === selectedId) || null;

  const runAction = async (actionKey: string, fn: () => Promise<any>) => {
    if (!selectedDevice) return;
    setBusyAction(actionKey);
    setFeedback(null);
    try {
      const res = await fn();
      setFeedback({
        type: res?.success ? 'success' : 'error',
        text: res?.success
          ? res.message || `${actionKey} queued for ${selectedDevice.serialNumber}.`
          : res?.error || `${actionKey} failed.`,
      });
    } catch (err: any) {
      setFeedback({ type: 'error', text: err.message || `${actionKey} failed.` });
    } finally {
      setBusyAction(null);
    }
  };

  const handleConfirmCritical = async () => {
    if (!selectedDevice || !confirmModal) return;
    const action = confirmModal;
    if (action === 'factory-reset' && confirmText.trim().toUpperCase() !== 'CONFIRM') {
      return;
    }
    setConfirmModal(null);
    setConfirmText('');
    await runAction(action === 'reboot' ? 'Reboot' : 'FactoryReset', () =>
      api.post(`/operator/devices/${selectedDevice._id}/actions/${action}`)
    );
  };

  return (
    <Shell
      portalType="operator"
      title="Remote actions"
      subtitle="Dispatch live CWMP Connection Requests, parameter syncs, diagnostics, reboot, and recovery RPCs"
      breadcrumbs={[{ label: 'TR-069', href: '/operator/tr069/overview' }, { label: 'Remote Actions' }]}
    >
      <div className="space-y-5">
        {feedback && (
          <div
            className={`px-4 py-2.5 rounded-xl border text-xs font-medium flex items-center justify-between ${
              feedback.type === 'success'
                ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
                : 'bg-rose-50 border-rose-200 text-rose-700'
            }`}
          >
            <span>{feedback.text}</span>
            <button type="button" onClick={() => setFeedback(null)} className="text-xs font-semibold">
              Dismiss
            </button>
          </div>
        )}

        <Card className="p-4 flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="flex flex-1 flex-wrap items-center gap-3">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Filter device..."
                className="pl-8 pr-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg w-48 focus:outline-none focus:border-brand-600"
              />
            </div>

            <select
              value={selectedId}
              onChange={(e) => setSelectedId(e.target.value)}
              disabled={isLoading || filteredDevices.length === 0}
              className="px-3 py-1.5 text-xs bg-white border border-slate-300 rounded-lg text-slate-900 min-w-[260px] focus:outline-none focus:border-brand-600"
            >
              {filteredDevices.length === 0 ? (
                <option value="">No ONTs available</option>
              ) : (
                filteredDevices.map((d) => (
                  <option key={d._id} value={d._id}>
                    {d.serialNumber} · {d.macAddress} ({d.status})
                  </option>
                ))
              )}
            </select>
          </div>

          {selectedDevice && (
            <div className="flex items-center space-x-2">
              <Badge variant={selectedDevice.status === 'online' ? 'success' : 'danger'} dot>
                {selectedDevice.status}
              </Badge>
              <span className="text-xs text-slate-500 font-mono">
                {selectedDevice.modelName || selectedDevice.manufacturer}
              </span>
            </div>
          )}
        </Card>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          <Card className="p-4 space-y-3">
            <div className="flex items-center space-x-2">
              <Radio className="w-4 h-4 text-brand-600" />
              <h3 className="text-sm font-semibold text-slate-900">Summon &amp; Session Wakeup</h3>
            </div>
            <p className="text-xs text-slate-500">
              Trigger HTTP Connection Request to wake the ONT immediately for queued CWMP RPCs.
            </p>
            <Button
              size="sm"
              variant="primary"
              icon={Play}
              disabled={!selectedDevice}
              isLoading={busyAction === 'Summon'}
              onClick={() => runAction('Summon', () => api.summonDevice(selectedDevice._id))}
            >
              Summon ONT Now
            </Button>
          </Card>

          <Card className="p-4 space-y-3">
            <div className="flex items-center space-x-2">
              <RefreshCw className="w-4 h-4 text-emerald-600" />
              <h3 className="text-sm font-semibold text-slate-900">Full Parameter Refresh (GPV)</h3>
            </div>
            <p className="text-xs text-slate-500">
              Re-read DeviceInfo, WAN connections, optical RX/TX, Wi-Fi SSIDs, and connected hosts.
            </p>
            <Button
              size="sm"
              variant="secondary"
              icon={RefreshCw}
              disabled={!selectedDevice}
              isLoading={busyAction === 'RefreshTelemetry'}
              onClick={() =>
                runAction('RefreshTelemetry', () =>
                  api.post(`/operator/devices/${selectedDevice._id}/refresh-telemetry`)
                )
              }
            >
              Sync Full TR-069 Telemetry
            </Button>
          </Card>

          <Card className="p-4 space-y-3">
            <div className="flex items-center space-x-2">
              <Globe className="w-4 h-4 text-violet-500" />
              <h3 className="text-sm font-semibold text-slate-900">Sync Live WAN Profiles</h3>
            </div>
            <p className="text-xs text-slate-500">
              Query TR-098 / TR-181 WAN connection instances and PPPoE/IPoE/VLAN link parameters.
            </p>
            <Button
              size="sm"
              variant="secondary"
              icon={Globe}
              disabled={!selectedDevice}
              isLoading={busyAction === 'SyncWAN'}
              onClick={() => runAction('SyncWAN', () => api.syncLiveWanProfiles(selectedDevice._id))}
            >
              Sync WAN Tree
            </Button>
          </Card>

          <Card className="p-4 space-y-3">
            <div className="flex items-center space-x-2">
              <Wifi className="w-4 h-4 text-brand-700" />
              <h3 className="text-sm font-semibold text-slate-900">Scan Neighbor Wi-Fi Channels</h3>
            </div>
            <p className="text-xs text-slate-500">
              Request site interference scan across surrounding 2.4GHz and 5GHz APs.
            </p>
            <Button
              size="sm"
              variant="secondary"
              icon={Wifi}
              disabled={!selectedDevice}
              isLoading={busyAction === 'ScanWiFi'}
              onClick={() => runAction('ScanWiFi', () => api.scanNeighborWiFi(selectedDevice._id))}
            >
              Scan Neighbor Wi-Fi
            </Button>
          </Card>

          <Card className="p-4 space-y-3">
            <div className="flex items-center space-x-2">
              <Activity className="w-4 h-4 text-brand-600" />
              <h3 className="text-sm font-semibold text-slate-900">CPE IPPing Diagnostics</h3>
            </div>
            <div className="flex items-center space-x-2">
              <input
                type="text"
                value={pingHost}
                onChange={(e) => setPingHost(e.target.value)}
                className="flex-1 px-2.5 py-1.5 text-xs bg-slate-50 border border-slate-300 rounded-lg font-mono"
                placeholder="8.8.8.8"
              />
              <Button
                size="sm"
                variant="outline"
                disabled={!selectedDevice || !pingHost.trim()}
                isLoading={busyAction === 'PingDiag'}
                onClick={() =>
                  runAction('PingDiag', () =>
                    api.post(`/operator/devices/${selectedDevice._id}/diagnostics/run`, {
                      type: 'ping',
                      targetHost: pingHost.trim(),
                      count: 4,
                    })
                  )
                }
              >
                Run Ping
              </Button>
            </div>
          </Card>

          <Card className="p-4 space-y-3 border-rose-200">
            <div className="flex items-center space-x-2">
              <AlertTriangle className="w-4 h-4 text-rose-600" />
              <h3 className="text-sm font-semibold text-rose-700">Critical Recovery RPCs</h3>
            </div>
            <p className="text-xs text-slate-500">
              Service-impacting RPCs require explicit confirmation before dispatch.
            </p>
            <div className="flex items-center space-x-2">
              <Button
                size="sm"
                variant="secondary"
                icon={RotateCcw}
                disabled={!selectedDevice}
                onClick={() => setConfirmModal('reboot')}
              >
                Reboot
              </Button>
              <Button
                size="sm"
                variant="danger"
                icon={AlertTriangle}
                disabled={!selectedDevice}
                onClick={() => {
                  setConfirmText('');
                  setConfirmModal('factory-reset');
                }}
              >
                Factory Reset
              </Button>
            </div>
          </Card>
        </div>
      </div>

      <Modal
        isOpen={Boolean(confirmModal)}
        onClose={() => setConfirmModal(null)}
        title={confirmModal === 'factory-reset' ? 'Confirm Factory Reset RPC' : 'Confirm Device Reboot'}
        subtitle={selectedDevice ? `${selectedDevice.serialNumber} (${selectedDevice.macAddress})` : ''}
      >
        <div className="space-y-4">
          <p className="text-xs text-slate-700">
            {confirmModal === 'factory-reset'
              ? 'This sends TR-069 FactoryReset, erasing subscriber Wi-Fi & WAN configuration unless re-provisioned via ZTP.'
              : 'This sends TR-069 Reboot and will temporarily disconnect the subscriber session.'}
          </p>
          {confirmModal === 'factory-reset' && (
            <div>
              <label className="block text-xs font-semibold text-rose-700 mb-1">
                Type CONFIRM to authorize Factory Reset
              </label>
              <input
                type="text"
                value={confirmText}
                onChange={(e) => setConfirmText(e.target.value)}
                placeholder="CONFIRM"
                className="w-full px-3 py-2 text-xs border border-rose-200 rounded-lg font-mono focus:outline-none focus:border-rose-600"
              />
            </div>
          )}
          <div className="flex justify-end space-x-2 pt-2">
            <Button size="sm" variant="secondary" onClick={() => setConfirmModal(null)}>
              Cancel
            </Button>
            <Button
              size="sm"
              variant="danger"
              disabled={confirmModal === 'factory-reset' && confirmText.trim().toUpperCase() !== 'CONFIRM'}
              onClick={handleConfirmCritical}
            >
              Execute RPC
            </Button>
          </div>
        </div>
      </Modal>
    </Shell>
  );
};

/* ============================================================================
 * 3. Parameter Explorer (/operator/tr069/parameters)
 * ============================================================================ */
export const Tr069ParameterExplorer: React.FC = () => {
  const [devices, setDevices] = useState<any[]>([]);
  const [selectedId, setSelectedId] = useState('');
  const [rawParams, setRawParams] = useState<Record<string, any>>({});
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('all');
  const [isLoading, setIsLoading] = useState(true);
  const [isResyncing, setIsResyncing] = useState(false);
  const [copiedPath, setCopiedPath] = useState<string | null>(null);

  useEffect(() => {
    api.getDevices({ limit: 200 }).then((res) => {
      if (res?.success && Array.isArray(res.devices) && res.devices.length > 0) {
        setDevices(res.devices);
        setSelectedId(res.devices[0]._id);
      } else {
        setIsLoading(false);
      }
    });
  }, []);

  const loadWorkspaceParams = useCallback(async (id: string) => {
    if (!id) return;
    setIsLoading(true);
    try {
      const res = await api.get(`/operator/devices/${encodeURIComponent(id)}/workspace`);
      const paramsObj =
        res?.workspace?.rawParameters ||
        res?.workspace?.discovery?.rawParameters ||
        res?.device?.rawParameters ||
        {};
      setRawParams(paramsObj);
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    if (selectedId) loadWorkspaceParams(selectedId);
  }, [selectedId, loadWorkspaceParams]);

  const handleResync = async () => {
    if (!selectedId) return;
    setIsResyncing(true);
    try {
      await api.post(`/operator/devices/${encodeURIComponent(selectedId)}/refresh-telemetry`);
      await loadWorkspaceParams(selectedId);
    } finally {
      setIsResyncing(false);
    }
  };

  const rows = useMemo(() => {
    const entries = Object.entries(rawParams || {}).map(([path, val]) => {
      let cat = 'Other';
      if (path.includes('DeviceInfo')) cat = 'DeviceInfo';
      else if (path.includes('ManagementServer')) cat = 'ManagementServer';
      else if (path.includes('WANDevice') || path.includes('WANIPConnection') || path.includes('WANPPPConnection') || path.includes('Device.PPP') || path.includes('Device.IP')) cat = 'WAN';
      else if (path.includes('WLANConfiguration') || path.includes('Device.WiFi')) cat = 'Wi-Fi';
      else if (path.includes('Optical') || path.includes('EPON') || path.includes('GPON') || path.includes('PON')) cat = 'Optical';
      else if (path.includes('Hosts')) cat = 'Hosts';
      return { path, value: val == null ? '' : String(val), category: cat };
    });

    const q = search.trim().toLowerCase();
    return entries.filter((r) => {
      if (category !== 'all' && r.category !== category) return false;
      if (!q) return true;
      return r.path.toLowerCase().includes(q) || r.value.toLowerCase().includes(q);
    });
  }, [rawParams, search, category]);

  const columns: Column<{ path: string; value: string; category: string }>[] = [
    {
      header: 'Category',
      accessor: (r) => <Badge variant="info">{r.category}</Badge>,
      sortValue: (r) => r.category,
    },
    {
      header: 'TR-069 Parameter Path',
      accessor: (r) => <span className="font-mono text-xs text-slate-900 break-all">{r.path}</span>,
      sortValue: (r) => r.path,
    },
    {
      header: 'Value',
      accessor: (r) => (
        <span className="font-mono text-xs text-slate-700 break-all">
          {r.value || <span className="text-slate-400">—</span>}
        </span>
      ),
    },
    {
      header: '',
      className: 'text-right',
      accessor: (r) => (
        <button
          type="button"
          onClick={async () => {
            await copyToClipboard(r.path);
            setCopiedPath(r.path);
            setTimeout(() => setCopiedPath(null), 1500);
          }}
          className="p-1 text-slate-500 hover:text-brand-600 rounded"
          title="Copy path"
        >
          {copiedPath === r.path ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
        </button>
      ),
    },
  ];

  return (
    <Shell
      portalType="operator"
      title="Parameters"
      subtitle="Browse discovered TR-098 / TR-181 parameter trees without Fault 9005 speculative guessing"
      breadcrumbs={[{ label: 'TR-069', href: '/operator/tr069/overview' }, { label: 'Parameter Explorer' }]}
      primaryAction={
        <Button size="sm" variant="primary" icon={RefreshCw} isLoading={isResyncing} onClick={handleResync} disabled={!selectedId}>
          Resync Parameter Tree
        </Button>
      }
    >
      <DataTable
        title="Discovered Parameter Tree"
        subtitle={`${rows.length} parameters matching filter`}
        headerIcon={<Terminal className="w-4 h-4 text-brand-600" />}
        columns={columns}
        data={rows}
        keyExtractor={(r) => r.path}
        isLoading={isLoading}
        searchable
        searchValue={search}
        onSearchChange={setSearch}
        searchPlaceholder="Filter parameter path or value..."
        pageSize={25}
        filterSlot={
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={selectedId}
              onChange={(e) => setSelectedId(e.target.value)}
              className="px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-lg text-slate-900 max-w-[230px]"
            >
              {devices.map((d) => (
                <option key={d._id} value={d._id}>
                  {d.serialNumber} ({d.modelName || 'ONT'})
                </option>
              ))}
            </select>
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-lg text-slate-700"
            >
              <option value="all">All Categories</option>
              <option value="DeviceInfo">DeviceInfo</option>
              <option value="ManagementServer">ManagementServer</option>
              <option value="WAN">WAN</option>
              <option value="Wi-Fi">Wi-Fi</option>
              <option value="Optical">Optical</option>
              <option value="Hosts">Hosts</option>
              <option value="Other">Other</option>
            </select>
          </div>
        }
      />
    </Shell>
  );
};

/* ============================================================================
 * 4. Task History & Faults (/operator/tr069/tasks)
 * ============================================================================ */
export const Tr069TaskHistory: React.FC = () => {
  const [searchParams, setSearchParams] = useSearchParams();
  const [statusFilter, setStatusFilter] = useState(searchParams.get('status') || 'all');
  const [search, setSearch] = useState('');
  const [tasks, setTasks] = useState<any[]>([]);
  const [counts, setCounts] = useState({ total: 0, pendingCount: 0, faultCount: 0 });
  const [isLoading, setIsLoading] = useState(true);

  const loadTasks = useCallback(async () => {
    setIsLoading(true);
    try {
      const res = await api.getTr069Tasks({
        status: statusFilter,
        search: search || undefined,
        limit: 100,
      });
      if (res?.success) {
        setTasks(res.tasks || []);
        setCounts({
          total: res.total ?? 0,
          pendingCount: res.pendingCount ?? 0,
          faultCount: res.faultCount ?? 0,
        });
      }
    } finally {
      setIsLoading(false);
    }
  }, [statusFilter, search]);

  useEffect(() => {
    loadTasks();
  }, [loadTasks]);

  const handleStatusChange = (val: string) => {
    setStatusFilter(val);
    setSearchParams(val === 'all' ? {} : { status: val });
  };

  const columns: Column<any>[] = [
    {
      header: 'Timestamp',
      accessor: (t) => (
        <span className="text-xs text-slate-600 tabular-nums whitespace-nowrap">
          {new Date(t.createdAt).toLocaleString('en-GB')}
        </span>
      ),
      sortValue: (t) => new Date(t.createdAt).getTime(),
    },
    {
      header: 'Device (MAC / Serial)',
      accessor: (t) => (
        <div>
          <p className="font-mono text-xs font-semibold text-slate-900">
            {t.deviceId?.serialNumber || '—'}
          </p>
          <p className="font-mono text-xs text-slate-500">{t.deviceId?.macAddress || ''}</p>
        </div>
      ),
    },
    {
      header: 'RPC / Action',
      accessor: (t) => <span className="font-semibold text-slate-900">{t.action}</span>,
      sortValue: (t) => t.action || '',
    },
    {
      header: 'Status',
      accessor: (t) => {
        const st = String(t.status || '').toLowerCase();
        const variant =
          st === 'success' || st === 'completed'
            ? 'success'
            : ['failed', 'rejected', 'timed_out', 'verification_failed'].includes(st)
            ? 'danger'
            : 'info';
        return (
          <Badge variant={variant} dot>
            {t.status}
          </Badge>
        );
      },
      sortValue: (t) => t.status || '',
    },
    {
      header: 'Details / Fault',
      accessor: (t) => (
        <span className="text-xs text-slate-500 max-w-[300px] block truncate">
          {t.errorMessage || (t.completedAt ? `Completed ${new Date(t.completedAt).toLocaleTimeString('en-GB')}` : 'Queued for CPE session')}
        </span>
      ),
    },
  ];

  return (
    <Shell
      portalType="operator"
      title="Tasks and faults"
      subtitle="Tenant-scoped TR-069 RPC executions, queued provisioning tasks, and fault diagnostics"
      breadcrumbs={[{ label: 'TR-069', href: '/operator/tr069/overview' }, { label: 'Task History' }]}
      primaryAction={
        <Button size="sm" variant="secondary" icon={RefreshCw} isLoading={isLoading} onClick={loadTasks}>
          Refresh
        </Button>
      }
    >
      <div className="space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <StatCard title="Matching Tasks" value={counts.total} icon={Clock} variant="sky" />
          <StatCard title="Pending Queue" value={counts.pendingCount} icon={Sliders} variant="purple" onClick={() => handleStatusChange('pending')} />
          <StatCard title="Failed / Faults" value={counts.faultCount} icon={XCircle} variant="rose" onClick={() => handleStatusChange('faults')} />
        </div>

        <DataTable
          title="TR-069 Task Execution Log"
          columns={columns}
          data={tasks}
          keyExtractor={(t) => t._id}
          isLoading={isLoading}
          searchable
          searchValue={search}
          onSearchChange={setSearch}
          searchPlaceholder="Search action, request ID, or error..."
          pageSize={20}
          filterSlot={
            <div className="flex items-center space-x-1 bg-slate-50 p-0.5 rounded-lg border border-slate-200">
              {[
                { id: 'all', label: 'All' },
                { id: 'pending', label: 'Pending' },
                { id: 'success', label: 'Success' },
                { id: 'faults', label: 'Faults' },
              ].map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => handleStatusChange(tab.id)}
                  className={`px-2.5 py-1 text-xs font-medium rounded-md transition ${
                    statusFilter === tab.id ? 'bg-brand-600 text-white' : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          }
        />
      </div>
    </Shell>
  );
};

/* ============================================================================
 * 5. Unmatched Devices (/operator/tr069/unmatched)
 * ============================================================================ */
export const Tr069UnmatchedDevices: React.FC = () => {
  const [mappings, setMappings] = useState<any[]>([]);
  const [search, setSearch] = useState('');
  const [isLoading, setIsLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const loadUnmatched = useCallback(async () => {
    setIsLoading(true);
    try {
      const res = await api.getOperatorPendingMappings({ status: 'PENDING', search: search || undefined, limit: 100 });
      if (res?.success) {
        setMappings(res.items || []);
      }
    } finally {
      setIsLoading(false);
    }
  }, [search]);

  useEffect(() => {
    loadUnmatched();
  }, [loadUnmatched]);

  const handleClaim = async (id: string) => {
    setBusyId(id);
    try {
      const res = await api.claimPendingMapping(id);
      if (res?.success) {
        setNotice(res.message || 'Device added to your inventory.');
        await loadUnmatched();
      } else {
        toast.error(res?.error || 'Could not claim this device');
      }
    } finally {
      setBusyId(null);
    }
  };

  const handleClaimAll = async () => {
    setBusyId('ALL');
    try {
      const res = await api.claimAllPendingMappings();
      if (res?.success) {
        setNotice(res.message || 'Devices added to your inventory.');
        await loadUnmatched();
      } else {
        toast.error(res?.error || 'Could not claim the devices');
      }
    } finally {
      setBusyId(null);
    }
  };

  const columns: Column<any>[] = [
    {
      header: 'Serial Number',
      accessor: (m) => <span className="font-mono font-semibold text-slate-900">{m.serialNumber || '—'}</span>,
      sortValue: (m) => m.serialNumber || '',
    },
    {
      header: 'MAC / OUI',
      accessor: (m) => (
        <span className="font-mono text-xs text-slate-700">
          {m.macAddress || m.oui || '—'}
        </span>
      ),
    },
    {
      header: 'Vendor / Model',
      accessor: (m) => `${m.manufacturer || 'Generic'} ${m.modelName || ''}`,
    },
    {
      header: 'Last IP Address',
      accessor: (m) => <span className="font-mono text-xs">{m.ipAddress || '—'}</span>,
    },
    {
      header: 'Received At',
      accessor: (m) => (
        <span className="text-xs text-slate-500 tabular-nums">
          {m.lastSeenAt || m.createdAt ? new Date(m.lastSeenAt || m.createdAt).toLocaleString('en-GB') : '—'}
        </span>
      ),
    },
    {
      header: 'Action',
      className: 'text-right',
      accessor: (m) => (
        <Button
          size="sm"
          variant="primary"
          isLoading={busyId === m._id}
          onClick={() => handleClaim(m._id)}
        >
          Claim to Fleet
        </Button>
      ),
    },
  ];

  return (
    <Shell
      portalType="operator"
      title="Unmatched devices"
      subtitle="Pending ONTs awaiting strict MAC/Serial tenant binding (zero PPPoE cross-tenant leakage)"
      breadcrumbs={[{ label: 'TR-069', href: '/operator/tr069/overview' }, { label: 'Unmatched Devices' }]}
      primaryAction={
        <div className="flex items-center space-x-2">
          <Button size="sm" variant="secondary" icon={RefreshCw} isLoading={isLoading} onClick={loadUnmatched}>
            Refresh
          </Button>
          {mappings.length > 0 && (
            <Button size="sm" variant="primary" isLoading={busyId === 'ALL'} onClick={handleClaimAll}>
              Claim All Eligible
            </Button>
          )}
        </div>
      }
    >
      <div className="space-y-4">
        {notice && (
          <div className="px-4 py-2.5 rounded-xl bg-emerald-50 border border-emerald-200 text-xs font-medium text-emerald-700">
            {notice}
          </div>
        )}
        <DataTable
          title="Pending Operator Mapping Queue"
          columns={columns}
          data={mappings}
          keyExtractor={(m) => m._id}
          isLoading={isLoading}
          searchable
          searchValue={search}
          onSearchChange={setSearch}
          searchPlaceholder="Search serial, MAC, or IP..."
          emptyMessage="No unmatched TR-069 devices waiting to be claimed."
        />
      </div>
    </Shell>
  );
};

/* ============================================================================
 * 6. Inform & CWMP Fault Logs (/operator/tr069/informs)
 * ============================================================================ */
export const Tr069InformLogs: React.FC = () => {
  const [logs, setLogs] = useState<any[]>([]);
  const [rpcMethod, setRpcMethod] = useState('all');
  const [faultsOnly, setFaultsOnly] = useState(false);
  const [search, setSearch] = useState('');
  const [isLoading, setIsLoading] = useState(true);

  const loadLogs = useCallback(async () => {
    setIsLoading(true);
    try {
      const res = await api.getTr069Informs({
        rpcMethod,
        faultsOnly,
        search: search || undefined,
        limit: 100,
      });
      if (res?.success) {
        setLogs(res.logs || []);
      }
    } finally {
      setIsLoading(false);
    }
  }, [rpcMethod, faultsOnly, search]);

  useEffect(() => {
    loadLogs();
  }, [loadLogs]);

  const columns: Column<any>[] = [
    {
      header: 'Timestamp',
      accessor: (l) => (
        <span className="text-xs text-slate-600 tabular-nums whitespace-nowrap">
          {new Date(l.timestamp || l.createdAt).toLocaleString('en-GB')}
        </span>
      ),
    },
    {
      header: 'Direction',
      accessor: (l) => (
        <Badge variant={l.direction === 'CPE->ACS' ? 'info' : 'purple'}>
          {l.direction || 'CPE->ACS'}
        </Badge>
      ),
    },
    {
      header: 'Serial Number',
      accessor: (l) => <span className="font-mono text-xs font-semibold">{l.serialNumber || '—'}</span>,
    },
    {
      header: 'RPC Method',
      accessor: (l) => <span className="font-mono text-xs text-slate-900">{l.rpcMethod}</span>,
    },
    {
      header: 'Fault / Status',
      accessor: (l) =>
        l.faultCode ? (
          <Badge variant="danger">
            Fault {l.faultCode}: {l.faultString || ''}
          </Badge>
        ) : (
          <Badge variant="success">OK</Badge>
        ),
    },
    {
      header: 'Duration',
      accessor: (l) => (
        <span className="text-xs text-slate-500 tabular-nums">
          {typeof l.durationMs === 'number' ? `${l.durationMs} ms` : '—'}
        </span>
      ),
    },
  ];

  return (
    <Shell
      portalType="operator"
      title="Router sessions"
      subtitle="Audit live TR-069 SOAP envelopes, Inform event codes, AutonomousTransferComplete, and CWMP faults"
      breadcrumbs={[{ label: 'TR-069', href: '/operator/tr069/overview' }, { label: 'Inform & Faults' }]}
      primaryAction={
        <Button size="sm" variant="secondary" icon={RefreshCw} isLoading={isLoading} onClick={loadLogs}>
          Refresh Logs
        </Button>
      }
    >
      <DataTable
        title="CWMP Session Stream"
        columns={columns}
        data={logs}
        keyExtractor={(l) => l._id}
        isLoading={isLoading}
        searchable
        searchValue={search}
        onSearchChange={setSearch}
        searchPlaceholder="Search serial, RPC, fault code..."
        pageSize={25}
        filterSlot={
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={rpcMethod}
              onChange={(e) => setRpcMethod(e.target.value)}
              className="px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-lg text-slate-700"
            >
              <option value="all">All RPC Methods</option>
              <option value="Inform">Inform</option>
              <option value="GetParameterValues">GetParameterValues</option>
              <option value="SetParameterValues">SetParameterValues</option>
              <option value="GetParameterNames">GetParameterNames</option>
              <option value="AutonomousTransferComplete">AutonomousTransferComplete</option>
              <option value="DUStateChangeComplete">DUStateChangeComplete</option>
              <option value="TransferComplete">TransferComplete</option>
            </select>
            <label className="inline-flex items-center space-x-1.5 text-xs font-medium text-slate-700 cursor-pointer px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-lg">
              <input
                type="checkbox"
                checked={faultsOnly}
                onChange={(e) => setFaultsOnly(e.target.checked)}
                className="rounded border-slate-300 text-brand-600"
              />
              <span>Faults Only</span>
            </label>
          </div>
        }
      />
    </Shell>
  );
};

/* ============================================================================
 * 7. OLT SNMP <-> TR-069 Cross-Check (/operator/tr069/cross-check)
 * ============================================================================ */
export const Tr069CrossCheck: React.FC = () => {
  const [summary, setSummary] = useState<any>({
    inAcs: 0,
    onOlt: 0,
    matched: 0,
    disagree: 0,
    acsOnly: 0,
    oltOnly: 0,
  });
  const [rows, setRows] = useState<any[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [source, setSource] = useState<string>('all');
  const [search, setSearch] = useState<string>('');
  const navigate = useNavigate();

  const loadCrossCheck = useCallback(async () => {
    setIsLoading(true);
    try {
      const res = await api.getTr069CrossCheck({ source, search });
      if (res?.success) {
        setSummary(res.summary || {});
        setRows(res.rows || []);
      }
    } finally {
      setIsLoading(false);
    }
  }, [source, search]);

  useEffect(() => {
    loadCrossCheck();
  }, [loadCrossCheck]);

  const columns: Column<any>[] = [
    {
      header: 'Sync Status',
      accessor: (r) => {
        const map: Record<string, { label: string; variant: 'success' | 'danger' | 'warning' | 'info' }> = {
          MATCHED: { label: 'Matched', variant: 'success' },
          DISAGREE: { label: 'Sources Disagree', variant: 'danger' },
          ACS_ONLY: { label: 'ACS Only (Unpolled)', variant: 'warning' },
          OLT_ONLY: { label: 'OLT Only (Unmanaged)', variant: 'info' },
        };
        const cfg = map[r.category] || { label: r.category, variant: 'info' };
        return <Badge variant={cfg.variant}>{cfg.label}</Badge>;
      },
    },
    {
      header: 'GPON Serial / Customer',
      accessor: (r) => (
        <div>
          <p className="text-xs font-mono font-semibold text-slate-900">{r.serialNumber}</p>
          <p className="text-xs text-slate-500">
            {r.customerName ? `${r.customerName} (${r.accountNumber || ''})` : r.macAddress || 'Unbound'}
          </p>
        </div>
      ),
    },
    {
      header: 'TR-069 ACS (Status & Rx)',
      accessor: (r) => (
        <div className="space-y-0.5">
          <Badge variant={r.acsStatus === 'online' ? 'success' : r.acsStatus === 'unmanaged' ? 'neutral' : 'danger'}>
            {r.acsStatus}
          </Badge>
          <p className="text-xs font-mono text-slate-600">
            {r.acsRxPowerDbm != null ? formatDbm(r.acsRxPowerDbm) : r.offlineReason || '—'}
          </p>
        </div>
      ),
    },
    {
      header: 'OLT SNMP (Port & Rx)',
      accessor: (r) =>
        r.oltName ? (
          <div className="space-y-0.5">
            <Badge variant={r.oltStatus === 'online' ? 'success' : 'danger'}>{r.oltStatus}</Badge>
            <p className="text-xs font-mono text-slate-600">
              {r.oltName} • {r.ponPort} {r.oltRxPowerDbm != null ? `• ${formatDbm(r.oltRxPowerDbm)}` : ''}
            </p>
          </div>
        ) : (
          <span className="text-xs text-slate-400">Not on OLT</span>
        ),
    },
    {
      header: 'Inspect',
      accessor: (r) =>
        r.customerId ? (
          <Button size="sm" variant="outline" onClick={() => navigate(`/operator/customers/${r.customerId}`)}>
            Customer 360
          </Button>
        ) : r.category !== 'OLT_ONLY' ? (
          <Button size="sm" variant="outline" onClick={() => navigate(`/operator/devices/${r.id}`)}>
            Device
          </Button>
        ) : (
          <span className="text-xs text-slate-500">Add ACS URL on ONT</span>
        ),
    },
  ];

  return (
    <Shell
      portalType="operator"
      title="SNMP and TR-069 cross-check"
      subtitle="Compare OLT PON Inventory against TR-069 ACS to pinpoint Unmanaged, Unpolled & Disagreed ONTs"
      primaryAction={
        <Button size="sm" variant="secondary" icon={RefreshCw} isLoading={isLoading} onClick={loadCrossCheck}>
          Re-Check Now
        </Button>
      }
    >
      <div className="space-y-4">
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
          <StatCard title="In ACS" value={summary.inAcs ?? 0} icon={Cpu} variant="sky" onClick={() => setSource('all')} />
          <StatCard title="On OLT" value={summary.onOlt ?? 0} icon={Radio} variant="purple" onClick={() => setSource('all')} />
          <StatCard title="Matched" value={summary.matched ?? 0} icon={CheckCircle2} variant="emerald" onClick={() => setSource('matched')} />
          <StatCard title="Disagree" value={summary.disagree ?? 0} icon={AlertTriangle} variant="rose" onClick={() => setSource('disagree')} />
          <StatCard title="OLT Only (Unmanaged)" value={summary.oltOnly ?? 0} icon={ShieldAlert} variant="amber" onClick={() => setSource('olt_only')} />
          <StatCard title="ACS Only (Unpolled)" value={summary.acsOnly ?? 0} icon={Clock} variant="slate" onClick={() => setSource('acs_only')} />
        </div>

        <DataTable
          columns={columns}
          data={rows}
          keyExtractor={(r) => r.id}
          isLoading={isLoading}
          searchable
          searchValue={search}
          onSearchChange={setSearch}
          searchPlaceholder="Search serial, MAC, customer, OLT..."
          pageSize={25}
          filterSlot={
            <select
              value={source}
              onChange={(e) => setSource(e.target.value)}
              className="px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-lg text-slate-700"
            >
              <option value="all">All Sources</option>
              <option value="disagree">Sources Disagree (OLT vs ACS)</option>
              <option value="matched">Matched (Both Agree)</option>
              <option value="olt_only">OLT Only (Unmanaged in ACS)</option>
              <option value="acs_only">ACS Only (Unpolled on OLT)</option>
            </select>
          }
        />
      </div>
    </Shell>
  );
};
