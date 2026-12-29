import React, { useEffect, useState } from 'react';
import { Archive, Cpu, Database, HardDrive, Radio, RefreshCw, Server } from 'lucide-react';
import { StorageSettings } from '../../components/settings/StorageSettings.js';
import { Shell } from '../../components/layout/Shell.js';
import { StateWrapper } from '../../components/ui/StateWrapper.js';
import { Badge } from '../../components/ui/Badge.js';
import { Button } from '../../components/ui/Button.js';
import { useLanguage } from '../../context/LanguageContext.js';
import { api } from '../../services/api.js';

const duration = (seconds?: number) => {
  if (!seconds) return 'just now';
  const d = Math.floor(seconds / 86400);
  const h = Math.floor((seconds % 86400) / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  return d ? `${d}d ${h}h` : h ? `${h}h ${m}m` : `${m}m`;
};

export const SystemHealth: React.FC = () => {
  const { lang } = useLanguage();
  const tt = (en: string, te: string) => (lang === 'te' ? te : en);
  const [data, setData] = useState<any>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchHealth = async () => {
    setIsLoading(true);
    const res = await api.getSuperAdminDashboard();
    setIsLoading(false);
    setError(res.success ? null : res.error || 'Could not read the server status');
    if (res.success) setData(res);
  };

  useEffect(() => {
    fetchHealth();
  }, []);

  const h = data?.platformHealth || {};
  const s = data?.systemMetrics || {};
  const b = h.backup || {};
  const when = b.lastAt ? new Date(b.lastAt).toLocaleString('en-GB') : '';
  const backupNote: Record<string, string> = {
    ok: tt(`Made ${when}, ${b.copies} copies kept`, `${when} కి చేశాం, ${b.copies} కాపీలు ఉన్నాయి`),
    late: tt(`Last one was ${when}. A new one is due every day.`, `చివరిది ${when}. రోజూ కొత్తది రావాలి.`),
    none: tt('No copy of the database has been made yet', 'డేటాబేస్ కాపీ ఇంకా చేయలేదు'),
    unknown: tt('The backup folder is not connected to this server', 'బ్యాకప్ ఫోల్డర్ ఈ సర్వర్‌కి కనెక్ట్ కాలేదు'),
  };
  const cards = [
    { icon: Server, name: tt('API server', 'API సర్వర్'), value: duration(h.api?.uptimeSeconds), note: tt('Running since last restart', 'చివరి రీస్టార్ట్ నుంచి నడుస్తోంది'), ok: Boolean(h.api) },
    { icon: Database, name: tt('Database', 'డేటాబేస్'), value: h.database?.latencyMs != null ? `${h.database.latencyMs} ms` : tt('No reply', 'జవాబు లేదు'), note: tt('Time to answer a check', 'జవాబుకి పట్టిన సమయం'), ok: h.database?.status === 'healthy' },
    { icon: Radio, name: 'ACS (TR-069)', value: h.acs?.activeSessions ?? 0, note: tt(`Open router sessions, ${h.acs?.queueDepth ?? 0} commands waiting`, `ఇప్పుడు కలిసి ఉన్న రూటర్లు, ${h.acs?.queueDepth ?? 0} కమాండ్‌లు వేచి ఉన్నాయి`), ok: Boolean(h.acs) },
    { icon: Cpu, name: tt('Memory', 'మెమరీ'), value: s.memoryPercent != null ? `${s.memoryPercent}%` : tt('Unknown', 'తెలియదు'), note: tt(`${s.memoryUsedGb ?? '?'} of ${s.memoryTotalGb ?? '?'} GB used`, `${s.memoryTotalGb ?? '?'} GB లో ${s.memoryUsedGb ?? '?'} GB వాడకం`), ok: (s.memoryPercent ?? 0) < 90 },
    { icon: HardDrive, name: tt('Disk', 'డిస్క్'), value: s.diskPercent != null ? `${s.diskPercent}%` : tt('Unknown', 'తెలియదు'), note: s.diskTotalGb ? tt(`${s.diskFreeGb} GB free of ${s.diskTotalGb} GB`, `${s.diskTotalGb} GB లో ${s.diskFreeGb} GB ఖాళీ`) : tt('Not reported by this server', 'ఈ సర్వర్ చెప్పలేదు'), ok: (s.diskPercent ?? 0) < 90 },
    { icon: Archive, name: tt('Backup', 'బ్యాకప్'), value: b.sizeBytes ? `${(b.sizeBytes / 1048576).toFixed(1)} MB` : tt('None', 'లేదు'), note: backupNote[b.state] || backupNote.unknown, ok: b.state === 'ok' },
  ];

  return (
    <Shell
      portalType="superadmin"
      title={tt('System health', 'సిస్టమ్ స్థితి')}
      subtitle={tt('Measured on the server when this page loads', 'ఈ పేజీ తెరిచినప్పుడు సర్వర్‌లో కొలిచినవి')}
      breadcrumbs={[{ label: tt('System health', 'సిస్టమ్ స్థితి') }]}
      primaryAction={
        <Button size="sm" variant="secondary" icon={RefreshCw} isLoading={isLoading} onClick={fetchHealth}>
          Refresh
        </Button>
      }
    >
      <StateWrapper isLoading={isLoading && !data} error={error} onRetry={fetchHealth}>
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4">
          {cards.map((c) => (
            <div key={c.name} className="p-5 bg-white border border-slate-200 rounded-xl shadow-card">
              <div className="flex justify-between items-center">
                <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                  <c.icon className="w-4 h-4 text-slate-500" />
                  <span>{c.name}</span>
                </div>
                <Badge variant={c.ok ? 'success' : 'danger'} dot>
                  {c.ok ? tt('OK', 'బాగుంది') : tt('Check', 'చూడండి')}
                </Badge>
              </div>
              <p className="mt-3 text-2xl font-semibold text-slate-900 tabular-nums">{c.value}</p>
              <p className="mt-1 text-xs text-slate-500">{c.note}</p>
            </div>
          ))}
        </div>
        <div className="mt-6"><StorageSettings /></div>
      </StateWrapper>
    </Shell>
  );
};
