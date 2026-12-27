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
          <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-subtle space-y-4">
            <div className="flex justify-between items-start">
              <div>
                <span className="text-xs text-slate-500">Welcome,</span>
                <h2 className="text-lg font-semibold text-slate-900">{cust.name || 'Subscriber'}</h2>
                <p className="text-xs font-mono text-brand-600 mt-0.5">{cust.accountNumber || '—'}</p>
              </div>
              <div className="flex items-center space-x-2">
                <button
                  onClick={() => fetchHome(false)}
                  className="text-xs font-semibold text-brand-600 hover:text-brand-700 px-2 py-1 rounded-lg bg-brand-50 border border-brand-200 transition"
                >
                  Refresh
                </button>
                <Badge variant={conn.status === 'online' ? 'success' : 'danger'} dot>
                  {conn.status === 'online' ? 'Connected' : 'Offline'}
                </Badge>
              </div>
            </div>

            <div className="p-4 bg-slate-50 border border-slate-200 rounded-xl flex items-center justify-between">
              <div className="flex items-center space-x-3">
                <div className="w-10 h-10 rounded-xl bg-emerald-50 border border-emerald-200 flex items-center justify-center text-emerald-700">
                  <CheckCircle2 className="w-6 h-6" />
                </div>
                <div>
                  <p className="text-xs font-semibold text-slate-900">{cust.plan?.name || 'No active plan assigned'}</p>
                  <p className="text-xs text-slate-500">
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
                className="p-3 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-xl text-left transition"
              >
                <Wifi className="w-4 h-4 text-brand-600 mb-1" />
                <p className="font-semibold text-slate-800">Wi-Fi Settings</p>
                <span className="text-[11px] text-slate-500">Change SSID &amp; password</span>
              </button>

              <button
                onClick={() => navigate('/customer/devices')}
                className="p-3 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-xl text-left transition"
              >
                <Smartphone className="w-4 h-4 text-violet-700 mb-1" />
                <p className="font-semibold text-slate-800">Connected Devices</p>
                <span className="text-[11px] text-slate-500">{data?.connectedDevicesCount ?? 0} active client{data?.connectedDevicesCount === 1 ? '' : 's'}</span>
              </button>
            </div>

            {/* Live Wi-Fi Names (SSIDs) & Passwords Summary */}
            {(data?.wifi?.ssid24 || data?.wifi?.ssid5g || (data?.wifi?.ssids?.length > 0)) && (
              <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-xl space-y-2.5 text-xs">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-slate-900 flex items-center gap-1.5">
                    <Wifi className="w-3.5 h-3.5 text-brand-600" />
                    <span>Home Wi-Fi Networks &amp; Passwords</span>
                  </span>
                  <button
                    type="button"
                    onClick={() => setShowWifiPasswords(!showWifiPasswords)}
                    className="text-xs font-semibold text-brand-600 hover:underline"
                  >
                    {showWifiPasswords ? 'Hide Passwords' : 'Show Passwords'}
                  </button>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 font-mono">
                  {data?.wifi?.ssid24 && (
                    <div className="p-2.5 bg-white border border-slate-200 rounded-lg">
                      <span className="text-[11px] font-sans font-semibold text-violet-700 block">2.4 GHz SSID</span>
                      <p className="font-semibold text-slate-900 truncate">{data.wifi.ssid24}</p>
                      <p className="text-xs text-slate-600 mt-0.5">
                        Pass: {data.wifi.password24 ? (showWifiPasswords ? data.wifi.password24 : '••••••••') : 'Hidden / On Router'}
                      </p>
                    </div>
                  )}
                  {data?.wifi?.isDualBand && data?.wifi?.ssid5g && (
                    <div className="p-2.5 bg-white border border-slate-200 rounded-lg">
                      <span className="text-[11px] font-sans font-semibold text-brand-700 block">5 GHz SSID</span>
                      <p className="font-semibold text-slate-900 truncate">{data.wifi.ssid5g}</p>
                      <p className="text-xs text-slate-600 mt-0.5">
                        Pass: {data.wifi.password5g ? (showWifiPasswords ? data.wifi.password5g : '••••••••') : 'Hidden / On Router'}
                      </p>
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* Broadband WAN, VLAN & PPPoE Credentials */}
            {data?.wan && (
              <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-xl space-y-2 text-xs font-mono">
                <div className="flex items-center justify-between font-sans">
                  <span className="text-xs font-semibold text-slate-900">
                    WAN &amp; VLAN Session ({data.wan.connectionType || 'PPPoE'})
                  </span>
                  {data.wan.pppoePassword && (
                    <button
                      type="button"
                      onClick={() => setShowWanPass(!showWanPass)}
                      className="text-xs font-semibold text-brand-600 hover:underline"
                    >
                      {showWanPass ? 'Hide PPPoE Pass' : 'Show PPPoE Pass'}
                    </button>
                  )}
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <div className="p-2 bg-white border border-slate-200 rounded-lg">
                    <span className="text-[11px] font-sans text-slate-400 font-semibold block">PPPoE Username</span>
                    <span className="font-semibold text-slate-800 truncate block">{data.wan.pppoeUsername || 'Not Configured'}</span>
                  </div>
                  <div className="p-2 bg-white border border-slate-200 rounded-lg">
                    <span className="text-[11px] font-sans text-slate-400 font-semibold block">PPPoE Password</span>
                    <span className="font-semibold text-slate-800 truncate block">
                      {data.wan.pppoePassword ? (showWanPass ? data.wan.pppoePassword : '••••••••') : 'Configured on Router'}
                    </span>
                  </div>
                  <div className="p-2 bg-white border border-slate-200 rounded-lg">
                    <span className="text-[11px] font-sans text-slate-400 font-semibold block">VLAN Tag</span>
                    <span className="font-semibold text-slate-800">
                      {data.wan.vlanEnabled !== false && data.wan.vlanId ? `VLAN ${data.wan.vlanId} (Tagged)` : 'Untagged'}
                    </span>
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Customer Live Speedtest Section */}
          <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-sm space-y-3">
            <div className="flex items-center justify-between border-b border-slate-100 pb-2">
              <div className="flex items-center space-x-2">
                <Gauge className="w-4 h-4 text-brand-600" />
                <h3 className="text-xs font-semibold text-slate-900">Speed test</h3>
              </div>
            </div>
            <SpeedtestWidget compact={true} />
          </div>

          {/* AI Self-Troubleshooting Banner */}
          <div
            onClick={() => navigate('/customer/support')}
            className="p-4 bg-white hover:bg-white border border-brand-200 rounded-xl flex items-center justify-between cursor-pointer transition shadow-card"
          >
            <div className="flex items-center space-x-3">
              <div className="p-2 rounded-xl bg-brand-50 text-brand-600">
                <Bot className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-xs font-semibold text-slate-900">AI Self-Troubleshooting Assistant</h3>
                <p className="text-xs text-slate-500">Diagnose slow speed or connection drops instantly</p>
              </div>
            </div>
            <ArrowRight className="w-4 h-4 text-brand-600" />
          </div>
        </div>
      </StateWrapper>
    </MobileShell>
  );
};
