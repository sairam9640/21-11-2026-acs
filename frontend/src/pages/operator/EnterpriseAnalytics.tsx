import React, { useEffect, useState } from 'react';
import {
  TrendingUp,
  DollarSign,
  Users,
  AlertTriangle,
  CheckCircle2,
  Clock,
  Activity,
  MapPin,
  Wrench,
  Shield,
} from 'lucide-react';
import { Shell } from '../../components/layout/Shell.js';
import { StateWrapper } from '../../components/ui/StateWrapper.js';
import { Card } from '../../components/ui/Card.js';
import { Badge } from '../../components/ui/Badge.js';
import { api } from '../../services/api.js';

export const EnterpriseAnalytics: React.FC = () => {
  const [revenue, setRevenue] = useState<any>(null);
  const [churn, setChurn] = useState<any>(null);
  const [areaComplaints, setAreaComplaints] = useState<any[]>([]);
  const [technicians, setTechnicians] = useState<any[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchAnalytics = async () => {
    setIsLoading(true);
    setError(null);
    try {
      const [revRes, churnRes, areaRes, techRes]: any = await Promise.all([
        api.getRevenueAnalytics(),
        api.getChurnAnalytics(),
        api.getAreaComplaintsAnalytics(),
        api.getTechnicianMttrAnalytics(),
      ]);

      setIsLoading(false);
      if (revRes.success) setRevenue(revRes.metrics);
      if (churnRes.success) setChurn(churnRes.metrics);
      if (areaRes.success) setAreaComplaints(areaRes.heatmap || []);
      if (techRes.success) setTechnicians(techRes.performance || []);
    } catch (err: any) {
      setIsLoading(false);
      setError(err.message || 'Failed to fetch analytics');
    }
  };

  useEffect(() => {
    fetchAnalytics();
  }, []);

  const doneJobs = technicians.reduce((n, t) => n + (t.completedJobs || 0), 0);
  const weighted = (key: string) =>
    technicians.reduce((sum, t) => sum + (t[key] ?? 0) * (t.completedJobs || 0), 0) / Math.max(1, doneJobs);
  const avgRepairHours = doneJobs ? Number(weighted('mttrHours').toFixed(1)) : null;
  const onTimePercent = Math.round(weighted('slaAchievementPercent'));

  return (
    <Shell
      portalType="operator"
      title="Business analytics"
      breadcrumbs={[{ label: 'Executive' }, { label: 'Platform Analytics' }]}
    >
      <StateWrapper isLoading={isLoading} error={error} onRetry={fetchAnalytics}>
        <div className="space-y-6 max-w-7xl mx-auto pb-12">
          {/* Executive KPI Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <Card className="p-4 bg-white border border-slate-200 rounded-xl shadow-xs space-y-1">
              <span className="text-[11px] font-semibold text-slate-400">Collected this month</span>
              <p className="text-3xl font-semibold text-emerald-700 tabular-nums">
                ₹{revenue?.mrr?.toLocaleString() || 0}
              </p>
              <p className="text-xs text-slate-500">From confirmed payments</p>
            </Card>

            <Card className="p-4 bg-white border border-slate-200 rounded-xl shadow-xs space-y-1">
              <span className="text-[11px] font-semibold text-slate-400">Collected per customer</span>
              <p className="text-3xl font-semibold text-brand-700 tabular-nums">
                ₹{revenue?.arpu ?? 0}
              </p>
              <p className="text-xs text-slate-500">Across {revenue?.totalActiveSubscribers || 0} active subscribers</p>
            </Card>

            <Card className="p-4 bg-white border border-slate-200 rounded-xl shadow-xs space-y-1">
              <span className="text-[11px] font-semibold text-slate-400">Customers retained</span>
              <p className="text-3xl font-semibold text-violet-700 tabular-nums">
                {churn?.totalSubscribers ? `${churn.retentionRatePercent}%` : 'No data'}
              </p>
              <p className="text-xs text-slate-500">{churn?.terminatedSubscribers ?? 0} of {churn?.totalSubscribers ?? 0} customers have left</p>
            </Card>

            <Card className="p-4 bg-white border border-slate-200 rounded-xl shadow-xs space-y-1">
              <span className="text-[11px] font-semibold text-slate-400">Average repair time</span>
              <p className="text-3xl font-semibold text-amber-700 tabular-nums">
                {avgRepairHours != null ? `${avgRepairHours} h` : 'No data'}
              </p>
              <p className="text-xs text-slate-500">{doneJobs ? `${onTimePercent}% of ${doneJobs} jobs closed on time` : 'No completed jobs yet'}</p>
            </Card>
          </div>

          {/* Section 2: Area Complaints & Technician Performance */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            {/* Area Complaints Heatmap */}
            <Card className="p-5 border border-slate-200 bg-white rounded-xl shadow-xs space-y-3">
              <h3 className="text-xs font-semibold text-slate-800 flex items-center">
                <MapPin className="w-3.5 h-3.5 mr-1.5 text-rose-600" />
                Area-Wise Complaints Density
              </h3>
              <div className="space-y-2 max-h-64 overflow-y-auto">
                {areaComplaints.length === 0 ? (
                  <p className="text-xs text-slate-400 italic py-4 text-center">No area complaint data logged.</p>
                ) : (
                  areaComplaints.map((a: any) => (
                    <div key={a.area} className="p-3 bg-slate-50 border border-slate-200 rounded-xl flex items-center justify-between text-xs">
                      <div>
                        <p className="font-semibold text-slate-900">{a.area}</p>
                        <span className="text-xs text-slate-500 font-mono">Top Issue: {a.topIssue}</span>
                      </div>
                      <div className="text-right">
                        <span className="font-mono font-semibold text-slate-900">{a.totalTickets} Complaints</span>
                        <span className="text-[11px] text-amber-600 block font-semibold">{a.openTickets} Open</span>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </Card>

            {/* Technician SLA Leaderboard */}
            <Card className="p-5 border border-slate-200 bg-white rounded-xl shadow-xs space-y-3">
              <h3 className="text-xs font-semibold text-slate-800 flex items-center">
                <Wrench className="w-3.5 h-3.5 mr-1.5 text-brand-600" />
                Technician MTTR & SLA Leaderboard
              </h3>
              <div className="space-y-2 max-h-64 overflow-y-auto">
                {technicians.length === 0 ? (
                  <p className="text-xs text-slate-400 italic py-4 text-center">No technician records found.</p>
                ) : (
                  technicians.map((t: any) => (
                    <div key={t.technicianId} className="p-3 bg-slate-50 border border-slate-200 rounded-xl flex items-center justify-between text-xs">
                      <div>
                        <p className="font-semibold text-slate-900">{t.technicianName}</p>
                        <span className="text-xs text-slate-500 font-mono">{t.completedJobs} Jobs Resolved</span>
                      </div>
                      <div className="text-right">
                        <span className="font-mono font-semibold text-emerald-700">{t.slaAchievementPercent != null ? `${t.slaAchievementPercent}% on time` : 'No jobs yet'}</span>
                        <span className="text-[11px] text-slate-400 block font-mono">{t.mttrHours != null ? `${t.mttrHours} h average` : ''}</span>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </Card>
          </div>
        </div>
      </StateWrapper>
    </Shell>
  );
};
