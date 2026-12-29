import React, { useEffect, useRef, useState } from 'react';
import { ArrowDown, ArrowUp, Check, ExternalLink, Play, RotateCw, Square } from 'lucide-react';
import type SpeedTest from '@cloudflare/speedtest';
import { useLanguage } from '../context/LanguageContext.js';
import { LONGEST_TEST, MEASUREMENTS, timeLeft } from '../utils/speedPlan.js';

type State = 'idle' | 'running' | 'done' | 'stopped' | 'failed';
type Clock = { share: number; left: number; spent: number };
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
  const [clock, setClock] = useState<Clock>({ share: 0, left: 0, spent: 0 });
  const timer = useRef<number>();
  const engine = useRef<SpeedTest | null>(null);
  const run = useRef(0);

  const halt = () => {
    run.current += 1;
    window.clearInterval(timer.current);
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
    setClock({ share: 0, left: 25, spent: 0 });
    setState('running');
    try {
      const { default: Engine } = await import('@cloudflare/speedtest');
      if (mine !== run.current) return;
      const test = new Engine({ autoStart: false, measurements: MEASUREMENTS, abortRequestDuration: 20000, abortTestDuration: LONGEST_TEST });
      engine.current = test;
      const began = performance.now();
      let end = began + 25_000;
      const tick = () => {
        const now = performance.now();
        const spent = now - began;
        const left = Math.max(1000, end - now);
        // The guess gets better as the test runs, so the bar may pause but never moves back.
        setClock((was) => ({ share: Math.max(was.share, Math.min(0.98, spent / (spent + left))), left: Math.ceil(left / 1000), spent: spent / 1000 }));
      };
      timer.current = window.setInterval(tick, 250);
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
        const r = test.results;
        const now = performance.now();
        end = Math.min(began + LONGEST_TEST, now + timeLeft(r.getDownloadBandwidthPoints(), r.getUploadBandwidthPoints(), r.getDownloadBandwidth(), r.getUploadBandwidth()));
      };
      test.onError = (_message, status) => {
        if (mine === run.current && status === 429) setBusy(true);
      };
      test.onFinish = () => {
        if (mine !== run.current) return;
        read();
        // A failed direction comes back as 0 or nothing; showing it would look like a dead line.
        const whole = Boolean(test.results.getDownloadBandwidth() && test.results.getUploadBandwidth());
        window.clearInterval(timer.current);
        setClock({ share: 1, left: 0, spent: (performance.now() - began) / 1000 });
        setState(whole ? 'done' : 'failed');
      };
      test.play();
    } catch {
      if (mine === run.current) {
        halt();
        setState('failed');
      }
    }
  };

  const running = state === 'running';
  const stages = [
    { key: 'ping', label: te ? 'పింగ్' : 'Ping' },
    { key: 'down', label: te ? 'డౌన్‌లోడ్' : 'Download' },
    { key: 'up', label: te ? 'అప్‌లోడ్' : 'Upload' },
  ];
  const at = stages.findIndex((stage) => stage.key === phase);
  const status = running
    ? { ping: te ? 'పింగ్ చూస్తున్నాం' : 'Checking ping', down: te ? 'డౌన్‌లోడ్ కొలుస్తున్నాం' : 'Measuring download', up: te ? 'అప్‌లోడ్ కొలుస్తున్నాం' : 'Measuring upload' }[phase]
    : state === 'done'
      ? te ? 'ఫైనల్ రిజల్ట్' : 'Final result'
      : state === 'stopped'
        ? te ? 'టెస్ట్ ఆపేశారు; ఇవి పూర్తి అంకెలు కావు' : 'Stopped early; these are not full results'
        : te ? 'సుమారు అర నిమిషం పడుతుంది' : 'Takes about half a minute';

  const speed = (label: string, value: number | undefined, step: number, Icon: typeof ArrowDown, bar: string) => (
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
        <div className={`h-full rounded-full transition-[width] duration-500 ${bar} ${running && at === step ? 'animate-pulse' : ''}`} style={{ width: `${share(value)}%` }} />
      </div>
      {(running || state === 'done') && (
        <p className={`mt-2 flex items-center gap-1 text-xs font-medium ${state === 'done' || at > step ? 'text-emerald-700' : at === step ? 'text-brand-700' : 'text-slate-500'}`}>
          {state === 'done' || at > step ? (
            <>
              <Check className="h-3.5 w-3.5" aria-hidden="true" />
              {te ? 'పూర్తయింది' : 'Done'}
            </>
          ) : at === step ? (
            te ? 'కొలుస్తున్నాం' : 'Measuring'
          ) : te ? 'తర్వాత మొదలవుతుంది' : 'Next'}
        </p>
      )}
    </div>
  );

  return (
    <div className={compact ? '' : 'max-w-xl rounded-xl border border-slate-200 bg-white p-6 shadow-card'}>
      <p className="text-sm text-slate-600">
        {te
          ? 'రూటర్‌కి దగ్గరగా ఉండి, Wi-Fi కి కనెక్ట్ అయి, మొబైల్ డేటా ఆఫ్ చేసి టెస్ట్ చేయండి.'
          : 'Stand near the router, connect to its Wi-Fi and switch mobile data off before you test.'}
      </p>

      {(running || state === 'done') && (
        <div className="mt-4">
          <div className="flex items-baseline justify-between gap-3 text-sm">
            <span className="font-medium text-slate-900" role="status">{status}</span>
            <span className="shrink-0 tabular-nums text-slate-600">
              {running
                ? te ? `ఇంకా సుమారు ${clock.left} సె.` : `about ${clock.left} s left`
                : te ? `${Math.round(clock.spent)} సెకన్లలో` : `in ${Math.round(clock.spent)} s`}
            </span>
          </div>
          <div
            className="mt-2 h-2 overflow-hidden rounded-full bg-slate-200"
            role="progressbar"
            aria-label={te ? 'స్పీడ్ టెస్ట్ ఎంత అయింది' : 'Speed test progress'}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={Math.round(clock.share * 100)}
          >
            <div className="h-full rounded-full bg-brand-600 transition-[width] duration-300 ease-linear" style={{ width: `${clock.share * 100}%` }} />
          </div>
          <ol className="mt-2 flex justify-between text-xs">
            {stages.map((stage, i) => {
              const past = !running || i < at;
              return (
                <li key={stage.key} className={`flex items-center gap-1 ${running && i === at ? 'font-semibold text-brand-700' : past ? 'text-slate-700' : 'text-slate-500'}`}>
                  {past && <Check className="h-3.5 w-3.5 text-emerald-600" aria-hidden="true" />}
                  {stage.label}
                </li>
              );
            })}
          </ol>
        </div>
      )}

      <div className="mt-4 grid grid-cols-2 gap-3">
        {speed(te ? 'డౌన్‌లోడ్' : 'Download', numbers.down, 1, ArrowDown, 'bg-brand-600')}
        {speed(te ? 'అప్‌లోడ్' : 'Upload', numbers.up, 2, ArrowUp, 'bg-violet-500')}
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
        {(state === 'idle' || state === 'stopped') && <span className="text-sm text-slate-600" role="status">{status}</span>}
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
