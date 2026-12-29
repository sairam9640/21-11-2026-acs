import React, { useState, useEffect } from 'react';
import { BarChart3, Download, TrendingUp, Users, Radio, AlertTriangle, ShieldCheck } from 'lucide-react';
import { MonthlyReport } from '../../components/reports/MonthlyReport.js';
import { Shell } from '../../components/layout/Shell.js';
import { StateWrapper } from '../../components/ui/StateWrapper.js';
import { Button } from '../../components/ui/Button.js';
import { Badge } from '../../components/ui/Badge.js';
import { api } from '../../services/api.js';
import { useAuth } from '../../context/AuthContext.js';

export const OperatorReports: React.FC = () => {
  const { tenant, user } = useAuth();
  const [data, setData] = useState<any>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [timeRange, setTimeRange] = useState<'24h' | '7d' | '30d'>('7d');

  const fetchReports = async () => {
    setIsLoading(true);
    setError(null);
    const res = await api.getOperatorReports();
    setIsLoading(false);
    if (res.success) {
      setData(res);
    } else {
      setError(res.error || 'Failed to load operator analytics report');
    }
  };

  useEffect(() => {
    fetchReports();
  }, [timeRange]);

  const exportCsv = () => {
    const olt = data?.reports?.oltTelemetry;
    const csvLines = [
      'Metric,Value,Status',
      `Active Subscribers,${data?.metrics?.activeSubscribers || 0},Real Count`,
      `Total ONT Fleet,${data?.metrics?.totalOnts || 0},Fleet Total`,
      `Online ONT Fleet,${data?.metrics?.onlineOnts || 0},${data?.metrics?.onlineRatio || 0}%`,
      `Optical Margin Alarms,${data?.metrics?.atRiskOnts || 0},Rx < -27 dBm`,
      `SLA Resolved Incidents,${data?.reports?.support?.resolvedIncidents || 0},Real Operations`,
      ...(olt
        ? [
            `OLT Uplink Traffic (Rx/Tx Mbps),${olt.totals?.uplinkRxMbps || 0} / ${olt.totals?.uplinkTxMbps || 0},${olt.totals?.uplinksUp || 0}/${olt.totals?.uplinksTotal || 0} Up`,
            `OLT Downlink Ethernet Traffic (Rx/Tx Mbps),${olt.totals?.downlinkRxMbps || 0} / ${olt.totals?.downlinkTxMbps || 0},${olt.totals?.ethernetActiveWithData || 0}/${olt.totals?.downlinksTotal || 0} Active`,
          ]
        : []),
    ];
    const csvContent = 'data:text/csv;charset=utf-8,' + csvLines.join('\n');
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement('a');
    link.setAttribute('href', encodedUri);
    link.setAttribute('download', `noc_performance_report_${tenant?.slug || 'tenant'}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const totalOnts = data?.metrics?.totalOnts || 0;
  const onlineOnts = data?.metrics?.onlineOnts || 0;
  const onlineRatio = data?.metrics?.onlineRatio ?? (totalOnts > 0 ? ((onlineOnts / totalOnts) * 100).toFixed(1) : 100);
  const activeSubs = data?.metrics?.activeSubscribers || 0;
  const atRisk = data?.metrics?.atRiskOnts || 0;
  const resolvedIncidents = data?.reports?.support?.resolvedIncidents || 0;
  const totalIncidents = (data?.reports?.support?.resolvedIncidents || 0) + (data?.reports?.support?.activeIncidents || 0);
  const slaCompliance = totalIncidents > 0 ? Math.round((resolvedIncidents / totalIncidents) * 100) : 100;

  return (
    <Shell
      portalType="operator"
      title="Reports"
      breadcrumbs={[{ label: 'Reports & Analytics' }]}
      primaryAction={
        <div className="flex items-center space-x-2">
          <Button onClick={exportCsv} variant="primary" size="sm" className="font-semibold">
            <Download className="w-4 h-4 mr-1.5" />
            <span>Export CSV</span>
          </Button>
        </div>
      }
    >
      <StateWrapper isLoading={isLoading} error={error} onRetry={fetchReports}>
        <div className="space-y-6">
          {['operator_admin', 'accountant', 'super_admin'].includes(user?.role || '') && <MonthlyReport from="/operator" />}
          {/* Key Metrics Grid */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
            <div className="bg-white border border-slate-300 rounded-xl p-5 shadow-xs">
              <div className="flex items-center justify-between text-slate-500 text-xs font-semibold">
                <span>Active customers</span>
                <Users className="w-4 h-4 text-brand-600" />
              </div>
              <p className="text-2xl font-semibold text-slate-900 mt-2 tabular-nums">
                {activeSubs}
              </p>
              <div className="flex items-center space-x-1.5 mt-2 text-xs text-emerald-700 font-semibold">
                <TrendingUp className="w-3.5 h-3.5" />
                <span>Customers now</span>
              </div>
            </div>

            <div className="bg-white border border-slate-300 rounded-xl p-5 shadow-xs">
              <div className="flex items-center justify-between text-slate-500 text-xs font-semibold">
                <span>Routers online</span>
                <Radio className="w-4 h-4 text-emerald-700" />
              </div>
              <p className="text-2xl font-semibold text-slate-900 mt-2 tabular-nums">{onlineRatio}%</p>
              <div className="flex items-center space-x-1.5 mt-2 text-xs text-slate-500 font-mono">
                <span>{onlineOnts} / {totalOnts} ONTs Online</span>
              </div>
            </div>

            <div className="bg-white border border-slate-300 rounded-xl p-5 shadow-xs">
              <div className="flex items-center justify-between text-slate-500 text-xs font-semibold">
                <span>Fixed in time</span>
                <ShieldCheck className="w-4 h-4 text-violet-700" />
              </div>
              <p className="text-2xl font-semibold text-slate-900 mt-2 tabular-nums">{slaCompliance}%</p>
              <div className="flex items-center space-x-1.5 mt-2 text-xs text-emerald-700 font-medium">
                <span>{resolvedIncidents} Resolved / {totalIncidents} Total</span>
              </div>
            </div>

            <div className="bg-white border border-slate-300 rounded-xl p-5 shadow-xs">
              <div className="flex items-center justify-between text-slate-500 text-xs font-semibold">
                <span>Optical Margin Drift</span>
                <AlertTriangle className="w-4 h-4 text-amber-700" />
              </div>
              <p className={`text-2xl font-semibold mt-2 tabular-nums ${atRisk > 0 ? 'text-rose-700' : 'text-emerald-700'}`}>
                {atRisk} At-Risk
              </p>
              <div className="flex items-center space-x-1.5 mt-2 text-xs text-slate-500">
                <span>Rx Power &lt; -27.0 dBm threshold</span>
              </div>
            </div>
          </div>

          {/* Operational Quality Distribution */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="bg-white border border-slate-300 rounded-xl p-6 space-y-4 shadow-xs">
              <h3 className="text-sm font-semibold text-slate-900 flex items-center justify-between">
                <span>Optical Power Health Distribution</span>
                <Badge variant="success">TR-069 Real Ingest</Badge>
              </h3>
              <div className="space-y-3 text-xs">
                <div>
                  <div className="flex justify-between text-slate-700 mb-1 font-semibold">
                    <span>Healthy Margin (&gt; -24.5 dBm)</span>
                    <span className="font-semibold text-emerald-700 font-mono">{Math.max(0, totalOnts - atRisk)} ONTs</span>
                  </div>
                  <div className="w-full h-2 bg-slate-100 rounded-full overflow-hidden">
                    <div className="h-full bg-emerald-500 rounded-full" style={{ width: totalOnts > 0 ? `${((Math.max(0, totalOnts - atRisk) / totalOnts) * 100)}%` : '100%' }}></div>
                  </div>
                </div>

                <div>
                  <div className="flex justify-between text-slate-700 mb-1 font-semibold">
                    <span>Critical Loss (&lt; -27.0 dBm)</span>
                    <span className="font-semibold text-rose-700 font-mono">{atRisk} ONTs</span>
                  </div>
                  <div className="w-full h-2 bg-slate-100 rounded-full overflow-hidden">
                    <div className="h-full bg-rose-500 rounded-full" style={{ width: totalOnts > 0 ? `${((atRisk / totalOnts) * 100)}%` : '0%' }}></div>
                  </div>
                </div>
              </div>
            </div>

            <div className="bg-white border border-slate-300 rounded-xl p-6 space-y-4 shadow-xs">
              <h3 className="text-sm font-semibold text-slate-900">Problems and technicians</h3>
              <div className="space-y-3 text-xs">
                <div className="p-3 bg-slate-50 border border-slate-300 rounded-xl flex items-center justify-between">
                  <div>
                    <p className="font-semibold text-slate-900">Total Logged Incidents</p>
                    <p className="text-xs text-slate-500">Platform automated alarms and fiber cuts</p>
                  </div>
                  <Badge variant="neutral">{totalIncidents} Incidents</Badge>
                </div>

                <div className="p-3 bg-slate-50 border border-slate-300 rounded-xl flex items-center justify-between">
                  <div>
                    <p className="font-semibold text-slate-900">Open Support Tickets</p>
                    <p className="text-xs text-slate-500">Active customer tickets pending technician</p>
                  </div>
                  <Badge variant={data?.metrics?.openTickets > 0 ? 'warning' : 'success'}>
                    {data?.metrics?.openTickets || 0} Open
                  </Badge>
                </div>
              </div>
            </div>
          </div>

          {/* OLT Uplink vs Downlink & Active Ethernet Ports Report */}
          {data?.reports?.oltTelemetry && data.reports.oltTelemetry.totalOlts > 0 && (
            <div className="bg-white border border-slate-300 rounded-xl p-6 space-y-4 shadow-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm font-semibold text-slate-900">
                  OLT Uplink (Optical) vs Downlink (Ethernet) Port Utilization Report
                </h3>
                <div className="text-xs font-mono text-slate-600">
                  {data.reports.oltTelemetry.onlineOlts}/{data.reports.oltTelemetry.totalOlts} OLTs Online •{' '}
                  {data.reports.oltTelemetry.totals?.onlineOnus || 0}/{data.reports.oltTelemetry.totals?.totalOnus || 0} ONUs Online
                </div>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                <div className="border border-brand-200 rounded-xl p-4 space-y-2.5 bg-brand-50/30">
                  <div className="flex items-center justify-between text-xs font-semibold text-brand-700">
                    <span>UPLINK PORTS (G1–G4 Optical / Uplinks)</span>
                    <span className="font-mono">
                      ↓ {data.reports.oltTelemetry.totals?.uplinkRxMbps?.toFixed(2) ?? '0.00'} / ↑{' '}
                      {data.reports.oltTelemetry.totals?.uplinkTxMbps?.toFixed(2) ?? '0.00'} Mbps
                    </span>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-xs">
                      <thead>
                        <tr className="border-b border-brand-100 text-left text-slate-500">
                          <th className="py-1.5">Port</th>
                          <th className="py-1.5">Media</th>
                          <th className="py-1.5">State</th>
                          <th className="py-1.5 text-right">Rx / Tx (Mbps)</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-brand-50 font-mono">
                        {(data.reports.oltTelemetry.uplinks || []).map((p: any, idx: number) => (
                          <tr key={`${p.oltName}-${p.name}-${idx}`}>
                            <td className="py-1.5 font-semibold text-slate-900">{p.name}</td>
                            <td className="py-1.5 text-brand-700">{p.portMedia || 'optical'}</td>
                            <td className="py-1.5">
                              <Badge variant={p.operStatus === 'up' || p.hasLiveTraffic ? 'success' : 'neutral'}>
                                {p.hasLiveTraffic ? 'ACTIVE' : String(p.operStatus || 'unknown').toUpperCase()}
                              </Badge>
                            </td>
                            <td className="py-1.5 text-right">
                              ↓{Number(p.rxMbps || 0).toFixed(2)} / ↑{Number(p.txMbps || 0).toFixed(2)} Mbps
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>

                <div className="border border-emerald-200 rounded-xl p-4 space-y-2.5 bg-emerald-50/30">
                  <div className="flex items-center justify-between text-xs font-semibold text-emerald-700">
                    <span>DOWNLINK / ETHERNET PORTS (G5–G8 / Aux)</span>
                    <span className="font-mono">
                      ↓ {data.reports.oltTelemetry.totals?.downlinkRxMbps?.toFixed(2) ?? '0.00'} / ↑{' '}
                      {data.reports.oltTelemetry.totals?.downlinkTxMbps?.toFixed(2) ?? '0.00'} Mbps
                    </span>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-xs">
                      <thead>
                        <tr className="border-b border-emerald-100 text-left text-slate-500">
                          <th className="py-1.5">Port</th>
                          <th className="py-1.5">Media</th>
                          <th className="py-1.5">State</th>
                          <th className="py-1.5 text-right">Rx / Tx (Mbps)</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-emerald-50 font-mono">
                        {(data.reports.oltTelemetry.downlinks || []).map((p: any, idx: number) => (
                          <tr key={`${p.oltName}-${p.name}-${idx}`}>
                            <td className="py-1.5 font-semibold text-slate-900">{p.name}</td>
                            <td className="py-1.5 text-emerald-700">{p.portMedia || 'ethernet'}</td>
                            <td className="py-1.5">
                              <Badge variant={p.operStatus === 'up' || p.hasLiveTraffic ? 'success' : 'neutral'}>
                                {p.hasLiveTraffic ? 'DATA ON' : String(p.operStatus || 'unknown').toUpperCase()}
                              </Badge>
                            </td>
                            <td className="py-1.5 text-right">
                              ↓{Number(p.rxMbps || 0).toFixed(2)} / ↑{Number(p.txMbps || 0).toFixed(2)} Mbps
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      </StateWrapper>
    </Shell>
  );
};
