import React, { useEffect, useState } from 'react';
import { X, Globe, Shield, Lock, Save, CheckCircle2, AlertCircle } from 'lucide-react';
import { Button, Input } from '../ui/Button.js';
import { api } from '../../services/api.js';

interface WanSlideOverDrawerProps {
  isOpen: boolean;
  deviceId: string;
  profile: any | null;
  onClose: () => void;
  onSaved: (commandId?: string) => void;
}

export const WanSlideOverDrawer: React.FC<WanSlideOverDrawerProps> = ({
  isOpen,
  deviceId,
  profile,
  onClose,
  onSaved,
}) => {
  const [name, setName] = useState('');
  const [connectionType, setConnectionType] = useState<'PPPoE' | 'IPoE_DHCP' | 'Static' | 'Bridge'>('PPPoE');
  const [serviceType, setServiceType] = useState('INTERNET');
  const [vlanId, setVlanId] = useState<number>(100);
  const [natEnabled, setNatEnabled] = useState<boolean>(true);
  const [pppoeUsername, setPppoeUsername] = useState('');
  const [pppoePassword, setPppoePassword] = useState('');
  const [staticIp, setStaticIp] = useState('');
  const [gateway, setGateway] = useState('');
  const [primaryDns, setPrimaryDns] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setError(null);
    setSuccessMsg(null);
    if (profile) {
      setName(profile.name || '1_INTERNET_R_VID');
      setConnectionType((profile.connectionType as any) || 'PPPoE');
      setServiceType(profile.serviceType || 'INTERNET');
      setVlanId(Number(profile.vlanId ?? 100));
      setNatEnabled(profile.natEnabled !== false);
      setPppoeUsername(profile.pppoeUsername || '');
      setPppoePassword('');
      setStaticIp(profile.ipAddress || profile.staticIp || '');
      setGateway(profile.gateway || '');
      setPrimaryDns(profile.primaryDns || '');
    } else {
      setName('2_INTERNET_R_VID_100');
      setConnectionType('PPPoE');
      setServiceType('INTERNET');
      setVlanId(100);
      setNatEnabled(true);
      setPppoeUsername('');
      setPppoePassword('');
      setStaticIp('');
      setGateway('');
      setPrimaryDns('');
    }
  }, [isOpen, profile]);

  if (!isOpen) return null;

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSaving(true);
    setError(null);
    setSuccessMsg(null);

    try {
      const payload: any = {
        name: name.trim(),
        connectionType,
        serviceType,
        mode: connectionType === 'Bridge' ? 'Bridge' : 'Route',
        vlanEnabled: vlanId > 0,
        vlanMode: vlanId > 0 ? 'TAG' : 'UNTAG',
        vlanId: Number(vlanId) || 0,
        natEnabled,
        pppoeUsername: connectionType === 'PPPoE' ? pppoeUsername.trim() : undefined,
        staticIp: connectionType === 'Static' ? staticIp.trim() : undefined,
        gateway: connectionType === 'Static' ? gateway.trim() : undefined,
        primaryDns: primaryDns.trim() || undefined,
      };
      if (connectionType === 'PPPoE' && pppoePassword.trim()) {
        payload.pppoePassword = pppoePassword.trim();
      }

      const res = profile?._id
        ? await api.put(`/operator/devices/${deviceId}/wan-profiles/${profile._id}`, payload)
        : await api.post(`/operator/devices/${deviceId}/wan-profiles`, payload);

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
    <div className="fixed inset-0 z-50 flex justify-end bg-slate-950/40 backdrop-blur-[2px]">
      <div className="w-full max-w-md bg-white h-full shadow-2xl border-l border-[#E2E8F0] flex flex-col justify-between overflow-y-auto">
        <div>
          <div className="px-5 py-4 border-b border-[#E2E8F0] flex items-center justify-between bg-[#F8FAFC]">
            <div className="flex items-center space-x-2.5">
              <div className="p-2 rounded-xl bg-blue-50 text-[#2563EB] border border-blue-200">
                <Globe className="w-4 h-4" />
              </div>
              <div>
                <h3 className="text-sm font-bold text-[#0F172A]">
                  {profile ? 'Edit WAN Logical Interface' : 'New WAN Logical Interface'}
                </h3>
                <p className="text-[11px] text-[#64748B] font-mono">
                  {profile?.cpeObjectPath || 'TR-069 WANConnectionDevice'}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg text-[#64748B] hover:text-[#0F172A] hover:bg-slate-200/70 transition"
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

            <Input
              label="Interface Profile Name"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
            />

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-xs font-medium text-[#334155] block mb-1">Connection Type</label>
                <select
                  value={connectionType}
                  onChange={(e) => setConnectionType(e.target.value as any)}
                  className="w-full bg-white border border-[#E2E8F0] rounded-lg px-3 py-2 text-xs text-[#0F172A] font-medium"
                >
                  <option value="PPPoE">PPPoE (Routed)</option>
                  <option value="IPoE_DHCP">DHCP / IPoE</option>
                  <option value="Static">Static IP</option>
                  <option value="Bridge">Bridge Mode</option>
                </select>
              </div>
              <div>
                <label className="text-xs font-medium text-[#334155] block mb-1">Service Binding</label>
                <select
                  value={serviceType}
                  onChange={(e) => setServiceType(e.target.value)}
                  className="w-full bg-white border border-[#E2E8F0] rounded-lg px-3 py-2 text-xs text-[#0F172A] font-medium"
                >
                  <option value="INTERNET">INTERNET</option>
                  <option value="TR069">TR069</option>
                  <option value="VOIP">VOIP</option>
                  <option value="IPTV">IPTV</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3 items-end">
              <Input
                label="802.1Q VLAN ID (0 = Untagged)"
                type="number"
                min={0}
                max={4094}
                value={vlanId}
                onChange={(e) => setVlanId(Number(e.target.value))}
              />
              <label className="flex items-center space-x-2 p-2.5 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] cursor-pointer text-xs font-medium text-[#0F172A]">
                <input
                  type="checkbox"
                  checked={natEnabled}
                  onChange={(e) => setNatEnabled(e.target.checked)}
                  className="rounded border-slate-300 text-[#2563EB]"
                />
                <span>Enable NAT</span>
              </label>
            </div>

            {connectionType === 'PPPoE' && (
              <div className="p-3.5 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0] space-y-3">
                <span className="text-[11px] font-bold uppercase tracking-wider text-[#2563EB] flex items-center space-x-1">
                  <Lock className="w-3.5 h-3.5" />
                  <span>PPPoE Subscriber Credentials</span>
                </span>
                <Input
                  label="PPPoE Username"
                  value={pppoeUsername}
                  onChange={(e) => setPppoeUsername(e.target.value)}
                  placeholder="subscriber@isp.net"
                />
                <Input
                  label="New PPPoE Password (leave blank to keep)"
                  type="password"
                  value={pppoePassword}
                  onChange={(e) => setPppoePassword(e.target.value)}
                  placeholder="••••••••"
                />
              </div>
            )}

            {connectionType === 'Static' && (
              <div className="grid grid-cols-2 gap-3">
                <Input label="Static IP Address" value={staticIp} onChange={(e) => setStaticIp(e.target.value)} />
                <Input label="Default Gateway" value={gateway} onChange={(e) => setGateway(e.target.value)} />
              </div>
            )}

            <Input
              label="Primary DNS Server (Optional)"
              value={primaryDns}
              onChange={(e) => setPrimaryDns(e.target.value)}
              placeholder="8.8.8.8"
            />
          </form>
        </div>

        <div className="px-5 py-4 border-t border-[#E2E8F0] bg-[#F8FAFC] flex items-center justify-end space-x-2.5">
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
