import React, { useEffect, useRef, useState } from 'react';
import { ArrowDown, ArrowUp, ExternalLink, Play, RotateCw, Square } from 'lucide-react';
import type SpeedTest from '@cloudflare/speedtest';
import { useLanguage } from '../context/LanguageContext.js';

type State = 'idle' | 'running' | 'done' | 'stopped' | 'failed';
type Numbers = { down?: number; up?: number; ping?: number; jitter?: number };

const mbps = (bps?: number) => {
  if (!bps) return '–';
  const value = bps / 1e6;
  return value >= 100 ? value.toFixed(0) : value.toFixed(1);
};
const ms = (value?: number) => (!value ? '–' : `${Math.round(value)} ms`);
/** 0, 10, 100 and 1000 Mbps sit evenly along the bar, so slow and fast lines are both readable. */
const share = (bps = 0) => Math.min(100, (Math.log10(1 + bps / 1e6) / 3) * 100);

/** Measures this phone or computer against Cloudflare's nearest server, with Cloudflare's own test code. */
export const SpeedtestWidget: React.FC<{ compact?: boolean }> = ({ compact = false }) => {
  const { lang } = useLanguage();
  const te = lang === 'te';
  const [state, setState] = useState<State>('idle');
  const [phase, setPhase] = useState<'ping' | 'down' | 'up'>('ping');
  const [numbers, setNumbers] = useState<Numbers>({});
  const [busy, setBusy] = useState(false);
  const engine = useRef<SpeedTest | null>(null);
  const run = useRef(0);

  const halt = () => {
    run.current += 1;
    engine.current?.pause();
    engine.current = null;
  };
  useEffect(() => halt, []);

  const start = async () => {
    halt();
    const mine = run.current;
    setNumbers({});
    setBusy(false);
    setPhase('ping');
    setState('running');
    try {
      const { default: Engine } = await import('@cloudflare/speedtest');
      if (mine !== run.current) return;
      const test = new Engine({ autoStart: false, abortRequestDuration: 20000, abortTestDuration: 60000 });
      engine.current = test;
      const read = () =>
        setNumbers({
          down: test.results.getDownloadBandwidth(),
          up: test.results.getUploadBandwidth(),
          ping: test.results.getUnloadedLatency() ?? undefined,
          jitter: test.results.getUnloadedJitter() ?? undefined,
        });
      test.onResultsChange = ({ type }) => {
        if (mine !== run.current) return;
        if (type === 'download') setPhase('down');
        if (type === 'upload') setPhase('up');
        read();
      };
      test.onError = (_message, status) => {
        if (mine === run.current && status === 429) setBusy(true);
      };
      test.onFinish = () => {
        if (mine !== run.current) return;
        read();
        // A failed direction comes back as 0 or nothing; showing it would look like a dead line.
        const whole = Boolean(test.results.getDownloadBandwidth() && test.results.getUploadBandwidth());
        setState(whole ? 'done' : 'failed');
      };
      test.play();
    } catch {
      if (mine === run.current) setState('failed');
    }
  };

  const running = state === 'running';
  const status = running
    ? { ping: te ? 'పింగ్ చూస్తున్నాం' : 'Checking ping', down: te ? 'డౌన్‌లోడ్ కొలుస్తున్నాం' : 'Measuring download', up: te ? 'అప్‌లోడ్ కొలుస్తున్నాం' : 'Measuring upload' }[phase]
    : state === 'done'
      ? te ? 'టెస్ట్ పూర్తయింది' : 'Test finished'
      : state === 'stopped'
        ? te ? 'టెస్ట్ ఆపేశారు; ఇవి పూర్తి అంకెలు కావు' : 'Stopped early; these are not full results'
        : '';

  const speed = (label: string, value: number | undefined, active: boolean, Icon: typeof ArrowDown, bar: string) => (
    <div className="min-w-0 rounded-xl border border-slate-200 bg-slate-50 p-4">
      <div className="flex items-center gap-1.5 text-sm text-slate-600">
        <Icon className="h-4 w-4" aria-hidden="true" />
        {label}
      </div>
      <div className="mt-1 flex items-baseline gap-1.5">
        <span className={`font-semibold tabular-nums text-slate-900 ${compact ? 'text-2xl' : 'text-4xl'}`}>{mbps(value)}</span>
        <span className="text-sm text-slate-500">Mbps</span>
      </div>
      <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-slate-200">
        <div className={`h-full rounded-full transition-[width] duration-500 ${bar} ${active ? 'animate-pulse' : ''}`} style={{ width: `${share(value)}%` }} />
      </div>
    </div>
  );

  return (
    <div className={compact ? '' : 'max-w-xl rounded-xl border border-slate-200 bg-white p-6 shadow-card'}>
      <p className="text-sm text-slate-600">
        {te
          ? 'రూటర్‌కి దగ్గరగా ఉండి, Wi-Fi కి కనెక్ట్ అయి, మొబైల్ డేటా ఆఫ్ చేసి టెస్ట్ చేయండి.'
          : 'Stand near the router, connect to its Wi-Fi and switch mobile data off before you test.'}
      </p>

      <div className="mt-4 grid grid-cols-2 gap-3">
        {speed(te ? 'డౌన్‌లోడ్' : 'Download', numbers.down, running && phase === 'down', ArrowDown, 'bg-brand-600')}
        {speed(te ? 'అప్‌లోడ్' : 'Upload', numbers.up, running && phase === 'up', ArrowUp, 'bg-violet-500')}
      </div>
      <dl className="mt-3 flex flex-wrap gap-x-6 gap-y-1 text-sm">
        <div className="flex gap-2"><dt className="text-slate-500">{te ? 'పింగ్' : 'Ping'}</dt><dd className="font-medium tabular-nums text-slate-900">{ms(numbers.ping)}</dd></div>
        <div className="flex gap-2"><dt className="text-slate-500">{te ? 'జిట్టర్' : 'Jitter'}</dt><dd className="font-medium tabular-nums text-slate-900">{ms(numbers.jitter)}</dd></div>
      </dl>

      <div className="mt-4 flex flex-wrap items-center gap-3">
        <button
          type="button"
          onClick={running ? () => { halt(); setState('stopped'); } : start}
          className={`inline-flex items-center gap-2 rounded-lg px-5 py-2.5 text-sm font-semibold ${running ? 'border border-slate-300 bg-white text-slate-700 hover:bg-slate-100' : 'bg-brand-600 text-white hover:bg-brand-700'}`}
        >
          {running ? <Square className="h-4 w-4" aria-hidden="true" /> : state === 'idle' ? <Play className="h-4 w-4" aria-hidden="true" /> : <RotateCw className="h-4 w-4" aria-hidden="true" />}
          {running ? (te ? 'ఆపండి' : 'Stop') : state === 'idle' ? (te ? 'టెస్ట్ మొదలుపెట్టండి' : 'Start test') : te ? 'మళ్ళీ టెస్ట్ చేయండి' : 'Test again'}
        </button>
        <span className="text-sm text-slate-600" role="status">{status}</span>
      </div>

      {state === 'failed' && (
        <p role="alert" className="mt-3 text-sm text-rose-700">
          {busy
            ? te ? 'Cloudflare ఇప్పుడు ఎక్కువ టెస్టులను ఆపుతోంది. కొన్ని నిమిషాల తర్వాత మళ్ళీ చేయండి.' : 'Cloudflare is limiting tests from this connection. Try again in a few minutes.'
            : te ? 'టెస్ట్ పూర్తి కాలేదు. ఇంటర్నెట్ చూసుకుని మళ్ళీ చేయండి.' : 'The test did not finish. Check the internet connection and try again.'}
        </p>
      )}

      <p className="mt-4 text-xs text-slate-500">
        {te
          ? 'దగ్గర్లోని Cloudflare సర్వర్‌తో కొలుస్తుంది; ఫలితాలు Cloudflare కి కూడా వెళ్తాయి. వేగమైన లైన్‌లో ఒక్క టెస్ట్‌కి వందల MB డేటా ఖర్చు కావచ్చు.'
          : 'Measured against the nearest Cloudflare server, which also receives the results. One test can use several hundred MB on a fast line.'}{' '}
        <a href="https://www.speedtest.net/" target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 font-medium text-brand-700 hover:underline">
          {te ? 'Ookla తో కూడా చూడండి' : 'Compare with Ookla'}
          <ExternalLink className="h-3 w-3" aria-hidden="true" />
        </a>
      </p>
    </div>
  );
};
