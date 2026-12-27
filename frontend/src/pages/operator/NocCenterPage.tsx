import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  Bell,
  CheckCircle2,
  Cpu,
  Edit3,
  FileSpreadsheet,
  History,
  Layers,
  Network,
  Plus,
  Power,
  Radio,
  RefreshCw,
  Router,
  Search,
  Server,
  ShieldAlert,
  Signal,
  Sliders,
  Terminal,
  Trash2,
  Users,
  Wifi,
  WifiOff,
  X,
  Zap,
} from 'lucide-react';
import { Shell } from '../../components/layout/Shell.js';
import { useAuth } from '../../context/AuthContext.js';
import { api } from '../../services/api.js';
import {
  AvailabilitySparkline,
  DistanceBadge,
  DonutRingChart,
  OpticalDistributionBarChart,
  OpticalPowerBadge,
  OntStatusBadge,
  fmtDateTime,
  fmtOrUnavailable,
} from './noc/NocChartsAndCards.js';
import {
  NocAlertsThresholdsView,
  NocCollectionLogsView,
  NocExcelReportsView,
  NocHistoryView,
  NocSnmpConfigSchedulerView,
  NocVendorProfilesView,
} from './noc/NocConfigAndReportsViews.js';
import { formatDbm } from '../../utils/format.js';

export type NocSection =
  | 'dashboard'
  | 'olts'
  | 'pon'
  | 'onts'
  | 'optical'
  | 'alerts'
  | 'history'
  | 'reports'
  | 'snmp-config'
  | 'vendors'
  | 'logs';

const NAV_PILLS: Array<{ id: NocSection; label: string; path: string }> = [
  { id: 'dashboard', label: 'NOC Home', path: '/operator/noc' },
  { id: 'olts', label: 'OLTs', path: '/operator/noc/olts' },
  { id: 'pon', label: 'PON Ports', path: '/operator/noc/pon' },
  { id: 'onts', label: 'ONTs', path: '/operator/noc/onts' },
  { id: 'optical', label: 'Optical Power', path: '/operator/noc/optical' },
  { id: 'alerts', label: 'Alerts', path: '/operator/noc/alerts' },
  { id: 'history', label: 'History', path: '/operator/noc/history' },
  { id: 'reports', label: 'Excel', path: '/operator/noc/reports' },
  { id: 'snmp-config', label: 'Scheduler', path: '/operator/noc/snmp-config' },
  { id: 'vendors', label: 'Vendors', path: '/operator/noc/vendors' },
  { id: 'logs', label: 'Logs', path: '/operator/noc/logs' },
];

export const NocCenterPage: React.FC<{ section: NocSection }> = ({ section }) => {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const canWrite = ['super_admin', 'operator_admin', 'noc_operator'].includes(user?.role || '');

  const [loading, setLoading] = useState(true);
  const [dashData, setDashData] = useState<any>(null);
  const [olts, setOlts] = useState<any[]>([]);
  const [pons, setPons] = useState<any[]>([]);
  const [onts, setOnts] = useState<any[]>([]);
  const [ontPagination, setOntPagination] = useState({ total: 0, page: 1, totalPages: 1, unmatchedCount: 0 });
  const [recentEvents, setRecentEvents] = useState<any[]>([]);
  const [featuredCustomerOnt, setFeaturedCustomerOnt] = useState<any>(null);
  const [lastUpdated, setLastUpdated] = useState<Date>(new Date());
  const [bannerMsg, setBannerMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Filters
  const [custSearch, setCustSearch] = useState('');
  const [filterTargetId, setFilterTargetId] = useState(searchParams.get('targetId') || '');
  const [filterPonPort, setFilterPonPort] = useState(searchParams.get('ponPort') || '');
  const [filterStatus, setFilterStatus] = useState(searchParams.get('status') || '');
  const [filterSignal, setFilterSignal] = useState(searchParams.get('signal') || '');
  const [unmatchedOnly, setUnmatchedOnly] = useState(false);
  const [ontPage, setOntPage] = useState(1);

  // OLT Modal / Action States
  const [showOltModal, setShowOltModal] = useState(false);
  const [editingOlt, setEditingOlt] = useState<any>(null);
  const [busyOltId, setBusyOltId] = useState<string | null>(null);
  const [sshPreview, setSshPreview] = useState<any>(null);
  const [deleteConfirmOlt, setDeleteConfirmOlt] = useState<any>(null);
  const [oltForm, setOltForm] = useState({
    name: '',
    ipAddress: '',
    vendor: 'VSOL',
    oltType: 'EPON',
    snmpVersion: 'v2c',
    snmpPort: 161,
    readOnlyCommunity: 'public',
    locationName: '',
    pollIntervalSeconds: 15,
    sshEnabled: false,
    sshPort: 22,
    sshUsername: '',
    sshPassword: '',
    sshEnablePassword: '',
  });

  useEffect(() => {
    setFilterTargetId(searchParams.get('targetId') || '');
    setFilterPonPort(searchParams.get('ponPort') || '');
    setFilterStatus(searchParams.get('status') || '');
    setFilterSignal(searchParams.get('signal') || '');
  }, [searchParams]);

  const loadData = useCallback(async () => {
    setLoading(true);
    const oltsRes = await api.getNocOlts();
    if (oltsRes.success) setOlts(oltsRes.olts || []);

    if (section === 'dashboard') {
      const [dRes, aRes, matchedOntRes] = await Promise.all([
        api.getNocDashboard(filterTargetId || undefined),
        api.getNocAlerts({ acknowledged: false }),
        api.getNocOnts({ q: custSearch.trim() || undefined, page: 1, limit: 10 }),
      ]);
      if (dRes.success) setDashData(dRes);
      if (aRes.success) setRecentEvents((aRes.alerts || []).slice(0, 6));
      if (matchedOntRes.success) {
        const list = matchedOntRes.onts || [];
        const matched = list.find((x: any) => x.matchedCustomer) || list[0] || null;
        setFeaturedCustomerOnt(matched);
      }
    } else if (section === 'pon') {
      const pRes = await api.getNocPons(filterTargetId || undefined);
      if (pRes.success) setPons(pRes.pons || []);
    } else if (section === 'onts' || section === 'optical') {
      const oRes = await api.getNocOnts({
        targetId: filterTargetId || undefined,
        ponPort: filterPonPort || undefined,
        status: filterStatus || undefined,
        signal: section === 'optical' && !filterSignal ? '' : filterSignal || undefined,
        unmatchedOnly,
        q: custSearch.trim() || undefined,
        page: ontPage,
        limit: 40,
      });
      if (oRes.success) {
        setOnts(oRes.onts || []);
        setOntPagination({
          total: oRes.total || 0,
          page: oRes.page || 1,
          totalPages: oRes.totalPages || 1,
          unmatchedCount: oRes.unmatchedCount || 0,
        });
      }
    }

    setLastUpdated(new Date());
    setLoading(false);
  }, [section, filterTargetId, filterPonPort, filterStatus, filterSignal, unmatchedOnly, custSearch, ontPage]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  // Auto-refresh dashboard every 15s smoothly without spinner jank
  useEffect(() => {
    if (section !== 'dashboard') return;
    const t = setInterval(() => {
      api.getNocDashboard(filterTargetId || undefined).then((res) => {
        if (res.success) {
          setDashData(res);
          setLastUpdated(new Date());
        }
      });
    }, 15_000);
    return () => clearInterval(t);
  }, [section, filterTargetId]);

  const openAddOlt = () => {
    setEditingOlt(null);
    setOltForm({
      name: '',
      ipAddress: '',
      vendor: 'VSOL',
      oltType: 'EPON',
      snmpVersion: 'v2c',
      snmpPort: 161,
      readOnlyCommunity: 'public',
      locationName: '',
      pollIntervalSeconds: 15,
      sshEnabled: false,
      sshPort: 22,
      sshUsername: '',
      sshPassword: '',
      sshEnablePassword: '',
    });
    setShowOltModal(true);
  };

  const openEditOlt = (o: any) => {
    setEditingOlt(o);
    setOltForm({
      name: o.name || '',
      ipAddress: o.ipAddress || '',
      vendor: o.vendor || 'VSOL',
      oltType: o.oltType || 'EPON',
      snmpVersion: o.snmpVersion || 'v2c',
      snmpPort: o.snmpPort || 161,
      readOnlyCommunity: '',
      locationName: o.locationName || '',
      pollIntervalSeconds: o.pollIntervalSeconds || 15,
      sshEnabled: Boolean(o.sshEnabled),
      sshPort: o.sshPort || 22,
      sshUsername: o.sshUsername || '',
      sshPassword: '',
      sshEnablePassword: '',
    });
    setShowOltModal(true);
  };

  const handleSaveOlt = async (e: React.FormEvent) => {
    e.preventDefault();
    const payload: any = { ...oltForm };
    if (editingOlt) {
      if (!payload.readOnlyCommunity) delete payload.readOnlyCommunity;
      if (!payload.sshPassword) delete payload.sshPassword;
      if (!payload.sshEnablePassword) delete payload.sshEnablePassword;
    }
    const res = editingOlt
      ? await api.updateNocOlt(editingOlt._id, payload)
      : await api.createNocOlt(payload);
    if (res.success) {
      setShowOltModal(false);
      setBannerMsg({ type: 'ok', text: editingOlt ? 'OLT updated securely' : 'New OLT added to NOC' });
      loadData();
    } else {
      setBannerMsg({ type: 'err', text: res.error || 'Failed to save OLT' });
    }
  };

  const runOltAction = async (id: string, action: 'snmp' | 'ssh' | 'discover' | 'poll' | 'toggle') => {
    setBusyOltId(id);
    setBannerMsg(null);
    let res: any;
    if (action === 'snmp') res = await api.testNocSnmp(id);
    else if (action === 'ssh') res = await api.testNocSsh(id);
    else if (action === 'discover') res = await api.discoverNocOlt(id);
    else if (action === 'poll') res = await api.pollNocOlt(id);
    else res = await api.toggleNocOlt(id);

    setBusyOltId(null);
    if (action === 'ssh') {
      setSshPreview(res);
    }
    if (res?.success) {
      setBannerMsg({
        type: 'ok',
        text:
          action === 'snmp'
            ? `SNMP Connected: ${res.sysDescr || res.sysName || 'Reachable'}`
            : action === 'ssh'
            ? 'Read-Only SSH CLI verification succeeded'
            : action === 'discover'
            ? `Discovery complete (${res.ponCount ?? 0} PON ports)`
            : action === 'poll'
            ? 'Live OLT & ONT poll completed'
            : `Monitoring ${res.enabled ? 'enabled' : 'paused'}`,
      });
      loadData();
    } else {
      setBannerMsg({ type: 'err', text: res?.error || `OLT ${action} action failed` });
    }
  };

  const confirmDeleteOlt = async () => {
    if (!deleteConfirmOlt) return;
    const res = await api.deleteNocOlt(deleteConfirmOlt._id);
    setDeleteConfirmOlt(null);
    if (res.success) {
      setBannerMsg({ type: 'ok', text: 'OLT deleted from NOC inventory' });
      loadData();
    } else {
      setBannerMsg({ type: 'err', text: res.error || 'Delete failed' });
    }
  };

  const handleDashboardSearch = (e: React.FormEvent) => {
    e.preventDefault();
    loadData();
  };

  const kpis = dashData?.kpis || {};
  const charts = dashData?.charts || {};
  const oltAvailPct =
    kpis.totalOlts > 0 ? ((kpis.onlineOlts / kpis.totalOlts) * 100).toFixed(1) : '0.0';

  const titleBySection: Record<NocSection, string> = {
    dashboard: 'Network Operations Center',
    olts: 'OLT Management & Discovery',
    pon: 'PON Port Monitoring',
    onts: 'Complete ONT Inventory (22 Columns)',
    optical: 'Optical Power Health Analytics',
    alerts: 'Network Alerts & Optical Thresholds',
    history: 'Historical Telemetry Reports',
    reports: 'Multi-Sheet Excel Reports (.xlsx)',
    'snmp-config': 'SNMP Polling & Scheduler Config',
    vendors: 'Vendor MIB & SSH Profiles',
    logs: 'Collection Audit Logs',
  };

  return (
    <Shell
      portalType="operator"
      title={titleBySection[section]}
      subtitle="Live from SNMP, read-only SSH and TR-069"
      lastUpdated={lastUpdated}
    >
      <div className="space-y-4">
        {/* Scrollable NOC Module Switcher Bar (Desktop + Mobile quick nav) */}
        <div className="flex items-center space-x-1.5 overflow-x-auto pb-1">
          {NAV_PILLS.map((p) => {
            const active = section === p.id;
            return (
              <Link
                key={p.id}
                to={p.path}
                className={`shrink-0 px-3 py-1.5 rounded-full text-xs font-semibold border transition ${
                  active
                    ? 'bg-brand-600 text-white border-brand-600 shadow-sm'
                    : 'bg-white text-slate-700 border-brand-100 hover:bg-brand-50'
                }`}
              >
                {p.label}
              </Link>
            );
          })}
        </div>

        {bannerMsg && (
          <div
            className={`px-4 py-2.5 rounded-xl text-xs font-semibold border flex items-center justify-between ${
              bannerMsg.type === 'ok'
                ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                : 'bg-rose-50 text-rose-700 border-rose-200'
            }`}
          >
            <span>{bannerMsg.text}</span>
            <button type="button" onClick={() => setBannerMsg(null)}>
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {/* ==================== 1. NOC DASHBOARD (APP-MATCHED DESIGN) ==================== */}
        {section === 'dashboard' && (
          <div className="space-y-4">
            {/* Hero Greeting & Live Status */}
            <div className="flex flex-wrap items-start justify-between gap-2 px-0.5">
              <div>
                <h2 className="text-lg sm:text-xl font-semibold text-slate-900 leading-tight">
                  Welcome, {user?.fullName || 'NOC Operator'}
                </h2>
                <p className="text-xs font-semibold text-slate-500">Network Operations Center</p>
              </div>
              <div className="flex flex-col items-end space-y-1">
                <span className="inline-flex items-center space-x-1.5 px-3 py-1 rounded-full bg-emerald-100 text-emerald-800 border border-emerald-300 text-xs font-semibold">
                  <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                  <span>Live Monitoring</span>
                </span>
                <div className="flex items-center space-x-1.5 text-xs text-slate-500 font-medium">
                  <span>Last Updated: {lastUpdated.toLocaleTimeString()}</span>
                  <button
                    type="button"
                    onClick={loadData}
                    className="p-1 rounded-md hover:bg-brand-100 text-brand-600"
                    title="Refresh Dashboard"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
                  </button>
                </div>
              </div>
            </div>

            {/* Search Customer Pill Bar */}
            <form onSubmit={handleDashboardSearch} className="flex items-center gap-2">
              <div className="flex-1 relative">
                <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={custSearch}
                  onChange={(e) => setCustSearch(e.target.value)}
                  placeholder="Search Customer by Number, Name, MAC or Serial..."
                  className="w-full pl-10 pr-4 py-2.5 rounded-full bg-white border border-brand-100 shadow-2xs text-xs sm:text-sm font-medium focus:outline-none focus:ring-2 focus:ring-brand-600"
                />
              </div>
              <button
                type="submit"
                className="px-5 py-2.5 rounded-xl text-white text-xs sm:text-sm font-semibold shadow-sm hover:opacity-95 transition shrink-0 bg-brand-600"
              >
                Search
              </button>
            </form>

            {/* Real Customer Broadband Details Card */}
            <div className="bg-white/95 rounded-xl border border-brand-200/80 shadow-2xs overflow-hidden">
              <div className="px-4 py-2.5 border-b border-brand-100 flex items-center justify-between bg-slate-50">
                <div className="flex items-center space-x-2">
                  <Wifi className="w-4 h-4 text-brand-600" />
                  <h3 className="text-xs sm:text-sm font-semibold text-slate-900">
                    Customer Broadband Details
                  </h3>
                </div>
                {featuredCustomerOnt ? (
                  <Link
                    to={`/operator/noc/ont/${encodeURIComponent(featuredCustomerOnt.targetId)}/${encodeURIComponent(featuredCustomerOnt.ponPort)}/${encodeURIComponent(String(featuredCustomerOnt.ontId))}`}
                    className="inline-flex items-center space-x-1 text-xs font-semibold text-brand-600 hover:underline"
                  >
                    <span>View All</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </Link>
                ) : (
                  <Link to="/operator/noc/onts" className="text-xs font-semibold text-brand-600 hover:underline">
                    View ONTs →
                  </Link>
                )}
              </div>

              {featuredCustomerOnt ? (
                <div className="p-3.5 grid grid-cols-1 sm:grid-cols-12 gap-3 items-center text-xs">
                  <div className="sm:col-span-7 space-y-1">
                    <div className="flex">
                      <span className="w-28 text-slate-500 font-medium">Customer / ID :</span>
                      <span className="font-semibold text-slate-900 truncate">
                        {fmtOrUnavailable(
                          featuredCustomerOnt.customerAccountNumber || featuredCustomerOnt.customerId || featuredCustomerOnt.serialNumber
                        )}
                      </span>
                    </div>
                    <div className="flex">
                      <span className="w-28 text-slate-500 font-medium">Name / ONT :</span>
                      <span className="font-semibold text-slate-900 truncate">
                        {featuredCustomerOnt.customerName || featuredCustomerOnt.ontName}
                      </span>
                    </div>
                    <div className="flex">
                      <span className="w-28 text-slate-500 font-medium">PPPoE / PON :</span>
                      <span className="font-semibold text-slate-700 truncate">
                        {featuredCustomerOnt.pppoeUsername || `${featuredCustomerOnt.oltName} • ${featuredCustomerOnt.ponPort}`}
                      </span>
                    </div>
                  </div>
                  <div className="sm:col-span-5 sm:border-l sm:border-slate-100 sm:pl-4 space-y-1">
                    <div className="flex items-center space-x-2">
                      <span
                        className={`w-2.5 h-2.5 rounded-full ${
                          featuredCustomerOnt.status === 'online' ? 'bg-emerald-500' : 'bg-rose-500'
                        }`}
                      />
                      <span className="font-semibold capitalize text-slate-900">
                        {featuredCustomerOnt.status.replace('_', ' ')}
                      </span>
                      <OpticalPowerBadge
                        value={featuredCustomerOnt.ontRxPowerDbm}
                        bucket={featuredCustomerOnt.healthBucket}
                      />
                    </div>
                    <p className="font-semibold text-slate-800 tabular-nums">
                      ↓ {Number(featuredCustomerOnt.rxMbps || 0).toFixed(2)} / ↑{' '}
                      {Number(featuredCustomerOnt.txMbps || 0).toFixed(2)} Mbps
                    </p>
                    <div className="flex items-center space-x-2">
                      <DistanceBadge meters={featuredCustomerOnt.distanceMeters} />
                      <span className="text-xs text-slate-500">
                        MAC: {fmtOrUnavailable(featuredCustomerOnt.macAddress)}
                      </span>
                    </div>
                  </div>
                </div>
              ) : (
                <div className="p-4 text-xs text-slate-500">
                  No ONT / customer record matched your query yet. Add or poll an OLT under{' '}
                  <Link to="/operator/noc/olts" className="text-brand-600 font-semibold underline">
                    OLT Management
                  </Link>
                  .
                </div>
              )}
            </div>

            {/* 4x2 KPI Grid Matching Screenshot */}
            <div className="grid grid-cols-2 md:grid-cols-4 gap-2.5 sm:gap-3">
              {[
                {
                  label: 'Total OLTs',
                  val: kpis.totalOlts ?? 0,
                  icon: Server,
                  iconBg: 'bg-brand-600 text-white',
                  to: '/operator/noc/olts',
                },
                {
                  label: 'OLT Online',
                  val: kpis.onlineOlts ?? 0,
                  icon: CheckCircle2,
                  iconBg: 'bg-emerald-500 text-white',
                  to: '/operator/noc/olts',
                },
                {
                  label: 'OLT Offline',
                  val: kpis.offlineOlts ?? 0,
                  icon: WifiOff,
                  iconBg: 'bg-rose-500 text-white',
                  to: '/operator/noc/olts',
                },
                {
                  label: 'Total ONTs',
                  val: kpis.totalOnts ?? 0,
                  icon: Users,
                  iconBg: 'bg-brand-500 text-white',
                  to: '/operator/noc/onts',
                },
                {
                  label: 'ONT Online',
                  val: kpis.onlineOnts ?? 0,
                  icon: CheckCircle2,
                  iconBg: 'bg-emerald-500 text-white',
                  to: '/operator/noc/onts?status=online',
                },
                {
                  label: 'ONT Offline',
                  val: kpis.offlineOnts ?? 0,
                  icon: WifiOff,
                  iconBg: 'bg-rose-500 text-white',
                  to: '/operator/noc/onts?status=offline',
                },
                {
                  label: 'LOS',
                  val: kpis.losOnts ?? 0,
                  icon: AlertTriangle,
                  iconBg: 'bg-amber-500 text-white',
                  to: '/operator/noc/onts?status=los',
                },
                {
                  label: 'Critical',
                  val: kpis.criticalOnts ?? 0,
                  icon: ShieldAlert,
                  iconBg: 'bg-rose-600 text-white',
                  to: '/operator/noc/optical?signal=critical',
                },
              ].map((tile) => {
                const Icon = tile.icon;
                return (
                  <Link
                    key={tile.label}
                    to={tile.to}
                    className="bg-white rounded-xl border border-brand-100 p-3 shadow-2xs hover:border-brand-300 hover:shadow-sm transition flex flex-col justify-between"
                  >
                    <div className="flex items-center justify-between">
                      <span className={`w-7 h-7 rounded-lg flex items-center justify-center ${tile.iconBg}`}>
                        <Icon className="w-4 h-4" />
                      </span>
                      <ArrowRight className="w-3.5 h-3.5 text-brand-600" />
                    </div>
                    <div className="mt-2">
                      <p className="text-xl sm:text-2xl font-semibold text-slate-900 tabular-nums leading-none">
                        {Number(tile.val).toLocaleString()}
                      </p>
                      <p className="text-xs font-semibold text-slate-500 mt-1">{tile.label}</p>
                    </div>
                  </Link>
                );
              })}
            </div>

            {/* Extra NOC KPI Summary Chips */}
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 text-xs">
              {[
                ['PON Ports', kpis.totalPonPorts ?? 0, '/operator/noc/pon'],
                ['Dying Gasp', kpis.dyingGaspOnts ?? 0, '/operator/noc/onts?status=dying_gasp'],
                ['Low Optical', kpis.lowOpticalOnts ?? 0, '/operator/noc/optical'],
                ['Warning ONTs', kpis.warningOnts ?? 0, '/operator/noc/optical?signal=warning'],
                ['Customers', kpis.totalRegisteredCustomers ?? 0, '/operator/customers'],
              ].map(([lbl, val, path]) => (
                <Link
                  key={String(lbl)}
                  to={String(path)}
                  className="bg-white/90 rounded-xl border border-brand-100 px-3 py-2 flex items-center justify-between hover:bg-brand-50 transition"
                >
                  <span className="font-semibold text-slate-600">{lbl}</span>
                  <span className="font-semibold text-brand-600 tabular-nums">{val}</span>
                </Link>
              ))}
            </div>

            {/* 2x2 Visualization Grid */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-3 sm:gap-4">
              {/* OLT Availability Card */}
              <div className="bg-white rounded-xl border border-brand-100 shadow-sm overflow-hidden">
                <div className="bg-brand-700 text-white px-4 py-2.5 flex items-center justify-between">
                  <span className="text-xs sm:text-sm font-semibold flex items-center space-x-2">
                    <Activity className="w-4 h-4 text-brand-300" />
                    <span>OLT Availability</span>
                  </span>
                  <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-emerald-500 text-white">
                    {oltAvailPct}%
                  </span>
                </div>
                <div className="p-4">
                  <DonutRingChart
                    centerTitle={`${oltAvailPct}%`}
                    centerSub="Online"
                    segments={[
                      { label: 'Online', value: kpis.onlineOlts ?? 0, color: '#10B981' },
                      { label: 'Offline', value: kpis.offlineOlts ?? 0, color: '#EF4444' },
                    ]}
                  />
                  <AvailabilitySparkline
                    points={(charts.opticalPowerHistory || []).map((h: any) => ({
                      pct: kpis.totalOnts > 0 ? Math.min(100, Math.round(((h.onlineOnus || 0) / kpis.totalOnts) * 100)) : Number(oltAvailPct),
                    }))}
                  />
                </div>
              </div>

              {/* ONT Status Distribution Card */}
              <div className="bg-white rounded-xl border border-brand-100 shadow-sm overflow-hidden">
                <div className="bg-brand-700 text-white px-4 py-2.5 flex items-center justify-between">
                  <span className="text-xs sm:text-sm font-semibold flex items-center space-x-2">
                    <Router className="w-4 h-4 text-brand-300" />
                    <span>ONT Status Distribution</span>
                  </span>
                </div>
                <div className="p-4">
                  <DonutRingChart
                    centerTitle={String(kpis.totalOnts ?? 0)}
                    centerSub="Total"
                    segments={[
                      { label: 'Online', value: kpis.onlineOnts ?? 0, color: '#10B981' },
                      { label: 'Offline', value: kpis.offlineOnts ?? 0, color: '#EF4444' },
                      { label: 'LOS', value: kpis.losOnts ?? 0, color: '#F59E0B' },
                      { label: 'Dying Gasp', value: kpis.dyingGaspOnts ?? 0, color: '#8B5CF6' },
                    ]}
                  />
                </div>
              </div>

              {/* Optical Power Distribution */}
              <div className="bg-white rounded-xl border border-brand-100 shadow-sm overflow-hidden">
                <div className="bg-brand-700 text-white px-4 py-2.5 flex items-center justify-between">
                  <span className="text-xs sm:text-sm font-semibold flex items-center space-x-2">
                    <Signal className="w-4 h-4 text-brand-300" />
                    <span>Optical Power Distribution</span>
                  </span>
                </div>
                <div className="p-4">
                  <OpticalDistributionBarChart
                    buckets={[
                      {
                        label: 'Normal',
                        shortLabel: 'Normal RX',
                        value: (charts.opticalPowerDistribution?.[0]?.value ?? 0),
                        color: '#1D6BE4',
                      },
                      {
                        label: 'Warning',
                        shortLabel: 'Warning',
                        value: kpis.warningOnts ?? 0,
                        color: '#F59E0B',
                      },
                      {
                        label: 'Critical',
                        shortLabel: 'Critical',
                        value: kpis.criticalOnts ?? 0,
                        color: '#EF4444',
                      },
                      {
                        label: 'LOS / No Sig',
                        shortLabel: 'LOS',
                        value: kpis.losOnts ?? 0,
                        color: '#64748B',
                      },
                    ]}
                  />
                </div>
              </div>

              {/* Network Events */}
              <div className="bg-white rounded-xl border border-brand-100 shadow-sm overflow-hidden">
                <div className="bg-brand-700 text-white px-4 py-2.5 flex items-center justify-between">
                  <span className="text-xs sm:text-sm font-semibold flex items-center space-x-2">
                    <AlertTriangle className="w-4 h-4 text-amber-300" />
                    <span>Network Events</span>
                  </span>
                  <Link to="/operator/noc/alerts" className="text-xs font-semibold text-brand-200 hover:text-white">
                    View All →
                  </Link>
                </div>
                <div className="p-3 divide-y divide-slate-100 text-xs max-h-56 overflow-y-auto">
                  {recentEvents.length === 0 ? (
                    <div className="py-8 text-center text-slate-400">
                      All monitored OLTs & ONTs healthy — no active unacknowledged alarms.
                    </div>
                  ) : (
                    recentEvents.map((ev: any) => (
                      <div key={ev._id} className="py-2 flex items-start space-x-2">
                        <span
                          className={`mt-1 w-2 h-2 rounded-full shrink-0 ${
                            ev.severity === 'critical'
                              ? 'bg-rose-500'
                              : ev.severity === 'warning'
                              ? 'bg-amber-500'
                              : 'bg-emerald-500'
                          }`}
                        />
                        <div className="min-w-0 flex-1">
                          <p className="font-semibold text-slate-900 truncate">
                            {new Date(ev.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}{' '}
                            — {ev.message}
                          </p>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>

            {/* Quick Access 4-Tile Strip Matching Screenshot */}
            <div className="space-y-2">
              <div className="flex items-center space-x-1.5 text-xs sm:text-sm font-semibold text-slate-900">
                <Zap className="w-4 h-4 text-brand-600" />
                <span>Quick Access</span>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                {[
                  { label: 'OLT Management', icon: Server, color: 'text-brand-600 bg-brand-50', to: '/operator/noc/olts' },
                  { label: 'PON Monitoring', icon: Radio, color: 'text-emerald-600 bg-emerald-50', to: '/operator/noc/pon' },
                  { label: 'ONT Monitoring', icon: Layers, color: 'text-brand-600 bg-brand-50', to: '/operator/noc/onts' },
                  { label: 'Alerts & Rules', icon: Bell, color: 'text-amber-600 bg-amber-50', to: '/operator/noc/alerts' },
                ].map((q) => {
                  const Icon = q.icon;
                  return (
                    <Link
                      key={q.label}
                      to={q.to}
                      className="bg-white rounded-xl border border-brand-100 p-3.5 shadow-2xs hover:border-brand-300 transition flex flex-col items-center text-center space-y-2"
                    >
                      <span className={`w-10 h-10 rounded-xl flex items-center justify-center ${q.color}`}>
                        <Icon className="w-5 h-5" />
                      </span>
                      <span className="text-xs font-semibold text-slate-800 leading-tight">{q.label}</span>
                    </Link>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        {/* ==================== 2. OLT MANAGEMENT ==================== */}
        {section === 'olts' && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs text-slate-600 font-medium">
                Strictly Read-Only SNMP & SSH OLT Monitoring • Credentials masked server-side
              </p>
              {canWrite && (
                <button
                  type="button"
                  onClick={openAddOlt}
                  className="inline-flex items-center space-x-1.5 px-4 py-2 rounded-xl bg-brand-600 text-white text-xs font-semibold shadow-sm hover:bg-brand-700"
                >
                  <Plus className="w-4 h-4" />
                  <span>Add OLT Device</span>
                </button>
              )}
            </div>

            {sshPreview && (
              <div className="bg-slate-900 text-slate-100 rounded-xl p-4 text-xs font-mono space-y-2">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-emerald-400">
                    Read-Only SSH Output ({sshPreview.success ? 'Connected' : sshPreview.error || 'Error'})
                  </span>
                  <button type="button" onClick={() => setSshPreview(null)} className="text-slate-400 hover:text-white">
                    Close
                  </button>
                </div>
                {(sshPreview.results || []).map((r: any, i: number) => (
                  <div key={i} className="border-t border-slate-800 pt-2">
                    <p className="text-brand-300">$ {r.command}</p>
                    <pre className="whitespace-pre-wrap text-xs text-slate-300 max-h-40 overflow-y-auto">
                      {r.output || r.error || '(empty)'}
                    </pre>
                  </div>
                ))}
              </div>
            )}

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              {olts.length === 0 ? (
                <div className="lg:col-span-2 bg-white rounded-xl border border-brand-100 p-8 text-center text-xs text-slate-500">
                  No OLT devices configured yet. Click "Add OLT Device" to onboard an OLT.
                </div>
              ) : (
                olts.map((o) => {
                  const busy = busyOltId === o._id;
                  const ponCount = o.ponCount ?? (o.interfaces || []).filter((i: any) => i.isPonPort).length;
                  const uplinks = (o.interfaces || []).filter((i: any) => i.isUplinkPort);
                  return (
                    <div key={o._id} className="bg-white rounded-xl border border-brand-100 shadow-sm overflow-hidden">
                      <div className="bg-brand-700 text-white px-4 py-3 flex items-center justify-between gap-2">
                        <div className="min-w-0">
                          <div className="flex items-center space-x-2">
                            <Server className="w-4 h-4 text-brand-300 shrink-0" />
                            <h3 className="text-sm font-semibold truncate">{o.name}</h3>
                            <span className="px-2 py-0.5 rounded bg-white/15 text-[11px] font-semibold">
                              {o.vendor} • {o.oltType || 'EPON'}
                            </span>
                          </div>
                          <p className="text-xs text-brand-200 truncate">
                            {o.ipAddress} • SNMP {o.snmpVersion}:{o.snmpPort} •{' '}
                            {o.sshEnabled ? `SSH:${o.sshPort || 22}` : 'SSH Off'} •{' '}
                            {o.locationName || 'Unassigned Location'}
                          </p>
                        </div>
                        <OntStatusBadge status={o.status} />
                      </div>

                      <div className="p-4 space-y-3 text-xs">
                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-center">
                          <div className="p-2 rounded-xl bg-brand-50/60">
                            <p className="text-[11px] text-slate-500 font-semibold">PON Ports</p>
                            <p className="text-sm font-semibold text-slate-900">{ponCount}</p>
                          </div>
                          <div className="p-2 rounded-xl bg-brand-50/60">
                            <p className="text-[11px] text-slate-500 font-semibold">CPU / Mem</p>
                            <p className="text-sm font-semibold text-slate-900">
                              {o.systemSummary?.cpuPercent != null ? `${o.systemSummary.cpuPercent}%` : 'N/S'} /{' '}
                              {o.systemSummary?.memoryPercent != null ? `${o.systemSummary.memoryPercent}%` : 'N/S'}
                            </p>
                          </div>
                          <div className="p-2 rounded-xl bg-brand-50/60">
                            <p className="text-[11px] text-slate-500 font-semibold">Temp</p>
                            <p className="text-sm font-semibold text-slate-900">
                              {o.systemSummary?.temperatureC != null ? `${o.systemSummary.temperatureC}°C` : 'N/S'}
                            </p>
                          </div>
                          <div className="p-2 rounded-xl bg-brand-50/60">
                            <p className="text-[11px] text-slate-500 font-semibold">ONTs</p>
                            <p className="text-sm font-semibold text-emerald-700">
                              {o.onlineOntsCount ?? 0}/{o.totalOntsCount ?? 0}
                            </p>
                          </div>
                        </div>

                        {uplinks.length > 0 && (
                          <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-100">
                            <p className="text-[11px] font-semibold text-slate-500 uppercase mb-1.5">
                              Optical & Uplink Port Flows
                            </p>
                            <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                              {uplinks.slice(0, 4).map((u: any) => (
                                <div key={u.ifIndex} className="bg-white rounded-lg p-1.5 border border-slate-200 text-[11px]">
                                  <span className="font-semibold text-slate-900">{u.name}</span>
                                  <p className="text-emerald-700 font-semibold tabular-nums">
                                    ↓{Number(u.rxMbps || 0).toFixed(1)} ↑{Number(u.txMbps || 0).toFixed(1)}M
                                  </p>
                                </div>
                              ))}
                            </div>
                          </div>
                        )}

                        <div className="flex flex-wrap items-center justify-between gap-1.5 pt-2 border-t border-slate-100">
                          <span className="text-xs text-slate-500">
                            Last Poll: {fmtDateTime(o.lastSuccessfulPollAt || o.lastPolledAt)}
                          </span>
                          <div className="flex flex-wrap items-center gap-1.5">
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => runOltAction(o._id, 'snmp')}
                              className="px-2.5 py-1 rounded-lg bg-brand-50 text-brand-600 font-semibold hover:bg-brand-100"
                            >
                              Test SNMP
                            </button>
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => runOltAction(o._id, 'ssh')}
                              className="inline-flex items-center space-x-1 px-2.5 py-1 rounded-lg bg-slate-100 text-slate-700 font-semibold hover:bg-slate-200"
                            >
                              <Terminal className="w-3 h-3" />
                              <span>SSH</span>
                            </button>
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => runOltAction(o._id, 'discover')}
                              className="px-2.5 py-1 rounded-lg bg-brand-50 text-brand-700 font-semibold hover:bg-brand-100"
                            >
                              Discover
                            </button>
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => runOltAction(o._id, 'poll')}
                              className="px-2.5 py-1 rounded-lg bg-brand-600 text-white font-semibold hover:bg-brand-700"
                            >
                              {busy ? 'Working...' : 'Poll Now'}
                            </button>
                            <Link
                              to={`/operator/noc/pon?targetId=${o._id}`}
                              className="px-2.5 py-1 rounded-lg bg-emerald-50 text-emerald-700 font-semibold hover:bg-emerald-100"
                            >
                              PONs →
                            </Link>
                            {canWrite && (
                              <>
                                <button
                                  type="button"
                                  onClick={() => runOltAction(o._id, 'toggle')}
                                  className="p-1.5 rounded-lg bg-slate-100 text-slate-700 hover:bg-slate-200"
                                  title={o.enabled ? 'Disable Monitoring' : 'Enable Monitoring'}
                                >
                                  <Power className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => openEditOlt(o)}
                                  className="p-1.5 rounded-lg bg-slate-100 text-slate-700 hover:bg-slate-200"
                                  title="Edit OLT"
                                >
                                  <Edit3 className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setDeleteConfirmOlt(o)}
                                  className="p-1.5 rounded-lg bg-rose-50 text-rose-600 hover:bg-rose-100"
                                  title="Delete OLT"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </>
                            )}
                          </div>
                        </div>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        )}

        {/* ==================== 3. PON MONITORING ==================== */}
        {section === 'pon' && (
          <div className="space-y-4">
            <div className="bg-white rounded-xl border border-brand-100 p-3 flex flex-wrap items-center justify-between gap-2 text-xs">
              <select
                value={filterTargetId}
                onChange={(e) => setFilterTargetId(e.target.value)}
                className="px-3 py-2 rounded-xl border border-slate-200 font-semibold bg-white"
              >
                <option value="">All OLTs ({olts.length})</option>
                {olts.map((o) => (
                  <option key={o._id} value={o._id}>
                    {o.name} ({o.ipAddress})
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={loadData}
                className="inline-flex items-center space-x-1.5 px-3 py-1.5 rounded-xl bg-brand-600 text-white font-semibold"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
                <span>Refresh PON Stats</span>
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
              {pons.length === 0 ? (
                <div className="md:col-span-3 bg-white rounded-xl border border-brand-100 p-8 text-center text-xs text-slate-500">
                  No discovered PON ports found yet.
                </div>
              ) : (
                pons.map((p: any) => (
                  <Link
                    key={`${p.targetId}-${p.ponPort}`}
                    to={`/operator/noc/onts?targetId=${encodeURIComponent(p.targetId)}&ponPort=${encodeURIComponent(p.ponPort)}`}
                    className="bg-white rounded-xl border border-brand-100 p-4 shadow-2xs hover:border-brand-300 transition space-y-2.5 text-xs"
                  >
                    <div className="flex items-center justify-between">
                      <div>
                        <p className="text-xs font-semibold text-slate-500">{p.oltName}</p>
                        <h4 className="text-sm font-semibold text-brand-700">{p.ponPort}</h4>
                      </div>
                      <OntStatusBadge status={p.operStatus === 'up' ? 'online' : 'offline'} />
                    </div>
                    <div className="grid grid-cols-4 gap-1.5 text-center bg-brand-50/50 rounded-xl p-2">
                      <div>
                        <p className="text-[11px] text-slate-500">Total</p>
                        <p className="font-semibold text-slate-900">{p.totalRegisteredOnts}</p>
                      </div>
                      <div>
                        <p className="text-[11px] text-emerald-600">Online</p>
                        <p className="font-semibold text-emerald-700">{p.onlineOnts}</p>
                      </div>
                      <div>
                        <p className="text-[11px] text-rose-600">Offline</p>
                        <p className="font-semibold text-rose-700">{p.offlineOnts}</p>
                      </div>
                      <div>
                        <p className="text-[11px] text-amber-600">LOS / DG</p>
                        <p className="font-semibold text-amber-700">{p.losOnts + p.dyingGaspOnts}</p>
                      </div>
                    </div>
                    <div className="flex items-center justify-between text-xs text-slate-600">
                      <span>
                        Avg / Min RX: <strong>{p.avgRxDbm != null ? `${p.avgRxDbm}` : 'N/A'}</strong> /{' '}
                        <strong>{p.minRxDbm != null ? `${p.minRxDbm}` : 'N/A'} dBm</strong>
                      </span>
                      <span className="text-brand-600 font-semibold">Open ONTs →</span>
                    </div>
                  </Link>
                ))
              )}
            </div>
          </div>
        )}

        {/* ==================== 4 & 5. ONT MONITORING (22 COLUMNS) & OPTICAL POWER ==================== */}
        {(section === 'onts' || section === 'optical') && (
          <div className="space-y-4">
            <div className="bg-white rounded-xl border border-brand-100 p-3.5 space-y-3 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2.5">
                <input
                  type="text"
                  value={custSearch}
                  onChange={(e) => {
                    setCustSearch(e.target.value);
                    setOntPage(1);
                  }}
                  placeholder="Search SN / MAC / Customer / PPPoE..."
                  className="lg:col-span-2 px-3 py-2 rounded-xl border border-slate-200"
                />
                <select
                  value={filterTargetId}
                  onChange={(e) => {
                    setFilterTargetId(e.target.value);
                    setOntPage(1);
                  }}
                  className="px-3 py-2 rounded-xl border border-slate-200 bg-white font-semibold"
                >
                  <option value="">All OLTs</option>
                  {olts.map((o) => (
                    <option key={o._id} value={o._id}>
                      {o.name}
                    </option>
                  ))}
                </select>
                <input
                  type="text"
                  value={filterPonPort}
                  onChange={(e) => {
                    setFilterPonPort(e.target.value);
                    setOntPage(1);
                  }}
                  placeholder="PON (e.g. EPON0/1)"
                  className="px-3 py-2 rounded-xl border border-slate-200"
                />
                <select
                  value={filterStatus}
                  onChange={(e) => {
                    setFilterStatus(e.target.value);
                    setOntPage(1);
                  }}
                  className="px-3 py-2 rounded-xl border border-slate-200 bg-white font-semibold"
                >
                  <option value="">All Statuses</option>
                  <option value="online">Online</option>
                  <option value="offline">Offline</option>
                  <option value="los">LOS</option>
                  <option value="dying_gasp">Dying Gasp</option>
                </select>
                <select
                  value={filterSignal}
                  onChange={(e) => {
                    setFilterSignal(e.target.value);
                    setOntPage(1);
                  }}
                  className="px-3 py-2 rounded-xl border border-slate-200 bg-white font-semibold"
                >
                  <option value="">All Optical Signals</option>
                  <option value="normal">Normal</option>
                  <option value="warning">Warning</option>
                  <option value="critical">Critical</option>
                  <option value="overpowered">Overpowered</option>
                </select>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="inline-flex items-center space-x-2 font-semibold text-slate-700">
                  <input
                    type="checkbox"
                    checked={unmatchedOnly}
                    onChange={(e) => {
                      setUnmatchedOnly(e.target.checked);
                      setOntPage(1);
                    }}
                  />
                  <span>Unmatched ONTs Queue Only ({ontPagination.unmatchedCount})</span>
                </label>
                <div className="flex items-center space-x-2">
                  <span className="text-slate-500 font-semibold">
                    Showing {onts.length} of {ontPagination.total} ONTs
                  </span>
                  <button
                    type="button"
                    onClick={loadData}
                    className="px-3 py-1 rounded-lg bg-brand-600 text-white font-semibold"
                  >
                    Refresh
                  </button>
                </div>
              </div>
            </div>

            {/* Mobile Card List (Clean Touch View) */}
            <div className="grid grid-cols-1 gap-2.5 lg:hidden">
              {onts.map((row) => (
                <Link
                  key={row.ontKey}
                  to={`/operator/noc/ont/${encodeURIComponent(row.targetId)}/${encodeURIComponent(row.ponPort)}/${encodeURIComponent(String(row.ontId))}`}
                  className="bg-white rounded-xl border border-brand-100 p-3.5 shadow-2xs space-y-2 text-xs"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <p className="font-semibold text-slate-900 truncate">
                        {row.customerName || row.ontName}
                      </p>
                      <p className="text-xs text-slate-500 truncate">
                        {row.oltName} • {row.ponPort} #{row.ontId} • SN: {fmtOrUnavailable(row.serialNumber)}
                      </p>
                    </div>
                    <OntStatusBadge status={row.status} />
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-slate-100">
                    <OpticalPowerBadge value={row.ontRxPowerDbm} bucket={row.healthBucket} />
                    <DistanceBadge meters={row.distanceMeters} />
                    <span className="text-xs font-mono text-slate-600">{fmtOrUnavailable(row.macAddress)}</span>
                  </div>
                </Link>
              ))}
            </div>

            {/* Desktop Full 22-Column TEEVRA ONT Table */}
            <div className="hidden lg:block bg-white rounded-xl border border-brand-100 shadow-sm overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-xs text-left whitespace-nowrap">
                  <thead className="bg-brand-700 text-white uppercase text-[11px]">
                    <tr>
                      <th className="px-3 py-2.5">Serial Number</th>
                      <th className="px-3 py-2.5">MAC Address</th>
                      <th className="px-3 py-2.5">ONT ID</th>
                      <th className="px-3 py-2.5">ONT Name</th>
                      <th className="px-3 py-2.5">PON Port</th>
                      <th className="px-3 py-2.5">Customer Name</th>
                      <th className="px-3 py-2.5">Customer ID</th>
                      <th className="px-3 py-2.5">PPPoE</th>
                      <th className="px-3 py-2.5">Model</th>
                      <th className="px-3 py-2.5">Vendor</th>
                      <th className="px-3 py-2.5">Status</th>
                      <th className="px-3 py-2.5">ONT RX</th>
                      <th className="px-3 py-2.5">ONT TX</th>
                      <th className="px-3 py-2.5">OLT RX</th>
                      <th className="px-3 py-2.5">OLT TX</th>
                      <th className="px-3 py-2.5">Distance</th>
                      <th className="px-3 py-2.5">Temp</th>
                      <th className="px-3 py-2.5">Voltage</th>
                      <th className="px-3 py-2.5">Bias mA</th>
                      <th className="px-3 py-2.5">Last Online</th>
                      <th className="px-3 py-2.5">Last Offline</th>
                      <th className="px-3 py-2.5">Last Poll</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {onts.length === 0 ? (
                      <tr>
                        <td colSpan={22} className="p-8 text-center text-slate-500">
                          No ONT telemetry records matching filters.
                        </td>
                      </tr>
                    ) : (
                      onts.map((row) => (
                        <tr
                          key={row.ontKey}
                          onClick={() =>
                            navigate(
                              `/operator/noc/ont/${encodeURIComponent(row.targetId)}/${encodeURIComponent(row.ponPort)}/${encodeURIComponent(String(row.ontId))}`
                            )
                          }
                          className="hover:bg-brand-50/60 cursor-pointer transition"
                        >
                          <td className="px-3 py-2 font-mono font-semibold text-brand-600">
                            {fmtOrUnavailable(row.serialNumber)}
                          </td>
                          <td className="px-3 py-2 font-mono">{fmtOrUnavailable(row.macAddress)}</td>
                          <td className="px-3 py-2 font-semibold">{row.ontId}</td>
                          <td className="px-3 py-2 font-semibold">{fmtOrUnavailable(row.ontName)}</td>
                          <td className="px-3 py-2 font-semibold text-slate-700">{row.ponPort}</td>
                          <td className="px-3 py-2 font-semibold text-slate-900">{fmtOrUnavailable(row.customerName)}</td>
                          <td className="px-3 py-2">{fmtOrUnavailable(row.customerAccountNumber || row.customerId)}</td>
                          <td className="px-3 py-2">{fmtOrUnavailable(row.pppoeUsername)}</td>
                          <td className="px-3 py-2">{fmtOrUnavailable(row.ontModel)}</td>
                          <td className="px-3 py-2">{fmtOrUnavailable(row.vendor)}</td>
                          <td className="px-3 py-2">
                            <OntStatusBadge status={row.status} />
                          </td>
                          <td className="px-3 py-2">
                            <OpticalPowerBadge value={row.ontRxPowerDbm} bucket={row.healthBucket} />
                          </td>
                          <td className="px-3 py-2 tabular-nums">
                            {row.ontTxPowerDbm != null ? `${row.ontTxPowerDbm} dBm` : 'Unavailable'}
                          </td>
                          <td className="px-3 py-2 tabular-nums">
                            {formatDbm(row.oltRxPowerDbm, 'Not supported')}
                          </td>
                          <td className="px-3 py-2 tabular-nums">
                            {row.oltTxPowerDbm != null ? `${row.oltTxPowerDbm} dBm` : 'Unavailable'}
                          </td>
                          <td className="px-3 py-2">
                            <DistanceBadge meters={row.distanceMeters} />
                          </td>
                          <td className="px-3 py-2 tabular-nums">
                            {row.opticalTempC != null ? `${row.opticalTempC}°C` : 'Unavailable'}
                          </td>
                          <td className="px-3 py-2 tabular-nums">
                            {row.opticalVoltageV != null ? `${row.opticalVoltageV}V` : 'Unavailable'}
                          </td>
                          <td className="px-3 py-2 tabular-nums">
                            {row.laserBiasMa != null ? `${row.laserBiasMa}mA` : 'Unavailable'}
                          </td>
                          <td className="px-3 py-2 text-slate-500">{fmtDateTime(row.lastOnlineAt)}</td>
                          <td className="px-3 py-2 text-slate-500">{fmtDateTime(row.lastOfflineAt)}</td>
                          <td className="px-3 py-2 text-slate-500">{fmtDateTime(row.lastPollTime)}</td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>

            {ontPagination.totalPages > 1 && (
              <div className="flex items-center justify-end space-x-2 text-xs">
                <button
                  type="button"
                  disabled={ontPage <= 1}
                  onClick={() => setOntPage((p) => Math.max(1, p - 1))}
                  className="px-3 py-1.5 rounded-lg bg-white border border-brand-200 font-semibold disabled:opacity-50"
                >
                  Prev
                </button>
                <span className="font-semibold text-slate-700">
                  Page {ontPage} / {ontPagination.totalPages}
                </span>
                <button
                  type="button"
                  disabled={ontPage >= ontPagination.totalPages}
                  onClick={() => setOntPage((p) => p + 1)}
                  className="px-3 py-1.5 rounded-lg bg-white border border-brand-200 font-semibold disabled:opacity-50"
                >
                  Next
                </button>
              </div>
            )}
          </div>
        )}

        {/* ==================== 6-11 DELEGATED CONFIG & REPORT VIEWS ==================== */}
        {section === 'alerts' && <NocAlertsThresholdsView olts={olts} canWrite={canWrite} />}
        {section === 'history' && <NocHistoryView olts={olts} />}
        {section === 'reports' && <NocExcelReportsView olts={olts} />}
        {section === 'snmp-config' && <NocSnmpConfigSchedulerView canWrite={canWrite} />}
        {section === 'vendors' && <NocVendorProfilesView canWrite={canWrite} />}
        {section === 'logs' && <NocCollectionLogsView olts={olts} />}

        {/* Add / Edit OLT Modal */}
        {showOltModal && (
          <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
            <form
              onSubmit={handleSaveOlt}
              className="bg-white rounded-xl border border-brand-200 max-w-xl w-full shadow-card overflow-hidden text-xs"
            >
              <div className="bg-brand-700 text-white px-5 py-3.5 flex items-center justify-between">
                <h3 className="text-sm font-semibold">{editingOlt ? 'Edit OLT Configuration' : 'Onboard New OLT'}</h3>
                <button type="button" onClick={() => setShowOltModal(false)}>
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="p-5 grid grid-cols-1 sm:grid-cols-2 gap-3 max-h-[75vh] overflow-y-auto">
                <input
                  required
                  placeholder="OLT Name"
                  value={oltForm.name}
                  onChange={(e) => setOltForm({ ...oltForm, name: e.target.value })}
                  className="px-3 py-2 rounded-xl border border-slate-200 font-semibold"
                />
                <input
                  required
                  placeholder="OLT Management IP"
                  value={oltForm.ipAddress}
                  onChange={(e) => setOltForm({ ...oltForm, ipAddress: e.target.value })}
                  className="px-3 py-2 rounded-xl border border-slate-200 font-mono"
                />
                <select
                  value={oltForm.vendor}
                  onChange={(e) => setOltForm({ ...oltForm, vendor: e.target.value })}
                  className="px-3 py-2 rounded-xl border border-slate-200 bg-white font-semibold"
                >
                  {['VSOL', 'HUAWEI', 'ZTE', 'FIBERHOME', 'CDATA', 'BDCOM', 'SYROTECH', 'MIKROTIK', 'GENERIC'].map((v) => (
                    <option key={v} value={v}>
                      {v}
                    </option>
                  ))}
                </select>
                <select
                  value={oltForm.oltType}
                  onChange={(e) => setOltForm({ ...oltForm, oltType: e.target.value })}
                  className="px-3 py-2 rounded-xl border border-slate-200 bg-white font-semibold"
                >
                  <option value="EPON">EPON</option>
                  <option value="GPON">GPON</option>
                  <option value="XGPON">XGPON</option>
                </select>
                <select
                  value={oltForm.snmpVersion}
                  onChange={(e) => setOltForm({ ...oltForm, snmpVersion: e.target.value })}
                  className="px-3 py-2 rounded-xl border border-slate-200 bg-white font-semibold"
                >
                  <option value="v2c">SNMP v2c</option>
                  <option value="v1">SNMP v1</option>
                  <option value="v3">SNMP v3</option>
                </select>
                <input
                  type="number"
                  placeholder="SNMP Port (161)"
                  value={oltForm.snmpPort}
                  onChange={(e) => setOltForm({ ...oltForm, snmpPort: Number(e.target.value) })}
                  className="px-3 py-2 rounded-xl border border-slate-200"
                />
                <input
                  type="password"
                  placeholder={editingOlt ? 'Community (leave blank to keep)' : 'SNMP Read Community'}
                  value={oltForm.readOnlyCommunity}
                  onChange={(e) => setOltForm({ ...oltForm, readOnlyCommunity: e.target.value })}
                  className="px-3 py-2 rounded-xl border border-slate-200"
                />
                <input
                  placeholder="POP / Location Name"
                  value={oltForm.locationName}
                  onChange={(e) => setOltForm({ ...oltForm, locationName: e.target.value })}
                  className="px-3 py-2 rounded-xl border border-slate-200"
                />
                <div className="sm:col-span-2 pt-2 border-t border-slate-100">
                  <label className="inline-flex items-center space-x-2 font-semibold text-slate-800">
                    <input
                      type="checkbox"
                      checked={oltForm.sshEnabled}
                      onChange={(e) => setOltForm({ ...oltForm, sshEnabled: e.target.checked })}
                    />
                    <span>Enable Strictly Read-Only SSH CLI Collection</span>
                  </label>
                </div>
                {oltForm.sshEnabled && (
                  <>
                    <input
                      type="number"
                      placeholder="SSH Port (22)"
                      value={oltForm.sshPort}
                      onChange={(e) => setOltForm({ ...oltForm, sshPort: Number(e.target.value) })}
                      className="px-3 py-2 rounded-xl border border-slate-200"
                    />
                    <input
                      placeholder="SSH Username"
                      value={oltForm.sshUsername}
                      onChange={(e) => setOltForm({ ...oltForm, sshUsername: e.target.value })}
                      className="px-3 py-2 rounded-xl border border-slate-200"
                    />
                    <input
                      type="password"
                      placeholder={editingOlt ? 'SSH Password (blank to keep)' : 'SSH Password'}
                      value={oltForm.sshPassword}
                      onChange={(e) => setOltForm({ ...oltForm, sshPassword: e.target.value })}
                      className="px-3 py-2 rounded-xl border border-slate-200"
                    />
                    <input
                      type="password"
                      placeholder="Enable Secret (optional)"
                      value={oltForm.sshEnablePassword}
                      onChange={(e) => setOltForm({ ...oltForm, sshEnablePassword: e.target.value })}
                      className="px-3 py-2 rounded-xl border border-slate-200"
                    />
                  </>
                )}
              </div>
              <div className="px-5 py-3 bg-slate-50 border-t flex justify-end space-x-2">
                <button
                  type="button"
                  onClick={() => setShowOltModal(false)}
                  className="px-4 py-2 rounded-xl border border-slate-200 font-semibold text-slate-700"
                >
                  Cancel
                </button>
                <button type="submit" className="px-5 py-2 rounded-xl bg-brand-600 text-white font-semibold">
                  {editingOlt ? 'Save Changes' : 'Create OLT'}
                </button>
              </div>
            </form>
          </div>
        )}

        {/* Delete Confirmation Modal */}
        {deleteConfirmOlt && (
          <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
            <div className="bg-white rounded-xl max-w-sm w-full p-5 space-y-3 shadow-card border border-rose-200 text-xs">
              <h4 className="text-sm font-semibold text-rose-700">Confirm OLT Removal</h4>
              <p className="text-slate-600">
                Delete <strong>{deleteConfirmOlt.name}</strong> ({deleteConfirmOlt.ipAddress}) from NOC monitoring?
              </p>
              <div className="flex justify-end space-x-2 pt-2">
                <button
                  type="button"
                  onClick={() => setDeleteConfirmOlt(null)}
                  className="px-3 py-1.5 rounded-xl border font-semibold text-slate-600"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={confirmDeleteOlt}
                  className="px-4 py-1.5 rounded-xl bg-rose-600 text-white font-semibold"
                >
                  Delete OLT
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </Shell>
  );
};
