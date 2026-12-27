import React, { useState, useEffect } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  Radio,
  Search,
  Filter,
  RefreshCw,
  Eye,
  Signal,
  Shield,
  Power,
  UserPlus,
  Wifi,
  Globe,
  Zap,
  Cpu,
  Calendar,
  CheckCircle2,
  AlertCircle,
  Clock,
  Server,
  UserCheck,
  Edit3,
  Sliders,
  Activity,
  Layers,
  Monitor,
  History,
  Lock,
  ArrowRight,
  Info,
  AlertTriangle,
  Trash2,
  Sparkles,
  RotateCcw,
} from 'lucide-react';
import { Shell } from '../../components/layout/Shell.js';
import { StateWrapper } from '../../components/ui/StateWrapper.js';
import { DataTable, Column } from '../../components/ui/DataTable.js';
import { Badge } from '../../components/ui/Badge.js';
import { Button, Input } from '../../components/ui/Button.js';
import { Modal } from '../../components/ui/Modal.js';
import { StatCard } from '../../components/ui/StatCard.js';
import { toast } from '../../components/ui/Feedback.js';
import { api } from '../../services/api.js';
import { vlanFields, vlanInput, vlanLabel } from '../../utils/vlan.js';
import { AnimatedCounter } from '../../components/ui/AnimatedCounter.js';
import { formatDbm } from '../../utils/format.js';

export const ONTList: React.FC = () => {
  const [searchParams] = useSearchParams();
  const initialFilter = searchParams.get('opticalStatus') === 'critical'
    ? 'low_signal'
    : searchParams.get('opticalStatus') === 'good'
    ? 'good_signal'
    : 'all';
  const [devices, setDevices] = useState<any[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState(initialFilter);
  const [now, setNow] = useState(Date.now());
  const [cwmpStats, setCwmpStats] = useState<any | null>(null);
  const [copiedCwmpUrl, setCopiedCwmpUrl] = useState<string | null>(null);

  useEffect(() => {
    const opt = searchParams.get('opticalStatus');
    if (opt === 'critical') {
      setStatusFilter('low_signal');
    } else if (opt === 'good' || opt === 'normal') {
      setStatusFilter('good_signal');
    }
  }, [searchParams]);

  // 30-second smooth ticker to calculate elapsed times without UI re-render lag
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 30000);
    return () => clearInterval(timer);
  }, []);

  // Modals
  const [inspectDevice, setInspectDevice] = useState<any | null>(null);
  const [inspectData, setInspectData] = useState<any | null>(null);
  const [inspectLoading, setInspectLoading] = useState(false);
  const [isRefreshing, setIsRefreshing] = useState(false);

  // Edit Configuration Modal State
  const [isConfigOpen, setIsConfigOpen] = useState(false);
  const [configSubmitting, setConfigSubmitting] = useState(false);
  const [configError, setConfigError] = useState<string | null>(null);
  const [configSuccess, setConfigSuccess] = useState<string | null>(null);
  const [configForm, setConfigForm] = useState({
    wifi24Ssid: '',
    wifi24Password: '',
    wifi24Channel: 6,
    wifi24Enabled: true,
    wifi5gSsid: '',
    wifi5gPassword: '',
    wifi5gChannel: 44,
    wifi5gEnabled: true,
    pppoeUsername: '',
    pppoePassword: '',
    vlanId: '',
  });

  // Assign Subscriber Modal State
  const [assigningDevice, setAssigningDevice] = useState<any | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [formSuccess, setFormSuccess] = useState<string | null>(null);

  // Bulk Delete State
  const [selectedDeviceIds, setSelectedDeviceIds] = useState<string[]>([]);
  const [isBulkDeleteOpen, setIsBulkDeleteOpen] = useState(false);
  const [isBulkDeleting, setIsBulkDeleting] = useState(false);
  const [summonSuccessToast, setSummonSuccessToast] = useState<string | null>(null);

  // Delete Device Confirmation Modal
  const [deviceToDelete, setDeviceToDelete] = useState<any | null>(null);
  const [deleteSubmitting, setDeleteSubmitting] = useState(false);

  // Reboot ONT Confirmation Modal State
  const [deviceToReboot, setDeviceToReboot] = useState<any | null>(null);
  const [rebootingDeviceId, setRebootingDeviceId] = useState<string | null>(null);
  const [rebootSubmitting, setRebootSubmitting] = useState(false);
  const [rebootSuccessToast, setRebootSuccessToast] = useState<string | null>(null);

  const navigate = useNavigate();

  const handleSelectAll = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.checked) {
      setSelectedDeviceIds(devices.map((d) => d._id));
    } else {
      setSelectedDeviceIds([]);
    }
  };

  const handleToggleSelect = (id: string) => {
    setSelectedDeviceIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const handleBulkDelete = async () => {
    if (selectedDeviceIds.length === 0) return;
    setIsBulkDeleting(true);
    try {
      await Promise.all(selectedDeviceIds.map((id) => api.deleteDevice(id)));
      setSelectedDeviceIds([]);
      setIsBulkDeleteOpen(false);
      fetchDevices(true);
    } catch (_) {}
    setIsBulkDeleting(false);
  };

  const [isSummoningAll, setIsSummoningAll] = useState(false);

  const handleSummonAll = async () => {
    setIsSummoningAll(true);
    const start = performance.now();
    try {
      const res = await api.summonAllDevices();
      const elapsedMs = Math.round(performance.now() - start);
      const elapsedSec = (elapsedMs / 1000).toFixed(2);
      if (res.success) {
        setSummonSuccessToast(`Fleet Summon Dispatched! Polling ${res.dispatchedCount || devices.length} ONTs across network in ${elapsedSec}s`);
        setTimeout(() => {
          fetchDevices(true);
        }, 1500);
        setTimeout(() => setSummonSuccessToast(null), 6000);
      }
    } catch (err: any) {
      setSummonSuccessToast(`Fleet Summon Error: ${err.message}`);
    } finally {
      setIsSummoningAll(false);
    }
  };

  const [isSyncingFleet, setIsSyncingFleet] = useState(false);
  const [summoningDeviceId, setSummoningDeviceId] = useState<string | null>(null);

  const handleSyncFleet = async () => {
    setIsSyncingFleet(true);
    try {
      const res = await api.syncFleetDiscovery();
      if (res.success) {
        setSummonSuccessToast(res.message || 'Fleet Discovery Reconciliation Completed!');
        fetchDevices(true);
        setTimeout(() => setSummonSuccessToast(null), 5000);
      }
    } catch (err: any) {
      setSummonSuccessToast(`Sync Error: ${err.message}`);
    } finally {
      setIsSyncingFleet(false);
    }
  };

  const handleRowSummon = async (d: any) => {
    setSummoningDeviceId(d._id);
    const start = performance.now();
    try {
      const res = await api.summonDevice(d._id);
      const elapsedMs = Math.round(performance.now() - start);
      const elapsedSec = (elapsedMs / 1000).toFixed(2);
      if (res.success) {
        setSummonSuccessToast(`✅ Summoned & Polled ${d.serialNumber} in ${elapsedSec}s (${elapsedMs} ms)`);
        fetchDevices(true);
        setTimeout(() => setSummonSuccessToast(null), 4000);
      } else {
        setSummonSuccessToast(`❌ Summon failed: ${res.error || res.message || 'Device unresponsive'}`);
      }
    } catch (err: any) {
      setSummonSuccessToast(`❌ Summon Error: ${err.message}`);
    } finally {
      setSummoningDeviceId(null);
    }
  };

  const handleOpenDeleteModal = (d: any) => {
    setDeviceToDelete(d);
  };

  const handleConfirmDelete = async () => {
    if (!deviceToDelete) return;
    setDeleteSubmitting(true);
    try {
      await api.deleteDevice(deviceToDelete._id);
      setSelectedDeviceIds((prev) => prev.filter((id) => id !== deviceToDelete._id));
      setDeviceToDelete(null);
      fetchDevices(true);
    } catch (_) {}
    setDeleteSubmitting(false);
  };

  const handleOpenRebootModal = (d: any) => {
    setDeviceToReboot(d);
  };

  const handleConfirmReboot = async () => {
    if (!deviceToReboot) return;
    setRebootSubmitting(true);
    setRebootingDeviceId(deviceToReboot._id);
    try {
      await api.rebootDevice(deviceToReboot._id);
      setRebootSuccessToast(`Reboot RPC queued for ONT ${deviceToReboot.serialNumber}. Device will restart shortly.`);
      setTimeout(() => setRebootSuccessToast(null), 6000);
      setDeviceToReboot(null);
    } catch (err: any) {
      toast.error(`Failed to reboot ONT: ${err.message || 'CPE communication failure'}`);
    } finally {
      setRebootSubmitting(false);
      setRebootingDeviceId(null);
    }
  };

  const handleOpenInspect = async (d: any) => {
    setInspectDevice(d);
    setInspectData(null);
    setInspectLoading(true);
    try {
      const res = await api.get(`/operator/devices/${d._id}/inspect`);
      if (res.success) setInspectData(res.inspect);
    } catch (_) {}
    setInspectLoading(false);
  };

  const handleRefreshTelemetry = async () => {
    if (!inspectDevice) return;
    setIsRefreshing(true);
    try {
      await api.post(`/operator/devices/${inspectDevice._id}/refresh-telemetry`);
      const res = await api.get(`/operator/devices/${inspectDevice._id}/inspect`);
      if (res.success) setInspectData(res.inspect);
    } catch (_) {}
    setIsRefreshing(false);
  };

  const handleOpenEditConfig = () => {
    if (!inspectData) return;
    setConfigError(null);
    setConfigSuccess(null);
    setConfigForm({
      wifi24Ssid: inspectData.wifi?.band24?.ssid || '',
      wifi24Password: '',
      wifi24Channel: inspectData.wifi?.band24?.channel || 6,
      wifi24Enabled: inspectData.wifi?.band24?.enabled ?? true,
      wifi5gSsid: inspectData.wifi?.band5g?.ssid || '',
      wifi5gPassword: '',
      wifi5gChannel: inspectData.wifi?.band5g?.channel || 44,
      wifi5gEnabled: inspectData.wifi?.band5g?.enabled ?? true,
      pppoeUsername: inspectData.wan?.pppoeUsername || '',
      pppoePassword: '',
      vlanId: vlanInput(inspectData.wan),
    });
    setIsConfigOpen(true);
  };

  const handleSaveConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!inspectDevice) return;
    setConfigSubmitting(true);
    setConfigError(null);
    setConfigSuccess(null);

    try {
      const payload: any = {
        wifi24: {
          ssid: configForm.wifi24Ssid,
          channel: Number(configForm.wifi24Channel),
          enabled: Boolean(configForm.wifi24Enabled),
        },
        wifi5g: {
          ssid: configForm.wifi5gSsid,
          channel: Number(configForm.wifi5gChannel),
          enabled: Boolean(configForm.wifi5gEnabled),
        },
        wan: {
          pppoeUsername: configForm.pppoeUsername,
          ...vlanFields(configForm.vlanId),
        },
      };

      if (configForm.wifi24Password) payload.wifi24.password = configForm.wifi24Password;
      if (configForm.wifi5gPassword) payload.wifi5g.password = configForm.wifi5gPassword;
      if (configForm.pppoePassword) payload.wan.pppoePassword = configForm.pppoePassword;

      const res = await api.put(`/operator/devices/${inspectDevice._id}/configuration`, payload);

      if (res.success) {
        setConfigSuccess('Parameters updated and verified on device.');
        setTimeout(async () => {
          setIsConfigOpen(false);
          const inspectRes = await api.get(`/operator/devices/${inspectDevice._id}/inspect`);
          if (inspectRes.success) setInspectData(inspectRes.inspect);
          fetchDevices(true);
        }, 1200);
      } else {
        setConfigError(res.error || 'Failed to apply configuration change.');
      }
    } catch (err: any) {
      setConfigError(err.message || 'Network error saving configuration.');
    } finally {
      setConfigSubmitting(false);
    }
  };

  // Assign Subscriber Form State
  const [catalogPlans, setCatalogPlans] = useState<any[]>([]);
  const [subscriberForm, setSubscriberForm] = useState({
    fullName: '',
    phone: '',
    email: '',
    door: '',
    street: '',
    area: '',
    city: '',
    pincode: '',
    planId: '',
    planName: 'Fiber Express 100 Mbps Unlimited',
    downloadSpeedMbps: 100,
    uploadSpeedMbps: 100,
    monthlyFee: 699,
    startDate: new Date().toISOString().split('T')[0],
    endDate: new Date(Date.now() + 30 * 86400000).toISOString().split('T')[0],
    pppoeUsername: '',
    pppoePassword: '',
    vlanId: '',
  });

  const fetchDevices = async (silent = false) => {
    if (!silent) setIsLoading(true);
    setError(null);
    const res = await api.getDevices({ search, status: statusFilter });
    if (!silent) setIsLoading(false);
    if (res.success) {
      setDevices(res.devices || []);
    } else {
      if (!silent) setError(res.error || 'Failed to fetch ONT fleet');
    }
  };

  useEffect(() => {
    fetchDevices(devices.length > 0);
    api.getCwmpStatus().then((res) => {
      if (res?.success) setCwmpStats(res);
    }).catch(() => {});
    api.getPlanCatalog({ status: 'active' }).then((res: any) => {
      if (res?.success && Array.isArray(res.plans)) {
        setCatalogPlans(res.plans);
      }
    }).catch(() => {});
  }, [statusFilter]);

  const handleOpenAssignModal = (d: any) => {
    setAssigningDevice(d);
    setFormError(null);
    setFormSuccess(null);
    const internetWan = (d.wanProfiles || []).find((p: any) =>
      !p.isProtected && p.serviceType !== 'TR069' && (p.bearerService === 'INTERNET' || p.serviceType === 'INTERNET' || p.connectionType === 'PPPoE')
    ) || (d.wanProfiles || []).find((p: any) => !p.isProtected && p.serviceType !== 'TR069');
    const resolvedVlan = vlanInput(internetWan, { vlanId: d.wanVlan });
    const resolvedUser = d.pppoeUsername || internetWan?.pppoeUsername || '';
    const firstPlan = catalogPlans[0];
    const cycleDays = Number(firstPlan?.billingCycleDays || 30);

    setSubscriberForm({
      fullName: '',
      phone: '',
      email: '',
      door: '',
      street: '',
      area: '',
      city: '',
      pincode: '',
      planId: firstPlan?._id || '',
      planName: firstPlan?.name || 'Fiber Express 100 Mbps Unlimited',
      downloadSpeedMbps: firstPlan?.downloadSpeedMbps || 100,
      uploadSpeedMbps: firstPlan?.uploadSpeedMbps || 100,
      monthlyFee: firstPlan?.price ?? 699,
      startDate: new Date().toISOString().split('T')[0],
      endDate: new Date(Date.now() + cycleDays * 86400000).toISOString().split('T')[0],
      pppoeUsername: resolvedUser,
      pppoePassword: '',
      vlanId: resolvedVlan,
    });
  };

  const handleAssignSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!assigningDevice) return;
    if (!subscriberForm.fullName.trim() || !subscriberForm.phone.trim()) {
      setFormError('Please enter Customer Full Name and Mobile Number.');
      return;
    }

    setIsSubmitting(true);
    setFormError(null);
    try {
      const payload = {
        fullName: subscriberForm.fullName,
        phone: subscriberForm.phone,
        email: subscriberForm.email,
        address: {
          door: subscriberForm.door,
          street: subscriberForm.street,
          area: subscriberForm.area,
          city: subscriberForm.city,
          pincode: subscriberForm.pincode,
        },
        planId: subscriberForm.planId || undefined,
        planName: subscriberForm.planName,
        downloadSpeedMbps: Number(subscriberForm.downloadSpeedMbps),
        uploadSpeedMbps: Number(subscriberForm.uploadSpeedMbps),
        monthlyFee: Number(subscriberForm.monthlyFee),
        startDate: subscriberForm.startDate,
        endDate: subscriberForm.endDate,
        pppoeUsername: subscriberForm.pppoeUsername,
        pppoePassword: subscriberForm.pppoePassword,
        vlanId: subscriberForm.vlanId === '' ? undefined : Number(subscriberForm.vlanId),
      };

      const res = await api.assignDeviceToSubscriber(assigningDevice._id, payload);
      if (res.success) {
        setFormSuccess('Subscriber onboarded and assigned to ONT successfully!');
        setTimeout(() => {
          setAssigningDevice(null);
          fetchDevices(true);
        }, 1500);
      } else {
        setFormError(res.error || 'Failed to assign subscriber.');
      }
    } catch (err: any) {
      setFormError(err.message || 'Error occurred while assigning subscriber.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const columns: Column<any>[] = [
    {
      header: (
        <input
          type="checkbox"
          checked={devices.length > 0 && selectedDeviceIds.length === devices.length}
          onChange={handleSelectAll}
          className="w-4 h-4 rounded text-brand-600 border-slate-300 cursor-pointer"
        />
      ),
      accessor: (d) => (
        <input
          type="checkbox"
          checked={selectedDeviceIds.includes(d._id)}
          onChange={(e) => {
            e.stopPropagation();
            handleToggleSelect(d._id);
          }}
          className="w-4 h-4 rounded text-brand-600 border-slate-300 cursor-pointer"
        />
      ),
    },
    {
      header: 'Hardware / Serial #',
      accessor: (d) => (
        <div className="flex items-center space-x-3">
          <Radio className={`w-4 h-4 shrink-0 ${d.status === 'online' ? 'text-emerald-500 animate-pulse' : 'text-slate-400'}`} />
          <div>
            <button
              onClick={(e) => {
                e.stopPropagation();
                navigate(`/operator/devices/${d._id}`);
              }}
              className="font-semibold text-brand-600 hover:text-brand-800 font-mono text-sm hover:underline text-left block"
              title="Open Device Management Profile"
            >
              {d.serialNumber}
            </button>
            <p className="text-xs text-slate-500">{d.manufacturer} {d.modelName || 'GPON ONT'}</p>
          </div>
        </div>
      ),
    },
    {
      header: 'Protocol / IP',
      accessor: (d) => (
        <div>
          <Badge variant={d.protocol === 'TR-369' ? 'purple' : 'info'}>{d.protocol || 'TR-069'}</Badge>
          <div className="mt-1">
            {d.ipAddress ? (
              <p className="text-xs font-mono text-slate-500">{d.ipAddress}</p>
            ) : (
              <span className="text-[11px] font-mono text-amber-700 bg-amber-50 border border-amber-200 px-1.5 py-0.5 rounded">
                Unassigned
              </span>
            )}
          </div>
        </div>
      ),
    },
    {
      header: 'Subscriber Assignment',
      accessor: (d) => (
        <div>
          {d.customerId ? (
            <div>
              <p className="text-xs font-semibold text-brand-700">{d.customerId?.fullName}</p>
              <p className="text-xs font-mono text-slate-500">{d.customerId?.phone || d.customerId?.accountNumber}</p>
            </div>
          ) : (
            <div className="flex items-center space-x-2">
              <span className="text-xs text-amber-700/90 font-medium px-2 py-0.5 bg-amber-50 border border-amber-200 rounded">
                Unassigned Pool
              </span>
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  handleOpenAssignModal(d);
                }}
                className="px-2 py-0.5 rounded bg-brand-600 hover:bg-brand-500 text-xs text-white font-medium flex items-center space-x-1 transition"
              >
                <UserPlus className="w-3 h-3" />
                <span>Assign</span>
              </button>
            </div>
          )}
        </div>
      ),
    },
    {
      header: 'RX Optical Power',
      accessor: (d) => {
        const pwr = d.opticalRxPower !== undefined && d.opticalRxPower !== null
          ? d.opticalRxPower
          : (d.opticalPowerDbm !== undefined && d.opticalPowerDbm !== null
            ? d.opticalPowerDbm
            : d.currentRxPowerDbm);

        if (pwr === undefined || pwr === null) {
          return (
            <span className="text-xs text-slate-400 italic">
              Unavailable
            </span>
          );
        }
        let variant: 'success' | 'warning' | 'danger' = 'success';
        if (pwr < -27) variant = 'danger';
        else if (pwr < -24.5) variant = 'warning';
        return (
          <Badge variant={variant} dot>
            {formatDbm(pwr)}
          </Badge>
        );
      },
    },
    {
      header: 'Online State & Last Report',
      accessor: (d) => {
        const liveness = d.livenessInfo;
        const lastInformTime = d.lastInform ? new Date(d.lastInform).getTime() : 0;
        const elapsedSec = liveness?.lastInformAgoSeconds != null
          ? liveness.lastInformAgoSeconds
          : (lastInformTime > 0 ? Math.max(0, Math.floor((now - lastInformTime) / 1000)) : null);
        const isOnline = liveness ? Boolean(liveness.isOnline) : d.status === 'online';
        const reasonCode = liveness?.offlineReason || d.offlineReason;
        const reasonLabel =
          reasonCode === 'OPTICAL_LOS' ? 'Optical LOS' :
          reasonCode === 'DYING_GASP' ? 'Dying Gasp' :
          reasonCode === 'NEVER_REPORTED' ? 'Never Reported' :
          reasonCode === 'MISSED_PERIODIC_INFORM' ? `Missed Inform${liveness?.missedInformCount ? ` (${liveness.missedInformCount}x)` : ''}` :
          '';
        const intervalSec = liveness?.periodicIntervalSeconds || d.periodicInformInterval || 300;
        const intervalLabel = intervalSec >= 3600 ? `${Math.round(intervalSec / 3600)}h` : `${Math.round(intervalSec / 60)}m`;

        let elapsedLabel = 'Never reported';
        if (elapsedSec !== null) {
          if (elapsedSec < 60) elapsedLabel = `${elapsedSec}s ago`;
          else if (elapsedSec < 3600) elapsedLabel = `${Math.floor(elapsedSec / 60)}m ${elapsedSec % 60}s ago`;
          else elapsedLabel = `${Math.floor(elapsedSec / 3600)}h ${Math.floor((elapsedSec % 3600) / 60)}m ago`;
        }

        return (
          <div>
            <div className="flex items-center flex-wrap gap-1.5">
              <Badge variant={isOnline ? 'success' : 'danger'} dot>
                {isOnline ? 'Online' : 'Offline'}
              </Badge>
              {!isOnline && reasonLabel && (
                <span className="text-[11px] font-semibold px-1.5 py-0.5 rounded bg-rose-50 text-rose-700 border border-rose-200">
                  {reasonLabel}
                </span>
              )}
              {elapsedSec !== null && (
                <span className={`text-[11px] font-mono font-semibold px-1.5 py-0.5 rounded ${
                  elapsedSec < 120 ? 'bg-emerald-100 text-emerald-800 border border-emerald-300' :
                  elapsedSec <= (liveness?.livenessThresholdSeconds || 7200) ? 'bg-brand-50 text-brand-700 border border-brand-200' :
                  'bg-slate-100 text-slate-600 border border-slate-200'
                }`}>
                  {elapsedLabel}
                </span>
              )}
            </div>
            <p className="text-xs text-slate-500 font-mono mt-1 flex items-center space-x-1">
              <Clock className="w-3 h-3 inline text-slate-400 shrink-0" />
              <span>{d.lastInform ? new Date(d.lastInform).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }) : 'Never reported'}</span>
              <span className="text-[11px] text-slate-400">• Every {intervalLabel}</span>
            </p>
          </div>
        );
      },
    },
    {
      header: 'Actions',
      accessor: (d) => (
        <div className="flex items-center space-x-1.5">
          <Button
            size="sm"
            variant="primary"
            onClick={(e) => {
              e.stopPropagation();
              navigate(`/operator/devices/${d._id}`);
            }}
            title="Full Workspace Console"
          >
            <Sliders className="w-3.5 h-3.5 mr-1" />
            <span>Manage</span>
          </Button>

          <Button
            size="sm"
            variant="secondary"
            className="border-amber-300 text-amber-800 hover:bg-amber-50"
            disabled={rebootingDeviceId === d._id || d.status !== 'online'}
            isLoading={rebootingDeviceId === d._id}
            onClick={(e) => {
              e.stopPropagation();
              handleOpenRebootModal(d);
            }}
            title={d.status === 'online' ? "Reboot ONT Device" : "Device is Offline - Reboot unavailable"}
          >
            <RotateCcw className="w-3.5 h-3.5 mr-1 text-amber-600" />
            <span>Reboot</span>
          </Button>

          <Button
            size="sm"
            variant="outline"
            disabled={summoningDeviceId === d._id}
            isLoading={summoningDeviceId === d._id}
            onClick={(e) => {
              e.stopPropagation();
              handleRowSummon(d);
            }}
            title="Summon & Poll Live Device"
          >
            <Zap className="w-3.5 h-3.5 mr-1 text-amber-500" />
            <span>{summoningDeviceId === d._id ? 'Summoning...' : 'Summon'}</span>
          </Button>

          <Button
            size="sm"
            variant="danger"
            className="px-2"
            onClick={(e) => {
              e.stopPropagation();
              handleOpenDeleteModal(d);
            }}
            title="Delete ONT from Fleet"
          >
            <Power className="w-3.5 h-3.5" />
          </Button>
        </div>
      ),
    },
  ];

  return (
    <Shell
      portalType="operator"
      title="Devices"
      breadcrumbs={[{ label: 'ONT Fleet' }]}
      primaryAction={
        <div className="flex items-center space-x-2">
          <Button
            size="sm"
            variant="secondary"
            onClick={handleSyncFleet}
            isLoading={isSyncingFleet}
            className="flex items-center space-x-1.5"
            title="Auto-reconcile all network-wide CPEs into fleet"
          >
            <RefreshCw className="w-3.5 h-3.5 text-slate-500" />
            <span>Sync Fleet Discovery</span>
          </Button>
        </div>
      }
    >
      <div className="space-y-4">
        {rebootSuccessToast && (
          <div className="p-4 bg-emerald-50 border border-emerald-200 rounded-xl text-emerald-800 text-xs font-semibold flex items-center space-x-2">
            <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-600" />
            <span>{rebootSuccessToast}</span>
          </div>
        )}

        {summonSuccessToast && (
          <div className="p-4 bg-emerald-50 border border-emerald-200 rounded-xl text-emerald-800 text-xs font-semibold flex items-center space-x-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{summonSuccessToast}</span>
          </div>
        )}

        {/* Fleet Inventory Summary Bar (Enterprise Light KPI Cards) */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <StatCard
            title="Total ONTs in Fleet"
            value={devices.length}
            subtitle="Provisioned CPE inventory"
            icon={Radio}
            variant="sky"
          />
          <StatCard
            title="Online ONT Fleet"
            value={devices.filter((d) => d.status === 'online').length}
            percentage={
              devices.length > 0
                ? `${Math.round((devices.filter((d) => d.status === 'online').length / devices.length) * 100)}%`
                : '0%'
            }
            subtitle="Active CWMP connections"
            icon={Zap}
            variant="emerald"
          />
          <StatCard
            title="Offline / Unreachable"
            value={devices.filter((d) => d.status !== 'online').length}
            subtitle="Liveness threshold attention"
            icon={Power}
            variant="rose"
          />
          <div className="flex flex-col gap-2">
            <StatCard
              title="Unassigned Pool"
              value={devices.filter((d) => !d.customerId).length}
              subtitle={selectedDeviceIds.length > 0 ? `${selectedDeviceIds.length} row(s) selected` : 'Ready for onboarding'}
              icon={Server}
              variant="purple"
            />
            {selectedDeviceIds.length > 0 && (
              <button
                type="button"
                onClick={() => setIsBulkDeleteOpen(true)}
                className="px-3 py-1.5 text-xs font-semibold bg-rose-50 text-rose-700 border border-rose-200 hover:bg-[#FEE2E2] rounded-lg flex items-center justify-center space-x-1.5 transition"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Delete Selected ({selectedDeviceIds.length})</span>
              </button>
            )}
          </div>
        </div>

        {/* Active CWMP ACS Listener Endpoints Strip */}
        {cwmpStats && (
          <div className="bg-white border border-slate-300 rounded-xl px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs shadow-xs">
            <div className="flex items-center space-x-2">
              <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
              <span className="font-semibold text-slate-900 text-xs">CWMP ACS Listeners Active:</span>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {[
                { key: '9090', label: 'Port 9090', url: cwmpStats.port9090CwmpUrl, badge: 'LISTENING', cls: 'bg-emerald-50 border-emerald-200 text-emerald-800' },
                { key: '7547', label: 'Port 7547', url: cwmpStats.port7547CwmpUrl, badge: 'LISTENING', cls: 'bg-brand-50 border-brand-200 text-brand-800' },
                { key: '80', label: 'HTTP /tr069 :80', url: cwmpStats.port80CwmpUrl || cwmpStats.cwmpPathUrl, badge: 'PROXIED', cls: 'bg-slate-50 border-slate-200 text-slate-700' },
              ].filter((ep) => Boolean(ep.url)).map((ep) => (
                <button
                  key={ep.key}
                  type="button"
                  onClick={() => {
                    navigator.clipboard.writeText(ep.url);
                    setCopiedCwmpUrl(ep.key);
                    setTimeout(() => setCopiedCwmpUrl(null), 2000);
                  }}
                  title={`Click to copy ${ep.url}`}
                  className={`inline-flex items-center space-x-1.5 px-2.5 py-1 rounded-lg border font-mono text-xs hover:opacity-85 transition ${ep.cls}`}
                >
                  <span className="font-semibold">{ep.label}</span>
                  <span className="text-[11px] font-semibold px-1 py-0.2 rounded bg-white/80">{ep.badge}</span>
                  <span className="hidden xl:inline text-[11px] opacity-80 truncate max-w-[200px]">{ep.url}</span>
                  <span className="text-[11px] font-sans font-semibold underline">
                    {copiedCwmpUrl === ep.key ? 'Copied!' : 'Copy'}
                  </span>
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Filters */}
        <div className="flex flex-col sm:flex-row items-center justify-between gap-3 bg-white p-4 border border-slate-300 rounded-xl">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              fetchDevices();
            }}
            className="w-full sm:w-96"
          >
            <Input
              placeholder="Search serial, MAC, PPPoE user, customer..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              icon={Search}
            />
          </form>

          <div className="flex items-center space-x-1.5 flex-wrap gap-y-1">
            {[
              { id: 'all', label: 'All Fleet' },
              { id: 'online', label: 'Online' },
              { id: 'offline', label: 'Offline' },
              { id: 'good_signal', label: 'Good Signal (≥ -27 dBm)' },
              { id: 'low_signal', label: 'Low Signal (< -27 dBm)' },
              { id: 'unassigned', label: 'Unassigned' },
            ].map((st) => (
              <button
                key={st.id}
                onClick={() => setStatusFilter(st.id)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold capitalize transition ${
                  statusFilter === st.id
                    ? 'bg-[#1E56A0] text-white shadow-xs'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                }`}
              >
                {st.label}
              </button>
            ))}
            <Button
              size="sm"
              variant="primary"
              onClick={handleSummonAll}
              isLoading={isSummoningAll}
              className="bg-amber-600 hover:bg-amber-500 text-white font-semibold"
              title="Trigger live TR-069 poll across all ONTs in fleet"
            >
              <Zap className="w-3.5 h-3.5 mr-1" />
              <span>Summon All ONTs</span>
            </Button>
            <Button size="sm" variant="outline" onClick={() => fetchDevices(false)}>
              <RefreshCw className="w-3.5 h-3.5 mr-1" />
              <span>Refresh</span>
            </Button>
          </div>
        </div>

        <StateWrapper isLoading={isLoading && devices.length === 0} hasData={devices.length > 0} error={error} onRetry={() => fetchDevices(false)}>
          <DataTable columns={columns} data={devices} keyExtractor={(d) => d._id} isLoading={isLoading} />
        </StateWrapper>
      </div>

      {/* Complete 13-Section ONT Inspection Modal */}
      <Modal
        isOpen={!!inspectDevice}
        onClose={() => { setInspectDevice(null); setInspectData(null); }}
        title={`ONT Device Inspection — ${inspectDevice?.serialNumber || ''}`}
        subtitle={`${inspectDevice?.manufacturer || 'Generic'} ${inspectDevice?.modelName || 'GPON ONT'} | Protocol: ${inspectData?.hardware?.protocol || inspectDevice?.protocol || 'TR-069'}`}
        maxWidth="2xl"
      >
        {inspectDevice && (
          <div className="space-y-5 max-h-[75vh] overflow-y-auto pr-1">
            {inspectLoading && (
              <div className="flex items-center justify-center py-12 text-slate-500 text-sm">
                <RefreshCw className="w-5 h-5 mr-2 animate-spin text-brand-600" />
                Querying live telemetry from {inspectDevice?.protocol || 'TR-069'} ACS parameter tree...
              </div>
            )}

            {!inspectLoading && inspectData && (
              <>
                {/* Action Bar: Edit Configuration & Refresh Telemetry */}
                <div className="flex items-center justify-between p-3 bg-white rounded-xl border border-slate-200">
                  <div className="flex items-center space-x-2">
                    <Badge variant={inspectData.hardware?.protocol === 'TR-369' ? 'purple' : 'info'}>
                      {inspectData.hardware?.protocol || 'TR-069'}
                    </Badge>
                    <span className="text-xs text-slate-500">
                      Last Updated: <span className="text-slate-800 font-mono">{inspectData.telemetry?.lastUpdated ? new Date(inspectData.telemetry.lastUpdated).toLocaleTimeString() : 'Just now'}</span>
                    </span>
                  </div>
                  <div className="flex items-center space-x-2">
                    <Button size="sm" variant="outline" onClick={handleRefreshTelemetry} isLoading={isRefreshing}>
                      <RefreshCw className="w-3.5 h-3.5 mr-1" />
                      <span>Refresh Telemetry</span>
                    </Button>
                    <Button
                      size="sm"
                      variant="secondary"
                      className="border-amber-300 text-amber-800 hover:bg-amber-50"
                      disabled={rebootingDeviceId === inspectDevice?._id || inspectDevice?.status !== 'online'}
                      isLoading={rebootingDeviceId === inspectDevice?._id}
                      onClick={() => handleOpenRebootModal(inspectDevice)}
                      title={inspectDevice?.status === 'online' ? "Reboot ONT Device" : "Device is Offline - Reboot unavailable"}
                    >
                      <RotateCcw className="w-3.5 h-3.5 mr-1 text-amber-600" />
                      <span>Reboot ONT</span>
                    </Button>
                    <Button size="sm" variant="primary" onClick={handleOpenEditConfig}>
                      <Edit3 className="w-3.5 h-3.5 mr-1" />
                      <span>Edit Configuration</span>
                    </Button>
                  </div>
                </div>

                {/* 1. Device Identity & Hardware Grid */}
                <div>
                  <h4 className="text-xs font-semibold text-slate-500 mb-2 flex items-center space-x-1.5">
                    <Server className="w-3.5 h-3.5 text-brand-600" />
                    <span>1. Device Identity & Hardware</span>
                  </h4>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                    <div className="p-3 bg-slate-50 rounded-xl border border-slate-200">
                      <span className="text-[11px] text-slate-500 block font-semibold uppercase">Status</span>
                      <Badge variant={inspectData.deviceStatus === 'online' ? 'success' : 'danger'} dot className="mt-1">
                        {inspectData.deviceStatus === 'online' ? 'Online' : 'Offline'}
                      </Badge>
                    </div>
                    <div className="p-3 bg-slate-50 rounded-xl border border-slate-200">
                      <span className="text-[11px] text-slate-500 block font-semibold uppercase">Manufacturer</span>
                      <span className="text-xs font-semibold text-slate-800 mt-1 block">
                        {inspectData.hardware?.manufacturer ?? <span className="text-slate-400 italic">Not available</span>}
                      </span>
                    </div>
                    <div className="p-3 bg-slate-50 rounded-xl border border-slate-200">
                      <span className="text-[11px] text-slate-500 block font-semibold uppercase">MAC Address</span>
                      <span className="text-xs font-mono text-slate-800 mt-1 block">
                        {inspectData.hardware?.macAddress ?? <span className="text-slate-400 italic">Not available</span>}
                      </span>
                    </div>
                    <div className="p-3 bg-slate-50 rounded-xl border border-slate-200">
                      <span className="text-[11px] text-slate-500 block font-semibold uppercase">Firmware / Software</span>
                      <span className="text-xs font-mono text-slate-800 mt-1 block">
                        {inspectData.hardware?.firmwareVersion ?? <span className="text-slate-400 italic">Not available</span>}
                      </span>
                    </div>
                  </div>
                </div>

                {/* 2. Optical Telemetry (Authoritative Real-Time Data) */}
                <div className="p-4 bg-slate-50 rounded-xl border border-slate-200 space-y-3">
                  <div className="flex items-center justify-between border-b border-slate-200 pb-2">
                    <div className="flex items-center space-x-2">
                      <Signal className="w-4 h-4 text-emerald-700" />
                      <h4 className="text-xs font-semibold text-slate-900">2. Live Optical Telemetry</h4>
                    </div>
                    <div className="flex items-center space-x-2">
                      <span className="text-[11px] text-slate-500">
                        Source: <span className="text-brand-600 font-mono font-semibold">{inspectData.telemetry?.source}</span>
                      </span>
                      {inspectData.telemetry?.rxPowerDbm != null ? (
                        <Badge
                          variant={
                            inspectData.telemetry.rxPowerDbm < -27 ? 'danger'
                            : inspectData.telemetry.rxPowerDbm < -24.5 ? 'warning'
                            : 'success'
                          }
                          dot
                        >
                          {inspectData.telemetry.rxPowerDbm < -27 ? 'Critical Signal'
                            : inspectData.telemetry.rxPowerDbm < -24.5 ? 'Optical Warning'
                            : 'Optimal Signal'}
                        </Badge>
                      ) : (
                        <Badge variant="neutral">Telemetry Unavailable</Badge>
                      )}
                    </div>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-1">
                    {[
                      { label: 'RX Optical Power', value: inspectData.telemetry?.rxPowerDbm, unit: 'dBm', color: 'text-emerald-700' },
                      { label: 'TX Optical Power', value: inspectData.telemetry?.txPowerDbm, unit: 'dBm', color: 'text-brand-600' },
                      { label: 'Bias Current', value: inspectData.telemetry?.biasCurrentMa, unit: 'mA', color: 'text-amber-700' },
                      { label: 'Optical Voltage', value: inspectData.telemetry?.opticalVoltageV, unit: 'V', color: 'text-violet-800' },
                    ].map(({ label, value, unit, color }) => (
                      <div key={label} className="p-3 bg-white rounded-lg border border-slate-200">
                        <span className="text-xs text-slate-500 block font-medium">{label}:</span>
                        {value !== null && value !== undefined ? (
                          <div className="mt-0.5">
                            <span className={`text-base tabular-nums font-semibold ${color}`}>{value}</span>
                            <span className="text-xs text-slate-500 ml-1">{unit}</span>
                          </div>
                        ) : (
                          <span className="text-xs text-slate-400 italic mt-1 block">Not available</span>
                        )}
                      </div>
                    ))}
                  </div>

                  <div className="grid grid-cols-3 gap-3 pt-1">
                    <div className="p-2.5 bg-white rounded-lg border border-slate-200">
                      <span className="text-[11px] text-slate-500 block">Temperature:</span>
                      {inspectData.telemetry?.temperatureC != null ? (
                        <span className="text-sm font-mono font-semibold text-slate-800">{inspectData.telemetry.temperatureC} °C</span>
                      ) : (
                        <span className="text-xs text-slate-400 italic">Not available</span>
                      )}
                    </div>
                    <div className="p-2.5 bg-white rounded-lg border border-slate-200">
                      <span className="text-[11px] text-slate-500 block">LOS Status:</span>
                      <span className={`text-xs font-mono font-semibold ${inspectData.telemetry?.losStatus === 'CRITICAL_LOS' ? 'text-rose-700' : 'text-slate-900'}`}>
                        {inspectData.telemetry?.losStatus === 'NORMAL' ? 'Normal' : inspectData.telemetry?.losStatus === 'CRITICAL_LOS' ? 'Signal lost' : 'Not reported'}
                      </span>
                    </div>
                    <div className="p-2.5 bg-white rounded-lg border border-slate-200">
                      <span className="text-[11px] text-slate-500 block">Optical Alarm:</span>
                      <span className="text-xs font-mono text-slate-700">
                        {inspectData.telemetry?.opticalAlarm === 'HIGH_ATTENUATION_ALARM' ? 'Weak signal' : inspectData.telemetry?.opticalAlarm === 'NONE' ? 'None' : 'Not reported'}
                      </span>
                    </div>
                  </div>
                </div>

                {/* 3. System Health */}
                <div className="p-4 bg-slate-50 rounded-xl border border-slate-200 space-y-2">
                  <div className="flex items-center space-x-2 mb-1">
                    <Activity className="w-4 h-4 text-violet-700" />
                    <h4 className="text-xs font-semibold text-slate-900">3. System Resources & Health</h4>
                  </div>
                  <div className="grid grid-cols-3 gap-3">
                    <div className="p-2.5 bg-white rounded-lg border border-slate-200">
                      <span className="text-[11px] text-slate-500 block">CPU Utilization:</span>
                      {inspectData.system?.cpuUsagePercent != null ? (
                        <span className="text-sm font-mono font-semibold text-brand-600">{inspectData.system.cpuUsagePercent}%</span>
                      ) : (
                        <span className="text-xs text-slate-400 italic">Not available</span>
                      )}
                    </div>
                    <div className="p-2.5 bg-white rounded-lg border border-slate-200">
                      <span className="text-[11px] text-slate-500 block">Memory (RAM) Usage:</span>
                      {inspectData.system?.memoryUsagePercent != null ? (
                        <span className="text-sm font-mono font-semibold text-violet-700">{inspectData.system.memoryUsagePercent}%</span>
                      ) : (
                        <span className="text-xs text-slate-400 italic">Not available</span>
                      )}
                    </div>
                    <div className="p-2.5 bg-white rounded-lg border border-slate-200">
                      <span className="text-[11px] text-slate-500 block">Uptime:</span>
                      <span className="text-xs font-mono text-slate-700">
                        {inspectData.system?.uptimeSeconds ? `${Math.floor(inspectData.system.uptimeSeconds / 3600)}h ${Math.floor((inspectData.system.uptimeSeconds % 3600) / 60)}m` : 'Active'}
                      </span>
                    </div>
                  </div>
                </div>

                {/* 4 & 5. Wi-Fi Dual Band Configuration */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {/* 2.4 GHz */}
                  <div className="p-4 bg-slate-50 rounded-xl border border-slate-200 space-y-3">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center space-x-2">
                        <Wifi className="w-4 h-4 text-emerald-700" />
                        <h4 className="text-xs font-semibold text-slate-900">4. Wi-Fi 2.4 GHz Band</h4>
                      </div>
                      <div className="flex items-center space-x-1.5">
                        <Badge variant={inspectData.wifi?.band24?.enabled ? 'success' : 'neutral'}>
                          {inspectData.wifi?.band24?.enabled ? 'Enabled' : 'Disabled'}
                        </Badge>
                        <Badge variant="success">
                          {inspectData.wifi?.band24?.connectedClients ?? 0} Connected
                        </Badge>
                      </div>
                    </div>
                    <div className="space-y-2 text-xs">
                      <div className="p-2.5 bg-white rounded-lg border border-slate-200 flex justify-between items-center">
                        <div>
                          <span className="text-[11px] text-slate-500 block font-semibold">2.4 GHz SSID:</span>
                          <span className="font-mono text-slate-800 font-semibold">{inspectData.wifi?.band24?.ssid || <span className="text-slate-400 italic">Not configured</span>}</span>
                        </div>
                        <Badge variant="info">Ch {inspectData.wifi?.band24?.channel || 6}</Badge>
                      </div>
                      <div className="p-2 bg-white rounded text-xs text-slate-500 flex justify-between">
                        <span>Security: {inspectData.wifi?.band24?.securityMode || 'WPA2-PSK'}</span>
                        <span>Width: {inspectData.wifi?.band24?.bandwidthMhz || 20} MHz</span>
                      </div>
                    </div>
                  </div>

                  {/* 5.0 GHz */}
                  <div className="p-4 bg-slate-50 rounded-xl border border-slate-200 space-y-3">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center space-x-2">
                        <Wifi className="w-4 h-4 text-violet-700" />
                        <h4 className="text-xs font-semibold text-slate-900">5. Wi-Fi 5.0 GHz Band</h4>
                      </div>
                      <div className="flex items-center space-x-1.5">
                        <Badge variant={inspectData.wifi?.band5g?.enabled ? 'purple' : 'neutral'}>
                          {inspectData.wifi?.band5g?.enabled ? 'Enabled' : 'Disabled'}
                        </Badge>
                        <Badge variant="purple">
                          {inspectData.wifi?.band5g?.connectedClients ?? 0} Connected
                        </Badge>
                      </div>
                    </div>
                    <div className="space-y-2 text-xs">
                      <div className="p-2.5 bg-white rounded-lg border border-slate-200 flex justify-between items-center">
                        <div>
                          <span className="text-[11px] text-slate-500 block font-semibold">5.0 GHz SSID:</span>
                          <span className="font-mono text-slate-800 font-semibold">{inspectData.wifi?.band5g?.ssid || <span className="text-slate-400 italic">Not configured</span>}</span>
                        </div>
                        <Badge variant="purple">Ch {inspectData.wifi?.band5g?.channel || 44}</Badge>
                      </div>
                      <div className="p-2 bg-white rounded text-xs text-slate-500 flex justify-between">
                        <span>Security: {inspectData.wifi?.band5g?.securityMode || 'WPA2-PSK'}</span>
                        <span>Width: {inspectData.wifi?.band5g?.bandwidthMhz || 80} MHz</span>
                      </div>
                    </div>
                  </div>
                </div>

                {/* 6 & 7. WAN, PPPoE & VLAN Profile */}
                <div className="p-4 bg-slate-50 rounded-xl border border-slate-200 space-y-3">
                  <div className="flex items-center space-x-2">
                    <Globe className="w-4 h-4 text-brand-600" />
                    <h4 className="text-xs font-semibold text-slate-900">6 & 7. WAN, PPPoE & VLAN Profile</h4>
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
                    <div className="p-2.5 bg-white rounded-lg border border-slate-200">
                      <span className="text-[11px] text-slate-500 block font-semibold">WAN IP:</span>
                      <span className="font-mono text-brand-600 font-semibold block mt-0.5">
                        {inspectData.wan?.wanIp || <span className="text-slate-400 italic">Not available</span>}
                      </span>
                    </div>
                    <div className="p-2.5 bg-white rounded-lg border border-slate-200">
                      <span className="text-[11px] text-slate-500 block font-semibold">PPPoE Username:</span>
                      <span className="font-mono text-slate-800 font-semibold block mt-0.5">
                        {inspectData.wan?.pppoeUsername || <span className="text-slate-400 italic">Not available</span>}
                      </span>
                    </div>
                    <div className="p-2.5 bg-white rounded-lg border border-slate-200">
                      <span className="text-[11px] text-slate-500 block font-semibold">VLAN ID:</span>
                      <span className="font-mono text-slate-800 font-semibold block mt-0.5">
                        {vlanLabel(inspectData.wan)}
                      </span>
                    </div>
                    <div className="p-2.5 bg-white rounded-lg border border-slate-200">
                      <span className="text-[11px] text-slate-500 block font-semibold">WAN Connection:</span>
                      <Badge variant={inspectData.wan?.connectionStatus === 'Connected' ? 'success' : 'warning'} dot className="mt-1">
                        {inspectData.wan?.connectionStatus || 'Connecting'}
                      </Badge>
                    </div>
                  </div>
                </div>

                {/* 8. Connected LAN & Wi-Fi Client Devices */}
                <div className="p-4 bg-slate-50 rounded-xl border border-slate-200 space-y-2">
                  <div className="flex items-center justify-between mb-1">
                    <div className="flex items-center space-x-2">
                      <Monitor className="w-4 h-4 text-amber-700" />
                      <h4 className="text-xs font-semibold text-slate-900">8. Connected Client Devices</h4>
                    </div>
                    <div className="flex items-center space-x-1 flex-wrap gap-1">
                      <Badge variant="neutral">Total: {inspectData.lan?.totalClients ?? inspectData.lan?.hostCount ?? 0}</Badge>
                      <Badge variant="success">2.4G Wi-Fi: {inspectData.lan?.wifi24Clients ?? inspectData.wifi?.band24?.connectedClients ?? 0}</Badge>
                      <Badge variant="purple">5G Wi-Fi: {inspectData.lan?.wifi5gClients ?? inspectData.wifi?.band5g?.connectedClients ?? 0}</Badge>
                      {Boolean(inspectData.lan?.lanClients) && (
                        <Badge variant="info">LAN: {inspectData.lan.lanClients}</Badge>
                      )}
                    </div>
                  </div>
                  {inspectData.lan?.connectedClients && inspectData.lan.connectedClients.length > 0 ? (
                    <div className="space-y-1.5">
                      {inspectData.lan.connectedClients.map((cl: any, idx: number) => {
                        const is5G = String(cl.interfaceType || cl.connectionType || '').includes('5');
                        const isEth = String(cl.interfaceType || cl.connectionType || '').toLowerCase().includes('eth') || String(cl.interfaceType || cl.connectionType || '').toLowerCase().includes('lan');
                        const badgeVariant = is5G ? 'purple' : isEth ? 'info' : 'success';
                        const badgeLabel = is5G ? '5.0 GHz Wi-Fi' : isEth ? 'LAN Ethernet' : '2.4 GHz Wi-Fi';

                        return (
                          <div key={idx} className="p-2.5 bg-white rounded-lg border border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-1 text-xs font-mono">
                            <div className="flex items-center space-x-2">
                              <span className="font-semibold text-slate-900 font-sans">{cl.name || cl.hostname || 'Client Device'}</span>
                              <span className="text-brand-600">({cl.ip})</span>
                            </div>
                            <div className="flex items-center space-x-2">
                              <span className="text-slate-500 text-xs">{cl.mac}</span>
                              <Badge variant={badgeVariant as any}>{badgeLabel}</Badge>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  ) : (
                    <div className="p-3 bg-white rounded-lg text-center text-xs text-slate-400 italic">
                      {inspectData.lan?.hostCount ? `${inspectData.lan.hostCount} LAN client(s) online via DHCP` : 'No active LAN clients connected'}
                    </div>
                  )}
                </div>

                {/* 9. Subscriber Profile */}
                <div className="p-4 bg-slate-50 rounded-xl border border-slate-200 flex items-center justify-between">
                  {inspectData.subscriber ? (
                    <div className="space-y-1">
                      <span className="text-[11px] text-slate-500 block font-semibold uppercase">Assigned Subscriber:</span>
                      <div className="flex items-center space-x-2">
                        <UserCheck className="w-4 h-4 text-emerald-700" />
                        <span className="text-sm font-semibold text-slate-900">{inspectData.subscriber.fullName}</span>
                        <span className="text-xs text-slate-500 font-mono">({inspectData.subscriber.phoneMasked})</span>
                      </div>
                      <p className="text-xs text-slate-500">Account: <span className="font-mono text-brand-600">{inspectData.subscriber.accountNumber}</span></p>
                    </div>
                  ) : (
                    <div className="space-y-1">
                      <span className="text-[11px] text-amber-700 block font-semibold uppercase">Unassigned Device:</span>
                      <p className="text-xs text-slate-700">This ONT is currently in the unassigned hardware pool.</p>
                    </div>
                  )}

                  <div>
                    {inspectData.subscriber ? (
                      <Button
                        size="sm"
                        variant="primary"
                        onClick={() => {
                          const custId = inspectData.subscriber.id;
                          setInspectDevice(null);
                          setInspectData(null);
                          navigate(`/operator/customers/${custId}`);
                        }}
                      >
                        <span>View Customer 360</span>
                      </Button>
                    ) : (
                      <Button
                        size="sm"
                        variant="primary"
                        onClick={() => {
                          const d = inspectDevice;
                          setInspectDevice(null);
                          setInspectData(null);
                          handleOpenAssignModal(d);
                        }}
                      >
                        <UserPlus className="w-3.5 h-3.5 mr-1" />
                        <span>Assign Subscriber</span>
                      </Button>
                    )}
                  </div>
                </div>

                <div className="flex justify-between items-center pt-2 border-t border-slate-200">
                  <span className="text-xs text-slate-400">
                    TR-069 / TR-369 Parameter Isolation Enforced
                  </span>
                  <Button variant="outline" onClick={() => { setInspectDevice(null); setInspectData(null); }}>
                    Close
                  </Button>
                </div>
              </>
            )}
          </div>
        )}
      </Modal>

      {/* Edit Configuration Modal */}
      <Modal
        isOpen={isConfigOpen}
        onClose={() => setIsConfigOpen(false)}
        title={`Edit ONT Configuration — ${inspectDevice?.serialNumber || ''}`}
        subtitle="Live CPE TR-069 / TR-369 Parameter Write"
        maxWidth="lg"
      >
        <form onSubmit={handleSaveConfig} className="space-y-4">
          {configError && (
            <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-800 text-xs flex items-center space-x-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{configError}</span>
            </div>
          )}

          {configSuccess && (
            <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs flex items-center space-x-2">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>{configSuccess}</span>
            </div>
          )}

          {/* Wi-Fi 2.4 GHz Section */}
          <div className="p-3.5 bg-slate-50 rounded-xl border border-slate-200 space-y-3">
            <h4 className="text-xs font-semibold text-emerald-700">Wi-Fi 2.4 GHz Configuration</h4>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <Input
                label="2.4 GHz SSID"
                value={configForm.wifi24Ssid}
                onChange={(e) => setConfigForm({ ...configForm, wifi24Ssid: e.target.value })}
                required
              />
              <Input
                label="New Wi-Fi Password (leave empty to keep)"
                type="password"
                placeholder="••••••••"
                value={configForm.wifi24Password}
                onChange={(e) => setConfigForm({ ...configForm, wifi24Password: e.target.value })}
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-xs font-medium text-slate-700 block mb-1">Channel</label>
                <select
                  value={configForm.wifi24Channel}
                  onChange={(e) => setConfigForm({ ...configForm, wifi24Channel: Number(e.target.value) })}
                  className="w-full bg-white border border-slate-200 rounded-lg px-3 py-2 text-xs text-slate-900"
                >
                  {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11].map((ch) => (
                    <option key={ch} value={ch}>Channel {ch}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="text-xs font-medium text-slate-700 block mb-1">State</label>
                <select
                  value={configForm.wifi24Enabled ? 'true' : 'false'}
                  onChange={(e) => setConfigForm({ ...configForm, wifi24Enabled: e.target.value === 'true' })}
                  className="w-full bg-white border border-slate-200 rounded-lg px-3 py-2 text-xs text-slate-900"
                >
                  <option value="true">Enabled</option>
                  <option value="false">Disabled</option>
                </select>
              </div>
            </div>
          </div>

          {/* Wi-Fi 5.0 GHz Section */}
          <div className="p-3.5 bg-slate-50 rounded-xl border border-slate-200 space-y-3">
            <h4 className="text-xs font-semibold text-violet-700">Wi-Fi 5.0 GHz Configuration</h4>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <Input
                label="5.0 GHz SSID"
                value={configForm.wifi5gSsid}
                onChange={(e) => setConfigForm({ ...configForm, wifi5gSsid: e.target.value })}
                required
              />
              <Input
                label="New 5G Password (leave empty to keep)"
                type="password"
                placeholder="••••••••"
                value={configForm.wifi5gPassword}
                onChange={(e) => setConfigForm({ ...configForm, wifi5gPassword: e.target.value })}
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-xs font-medium text-slate-700 block mb-1">Channel</label>
                <select
                  value={configForm.wifi5gChannel}
                  onChange={(e) => setConfigForm({ ...configForm, wifi5gChannel: Number(e.target.value) })}
                  className="w-full bg-white border border-slate-200 rounded-lg px-3 py-2 text-xs text-slate-900"
                >
                  {[36, 40, 44, 48, 149, 153, 157, 161].map((ch) => (
                    <option key={ch} value={ch}>Channel {ch}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="text-xs font-medium text-slate-700 block mb-1">State</label>
                <select
                  value={configForm.wifi5gEnabled ? 'true' : 'false'}
                  onChange={(e) => setConfigForm({ ...configForm, wifi5gEnabled: e.target.value === 'true' })}
                  className="w-full bg-white border border-slate-200 rounded-lg px-3 py-2 text-xs text-slate-900"
                >
                  <option value="true">Enabled</option>
                  <option value="false">Disabled</option>
                </select>
              </div>
            </div>
          </div>

          {/* WAN PPPoE & VLAN */}
          <div className="p-3.5 bg-slate-50 rounded-xl border border-slate-200 space-y-3">
            <h4 className="text-xs font-semibold text-brand-600">WAN & PPPoE Settings</h4>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <Input
                label="PPPoE Username"
                value={configForm.pppoeUsername}
                onChange={(e) => setConfigForm({ ...configForm, pppoeUsername: e.target.value })}
                required
              />
              <Input
                label="New PPPoE Password (leave empty to keep)"
                type="password"
                placeholder="••••••••"
                value={configForm.pppoePassword}
                onChange={(e) => setConfigForm({ ...configForm, pppoePassword: e.target.value })}
              />
            </div>
            <div>
              <Input
                label="VLAN ID"
                type="number"
                min={1}
                max={4094}
                value={configForm.vlanId}
                placeholder="Not reported"
                helperText="Leave blank to keep the VLAN the router has."
                onChange={(e) => setConfigForm({ ...configForm, vlanId: e.target.value })}
              />
            </div>
          </div>

          <div className="flex justify-end space-x-3 pt-3 border-t border-slate-200">
            <Button type="button" variant="outline" onClick={() => setIsConfigOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" isLoading={configSubmitting}>
              <CheckCircle2 className="w-4 h-4 mr-2" />
              <span>Apply & Save Configuration</span>
            </Button>
          </div>
        </form>
      </Modal>

      {/* Assign Subscriber Modal */}
      <Modal
        isOpen={!!assigningDevice}
        onClose={() => setAssigningDevice(null)}
        title={`Assign Subscriber — ${assigningDevice?.serialNumber || ''}`}
        subtitle="Bind ONT to a new broadband subscriber with automatic PPPoE & TR-069 provisioning"
        maxWidth="xl"
      >
        <form onSubmit={handleAssignSubmit} className="space-y-4">
          {formError && (
            <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-800 text-xs flex items-center space-x-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{formError}</span>
            </div>
          )}

          {formSuccess && (
            <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs flex items-center space-x-2">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>{formSuccess}</span>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Input
              label="Customer Full Name"
              placeholder="e.g. Ramesh Kumar"
              value={subscriberForm.fullName}
              onChange={(e) => setSubscriberForm({ ...subscriberForm, fullName: e.target.value })}
              required
            />
            <Input
              label="Mobile Number"
              placeholder="10-digit mobile"
              value={subscriberForm.phone}
              onChange={(e) => setSubscriberForm({ ...subscriberForm, phone: e.target.value })}
              required
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Input
              label="Email Address"
              type="email"
              placeholder="customer@email.com"
              value={subscriberForm.email}
              onChange={(e) => setSubscriberForm({ ...subscriberForm, email: e.target.value })}
            />
            {catalogPlans.length > 0 ? (
              <div className="space-y-1">
                <label className="block text-xs font-semibold text-slate-700">Broadband Plan (Plans &amp; Subscriptions)</label>
                <select
                  className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-xs text-slate-900 focus:outline-none focus:ring-1 focus:ring-brand-500"
                  value={subscriberForm.planId}
                  onChange={(e) => {
                    const picked = catalogPlans.find((p) => p._id === e.target.value);
                    if (picked) {
                      const cycleDays = Number(picked.billingCycleDays || 30);
                      setSubscriberForm({
                        ...subscriberForm,
                        planId: picked._id,
                        planName: picked.name,
                        downloadSpeedMbps: picked.downloadSpeedMbps || 100,
                        uploadSpeedMbps: picked.uploadSpeedMbps || picked.downloadSpeedMbps || 100,
                        monthlyFee: picked.price ?? 699,
                        endDate: new Date(Date.now() + cycleDays * 86400000).toISOString().split('T')[0],
                      });
                    }
                  }}
                >
                  {catalogPlans.map((p) => (
                    <option key={p._id} value={p._id}>
                      {p.name} — ₹{p.price} ({p.downloadSpeedMbps} Mbps / {p.billingCycleDays || 30}d)
                    </option>
                  ))}
                </select>
              </div>
            ) : (
              <Input
                label="Plan Name"
                value={subscriberForm.planName}
                onChange={(e) => setSubscriberForm({ ...subscriberForm, planName: e.target.value })}
                required
              />
            )}
          </div>

          <div className="grid grid-cols-3 gap-3">
            <Input
              label="Flat / Door #"
              value={subscriberForm.door}
              onChange={(e) => setSubscriberForm({ ...subscriberForm, door: e.target.value })}
            />
            <Input
              label="Street / Area"
              value={subscriberForm.street}
              onChange={(e) => setSubscriberForm({ ...subscriberForm, street: e.target.value })}
            />
            <Input
              label="City"
              value={subscriberForm.city}
              onChange={(e) => setSubscriberForm({ ...subscriberForm, city: e.target.value })}
            />
          </div>

          <div className="p-3 bg-slate-50 rounded-xl border border-slate-200 space-y-3">
            <h4 className="text-xs font-semibold text-brand-600">PPPoE & VLAN Configuration</h4>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <Input
                label="PPPoE Username"
                value={subscriberForm.pppoeUsername}
                onChange={(e) => setSubscriberForm({ ...subscriberForm, pppoeUsername: e.target.value })}
                required
              />
              <Input
                label="PPPoE Password"
                type="password"
                value={subscriberForm.pppoePassword}
                onChange={(e) => setSubscriberForm({ ...subscriberForm, pppoePassword: e.target.value })}
                required
              />
              <Input
                label="VLAN ID"
                type="number"
                value={subscriberForm.vlanId}
                placeholder="Not reported"
                helperText="Leave blank to keep the VLAN the router has."
                onChange={(e) => setSubscriberForm({ ...subscriberForm, vlanId: e.target.value })}
              />
            </div>
          </div>

          <div className="flex justify-end space-x-3 pt-3 border-t border-slate-200">
            <Button type="button" variant="outline" onClick={() => setAssigningDevice(null)}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" isLoading={isSubmitting}>
              <CheckCircle2 className="w-4 h-4 mr-2" />
              <span>Complete Assignment</span>
            </Button>
          </div>
        </form>
      </Modal>

      {/* Delete Device Modal */}
      <Modal
        isOpen={Boolean(deviceToDelete)}
        onClose={() => setDeviceToDelete(null)}
        title="Delete ONT from Network Fleet"
        subtitle={`Serial: ${deviceToDelete?.serialNumber || ''}`}
        maxWidth="md"
      >
        <div className="space-y-4">
          <div className="p-4 bg-rose-50 border border-rose-200 rounded-xl flex items-start space-x-3">
            <AlertTriangle className="w-5 h-5 text-rose-700 shrink-0 mt-0.5" />
            <div>
              <p className="text-sm font-semibold text-slate-900">Permanently Remove ONT Device?</p>
              <p className="text-xs text-slate-500 mt-1">
                This will delete device <code className="font-semibold text-rose-700 font-mono">{deviceToDelete?.serialNumber}</code> from your fleet and unbind it from any subscriber. Real TR-069 Inform logs and history will be cleared.
              </p>
            </div>
          </div>

          <div className="flex justify-end space-x-3 pt-3 border-t border-slate-200">
            <Button variant="outline" onClick={() => setDeviceToDelete(null)}>
              Cancel
            </Button>
            <Button variant="danger" isLoading={deleteSubmitting} onClick={handleConfirmDelete}>
              <Power className="w-4 h-4 mr-1.5" />
              <span>Confirm & Delete ONT</span>
            </Button>
          </div>
        </div>
      </Modal>

      {/* Reboot Device Modal */}
      <Modal
        isOpen={Boolean(deviceToReboot)}
        onClose={() => setDeviceToReboot(null)}
        title={`Reboot ONT — ${deviceToReboot?.serialNumber || ''}`}
        subtitle={`Remote Graceful Restart RPC | Protocol: ${deviceToReboot?.protocol || 'TR-069'}`}
        maxWidth="md"
      >
        <div className="space-y-4">
          <div className="p-4 bg-amber-50 border border-amber-200 rounded-xl flex items-start space-x-3">
            <RotateCcw className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
            <div>
              <p className="text-sm font-semibold text-slate-900">Dispatch Remote Device Reboot?</p>
              <p className="text-xs text-slate-500 mt-1">
                This will dispatch a graceful reboot command via ACS CWMP/USP to ONT <code className="font-semibold text-amber-800 font-mono">{deviceToReboot?.serialNumber}</code> ({deviceToReboot?.modelName || 'CPE Router'}). The router will restart and re-establish its TR-069 session in 30–60 seconds.
              </p>
            </div>
          </div>

          <div className="flex justify-end space-x-3 pt-3 border-t border-slate-200">
            <Button variant="outline" onClick={() => setDeviceToReboot(null)} disabled={rebootSubmitting}>
              Cancel
            </Button>
            <Button
              variant="primary"
              className="bg-amber-600 hover:bg-amber-500 text-white font-semibold"
              isLoading={rebootSubmitting}
              onClick={handleConfirmReboot}
            >
              <RotateCcw className="w-4 h-4 mr-1.5" />
              <span>Confirm Reboot</span>
            </Button>
          </div>
        </div>
      </Modal>

      {/* Bulk Delete Devices Modal */}
      <Modal
        isOpen={isBulkDeleteOpen}
        onClose={() => setIsBulkDeleteOpen(false)}
        title="Bulk Delete Selected ONTs"
        subtitle={`Deleting ${selectedDeviceIds.length} selected devices from fleet inventory`}
        maxWidth="md"
      >
        <div className="space-y-4">
          <div className="p-4 bg-rose-50 border border-rose-200 rounded-xl flex items-start space-x-3">
            <AlertTriangle className="w-5 h-5 text-rose-700 shrink-0 mt-0.5" />
            <div>
              <p className="text-sm font-semibold text-slate-900">Permanently Delete {selectedDeviceIds.length} ONTs?</p>
              <p className="text-xs text-slate-500 mt-1">
                This will purge all selected devices from this operator tenant fleet, unbind any linked subscribers, and remove cached telemetry data. This action cannot be undone.
              </p>
            </div>
          </div>

          <div className="flex justify-end space-x-3 pt-3 border-t border-slate-200">
            <Button variant="outline" onClick={() => setIsBulkDeleteOpen(false)}>
              Cancel
            </Button>
            <Button variant="danger" isLoading={isBulkDeleting} onClick={handleBulkDelete} className="font-semibold">
              <Trash2 className="w-4 h-4 mr-1.5" />
              <span>Delete {selectedDeviceIds.length} Devices</span>
            </Button>
          </div>
        </div>
      </Modal>
    </Shell>
  );
};
