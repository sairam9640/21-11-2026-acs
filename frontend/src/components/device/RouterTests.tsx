import React, { useEffect, useRef, useState } from 'react';
import { Play } from 'lucide-react';
import { Button } from '../ui/Button.js';
import { Badge } from '../ui/Badge.js';
import { runRouterTest, type RouterTestView } from '../../utils/routerTest.js';

const TESTS = [
  { value: 'ping', label: 'Ping', needsHost: true },
  { value: 'traceroute', label: 'Path to an address (traceroute)', needsHost: true },
  { value: 'speedtest', label: 'Download speed', needsHost: false },
  { value: 'dns', label: 'Look up a website name (DNS)', needsHost: true },
];

const NAMES: Record<string, string> = { ping: 'Ping', traceroute: 'Traceroute', speedtest: 'Download speed', dns: 'DNS', wifi_survey: 'Wi-Fi scan' };

function headline(r: any): string {
  if (!r.success) return 'Failed';
  if (r.downloadMbps != null) return `${r.downloadMbps} Mbps`;
  if (r.latencyAvgMs != null) return `${r.latencyAvgMs} ms`;
  return 'OK';
}

const ResultRow: React.FC<{ result: any }> = ({ result }) => (
  <div className="p-3 bg-slate-50 rounded-xl border border-slate-200 text-xs space-y-1.5">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <span className="font-semibold text-slate-900">
        {NAMES[result.type] || result.type} · {result.targetHost}
      </span>
      <div className="flex items-center gap-2">
        <span className="text-slate-500">
          {result.source === 'server' ? 'From our server' : result.source === 'router' ? 'From the router' : 'Source not recorded'}
          {result.executedAt ? ` · ${new Date(result.executedAt).toLocaleString('en-IN')}` : ''}
        </span>
        <Badge variant={result.success ? 'success' : 'danger'}>{headline(result)}</Badge>
      </div>
    </div>
    {result.rawOutput && <pre className="font-mono text-xs text-slate-700 whitespace-pre-wrap break-words">{result.rawOutput}</pre>}
  </div>
);

export const RouterTests: React.FC<{ deviceId: string; online: boolean; history: any[]; onFinished: () => void }> = ({
  deviceId,
  online,
  history,
  onFinished,
}) => {
  const [type, setType] = useState('ping');
  const [from, setFrom] = useState<'router' | 'server'>('router');
  const [host, setHost] = useState('8.8.8.8');
  const [test, setTest] = useState<RouterTestView | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const abort = useRef<AbortController | null>(null);
  useEffect(() => () => abort.current?.abort(), []);

  const needsHost = TESTS.find((t) => t.value === type)?.needsHost;
  const runsFrom = type === 'dns' ? 'server' : type === 'speedtest' ? 'router' : from;

  const run = async () => {
    const ctrl = new AbortController();
    abort.current = ctrl;
    setBusy(true);
    setError('');
    setTest(null);
    try {
      await runRouterTest(deviceId, { type, targetHost: needsHost ? host : undefined, from: runsFrom }, setTest, ctrl.signal);
      if (!ctrl.signal.aborted) onFinished();
    } catch (err: any) {
      if (!ctrl.signal.aborted) setError(err.message || 'The test could not be started.');
    } finally {
      if (!ctrl.signal.aborted) setBusy(false);
    }
  };

  const field = 'w-full bg-white border border-slate-300 rounded-lg px-3 py-2 text-sm text-slate-900 disabled:bg-slate-100 disabled:text-slate-400';
  // The test that just finished is already shown above
  const earlier = test?.state === 'done' ? history.slice(1) : history;

  return (
    <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-card space-y-4">
      <div>
        <h3 className="text-sm font-semibold text-slate-900">Connection tests</h3>
        <p className="text-xs text-slate-500 mt-0.5">
          A test "from the router" checks the customer's own line. A test "from our server" only shows whether our server can reach the address.
        </p>
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 items-end">
        <label className="text-xs text-slate-600 space-y-1 block">
          <span>Test</span>
          <select
            value={type}
            onChange={(e) => {
              setType(e.target.value);
              if (e.target.value === 'dns' && /^[\d.]+$/.test(host)) setHost('google.com');
            }}
            disabled={busy}
            className={field}
          >
            {TESTS.map((t) => (
              <option key={t.value} value={t.value}>
                {t.label}
              </option>
            ))}
          </select>
        </label>
        <label className="text-xs text-slate-600 space-y-1 block">
          <span>Run from</span>
          <select
            value={runsFrom}
            onChange={(e) => setFrom(e.target.value as 'router' | 'server')}
            disabled={busy || type === 'dns' || type === 'speedtest'}
            className={field}
          >
            <option value="router">The router</option>
            <option value="server">Our server</option>
          </select>
        </label>
        <label className="text-xs text-slate-600 space-y-1 block">
          <span>Address</span>
          <input value={needsHost ? host : 'Our server'} onChange={(e) => setHost(e.target.value)} disabled={busy || !needsHost} className={field} />
        </label>
        <Button variant="primary" onClick={run} isLoading={busy} disabled={(needsHost && !host.trim()) || (runsFrom === 'router' && !online)}>
          <Play className="w-3.5 h-3.5 mr-1.5" />
          <span>Run test</span>
        </Button>
      </div>
      {runsFrom === 'router' && !online && (
        <p className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
          The router is offline, so it cannot run a test. Check its power and fibre first.
        </p>
      )}

      <div aria-live="polite" className="space-y-2">
        {error && <p className="text-xs text-rose-800 bg-rose-50 border border-rose-200 rounded-lg px-3 py-2">{error}</p>}
        {test && (test.state === 'waiting' || test.state === 'running') && (
          <p className="text-xs text-slate-700 bg-slate-50 border border-slate-200 rounded-lg px-3 py-2">
            {test.state === 'waiting'
              ? 'Waiting for the router to connect. If it cannot be woken up, this happens at its next check-in.'
              : 'The router is running the test. The result usually arrives within 30 seconds.'}
          </p>
        )}
        {test?.state === 'failed' && (
          <p className="text-xs text-rose-800 bg-rose-50 border border-rose-200 rounded-lg px-3 py-2">{test.message || 'The router could not run this test.'}</p>
        )}
        {test?.result && <ResultRow result={test.result} />}
      </div>

      {earlier.length > 0 && (
        <div className="space-y-2 pt-3 border-t border-slate-200">
          <span className="text-xs font-semibold text-slate-600 block">Earlier tests</span>
          <div className="space-y-2 max-h-72 overflow-y-auto">
            {earlier.slice(0, 8).map((item, i) => (
              <ResultRow key={i} result={item} />
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
