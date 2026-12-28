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
      else if (!silent) setFeedback({ type: 'error', message: res.error || 'Your router could not be read. Try again.' });
    } catch (err: any) {
      if (!silent) setFeedback({ type: 'error', message: 'No answer from the server. Try again.' });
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
    if ([pass24, isDualBand ? pass5g : ''].some((p) => p && !/^[\x20-\x7e]{8,63}$/.test(p))) {
      setFeedback({ type: 'error', message: 'The password needs 8 to 63 English letters, numbers or signs.' });
      return;
    }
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
          message: 'Saved. The router is changing it now. Then connect your phones again with the new name and password.',
        });
        // Dispatched! Check update status in 4 seconds
        setTimeout(() => {
          fetchWifiSettings(true);
        }, 4000);
      } else {
        setFeedback({
          type: 'error',
          message: res.error || 'The Wi-Fi could not be changed. Try again.',
        });
      }
    } catch (err: any) {
      setFeedback({
        type: 'error',
        message: err.message || 'No answer from the server. Try again.',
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
          message: 'Your router is updating now.',
        });
        setCountdownSec(5);
        setTimeout(() => {
          fetchWifiSettings(true);
          setIsForceSyncing(false);
        }, 4000);
      } else {
        setFeedback({ type: 'error', message: res.error || 'The router did not answer. It updates at its next check-in.' });
        setIsForceSyncing(false);
      }
    } catch (err: any) {
      setFeedback({ type: 'error', message: 'No answer from the server. Try again.' });
      setIsForceSyncing(false);
    }
  };

  return (
    <MobileShell portalType="customer" title="Wi-Fi">
      {isFetching ? (
        <div className="flex flex-col items-center justify-center py-16 text-slate-500 space-y-3">
          <RefreshCw className="w-8 h-8 animate-spin text-emerald-600" />
          <p className="text-xs font-semibold">Reading your router…</p>
        </div>
      ) : (
        <div className="space-y-4">
          {feedback && (
            <div
              className={`p-3.5 rounded-xl border text-xs font-semibold flex items-center space-x-2.5 ${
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

          {/* Has the router taken the change yet? */}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4">
            <div className="flex items-start gap-3" role="status">
              {syncStatus === 'PENDING_PUSH' ? <Radio className="mt-0.5 h-5 w-5 animate-pulse text-amber-600" /> : <CheckCircle2 className="mt-0.5 h-5 w-5 text-emerald-600" />}
              <div>
                <p className="text-sm font-semibold text-slate-900">{syncStatus === 'PENDING_PUSH' ? 'Your change is going to the router' : 'Your router has these settings'}</p>
                <p className="mt-0.5 flex items-center gap-1 text-xs text-slate-600"><Clock className="h-3.5 w-3.5" />Checks in again in {countdownSec} s, last time {lastSyncedTime}</p>
              </div>
            </div>
            <Button size="sm" variant="secondary" onClick={handleForceSync} isLoading={isForceSyncing}>
              <Zap className="mr-1.5 h-3.5 w-3.5" />Update now
            </Button>
          </div>

          {/* Wi-Fi Configuration Form */}
          <form onSubmit={handleSave} className="space-y-4">
            {/* 2.4 GHz Card */}
            <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3.5 shadow-xs">
              <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
                <div className="flex items-center space-x-2 text-xs font-semibold text-slate-900">
                  <div className="w-7 h-7 rounded-lg bg-violet-50 text-violet-700 flex items-center justify-center font-semibold">
                    <Wifi className="w-4 h-4" />
                  </div>
                  <div>
                    <span className="block">2.4 GHz Wi-Fi</span>
                    <span className="text-2xs text-slate-500 font-normal">Channel {channel24}, reaches farther</span>
                  </div>
                </div>
                <span className="text-2xs font-mono font-semibold px-2 py-0.5 rounded bg-violet-50 text-violet-700 border border-violet-100">
                  All devices
                </span>
              </div>

              <Input
                label="Wi-Fi name"
                value={ssid24}
                onChange={(e) => setSsid24(e.target.value)}
                placeholder="e.g. MyHome_2.4G"
                required
              />

              <div className="relative">
                <Input
                  label="Password (at least 8 characters)"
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
              <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3.5 shadow-xs">
                <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
                  <div className="flex items-center space-x-2 text-xs font-semibold text-slate-900">
                    <div className="w-7 h-7 rounded-lg bg-brand-50 text-brand-700 flex items-center justify-center font-semibold">
                      <Wifi className="w-4 h-4" />
                    </div>
                    <div>
                      <span className="block">5 GHz Wi-Fi</span>
                      <span className="text-2xs text-slate-500 font-normal">Channel {channel5g}, faster near the router</span>
                    </div>
                  </div>
                  <span className="text-2xs font-mono font-semibold px-2 py-0.5 rounded bg-brand-50 text-brand-700 border border-brand-100">
                    New devices
                  </span>
                </div>

                <Input
                  label="Wi-Fi name"
                  value={ssid5g}
                  onChange={(e) => setSsid5g(e.target.value)}
                  placeholder="e.g. MyHome_5G"
                  required
                />

                <div className="relative">
                  <Input
                    label="Password (at least 8 characters)"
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
              className="w-full py-3"
              isLoading={isLoading}
            >
              <CheckCircle2 className="w-4 h-4 mr-1.5" />
              <span>Save Wi-Fi</span>
            </Button>
          </form>

          {/* All Discovered Active Wi-Fi SSIDs & Passwords Inventory */}
          {ssids.length > 0 && (
            <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3 shadow-xs">
              <div className="flex items-center justify-between border-b border-slate-100 pb-2">
                <h3 className="text-xs font-semibold text-slate-900 flex items-center gap-1.5">
                  <Shield className="w-3.5 h-3.5 text-emerald-600" />
                  <span>All Wi-Fi names on your router ({ssids.length})</span>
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
                          <span className="font-semibold text-slate-900">{s.ssid}</span>
                          <span className={`text-2xs font-mono font-semibold px-1.5 py-0.5 rounded ${s.band === '5GHz' ? 'bg-brand-50 text-brand-700 border border-brand-200' : 'bg-violet-50 text-violet-700 border border-violet-200'}`}>
                            {s.band}
                          </span>
                          <span className={`text-2xs font-semibold px-1.5 py-0.5 rounded ${s.enabled !== false ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-200 text-slate-600'}`}>
                            {s.enabled !== false ? 'Active' : 'Disabled'}
                          </span>
                        </div>
                        <p className="text-2xs text-slate-500 font-mono">
                          Ch {s.channel || 'Auto'} • Security: {s.securityMode || 'not reported'}
                        </p>
                      </div>
                      <div className="flex items-center space-x-2 font-mono">
                        <span className="px-2.5 py-1 bg-white border border-slate-200 rounded-lg text-slate-800 text-xs">
                          {s.password ? (revealed ? s.password : '••••••••') : (s.passwordConfigured ? 'Hidden by the router' : 'Not known yet')}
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
                              className="px-2 py-1 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-700 text-2xs font-sans font-semibold"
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
