import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Wrench, Clock, MapPin, CheckCircle2, ChevronRight, AlertTriangle } from 'lucide-react';
import { MobileShell } from '../../components/layout/MobileShell.js';
import { StateWrapper } from '../../components/ui/StateWrapper.js';
import { Segments } from '../../components/device/InternetConnections.js';
import { Badge } from '../../components/ui/Badge.js';
import { Button } from '../../components/ui/Button.js';
import { jobState, jobTone, timeLeft, urgency } from '../../utils/names.js';
import { api } from '../../services/api.js';

export const TechnicianJobs: React.FC = () => {
  const [jobs, setJobs] = useState<any[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState('all');

  const navigate = useNavigate();

  const fetchJobs = async () => {
    setIsLoading(true);
    setError(null);
    const res = await api.getTechnicianJobs(statusFilter);
    setIsLoading(false);
    if (res.success) {
      setJobs(res.jobs || []);
    } else {
      setError(res.error || 'Failed to fetch technician jobs');
    }
  };

  useEffect(() => {
    fetchJobs();
  }, [statusFilter]);

  return (
    <MobileShell portalType="technician" title="My work">
      <Segments value={statusFilter} onChange={setStatusFilter} items={[{ id: 'all', label: 'All' }, { id: 'assigned', label: 'Not started' }, { id: 'in_progress', label: 'Working' }, { id: 'completed', label: 'Done' }]} />
      <StateWrapper
        isLoading={isLoading}
        isEmpty={jobs.length === 0}
        emptyTitle="No work now"
        emptyMessage="New jobs appear here."
        error={error}
        onRetry={fetchJobs}
      >
        <div className="space-y-3">
          {jobs.map((job) => (
            <div
              key={job._id}
              onClick={() => navigate(`/tech/jobs/${job._id}`)}
              className="bg-white border border-slate-200 hover:border-brand-500/50 rounded-xl p-4 space-y-3 cursor-pointer transition shadow-card"
            >
              <div className="flex items-start justify-between">
                <div>
                  <div className="flex items-center space-x-2">
                    <span className="text-sm font-semibold text-slate-900">{job.title}</span>
                    <Badge variant={job.priority === 'critical' ? 'danger' : job.priority === 'high' ? 'warning' : 'neutral'}>
                      {urgency(job.priority)}
                    </Badge>
                  </div>
                  <p className="text-xs font-mono text-slate-500 mt-0.5">{job.jobNumber}</p>
                </div>
                <Badge variant={jobTone(job.status)} dot>
                  {jobState(job.status)}
                </Badge>
              </div>

              <div className="flex items-center space-x-2 text-xs text-slate-700">
                <MapPin className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                <span className="truncate">{job.location?.address || 'Address not recorded'}</span>
              </div>

              <div className="flex items-center justify-between pt-2 border-t border-slate-200 text-xs text-slate-500">
                <div className="flex items-center space-x-1 text-amber-700">
                  <Clock className="w-3 h-3" />
                  <span className={timeLeft(job.slaDeadline)?.late ? 'text-rose-700' : ''}>{['completed', 'cancelled'].includes(job.status) ? jobState(job.status) : timeLeft(job.slaDeadline)?.text || 'No time limit'}</span>
                </div>
                <div className="flex items-center space-x-1 text-brand-600 font-semibold">
                  <span>Open</span>
                  <ChevronRight className="w-3.5 h-3.5" />
                </div>
              </div>
            </div>
          ))}
        </div>
      </StateWrapper>
    </MobileShell>
  );
};
