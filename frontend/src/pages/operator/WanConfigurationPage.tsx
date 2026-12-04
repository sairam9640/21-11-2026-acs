import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  Globe,
  Search,
  RefreshCw,
  Server,
  Layers,
  Activity,
  ExternalLink,
  Plus,
  Wifi,
  ShieldCheck,
  AlertTriangle,
  CheckCircle2,
} from 'lucide-react';
import { Shell } from '../../components/layout/Shell.js';
import { Button } from '../../components/ui/Button.js';
import { Badge } from '../../components/ui/Badge.js';
import { WanManagementSuite } from '../../components/device/WanManagementSuite.js';
import { WanSlideOverDrawer } from '../../components/device/WanSlideOverDrawer.js';
import { api } from '../../services/api.js';

function resolvePrimaryWan(device: any) {
  const profiles: any[] = Array.isArray(device?.wanProfiles) ? device.wanProfiles : [];
  return (
    profiles.find(
      (p) =>
        !p?.isProtected &&
        (p?.bearerService === 'INTERNET' ||
          p?.serviceType === 'INTERNET' ||
          p?.connectionType === 'PPPoE' ||
          /INTERNET|PPP/i.test(String(p?.name || '')))
    ) ||
    profiles.find((p) => !p?.isProtected && p?.serviceType !== 'TR069') ||
    profiles[0] ||
    null
  );
}

export const WanConfigurationPage: React.FC = () => {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const urlDeviceId = searchParams.get('deviceId') || '';

  const [devices, setDevices] = useState<any[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [isRefreshing, setIsRefreshing] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);

  const [searchTerm, setSearchTerm] = useState<string>('');
  const [filterMode, setFilterMode] = useState<'ALL' | 'ONLINE' | 'PPPOE' | 'IPOE' | 'BRIDGE'>('ALL');
  const [selectedDeviceId, setSelectedDeviceId] = useState<string>(urlDeviceId);

  const [quickDrawerOpen, setQuickDrawerOpen] = useState<boolean>(false);
  const [statusBanner, setStatusBanner] = useState<string | null>(null);

  const fetchDevices = async (silent = false) => {
    if (silent) setIsRefreshing(true);
    else setIsLoading(true);
    setError(null);
    try {
      const res = await api.getDevices({ limit: 150 });
      if (res?.success && Array.isArray(res.devices)) {
        setDevices(res.devices);
        if (res.devices.length > 0) {
          const requested = urlDeviceId && res.devices.find((d: any) => d._id === urlDeviceId || d.serialNumber === urlDeviceId);
          const current =
            requested ||
            (selectedDeviceId && res.devices.find((d: any) => d._id === selectedDeviceId)) ||
            res.devices.find((d: any) => d.status === 'online') ||
            res.devices[0];
          if (current && current._id !== selectedDeviceId) {
            setSelectedDeviceId(current._id);
          }
        }
      } else {
        setError(res?.error || 'Unable to load ONT fleet');
      }
    } catch (err: any) {
      setError(err?.message || 'Failed to fetch ONT fleet');
    } finally {
      setIsLoading(false);
      setIsRefreshing(false);
    }
  };

  useEffect(() => {
    fetchDevices(false);
  }, []);

  const handleSelectDevice = (devId: string) => {
    setSelectedDeviceId(devId);
    setSearchParams({ deviceId: devId }, { replace: true });
  };

  const fleetStats = useMemo(() => {
    let onlineCount = 0;
    let pppoeCount = 0;
    let ipoeOrStaticCount = 0;
    let connectedWanCount = 0;

    devices.forEach((d) => {
      if (d.status === 'online') onlineCount += 1;
      const primary = resolvePrimaryWan(d);
      const mode = String(primary?.connectionType || primary?.linkMode || d.wan?.mode || '').toUpperCase();
      if (mode.includes('PPP') || d.pppoeUsername) pppoeCount += 1;
      else if (mode) ipoeOrStaticCount += 1;
      if (primary?.status === 'Connected' || (d.ipAddress && d.ipAddress !== '0.0.0.0' && d.status === 'online')) {
        connectedWanCount += 1;
      }
    });

    return {
      total: devices.length,
      onlineCount,
      pppoeCount,
      ipoeOrStaticCount,
      connectedWanCount,
    };
  }, [devices]);

  const filteredDevices = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return devices.filter((d) => {
      const primary = resolvePrimaryWan(d);
      const connType = String(primary?.connectionType || '').toLowerCase();
      const mode = String(primary?.mode || '').toLowerCase();

      if (filterMode === 'ONLINE' && d.status !== 'online') return false;
      if (filterMode === 'PPPOE' && !connType.includes('ppp') && !d.pppoeUsername) return false;
      if (filterMode === 'IPOE' && !connType.includes('ipoe') && !connType.includes('dhcp') && !connType.includes('static')) return false;
      if (filterMode === 'BRIDGE' && !connType.includes('bridge') && !mode.includes('bridge')) return false;

      if (!q) return true;
      const haystack = [
        d.serialNumber,
        d.modelName,
        d.manufacturer,
        d.ipAddress,
        d.pppoeUsername,
        d.customerId?.fullName,
        d.customerId?.accountNumber,
        primary?.name,
        primary?.pppoeUsername,
        primary?.vlanId != null ? String(primary.vlanId) : '',
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();

      return haystack.includes(q);
    });
  }, [devices, searchTerm, filterMode]);

  const selectedDevice = useMemo(() => {
    return devices.find((d) => d._id === selectedDeviceId) || filteredDevices[0] || null;
  }, [devices, filteredDevices, selectedDeviceId]);

  const selectedPrimaryWan = useMemo(() => resolvePrimaryWan(selectedDevice), [selectedDevice]);

  return (
    <Shell
      portalType="operator"
      title="Enterprise WAN Configuration"
      subtitle="TR-069 Logical WAN Interfaces, 802.1Q VLAN Tagging & PPPoE / IPoE Provisioning"
      breadcrumbs={[
        { label: 'TR-069 & Devices', href: '/operator/devices' },
        { label: 'WAN Configuration' },
      ]}
      primaryAction={
        <div className="flex items-center space-x-2">
          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={() => fetchDevices(true)}
            isLoading={isRefreshing}
          >
            <RefreshCw className={`w-3.5 h-3.5 mr-1.5 ${isRefreshing ? 'animate-spin' : ''}`} />
            <span>Refresh Fleet</span>
          </Button>
          {selectedDevice && (
            <Button
              type="button"
              variant="primary"
              size="sm"
              onClick={() => setQuickDrawerOpen(true)}
            >
              <Plus className="w-3.5 h-3.5 mr-1.5" />
              <span>Quick Add WAN</span>
            </Button>
          )}
        </div>
      }
    >
      <div className="space-y-6">
        {/* Fleet-wide WAN KPI Overview */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="bg-white border border-[#E2E8F0] rounded-2xl p-4 shadow-xs flex items-center justify-between">
            <div>
              <span className="text-[11px] font-semibold uppercase tracking-wider text-[#64748B]">Managed ONT Fleet</span>
              <div className="flex items-baseline space-x-2 mt-1">
                <span className="text-2xl font-bold text-[#0F172A] tabular-nums">{fleetStats.total}</span>
                <span className="text-xs font-semibold text-emerald-700">{fleetStats.onlineCount} Online</span>
              </div>
            </div>
            <div className="p-3 rounded-xl bg-blue-50 text-[#2563EB] border border-blue-100">
              <Server className="w-5 h-5" />
            </div>
          </div>

          <div className="bg-white border border-[#E2E8F0] rounded-2xl p-4 shadow-xs flex items-center justify-between">
            <div>
              <span className="text-[11px] font-semibold uppercase tracking-wider text-[#64748B]">Active WAN Uplinks</span>
              <div className="flex items-baseline space-x-2 mt-1">
                <span className="text-2xl font-bold text-[#0F172A] tabular-nums">{fleetStats.connectedWanCount}</span>
                <span className="text-xs font-semibold text-[#64748B]">IP Assigned</span>
              </div>
            </div>
            <div className="p-3 rounded-xl bg-emerald-50 text-emerald-600 border border-emerald-100">
              <Activity className="w-5 h-5" />
            </div>
          </div>

          <div className="bg-white border border-[#E2E8F0] rounded-2xl p-4 shadow-xs flex items-center justify-between">
            <div>
              <span className="text-[11px] font-semibold uppercase tracking-wider text-[#64748B]">PPPoE Subscribers</span>
              <div className="flex items-baseline space-x-2 mt-1">
                <span className="text-2xl font-bold text-[#0F172A] tabular-nums">{fleetStats.pppoeCount}</span>
                <span className="text-xs font-semibold text-[#2563EB]">Routed L3</span>
              </div>
            </div>
            <div className="p-3 rounded-xl bg-sky-50 text-sky-600 border border-sky-100">
              <Globe className="w-5 h-5" />
            </div>
          </div>

          <div className="bg-white border border-[#E2E8F0] rounded-2xl p-4 shadow-xs flex items-center justify-between">
            <div>
              <span className="text-[11px] font-semibold uppercase tracking-wider text-[#64748B]">IPoE / Static / Other</span>
              <div className="flex items-baseline space-x-2 mt-1">
                <span className="text-2xl font-bold text-[#0F172A] tabular-nums">{fleetStats.ipoeOrStaticCount}</span>
                <span className="text-xs font-semibold text-[#64748B]">Profiles</span>
              </div>
            </div>
            <div className="p-3 rounded-xl bg-slate-50 text-[#334155] border border-[#E2E8F0]">
              <Layers className="w-5 h-5" />
            </div>
          </div>
        </div>

        {statusBanner && (
          <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs font-semibold flex items-center justify-between">
            <div className="flex items-center space-x-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
              <span>{statusBanner}</span>
            </div>
            <button type="button" onClick={() => setStatusBanner(null)} className="text-emerald-700 hover:underline">
              Dismiss
            </button>
          </div>
        )}

        {error && (
          <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-900 text-xs font-semibold flex items-center space-x-2">
            <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {/* Dynamic ONT Fleet Selector Panel */}
        <div className="bg-white border border-[#E2E8F0] rounded-2xl shadow-xs overflow-hidden">
          <div className="px-5 py-4 border-b border-[#E2E8F0] bg-[#F8FAFC] flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div className="flex items-center space-x-2.5">
              <div className="p-2 rounded-xl bg-white border border-[#E2E8F0] text-[#2563EB]">
                <Wifi className="w-4 h-4" />
              </div>
              <div>
                <h3 className="text-sm font-bold text-[#0F172A]">Select Target ONT for WAN Provisioning</h3>
                <p className="text-xs text-[#64748B]">
                  Choose an ONT to inspect live WAN slots, VLANs, PPPoE credentials, and push TR-069 changes
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  placeholder="Search serial, customer, VLAN, PPPoE..."
                  className="pl-8 pr-3 py-1.5 w-64 text-xs bg-white border border-[#CBD5E1] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#2563EB]"
                />
              </div>

              <div className="inline-flex bg-white border border-[#CBD5E1] rounded-lg p-0.5 text-[11px] font-semibold">
                {([
                  { id: 'ALL', label: 'All' },
                  { id: 'ONLINE', label: 'Online' },
                  { id: 'PPPOE', label: 'PPPoE' },
                  { id: 'IPOE', label: 'IPoE/Static' },
                  { id: 'BRIDGE', label: 'Bridge' },
                ] as const).map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setFilterMode(f.id)}
                    className={`px-2.5 py-1 rounded-md transition ${
                      filterMode === f.id
                        ? 'bg-[#2563EB] text-white'
                        : 'text-[#64748B] hover:text-[#0F172A]'
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {isLoading ? (
            <div className="p-8 flex items-center justify-center space-x-2 text-xs text-[#64748B]">
              <div className="w-5 h-5 border-2 border-[#2563EB] border-t-transparent rounded-full animate-spin" />
              <span>Loading ONT inventory...</span>
            </div>
          ) : filteredDevices.length === 0 ? (
            <div className="p-8 text-center text-xs text-[#64748B]">
              No ONTs match your search or WAN mode filter.
            </div>
          ) : (
            <div className="p-4 grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3 max-h-[260px] overflow-y-auto">
              {filteredDevices.map((dev) => {
                const isSelected = selectedDevice?._id === dev._id;
                const primary = resolvePrimaryWan(dev);
                const isOnline = dev.status === 'online';
                return (
                  <div
                    key={dev._id}
                    onClick={() => handleSelectDevice(dev._id)}
                    className={`p-3.5 rounded-xl border transition cursor-pointer flex flex-col justify-between gap-2 ${
                      isSelected
                        ? 'bg-blue-50/70 border-[#2563EB] ring-1 ring-[#2563EB]/30 shadow-xs'
                        : 'bg-white border-[#E2E8F0] hover:border-slate-300 hover:bg-[#F8FAFC]'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex items-center space-x-2">
                          <span
                            className={`w-2 h-2 rounded-full shrink-0 ${
                              isOnline ? 'bg-emerald-500' : 'bg-rose-400'
                            }`}
                          />
                          <span className="font-mono text-xs font-bold text-[#0F172A] truncate">
                            {dev.serialNumber}
                          </span>
                        </div>
                        <p className="text-[11px] text-[#64748B] truncate mt-0.5">
                          {dev.customerId?.fullName
                            ? `${dev.customerId.fullName} (${dev.customerId.accountNumber || 'Sub'})`
                            : `${dev.manufacturer || 'ONT'} ${dev.modelName || ''}`}
                        </p>
                      </div>

                      <Badge variant={isOnline ? 'success' : 'danger'} className="text-[10px] shrink-0">
                        {isOnline ? 'ONLINE' : 'OFFLINE'}
                      </Badge>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-1.5 pt-2 border-t border-slate-100 text-[11px] font-mono">
                      <div className="flex items-center space-x-1.5">
                        <span className="px-1.5 py-0.5 rounded bg-slate-100 text-[#0F172A] font-semibold">
                          {primary?.connectionType || (dev.pppoeUsername ? 'PPPoE' : 'Auto')}
                        </span>
                        <span className="px-1.5 py-0.5 rounded bg-blue-50 text-[#2563EB] font-semibold tabular-nums">
                          {primary?.vlanId ? `VID ${primary.vlanId}` : dev.wanVlan ? `VID ${dev.wanVlan}` : 'Untagged'}
                        </span>
                      </div>
                      <span className="text-[#334155] truncate max-w-[130px] tabular-nums">
                        {primary?.ipAddress || dev.ipAddress || 'No WAN IP'}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Selected ONT Header Bar + Full Enterprise WanManagementSuite */}
        {selectedDevice && (
          <div className="space-y-4">
            <div className="bg-slate-900 text-white rounded-2xl px-5 py-3.5 flex flex-wrap items-center justify-between gap-3 shadow-sm">
              <div className="flex items-center space-x-3">
                <div className="p-2 rounded-xl bg-blue-500/20 border border-blue-400/30 text-sky-300">
                  <ShieldCheck className="w-5 h-5" />
                </div>
                <div>
                  <div className="flex items-center space-x-2">
                    <span className="font-mono text-sm font-bold">{selectedDevice.serialNumber}</span>
                    <span className="text-[11px] px-2 py-0.5 rounded bg-white/10 text-slate-200 font-medium">
                      {selectedDevice.manufacturer || 'ONT'} {selectedDevice.modelName || ''}
                    </span>
                    <span
                      className={`text-[10px] px-2 py-0.5 rounded-full font-bold ${
                        selectedDevice.status === 'online'
                          ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30'
                          : 'bg-rose-500/20 text-rose-300 border border-rose-500/30'
                      }`}
                    >
                      {selectedDevice.status === 'online' ? 'CWMP READY' : 'OFFLINE'}
                    </span>
                  </div>
                  <p className="text-xs text-slate-300 mt-0.5">
                    Subscriber:{' '}
                    <span className="font-semibold text-white">
                      {selectedDevice.customerId?.fullName || 'Unassigned / Lab Pool'}
                    </span>
                    {selectedPrimaryWan?.pppoeUsername && (
                      <>
                        {' '}
                        • PPPoE: <span className="font-mono text-sky-300">{selectedPrimaryWan.pppoeUsername}</span>
                      </>
                    )}
                  </p>
                </div>
              </div>

              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => navigate(`/operator/devices/${selectedDevice._id}`)}
                className="bg-white text-slate-900 hover:bg-slate-100 text-xs font-bold"
              >
                <span>Open Full ONT Console</span>
                <ExternalLink className="w-3.5 h-3.5 ml-1.5" />
              </Button>
            </div>

            <WanManagementSuite
              deviceId={selectedDevice._id}
              device={selectedDevice}
              onRefreshTelemetry={() => fetchDevices(true)}
              onCommandQueued={(_cmdId, title) => {
                setStatusBanner(title || `TR-069 WAN provisioning command queued for ${selectedDevice.serialNumber}.`);
                fetchDevices(true);
              }}
            />
          </div>
        )}
      </div>

      {/* Quick Slide-Over WAN Add Drawer */}
      {selectedDevice && (
        <WanSlideOverDrawer
          isOpen={quickDrawerOpen}
          deviceId={selectedDevice._id}
          profile={null}
          lanPortCount={/4410|PLATINUM[-_ ]?4410|GX[-_ ]?4410|EARTH|1010|1001|2[-_ ]?PORT/i.test(String(selectedDevice?.modelName || '')) ? 2 : 4}
          onClose={() => setQuickDrawerOpen(false)}
          onSaved={() => {
            setStatusBanner(`New WAN interface staged and pushed to ${selectedDevice.serialNumber}.`);
            fetchDevices(true);
          }}
        />
      )}
    </Shell>
  );
};
