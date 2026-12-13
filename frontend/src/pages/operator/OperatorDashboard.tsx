import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Router,
  Wifi,
  AlertCircle,
  AlertTriangle,
  Clock,
  ShieldAlert,
  Search,
  Download,
  Play,
  Eye,
  Settings,
  RefreshCw,
  ArrowRight,
  Check,
  Copy,
  Key,
  Lock,
  Radio,
  Plus,
  Bell,
  History,
  CheckCircle2,
  XCircle,
} from 'lucide-react';
import { Shell } from '../../components/layout/Shell.js';
import { StatCard } from '../../components/ui/StatCard.js';
import { Badge } from '../../components/ui/Badge.js';
import { Button } from '../../components/ui/Button.js';
import { Modal } from '../../components/ui/Modal.js';
import {
  PerformanceLineChart,
  DeviceHealthDonutChart,
  OpticalPowerGauge,
  NetworkTopologyChain,
} from '../../components/charts/EnterpriseCharts.js';
import { LiveTelemetryStrip } from '../../components/charts/LiveTelemetryStrip.js';
import { api } from '../../services/api.js';
import { subscribeTenantRealtime } from '../../services/socketService.js';
import { useAuth } from '../../context/AuthContext.js';
import { copyToClipboard } from '../../utils/clipboard.js';

export const OperatorDashboard: React.FC = () => {
  const [summary, setSummary] = useState<any>(null);
  const [cwmpStats, setCwmpStats] = useState<any>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [lastUpdated, setLastUpdated] = useState<Date>(new Date());

  const [timeframe, setTimeframe] = useState<'1H' | '24H' | '7D' | '30D'>('24H');
  const [invSearch, setInvSearch] = useState('');
  const [invStatus, setInvStatus] = useState('all');
  const [summoningId, setSummoningId] = useState<string | null>(null);
  const [summoningAll, setSummoningAll] = useState(false);
  const [toastMsg, setToastMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const [isSpecsModalOpen, setIsSpecsModalOpen] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [copiedField, setCopiedField] = useState<string | null>(null);

  const navigate = useNavigate();
  const { tenant } = useAuth();

  const fetchDashboard = useCallback(async (background = false) => {
    try {
      if (background) setIsRefreshing(true);
      else setIsLoading(true);
      setError(null);

      const [dashRes, cwmpRes] = await Promise.all([
        api.getOperatorDashboard(),
        api.getCwmpStatus(),
      ]);

      if (dashRes?.success) {
        setSummary(dashRes.summary);
      } else if (dashRes?.error) {
        setError(dashRes.error);
      }

      if (cwmpRes?.success) {
        setCwmpStats(cwmpRes);
      }
      setLastUpdated(new Date());
    } catch (err: any) {
      setError(err.message || 'Unable to load dashboard telemetry.');
    } finally {
      setIsLoading(false);
      setIsRefreshing(false);
    }
  }, []);

  useEffect(() => {
    fetchDashboard(false);
    const unsub = subscribeTenantRealtime(tenant?.slug, (evt) => {
      if (evt === 'cwmp:inform' || evt === 'fleet:liveness' || evt === 'snmp:update' || evt === 'snmp:alarm') {
        fetchDashboard(true);
      }
    });
    return () => unsub();
  }, [fetchDashboard, tenant?.slug]);

  // Dynamic live auto-refresh (~3s) for OLT Uplink/Downlink traffic & metrics without manual Refresh
  useEffect(() => {
    const primarySnmpOlt = summary?.snmpOltSummary?.[0]?._id;
    const timer = setInterval(async () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
      try {
        if (primarySnmpOlt) {
          await api.pollSnmpLiveTraffic(primarySnmpOlt);
        }
        const dashRes = await api.getOperatorDashboard();
        if (dashRes?.success) {
          setSummary(dashRes.summary);
          setLastUpdated(new Date());
        }
      } catch {
        // Silent background live tick
      }
    }, 3000);
    return () => clearInterval(timer);
  }, [summary?.snmpOltSummary?.[0]?._id]);

  const s = summary || {};
  const totalDevices = s.totalDevices ?? 0;
  const totalOnline = s.onlineDevices ?? 0;
  const totalOffline = s.offlineDevices ?? Math.max(0, totalDevices - totalOnline);
  const provisioningCount = s.provisioningDevices ?? 0;
  const activeAlerts = s.activeIncidents ?? 0;
  const pendingTasks = s.pendingTasksCount ?? 0;
  const cwmpFaults = s.cwmpFaultsCount ?? 0;

  const onlinePct = totalDevices > 0 ? ((totalOnline / totalDevices) * 100).toFixed(1) : '0.0';
  const offlinePct = totalDevices > 0 ? ((totalOffline / totalDevices) * 100).toFixed(1) : '0.0';

  const activeHost = window.location.hostname || 'localhost';
  const tenantSlug = (tenant?.slug || '').trim().toLowerCase();
  const port9090CwmpUrl = cwmpStats?.port9090CwmpUrl || `http://${activeHost}:9090/tr069/${tenantSlug}`;
  const port7547CwmpUrl = cwmpStats?.port7547CwmpUrl || `http://${activeHost}:7547/tr069/${tenantSlug}`;
  const port80CwmpUrl = cwmpStats?.port80CwmpUrl || `http://${activeHost}/tr069/${tenantSlug}`;
  const acsUsername = cwmpStats?.authCredentials?.acsUsername || tenantSlug || 'acs';
  const acsPassword = cwmpStats?.authCredentials?.acsPassword || tenantSlug || 'acs';
  const connReqUser =
    cwmpStats?.authCredentials?.connectionRequestUsername ||
    (tenantSlug ? `cpe_${tenantSlug}` : 'cpe');
  const connReqPass =
    cwmpStats?.authCredentials?.connectionRequestPassword ||
    (tenantSlug ? `${tenantSlug}_cpe` : 'cpe_password');

  const inventoryRows: any[] = useMemo(() => {
    const raw: any[] = Array.isArray(s.inventoryPreview) && s.inventoryPreview.length > 0
      ? s.inventoryPreview
      : [...(s.reportingDevices || []), ...(s.offlineDevicesList || [])];

    const q = invSearch.trim().toLowerCase();
    return raw.filter((dev) => {
      const isUnmatched = !dev.assigned && !dev.customerId;
      if (invStatus === 'online' && dev.status !== 'online') return false;
      if (invStatus === 'offline' && dev.status !== 'offline') return false;
      if (invStatus === 'unmatched' && !isUnmatched) return false;

      if (!q) return true;
      const customerName = dev.customerId?.fullName || '';
      const haystack = [
        customerName,
        dev.macAddress,
        dev.serialNumber,
        dev.modelName,
        dev.manufacturer,
        dev.ipAddress,
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [s.inventoryPreview, s.reportingDevices, s.offlineDevicesList, invSearch, invStatus]);

  const handleCopyText = async (text: string, field: string) => {
    await copyToClipboard(text);
    setCopiedField(field);
    setTimeout(() => setCopiedField(null), 2000);
  };

  const handleSummonDevice = async (dev: any) => {
    setSummoningId(dev._id);
    setToastMsg(null);
    try {
      const res = await api.summonDevice(dev._id);
      setToastMsg({
        type: res?.success ? 'success' : 'error',
        text: res?.success
          ? `Connection Request queued for ${dev.serialNumber || dev.macAddress}.`
          : res?.error || 'Summon request could not be queued.',
      });
    } catch (err: any) {
      setToastMsg({ type: 'error', text: err.message || 'Summon failed.' });
    } finally {
      setSummoningId(null);
    }
  };

  const handleSummonAll = async () => {
    setSummoningAll(true);
    setToastMsg(null);
    try {
      const res = await api.summonAllDevices();
      setToastMsg({
        type: res?.success ? 'success' : 'error',
        text: res?.success
          ? res.message || 'Fleet-wide TR-069 Summon dispatched.'
          : res?.error || 'Fleet summon failed.',
      });
      await fetchDashboard(true);
    } catch (err: any) {
      setToastMsg({ type: 'error', text: err.message || 'Fleet summon failed.' });
    } finally {
      setSummoningAll(false);
    }
  };

  const handleExportCsv = () => {
    const header = ['Status', 'Customer', 'MAC Address', 'Serial Number', 'Model', 'IP Address', 'RX Power (dBm)', 'Last Inform'];
    const lines = inventoryRows.map((d) => [
      !d.assigned && !d.customerId ? 'Unmatched' : d.status || 'unknown',
      d.customerId?.fullName || 'Unknown',
      d.macAddress || '',
      d.serialNumber || '',
      d.modelName || d.manufacturer || '',
      d.ipAddress || '',
      typeof d.currentRxPowerDbm === 'number' ? d.currentRxPowerDbm.toFixed(1) : '',
      d.lastInform ? new Date(d.lastInform).toISOString() : '',
    ]);
    const csv = [header, ...lines].map((r) => r.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `ont-inventory-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const formatTimeShort = (dt?: string | Date | null) => {
    if (!dt) return 'Never';
    const d = new Date(dt);
    const diffMs = Date.now() - d.getTime();
    if (diffMs < 60 * 60 * 1000) {
      return d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
    }
    if (diffMs < 24 * 60 * 60 * 1000) {
      return `${Math.max(1, Math.floor(diffMs / 3600000))}h ago`;
    }
    return `${Math.max(1, Math.floor(diffMs / 86400000))}d ago`;
  };

  const recentAlerts: any[] = Array.isArray(s.recentAlerts) ? s.recentAlerts : [];
  const recentTasks: any[] = Array.isArray(s.recentCwmpTasks) ? s.recentCwmpTasks : [];
  const oltsSummary: any[] = Array.isArray(s.oltsSummary) ? s.oltsSummary : [];
  const cwmpSeries: any[] = Array.isArray(s.cwmpTelemetrySeries) ? s.cwmpTelemetrySeries : [];

  return (
    <Shell
      portalType="operator"
      title="TR-069 Device Management"
      subtitle="Monitor & Manage Your ONT Network in Real-Time"
      lastUpdated={lastUpdated}
      cwmpOnline={cwmpStats ? cwmpStats.status !== 'offline' : undefined}
      primaryAction={
        <div className="flex flex-wrap items-center gap-2">
          <Button
            size="sm"
            variant="secondary"
            icon={RefreshCw}
            isLoading={isRefreshing}
            onClick={() => fetchDashboard(true)}
          >
            Refresh
          </Button>
          <Button
            size="sm"
            variant="outline"
            icon={Radio}
            onClick={() => setIsSpecsModalOpen(true)}
          >
            TR-069 Endpoints
          </Button>
          <Button
            size="sm"
            variant="primary"
            icon={Plus}
            onClick={() => navigate('/operator/customers/new')}
          >
            Provision ONT
          </Button>
        </div>
      }
    >
      <div className="space-y-5">
        {toastMsg && (
          <div
            className={`px-4 py-2.5 rounded-xl border text-xs font-medium flex items-center justify-between ${
              toastMsg.type === 'success'
                ? 'bg-[#ECFDF5] border-[#A7F3D0] text-[#047857]'
                : 'bg-[#FEF2F2] border-[#FECACA] text-[#B91C1C]'
            }`}
          >
            <span>{toastMsg.text}</span>
            <button
              type="button"
              onClick={() => setToastMsg(null)}
              className="text-xs font-bold opacity-70 hover:opacity-100"
            >
              Dismiss
            </button>
          </div>
        )}

        {error && (
          <div className="px-4 py-3 rounded-xl border border-[#FECACA] bg-[#FEF2F2] text-xs text-[#B91C1C] flex items-center justify-between">
            <span>{error}</span>
            <Button size="sm" variant="danger" onClick={() => fetchDashboard(false)}>
              Retry
            </Button>
          </div>
        )}

        {/* LIVE SECOND-BY-SECOND ANIMATED TELEMETRY STRIP */}
        <LiveTelemetryStrip
          totalOnline={totalOnline}
          totalOffline={totalOffline}
          totalDevices={totalDevices}
          cwmpInformsCount={cwmpStats?.totalInforms ?? cwmpStats?.informsLastHour ?? 0}
          rxMbps={Number(s.snmpOltSummary?.[0]?.totalRxMbps || 0)}
          txMbps={Number(s.snmpOltSummary?.[0]?.totalTxMbps || 0)}
          lastUpdated={lastUpdated}
          onSyncNow={() => fetchDashboard(true)}
        />

        {/* ROW 1: 6 Enterprise KPI Summary Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-4">
          <StatCard
            title="Total ONTs"
            value={isLoading && !summary ? '—' : totalDevices.toLocaleString()}
            icon={Router}
            variant="sky"
            onClick={() => navigate('/operator/devices')}
          />
          <StatCard
            title="Online ONTs"
            value={isLoading && !summary ? '—' : totalOnline.toLocaleString()}
            percentage={`${onlinePct}%`}
            icon={Wifi}
            variant="emerald"
            onClick={() => navigate('/operator/devices?status=online')}
          />
          <StatCard
            title="Offline ONTs"
            value={isLoading && !summary ? '—' : totalOffline.toLocaleString()}
            percentage={`${offlinePct}%`}
            icon={AlertCircle}
            variant="rose"
            onClick={() => navigate('/operator/devices?status=offline')}
          />
          <StatCard
            title="Active Alerts"
            value={isLoading && !summary ? '—' : activeAlerts.toLocaleString()}
            icon={AlertTriangle}
            variant="amber"
            onClick={() => navigate('/operator/incidents')}
          />
          <StatCard
            title="Pending Tasks"
            value={isLoading && !summary ? '—' : pendingTasks.toLocaleString()}
            icon={Clock}
            variant="purple"
            onClick={() => navigate('/operator/tr069/tasks?status=pending')}
          />
          <StatCard
            title="CWMP Faults"
            value={isLoading && !summary ? '—' : cwmpFaults.toLocaleString()}
            icon={ShieldAlert}
            variant="teal"
            onClick={() => navigate('/operator/tr069/tasks?status=faults')}
          />
        </div>

        {/* ROW 2: Network Performance Line Chart (8 cols) + Device Health Donut (4 cols) */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
          <div className="lg:col-span-8">
            <PerformanceLineChart
              data={cwmpSeries}
              timeframe={timeframe}
              onTimeframeChange={setTimeframe}
              title="Network Performance"
            />
          </div>
          <div className="lg:col-span-4">
            <DeviceHealthDonutChart
              online={totalOnline}
              offline={totalOffline}
              provisioning={provisioningCount}
              error={cwmpFaults}
              title="Device Health"
            />
          </div>
        </div>

        {/* ROW 3: ONT Inventory Table (8 cols) + Recent Alerts Feed (4 cols) */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
          <div className="lg:col-span-8 bg-white border border-[#E2E8F0] rounded-xl shadow-[0_1px_3px_rgba(15,23,42,0.05)] overflow-hidden flex flex-col">
            <div className="px-4 py-3 border-b border-[#EEF2F7] flex flex-col xl:flex-row xl:items-center xl:justify-between gap-2.5">
              <div className="flex items-center space-x-2">
                <div className="w-7 h-7 rounded-lg bg-[#EFF6FF] border border-[#BFDBFE] flex items-center justify-center text-[#2563EB]">
                  <Router className="w-4 h-4" />
                </div>
                <h3 className="text-sm font-semibold text-[#0F172A]">ONT Inventory</h3>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-[#94A3B8] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={invSearch}
                    onChange={(e) => setInvSearch(e.target.value)}
                    placeholder="Search by MAC, Serial or IP..."
                    className="pl-8 pr-3 py-1.5 text-xs bg-[#F8FAFC] border border-[#E2E8F0] rounded-lg text-[#0F172A] placeholder-[#94A3B8] focus:bg-white focus:border-[#2563EB] focus:outline-none w-48"
                  />
                </div>

                <select
                  value={invStatus}
                  onChange={(e) => setInvStatus(e.target.value)}
                  className="px-2.5 py-1.5 text-xs bg-white border border-[#E2E8F0] rounded-lg text-[#334155] focus:border-[#2563EB] focus:outline-none"
                >
                  <option value="all">All Status</option>
                  <option value="online">Online</option>
                  <option value="offline">Offline</option>
                  <option value="unmatched">Unmatched</option>
                </select>

                <Button size="sm" variant="secondary" icon={Download} onClick={handleExportCsv}>
                  Export
                </Button>

                <Button
                  size="sm"
                  variant="primary"
                  icon={Play}
                  isLoading={summoningAll}
                  onClick={handleSummonAll}
                >
                  Summon
                </Button>
              </div>
            </div>

            <div className="overflow-x-auto flex-1">
              <table className="w-full text-left text-xs text-[#334155]">
                <thead className="bg-[#F8FAFC] border-b border-[#E2E8F0] text-[11px] font-semibold text-[#64748B]">
                  <tr>
                    <th className="px-3 py-2.5">Status</th>
                    <th className="px-3 py-2.5">Customer</th>
                    <th className="px-3 py-2.5">MAC Address</th>
                    <th className="px-3 py-2.5">Serial Number</th>
                    <th className="px-3 py-2.5">Model</th>
                    <th className="px-3 py-2.5">IP Address</th>
                    <th className="px-3 py-2.5">RX Power</th>
                    <th className="px-3 py-2.5">WAN Status</th>
                    <th className="px-3 py-2.5">Last Inform</th>
                    <th className="px-3 py-2.5 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EEF2F7]">
                  {inventoryRows.length === 0 ? (
                    <tr>
                      <td colSpan={10} className="px-4 py-10 text-center text-xs text-[#64748B]">
                        {isLoading ? 'Loading ONT fleet...' : 'No ONTs match the current filter.'}
                      </td>
                    </tr>
                  ) : (
                    inventoryRows.slice(0, 6).map((dev) => {
                      const isUnmatched = !dev.assigned && !dev.customerId;
                      const rx = dev.currentRxPowerDbm ?? dev.opticalRxPower ?? null;
                      const wanUp =
                        dev.wan?.status === 'connected' ||
                        dev.wan?.connectionStatus === 'Connected' ||
                        Boolean(dev.wan?.externalIp && dev.status === 'online');
                      const wanVariant = wanUp
                        ? 'success'
                        : dev.status === 'offline'
                        ? 'danger'
                        : 'warning';
                      const wanLabel = wanUp
                        ? 'Connected'
                        : dev.status === 'offline'
                        ? 'Disconnected'
                        : 'Partial';

                      return (
                        <tr
                          key={dev._id}
                          onClick={() => navigate(`/operator/devices/${dev._id}`)}
                          className="hover:bg-[#F8FAFC] transition cursor-pointer"
                        >
                          <td className="px-3 py-2.5 whitespace-nowrap">
                            {isUnmatched ? (
                              <Badge variant="warning" dot>
                                Unmatched
                              </Badge>
                            ) : dev.status === 'online' ? (
                              <Badge variant="success" dot>
                                Online
                              </Badge>
                            ) : (
                              <Badge variant="danger" dot>
                                Offline
                              </Badge>
                            )}
                          </td>
                          <td className="px-3 py-2.5 font-medium text-[#0F172A] max-w-[125px] truncate">
                            {dev.customerId?.fullName || 'Unknown'}
                          </td>
                          <td className="px-3 py-2.5 font-mono text-[11px] text-[#334155] whitespace-nowrap">
                            {dev.macAddress || '—'}
                          </td>
                          <td className="px-3 py-2.5 font-mono text-[11px] text-[#334155] whitespace-nowrap">
                            {dev.serialNumber || '—'}
                          </td>
                          <td className="px-3 py-2.5 whitespace-nowrap max-w-[110px] truncate">
                            {dev.modelName || dev.manufacturer || 'ONT'}
                          </td>
                          <td className="px-3 py-2.5 font-mono text-[11px] whitespace-nowrap">
                            {dev.ipAddress || '—'}
                          </td>
                          <td className="px-3 py-2.5 tabular-nums whitespace-nowrap font-medium">
                            {typeof rx === 'number' ? (
                              <span
                                className={
                                  rx < -27
                                    ? 'text-[#EF4444]'
                                    : rx < -24.5
                                    ? 'text-[#F59E0B]'
                                    : 'text-[#0F172A]'
                                }
                              >
                                {rx.toFixed(1)} dBm
                              </span>
                            ) : (
                              '—'
                            )}
                          </td>
                          <td className="px-3 py-2.5 whitespace-nowrap">
                            <Badge variant={wanVariant}>{wanLabel}</Badge>
                          </td>
                          <td className="px-3 py-2.5 whitespace-nowrap text-[#64748B] tabular-nums">
                            {formatTimeShort(dev.lastInform)}
                          </td>
                          <td
                            className="px-3 py-2.5 whitespace-nowrap text-right"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <div className="inline-flex items-center space-x-1.5">
                              <button
                                type="button"
                                onClick={() => navigate(`/operator/devices/${dev._id}`)}
                                className="p-1 text-[#2563EB] hover:bg-[#EFF6FF] rounded"
                                title="Inspect Device"
                              >
                                <Eye className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => navigate(`/operator/devices/${dev._id}`)}
                                className="p-1 text-[#475569] hover:bg-[#F1F5F9] rounded"
                                title="Configure WAN & Wi-Fi"
                              >
                                <Settings className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                disabled={summoningId === dev._id}
                                onClick={() => handleSummonDevice(dev)}
                                className="p-1 text-[#10B981] hover:bg-[#ECFDF5] rounded disabled:opacity-40"
                                title="Summon ONT (Connection Request)"
                              >
                                <Play className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>

            <div className="px-4 py-2 border-t border-[#EEF2F7] bg-[#F8FAFC] flex items-center justify-between text-[11px] text-[#64748B]">
              <span>
                Showing {Math.min(6, inventoryRows.length)} of {totalDevices} registered ONTs
              </span>
              <button
                type="button"
                onClick={() => navigate('/operator/devices')}
                className="font-semibold text-[#2563EB] hover:text-[#1D4ED8] flex items-center space-x-1"
              >
                <span>Open Full Inventory</span>
                <ArrowRight className="w-3 h-3" />
              </button>
            </div>
          </div>

          {/* Recent Alerts Panel */}
          <div className="lg:col-span-4 bg-white border border-[#E2E8F0] rounded-xl shadow-[0_1px_3px_rgba(15,23,42,0.05)] flex flex-col justify-between overflow-hidden">
            <div className="px-4 py-3 border-b border-[#EEF2F7] flex items-center justify-between">
              <div className="flex items-center space-x-2">
                <div className="w-7 h-7 rounded-lg bg-[#FFFBEB] border border-[#FDE68A] flex items-center justify-center text-[#F59E0B]">
                  <Bell className="w-4 h-4" />
                </div>
                <h3 className="text-sm font-semibold text-[#0F172A]">Recent Alerts</h3>
              </div>
              <button
                type="button"
                onClick={() => navigate('/operator/incidents')}
                className="text-xs font-medium text-[#2563EB] hover:text-[#1D4ED8] flex items-center space-x-1"
              >
                <span>View All</span>
                <ArrowRight className="w-3 h-3" />
              </button>
            </div>

            <div className="divide-y divide-[#EEF2F7] flex-1">
              {recentAlerts.length === 0 ? (
                <div className="p-8 text-center text-xs text-[#64748B]">
                  <CheckCircle2 className="w-6 h-6 text-[#10B981] mx-auto mb-1.5" />
                  <p className="font-medium text-[#334155]">No active network incidents</p>
                  <p className="mt-0.5 text-[11px]">All OLT/ONT alarms are clear.</p>
                </div>
              ) : (
                recentAlerts.slice(0, 5).map((al) => {
                  const sev = String(al.severity || 'info').toLowerCase();
                  const isCrit = sev === 'critical' || sev === 'high';
                  const isWarn = sev === 'medium' || sev === 'warning';
                  return (
                    <div
                      key={al._id}
                      onClick={() => navigate('/operator/incidents')}
                      className="px-4 py-2.5 hover:bg-[#F8FAFC] transition cursor-pointer flex items-start justify-between gap-2.5"
                    >
                      <div className="flex items-start space-x-2.5 min-w-0">
                        <span
                          className={`mt-0.5 w-5 h-5 rounded-full flex items-center justify-center shrink-0 ${
                            isCrit
                              ? 'bg-[#FEF2F2] text-[#EF4444]'
                              : isWarn
                              ? 'bg-[#FFFBEB] text-[#F59E0B]'
                              : 'bg-[#EFF6FF] text-[#2563EB]'
                          }`}
                        >
                          {isCrit ? (
                            <AlertCircle className="w-3.5 h-3.5" />
                          ) : (
                            <AlertTriangle className="w-3.5 h-3.5" />
                          )}
                        </span>
                        <div className="min-w-0">
                          <p className="text-xs font-semibold text-[#0F172A] truncate">
                            {al.title || al.type || 'Network Alert'}
                          </p>
                          <p className="text-[11px] text-[#64748B] truncate">
                            {al.description || 'Device state notification recorded'}
                          </p>
                        </div>
                      </div>
                      <span className="text-[11px] text-[#94A3B8] tabular-nums shrink-0">
                        {formatTimeShort(al.createdAt)}
                      </span>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>

        {/* ROW 4: Recent CWMP Tasks (4) + Optical Power Monitoring (4) + Network Topology (4) */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
          {/* Recent CWMP Tasks */}
          <div className="lg:col-span-4 bg-white border border-[#E2E8F0] rounded-xl p-4 shadow-[0_1px_3px_rgba(15,23,42,0.05)] flex flex-col justify-between">
            <div className="flex items-center justify-between pb-3">
              <div className="flex items-center space-x-2">
                <div className="w-7 h-7 rounded-lg bg-[#EFF6FF] border border-[#BFDBFE] flex items-center justify-center text-[#2563EB]">
                  <History className="w-4 h-4" />
                </div>
                <h3 className="text-sm font-semibold text-[#0F172A]">Recent CWMP Tasks</h3>
              </div>
              <button
                type="button"
                onClick={() => navigate('/operator/tr069/tasks')}
                className="text-xs font-medium text-[#2563EB] hover:text-[#1D4ED8] flex items-center space-x-1"
              >
                <span>View All</span>
                <ArrowRight className="w-3 h-3" />
              </button>
            </div>

            {recentTasks.length === 0 ? (
              <div className="py-8 text-center text-xs text-[#64748B] my-auto">
                No CWMP commands dispatched yet.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-[#EEF2F7] text-[11px] text-[#64748B]">
                    <tr>
                      <th className="pb-2 font-medium">Time</th>
                      <th className="pb-2 font-medium">Device</th>
                      <th className="pb-2 font-medium">Command</th>
                      <th className="pb-2 font-medium text-right">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#EEF2F7]">
                    {recentTasks.slice(0, 5).map((task) => {
                      const st = String(task.status || '').toLowerCase();
                      const ok = st === 'success' || st === 'completed';
                      const fail = st === 'failed' || st === 'rejected' || st === 'timed_out' || st === 'verification_failed';
                      return (
                        <tr key={task._id}>
                          <td className="py-2 text-[#64748B] tabular-nums whitespace-nowrap">
                            {formatTimeShort(task.createdAt)}
                          </td>
                          <td className="py-2 font-mono text-[11px] text-[#334155] max-w-[110px] truncate">
                            {task.device?.macAddress || task.device?.serialNumber || '—'}
                          </td>
                          <td className="py-2 text-[#0F172A] font-medium max-w-[120px] truncate">
                            {task.action}
                          </td>
                          <td className="py-2 text-right whitespace-nowrap">
                            <Badge variant={ok ? 'success' : fail ? 'danger' : 'info'}>
                              {ok ? 'Success' : fail ? 'Failed' : st}
                            </Badge>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* Optical Power Monitoring */}
          <div className="lg:col-span-4">
            <OpticalPowerGauge
              avgRxDbm={s.avgRxPowerDbm ?? null}
              goodCount={s.goodOpticalPower ?? 0}
              warningCount={s.warningOpticalPower ?? 0}
              criticalCount={s.badOpticalPower ?? 0}
              onViewDetails={() => navigate('/operator/devices?opticalStatus=critical')}
            />
          </div>

          {/* Network Topology */}
          <div className="lg:col-span-4">
            <NetworkTopologyChain
              tenantName={tenant?.displayName || tenant?.name || 'ISP Core'}
              olts={oltsSummary}
              totalOnts={totalDevices}
              onlineOnts={totalOnline}
              onOpenNetwork={() => navigate('/operator/network')}
            />
          </div>
        </div>

        {/* ROW 5: OLT Uplink (Optical G1-G4) vs Downlink (Ethernet G5-G8) Live Matrix */}
        {Array.isArray(s.snmpOltSummary) && s.snmpOltSummary.length > 0 && (
          <div className="bg-white border border-[#E2E8F0] rounded-xl p-4 shadow-[0_1px_3px_rgba(15,23,42,0.05)] space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center space-x-2">
                <Radio className="w-4 h-4 text-[#1677FF]" />
                <h3 className="text-sm font-semibold text-[#0F172A]">
                  OLT Uplink (Optical) vs Downlink (Ethernet) Live Ports
                </h3>
              </div>
              <div className="flex items-center space-x-3 text-xs">
                <button
                  type="button"
                  onClick={() => navigate('/operator/snmp')}
                  className="font-semibold text-[#1677FF] hover:underline"
                >
                  Open SNMP Monitor &rarr;
                </button>
                <button
                  type="button"
                  onClick={() => navigate('/operator/onu-fleet')}
                  className="font-semibold text-[#047857] hover:underline"
                >
                  Open PON &amp; ONU Fleet &rarr;
                </button>
              </div>
            </div>

            {s.snmpOltSummary.map((olt: any) => (
              <div key={olt._id} className="space-y-4 pt-2 border-t border-[#F1F5F9]">
                {/* Large Prominent Individual Uplink Data Flow Cards (G1 / G2 / G3 / G4) */}
                <div className="border border-[#BFDBFE] bg-[#EFF6FF]/40 rounded-xl p-3.5 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="inline-flex items-center space-x-2 font-bold text-[#1D4ED8] uppercase tracking-wider">
                      <span className="w-2 h-2 rounded-full bg-[#10B981] animate-pulse" />
                      <span>{olt.name} • Live Optical Uplinks — G1–G4 ({olt.totals?.uplink?.up || 0}/{olt.totals?.uplink?.total || 0} Up)</span>
                    </span>
                    <span className="font-mono font-bold text-[#0F172A]">
                      Aggregate Uplink: ↓ {olt.totals?.uplink?.rxMbps?.toFixed(2) ?? '0.00'} / ↑ {olt.totals?.uplink?.txMbps?.toFixed(2) ?? '0.00'} Mbps
                    </span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                    {(olt.uplinks || []).map((p: any) => {
                      const active = p.operStatus === 'up' || p.hasLiveTraffic;
                      const shortLbl = String(p.name || '').replace(/^ge0\//i, 'G');
                      const utilPct = Math.min(100, Math.round((((p.rxMbps || 0) + (p.txMbps || 0)) / Math.max(100, p.speedMbps || 1000)) * 100));
                      return (
                        <div key={p.ifIndex} className={`p-3 rounded-xl border transition ${active ? 'bg-white border-[#60A5FA] shadow-2xs' : 'bg-[#F8FAFC] border-[#E2E8F0] opacity-80'}`}>
                          <div className="flex items-center justify-between">
                            <div className="flex items-center space-x-1.5">
                              <span className="px-1.5 py-0.5 rounded bg-[#1677FF] text-white font-mono text-[11px] font-bold">{shortLbl}</span>
                              <span className="font-mono font-bold text-xs text-[#0F172A]">{p.name}</span>
                            </div>
                            <span className="text-[10px] font-bold uppercase text-[#1D4ED8]">{p.portMedia || 'optical'}</span>
                          </div>
                          <div className="mt-2 grid grid-cols-2 gap-2 font-mono tabular-nums">
                            <div>
                              <div className="text-[10px] font-sans text-[#64748B]">Rx Flow</div>
                              <div className="text-lg font-extrabold text-[#047857]">↓{Number(p.rxMbps || 0).toFixed(2)}</div>
                              <div className="text-[10px] font-semibold text-[#047857]">Mbps</div>
                            </div>
                            <div>
                              <div className="text-[10px] font-sans text-[#64748B]">Tx Flow</div>
                              <div className="text-lg font-extrabold text-[#1D4ED8]">↑{Number(p.txMbps || 0).toFixed(2)}</div>
                              <div className="text-[10px] font-semibold text-[#1D4ED8]">Mbps</div>
                            </div>
                          </div>
                          <div className="mt-2 w-full h-1 bg-[#E2E8F0] rounded-full overflow-hidden">
                            <div className="h-full bg-[#1677FF] rounded-full transition-all duration-500" style={{ width: `${Math.max(active ? 5 : 0, utilPct)}%` }} />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>

                <div className="border border-[#A7F3D0] bg-[#ECFDF5]/40 rounded-xl p-3 space-y-2">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-bold text-[#047857] uppercase tracking-wider">
                      {olt.name} • Ethernet / Downlinks ({olt.totals?.downlink?.activeWithData || 0}/{olt.totals?.downlink?.total || 0} Active)
                    </span>
                    <span className="font-mono font-semibold text-[#0F172A]">
                      ↓ {olt.totals?.downlink?.rxMbps?.toFixed(2) ?? '0.00'} / ↑ {olt.totals?.downlink?.txMbps?.toFixed(2) ?? '0.00'} Mbps
                    </span>
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    {(olt.downlinks || []).map((p: any) => {
                      const active = p.operStatus === 'up' || p.hasLiveTraffic;
                      return (
                        <div key={p.ifIndex} className={`p-2 rounded-lg border text-xs ${active ? 'bg-white border-[#34D399]' : 'bg-[#F8FAFC] border-[#E2E8F0]'}`}>
                          <div className="flex items-center justify-between font-mono font-bold text-[#0F172A]">
                            <span>{p.name}</span>
                            <span className="text-[9px] uppercase text-[#047857]">{p.portMedia || 'ethernet'}</span>
                          </div>
                          <div className="font-mono text-[11px] text-[#334155] mt-0.5">
                            ↓{p.rxMbps.toFixed(1)} ↑{p.txMbps.toFixed(1)} Mbps
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* TR-069 / CWMP Endpoints & Credentials Modal */}
      <Modal
        isOpen={isSpecsModalOpen}
        onClose={() => setIsSpecsModalOpen(false)}
        title="TR-069 CWMP ACS Endpoints & Credentials"
        subtitle="Configure these ACS URLs on customer ONTs for automated tenant discovery"
        maxWidth="lg"
      >
        <div className="space-y-4">
          <div className="space-y-2.5">
            {[
              { label: 'Alt CWMP Port 9090 (Recommended)', value: port9090CwmpUrl, key: 'p9090' },
              { label: 'Standard CWMP Port 7547', value: port7547CwmpUrl, key: 'p7547' },
              { label: 'HTTP Proxy Path (Port 80)', value: port80CwmpUrl, key: 'p80' },
            ].map((ep) => (
              <div
                key={ep.key}
                className="flex items-center justify-between bg-[#F8FAFC] border border-[#E2E8F0] rounded-lg px-3 py-2"
              >
                <div className="min-w-0 pr-3">
                  <p className="text-[11px] font-semibold text-[#64748B]">{ep.label}</p>
                  <p className="text-xs font-mono text-[#0F172A] truncate">{ep.value}</p>
                </div>
                <button
                  type="button"
                  onClick={() => handleCopyText(ep.value, ep.key)}
                  className="px-2.5 py-1 text-xs font-medium bg-white border border-[#E2E8F0] rounded-md text-[#334155] hover:border-[#2563EB] flex items-center space-x-1 shrink-0"
                >
                  {copiedField === ep.key ? (
                    <Check className="w-3.5 h-3.5 text-[#10B981]" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" />
                  )}
                  <span>{copiedField === ep.key ? 'Copied' : 'Copy'}</span>
                </button>
              </div>
            ))}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-[#EEF2F7]">
            <div className="bg-[#F8FAFC] border border-[#E2E8F0] rounded-lg p-3 space-y-1.5">
              <p className="text-xs font-semibold text-[#0F172A] flex items-center space-x-1.5">
                <Key className="w-3.5 h-3.5 text-[#2563EB]" />
                <span>ACS Inform Auth</span>
              </p>
              <p className="text-xs text-[#475569]">
                Username: <code className="font-mono font-semibold text-[#0F172A]">{acsUsername}</code>
              </p>
              <p className="text-xs text-[#475569]">
                Password:{' '}
                <code className="font-mono font-semibold text-[#0F172A]">
                  {showPassword ? acsPassword : '••••••••'}
                </code>
              </p>
            </div>

            <div className="bg-[#F8FAFC] border border-[#E2E8F0] rounded-lg p-3 space-y-1.5">
              <p className="text-xs font-semibold text-[#0F172A] flex items-center space-x-1.5">
                <Lock className="w-3.5 h-3.5 text-[#10B981]" />
                <span>CPE Connection Request Auth</span>
              </p>
              <p className="text-xs text-[#475569]">
                Username: <code className="font-mono font-semibold text-[#0F172A]">{connReqUser}</code>
              </p>
              <p className="text-xs text-[#475569]">
                Password:{' '}
                <code className="font-mono font-semibold text-[#0F172A]">
                  {showPassword ? connReqPass : '••••••••'}
                </code>
              </p>
            </div>
          </div>

          <div className="flex items-center justify-between pt-2">
            <button
              type="button"
              onClick={() => setShowPassword((v) => !v)}
              className="text-xs font-medium text-[#2563EB] hover:underline"
            >
              {showPassword ? 'Hide Passwords' : 'Reveal Passwords'}
            </button>
            <Button size="sm" variant="primary" onClick={() => setIsSpecsModalOpen(false)}>
              Close
            </Button>
          </div>
        </div>
      </Modal>
    </Shell>
  );
};
