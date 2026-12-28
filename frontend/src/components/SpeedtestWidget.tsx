import React, { useState, useRef, useEffect } from 'react';
import { Play, RotateCcw, Activity, ArrowDown, ArrowUp, Wifi, CheckCircle2, Server } from 'lucide-react';
import { useLanguage } from '../context/LanguageContext.js';
import { runSpeedTest, SpeedTestStopped, type SpeedResult, type SpeedServer } from '../utils/speedtest.js';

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
 * Maps Mbps onto a radial scale that gives low speeds more room (-120deg to +120deg)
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

export const SpeedtestWidget: React.FC<{ compact?: boolean }> = ({ compact = false }) => {
  const { lang, t } = useLanguage();
  const [isRunning, setIsRunning] = useState(false);
  const [stage, setStage] = useState<'idle' | 'ping' | 'download' | 'upload' | 'done'>('idle');
  const [liveSpeed, setLiveSpeed] = useState<number>(0);
  const [liveDownload, setLiveDownload] = useState<number>(0);
  const [liveUpload, setLiveUpload] = useState<number>(0);
  const [progress, setProgress] = useState<number>(0);
  const [samples, setSamples] = useState<number[]>([]);
  const [result, setResult] = useState<SpeedResult | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [serverHost, setServerHost] = useState('');
  const [extra, setExtra] = useState<SpeedServer[]>([]);
  const [clientIp, setClientIp] = useState('');
  const abortRef = useRef<AbortController | null>(null);
  const apiOrigin = getSpeedtestApiOrigin();

  useEffect(() => {
    const ctrl = new AbortController();
    fetch(`${apiOrigin}/api/speedtest/config`, { cache: 'no-store', signal: ctrl.signal })
      .then((r) => (r.ok ? r.json() : null))
      .then((cfg) => {
        setServerHost(cfg?.server?.host || '');
        setExtra(cfg?.servers || []);
        setClientIp(cfg?.client?.ip || '');
      })
      .catch(() => {});
    return () => {
      ctrl.abort();
      abortRef.current?.abort();
    };
  }, [apiOrigin]);

  const runTest = async () => {
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    setIsRunning(true);
    setResult(null);
    setErrorMsg(null);
    setProgress(0);
    setLiveSpeed(0);
    setLiveDownload(0);
    setLiveUpload(0);
    setSamples([]);
    let lastStage = '';
    try {
      const done = await runSpeedTest([{ name: serverHost, url: apiOrigin }, ...extra], ctrl.signal, (p) => {
        if (p.stage !== lastStage) {
          lastStage = p.stage;
          setStage(p.stage);
          setSamples([]);
        }
        const [from, share] = p.stage === 'ping' ? [0, 10] : p.stage === 'download' ? [10, 45] : [55, 45];
        setProgress(Math.round(from + p.progress * share));
        if (p.mbps === undefined) return;
        const mbps = Math.round(p.mbps * 10) / 10;
        setLiveSpeed(mbps);
        (p.stage === 'download' ? setLiveDownload : setLiveUpload)(mbps);
        setSamples((prev) => [...prev.slice(-29), mbps]);
      });
      setLiveSpeed(done.downloadMbps);
      setResult(done);
      setStage('done');
    } catch (err: any) {
      if (abortRef.current !== ctrl) return;
      setStage('idle');
      setLiveSpeed(0);
      if (!(err instanceof SpeedTestStopped)) {
        const te = lang === 'te';
        setErrorMsg(
          err?.message === 'busy'
            ? te ? 'ఇప్పుడు చాలా మంది టెస్ట్ చేస్తున్నారు. కాసేపటి తర్వాత మళ్లీ ప్రయత్నించండి.' : 'Many people are testing right now. Please try again in a moment.'
            : te ? 'సర్వర్‌కు కనెక్ట్ కాలేదు. ఇంటర్నెట్ చూసి మళ్లీ ప్రయత్నించండి.' : 'Could not reach the server. Check the internet connection and try again.'
        );
      }
    } finally {
      if (abortRef.current === ctrl) setIsRunning(false);
    }
  };

  const cancelTest = () => {
    abortRef.current?.abort();
    setProgress(0);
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
    <div className={`bg-white rounded-xl ${compact ? 'border-0 p-0 shadow-none' : 'border border-slate-200/80 shadow-card overflow-hidden p-6 sm:p-8'}`}>
      {/* Header Info */}
      {!compact && (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-5 border-b border-slate-100 gap-3">
          <div>
            <div className="flex items-center space-x-2">
              <div className="w-8 h-8 rounded-xl bg-brand-50 text-brand-600 flex items-center justify-center font-semibold">
                <Activity className="w-4 h-4" />
              </div>
              <h3 className="font-semibold text-slate-900 text-lg sm:text-xl">
                {t('speedtestHeading')}
              </h3>
            </div>
            <p className="text-xs text-slate-500 mt-1">
              {t('speedtestSubheading')}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center space-x-2 bg-slate-50 border border-slate-200 px-3 py-1.5 rounded-xl text-xs font-mono text-slate-600">
              <Server className="w-3.5 h-3.5 text-brand-600 shrink-0" />
              <span className="truncate max-w-[200px]">{result?.serverName || serverHost || '—'}</span>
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
              stroke="#DDE3EC"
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
                  className="fill-slate-400 text-2xs font-mono font-semibold"
                >
                  {tick.label}
                </text>
              );
            })}

            {/* Needle */}
            <g transform={`rotate(${needleAngle} 110 112)`} style={{ transition: 'transform 160ms ease-out' }}>
              <line x1="110" y1="112" x2="110" y2="38" stroke="#111B2E" strokeWidth="3.5" strokeLinecap="round" />
              <circle cx="110" cy="112" r="7" fill="#111B2E" stroke="#FFFFFF" strokeWidth="2.5" />
            </g>
          </svg>
        </div>

        {/* Live Speed Digital Display */}
        <div className="-mt-6 text-center">
          <div className="flex items-baseline justify-center space-x-1.5">
            <span className="tabular-nums font-semibold text-4xl sm:text-5xl text-slate-900 ">
              {displayedMbps.toFixed(1)}
            </span>
            <span className="text-sm font-semibold text-slate-500">Mbps</span>
          </div>

          <div className="mt-2">
            <span className={`inline-flex items-center px-3 py-1 rounded-full text-xs font-semibold transition-all ${
              stage === 'idle'
                ? 'bg-slate-100 text-slate-600'
                : stage === 'ping'
                ? 'bg-amber-100 text-amber-800 animate-pulse'
                : stage === 'download'
                ? 'bg-brand-100 text-brand-800 animate-pulse'
                : stage === 'upload'
                ? 'bg-violet-100 text-violet-800 animate-pulse'
                : 'bg-emerald-100 text-emerald-800'
            }`}>
              {stage === 'idle' && (lang === 'te' ? 'సిద్ధంగా ఉంది' : 'Ready to Test')}
              {stage === 'ping' && t('testingPing')}
              {stage === 'download' && t('testingDownload')}
              {stage === 'upload' && t('testingUpload')}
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
                  className={`flex-1 rounded-t ${stage === 'upload' ? 'bg-violet-500/75' : 'bg-brand-500/75'}`}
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
              className="px-7 py-3 rounded-xl text-white font-semibold text-sm shadow-card transition-all flex items-center space-x-2 cursor-pointer bg-brand-600"
            >
              <Play className="w-4 h-4 fill-white" />
              <span>{stage === 'done' ? (lang === 'te' ? 'మళ్ళీ టెస్ట్ చేయి' : 'Run Again') : t('startSpeedtest')}</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={cancelTest}
              className="px-6 py-3 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 font-semibold text-sm transition-all flex items-center space-x-2 cursor-pointer"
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
                className={`h-full transition-all duration-150 rounded-full ${stage === 'upload' ? 'bg-violet-600' : 'bg-brand-600'}`}
                style={{ width: `${progress}%` }}
              />
            </div>
          </div>
        )}
      </div>

      {/* Error Notice */}
      {errorMsg && (
        <div className="mb-4 p-3 bg-rose-50 border border-rose-200 rounded-xl text-xs text-rose-800 flex items-center justify-between">
          <div className="flex items-center space-x-2">
            <span className="w-2 h-2 rounded-full bg-rose-500 shrink-0" />
            <span>{errorMsg}</span>
          </div>
          <button
            type="button"
            onClick={() => setErrorMsg(null)}
            className="text-rose-500 hover:text-rose-700 font-semibold ml-2"
          >
            ✕
          </button>
        </div>
      )}

      {/* Metric Breakdown Grid */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-6 border-t border-slate-100">
        <div className="p-3.5 bg-slate-50/80 rounded-xl border border-slate-100">
          <div className="flex items-center space-x-1.5 text-slate-500 mb-1">
            <Activity className="w-3.5 h-3.5 text-amber-500" />
            <span className="text-xs font-semibold">{t('pingLabel')}</span>
          </div>
          <div className="flex items-baseline space-x-1">
            <span className="tabular-nums font-semibold text-xl text-slate-900">
              {result ? result.pingMs : '--'}
            </span>
            <span className="text-2xs font-semibold text-slate-400">ms</span>
          </div>
          {result && (
            <p className="text-2xs text-slate-400 font-mono mt-0.5">
              {lang === 'te' ? 'లైన్ బిజీగా ఉన్నప్పుడు' : 'While downloading'}: {result.busyPingMs ?? '—'} ms
            </p>
          )}
        </div>

        <div className="p-3.5 bg-slate-50/80 rounded-xl border border-slate-100">
          <div className="flex items-center space-x-1.5 text-slate-500 mb-1">
            <Wifi className="w-3.5 h-3.5 text-brand-500" />
            <span className="text-xs font-semibold">{t('jitterLabel')}</span>
          </div>
          <div className="flex items-baseline space-x-1">
            <span className="tabular-nums font-semibold text-xl text-slate-900">
              {result ? result.jitterMs : '--'}
            </span>
            <span className="text-2xs font-semibold text-slate-400">ms</span>
          </div>
        </div>

        <div className="p-3.5 bg-brand-50/50 rounded-xl border border-brand-100">
          <div className="flex items-center space-x-1.5 text-brand-700 mb-1">
            <ArrowDown className="w-3.5 h-3.5 text-brand-600" />
            <span className="text-xs font-semibold">{t('downloadLabel')}</span>
          </div>
          <div className="flex items-baseline space-x-1">
            <span className="tabular-nums font-semibold text-xl text-brand-900">
              {result ? result.downloadMbps : (liveDownload > 0 ? liveDownload : '--')}
            </span>
            <span className="text-2xs font-semibold text-brand-600">Mbps</span>
          </div>
        </div>

        <div className="p-3.5 bg-violet-50/50 rounded-xl border border-violet-100">
          <div className="flex items-center space-x-1.5 text-violet-700 mb-1">
            <ArrowUp className="w-3.5 h-3.5 text-violet-600" />
            <span className="text-xs font-semibold">{t('uploadLabel')}</span>
          </div>
          <div className="flex items-baseline space-x-1">
            <span className="tabular-nums font-semibold text-xl text-violet-900">
              {result ? (result.uploadIncomplete ? '--' : result.uploadMbps) : (liveUpload > 0 ? liveUpload : '--')}
            </span>
            <span className="text-2xs font-semibold text-violet-600">Mbps</span>
          </div>
        </div>
      </div>

      <p className="mt-4 text-xs text-slate-500">
        {lang === 'te'
          ? 'ఇది ఈ పరికరం నుంచి దగ్గరి మా టెస్ట్ సర్వర్ వరకు ఉన్న స్పీడ్. వైఫైలో దూరంగా ఉంటే తక్కువ వస్తుంది. సరైన రీడింగ్ కోసం రూటర్ దగ్గర లేదా కేబుల్‌తో, మిగతా డౌన్‌లోడ్‌లు ఆపి టెస్ట్ చేయండి. ఒక టెస్ట్‌కు 100 Mbps లైన్‌లో సుమారు 250 MB డేటా వాడుతుంది.'
          : 'This is the speed from this device to our nearest test server. Weak Wi-Fi lowers it. For a true reading, test near the router or with a cable and pause other downloads. One test uses about 250 MB on a 100 Mbps line.'}
      </p>

      {/* Summary Footer on Done */}
      {result && (
        <div className="mt-4 p-3 bg-emerald-50 border border-emerald-200 rounded-xl text-xs text-emerald-900 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div className="flex items-center space-x-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            <span>
              {lang === 'te'
                ? `టెస్ట్ విజయవంతమైంది — పింగ్: ${result.pingMs}ms, డౌన్‌లోడ్: ${result.downloadMbps} Mbps, అప్‌లోడ్: ${result.uploadMbps} Mbps`
                : `Test completed — Ping: ${result.pingMs}ms, Download: ${result.downloadMbps} Mbps, Upload: ${result.uploadMbps} Mbps`}
            </span>
          </div>
          <span className="font-mono text-2xs text-emerald-700 font-semibold shrink-0">
            {clientIp && `IP: ${clientIp}`}
          </span>
        </div>
      )}
    </div>
  );
};
