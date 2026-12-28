import React, { useRef, useState, useEffect } from 'react';
import { useParams, useNavigate, useSearchParams } from 'react-router-dom';
import {
  Radio,
  RefreshCw,
  Signal,
  Shield,
  Power,
  Wifi,
  Globe,
  Zap,
  Cpu,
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
  Play,
  Pause,
  RotateCcw,
  Search,
  Filter,
  FileText,
  MapPin,
  ListOrdered,
  Terminal,
  Compass,
  HardDrive,
  Network,
  ChevronRight,
  User,
  ArrowLeft,
  Check,
  X,
  AlertTriangle,
  Eye,
  EyeOff,
  Copy,
  Plus,
  Trash2,
  Send,
  CheckSquare,
  Square,
  Home,
  BarChart2,
  Settings,
  ChevronDown,
  Smartphone,
  Laptop,
  Tv,
  MoreHorizontal,
  Download,
  UploadCloud,
  Phone,
} from 'lucide-react';
import { Shell } from '../../components/layout/Shell.js';
import { StateWrapper } from '../../components/ui/StateWrapper.js';
import { Badge } from '../../components/ui/Badge.js';
import { Button, Input } from '../../components/ui/Button.js';
import { Modal } from '../../components/ui/Modal.js';
import { toast } from '../../components/ui/Feedback.js';
import { api, must } from '../../services/api.js';
import { isVlanInputValid, vlanFields, vlanInput, vlanLabel } from '../../utils/vlan.js';
import { WanManagementSuite } from '../../components/device/WanManagementSuite.js';
import { WlanSignalMap3D } from '../../components/device/WlanSignalMap3D.js';
import { SignalTrend } from '../../components/device/SignalTrend.js';
import { GponOpticalChartPanel } from '../../components/device/GponOpticalChartPanel.js';
import { WifiPassword, wifiSecurityName } from '../../components/device/WifiPassword.js';
import { BrandLogo } from '../../components/device/BrandLogo.js';
import { ProblemCheck } from '../../components/device/ProblemCheck.js';
import { RouterSettingsForm, Note } from '../../components/device/RouterSettingsForm.js';
import { InternetConnections, Segments } from '../../components/device/InternetConnections.js';
import { Tabs } from '../../components/ui/Tabs.js';
import { WanSlideOverDrawer } from '../../components/device/WanSlideOverDrawer.js';
import { RouterTests } from '../../components/device/RouterTests.js';
import { runRouterTest } from '../../utils/routerTest.js';

type TabType =
  | 'analysis'
  | 'wifi'
  | 'wan'
  | 'voice'
  | 'connected'
  | 'signal_map'
  | 'survey'
  | 'diagnostics'
  | 'actions'
  | 'ports'
  | 'logs'
  | 'location'
  | 'history'
  | 'discovery'
  | 'rpc'
  | 'audit'
  | 'queue';

const commandName = (action: string) =>
  ({ SET_WAN_CONFIG: 'Changing internet settings', SET_WIFI_CONFIG: 'Changing Wi-Fi', SET_VOICE_CONFIG: 'Changing phone settings', READ_ROUTER_SETTINGS: 'Reading settings', REBOOT: 'Restarting' } as Record<string, string>)[action]
  || String(action || '').replace(/_/g, ' ').toLowerCase().replace(/^./, (c) => c.toUpperCase());

const CircularGauge: React.FC<{ score: number | null; quality: string }> = ({ score, quality }) => {
  const radius = 40;
  const circumference = 2 * Math.PI * radius;
  const clamped = score != null ? Math.max(0, Math.min(100, score)) : 0;
  const strokeDashoffset = score != null ? circumference - (clamped / 100) * circumference : circumference;
  const arcColor = clamped >= 80 ? '#10B981' : clamped >= 60 ? '#F59E0B' : '#EF4444';

  return (
    <div className="flex flex-col items-center justify-center">
      <span className="text-xs font-semibold text-slate-500 mb-2">Health score</span>
      <div className="relative w-28 h-28 flex items-center justify-center">
        <svg className="w-full h-full -rotate-90" viewBox="0 0 100 100">
          <circle cx="50" cy="50" r={radius} stroke="#DDE3EC" strokeWidth="8" fill="transparent" />
          <circle
            cx="50"
            cy="50"
            r={radius}
            stroke={arcColor}
            strokeWidth="8"
            fill="transparent"
            strokeDasharray={circumference}
            strokeDashoffset={strokeDashoffset}
            strokeLinecap="round"
            className="transition-all duration-700 ease-out"
          />
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center tabular-nums">
          <span className="text-xl font-semibold tabular-nums text-slate-900">
            {score != null ? score.toFixed(1) : 'N/A'}
          </span>
          <span className="text-2xs font-mono text-slate-500">/ 100</span>
          <span className={`text-2xs font-semibold mt-0.5 ${clamped >= 80 ? 'text-emerald-700' : clamped >= 60 ? 'text-amber-700' : 'text-rose-700'}`}>
            {quality}
          </span>
        </div>
      </div>
    </div>
  );
};

export const DeviceDetail: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();

  const [searchParams] = useSearchParams();
  const [activeTab, setActiveTab] = useState<TabType>((searchParams.get('tab') as TabType) || 'analysis');
  const [wanView, setWanView] = useState<'router' | 'suite'>('router');
  const [wanPath, setWanPath] = useState<string | null>(null);
  const [workspace, setWorkspace] = useState<any | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [isRefreshing, setIsRefreshing] = useState(false);

  // Wi-Fi Password Visibility Toggles

  // Time filter for optical history
  const [historyFilter, setHistoryFilter] = useState<'1h' | '6h' | '24h' | '7d' | '30d'>('24h');

  // Wi-Fi & Parameter Edit Modal State
  const [isConfigOpen, setIsConfigOpen] = useState(false);
  const [configSubmitting, setConfigSubmitting] = useState(false);
  const [configError, setConfigError] = useState<string | null>(null);
  const [configSuccess, setConfigSuccess] = useState<string | null>(null);
  const [configForm, setConfigForm] = useState({
    wifi24Ssid: '',
    wifi24Password: '',
    wifi24Channel: 6,
    wifi24Enabled: true,
    wifi24BandwidthMhz: 20,
    wifi24SecurityMode: 'WPA2-PSK',
    wifi5gSsid: '',
    wifi5gPassword: '',
    wifi5gChannel: 44,
    wifi5gEnabled: true,
    wifi5gBandwidthMhz: 80,
    wifi5gSecurityMode: 'WPA2-PSK',
    pppoeUsername: '',
    pppoePassword: '',
    vlanId: '',
  });

  // Diagnostics Workbench State

  // Discovery Search & Category Filter
  const [discoverySearch, setDiscoverySearch] = useState('');
  const [discoveryCategory, setDiscoveryCategory] = useState<string>('ALL');
  const [cwmpStats, setCwmpStats] = useState<any | null>(null);
  const [copiedCwmpUrl, setCopiedCwmpUrl] = useState<string | null>(null);
  const [blockingClientMac, setBlockingClientMac] = useState<string | null>(null);

  // Enterprise NOC Header, Overflow, Drawer & Sub-Tab State
  const [serialCopied, setSerialCopied] = useState(false);
  const [overflowMenuOpen, setOverflowMenuOpen] = useState(false);
  const [wanDrawerOpen, setWanDrawerOpen] = useState(false);
  const [wanDrawerProfile, setWanDrawerProfile] = useState<any | null>(null);
  const [liveCountdownSec, setLiveCountdownSec] = useState<number | null>(null);
  const [quickPingRunning, setQuickPingRunning] = useState(false);
  const [logsSubView, setLogsSubView] = useState<'logs' | 'discovery' | 'rpc' | 'history' | 'location'>('logs');
  const [tasksSubView, setTasksSubView] = useState<'queue' | 'firmware' | 'audit' | 'actions'>('queue');
  const [firmwaresList, setFirmwaresList] = useState<any[]>([]);
  const [selectedFirmwareId, setSelectedFirmwareId] = useState<string>('');
  const [isDeployingFirmware, setIsDeployingFirmware] = useState(false);
  const [firmwareDeployMsg, setFirmwareDeployMsg] = useState<string | null>(null);

  // Actions Confirmation Modal
  const [actionConfirm, setActionConfirm] = useState<{ action: string; label: string; danger: boolean } | null>(null);
  const [actionExecuting, setActionExecuting] = useState(false);
  const [actionMessage, setActionMessage] = useState<string | null>(null);

  // Custom RPC runner
  const [rpcSelected, setRpcSelected] = useState('GetParameterValues');
  const [rpcParam, setRpcParam] = useState('Device.DeviceInfo.Manufacturer');
  const [rpcRunning, setRpcRunning] = useState(false);
  const [rpcOutput, setRpcOutput] = useState<string | null>(null);

  // Connected Clients Inventory state
  const [isRefreshingClients, setIsRefreshingClients] = useState(false);
  const [clientSearchTerm, setClientSearchTerm] = useState('');
  const [clientFilterBand, setClientFilterBand] = useState('ALL');
  const [clientCopiedIp, setClientCopiedIp] = useState<string | null>(null);
  const [showAllRadioSlots, setShowAllRadioSlots] = useState(false);

  const handleToggleClientBlock = async (mac: string, currentlyBlocked: boolean) => {
    if (!id || !mac) return;
    setBlockingClientMac(mac);
    try {
      const res: any = await api.blockDeviceClient(id, mac, !currentlyBlocked);
      if (res?.success) {
        setPendingToast({
          type: 'success',
          message: !currentlyBlocked ? `Paused internet access for client ${mac}` : `Resumed internet access for client ${mac}`,
        });
        await fetchWorkspace(id, true);
      } else {
        setPendingToast({ type: 'warning', message: res?.error || 'Failed to update client rule' });
      }
    } catch (err: any) {
      setPendingToast({ type: 'warning', message: err?.message || 'Error updating client access' });
    } finally {
      setBlockingClientMac(null);
    }
  };

  const handleRefreshClients = async () => {
    if (!id) return;
    setIsRefreshingClients(true);
    try {
      must(await api.post(`/operator/devices/${id}/connected-clients/refresh`));
      // Allow 2.5 seconds for CPE connection request roundtrip & live GPV parameter response
      await new Promise((r) => setTimeout(r, 2500));
      await fetchWorkspace(id);
    } catch (err: any) {
      toast.error(err.message);
    }
    setIsRefreshingClients(false);
  };

  const fetchWorkspace = async (targetId?: string | any, silent = false) => {
    let resolvedId: string | null = null;
    if (typeof targetId === 'string' && targetId && targetId !== '[object Object]' && !targetId.includes('[object')) {
      resolvedId = targetId.trim();
    } else if (typeof id === 'string' && id && id !== '[object Object]' && !id.includes('[object')) {
      resolvedId = id.trim();
    }

    if (!resolvedId) return;
    if (!silent) {
      setIsLoading(true);
      setError(null);
    }
    try {
      const res = await api.get(`/operator/devices/${encodeURIComponent(resolvedId)}/workspace`);
      if (res.success && res.workspace) {
        setWorkspace(res.workspace);
      } else if (!silent) {
        setError(res.error || 'Failed to load device workspace');
      }
    } catch (err: any) {
      if (!silent) {
        setError(err.message || 'Error fetching device workspace');
      }
    } finally {
      if (!silent) {
        setIsLoading(false);
      }
    }
  };

  useEffect(() => {
    // Reset all device-specific state immediately when route id changes to prevent cross-device leakage
    setWorkspace(null);
    setRpcOutput(null);
    if (id) {
      fetchWorkspace(id);
      api.getCwmpStatus().then((res) => {
        if (res?.success) setCwmpStats(res);
      }).catch(() => {});
    }
  }, [id]);

  const handleRefreshTelemetry = async () => {
    if (!id) return;
    setIsRefreshing(true);
    try {
      const res = await api.post(`/operator/devices/${id}/refresh-telemetry`, { force: true });
      if (res.success && res.commandId) {
        start30sCommandTracking(res.commandId, 'Refreshing WAN, Wi-Fi & optical telemetry (30s live window)...');
      } else {
        await fetchWorkspace(id);
      }
    } catch (_) {}
    setIsRefreshing(false);
  };

  // Async Command Execution & 30-Second Progress Overlay State
  const [activeCommandId, setActiveCommandId] = useState<string | null>(null);
  const [isOverlayActive, setIsOverlayActive] = useState(false);
  const [overlaySecondsLeft, setOverlaySecondsLeft] = useState(30);
  const [overlayTitle, setOverlayTitle] = useState('Updating device... please wait (up to 30 seconds)');
  const [pendingToast, setPendingToast] = useState<{ message: string; type: 'info' | 'success' | 'warning' } | null>(null);
  const [retryingCmdId, setRetryingCmdId] = useState<string | null>(null);
  const [refreshingRegenCmdId, setRefreshingRegenCmdId] = useState<string | null>(null);
  const [cancelingCmdId, setCancelingCmdId] = useState<string | null>(null);

  const start30sCommandTracking = (cmdId: string, initialTitle = 'Updating device... please wait (up to 30 seconds)') => {
    setActiveCommandId(cmdId);
    setIsOverlayActive(true);
    setOverlaySecondsLeft(30);
    setOverlayTitle(initialTitle);

    let secondsRemaining = 30;
    const countdownTimer = setInterval(() => {
      secondsRemaining -= 1;
      setOverlaySecondsLeft(secondsRemaining);
      if (secondsRemaining <= 0) {
        clearInterval(countdownTimer);
        clearInterval(pollTimer);
        setIsOverlayActive(false);
        setPendingToast({
          type: 'info',
          message: 'ONT is communicating in the background. Your request is queued in "Pending Updates" and will automatically refresh as soon as the ONT confirms.',
        });
        fetchWorkspace(id);
      }
    }, 1000);

    const pollTimer = setInterval(async () => {
      try {
        const res = await api.get(`/operator/devices/${id}/commands/${cmdId}`);
        if (res.success && res.command) {
          const status = res.command.status;
          if (status === 'success') {
            clearInterval(countdownTimer);
            clearInterval(pollTimer);
            setIsOverlayActive(false);
            setPendingToast({
              type: 'success',
              message: 'Configuration Updated Successfully! Live parameters refreshed from device.',
            });
            setTimeout(() => setPendingToast(null), 6000);
            await fetchWorkspace(id);
          } else if (status === 'failed' || status === 'expired' || status === 'canceled') {
            clearInterval(countdownTimer);
            clearInterval(pollTimer);
            setIsOverlayActive(false);
            setPendingToast({
              type: 'warning',
              message: `Configuration update ${status}: ${res.command.errorMessage || 'Operation failed.'}`,
            });
            await fetchWorkspace(id);
          }
        }
      } catch (_) {}
    }, 1500);
  };

  // Background Sync for Pending Updates
  useEffect(() => {
    if (!id || !workspace?.queue) return;
    const hasPending = workspace.queue.some((cmd: any) => cmd.status === 'pending' || cmd.status === 'sending');
    if (hasPending) {
      const bgInterval = setInterval(async () => {
        try {
          const res = await api.get(`/operator/devices/${id}/workspace`);
          if (res.success && res.workspace) {
            const newlyCompleted = res.workspace.queue?.some(
              (newCmd: any) => newCmd.status === 'success' && workspace.queue?.some((oldCmd: any) => oldCmd.id === newCmd.id && (oldCmd.status === 'pending' || oldCmd.status === 'sending'))
            );
            if (newlyCompleted) {
              setPendingToast({
                type: 'success',
                message: 'Pending configuration update successfully acknowledged by ONT! Parameters refreshed.',
              });
              setTimeout(() => setPendingToast(null), 6000);
            }
            setWorkspace(res.workspace);
          }
        } catch (_) {}
      }, 5000);
      return () => clearInterval(bgInterval);
    }
  }, [id, workspace?.queue]);

  const handleRetryCommand = async (cmdId: string) => {
    const isOnline = workspace?.header?.status === 'online';
    if (!id || !isOnline) return;
    setRetryingCmdId(cmdId);
    try {
      const res = await api.post(`/operator/devices/${id}/commands/${cmdId}/retry`);
      if (res.success && res.commandId) {
        start30sCommandTracking(res.commandId, 'Retrying device configuration update (up to 30s)...');
        await fetchWorkspace(id);
      } else {
        setPendingToast({ type: 'warning', message: res.error || 'Failed to retry command.' });
      }
    } catch (err: any) {
      setPendingToast({ type: 'warning', message: `Retry failed: ${err.message}` });
    } finally {
      setRetryingCmdId(null);
    }
  };

  const handleCancelCommand = async (cmdId: string) => {
    if (!id) return;
    setCancelingCmdId(cmdId);
    try {
      const res = await api.post(`/operator/devices/${id}/commands/${cmdId}/cancel`);
      if (res.success) {
        setPendingToast({ type: 'info', message: 'Command successfully canceled.' });
        await fetchWorkspace(id);
      } else {
        setPendingToast({ type: 'warning', message: res.error || 'Failed to cancel command.' });
      }
    } catch (err: any) {
      setPendingToast({ type: 'warning', message: `Cancel failed: ${err.message}` });
    } finally {
      setCancelingCmdId(null);
    }
  };

  const handleRefreshAndRegenerate = async (cmdId: string) => {
    if (!id) return;
    setRefreshingRegenCmdId(cmdId);
    try {
      const res = await api.post(`/operator/devices/${id}/commands/${cmdId}/refresh-and-regenerate`);
      if (res.success) {
        setPendingToast({ type: 'info', message: 'Parameter tree discovery initiated. Refreshing device view...' });
        await fetchWorkspace(id);
      } else {
        setPendingToast({ type: 'warning', message: res.error || 'Failed to refresh parameter tree.' });
      }
    } catch (err: any) {
      setPendingToast({ type: 'warning', message: `Refresh failed: ${err.message}` });
    } finally {
      setRefreshingRegenCmdId(null);
    }
  };

  const handleOpenEditConfig = () => {
    if (!workspace) return;
    if (workspace.header?.status !== 'online') {
      setPendingToast({ type: 'warning', message: 'Device Offline - configuration changes unavailable' });
      return;
    }
    setConfigError(null);
    setConfigSuccess(null);
    setConfigForm({
      wifi24Ssid: workspace.wifi?.band24?.ssid && workspace.wifi?.band24?.ssid !== 'Not configured' ? workspace.wifi.band24.ssid : '',
      wifi24Password: '',
      wifi24Channel: workspace.wifi?.band24?.channel || 0,
      wifi24Enabled: workspace.wifi?.band24?.status === 'Active',
      wifi24BandwidthMhz: workspace.wifi?.band24?.bandwidthMhz || 0,
      wifi24SecurityMode: wifiSecurityName(workspace.wifi?.band24?.security),
      wifi5gSsid: workspace.wifi?.band5g?.ssid && workspace.wifi?.band5g?.ssid !== 'Not configured' ? workspace.wifi.band5g.ssid : '',
      wifi5gPassword: '',
      wifi5gChannel: workspace.wifi?.band5g?.channel || 0,
      wifi5gEnabled: workspace.wifi?.band5g?.status === 'Active',
      wifi5gBandwidthMhz: workspace.wifi?.band5g?.bandwidthMhz || 0,
      wifi5gSecurityMode: wifiSecurityName(workspace.wifi?.band5g?.security),
      pppoeUsername: workspace.wan?.pppoeUsername && workspace.wan?.pppoeUsername !== 'N/A' ? workspace.wan.pppoeUsername : '',
      pppoePassword: '',
      vlanId: vlanInput(workspace.wan),
    });
    setIsConfigOpen(true);
  };

  const handleSaveConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!id) return;
    const isOnline = workspace?.header?.status === 'online';
    if (!isOnline) {
      setConfigError('Device Offline - configuration changes unavailable');
      return;
    }
    setConfigSubmitting(true);
    setConfigError(null);
    setConfigSuccess(null);

    try {
      const supports5g = workspace?.wifi?.band5g?.supported !== false;
      const payload: any = {
        wifi24: {
          ssid: configForm.wifi24Ssid,
          channel: Number(configForm.wifi24Channel) || undefined,
          enabled: Boolean(configForm.wifi24Enabled),
          bandwidthMhz: Number(configForm.wifi24BandwidthMhz) || undefined,
          ...(configForm.wifi24SecurityMode && configForm.wifi24SecurityMode !== wifiSecurityName(workspace?.wifi?.band24?.security)
            ? { securityMode: configForm.wifi24SecurityMode }
            : {}),
        },
        ...(supports5g ? {
          wifi5g: {
            ssid: configForm.wifi5gSsid,
            channel: Number(configForm.wifi5gChannel) || undefined,
            enabled: Boolean(configForm.wifi5gEnabled),
            bandwidthMhz: Number(configForm.wifi5gBandwidthMhz) || undefined,
            ...(configForm.wifi5gSecurityMode && configForm.wifi5gSecurityMode !== wifiSecurityName(workspace?.wifi?.band5g?.security)
            ? { securityMode: configForm.wifi5gSecurityMode }
            : {}),
          },
        } : {}),
        wan: {
          pppoeUsername: configForm.pppoeUsername,
          ...vlanFields(configForm.vlanId),
        },
      };

      if (configForm.wifi24Password) payload.wifi24.password = configForm.wifi24Password;
      if (supports5g && configForm.wifi5gPassword && payload.wifi5g) payload.wifi5g.password = configForm.wifi5gPassword;
      if (configForm.pppoePassword) payload.wan.pppoePassword = configForm.pppoePassword;

      const res = await api.put(`/operator/devices/${id}/configuration`, payload);

      if (res.success) {
        setIsConfigOpen(false);
        if (res.commandId) {
          start30sCommandTracking(res.commandId, 'Updating device configuration... please wait (up to 30 seconds)');
        } else {
          setPendingToast({ type: 'success', message: 'Configuration Updated Successfully' });
          fetchWorkspace(id);
        }
      } else {
        setConfigError(res.error || 'Failed to apply configuration change.');
      }
    } catch (err: any) {
      setConfigError(err.message || 'Network error saving configuration.');
    } finally {
      setConfigSubmitting(false);
    }
  };

  const handleExecuteAction = async () => {
    if (!id || !actionConfirm) return;
    const isOnline = workspace?.header?.status === 'online';
    if (!isOnline) {
      setActionMessage('Device Offline - configuration changes unavailable');
      return;
    }
    setActionExecuting(true);
    setActionMessage(null);
    try {
      const res = await api.post(`/operator/devices/${id}/actions/${actionConfirm.action}`);
      if (res.success) {
        const actionLabel = actionConfirm.label;
        setActionConfirm(null);
        if (res.commandId) {
          start30sCommandTracking(res.commandId, `Dispatching ${actionLabel}... please wait (up to 30 seconds)`);
        } else {
          setPendingToast({ type: 'success', message: res.message || `${actionLabel} dispatched successfully.` });
          fetchWorkspace(id);
        }
      } else {
        setActionMessage(res.error || 'Failed to execute action.');
      }
    } catch (err: any) {
      setActionMessage(`Error: ${err.message}`);
    } finally {
      setActionExecuting(false);
    }
  };

  const [rpcValue, setRpcValue] = useState('');
  const handleRunRpc = async () => {
    if (!id) return;
    setRpcRunning(true);
    setRpcOutput('Waiting for the router...');
    const res: any = await api.post(`/operator/devices/${id}/rpc`, {
      rpcName: rpcSelected,
      params: { path: rpcParam.trim(), ...(rpcSelected === 'SetParameterValues' ? { value: rpcValue } : {}) },
    });
    let text = res.success ? 'The router has not answered yet. It gets the command at its next check-in; see Tasks.' : res.error || 'The command was not sent.';
    // The router answers when it calls back, not in this request
    for (let i = 0; res.success && i < 30; i++) {
      await new Promise((done) => setTimeout(done, 2000));
      const now: any = await api.get(`/operator/devices/${id}/commands/${res.commandId}`);
      const cmd = now.command;
      if (!now.success || !cmd) continue;
      if (['success', 'verified'].includes(cmd.status)) {
        text = cmd.answer && Object.keys(cmd.answer).length ? JSON.stringify(cmd.answer, null, 2) : 'Done. The router sent no values back.';
        break;
      }
      if (['failed', 'rejected', 'timed_out', 'canceled', 'verification_failed', 'expired'].includes(cmd.status)) {
        text = `The router refused it: ${cmd.faultString || cmd.errorMessage || cmd.status}${cmd.faultCode ? ` (${cmd.faultCode})` : ''}`;
        break;
      }
    }
    setRpcOutput(text);
    setRpcRunning(false);
  };

  // Site Survey Scan State
  const [surveyScanning, setSurveyScanning] = useState(false);
  const [surveyMessage, setSurveyMessage] = useState<string | null>(null);

  // Summon & Periodic Inform State
  const [isSummoning, setIsSummoning] = useState(false);
  const [summonSuccess, setSummonSuccess] = useState<string | null>(null);
  const [selectedInformInterval, setSelectedInformInterval] = useState<number>(300);
  const [isUpdatingInterval, setIsUpdatingInterval] = useState(false);

  // Delete Device Modal State
  const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);

  // Wi-Fi Management System State
  const [wifiCopied, setWifiCopied] = useState<'24' | '5g' | null>(null);
  const [isWlanModalOpen, setIsWlanModalOpen] = useState(false);
  const [wlanModalMode, setWlanModalMode] = useState<'create' | 'edit'>('create');
  const [wlanInstance, setWlanInstance] = useState<number | null>(null);
  const [wlanSsid, setWlanSsid] = useState('');
  const [wlanBand, setWlanBand] = useState<'2.4GHz' | '5GHz'>('2.4GHz');
  const [wlanSecurity, setWlanSecurity] = useState('WPA2-PSK');
  const [wlanPassword, setWlanPassword] = useState('');
  const [showWlanModalPassword, setShowWlanModalPassword] = useState(false);
  const [wlanChannel, setWlanChannel] = useState('0');
  const [wlanWidth, setWlanWidth] = useState('20');
  const [wlanEnabled, setWlanEnabled] = useState(true);
  const [isSavingWlan, setIsSavingWlan] = useState(false);
  const [wlanModalError, setWlanModalError] = useState<string | null>(null);
  const [wlanModalSuccess, setWlanModalSuccess] = useState<string | null>(null);
  const [deleteSsidConfirm, setDeleteSsidConfirm] = useState<{ instance: number; ssid: string } | null>(null);
  const [isDeletingSsid, setIsDeletingSsid] = useState(false);

  const handleOpenAddSsid = () => {
    setWlanModalMode('create');
    setWlanInstance(null);
    setWlanSsid('');
    setWlanBand('2.4GHz');
    setWlanSecurity('WPA2-PSK');
    setWlanPassword('');
    setShowWlanModalPassword(false);
    setWlanChannel('0');
    setWlanWidth('20');
    setWlanEnabled(true);
    setWlanModalError(null);
    setWlanModalSuccess(null);
    setIsWlanModalOpen(true);
  };

  const handleOpenEditSsid = (iface: any) => {
    setWlanModalMode('edit');
    setWlanInstance(iface.instance);
    setWlanSsid(iface.ssid || '');
    setWlanBand(iface.band === '5GHz' ? '5GHz' : '2.4GHz');
    setWlanSecurity(wifiSecurityName(iface.security) || 'WPA2-PSK');
    setWlanPassword('');
    setShowWlanModalPassword(false);
    setWlanChannel(String(iface.channel != null ? iface.channel : '0'));
    setWlanWidth(String(iface.bandwidthMhz || 0));
    setWlanEnabled(iface.status !== 'Disabled');
    setWlanModalError(null);
    setWlanModalSuccess(null);
    setIsWlanModalOpen(true);
  };

  const handleDuplicateSsid = (iface: any) => {
    setWlanModalMode('create');
    setWlanInstance(null);
    setWlanSsid(`${iface.ssid}_Guest`);
    setWlanBand(iface.band === '5GHz' ? '5GHz' : '2.4GHz');
    setWlanSecurity(wifiSecurityName(iface.security) || 'WPA2-PSK');
    setWlanPassword('');
    setShowWlanModalPassword(false);
    setWlanChannel(String(iface.channel != null ? iface.channel : '0'));
    setWlanWidth(String(iface.bandwidthMhz || 0));
    setWlanEnabled(true);
    setWlanModalError(null);
    setWlanModalSuccess(null);
    setIsWlanModalOpen(true);
  };

  const handleSaveWlanModal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!id) return;
    setIsSavingWlan(true);
    setWlanModalError(null);
    setWlanModalSuccess(null);

    try {
      let res: any;
      if (wlanModalMode === 'create') {
        // Create a new separate SSID without overwriting existing SSIDs
        res = await api.post(`/operator/devices/${id}/wifi/ssid`, {
          ssid: wlanSsid,
          band: wlanBand,
          password: wlanPassword || undefined,
          channel: Number(wlanChannel) || undefined,
          enabled: wlanEnabled,
          bandwidthMhz: Number(wlanWidth) || undefined,
          securityMode: wlanSecurity,
        });
      } else {
        // Editing an existing SSID
        const payload: any = {};
        if (wlanInstance === 1) {
          payload.ssidInstance = wlanInstance;
          payload.wifi24 = {
            ssid: wlanSsid,
            channel: Number(wlanChannel) || undefined,
            enabled: wlanEnabled,
            bandwidthMhz: Number(wlanWidth) || undefined,
            securityMode: wlanSecurity,
          };
          if (wlanPassword) payload.wifi24.password = wlanPassword;
        } else if (wlanBand === '5GHz' && !wlanSsid.toLowerCase().includes('guest_') && (!/guest|iot/i.test(wlanSsid) || Number(wlanInstance) === 5 || Number(wlanInstance) === 2)) {
          payload.ssidInstance = wlanInstance;
          payload.wifi5g = {
            ssid: wlanSsid,
            channel: Number(wlanChannel) || undefined,
            enabled: wlanEnabled,
            bandwidthMhz: Number(wlanWidth) || undefined,
            securityMode: wlanSecurity,
          };
          if (wlanPassword) payload.wifi5g.password = wlanPassword;
        } else {
          payload.ssidInstance = wlanInstance;
          payload.customSsid = {
            ssid: wlanSsid,
            channel: Number(wlanChannel) || undefined,
            enabled: wlanEnabled,
            bandwidthMhz: Number(wlanWidth) || undefined,
            securityMode: wlanSecurity,
          };
          if (wlanPassword) payload.customSsid.password = wlanPassword;
        }
        res = await api.put(`/operator/devices/${id}/configuration`, payload);
      }

      if (res.success) {
        setWlanModalSuccess(`SSID [${wlanSsid}] successfully saved and committed to ONT.`);
        setTimeout(async () => {
          setIsWlanModalOpen(false);
          await fetchWorkspace();
        }, 1000);
      } else {
        setWlanModalError(res.error || 'Failed to save SSID configuration.');
      }
    } catch (err: any) {
      setWlanModalError(err.message || 'Error occurred while saving SSID.');
    } finally {
      setIsSavingWlan(false);
    }
  };

  const handleDeleteSsid = async () => {
    if (!id || !deleteSsidConfirm) return;
    setIsDeletingSsid(true);
    try {
      const inst = deleteSsidConfirm.instance;
      if (inst === 1 || inst === 2 || inst === 5) {
        const payload: any = (inst === 2 || inst === 5)
          ? { wifi5g: { enabled: false } }
          : { wifi24: { enabled: false } };
        must(await api.put(`/operator/devices/${id}/configuration`, payload));
      } else {
        must(await api.delete(`/operator/devices/${id}/wifi/ssid/${inst}`));
      }
      setDeleteSsidConfirm(null);
      await fetchWorkspace();
    } catch (err: any) {
      toast.error(err.message);
    }
    setIsDeletingSsid(false);
  };

  // WAN Profile Management System State
  const [wanModalMode, setWanModalMode] = useState<'create' | 'edit'>('edit');
  const [selectedProfileId, setSelectedProfileId] = useState<string | null>(null);
  const [isSavingWanProfile, setIsSavingWanProfile] = useState(false);
  const [wanProfileSuccessMsg, setWanProfileSuccessMsg] = useState<string | null>(null);
  const [wanProfileErrorMsg, setWanProfileErrorMsg] = useState<string | null>(null);
  const [deleteProfileConfirm, setDeleteProfileConfirm] = useState<{ id: string; name: string } | null>(null);
  const [isDeletingProfile, setIsDeletingProfile] = useState(false);
  const [isCommittingProfile, setIsCommittingProfile] = useState<string | null>(null);
  const [showWanPassword, setShowWanPassword] = useState(false);
  const [showTelemetryPassword, setShowTelemetryPassword] = useState(false);

  // Form Fields State (Accurately Preserving every field)
  const [pName, setPName] = useState('');
  const [pConnectionType, setPConnectionType] = useState<'PPPoE' | 'IPoE_DHCP' | 'Static' | 'Bridge'>('PPPoE');
  const [pPppoeUser, setPPppoeUser] = useState('');
  const [pPppoePass, setPPppoePass] = useState('');
  const [pMtu, setPMtu] = useState('1492');
  const [pVlanEnabled, setPVlanEnabled] = useState(true);
  const [pVlanId, setPVlanId] = useState('');
  const [pVlanPriority, setPVlanPriority] = useState('0');
  const [pNatEnabled, setPNatEnabled] = useState(true);
  const [pFirewallEnabled, setPFirewallEnabled] = useState(true);
  
  // Service Usage State
  const [pServiceUsage, setPServiceUsage] = useState({
    internet: true,
    voip: false,
    tr069: false,
    iptvDhcp: false,
    iptvBridge: false,
    other: false,
  });

  // Port & SSID Bindings State
  const [pWanPorts, setPWanPorts] = useState<string[]>(['WAN1']);
  const [pLanPorts, setPLanPorts] = useState<string[]>(['LAN1', 'LAN2', 'LAN3', 'LAN4']);
  const [pSsidBindings, setPSsidBindings] = useState<string[]>(['2.4GHz SSID-1', '5GHz SSID-1']);

  const getServiceUsageSummary = (prof: any): string => {
    const su = prof.serviceUsage;
    if (!su) return prof.serviceType || 'Internet';
    const list: string[] = [];
    if (su.internet) list.push('Internet');
    if (su.voip) list.push('VoIP');
    if (su.tr069) list.push('TR-069 (ACS)');
    if (su.iptvDhcp) list.push('IPTV (DHCP)');
    if (su.iptvBridge) list.push('IPTV (Bridge)');
    if (su.other) list.push('Other');
    return list.length > 0 ? list.join(', ') : (prof.serviceType || 'Internet');
  };

  const handleOpenAddProfile = () => {
    setWanModalMode('create');
    setSelectedProfileId(null);
    setPName(`INTERNET_WAN_${(workspace?.wan?.profiles?.length || 0) + 1}`);
    setPConnectionType('PPPoE');
    setPPppoeUser('');
    setPPppoePass('');
    setPMtu('1492');
    setPVlanEnabled(true);
    setPVlanId('');
    setPVlanPriority('0');
    setPNatEnabled(true);
    setPFirewallEnabled(true);
    setPServiceUsage({
      internet: true,
      voip: false,
      tr069: false,
      iptvDhcp: false,
      iptvBridge: false,
      other: false,
    });
    setPWanPorts(['WAN1']);
    setPLanPorts(['LAN1', 'LAN2', 'LAN3', 'LAN4']);
    setPSsidBindings(['2.4GHz SSID-1', '5GHz SSID-1']);
    setShowWanPassword(false);
    setWanProfileErrorMsg(null);
    const formEl = document.getElementById('wan-profile-editor-card');
    if (formEl) formEl.scrollIntoView({ behavior: 'smooth' });
  };

  const handleOpenEditProfile = async (profile: any) => {
    setWanModalMode('edit');
    setSelectedProfileId(profile._id || String(profile.index));
    setWanProfileErrorMsg(null);
    
    // Fetch latest fresh profile from backend to ensure 100% saved accuracy
    try {
      if (id && profile._id) {
        const res = await api.getWanProfile(id, profile._id);
        if (res.success && res.profile) {
          profile = res.profile;
        }
      }
    } catch (_) {}

    // Populate every field from saved state without default overrides
    setPName(profile.name || 'WAN_Profile');
    setPConnectionType(profile.connectionType || 'PPPoE');
    setPPppoeUser(profile.pppoeUsername || '');
    setPPppoePass(''); // Blank preserves existing secret
    setPMtu(String(profile.mtu || 1492));
    setPVlanEnabled(profile.vlanEnabled !== undefined ? profile.vlanEnabled : true);
    setPVlanId(vlanInput(profile));
    setPVlanPriority(String(profile.vlanPriority8021p !== undefined ? profile.vlanPriority8021p : 0));
    setPNatEnabled(profile.natEnabled !== undefined ? profile.natEnabled : true);
    setPFirewallEnabled(profile.firewallEnabled !== undefined ? profile.firewallEnabled : true);
    
    // Restore exact Service Usage checkboxes
    setPServiceUsage({
      internet: profile.serviceUsage?.internet ?? (profile.serviceType === 'INTERNET' || !profile.serviceType),
      voip: profile.serviceUsage?.voip ?? (profile.serviceType === 'VOIP'),
      tr069: profile.serviceUsage?.tr069 ?? (profile.serviceType === 'TR069'),
      iptvDhcp: profile.serviceUsage?.iptvDhcp ?? (profile.serviceType === 'IPTV'),
      iptvBridge: profile.serviceUsage?.iptvBridge ?? false,
      other: profile.serviceUsage?.other ?? false,
    });

    // Restore exact Port & SSID Bindings
    setPWanPorts(Array.isArray(profile.wanPortBindings) && profile.wanPortBindings.length > 0 ? profile.wanPortBindings : ['WAN1']);
    const hwLanDefault = Array.isArray(workspace?.wan?.availableLanPorts) && workspace.wan.availableLanPorts.length > 0
      ? workspace.wan.availableLanPorts.map((p: any) => p.id)
      : ['LAN1', 'LAN2'];
    setPLanPorts(Array.isArray(profile.lanPortBindings) && profile.lanPortBindings.length > 0 ? profile.lanPortBindings : hwLanDefault);
    setPSsidBindings(Array.isArray(profile.ssidBindings) && profile.ssidBindings.length > 0 ? profile.ssidBindings : ['2.4GHz SSID-1', '5GHz SSID-1']);
    setShowWanPassword(false);
    const formEl = document.getElementById('wan-profile-editor-card');
    if (formEl) formEl.scrollIntoView({ behavior: 'smooth' });
  };

  useEffect(() => {
    if (workspace?.wan?.profiles?.length > 0 && !selectedProfileId && wanModalMode !== 'create') {
      handleOpenEditProfile(workspace.wan.profiles[0]);
    }
  }, [workspace]);

  const handleDuplicateProfile = async (profile: any) => {
    if (!id) return;
    try {
      const pId = profile._id || String(profile.index);
      const res = await api.duplicateWanProfile(id, pId);
      if (res.success && res.profile) {
        setWanProfileSuccessMsg(`✅ Succeeded: Profile duplicated as [${res.profile.name}]. Opening in edit mode.`);
        await fetchWorkspace();
        handleOpenEditProfile(res.profile);
      } else {
        setWanProfileErrorMsg(`❌ Duplicate failed: ${res.error || res.message}`);
      }
    } catch (err: any) {
      setWanProfileErrorMsg(`❌ Duplicate error: ${err.message}`);
    }
  };

  const handleDeleteProfile = async () => {
    if (!id || !deleteProfileConfirm) return;
    setIsDeletingProfile(true);
    try {
      const res = await api.deleteWanProfile(id, deleteProfileConfirm.id);
      if (res.success) {
        setWanProfileSuccessMsg(`⏳ Succeeded: Profile [${deleteProfileConfirm.name}] deleted from DB and disable command queued for ONT.`);
        setDeleteProfileConfirm(null);
        if (res.commandId) {
          start30sCommandTracking(res.commandId, `Disabling WAN Profile [${deleteProfileConfirm.name}] on physical ONT...`);
        }
        await fetchWorkspace();
        setTimeout(() => setWanProfileSuccessMsg(null), 5000);
      } else {
        setWanProfileErrorMsg(`❌ Delete failed: ${res.error || res.message}`);
      }
    } catch (err: any) {
      setWanProfileErrorMsg(`❌ Delete error: ${err.message}`);
    } finally {
      setIsDeletingProfile(false);
    }
  };

  const handleCommitProfile = async (profile: any) => {
    if (!id) return;
    const pId = profile._id || String(profile.index);
    setIsCommittingProfile(pId);
    try {
      const res = await api.commitWanProfile(id, pId);
      if (res.success) {
        setWanProfileSuccessMsg(`⏳ Queued: Profile [${profile.name}] queued for physical ONT delivery via TR-069. Awaiting verification...`);
        if (res.commandId) {
          start30sCommandTracking(res.commandId, `Pushing WAN Profile [${profile.name}] to ONT via TR-069...`);
        }
        await fetchWorkspace();
        setTimeout(() => setWanProfileSuccessMsg(null), 6000);
      } else {
        setWanProfileErrorMsg(`❌ Commit failed: ${res.error || res.message}`);
      }
    } catch (err: any) {
      setWanProfileErrorMsg(`❌ Commit error: ${err.message}`);
    } finally {
      setIsCommittingProfile(null);
    }
  };

  const handleSaveProfileForm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!id) return;

    if (!pName.trim()) {
      setWanProfileErrorMsg('Profile name is required.');
      return;
    }
    if (pVlanEnabled) {
      if (!isVlanInputValid(pVlanId)) {
        setWanProfileErrorMsg('Enter a VLAN between 1 and 4094, or leave it blank to keep what the router has.');
        return;
      }
    }
    if (pWanPorts.length === 0) {
      setWanProfileErrorMsg('Please select at least one WAN port binding (e.g. WAN1).');
      return;
    }

    setIsSavingWanProfile(true);
    setWanProfileErrorMsg(null);

    const payload: any = {
      name: pName.trim(),
      connectionType: pConnectionType,
      serviceUsage: pServiceUsage,
      ...vlanFields(pVlanId, pVlanEnabled ? 'TAG' : 'UNTAG'),
      vlanPriority8021p: pVlanEnabled ? parseInt(pVlanPriority, 10) : 0,
      mtu: parseInt(pMtu, 10) || 1492,
      natEnabled: pNatEnabled,
      firewallEnabled: pFirewallEnabled,
      wanPortBindings: pWanPorts,
      lanPortBindings: pLanPorts,
      ssidBindings: pSsidBindings,
      pppoeUsername: pPppoeUser.trim(),
    };

    if (pPppoePass) {
      payload.pppoePassword = pPppoePass;
    }

    try {
      let res: any;
      if (wanModalMode === 'create') {
        res = await api.createWanProfile(id, payload);
      } else if (selectedProfileId) {
        res = await api.updateWanProfile(id, selectedProfileId, payload);
      }

      if (res && res.success) {
        const isQueued = res.status === 'SAVED_AND_QUEUED' || res.commandId;
        setWanProfileSuccessMsg(
          isQueued
            ? `⏳ Succeeded: Profile [${pName}] saved and queued for TR-069 delivery to physical ONT. Awaiting verification.`
            : `✅ Succeeded: Profile [${pName}] ${wanModalMode === 'create' ? 'created' : 'updated'}.`
        );
        if (res.commandId) {
          start30sCommandTracking(res.commandId, `Applying WAN Profile [${pName}] on ONT...`);
        }
        await fetchWorkspace();
        if (res.profile) {
          handleOpenEditProfile(res.profile);
        }
        setTimeout(() => setWanProfileSuccessMsg(null), 6000);
      } else {
        setWanProfileErrorMsg(`❌ Error: ${res?.error || res?.message || 'Failed to save WAN profile'}`);
      }
    } catch (err: any) {
      setWanProfileErrorMsg(`❌ Error: ${err.message}`);
    } finally {
      setIsSavingWanProfile(false);
    }
  };

  const handleSummonDevice = async () => {
    if (!id) return;
    setIsSummoning(true);
    setSummonSuccess(null);
    const startTimestamp = performance.now();
    try {
      const res = await api.summonDevice(id);
      const elapsedMs = Math.round(performance.now() - startTimestamp);
      const elapsedSec = (elapsedMs / 1000).toFixed(2);
      if (res.success) {
        setSummonSuccess(`✅ Succeeded: ONT Summoned & Live Poll Queued in ${elapsedSec}s (${elapsedMs} ms) at ${new Date().toLocaleTimeString()}.`);
        if (res.commandId) {
          start30sCommandTracking(res.commandId, 'Summoning ONT & synchronizing live parameters...');
        }
        await fetchWorkspace();
        setTimeout(() => setSummonSuccess(null), 6000);
      } else {
        setSummonSuccess(`❌ Failed: ${res.error || res.message || 'CPE Connection Request unreachable / timed out'}`);
        setTimeout(() => setSummonSuccess(null), 8000);
      }
    } catch (err: any) {
      setSummonSuccess(`❌ Failed: ${err.message}`);
      setTimeout(() => setSummonSuccess(null), 8000);
    } finally {
      setIsSummoning(false);
    }
  };

  const handleUpdatePeriodicInform = async (targetIntervalSec: number) => {
    if (!id) return;
    setIsUpdatingInterval(true);
    setSummonSuccess(null);
    try {
      const res = await api.setPeriodicInformInterval(id, targetIntervalSec, true);
      if (res.success) {
        setSelectedInformInterval(targetIntervalSec);
        setSummonSuccess(`✅ ${res.message}`);
        if (res.commandId) {
          start30sCommandTracking(res.commandId, `Setting Periodic Inform to ${targetIntervalSec}s & opening live session...`);
        }
        await fetchWorkspace();
        setTimeout(() => setSummonSuccess(null), 6000);
      } else {
        setSummonSuccess(`❌ Failed: ${res.error || 'Could not update Periodic Inform interval'}`);
        setTimeout(() => setSummonSuccess(null), 7000);
      }
    } catch (err: any) {
      setSummonSuccess(`❌ Failed: ${err.message}`);
      setTimeout(() => setSummonSuccess(null), 7000);
    } finally {
      setIsUpdatingInterval(false);
    }
  };

  // Fetch Parameters State
  const [isFetchingParams, setIsFetchingParams] = useState(false);
  const [fetchParamsMsg, setFetchParamsMsg] = useState<string | null>(null);

  const handleFetchParameters = async () => {
    if (!id) return;
    setIsFetchingParams(true);
    setFetchParamsMsg(null);
    const start = performance.now();
    try {
      const summonRes = await api.summonDevice(id);
      const refreshRes = await api.post(`/operator/devices/${id}/refresh-telemetry`, { force: true });
      const elapsedMs = Math.round(performance.now() - start);
      const elapsedSec = (elapsedMs / 1000).toFixed(2);
      if (refreshRes?.commandId) {
        start30sCommandTracking(refreshRes.commandId, 'Syncing WAN, Wi-Fi & device parameters within 30s window...');
      }
      if (summonRes.success || refreshRes.success) {
        setFetchParamsMsg(`✅ 30s Live Refresh Started (${elapsedSec}s). Polling ONT response via TR-069...`);
        await fetchWorkspace();
        setTimeout(() => setFetchParamsMsg(null), 6000);
      } else {
        setFetchParamsMsg(`❌ Failed: ${summonRes.error || refreshRes.error || 'Failed to fetch parameters'}`);
      }
    } catch (err: any) {
      setFetchParamsMsg(`❌ Failed: ${err.message}`);
    } finally {
      setIsFetchingParams(false);
    }
  };

  const handleScanNeighborWiFi = async () => {
    if (!id) return;
    setSurveyScanning(true);
    setSurveyMessage(null);
    try {
      const res = await api.scanNeighborWiFi(id);
      if (res.success) {
        setSurveyMessage(res.message || 'RF Neighbor Wi-Fi survey completed and updated.');
        await fetchWorkspace(id, true);
        if (res.supported !== false) {
          setTimeout(() => setSurveyMessage(null), 5000);
        }
      } else {
        setSurveyMessage(res.error || 'Unable to run RF Neighbor Wi-Fi survey.');
      }
    } catch (err: any) {
      setSurveyMessage(`Scan error: ${err.message}`);
    } finally {
      setSurveyScanning(false);
    }
  };

  const handleDeleteDevice = async () => {
    if (!id) return;
    setIsDeleting(true);
    try {
      const res = must(await api.deleteDevice(id));
      if (res.success) {
        navigate('/operator/devices');
      }
    } catch (err: any) {
      toast.error(err.message);
    }
    setIsDeleting(false);
  };

  useEffect(() => {
    const initialSec = workspace?.sessionTracker?.secondsUntilNextInform;
    if (initialSec == null || Number.isNaN(Number(initialSec))) {
      setLiveCountdownSec(null);
      return;
    }
    setLiveCountdownSec(Math.max(0, Number(initialSec)));
    const timer = setInterval(() => {
      setLiveCountdownSec((prev) => {
        if (prev === null) return null;
        if (prev <= 0) return Number(workspace?.sessionTracker?.periodicIntervalSeconds || 300);
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(timer);
  }, [workspace?.sessionTracker?.secondsUntilNextInform, workspace?.sessionTracker?.periodicIntervalSeconds]);

  const formatCountdownMMSS = (sec: number | null): string => {
    if (sec === null || !Number.isFinite(sec)) return '00:00s';
    const clamped = Math.max(0, Math.floor(sec));
    const mins = Math.floor(clamped / 60);
    const rem = clamped % 60;
    return `${String(mins).padStart(2, '0')}:${String(rem).padStart(2, '0')}s`;
  };

  const handleExportAudit = () => {
    if (!workspace) return;
    const exportPayload = {
      exportedAt: new Date().toISOString(),
      serialNumber: workspace.header?.serialNumber,
      header: workspace.header,
      optical: workspace.optical,
      hardware: workspace.hardware,
      wan: workspace.wan,
      wifi: workspace.wifi,
      connectedDevices: workspace.connectedDevices,
      diagnostics: workspace.diagnostics,
      auditLogs: workspace.auditLogs,
      logs: workspace.logs,
      queue: workspace.queue,
    };
    const blob = new Blob([JSON.stringify(exportPayload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${workspace.header?.serialNumber || 'ont'}-noc-audit.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const quickPingAbort = useRef<AbortController | null>(null);
  useEffect(() => () => quickPingAbort.current?.abort(), []);
  const lastPing = (Array.isArray(workspace?.diagnostics) ? workspace.diagnostics : []).find((d: any) => d.type === 'ping' && d.source === 'router');
  const handleQuickPingOverview = async () => {
    if (!id) return;
    const ctrl = new AbortController();
    quickPingAbort.current = ctrl;
    setQuickPingRunning(true);
    try {
      const test = await runRouterTest(id, { type: 'ping', targetHost: '8.8.8.8' }, () => {}, ctrl.signal);
      if (ctrl.signal.aborted) return;
      const r = test.result;
      setPendingToast({
        type: r?.success ? 'success' : 'warning',
        message: r?.success
          ? `The router reached 8.8.8.8 in ${r.latencyAvgMs ?? '?'} ms`
          : r?.rawOutput || test.message || 'The router has not answered yet. The result will appear under Diagnostics.',
      });
      await fetchWorkspace(id, true);
    } catch (err: any) {
      if (!ctrl.signal.aborted) setPendingToast({ type: 'warning', message: err.message || 'The test could not be started.' });
    } finally {
      if (!ctrl.signal.aborted) setQuickPingRunning(false);
    }
  };

  useEffect(() => {
    if (activeTab === 'queue' && tasksSubView === 'firmware' && firmwaresList.length === 0) {
      api.get('/operator/firmware').then((res: any) => {
        if (res?.success && Array.isArray(res.firmwares)) {
          setFirmwaresList(res.firmwares);
          if (res.firmwares[0]?._id) setSelectedFirmwareId(res.firmwares[0]._id);
        }
      }).catch(() => {});
    }
  }, [activeTab, tasksSubView]);

  const handleDeployFirmware = async () => {
    if (!id || !selectedFirmwareId) return;
    setIsDeployingFirmware(true);
    setFirmwareDeployMsg(null);
    try {
      const res: any = await api.post('/operator/firmware/deploy', {
        deviceId: id,
        firmwareId: selectedFirmwareId,
      });
      if (res?.success) {
        setFirmwareDeployMsg(`Firmware upgrade dispatched (${res.message || 'Queued via TR-069 Download'})`);
        if (res.command?._id) {
          start30sCommandTracking(res.command._id, 'Deploying TR-069 <cwmp:Download> firmware image...');
        }
        await fetchWorkspace(id, true);
      } else {
        setFirmwareDeployMsg(res?.error || res?.message || 'Firmware safety check prevented deployment.');
      }
    } catch (err: any) {
      setFirmwareDeployMsg(err?.message || 'Error deploying firmware.');
    } finally {
      setIsDeployingFirmware(false);
    }
  };

  const isOnline = workspace?.header?.status === 'online';
  const pendingCmdCount = workspace?.queue?.filter((q: any) => q.status === 'pending' || q.status === 'sending').length || 0;
  const activeClientsCount = (workspace?.connectedDevices || []).filter(
    (c: any) => c.connected !== false && c.active !== false && c.status !== 'Offline'
  ).length;

  const busyWithRouter = !isOnline || workspace?.activeCommand?.exists || isSummoning || isFetchingParams || isRefreshing || isOverlayActive;
  const offlineWhy = (() => {
    const r = workspace?.livenessInfo?.offlineReason || workspace?.header?.offlineReason;
    if (!r) return '';
    if (r === 'OPTICAL_LOS') return 'No light on the fibre';
    if (r === 'DYING_GASP') return 'Power went off';
    if (r === 'NEVER_REPORTED') return 'Has never connected';
    if (r === 'MISSED_PERIODIC_INFORM') return 'Stopped answering';
    return String(r).replace(/_/g, ' ').toLowerCase();
  })();

  const tabs = [
    { id: 'analysis', label: 'Overview', icon: Home },
    { id: 'wan', label: 'Internet', icon: Globe },
    { id: 'wifi', label: 'Wi-Fi', icon: Wifi },
    { id: 'voice', label: 'Phone', icon: Phone },
    { id: 'connected', label: 'Devices', icon: Monitor, count: activeClientsCount },
    { id: 'diagnostics', label: 'Tests', icon: Zap },
    { id: 'logs', label: 'History', icon: FileText },
    { id: 'queue', label: 'Tasks and firmware', icon: ListOrdered, ...(pendingCmdCount > 0 ? { count: pendingCmdCount } : {}) },
  ];

  return (
    <Shell
      portalType="operator"
      title="Router"
      breadcrumbs={[
        { label: 'Routers', href: '/operator/devices' },
        { label: workspace?.header?.serialNumber || 'Router' },
      ]}
    >
      <StateWrapper isLoading={isLoading && !workspace} hasData={Boolean(workspace)} error={error} onRetry={() => fetchWorkspace(id, false)}>
        {workspace && (
          <div className="space-y-5">
            {/* Which router, whose, and is it working */}
            <div className="rounded-xl border border-slate-200 bg-white">
              <div className="flex flex-col gap-4 p-5 lg:flex-row lg:items-center lg:justify-between">
                <div className="flex min-w-0 items-center gap-4">
                  <BrandLogo size="lg" vendor={workspace.header.vendor} model={workspace.header.model} serial={workspace.header.serialNumber} className="max-sm:h-12 max-sm:w-24" />
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                      <h2 className="text-lg font-semibold text-slate-900">{workspace.header.model}</h2>
                      <Badge variant={isOnline ? 'success' : 'danger'} dot>{isOnline ? 'Online' : 'Offline'}</Badge>
                      {!isOnline && offlineWhy && <span className="text-sm text-rose-700">{offlineWhy}</span>}
                      {(isSummoning || isUpdatingInterval) ? (
                        <Badge variant="warning" dot>Connecting</Badge>
                      ) : (workspace.sessionTracker?.isSessionActive || workspace.sessionTracker?.isSessionOpened) ? (
                        <Badge variant="info" dot>Talking to the server now</Badge>
                      ) : null}
                    </div>
                    <p className="mt-1 flex flex-wrap items-center gap-x-2 text-sm text-slate-600">
                      <span className="font-medium text-slate-900">{workspace.header.serialNumber}</span>
                      <button
                        type="button"
                        onClick={() => {
                          navigator.clipboard.writeText(workspace.header.serialNumber || '');
                          setSerialCopied(true);
                          setTimeout(() => setSerialCopied(false), 1800);
                        }}
                        className="rounded p-1 text-slate-500 hover:bg-slate-100 hover:text-slate-900"
                        title="Copy serial number"
                        aria-label="Copy serial number"
                      >
                        {serialCopied ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                      </button>
                      <span aria-hidden>·</span>
                      {workspace.location?.customerId ? (
                        <button type="button" onClick={() => navigate(`/operator/customers/${workspace.location.customerId}`)} className="font-medium text-brand-700 hover:underline">
                          {workspace.location.subscriberName}
                        </button>
                      ) : (
                        <span>No customer linked</span>
                      )}
                    </p>
                  </div>
                </div>

                <div className="relative flex flex-wrap items-center gap-2">
                  {workspace.activeCommand?.exists && (
                    <span className="flex items-center gap-1.5 text-sm text-slate-600">
                      <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                      {commandName(workspace.activeCommand.action)}
                    </span>
                  )}
                  <Button size="sm" variant="secondary" onClick={() => setActionConfirm({ action: 'reboot', label: 'Restart router', danger: false })} disabled={!isOnline}>
                    <RotateCcw className="w-3.5 h-3.5 mr-1.5" />
                    <span>Restart</span>
                  </Button>
                  <Button size="sm" variant="primary" onClick={handleRefreshTelemetry} isLoading={isRefreshing || isFetchingParams} disabled={busyWithRouter} title="Get the newest details from the router (up to 30 seconds)">
                    <RefreshCw className="w-3.5 h-3.5 mr-1.5" />
                    <span>Read router</span>
                  </Button>
                  <div className="relative">
                    <button
                      type="button"
                      onClick={() => setOverflowMenuOpen((v) => !v)}
                      className="rounded-lg border border-slate-300 bg-white p-2 text-slate-700 hover:bg-slate-50"
                      aria-label="More actions"
                      aria-expanded={overflowMenuOpen}
                    >
                      <MoreHorizontal className="w-4 h-4" />
                    </button>
                    {overflowMenuOpen && (
                      <div className="absolute right-0 z-40 mt-1.5 w-60 rounded-xl border border-slate-200 bg-white py-1 text-sm shadow-elevated max-lg:left-0 max-lg:right-auto">
                        <button
                          type="button"
                          onClick={() => {
                            setOverflowMenuOpen(false);
                            handleSummonDevice();
                          }}
                          disabled={busyWithRouter}
                          className="w-full px-3.5 py-2.5 text-left text-slate-900 hover:bg-slate-50 flex items-center space-x-2 disabled:opacity-40"
                        >
                          <Zap className="w-3.5 h-3.5 text-slate-600" />
                          <span>Ask router to connect now</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setOverflowMenuOpen(false);
                            setWanDrawerProfile((workspace.wan?.profiles || [])[0] || null);
                            setWanDrawerOpen(true);
                          }}
                          className="w-full px-3.5 py-2.5 text-left text-slate-900 hover:bg-slate-50 flex items-center space-x-2"
                        >
                          <Globe className="w-3.5 h-3.5 text-slate-600" />
                          <span>Quick edit of internet</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setOverflowMenuOpen(false);
                            handleExportAudit();
                          }}
                          className="w-full px-3.5 py-2.5 text-left text-slate-900 hover:bg-slate-50 flex items-center space-x-2"
                          title="All details of this router in one file"
                        >
                          <Download className="w-3.5 h-3.5 text-slate-600" />
                          <span>Download full report</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setOverflowMenuOpen(false);
                            handleFetchParameters();
                          }}
                          disabled={!isOnline}
                          className="w-full px-3.5 py-2.5 text-left text-slate-900 hover:bg-slate-50 flex items-center space-x-2 disabled:opacity-40"
                        >
                          <Cpu className="w-3.5 h-3.5 text-brand-600" />
                          <span>Read all settings</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setOverflowMenuOpen(false);
                            handleOpenEditConfig();
                          }}
                          disabled={!isOnline}
                          className="w-full px-3.5 py-2.5 text-left text-slate-900 hover:bg-slate-50 flex items-center space-x-2 disabled:opacity-40"
                        >
                          <Edit3 className="w-3.5 h-3.5 text-slate-600" />
                          <span>Quick Wi-Fi and internet</span>
                        </button>
                        <div className="my-1 border-t border-slate-100" />
                        <button
                          type="button"
                          onClick={() => {
                            setOverflowMenuOpen(false);
                            setActionConfirm({ action: 'reboot', label: 'Restart router', danger: false });
                          }}
                          disabled={!isOnline}
                          className="w-full px-3.5 py-2.5 text-left text-slate-900 hover:bg-slate-50 flex items-center space-x-2 disabled:opacity-40"
                        >
                          <RotateCcw className="w-3.5 h-3.5 text-amber-600" />
                          <span>Restart router</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setOverflowMenuOpen(false);
                            setActionConfirm({ action: 'reset', label: 'Factory reset', danger: true });
                          }}
                          disabled={!isOnline}
                          className="w-full px-3.5 py-2.5 text-left text-rose-700 hover:bg-rose-50 flex items-center space-x-2 disabled:opacity-40"
                        >
                          <AlertTriangle className="w-3.5 h-3.5" />
                          <span>Factory reset</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setOverflowMenuOpen(false);
                            setDeleteConfirmOpen(true);
                          }}
                          className="w-full px-3.5 py-2.5 text-left text-rose-700 hover:bg-rose-50 flex items-center space-x-2 font-semibold"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          <span>Delete router</span>
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              </div>

              <dl className="grid grid-cols-2 gap-px border-t border-slate-200 bg-slate-200 md:grid-cols-3 xl:grid-cols-6">
                {[
                  { k: 'Fibre signal', v: workspace.optical?.rxPowerDbm != null ? `${Number(workspace.optical.rxPowerDbm).toFixed(1)} dBm` : 'Not reported',
                    bad: workspace.optical?.rxPowerDbm != null && workspace.optical.rxPowerDbm < -27 },
                  { k: 'Internet IP', v: workspace.header.wanIp && workspace.header.wanIp !== 'Unassigned' ? workspace.header.wanIp : 'None', bad: isOnline && (!workspace.header.wanIp || workspace.header.wanIp === 'Unassigned') },
                  { k: 'Internet VLAN', v: vlanLabel(workspace.wan) },
                  { k: 'Devices connected', v: String(activeClientsCount) },
                  { k: 'Running for', v: workspace.header.uptime && workspace.header.uptime !== 'N/A' ? workspace.header.uptime : 'Not reported' },
                  { k: 'Last check-in', v: workspace.header.lastInform ? new Date(workspace.header.lastInform).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' }) : 'Never' },
                ].map((f, i, all) => (
                  <div key={f.k} className={`bg-white px-5 py-3 ${i >= all.length - 2 ? 'xl:last:rounded-br-xl' : ''} ${i === 0 ? 'xl:rounded-bl-xl' : ''}`}>
                    <dt className="text-xs text-slate-500">{f.k}</dt>
                    <dd className={`mt-0.5 break-words text-sm font-semibold ${f.bad ? 'text-rose-700' : 'text-slate-900'}`}>{f.v}</dd>
                  </div>
                ))}
              </dl>

              {(isOverlayActive || isSummoning || isUpdatingInterval || workspace.activeCommand?.exists) && (
                <div className="border-t border-slate-200 px-5 py-3" role="status">
                  <div className="flex justify-between text-xs text-slate-600">
                    <span>{overlayTitle || 'Working with the router…'}</span>
                    {isOverlayActive && <span>{overlaySecondsLeft} s</span>}
                  </div>
                  <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
                    <div className="h-full rounded-full bg-brand-600 transition-all duration-500" style={{ width: isOverlayActive ? `${Math.max(8, Math.round(((30 - overlaySecondsLeft) / 30) * 100))}%` : '65%' }} />
                  </div>
                </div>
              )}

              <details className="group border-t border-slate-200">
                <summary className="flex cursor-pointer list-none flex-wrap items-center justify-between gap-2 px-5 py-2.5 text-sm text-slate-600 hover:bg-slate-50 [&::-webkit-details-marker]:hidden">
                  <span>
                    Connection to the server: {isOnline
                      ? `next check-in in ${formatCountdownMMSS(liveCountdownSec ?? workspace.sessionTracker?.secondsUntilNextInform ?? null)}`
                      : `last seen ${workspace.sessionTracker?.lastInformAt ? new Date(workspace.sessionTracker.lastInformAt).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' }) : 'never'}`}
                  </span>
                  <ChevronDown className="h-4 w-4 transition-transform group-open:rotate-180" />
                </summary>
                <div className="space-y-3 px-5 pb-4 pt-1 text-sm">
                  <div className="flex flex-wrap items-center gap-3">
                    <span className="text-slate-600">Check in every</span>
                  <div className="flex items-center space-x-1.5 px-2.5 py-1 bg-slate-50 border border-slate-200 rounded-xl">
                    <select
                      value={selectedInformInterval}
                      onChange={(e) => setSelectedInformInterval(Number(e.target.value))}
                      className="text-xs font-semibold text-slate-900 bg-transparent focus:outline-none"
                      aria-label="Check in every"
                    >
                      <option value={30}>30 seconds</option>
                      <option value={60}>1 minute</option>
                      <option value={300}>5 minutes</option>
                      <option value={900}>15 minutes</option>
                    </select>
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() => handleUpdatePeriodicInform(selectedInformInterval)}
                      isLoading={isUpdatingInterval}
                      disabled={!isOnline || isUpdatingInterval}
                      className="text-xs px-2 py-1"
                    >
                      Apply
                    </Button>
                  </div>

                  {cwmpStats && [
                    { k: 'primary', label: 'Address 1 (port 9090)', url: cwmpStats.port9090CwmpUrl, cls: 'bg-emerald-50 border-emerald-200 text-emerald-800' },
                    { k: 'legacy', label: 'Address 2 (port 7547)', url: cwmpStats.port7547CwmpUrl, cls: 'bg-slate-50 border-slate-200 text-slate-700' },
                  ].filter((ep) => Boolean(ep.url)).map((ep) => (
                    <button
                      key={ep.k}
                      type="button"
                      onClick={() => {
                        navigator.clipboard.writeText(ep.url);
                        setCopiedCwmpUrl(ep.k);
                        setTimeout(() => setCopiedCwmpUrl(null), 1800);
                      }}
                      title={`Copy ${ep.url}`}
                      className={`inline-flex items-center space-x-1.5 px-2.5 py-1.5 rounded-lg border text-xs hover:opacity-85 transition ${ep.cls}`}
                    >
                      <span className="font-semibold">{ep.label}</span>
                      {copiedCwmpUrl === ep.k ? <Check className="w-3 h-3 text-emerald-600" /> : <Copy className="w-3 h-3 opacity-70" />}
                    </button>
                  ))}
                  </div>
                  <p className="flex flex-wrap gap-x-5 gap-y-1 text-xs text-slate-600">
                    <span>Protocol: {workspace.header.protocol}{workspace.header?.cwmpNamespace ? ` (${workspace.header.cwmpNamespace.split(':').pop()})` : ''}</span>
                    <span>Now set to every {workspace.sessionTracker?.periodicIntervalSeconds || 300} seconds</span>
                    {workspace.cachedReport && (
                      <>
                        <span>Settings last read: {workspace.cachedReport.lastSyncAt ? new Date(workspace.cachedReport.lastSyncAt).toLocaleString('en-IN') : 'not yet'}</span>
                        <span>{workspace.cachedReport.rawParametersCount || 0} settings known</span>
                        {workspace.cachedReport.stale && <span className="text-amber-800">Old: press “Read router”</span>}
                      </>
                    )}
                    {workspace.location?.oltName && !/NOT ASSIGNED|Unmapped/i.test(workspace.location.oltName) && <span>OLT: {workspace.location.oltName} {/NOT ASSIGNED/i.test(workspace.location.ponPort || '') ? '' : workspace.location.ponPort}</span>}
                  </p>
                </div>
              </details>
            </div>

            {!isOnline && <Note tone="warn">The router is offline, so its settings cannot be changed now. Everything below is what it last sent.</Note>}

            {/* Pending Notifications & Toasts */}
            {pendingToast && (
              <div className={`p-4 rounded-xl border flex items-center justify-between text-xs font-semibold animate-fadeIn ${
                pendingToast.type === 'success'
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                  : pendingToast.type === 'warning'
                  ? 'bg-amber-50 border-amber-200 text-amber-900'
                  : 'bg-brand-50 border-brand-200 text-brand-900'
              }`}>
                <div className="flex items-center space-x-2.5">
                  {pendingToast.type === 'success' ? (
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                  ) : (
                    <Info className="w-4 h-4 text-brand-600 shrink-0" />
                  )}
                  <span>{pendingToast.message}</span>
                </div>
                <button onClick={() => setPendingToast(null)} className="text-slate-400 hover:text-slate-600 p-1">
                  <X className="w-4 h-4" />
                </button>
              </div>
            )}

            {summonSuccess && (
              <div className="p-3.5 bg-emerald-50 border border-emerald-200 rounded-xl text-xs font-semibold text-emerald-800 flex items-center space-x-2 animate-fadeIn">
                <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
                <span>{summonSuccess}</span>
              </div>
            )}

            {fetchParamsMsg && (
              <div className="p-3.5 bg-[#EEF2FF] border border-[#C7D2FE] rounded-xl text-xs font-semibold text-[#3730A3] flex items-center space-x-2 animate-fadeIn">
                <CheckCircle2 className="w-4 h-4 text-[#4F46E5] shrink-0" />
                <span>{fetchParamsMsg}</span>
              </div>
            )}

            <Tabs tabs={tabs} activeTab={activeTab === 'signal_map' || activeTab === 'survey' ? 'connected' : activeTab} onChange={(key) => setActiveTab(key as TabType)} />

            {/* TAB CONTENT 1: ANALYSIS */}
            {activeTab === 'analysis' && (
              <div className="space-y-5">
                <ProblemCheck kind="device" id={id || ''} refreshKey={workspace.header?.lastInform} />
                {/* 1. Hardware Identity Card (Front-Panel LED Illustration + SLA Gauge + Identity) */}
                <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
                  <div className="xl:col-span-8 bg-white border border-slate-200 rounded-xl p-6 shadow-card space-y-5">
                    <div className="flex items-center justify-between border-b border-slate-200 pb-3">
                      <h3 className="text-xs font-semibold text-slate-900">
                        Router and its lights
                      </h3>
                      <span className="text-xs font-mono text-slate-500">{workspace.header.dataModel}</span>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-5 gap-6 items-center">
                      <div className="md:col-span-2 flex flex-col items-center space-y-3">
                        <div className="flex w-full flex-col items-center gap-3 rounded-xl border border-slate-200 bg-white px-4 py-6">
                          <BrandLogo size="xl" vendor={workspace.header.vendor} model={workspace.header.model} serial={workspace.header.serialNumber} className="border-0" />
                          <span className="text-center text-sm text-slate-600">{workspace.header.model}</span>
                        </div>

                        {/* Front-Panel Labeled LED Strip */}
                        <div className="w-full px-3 py-2 bg-slate-900 rounded-xl border border-slate-800 grid grid-cols-6 gap-1 text-center">
                          {[
                            { name: 'PWR', ok: isOnline },
                            { name: 'PON', ok: isOnline && (workspace.optical?.rxPowerDbm == null || workspace.optical.rxPowerDbm > -29) },
                            { name: 'LOS', ok: false, warn: !isOnline || (workspace.optical?.rxPowerDbm != null && workspace.optical.rxPowerDbm <= -29) },
                            { name: 'NET', ok: isOnline && Boolean(workspace.header?.wanIp && workspace.header.wanIp !== 'Unassigned') },
                            { name: 'WLAN', ok: isOnline && (workspace.wifi?.band24?.status === 'Active' || workspace.wifi?.band5g?.status === 'Active') },
                            { name: 'LAN', ok: isOnline && activeClientsCount > 0 },
                          ].map((led) => (
                            <div key={led.name} className="flex flex-col items-center space-y-1">
                              <span
                                className={`w-2 h-2 rounded-full ${
                                  led.warn
                                    ? 'bg-rose-500 animate-pulse shadow-[0_0_6px_#F43F5E]'
                                    : led.ok
                                    ? 'bg-emerald-400 shadow-[0_0_6px_#34D399]'
                                    : 'bg-slate-600'
                                }`}
                              />
                              <span className="text-2xs font-mono text-slate-300 font-semibold">{led.name}</span>
                            </div>
                          ))}
                        </div>
                      </div>

                      <div className="md:col-span-3 grid grid-cols-2 gap-y-4 gap-x-5 text-xs tabular-nums">
                        <div>
                          <span className="text-slate-500 block mb-0.5">Serial Number</span>
                          <span className="font-mono font-semibold text-slate-900">{workspace.header.serialNumber}</span>
                        </div>
                        <div>
                          <span className="text-slate-500 block mb-0.5">Maker and model</span>
                          <span className="font-semibold text-slate-900">{workspace.header.vendor} {workspace.header.model}</span>
                        </div>
                        <div>
                          <span className="text-slate-500 block mb-0.5">Firmware</span>
                          <span className="font-mono text-slate-900">{workspace.header.firmwareVersion}</span>
                        </div>
                        <div>
                          <span className="text-slate-500 block mb-0.5">Running for</span>
                          <span className="font-mono text-slate-900">{workspace.header.uptime}</span>
                        </div>
                        <div>
                          <span className="text-slate-500 block mb-0.5">Internet IP</span>
                          <span className="font-mono font-semibold text-brand-600">{workspace.header.wanIp}</span>
                        </div>
                        <div>
                          <span className="text-slate-500 block mb-0.5">MAC address</span>
                          <span className="font-mono text-slate-700">{workspace.header.wanMac}</span>
                        </div>
                        <div className="col-span-2">
                          <span className="text-slate-500 block mb-0.5">Last check-in</span>
                          <span className="font-mono text-slate-700">
                            {workspace.header?.lastSeen ? new Date(workspace.header.lastSeen).toLocaleString() : 'Never'}
                          </span>
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Right Device health Card */}
                  <div className="xl:col-span-4 bg-white border border-slate-200 rounded-xl p-6 shadow-card flex flex-col justify-between space-y-4">
                    <div className="flex items-center justify-between border-b border-slate-200 pb-3">
                      <h3 className="text-xs font-semibold text-slate-900">Device health</h3>
                      <Badge variant={isOnline ? 'success' : 'danger'}>{isOnline ? String(workspace.header?.quality || 'No data').replace('INSUFFICIENT_DATA', 'No data') : 'Offline'}</Badge>
                    </div>

                    <CircularGauge score={isOnline ? workspace.ratings?.overallScore ?? null : null} quality={isOnline ? String(workspace.header?.quality ?? 'No data').replace('INSUFFICIENT_DATA', 'No data') : 'Offline'} />

                    <div className="space-y-2.5 text-xs tabular-nums">
                      {[
                        { label: 'Ping', val: workspace.ratings?.pingHealth || 'No data' },
                        { label: 'Fibre signal', val: workspace.ratings?.signalHealth || 'No data' },
                        { label: 'Router load', val: workspace.ratings?.hardwareHealth || 'No data' },
                      ].map((row) => (
                        <div key={row.label} className="space-y-1">
                          <div className="flex justify-between">
                            <span className="text-slate-600 font-medium">{row.label}</span>
                            <span className="font-mono font-semibold text-slate-900">{row.val}</span>
                          </div>
                          <div className="w-full bg-slate-100 h-1.5 rounded-full overflow-hidden">
                            <div className="h-full bg-emerald-500 rounded-full" style={{ width: row.val.includes('%') ? row.val : '0%' }} />
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>

                {/* 2. System & Thermal Telemetry + Active Diagnostics w/ Ping now */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-5 tabular-nums">
                  <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-card space-y-3">
                    <h4 className="text-xs font-semibold text-slate-900 flex items-center space-x-2">
                      <Cpu className="w-4 h-4 text-brand-600" />
                      <span>Processor, memory and heat</span>
                    </h4>
                    <div className="grid grid-cols-3 gap-3">
                      <div className="p-3 bg-slate-50 rounded-xl border border-slate-200">
                        <span className="text-xs text-slate-500 block">Processor</span>
                        <span className="text-base tabular-nums font-semibold text-brand-600 mt-0.5 block">
                          {workspace.hardware?.cpuUsagePercent != null ? `${workspace.hardware.cpuUsagePercent}%` : 'N/A'}
                        </span>
                      </div>
                      <div className="p-3 bg-slate-50 rounded-xl border border-slate-200">
                        <span className="text-xs text-slate-500 block">Memory</span>
                        <span className="text-base tabular-nums font-semibold text-violet-800 mt-0.5 block">
                          {workspace.hardware?.memoryUsagePercent != null ? `${workspace.hardware.memoryUsagePercent}%` : 'N/A'}
                        </span>
                      </div>
                      <div className="p-3 bg-slate-50 rounded-xl border border-slate-200">
                        <span className="text-xs text-slate-500 block">Temperature</span>
                        <span className="text-base tabular-nums font-semibold text-slate-900 mt-0.5 block">
                          {workspace.hardware?.temperatureC != null ? `${workspace.hardware.temperatureC} °C` : 'N/A'}
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-card space-y-3">
                    <div className="flex items-center justify-between">
                      <h4 className="text-xs font-semibold text-slate-900 flex items-center space-x-2">
                        <Activity className="w-4 h-4 text-emerald-600" />
                        <span>Quick test</span>
                      </h4>
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={handleQuickPingOverview}
                        isLoading={quickPingRunning}
                        className="text-xs px-2.5 py-1"
                      >
                        <Play className="w-3 h-3 mr-1 text-brand-600" />
                        <span>Ping now</span>
                      </Button>
                    </div>
                    <div className="grid grid-cols-3 gap-3">
                      <div className="p-3 bg-slate-50 rounded-xl border border-slate-200">
                        <span className="text-xs text-slate-500 block">Ping from router</span>
                        <span className="text-base tabular-nums font-semibold text-emerald-700 mt-0.5 block">
                          {lastPing?.latencyAvgMs != null ? `${lastPing.latencyAvgMs} ms` : 'Not tested'}
                        </span>
                      </div>
                      <div className="p-3 bg-slate-50 rounded-xl border border-slate-200">
                        <span className="text-xs text-slate-500 block">Result</span>
                        <span className="text-base tabular-nums font-semibold text-brand-600 mt-0.5 block">
                          {lastPing?.success != null ? (lastPing.success ? 'Reached' : 'Not reached') : 'Not tested'}
                        </span>
                      </div>
                      <div className="p-3 bg-slate-50 rounded-xl border border-slate-200">
                        <span className="text-xs text-slate-500 block">Target</span>
                        <span className="text-xs font-mono font-semibold text-slate-900 mt-1 block truncate">
                          {lastPing?.targetHost || '—'}
                        </span>
                      </div>
                    </div>
                  </div>
                </div>

                {/* 3. GPON Optical Transceiver w/ ITU-T G.984 Range Tracks & Dual-Axis Timeline */}
                <GponOpticalChartPanel
                  rxPowerDbm={workspace.optical?.rxPowerDbm}
                  txPowerDbm={workspace.optical?.txPowerDbm}
                  biasCurrentMa={workspace.optical?.biasCurrentMa}
                  opticalVoltageV={workspace.optical?.opticalVoltageV}
                  temperatureC={workspace.hardware?.temperatureC}
                  deltaDbm={workspace.optical?.deltaDbm}
                  source={workspace.optical?.source}
                  lastUpdated={workspace.optical?.lastUpdated}
                  history={workspace.optical?.history}
                  historyFilter={historyFilter}
                  onChangeFilter={setHistoryFilter}
                />
                <div className="rounded-xl border border-slate-200 bg-white p-6"><SignalTrend deviceId={String(id)} back={180} /></div>

                {/* 4. Internet connections (Slide-Over Edit Drawer Enabled) */}
                <div className="bg-white border border-slate-200 rounded-xl p-6 shadow-card space-y-4">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-2 border-b border-slate-200">
                    <div>
                      <h3 className="text-sm font-semibold text-slate-900 flex items-center space-x-2">
                        <Globe className="w-4 h-4 text-brand-600" />
                        <span>Internet connections ({(workspace.wan?.profiles || []).length})</span>
                      </h3>
                      <p className="text-xs text-slate-500 mt-0.5">
                        As they are in the router now
                      </p>
                    </div>
                    <div className="flex items-center space-x-2">
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => {
                          setWanDrawerProfile(null);
                          setWanDrawerOpen(true);
                        }}
                      >
                        <Plus className="w-3.5 h-3.5 mr-1" />
                        <span>Add</span>
                      </Button>
                      <Button size="sm" variant="primary" onClick={() => setActiveTab('wan')}>
                        <Edit3 className="w-3.5 h-3.5 mr-1.5" />
                        <span>Open settings</span>
                      </Button>
                    </div>
                  </div>

                  {(workspace.wan?.profiles || []).length > 0 ? (
                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-xs font-sans tabular-nums">
                        <thead className="bg-slate-50 text-slate-500 border-b border-slate-200 font-semibold text-xs">
                          <tr>
                            <th className="py-2.5 px-3">Interface</th>
                            <th className="py-2.5 px-3">Type / Mode</th>
                            <th className="py-2.5 px-3">Service</th>
                            <th className="py-2.5 px-3">VLAN / NAT</th>
                            <th className="py-2.5 px-3">IP / Gateway</th>
                            <th className="py-2.5 px-3">DNS Servers</th>
                            <th className="py-2.5 px-3 text-right">Edit</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {(workspace.wan?.profiles || []).map((prof: any, pIdx: number) => (
                            <tr key={prof._id || pIdx} className="hover:bg-slate-50">
                              <td className="py-2.5 px-3">
                                <div className="font-semibold text-slate-900">{prof.name}</div>
                                <div className="text-2xs font-mono text-slate-500 flex flex-wrap items-center gap-1.5">
                                  <span>{prof.pppoeUsername || prof.cpeObjectPath || '—'}</span>
                                  {prof.connectionType === 'PPPoE' && (prof.pppoePassword || prof.passwordConfigured) && (
                                    <span className="px-1 rounded bg-brand-50 text-brand-600 font-semibold">
                                      {prof.pppoePassword ? 'Password saved' : 'Password in router'}
                                    </span>
                                  )}
                                </div>
                              </td>
                              <td className="py-2.5 px-3 font-mono font-semibold text-slate-700">
                                <div>{prof.connectionType || 'PPPoE'} ({prof.mode || 'Route'})</div>
                                {!prof.isProtected && Array.isArray(prof.lanPortBindings) && prof.lanPortBindings.length > 0 && (
                                  <div className="text-2xs font-normal text-slate-500">
                                    Ports: {prof.lanPortBindings.join(', ')}
                                  </div>
                                )}
                              </td>
                              <td className="py-2.5 px-3">
                                <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-2xs font-semibold border ${
                                  prof.isProtected || prof.serviceType === 'TR069'
                                    ? 'bg-amber-50 text-amber-800 border-amber-200'
                                    : 'bg-emerald-50 text-emerald-800 border-emerald-200'
                                }`}>
                                  {prof.isProtected || prof.serviceType === 'TR069' ? 'ACS (locked)' : (prof.serviceType || 'INTERNET')}
                                </span>
                              </td>
                              <td className="py-2.5 px-3 font-mono text-slate-700">
                                <span className="font-semibold">{vlanLabel(prof)}</span> • {prof.natEnabled !== false ? 'NAT' : 'No NAT'}
                              </td>
                              <td className="py-2.5 px-3 font-mono text-xs">
                                <div className="text-brand-600 font-semibold">{prof.ipAddress || 'Unassigned'}</div>
                                <div className="text-slate-500">GW: {prof.gateway || '—'}</div>
                              </td>
                              <td className="py-2.5 px-3 font-mono text-xs text-slate-700">
                                {prof.dnsServers || prof.dns || 'Auto'}
                              </td>
                              <td className="py-2.5 px-3 text-right">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setWanDrawerProfile(prof);
                                    setWanDrawerOpen(true);
                                  }}
                                  className="px-2.5 py-1 rounded-lg bg-brand-50 text-brand-600 hover:bg-brand-100 text-xs font-semibold transition"
                                >
                                  Edit
                                </button>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  ) : (
                    <div className="p-4 bg-slate-50 rounded-xl text-xs text-slate-500 flex items-center justify-between">
                      <span>Primary WAN IP: <strong className="font-mono text-slate-900">{workspace.wan?.ip || 'Unassigned'}</strong> • VLAN: <strong className="font-mono">{vlanLabel(workspace.wan)}</strong></span>
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => {
                          setWanDrawerProfile(null);
                          setWanDrawerOpen(true);
                        }}
                      >
                        Add connection
                      </Button>
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* TAB CONTENT 2: WI-FI */}
            {activeTab === 'wifi' && (
              <div className="space-y-6">
                {/* Header Row */}
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1">
                  <div>
                    <h2 className="text-xl font-semibold text-slate-900">Dual-Band Wireless Radio Management</h2>
                    <p className="text-xs text-slate-500 mt-0.5">Changes reach the router quickly</p>
                  </div>
                  <div className="flex items-center space-x-2.5">
                    <button
                      type="button"
                      onClick={handleOpenAddSsid}
                      className="inline-flex items-center px-4 py-2 bg-white border border-brand-600 text-brand-600 hover:bg-brand-50 rounded-xl text-xs font-semibold transition shadow-xs"
                    >
                      <Plus className="w-3.5 h-3.5 mr-1.5" />
                      <span>Add SSID</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleOpenEditConfig}
                      className="inline-flex items-center px-4 py-2 bg-brand-600 hover:bg-brand-700 text-white rounded-xl text-xs font-semibold transition shadow-xs"
                    >
                      <Settings className="w-3.5 h-3.5 mr-1.5" />
                      <span>Change SSIDs & Passwords</span>
                    </button>
                  </div>
                </div>

                {workspace?.pendingConfig?.status === 'PENDING_PUSH' && (
                  <div className="p-3.5 bg-amber-50 border border-amber-200 rounded-xl text-amber-900 text-xs font-semibold flex items-center justify-between shadow-xs">
                    <div className="flex items-center space-x-2">
                      <Clock className="w-4 h-4 text-amber-600 animate-spin" />
                      <span>Saved. It goes to the router at its next check-in, usually within 30 seconds.</span>
                    </div>
                    <Badge variant="warning">PENDING PUSH</Badge>
                  </div>
                )}

                {workspace?.pendingConfig?.status === 'APPLIED' && (
                  <div className="p-3.5 bg-emerald-50 border border-emerald-200 rounded-xl text-emerald-900 text-xs font-semibold flex items-center justify-between shadow-xs">
                    <div className="flex items-center space-x-2">
                      <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                      <span>The router confirmed the change.</span>
                    </div>
                    <Badge variant="success">APPLIED</Badge>
                  </div>
                )}

                {/* Two Dual-Band Radio Cards */}
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
                  {/* 2.4 GHz Primary Radio Card */}
                  <div className="bg-white border border-slate-300 rounded-xl p-5 space-y-4 shadow-xs">
                    {/* Card Header */}
                    <div className="flex justify-between items-center pb-1">
                      <div className="flex items-center space-x-2">
                        <Wifi className="w-4 h-4 text-emerald-600" />
                        <h3 className="text-xs font-semibold text-slate-900">2.4 GHz PRIMARY RADIO</h3>
                      </div>
                      <span className={`inline-flex items-center px-2 py-0.5 rounded text-2xs font-semibold ${
                        workspace.wifi?.band24?.status === 'Active'
                          ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                          : 'bg-slate-100 text-slate-500 border border-slate-200'
                      }`}>
                        {workspace.wifi?.band24?.status || 'Active'}
                      </span>
                    </div>

                    {/* Wi-Fi name */}
                    <div className="p-3.5 bg-slate-50 rounded-xl border border-slate-200 flex justify-between items-center">
                      <div>
                        <span className="text-2xs text-slate-500 block font-semibold">Wi-Fi name</span>
                        <span className="font-semibold text-slate-900 text-sm">
                          {workspace.wifi?.band24?.ssid || 'Not Configured'}
                        </span>
                      </div>
                      <div className="flex items-center space-x-1 px-2.5 py-1 rounded-full text-xs font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
                        <span>{workspace.wifi?.band24?.connectedClients ?? workspace.connectedDevices?.filter((c: any) => String(c.connectionType || c.interface || '').includes('2.4') || (!String(c.connectionType || c.interface || '').includes('5') && !String(c.connectionType || c.interface || '').toLowerCase().includes('eth'))).length ?? 0} Connected Device{((workspace.wifi?.band24?.connectedClients ?? workspace.connectedDevices?.filter((c: any) => String(c.connectionType || c.interface || '').includes('2.4')).length ?? 0) === 1 ? '' : 's')}</span>
                        <ChevronDown className="w-3 h-3 ml-0.5 opacity-70" />
                      </div>
                    </div>

                    {/* 2x2 Telemetry Info Grid */}
                    <div className="grid grid-cols-2 gap-3">
                      {/* Security */}
                      <div className="p-3 bg-slate-50 rounded-xl border border-slate-200 flex items-center space-x-3">
                        <Shield className="w-4 h-4 text-brand-600 shrink-0" />
                        <div>
                          <span className="text-2xs text-slate-500 block font-medium">Security</span>
                          <span className="text-xs font-semibold text-slate-900">{wifiSecurityName(workspace.wifi?.band24?.security) || 'Not reported'}</span>
                        </div>
                      </div>

                      {/* Width */}
                      <div className="p-3 bg-slate-50 rounded-xl border border-slate-200 flex items-center space-x-3">
                        <BarChart2 className="w-4 h-4 text-brand-600 shrink-0" />
                        <div>
                          <span className="text-2xs text-slate-500 block font-medium">Width</span>
                          <span className="text-xs font-semibold text-slate-900">{workspace.wifi?.band24?.bandwidthMhz ? `${workspace.wifi.band24.bandwidthMhz} MHz` : '20 MHz'}</span>
                        </div>
                      </div>


                    </div>

                    <WifiPassword
                      password={workspace.wifi?.band24?.password}
                      source={workspace.wifi?.band24?.passwordSource}
                      open={wifiSecurityName(workspace.wifi?.band24?.security) === 'Open'}
                      onSet={handleOpenEditConfig}
                    />
                  </div>

                  {/* 5.0 GHz High-Speed Radio Card */}
                  <div className="bg-white border border-slate-300 rounded-xl p-5 space-y-4 shadow-xs">
                    {/* Card Header */}
                    <div className="flex justify-between items-center pb-1">
                      <div className="flex items-center space-x-2">
                        <Wifi className={`w-4 h-4 ${workspace.wifi?.band5g?.supported === false ? 'text-slate-400' : 'text-violet-500'}`} />
                        <h3 className="text-xs font-semibold text-slate-900">5.0 GHz HIGH-SPEED RADIO</h3>
                      </div>
                      <span className={`inline-flex items-center px-2 py-0.5 rounded text-2xs font-semibold ${
                        workspace.wifi?.band5g?.supported === false
                          ? 'bg-slate-100 text-slate-500 border border-slate-300'
                          : workspace.wifi?.band5g?.status === 'Active'
                          ? 'bg-violet-50 text-violet-700 border border-violet-200'
                          : 'bg-slate-100 text-slate-500 border border-slate-200'
                      }`}>
                        {workspace.wifi?.band5g?.supported === false ? 'Hardware Not Supported' : workspace.wifi?.band5g?.status || 'Active'}
                      </span>
                    </div>

                    {workspace.wifi?.band5g?.supported === false ? (
                      <div className="p-6 bg-slate-50 border border-dashed border-slate-300 rounded-xl text-center space-y-2">
                        <Wifi className="w-7 h-7 text-slate-400 mx-auto" />
                        <p className="text-xs font-semibold text-slate-700">This router has only 2.4 GHz Wi-Fi</p>
                        <p className="text-xs text-slate-500">
                          Verified TR-069 radio telemetry indicates this device has no 5.0 GHz RF frontend ({workspace.header?.vendor} {workspace.header?.model}). Secondary SSIDs run on 2.4 GHz.
                        </p>
                      </div>
                    ) : (
                      <>
                        {/* Wi-Fi name */}
                        <div className="p-3.5 bg-slate-50 rounded-xl border border-slate-200 flex justify-between items-center">
                          <div>
                            <span className="text-2xs text-slate-500 block font-semibold">Wi-Fi name</span>
                            <span className="font-semibold text-slate-900 text-sm">
                              {workspace.wifi?.band5g?.ssid || 'Not Configured'}
                            </span>
                          </div>
                          <div className="flex items-center space-x-1 px-2.5 py-1 rounded-full text-xs font-semibold bg-violet-50 text-violet-700 border border-violet-200">
                            <span>{workspace.wifi?.band5g?.connectedClients ?? 0} Connected Device{(workspace.wifi?.band5g?.connectedClients ?? 0) === 1 ? '' : 's'}</span>
                            <ChevronDown className="w-3 h-3 ml-0.5 opacity-70" />
                          </div>
                        </div>

                        {/* 2x2 Telemetry Info Grid */}
                        <div className="grid grid-cols-2 gap-3">
                          <div className="p-3 bg-slate-50 rounded-xl border border-slate-200 flex items-center space-x-3">
                            <Shield className="w-4 h-4 text-brand-600 shrink-0" />
                            <div>
                              <span className="text-2xs text-slate-500 block font-medium">Security</span>
                              <span className="text-xs font-semibold text-slate-900">{wifiSecurityName(workspace.wifi?.band5g?.security) || 'Not reported'}</span>
                            </div>
                          </div>

                          <div className="p-3 bg-slate-50 rounded-xl border border-slate-200 flex items-center space-x-3">
                            <BarChart2 className="w-4 h-4 text-brand-600 shrink-0" />
                            <div>
                              <span className="text-2xs text-slate-500 block font-medium">Width / Ch</span>
                              <span className="text-xs font-semibold text-slate-900">
                                {workspace.wifi?.band5g?.bandwidthMhz ? `${workspace.wifi.band5g.bandwidthMhz} MHz` : '80 MHz'}
                                {workspace.wifi?.band5g?.channel != null ? ` · Ch ${workspace.wifi.band5g.channel === 0 ? 'Auto' : workspace.wifi.band5g.channel}` : ''}
                              </span>
                            </div>
                          </div>


                        </div>

                        <WifiPassword
                          password={workspace.wifi?.band5g?.password}
                          source={workspace.wifi?.band5g?.passwordSource}
                          open={wifiSecurityName(workspace.wifi?.band5g?.security) === 'Open'}
                          onSet={handleOpenEditConfig}
                        />
                      </>
                    )}
                  </div>
                </div>

                {/* Discovered WLAN Radio Interfaces Table Card */}
                {workspace.wifi?.discoveredInterfaces && workspace.wifi.discoveredInterfaces.length > 0 && (() => {
                  const allRadios: any[] = workspace.wifi.discoveredInterfaces;
                  const activeRadios = allRadios.filter((r: any) => r.status === 'Active');
                  const displayedRadios = showAllRadioSlots || activeRadios.length === 0 ? allRadios : activeRadios;
                  return (
                  <div className="bg-white border border-slate-300 rounded-xl p-5 space-y-4 shadow-xs">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-1 border-b border-slate-200">
                      <div className="flex items-center space-x-2">
                        <h3 className="text-xs font-semibold text-slate-900">
                          DISCOVERED WLAN RADIO INTERFACES ({displayedRadios.length}{activeRadios.length !== allRadios.length ? ` of ${allRadios.length}` : ''})
                        </h3>
                        {activeRadios.length !== allRadios.length && (
                          <button
                            type="button"
                            onClick={() => setShowAllRadioSlots(!showAllRadioSlots)}
                            className="px-2 py-0.5 rounded-md border border-slate-300 bg-slate-50 hover:bg-slate-100 text-2xs font-semibold text-slate-700 transition"
                          >
                            {showAllRadioSlots ? 'Show Active Only' : `Show Disabled (${allRadios.length - activeRadios.length})`}
                          </button>
                        )}
                      </div>
                      <div className="flex items-center space-x-2.5">
                        <span className="px-2.5 py-1 rounded-lg border border-slate-200 bg-slate-50 text-xs font-semibold text-slate-500">
                          TR-098 / TR-181 Model
                        </span>
                        <button
                          type="button"
                          onClick={handleOpenAddSsid}
                          className="inline-flex items-center px-3 py-1.5 bg-brand-600 hover:bg-brand-700 text-white rounded-xl text-xs font-semibold shadow-xs transition"
                        >
                          <Plus className="w-3.5 h-3.5 mr-1" />
                          <span>Add SSID</span>
                        </button>
                      </div>
                    </div>

                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-xs font-sans">
                        <thead className="bg-slate-50 text-slate-500 border-b border-slate-200 font-semibold text-xs">
                          <tr>
                            <th className="py-2.5 px-3">Instance</th>
                            <th className="py-2.5 px-3">SSID</th>
                            <th className="py-2.5 px-3">RF Band</th>
                            <th className="py-2.5 px-3">Channel</th>
                            <th className="py-2.5 px-3">Security</th>
                            <th className="py-2.5 px-3">Status</th>
                            <th className="py-2.5 px-3 text-right">Actions</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 text-xs">
                          {displayedRadios.map((iface: any, idx: number) => {
                            const bandColor = iface.band === '2.4GHz'
                              ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                              : iface.band === '5GHz'
                              ? 'bg-violet-50 text-violet-700 border-violet-200'
                              : 'bg-slate-100 text-slate-500 border-slate-300';
                            return (
                              <tr key={iface.instance || idx} className="hover:bg-slate-50 transition">
                                <td className="py-3 px-3 text-slate-500 font-medium">WLAN {iface.instance}</td>
                                <td className="py-3 px-3 font-semibold text-slate-900">{iface.ssid}</td>
                                <td className="py-3 px-3">
                                  <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-2xs font-semibold border ${bandColor}`}>
                                    {iface.band || 'UNKNOWN'}
                                  </span>
                                </td>
                                <td className="py-3 px-3 text-slate-700">
                                  {iface.channel != null && iface.channel !== 0 ? iface.channel : '0 (Auto)'}
                                </td>
                                <td className="py-3 px-3 text-slate-700">{wifiSecurityName(iface.security) || 'Not reported'}</td>
                                <td className="py-3 px-3">
                                  <span className={`inline-flex items-center px-2 py-0.5 rounded text-2xs font-semibold ${
                                    iface.status === 'Active'
                                      ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                      : 'bg-slate-100 text-slate-500 border border-slate-200'
                                  }`}>
                                    {iface.status || 'Active'}
                                  </span>
                                </td>
                                <td className="py-3 px-3 text-right">
                                  <div className="flex items-center justify-end space-x-1.5">
                                    <button
                                      type="button"
                                      onClick={() => handleOpenEditSsid(iface)}
                                      className="p-1.5 rounded-lg border border-slate-300 bg-white text-brand-600 hover:bg-brand-50 transition"
                                      title="Edit SSID"
                                    >
                                      <Edit3 className="w-3.5 h-3.5" />
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => handleDuplicateSsid(iface)}
                                      className="p-1.5 rounded-lg border border-slate-300 bg-white text-slate-500 hover:bg-slate-50 transition"
                                      title="Duplicate SSID"
                                    >
                                      <Copy className="w-3.5 h-3.5" />
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => setDeleteSsidConfirm({ instance: iface.instance, ssid: iface.ssid })}
                                      className="p-1.5 rounded-lg border border-slate-300 bg-white text-rose-700 hover:bg-rose-50 transition"
                                      title="Delete SSID"
                                    >
                                      <Trash2 className="w-3.5 h-3.5" />
                                    </button>
                                  </div>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  </div>
                  );
                })()}

                {/* Bottom Information Bar */}
                <div className="p-3.5 bg-brand-50 border border-brand-200 rounded-xl text-xs text-brand-700 flex items-center space-x-2.5">
                  <Info className="w-4 h-4 shrink-0 text-brand-600" />
                  <span>Click on “Add SSID” to create a new wireless network. You can also edit, clone or delete existing SSIDs.</span>
                </div>

                {/* Add / Edit SSID Modal */}
                {isWlanModalOpen && (
                  <Modal
                    isOpen={isWlanModalOpen}
                    onClose={() => setIsWlanModalOpen(false)}
                    title={wlanModalMode === 'create' ? 'Add New Wireless Network (SSID)' : `Edit SSID: ${wlanSsid}`}
                    subtitle="Configure TR-069 Wireless Parameters"
                    maxWidth="md"
                  >
                    <form onSubmit={handleSaveWlanModal} className="space-y-4">
                      {wlanModalError && (
                        <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-800 text-xs flex items-center space-x-2">
                          <AlertCircle className="w-4 h-4 shrink-0" />
                          <span>{wlanModalError}</span>
                        </div>
                      )}
                      {wlanModalSuccess && (
                        <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs flex items-center space-x-2">
                          <CheckCircle2 className="w-4 h-4 shrink-0" />
                          <span>{wlanModalSuccess}</span>
                        </div>
                      )}

                      <div className="space-y-3">
                        <div>
                          <label className="text-xs font-semibold text-slate-900 block mb-1">SSID Network Name *</label>
                          <input
                            type="text"
                            value={wlanSsid}
                            onChange={(e) => setWlanSsid(e.target.value)}
                            className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3 py-2 text-xs font-semibold text-slate-900 outline-none focus:border-brand-600 focus:bg-white transition"
                            placeholder="MyHome_WiFi"
                            required
                          />
                        </div>

                        <div className="grid grid-cols-2 gap-3">
                          <div>
                            <label className="text-xs font-semibold text-slate-900 block mb-1">RF Frequency Band</label>
                            <select
                              value={wlanBand}
                              onChange={(e: any) => setWlanBand(e.target.value)}
                              className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3 py-2 text-xs font-semibold text-slate-900 outline-none focus:border-brand-600 focus:bg-white transition"
                            >
                              <option value="2.4GHz">2.4 GHz (Primary)</option>
                              <option value="5GHz">5.0 GHz (High-Speed)</option>
                            </select>
                          </div>

                          <div>
                            <label className="text-xs font-semibold text-slate-900 block mb-1">Security Mode</label>
                            <select
                              value={wlanSecurity}
                              onChange={(e) => setWlanSecurity(e.target.value)}
                              className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3 py-2 text-xs font-semibold text-slate-900 outline-none focus:border-brand-600 focus:bg-white transition"
                            >
                              <option value="WPA2-PSK">WPA2-PSK (AES)</option>
                              <option value="WPA/WPA2-PSK">WPA/WPA2 Mixed</option>
                              <option value="Open">Open / None</option>
                            </select>
                          </div>
                        </div>

                        {wlanSecurity !== 'Open' && (
                          <div>
                            <label className="text-xs font-semibold text-slate-900 block mb-1">
                              Wi-Fi Password {wlanModalMode === 'edit' ? '(Leave blank to keep unchanged)' : '*'}
                            </label>
                            <div className="relative">
                              <input
                                type={showWlanModalPassword ? 'text' : 'password'}
                                value={wlanPassword}
                                onChange={(e) => setWlanPassword(e.target.value)}
                                className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3 py-2 pr-9 text-xs font-semibold text-slate-900 outline-none focus:border-brand-600 focus:bg-white transition"
                                placeholder={wlanModalMode === 'edit' ? '••••••••••••' : 'Min. 8 characters'}
                                required={wlanModalMode === 'create'}
                              />
                              <button
                                type="button"
                                onClick={() => setShowWlanModalPassword(!showWlanModalPassword)}
                                className="absolute right-2.5 top-2.5 text-slate-400 hover:text-slate-900 transition"
                              >
                                {showWlanModalPassword ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                              </button>
                            </div>
                          </div>
                        )}

                        <div className="grid grid-cols-2 gap-3">
                          <div>
                            <label className="text-xs font-semibold text-slate-900 block mb-1">Radio Channel</label>
                            <select
                              value={wlanChannel}
                              onChange={(e) => setWlanChannel(e.target.value)}
                              className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3 py-2 text-xs font-semibold text-slate-900 outline-none focus:border-brand-600 focus:bg-white transition"
                            >
                              <option value="0">Automatic (no change)</option>
                              {wlanBand === '2.4GHz' ? (
                                [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11].map((c) => (
                                  <option key={c} value={c}>Channel {c}</option>
                                ))
                              ) : (
                                [36, 40, 44, 48, 149, 153, 157, 161].map((c) => (
                                  <option key={c} value={c}>Channel {c}</option>
                                ))
                              )}
                            </select>
                          </div>

                          <div>
                            <label className="text-xs font-semibold text-slate-900 block mb-1">Channel Width</label>
                            <select
                              value={wlanWidth}
                              onChange={(e) => setWlanWidth(e.target.value)}
                              className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3 py-2 text-xs font-semibold text-slate-900 outline-none focus:border-brand-600 focus:bg-white transition"
                            >
                              <option value="0">Not reported (no change)</option>
                              <option value="20">20 MHz (Standard)</option>
                              <option value="40">40 MHz (Wide)</option>
                              {wlanBand === '5GHz' && <option value="80">80 MHz (High Throughput)</option>}
                            </select>
                          </div>
                        </div>

                        <div className="pt-2">
                          <label className="flex items-center space-x-2 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={wlanEnabled}
                              onChange={(e) => setWlanEnabled(e.target.checked)}
                              className="w-4 h-4 rounded text-brand-600"
                            />
                            <span className="text-xs font-semibold text-slate-900">Enable SSID Broadcast</span>
                          </label>
                        </div>
                      </div>

                      <div className="flex justify-end space-x-3 pt-3 border-t border-slate-200">
                        <Button type="button" variant="outline" size="md" onClick={() => setIsWlanModalOpen(false)}>
                          Cancel
                        </Button>
                        <Button type="submit" variant="primary" size="md" isLoading={isSavingWlan} className="font-semibold">
                          <Check className="w-4 h-4 mr-1.5" />
                          <span>{wlanModalMode === 'create' ? 'Create SSID' : 'Save Changes'}</span>
                        </Button>
                      </div>
                    </form>
                  </Modal>
                )}

                {/* Delete SSID Confirmation Modal */}
                {deleteSsidConfirm && (
                  <Modal
                    isOpen={Boolean(deleteSsidConfirm)}
                    onClose={() => setDeleteSsidConfirm(null)}
                    title={`Delete WLAN ${deleteSsidConfirm.instance} (${deleteSsidConfirm.ssid})`}
                    maxWidth="md"
                  >
                    <div className="space-y-4">
                      <div className="p-4 bg-rose-50 border border-rose-200 rounded-xl flex items-start space-x-3 text-rose-800">
                        <AlertTriangle className="w-5 h-5 shrink-0 mt-0.5" />
                        <div className="text-xs space-y-1">
                          <p className="font-semibold">Are you sure you want to disable and delete this SSID?</p>
                          <p className="text-[#7F1D1D]">
                            This action will remove WLAN instance <strong>WLAN {deleteSsidConfirm.instance}</strong> ({deleteSsidConfirm.ssid}) without affecting other Wi-Fi bands or the ONT device.
                          </p>
                        </div>
                      </div>

                      <div className="flex justify-end space-x-3 pt-3 border-t border-slate-200">
                        <Button variant="outline" size="md" onClick={() => setDeleteSsidConfirm(null)}>
                          Cancel
                        </Button>
                        <Button variant="danger" size="md" onClick={handleDeleteSsid} isLoading={isDeletingSsid} className="font-semibold">
                          <Trash2 className="w-4 h-4 mr-1.5" />
                          <span>Delete SSID</span>
                        </Button>
                      </div>
                    </div>
                  </Modal>
                )}
              </div>
            )}

            {/* TAB CONTENT 2.5: WAN & PPPOE PROFILE MANAGEMENT */}
            {activeTab === 'wan' && (
              <Segments
                value={wanView}
                onChange={(v) => setWanView(v as any)}
                items={[{ id: 'router', label: 'Settings on the router' }, { id: 'suite', label: 'Add, copy, backup and templates' }]}
              />
            )}
            {activeTab === 'wan' && wanView === 'router' && (
              <InternetConnections
                deviceId={id || ''}
                profiles={workspace.wan?.profiles || []}
                selected={wanPath}
                onSelect={setWanPath}
                onAdd={() => { setWanDrawerProfile(null); setWanDrawerOpen(true); }}
                onQuickEdit={(prof) => { setWanDrawerProfile(prof); setWanDrawerOpen(true); }}
                onChanged={() => id && fetchWorkspace(id, true)}
              />
            )}
            {activeTab === 'voice' && (
              <RouterSettingsForm
                deviceId={id || ''}
                area="voice"
                onChanged={() => id && fetchWorkspace(id, true)}
                onAddVoiceWan={() => { setWanView('suite'); setActiveTab('wan'); }}
              />
            )}
            {activeTab === 'wan' && wanView === 'suite' && (
              <WanManagementSuite
                deviceId={id || ''}
                device={{
                  ...(workspace?.device || {
                    modelName: workspace?.header?.model || workspace?.device?.modelName,
                    serialNumber: workspace?.header?.serialNumber || workspace?.device?.serialNumber,
                    manufacturer: workspace?.device?.manufacturer || workspace?.header?.vendor,
                  }),
                  lanPortCount: workspace?.wan?.lanPortCount,
                }}
                onRefreshTelemetry={handleRefreshTelemetry}
                onCommandQueued={(cmdId, title) => {
                  start30sCommandTracking(cmdId, title);
                  if (id) fetchWorkspace(id);
                }}
              />
            )}

            {(activeTab === 'connected' || activeTab === 'signal_map' || activeTab === 'survey') && (
              <Segments
                value={activeTab}
                onChange={(v) => setActiveTab(v as TabType)}
                items={[{ id: 'connected', label: 'List' }, { id: 'signal_map', label: '3D signal map' }, { id: 'survey', label: 'Wi-Fi around the house' }]}
              />
            )}

            {/* TAB CONTENT 3: CONNECTED DEVICES */}
            {activeTab === 'connected' && (() => {
              const allClients = workspace.connectedDevices || [];
              const activeAll = allClients.filter((c: any) => c.connected !== false && c.active !== false && c.status !== 'Offline');
              const inactiveAll = allClients.filter((c: any) => c.connected === false || c.active === false || c.status === 'Offline');
              const clients24 = activeAll.filter((c: any) => {
                const bl = String(c.band || c.interfaceType || c.connectionType || c.interface || '').toLowerCase();
                return bl.includes('2.4') || (!bl.includes('5') && !bl.includes('eth') && !bl.includes('lan'));
              });
              const clients5g = activeAll.filter((c: any) => {
                const bl = String(c.band || c.interfaceType || c.connectionType || c.interface || '').toLowerCase();
                return bl.includes('5g') || bl.includes('5.0') || bl.includes('5 ghz');
              });
              const clientsEth = activeAll.filter((c: any) => {
                const bl = String(c.band || c.interfaceType || c.connectionType || c.interface || '').toLowerCase();
                return bl.includes('eth') || bl.includes('lan');
              });

              const matchesClientFilter = (c: any) => {
                const matchesSearch = !clientSearchTerm ||
                  (c.name && c.name.toLowerCase().includes(clientSearchTerm.toLowerCase())) ||
                  (c.hostname && c.hostname.toLowerCase().includes(clientSearchTerm.toLowerCase())) ||
                  (c.ip && c.ip.toLowerCase().includes(clientSearchTerm.toLowerCase())) ||
                  (c.mac && c.mac.toLowerCase().includes(clientSearchTerm.toLowerCase()));

                if (!matchesSearch) return false;
                const bandLabel = String(c.band || c.interfaceType || c.connectionType || c.interface || '').toLowerCase();
                if (clientFilterBand === '2.4G') return bandLabel.includes('2.4') || (!bandLabel.includes('5') && !bandLabel.includes('eth') && !bandLabel.includes('lan'));
                if (clientFilterBand === '5G') return bandLabel.includes('5g') || bandLabel.includes('5.0') || bandLabel.includes('5 ghz');
                if (clientFilterBand === 'ETH') return bandLabel.includes('eth') || bandLabel.includes('lan');
                return true;
              };

              const filteredActiveClients = activeAll.filter(matchesClientFilter);
              const filteredInactiveClients = inactiveAll.filter(matchesClientFilter);
              const blockedClientsAll = allClients.filter((c: any) => Boolean(c.isBlocked));
              const filteredBlockedClients = blockedClientsAll.filter(matchesClientFilter);

              return (
                <div className="space-y-6">
                  {/* Header Row */}
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1">
                    <div>
                      <h2 className="text-xl font-semibold text-slate-900">Connected devices</h2>
                      <p className="text-xs text-slate-500 mt-0.5">Phones, TVs and computers using this router</p>
                    </div>
                    <div className="flex items-center space-x-2.5">
                      <button
                        type="button"
                        onClick={handleRefreshClients}
                        disabled={isRefreshingClients}
                        className="inline-flex items-center px-4 py-2 bg-white border border-brand-600 text-brand-600 hover:bg-brand-50 rounded-xl text-xs font-semibold transition shadow-xs disabled:opacity-50"
                      >
                        <RefreshCw className={`w-3.5 h-3.5 mr-1.5 ${isRefreshingClients ? 'animate-spin' : ''}`} />
                        <span>{isRefreshingClients ? 'Refreshing…' : 'Refresh list'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={handleFetchParameters}
                        disabled={isFetchingParams}
                        className="inline-flex items-center px-4 py-2 bg-brand-600 hover:bg-brand-700 text-white rounded-xl text-xs font-semibold transition shadow-xs disabled:opacity-50"
                      >
                        <Zap className={`w-3.5 h-3.5 mr-1.5 ${isFetchingParams ? 'animate-spin' : ''}`} />
                        <span>{isFetchingParams ? 'Reading…' : 'Read from router'}</span>
                      </button>
                    </div>
                  </div>

                  {/* 4 Summary Stat Cards */}
                  <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
                    {/* Card 1: Total Active Connected */}
                    <div className="p-4 bg-white border border-slate-300 rounded-xl shadow-xs flex items-center space-x-3.5">
                      <div className="p-3 bg-brand-50 rounded-xl text-brand-600">
                        <Monitor className="w-5 h-5" />
                      </div>
                      <div>
                        <span className="text-xs font-semibold text-slate-500 block">Active Connected Devices</span>
                        <div className="flex items-baseline space-x-2">
                          <span className="text-xl font-semibold text-slate-900">{activeAll.length}</span>
                          <span className="text-2xs font-semibold text-emerald-700 bg-emerald-50 px-1.5 py-0.5 rounded border border-emerald-200">
                            {activeAll.length} ONLINE
                          </span>
                          <span className="text-2xs font-semibold text-slate-500 bg-slate-100 px-1.5 py-0.5 rounded border border-slate-200">
                            {inactiveAll.length} INACTIVE
                          </span>
                        </div>
                      </div>
                    </div>

                    {/* Card 2: 2.4 GHz Clients */}
                    <div className="p-4 bg-white border border-slate-300 rounded-xl shadow-xs flex items-center space-x-3.5">
                      <div className="p-3 bg-emerald-50 rounded-xl text-emerald-700">
                        <Wifi className="w-5 h-5" />
                      </div>
                      <div>
                        <span className="text-xs font-semibold text-slate-500 block">2.4 GHz Primary Clients</span>
                        <div className="flex items-baseline space-x-2">
                          <span className="text-xl font-semibold text-slate-900">{clients24.length}</span>
                          <span className="text-2xs text-slate-500">Active BSSID</span>
                        </div>
                      </div>
                    </div>

                    {/* Card 3: 5.0 GHz Clients */}
                    <div className="p-4 bg-white border border-slate-300 rounded-xl shadow-xs flex items-center space-x-3.5">
                      <div className="p-3 bg-violet-50 rounded-xl text-violet-700">
                        <Wifi className="w-5 h-5" />
                      </div>
                      <div>
                        <span className="text-xs font-semibold text-slate-500 block">5.0 GHz High-Speed Clients</span>
                        <div className="flex items-baseline space-x-2">
                          <span className="text-xl font-semibold text-slate-900">{clients5g.length}</span>
                          <span className="text-2xs text-slate-500">Dual-Band</span>
                        </div>
                      </div>
                    </div>

                    {/* Card 4: Wired Ethernet Clients */}
                    <div className="p-4 bg-white border border-slate-300 rounded-xl shadow-xs flex items-center space-x-3.5">
                      <div className="p-3 bg-slate-50 rounded-xl text-slate-700 border border-slate-200">
                        <Network className="w-5 h-5" />
                      </div>
                      <div>
                        <span className="text-xs font-semibold text-slate-500 block">LAN Ethernet Wired</span>
                        <div className="flex items-baseline space-x-2">
                          <span className="text-xl font-semibold text-slate-900">{clientsEth.length}</span>
                          <span className="text-2xs text-slate-500">GE Ports</span>
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Interactive 3D WLAN Signal Map */}
                  <WlanSignalMap3D
                    clients={allClients}
                    routerLabel={workspace.header?.serialNumber || 'ONT Gateway'}
                  />

                  {/* Section 1: Active Connected Devices (Currently Connected) */}
                  <div className="bg-white border border-emerald-200 rounded-xl p-5 space-y-4 shadow-xs">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-emerald-100">
                      <div className="flex items-center space-x-2">
                        <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 animate-pulse" />
                        <h3 className="text-xs font-semibold text-slate-900">
                          1. Active Connected Devices ({filteredActiveClients.length})
                        </h3>
                        <span className="px-2 py-0.5 rounded text-2xs font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
                          Currently Online
                        </span>
                      </div>

                      <div className="flex flex-wrap items-center gap-2.5">
                        <div className="inline-flex rounded-xl p-0.5 bg-slate-100 border border-slate-200 text-xs font-semibold text-slate-500">
                          <button
                            type="button"
                            onClick={() => setClientFilterBand('ALL')}
                            className={`px-2.5 py-1 rounded-lg transition ${clientFilterBand === 'ALL' ? 'bg-white text-slate-900 shadow-xs font-semibold' : 'hover:text-slate-900'}`}
                          >
                            All ({activeAll.length})
                          </button>
                          <button
                            type="button"
                            onClick={() => setClientFilterBand('2.4G')}
                            className={`px-2.5 py-1 rounded-lg transition ${clientFilterBand === '2.4G' ? 'bg-white text-emerald-700 shadow-xs font-semibold' : 'hover:text-slate-900'}`}
                          >
                            2.4 GHz ({clients24.length})
                          </button>
                          <button
                            type="button"
                            onClick={() => setClientFilterBand('5G')}
                            className={`px-2.5 py-1 rounded-lg transition ${clientFilterBand === '5G' ? 'bg-white text-violet-700 shadow-xs font-semibold' : 'hover:text-slate-900'}`}
                          >
                            5 GHz ({clients5g.length})
                          </button>
                          <button
                            type="button"
                            onClick={() => setClientFilterBand('ETH')}
                            className={`px-2.5 py-1 rounded-lg transition ${clientFilterBand === 'ETH' ? 'bg-white text-brand-600 shadow-xs font-semibold' : 'hover:text-slate-900'}`}
                          >
                            Ethernet ({clientsEth.length})
                          </button>
                        </div>

                        <div className="relative">
                          <Search className="w-3.5 h-3.5 absolute left-3 top-2.5 text-slate-400" />
                          <input
                            type="text"
                            value={clientSearchTerm}
                            onChange={(e) => setClientSearchTerm(e.target.value)}
                            placeholder="Search host, IP, MAC..."
                            className="bg-slate-50 border border-slate-300 rounded-xl pl-8 pr-3 py-1.5 text-xs font-semibold text-slate-900 outline-none focus:border-brand-600 focus:bg-white transition w-44 sm:w-56"
                          />
                        </div>
                      </div>
                    </div>

                    {(workspace.lanHostCount || 0) > activeAll.length && (
                      <div className="p-3 bg-amber-50 border border-amber-200 rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-amber-900">
                        <div>
                          <span className="font-semibold">Host Table Sync Pending:</span> Router reports{' '}
                          <span className="font-mono font-semibold">{workspace.lanHostCount}</span> host entries (`HostNumberOfEntries`), while{' '}
                          <span className="font-mono font-semibold">{activeAll.length}</span> active lease details are cached.
                        </div>
                        <button
                          type="button"
                          onClick={handleRefreshClients}
                          disabled={isRefreshingClients}
                          className="px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white font-semibold text-xs shrink-0 transition disabled:opacity-50"
                        >
                          {isRefreshingClients ? 'Syncing Host Table...' : 'Pull LAN Host Details'}
                        </button>
                      </div>
                    )}

                    {filteredActiveClients.length > 0 ? (
                      <div className="overflow-x-auto">
                        <table className="w-full text-left text-xs font-sans">
                          <thead className="bg-slate-50 text-slate-500 border-b border-slate-200 font-semibold text-xs">
                            <tr>
                              <th className="py-3 px-3">Device / Hostname</th>
                              <th className="py-3 px-3">IP Address</th>
                              <th className="py-3 px-3">MAC Address</th>
                              <th className="py-3 px-3">Band / Interface</th>
                              <th className="py-3 px-3">Signal Range (RSSI)</th>
                              <th className="py-3 px-3">Link Speed</th>
                              <th className="py-3 px-3 text-right">Status &amp; Control</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100 font-mono text-xs">
                            {filteredActiveClients.map((client: any, idx: number) => {
                              const bandVal = client.band || client.interfaceType || '2.4GHz';
                              const is5G = bandVal === '5GHz' || String(client.connectionType || client.interface || '').includes('5G') || String(client.connectionType || client.interface || '').includes('5.0');
                              const isEth = bandVal === 'Ethernet' || String(client.connectionType || client.interface || '').toLowerCase().includes('eth') || String(client.connectionType || client.interface || '').toLowerCase().includes('lan');

                              const bandBadge = is5G
                                ? 'bg-violet-50 text-violet-700 border-violet-200'
                                : isEth
                                ? 'bg-brand-50 text-brand-700 border-brand-200'
                                : 'bg-emerald-50 text-emerald-700 border-emerald-200';

                              const rssiVal = client.signalDbm !== undefined && client.signalDbm !== null
                                ? Number(client.signalDbm)
                                : (client.rssiSupported && client.signal ? parseInt(String(client.signal).replace(/[^0-9-]/g, ''), 10) : NaN);
                              const hasRealRssi = !isEth && !isNaN(rssiVal) && (client.rssiSupported !== false);
                              const derivedQuality = client.signalRange || (
                                !hasRealRssi ? null :
                                rssiVal >= -55 ? 'Excellent' :
                                rssiVal >= -67 ? 'Good' :
                                rssiVal >= -77 ? 'Fair' : 'Weak'
                              );
                              const signalPct = hasRealRssi ? Math.min(100, Math.max(10, Math.round(((rssiVal + 95) / 60) * 100))) : 0;
                              const barColor = !hasRealRssi ? 'bg-slate-200' :
                                derivedQuality === 'Excellent' ? 'bg-emerald-500' :
                                derivedQuality === 'Good' ? 'bg-brand-500' :
                                derivedQuality === 'Fair' ? 'bg-amber-500' : 'bg-rose-500';
                              const signalTextColor = !hasRealRssi ? 'text-slate-400' :
                                derivedQuality === 'Excellent' ? 'text-emerald-700 font-bold' :
                                derivedQuality === 'Good' ? 'text-brand-700 font-bold' :
                                derivedQuality === 'Fair' ? 'text-amber-700 font-bold' : 'text-rose-700 font-bold';

                              const DeviceIcon = String(client.name + ' ' + (client.hostname || '')).match(/iphone|android|phone|galaxy|redmi|poco|pixel|mobile|vivo|oppo|realme|watch/i)
                                ? Smartphone
                                : String(client.name + ' ' + (client.hostname || '')).match(/desktop|pc|laptop|macbook|dell|lenovo|hp|thinkpad|intel/i)
                                ? Laptop
                                : String(client.name + ' ' + (client.hostname || '')).match(/tv|smart|roku|firestick|cast|bravia|webos/i)
                                ? Tv
                                : String(client.name + ' ' + (client.hostname || '')).match(/iot|plug|bulb|sensor|switch|espressif|tapo|kasa|camera/i)
                                ? HardDrive
                                : Monitor;

                              return (
                                <tr key={client.mac || idx} className="hover:bg-slate-50 transition">
                                  <td className="py-3 px-3 font-sans">
                                    <div className="font-semibold text-slate-900 flex items-center space-x-1.5">
                                      <DeviceIcon className="w-3.5 h-3.5 text-brand-600" />
                                      <span>{client.name || client.hostname || 'Connected Host'}</span>
                                    </div>
                                    <div className="text-2xs text-slate-400 font-mono pl-5">
                                      {client.hostname || 'dhcp-client.lan'}{client.leaseTimeRemaining ? ` • Lease ${client.leaseTimeRemaining}` : ''}
                                    </div>
                                  </td>
                                  <td className="py-3 px-3">
                                    <div className="flex items-center space-x-1.5">
                                      <span className="font-semibold text-brand-600">{client.ip || 'DHCP'}</span>
                                      {client.ip && (
                                        <button
                                          type="button"
                                          onClick={() => {
                                            navigator.clipboard.writeText(client.ip);
                                            setClientCopiedIp(client.ip);
                                            setTimeout(() => setClientCopiedIp(null), 2000);
                                          }}
                                          className="text-slate-400 hover:text-slate-900 transition"
                                          title="Copy IP"
                                        >
                                          {clientCopiedIp === client.ip ? <Check className="w-3 h-3 text-emerald-600" /> : <Copy className="w-3 h-3" />}
                                        </button>
                                      )}
                                    </div>
                                  </td>
                                  <td className="py-3 px-3 text-slate-700">
                                    <div className="font-semibold">{client.mac}</div>
                                  </td>
                                  <td className="py-3 px-3 font-sans">
                                    <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-2xs font-semibold border ${bandBadge}`}>
                                      {is5G ? '5 GHz Wi-Fi' : isEth ? 'LAN Ethernet' : '2.4 GHz Wi-Fi'}
                                    </span>
                                  </td>
                                  <td className="py-3 px-3 font-sans min-w-[140px]">
                                    {isEth ? (
                                      <span className="text-xs text-slate-500 font-medium">Wired Gigabit/FE</span>
                                    ) : hasRealRssi ? (
                                      <div className="space-y-1">
                                        <div className="flex items-center justify-between text-xs">
                                          <span className={`font-mono ${signalTextColor}`}>{rssiVal} dBm</span>
                                          <span className={`text-2xs font-semibold ${signalTextColor}`}>{derivedQuality}</span>
                                        </div>
                                        <div className="w-full h-1.5 bg-slate-100 rounded-full overflow-hidden">
                                          <div className={`h-full rounded-full ${barColor}`} style={{ width: `${signalPct}%` }} />
                                        </div>
                                      </div>
                                    ) : (
                                      <span className="text-xs text-slate-400 " title="The router did not report this device's signal">Not reported</span>
                                    )}
                                  </td>
                                  <td className="py-3 px-3 text-slate-700 font-semibold">
                                    {client.linkSpeedMbps != null && client.linkSpeedMbps > 0 ? `${client.linkSpeedMbps} Mbps` : '—'}
                                  </td>
                                  <td className="py-3 px-3 text-right font-sans">
                                    <div className="inline-flex items-center space-x-2">
                                      <span className={`inline-flex items-center px-2 py-0.5 rounded text-2xs font-semibold ${
                                        client.isBlocked
                                          ? 'bg-rose-50 text-rose-700 border border-rose-200'
                                          : 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                      }`}>
                                        <span className={`w-1.5 h-1.5 rounded-full mr-1 ${client.isBlocked ? 'bg-rose-500' : 'bg-emerald-600'}`} />
                                        {client.isBlocked ? 'Paused' : 'Active'}
                                      </span>
                                      <button
                                        type="button"
                                        disabled={!client.mac || blockingClientMac === client.mac}
                                        onClick={() => handleToggleClientBlock(client.mac, Boolean(client.isBlocked))}
                                        className={`inline-flex items-center px-2 py-0.5 rounded text-2xs font-semibold border transition disabled:opacity-50 ${
                                          client.isBlocked
                                            ? 'bg-emerald-50 text-emerald-700 border-emerald-200 hover:bg-emerald-100'
                                            : 'bg-amber-50 text-amber-800 border-amber-200 hover:bg-amber-100'
                                        }`}
                                      >
                                        {client.isBlocked ? (
                                          <>
                                            <Play className="w-2.5 h-2.5 mr-1" />
                                            Resume
                                          </>
                                        ) : (
                                          <>
                                            <Pause className="w-2.5 h-2.5 mr-1" />
                                            Pause
                                          </>
                                        )}
                                      </button>
                                    </div>
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                    ) : (
                      <div className="py-10 bg-slate-50 rounded-xl border border-dashed border-slate-300 text-center space-y-2">
                        <Monitor className="w-8 h-8 text-slate-400 mx-auto opacity-70" />
                        <p className="text-sm font-semibold text-slate-900">No Active Connected Devices</p>
                        <p className="text-xs text-slate-500">No devices are currently online matching your search/band filter.</p>
                      </div>
                    )}
                  </div>

                  {/* Section 2: Previously Connected / Inactive Devices */}
                  <div className="bg-white border border-slate-300 rounded-xl p-5 space-y-4 shadow-xs">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-200">
                      <div className="flex items-center space-x-2">
                        <span className="w-2.5 h-2.5 rounded-full bg-slate-400" />
                        <h3 className="text-xs font-semibold text-slate-900">
                          2. Previously Connected / Inactive Devices ({filteredInactiveClients.length})
                        </h3>
                        <span className="px-2 py-0.5 rounded text-2xs font-semibold bg-slate-100 text-slate-600 border border-slate-300">
                          Offline History
                        </span>
                      </div>
                      <span className="text-xs text-slate-500">
                        Devices seen in previous router reports that are currently disconnected
                      </span>
                    </div>

                    {filteredInactiveClients.length > 0 ? (
                      <div className="overflow-x-auto">
                        <table className="w-full text-left text-xs font-sans">
                          <thead className="bg-slate-50 text-slate-500 border-b border-slate-200 font-semibold text-xs">
                            <tr>
                              <th className="py-3 px-3">Device / Hostname</th>
                              <th className="py-3 px-3">Last IP</th>
                              <th className="py-3 px-3">MAC Address</th>
                              <th className="py-3 px-3">Band / Interface</th>
                              <th className="py-3 px-3">Last Seen</th>
                              <th className="py-3 px-3 text-right">Status &amp; Control</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100 font-mono text-xs">
                            {filteredInactiveClients.map((client: any, idx: number) => {
                              const bandVal = client.band || client.interfaceType || '2.4GHz';
                              const is5G = bandVal === '5GHz' || String(client.connectionType || client.interface || '').includes('5G');
                              const isEth = bandVal === 'Ethernet' || String(client.connectionType || client.interface || '').toLowerCase().includes('eth') || String(client.connectionType || client.interface || '').toLowerCase().includes('lan');
                              return (
                                <tr key={`inactive-${client.mac || idx}`} className="hover:bg-slate-50 text-slate-600 transition">
                                  <td className="py-3 px-3 font-sans">
                                    <div className="font-semibold text-slate-800">{client.name || client.hostname || 'Previous Host'}</div>
                                    <div className="text-2xs text-slate-400 font-mono">{client.hostname || 'offline-client'}</div>
                                  </td>
                                  <td className="py-3 px-3">{client.ip || client.ipAddress || 'DHCP Expired'}</td>
                                  <td className="py-3 px-3 font-semibold">{client.mac}</td>
                                  <td className="py-3 px-3 font-sans">
                                    <span className="inline-flex items-center px-2 py-0.5 rounded-full text-2xs font-semibold bg-slate-100 text-slate-600 border border-slate-200">
                                      {is5G ? '5 GHz Wi-Fi' : isEth ? 'LAN Ethernet' : '2.4 GHz Wi-Fi'}
                                    </span>
                                  </td>
                                  <td className="py-3 px-3 font-sans text-xs text-slate-500">
                                    {client.lastSeen ? new Date(client.lastSeen).toLocaleString('en-IN', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }) : 'Earlier Report'}
                                  </td>
                                  <td className="py-3 px-3 text-right font-sans">
                                    <span className={`inline-flex items-center px-2 py-0.5 rounded text-2xs font-semibold ${
                                      client.isBlocked
                                        ? 'bg-rose-50 text-rose-700 border border-rose-200'
                                        : 'bg-slate-100 text-slate-500 border border-slate-300'
                                    }`}>
                                      <span className={`w-1.5 h-1.5 rounded-full mr-1 ${client.isBlocked ? 'bg-rose-500' : 'bg-slate-400'}`} />
                                      {client.isBlocked ? 'Paused (Offline)' : 'Inactive / Offline'}
                                    </span>
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                    ) : (
                      <div className="py-8 bg-slate-50 rounded-xl border border-dashed border-slate-300 text-center">
                        <p className="text-xs font-semibold text-slate-500">No previously connected / inactive devices recorded yet.</p>
                      </div>
                    )}
                  </div>

                  {/* Section 3: Blocked / Paused Devices List (With Instant Unblock) */}
                  <div className="bg-white border border-rose-200 rounded-xl p-5 space-y-4 shadow-xs">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-rose-100">
                      <div className="flex items-center space-x-2">
                        <Lock className="w-4 h-4 text-rose-600" />
                        <h3 className="text-xs font-semibold text-slate-900">
                          3. Blocked / Paused Wi-Fi &amp; LAN Clients ({filteredBlockedClients.length})
                        </h3>
                        <span className="px-2 py-0.5 rounded text-2xs font-semibold bg-rose-50 text-rose-700 border border-rose-200">
                          ACCESS RESTRICTED
                        </span>
                      </div>
                      <span className="text-xs text-slate-500">
                        Devices paused by operator or customer self-service — click Unblock to restore access
                      </span>
                    </div>

                    {filteredBlockedClients.length > 0 ? (
                      <div className="overflow-x-auto">
                        <table className="w-full text-left text-xs font-sans">
                          <thead className="bg-rose-50/50 text-slate-500 border-b border-rose-100 font-semibold text-xs">
                            <tr>
                              <th className="py-2.5 px-3">Device / Hostname</th>
                              <th className="py-2.5 px-3">IP Address</th>
                              <th className="py-2.5 px-3">MAC Address</th>
                              <th className="py-2.5 px-3">Band</th>
                              <th className="py-2.5 px-3 text-right">Unblock Control</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-rose-100/70 font-mono text-xs">
                            {filteredBlockedClients.map((client: any, idx: number) => (
                              <tr key={`blocked-${client.mac || idx}`} className="hover:bg-rose-50/30 transition">
                                <td className="py-2.5 px-3 font-sans">
                                  <div className="font-semibold text-slate-900">{client.name || client.hostname || 'Blocked Host'}</div>
                                  <div className="text-2xs text-rose-600 font-mono">PAUSED</div>
                                </td>
                                <td className="py-2.5 px-3 text-slate-700">{client.ip || client.ipAddress || '—'}</td>
                                <td className="py-2.5 px-3 font-semibold text-slate-900">{client.mac}</td>
                                <td className="py-2.5 px-3 font-sans">
                                  <span className="px-2 py-0.5 rounded-full text-2xs font-semibold bg-slate-100 text-slate-700 border border-slate-200">
                                    {client.band || client.interfaceType || 'Wi-Fi'}
                                  </span>
                                </td>
                                <td className="py-2.5 px-3 text-right font-sans">
                                  <button
                                    type="button"
                                    disabled={!client.mac || blockingClientMac === client.mac}
                                    onClick={() => handleToggleClientBlock(client.mac, true)}
                                    className="inline-flex items-center px-3 py-1 rounded-lg text-xs font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200 hover:bg-emerald-100 transition disabled:opacity-50"
                                  >
                                    <Play className="w-3 h-3 mr-1" />
                                    <span>{blockingClientMac === client.mac ? 'Restoring...' : 'Unblock Access'}</span>
                                  </button>
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    ) : (
                      <div className="py-6 bg-slate-50 rounded-xl border border-dashed border-slate-300 text-center">
                        <p className="text-xs font-semibold text-slate-500">No devices are currently blocked or paused.</p>
                      </div>
                    )}
                  </div>

                  {/* Bottom Information Bar */}
                  <div className="p-3.5 bg-brand-50 border border-brand-200 rounded-xl text-xs text-brand-700 flex items-center space-x-2.5">
                    <Info className="w-4 h-4 shrink-0 text-brand-600" />
                    <span>Connected client telemetry is dynamically synchronized via TR-069 LANDevice.Hosts and WLANConfiguration.AssociatedDevice parameter trees.</span>
                  </div>
                </div>
              );
            })()}

            {/* TAB CONTENT 3B: DEDICATED 3D WLAN SIGNAL MAP */}
            {activeTab === 'signal_map' && (
              <div className="space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <h2 className="text-xl font-semibold text-slate-900">3D signal map</h2>
                    <p className="text-xs text-slate-500 mt-0.5">
                      The closer a device is to the router here, the stronger its Wi-Fi signal
                    </p>
                  </div>
                  <div className="flex items-center space-x-2">
                    <Button
                      size="sm"
                      variant="primary"
                      onClick={handleFetchParameters}
                      isLoading={isFetchingParams}
                      disabled={!isOnline || isFetchingParams}
                    >
                      <RefreshCw className={`w-3.5 h-3.5 mr-1.5 ${isFetchingParams ? 'animate-spin' : ''}`} />
                      <span>Read from router</span>
                    </Button>
                  </div>
                </div>

                <WlanSignalMap3D
                  clients={workspace.connectedDevices || []}
                  routerLabel={workspace.header?.serialNumber || 'ONT Gateway'}
                />
              </div>
            )}

            {/* TAB CONTENT 4: SITE SURVEY */}
            {activeTab === 'survey' && (
              <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4 shadow-xs">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div>
                    <h3 className="text-base font-semibold text-slate-900">Other Wi-Fi networks near this router</h3>
                    <p className="text-xs text-slate-500">Shows which channels are crowded</p>
                  </div>
                  <div className="flex items-center space-x-2">
                    <Button size="sm" variant="primary" onClick={handleScanNeighborWiFi} isLoading={surveyScanning}>
                      <Compass className="w-3.5 h-3.5 mr-1.5" />
                      <span>Scan now</span>
                    </Button>
                    
                  </div>
                </div>

                {surveyMessage && (
                  <div className="p-3 bg-brand-50 border border-brand-200 text-brand-700 rounded-xl text-xs font-semibold flex items-center space-x-2">
                    <Info className="w-4 h-4 shrink-0" />
                    <span>{surveyMessage}</span>
                  </div>
                )}

                {workspace.siteSurvey && workspace.siteSurvey.length > 0 ? (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs font-mono">
                      <thead className="bg-slate-50 text-slate-700 border-b border-slate-300 font-semibold text-xs">
                        <tr>
                          <th className="p-3.5">Channel</th>
                          <th className="p-3.5">SSID</th>
                          <th className="p-3.5">BSSID / MAC</th>
                          <th className="p-3.5">Frequency Band</th>
                          <th className="p-3.5">Bandwidth</th>
                          <th className="p-3.5">Signal (RSSI)</th>
                          <th className="p-3.5">Security</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {workspace.siteSurvey.map((sv: any, idx: number) => (
                          <tr key={idx} className="hover:bg-slate-50">
                            <td className="p-3.5 font-semibold text-brand-600">Ch {sv.channel}</td>
                            <td className="p-3.5 text-slate-900 font-semibold">{sv.ssid}</td>
                            <td className="p-3.5 text-slate-500">{sv.bssid || 'N/A'}</td>
                            <td className="p-3.5 text-violet-700 font-medium">{sv.band}</td>
                            <td className="p-3.5 text-slate-700">{sv.widthMhz} MHz</td>
                            <td className="p-3.5 font-semibold text-emerald-700">{sv.rssiDbm} dBm</td>
                            <td className="p-3.5 text-slate-500">{sv.security || 'WPA2-PSK'}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <div className="py-12 bg-slate-50 rounded-xl border border-dashed border-slate-300 text-center space-y-2">
                    <Compass className="w-8 h-8 text-slate-400 mx-auto" />
                    <p className="text-sm font-semibold text-slate-900">No scan yet</p>
                    <p className="text-xs text-slate-500">Press “Scan now”. Not every router can do this.</p>
                  </div>
                )}
              </div>
            )}

            {/* TAB CONTENT 5: DIAGNOSTICS */}
            {activeTab === 'diagnostics' && (
              <RouterTests
                deviceId={id!}
                online={workspace.header?.status === 'online'}
                history={Array.isArray(workspace.diagnostics) ? workspace.diagnostics : []}
                onFinished={() => fetchWorkspace(id!, true)}
              />
            )}

            {/* TAB CONTENT 6: ACTIONS */}
            {(activeTab === 'actions' || (activeTab === 'queue' && tasksSubView === 'actions')) && (
              <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
                <div>
                  <h3 className="text-sm font-semibold text-slate-900">Restart, reset and read</h3>
                  <p className="text-xs text-slate-500">These are sent straight to the router</p>
                </div>

                {actionMessage && (
                  <div className="p-3 bg-emerald-50 border border-emerald-500/40 text-emerald-800 rounded-xl text-xs flex items-center space-x-2">
                    <CheckCircle2 className="w-4 h-4 shrink-0" />
                    <span>{actionMessage}</span>
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3.5">
                  {[
                    { action: 'reboot', label: 'Restart', desc: 'Internet stops for about 2 minutes', icon: RotateCcw, danger: false },
                    { action: 'sync', label: 'Read all settings', desc: 'Gets every value from the router', icon: RefreshCw, danger: false },
                    { action: 'discover', label: 'Find settings', desc: 'Finds which settings this model has', icon: Search, danger: false },
                    { action: 'refresh', label: 'Check in now', desc: 'Asks the router to connect at once', icon: Activity, danger: false },
                    { action: 'reset', label: 'Factory reset', desc: 'Erases all settings, also the internet login', icon: AlertTriangle, danger: true },
                  ].map(({ action, label, desc, icon: Icon, danger }) => (
                    <div key={action} className="p-4 bg-slate-50 rounded-xl border border-slate-200 flex flex-col justify-between space-y-3">
                      <div>
                        <div className="flex items-center space-x-2 mb-1">
                          <Icon className={`w-4 h-4 ${danger ? 'text-rose-700' : 'text-brand-600'}`} />
                          <h4 className="text-xs font-semibold text-slate-900">{label}</h4>
                        </div>
                        <p className="text-xs text-slate-500">{desc}</p>
                      </div>
                      <Button
                        size="sm"
                        variant={danger ? 'danger' : 'outline'}
                        disabled={!isOnline}
                        title={!isOnline ? "Device Offline - configuration changes unavailable" : undefined}
                        onClick={() => setActionConfirm({ action, label, danger })}
                      >
                        <span>{label}</span>
                      </Button>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* TAB CONTENT 7: PORTS (Rendered directly inside WAN & PPPoE or via Ports shortcut) */}
            {(activeTab === 'ports' || activeTab === 'wan') && (
              <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
                <div className="flex justify-between items-center">
                  <div>
                    <h3 className="text-sm font-semibold text-slate-900">LAN ports</h3>
                    <p className="text-xs text-slate-500">As the router reports them</p>
                  </div>
                  <Badge variant={workspace.ports && workspace.ports.length > 0 ? 'success' : 'neutral'}>
                    {workspace.portsStatus || (workspace.ports?.length > 0 ? 'LIVE' : 'NOT_RETURNED_BY_CPE')}
                  </Badge>
                </div>

                {workspace.ports && workspace.ports.length > 0 ? (
                  <div className={`grid grid-cols-1 sm:grid-cols-2 ${workspace.ports.length <= 2 ? 'md:grid-cols-2' : 'md:grid-cols-4'} gap-3.5`}>
                    {workspace.ports.map((pt: any, idx: number) => (
                      <div key={idx} className="p-4 bg-slate-50 rounded-xl border border-slate-200 space-y-2.5 shadow-xs">
                        <div className="flex justify-between items-center">
                          <span className="font-semibold text-xs text-slate-900">{pt.port}</span>
                          <div className="flex items-center space-x-1.5">
                            <span className={`px-2 py-0.5 rounded text-2xs font-semibold border ${
                              pt.isTagged
                                ? 'bg-violet-50 text-violet-700 border-violet-200'
                                : 'bg-slate-100 text-slate-700 border-slate-200'
                            }`}>
                              {pt.mode || (pt.isTagged ? 'Tagged (Trunk)' : 'Untagged (Access)')}
                            </span>
                            <Badge variant={pt.status === 'UP' ? 'success' : 'neutral'} dot>
                              {pt.status}
                            </Badge>
                          </div>
                        </div>
                        <div className="text-xs font-mono space-y-1 text-slate-700">
                          <p>Tagging: <span className={pt.isTagged ? "text-violet-700 font-bold" : "text-slate-600 font-medium"}>{pt.vlanTag || 'Untagged / Access'}</span></p>
                          <p>Speed: <span className="text-brand-600 font-semibold">{pt.speed}</span></p>
                          <p>Duplex: {pt.duplex}</p>
                          <p>RX: {pt.rxBytes}</p>
                          <p>TX: {pt.txBytes}</p>
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="py-12 bg-slate-50 rounded-xl border border-dashed border-slate-300 text-center space-y-2">
                    <Network className="w-8 h-8 text-slate-400 mx-auto" />
                    <p className="text-sm font-semibold text-slate-900">This router does not report its LAN ports</p>
                    <p className="text-xs text-slate-500">Its firmware does not send port details to the server.</p>
                    <Badge variant="neutral">Status: NOT_RETURNED_BY_CPE</Badge>
                  </div>
                )}
              </div>
            )}

            {/* TAB 6: TR-069 RPC LOGS (Logs, Parameter Discovery, Custom RPCs, History & Topology) */}
            {activeTab === 'logs' && (
              <Segments
                value={logsSubView}
                onChange={(k) => setLogsSubView(k as any)}
                items={[
                  { id: 'logs', label: 'Events' },
                  { id: 'history', label: 'Signal and online history' },
                  { id: 'location', label: 'Fibre and place' },
                  { id: 'discovery', label: 'All router settings' },
                  { id: 'rpc', label: 'Expert commands' },
                ]}
              />
            )}

            {activeTab === 'logs' && logsSubView === 'logs' && (
              <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-card space-y-4">
                <h3 className="text-sm font-semibold text-slate-900">Events</h3>
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs font-mono">
                    <thead className="bg-slate-50 text-slate-500 border-b border-slate-200">
                      <tr>
                        <th className="p-3">Timestamp</th>
                        <th className="p-3">Severity</th>
                        <th className="p-3">Source</th>
                        <th className="p-3">Message</th>
                        <th className="p-3">Correlation ID</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {workspace.logs.map((lg: any, idx: number) => (
                        <tr key={idx} className="hover:bg-slate-50">
                          <td className="p-3 text-slate-500">{new Date(lg.timestamp).toLocaleTimeString()}</td>
                          <td className="p-3">
                            <Badge variant={lg.severity === 'WARN' ? 'warning' : 'info'}>{lg.severity}</Badge>
                          </td>
                          <td className="p-3 text-violet-800">{lg.source}</td>
                          <td className="p-3 text-slate-800">{lg.message}</td>
                          <td className="p-3 text-slate-400">{lg.correlationId}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {/* TAB CONTENT 9: LOCATION */}
            {(activeTab === 'location' || (activeTab === 'logs' && logsSubView === 'location')) && (
              <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
                <div className="flex justify-between items-center">
                  <h3 className="text-sm font-semibold text-slate-900">Place and fibre</h3>
                  <Badge variant={workspace.location?.status === 'LIVE' ? 'success' : 'neutral'}>
                    {workspace.location?.status || 'NO_DATA'}
                  </Badge>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="p-4 bg-slate-50 rounded-xl border border-slate-200 space-y-2">
                    <span className="text-xs font-semibold text-slate-500 ">Customer and address</span>
                    <p className="text-sm font-semibold text-slate-900">{workspace.location.subscriberName}</p>
                    <p className="text-xs text-brand-600 font-mono">Account: {workspace.location.accountNumber}</p>
                    <p className="text-xs text-slate-700">{workspace.location.address}</p>
                  </div>
                  <div className="p-4 bg-slate-50 rounded-xl border border-slate-200 space-y-2">
                    <span className="text-xs font-semibold text-slate-500 ">Fibre route</span>
                    <p className="text-xs font-mono text-slate-700">OLT Core: <span className="text-violet-800 font-semibold">{workspace.location.oltName}</span></p>
                    <p className="text-xs font-mono text-slate-700">PON Port: <span className="text-brand-700 font-semibold">{workspace.location.ponPort}</span></p>
                    <p className="text-xs font-mono text-slate-700">Fiber Route: <span className="text-emerald-800 font-semibold">{workspace.location.fiberRoute}</span></p>
                  </div>
                </div>
              </div>
            )}

            {/* TAB CONTENT 10: HISTORY */}
            {(activeTab === 'history' || (activeTab === 'logs' && logsSubView === 'history')) && (
              <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
                <h3 className="text-sm font-semibold text-slate-900">Signal and online history</h3>
                {workspace.optical?.history && workspace.optical.history.length > 0 ? (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs font-mono">
                      <thead className="bg-slate-50 text-slate-500 border-b border-slate-200">
                        <tr>
                          <th className="p-3">Timestamp</th>
                          <th className="p-3">RX Power</th>
                          <th className="p-3">TX Power</th>
                          <th className="p-3">Temperature</th>
                          <th className="p-3">Source</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {workspace.optical.history.map((h: any, idx: number) => (
                          <tr key={idx} className="hover:bg-slate-50">
                            <td className="p-3 text-slate-500">{new Date(h.timestamp).toLocaleString()}</td>
                            <td className="p-3 text-brand-600 font-semibold">{h.rxPowerDbm != null ? `${h.rxPowerDbm} dBm` : 'N/A'}</td>
                            <td className="p-3 text-emerald-700">{h.txPowerDbm != null ? `${h.txPowerDbm} dBm` : 'N/A'}</td>
                            <td className="p-3 text-slate-700">{h.temperatureC != null ? `${h.temperatureC} °C` : 'N/A'}</td>
                            <td className="p-3 text-violet-800">{h.source || 'TR-069'}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <div className="py-8 bg-slate-50 rounded-xl text-center text-xs text-slate-400 ">
                    No historical telemetry mutations recorded for this device session.
                  </div>
                )}
              </div>
            )}

            {/* TAB CONTENT 11: DISCOVERY */}
            {(activeTab === 'discovery' || (activeTab === 'logs' && logsSubView === 'discovery')) && (
              <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                  <div>
                    <h3 className="text-sm font-semibold text-slate-900">TR-098 / TR-181 Parameter Tree Explorer</h3>
                    <p className="text-xs text-slate-500">Real parameters returned by CPE ({workspace.rawParametersCount || workspace.discoveryTree?.length || 0} paths discovered)</p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <Button
                      size="sm"
                      variant="primary"
                      onClick={handleFetchParameters}
                      isLoading={isFetchingParams}
                      disabled={!isOnline || isFetchingParams}
                      className="text-xs"
                    >
                      <RefreshCw className={`w-3.5 h-3.5 mr-1.5 ${isFetchingParams ? 'animate-spin' : ''}`} />
                      <span>{isFetchingParams ? 'Syncing GPN -> GPV...' : 'Summon & Resync Tree'}</span>
                    </Button>
                    <div className="w-full sm:w-64">
                      <Input
                        placeholder="Search parameter path..."
                        value={discoverySearch}
                        onChange={(e) => setDiscoverySearch(e.target.value)}
                        icon={Search}
                      />
                    </div>
                  </div>
                </div>

                {/* Category Filter Pills */}
                <div className="flex flex-wrap items-center gap-1.5 pb-1">
                  {(['ALL', 'IDENTITY', 'WIFI', 'WAN', 'OPTICAL', 'HOSTS', 'PORTS', 'SYSTEM'] as const).map((cat) => (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => setDiscoveryCategory(cat)}
                      className={`px-2.5 py-1 rounded-lg text-xs font-semibold border transition ${
                        discoveryCategory === cat
                          ? 'bg-brand-600 text-white border-brand-600'
                          : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'
                      }`}
                    >
                      {cat}
                    </button>
                  ))}
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs font-mono">
                    <thead className="bg-slate-50 text-slate-500 border-b border-slate-200">
                      <tr>
                        <th className="p-3">Data Model Path</th>
                        <th className="p-3">Category</th>
                        <th className="p-3">Value</th>
                        <th className="p-3">Type</th>
                        <th className="p-3">Access</th>
                        <th className="p-3">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {workspace.discoveryTree && workspace.discoveryTree.length > 0 ? (
                        workspace.discoveryTree
                          .filter((p: any) => {
                            const matchesSearch = !discoverySearch || p.path.toLowerCase().includes(discoverySearch.toLowerCase()) || (p.category && p.category.toLowerCase().includes(discoverySearch.toLowerCase()));
                            if (!matchesSearch) return false;
                            if (discoveryCategory === 'ALL') return true;
                            const catUp = String(p.category || '').toUpperCase();
                            const pathLow = String(p.path || '').toLowerCase();
                            if (discoveryCategory === 'HOSTS') return catUp.includes('HOST') || catUp.includes('LAN') || pathLow.includes('hosts.host') || pathLow.includes('associateddevice');
                            if (discoveryCategory === 'WIFI') return catUp.includes('WI') || pathLow.includes('wlanconfiguration') || pathLow.includes('wifi.');
                            if (discoveryCategory === 'WAN') return catUp.includes('WAN') || catUp.includes('PPP') || catUp.includes('VLAN') || pathLow.includes('wanconnectiondevice') || pathLow.includes('device.ppp') || pathLow.includes('device.ip');
                            if (discoveryCategory === 'OPTICAL') return catUp.includes('OPTIC') || pathLow.includes('rxpower') || pathLow.includes('txpower') || pathLow.includes('optical');
                            if (discoveryCategory === 'IDENTITY') return catUp.includes('IDENT') || catUp.includes('DEVICE') || pathLow.includes('deviceinfo.');
                            if (discoveryCategory === 'PORTS') return catUp.includes('PORT') || catUp.includes('ETH') || pathLow.includes('ethernet');
                            return catUp.includes(discoveryCategory);
                          })
                          .map((param: any, idx: number) => (
                            <tr key={idx} className="hover:bg-slate-50">
                              <td className="p-3 text-brand-700 font-semibold">{param.path}</td>
                              <td className="p-3">
                                <Badge variant="info">{param.category || 'OTHER'}</Badge>
                              </td>
                              <td className="p-3 text-slate-900 font-semibold break-all">{String(param.value)}</td>
                              <td className="p-3 text-slate-500">{param.type}</td>
                              <td className="p-3">
                                <Badge variant={param.writable ? 'warning' : 'neutral'}>
                                  {param.writable ? 'Read/Write' : 'Read-Only'}
                                </Badge>
                              </td>
                              <td className="p-3">
                                <Badge variant={param.status === 'LIVE' ? 'success' : 'neutral'}>
                                  {param.status || 'SUPPORTED'}
                                </Badge>
                              </td>
                            </tr>
                          ))
                      ) : (
                        <tr>
                          <td colSpan={6} className="p-8 text-center text-slate-400 ">
                            No parameter tree paths discovered yet for this ONT.
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {/* TAB CONTENT 12: CUSTOM RPCS */}
            {(activeTab === 'rpc' || (activeTab === 'logs' && logsSubView === 'rpc')) && (
              <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
                <h3 className="text-sm font-semibold text-slate-900">Send a command to the router</h3>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="text-xs text-slate-500 block mb-1">Command</label>
                    <select
                      value={rpcSelected}
                      onChange={(e) => setRpcSelected(e.target.value)}
                      className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-xs text-slate-900 font-mono"
                    >
                      {workspace.rpcMethods.map((r: any) => (
                        <option key={r.name} value={r.name}>{r.name} ({r.protocol})</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="text-xs text-slate-500 block mb-1">Setting name</label>
                    <input
                      type="text"
                      value={rpcParam}
                      onChange={(e) => setRpcParam(e.target.value)}
                      className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-xs text-slate-900 font-mono"
                    />
                    {rpcSelected === 'SetParameterValues' && (
                      <input
                        type="text"
                        aria-label="New value"
                        placeholder="New value"
                        value={rpcValue}
                        onChange={(e) => setRpcValue(e.target.value)}
                        className="mt-2 w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-xs text-slate-900 font-mono"
                      />
                    )}
                  </div>
                  <div className="flex items-end">
                    <Button
                      variant="primary"
                      className="w-full"
                      onClick={handleRunRpc}
                      isLoading={rpcRunning}
                    >
                      <Play className="w-3.5 h-3.5 mr-1.5" />
                      <span>Send</span>
                    </Button>
                  </div>
                </div>

                {rpcOutput && (
                  <div className="p-4 bg-slate-50 rounded-xl border border-slate-200 space-y-1.5">
                    <span className="text-xs font-semibold text-brand-600 ">Answer:</span>
                    <pre className="text-xs font-mono text-emerald-700 bg-white p-3 rounded-lg overflow-x-auto whitespace-pre-wrap">
                      {rpcOutput}
                    </pre>
                  </div>
                )}
              </div>
            )}

            {/* TAB CONTENT 13: AUDIT TRAILS */}
            {/* TAB 7: FIRMWARE & TASKS */}
            {activeTab === 'queue' && (
              <Segments
                value={tasksSubView}
                onChange={(k) => setTasksSubView(k as any)}
                items={[
                  { id: 'queue', label: pendingCmdCount > 0 ? `Tasks (${pendingCmdCount})` : 'Tasks' },
                  { id: 'firmware', label: 'Firmware' },
                  { id: 'actions', label: 'Restart, reset and read' },
                  { id: 'audit', label: 'Who changed what' },
                ]}
              />
            )}

            {activeTab === 'queue' && tasksSubView === 'firmware' && (
              <div className="bg-white border border-slate-200 rounded-xl p-6 shadow-card space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-200 pb-4">
                  <div className="flex items-center space-x-2.5">
                    <div className="p-2 rounded-xl bg-brand-50 text-brand-600 border border-brand-200">
                      <UploadCloud className="w-4 h-4" />
                    </div>
                    <div>
                      <h3 className="text-sm font-semibold text-slate-900">TR-069 Firmware Image Deployment</h3>
                      <p className="text-xs text-slate-500">
                        Current ONT Software: <strong className="font-mono text-slate-900">{workspace.header.firmwareVersion}</strong> • Optical Brick-Protection Active (-27.0 dBm guard)
                      </p>
                    </div>
                  </div>
                  <Badge variant={isOnline ? 'success' : 'warning'}>{isOnline ? 'CPE Ready' : 'CPE Offline'}</Badge>
                </div>

                {firmwareDeployMsg && (
                  <div className="p-3 rounded-xl bg-brand-50 border border-brand-200 text-xs font-semibold text-brand-900">
                    {firmwareDeployMsg}
                  </div>
                )}

                {firmwaresList.length > 0 ? (
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-3 items-end">
                    <div className="md:col-span-2">
                      <label className="text-xs font-semibold text-slate-700 block mb-1">Select Published Firmware Package</label>
                      <select
                        value={selectedFirmwareId}
                        onChange={(e) => setSelectedFirmwareId(e.target.value)}
                        className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs font-mono text-slate-900"
                      >
                        {firmwaresList.map((fw: any) => (
                          <option key={fw._id} value={fw._id}>
                            {fw.vendor} {fw.modelName} — {fw.targetVersion} ({fw.fileName})
                          </option>
                        ))}
                      </select>
                    </div>
                    <Button
                      variant="primary"
                      onClick={handleDeployFirmware}
                      isLoading={isDeployingFirmware}
                      disabled={!isOnline || !selectedFirmwareId}
                    >
                      <UploadCloud className="w-4 h-4 mr-1.5" />
                      <span>Deploy &lt;cwmp:Download&gt;</span>
                    </Button>
                  </div>
                ) : (
                  <div className="p-6 bg-slate-50 rounded-xl border border-dashed border-slate-300 text-center space-y-1.5">
                    <p className="text-xs font-semibold text-slate-900">No firmware files added yet</p>
                    <p className="text-xs text-slate-500">
                      Register firmware binaries under Operator Firmware Repository to push signed TR-069 upgrades.
                    </p>
                  </div>
                )}
              </div>
            )}

            {(activeTab === 'audit' || (activeTab === 'queue' && tasksSubView === 'audit')) && (
              <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-200 pb-3">
                  <div>
                    <h3 className="text-sm font-semibold text-slate-900">Immutable Device Security Audit Trail</h3>
                    <p className="text-xs text-slate-500 mt-0.5">Real-time governance records of configuration dispatches, RPC invocations, and operator actions</p>
                  </div>
                  <Badge variant="purple">Who changed what</Badge>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs font-mono">
                    <thead className="bg-slate-50 text-slate-500 border-b border-slate-200">
                      <tr>
                        <th className="p-3">Timestamp</th>
                        <th className="p-3">User</th>
                        <th className="p-3">Action</th>
                        <th className="p-3">Correlation ID</th>
                        <th className="p-3">Result</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {workspace.auditLogs && workspace.auditLogs.length > 0 ? (
                        workspace.auditLogs.map((log: any, idx: number) => (
                          <tr key={idx} className="hover:bg-slate-50">
                            <td className="p-3 text-slate-500 whitespace-nowrap">
                              {log.timestamp ? new Date(log.timestamp).toLocaleString() : '—'}
                            </td>
                            <td className="p-3 text-slate-900 font-semibold">{log.user || 'system'}</td>
                            <td className="p-3">
                              <span className="text-brand-600 font-semibold">{log.action}</span>
                            </td>
                            <td className="p-3 text-slate-400 font-mono text-xs">{log.correlationId || '—'}</td>
                            <td className="p-3">
                              <Badge variant={log.result === 'FAILED' || log.result === 'ERROR' ? 'danger' : 'success'}>
                                {log.result || 'SUCCESS'}
                              </Badge>
                            </td>
                          </tr>
                        ))
                      ) : (
                        <tr>
                          <td colSpan={5} className="p-8 text-center text-slate-500">
                            <p className="font-sans font-medium text-sm">No device audit logs recorded yet.</p>
                            <p className="font-sans text-xs mt-1 text-slate-400">Any parameter writes, reboots, or diagnostics will be immutably recorded here.</p>
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {/* TAB CONTENT 14: PENDING UPDATES & COMMAND QUEUE */}
            {activeTab === 'queue' && tasksSubView === 'queue' && (
              <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4 shadow-sm">
                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 border-b border-slate-200 pb-4">
                  <div>
                    <div className="flex items-center space-x-2">
                      <ListOrdered className="w-5 h-5 text-[#E05638]" />
                      <h3 className="text-sm font-semibold text-slate-900">Asynchronous TR-069 Configuration Updates & Queue</h3>
                    </div>
                    <p className="text-xs text-slate-500 mt-0.5">
                      What was sent to the router, and what it answered
                    </p>
                  </div>
                  <div className="flex items-center space-x-2">
                    <Badge variant={pendingCmdCount > 0 ? 'warning' : 'success'}>
                      {pendingCmdCount > 0 ? `${pendingCmdCount} Pending / In-Flight` : 'All Synced'}
                    </Badge>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => fetchWorkspace(id)}
                      isLoading={isLoading}
                      title="Check again"
                    >
                      <RefreshCw className="w-3.5 h-3.5 mr-1.5" />
                      <span>Refresh Status</span>
                    </Button>
                  </div>
                </div>

                {workspace.queue && workspace.queue.length > 0 ? (
                  <div className="space-y-3.5">
                    {workspace.queue.map((cmd: any) => {
                      const isPending = cmd.status === 'pending' || cmd.status === 'queued';
                      const isSending = cmd.status === 'sending' || cmd.status === 'dispatching';
                      const isApplied = cmd.status === 'applied';
                      const isAppliedPending = cmd.status === 'applied_pending_verification';
                      const isVerifying = cmd.status === 'verifying';
                      const isVerified = cmd.status === 'verified';
                      const isVerificationFailed = cmd.status === 'verification_failed';
                      const isSuccess = cmd.status === 'success';
                      const isFailed = cmd.status === 'failed';
                      const isTimedOut = cmd.status === 'timed_out' || cmd.status === 'expired';
                      const isCanceled = cmd.status === 'canceled' || cmd.status === 'cancelled';

                      let badgeClass = 'bg-slate-100 text-slate-700 border-slate-300';
                      let badgeLabel = cmd.status ? cmd.status.toUpperCase() : 'UNKNOWN';
                      let badgeHelp = '';

                      if (isPending) {
                        badgeClass = 'bg-amber-50 text-amber-800 border-amber-300 animate-pulse';
                        badgeLabel = 'QUEUED / PENDING';
                        badgeHelp = 'Waiting for a CPE CWMP session.';
                      } else if (isSending) {
                        badgeClass = 'bg-brand-50 text-brand-800 border-brand-300 animate-pulse';
                        badgeLabel = 'SENDING / DISPATCHED';
                        badgeHelp = 'Configuration request is being sent or is awaiting a CPE response.';
                      } else if (isAppliedPending) {
                        badgeClass = 'bg-violet-50 text-violet-800 border-violet-300 animate-pulse';
                        badgeLabel = 'APPLIED_PENDING_VERIFICATION';
                        badgeHelp = 'CPE may have applied the change, but verification is pending.';
                      } else if (isVerifying) {
                        badgeClass = 'bg-brand-50 text-brand-800 border-brand-300 animate-pulse';
                        badgeLabel = 'VERIFYING';
                        badgeHelp = 'Querying CPE parameters via GetParameterValues.';
                      } else if (isVerified) {
                        badgeClass = 'bg-emerald-50 text-emerald-800 border-emerald-300';
                        badgeLabel = 'VERIFIED';
                        badgeHelp = 'Follow-up GetParameterValues confirmed the expected values.';
                      } else if (isVerificationFailed) {
                        badgeClass = 'bg-amber-50 text-amber-800 border-amber-300';
                        badgeLabel = 'VERIFICATION_FAILED';
                        badgeHelp = 'CPE reconnected but the expected values were not confirmed.';
                      } else if (isApplied || isSuccess) {
                        badgeClass = 'bg-brand-50 text-brand-800 border-brand-300';
                        badgeLabel = 'APPLIED / SUCCESS';
                        badgeHelp = 'CPE returned a successful SetParameterValuesResponse.';
                      } else if (isFailed) {
                        badgeClass = 'bg-rose-50 text-rose-800 border-rose-300';
                        badgeLabel = 'FAILED / REJECTED';
                        badgeHelp = 'CPE returned a CWMP fault or a definite transport failure.';
                      } else if (isTimedOut) {
                        badgeClass = 'bg-slate-100 text-slate-800 border-slate-300';
                        badgeLabel = 'TIMED_OUT';
                        badgeHelp = 'ACS-configured timeout expired without a response or verification result.';
                      } else if (isCanceled) {
                        badgeClass = 'bg-slate-100 text-slate-600 border-slate-300';
                        badgeLabel = 'CANCELED';
                        badgeHelp = 'Command was cancelled.';
                      }

                      return (
                        <div
                          key={cmd._id || cmd.id}
                          className="p-4 rounded-xl border border-slate-200 bg-slate-50 space-y-3 transition hover:border-slate-300"
                        >
                          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                            <div className="flex flex-col space-y-1">
                              <div className="flex items-center space-x-2.5">
                                <span className={`px-2.5 py-1 rounded-full text-xs font-semibold border ${badgeClass} flex items-center space-x-1.5`}>
                                  {isPending && <Clock className="w-3 h-3 animate-spin" />}
                                  {isSending && <Zap className="w-3 h-3 text-brand-600" />}
                                  {isAppliedPending && <RefreshCw className="w-3 h-3 text-violet-600 animate-spin" />}
                                  {isVerifying && <RefreshCw className="w-3 h-3 text-brand-600 animate-spin" />}
                                  {isVerified && <CheckCircle2 className="w-3 h-3 text-emerald-600" />}
                                  {isVerificationFailed && <AlertTriangle className="w-3 h-3 text-amber-600" />}
                                  {(isApplied || isSuccess) && <CheckCircle2 className="w-3 h-3 text-brand-600" />}
                                  {isFailed && <AlertCircle className="w-3 h-3 text-rose-600" />}
                                  {isTimedOut && <Clock className="w-3 h-3 text-slate-600" />}
                                  <span>{badgeLabel}</span>
                                </span>
                                <span className="text-xs font-semibold font-mono text-slate-900">{cmd.action}</span>
                                {cmd.dataModel && (
                                  <span className="text-2xs px-1.5 py-0.5 rounded bg-slate-200 text-slate-700 font-mono font-semibold">
                                    {cmd.dataModel}
                                  </span>
                                )}
                                {cmd.retryCount !== undefined && cmd.retryCount > 0 && (
                                  <span className="text-2xs px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 font-semibold">
                                    Retry #{cmd.retryCount}
                                  </span>
                                )}
                              </div>
                              {badgeHelp && (
                                <p className="text-xs text-slate-500 pl-1">{badgeHelp}</p>
                              )}
                            </div>

                            <div className="flex items-center space-x-2">
                              {/* Check if Fault 9005 or parameter rejected */}
                              {(() => {
                                const isFault9005 = cmd.faultCode === 9005 || cmd.retryable === false || (cmd.errorMessage && /Fault 9005/i.test(cmd.errorMessage));
                                if (isFault9005) {
                                  return (
                                    <Button
                                      size="sm"
                                      variant="outline"
                                      disabled={!isOnline || refreshingRegenCmdId === (cmd._id || cmd.id)}
                                      isLoading={refreshingRegenCmdId === (cmd._id || cmd.id)}
                                      title={!isOnline ? 'Device Offline' : 'Refresh parameter tree and regenerate configuration'}
                                      onClick={() => handleRefreshAndRegenerate(cmd._id || cmd.id)}
                                      className="text-xs font-semibold text-amber-900 border-amber-300 bg-amber-50 hover:bg-amber-100"
                                    >
                                      <RefreshCw className="w-3.5 h-3.5 mr-1 text-amber-700" />
                                      <span>Refresh parameter tree and regenerate configuration</span>
                                    </Button>
                                  );
                                }
                                if (isFailed || isVerificationFailed || isTimedOut || isCanceled) {
                                  return (
                                    <Button
                                      size="sm"
                                      variant="outline"
                                      disabled={!isOnline || retryingCmdId === (cmd._id || cmd.id)}
                                      isLoading={retryingCmdId === (cmd._id || cmd.id)}
                                      title={!isOnline ? 'Device Offline - configuration changes unavailable' : 'Re-queue this command'}
                                      onClick={() => handleRetryCommand(cmd._id || cmd.id)}
                                      className="text-xs font-semibold text-slate-700"
                                    >
                                      <RotateCcw className="w-3.5 h-3.5 mr-1" />
                                      <span>Retry</span>
                                    </Button>
                                  );
                                }
                                return null;
                              })()}

                              {/* Cancel button for pending/sending */}
                              {(isPending || isSending) && (
                                <Button
                                  size="sm"
                                  variant="danger"
                                  disabled={cancelingCmdId === (cmd._id || cmd.id)}
                                  isLoading={cancelingCmdId === (cmd._id || cmd.id)}
                                  onClick={() => handleCancelCommand(cmd._id || cmd.id)}
                                  className="text-xs"
                                >
                                  <X className="w-3.5 h-3.5 mr-1" />
                                  <span>Cancel Job</span>
                                </Button>
                              )}
                            </div>
                          </div>

                          {/* Error / Rejection Callout */}
                          {(() => {
                            const isFault9005 = cmd.faultCode === 9005 || cmd.retryable === false || (cmd.errorMessage && /Fault 9005/i.test(cmd.errorMessage));
                            const rejectedParam = cmd.faultParameter || (cmd.errorMessage && cmd.errorMessage.match(/Parameter:\s*([^)]+)/i)?.[1]?.trim());

                            if (isFault9005) {
                              return (
                                <div className="p-3.5 bg-rose-50 border border-rose-300 rounded-xl text-xs space-y-2">
                                  <div className="flex items-center space-x-2 text-rose-800 font-semibold">
                                    <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
                                    <span>Fault 9005: Invalid parameter name</span>
                                  </div>
                                  <div className="pl-6 space-y-1.5">
                                    <p className="text-slate-600 font-semibold">Parameter:</p>
                                    <code className="px-2.5 py-1 bg-white border border-rose-200 rounded-md font-mono text-xs text-rose-950 font-semibold break-all block shadow-xs">
                                      {rejectedParam || 'Parameter not accepted by CPE'}
                                    </code>
                                    <p className="text-rose-700 font-medium text-xs pt-0.5">
                                      CPE rejected parameter path {rejectedParam || 'specified'}. Refresh the device parameter tree before retrying.
                                    </p>
                                  </div>
                                </div>
                              );
                            }

                            if (cmd.errorMessage) {
                              return (
                                <div className="p-3 bg-rose-50 border border-rose-200 rounded-lg text-xs text-rose-900 font-medium flex items-start space-x-2">
                                  <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                                  <div>
                                    <span className="font-semibold">Error Reason: </span>
                                    <span>{cmd.errorMessage}</span>
                                  </div>
                                </div>
                              );
                            }

                            return null;
                          })()}

                          {/* Verification Parameter Mismatches Callout */}
                          {cmd.verificationResult && !cmd.verificationResult.verified && cmd.verificationResult.mismatches && cmd.verificationResult.mismatches.length > 0 && (
                            <div className="p-3 bg-amber-50 border border-amber-200 rounded-lg text-xs text-amber-900 font-medium space-y-1">
                              <div className="flex items-center space-x-1.5 font-semibold text-amber-800">
                                <AlertTriangle className="w-3.5 h-3.5 text-amber-600" />
                                <span>Verification Parameter Mismatches:</span>
                              </div>
                              <ul className="list-disc list-inside space-y-0.5 font-mono text-xs">
                                {cmd.verificationResult.mismatches.map((m: string, idx: number) => (
                                  <li key={idx}>{m}</li>
                                ))}
                              </ul>
                            </div>
                          )}

                          {/* Confirmed Verified Parameters Callout */}
                          {cmd.verificationResult && cmd.verificationResult.verified && (
                            <div className="p-2.5 bg-emerald-50 border border-emerald-200 rounded-lg text-xs text-emerald-900 font-medium flex items-center space-x-2">
                              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                              <span>The router confirmed the new settings.</span>
                            </div>
                          )}

                          {/* Command Payload Summary */}
                          {cmd.parameters && (
                            <div className="p-3 bg-white border border-slate-200 rounded-lg text-xs font-mono text-slate-700 space-y-1">
                              <span className="text-2xs font-semibold text-slate-500 block font-sans">Settings sent:</span>
                              {cmd.parameters.wifi24?.ssid && <p>• 2.4G SSID: <span className="font-semibold text-slate-900">{cmd.parameters.wifi24.ssid}</span></p>}
                              {cmd.parameters.wifi5g?.ssid && <p>• 5G SSID: <span className="font-semibold text-slate-900">{cmd.parameters.wifi5g.ssid}</span></p>}
                              {cmd.parameters.wan?.pppoeUsername && <p>• PPPoE Username: <span className="font-semibold text-brand-600">{cmd.parameters.wan.pppoeUsername}</span></p>}
                              {cmd.parameters.wan?.vlanId && <p>• VLAN ID: <span className="font-semibold text-emerald-700">{cmd.parameters.wan.vlanId}</span></p>}
                              {cmd.parameters.action && <p>• Action: <span className="font-semibold text-violet-700">{cmd.parameters.action}</span></p>}
                              {cmd.parameters.tr069ParamValues && cmd.parameters.tr069ParamValues.length > 0 && (
                                <div className="mt-2 pt-2 border-t border-slate-100 space-y-1">
                                  <p className="text-2xs font-semibold text-slate-500 font-sans">
                                    TR-069 SetParameterValues Dispatched ({cmd.parameters.tr069ParamValues.length}):
                                  </p>
                                  {cmd.parameters.tr069ParamValues.map((p: any, idx: number) => {
                                    const pName = Array.isArray(p) ? p[0] : (p.name || p.path);
                                    let pVal = Array.isArray(p) ? p[1] : p.value;
                                    const pType = Array.isArray(p) ? p[2] : p.type;
                                    if (typeof pName === 'string' && pName.toLowerCase().includes('password')) {
                                      pVal = '••••••••';
                                    }
                                    return (
                                      <div key={idx} className="flex flex-wrap items-center justify-between text-xs bg-slate-50 p-1.5 rounded border border-slate-200">
                                        <span className="text-brand-700 font-semibold break-all">{pName}</span>
                                        <div className="flex items-center space-x-2">
                                          <span className="text-slate-900 font-semibold">{String(pVal)}</span>
                                          <span className="text-2xs text-slate-500 bg-slate-200 px-1 py-0.2 rounded font-sans">{pType || 'string'}</span>
                                        </div>
                                      </div>
                                    );
                                  })}
                                </div>
                              )}
                            </div>
                          )}

                          {/* Audit & Execution Timing */}
                          <div className="flex flex-wrap items-center justify-between text-xs text-slate-500 font-mono pt-1">
                            <div className="flex items-center space-x-3">
                              <span>Queued: {cmd.queuedAt ? new Date(cmd.queuedAt).toLocaleString() : 'N/A'}</span>
                              {cmd.completedAt && <span>Completed: {new Date(cmd.completedAt).toLocaleString()}</span>}
                            </div>
                            <div className="text-right">
                              <span>Operator: {cmd.requestedBy?.email || 'admin'}</span>
                              {cmd.correlationId && <span className="ml-2 text-slate-400">({cmd.correlationId})</span>}
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <div className="py-12 bg-slate-50 rounded-xl border border-dashed border-slate-300 text-center space-y-2">
                    <CheckCircle2 className="w-8 h-8 text-emerald-500 mx-auto" />
                    <p className="text-sm font-semibold text-slate-900">Command Queue is Idle</p>
                    <p className="text-xs text-slate-500">All dispatched TR-069 configuration changes and RPCs have completed successfully.</p>
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </StateWrapper>

      {/* Edit Configuration Modal */}
      <Modal
        isOpen={isConfigOpen}
        onClose={() => setIsConfigOpen(false)}
        title={`Edit ONT Configuration — ${workspace?.header?.serialNumber || ''}`}
        subtitle="Change settings on the router"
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
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div>
                <label className="text-xs font-medium text-slate-700 block mb-1">Channel</label>
                <select
                  value={configForm.wifi24Channel}
                  onChange={(e) => setConfigForm({ ...configForm, wifi24Channel: Number(e.target.value) })}
                  className="w-full bg-white border border-slate-200 rounded-lg px-3 py-2 text-xs text-slate-900"
                >
                  <option value={0}>Automatic (no change)</option>
                  {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11].map((ch) => (
                    <option key={ch} value={ch}>Channel {ch}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="text-xs font-medium text-slate-700 block mb-1">Bandwidth</label>
                <select
                  value={configForm.wifi24BandwidthMhz}
                  onChange={(e) => setConfigForm({ ...configForm, wifi24BandwidthMhz: Number(e.target.value) })}
                  className="w-full bg-white border border-slate-200 rounded-lg px-3 py-2 text-xs text-slate-900"
                >
                  <option value={0}>Not reported (no change)</option>
                  <option value={20}>20 MHz</option>
                  <option value={40}>40 MHz</option>
                </select>
              </div>
              <div>
                <label className="text-xs font-medium text-slate-700 block mb-1">Security</label>
                <select
                  value={configForm.wifi24SecurityMode}
                  onChange={(e) => setConfigForm({ ...configForm, wifi24SecurityMode: e.target.value })}
                  className="w-full bg-white border border-slate-200 rounded-lg px-3 py-2 text-xs text-slate-900"
                >
                  <option value="WPA2-PSK">WPA2-PSK</option>
                  <option value="WPA/WPA2-PSK">WPA/WPA2-PSK</option>
                  <option value="WPA3-PSK">WPA3-PSK</option>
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

          {/* Wi-Fi 5.0 GHz Section (Only when hardware supports Dual-Band) */}
          {workspace?.wifi?.band5g?.supported !== false && (
            <div className="p-3.5 bg-slate-50 rounded-xl border border-slate-200 space-y-3">
              <h4 className="text-xs font-semibold text-violet-700">Wi-Fi 5.0 GHz Configuration</h4>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <Input
                  label="5.0 GHz SSID"
                  value={configForm.wifi5gSsid}
                  onChange={(e) => setConfigForm({ ...configForm, wifi5gSsid: e.target.value })}
                />
                <Input
                  label="New 5G Password (leave empty to keep)"
                  type="password"
                  placeholder="••••••••"
                  value={configForm.wifi5gPassword}
                  onChange={(e) => setConfigForm({ ...configForm, wifi5gPassword: e.target.value })}
                />
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div>
                  <label className="text-xs font-medium text-slate-700 block mb-1">Channel</label>
                  <select
                    value={configForm.wifi5gChannel}
                    onChange={(e) => setConfigForm({ ...configForm, wifi5gChannel: Number(e.target.value) })}
                    className="w-full bg-white border border-slate-200 rounded-lg px-3 py-2 text-xs text-slate-900"
                  >
                    <option value={0}>Automatic (no change)</option>
                    {[36, 40, 44, 48, 149, 153, 157, 161].map((ch) => (
                      <option key={ch} value={ch}>Channel {ch}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="text-xs font-medium text-slate-700 block mb-1">Bandwidth</label>
                  <select
                    value={configForm.wifi5gBandwidthMhz}
                    onChange={(e) => setConfigForm({ ...configForm, wifi5gBandwidthMhz: Number(e.target.value) })}
                    className="w-full bg-white border border-slate-200 rounded-lg px-3 py-2 text-xs text-slate-900"
                  >
                    <option value={0}>Not reported (no change)</option>
                    <option value={20}>20 MHz</option>
                    <option value={40}>40 MHz</option>
                    <option value={80}>80 MHz</option>
                  </select>
                </div>
                <div>
                  <label className="text-xs font-medium text-slate-700 block mb-1">Security</label>
                  <select
                    value={configForm.wifi5gSecurityMode}
                    onChange={(e) => setConfigForm({ ...configForm, wifi5gSecurityMode: e.target.value })}
                    className="w-full bg-white border border-slate-200 rounded-lg px-3 py-2 text-xs text-slate-900"
                  >
                    <option value="WPA2-PSK">WPA2-PSK</option>
                    <option value="WPA/WPA2-PSK">WPA/WPA2-PSK</option>
                    <option value="WPA3-PSK">WPA3-PSK</option>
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
          )}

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

      {/* Action Confirmation Modal */}
      <Modal
        isOpen={!!actionConfirm}
        onClose={() => setActionConfirm(null)}
        title={`Confirm Action: ${actionConfirm?.label}`}
        subtitle="This goes straight to the customer's router."
        maxWidth="md"
      >
        <div className="space-y-4">
          <p className="text-xs text-slate-700">
            Are you sure you want to execute <span className="font-semibold text-slate-900">{actionConfirm?.label}</span> on ONT{' '}
            <span className="font-mono text-brand-600">{workspace?.header?.serialNumber}</span>?
          </p>
          {actionConfirm?.danger && (
            <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-800 text-xs">
              Warning: This is a high-risk operation that will restore the device to factory defaults and terminate customer connectivity.
            </div>
          )}
          <div className="flex justify-end space-x-3 pt-2">
            <Button variant="outline" onClick={() => setActionConfirm(null)}>
              Cancel
            </Button>
            <Button
              variant={actionConfirm?.danger ? 'danger' : 'primary'}
              onClick={handleExecuteAction}
              isLoading={actionExecuting}
            >
              <span>Yes, send</span>
            </Button>
          </div>
        </div>
      </Modal>

      {/* Delete Device Modal */}
      <Modal
        isOpen={deleteConfirmOpen}
        onClose={() => setDeleteConfirmOpen(false)}
        title="Delete ONT Device"
        subtitle={`Serial: ${workspace?.header?.serialNumber || ''}`}
        maxWidth="md"
      >
        <div className="space-y-4">
          <div className="p-4 bg-rose-50 border border-rose-200 rounded-xl flex items-start space-x-3">
            <AlertTriangle className="w-5 h-5 text-rose-700 shrink-0 mt-0.5" />
            <div>
              <p className="text-sm font-semibold text-slate-900">Permanently Delete ONT?</p>
              <p className="text-xs text-slate-500 mt-1">
                Are you sure you want to permanently delete ONT <code className="font-mono font-semibold text-rose-700">{workspace?.header?.serialNumber}</code> from your fleet? Any subscriber bindings and telemetry will be unlinked.
              </p>
            </div>
          </div>

          <div className="flex justify-end space-x-3 pt-3 border-t border-slate-200">
            <Button variant="outline" onClick={() => setDeleteConfirmOpen(false)}>
              Cancel
            </Button>
            <Button variant="danger" isLoading={isDeleting} onClick={handleDeleteDevice}>
              <Power className="w-4 h-4 mr-1.5" />
              <span>Confirm & Delete ONT</span>
            </Button>
          </div>
        </div>
      </Modal>

      {/* Full-Screen 30-Second Progress Overlay */}
      {isOverlayActive && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/35 p-4 animate-fadeIn">
          <div className="bg-white rounded-xl p-8 max-w-md w-full shadow-card border border-slate-200 text-center space-y-6">
            <div className="relative w-24 h-24 mx-auto flex items-center justify-center">
              <div className="absolute inset-0 rounded-full border-4 border-slate-100 border-t-[#E05638] animate-spin" />
              <span className="text-2xl font-semibold tabular-nums text-slate-800">{overlaySecondsLeft}s</span>
            </div>
            <div className="space-y-2">
              <h3 className="text-base font-semibold text-slate-900">{overlayTitle}</h3>
              <p className="text-xs text-slate-500">
                Sent. Waiting for the router to confirm.
              </p>
            </div>
            <div className="p-3.5 bg-amber-50 rounded-xl border border-amber-200 text-xs text-amber-800 font-medium text-left space-y-1">
              <div className="flex items-center space-x-1.5 font-semibold text-amber-950">
                <Clock className="w-3.5 h-3.5" />
                <span>Non-Blocking Flow Guarantee</span>
              </div>
              <p>
                If ONT does not ack within {overlaySecondsLeft}s, this overlay will automatically dismiss and move to <span className="font-semibold text-amber-900">Pending Updates</span> without blocking your UI.
              </p>
            </div>
            <div className="flex justify-center">
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  setIsOverlayActive(false);
                  setPendingToast({
                    type: 'info',
                    message: 'Request moved to "Pending Updates". You can continue other work while ONT synchronizes.',
                  });
                }}
              >
                <span>Continue in Background</span>
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* Slide-Over WAN Interface Edit Drawer */}
      <WanSlideOverDrawer
        isOpen={wanDrawerOpen}
        deviceId={id || ''}
        profile={wanDrawerProfile}
        availableLanPorts={workspace?.wan?.availableLanPorts}
        lanPortCount={workspace?.wan?.lanPortCount}
        onClose={() => setWanDrawerOpen(false)}
        onSaved={(cmdId) => {
          if (cmdId) {
            start30sCommandTracking(cmdId, 'Applying WAN interface configuration on ONT (up to 30s)...');
          }
          if (id) fetchWorkspace(id, true);
        }}
      />
    </Shell>
  );
};
