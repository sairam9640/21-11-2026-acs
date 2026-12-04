import React, { useState, useEffect, useMemo } from 'react';
import {
  Globe,
  Radio,
  Wifi,
  Shield,
  Layers,
  CheckCircle2,
  AlertCircle,
  Clock,
  Plus,
  Trash2,
  Copy,
  RotateCcw,
  Save,
  Eye,
  EyeOff,
  Network,
  Server,
  Zap,
  X,
  AlertTriangle,
  FileCode,
  History,
  Lock,
  Activity,
  ShieldCheck,
  Bookmark,
  Undo2,
  Sliders,
} from 'lucide-react';
import { Badge } from '../ui/Badge.js';
import { Button } from '../ui/Button.js';
import { Modal } from '../ui/Modal.js';
import { api } from '../../services/api.js';
import { useAuth } from '../../context/AuthContext.js';

export interface WanProfileData {
  _id?: string;
  name: string;
  transMode?: 'PON' | 'Ethernet';
  mode?: 'Route' | 'Bridge';
  enableWan?: boolean;
  bearerService?: 'INTERNET' | 'TR069' | 'VOIP' | 'VOICE' | 'IPTV' | 'OTHER' | string;
  linkMode?: 'PPP' | 'IP';
  ipProtocol?: 'IPv4' | 'IPv6' | 'IPv4/IPv6';
  ipAssignment?: 'DHCP' | 'Static';
  connectionType: 'PPPoE' | 'IPoE_DHCP' | 'Static' | 'Bridge';
  serviceType?: string;
  serviceUsage?: {
    internet?: boolean;
    voip?: boolean;
    tr069?: boolean;
    iptvDhcp?: boolean;
    iptvBridge?: boolean;
    other?: boolean;
  };
  vlanMode?: 'TAG' | 'UNTAG' | 'TRANSPARENT';
  vlanEnabled?: boolean;
  vlanId: number;
  vlanPriority8021p?: number;
  multicastVlanId?: number;
  enableDhcpServer?: boolean;
  mtu?: number;
  natEnabled?: boolean;
  firewallEnabled?: boolean;
  dnsStatus?: 'Enable' | 'Disable';
  primaryDns?: string;
  secondaryDns?: string;
  wanPortBindings?: string[];
  lanPortBindings?: string[];
  ssidBindings?: string[];
  pppoeUsername?: string;
  pppoePasswordEncrypted?: string;
  pppoePassword?: string;
  pppoePasswordMasked?: string;
  passwordConfigured?: boolean;
  serviceName?: string;
  enablePppoeBridgeMode?: boolean;
  acsUrl?: string;
  acsUsername?: string;
  acsPassword?: string;
  periodicInformEnable?: boolean;
  periodicInformInterval?: number;
  voipSipServer?: string;
  cpeObjectPath?: string;
  isProtected?: boolean;
  voipSipPort?: number;
  voipAccount?: string;
  voipPassword?: string;
  ipAddress?: string;
  subnetMask?: string;
  gateway?: string;
  status?: 'Connected' | 'Disconnected' | 'Connecting' | 'Provisioning';
  isDefault?: boolean;
  lastKnownGoodBackup?: any;
  lastError?: string;
}

interface WanManagementSuiteProps {
  deviceId: string;
  device: any;
  onRefreshTelemetry?: () => void;
  onCommandQueued?: (commandId: string, title?: string) => void;
}

type PresetTemplateId = 'pppoe_internet' | 'ipoe_dhcp' | 'static_biz' | 'bridge_iptv' | 'voice_sip';

export const WanManagementSuite: React.FC<WanManagementSuiteProps> = ({
  deviceId,
  device,
  onRefreshTelemetry,
  onCommandQueued,
}) => {
  const { tenant } = useAuth();
  const tenantSlug = (tenant?.slug || 'operator').trim().toLowerCase();
  const [profiles, setProfiles] = useState<WanProfileData[]>([]);
  const [selectedProfileId, setSelectedProfileId] = useState<string>('');
  const [activeForm, setActiveForm] = useState<WanProfileData | null>(null);

  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [isSyncing, setIsSyncing] = useState<boolean>(false);
  const [isSaving, setIsSaving] = useState<boolean>(false);
  const [isCommitting, setIsCommitting] = useState<boolean>(false);
  const [isRollingBack, setIsRollingBack] = useState<boolean>(false);
  const [isBackingUp, setIsBackingUp] = useState<boolean>(false);

  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [showTr069Mapping, setShowTr069Mapping] = useState<boolean>(false);
  const [showPassword, setShowPassword] = useState<boolean>(false);
  const [showAcsPassword, setShowAcsPassword] = useState<boolean>(false);
  const [showVoipPassword, setShowVoipPassword] = useState<boolean>(false);

  // Diff Modal State
  const [isDiffModalOpen, setIsDiffModalOpen] = useState<boolean>(false);
  const [diffList, setDiffList] = useState<any[]>([]);

  // Delete Modal State
  const [deleteConfirmProfile, setDeleteConfirmProfile] = useState<WanProfileData | null>(null);

  const modelUpper = String(device?.modelName || '').toUpperCase();
  const inferred2Port = /4410|PLATINUM[-_ ]?4410|GX[-_ ]?4410|EARTH|1010|1001|2[-_ ]?PORT/i.test(modelUpper);
  const supportsVoip = /2122|4420|VOIP|VOICE|FXS|HGU|G-140W|G-240W|F670/i.test(modelUpper);

  const [hardwareCaps, setHardwareCaps] = useState<{
    lanPortCount: number;
    is2PortModel: boolean;
    availableLanPorts: Array<{ id: string; label: string }>;
  } | null>(null);

  const is2PortModel = hardwareCaps ? hardwareCaps.is2PortModel : (device?.lanPortCount ? device.lanPortCount <= 2 : inferred2Port);
  const lanPortCount = hardwareCaps ? hardwareCaps.lanPortCount : (device?.lanPortCount || (is2PortModel ? 2 : 4));

  const availableLanPorts = useMemo(() => {
    if (hardwareCaps?.availableLanPorts?.length) return hardwareCaps.availableLanPorts;
    return is2PortModel
      ? [
          { id: 'LAN1', label: 'LAN 1 (GE)' },
          { id: 'LAN2', label: 'LAN 2 (FE)' },
        ]
      : [
          { id: 'LAN1', label: 'LAN 1 (GE)' },
          { id: 'LAN2', label: 'LAN 2' },
          { id: 'LAN3', label: 'LAN 3' },
          { id: 'LAN4', label: 'LAN 4' },
        ];
  }, [hardwareCaps, is2PortModel]);

  const normalizeLanBindingsForHardware = (bindings?: string[], count = lanPortCount): string[] => {
    const valid = new Set(Array.from({ length: count }, (_, i) => `LAN${i + 1}`));
    const out: string[] = [];
    for (const rawItem of Array.isArray(bindings) ? bindings : []) {
      const u = String(rawItem || '').toUpperCase().replace(/\s+/g, '');
      const mapped = u === 'FE' || u === 'ETH1' ? 'LAN1' : u === 'GE' || u === 'ETH2' ? 'LAN2' : /^ETH\d+$/.test(u) ? u.replace('ETH', 'LAN') : u;
      if (valid.has(mapped) && !out.includes(mapped)) out.push(mapped);
    }
    return out;
  };

  const availableSsids = [
    { id: 'SSID1', label: 'SSID 1 (Primary)' },
    { id: 'SSID2', label: 'SSID 2 (Guest)' },
    { id: 'SSID3', label: 'SSID 3 (IoT)' },
    { id: 'SSID4', label: 'SSID 4 (Secondary)' },
  ];

  const initDefaultProfile = () => {
    const defaultProf: WanProfileData = {
      name: '2_INTERNET_R_VID_100',
      transMode: 'PON',
      mode: 'Route',
      enableWan: true,
      bearerService: 'INTERNET',
      linkMode: 'PPP',
      ipProtocol: 'IPv4',
      ipAssignment: 'DHCP',
      connectionType: 'PPPoE',
      serviceType: 'INTERNET',
      vlanMode: 'TAG',
      vlanEnabled: true,
      vlanId: 100,
      vlanPriority8021p: 0,
      multicastVlanId: -1,
      enableDhcpServer: true,
      mtu: 1492,
      natEnabled: true,
      dnsStatus: 'Disable',
      primaryDns: '',
      secondaryDns: '',
      wanPortBindings: ['WAN1'],
      lanPortBindings: is2PortModel ? ['LAN1', 'LAN2'] : ['LAN1', 'LAN2', 'LAN3', 'LAN4'],
      ssidBindings: ['SSID1'],
      pppoeUsername: '',
      pppoePassword: '',
      serviceName: '',
      enablePppoeBridgeMode: false,
      ipAddress: '',
      subnetMask: '0.0.0.0',
      gateway: '',
      status: 'Connecting',
      isDefault: true,
    };
    setProfiles([defaultProf]);
    setSelectedProfileId('0');
    setActiveForm(defaultProf);
  };

  const fetchProfiles = async () => {
    if (!deviceId) return;
    setIsLoading(true);
    setErrorMsg(null);
    try {
      const res: any = await api.getWanProfiles(deviceId);
      const nextCaps = res?.hardwareCapabilities || hardwareCaps;
      const nextPortCount = nextCaps?.lanPortCount || lanPortCount;
      if (res?.hardwareCapabilities) {
        setHardwareCaps(res.hardwareCapabilities);
      }
      if (res.success && res.profiles) {
        const normalizedList = res.profiles.map((p: any) => ({
          ...p,
          lanPortBindings: p.isProtected ? [] : normalizeLanBindingsForHardware(p.lanPortBindings, nextPortCount),
        }));
        setProfiles(normalizedList);
        if (normalizedList.length > 0) {
          const internetProf =
            normalizedList.find(
              (p: any) =>
                p.bearerService === 'INTERNET' ||
                p.serviceType === 'INTERNET' ||
                p.connectionType === 'PPPoE' ||
                /INTERNET|PPP/i.test(p.name || '')
            ) || normalizedList.find((p: any) => !p.isProtected && p.serviceType !== 'TR069');
          const current =
            (selectedProfileId && normalizedList.find((p: any) => (p._id || p.name) === selectedProfileId)) ||
            internetProf ||
            normalizedList[0];
          setSelectedProfileId(current._id || '0');
          setActiveForm(JSON.parse(JSON.stringify(current)));
        } else {
          initDefaultProfile();
        }
      }
    } catch (err: any) {
      setErrorMsg(err.message || 'Failed to load WAN profiles');
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    setHardwareCaps(null);
    setSelectedProfileId('');
    fetchProfiles();
  }, [deviceId]);

  const handleSelectProfile = (prof: WanProfileData, idxFallback = 0) => {
    setSelectedProfileId(prof._id || String(idxFallback));
    const clone = JSON.parse(JSON.stringify(prof));
    clone.lanPortBindings = clone.isProtected ? [] : normalizeLanBindingsForHardware(clone.lanPortBindings);
    setActiveForm(clone);
    setSuccessMsg(null);
    setErrorMsg(null);
  };

  const handleAddNewWanConnection = () => {
    const nextSlot = profiles.length + 1;
    const newProf: WanProfileData = {
      name: `${nextSlot}_INTERNET_R_VID_100`,
      transMode: 'PON',
      mode: 'Route',
      enableWan: true,
      bearerService: 'INTERNET',
      linkMode: 'PPP',
      ipProtocol: 'IPv4',
      ipAssignment: 'DHCP',
      connectionType: 'PPPoE',
      serviceType: 'INTERNET',
      vlanMode: 'TAG',
      vlanEnabled: true,
      vlanId: 100,
      vlanPriority8021p: 0,
      multicastVlanId: -1,
      enableDhcpServer: true,
      mtu: 1492,
      natEnabled: true,
      dnsStatus: 'Disable',
      primaryDns: '',
      secondaryDns: '',
      wanPortBindings: ['WAN1'],
      lanPortBindings: ['LAN1', 'LAN2'],
      ssidBindings: ['SSID1'],
      pppoeUsername: '',
      pppoePassword: '',
      serviceName: '',
      enablePppoeBridgeMode: false,
      ipAddress: '',
      subnetMask: '',
      gateway: '',
      status: 'Disconnected',
      isDefault: false,
    };
    setSelectedProfileId('NEW_TEMP');
    setActiveForm(newProf);
    setSuccessMsg(null);
    setErrorMsg(null);
  };

  const applyServicePreset = (presetId: PresetTemplateId) => {
    if (!activeForm) return;
    const defaultLan = ['LAN1', 'LAN2'];
    if (presetId === 'pppoe_internet') {
      setActiveForm({
        ...activeForm,
        mode: 'Route',
        enableWan: true,
        bearerService: 'INTERNET',
        serviceType: 'INTERNET',
        linkMode: 'PPP',
        connectionType: 'PPPoE',
        ipAssignment: 'DHCP',
        vlanMode: 'TAG',
        vlanEnabled: true,
        vlanId: activeForm.vlanId || 100,
        mtu: 1492,
        natEnabled: true,
        enableDhcpServer: true,
        lanPortBindings: activeForm.lanPortBindings?.length ? normalizeLanBindingsForHardware(activeForm.lanPortBindings) : defaultLan,
        ssidBindings: activeForm.ssidBindings?.length ? activeForm.ssidBindings : ['SSID1'],
      });
    } else if (presetId === 'ipoe_dhcp') {
      setActiveForm({
        ...activeForm,
        mode: 'Route',
        enableWan: true,
        bearerService: 'INTERNET',
        serviceType: 'INTERNET',
        linkMode: 'IP',
        ipAssignment: 'DHCP',
        connectionType: 'IPoE_DHCP',
        vlanMode: 'TAG',
        vlanEnabled: true,
        vlanId: activeForm.vlanId || 100,
        mtu: 1500,
        natEnabled: true,
        enableDhcpServer: true,
        lanPortBindings: activeForm.lanPortBindings?.length ? normalizeLanBindingsForHardware(activeForm.lanPortBindings) : defaultLan,
        ssidBindings: activeForm.ssidBindings?.length ? activeForm.ssidBindings : ['SSID1'],
      });
    } else if (presetId === 'static_biz') {
      setActiveForm({
        ...activeForm,
        mode: 'Route',
        enableWan: true,
        bearerService: 'INTERNET',
        serviceType: 'INTERNET',
        linkMode: 'IP',
        ipAssignment: 'Static',
        connectionType: 'Static',
        vlanMode: 'TAG',
        vlanEnabled: true,
        vlanId: activeForm.vlanId || 100,
        mtu: 1500,
        natEnabled: true,
        enableDhcpServer: true,
        dnsStatus: 'Enable',
        primaryDns: activeForm.primaryDns || '8.8.8.8',
        secondaryDns: activeForm.secondaryDns || '1.1.1.1',
        lanPortBindings: activeForm.lanPortBindings?.length ? normalizeLanBindingsForHardware(activeForm.lanPortBindings) : defaultLan,
        ssidBindings: activeForm.ssidBindings?.length ? activeForm.ssidBindings : ['SSID1'],
      });
    } else if (presetId === 'bridge_iptv') {
      setActiveForm({
        ...activeForm,
        mode: 'Bridge',
        enableWan: true,
        bearerService: 'IPTV',
        serviceType: 'IPTV',
        linkMode: 'IP',
        ipAssignment: 'DHCP',
        connectionType: 'Bridge',
        vlanMode: 'TAG',
        vlanEnabled: true,
        vlanId: activeForm.vlanId || 200,
        mtu: 1500,
        natEnabled: false,
        enableDhcpServer: false,
        lanPortBindings: is2PortModel ? ['LAN2'] : ['LAN4'],
        ssidBindings: [],
      });
    } else if (presetId === 'voice_sip') {
      setActiveForm({
        ...activeForm,
        mode: 'Route',
        enableWan: true,
        bearerService: 'VOICE',
        serviceType: 'VOICE',
        linkMode: 'IP',
        ipAssignment: 'DHCP',
        connectionType: 'IPoE_DHCP',
        vlanMode: 'TAG',
        vlanEnabled: true,
        vlanId: activeForm.vlanId || 300,
        mtu: 1500,
        natEnabled: false,
        enableDhcpServer: false,
        lanPortBindings: [],
        ssidBindings: [],
      });
    }
  };

  const handleCloneProfile = async (prof: WanProfileData) => {
    if (!prof._id) return;
    try {
      setIsSaving(true);
      const res = await api.duplicateWanProfile(deviceId, prof._id);
      if (res.success) {
        setSuccessMsg(`Cloned WAN Profile "${prof.name}" successfully.`);
        await fetchProfiles();
      }
    } catch (err: any) {
      setErrorMsg(err.message || 'Failed to clone profile');
    } finally {
      setIsSaving(false);
    }
  };

  const handleRefreshLiveCpe = async () => {
    setIsSyncing(true);
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      const res: any = await api.syncLiveWanProfiles(deviceId);
      if (res?.hardwareCapabilities) {
        setHardwareCaps(res.hardwareCapabilities);
      }
      const nextCount = res?.hardwareCapabilities?.lanPortCount || lanPortCount;
      if (res.success && res.profiles) {
        const normalizedList = res.profiles.map((p: any) => ({
          ...p,
          lanPortBindings: p.isProtected ? [] : normalizeLanBindingsForHardware(p.lanPortBindings, nextCount),
        }));
        setProfiles(normalizedList);
        const internetProf = normalizedList.find(
          (p: any) =>
            p.bearerService === 'INTERNET' ||
            p.serviceType === 'INTERNET' ||
            p.name?.includes('INTERNET')
        );
        const current =
          (selectedProfileId && normalizedList.find((p: any) => p._id === selectedProfileId)) ||
          internetProf ||
          normalizedList[0];
        if (current) {
          setSelectedProfileId(current._id || '0');
          setActiveForm(JSON.parse(JSON.stringify(current)));
        }
        setSuccessMsg(res.message || 'Live CPE parameters synchronized directly from physical ONT.');
      } else {
        await fetchProfiles();
        setSuccessMsg('Live CPE profiles refreshed.');
      }
      onRefreshTelemetry?.();
    } catch (err: any) {
      setErrorMsg(err.message || 'Failed to sync live WAN profiles from CPE');
    } finally {
      setIsSyncing(false);
    }
  };

  const handleBackupProfile = async () => {
    if (!activeForm?._id) return;
    setIsBackingUp(true);
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      const res = await api.backupWanProfile(deviceId, activeForm._id);
      if (res.success) {
        setSuccessMsg(res.message || `Saved last-known-good snapshot for [${activeForm.name}].`);
        await fetchProfiles();
      } else {
        setErrorMsg(res.error || 'Failed to save WAN profile snapshot');
      }
    } catch (err: any) {
      setErrorMsg(err.message || 'Failed to save WAN profile snapshot');
    } finally {
      setIsBackingUp(false);
    }
  };

  const handleRollbackProfile = async () => {
    if (!activeForm?._id) return;
    setIsRollingBack(true);
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      const res = await api.rollbackWanProfile(deviceId, activeForm._id);
      if (res.success) {
        setSuccessMsg(res.message || `Rolled back [${activeForm.name}] and queued restore to ONT.`);
        if (res.wanProfiles) {
          setProfiles(res.wanProfiles);
        }
        if (res.profile) {
          setActiveForm(JSON.parse(JSON.stringify(res.profile)));
        }
        onRefreshTelemetry?.();
      } else {
        setErrorMsg(res.error || 'Rollback failed');
      }
    } catch (err: any) {
      setErrorMsg(err.message || 'Rollback failed');
    } finally {
      setIsRollingBack(false);
    }
  };

  const handleDeleteProfile = async () => {
    if (!deleteConfirmProfile) return;
    const targetKey = deleteConfirmProfile._id || deleteConfirmProfile.cpeObjectPath || deleteConfirmProfile.name;
    if (!targetKey) {
      setErrorMsg('Invalid profile selected for deletion.');
      setDeleteConfirmProfile(null);
      return;
    }
    if (
      deleteConfirmProfile.bearerService === 'TR069' ||
      (deleteConfirmProfile.name?.includes('TR069') && !deleteConfirmProfile.name?.includes('INTERNET')) ||
      (deleteConfirmProfile as any).isProtected
    ) {
      setErrorMsg('Cannot delete protected TR-069 Management WAN connection. Management WAN is required for remote ACS operations.');
      setDeleteConfirmProfile(null);
      return;
    }
    const profileToDelete = { ...deleteConfirmProfile };
    try {
      setIsSaving(true);
      setErrorMsg(null);
      setSuccessMsg(null);
      const res = await api.deleteWanProfile(deviceId, targetKey);
      if (res.success) {
        setSuccessMsg(`Profile "${profileToDelete.name}" deleted and disable command queued for ONT.`);
        setDeleteConfirmProfile(null);

        const deletedId = profileToDelete._id || profileToDelete.cpeObjectPath || profileToDelete.name;
        setProfiles((prev) => {
          const filtered = prev.filter(
            (p) =>
              p._id !== deletedId &&
              p.cpeObjectPath !== deletedId &&
              p.name !== profileToDelete.name &&
              (!profileToDelete.cpeObjectPath || p.cpeObjectPath !== profileToDelete.cpeObjectPath)
          );
          if (filtered.length > 0) {
            const nextSelect = filtered.find((p) => p.bearerService === 'INTERNET' || p.serviceType === 'INTERNET') || filtered[0];
            setSelectedProfileId(nextSelect._id || '0');
            setActiveForm(JSON.parse(JSON.stringify(nextSelect)));
          } else {
            initDefaultProfile();
          }
          return filtered;
        });

        if (res.commandId && onCommandQueued) {
          onCommandQueued(res.commandId, `Deleting WAN Profile [${profileToDelete.name}] on physical ONT...`);
        } else {
          await fetchProfiles();
          onRefreshTelemetry?.();
        }
      } else {
        setErrorMsg((res as any).error || 'Failed to delete WAN profile');
      }
    } catch (err: any) {
      setErrorMsg(err.message || 'Failed to delete profile');
    } finally {
      setIsSaving(false);
    }
  };

  const handleToggleBinding = (type: 'lan' | 'ssid', id: string) => {
    if (!activeForm) return;
    if (type === 'lan') {
      const current = activeForm.lanPortBindings || [];
      const updated = current.includes(id) ? current.filter((x) => x !== id) : [...current, id];
      setActiveForm({ ...activeForm, lanPortBindings: updated });
    } else {
      const current = activeForm.ssidBindings || [];
      const updated = current.includes(id) ? current.filter((x) => x !== id) : [...current, id];
      setActiveForm({ ...activeForm, ssidBindings: updated });
    }
  };

  const handleOpenDiffModal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeForm) return;

    const finalConnectionType: 'PPPoE' | 'IPoE_DHCP' | 'Static' | 'Bridge' =
      activeForm.mode === 'Bridge'
        ? 'Bridge'
        : activeForm.linkMode === 'PPP'
        ? 'PPPoE'
        : activeForm.ipAssignment === 'Static'
        ? 'Static'
        : 'IPoE_DHCP';

    const isManagement = activeForm.bearerService === 'TR069';
    const stagedForm: WanProfileData = {
      ...activeForm,
      connectionType: finalConnectionType,
      serviceType: activeForm.bearerService || 'INTERNET',
      vlanEnabled: activeForm.vlanMode === 'TAG',
      lanPortBindings: isManagement ? [] : activeForm.lanPortBindings,
      ssidBindings: isManagement ? [] : activeForm.ssidBindings,
      enableDhcpServer: isManagement ? false : activeForm.enableDhcpServer,
      enablePppoeBridgeMode: isManagement ? false : activeForm.enablePppoeBridgeMode,
      pppoeUsername: activeForm.linkMode === 'IP' ? '' : activeForm.pppoeUsername,
      pppoePassword: activeForm.linkMode === 'IP' ? '' : activeForm.pppoePassword,
      serviceName: activeForm.linkMode === 'IP' ? '' : activeForm.serviceName,
    };

    const original = profiles.find((p) => p._id === selectedProfileId) || {};
    const diffs: any[] = [];

    const isVoip = stagedForm.bearerService === 'VOIP' || stagedForm.bearerService === 'VOICE';
    const isTr069 = stagedForm.bearerService === 'TR069';
    const isPpp = stagedForm.linkMode === 'PPP';
    const isStatic = stagedForm.linkMode === 'IP' && stagedForm.ipAssignment === 'Static';

    const allKeys = [
      { key: 'name', label: 'Connection Name', show: true },
      { key: 'enableWan', label: 'Interface Enabled', show: true },
      { key: 'mode', label: 'Mode (Route/Bridge)', show: true },
      { key: 'bearerService', label: 'Bearer Service', show: true },
      { key: 'linkMode', label: 'Link Mode', show: true },
      { key: 'ipProtocol', label: 'IP Protocol Version', show: true },
      { key: 'ipAssignment', label: 'IP Assignment', show: !isPpp },
      { key: 'vlanMode', label: 'VLAN Mode', show: true },
      { key: 'vlanId', label: 'VLAN ID', show: stagedForm.vlanMode !== 'UNTAG' && stagedForm.vlanMode !== 'TRANSPARENT' },
      { key: 'vlanPriority8021p', label: '802.1p Priority', show: stagedForm.vlanMode !== 'UNTAG' && stagedForm.vlanMode !== 'TRANSPARENT' },
      { key: 'multicastVlanId', label: 'Multicast VLAN ID', show: Boolean(stagedForm.multicastVlanId && stagedForm.multicastVlanId > 0) },
      { key: 'mtu', label: 'MTU', show: true },
      { key: 'natEnabled', label: 'Enable NAT', show: !isVoip && !isTr069 && stagedForm.mode !== 'Bridge' },
      { key: 'enableDhcpServer', label: 'Enable DHCP Server', show: !isVoip && !isTr069 && stagedForm.mode !== 'Bridge' },
      { key: 'pppoeUsername', label: 'PPPoE Username', show: isPpp && !isVoip && !isTr069 },
      { key: 'pppoePassword', label: 'PPPoE Password', show: isPpp && !isVoip && !isTr069 },
      { key: 'serviceName', label: 'PPPoE Service Name', show: isPpp && !isVoip && !isTr069 && Boolean(stagedForm.serviceName) },
      { key: 'enablePppoeBridgeMode', label: 'PPPoE Router Bridge Mode', show: isPpp && !isVoip && !isTr069 },
      { key: 'lanPortBindings', label: 'LAN Port Bindings', show: !isVoip && !isTr069 },
      { key: 'ssidBindings', label: 'SSID Bindings', show: !isVoip && !isTr069 },
      { key: 'ipAddress', label: 'Static IP Address', show: isStatic },
      { key: 'subnetMask', label: 'Subnet Mask', show: isStatic },
      { key: 'gateway', label: 'Default Gateway', show: isStatic },
      { key: 'primaryDns', label: 'Primary DNS', show: stagedForm.dnsStatus === 'Enable' },
      { key: 'secondaryDns', label: 'Secondary DNS', show: stagedForm.dnsStatus === 'Enable' },
    ];

    for (const item of allKeys.filter((k) => k.show)) {
      const oldVal = (original as any)[item.key];
      const newVal = (stagedForm as any)[item.key];
      const oldStr = Array.isArray(oldVal) ? oldVal.join(', ') : String(oldVal ?? '');
      const newStr = Array.isArray(newVal) ? newVal.join(', ') : String(newVal ?? '');

      if (oldStr !== newStr) {
        diffs.push({
          label: item.label,
          key: item.key,
          oldValue: item.key.includes('Password') && oldStr ? '••••••••' : oldStr || 'None',
          newValue: item.key.includes('Password') && newStr ? '••••••••' : newStr || 'None',
        });
      }
    }

    // Optional server-side TR-069 diff path annotations when editing an existing slot
    if (diffs.length > 0 && selectedProfileId && selectedProfileId !== 'NEW_TEMP') {
      try {
        const srv = await api.diffWanProfile(deviceId, { profileId: selectedProfileId, proposedProfile: stagedForm });
        if (srv?.success && Array.isArray(srv.diffs)) {
          const pathByField = new Map<string, string>(
            srv.diffs.map((d: any) => [String(d.field), String(d.tr069Path || '')])
          );
          diffs.forEach((d) => {
            if (pathByField.has(d.key)) {
              d.tr069Path = pathByField.get(d.key);
            }
          });
        }
      } catch {
        // Non-blocking annotation
      }
    }

    setActiveForm(stagedForm);
    setDiffList(diffs);
    setIsDiffModalOpen(true);
  };

  const handleCommitToOnt = async () => {
    if (!activeForm) return;
    setIsCommitting(true);
    setErrorMsg(null);
    setSuccessMsg(null);

    try {
      let res: any;
      if (selectedProfileId === 'NEW_TEMP' || !activeForm._id) {
        res = await api.createWanProfile(deviceId, activeForm);
      } else {
        res = await api.updateWanProfile(deviceId, activeForm._id, activeForm);
      }

      if (res.success) {
        setSuccessMsg(
          res.message || `WAN Configuration [${activeForm.name}] staged & queued for TR-069 dispatch to ONT.`
        );
        setIsDiffModalOpen(false);
        if (res.profile) {
          setSelectedProfileId(res.profile._id || selectedProfileId);
          setActiveForm(JSON.parse(JSON.stringify(res.profile)));
        }
        if (Array.isArray(res.wanProfiles)) {
          setProfiles(res.wanProfiles);
        }
        await fetchProfiles();
        onRefreshTelemetry?.();
        if (res.commandId && onCommandQueued) {
          onCommandQueued(res.commandId, `Staging WAN Configuration [${activeForm.name}] to physical ONT...`);
        }
      } else {
        setErrorMsg(res.error || 'Failed to dispatch WAN configuration');
      }
    } catch (err: any) {
      setErrorMsg(err.message || 'Error communicating with ACS backend');
    } finally {
      setIsCommitting(false);
    }
  };

  const isBridgeMode = activeForm?.mode === 'Bridge';
  const rawActiveSvc = `${activeForm?.bearerService || ''} ${activeForm?.serviceType || ''}`.toUpperCase();
  const isCompoundTr069Internet = /TR069/.test(rawActiveSvc) && /INTERNET/.test(rawActiveSvc);
  const isTr069Service =
    !isCompoundTr069Internet &&
    (activeForm?.bearerService === 'TR069' ||
      activeForm?.serviceType === 'TR069' ||
      Boolean((activeForm as any)?.isProtected));
  const isVoipService =
    !/INTERNET/.test(rawActiveSvc) &&
    (activeForm?.bearerService === 'VOIP' ||
      activeForm?.bearerService === 'VOICE' ||
      activeForm?.serviceType === 'VOIP' ||
      activeForm?.serviceType === 'VOICE');
  const isPppMode = activeForm?.linkMode === 'PPP' || (!activeForm?.linkMode && activeForm?.connectionType === 'PPPoE');
  const isIpMode = !isPppMode;
  const isStaticIp = isIpMode && activeForm?.ipAssignment === 'Static';

  // Build dynamic TR-069 object path preview from the active CPE slot
  const tr069Mappings = useMemo(() => {
    if (!activeForm) return [];
    const base = (
      activeForm.cpeObjectPath ||
      `InternetGatewayDevice.WANDevice.1.WANConnectionDevice.X.${isPppMode ? 'WANPPPConnection' : 'WANIPConnection'}.1.`
    ).replace(/\.$/, '');
    const mappings = [
      { label: 'Enable', path: `${base}.Enable`, value: String(activeForm.enableWan !== false) },
      { label: 'Name', path: `${base}.Name`, value: activeForm.name || '-' },
      { label: 'ConnectionType', path: `${base}.ConnectionType`, value: isBridgeMode ? 'IP_Bridged' : 'IP_Routed' },
      { label: 'ServiceList', path: `${base}.X_CT-COM_ServiceList`, value: activeForm.bearerService || activeForm.serviceType || 'INTERNET' },
      {
        label: 'VLANIDMark',
        path: `${base}.X_CT-COM_VlanID`,
        value: activeForm.vlanMode === 'TAG' ? String(activeForm.vlanId || 100) : 'Untagged',
      },
      { label: 'MaxMTUSize', path: `${base}.MaxMTUSize`, value: String(activeForm.mtu || (isPppMode ? 1492 : 1500)) },
      { label: 'NATEnabled', path: `${base}.NATEnabled`, value: String(!isBridgeMode && activeForm.natEnabled !== false) },
    ];
    if (isPppMode) {
      mappings.push({ label: 'Username', path: `${base}.Username`, value: activeForm.pppoeUsername || '(unset)' });
    } else if (activeForm.ipAssignment === 'Static') {
      mappings.push({ label: 'ExternalIPAddress', path: `${base}.ExternalIPAddress`, value: activeForm.ipAddress || '(unset)' });
      mappings.push({ label: 'DefaultGateway', path: `${base}.DefaultGateway`, value: activeForm.gateway || '(unset)' });
    }
    return mappings;
  }, [activeForm, isBridgeMode, isPppMode]);

  const connectedCount = profiles.filter((p) => p.status === 'Connected').length;
  const primaryWan =
    profiles.find((p) => !p.isProtected && (p.bearerService === 'INTERNET' || p.serviceType === 'INTERNET')) || profiles[0];

  if (isLoading && profiles.length === 0) {
    return (
      <div className="bg-white border border-[#E2E8F0] rounded-2xl p-10 flex flex-col items-center justify-center space-y-3 shadow-xs">
        <div className="w-8 h-8 border-2 border-[#2563EB] border-t-transparent rounded-full animate-spin" />
        <p className="text-xs font-medium text-[#64748B]">Loading TR-069 WAN profiles &amp; interface bindings...</p>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* Enterprise WAN Telemetry Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3.5">
        <div className="bg-white border border-[#E2E8F0] rounded-xl p-4 shadow-xs flex items-center justify-between">
          <div>
            <span className="text-[11px] font-semibold uppercase tracking-wider text-[#64748B] block">Logical Interfaces</span>
            <div className="flex items-baseline space-x-2 mt-1">
              <span className="text-xl font-bold text-[#0F172A] tabular-nums">{profiles.length}</span>
              <span className="text-xs font-semibold text-emerald-700">{connectedCount} Connected</span>
            </div>
          </div>
          <div className="p-2.5 rounded-xl bg-blue-50 text-[#2563EB] border border-blue-100">
            <Layers className="w-4 h-4" />
          </div>
        </div>

        <div className="bg-white border border-[#E2E8F0] rounded-xl p-4 shadow-xs flex items-center justify-between">
          <div className="min-w-0">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-[#64748B] block">Primary WAN IP</span>
            <p className="text-sm font-mono font-bold text-[#0F172A] truncate mt-1 tabular-nums">
              {activeForm?.ipAddress || primaryWan?.ipAddress || 'Pending DHCP/PPP'}
            </p>
            <span className="text-[11px] text-[#64748B]">
              {activeForm?.status || primaryWan?.status || 'Connecting'}
            </span>
          </div>
          <div className="p-2.5 rounded-xl bg-emerald-50 text-emerald-600 border border-emerald-100 shrink-0">
            <Activity className="w-4 h-4" />
          </div>
        </div>

        <div className="bg-white border border-[#E2E8F0] rounded-xl p-4 shadow-xs flex items-center justify-between">
          <div>
            <span className="text-[11px] font-semibold uppercase tracking-wider text-[#64748B] block">802.1Q VLAN &amp; MTU</span>
            <div className="flex items-center space-x-1.5 mt-1 font-mono">
              <span className="text-sm font-bold text-[#0F172A] tabular-nums">
                {activeForm?.vlanMode === 'UNTAG' || activeForm?.vlanEnabled === false
                  ? 'UNTAG'
                  : `VID ${activeForm?.vlanId || '-'}`}
              </span>
              <span className="text-xs text-[#64748B]">•</span>
              <span className="text-xs font-semibold text-[#2563EB] tabular-nums">
                MTU {activeForm?.mtu || (isPppMode ? 1492 : 1500)}
              </span>
            </div>
            <span className="text-[11px] text-[#64748B]">
              {isBridgeMode ? 'Layer-2 Bridge' : isPppMode ? 'PPPoE Routed' : isStaticIp ? 'Static IPv4' : 'IPoE / DHCP'}
            </span>
          </div>
          <div className="p-2.5 rounded-xl bg-slate-50 text-[#334155] border border-[#E2E8F0]">
            <Network className="w-4 h-4" />
          </div>
        </div>

        <div className="bg-white border border-[#E2E8F0] rounded-xl p-4 shadow-xs flex items-center justify-between">
          <div className="min-w-0">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-[#64748B] block">Snapshot &amp; Protection</span>
            <p className="text-xs font-semibold text-[#0F172A] truncate mt-1">
              {activeForm?.lastKnownGoodBackup?.backupTimestamp
                ? `Backup: ${new Date(activeForm.lastKnownGoodBackup.backupTimestamp).toLocaleDateString()}`
                : 'No Local Snapshot'}
            </p>
            <span className="text-[11px] text-[#64748B]">
              {isTr069Service ? 'ACS Protected Interface' : 'Editable Customer WAN'}
            </span>
          </div>
          <div className="p-2.5 rounded-xl bg-amber-50 text-amber-600 border border-amber-100 shrink-0">
            <ShieldCheck className="w-4 h-4" />
          </div>
        </div>
      </div>

      {/* Alert Notices */}
      {successMsg && (
        <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs font-semibold flex items-center justify-between shadow-xs">
          <div className="flex items-center space-x-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            <span>{successMsg}</span>
          </div>
          <button type="button" onClick={() => setSuccessMsg(null)} className="text-emerald-600 hover:text-emerald-900">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {errorMsg && (
        <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-900 text-xs font-semibold flex items-center justify-between shadow-xs">
          <div className="flex items-center space-x-2">
            <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
            <span>{errorMsg}</span>
          </div>
          <button type="button" onClick={() => setErrorMsg(null)} className="text-rose-600 hover:text-rose-900">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Main 2-Column Enterprise NOC WAN Layout */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* LEFT COLUMN: WAN CONNECTION INVENTORY & SELECTOR */}
        <div className="lg:col-span-4 bg-white border border-[#E2E8F0] rounded-2xl p-4 shadow-xs space-y-4">
          <div className="flex items-center justify-between pb-3 border-b border-[#E2E8F0]">
            <div>
              <h4 className="text-xs font-bold text-[#0F172A] uppercase tracking-wider">
                WAN Connections ({profiles.length})
              </h4>
              <p className="text-[11px] text-[#64748B]">TR-069 Logical Slots on ONT</p>
            </div>
            <Button
              type="button"
              variant="primary"
              size="sm"
              onClick={handleAddNewWanConnection}
              className="text-xs flex items-center space-x-1"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>New WAN</span>
            </Button>
          </div>

          <div className="space-y-2.5 max-h-[640px] overflow-y-auto pr-1">
            {profiles.map((prof, idx) => {
              const profKey = prof._id || String(idx);
              const isSelected = selectedProfileId === profKey;
              const isConnected = prof.status === 'Connected';
              const isProtectedMgmt =
                (prof.bearerService === 'TR069' && !String(prof.serviceType || '').includes('INTERNET')) ||
                Boolean(prof.isProtected);
              return (
                <div
                  key={profKey}
                  onClick={() => handleSelectProfile(prof, idx)}
                  className={`p-3.5 rounded-xl border transition cursor-pointer relative ${
                    isSelected
                      ? 'bg-blue-50/70 border-[#2563EB] shadow-xs'
                      : 'bg-white border-[#E2E8F0] hover:border-slate-300 hover:bg-[#F8FAFC]'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center space-x-1.5">
                        <span className="font-mono font-bold text-xs text-[#0F172A] truncate">{prof.name}</span>
                        {prof.isDefault && (
                          <span className="bg-emerald-50 text-emerald-700 border border-emerald-200 text-[9px] font-bold px-1.5 py-0.5 rounded shrink-0">
                            Default
                          </span>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5 mt-2">
                        <span className="bg-blue-50 text-[#2563EB] border border-blue-200 text-[10px] font-bold px-2 py-0.5 rounded">
                          {prof.mode === 'Bridge'
                            ? 'Bridge'
                            : prof.linkMode === 'IP'
                            ? prof.ipAssignment === 'Static'
                              ? 'Static IP'
                              : 'DHCP'
                            : 'PPPoE'}
                        </span>
                        <span className="bg-slate-100 text-[#334155] border border-slate-200 text-[10px] font-mono font-bold px-2 py-0.5 rounded tabular-nums">
                          {(prof.vlanMode === 'TAG' || prof.vlanEnabled) && prof.vlanId > 0
                            ? `VID ${prof.vlanId}`
                            : 'Untagged'}
                        </span>
                        <span className="bg-slate-900 text-white text-[10px] font-semibold px-1.5 py-0.5 rounded">
                          {prof.bearerService || prof.serviceType || 'INTERNET'}
                        </span>
                        {prof.enableWan === false ? (
                          <span className="bg-slate-200 text-slate-700 text-[9px] font-bold px-1.5 py-0.5 rounded">
                            Disabled
                          </span>
                        ) : prof.status === 'Provisioning' || prof.status === 'Connecting' ? (
                          <span className="bg-amber-100 text-amber-800 text-[9px] font-bold px-1.5 py-0.5 rounded">
                            {prof.status}
                          </span>
                        ) : prof.status === 'Disconnected' && prof.lastError ? (
                          <span className="bg-rose-100 text-rose-800 text-[9px] font-bold px-1.5 py-0.5 rounded" title={prof.lastError}>
                            ONT Rejected
                          </span>
                        ) : null}
                      </div>
                    </div>

                    <span
                      className={`w-2.5 h-2.5 rounded-full shrink-0 mt-1 ${
                        prof.enableWan === false
                          ? 'bg-slate-300'
                          : prof.status === 'Provisioning' || prof.status === 'Connecting'
                          ? 'bg-amber-500 animate-ping'
                          : isConnected
                          ? 'bg-emerald-500'
                          : 'bg-rose-400'
                      }`}
                    />
                  </div>

                  {(prof.pppoeUsername || prof.ipAddress || prof.cpeObjectPath) && (
                    <div className="mt-2.5 pt-2 border-t border-slate-100 flex items-center justify-between text-[11px] text-[#64748B] font-mono">
                      <span className="truncate max-w-[165px]" title={prof.pppoeUsername || prof.cpeObjectPath || ''}>
                        {prof.pppoeUsername ? `User: ${prof.pppoeUsername}` : `Mode: ${prof.mode || 'Route'}`}
                      </span>
                      <span className={prof.ipAddress ? 'text-emerald-700 font-bold tabular-nums' : 'text-slate-400'}>
                        {prof.ipAddress || prof.status || 'No IP'}
                      </span>
                    </div>
                  )}

                  <div className="mt-2.5 pt-2 border-t border-slate-100 flex items-center justify-between">
                    <span className="text-[10px] font-mono text-slate-400 truncate max-w-[160px]">
                      {prof.cpeObjectPath ? prof.cpeObjectPath.replace('InternetGatewayDevice.WANDevice.1.', 'IGD.WAN1.') : 'New Instance'}
                    </span>

                    <div className="flex items-center space-x-1">
                      {isProtectedMgmt ? (
                        <span className="text-[10px] font-bold text-amber-800 bg-amber-50 border border-amber-200 px-2 py-0.5 rounded flex items-center">
                          <Lock className="w-3 h-3 mr-1 text-amber-700" />
                          <span>Protected</span>
                        </span>
                      ) : (
                        <>
                          {prof._id && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                handleCloneProfile(prof);
                              }}
                              title="Clone this WAN profile"
                              className="p-1 text-slate-400 hover:text-[#2563EB] hover:bg-blue-50 rounded"
                            >
                              <Copy className="w-3.5 h-3.5" />
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setDeleteConfirmProfile(prof);
                            }}
                            title="Delete this customer WAN profile"
                            className="p-1 text-rose-500 hover:text-rose-700 hover:bg-rose-50 rounded"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* RIGHT COLUMN: ENTERPRISE WAN CONFIGURATION WORKSPACE */}
        <div className="lg:col-span-8 bg-white border border-[#E2E8F0] rounded-2xl shadow-xs overflow-hidden">
          {/* Header Toolbar */}
          <div className="bg-[#F8FAFC] border-b border-[#E2E8F0] px-6 py-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center space-x-3">
              <div className="p-2 rounded-xl bg-blue-50 text-[#2563EB] border border-blue-200">
                <Globe className="w-5 h-5" />
              </div>
              <div>
                <h4 className="text-sm font-bold text-[#0F172A]">WAN Interface Configuration</h4>
                <p className="text-xs text-[#64748B]">
                  Configure PON / Ethernet WAN profiles for{' '}
                  <span className="font-semibold text-[#0F172A]">{device?.modelName || 'ONT CPE'}</span>
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {activeForm?._id && (
                <>
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    onClick={handleBackupProfile}
                    isLoading={isBackingUp}
                    disabled={isBackingUp || isRollingBack}
                    className="text-xs"
                    title="Save snapshot of current known-good WAN profile"
                  >
                    <Bookmark className="w-3.5 h-3.5 mr-1 text-emerald-600" />
                    <span>Save Snapshot</span>
                  </Button>

                  {activeForm?.lastKnownGoodBackup && (
                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      onClick={handleRollbackProfile}
                      isLoading={isRollingBack}
                      disabled={isRollingBack || isBackingUp}
                      className="text-xs"
                      title="Restore last saved snapshot and queue to ONT"
                    >
                      <Undo2 className="w-3.5 h-3.5 mr-1 text-amber-600" />
                      <span>Rollback</span>
                    </Button>
                  )}
                </>
              )}

              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={handleRefreshLiveCpe}
                isLoading={isSyncing}
                disabled={isSyncing || isLoading}
                className="text-xs font-semibold"
                title="Pull latest live WAN parameters directly from physical ONT"
              >
                <RotateCcw className={`w-3.5 h-3.5 mr-1 text-[#2563EB] ${isSyncing ? 'animate-spin' : ''}`} />
                <span>{isSyncing ? 'Syncing Live...' : 'Sync Live CPE'}</span>
              </Button>

              <Button
                type="button"
                variant={showTr069Mapping ? 'primary' : 'secondary'}
                size="sm"
                onClick={() => setShowTr069Mapping((v) => !v)}
                className="text-xs"
              >
                <FileCode className="w-3.5 h-3.5 mr-1" />
                <span>{showTr069Mapping ? 'Hide TR-069 Map' : 'TR-069 Paths'}</span>
              </Button>
            </div>
          </div>

          {activeForm ? (
            <form onSubmit={handleOpenDiffModal} className="p-6 space-y-5">
              {/* Protected TR-069 Banner */}
              {isTr069Service && (
                <div className="p-3.5 bg-amber-50 border border-amber-200 rounded-xl flex items-center justify-between gap-3">
                  <div className="flex items-center space-x-2.5">
                    <Lock className="w-4 h-4 text-amber-700 shrink-0" />
                    <div>
                      <span className="text-xs font-bold text-amber-900">TR-069 Management WAN (Protected)</span>
                      <p className="text-[11px] text-amber-800">
                        Maintains remote ACS CWMP reachability. Customer Internet operations will not overwrite or delete it.
                      </p>
                    </div>
                  </div>
                  <Badge variant="warning" className="text-[10px] font-bold shrink-0">
                    Protected
                  </Badge>
                </div>
              )}

              {/* Quick Dynamic Service Templates */}
              {!isTr069Service && (
                <div className="bg-[#F8FAFC] border border-[#E2E8F0] rounded-xl p-3 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center space-x-1.5 text-[11px] font-bold text-[#334155] uppercase tracking-wider">
                    <Sliders className="w-3.5 h-3.5 text-[#2563EB]" />
                    <span>Quick Templates:</span>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {[
                      { id: 'pppoe_internet', label: 'PPPoE Fiber', active: isPppMode && !isBridgeMode },
                      { id: 'ipoe_dhcp', label: 'IPoE / DHCP', active: !isPppMode && !isStaticIp && !isBridgeMode && !isVoipService },
                      { id: 'static_biz', label: 'Static Business IP', active: isStaticIp },
                      { id: 'bridge_iptv', label: 'Bridge / IPTV', active: isBridgeMode },
                      ...(supportsVoip ? [{ id: 'voice_sip', label: 'VoIP SIP', active: isVoipService }] : []),
                    ].map((tpl) => (
                      <button
                        key={tpl.id}
                        type="button"
                        onClick={() => applyServicePreset(tpl.id as PresetTemplateId)}
                        className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition ${
                          tpl.active
                            ? 'bg-[#2563EB] text-white border-[#2563EB] shadow-xs'
                            : 'bg-white text-[#334155] border-[#CBD5E1] hover:border-[#2563EB] hover:text-[#2563EB]'
                        }`}
                      >
                        {tpl.label}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Optional Live TR-069 Object Path Mapping Drawer */}
              {showTr069Mapping && (
                <div className="bg-slate-950 text-slate-100 rounded-xl border border-slate-800 p-4 space-y-2.5">
                  <div className="flex items-center justify-between border-b border-slate-800 pb-2">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-sky-400 flex items-center space-x-1.5">
                      <FileCode className="w-3.5 h-3.5" />
                      <span>Live TR-069 CWMP Parameter Mapping</span>
                    </span>
                    <span className="text-[10px] font-mono text-slate-400">
                      {activeForm.cpeObjectPath || 'Auto-assigned on ONT commit'}
                    </span>
                  </div>
                  <div className="grid grid-cols-1 gap-1.5 max-h-44 overflow-y-auto text-[11px] font-mono">
                    {tr069Mappings.map((m) => (
                      <div key={m.path} className="flex flex-col sm:flex-row sm:items-center justify-between gap-1 px-2.5 py-1.5 rounded bg-slate-900/90 border border-slate-800">
                        <span className="text-slate-300 truncate">{m.path}</span>
                        <span className="text-emerald-400 font-bold shrink-0">{m.value}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Structured Configuration Grid */}
              <div className="bg-[#F8FAFC] p-5 rounded-2xl border border-[#E2E8F0] space-y-4">
                {/* TransMode & Connection Profile Name */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div>
                    <label className="text-xs font-bold text-[#334155] block mb-1.5">Uplink TransMode</label>
                    <div className="flex items-center space-x-2">
                      <select
                        value={activeForm.transMode || 'PON'}
                        onChange={(e: any) => setActiveForm({ ...activeForm, transMode: e.target.value })}
                        className="flex-1 px-3 py-2 text-xs font-semibold border border-[#CBD5E1] rounded-lg bg-white text-[#0F172A] focus:ring-2 focus:ring-[#2563EB] focus:border-[#2563EB]"
                      >
                        <option value="PON">GPON / EPON Optical</option>
                        <option value="Ethernet">Ethernet GE Uplink</option>
                      </select>
                    </div>
                  </div>

                  <div>
                    <label className="text-xs font-bold text-[#334155] block mb-1.5">Connection Name</label>
                    <div className="flex items-center space-x-2">
                      <input
                        type="text"
                        value={activeForm.name || ''}
                        onChange={(e) => setActiveForm({ ...activeForm, name: e.target.value })}
                        placeholder="e.g. 2_INTERNET_R_VID_100"
                        className="flex-1 px-3 py-2 text-xs font-mono font-bold border border-[#CBD5E1] rounded-lg bg-white text-[#0F172A] focus:ring-2 focus:ring-[#2563EB] focus:border-[#2563EB]"
                      />
                    </div>
                  </div>
                </div>

                {/* Mode, Bearer Service & Enable */}
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4 items-end">
                  <div>
                    <label className="text-xs font-bold text-[#334155] block mb-1.5">Forwarding Mode</label>
                    <select
                      value={activeForm.mode || 'Route'}
                      onChange={(e: any) =>
                        setActiveForm({
                          ...activeForm,
                          mode: e.target.value,
                          natEnabled: e.target.value === 'Bridge' ? false : activeForm.natEnabled,
                        })
                      }
                      className="w-full px-3 py-2 text-xs font-semibold border border-[#CBD5E1] rounded-lg bg-white text-[#0F172A] focus:ring-2 focus:ring-[#2563EB]"
                    >
                      <option value="Route">Route (Layer-3 NAT)</option>
                      <option value="Bridge">Bridge (Layer-2 Transparent)</option>
                    </select>
                  </div>

                  <div>
                    <label className="text-xs font-bold text-[#334155] block mb-1.5">Bearer Service</label>
                    <select
                      value={String(activeForm.bearerService || activeForm.serviceType || 'INTERNET')
                        .toUpperCase()
                        .replace(/\bVOIP\b/g, 'VOICE')
                        .replace(/\s+/g, '')}
                      onChange={(e: any) => {
                        const s = e.target.value;
                        const isV = s === 'VOICE' || s === 'VOIP';
                        const isT = s === 'TR069';
                        const keepPpp = activeForm.linkMode === 'PPP' || activeForm.connectionType === 'PPPoE' || s.includes('INTERNET');
                        setActiveForm({
                          ...activeForm,
                          bearerService: s as any,
                          serviceType: s,
                          linkMode: isV || isT ? 'IP' : keepPpp ? 'PPP' : 'IP',
                          connectionType: isV || isT ? 'IPoE_DHCP' : keepPpp ? 'PPPoE' : activeForm.connectionType || 'IPoE_DHCP',
                          lanPortBindings: isV || isT ? [] : ['LAN1', 'LAN2'],
                          ssidBindings: isV || isT ? [] : ['SSID1'],
                        });
                      }}
                      className="w-full px-3 py-2 text-xs font-bold border border-[#CBD5E1] rounded-lg bg-white text-[#0F172A] focus:ring-2 focus:ring-[#2563EB]"
                    >
                      <option value="INTERNET">INTERNET</option>
                      <option value="TR069">TR069 (Management Only)</option>
                      <option value="TR069,INTERNET">TR069 + INTERNET</option>
                      <option value="INTERNET,VOICE">INTERNET + VOICE</option>
                      <option value="VOICE">VOICE / VOIP</option>
                      <option value="IPTV">IPTV</option>
                      <option value="OTHER">OTHER</option>
                    </select>
                  </div>

                  <label className="flex items-center justify-between px-3.5 py-2 rounded-lg border border-[#CBD5E1] bg-white cursor-pointer">
                    <span className="text-xs font-bold text-[#0F172A]">Admin Enable WAN</span>
                    <input
                      type="checkbox"
                      checked={activeForm.enableWan !== false}
                      onChange={(e) => setActiveForm({ ...activeForm, enableWan: e.target.checked })}
                      className="w-4 h-4 text-[#2563EB] rounded border-slate-300"
                    />
                  </label>
                </div>

                {/* Binding Options (Dynamic 2-Port vs 4-Port LAN Ports & WLAN SSIDs) */}
                {!isTr069Service && !isVoipService && (
                  <div className="pt-3 border-t border-[#E2E8F0] space-y-2">
                    <div className="flex items-center justify-between">
                      <label className="text-xs font-bold text-[#334155]">
                        Port &amp; Wi-Fi SSID Binding ({availableLanPorts.length}-Port Hardware)
                      </label>
                      <span className="text-[10px] font-mono text-[#64748B]">
                        Detected: {availableLanPorts.map((p) => p.label).join(' • ')}
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-3 bg-white p-3 rounded-xl border border-[#E2E8F0]">
                      {availableLanPorts.map((port) => (
                        <label key={port.id} className="flex items-center space-x-1.5 cursor-pointer text-xs font-semibold text-[#0F172A]">
                          <input
                            type="checkbox"
                            checked={(activeForm.lanPortBindings || []).includes(port.id)}
                            onChange={() => handleToggleBinding('lan', port.id)}
                            className="w-4 h-4 text-[#2563EB] rounded border-slate-300"
                          />
                          <span>{port.label}</span>
                        </label>
                      ))}
                      <span className="text-slate-300">|</span>
                      {availableSsids.map((ssid) => (
                        <label key={ssid.id} className="flex items-center space-x-1.5 cursor-pointer text-xs font-semibold text-[#0F172A]">
                          <input
                            type="checkbox"
                            checked={(activeForm.ssidBindings || []).includes(ssid.id)}
                            onChange={() => handleToggleBinding('ssid', ssid.id)}
                            className="w-4 h-4 text-[#2563EB] rounded border-slate-300"
                          />
                          <span>{ssid.id}</span>
                        </label>
                      ))}
                    </div>
                  </div>
                )}

                {/* Link Mode & IP Protocol */}
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-3 border-t border-[#E2E8F0] items-center">
                  <div>
                    <label className="text-xs font-bold text-[#334155] block mb-1.5">Link Encapsulation</label>
                    <select
                      value={activeForm.linkMode || (isVoipService || isTr069Service ? 'IP' : 'PPP')}
                      disabled={isVoipService || isTr069Service}
                      onChange={(e: any) =>
                        setActiveForm({
                          ...activeForm,
                          linkMode: e.target.value,
                          connectionType:
                            e.target.value === 'PPP'
                              ? 'PPPoE'
                              : activeForm.ipAssignment === 'Static'
                              ? 'Static'
                              : 'IPoE_DHCP',
                          mtu: e.target.value === 'PPP' ? 1492 : 1500,
                        })
                      }
                      className="w-full px-3 py-2 text-xs font-bold border border-[#CBD5E1] rounded-lg bg-white text-[#0F172A] disabled:bg-slate-100"
                    >
                      {!isVoipService && !isTr069Service && <option value="PPP">PPP (PPPoE)</option>}
                      <option value="IP">IP (DHCP / Static IPoE)</option>
                    </select>
                  </div>

                  <div>
                    <label className="text-xs font-bold text-[#334155] block mb-1.5">IP Protocol Stack</label>
                    <div className="flex items-center space-x-3 bg-white px-3 py-2 rounded-lg border border-[#CBD5E1]">
                      {['IPv4', 'IPv6', 'IPv4/IPv6'].map((ver) => (
                        <label key={ver} className="flex items-center space-x-1 text-xs font-semibold cursor-pointer text-[#0F172A]">
                          <input
                            type="radio"
                            name="ipProtocol"
                            value={ver}
                            checked={(activeForm.ipProtocol || 'IPv4') === ver}
                            onChange={(e) => setActiveForm({ ...activeForm, ipProtocol: e.target.value as any })}
                            className="text-[#2563EB]"
                          />
                          <span>{ver}</span>
                        </label>
                      ))}
                    </div>
                  </div>

                  {!isBridgeMode && !isTr069Service && !isVoipService && (
                    <div>
                      <label className="text-xs font-bold text-[#334155] block mb-1.5">LAN DHCP Relay / Server</label>
                      <label className="flex items-center justify-between px-3 py-2 rounded-lg border border-[#CBD5E1] bg-white cursor-pointer">
                        <span className="text-xs font-semibold text-[#0F172A]">Enable DHCP Server</span>
                        <input
                          type="checkbox"
                          checked={activeForm.enableDhcpServer !== false}
                          onChange={(e) => setActiveForm({ ...activeForm, enableDhcpServer: e.target.checked })}
                          className="w-4 h-4 text-[#2563EB] rounded border-slate-300"
                        />
                      </label>
                    </div>
                  )}
                </div>

                {/* PPPoE CREDENTIALS */}
                {isPppMode && !isVoipService && !isTr069Service && (
                  <div className="p-4 bg-blue-50/50 rounded-xl border border-blue-200 space-y-3">
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-bold uppercase tracking-wider text-[#2563EB] flex items-center space-x-1.5">
                        <Lock className="w-3.5 h-3.5" />
                        <span>PPPoE Subscriber Authentication</span>
                      </span>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="text-[11px] font-bold text-[#334155] block mb-1">PPPoE Username</label>
                        <input
                          type="text"
                          value={activeForm.pppoeUsername || ''}
                          onChange={(e) => setActiveForm({ ...activeForm, pppoeUsername: e.target.value })}
                          placeholder="e.g. subscriber@isp"
                          className="w-full px-3 py-2 text-xs font-mono font-bold border border-blue-300 rounded-lg bg-white text-[#0F172A]"
                        />
                      </div>

                      <div>
                        <div className="flex items-center justify-between mb-1">
                          <label className="text-[11px] font-bold text-[#334155]">
                            PPPoE Password
                            {!activeForm.pppoePassword && activeForm.passwordConfigured && (
                              <span className="ml-1.5 text-[10px] font-normal text-amber-700">(Saved on ONT — masked by router)</span>
                            )}
                          </label>
                          <button
                            type="button"
                            onClick={() => setShowPassword((v) => !v)}
                            className="inline-flex items-center space-x-1 text-[10px] font-semibold text-[#2563EB] hover:underline"
                          >
                            {showPassword ? <EyeOff className="w-3 h-3" /> : <Eye className="w-3 h-3" />}
                            <span>{showPassword ? 'Hide' : 'Show'}</span>
                          </button>
                        </div>
                        <input
                          type={showPassword ? 'text' : 'password'}
                          value={activeForm.pppoePassword || activeForm.pppoePasswordEncrypted || ''}
                          onChange={(e) => setActiveForm({ ...activeForm, pppoePassword: e.target.value })}
                          placeholder={activeForm.passwordConfigured ? 'Configured on ONT (type to replace)' : 'Enter PPPoE password'}
                          className="w-full px-3 py-2 text-xs font-mono font-bold border border-blue-300 rounded-lg bg-white text-[#0F172A]"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="text-[11px] font-bold text-[#334155] block mb-1">PPPoE Service Name (Optional)</label>
                        <input
                          type="text"
                          value={activeForm.serviceName || ''}
                          onChange={(e) => setActiveForm({ ...activeForm, serviceName: e.target.value })}
                          placeholder="Optional AC / Service Name"
                          className="w-full px-3 py-2 text-xs border border-blue-300 rounded-lg bg-white text-[#0F172A]"
                        />
                      </div>

                      <div className="flex items-end pb-1.5">
                        <label className="flex items-center space-x-2 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={activeForm.enablePppoeBridgeMode || false}
                            onChange={(e) => setActiveForm({ ...activeForm, enablePppoeBridgeMode: e.target.checked })}
                            className="w-4 h-4 text-[#2563EB] rounded border-slate-300"
                          />
                          <span className="text-xs font-bold text-[#334155]">Enable PPPoE Router Bridge Mode</span>
                        </label>
                      </div>
                    </div>
                  </div>
                )}

                {/* IP Mode DHCP vs Static */}
                {isIpMode && (
                  <div className="p-4 bg-white rounded-xl border border-[#CBD5E1] space-y-3">
                    <div className="flex flex-wrap items-center gap-6">
                      <label className="flex items-center space-x-2 text-xs font-bold cursor-pointer text-[#0F172A]">
                        <input
                          type="radio"
                          name="ipAssignment"
                          value="DHCP"
                          checked={activeForm.ipAssignment !== 'Static'}
                          onChange={() => setActiveForm({ ...activeForm, ipAssignment: 'DHCP' })}
                          className="text-[#2563EB]"
                        />
                        <span>DHCP / IPoE (Automatic ISP IP)</span>
                      </label>

                      <label className="flex items-center space-x-2 text-xs font-bold cursor-pointer text-[#0F172A]">
                        <input
                          type="radio"
                          name="ipAssignment"
                          value="Static"
                          checked={activeForm.ipAssignment === 'Static'}
                          onChange={() => setActiveForm({ ...activeForm, ipAssignment: 'Static' })}
                          className="text-[#2563EB]"
                        />
                        <span>Static IPv4 Assignment</span>
                      </label>
                    </div>

                    {isStaticIp && (
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2">
                        <div>
                          <label className="text-[11px] font-bold text-[#64748B] block mb-1">IP Address</label>
                          <input
                            type="text"
                            value={activeForm.ipAddress || ''}
                            onChange={(e) => setActiveForm({ ...activeForm, ipAddress: e.target.value })}
                            placeholder="103.x.x.10"
                            className="w-full px-3 py-2 text-xs font-mono font-bold border border-[#CBD5E1] rounded-lg bg-white"
                          />
                        </div>
                        <div>
                          <label className="text-[11px] font-bold text-[#64748B] block mb-1">Subnet Mask</label>
                          <input
                            type="text"
                            value={activeForm.subnetMask || '255.255.255.0'}
                            onChange={(e) => setActiveForm({ ...activeForm, subnetMask: e.target.value })}
                            className="w-full px-3 py-2 text-xs font-mono font-bold border border-[#CBD5E1] rounded-lg bg-white"
                          />
                        </div>
                        <div>
                          <label className="text-[11px] font-bold text-[#64748B] block mb-1">Default Gateway</label>
                          <input
                            type="text"
                            value={activeForm.gateway || ''}
                            onChange={(e) => setActiveForm({ ...activeForm, gateway: e.target.value })}
                            placeholder="103.x.x.1"
                            className="w-full px-3 py-2 text-xs font-mono font-bold border border-[#CBD5E1] rounded-lg bg-white"
                          />
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {/* VLAN, MTU & NAT */}
                <div className="space-y-3 pt-3 border-t border-[#E2E8F0]">
                  <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 items-end">
                    <div>
                      <label className="text-[11px] font-bold text-[#334155] block mb-1">VLAN Mode</label>
                      <select
                        value={activeForm.vlanMode || 'TAG'}
                        onChange={(e: any) =>
                          setActiveForm({
                            ...activeForm,
                            vlanMode: e.target.value,
                            vlanEnabled: e.target.value === 'TAG',
                          })
                        }
                        className="w-full px-3 py-2 text-xs font-semibold border border-[#CBD5E1] rounded-lg bg-white text-[#0F172A]"
                      >
                        <option value="TAG">802.1Q TAG</option>
                        <option value="UNTAG">UNTAG</option>
                        <option value="TRANSPARENT">TRANSPARENT</option>
                      </select>
                    </div>

                    {activeForm.vlanMode !== 'UNTAG' && activeForm.vlanMode !== 'TRANSPARENT' && (
                      <>
                        <div>
                          <label className="text-[11px] font-bold text-[#334155] block mb-1">VLAN ID [1-4094]</label>
                          <input
                            type="number"
                            min="1"
                            max="4094"
                            value={activeForm.vlanId && activeForm.vlanId !== 0 ? activeForm.vlanId : ''}
                            onChange={(e) =>
                              setActiveForm({ ...activeForm, vlanId: e.target.value ? Number(e.target.value) : ('' as any) })
                            }
                            placeholder="100"
                            className="w-full px-3 py-2 text-xs font-mono font-bold border border-[#CBD5E1] rounded-lg bg-white tabular-nums"
                            required
                          />
                        </div>
                        <div>
                          <label className="text-[11px] font-bold text-[#334155] block mb-1">802.1p [0-7]</label>
                          <input
                            type="number"
                            min="0"
                            max="7"
                            value={activeForm.vlanPriority8021p || 0}
                            onChange={(e) => setActiveForm({ ...activeForm, vlanPriority8021p: Number(e.target.value) })}
                            className="w-full px-3 py-2 text-xs font-mono font-bold border border-[#CBD5E1] rounded-lg bg-white tabular-nums"
                          />
                        </div>
                      </>
                    )}

                    <div>
                      <label className="text-[11px] font-bold text-[#334155] block mb-1">
                        MTU {isPppMode ? '[128-1492]' : '[576-1500]'}
                      </label>
                      <input
                        type="number"
                        min={isPppMode ? 128 : 576}
                        max={isPppMode ? 1492 : 1500}
                        value={activeForm.mtu || (isPppMode ? 1492 : 1500)}
                        onChange={(e) => setActiveForm({ ...activeForm, mtu: Number(e.target.value) })}
                        className="w-full px-3 py-2 text-xs font-mono font-bold border border-[#CBD5E1] rounded-lg bg-white tabular-nums"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                    <div>
                      <label className="text-[11px] font-bold text-[#64748B] block mb-1">Multicast VLAN ID (Optional)</label>
                      <input
                        type="number"
                        min="0"
                        max="4094"
                        value={activeForm.multicastVlanId && activeForm.multicastVlanId > 0 ? activeForm.multicastVlanId : ''}
                        onChange={(e) => setActiveForm({ ...activeForm, multicastVlanId: Number(e.target.value) })}
                        placeholder="Optional IPTV Multicast VID"
                        className="w-full px-3 py-2 text-xs font-mono font-bold border border-[#CBD5E1] rounded-lg bg-white"
                      />
                    </div>

                    {!isBridgeMode && !isTr069Service && !isVoipService && (
                      <div className="flex items-end">
                        <label className="w-full flex items-center justify-between px-3.5 py-2 rounded-lg border border-[#CBD5E1] bg-white cursor-pointer">
                          <span className="text-xs font-bold text-[#0F172A]">Enable NAT / NAPT</span>
                          <input
                            type="checkbox"
                            checked={activeForm.natEnabled !== false}
                            onChange={(e) => setActiveForm({ ...activeForm, natEnabled: e.target.checked })}
                            className="w-4 h-4 text-[#2563EB] rounded border-slate-300"
                          />
                        </label>
                      </div>
                    )}
                  </div>
                </div>

                {/* DNS Overrides */}
                <div className="space-y-3 pt-3 border-t border-[#E2E8F0]">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <label className="text-xs font-bold text-[#334155]">Custom DNS Resolvers</label>
                    <div className="flex items-center space-x-5">
                      <label className="flex items-center space-x-1.5 text-xs font-semibold cursor-pointer text-[#0F172A]">
                        <input
                          type="radio"
                          name="dnsStatus"
                          value="Enable"
                          checked={activeForm.dnsStatus === 'Enable'}
                          onChange={() => setActiveForm({ ...activeForm, dnsStatus: 'Enable' })}
                          className="text-[#2563EB]"
                        />
                        <span>Manual DNS</span>
                      </label>
                      <label className="flex items-center space-x-1.5 text-xs font-semibold cursor-pointer text-[#0F172A]">
                        <input
                          type="radio"
                          name="dnsStatus"
                          value="Disable"
                          checked={activeForm.dnsStatus !== 'Enable'}
                          onChange={() => setActiveForm({ ...activeForm, dnsStatus: 'Disable' })}
                          className="text-[#2563EB]"
                        />
                        <span>Auto (ISP Assigned)</span>
                      </label>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="text-[11px] font-bold text-[#64748B] block mb-1">Primary DNS Server</label>
                      <input
                        type="text"
                        value={activeForm.primaryDns || ''}
                        onChange={(e) => setActiveForm({ ...activeForm, primaryDns: e.target.value })}
                        disabled={activeForm.dnsStatus !== 'Enable'}
                        placeholder="8.8.8.8"
                        className="w-full px-3 py-2 text-xs font-mono border border-[#CBD5E1] rounded-lg bg-white disabled:bg-slate-100"
                      />
                    </div>
                    <div>
                      <label className="text-[11px] font-bold text-[#64748B] block mb-1">Secondary DNS Server</label>
                      <input
                        type="text"
                        value={activeForm.secondaryDns || ''}
                        onChange={(e) => setActiveForm({ ...activeForm, secondaryDns: e.target.value })}
                        disabled={activeForm.dnsStatus !== 'Enable'}
                        placeholder="1.1.1.1"
                        className="w-full px-3 py-2 text-xs font-mono border border-[#CBD5E1] rounded-lg bg-white disabled:bg-slate-100"
                      />
                    </div>
                  </div>
                </div>

                {/* TR-069 DEDICATED ACS SERVICE */}
                {isTr069Service && (
                  <div className="p-4 bg-emerald-50/70 rounded-xl border border-emerald-200 space-y-3">
                    <div className="flex items-center space-x-2 text-emerald-900 pb-1 border-b border-emerald-200">
                      <Server className="w-4 h-4 text-emerald-700" />
                      <h5 className="text-xs font-bold uppercase tracking-wider">TR-069 ACS Management Parameters</h5>
                    </div>
                    <div>
                      <label className="text-[11px] font-bold text-[#334155] block mb-1">ACS URL</label>
                      <input
                        type="text"
                        value={
                          activeForm.acsUrl ||
                          (typeof window !== 'undefined'
                            ? `http://${window.location.hostname}:7547/tr069/${tenantSlug}`
                            : `http://localhost:7547/tr069/${tenantSlug}`)
                        }
                        onChange={(e) => setActiveForm({ ...activeForm, acsUrl: e.target.value })}
                        className="w-full px-3 py-2 text-xs font-mono font-bold border border-emerald-300 rounded-lg bg-white"
                      />
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="text-[11px] font-bold text-[#334155] block mb-1">ACS Username</label>
                        <input
                          type="text"
                          value={activeForm.acsUsername || tenantSlug}
                          onChange={(e) => setActiveForm({ ...activeForm, acsUsername: e.target.value })}
                          className="w-full px-3 py-2 text-xs font-mono border border-emerald-300 rounded-lg bg-white"
                        />
                      </div>
                      <div>
                        <div className="flex items-center justify-between mb-1">
                          <label className="text-[11px] font-bold text-[#334155]">ACS Password</label>
                          <button
                            type="button"
                            onClick={() => setShowAcsPassword((v) => !v)}
                            className="text-[10px] font-semibold text-emerald-700 hover:underline"
                          >
                            {showAcsPassword ? 'Hide' : 'Show'}
                          </button>
                        </div>
                        <input
                          type={showAcsPassword ? 'text' : 'password'}
                          value={activeForm.acsPassword || tenantSlug}
                          onChange={(e) => setActiveForm({ ...activeForm, acsPassword: e.target.value })}
                          className="w-full px-3 py-2 text-xs font-mono border border-emerald-300 rounded-lg bg-white"
                        />
                      </div>
                    </div>
                  </div>
                )}

                {/* VOIP SIP CONFIGURATION */}
                {isVoipService && supportsVoip && (
                  <div className="p-4 bg-amber-50/70 rounded-xl border border-amber-200 space-y-3">
                    <div className="flex items-center space-x-2 text-amber-900 pb-1 border-b border-amber-200">
                      <Radio className="w-4 h-4 text-amber-700" />
                      <h5 className="text-xs font-bold uppercase tracking-wider">VoIP SIP Trunk Configuration (FXS Voice)</h5>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="text-[11px] font-bold text-[#334155] block mb-1">SIP Proxy / Server</label>
                        <input
                          type="text"
                          value={activeForm.voipSipServer || 'sip.isp.net'}
                          onChange={(e) => setActiveForm({ ...activeForm, voipSipServer: e.target.value })}
                          className="w-full px-3 py-2 text-xs font-mono border border-amber-300 rounded-lg bg-white"
                        />
                      </div>
                      <div>
                        <label className="text-[11px] font-bold text-[#334155] block mb-1">SIP Port</label>
                        <input
                          type="number"
                          value={activeForm.voipSipPort || 5060}
                          onChange={(e) => setActiveForm({ ...activeForm, voipSipPort: Number(e.target.value) })}
                          className="w-full px-3 py-2 text-xs font-mono border border-amber-300 rounded-lg bg-white"
                        />
                      </div>
                      <div>
                        <label className="text-[11px] font-bold text-[#334155] block mb-1">Auth Account / Number</label>
                        <input
                          type="text"
                          value={activeForm.voipAccount || ''}
                          onChange={(e) => setActiveForm({ ...activeForm, voipAccount: e.target.value })}
                          placeholder="e.g. +914023456789"
                          className="w-full px-3 py-2 text-xs font-mono border border-amber-300 rounded-lg bg-white"
                        />
                      </div>
                      <div>
                        <div className="flex items-center justify-between mb-1">
                          <label className="text-[11px] font-bold text-[#334155]">Auth Password</label>
                          <button
                            type="button"
                            onClick={() => setShowVoipPassword((v) => !v)}
                            className="text-[10px] font-semibold text-amber-800 hover:underline"
                          >
                            {showVoipPassword ? 'Hide' : 'Show'}
                          </button>
                        </div>
                        <input
                          type={showVoipPassword ? 'text' : 'password'}
                          value={activeForm.voipPassword || ''}
                          onChange={(e) => setActiveForm({ ...activeForm, voipPassword: e.target.value })}
                          className="w-full px-3 py-2 text-xs font-mono border border-amber-300 rounded-lg bg-white"
                        />
                      </div>
                    </div>
                  </div>
                )}
              </div>

              {/* Clean Footer Actions (Single Delete, Reset, Primary Stage & Commit) */}
              <div className="flex flex-wrap items-center justify-between gap-3 pt-4 border-t border-[#E2E8F0]">
                <div>
                  {!isTr069Service && !activeForm.isProtected ? (
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => {
                        const currentProf =
                          profiles.find((p) => (p._id || String(p.name)) === selectedProfileId) || activeForm;
                        setDeleteConfirmProfile(currentProf);
                      }}
                      className="border-rose-300 bg-rose-50 text-rose-700 hover:bg-rose-100 font-bold text-xs"
                    >
                      <Trash2 className="w-3.5 h-3.5 mr-1.5" />
                      <span>Delete WAN Connection</span>
                    </Button>
                  ) : (
                    <div className="flex items-center space-x-1.5 text-amber-800 bg-amber-50 border border-amber-200 px-3 py-1.5 rounded-xl text-xs font-bold">
                      <Lock className="w-3.5 h-3.5 text-amber-700" />
                      <span>TR-069 Management Protected</span>
                    </div>
                  )}
                </div>

                <div className="flex items-center space-x-2.5">
                  <Button
                    type="button"
                    variant="secondary"
                    onClick={() => {
                      if (profiles.length > 0) {
                        handleSelectProfile(profiles[0], 0);
                      }
                    }}
                  >
                    Reset Changes
                  </Button>

                  <Button type="submit" variant="primary" className="font-bold px-5">
                    <Save className="w-4 h-4 mr-1.5" />
                    <span>Review Diff &amp; Stage to ONT</span>
                  </Button>
                </div>
              </div>
            </form>
          ) : (
            <div className="p-12 text-center text-[#64748B] text-xs">
              Select a WAN connection or click &quot;New WAN&quot; to configure.
            </div>
          )}
        </div>
      </div>

      {/* COMMIT DIFF MODAL */}
      <Modal
        isOpen={isDiffModalOpen}
        onClose={() => setIsDiffModalOpen(false)}
        title="Verify WAN Changes Before Staging to ONT"
      >
        <div className="space-y-4">
          <p className="text-xs text-[#334155]">
            The following parameters will be updated for <strong>{activeForm?.name}</strong> and queued for native TR-069 dispatch to the ONT:
          </p>

          {diffList.length > 0 ? (
            <div className="border border-[#E2E8F0] rounded-xl overflow-hidden text-xs">
              <table className="w-full text-left">
                <thead className="bg-[#F8FAFC] text-[#334155] font-bold border-b border-[#E2E8F0]">
                  <tr>
                    <th className="p-2.5">Parameter</th>
                    <th className="p-2.5 text-[#64748B]">Current</th>
                    <th className="p-2.5 text-[#2563EB]">New Staged Value</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 font-mono">
                  {diffList.map((d, i) => (
                    <tr key={i} className="hover:bg-[#F8FAFC]">
                      <td className="p-2.5 font-sans">
                        <div className="font-bold text-[#0F172A]">{d.label}</div>
                        {d.tr069Path && (
                          <div className="text-[10px] font-mono text-[#64748B] truncate max-w-[230px]">{d.tr069Path}</div>
                        )}
                      </td>
                      <td className="p-2.5 text-slate-400 line-through">{d.oldValue}</td>
                      <td className="p-2.5 text-[#2563EB] font-bold bg-blue-50/40">{d.newValue}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="p-4 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0] text-xs text-[#64748B] text-center">
              No parameter changes detected compared to existing state. You can still push this configuration to re-sync the ONT.
            </div>
          )}

          <div className="flex justify-end space-x-3 pt-3 border-t border-[#E2E8F0]">
            <Button type="button" variant="secondary" onClick={() => setIsDiffModalOpen(false)}>
              Cancel
            </Button>
            <Button type="button" variant="primary" onClick={handleCommitToOnt} isLoading={isCommitting}>
              Confirm &amp; Stage to ONT
            </Button>
          </div>
        </div>
      </Modal>

      {/* DELETE CONFIRMATION MODAL */}
      <Modal
        isOpen={Boolean(deleteConfirmProfile)}
        onClose={() => setDeleteConfirmProfile(null)}
        title="Delete Customer WAN Connection"
      >
        <div className="space-y-4">
          <div className="p-3.5 bg-rose-50 border border-rose-200 rounded-xl text-xs text-rose-900 space-y-1.5">
            <p className="font-bold text-sm text-rose-900">Are you sure you want to delete this Customer WAN?</p>
            <div className="font-mono text-[11px] bg-white/80 p-2.5 rounded-lg border border-rose-200 space-y-1">
              <div>
                Profile Name: <strong>{deleteConfirmProfile?.name}</strong>
              </div>
              <div>
                CPE Object: <strong>{deleteConfirmProfile?.cpeObjectPath || 'Allocated Slot on ONT'}</strong>
              </div>
              <div>
                Service:{' '}
                <strong>
                  {deleteConfirmProfile?.bearerService || deleteConfirmProfile?.serviceType || 'INTERNET'} (VLAN:{' '}
                  {deleteConfirmProfile?.vlanId || 'Untagged'})
                </strong>
              </div>
            </div>
            <p className="text-[11px] text-rose-700 pt-1">
              This removes the connection instance from the physical ONT via TR-069 DeleteObject. Management WAN (TR-069) stays permanently protected.
            </p>
          </div>
          <div className="flex justify-end space-x-3 pt-3 border-t border-[#E2E8F0]">
            <Button type="button" variant="secondary" onClick={() => setDeleteConfirmProfile(null)} disabled={isSaving}>
              Cancel
            </Button>
            <Button
              type="button"
              variant="danger"
              onClick={handleDeleteProfile}
              isLoading={isSaving}
              className="font-bold"
            >
              {isSaving ? 'Deleting from CPE...' : 'Confirm Delete from CPE'}
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
};
