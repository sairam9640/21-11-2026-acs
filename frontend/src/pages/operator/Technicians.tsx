import React, { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { MapPin, RefreshCw } from 'lucide-react';
import { Shell } from '../../components/layout/Shell';
import { StateWrapper } from '../../components/ui/StateWrapper';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { Segments } from '../../components/device/InternetConnections';
import { SeePhotos } from '../../components/field/JobPhotos.js';
import { api } from '../../services/api';
import { dateTime, jobState, jobTone, timeLeft, urgency } from '../../utils/names';

const DONE = ['completed', 'cancelled'];

/** Who is working on what. */
export const Technicians: React.FC = () => {
  const navigate = useNavigate();
  const [jobs, setJobs] = useState<any[] | null>(null);
  const [people, setPeople] = useState<any[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [view, setView] = useState('open');
  const [who, setWho] = useState('');
  const load = useCallback(async () => {
    const [a, b] = await Promise.all([api.get('/operator/technician-jobs'), api.getTechnicians()]);
    if (a.success) { setJobs(a.jobs || []); setError(null); } else setError(a.error || 'Could not load the work');
    if (b.success) setPeople(b.technicians || []);
  }, []);
  useEffect(() => { load(); }, [load]);
  const mine = (jobs || []).filter((j) => !who || j.technicianUserId?._id === who);
  const rows = mine.filter((j) => (view === 'open') !== DONE.includes(j.status));
  return (
    <Shell portalType="operator" title="Technicians" breadcrumbs={[{ label: 'Problems' }]}
      primaryAction={<Button size="sm" variant="secondary" icon={RefreshCw} onClick={load}>Refresh</Button>}>
      <StateWrapper isLoading={!jobs && !error} hasData={Boolean(jobs)} error={error} onRetry={load}>
        <div className="space-y-5">
          {people.length === 0 ? (
            <p className="rounded-xl border border-slate-200 bg-white px-5 py-4 text-sm text-slate-700">No technicians yet. Add them under Settings, in the Staff section.</p>
          ) : (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
              {people.map((p) => {
                const own = (jobs || []).filter((j) => j.technicianUserId?._id === p._id);
                const open = own.filter((j) => !DONE.includes(j.status)).length;
                return (
                  <button key={p._id} type="button" aria-pressed={who === p._id} onClick={() => setWho(who === p._id ? '' : p._id)} className={`rounded-xl border bg-white p-4 text-left ${who === p._id ? 'border-brand-600 ring-1 ring-brand-600' : 'border-slate-200 hover:border-slate-300'}`}>
                    <span className="block text-sm font-semibold text-slate-900">{p.fullName}</span>
                    <span className="block text-xs text-slate-600">{p.phone}{p.status !== 'active' ? ', not active' : ''}</span>
                    <span className="mt-2 block text-sm text-slate-800">{open} open, {own.filter((j) => j.status === 'completed').length} done</span>
                  </button>
                );
              })}
            </div>
          )}
          <Segments value={view} onChange={setView} items={[{ id: 'open', label: `Open work (${mine.filter((j) => !DONE.includes(j.status)).length})` }, { id: 'done', label: 'Finished' }]} />
          <ul className="divide-y divide-slate-200 rounded-xl border border-slate-200 bg-white">
            {rows.map((j) => {
              const left = DONE.includes(j.status) ? null : timeLeft(j.slaDeadline);
              return (
                <li key={j._id}>
                  <button type="button" onClick={() => navigate(`/tech/jobs/${j._id}`)} className="flex w-full flex-col gap-2 px-5 py-4 text-left hover:bg-slate-50 md:flex-row md:items-center">
                    <span className="min-w-0 flex-1">
                      <span className="block text-sm font-semibold text-slate-900">{j.title}</span>
                      <span className="block text-xs text-slate-600">{[j.jobNumber, j.customerId?.fullName, j.customerId?.phone].filter(Boolean).join(' · ')}</span>
                      {j.location?.address && <span className="mt-0.5 flex items-center gap-1 text-xs text-slate-600"><MapPin className="h-3 w-3" />{j.location.address}</span>}
                    </span>
                    <span className="flex flex-wrap items-center gap-3 text-xs text-slate-600">
                      {['high', 'critical'].includes(j.priority) && <span className="font-medium text-rose-700">{urgency(j.priority)}</span>}
                      {left ? <span className={left.late ? 'text-rose-700' : ''}>{left.text}</span> : <span>{dateTime(j.completedAt)}</span>}
                      <span>{j.technicianUserId?.fullName}</span>
                      <Badge variant={jobTone(j.status)} dot>{jobState(j.status)}</Badge>
                    </span>
                  </button>
                  {j.photos > 0 && <SeePhotos jobId={j._id} count={j.photos} />}
                </li>
              );
            })}
            {rows.length === 0 && <li className="px-5 py-12 text-center text-sm text-slate-600">{view === 'open' ? 'No open work.' : 'Nothing finished yet.'}</li>}
          </ul>
        </div>
      </StateWrapper>
    </Shell>
  );
};
