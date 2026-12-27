import React, { useEffect, useState } from 'react';
import { Smartphone, Pause, Play, Shield, Wifi } from 'lucide-react';
import { MobileShell } from '../../components/layout/MobileShell.js';
import { StateWrapper } from '../../components/ui/StateWrapper.js';
import { Badge } from '../../components/ui/Badge.js';
import { Button } from '../../components/ui/Button.js';
import { WlanSignalMap3D } from '../../components/device/WlanSignalMap3D.js';
import { toast } from '../../components/ui/Feedback.js';
import { api } from '../../services/api.js';

export const CustomerDevices: React.FC = () => {
  const [devices, setDevices] = useState<any[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  const fetchDevices = async () => {
    setIsLoading(true);
    const res = await api.getCustomerDevices();
    setIsLoading(false);
    if (res.success) setDevices(res.devices || []);
  };

  useEffect(() => {
    fetchDevices();
  }, []);

  const handleToggleBlock = async (mac: string, isBlocked: boolean) => {
    const res = await api.blockCustomerClient(mac, !isBlocked);
    if (res.success) {
      fetchDevices();
    } else {
      toast.error(res.error || 'Failed to pause device');
    }
  };

  const activeDevices = devices.filter((d) => !d.isBlocked);
  const blockedDevices = devices.filter((d) => Boolean(d.isBlocked));

  return (
    <MobileShell portalType="customer" title="Connected Home Devices">
      <StateWrapper isLoading={isLoading} isEmpty={devices.length === 0} emptyTitle="No Devices Connected">
        <div className="space-y-4">
          <WlanSignalMap3D clients={devices} compact routerLabel="Home Wi-Fi Router" />

          {/* Active Devices */}
          <div className="space-y-2.5">
            <h3 className="text-xs font-semibold text-slate-900 px-1">
              Active Devices ({activeDevices.length})
            </h3>
            {activeDevices.map((d, idx) => (
            <div
              key={d.mac || d.ip || idx}
              className="p-3.5 bg-white border border-slate-200 rounded-xl flex items-center justify-between shadow-xs hover:border-slate-300 transition"
            >
              <div className="flex items-center space-x-3">
                <div className={`w-9 h-9 rounded-xl flex items-center justify-center ${d.interfaceType === '5GHz' ? 'bg-brand-50 text-brand-600' : d.interfaceType === 'Ethernet' ? 'bg-slate-100 text-slate-700' : 'bg-violet-50 text-violet-600'}`}>
                  {d.interfaceType === 'Ethernet' ? <Shield className="w-4 h-4" /> : <Wifi className="w-4 h-4" />}
                </div>
                <div>
                  <div className="flex items-center flex-wrap gap-1.5">
                    <p className="text-xs font-semibold text-slate-900">{d.hostname || d.name || 'Connected Device'}</p>
                    <span className={`text-[11px] font-mono font-semibold px-1.5 py-0.5 rounded ${
                      (d.band || d.interfaceType) === '5GHz'
                        ? 'bg-violet-50 text-violet-700 border border-violet-200'
                        : (d.band || d.interfaceType) === 'Ethernet'
                        ? 'bg-brand-50 text-brand-700 border border-brand-200'
                        : 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                    }`}>
                      {d.band || d.interfaceType || '2.4GHz'}
                    </span>
                    {d.rssiSupported && d.signalDbm != null && (
                      <span className={`text-[11px] font-mono font-semibold px-1.5 py-0.5 rounded ${
                        d.signalDbm >= -55
                          ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                          : d.signalDbm >= -70
                          ? 'bg-amber-50 text-amber-700 border border-amber-200'
                          : 'bg-rose-50 text-rose-700 border border-rose-200'
                      }`}>
                        {d.signalDbm} dBm{d.signalRange ? ` • ${d.signalRange}` : ''}
                      </span>
                    )}
                    {d.linkSpeedMbps != null && d.linkSpeedMbps > 0 && (
                      <span className="text-[11px] font-mono font-semibold px-1.5 py-0.5 rounded bg-slate-100 text-slate-700">
                        {d.linkSpeedMbps} Mbps
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-slate-500 font-mono mt-0.5">{d.ip || d.ipAddress} • {d.mac}</p>
                </div>
              </div>

              <div className="flex items-center space-x-2">
                <Button
                  size="sm"
                  variant={d.isBlocked ? 'success' : 'outline'}
                  onClick={() => handleToggleBlock(d.mac, d.isBlocked)}
                  className="text-xs"
                >
                  {d.isBlocked ? (
                    <>
                      <Play className="w-3.5 h-3.5 mr-1" />
                      <span>Unpause</span>
                    </>
                  ) : (
                    <>
                      <Pause className="w-3.5 h-3.5 mr-1 text-amber-700" />
                      <span>Pause</span>
                    </>
                  )}
                </Button>
              </div>
            </div>
          ))}
          </div>

          {/* Dedicated Blocked / Paused Devices Section */}
          <div className="space-y-2.5 pt-2 border-t border-slate-200">
            <h3 className="text-xs font-semibold text-rose-800 px-1">
              Blocked / Paused Devices ({blockedDevices.length})
            </h3>
            {blockedDevices.length > 0 ? (
              <div className="space-y-2.5">
                {blockedDevices.map((d, idx) => (
                  <div
                    key={`blocked-${d.mac || idx}`}
                    className="p-3.5 bg-rose-50/60 border border-rose-200 rounded-xl flex items-center justify-between shadow-xs"
                  >
                    <div>
                      <div className="flex items-center space-x-2">
                        <p className="text-xs font-semibold text-slate-900">{d.hostname || d.name || 'Paused Device'}</p>
                        <span className="text-[11px] font-mono font-semibold px-1.5 py-0.5 rounded bg-rose-100 text-rose-800 border border-rose-200">
                          BLOCKED
                        </span>
                      </div>
                      <p className="text-xs text-slate-500 font-mono mt-0.5">
                        {d.ip || d.ipAddress || '—'} • {d.mac}
                      </p>
                    </div>
                    <Button
                      size="sm"
                      variant="success"
                      onClick={() => handleToggleBlock(d.mac, true)}
                      className="text-xs shrink-0"
                    >
                      <Play className="w-3.5 h-3.5 mr-1" />
                      <span>Unblock</span>
                    </Button>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-xs text-slate-500 px-1">No devices are currently paused or blocked.</p>
            )}
          </div>
        </div>
      </StateWrapper>
    </MobileShell>
  );
};
