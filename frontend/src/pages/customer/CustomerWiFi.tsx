import React, { useState, useEffect } from 'react';
import {
  Wifi,
  Lock,
  CheckCircle2,
  Shield,
  Eye,
  EyeOff,
  AlertCircle,
  RefreshCw,
  Clock,
  Radio,
  Zap,
  ArrowRight,
  Sparkles,
} from 'lucide-react';
import { MobileShell } from '../../components/layout/MobileShell.js';
import { Button, Input } from '../../components/ui/Button.js';
import { api } from '../../services/api.js';

export const CustomerWiFi: React.FC = () => {
  const [ssid5g, setSsid5g] = useState('');
  const [pass5g, setPass5g] = useState('');
  const [channel5g, setChannel5g] = useState<number | string>(44);
  const [ssid24, setSsid24] = useState('');
  const [pass24, setPass24] = useState('');
  const [channel24, setChannel24] = useState<number | string>(6);
  const [ssids, setSsids] = useState<any[]>([]);
  const [revealedSlots, setRevealedSlots] = useState<{ [key: string]: boolean }>({});
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [isDualBand, setIsDualBand] = useState(true);
  const [showPass5g, setShowPass5g] = useState(false);
  const [showPass24, setShowPass24] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [isFetching, setIsFetching] = useState(true);
  const [isForceSyncing, setIsForceSyncing] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  // Live Sync & Update Tracking State
  const [syncStatus, setSyncStatus] = useState<'APPLIED' | 'PENDING_PUSH' | 'QUEUED'>('APPLIED');
  const [countdownSec, setCountdownSec] = useState<number>(45);
  const [lastSyncedTime, setLastSyncedTime] = useState<string>('Just now');

  const fetchWifiSettings = async (silent = false) => {
    if (!silent) setIsFetching(true);
    try {
      const res: any = await api.getCustomerHome();
      if (res.success && res.wifi) {
        setSsid24(res.wifi.ssid24 || '');
        setPass24(res.wifi.password24 || '');
        setChannel24(res.wifi.channel24 || 6);
        setSsid5g(res.wifi.ssid5g || '');
        setPass5g(res.wifi.password5g || '');
        setChannel5g(res.wifi.channel5g || 44);
        setSsids(Array.isArray(res.wifi.ssids) ? res.wifi.ssids : []);
        setIsDualBand(res.wifi.isDualBand !== false && Boolean(res.wifi.ssid5g || res.wifi.password5g));

        if (res.wifi.pendingConfig?.status === 'PENDING_PUSH') {
          setSyncStatus('PENDING_PUSH');
        } else {
          setSyncStatus(res.wifi.syncStatus || 'APPLIED');
        }

        if (res.wifi.nextInformSec) {
          setCountdownSec(res.wifi.nextInformSec);
        }

        if (res.wifi.lastSyncedAt) {
          const d = new Date(res.wifi.lastSyncedAt);
          setLastSyncedTime(d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: true }));
        }
      }
    } catch (err: any) {
      console.error('Failed to load Wi-Fi settings:', err);
    } finally {
      if (!silent) setIsFetching(false);
    }
  };

  useEffect(() => {
    fetchWifiSettings();
  }, []);

  // Live countdown timer only while a Wi-Fi configuration push is pending sync
  useEffect(() => {
    if (syncStatus !== 'PENDING_PUSH') return;
    const timer = setInterval(() => {
      setCountdownSec((prev) => {
        if (prev <= 1) {
          fetchWifiSettings(true);
          return 60;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(timer);
  }, [syncStatus]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsLoading(true);
    setFeedback(null);

    const payload: any = {
      wifi24: { ssid: ssid24.trim() },
    };
    if (isDualBand) {
      payload.wifi5g = { ssid: ssid5g.trim() };
      if (pass5g) payload.wifi5g.password = pass5g;
    }
    if (pass24) payload.wifi24.password = pass24;

    try {
      const res: any = await api.updateCustomerWifi(payload);
      if (res.success) {
        setSyncStatus('PENDING_PUSH');
        setFeedback({
          type: 'success',
          message: 'Wi-Fi configuration queued in ACS Cloud and dispatched to router via TR-069.',
        });
        // Dispatched! Check update status in 4 seconds
        setTimeout(() => {
          fetchWifiSettings(true);
        }, 4000);
      } else {
        setFeedback({
          type: 'error',
          message: res.error || 'Failed to update Wi-Fi. Please check connection.',
        });
      }
    } catch (err: any) {
      setFeedback({
        type: 'error',
        message: err.message || 'Error communicating with network controller.',
      });
    } finally {
      setIsLoading(false);
    }
  };

  const handleForceSync = async () => {
    setIsForceSyncing(true);
    try {
      const res: any = await api.forceCustomerWifiSync();
      if (res.success) {
        setFeedback({
          type: 'success',
          message: 'Instant TR-069 Connection Request sent! Router is syncing live parameters now.',
        });
        setCountdownSec(5);
        setTimeout(() => {
          fetchWifiSettings(true);
          setIsForceSyncing(false);
        }, 4000);
      } else {
        setIsForceSyncing(false);
      }
    } catch (err: any) {
      setIsForceSyncing(false);
    }
  };

  return (
    <MobileShell portalType="customer" title="Home Wi-Fi Configuration">
      {isFetching ? (
        <div className="flex flex-col items-center justify-center py-16 text-slate-500 space-y-3">
          <RefreshCw className="w-8 h-8 animate-spin text-emerald-600" />
          <p className="text-xs font-semibold">Reading live router Wi-Fi configuration...</p>
        </div>
      ) : (
        <div className="space-y-4">
          {feedback && (
            <div
              className={`p-3.5 rounded-2xl border text-xs font-semibold flex items-center space-x-2.5 ${
                feedback.type === 'success'
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                  : 'bg-rose-50 border-rose-200 text-rose-900'
              }`}
            >
              {feedback.type === 'success' ? (
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
              ) : (
                <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
              )}
              <span>{feedback.message}</span>
            </div>
          )}

          {/* ========================================================= */}
          {/* OPEN SECTION: ROUTER LIVE SYNC & UPDATE STATUS */}
          {/* ========================================================= */}
          <div className="bg-gradient-to-br from-slate-900 via-slate-800 to-emerald-950 border border-emerald-500/30 rounded-2xl p-4 text-white shadow-lg space-y-3.5">
            <div className="flex items-center justify-between border-b border-slate-700/80 pb-2.5">
              <div className="flex items-center space-x-2">
                <span className="relative flex h-2.5 w-2.5">
                  <span className={`animate-ping absolute inline-flex h-full w-full rounded-full opacity-75 ${syncStatus === 'PENDING_PUSH' ? 'bg-amber-400' : 'bg-emerald-400'}`}></span>
                  <span className={`relative inline-flex rounded-full h-2.5 w-2.5 ${syncStatus === 'PENDING_PUSH' ? 'bg-amber-500' : 'bg-emerald-500'}`}></span>
                </span>
                <span className="text-xs font-bold uppercase tracking-wider text-emerald-400 flex items-center gap-1">
                  <Radio className="w-3.5 h-3.5" />
                  Router Live Sync & Update Status
                </span>
              </div>
              <span
                className={`text-[10px] font-mono font-bold px-2.5 py-0.5 rounded-full border ${
                  syncStatus === 'PENDING_PUSH'
                    ? 'bg-amber-500/20 text-amber-300 border-amber-500/30 animate-pulse'
                    : 'bg-emerald-500/20 text-emerald-300 border-emerald-500/30'
                }`}
              >
                {syncStatus === 'PENDING_PUSH' ? 'PUSHING TO ROUTER' : 'APPLIED & CONFIRMED'}
              </span>
            </div>

            {/* 3-Stage Progress Timeline */}
            <div className="grid grid-cols-3 gap-2 text-center text-[10px]">
              <div className="p-2 rounded-xl bg-slate-800/80 border border-slate-700">
                <p className="text-slate-400 font-medium">1. Staged in ACS</p>
                <p className="font-bold text-emerald-400 mt-0.5">✓ Ready</p>
              </div>
              <div className={`p-2 rounded-xl border ${syncStatus === 'PENDING_PUSH' ? 'bg-amber-950/40 border-amber-500/50' : 'bg-slate-800/80 border-slate-700'}`}>
                <p className="text-slate-400 font-medium">2. TR-069 Push</p>
                <p className={`font-bold mt-0.5 ${syncStatus === 'PENDING_PUSH' ? 'text-amber-400' : 'text-emerald-400'}`}>
                  {syncStatus === 'PENDING_PUSH' ? 'In Progress' : '✓ Dispatched'}
                </p>
              </div>
              <div className={`p-2 rounded-xl border ${syncStatus === 'PENDING_PUSH' ? 'bg-slate-800/40 border-slate-700' : 'bg-emerald-950/40 border-emerald-500/50'}`}>
                <p className="text-slate-400 font-medium">3. Router Hardware</p>
                <p className={`font-bold mt-0.5 ${syncStatus === 'PENDING_PUSH' ? 'text-slate-500' : 'text-emerald-400'}`}>
                  {syncStatus === 'PENDING_PUSH' ? 'Pending Ack' : '✓ Active'}
                </p>
              </div>
            </div>

            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pt-1 text-xs">
              <div className="flex items-center space-x-2 text-slate-300">
                <Clock className="w-4 h-4 text-emerald-400 shrink-0" />
                <span>
                  Next Periodic Inform Sync in: <strong className="font-mono text-emerald-400">{countdownSec}s</strong>
                </span>
                <span className="text-[10px] text-slate-500">• Last Sync: {lastSyncedTime}</span>
              </div>

              <button
                type="button"
                onClick={handleForceSync}
                disabled={isForceSyncing}
                className="inline-flex items-center justify-center space-x-1.5 px-3 py-1.5 rounded-xl bg-emerald-600/30 hover:bg-emerald-600/50 border border-emerald-500/40 text-emerald-300 text-[11px] font-bold transition-all disabled:opacity-50"
              >
                <Zap className={`w-3.5 h-3.5 text-emerald-400 ${isForceSyncing ? 'animate-bounce' : ''}`} />
                <span>{isForceSyncing ? 'Triggering CPE...' : 'Push Now (Connection Request)'}</span>
              </button>
            </div>
          </div>

          {/* Wi-Fi Configuration Form */}
          <form onSubmit={handleSave} className="space-y-4">
            {/* 2.4 GHz Card */}
            <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-3.5 shadow-xs">
              <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
                <div className="flex items-center space-x-2 text-xs font-bold text-slate-900">
                  <div className="w-7 h-7 rounded-lg bg-purple-50 text-purple-700 flex items-center justify-center font-bold">
                    <Wifi className="w-4 h-4" />
                  </div>
                  <div>
                    <span className="block">Standard 2.4 GHz Wi-Fi</span>
                    <span className="text-[10px] text-slate-500 font-normal">Channel {channel24} • 802.11b/g/n (Long Range)</span>
                  </div>
                </div>
                <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded bg-purple-50 text-purple-700 border border-purple-100">
                  Primary Band
                </span>
              </div>

              <Input
                label="2.4 GHz Network Name (SSID)"
                value={ssid24}
                onChange={(e) => setSsid24(e.target.value)}
                placeholder="e.g. MyHome_2.4G"
                required
              />

              <div className="relative">
                <Input
                  label="2.4 GHz Wi-Fi Password (Min 8 characters)"
                  type={showPass24 ? 'text' : 'password'}
                  value={pass24}
                  onChange={(e) => setPass24(e.target.value)}
                  placeholder="••••••••"
                />
                <button
                  type="button"
                  onClick={() => setShowPass24(!showPass24)}
                  className="absolute right-3 top-8 text-slate-400 hover:text-slate-600"
                >
                  {showPass24 ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            {/* 5 GHz Card (Only if Dual Band) */}
            {isDualBand && (
              <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-3.5 shadow-xs">
                <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
                  <div className="flex items-center space-x-2 text-xs font-bold text-slate-900">
                    <div className="w-7 h-7 rounded-lg bg-sky-50 text-sky-700 flex items-center justify-center font-bold">
                      <Wifi className="w-4 h-4" />
                    </div>
                    <div>
                      <span className="block">High-Speed 5 GHz Wi-Fi</span>
                      <span className="text-[10px] text-slate-500 font-normal">Channel {channel5g} • 802.11ac/ax (Ultra Fast)</span>
                    </div>
                  </div>
                  <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded bg-sky-50 text-sky-700 border border-sky-100">
                    Gigabit Band
                  </span>
                </div>

                <Input
                  label="5 GHz Network Name (SSID)"
                  value={ssid5g}
                  onChange={(e) => setSsid5g(e.target.value)}
                  placeholder="e.g. MyHome_5G"
                  required
                />

                <div className="relative">
                  <Input
                    label="5 GHz Wi-Fi Password (Min 8 characters)"
                    type={showPass5g ? 'text' : 'password'}
                    value={pass5g}
                    onChange={(e) => setPass5g(e.target.value)}
                    placeholder="••••••••"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPass5g(!showPass5g)}
                    className="absolute right-3 top-8 text-slate-400 hover:text-slate-600"
                  >
                    {showPass5g ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>
            )}

            <Button
              type="submit"
              variant="primary"
              className="w-full bg-emerald-600 hover:bg-emerald-700 text-white font-bold py-3 text-xs shadow-md shadow-emerald-600/10"
              isLoading={isLoading}
            >
              <CheckCircle2 className="w-4 h-4 mr-1.5" />
              <span>Apply Wi-Fi Changes to Router</span>
            </Button>
          </form>

          {/* All Discovered Active Wi-Fi SSIDs & Passwords Inventory */}
          {ssids.length > 0 && (
            <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-3 shadow-xs">
              <div className="flex items-center justify-between border-b border-slate-100 pb-2">
                <h3 className="text-xs font-bold text-slate-900 uppercase tracking-wider flex items-center gap-1.5">
                  <Shield className="w-3.5 h-3.5 text-emerald-600" />
                  <span>All Router Wi-Fi Names (SSIDs) &amp; Passwords ({ssids.length})</span>
                </h3>
              </div>
              <div className="space-y-2">
                {ssids.map((s, idx) => {
                  const keyId = `${s.band}-${s.ssid}-${idx}`;
                  const revealed = Boolean(revealedSlots[keyId]);
                  return (
                    <div key={keyId} className="p-3 bg-slate-50 border border-slate-200 rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                      <div className="space-y-0.5">
                        <div className="flex items-center flex-wrap gap-1.5">
                          <span className="font-bold text-slate-900">{s.ssid}</span>
                          <span className={`text-[10px] font-mono font-bold px-1.5 py-0.5 rounded ${s.band === '5GHz' ? 'bg-sky-50 text-sky-700 border border-sky-200' : 'bg-purple-50 text-purple-700 border border-purple-200'}`}>
                            {s.band}
                          </span>
                          <span className={`text-[10px] font-semibold px-1.5 py-0.5 rounded ${s.enabled !== false ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-200 text-slate-600'}`}>
                            {s.enabled !== false ? 'Active' : 'Disabled'}
                          </span>
                        </div>
                        <p className="text-[10px] text-slate-500 font-mono">
                          Ch {s.channel || 'Auto'} • Security: {s.securityMode || 'WPA2-PSK'}
                        </p>
                      </div>
                      <div className="flex items-center space-x-2 font-mono">
                        <span className="px-2.5 py-1 bg-white border border-slate-200 rounded-lg text-slate-800 text-[11px]">
                          {s.password ? (revealed ? s.password : '••••••••') : (s.passwordConfigured ? 'Configured on Router' : 'Not Synced')}
                        </span>
                        {s.password && (
                          <>
                            <button
                              type="button"
                              onClick={() => setRevealedSlots((p) => ({ ...p, [keyId]: !p[keyId] }))}
                              className="p-1.5 rounded-lg border border-slate-200 bg-white text-slate-500 hover:text-slate-800"
                              title={revealed ? 'Hide password' : 'Show password'}
                            >
                              {revealed ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                navigator.clipboard?.writeText(s.password);
                                setCopiedKey(keyId);
                                setTimeout(() => setCopiedKey(null), 1500);
                              }}
                              className="px-2 py-1 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-700 text-[10px] font-sans font-bold"
                            >
                              {copiedKey === keyId ? 'Copied!' : 'Copy'}
                            </button>
                          </>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}
    </MobileShell>
  );
};
