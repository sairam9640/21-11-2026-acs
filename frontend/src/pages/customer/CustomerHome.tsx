import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Wifi, Smartphone, Activity, HelpCircle, Bot, CheckCircle2, ArrowRight, ShieldCheck, Gauge } from 'lucide-react';
import { MobileShell } from '../../components/layout/MobileShell.js';
import { StateWrapper } from '../../components/ui/StateWrapper.js';
import { Badge } from '../../components/ui/Badge.js';
import { Button } from '../../components/ui/Button.js';
import { api } from '../../services/api.js';
import { SpeedtestWidget } from '../../components/SpeedtestWidget.js';

export const CustomerHome: React.FC = () => {
  const [data, setData] = useState<any>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [showWifiPasswords, setShowWifiPasswords] = useState(false);
  const [showWanPass, setShowWanPass] = useState(false);

  const navigate = useNavigate();

  const fetchHome = async (silent = false) => {
    if (!silent) setIsLoading(true);
    setError(null);
    const res = await api.getCustomerHome();
    if (!silent) setIsLoading(false);
    if (res.success) {
      setData(res);
    } else {
      if (!silent) setError(res.error || 'Failed to load subscriber portal');
    }
  };

  useEffect(() => {
    fetchHome(false);
  }, []);

  const conn = data?.connection || {};
  const cust = data?.customer || {};
  const hasOptical = typeof conn.opticalPowerDbm === 'number';

  return (
    <MobileShell portalType="customer" title="Subscriber Self-Care">
      <StateWrapper isLoading={isLoading && !data} hasData={Boolean(data)} error={error} onRetry={() => fetchHome(false)}>
        <div className="space-y-4">
          {/* Main Status Hero Card (Clean Light Enterprise SaaS) */}
          <div className="bg-white border border-[#E2E8F0] rounded-2xl p-5 shadow-subtle space-y-4">
            <div className="flex justify-between items-start">
              <div>
                <span className="text-xs text-[#64748B]">Welcome,</span>
                <h2 className="text-lg font-bold text-[#0F172A]">{cust.name || 'Subscriber'}</h2>
                <p className="text-[11px] font-mono text-[#2563EB] mt-0.5">{cust.accountNumber || '—'}</p>
              </div>
              <div className="flex items-center space-x-2">
                <button
                  onClick={() => fetchHome(false)}
                  className="text-[11px] font-semibold text-[#2563EB] hover:text-[#1D4ED8] px-2 py-1 rounded-lg bg-[#EFF6FF] border border-[#BFDBFE] transition"
                >
                  Refresh
                </button>
                <Badge variant={conn.status === 'online' ? 'success' : 'danger'} dot>
                  {conn.status === 'online' ? 'Connected' : 'Offline'}
                </Badge>
              </div>
            </div>

            <div className="p-4 bg-[#F8FAFC] border border-[#E2E8F0] rounded-xl flex items-center justify-between">
              <div className="flex items-center space-x-3">
                <div className="w-10 h-10 rounded-xl bg-[#ECFDF5] border border-[#A7F3D0] flex items-center justify-center text-[#047857]">
                  <CheckCircle2 className="w-6 h-6" />
                </div>
                <div>
                  <p className="text-xs font-bold text-[#0F172A]">{cust.plan?.name || 'No active plan assigned'}</p>
                  <p className="text-[11px] text-[#64748B]">
                    Optical Signal:{' '}
                    {hasOptical
                      ? `${conn.opticalPowerDbm} dBm (${conn.opticalPowerDbm >= -25 ? 'Optimal' : conn.opticalPowerDbm >= -27 ? 'Warning' : 'Low'})`
                      : 'Not reported'}
                  </p>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3 pt-2 text-xs">
              <button
                onClick={() => navigate('/customer/wifi')}
                className="p-3 bg-[#F8FAFC] hover:bg-[#F1F5F9] border border-[#E2E8F0] rounded-xl text-left transition"
              >
                <Wifi className="w-4 h-4 text-[#1677FF] mb-1" />
                <p className="font-semibold text-[#1E293B]">Wi-Fi Settings</p>
                <span className="text-[10px] text-[#64748B]">Change SSID &amp; password</span>
              </button>

              <button
                onClick={() => navigate('/customer/devices')}
                className="p-3 bg-[#F8FAFC] hover:bg-[#F1F5F9] border border-[#E2E8F0] rounded-xl text-left transition"
              >
                <Smartphone className="w-4 h-4 text-[#6D28D9] mb-1" />
                <p className="font-semibold text-[#1E293B]">Connected Devices</p>
                <span className="text-[10px] text-[#64748B]">{data?.connectedDevicesCount ?? 0} active client{data?.connectedDevicesCount === 1 ? '' : 's'}</span>
              </button>
            </div>

            {/* Live Wi-Fi Names (SSIDs) & Passwords Summary */}
            {(data?.wifi?.ssid24 || data?.wifi?.ssid5g || (data?.wifi?.ssids?.length > 0)) && (
              <div className="p-3.5 bg-[#F8FAFC] border border-[#E2E8F0] rounded-xl space-y-2.5 text-xs">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-[#0F172A] flex items-center gap-1.5">
                    <Wifi className="w-3.5 h-3.5 text-[#1677FF]" />
                    <span>Home Wi-Fi Networks &amp; Passwords</span>
                  </span>
                  <button
                    type="button"
                    onClick={() => setShowWifiPasswords(!showWifiPasswords)}
                    className="text-[11px] font-semibold text-[#2563EB] hover:underline"
                  >
                    {showWifiPasswords ? 'Hide Passwords' : 'Show Passwords'}
                  </button>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 font-mono">
                  {data?.wifi?.ssid24 && (
                    <div className="p-2.5 bg-white border border-slate-200 rounded-lg">
                      <span className="text-[10px] font-sans font-bold text-purple-700 block">2.4 GHz SSID</span>
                      <p className="font-bold text-slate-900 truncate">{data.wifi.ssid24}</p>
                      <p className="text-[11px] text-slate-600 mt-0.5">
                        Pass: {data.wifi.password24 ? (showWifiPasswords ? data.wifi.password24 : '••••••••') : 'Hidden / On Router'}
                      </p>
                    </div>
                  )}
                  {data?.wifi?.isDualBand && data?.wifi?.ssid5g && (
                    <div className="p-2.5 bg-white border border-slate-200 rounded-lg">
                      <span className="text-[10px] font-sans font-bold text-sky-700 block">5 GHz SSID</span>
                      <p className="font-bold text-slate-900 truncate">{data.wifi.ssid5g}</p>
                      <p className="text-[11px] text-slate-600 mt-0.5">
                        Pass: {data.wifi.password5g ? (showWifiPasswords ? data.wifi.password5g : '••••••••') : 'Hidden / On Router'}
                      </p>
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* Broadband WAN, VLAN & PPPoE Credentials */}
            {data?.wan && (
              <div className="p-3.5 bg-[#F8FAFC] border border-[#E2E8F0] rounded-xl space-y-2 text-xs font-mono">
                <div className="flex items-center justify-between font-sans">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-[#0F172A]">
                    WAN &amp; VLAN Session ({data.wan.connectionType || 'PPPoE'})
                  </span>
                  {data.wan.pppoePassword && (
                    <button
                      type="button"
                      onClick={() => setShowWanPass(!showWanPass)}
                      className="text-[11px] font-semibold text-[#2563EB] hover:underline"
                    >
                      {showWanPass ? 'Hide PPPoE Pass' : 'Show PPPoE Pass'}
                    </button>
                  )}
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <div className="p-2 bg-white border border-slate-200 rounded-lg">
                    <span className="text-[10px] font-sans text-slate-400 font-bold block">PPPoE Username</span>
                    <span className="font-bold text-slate-800 truncate block">{data.wan.pppoeUsername || 'Not Configured'}</span>
                  </div>
                  <div className="p-2 bg-white border border-slate-200 rounded-lg">
                    <span className="text-[10px] font-sans text-slate-400 font-bold block">PPPoE Password</span>
                    <span className="font-bold text-slate-800 truncate block">
                      {data.wan.pppoePassword ? (showWanPass ? data.wan.pppoePassword : '••••••••') : 'Configured on Router'}
                    </span>
                  </div>
                  <div className="p-2 bg-white border border-slate-200 rounded-lg">
                    <span className="text-[10px] font-sans text-slate-400 font-bold block">VLAN Tag</span>
                    <span className="font-bold text-slate-800">
                      {data.wan.vlanEnabled !== false && data.wan.vlanId ? `VLAN ${data.wan.vlanId} (Tagged)` : 'Untagged'}
                    </span>
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Customer Live Speedtest Section */}
          <div className="bg-white border border-[#E2E8F0] rounded-3xl p-4 shadow-sm space-y-3">
            <div className="flex items-center justify-between border-b border-slate-100 pb-2">
              <div className="flex items-center space-x-2">
                <Gauge className="w-4 h-4 text-[#1677FF]" />
                <h3 className="text-xs font-bold text-[#0F172A]">Live Fiber Speedtest</h3>
              </div>
              <span className="text-[10px] font-mono font-semibold text-emerald-600 bg-emerald-50 px-2 py-0.5 rounded-full">
                Core VPS Server
              </span>
            </div>
            <SpeedtestWidget compact={true} />
          </div>

          {/* AI Self-Troubleshooting Banner */}
          <div
            onClick={() => navigate('/customer/support')}
            className="p-4 bg-white hover:bg-white border border-[#BFDBFE] rounded-2xl flex items-center justify-between cursor-pointer transition shadow-md"
          >
            <div className="flex items-center space-x-3">
              <div className="p-2 rounded-xl bg-[#EFF6FF] text-[#1677FF]">
                <Bot className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-xs font-bold text-[#0F172A]">AI Self-Troubleshooting Assistant</h3>
                <p className="text-[11px] text-[#64748B]">Diagnose slow speed or connection drops instantly</p>
              </div>
            </div>
            <ArrowRight className="w-4 h-4 text-[#1677FF]" />
          </div>
        </div>
      </StateWrapper>
    </MobileShell>
  );
};
