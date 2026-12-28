import React, { useEffect, useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { Building2, Shield, Users, Radio, Wrench, AlertTriangle, CheckCircle2, ArrowLeft, ExternalLink, Power, Sparkles, Sliders, Check } from 'lucide-react';
import { Shell } from '../../components/layout/Shell.js';
import { StateWrapper } from '../../components/ui/StateWrapper.js';
import { Badge } from '../../components/ui/Badge.js';
import { Button } from '../../components/ui/Button.js';
import { Modal } from '../../components/ui/Modal.js';
import { confirmDialog, toast } from '../../components/ui/Feedback.js';
import { api } from '../../services/api.js';
import { useAuth } from '../../context/AuthContext.js';

export const TenantDetail: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const [data, setData] = useState<any>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [isPlanModalOpen, setIsPlanModalOpen] = useState(false);
  const [isSavingPlan, setIsSavingPlan] = useState(false);
  const [planSuccessMsg, setPlanSuccessMsg] = useState<string | null>(null);
  const [planForm, setPlanForm] = useState({
    planName: 'Growth Plan',
    maxCustomers: 5000,
    maxDevices: 5000,
    maxTechnicians: 10,
    monthlyFee: 4999,
    billingCycle: 'monthly' as 'monthly' | 'quarterly' | 'annually',
  });

  const navigate = useNavigate();
  const { impersonateTenant } = useAuth();

  const fetchDetail = async () => {
    if (!id) return;
    setIsLoading(true);
    setError(null);
    const res = await api.getTenantDetail(id);
    setIsLoading(false);
    if (res.success) {
      setData(res);
      if (res.tenant?.plan) {
        setPlanForm({
          planName: res.tenant.plan.name || 'Growth Plan',
          maxCustomers: res.tenant.plan.maxCustomers || 5000,
          maxDevices: res.tenant.plan.maxDevices || 5000,
          maxTechnicians: res.tenant.plan.maxTechnicians || 10,
          monthlyFee: res.tenant.plan.monthlyFee || 4999,
          billingCycle: res.tenant.plan.billingCycle || 'monthly',
        });
      }
    } else {
      setError(res.error || 'Failed to fetch tenant detail');
    }
  };

  useEffect(() => {
    fetchDetail();
  }, [id]);

  const toggleStatus = async () => {
    if (!id || !data?.tenant) return;
    const nextStatus = data.tenant.status === 'active' ? 'suspended' : 'active';
    const res = await api.updateTenantStatus(id, nextStatus);
    if (res.success) {
      fetchDetail();
    } else {
      toast.error(res.error || 'Failed to update status');
    }
  };

  const handleApplyPreset = (name: string, devices: number, fee: number) => {
    setPlanForm({
      ...planForm,
      planName: name,
      maxCustomers: devices,
      maxDevices: devices,
      monthlyFee: fee,
    });
  };

  const handleSavePlan = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!id) return;
    setIsSavingPlan(true);
    setPlanSuccessMsg(null);
    try {
      const res: any = await api.updateTenantPlan(id, planForm);
      setIsSavingPlan(false);
      if (res.success) {
        setPlanSuccessMsg(res.message || 'Operator subscription plan updated successfully!');
        setTimeout(() => {
          setIsPlanModalOpen(false);
          setPlanSuccessMsg(null);
        }, 1500);
        fetchDetail();
      } else {
        toast.error(res.error || 'Failed to update plan');
      }
    } catch (err: any) {
      setIsSavingPlan(false);
      toast.error(err.message || 'Error updating plan');
    }
  };

  const acs = data?.acsPassword || {};
  const [acsBusy, setAcsBusy] = useState<string | null>(null);

  const acsStep = async (step: 'change' | 'send' | 'retire') => {
    if (!id) return;
    const ask = {
      change: {
        title: 'Make a new ACS password?',
        message: 'Routers keep working: the old password is accepted until you stop it yourself.',
        confirmLabel: 'Make new password',
      },
      send: {
        title: 'Send the new password to the routers?',
        message: 'Every router of this operator gets it at its next check-in. Try it on one router by hand first if you can.',
        confirmLabel: 'Send to routers',
      },
      retire: {
        title: 'Stop the old password?',
        message: acs.oldLastUsedAt
          ? `A router used the old password on ${new Date(acs.oldLastUsedAt).toLocaleString()}. Any router still using it stops reporting.`
          : 'No router has used the old password since the change. Routers that are switched off now may still have it.',
        confirmLabel: 'Stop old password',
        danger: true,
      },
    }[step];
    if (!(await confirmDialog(ask))) return;
    setAcsBusy(step);
    const res: any = await api.changeAcsPassword(id, step);
    setAcsBusy(null);
    if (!res.success) return toast.error(res.error || 'Could not change the ACS password');
    toast.success({
      change: 'New password made. The old one still works.',
      send: `Waiting to go to ${res.routers} routers.`,
      retire: 'The old password no longer works.',
    }[step]);
    fetchDetail();
  };

  const tenant = data?.tenant;
  const usage = data?.usage || {};

  return (
    <Shell
      portalType="superadmin"
      title={tenant ? `${tenant.displayName}` : 'Operator'}
      breadcrumbs={[{ label: 'Operators', href: '/superadmin/tenants' }, { label: tenant?.displayName || 'Detail' }]}
      primaryAction={
        <div className="flex items-center space-x-2">
          <Button
            variant="outline"
            size="sm"
            onClick={() => setIsPlanModalOpen(true)}
            className="border-violet-300 text-violet-700 hover:bg-violet-50 font-semibold"
          >
            <Sparkles className="w-3.5 h-3.5 mr-1 text-violet-600" />
            <span>Upgrade / Downgrade Plan</span>
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              if (tenant) {
                impersonateTenant(tenant);
                navigate('/operator/dashboard');
              }
            }}
          >
            <ExternalLink className="w-3.5 h-3.5 mr-1" />
            <span>Open as this operator</span>
          </Button>
          <Button
            variant={tenant?.status === 'active' ? 'danger' : 'success'}
            size="sm"
            onClick={toggleStatus}
          >
            <Power className="w-3.5 h-3.5 mr-1" />
            <span>{tenant?.status === 'active' ? 'Suspend Tenant' : 'Activate Tenant'}</span>
          </Button>
        </div>
      }
    >
      <StateWrapper isLoading={isLoading} error={error} onRetry={fetchDetail}>
        {tenant && (
          <div className="space-y-6">
            {/* Header Card */}
            <div className="bg-white border border-slate-200 rounded-xl p-6 flex flex-col md:flex-row md:items-center md:justify-between gap-4">
              <div className="flex items-center space-x-4">
                <div className="w-14 h-14 rounded-xl bg-brand-50 border border-brand-200 flex items-center justify-center font-semibold text-brand-600 text-xl">
                  {tenant.displayName?.charAt(0)}
                </div>
                <div>
                  <div className="flex items-center space-x-2">
                    <h2 className="text-lg font-semibold text-slate-900">{tenant.displayName}</h2>
                    <Badge variant={tenant.status === 'active' ? 'success' : 'warning'} dot>
                      {tenant.status}
                    </Badge>
                  </div>
                  <p className="text-xs font-mono text-slate-500 mt-1">https://{tenant.subdomain}</p>
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-4 text-xs">
                <div>
                  <span className="text-slate-400 block">Plan Tier</span>
                  <div className="flex items-center space-x-1.5 mt-0.5">
                    <p className="font-semibold text-slate-800">{tenant.plan?.name || 'Enterprise'}</p>
                    <button
                      onClick={() => setIsPlanModalOpen(true)}
                      className="text-2xs text-violet-600 hover:text-violet-800 font-semibold underline cursor-pointer"
                    >
                      Change
                    </button>
                  </div>
                </div>
                <div>
                  <span className="text-slate-400">Monthly Billing</span>
                  <p className="font-semibold text-slate-800">₹{(tenant.plan?.monthlyFee || 4999).toLocaleString()}</p>
                </div>
                <div>
                  <span className="text-slate-400">Owner Contact</span>
                  <p className="font-semibold text-slate-800">{tenant.owner?.email}</p>
                </div>
              </div>
            </div>

            {/* Plan Usage Bars */}
            <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
              <h3 className="text-sm font-semibold text-slate-900">Plan and limits</h3>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                {/* Customers Bar */}
                <div className="p-4 bg-slate-50 border border-slate-200 rounded-xl space-y-2">
                  <div className="flex justify-between text-xs">
                    <span className="text-slate-500">Customers</span>
                    <span className="font-semibold text-slate-800">
                      {usage.customers?.current || 0} / {usage.customers?.limit || 5000}
                    </span>
                  </div>
                  <div className="w-full h-2 bg-slate-100 rounded-full overflow-hidden">
                    <div
                      className="h-full bg-brand-500 rounded-full transition-all"
                      style={{
                        width: `${Math.min(
                          100,
                          ((usage.customers?.current || 0) / (usage.customers?.limit || 5000)) * 100
                        )}%`,
                      }}
                    ></div>
                  </div>
                </div>

                {/* Devices Bar */}
                <div className="p-4 bg-slate-50 border border-slate-200 rounded-xl space-y-2">
                  <div className="flex justify-between text-xs">
                    <span className="text-slate-500">ONT Devices</span>
                    <span className="font-semibold text-slate-800">
                      {usage.devices?.current || 0} / {usage.devices?.limit || 5000}
                    </span>
                  </div>
                  <div className="w-full h-2 bg-slate-100 rounded-full overflow-hidden">
                    <div
                      className="h-full bg-emerald-500 rounded-full transition-all"
                      style={{
                        width: `${Math.min(
                          100,
                          ((usage.devices?.current || 0) / (usage.devices?.limit || 5000)) * 100
                        )}%`,
                      }}
                    ></div>
                  </div>
                </div>

                {/* Technicians Bar */}
                <div className="p-4 bg-slate-50 border border-slate-200 rounded-xl space-y-2">
                  <div className="flex justify-between text-xs">
                    <span className="text-slate-500">Field Technicians</span>
                    <span className="font-semibold text-slate-800">
                      {usage.technicians?.current || 0} / {usage.technicians?.limit || 20}
                    </span>
                  </div>
                  <div className="w-full h-2 bg-slate-100 rounded-full overflow-hidden">
                    <div
                      className="h-full bg-violet-500 rounded-full transition-all"
                      style={{
                        width: `${Math.min(
                          100,
                          ((usage.technicians?.current || 0) / (usage.technicians?.limit || 20)) * 100
                        )}%`,
                      }}
                    ></div>
                  </div>
                </div>
              </div>
            </div>

            {/* CWMP ACS Provisioning Config */}
            <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-sm font-semibold text-slate-900 flex items-center space-x-2">
                    <Radio className="w-4 h-4 text-emerald-700" />
                    <span>TR-069 CWMP & ACS Gateway Endpoint</span>
                  </h3>
                  <p className="text-xs text-slate-500 mt-0.5">Put this address in the customers' routers</p>
                </div>
                <Badge variant="success" dot>Live Gateway</Badge>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs font-mono">
                <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-xl">
                  <span className="text-slate-400 block text-xs mb-1 font-sans font-semibold">Unified TR-069 CWMP ACS URL (ONT Config)</span>
                  <span className="text-emerald-700 font-semibold select-all text-sm">{data?.cwmpPathUrl || `http://${window.location.hostname || 'yourdomain.com'}:7547/tr069/${tenant.slug || 'operator'}`}</span>
                </div>
                <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-xl">
                  <span className="text-slate-400 block text-xs mb-1 font-sans font-semibold">ACS username / ACS password</span>
                  <span className="text-brand-600 font-semibold select-all text-sm">{data?.acsCredentials?.acsUsername} / {data?.acsCredentials?.acsPassword}</span>
                </div>
                <div className="p-3.5 bg-emerald-50 border border-emerald-200 rounded-xl">
                  <span className="text-emerald-700 block text-xs mb-1 font-sans font-semibold">Login used to call the routers</span>
                  <span className="text-emerald-800 font-semibold select-all text-sm">
                    {data?.acsCredentials?.connectionRequestUsername} / {data?.acsCredentials?.connectionRequestPassword}
                  </span>
                </div>
              </div>

              {acs.guessable && (
                <p className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
                  The ACS password is the same as the web name, so anyone can guess it. Make a new one.
                </p>
              )}
              {acs.oldStillAccepted && (
                <p className="rounded-lg border border-slate-200 bg-slate-50 px-4 py-3 text-sm text-slate-700">
                  The old password is still accepted.{' '}
                  {acs.oldLastUsedAt
                    ? `A router last used it on ${new Date(acs.oldLastUsedAt).toLocaleString()}.`
                    : 'No router has used it since the change.'}
                </p>
              )}
              <div className="flex flex-wrap gap-2">
                <Button size="sm" variant="secondary" isLoading={acsBusy === 'change'} onClick={() => acsStep('change')}>New ACS password</Button>
                {acs.oldStillAccepted && (
                  <>
                    <Button size="sm" variant="secondary" isLoading={acsBusy === 'send'} onClick={() => acsStep('send')}>Send it to the routers</Button>
                    <Button size="sm" variant="danger" isLoading={acsBusy === 'retire'} onClick={() => acsStep('retire')}>Stop the old password</Button>
                  </>
                )}
              </div>
            </div>

            {/* Audit Trail for this Tenant */}
            <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-3">
              <h3 className="text-sm font-semibold text-slate-900">Recent activity</h3>
              <div className="space-y-2 text-xs">
                {(data?.recentAuditLogs || []).map((log: any) => (
                  <div
                    key={log._id}
                    className="p-3 bg-slate-50 border border-slate-200 rounded-lg flex items-center justify-between"
                  >
                    <div>
                      <span className="font-mono text-brand-600">{log.action}</span>
                      <p className="text-slate-500 mt-0.5">By {log.actorEmail}</p>
                    </div>
                    <div className="text-right">
                      <Badge variant={log.result === 'SUCCESS' ? 'success' : 'danger'}>{log.result}</Badge>
                      <p className="text-2xs text-slate-400 mt-0.5">
                        {new Date(log.timestamp).toLocaleString()}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </StateWrapper>

      {/* Plan Upgrade / Downgrade Modal */}
      <Modal
        isOpen={isPlanModalOpen}
        onClose={() => setIsPlanModalOpen(false)}
        title={`Upgrade / Downgrade Plan — ${tenant?.displayName || 'Operator'}`}
      >
        <form onSubmit={handleSavePlan} className="space-y-4">
          {planSuccessMsg && (
            <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-xl text-emerald-800 text-xs font-semibold flex items-center space-x-2">
              <Check className="w-4 h-4 text-emerald-600 shrink-0" />
              <span>{planSuccessMsg}</span>
            </div>
          )}

          <div>
            <label className="text-xs font-semibold text-slate-700 block mb-1.5">Preset Platform Tiers</label>
            <div className="grid grid-cols-2 gap-2 text-xs">
              <button
                type="button"
                onClick={() => handleApplyPreset('Starter Tier', 1000, 1999)}
                className={`p-2.5 rounded-xl border text-left transition-all ${
                  planForm.planName === 'Starter Tier'
                    ? 'border-violet-600 bg-violet-50 text-violet-900 font-semibold'
                    : 'border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700'
                }`}
              >
                <div className="flex justify-between items-center">
                  <span>Starter</span>
                  <span className="font-mono font-semibold">₹1,999/m</span>
                </div>
                <span className="text-2xs text-slate-500 block">1,000 ONT Devices</span>
              </button>

              <button
                type="button"
                onClick={() => handleApplyPreset('Growth Tier', 5000, 4999)}
                className={`p-2.5 rounded-xl border text-left transition-all ${
                  planForm.planName === 'Growth Tier'
                    ? 'border-violet-600 bg-violet-50 text-violet-900 font-semibold'
                    : 'border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700'
                }`}
              >
                <div className="flex justify-between items-center">
                  <span>Growth</span>
                  <span className="font-mono font-semibold">₹4,999/m</span>
                </div>
                <span className="text-2xs text-slate-500 block">5,000 ONT Devices</span>
              </button>

              <button
                type="button"
                onClick={() => handleApplyPreset('Enterprise Pro', 25000, 14999)}
                className={`p-2.5 rounded-xl border text-left transition-all ${
                  planForm.planName === 'Enterprise Pro'
                    ? 'border-violet-600 bg-violet-50 text-violet-900 font-semibold'
                    : 'border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700'
                }`}
              >
                <div className="flex justify-between items-center">
                  <span>Enterprise</span>
                  <span className="font-mono font-semibold">₹14,999/m</span>
                </div>
                <span className="text-2xs text-slate-500 block">25,000 ONT Devices</span>
              </button>

              <button
                type="button"
                onClick={() => handleApplyPreset('Carrier Unlimited', 100000, 39999)}
                className={`p-2.5 rounded-xl border text-left transition-all ${
                  planForm.planName === 'Carrier Unlimited'
                    ? 'border-violet-600 bg-violet-50 text-violet-900 font-semibold'
                    : 'border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700'
                }`}
              >
                <div className="flex justify-between items-center">
                  <span>Carrier Pro</span>
                  <span className="font-mono font-semibold">₹39,999/m</span>
                </div>
                <span className="text-2xs text-slate-500 block">100,000 ONT Devices</span>
              </button>
            </div>
          </div>

          <div className="space-y-3 pt-2 border-t border-slate-200">
            <div>
              <label className="text-xs font-semibold text-slate-700 block mb-1">Plan Tier Name</label>
              <input
                type="text"
                value={planForm.planName}
                onChange={(e) => setPlanForm({ ...planForm, planName: e.target.value })}
                className="w-full text-xs p-2.5 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-violet-500"
                required
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-xs font-semibold text-slate-700 block mb-1">Max Devices (ONTs)</label>
                <input
                  type="number"
                  value={planForm.maxDevices}
                  onChange={(e) => setPlanForm({ ...planForm, maxDevices: parseInt(e.target.value, 10) || 1000 })}
                  className="w-full text-xs p-2.5 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-violet-500"
                  required
                />
              </div>

              <div>
                <label className="text-xs font-semibold text-slate-700 block mb-1">Customer limit</label>
                <input
                  type="number"
                  value={planForm.maxCustomers}
                  onChange={(e) => setPlanForm({ ...planForm, maxCustomers: parseInt(e.target.value, 10) || 1000 })}
                  className="w-full text-xs p-2.5 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-violet-500"
                  required
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-xs font-semibold text-slate-700 block mb-1">Monthly Billing Fee (₹)</label>
                <input
                  type="number"
                  value={planForm.monthlyFee}
                  onChange={(e) => setPlanForm({ ...planForm, monthlyFee: parseInt(e.target.value, 10) || 0 })}
                  className="w-full text-xs p-2.5 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-violet-500"
                  required
                />
              </div>

              <div>
                <label className="text-xs font-semibold text-slate-700 block mb-1">Billing Frequency</label>
                <select
                  value={planForm.billingCycle}
                  onChange={(e) => setPlanForm({ ...planForm, billingCycle: e.target.value as any })}
                  className="w-full text-xs p-2.5 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-violet-500 bg-white"
                >
                  <option value="monthly">Monthly</option>
                  <option value="quarterly">Quarterly</option>
                  <option value="annually">Annually</option>
                </select>
              </div>
            </div>
          </div>

          <div className="flex justify-end space-x-2 pt-3 border-t border-slate-200">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setIsPlanModalOpen(false)}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              size="sm"
              isLoading={isSavingPlan}
              className="bg-violet-600 hover:bg-violet-500 text-white font-semibold"
            >
              Save & Apply Plan Changes
            </Button>
          </div>
        </form>
      </Modal>
    </Shell>
  );
};
