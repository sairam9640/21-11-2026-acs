import React, { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  Clock,
  Cpu,
  Download,
  FileSpreadsheet,
  Filter,
  Plus,
  RefreshCw,
  Save,
  Shield,
  Sliders,
} from 'lucide-react';
import { toast } from '../../../components/ui/Feedback.js';
import { api } from '../../../services/api.js';
import { fmtDateTime } from './NocChartsAndCards.js';

export const NocAlertsThresholdsView: React.FC<{ olts: any[]; canWrite: boolean }> = ({ olts, canWrite }) => {
  const [alerts, setAlerts] = useState<any[]>([]);
  const [severityFilter, setSeverityFilter] = useState('all');
  const [ackFilter, setAckFilter] = useState<'all' | 'false' | 'true'>('false');
  const [loading, setLoading] = useState(true);
  const [thForm, setThForm] = useState({
    vendor: 'ALL',
    technology: 'EPON',
    normalMinDbm: -23,
    warningMinDbm: -25,
    criticalMaxDbm: -25,
    overpowerMaxDbm: -8,
    suddenDropDeltaDb: 5,
    highTempC: 70,
  });
  const [defaults, setDefaults] = useState<any>(null);
  const [savingTh, setSavingTh] = useState(false);
  const [msg, setMsg] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    const [aRes, tRes] = await Promise.all([
      api.getNocAlerts({
        severity: severityFilter !== 'all' ? severityFilter : undefined,
        acknowledged: ackFilter === 'all' ? undefined : ackFilter === 'true',
      }),
      api.getNocThresholds(),
    ]);
    if (aRes.success) setAlerts(aRes.alerts || []);
    if (tRes.success) {
      setDefaults(tRes.defaults);
      const current = tRes.defaults?.[thForm.technology];
      if (current) {
        setThForm((prev) => ({
          ...prev,
          normalMinDbm: current.normalMinDbm ?? prev.normalMinDbm,
          warningMinDbm: current.warningMinDbm ?? prev.warningMinDbm,
          criticalMaxDbm: current.criticalMaxDbm ?? prev.criticalMaxDbm,
          overpowerMaxDbm: current.overpowerMaxDbm ?? prev.overpowerMaxDbm,
          suddenDropDeltaDb: current.suddenDropDeltaDb ?? prev.suddenDropDeltaDb,
          highTempC: current.highTempC ?? prev.highTempC,
        }));
      }
    }
    setLoading(false);
  }, [severityFilter, ackFilter, thForm.technology]);

  useEffect(() => {
    load();
  }, [load]);

  const handleAck = async (id: string) => {
    const res = await api.acknowledgeNocAlert(id);
    if (res.success) load();
  };

  const handleSaveThresholds = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingTh(true);
    setMsg('');
    const res = await api.saveNocThresholds(thForm);
    setSavingTh(false);
    setMsg(res.success ? `Saved ${thForm.technology} optical thresholds` : res.error || 'Save failed');
    if (res.success) load();
  };

  return (
    <div className="space-y-4">
      <div className="bg-white rounded-xl border border-brand-100 shadow-sm overflow-hidden">
        <div className="bg-brand-700 text-white px-4 py-3 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center space-x-2">
            <AlertTriangle className="w-4 h-4 text-amber-300" />
            <h3 className="text-xs sm:text-sm font-semibold">Active Network Alerts & Deduplicated Alarms</h3>
          </div>
          <div className="flex items-center space-x-2">
            <select
              value={severityFilter}
              onChange={(e) => setSeverityFilter(e.target.value)}
              className="bg-[#fff]/15 text-white text-xs font-semibold rounded-lg px-2 py-1 border border-white/25"
            >
              <option value="all" className="text-slate-900">All Severities</option>
              <option value="critical" className="text-slate-900">Critical</option>
              <option value="warning" className="text-slate-900">Warning</option>
              <option value="info" className="text-slate-900">Info</option>
            </select>
            <select
              value={ackFilter}
              onChange={(e) => setAckFilter(e.target.value as any)}
              className="bg-[#fff]/15 text-white text-xs font-semibold rounded-lg px-2 py-1 border border-white/25"
            >
              <option value="false" className="text-slate-900">Unacknowledged</option>
              <option value="true" className="text-slate-900">Acknowledged</option>
              <option value="all" className="text-slate-900">All</option>
            </select>
            <button
              type="button"
              onClick={load}
              className="p-1.5 rounded-lg bg-[#fff]/15 hover:bg-[#fff]/25 transition"
              title="Refresh"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            </button>
          </div>
        </div>

        <div className="divide-y divide-slate-100 max-h-[420px] overflow-y-auto">
          {alerts.length === 0 ? (
            <div className="p-6 text-center text-xs text-slate-500">
              No matching network alerts in database.
            </div>
          ) : (
            alerts.map((a) => (
              <div key={a._id} className="p-3.5 flex flex-wrap items-center justify-between gap-2 text-xs hover:bg-brand-50/40">
                <div className="flex items-start space-x-2.5 min-w-0 flex-1">
                  <span
                    className={`mt-1 w-2.5 h-2.5 rounded-full shrink-0 ${
                      a.severity === 'critical'
                        ? 'bg-rose-500'
                        : a.severity === 'warning'
                        ? 'bg-amber-500'
                        : 'bg-brand-500'
                    }`}
                  />
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="font-semibold text-slate-900">{a.eventType}</span>
                      <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-700 font-semibold text-2xs">
                        {a.targetName} {a.ponPort ? `• ${a.ponPort}` : ''}
                      </span>
                      {a.customerName && (
                        <span className="px-1.5 py-0.5 rounded bg-brand-50 text-brand-700 font-semibold text-2xs">
                          {a.customerName}
                        </span>
                      )}
                    </div>
                    <p className="text-slate-600 mt-0.5 break-words">{a.message}</p>
                    <p className="text-2xs text-slate-400 mt-0.5">{fmtDateTime(a.createdAt)}</p>
                  </div>
                </div>
                {!a.acknowledged ? (
                  <button
                    type="button"
                    onClick={() => handleAck(a._id)}
                    className="px-3 py-1 rounded-lg bg-brand-600 text-white text-xs font-semibold hover:bg-brand-700 transition shrink-0"
                  >
                    Acknowledge
                  </button>
                ) : (
                  <span className="inline-flex items-center space-x-1 text-xs font-semibold text-emerald-600 shrink-0">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>Acknowledged</span>
                  </span>
                )}
              </div>
            ))
          )}
        </div>
      </div>

      {/* Optical Threshold Configurator */}
      <div className="bg-white rounded-xl border border-brand-100 shadow-sm overflow-hidden">
        <div className="bg-brand-700 text-white px-4 py-3 flex items-center justify-between">
          <div className="flex items-center space-x-2">
            <Sliders className="w-4 h-4 text-brand-300" />
            <h3 className="text-xs sm:text-sm font-semibold">Configurable Optical Power Thresholds</h3>
          </div>
          {msg && <span className="text-xs bg-emerald-700 text-white px-2 py-0.5 rounded-full font-semibold">{msg}</span>}
        </div>
        <form onSubmit={handleSaveThresholds} className="p-4 space-y-3 text-xs">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <label className="space-y-1">
              <span className="font-semibold text-slate-600">Technology</span>
              <select
                value={thForm.technology}
                onChange={(e) => {
                  const tech = e.target.value;
                  const preset = defaults?.[tech];
                  setThForm((p) => ({
                    ...p,
                    technology: tech,
                    ...(preset || {}),
                  }));
                }}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white font-semibold"
              >
                <option value="EPON">EPON</option>
                <option value="GPON">GPON</option>
                <option value="XGPON">XGPON</option>
              </select>
            </label>
            <label className="space-y-1">
              <span className="font-semibold text-slate-600">Normal Min (dBm)</span>
              <input
                type="number"
                step="0.5"
                value={thForm.normalMinDbm}
                onChange={(e) => setThForm({ ...thForm, normalMinDbm: Number(e.target.value) })}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 font-semibold"
              />
            </label>
            <label className="space-y-1">
              <span className="font-semibold text-slate-600">Warning Min (dBm)</span>
              <input
                type="number"
                step="0.5"
                value={thForm.warningMinDbm}
                onChange={(e) => setThForm({ ...thForm, warningMinDbm: Number(e.target.value) })}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 font-semibold"
              />
            </label>
            <label className="space-y-1">
              <span className="font-semibold text-slate-600">Critical Below (dBm)</span>
              <input
                type="number"
                step="0.5"
                value={thForm.criticalMaxDbm}
                onChange={(e) => setThForm({ ...thForm, criticalMaxDbm: Number(e.target.value) })}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 font-semibold"
              />
            </label>
            <label className="space-y-1">
              <span className="font-semibold text-slate-600">Overpower Above (dBm)</span>
              <input
                type="number"
                step="0.5"
                value={thForm.overpowerMaxDbm}
                onChange={(e) => setThForm({ ...thForm, overpowerMaxDbm: Number(e.target.value) })}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 font-semibold"
              />
            </label>
            <label className="space-y-1">
              <span className="font-semibold text-slate-600">Sudden Drop Delta (dB)</span>
              <input
                type="number"
                step="0.5"
                value={thForm.suddenDropDeltaDb}
                onChange={(e) => setThForm({ ...thForm, suddenDropDeltaDb: Number(e.target.value) })}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 font-semibold"
              />
            </label>
            <label className="space-y-1">
              <span className="font-semibold text-slate-600">High Temp Alert (°C)</span>
              <input
                type="number"
                value={thForm.highTempC}
                onChange={(e) => setThForm({ ...thForm, highTempC: Number(e.target.value) })}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 font-semibold"
              />
            </label>
            <label className="space-y-1">
              <span className="font-semibold text-slate-600">Vendor Scope</span>
              <select
                value={thForm.vendor}
                onChange={(e) => setThForm({ ...thForm, vendor: e.target.value })}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white font-semibold"
              >
                <option value="ALL">All Vendors</option>
                {Array.from(new Set(olts.map((o) => o.vendor))).map((v) => (
                  <option key={v} value={v}>
                    {v}
                  </option>
                ))}
              </select>
            </label>
          </div>
          {canWrite && (
            <div className="flex justify-end">
              <button
                type="submit"
                disabled={savingTh}
                className="inline-flex items-center space-x-1.5 px-4 py-2 rounded-xl bg-brand-600 text-white font-semibold hover:bg-brand-700 transition disabled:opacity-60"
              >
                <Save className="w-3.5 h-3.5" />
                <span>{savingTh ? 'Saving...' : 'Save Optical Thresholds'}</span>
              </button>
            </div>
          )}
        </form>
      </div>
    </div>
  );
};

export const NocHistoryView: React.FC<{ olts: any[] }> = ({ olts }) => {
  const [range, setRange] = useState('24h');
  const [targetId, setTargetId] = useState('');
  const [loading, setLoading] = useState(true);
  const [healthHistory, setHealthHistory] = useState<any[]>([]);
  const [events, setEvents] = useState<any[]>([]);

  const load = useCallback(async () => {
    setLoading(true);
    const res = await api.getNocHistory({ range, targetId: targetId || undefined });
    if (res.success) {
      setHealthHistory(res.healthHistory || []);
      setEvents(res.events || []);
    }
    setLoading(false);
  }, [range, targetId]);

  useEffect(() => {
    load();
  }, [load]);

  const oltSnaps = healthHistory.filter((h) => h.scope === 'OLT' && typeof h.avgRxDbm === 'number');
  const W = 720;
  const H = 180;
  const pad = 36;
  const minRx = oltSnaps.length ? Math.min(...oltSnaps.map((s) => s.avgRxDbm)) - 2 : -30;
  const maxRx = oltSnaps.length ? Math.max(...oltSnaps.map((s) => s.avgRxDbm)) + 2 : -10;
  const span = Math.max(4, maxRx - minRx);

  return (
    <div className="space-y-4">
      <div className="bg-white rounded-xl border border-brand-100 p-3.5 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center space-x-1.5">
          {['1h', '6h', '24h', '7d', '30d'].map((r) => (
            <button
              key={r}
              type="button"
              onClick={() => setRange(r)}
              className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition ${
                range === r ? 'bg-brand-600 text-white' : 'bg-brand-50 text-brand-600 hover:bg-brand-100'
              }`}
            >
              {r}
            </button>
          ))}
        </div>

        <div className="flex items-center space-x-2">
          <select
            value={targetId}
            onChange={(e) => setTargetId(e.target.value)}
            className="px-3 py-1.5 rounded-xl border border-brand-200 text-xs font-semibold bg-white"
          >
            <option value="">All OLTs</option>
            {olts.map((o) => (
              <option key={o._id} value={o._id}>
                {o.name} ({o.ipAddress})
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={load}
            className="p-2 rounded-xl bg-brand-50 text-brand-600 hover:bg-brand-100 transition"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      <div className="bg-white rounded-xl border border-brand-100 shadow-sm overflow-hidden">
        <div className="bg-brand-700 text-white px-4 py-2.5 text-xs font-semibold">
          OLT Average RX Optical Power History ({range})
        </div>
        <div className="p-4">
          {oltSnaps.length === 0 ? (
            <div className="h-40 flex items-center justify-center text-xs text-slate-500">
              No OLT historical snapshots in selected range yet.
            </div>
          ) : (
            <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-44">
              <line x1={pad} x2={W - 12} y1={20} y2={20} stroke="#DDE3EC" strokeDasharray="3 3" />
              <line x1={pad} x2={W - 12} y1={H - 24} y2={H - 24} stroke="#DDE3EC" strokeDasharray="3 3" />
              <path
                d={oltSnaps
                  .map((s, idx) => {
                    const x = oltSnaps.length === 1 ? W / 2 : pad + (idx / (oltSnaps.length - 1)) * (W - pad - 16);
                    const y = 20 + ((maxRx - s.avgRxDbm) / span) * (H - 46);
                    return `${idx === 0 ? 'M' : 'L'} ${x.toFixed(1)},${y.toFixed(1)}`;
                  })
                  .join(' ')}
                fill="none"
                stroke="#0B4EC9"
                strokeWidth="2.5"
              />
              <text x={4} y={24} fontSize="10" fill="#5B6B82">
                {maxRx.toFixed(0)} dBm
              </text>
              <text x={4} y={H - 22} fontSize="10" fill="#5B6B82">
                {minRx.toFixed(0)} dBm
              </text>
            </svg>
          )}
        </div>
      </div>

      <div className="bg-white rounded-xl border border-brand-100 shadow-sm overflow-hidden">
        <div className="bg-brand-700 text-white px-4 py-2.5 text-xs font-semibold flex items-center justify-between">
          <span>Historical ONT State & Optical Transitions</span>
          <span className="text-xs text-brand-200">{events.length} events</span>
        </div>
        <div className="divide-y divide-slate-100 max-h-80 overflow-y-auto">
          {events.length === 0 ? (
            <div className="p-6 text-center text-xs text-slate-500">No historical ONT transitions recorded in {range}.</div>
          ) : (
            events.map((ev: any) => (
              <div key={ev._id} className="px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                <div>
                  <span className="font-semibold text-slate-900">{ev.eventType.replace(/_/g, ' ')}</span>
                  <span className="text-slate-500 ml-2">
                    {ev.ponPort} / ONU-{ev.onuIndex}
                  </span>
                  <p className="text-slate-600">{ev.message}</p>
                </div>
                <span className="text-xs text-slate-400">{fmtDateTime(ev.timestamp)}</span>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
};

export const NocExcelReportsView: React.FC<{ olts: any[] }> = ({ olts }) => {
  const [targetId, setTargetId] = useState('');
  const [ponPort, setPonPort] = useState('');
  const [status, setStatus] = useState('');
  const [downloading, setDownloading] = useState<string | null>(null);
  const [toast, setToast] = useState('');

  const reports = [
    { id: 'complete', title: 'Full report (7 sheets)', desc: 'OLT Summary, PON Summary, All 22-Col ONTs, Optical Power, Offline, Critical & Events.' },
    { id: 'pon', title: 'PON-Wise Report', desc: 'PON ports filtered workbook including PON averages & min/max RX.' },
    { id: 'ont', title: 'Complete ONT Inventory', desc: 'All registered & auto-discovered ONTs with customer mapping.' },
    { id: 'optical', title: 'Optical Power Diagnostics', desc: 'Directional ONT RX/TX, OLT RX/TX, distance, temp & voltage.' },
    { id: 'offline', title: 'Offline & Unreachable ONTs', desc: 'Only offline, LOS & dying gasp ONTs with last offline timestamps.' },
    { id: 'low_rx', title: 'Low Optical Power ONTs', desc: 'ONTs breaching warning or critical low optical RX thresholds.' },
    { id: 'los', title: 'LOS Events Workbook', desc: 'Loss of Signal fiber-cut candidates prioritized for dispatch.' },
    { id: 'dying_gasp', title: 'Dying Gasp Power-Loss Report', desc: 'ONTs reporting power loss / dying gasp status.' },
    { id: 'historical', title: 'Historical Readings & Transitions', desc: 'Real optical reading samples + ONT up/down transition history.' },
    { id: 'customer_mapping', title: 'Customer-to-ONT Mapping Audit', desc: 'Linked subscribers and unmatched ONTs queue for billing reconciliation.' },
  ];

  const triggerDownload = async (reportType: string) => {
    setDownloading(reportType);
    setToast('');
    const res = await api.downloadNocExcel({
      reportType,
      targetId: targetId || undefined,
      ponPort: ponPort.trim() || undefined,
      status: status || undefined,
    });
    setDownloading(null);
    setToast(res.success ? `Downloaded ${res.filename}` : res.error || 'Export failed');
  };

  return (
    <div className="space-y-4">
      <div className="bg-white rounded-xl border border-brand-100 p-4 shadow-2xs space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center space-x-2">
            <Filter className="w-4 h-4 text-brand-600" />
            <h3 className="text-xs sm:text-sm font-semibold text-slate-900">Excel Export Filters (.xlsx)</h3>
          </div>
          {toast && (
            <span className="px-3 py-1 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 text-xs font-semibold">
              {toast}
            </span>
          )}
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
          <select
            value={targetId}
            onChange={(e) => setTargetId(e.target.value)}
            className="px-3 py-2 rounded-xl border border-slate-200 bg-white font-semibold"
          >
            <option value="">All OLTs</option>
            {olts.map((o) => (
              <option key={o._id} value={o._id}>
                {o.name} ({o.ipAddress})
              </option>
            ))}
          </select>
          <input
            type="text"
            placeholder="Filter PON Port (e.g. EPON0/1 or GPON 0/1)"
            value={ponPort}
            onChange={(e) => setPonPort(e.target.value)}
            className="px-3 py-2 rounded-xl border border-slate-200"
          />
          <select
            value={status}
            onChange={(e) => setStatus(e.target.value)}
            className="px-3 py-2 rounded-xl border border-slate-200 bg-white font-semibold"
          >
            <option value="">All ONT Statuses</option>
            <option value="online">Online Only</option>
            <option value="offline">Offline Only</option>
            <option value="los">LOS Only</option>
            <option value="dying_gasp">Dying Gasp Only</option>
          </select>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        {reports.map((r) => (
          <div
            key={r.id}
            className="bg-white rounded-xl border border-brand-100 p-4 shadow-2xs flex items-center justify-between gap-3 hover:border-brand-300 transition"
          >
            <div className="min-w-0">
              <div className="flex items-center space-x-2">
                <FileSpreadsheet className="w-4 h-4 text-emerald-600 shrink-0" />
                <h4 className="text-xs sm:text-sm font-semibold text-slate-900 truncate">{r.title}</h4>
              </div>
              <p className="text-xs text-slate-500 mt-1">{r.desc}</p>
            </div>
            <button
              type="button"
              onClick={() => triggerDownload(r.id)}
              disabled={downloading === r.id}
              className="shrink-0 inline-flex items-center space-x-1.5 px-3 py-2 rounded-xl bg-brand-600 text-white text-xs font-semibold hover:bg-brand-700 transition disabled:opacity-60"
            >
              <Download className="w-3.5 h-3.5" />
              <span>{downloading === r.id ? 'Building...' : '.xlsx'}</span>
            </button>
          </div>
        ))}
      </div>
    </div>
  );
};

export const NocSnmpConfigSchedulerView: React.FC<{ canWrite: boolean }> = ({ canWrite }) => {
  const [form, setForm] = useState({
    oltHealthIntervalSec: 30,
    ponHealthIntervalSec: 60,
    ontStatusIntervalSec: 120,
    opticalIntervalSec: 300,
    maxConcurrentPerOlt: 1,
    retryMaxAttempts: 2,
    enabled: true,
  });
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState('');

  useEffect(() => {
    (async () => {
      setLoading(true);
      const res = await api.getNocScheduler();
      if (res.success && res.scheduler) {
        setForm({
          oltHealthIntervalSec: res.scheduler.oltHealthIntervalSec ?? 30,
          ponHealthIntervalSec: res.scheduler.ponHealthIntervalSec ?? 60,
          ontStatusIntervalSec: res.scheduler.ontStatusIntervalSec ?? 120,
          opticalIntervalSec: res.scheduler.opticalIntervalSec ?? 300,
          maxConcurrentPerOlt: res.scheduler.maxConcurrentPerOlt ?? 1,
          retryMaxAttempts: res.scheduler.retryMaxAttempts ?? 2,
          enabled: res.scheduler.enabled !== false,
        });
      }
      setLoading(false);
    })();
  }, []);

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setMsg('');
    const res = await api.saveNocScheduler(form);
    setSaving(false);
    setMsg(res.success ? 'Polling scheduler updated cleanly' : res.error || 'Update failed');
  };

  return (
    <div className="bg-white rounded-xl border border-brand-100 shadow-sm overflow-hidden">
      <div className="bg-brand-700 text-white px-4 py-3 flex items-center justify-between">
        <div className="flex items-center space-x-2">
          <Clock className="w-4 h-4 text-brand-300" />
          <h3 className="text-xs sm:text-sm font-semibold">Multi-Tier SNMP & SSH Collection Scheduler</h3>
        </div>
        {msg && <span className="text-xs bg-emerald-700 text-white px-2.5 py-0.5 rounded-full font-semibold">{msg}</span>}
      </div>
      <form onSubmit={save} className="p-4 space-y-4 text-xs">
        {loading ? (
          <p className="text-slate-500">Loading scheduler configuration...</p>
        ) : (
          <>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {[
                ['OLT Health Interval (sec)', 'oltHealthIntervalSec', 15],
                ['PON Summary Interval (sec)', 'ponHealthIntervalSec', 30],
                ['ONT Status & Traffic (sec)', 'ontStatusIntervalSec', 30],
                ['Optical Power History (sec)', 'opticalIntervalSec', 60],
                ['Max Concurrent Jobs / OLT', 'maxConcurrentPerOlt', 1],
                ['Retry Attempts on Timeout', 'retryMaxAttempts', 0],
              ].map(([label, key, min]) => (
                <label key={String(key)} className="space-y-1">
                  <span className="font-semibold text-slate-600">{label}</span>
                  <input
                    type="number"
                    min={Number(min)}
                    value={(form as any)[String(key)]}
                    onChange={(e) => setForm({ ...form, [String(key)]: Number(e.target.value) })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 font-semibold"
                  />
                </label>
              ))}
            </div>
            <label className="inline-flex items-center space-x-2 font-semibold text-slate-700">
              <input
                type="checkbox"
                checked={form.enabled}
                onChange={(e) => setForm({ ...form, enabled: e.target.checked })}
                className="rounded border-slate-300"
              />
              <span>Enable Automated Multi-Tier Background Collection</span>
            </label>
            {canWrite && (
              <div className="flex justify-end">
                <button
                  type="submit"
                  disabled={saving}
                  className="inline-flex items-center space-x-1.5 px-4 py-2 rounded-xl bg-brand-600 text-white font-semibold hover:bg-brand-700"
                >
                  <Save className="w-3.5 h-3.5" />
                  <span>{saving ? 'Saving...' : 'Save Scheduler Rules'}</span>
                </button>
              </div>
            )}
          </>
        )}
      </form>
    </div>
  );
};

export const NocVendorProfilesView: React.FC<{ canWrite: boolean }> = ({ canWrite }) => {
  const [builtin, setBuiltin] = useState<any[]>([]);
  const [custom, setCustom] = useState<any[]>([]);
  const [showAdd, setShowAdd] = useState(false);
  const [form, setForm] = useState({
    vendor: 'VSOL',
    modelPattern: 'V1600D-4L',
    technology: 'EPON',
    enterpriseRootOid: '1.3.6.1.4.1.37950',
    notes: '',
  });

  const load = useCallback(async () => {
    const res = await api.getNocVendors();
    if (res.success) {
      setBuiltin(res.builtin || []);
      setCustom(res.custom || []);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await api.createNocVendor(form);
    if (res.success) {
      setShowAdd(false);
      load();
    } else {
      toast.error(res.error || 'The server did not accept it.');
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div className="flex items-center space-x-2">
          <Cpu className="w-4 h-4 text-brand-600" />
          <h3 className="text-sm font-semibold text-slate-900">OLT Vendor MIB & SSH Capability Profiles</h3>
        </div>
        {canWrite && (
          <button
            type="button"
            onClick={() => setShowAdd((s) => !s)}
            className="inline-flex items-center space-x-1.5 px-3 py-1.5 rounded-xl bg-brand-600 text-white text-xs font-semibold"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Add Custom Vendor OID Profile</span>
          </button>
        )}
      </div>

      {showAdd && (
        <form onSubmit={handleAdd} className="bg-white rounded-xl border border-brand-200 p-4 grid grid-cols-1 sm:grid-cols-4 gap-3 text-xs">
          <input
            required
            placeholder="Vendor (e.g. VSOL, ZTE)"
            value={form.vendor}
            onChange={(e) => setForm({ ...form, vendor: e.target.value })}
            className="px-3 py-2 rounded-xl border border-slate-200 font-semibold"
          />
          <input
            required
            placeholder="Model Pattern"
            value={form.modelPattern}
            onChange={(e) => setForm({ ...form, modelPattern: e.target.value })}
            className="px-3 py-2 rounded-xl border border-slate-200"
          />
          <select
            value={form.technology}
            onChange={(e) => setForm({ ...form, technology: e.target.value })}
            className="px-3 py-2 rounded-xl border border-slate-200 bg-white font-semibold"
          >
            <option value="EPON">EPON</option>
            <option value="GPON">GPON</option>
            <option value="XGPON">XGPON</option>
          </select>
          <input
            required
            placeholder="Enterprise Root OID"
            value={form.enterpriseRootOid}
            onChange={(e) => setForm({ ...form, enterpriseRootOid: e.target.value })}
            className="px-3 py-2 rounded-xl border border-slate-200 font-mono"
          />
          <div className="sm:col-span-4 flex justify-end gap-2">
            <button type="button" onClick={() => setShowAdd(false)} className="px-3 py-1.5 rounded-xl border text-slate-600 font-semibold">
              Cancel
            </button>
            <button type="submit" className="px-4 py-1.5 rounded-xl bg-brand-600 text-white font-semibold">
              Save Vendor Profile
            </button>
          </div>
        </form>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
        {[...builtin, ...custom].map((v: any, idx: number) => (
          <div key={idx} className="bg-white rounded-xl border border-brand-100 p-4 shadow-2xs space-y-2 text-xs">
            <div className="flex items-center justify-between">
              <span className="font-semibold text-slate-900">
                {v.vendor} — {v.modelPattern}
              </span>
              <span className="px-2 py-0.5 rounded-full text-2xs font-semibold bg-brand-50 text-brand-600 border border-brand-200">
                {v.technology}
              </span>
            </div>
            <p className="text-xs font-mono text-slate-500">Root OID: {v.enterpriseRootOid}</p>
            {v.notes && <p className="text-xs text-slate-600">{v.notes}</p>}
            {Array.isArray(v.sshReadCommands) && v.sshReadCommands.length > 0 && (
              <div className="pt-1 border-t border-slate-100">
                <span className="text-2xs font-semibold text-slate-500 ">Read-Only SSH CLI:</span>
                <p className="text-xs font-mono text-emerald-700 truncate">{v.sshReadCommands.join(' • ')}</p>
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  );
};

export const NocCollectionLogsView: React.FC<{ olts: any[] }> = ({ olts }) => {
  const [logs, setLogs] = useState<any[]>([]);
  const [targetId, setTargetId] = useState('');
  const [status, setStatus] = useState('');
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    const res = await api.getNocCollectionLogs({ targetId: targetId || undefined, status: status || undefined });
    if (res.success) setLogs(res.logs || []);
    setLoading(false);
  }, [targetId, status]);

  useEffect(() => {
    load();
  }, [load]);

  return (
    <div className="bg-white rounded-xl border border-brand-100 shadow-sm overflow-hidden">
      <div className="bg-brand-700 text-white px-4 py-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center space-x-2">
          <Shield className="w-4 h-4 text-brand-300" />
          <h3 className="text-xs sm:text-sm font-semibold">Reading log (SNMP, SSH, TR-069)</h3>
        </div>
        <div className="flex items-center space-x-2">
          <select
            value={targetId}
            onChange={(e) => setTargetId(e.target.value)}
            className="bg-[#fff]/15 text-white text-xs rounded-lg px-2 py-1 border border-white/25"
          >
            <option value="" className="text-slate-900">All OLTs</option>
            {olts.map((o) => (
              <option key={o._id} value={o._id} className="text-slate-900">
                {o.name}
              </option>
            ))}
          </select>
          <select
            value={status}
            onChange={(e) => setStatus(e.target.value)}
            className="bg-[#fff]/15 text-white text-xs rounded-lg px-2 py-1 border border-white/25"
          >
            <option value="" className="text-slate-900">All Statuses</option>
            <option value="SUCCESS" className="text-slate-900">SUCCESS</option>
            <option value="PARTIAL" className="text-slate-900">PARTIAL</option>
            <option value="FAILED" className="text-slate-900">FAILED</option>
          </select>
          <button type="button" onClick={load} className="p-1.5 rounded-lg bg-[#fff]/15 hover:bg-[#fff]/25">
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-xs text-left">
          <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 text-2xs">
            <tr>
              <th className="px-3 py-2.5">Timestamp</th>
              <th className="px-3 py-2.5">OLT</th>
              <th className="px-3 py-2.5">Method</th>
              <th className="px-3 py-2.5">Job</th>
              <th className="px-3 py-2.5">Status</th>
              <th className="px-3 py-2.5">Items</th>
              <th className="px-3 py-2.5">Duration</th>
              <th className="px-3 py-2.5">Details / Errors</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {logs.length === 0 ? (
              <tr>
                <td colSpan={8} className="p-6 text-center text-slate-500">
                  No collection logs recorded yet.
                </td>
              </tr>
            ) : (
              logs.map((l) => (
                <tr key={l._id} className="hover:bg-brand-50/30">
                  <td className="px-3 py-2 whitespace-nowrap text-slate-500">{fmtDateTime(l.timestamp)}</td>
                  <td className="px-3 py-2 font-semibold text-slate-900">{l.targetName}</td>
                  <td className="px-3 py-2 font-mono">{l.method}</td>
                  <td className="px-3 py-2">{l.jobType}</td>
                  <td className="px-3 py-2">
                    <span
                      className={`px-2 py-0.5 rounded-full text-2xs font-semibold ${
                        l.status === 'SUCCESS'
                          ? 'bg-emerald-50 text-emerald-700'
                          : l.status === 'PARTIAL'
                          ? 'bg-amber-50 text-amber-800'
                          : 'bg-rose-50 text-rose-700'
                      }`}
                    >
                      {l.status}
                    </span>
                  </td>
                  <td className="px-3 py-2 font-semibold tabular-nums">{l.itemsCollected ?? 0}</td>
                  <td className="px-3 py-2 tabular-nums">{l.durationMs ?? 0} ms</td>
                  <td className="px-3 py-2 text-rose-600 max-w-xs truncate">{l.errorMessage || 'OK'}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
};
