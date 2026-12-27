import React, { useEffect, useState } from 'react';
import { X, Globe, Shield, Lock, Save, CheckCircle2, AlertCircle, Eye, EyeOff } from 'lucide-react';
import { Button, Input } from '../ui/Button.js';
import { api } from '../../services/api.js';
import { isVlanInputValid, vlanFields, vlanInput } from '../../utils/vlan.js';

interface WanSlideOverDrawerProps {
  isOpen: boolean;
  deviceId: string;
  profile: any | null;
  availableLanPorts?: Array<{ id: string; label: string }>;
  lanPortCount?: number;
  onClose: () => void;
  onSaved: (commandId?: string) => void;
}

export const WanSlideOverDrawer: React.FC<WanSlideOverDrawerProps> = ({
  isOpen,
  deviceId,
  profile,
  availableLanPorts: propLanPorts,
  lanPortCount = 4,
  onClose,
  onSaved,
}) => {
  const [name, setName] = useState('');
  const [enableWan, setEnableWan] = useState(true);
  const [connectionType, setConnectionType] = useState<'PPPoE' | 'IPoE_DHCP' | 'Static' | 'Bridge'>('PPPoE');
  const [serviceType, setServiceType] = useState('INTERNET');
  const [vlanMode, setVlanMode] = useState<'TAG' | 'UNTAG' | 'TRANSPARENT'>('TAG');
  const [vlanId, setVlanId] = useState<string>('');
  const [vlanPriority8021p, setVlanPriority8021p] = useState<number>(0);
  const [mtu, setMtu] = useState<number>(1492);
  const [natEnabled, setNatEnabled] = useState<boolean>(true);
  const [enableDhcpServer, setEnableDhcpServer] = useState<boolean>(true);
  const [pppoeUsername, setPppoeUsername] = useState('');
  const [pppoePassword, setPppoePassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [lanPortBindings, setLanPortBindings] = useState<string[]>(['LAN1', 'LAN2']);
  const [staticIp, setStaticIp] = useState('');
  const [subnetMask, setSubnetMask] = useState('255.255.255.0');
  const [gateway, setGateway] = useState('');
  const [primaryDns, setPrimaryDns] = useState('');
  const [secondaryDns, setSecondaryDns] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const resolvedLanPorts = propLanPorts && propLanPorts.length > 0
    ? propLanPorts
    : Array.from({ length: lanPortCount <= 2 ? 2 : 4 }, (_, i) => ({
        id: `LAN${i + 1}`,
        label: lanPortCount <= 2 ? (i === 0 ? 'LAN 1 (GE)' : 'LAN 2 (FE)') : (i === 0 ? 'LAN 1 (GE)' : `LAN ${i + 1}`),
      }));

  useEffect(() => {
    if (!isOpen) return;
    setError(null);
    setSuccessMsg(null);
    setShowPassword(false);
    const validIds = new Set(resolvedLanPorts.map((p) => p.id));
    if (profile) {
      const nextConnType = (profile.connectionType as any) || 'PPPoE';
      const hasVlanId = Number(profile.vlanId) > 0;
      const nextVlanMode: 'TAG' | 'UNTAG' | 'TRANSPARENT' =
        profile.vlanMode === 'UNTAG' || profile.vlanMode === 'TRANSPARENT'
          ? profile.vlanMode
          : profile.vlanEnabled === false && !hasVlanId
          ? 'UNTAG'
          : 'TAG';
      setName(profile.name || '1_INTERNET_R_VID');
      setEnableWan(profile.enableWan !== false);
      setConnectionType(nextConnType);
      setServiceType(profile.bearerService || profile.serviceType || 'INTERNET');
      setVlanMode(nextVlanMode);
      setVlanId(vlanInput(profile));
      setVlanPriority8021p(Number(profile.vlanPriority8021p ?? 0));
      setMtu(Number(profile.mtu ?? (nextConnType === 'PPPoE' ? 1492 : 1500)));
      setNatEnabled(profile.natEnabled !== false);
      setEnableDhcpServer(profile.enableDhcpServer !== false);
      setPppoeUsername(profile.pppoeUsername || '');
      setPppoePassword(profile.pppoePassword || '');
      const rawBindings = Array.isArray(profile.lanPortBindings) ? profile.lanPortBindings : [];
      const mapped = rawBindings
        .map((b: string) => {
          const u = String(b).toUpperCase().replace(/\s+/g, '');
          return u === 'FE' ? 'LAN1' : u === 'GE' ? 'LAN2' : u;
        })
        .filter((id: string) => validIds.has(id));
      setLanPortBindings(mapped.length > 0 ? Array.from(new Set(mapped)) : resolvedLanPorts.slice(0, 2).map((p) => p.id));
      setStaticIp(profile.ipAddress || profile.staticIp || '');
      setSubnetMask(profile.subnetMask || '255.255.255.0');
      setGateway(profile.gateway || '');
      setPrimaryDns(profile.primaryDns || '');
      setSecondaryDns(profile.secondaryDns || '');
    } else {
      setName('2_INTERNET_R_VID_100');
      setEnableWan(true);
      setConnectionType('PPPoE');
      setServiceType('INTERNET');
      setVlanMode('TAG');
      setVlanId('');
      setVlanPriority8021p(0);
      setMtu(1492);
      setNatEnabled(true);
      setEnableDhcpServer(true);
      setPppoeUsername('');
      setPppoePassword('');
      setLanPortBindings(resolvedLanPorts.map((p) => p.id));
      setStaticIp('');
      setSubnetMask('255.255.255.0');
      setGateway('');
      setPrimaryDns('');
      setSecondaryDns('');
    }
  }, [isOpen, profile]);

  if (!isOpen) return null;

  const isBridge = connectionType === 'Bridge';
  const isPpp = connectionType === 'PPPoE';
  const isStatic = connectionType === 'Static';
  const isTagVlan = vlanMode === 'TAG';

  const handleConnectionTypeChange = (nextType: 'PPPoE' | 'IPoE_DHCP' | 'Static' | 'Bridge') => {
    setConnectionType(nextType);
    setMtu(nextType === 'PPPoE' ? 1492 : 1500);
    if (nextType === 'Bridge') {
      setNatEnabled(false);
    } else if (serviceType !== 'TR069' && serviceType !== 'VOICE' && serviceType !== 'VOIP') {
      setNatEnabled(true);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isTagVlan && !isVlanInputValid(vlanId)) {
      setError('Enter a VLAN between 1 and 4094, or leave it blank to keep what the router has.');
      return;
    }
    setIsSaving(true);
    setError(null);
    setSuccessMsg(null);

    try {
      const payload: Record<string, any> = {
        name: name.trim(),
        enableWan,
        connectionType,
        linkMode: isPpp ? 'PPP' : 'IP',
        ipAssignment: isStatic ? 'Static' : 'DHCP',
        serviceType,
        bearerService: serviceType,
        mode: isBridge ? 'Bridge' : 'Route',
        ...vlanFields(vlanId, vlanMode),
        vlanPriority8021p: isTagVlan ? Number(vlanPriority8021p) || 0 : 0,
        mtu: Number(mtu) || (isPpp ? 1492 : 1500),
        natEnabled: isBridge ? false : natEnabled,
        enableDhcpServer: isBridge ? false : enableDhcpServer,
        lanPortBindings: serviceType === 'TR069' || serviceType === 'VOICE' ? [] : lanPortBindings,
        pppoeUsername: isPpp ? pppoeUsername.trim() : undefined,
        ipAddress: isStatic ? staticIp.trim() : undefined,
        subnetMask: isStatic ? subnetMask.trim() || '255.255.255.0' : undefined,
        gateway: isStatic ? gateway.trim() : undefined,
        primaryDns: primaryDns.trim() || undefined,
        secondaryDns: secondaryDns.trim() || undefined,
        dnsStatus: primaryDns.trim() || secondaryDns.trim() ? 'Enable' : 'Disable',
      };
      if (isPpp && pppoePassword.trim()) {
        payload.pppoePassword = pppoePassword.trim();
      }

      const profileKey = profile?._id || profile?.cpeObjectPath;
      const res = profileKey
        ? await api.updateWanProfile(deviceId, String(profileKey), payload)
        : await api.createWanProfile(deviceId, payload);

      if (res.success) {
        setSuccessMsg('WAN Logical Interface saved & TR-069 push initiated.');
        onSaved(res.commandId);
        setTimeout(() => {
          onClose();
        }, 700);
      } else {
        setError(res.error || 'Failed to update WAN interface profile');
      }
    } catch (err: any) {
      setError(err.message || 'Network error while updating WAN profile');
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-slate-950/45 backdrop-blur-[2px]">
      <div className="w-full max-w-lg bg-white h-full shadow-card border-l border-slate-200 flex flex-col justify-between overflow-y-auto">
        <div>
          <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between bg-slate-50">
            <div className="flex items-center space-x-2.5">
              <div className="p-2 rounded-xl bg-brand-50 text-brand-600 border border-brand-200">
                <Globe className="w-4 h-4" />
              </div>
              <div>
                <h3 className="text-sm font-semibold text-slate-900">
                  {profile ? 'Edit WAN Logical Interface' : 'New WAN Logical Interface'}
                </h3>
                <p className="text-xs text-slate-500 font-mono">
                  {profile?.cpeObjectPath || 'TR-069 WANConnectionDevice'}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-200/70 transition"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <form id="wan-drawer-form" onSubmit={handleSave} className="p-5 space-y-4">
            {profile?.isProtected && (
              <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-xs flex items-start space-x-2">
                <Shield className="w-4 h-4 shrink-0 mt-0.5 text-amber-700" />
                <span>
                  Protected Management Interface ({profile.serviceType}). Modifying TR-069 settings can interrupt ACS reachability.
                </span>
              </div>
            )}

            {error && (
              <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs flex items-center space-x-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{error}</span>
              </div>
            )}

            {successMsg && (
              <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs flex items-center space-x-2">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>{successMsg}</span>
              </div>
            )}

            <div className="flex items-end gap-3">
              <div className="flex-1">
                <Input
                  label="Interface Profile Name"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                />
              </div>
              <label className="flex items-center space-x-2 px-3 py-2 rounded-lg border border-slate-200 bg-slate-50 cursor-pointer text-xs font-semibold text-slate-900 h-[38px]">
                <input
                  type="checkbox"
                  checked={enableWan}
                  onChange={(e) => setEnableWan(e.target.checked)}
                  className="rounded border-slate-300 text-brand-600"
                />
                <span>Enabled</span>
              </label>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-xs font-medium text-slate-700 block mb-1">Connection Mode</label>
                <select
                  value={connectionType}
                  onChange={(e) => handleConnectionTypeChange(e.target.value as any)}
                  className="w-full bg-white border border-slate-200 rounded-lg px-3 py-2 text-xs text-slate-900 font-semibold"
                >
                  <option value="PPPoE">PPPoE (Routed)</option>
                  <option value="IPoE_DHCP">DHCP / IPoE</option>
                  <option value="Static">Static IP</option>
                  <option value="Bridge">Bridge Mode</option>
                </select>
              </div>
              <div>
                <label className="text-xs font-medium text-slate-700 block mb-1">Bearer Service</label>
                <select
                  value={serviceType}
                  onChange={(e) => setServiceType(e.target.value)}
                  className="w-full bg-white border border-slate-200 rounded-lg px-3 py-2 text-xs text-slate-900 font-semibold"
                >
                  <option value="INTERNET">INTERNET</option>
                  <option value="TR069,INTERNET">TR069 + INTERNET</option>
                  <option value="TR069">TR069 (Management)</option>
                  <option value="VOICE">VOICE / VOIP</option>
                  <option value="IPTV">IPTV</option>
                  <option value="OTHER">OTHER</option>
                </select>
              </div>
            </div>

            <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-3">
              <span className="text-xs font-semibold text-slate-700 block">
                802.1Q VLAN &amp; Frame Encapsulation
              </span>
              <div className="grid grid-cols-3 gap-2.5">
                <div>
                  <label className="text-xs font-medium text-slate-500 block mb-1">VLAN Mode</label>
                  <select
                    value={vlanMode}
                    onChange={(e) => setVlanMode(e.target.value as any)}
                    className="w-full bg-white border border-slate-200 rounded-lg px-2.5 py-2 text-xs text-slate-900 font-semibold"
                  >
                    <option value="TAG">TAG</option>
                    <option value="UNTAG">UNTAG</option>
                    <option value="TRANSPARENT">TRANSPARENT</option>
                  </select>
                </div>
                <div>
                  <label className="text-xs font-medium text-slate-500 block mb-1">VLAN ID (1-4094)</label>
                  <input
                    type="number"
                    min={1}
                    max={4094}
                    disabled={!isTagVlan}
                    value={isTagVlan ? vlanId : ''}
                    onChange={(e) => setVlanId(e.target.value)}
                    placeholder={isTagVlan ? 'Blank: keep as it is' : ''}
                    className="w-full bg-white border border-slate-200 rounded-lg px-2.5 py-2 text-xs font-mono font-semibold text-slate-900 disabled:bg-slate-100"
                  />
                </div>
                <div>
                  <label className="text-xs font-medium text-slate-500 block mb-1">802.1p / MTU</label>
                  <div className="flex gap-1.5">
                    <input
                      type="number"
                      min={0}
                      max={7}
                      disabled={!isTagVlan}
                      value={isTagVlan ? vlanPriority8021p : 0}
                      onChange={(e) => setVlanPriority8021p(Number(e.target.value))}
                      title="802.1p Priority (0-7)"
                      className="w-12 bg-white border border-slate-200 rounded-lg px-2 py-2 text-xs font-mono text-slate-900 disabled:bg-slate-100"
                    />
                    <input
                      type="number"
                      min={576}
                      max={1500}
                      value={mtu}
                      onChange={(e) => setMtu(Number(e.target.value))}
                      title="Max MTU"
                      className="flex-1 min-w-0 bg-white border border-slate-200 rounded-lg px-2 py-2 text-xs font-mono text-slate-900"
                    />
                  </div>
                </div>
              </div>

              {!isBridge && (
                <div className="flex items-center space-x-4 pt-1">
                  <label className="flex items-center space-x-2 text-xs font-medium text-slate-900 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={natEnabled}
                      onChange={(e) => setNatEnabled(e.target.checked)}
                      className="rounded border-slate-300 text-brand-600"
                    />
                    <span>Enable NAT / NAPT</span>
                  </label>
                  <label className="flex items-center space-x-2 text-xs font-medium text-slate-900 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={enableDhcpServer}
                      onChange={(e) => setEnableDhcpServer(e.target.checked)}
                      className="rounded border-slate-300 text-brand-600"
                    />
                    <span>Enable LAN DHCP Server</span>
                  </label>
                </div>
              )}
            </div>

            {isPpp && (
              <div className="p-3.5 rounded-xl bg-brand-50/50 border border-brand-200 space-y-3">
                <span className="text-xs font-semibold text-brand-600 flex items-center space-x-1">
                  <Lock className="w-3.5 h-3.5" />
                  <span>PPPoE Subscriber Credentials</span>
                </span>
                <Input
                  label="PPPoE Username"
                  value={pppoeUsername}
                  onChange={(e) => setPppoeUsername(e.target.value)}
                  placeholder="subscriber@isp.net"
                />
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="text-xs font-medium text-slate-700">
                      PPPoE Password
                      {!pppoePassword && profile?.passwordConfigured && (
                        <span className="ml-1 text-[11px] text-amber-700 font-normal">(Saved on router — masked by CPE)</span>
                      )}
                    </label>
                    <button
                      type="button"
                      onClick={() => setShowPassword((v) => !v)}
                      className="inline-flex items-center space-x-1 text-xs font-semibold text-brand-600 hover:underline"
                    >
                      {showPassword ? <EyeOff className="w-3 h-3" /> : <Eye className="w-3 h-3" />}
                      <span>{showPassword ? 'Hide' : 'Show'}</span>
                    </button>
                  </div>
                  <input
                    type={showPassword ? 'text' : 'password'}
                    value={pppoePassword}
                    onChange={(e) => setPppoePassword(e.target.value)}
                    placeholder={profile?.passwordConfigured ? 'Configured on ONT (type to replace)' : 'Enter PPPoE password'}
                    className="w-full bg-white border border-slate-200 rounded-lg px-3 py-2 text-xs font-mono text-slate-900"
                  />
                </div>
              </div>
            )}

            {serviceType !== 'TR069' && serviceType !== 'VOICE' && (
              <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
                <span className="text-xs font-semibold text-slate-700 block">
                  LAN Port Bindings ({resolvedLanPorts.length}-Port Hardware)
                </span>
                <div className="flex flex-wrap gap-3">
                  {resolvedLanPorts.map((port) => {
                    const checked = lanPortBindings.includes(port.id);
                    return (
                      <label key={port.id} className="flex items-center space-x-1.5 text-xs font-semibold text-slate-900 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() =>
                            setLanPortBindings((prev) =>
                              prev.includes(port.id) ? prev.filter((x) => x !== port.id) : [...prev, port.id]
                            )
                          }
                          className="rounded border-slate-300 text-brand-600"
                        />
                        <span>{port.label}</span>
                      </label>
                    );
                  })}
                </div>
              </div>
            )}

            {isStatic && (
              <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-3">
                <span className="text-xs font-semibold text-slate-700 block">
                  Static IPv4 Addressing
                </span>
                <div className="grid grid-cols-2 gap-3">
                  <Input label="Static IP Address" value={staticIp} onChange={(e) => setStaticIp(e.target.value)} placeholder="103.x.x.x" />
                  <Input label="Subnet Mask" value={subnetMask} onChange={(e) => setSubnetMask(e.target.value)} placeholder="255.255.255.0" />
                </div>
                <Input label="Default Gateway" value={gateway} onChange={(e) => setGateway(e.target.value)} placeholder="103.x.x.1" />
              </div>
            )}

            <div className="grid grid-cols-2 gap-3">
              <Input
                label="Primary DNS (Optional)"
                value={primaryDns}
                onChange={(e) => setPrimaryDns(e.target.value)}
                placeholder="8.8.8.8"
              />
              <Input
                label="Secondary DNS (Optional)"
                value={secondaryDns}
                onChange={(e) => setSecondaryDns(e.target.value)}
                placeholder="1.1.1.1"
              />
            </div>
          </form>
        </div>

        <div className="px-5 py-4 border-t border-slate-200 bg-slate-50 flex items-center justify-end space-x-2.5">
          <Button type="button" variant="outline" size="sm" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" form="wan-drawer-form" variant="primary" size="sm" isLoading={isSaving}>
            <Save className="w-3.5 h-3.5 mr-1.5" />
            <span>Save &amp; Push via TR-069</span>
          </Button>
        </div>
      </div>
    </div>
  );
};
