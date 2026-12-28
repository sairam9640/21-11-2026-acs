import React, { useEffect, useState } from 'react';
import { Archive, Cpu, Database, HardDrive, Radio, RefreshCw, Server } from 'lucide-react';
import { Shell } from '../../components/layout/Shell.js';
import { StateWrapper } from '../../components/ui/StateWrapper.js';
import { Badge } from '../../components/ui/Badge.js';
import { Button } from '../../components/ui/Button.js';
import { api } from '../../services/api.js';

const duration = (seconds?: number) => {
  if (!seconds) return 'just now';
  const d = Math.floor(seconds / 86400);
  const h = Math.floor((seconds % 86400) / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  return d ? `${d}d ${h}h` : h ? `${h}h ${m}m` : `${m}m`;
};

export const SystemHealth: React.FC = () => {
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
  const backupNote: Record<string, string> = {
    ok: `Made ${b.lastAt ? new Date(b.lastAt).toLocaleString() : ''}, ${b.copies} copies kept`,
    late: `Last one was ${b.lastAt ? new Date(b.lastAt).toLocaleString() : ''}. A new one is due every day.`,
    none: 'No copy of the database has been made yet',
    unknown: 'The backup folder is not connected to this server',
  };
  const cards = [
    { icon: Server, name: 'API server', value: duration(h.api?.uptimeSeconds), note: 'Running since last restart', ok: Boolean(h.api) },
    { icon: Database, name: 'Database', value: h.database?.latencyMs != null ? `${h.database.latencyMs} ms` : 'No reply', note: 'Time to answer a check', ok: h.database?.status === 'healthy' },
    { icon: Radio, name: 'ACS (TR-069)', value: h.acs?.activeSessions ?? 0, note: `Open router sessions, ${h.acs?.queueDepth ?? 0} commands waiting`, ok: Boolean(h.acs) },
    { icon: Cpu, name: 'Memory', value: s.memoryPercent != null ? `${s.memoryPercent}%` : 'Unknown', note: `${s.memoryUsedGb ?? '?'} of ${s.memoryTotalGb ?? '?'} GB used`, ok: (s.memoryPercent ?? 0) < 90 },
    { icon: HardDrive, name: 'Disk', value: s.diskPercent != null ? `${s.diskPercent}%` : 'Unknown', note: s.diskTotalGb ? `${s.diskFreeGb} GB free of ${s.diskTotalGb} GB` : 'Not reported by this server', ok: (s.diskPercent ?? 0) < 90 },
    { icon: Archive, name: 'Backup', value: b.sizeBytes ? `${(b.sizeBytes / 1048576).toFixed(1)} MB` : 'None', note: backupNote[b.state] || backupNote.unknown, ok: b.state === 'ok' },
  ];

  return (
    <Shell
      portalType="superadmin"
      title="System health"
      subtitle="Measured on the server when this page loads"
      breadcrumbs={[{ label: 'System health' }]}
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
                  {c.ok ? 'OK' : 'Check'}
                </Badge>
              </div>
              <p className="mt-3 text-2xl font-semibold text-slate-900 tabular-nums">{c.value}</p>
              <p className="mt-1 text-xs text-slate-500">{c.note}</p>
            </div>
          ))}
        </div>
      </StateWrapper>
    </Shell>
  );
};
