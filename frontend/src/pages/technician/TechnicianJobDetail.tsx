import React, { useEffect, useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import {
  Wrench,
  CheckSquare,
  Square,
  Signal,
} from 'lucide-react';
import { MobileShell } from '../../components/layout/MobileShell.js';
import { StateWrapper } from '../../components/ui/StateWrapper.js';
import { Badge } from '../../components/ui/Badge.js';
import { Button, Input } from '../../components/ui/Button.js';
import { toast } from '../../components/ui/Feedback.js';
import { jobState, jobTone } from '../../utils/names.js';
import { ProblemCheck } from '../../components/device/ProblemCheck.js';
import { JobPhotos } from '../../components/field/JobPhotos.js';
import { api } from '../../services/api.js';

export const TechnicianJobDetail: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const [data, setData] = useState<any>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [measuredPower, setMeasuredPower] = useState('');
  const [techNotes, setTechNotes] = useState('');
  const [photos, setPhotos] = useState<string[]>([]);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const navigate = useNavigate();

  const fetchJob = async () => {
    if (!id) return;
    setIsLoading(true);
    setError(null);
    const res = await api.getTechnicianJobDetail(id);
    setIsLoading(false);
    if (res.success) {
      setData(res);
    } else {
      setError(res.error || 'Failed to fetch job');
    }
  };

  useEffect(() => {
    fetchJob();
  }, [id]);

  const toggleChecklist = async (stepId: string, currentCompleted: boolean) => {
    if (!id) return;
    const res = await api.updateChecklist(id, stepId, !currentCompleted);
    if (res.success) {
      fetchJob();
    } else {
      toast.error(res.error || 'The server did not accept it.');
    }
  };

  const handleMeasureOptical = async () => {
    const reading = Number(measuredPower);
    if (!id) return;
    if (measuredPower === '' || !Number.isFinite(reading) || reading > 10 || reading < -60) {
      toast.error('Enter the reading from your power meter in dBm, for example -21.5.');
      return;
    }
    const res = await api.measureOpticalPower(id, reading);
    if (res.success) {
      toast.success(`Optical measurement saved: ${reading} dBm`);
      fetchJob();
    } else {
      toast.error(res.error || 'Could not save the measurement');
    }
  };

  const handleCompleteJob = async () => {
    if (!id) return;
    if (techNotes.trim().length < 5) {
      toast.error('Write what you did to fix the problem before closing the job.');
      return;
    }
    setIsSubmitting(true);
    const res = await api.completeTechnicianJob(id, {
      technicianNotes: techNotes.trim(),
      ...(photos.length ? { photoUrls: photos } : {}),
    });
    setIsSubmitting(false);

    if (res.success) {
      toast.success('Job closed.');
      navigate('/tech/jobs');
    } else {
      toast.error(res.error || 'Failed to complete job');
    }
  };

  const job = data?.job;
  const customer = data?.customer;
  const device = data?.device;

  return (
    <MobileShell portalType="technician" title={job ? job.jobNumber : 'Job'}>
      <StateWrapper isLoading={isLoading} error={error} onRetry={fetchJob}>
        {job && (
          <div className="space-y-4">
            {/* Header Status Card */}
            <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-2">
              <div className="flex justify-between items-start">
                <div>
                  <h2 className="text-sm font-semibold text-slate-900">{job.title}</h2>
                  <p className="text-sm text-slate-600 mt-0.5">{customer?.fullName}</p>
                  <div className="mt-2 flex flex-wrap gap-2 text-sm">
                    {customer?.phone && <a href={`tel:${customer.phone}`} className="rounded-lg border border-slate-300 px-3 py-1.5 font-medium text-slate-900">Call {customer.phone}</a>}
                    {job.location?.address && <a href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(job.location.lat && job.location.lng ? `${job.location.lat},${job.location.lng}` : job.location.address)}`} target="_blank" rel="noreferrer" className="rounded-lg border border-slate-300 px-3 py-1.5 font-medium text-slate-900">Directions</a>}
                  </div>
                  {job.location?.address && <p className="mt-2 text-sm text-slate-600">{job.location.address}</p>}
                </div>
                <Badge variant={jobTone(job.status)} dot>
                  {jobState(job.status)}
                </Badge>
              </div>

              <div className="pt-2 border-t border-slate-200 flex items-center justify-between text-xs">
                <span className="text-slate-500">Router serial</span>
                <span className="font-mono text-slate-800">{device?.serialNumber || 'Not assigned'}</span>
              </div>
            </div>

            {device?._id && <ProblemCheck kind="device" id={device._id} />}

            {/* Guided Checklist Steps */}
            <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
              <h3 className="text-xs font-semibold text-slate-800">
                Steps
              </h3>
              <div className="space-y-2">
                {(job.guidedChecklist || []).map((step: any) => (
                  <div
                    key={step.id}
                    onClick={() => toggleChecklist(step.id, step.completed)}
                    className="flex items-center space-x-3 p-2.5 bg-slate-50 border border-slate-200 rounded-xl cursor-pointer hover:border-slate-300 transition"
                  >
                    {step.completed ? (
                      <CheckSquare className="w-4 h-4 text-emerald-700 shrink-0" />
                    ) : (
                      <Square className="w-4 h-4 text-slate-400 shrink-0" />
                    )}
                    <span
                      className={`text-xs ${
                        step.completed ? 'line-through text-slate-400' : 'text-slate-800'
                      }`}
                    >
                      {step.label}
                    </span>
                  </div>
                ))}
              </div>
            </div>

            {/* Optical Power Verification */}
            <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
              <h3 className="text-xs font-semibold text-slate-800 flex items-center space-x-2">
                <Signal className="w-4 h-4 text-emerald-700" />
                <span>Signal measured now</span>
              </h3>

              <div className="grid grid-cols-2 gap-3 text-xs">
                <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl">
                  <span className="text-slate-400">Before</span>
                  <p className="text-sm font-semibold text-rose-700 mt-1">{job.evidence?.preRxPowerDbm != null ? `${job.evidence.preRxPowerDbm} dBm` : 'Not recorded'}</p>
                </div>
                <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl">
                  <span className="text-slate-400">After</span>
                  <p className="text-sm font-semibold text-emerald-700 mt-1">{job.evidence?.postRxPowerDbm != null ? `${job.evidence.postRxPowerDbm} dBm` : 'Not measured'}</p>
                </div>
              </div>

              <div className="flex gap-2">
                <Input
                  type="number"
                  step="0.1"
                  value={measuredPower}
                  onChange={(e) => setMeasuredPower(e.target.value)}
                  placeholder="-19.4"
                  className="w-32"
                />
                <Button size="sm" variant="secondary" onClick={handleMeasureOptical}>
                  Save reading
                </Button>
              </div>
            </div>

            {/* Closure Evidence & Signature */}
            <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
              <h3 className="text-xs font-semibold text-slate-800 flex items-center space-x-2">
                <Wrench className="w-4 h-4 text-brand-600" />
                <span>Work notes</span>
              </h3>

              <div className="space-y-2">
                <label className="block text-xs text-slate-500">What did you do?</label>
                <textarea
                  className="w-full bg-slate-50 border border-slate-200 rounded-lg p-2.5 text-xs text-slate-900 focus:outline-none focus:ring-1 focus:ring-brand-500"
                  rows={2}
                  value={techNotes}
                  onChange={(e) => setTechNotes(e.target.value)}
                />
              </div>

              <JobPhotos photos={photos} onChange={setPhotos} />

              <Button
                variant="primary"
                className="w-full mt-2"
                isLoading={isSubmitting}
                onClick={handleCompleteJob}
              >
                <span>Close job</span>
              </Button>
            </div>
          </div>
        )}
      </StateWrapper>
    </MobileShell>
  );
};
