import React, { useEffect, useState } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import {
  Building2,
  Users,
  Radio,
  Server,
  Activity,
  DollarSign,
  ArrowUpRight,
  Power,
  Cpu,
  Play,
  Pause,
  Layout,
  Clock,
  Layers,
  Check,
  Copy,
  ArrowRight,
  TrendingUp,
  Signal,
  AlertTriangle,
  Zap,
} from 'lucide-react';
import { Shell } from '../../components/layout/Shell.js';
import { StatCard } from '../../components/ui/StatCard.js';
import { StateWrapper } from '../../components/ui/StateWrapper.js';
import { ServerTraffic } from '../../components/superadmin/ServerTraffic.js';
import { Badge } from '../../components/ui/Badge.js';
import { Button } from '../../components/ui/Button.js';
import { Modal } from '../../components/ui/Modal.js';
import { api } from '../../services/api.js';
import { copyToClipboard } from '../../utils/clipboard.js';
import { AnimatedCounter } from '../../components/ui/AnimatedCounter.js';

export const SuperAdminDashboard: React.FC = () => {
  const [data, setData] = useState<any>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [lastUpdated, setLastUpdated] = useState<Date>(new Date());
  const [selectedTenantSlug, setSelectedTenantSlug] = useState<string>('');
  const [isPaused, setIsPaused] = useState(false);
  const [timeFilter, setTimeFilter] = useState('24h');
  const [isHitsModalOpen, setIsHitsModalOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const navigate = useNavigate();

  const fetchDashboard = async (slugToQuery = selectedTenantSlug, silent = false) => {
    if (!silent) setIsLoading(true);
    setError(null);
    try {
      const res = await api.getSuperAdminDashboard(slugToQuery ? { slug: slugToQuery } : undefined);
      if (res.success) {
        setData(res);
        setLastUpdated(new Date());
      } else {
        if (!silent) setError(res.error || 'Failed to fetch dashboard telemetry');
      }
    } catch (err: any) {
      if (!silent) setError(err.message || 'Error communicating with telemetry server');
    } finally {
      if (!silent) setIsLoading(false);
    }
  };

  useEffect(() => {
    fetchDashboard(selectedTenantSlug, Boolean(data));
  }, [selectedTenantSlug]);

  useEffect(() => {
    if (isPaused) return;
    const interval = setInterval(() => {
      fetchDashboard(selectedTenantSlug, true);
    }, 5000);
    return () => clearInterval(interval);
  }, [isPaused, selectedTenantSlug]);

  const kpis = data?.kpis || {};
  const health = data?.platformHealth || {};
  const sys = data?.systemMetrics || {};

  const totalOnline = kpis.onlineDevices ?? 0;
  const totalDevices = kpis.totalDevices ?? (totalOnline + (kpis.offlineDevices ?? 0));
  const offlineDevices = kpis.offlineDevices ?? Math.max(0, totalDevices - totalOnline);
  const goodOpticalPower = kpis.goodOpticalPower ?? 0;
  const badOpticalPower = kpis.badOpticalPower ?? 0;
  const warningOpticalPower = kpis.warningOpticalPower ?? 0;
  const pppoeCount = kpis.pppoeDevices ?? 0;
  const ipoeCount = kpis.ipoeDevices ?? 0;
  const noReading = Math.max(0, totalDevices - goodOpticalPower - badOpticalPower);
  const share = (n: number) => (totalDevices > 0 ? Math.round((n / totalDevices) * 100) : 0);
  const mixTotal = pppoeCount + ipoeCount;
  const pppoePct = mixTotal > 0 ? pppoeCount / mixTotal : 0;
  const ipoePct = mixTotal > 0 ? ipoeCount / mixTotal : 0;

  const activeHost = window.location.hostname || 'localhost';
  const activeCwmpUrl = `http://${activeHost}:7547/tr069${selectedTenantSlug ? `/${selectedTenantSlug}` : ''}`;

  const handleCopyUrl = async () => {
    await copyToClipboard(activeCwmpUrl);
    setCopied(true);
    setTimeout(() => setCopied(false), 2500);
  };

  return (
    <Shell
      portalType="superadmin"
      title="All operators"
      breadcrumbs={[{ label: 'Overview' }]}
      primaryAction={
        <div className="flex items-center space-x-2">
          {/* Tenant / Operator Quick Filter */}
          <div className="flex items-center space-x-1.5 bg-white border border-slate-300 rounded-lg px-2.5 py-1 shadow-xs">
            <Building2 className="w-3.5 h-3.5 text-brand-600" />
            <select
              value={selectedTenantSlug}
              onChange={(e) => setSelectedTenantSlug(e.target.value)}
              className="text-xs font-semibold bg-transparent text-slate-800 focus:outline-none cursor-pointer"
            >
              <option value="">All Operator Fleets (Global)</option>
              {(data?.allTenants || []).map((t: any) => (
                <option key={t.id || t.slug} value={t.slug}>
                  {t.displayName || t.name} ({t.slug})
                </option>
              ))}
            </select>
          </div>

          <Button
            onClick={() => navigate('/superadmin/tenants')}
            variant="primary"
            size="sm"
            className="bg-brand-600 hover:bg-brand-700 text-white font-semibold"
          >
            <span>New operator</span>
            <ArrowUpRight className="w-4 h-4 ml-1.5" />
          </Button>
        </div>
      }
    >
      <StateWrapper
        isLoading={isLoading && !data}
        hasData={Boolean(data)}
        error={error}
        onRetry={() => fetchDashboard(selectedTenantSlug, false)}
        lastUpdated={lastUpdated}
        onRefresh={() => fetchDashboard(selectedTenantSlug, false)}
      >
        <div className="space-y-6 font-sans text-slate-800 -mt-2">
          {/* Operations Sub-Header */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-2 border-b border-slate-200">
            <div className="flex items-center space-x-3">
              <div className="flex items-center space-x-2">
                <span className="relative flex h-2.5 w-2.5">
                  <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
                  <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-emerald-500"></span>
                </span>
                <span className="text-xs font-semibold text-emerald-600">Working now</span>
                <span className="px-2 py-0.5 rounded-full text-2xs font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
                  AUTO-SYNC (5s)
                </span>
              </div>
              <span className="text-xs text-slate-500 font-mono">
                updated {lastUpdated.toLocaleTimeString('en-GB')}
              </span>
              <span className="hidden md:inline-block text-xs font-mono text-slate-400">|</span>
              <div className="hidden md:flex items-center space-x-2 text-xs text-slate-600 font-medium">
                <Cpu className="w-3.5 h-3.5 text-slate-400" />
                <span>{sys.cpuModel} ({sys.cpuCores} Cores)</span>
              </div>
              {selectedTenantSlug && (
                <Badge variant="info">
                  Scoped: {selectedTenantSlug}
                </Badge>
              )}
            </div>

            <div className="flex items-center space-x-2">
              <button
                onClick={() => setIsPaused(!isPaused)}
                className="px-2.5 py-1 text-xs font-semibold bg-white border border-slate-300 rounded-lg hover:bg-slate-50 text-slate-700 flex items-center space-x-1 transition shadow-xs"
              >
                {isPaused ? <Play className="w-3.5 h-3.5 text-emerald-600" /> : <Pause className="w-3.5 h-3.5 text-slate-500" />}
                <span>{isPaused ? 'Resume' : 'Pause'}</span>
              </button>

              <button
                onClick={() => setIsHitsModalOpen(true)}
                className="px-2.5 py-1 text-xs font-semibold bg-white border border-slate-300 rounded-lg hover:bg-slate-50 text-slate-700 flex items-center space-x-1 transition shadow-xs"
              >
                <Layout className="w-3.5 h-3.5 text-brand-600" />
                <span>TR-069 Specs</span>
              </button>
            </div>
          </div>

          {/* SECTION 1: SAAS EXECUTIVE HIGHLIGHTS (MRR, TENANTS, SUBSCRIBERS, FLEET RATIO) */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
            <StatCard
              title="Operators"
              value={<AnimatedCounter value={kpis.totalTenants || 0} />}
              subtitle={`${kpis.activeTenants || 0} active`}
              icon={Building2}
              variant="sky"
              onClick={() => navigate('/superadmin/tenants')}
            />
            <StatCard
              title="Active customers"
              value={<AnimatedCounter value={kpis.totalCustomers || 0} />}
              subtitle="All operators together"
              icon={Users}
              variant="purple"
            />
            <StatCard
              title="Routers"
              value={<AnimatedCounter value={kpis.totalDevices || 0} />}
              subtitle={`${kpis.onlineRatio ?? 0}% online`}
              icon={Radio}
              variant="emerald"
            />
            <StatCard
              title="Monthly income from ISPs"
              value={<AnimatedCounter value={kpis.mrr || 0} formatter={(v) => '₹' + v.toLocaleString()} />}
              subtitle={`₹${(kpis.arr || 0).toLocaleString()} a year`}
              icon={DollarSign}
              variant="amber"
              onClick={() => navigate('/superadmin/plans')}
            />
          </div>

          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
            <StatCard title="Companies" value={(kpis.totalCompanies || 0).toLocaleString()} subtitle="With their own operators" icon={Building2} variant="sky" onClick={() => navigate('/superadmin/companies')} />
            <StatCard title="Issues" value={(kpis.issues || 0).toLocaleString()} subtitle="Complaints, alarms and weak signal" icon={AlertTriangle} variant="rose" />
            <StatCard title="Open complaints" value={(kpis.complaints || 0).toLocaleString()} subtitle="Waiting for an answer" icon={Users} variant="amber" />
            <StatCard title="Open alarms" value={(kpis.alarms || 0).toLocaleString()} subtitle="OLT or area down" icon={Signal} variant="purple" />
          </div>

          {/* SECTION 2: CPE CONNECTIONS & OPTICAL POWER HEALTH (GOOD VS BAD POWER, REPORTED, OFFLINE) */}
          <div className="bg-white p-5 border border-slate-200 rounded-xl shadow-xs space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-100 pb-3">
              <div className="flex items-center space-x-2">
                <Signal className="w-4 h-4 text-emerald-600" />
                <h3 className="text-sm font-semibold text-slate-900">
                  Routers and fibre signal {selectedTenantSlug ? `(${selectedTenantSlug})` : '(All Networks)'}
                </h3>
              </div>
              <div className="flex items-center space-x-2 text-xs font-semibold text-slate-500">
                <span className="text-emerald-700">Good: -27 dBm or better</span>
                <span>·</span>
                <span className="text-rose-600">Weak: below -27 dBm</span>
              </div>
            </div>

            {/* 5 Prominent Enterprise Light KPI Cards */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3.5">
              <StatCard
                title="All routers"
                value={totalDevices.toLocaleString()}
                subtitle="On this platform"
                icon={Radio}
                variant="sky"
              />
              <StatCard
                title="Online"
                value={totalOnline.toLocaleString()}
                percentage={totalDevices > 0 ? `${Math.round((totalOnline / totalDevices) * 100)}%` : '0%'}
                subtitle="Of all routers"
                icon={Zap}
                variant="emerald"
              />
              <StatCard
                title="Offline"
                value={offlineDevices.toLocaleString()}
                subtitle="Not reporting"
                icon={Power}
                variant="rose"
              />
              <StatCard
                title="Good signal"
                value={goodOpticalPower.toLocaleString()}
                subtitle="See the list"
                icon={Signal}
                variant="teal"
                onClick={() => navigate('/operator/devices?opticalStatus=good')}
              />
              <StatCard
                title="Weak signal"
                value={badOpticalPower.toLocaleString()}
                subtitle="Fibre needs a check"
                icon={AlertTriangle}
                variant="amber"
                onClick={() => navigate('/operator/devices?opticalStatus=critical')}
              />
            </div>

            {/* Optical Signal Distribution Bar */}
            <div className="space-y-1.5 pt-1">
              <div className="flex justify-between text-xs font-semibold text-slate-700">
                <span className="flex items-center space-x-1.5">
                  <span className="w-2.5 h-2.5 rounded-full bg-emerald-500" />
                  <span>Good signal {share(goodOpticalPower)}%</span>
                </span>
                <span className="flex items-center space-x-1.5">
                  <span className="w-2.5 h-2.5 rounded-full bg-amber-500" />
                  <span>Weak signal {share(badOpticalPower)}%</span>
                </span>
                <span className="flex items-center space-x-1.5">
                  <span className="w-2.5 h-2.5 rounded-full bg-slate-400" />
                  <span>No reading {share(noReading)}%</span>
                </span>
              </div>
              <div className="w-full h-2 bg-slate-100 rounded-full overflow-hidden flex">
                <div
                  style={{ width: `${totalDevices > 0 ? (goodOpticalPower / totalDevices) * 100 : 0}%` }}
                  className="bg-emerald-500 h-full transition-all"
                  title="Good Optical Signal"
                />
                <div
                  style={{ width: `${totalDevices > 0 ? (badOpticalPower / totalDevices) * 100 : 0}%` }}
                  className="bg-amber-500 h-full transition-all"
                  title="Bad Optical Signal"
                />
                <div
                  style={{ width: `${totalDevices > 0 ? (noReading / totalDevices) * 100 : 0}%` }}
                  className="bg-slate-400 h-full transition-all"
                  title="No reading"
                />
              </div>
            </div>
          </div>

          {/* SECTION 3: OPERATOR NOC COMMAND CARDS (LIGHT SAAS CARDS) */}
          <div>
            <div className="flex items-center justify-between mb-2.5">
              <h3 className="text-sm font-semibold text-slate-900 flex items-center space-x-2">
                <Activity className="w-4 h-4 text-brand-600" />
                <span>Connections {selectedTenantSlug ? `(${selectedTenantSlug})` : '(Global Fleet)'}</span>
              </h3>
              <span className="text-xs font-medium text-slate-500"></span>
            </div>

            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
              <StatCard
                title="Online now"
                value={totalOnline.toLocaleString()}
                subtitle={kpis.onlineRatio != null ? `${kpis.onlineRatio}% of all` : ''}
                icon={Users}
                variant="sky"
              />
              <StatCard
                title="PPPoE"
                value={pppoeCount.toLocaleString()}
                subtitle={`${Math.round(pppoePct * 100)}% of connections`}
                icon={Radio}
                variant="teal"
              />
              <StatCard
                title="IPoE or static"
                value={ipoeCount.toLocaleString()}
                subtitle={`${Math.round(ipoePct * 100)}% of connections`}
                icon={Server}
                variant="emerald"
              />
              <StatCard
                title="ACS sessions"
                value={(health.acs?.activeSessions ?? 0).toLocaleString()}
                subtitle="Open now"
                icon={Activity}
                variant="amber"
              />
            </div>
          </div>

          {/* SECTION 3: SERVER RESOURCE GAUGES (CLEAN LIGHT CARDS) */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
            {/* Sub-card 1: CPU USAGE */}
            <div className="bg-white border border-slate-200 rounded-xl p-4 flex items-center space-x-3.5 shadow-card">
              <div className="relative w-12 h-12 shrink-0">
                <svg className="w-12 h-12 transform -rotate-90" viewBox="0 0 36 36">
                  <path
                    className="text-slate-200"
                    strokeWidth="3.5"
                    stroke="currentColor"
                    fill="none"
                    d="M18 2.0845 a 15.9155 15.9155 0 0 1 0 31.831 a 15.9155 15.9155 0 0 1 0 -31.831"
                  />
                  <path
                    className="text-brand-600"
                    strokeDasharray={`${sys.cpuPercent}, 100`}
                    strokeWidth="3.5"
                    strokeLinecap="round"
                    stroke="currentColor"
                    fill="none"
                    d="M18 2.0845 a 15.9155 15.9155 0 0 1 0 31.831 a 15.9155 15.9155 0 0 1 0 -31.831"
                  />
                </svg>
                <span className="absolute inset-0 flex items-center justify-center text-2xs font-semibold text-slate-900 tabular-nums">{sys.cpuPercent}%</span>
              </div>
              <div className="text-xs leading-tight">
                <p className="font-semibold text-xs text-slate-500">Processor</p>
                <p className="text-slate-900 font-semibold mt-0.5">{sys.cpuCores} cores</p>
                <p className="text-2xs text-slate-500 font-mono mt-0.5">load {sys.loadAvg}</p>
              </div>
            </div>

            {/* Sub-card 2: MEMORY */}
            <div className="bg-white border border-slate-200 rounded-xl p-4 flex items-center space-x-3.5 shadow-card">
              <div className="relative w-12 h-12 shrink-0">
                <svg className="w-12 h-12 transform -rotate-90" viewBox="0 0 36 36">
                  <path
                    className="text-slate-200"
                    strokeWidth="3.5"
                    stroke="currentColor"
                    fill="none"
                    d="M18 2.0845 a 15.9155 15.9155 0 0 1 0 31.831 a 15.9155 15.9155 0 0 1 0 -31.831"
                  />
                  <path
                    className="text-brand-700"
                    strokeDasharray={`${sys.memoryPercent}, 100`}
                    strokeWidth="3.5"
                    strokeLinecap="round"
                    stroke="currentColor"
                    fill="none"
                    d="M18 2.0845 a 15.9155 15.9155 0 0 1 0 31.831 a 15.9155 15.9155 0 0 1 0 -31.831"
                  />
                </svg>
                <span className="absolute inset-0 flex items-center justify-center text-2xs font-semibold text-slate-900 tabular-nums">{sys.memoryPercent}%</span>
              </div>
              <div className="text-xs leading-tight">
                <p className="font-semibold text-xs text-slate-500">Memory</p>
                <p className="text-slate-900 font-semibold mt-0.5 font-mono">{sys.memoryUsedGb} GB</p>
                <p className="text-2xs text-slate-500 font-mono mt-0.5">of {sys.memoryTotalGb} GB ({sys.memoryFreeGb} GB free)</p>
              </div>
            </div>

            {/* Sub-card 3: DISK */}
            <div className="bg-white border border-slate-200 rounded-xl p-4 flex items-center space-x-3.5 shadow-card">
              <div className="relative w-12 h-12 shrink-0">
                <svg className="w-12 h-12 transform -rotate-90" viewBox="0 0 36 36">
                  <path
                    className="text-slate-200"
                    strokeWidth="3.5"
                    stroke="currentColor"
                    fill="none"
                    d="M18 2.0845 a 15.9155 15.9155 0 0 1 0 31.831 a 15.9155 15.9155 0 0 1 0 -31.831"
                  />
                  <path
                    className="text-emerald-600"
                    strokeDasharray={`${sys.diskPercent ?? 0}, 100`}
                    strokeWidth="3.5"
                    strokeLinecap="round"
                    stroke="currentColor"
                    fill="none"
                    d="M18 2.0845 a 15.9155 15.9155 0 0 1 0 31.831 a 15.9155 15.9155 0 0 1 0 -31.831"
                  />
                </svg>
                <span className="absolute inset-0 flex items-center justify-center text-2xs font-semibold text-slate-900 tabular-nums">{sys.diskPercent != null ? `${sys.diskPercent}%` : '—'}</span>
              </div>
              <div className="text-xs leading-tight">
                <p className="font-semibold text-xs text-slate-500">Disk</p>
                <p className="text-slate-900 font-semibold mt-0.5 font-mono">{sys.diskUsedGb != null ? `${sys.diskUsedGb} GB` : 'Not reported'}</p>
                <p className="text-2xs text-slate-500 font-mono mt-0.5">of {sys.diskTotalGb} GB ({sys.diskFreeGb} GB free)</p>
              </div>
            </div>

            {/* Sub-card 4: LAST REBOOT / UPTIME */}
            <div className="bg-white border border-slate-200 rounded-xl p-4 flex items-center justify-between shadow-card">
              <div className="text-xs leading-tight space-y-1">
                <p className="font-semibold text-xs text-slate-500">Server running for</p>
                <p className="text-slate-900 font-semibold text-sm">{sys.uptimeFormatted}</p>
                <p className="text-2xs text-slate-500">{sys.bootDate}</p>
              </div>
              <div className="w-10 h-10 rounded-full bg-amber-50 border border-amber-300 flex items-center justify-center text-amber-500 shrink-0">
                <Clock className="w-5 h-5" />
              </div>
            </div>
          </div>

          {/* SECTION 4: INTERFACE BANDWIDTH & SESSION MIX */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            <ServerTraffic network={sys.network} />

            {/* RIGHT 35%: SESSION MIX DONUT */}
            <div className="lg:col-span-4 bg-white border border-slate-200 rounded-xl p-5 shadow-xs space-y-4 flex flex-col justify-between">
              <div className="flex items-center space-x-2">
                <Layers className="w-4 h-4 text-emerald-600" />
                <h3 className="text-sm font-semibold text-slate-900">PPPoE and IPoE</h3>
              </div>

              <div className="relative flex items-center justify-center py-4">
                <svg className="w-44 h-44 transform -rotate-90" viewBox="0 0 100 100">
                  <circle
                    cx="50"
                    cy="50"
                    r="38"
                    stroke="#DDE3EC"
                    strokeWidth="14"
                    fill="none"
                  />
                  <circle
                    cx="50"
                    cy="50"
                    r="38"
                    stroke="#1877F2"
                    strokeWidth="14"
                    strokeDasharray={`${Math.round(pppoePct * 239)} 240`}
                    fill="none"
                    strokeLinecap="butt"
                  />
                  <circle
                    cx="50"
                    cy="50"
                    r="38"
                    stroke="#10B981"
                    strokeWidth="14"
                    strokeDasharray={`${Math.round(ipoePct * 239)} 240`}
                    strokeDashoffset={`-${Math.round(pppoePct * 239)}`}
                    fill="none"
                    strokeLinecap="butt"
                  />
                </svg>

                <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none text-center">
                  <span className="text-xl font-semibold text-slate-900">{mixTotal.toLocaleString()}</span>
                  <span className="text-2xs font-semibold text-slate-400">connections</span>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2 text-center pt-3 border-t border-slate-100">
                <div className="p-2 rounded-xl bg-brand-50/60">
                  <span className="block text-base font-semibold text-brand-600">{pppoeCount.toLocaleString()}</span>
                  <span className="text-2xs font-semibold text-slate-600 ">PPPoE ({Math.round(pppoePct * 100)}%)</span>
                </div>
                <div className="p-2 rounded-xl bg-emerald-50/60">
                  <span className="block text-base font-semibold text-emerald-700">{ipoeCount.toLocaleString()}</span>
                  <span className="text-2xs font-semibold text-slate-600 ">IPoE ({Math.round(ipoePct * 100)}%)</span>
                </div>
                <div className="p-2 rounded-xl bg-slate-50">
                  <span className="block text-base font-semibold text-slate-800">{totalOnline.toLocaleString()}</span>
                  <span className="text-2xs font-semibold text-slate-500 ">Online</span>
                </div>
              </div>
            </div>
          </div>

          {/* SECTION 5: PLATFORM MICROSERVICES & ACTIVE TENANT PORTALS */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Microservice Health Matrix */}
            <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4 shadow-xs">
              <div className="flex items-center justify-between border-b border-slate-200 pb-3">
                <div className="flex items-center space-x-2">
                  <Activity className="w-4 h-4 text-emerald-700" />
                  <h3 className="text-sm font-semibold text-slate-900">Platform health</h3>
                </div>
                <Badge variant={health.database?.status === 'healthy' ? 'success' : 'danger'} dot>{health.database?.status === 'healthy' ? 'Running' : 'Needs attention'}</Badge>
              </div>

              <div className="grid grid-cols-2 gap-3 text-xs">
                {[
                  { name: 'Database', value: health.database?.latencyMs != null ? `${health.database.latencyMs} ms reply` : 'No reply', ok: health.database?.status === 'healthy' },
                  { name: 'ACS sessions', value: `${health.acs?.activeSessions ?? 0} open`, ok: Boolean(health.acs) },
                  { name: 'Router commands', value: `${health.acs?.queueDepth ?? 0} waiting`, ok: Boolean(health.acs) },
                  { name: 'API server', value: `Up ${Math.floor((health.api?.uptimeSeconds || 0) / 3600)} h`, ok: Boolean(health.api) },
                ].map((row) => (
                  <div key={row.name} className="p-3 bg-slate-50 border border-slate-200 rounded-lg space-y-1">
                    <span className="text-slate-500">{row.name}</span>
                    <p className="font-semibold text-slate-900 flex items-center justify-between tabular-nums">
                      <span>{row.value}</span>
                      <Badge variant={row.ok ? 'success' : 'danger'}>{row.ok ? 'OK' : 'Check'}</Badge>
                    </p>
                  </div>
                ))}
              </div>
            </div>

            {/* Active Tenant Portals Directory */}
            <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4 shadow-xs">
              <div className="flex items-center justify-between border-b border-slate-200 pb-3">
                <div className="flex items-center space-x-2">
                  <Building2 className="w-4 h-4 text-brand-600" />
                  <h3 className="text-sm font-semibold text-slate-900">Operators</h3>
                </div>
                <button
                  onClick={() => navigate('/superadmin/tenants')}
                  className="text-xs text-brand-600 hover:text-brand-700 font-semibold flex items-center space-x-1"
                >
                  <span>All operators</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>

              <div className="space-y-2.5 max-h-56 overflow-y-auto pr-1">
                {(data?.allTenants || []).map((t: any) => (
                  <div
                    key={t.id}
                    onClick={() => setSelectedTenantSlug(selectedTenantSlug === t.slug ? '' : t.slug)}
                    className={`p-3 border rounded-lg flex items-center justify-between cursor-pointer transition ${
                      selectedTenantSlug === t.slug
                        ? 'bg-brand-50/80 border-brand-300'
                        : 'bg-slate-50 hover:bg-slate-100 border-slate-200'
                    }`}
                  >
                    <div>
                      <p className="text-xs font-semibold text-slate-800">{t.displayName || t.name}</p>
                      <p className="text-xs text-slate-500 font-mono">{t.slug}</p>
                    </div>
                    <div className="flex items-center space-x-2">
                      <Badge variant={!t.status || t.status === 'active' ? 'success' : t.status === 'trial' ? 'info' : 'danger'}>{t.status === 'trial' ? 'Trial' : !t.status || t.status === 'active' ? 'Active' : 'Suspended'}</Badge>
                      <span className="text-xs text-brand-600 font-semibold">
                        {selectedTenantSlug === t.slug ? 'Showing' : 'Show only this'}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* SECTION 6: LIVE ACTIVE REPORTING & OFFLINE FLEET */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Active Reporting Devices */}
            <div className="bg-white border border-slate-300 rounded-xl p-5 shadow-xs space-y-3.5">
              <div className="flex items-center justify-between border-b border-slate-200 pb-2.5">
                <div className="flex items-center space-x-2">
                  <Radio className="w-4 h-4 text-emerald-700 animate-pulse" />
                  <h3 className="text-sm font-semibold text-slate-900">
                    Online routers ({totalOnline})
                  </h3>
                </div>
              </div>

              {data?.reportingDevices && data.reportingDevices.length > 0 ? (
                <div className="divide-y divide-slate-100">
                  {data.reportingDevices.map((d: any) => (
                    <div key={d._id} className="py-2.5 flex items-center justify-between hover:bg-slate-50 px-1 rounded-lg transition">
                      <div>
                        <div className="flex items-center space-x-2">
                          <span className="font-mono font-semibold text-xs text-slate-900">{d.serialNumber}</span>
                          <Badge variant="success" dot>Online</Badge>
                        </div>
                        <p className="text-xs text-slate-500">
                          Operator: <span className="font-semibold text-brand-600">{(typeof d?.tenantId === 'object' ? d?.tenantId?.displayName : d?.tenantSlug) || 'No operator'}</span> · {d?.manufacturer} {d?.modelName || ''}
                        </p>
                      </div>
                      <div className="text-right">
                        <span className="text-xs font-mono font-semibold text-emerald-700">
                          {d?.currentRxPowerDbm != null ? `${d.currentRxPowerDbm} dBm` : 'Online'}
                        </span>
                        <p className="text-2xs text-slate-400 font-mono">
                          {d?.lastInform ? new Date(d.lastInform).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : 'Live'}
                        </p>
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="py-8 text-center text-xs text-slate-400 ">
                  No router is online now.
                </div>
              )}
            </div>

            {/* Offline Fleets */}
            <div className="bg-white border border-slate-300 rounded-xl p-5 shadow-xs space-y-3.5">
              <div className="flex items-center justify-between border-b border-slate-200 pb-2.5">
                <div className="flex items-center space-x-2">
                  <Power className="w-4 h-4 text-rose-700" />
                  <h3 className="text-sm font-semibold text-slate-900">
                    Offline routers ({kpis.offlineDevices || 0})
                  </h3>
                </div>
                <Badge variant="danger" dot>Offline</Badge>
              </div>

              {data?.failedReportingDevices && data.failedReportingDevices.length > 0 ? (
                <div className="divide-y divide-slate-100">
                  {data.failedReportingDevices.map((d: any) => (
                    <div key={d?._id || Math.random()} className="py-2.5 flex items-center justify-between hover:bg-slate-50 px-1 rounded-lg transition">
                      <div>
                        <div className="flex items-center space-x-2">
                          <span className="font-mono font-semibold text-xs text-slate-900">{d?.serialNumber}</span>
                          <Badge variant="danger" dot>Offline</Badge>
                        </div>
                        <p className="text-xs text-slate-500">
                          Operator: <span className="font-semibold text-brand-600">{(typeof d?.tenantId === 'object' ? d?.tenantId?.displayName : d?.tenantSlug) || 'No operator'}</span> · {d?.manufacturer} {d?.modelName || ''}
                        </p>
                      </div>
                      <div className="text-right">
                        <span className="text-xs text-slate-400 font-mono">
                          {d.lastInform ? `Last seen: ${new Date(d.lastInform).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}` : 'Never reported'}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="py-8 text-center text-xs text-slate-400 ">
                  No router is offline.
                </div>
              )}
            </div>
          </div>
        </div>
      </StateWrapper>

      {/* Live Router Hits & CWMP Specs Modal */}
      <Modal
        isOpen={isHitsModalOpen}
        onClose={() => setIsHitsModalOpen(false)}
        title="ACS server address"
        subtitle="Put this address in the routers."
        maxWidth="lg"
      >
        <div className="space-y-4 text-xs font-sans">
          <div className="p-3 bg-brand-50 border border-brand-200 rounded-xl space-y-1">
            <span className="text-2xs font-semibold text-brand-700">ACS address</span>
            <div className="flex items-center justify-between">
              <span className="font-mono font-semibold text-brand-900 select-all">{activeCwmpUrl}</span>
              <Button size="sm" variant="secondary" onClick={handleCopyUrl} className="h-7 text-xs">
                {copied ? <Check className="w-3.5 h-3.5 text-emerald-600 mr-1" /> : <Copy className="w-3.5 h-3.5 mr-1" />}
                <span>{copied ? 'Copied' : 'Copy'}</span>
              </Button>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="p-3 border border-slate-200 rounded-xl bg-slate-50">
              <span className="text-2xs text-slate-500 font-semibold block">ACS sessions open</span>
              <span className="text-base font-semibold text-slate-900 tabular-nums">{health.acs?.activeSessions ?? 0}</span>
            </div>
            <div className="p-3 border border-slate-200 rounded-xl bg-slate-50">
              <span className="text-2xs text-slate-500 font-semibold block">Port</span>
              <span className="text-base font-semibold text-emerald-600 tabular-nums">7547</span>
            </div>
          </div>

          <div className="flex justify-end pt-2 border-t border-slate-100">
            <Button variant="outline" onClick={() => setIsHitsModalOpen(false)}>
              Close
            </Button>
          </div>
        </div>
      </Modal>
    </Shell>
  );
};
