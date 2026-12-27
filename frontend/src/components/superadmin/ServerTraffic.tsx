import React, { useState } from 'react';

type Sample = { at: number; rxMbps: number; txMbps: number };
type Card = { name: string; samples: Sample[] };

const speed = (mbps: number) => (mbps >= 1000 ? `${(mbps / 1000).toFixed(2)} Gbps` : mbps >= 1 ? `${mbps.toFixed(1)} Mbps` : `${(mbps * 1000).toFixed(0)} kbps`);

/** Traffic through this server's own network cards, as the operating system counts it. */
export const ServerTraffic: React.FC<{ network?: Card[] | null }> = ({ network }) => {
  const [picked, setPicked] = useState(() => localStorage.getItem('sa_traffic_card') || '');
  const card = network?.find((c) => c.name === picked) || network?.slice().sort((a, b) => (b.samples.slice(-1)[0]?.rxMbps || 0) - (a.samples.slice(-1)[0]?.rxMbps || 0))[0];
  const samples = card?.samples || [];
  const last = samples[samples.length - 1];
  const top = Math.max(0.01, ...samples.flatMap((s) => [s.rxMbps, s.txMbps])) * 1.1;
  const line = (key: 'rxMbps' | 'txMbps') =>
    samples.map((s, i) => `${i ? 'L' : 'M'} ${((i / Math.max(1, samples.length - 1)) * 600).toFixed(1)},${(200 - (s[key] / top) * 200).toFixed(1)}`).join(' ');

  return (
    <section className="space-y-4 rounded-xl border border-slate-200 bg-white p-5 lg:col-span-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h3 className="text-sm font-semibold text-slate-900">Traffic of this server</h3>
        {network && network.length > 0 && (
          <select
            value={card?.name}
            onChange={(e) => {
              setPicked(e.target.value);
              localStorage.setItem('sa_traffic_card', e.target.value);
            }}
            aria-label="Network card"
            className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm"
          >
            {network.map((c) => <option key={c.name} value={c.name}>{c.name}</option>)}
          </select>
        )}
      </div>
      {samples.length < 2 ? (
        <p className="flex h-48 items-center justify-center text-center text-sm text-slate-600">
          {network ? 'Measuring. The graph starts after a few seconds.' : 'This server does not report its traffic.'}
        </p>
      ) : (
        <>
          <div className="flex gap-3">
            <div className="flex h-48 w-16 shrink-0 flex-col justify-between text-right text-2xs tabular-nums text-slate-500">
              <span>{speed(top)}</span><span>{speed(top / 2)}</span><span>0</span>
            </div>
            <svg className="h-48 min-w-0 flex-1 border-b border-slate-200" preserveAspectRatio="none" viewBox="0 0 600 200" role="img" aria-label="Received and sent traffic">
              <path d="M 0,100 L 600,100" stroke="#E2E8F0" vectorEffect="non-scaling-stroke" />
              <path d={line('rxMbps')} fill="none" stroke="#1D4ED8" strokeWidth="2" vectorEffect="non-scaling-stroke" />
              <path d={line('txMbps')} fill="none" stroke="#0F9F6E" strokeWidth="2" vectorEffect="non-scaling-stroke" />
            </svg>
          </div>
          <div className="flex justify-between pl-[4.75rem] text-2xs tabular-nums text-slate-500">
            <span>{new Date(samples[0].at).toLocaleTimeString('en-GB')}</span><span>{new Date(last!.at).toLocaleTimeString('en-GB')}</span>
          </div>
          <div className="flex flex-wrap justify-center gap-6 text-sm text-slate-700">
            <span className="flex items-center gap-2"><span className="h-3 w-3 rounded-full bg-[#1D4ED8]" />Received {speed(last!.rxMbps)}</span>
            <span className="flex items-center gap-2"><span className="h-3 w-3 rounded-full bg-[#0F9F6E]" />Sent {speed(last!.txMbps)}</span>
          </div>
        </>
      )}
    </section>
  );
};
