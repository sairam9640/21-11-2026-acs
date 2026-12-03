import React, { useState, useRef, useEffect } from 'react';
import { Play, RotateCcw, Activity, ArrowDown, ArrowUp, Wifi, CheckCircle2, Server, Globe } from 'lucide-react';
import { useLanguage } from '../context/LanguageContext.js';

interface SpeedtestResult {
  pingMs: number;
  minPingMs: number;
  loadedPingMs: number;
  jitterMs: number;
  packetLossPct: number;
  downloadMbps: number;
  uploadMbps: number;
  serverLocation: string;
  clientIp: string;
  ispName: string;
  nearestOoklaPoP?: string;
}

interface OoklaServerRef {
  id: string;
  name: string;
  sponsor: string;
  country: string;
  host: string;
  distanceKm?: number;
}

function getSpeedtestApiOrigin(): string {
  const envUrl =
    (import.meta as any).env?.VITE_API_BASE_URL ||
    (import.meta as any).env?.VITE_API_URL;
  if (envUrl && typeof envUrl === 'string') {
    return envUrl.replace(/\/api\/v1\/?$/, '').replace(/\/$/, '');
  }
  return '';
}

/**
 * Maps Mbps smoothly onto a Speedtest-by-Ookla-style non-linear radial scale (-120deg to +120deg)
 * Stops: 0, 5, 10, 25, 50, 100, 250, 500, 1000 Mbps
 */
function mbpsToGaugeProgress(mbps: number): number {
  const stops = [0, 5, 10, 25, 50, 100, 250, 500, 1000];
  if (mbps <= 0) return 0;
  if (mbps >= stops[stops.length - 1]) return 1;
  for (let i = 0; i < stops.length - 1; i++) {
    if (mbps <= stops[i + 1]) {
      const segment = (mbps - stops[i]) / (stops[i + 1] - stops[i]);
      return (i + segment) / (stops.length - 1);
    }
  }
  return 1;
}

function generateRandomUploadBuffer(sizeBytes: number): Uint8Array {
  const buf = new Uint8Array(sizeBytes);
  // crypto.getRandomValues caps at 65536 bytes per call
  const maxStep = 65536;
  for (let offset = 0; offset < sizeBytes; offset += maxStep) {
    const len = Math.min(maxStep, sizeBytes - offset);
    if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
      crypto.getRandomValues(buf.subarray(offset, offset + len));
    } else {
      for (let i = 0; i < len; i++) {
        buf[offset + i] = (Math.random() * 256) | 0;
      }
    }
  }
  return buf;
}

export const SpeedtestWidget: React.FC<{ compact?: boolean }> = ({ compact = false }) => {
  const { lang, t } = useLanguage();
  const [isRunning, setIsRunning] = useState(false);
  const [stage, setStage] = useState<'idle' | 'ping' | 'download' | 'upload' | 'done'>('idle');
  const [liveSpeed, setLiveSpeed] = useState<number>(0);
  const [liveDownload, setLiveDownload] = useState<number>(0);
  const [liveUpload, setLiveUpload] = useState<number>(0);
  const [progress, setProgress] = useState<number>(0);
  const [samples, setSamples] = useState<number[]>([]);
  const [result, setResult] = useState<SpeedtestResult | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [serverName, setServerName] = useState<string>('ACS High-Speed Core NOC');
  const [clientIp, setClientIp] = useState<string>('Detecting...');
  const [ispName, setIspName] = useState<string>('Fiber Broadband');
  const [ooklaRefs, setOoklaRefs] = useState<OoklaServerRef[]>([]);
  const [selectedRefId, setSelectedRefId] = useState<string>('acs-core-noc');

  const abortControllerRef = useRef<AbortController | null>(null);
  const activeXhrsRef = useRef<XMLHttpRequest[]>([]);

  const apiOrigin = getSpeedtestApiOrigin();

  useEffect(() => {
    let cancelled = false;
    fetch(`${apiOrigin}/api/speedtest/config`, { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null))
      .then((cfg) => {
        if (cancelled || !cfg) return;
        if (cfg.server?.name) setServerName(`${cfg.server.name} (${cfg.server.host || window.location.hostname})`);
        if (cfg.client?.ip) setClientIp(cfg.client.ip);
        if (cfg.client?.isp) setIspName(cfg.client.isp);
        if (Array.isArray(cfg.ooklaReferenceServers)) {
          setOoklaRefs(cfg.ooklaReferenceServers);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setServerName(`ACS Core (${window.location.hostname || 'Gateway'})`);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [apiOrigin]);

  const measureSinglePing = async (signal?: AbortSignal): Promise<number | null> => {
    const start = performance.now();
    try {
      const r = await fetch(`${apiOrigin}/api/speedtest/ping?t=${Date.now()}&r=${Math.random()}`, {
        cache: 'no-store',
        signal,
      });
      if (!r.ok) return null;
      await r.json().catch(() => null);
      return Math.max(1, performance.now() - start);
    } catch {
      return null;
    }
  };

  const runTest = async () => {
    setIsRunning(true);
    setResult(null);
    setErrorMsg(null);
    setProgress(2);
    setLiveSpeed(0);
    setLiveDownload(0);
    setLiveUpload(0);
    setSamples([]);
    activeXhrsRef.current = [];
    abortControllerRef.current = new AbortController();
    const signal = abortControllerRef.current.signal;

    try {
      // 0. Refresh Config & Server Metadata
      const configRes = await fetch(`${apiOrigin}/api/speedtest/config`, { cache: 'no-store', signal }).catch(() => null);
      let resolvedServer = `${serverName}`;
      let resolvedClientIp = clientIp;
      let resolvedIsp = ispName;
      let ooklaList: OoklaServerRef[] = ooklaRefs;
      if (configRes && configRes.ok) {
        const cfg = await configRes.json();
        resolvedServer = `${cfg.server?.name || 'ACS Core NOC'} (${cfg.server?.host || window.location.hostname})`;
        resolvedClientIp = cfg.client?.ip || resolvedClientIp;
        resolvedIsp = cfg.client?.isp || resolvedIsp;
        if (Array.isArray(cfg.ooklaReferenceServers)) {
          ooklaList = cfg.ooklaReferenceServers;
          setOoklaRefs(ooklaList);
        }
        setServerName(resolvedServer);
        setClientIp(resolvedClientIp);
        setIspName(resolvedIsp);
      }

      const chosenRef = ooklaList.find((s) => s.id === selectedRefId);

      // 1. Ping, Jitter & Packet Loss (1 warmup + 8 precision probes)
      setStage('ping');
      await measureSinglePing(signal); // discard TLS/keepalive warmup
      const pingTimes: number[] = [];
      let failedPings = 0;
      const totalProbes = 8;

      for (let i = 0; i < totalProbes; i++) {
        if (signal.aborted) return;
        const rtt = await measureSinglePing(signal);
        if (rtt !== null) {
          pingTimes.push(rtt);
        } else {
          failedPings++;
        }
        setProgress(5 + Math.round(((i + 1) / totalProbes) * 12));
        await new Promise((r) => setTimeout(r, 45));
      }

      if (pingTimes.length === 0) {
        throw new Error('Unable to reach Speedtest endpoint. Please check internet/network connection.');
      }

      const avgPing = Math.round(pingTimes.reduce((a, b) => a + b, 0) / pingTimes.length);
      const minPing = Math.round(Math.min(...pingTimes));
      let jitterSum = 0;
      for (let i = 1; i < pingTimes.length; i++) {
        jitterSum += Math.abs(pingTimes[i] - pingTimes[i - 1]);
      }
      const jitter = Math.round(jitterSum / Math.max(pingTimes.length - 1, 1)) || 1;
      const packetLossPct = Number(((failedPings / totalProbes) * 100).toFixed(1));

      // 2. Ookla-Style Multi-Stream Parallel Download (4 parallel HTTP streams over 6s window)
      setStage('download');
      const dlDurationMs = 6000;
      const dlStreams = 4;
      const perStreamBytes = 32 * 1024 * 1024;
      const dlCtrl = new AbortController();
      const onParentAbortDl = () => dlCtrl.abort();
      signal.addEventListener('abort', onParentAbortDl, { once: true });

      const dlStart = performance.now();
      let totalDlBytes = 0;
      const dlWindowSamples: number[] = [];
      const dlTickHistory: Array<{ t: number; bytes: number }> = [];
      const loadedPingProbes: number[] = [];

      const dlTicker = setInterval(() => {
        const now = performance.now();
        const elapsed = now - dlStart;
        dlTickHistory.push({ t: now, bytes: totalDlBytes });
        // Sliding 1s window for smooth speedometer needle
        const recentStartIdx = dlTickHistory.findIndex((p) => now - p.t <= 1000);
        const refPoint = recentStartIdx >= 0 && recentStartIdx < dlTickHistory.length - 1 ? dlTickHistory[recentStartIdx] : null;
        let instMbps = 0;
        if (refPoint && now - refPoint.t >= 120) {
          instMbps = ((totalDlBytes - refPoint.bytes) * 8) / (((now - refPoint.t) / 1000) * 1_000_000);
        } else if (elapsed > 100) {
          instMbps = (totalDlBytes * 8) / ((elapsed / 1000) * 1_000_000);
        }
        const rounded = Number(Math.max(0, instMbps).toFixed(1));
        setLiveSpeed(rounded);
        setLiveDownload(rounded);
        // Discard first 1000ms TCP slow-start warm-up from final average
        if (elapsed >= 1000 && rounded > 0) {
          dlWindowSamples.push(rounded);
          setSamples((prev) => [...prev.slice(-29), rounded]);
        }
        setProgress(Math.min(18 + Math.round((elapsed / dlDurationMs) * 40), 58));
      }, 150);

      // Measure one loaded ping mid-download
      const loadedPingTimer = setTimeout(() => {
        if (!dlCtrl.signal.aborted) {
          measureSinglePing(dlCtrl.signal).then((p) => {
            if (p !== null) loadedPingProbes.push(p);
          });
        }
      }, 2500);

      const dlTimer = setTimeout(() => dlCtrl.abort(), dlDurationMs);

      const dlWorker = async (workerIdx: number) => {
        while (!dlCtrl.signal.aborted && performance.now() - dlStart < dlDurationMs) {
          try {
            const resp = await fetch(
              `${apiOrigin}/api/speedtest/download?bytes=${perStreamBytes}&stream=${workerIdx}&r=${Math.random()}`,
              { cache: 'no-store', signal: dlCtrl.signal }
            );
            if (!resp.ok) break;
            if (resp.body && typeof resp.body.getReader === 'function') {
              const reader = resp.body.getReader();
              while (!dlCtrl.signal.aborted) {
                const { done, value } = await reader.read();
                if (done) break;
                if (value) totalDlBytes += value.length;
              }
            } else {
              const buf = await resp.arrayBuffer();
              totalDlBytes += buf.byteLength;
            }
          } catch (e: any) {
            if (e?.name === 'AbortError' || dlCtrl.signal.aborted) break;
          }
        }
      };

      await Promise.all(Array.from({ length: dlStreams }, (_, idx) => dlWorker(idx)));
      clearInterval(dlTicker);
      clearTimeout(dlTimer);
      clearTimeout(loadedPingTimer);
      signal.removeEventListener('abort', onParentAbortDl);

      if (signal.aborted) return;
      if (totalDlBytes === 0) {
        throw new Error('Download stream returned 0 bytes. Check backend /api/speedtest/download.');
      }

      const finalDlSec = Math.max((performance.now() - dlStart) / 1000, 0.25);
      const rawAvgDlMbps = (totalDlBytes * 8) / (finalDlSec * 1_000_000);
      // Ookla uses steady-state upper-trimmed mean when multiple samples exist
      let downloadMbps = Number(rawAvgDlMbps.toFixed(1));
      if (dlWindowSamples.length >= 4) {
        const sorted = [...dlWindowSamples].sort((a, b) => a - b);
        const trimLow = Math.floor(sorted.length * 0.2);
        const steady = sorted.slice(trimLow);
        const steadyAvg = steady.reduce((a, b) => a + b, 0) / steady.length;
        downloadMbps = Number(steadyAvg.toFixed(1));
      }
      setLiveDownload(downloadMbps);
      setLiveSpeed(downloadMbps);

      // 3. Ookla-Style Multi-Stream Parallel Upload (3 parallel XHR streams with upload.onprogress over 5.5s)
      setStage('upload');
      setProgress(60);
      setSamples([]);
      const ulDurationMs = 5500;
      const ulStreams = 3;
      const ulChunkBytes = 512 * 1024; // Safe under Nginx proxy buffers
      const ulPayload = generateRandomUploadBuffer(ulChunkBytes);
      const ulBlob = new Blob([ulPayload.buffer as ArrayBuffer], { type: 'application/octet-stream' });

      const ulStart = performance.now();
      const inFlightBytes = new Array(ulStreams).fill(0);
      let completedBytes = 0;
      let ulStopped = false;
      const ulWindowSamples: number[] = [];
      const ulTickHistory: Array<{ t: number; bytes: number }> = [];

      const onParentAbortUl = () => {
        ulStopped = true;
        activeXhrsRef.current.forEach((x) => {
          try { x.abort(); } catch {}
        });
      };
      signal.addEventListener('abort', onParentAbortUl, { once: true });

      const getCurrentUlBytes = () => completedBytes + inFlightBytes.reduce((a, b) => a + b, 0);

      const ulTicker = setInterval(() => {
        const now = performance.now();
        const elapsed = now - ulStart;
        const curTotal = getCurrentUlBytes();
        ulTickHistory.push({ t: now, bytes: curTotal });
        const recentStartIdx = ulTickHistory.findIndex((p) => now - p.t <= 1000);
        const refPoint = recentStartIdx >= 0 && recentStartIdx < ulTickHistory.length - 1 ? ulTickHistory[recentStartIdx] : null;
        let instMbps = 0;
        if (refPoint && now - refPoint.t >= 120) {
          instMbps = ((curTotal - refPoint.bytes) * 8) / (((now - refPoint.t) / 1000) * 1_000_000);
        } else if (elapsed > 150) {
          instMbps = (curTotal * 8) / ((elapsed / 1000) * 1_000_000);
        }
        const rounded = Number(Math.max(0, instMbps).toFixed(1));
        setLiveSpeed(rounded);
        setLiveUpload(rounded);
        if (elapsed >= 900 && rounded > 0) {
          ulWindowSamples.push(rounded);
          setSamples((prev) => [...prev.slice(-29), rounded]);
        }
        setProgress(Math.min(60 + Math.round((elapsed / ulDurationMs) * 38), 98));
      }, 150);

      const ulTimer = setTimeout(() => {
        ulStopped = true;
        activeXhrsRef.current.forEach((x) => {
          try { x.abort(); } catch {}
        });
      }, ulDurationMs);

      const uploadChunkOnce = (streamIdx: number) =>
        new Promise<void>((resolve) => {
          if (ulStopped || signal.aborted) return resolve();
          const xhr = new XMLHttpRequest();
          activeXhrsRef.current.push(xhr);
          xhr.open('POST', `${apiOrigin}/api/speedtest/upload?s=${streamIdx}&r=${Math.random()}`, true);
          xhr.setRequestHeader('Content-Type', 'application/octet-stream');

          xhr.upload.onprogress = (ev) => {
            if (!ulStopped && ev.lengthComputable) {
              inFlightBytes[streamIdx] = ev.loaded;
            }
          };
          xhr.onload = () => {
            inFlightBytes[streamIdx] = 0;
            if (xhr.status >= 200 && xhr.status < 300) {
              completedBytes += ulChunkBytes;
            }
            resolve();
          };
          xhr.onerror = () => {
            inFlightBytes[streamIdx] = 0;
            resolve();
          };
          xhr.onabort = () => {
            resolve();
          };
          xhr.send(ulBlob);
        });

      const ulWorker = async (streamIdx: number) => {
        while (!ulStopped && !signal.aborted && performance.now() - ulStart < ulDurationMs) {
          await uploadChunkOnce(streamIdx);
        }
      };

      await Promise.all(Array.from({ length: ulStreams }, (_, idx) => ulWorker(idx)));
      clearInterval(ulTicker);
      clearTimeout(ulTimer);
      signal.removeEventListener('abort', onParentAbortUl);

      if (signal.aborted) return;

      const finalUlBytes = Math.max(completedBytes, getCurrentUlBytes());
      if (finalUlBytes === 0) {
        throw new Error('Upload stream failed. Ensure proxy allows /api/speedtest/upload.');
      }

      const finalUlSec = Math.max((performance.now() - ulStart) / 1000, 0.25);
      const rawAvgUlMbps = (finalUlBytes * 8) / (finalUlSec * 1_000_000);
      let uploadMbps = Number(rawAvgUlMbps.toFixed(1));
      if (ulWindowSamples.length >= 4) {
        const sorted = [...ulWindowSamples].sort((a, b) => a - b);
        const trimLow = Math.floor(sorted.length * 0.2);
        const steady = sorted.slice(trimLow);
        uploadMbps = Number((steady.reduce((a, b) => a + b, 0) / steady.length).toFixed(1));
      }

      const loadedPingMs = loadedPingProbes.length > 0
        ? Math.round(loadedPingProbes.reduce((a, b) => a + b, 0) / loadedPingProbes.length)
        : avgPing;

      setLiveUpload(uploadMbps);
      setLiveSpeed(downloadMbps);
      setProgress(100);
      setStage('done');

      setResult({
        pingMs: avgPing,
        minPingMs: minPing,
        loadedPingMs,
        jitterMs: jitter,
        packetLossPct,
        downloadMbps,
        uploadMbps,
        serverLocation: resolvedServer,
        clientIp: resolvedClientIp,
        ispName: resolvedIsp,
        nearestOoklaPoP: chosenRef ? `${chosenRef.sponsor} (${chosenRef.name})` : (ooklaList[0] ? `${ooklaList[0].sponsor} (${ooklaList[0].name})` : undefined),
      });
    } catch (err: any) {
      if (err.name !== 'AbortError') {
        console.error('[Speedtest Error]:', err);
        setErrorMsg(err.message || 'Speedtest server error. Please retry.');
      }
      setStage('idle');
    } finally {
      setIsRunning(false);
    }
  };

  const cancelTest = () => {
    abortControllerRef.current?.abort();
    activeXhrsRef.current.forEach((x) => {
      try { x.abort(); } catch {}
    });
    activeXhrsRef.current = [];
    setIsRunning(false);
    setStage('idle');
    setProgress(0);
    setLiveSpeed(0);
  };

  const displayedMbps = liveSpeed > 0 ? liveSpeed : (result ? result.downloadMbps : 0);
  const gaugePct = mbpsToGaugeProgress(displayedMbps);
  const needleAngle = -120 + gaugePct * 240;

  // SVG arc math (240deg sweep from -210deg to +30deg)
  const radius = 92;
  const circumference = 2 * Math.PI * radius;
  const arcLength = circumference * (240 / 360);
  const activeStrokeLen = arcLength * gaugePct;

  const gaugeStrokeColor = stage === 'upload' ? '#8B5CF6' : '#1677FF';

  return (
    <div className={`bg-white rounded-3xl ${compact ? 'border-0 p-0 shadow-none' : 'border border-slate-200/80 shadow-xl overflow-hidden p-6 sm:p-8'}`}>
      {/* Header Info */}
      {!compact && (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-5 border-b border-slate-100 gap-3">
          <div>
            <div className="flex items-center space-x-2">
              <div className="w-8 h-8 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center font-bold">
                <Activity className="w-4 h-4" />
              </div>
              <h3 className="font-black text-slate-900 text-lg sm:text-xl">
                {t('speedtestHeading')}
              </h3>
            </div>
            <p className="text-xs text-slate-500 mt-1">
              {t('speedtestSubheading')} • Multi-Stream Ookla Engine (0–1000 Mbps)
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {ooklaRefs.length > 0 && (
              <div className="flex items-center space-x-1.5 bg-slate-50 border border-slate-200 px-2.5 py-1.5 rounded-xl text-[11px] text-slate-700">
                <Globe className="w-3.5 h-3.5 text-indigo-600 shrink-0" />
                <select
                  value={selectedRefId}
                  onChange={(e) => setSelectedRefId(e.target.value)}
                  disabled={isRunning}
                  className="bg-transparent font-medium focus:outline-none max-w-[180px]"
                  title="Select Speedtest Server / Reference PoP"
                >
                  <option value="acs-core-noc">ACS Core Fiber NOC (Direct)</option>
                  {ooklaRefs.map((s) => (
                    <option key={s.id} value={s.id}>
                      Ookla PoP: {s.sponsor} ({s.name})
                    </option>
                  ))}
                </select>
              </div>
            )}
            <div className="flex items-center space-x-2 bg-slate-50 border border-slate-200 px-3 py-1.5 rounded-xl text-xs font-mono text-slate-600">
              <Server className="w-3.5 h-3.5 text-blue-600 shrink-0" />
              <span className="truncate max-w-[200px]">{serverName}</span>
            </div>
          </div>
        </div>
      )}

      {/* Main Speedometer / SVG Gauge Section */}
      <div className="py-6 flex flex-col items-center justify-center relative">
        <div className="relative w-64 h-48 flex items-center justify-center">
          <svg viewBox="0 0 220 190" className="w-full h-full overflow-visible">
            {/* Background track (240 deg) */}
            <circle
              cx="110"
              cy="112"
              r={radius}
              fill="none"
              stroke="#E2E8F0"
              strokeWidth="14"
              strokeLinecap="round"
              strokeDasharray={`${arcLength} ${circumference}`}
              transform="rotate(150 110 112)"
            />
            {/* Active throughput arc */}
            <circle
              cx="110"
              cy="112"
              r={radius}
              fill="none"
              stroke={gaugeStrokeColor}
              strokeWidth="14"
              strokeLinecap="round"
              strokeDasharray={`${Math.max(4, activeStrokeLen)} ${circumference}`}
              transform="rotate(150 110 112)"
              style={{ transition: 'stroke-dasharray 180ms ease-out, stroke 200ms ease' }}
            />
            {/* Scale Labels */}
            {[
              { label: '0', angle: -120 },
              { label: '10', angle: -60 },
              { label: '50', angle: 0 },
              { label: '250', angle: 60 },
              { label: '1G', angle: 120 },
            ].map((tick) => {
              const rad = ((tick.angle - 90) * Math.PI) / 180;
              const tx = 110 + (radius - 23) * Math.cos(rad);
              const ty = 112 + (radius - 23) * Math.sin(rad);
              return (
                <text
                  key={tick.label}
                  x={tx}
                  y={ty}
                  textAnchor="middle"
                  dominantBaseline="middle"
                  className="fill-slate-400 text-[9px] font-mono font-bold"
                >
                  {tick.label}
                </text>
              );
            })}

            {/* Needle */}
            <g transform={`rotate(${needleAngle} 110 112)`} style={{ transition: 'transform 160ms ease-out' }}>
              <line x1="110" y1="112" x2="110" y2="38" stroke="#0F172A" strokeWidth="3.5" strokeLinecap="round" />
              <circle cx="110" cy="112" r="7" fill="#0F172A" stroke="#FFFFFF" strokeWidth="2.5" />
            </g>
          </svg>
        </div>

        {/* Live Speed Digital Display */}
        <div className="-mt-6 text-center">
          <div className="flex items-baseline justify-center space-x-1.5">
            <span className="font-mono font-black text-4xl sm:text-5xl text-slate-900 tracking-tight">
              {displayedMbps.toFixed(1)}
            </span>
            <span className="text-sm font-bold text-slate-500 uppercase tracking-wider">Mbps</span>
          </div>

          <div className="mt-2">
            <span className={`inline-flex items-center px-3 py-1 rounded-full text-xs font-bold transition-all ${
              stage === 'idle'
                ? 'bg-slate-100 text-slate-600'
                : stage === 'ping'
                ? 'bg-amber-100 text-amber-800 animate-pulse'
                : stage === 'download'
                ? 'bg-blue-100 text-blue-800 animate-pulse'
                : stage === 'upload'
                ? 'bg-purple-100 text-purple-800 animate-pulse'
                : 'bg-emerald-100 text-emerald-800'
            }`}>
              {stage === 'idle' && (lang === 'te' ? 'సిద్ధంగా ఉంది' : 'Ready to Test')}
              {stage === 'ping' && t('testingPing')}
              {stage === 'download' && `${t('testingDownload')} (4 Streams)`}
              {stage === 'upload' && `${t('testingUpload')} (3 Streams)`}
              {stage === 'done' && t('testCompleted')}
            </span>
          </div>
        </div>

        {/* Live Sparkline Bars */}
        {samples.length > 1 && (
          <div className="mt-3 flex items-end justify-center gap-0.5 h-8 w-56 px-2">
            {samples.map((s, idx) => {
              const maxS = Math.max(...samples, 10);
              const hPct = Math.max(15, Math.round((s / maxS) * 100));
              return (
                <div
                  key={idx}
                  className={`flex-1 rounded-t ${stage === 'upload' ? 'bg-purple-500/75' : 'bg-blue-500/75'}`}
                  style={{ height: `${hPct}%` }}
                />
              );
            })}
          </div>
        )}

        {/* Action Controls */}
        <div className="mt-5 flex items-center space-x-3">
          {!isRunning ? (
            <button
              type="button"
              onClick={runTest}
              className="px-7 py-3 rounded-2xl bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-700 hover:to-indigo-700 text-white font-black text-sm shadow-lg shadow-blue-500/25 transition-all flex items-center space-x-2 active:scale-95 cursor-pointer"
            >
              <Play className="w-4 h-4 fill-white" />
              <span>{stage === 'done' ? (lang === 'te' ? 'మళ్ళీ టెస్ట్ చేయి' : 'Run Again') : t('startSpeedtest')}</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={cancelTest}
              className="px-6 py-3 rounded-2xl bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 font-bold text-sm transition-all flex items-center space-x-2 active:scale-95 cursor-pointer"
            >
              <RotateCcw className="w-4 h-4" />
              <span>{lang === 'te' ? 'ఆపు' : 'Cancel'}</span>
            </button>
          )}
        </div>

        {/* Progress Bar */}
        {isRunning && (
          <div className="w-full max-w-md mt-4">
            <div className="w-full bg-slate-100 h-2 rounded-full overflow-hidden">
              <div
                className={`h-full transition-all duration-150 rounded-full ${stage === 'upload' ? 'bg-purple-600' : 'bg-gradient-to-r from-blue-600 to-indigo-600'}`}
                style={{ width: `${progress}%` }}
              />
            </div>
          </div>
        )}
      </div>

      {/* Error Notice */}
      {errorMsg && (
        <div className="mb-4 p-3 bg-rose-50 border border-rose-200 rounded-2xl text-xs text-rose-800 flex items-center justify-between">
          <div className="flex items-center space-x-2">
            <span className="w-2 h-2 rounded-full bg-rose-500 shrink-0" />
            <span>{errorMsg}</span>
          </div>
          <button
            type="button"
            onClick={() => setErrorMsg(null)}
            className="text-rose-500 hover:text-rose-700 font-bold ml-2"
          >
            ✕
          </button>
        </div>
      )}

      {/* Metric Breakdown Grid */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-6 border-t border-slate-100">
        <div className="p-3.5 bg-slate-50/80 rounded-2xl border border-slate-100">
          <div className="flex items-center space-x-1.5 text-slate-500 mb-1">
            <Activity className="w-3.5 h-3.5 text-amber-500" />
            <span className="text-[11px] font-bold">{t('pingLabel')}</span>
          </div>
          <div className="flex items-baseline space-x-1">
            <span className="font-mono font-black text-xl text-slate-900">
              {result ? result.pingMs : '--'}
            </span>
            <span className="text-[10px] font-bold text-slate-400">ms</span>
          </div>
          {result && (
            <p className="text-[10px] text-slate-400 font-mono mt-0.5">
              Min {result.minPingMs}ms • Loaded {result.loadedPingMs}ms
            </p>
          )}
        </div>

        <div className="p-3.5 bg-slate-50/80 rounded-2xl border border-slate-100">
          <div className="flex items-center space-x-1.5 text-slate-500 mb-1">
            <Wifi className="w-3.5 h-3.5 text-indigo-500" />
            <span className="text-[11px] font-bold">{t('jitterLabel')}</span>
          </div>
          <div className="flex items-baseline space-x-1">
            <span className="font-mono font-black text-xl text-slate-900">
              {result ? result.jitterMs : '--'}
            </span>
            <span className="text-[10px] font-bold text-slate-400">ms</span>
          </div>
          {result && (
            <p className="text-[10px] text-slate-400 font-mono mt-0.5">
              Loss: {result.packetLossPct}%
            </p>
          )}
        </div>

        <div className="p-3.5 bg-blue-50/50 rounded-2xl border border-blue-100">
          <div className="flex items-center space-x-1.5 text-blue-700 mb-1">
            <ArrowDown className="w-3.5 h-3.5 text-blue-600" />
            <span className="text-[11px] font-bold">{t('downloadLabel')}</span>
          </div>
          <div className="flex items-baseline space-x-1">
            <span className="font-mono font-black text-xl text-blue-900">
              {result ? result.downloadMbps : (liveDownload > 0 ? liveDownload : '--')}
            </span>
            <span className="text-[10px] font-bold text-blue-600">Mbps</span>
          </div>
        </div>

        <div className="p-3.5 bg-purple-50/50 rounded-2xl border border-purple-100">
          <div className="flex items-center space-x-1.5 text-purple-700 mb-1">
            <ArrowUp className="w-3.5 h-3.5 text-purple-600" />
            <span className="text-[11px] font-bold">{t('uploadLabel')}</span>
          </div>
          <div className="flex items-baseline space-x-1">
            <span className="font-mono font-black text-xl text-purple-900">
              {result ? result.uploadMbps : (liveUpload > 0 ? liveUpload : '--')}
            </span>
            <span className="text-[10px] font-bold text-purple-600">Mbps</span>
          </div>
        </div>
      </div>

      {/* Summary Footer on Done */}
      {result && (
        <div className="mt-4 p-3 bg-emerald-50 border border-emerald-200 rounded-2xl text-xs text-emerald-900 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div className="flex items-center space-x-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            <span>
              {lang === 'te'
                ? `టెస్ట్ విజయవంతమైంది — పింగ్: ${result.pingMs}ms, డౌన్‌లోడ్: ${result.downloadMbps} Mbps, అప్‌లోడ్: ${result.uploadMbps} Mbps`
                : `Test completed — Ping: ${result.pingMs}ms, Download: ${result.downloadMbps} Mbps, Upload: ${result.uploadMbps} Mbps`}
            </span>
          </div>
          <span className="font-mono text-[10px] text-emerald-700 font-bold shrink-0">
            IP: {result.clientIp}{result.nearestOoklaPoP ? ` • Ref: ${result.nearestOoklaPoP}` : ''}
          </span>
        </div>
      )}
    </div>
  );
};
