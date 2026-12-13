import React, { useEffect, useState } from 'react';
import { useParams, Link } from 'react-router-dom';
import {
  PhoneCall,
  User,
  Radio,
  Wifi,
  MapPin,
  CalendarClock,
  CreditCard,
  MessageSquare,
  Ticket,
  Wrench,
  Shield,
  RefreshCw,
  Power,
  RotateCcw,
  Zap,
  Activity,
  AlertTriangle,
  CheckCircle2,
  Clock,
  Download,
  Eye,
  EyeOff,
  Send,
  Plus,
  ArrowRight,
  Sparkles,
  Server,
  Layers,
  ChevronRight,
  TrendingUp,
  FileText,
  Camera,
  Trash2,
  ExternalLink,
  Search,
  Filter,
  Laptop,
  Smartphone,
  Globe,
  Network,
  HardDrive,
  Copy,
  Check,
  Edit3,
  Pause,
  Play,
} from 'lucide-react';
import { Shell } from '../../components/layout/Shell.js';
import { StateWrapper } from '../../components/ui/StateWrapper.js';
import { Card } from '../../components/ui/Card.js';
import { Button } from '../../components/ui/Button.js';
import { Badge } from '../../components/ui/Badge.js';
import { Modal } from '../../components/ui/Modal.js';
import { api } from '../../services/api.js';

export const Customer360: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const [data, setData] = useState<any>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<
    'cockpit' | 'fiber' | 'optical' | 'assets' | 'documents' | 'timeline' | 'whatsapp' | 'tickets' | 'billing' | 'reports'
  >('cockpit');

  // Security & PII Unmasking
  const [isUnmasked, setIsUnmasked] = useState(false);
  const [showWifiDirect, setShowWifiDirect] = useState<{ [band: string]: boolean }>({});
  const [copiedWifiKey, setCopiedWifiKey] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  // Modals State
  const [isTicketModalOpen, setIsTicketModalOpen] = useState(false);
  const [ticketForm, setTicketForm] = useState({ title: '', category: 'NO_INTERNET', priority: 'high', description: '' });

  const [isRenewModalOpen, setIsRenewModalOpen] = useState(false);
  const [renewForm, setRenewForm] = useState({ validityDays: 30, paymentAmount: 699, paymentMode: 'CASH', paymentReference: '' });
  const [isGeneratingInvoice, setIsGeneratingInvoice] = useState(false);

  const [isWhatsAppModalOpen, setIsWhatsAppModalOpen] = useState(false);
  const [whatsAppForm, setWhatsAppForm] = useState({ eventType: 'PAYMENT_RECEIVED', message: '' });

  const [isDocModalOpen, setIsDocModalOpen] = useState(false);
  const [docForm, setDocForm] = useState({
    name: 'Customer Premise ONT Installation',
    category: 'INSTALLATION_PHOTO',
    url: 'https://images.unsplash.com/photo-1558494949-ef010cbdcc31?w=800&auto=format&fit=crop&q=60',
  });

  const [isAssetModalOpen, setIsAssetModalOpen] = useState(false);
  const [assetForm, setAssetForm] = useState({
    category: 'ONT',
    serialNumber: '',
    brand: 'Genexis',
    modelName: 'Titanium-2122A',
  });

  // Timeline Filter
  const [timelineFilter, setTimelineFilter] = useState('ALL');

  // Document Lightbox
  const [selectedPhoto, setSelectedPhoto] = useState<string | null>(null);

  // Action Loading
  const [actionLoading, setActionLoading] = useState(false);
  const [clientSearch, setClientSearch] = useState('');
  const [isRefreshingOnt, setIsRefreshingOnt] = useState(false);
  const [isBindModalOpen, setIsBindModalOpen] = useState(false);
  const [bindMacOrSerial, setBindMacOrSerial] = useState('');
  const [bindLoading, setBindLoading] = useState(false);
  const [healthCheck, setHealthCheck] = useState<any>(null);
  const [blockingClientMac, setBlockingClientMac] = useState<string | null>(null);
  const [isEditWanModalOpen, setIsEditWanModalOpen] = useState(false);
  const [editWanSubmitting, setEditWanSubmitting] = useState(false);
  const [editWanForm, setEditWanForm] = useState({
    profileId: '',
    name: '',
    connectionType: 'PPPoE',
    pppoeUsername: '',
    pppoePassword: '',
    vlanId: '100',
    vlanEnabled: true,
    natEnabled: true,
    mtu: '1492',
    primaryDns: '',
    secondaryDns: '',
    ipAddress: '',
    subnetMask: '',
    gateway: '',
  });

  const handleOpenEditWan = (wanProf: any) => {
    const resolvedVlan = wanProf?.vlanId ?? data?.wanCredentials?.vlanId ?? data?.device?.wanVlan ?? data?.customer?.wanConfig?.vlanId;
    const isTagged = resolvedVlan != null && Number(resolvedVlan) > 0 && wanProf?.vlanMode !== 'UNTAG' && wanProf?.vlanMode !== 'TRANSPARENT' && (wanProf ? (wanProf.vlanEnabled !== false || wanProf.vlanMode === 'TAG' || Number(resolvedVlan) > 0) : true);
    setEditWanForm({
      profileId: wanProf?._id || '',
      name: wanProf?.name || 'INTERNET_PPPoE',
      connectionType: wanProf?.connectionType || 'PPPoE',
      pppoeUsername: wanProf?.pppoeUsername || data?.wanCredentials?.pppoeUsername || data?.device?.pppoeUsername || data?.customer?.wanConfig?.pppoeUsername || '',
      pppoePassword: wanProf?.pppoePassword || data?.wanCredentials?.pppoePassword || data?.customer?.wanConfig?.pppoePassword || '',
      vlanId: resolvedVlan != null && Number(resolvedVlan) > 0 ? String(resolvedVlan) : '100',
      vlanEnabled: isTagged,
      natEnabled: wanProf?.natEnabled !== false,
      mtu: String(wanProf?.mtu || (wanProf?.connectionType === 'PPPoE' ? 1492 : 1500)),
      primaryDns: wanProf?.primaryDns || data?.customer?.wanConfig?.dnsPrimary || '',
      secondaryDns: wanProf?.secondaryDns || data?.customer?.wanConfig?.dnsSecondary || '',
      ipAddress: wanProf?.ipAddress || '',
      subnetMask: wanProf?.subnetMask || '',
      gateway: wanProf?.gateway || '',
    });
    setIsEditWanModalOpen(true);
  };

  const handleSaveWanEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!data?.device?._id) return;
    setEditWanSubmitting(true);
    try {
      const payload: any = {
        name: editWanForm.name.trim() || 'INTERNET_PPPoE',
        connectionType: editWanForm.connectionType,
        vlanMode: editWanForm.vlanEnabled ? 'TAG' : 'UNTAG',
        vlanEnabled: editWanForm.vlanEnabled,
        vlanId: editWanForm.vlanEnabled && editWanForm.vlanId ? Number(editWanForm.vlanId) : undefined,
        natEnabled: editWanForm.connectionType === 'Bridge' ? false : editWanForm.natEnabled,
        mtu: Number(editWanForm.mtu) || 1492,
        primaryDns: editWanForm.primaryDns.trim(),
        secondaryDns: editWanForm.secondaryDns.trim(),
        pppoeUsername: editWanForm.pppoeUsername.trim(),
      };
      if (editWanForm.pppoePassword) payload.pppoePassword = editWanForm.pppoePassword;
      if (editWanForm.connectionType === 'Static') {
        payload.ipAddress = editWanForm.ipAddress.trim();
        payload.subnetMask = editWanForm.subnetMask.trim();
        payload.gateway = editWanForm.gateway.trim();
      }
      const res: any = editWanForm.profileId
        ? await api.updateWanProfile(data.device._id, editWanForm.profileId, payload)
        : await api.put(`/operator/devices/${data.device._id}/wan`, payload);
      if (res?.success) {
        setIsEditWanModalOpen(false);
        setFeedback({ type: 'success', message: res.message || 'WAN configuration queued for TR-069 push.' });
        await fetch360Data(true);
      } else {
        setFeedback({ type: 'error', message: res?.error || 'Failed to save WAN settings' });
      }
    } catch (err: any) {
      setFeedback({ type: 'error', message: err.message || 'Failed to update WAN profile' });
    } finally {
      setEditWanSubmitting(false);
    }
  };

  const handleToggleClientBlock = async (mac: string, currentlyBlocked: boolean) => {
    if (!data?.device?._id || !mac) return;
    setBlockingClientMac(mac);
    try {
      const res: any = await api.blockDeviceClient(data.device._id, mac, !currentlyBlocked);
      if (res?.success) {
        setFeedback({
          type: 'success',
          message: !currentlyBlocked ? `Paused network access for ${mac}` : `Restored network access for ${mac}`,
        });
        await fetch360Data(true);
      } else {
        setFeedback({ type: 'error', message: res?.error || 'Failed to toggle client access' });
      }
    } catch (err: any) {
      setFeedback({ type: 'error', message: err.message || 'Error updating client access rule' });
    } finally {
      setBlockingClientMac(null);
    }
  };

  const handleRefreshOntLive = async () => {
    if (!data?.device?._id) return;
    setIsRefreshingOnt(true);
    try {
      await api.post(`/operator/devices/${data.device._id}/poll-live`);
      setFeedback({ type: 'success', message: 'Requested real-time telemetry and connected devices from ONT via TR-069.' });
      setTimeout(async () => {
        await fetch360Data();
        setIsRefreshingOnt(false);
      }, 2500);
    } catch (err: any) {
      setFeedback({ type: 'error', message: err.response?.data?.error || 'Failed to dispatch live ONT poll' });
      setIsRefreshingOnt(false);
    }
  };

  const fetch360Data = async (silent = false) => {
    if (!id) return;
    if (!silent) setIsLoading(true);
    setError(null);
    try {
      const res: any = await api.getCustomer360(id);
      if (!silent) setIsLoading(false);
      if (res.success && res.data) {
        setData(res.data);
        if (res.data.customer?.servicePlan?.price) {
          setRenewForm((prev) => ({ ...prev, paymentAmount: res.data.customer.servicePlan.price }));
        }
      } else {
        if (!silent) setError(res.error || 'Failed to load customer details');
      }
    } catch (err: any) {
      if (!silent) {
        setIsLoading(false);
        setError(err.message || 'Error fetching customer data');
      }
    }
  };

  useEffect(() => {
    fetch360Data(Boolean(data));
    if (id) {
      api.getCustomerHealthCheck(id).then((hcRes) => {
        if (hcRes?.success) setHealthCheck(hcRes);
      }).catch(() => {});
    }
  }, [id]);

  // Actions
  const handleToggleUnmask = async () => {
    if (!isUnmasked && id) {
      try {
        await api.logCustomerUnmaskAudit(id, 'PPPOE_PASSWORD_AND_DOCUMENTS');
      } catch {}
    }
    setIsUnmasked(!isUnmasked);
  };

  const handleSummonOnt = async () => {
    if (!data?.device?._id) return alert('No ONT bound to this customer.');
    setActionLoading(true);
    try {
      await api.summonDevice(data.device._id);
      setFeedback({ type: 'success', message: 'TR-069 Connection Request dispatched to ONT successfully!' });
      fetch360Data();
    } catch (err: any) {
      setFeedback({ type: 'error', message: err.message || 'Failed to poll ONT' });
    } finally {
      setActionLoading(false);
    }
  };

  const handleRebootOnt = async () => {
    if (!data?.device?._id) return alert('No ONT bound to this customer.');
    if (!confirm(`Are you sure you want to reboot ONT ${data.device.serialNumber}?`)) return;
    setActionLoading(true);
    try {
      await api.rebootDevice(data.device._id);
      setFeedback({ type: 'success', message: `Reboot command sent to ONT ${data.device.serialNumber}` });
      fetch360Data();
    } catch (err: any) {
      setFeedback({ type: 'error', message: err.message || 'Failed to reboot ONT' });
    } finally {
      setActionLoading(false);
    }
  };

  const handleCreateTicket = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!id) return;
    try {
      await api.createOperatorCustomerTicket(id, ticketForm);
      setIsTicketModalOpen(false);
      setFeedback({ type: 'success', message: 'Support ticket logged and assigned successfully!' });
      fetch360Data();
    } catch (err: any) {
      alert('Error creating ticket: ' + err.message);
    }
  };

  const handleRenewPlan = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!id) return;
    try {
      await api.renewCustomerPlan(id, renewForm);
      setIsRenewModalOpen(false);
      setFeedback({ type: 'success', message: 'Plan renewed and payment recorded successfully!' });
      fetch360Data();
    } catch (err: any) {
      alert('Error renewing plan: ' + err.message);
    }
  };

  const handleGenerateInvoice = async () => {
    if (!id) return;
    setIsGeneratingInvoice(true);
    try {
      const res: any = await api.generateInvoice({ customerId: id });
      if (res?.success) {
        setFeedback({
          type: 'success',
          message: `Tax invoice ${res.invoice?.invoiceNumber || ''} generated successfully!`,
        });
        fetch360Data();
      } else {
        setFeedback({ type: 'error', message: res?.error || 'Failed to generate invoice' });
      }
    } catch (err: any) {
      setFeedback({ type: 'error', message: err?.message || 'Error generating invoice' });
    } finally {
      setIsGeneratingInvoice(false);
    }
  };

  const handleSendWhatsApp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!id) return;
    try {
      await api.retriggerPlanNotification(id, whatsAppForm.eventType);
      setIsWhatsAppModalOpen(false);
      setFeedback({ type: 'success', message: `WhatsApp alert (${whatsAppForm.eventType}) dispatched!` });
      fetch360Data();
    } catch (err: any) {
      alert('Error dispatching WhatsApp: ' + err.message);
    }
  };

  const handleUploadDocument = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!id) return;
    try {
      await api.uploadCustomerDocument(id, docForm);
      setIsDocModalOpen(false);
      setFeedback({ type: 'success', message: 'Document uploaded to subscriber vault successfully!' });
      fetch360Data();
    } catch (err: any) {
      alert('Upload error: ' + err.message);
    }
  };

  const handleDeleteDocument = async (docId: string) => {
    if (!id || !confirm('Are you sure you want to delete this document?')) return;
    try {
      await api.deleteCustomerDocument(id, docId);
      setFeedback({ type: 'success', message: 'Document deleted successfully.' });
      fetch360Data();
    } catch (err: any) {
      alert('Delete error: ' + err.message);
    }
  };

  const handleAssignAsset = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!id) return;
    try {
      await api.assignCustomerAsset(id, assetForm);
      setIsAssetModalOpen(false);
      setFeedback({ type: 'success', message: 'Hardware asset assigned to subscriber successfully!' });
      fetch360Data();
    } catch (err: any) {
      alert('Asset assign error: ' + err.message);
    }
  };

  const handleBindDevice = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!id || !bindMacOrSerial.trim()) return;
    setBindLoading(true);
    try {
      const input = bindMacOrSerial.trim();
      const isMac = input.includes(':') || input.includes('-') || input.length === 12;
      const res: any = await api.bindCustomerDevice(id, isMac ? { macAddress: input } : { serialNumber: input });
      if (res.success) {
        setFeedback({ type: 'success', message: res.message || 'ONT router successfully bound to subscriber!' });
        setIsBindModalOpen(false);
        setBindMacOrSerial('');
        await fetch360Data();
      } else {
        setFeedback({ type: 'error', message: res.error || 'Failed to bind device' });
      }
    } catch (err: any) {
      setFeedback({ type: 'error', message: err.message || 'Error binding device' });
    } finally {
      setBindLoading(false);
    }
  };

  const handleUnbindDevice = async () => {
    if (!id || !confirm('Are you sure you want to unbind the current ONT router from this customer?')) return;
    setActionLoading(true);
    try {
      const res: any = await api.unbindCustomerDevice(id);
      if (res.success) {
        setFeedback({ type: 'success', message: 'Current ONT unlinked successfully. You may now assign a new router.' });
        await fetch360Data();
      } else {
        setFeedback({ type: 'error', message: res.error || 'Failed to unbind device' });
      }
    } catch (err: any) {
      setFeedback({ type: 'error', message: err.message || 'Error unbinding device' });
    } finally {
      setActionLoading(false);
    }
  };

  const customer = data?.customer;
  const device = data?.device;
  const plan = customer?.servicePlan;
  const reports = data?.operationalReports;
  const assets = data?.assignedAssets;

  // Expiry Calculations
  let remainingDays = 0;
  let isExpired = false;
  if (plan?.endDate) {
    const end = new Date(plan.endDate).getTime();
    remainingDays = Math.ceil((end - Date.now()) / 86400000);
    isExpired = remainingDays <= 0;
  }

  // Optical Signal Gauge Color
  const rxPower = device?.currentRxPowerDbm != null ? Number(device.currentRxPowerDbm) : null;
  const opticalColor =
    rxPower == null ? 'text-slate-400' : rxPower >= -20 ? 'text-emerald-600' : rxPower >= -24 ? 'text-sky-600' : rxPower >= -27 ? 'text-amber-600' : 'text-rose-600';

  const filteredTimeline = (data?.timeline || []).filter((item: any) => {
    if (timelineFilter === 'ALL') return true;
    return item.type === timelineFilter;
  });

  return (
    <Shell
      portalType="operator"
      title="Customer Operations Workspace"
      breadcrumbs={[{ label: 'Customers', href: '/operator/customers' }, { label: customer?.fullName || 'Customer Profile' }]}
    >
      <StateWrapper isLoading={isLoading && !data} hasData={Boolean(data)} error={error} onRetry={() => fetch360Data(false)}>
        <div className="space-y-5 max-w-7xl mx-auto pb-16 font-sans">
          {/* TOP QUICK ACTION TOOLBAR */}
          <div className="p-3 bg-white border border-slate-200 rounded-2xl shadow-xs flex flex-wrap items-center justify-between gap-2.5">
            <div className="flex items-center space-x-2">
              <div className="w-8 h-8 rounded-lg bg-sky-600 text-white flex items-center justify-center font-bold text-xs shadow-xs">
                <PhoneCall className="w-4 h-4" />
              </div>
              <div>
                <span className="text-[10px] font-bold uppercase text-slate-400 tracking-wider block">Support Cockpit</span>
                <span className="text-xs font-black text-slate-900">{customer?.fullName} ({customer?.accountNumber})</span>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <Button
                size="sm"
                variant="outline"
                onClick={handleSummonOnt}
                disabled={actionLoading || !device}
                className="h-7 text-xs font-bold text-sky-700 bg-sky-50 border-sky-200 hover:bg-sky-100"
              >
                <RefreshCw className="w-3 h-3 mr-1" />
                Poll ONT
              </Button>

              <Button
                size="sm"
                variant="outline"
                onClick={() => setIsBindModalOpen(true)}
                className="h-7 text-xs font-bold text-indigo-700 bg-indigo-50 border-indigo-200 hover:bg-indigo-100"
              >
                <Radio className="w-3 h-3 mr-1" />
                {device ? 'Swap / Rebind ONT' : 'Bind ONT (MAC/Serial)'}
              </Button>

              <Button
                size="sm"
                variant="outline"
                onClick={handleRebootOnt}
                disabled={actionLoading || !device}
                className="h-7 text-xs font-bold text-rose-700 bg-rose-50 border-rose-200 hover:bg-rose-100"
              >
                <RotateCcw className="w-3 h-3 mr-1" />
                Reboot ONT
              </Button>

              <Button
                size="sm"
                onClick={() => setIsRenewModalOpen(true)}
                className="h-7 text-xs font-bold bg-emerald-600 hover:bg-emerald-700 text-white shadow-xs"
              >
                <CreditCard className="w-3 h-3 mr-1" />
                Renew Plan
              </Button>

              <Button
                size="sm"
                variant="outline"
                onClick={() => setIsWhatsAppModalOpen(true)}
                className="h-7 text-xs font-bold text-emerald-800 bg-emerald-50 border-emerald-200 hover:bg-emerald-100"
              >
                <MessageSquare className="w-3 h-3 mr-1" />
                WhatsApp Ping
              </Button>

              <Button
                size="sm"
                variant="outline"
                onClick={() => setIsTicketModalOpen(true)}
                className="h-7 text-xs font-bold text-amber-800 bg-amber-50 border-amber-200 hover:bg-amber-100"
              >
                <Ticket className="w-3 h-3 mr-1" />
                Log Ticket
              </Button>

              <Button
                size="sm"
                variant="outline"
                onClick={() => setIsDocModalOpen(true)}
                className="h-7 text-xs font-bold text-indigo-700 bg-indigo-50 border-indigo-200 hover:bg-indigo-100"
              >
                <Camera className="w-3 h-3 mr-1" />
                Add Photo/Doc
              </Button>

              <Button
                size="sm"
                variant="outline"
                onClick={handleToggleUnmask}
                className="h-7 text-xs font-bold text-slate-700 bg-slate-100 border-slate-300 hover:bg-slate-200"
              >
                {isUnmasked ? <EyeOff className="w-3 h-3 mr-1" /> : <Eye className="w-3 h-3 mr-1" />}
                {isUnmasked ? 'Mask PII' : 'Unmask PII'}
              </Button>
            </div>
          </div>

          {feedback && (
            <div
              className={`p-3 rounded-xl flex items-center justify-between border text-xs ${
                feedback.type === 'success' ? 'bg-emerald-50 text-emerald-800 border-emerald-200' : 'bg-rose-50 text-rose-800 border-rose-200'
              }`}
            >
              <div className="flex items-center space-x-2">
                {feedback.type === 'success' ? <CheckCircle2 className="w-4 h-4 text-emerald-600" /> : <AlertTriangle className="w-4 h-4 text-rose-600" />}
                <span className="font-medium">{feedback.message}</span>
              </div>
              <button onClick={() => setFeedback(null)} className="underline font-mono text-[11px]">Dismiss</button>
            </div>
          )}

          {/* TOP VITALS SUMMARY CARD (Enterprise Light) */}
          <Card className="p-5 bg-white border border-[#E2E8F0] text-[#0F172A] rounded-xl shadow-[0_1px_3px_rgba(15,23,42,0.05)] space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
              {/* Subscriber Info */}
              <div className="space-y-1 md:border-r border-[#EEF2F7] pr-3">
                <span className="text-[10px] uppercase font-bold text-[#2563EB] tracking-wider">Subscriber Identity</span>
                <h2 className="text-lg font-bold text-[#0F172A] truncate">{customer?.fullName}</h2>
                <div className="text-xs font-mono text-[#475569] space-y-0.5">
                  <p>Acc #: {customer?.accountNumber}</p>
                  <p>Phone: {customer?.phone}</p>
                  <p className="truncate">Area: {customer?.address?.area}, {customer?.address?.city}</p>
                </div>
              </div>

              {/* Plan & Expiry */}
              <div className="space-y-1 md:border-r border-[#EEF2F7] pr-3">
                <span className="text-[10px] uppercase font-bold text-[#10B981] tracking-wider">Subscribed Plan</span>
                <h3 className="text-sm font-bold text-[#0F172A] truncate">{plan?.name}</h3>
                <div className="flex items-baseline space-x-2">
                  <span className="text-2xl font-bold font-mono text-[#047857] tabular-nums">₹{plan?.price || plan?.monthlyFee}</span>
                  <span className="text-xs text-[#64748B]">/mo</span>
                </div>
                <div className="flex items-center space-x-2 text-xs font-mono">
                  <Badge variant={isExpired ? 'danger' : remainingDays <= 3 ? 'warning' : 'success'} className="text-[10px]">
                    {isExpired ? `Expired (${Math.abs(remainingDays)}d ago)` : `${remainingDays} Days Left`}
                  </Badge>
                  <span className="text-[#64748B] text-[11px]">
                    Exp: {plan?.endDate ? new Date(plan.endDate).toLocaleDateString() : 'N/A'}
                  </span>
                </div>
              </div>

              {/* Live Optical Signal */}
              <div className="space-y-1 md:border-r border-[#EEF2F7] pr-3">
                <span className="text-[10px] uppercase font-bold text-[#2563EB] tracking-wider">Live Optical Power</span>
                <div className="flex items-baseline space-x-2">
                  <span className={`text-2xl font-bold font-mono tabular-nums ${rxPower == null ? 'text-[#64748B]' : rxPower < -27 ? 'text-[#EF4444]' : rxPower < -24.5 ? 'text-[#F59E0B]' : 'text-[#047857]'}`}>
                    {rxPower != null ? `${rxPower.toFixed(2)} dBm` : 'N/A'}
                  </span>
                  <Badge variant={device?.status === 'online' ? 'success' : 'neutral'} className="text-[10px]">
                    {device?.status === 'online' ? 'TR-069 Online' : 'Offline'}
                  </Badge>
                </div>
                <div className="text-[11px] text-[#64748B] font-mono space-y-0.5">
                  <p>TX Power: {device?.currentTxPowerDbm != null ? `${device.currentTxPowerDbm} dBm` : 'N/A'}</p>
                  <p>Serial: {device?.serialNumber || 'No ONT Bound'}</p>
                </div>
              </div>

              {/* WAN & PPPoE */}
              {(() => {
                const customerInternetWan = (device?.wanProfiles || []).find((p: any) => {
                  const svc = `${p.name || ''} ${p.serviceType || ''} ${p.bearerService || ''}`.toUpperCase();
                  const isMgmtOnly = (/TR069|MGMT/.test(svc) || p.isProtected) && !/INTERNET/.test(svc);
                  return !isMgmtOnly && (p.bearerService === 'INTERNET' || p.serviceType === 'INTERNET' || p.connectionType === 'PPPoE' || /INTERNET/i.test(p.name || ''));
                }) || (device?.wanProfiles || []).find((p: any) => !p.isProtected && p.serviceType !== 'TR069') || device?.wanProfiles?.[0];
                const resolvedVlan = customerInternetWan?.vlanId || data?.wanCredentials?.vlanId || device?.wanVlan || customer?.wanConfig?.vlanId || null;
                const isUntagged = customerInternetWan
                  ? (customerInternetWan.vlanMode === 'UNTAG' && !resolvedVlan)
                  : (customer?.wanConfig?.vlanMode === 'UNTAG' && !resolvedVlan);
                const resolvedPass = data?.wanCredentials?.pppoePassword || customerInternetWan?.pppoePassword || customer?.wanConfig?.pppoePassword || device?.pppoePassword || '';

                return (
                  <div className="space-y-1">
                    <span className="text-[10px] uppercase font-bold text-[#8B5CF6] tracking-wider">WAN &amp; IP Session</span>
                    <p className="text-xs font-mono font-bold text-[#0F172A] truncate">
                      {customerInternetWan?.pppoeUsername || data?.wanCredentials?.pppoeUsername || customerInternetWan?.username || device?.pppoeUsername || customer?.wanConfig?.pppoeUsername || `${customer?.accountNumber?.toLowerCase()}@isp`}
                    </p>
                    <div className="text-[11px] text-[#475569] font-mono space-y-0.5">
                      <p>PPPoE Pass: {isUnmasked ? (resolvedPass || 'Not Reported by CPE') : '••••••••'}</p>
                      <p>VLAN: {!isUntagged && resolvedVlan ? `${resolvedVlan} (Tagged)` : 'Untagged'} • IP: {customerInternetWan?.ipAddress || device?.externalIpAddress || 'No IP Assigned'}</p>
                    </div>
                  </div>
                );
              })()}
            </div>
          </Card>

          {/* HYBRIDNET-STYLE HEALTH SCORE + SIDE-BY-SIDE OLT VS TR-069 OPTICS + PON NEIGHBOURS */}
          {healthCheck && (
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
              {/* Health Score (0-100) */}
              <Card>
                <div className="flex items-center justify-between mb-2">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">Subscriber Health Score</span>
                  <Badge variant={healthCheck.healthScore >= 80 ? 'success' : healthCheck.healthScore >= 50 ? 'warning' : 'danger'}>
                    {healthCheck.healthScore}/100 • {healthCheck.grade}
                  </Badge>
                </div>
                <div className="space-y-1.5">
                  {(healthCheck.checks || []).map((c: any, idx: number) => (
                    <div key={idx} className="flex items-center justify-between text-xs py-1 border-b border-slate-100 last:border-0">
                      <span className="flex items-center gap-1.5 text-slate-700 font-medium">
                        <span className={`w-2 h-2 rounded-full ${c.ok ? 'bg-emerald-500' : 'bg-rose-500'}`} />
                        {c.label}
                      </span>
                      <span className="text-[11px] font-mono text-slate-500 truncate max-w-[160px]">{c.detail}</span>
                    </div>
                  ))}
                </div>
              </Card>

              {/* Side-by-Side OLT SNMP vs TR-069 Optics */}
              <Card>
                <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 block mb-2">
                  Side-by-Side Optics (OLT vs TR-069)
                </span>
                <div className="grid grid-cols-2 gap-2.5 text-xs">
                  <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200">
                    <p className="text-[10px] font-bold uppercase text-purple-600 mb-1">OLT (SNMP)</p>
                    {healthCheck.oltOptics ? (
                      <>
                        <p className="font-bold text-slate-900">{healthCheck.oltOptics.oltName}</p>
                        <p className="text-[11px] font-mono text-slate-600">PON: {healthCheck.oltOptics.ponPort}</p>
                        <p className="text-[11px] font-mono text-slate-800 mt-1">
                          Rx: {healthCheck.oltOptics.rxPowerDbm ?? 'N/A'} dBm
                        </p>
                        <p className="text-[11px] font-mono text-slate-600">
                          Tx: {healthCheck.oltOptics.txPowerDbm ?? 'N/A'} dBm
                        </p>
                      </>
                    ) : (
                      <p className="text-[11px] text-slate-400">Not matched on OLT</p>
                    )}
                  </div>
                  <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200">
                    <p className="text-[10px] font-bold uppercase text-blue-600 mb-1">TR-069 (ACS)</p>
                    {healthCheck.tr069Optics ? (
                      <>
                        <p className="font-mono font-bold text-slate-900 truncate">{healthCheck.tr069Optics.serialNumber}</p>
                        <p className="text-[11px] font-mono text-slate-600">Status: {healthCheck.tr069Optics.status}</p>
                        <p className="text-[11px] font-mono text-slate-800 mt-1">
                          Rx: {healthCheck.tr069Optics.rxPowerDbm ?? 'N/A'} dBm
                        </p>
                        <p className="text-[11px] font-mono text-slate-600">
                          Tx: {healthCheck.tr069Optics.txPowerDbm ?? 'N/A'} dBm
                        </p>
                      </>
                    ) : (
                      <p className="text-[11px] text-slate-400">No ONT bound</p>
                    )}
                  </div>
                </div>
              </Card>

              {/* PON Neighbours */}
              <Card>
                <div className="flex items-center justify-between mb-2">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">PON Neighbours</span>
                  <span className="text-[11px] font-mono text-slate-500">
                    {(healthCheck.ponNeighbours || []).length} ONU(s)
                  </span>
                </div>
                {(healthCheck.ponNeighbours || []).length === 0 ? (
                  <p className="text-xs text-slate-400 py-4 text-center">No sibling ONUs matched on same PON port.</p>
                ) : (
                  <div className="max-h-[150px] overflow-y-auto space-y-1.5 pr-1">
                    {healthCheck.ponNeighbours.map((n: any, idx: number) => (
                      <div
                        key={idx}
                        className={`flex items-center justify-between px-2.5 py-1.5 rounded-lg text-[11px] border ${
                          n.isCurrent ? 'bg-blue-50 border-blue-200 font-bold' : 'bg-slate-50 border-slate-200'
                        }`}
                      >
                        <span className="font-mono text-slate-800 truncate max-w-[130px]">
                          {n.serialNumber} {n.isCurrent ? '(This)' : ''}
                        </span>
                        <div className="flex items-center gap-2">
                          <span className="font-mono text-slate-600">{n.rxPowerDbm !== null ? `${n.rxPowerDbm} dBm` : '—'}</span>
                          <span className={`w-2 h-2 rounded-full ${n.status === 'online' ? 'bg-emerald-500' : 'bg-rose-500'}`} />
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </Card>
            </div>
          )}

          {/* 10 NAVIGATION TABS */}
          <div className="flex items-center space-x-1 border-b border-slate-200 overflow-x-auto pb-0.5 scrollbar-thin text-xs">
            {[
              { id: 'cockpit', label: 'Call Cockpit', icon: PhoneCall },
              { id: 'fiber', label: 'Fiber GIS Route', icon: MapPin },
              { id: 'optical', label: 'Optical & WAN', icon: Radio },
              { id: 'assets', label: `Assigned Assets (${assets?.warehouseItems?.length || 0})`, icon: Layers },
              { id: 'documents', label: `Documents (${data?.documents?.length || 0})`, icon: FileText },
              { id: 'timeline', label: `Timeline (${data?.timeline?.length || 0})`, icon: Clock },
              { id: 'whatsapp', label: `WhatsApp Logs (${data?.messageHistory?.length || 0})`, icon: MessageSquare },
              { id: 'tickets', label: `Tickets (${data?.openTickets?.length || 0})`, icon: Ticket },
              { id: 'billing', label: `Invoices (${data?.billingHistory?.length || 0})`, icon: CreditCard },
              { id: 'reports', label: 'Subscriber Reports', icon: TrendingUp },
            ].map((tab) => {
              const Icon = tab.icon;
              const isActive = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  onClick={() => setActiveTab(tab.id as any)}
                  className={`flex items-center space-x-1.5 px-3 py-2 rounded-t-xl font-bold whitespace-nowrap transition-all ${
                    isActive
                      ? 'bg-white border-t-2 border-sky-600 text-sky-700 shadow-xs border-x border-slate-200 -mb-px'
                      : 'text-slate-500 hover:text-slate-900 hover:bg-slate-100/60'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </div>

          {/* TAB 1: CALL COCKPIT */}
          {activeTab === 'cockpit' && (
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
              {/* AI Diagnostic Brief */}
              <Card className="p-5 bg-white border border-[#E2E8F0] rounded-xl shadow-[0_1px_3px_rgba(15,23,42,0.05)] space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-bold uppercase text-sky-900 tracking-wider flex items-center">
                    <Sparkles className="w-4 h-4 mr-1.5 text-sky-600" />
                    AI Support Diagnostics
                  </h3>
                  <Badge variant={data?.aiDiagnosticBrief?.healthScore >= 80 ? 'success' : 'warning'}>
                    Score: {data?.aiDiagnosticBrief?.healthScore || 100}/100
                  </Badge>
                </div>

                <div className="space-y-2">
                  <p className="text-xs font-bold text-slate-800">Root Cause Analysis:</p>
                  <ul className="space-y-1.5">
                    {(data?.aiDiagnosticBrief?.insights || []).map((ins: string, idx: number) => (
                      <li key={idx} className="text-xs text-slate-700 flex items-start space-x-2 bg-white/80 p-2 rounded-lg border border-sky-100">
                        <CheckCircle2 className="w-3.5 h-3.5 text-sky-600 shrink-0 mt-0.5" />
                        <span>{ins}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <div className="space-y-2 pt-1">
                  <p className="text-xs font-bold text-slate-800">Recommended Support Steps:</p>
                  <ul className="space-y-1.5">
                    {(data?.aiDiagnosticBrief?.suggestedActions || []).map((act: string, idx: number) => (
                      <li key={idx} className="text-xs text-slate-800 font-semibold flex items-start space-x-2 bg-white p-2 rounded-lg border border-sky-200">
                        <Zap className="w-3.5 h-3.5 text-amber-500 shrink-0 mt-0.5" />
                        <span>{act}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              </Card>

              {/* Live Device Telemetry */}
              <Card className="p-5 border border-slate-200 bg-white rounded-2xl shadow-xs space-y-3">
                <h3 className="text-xs font-bold uppercase text-slate-800 tracking-wider flex items-center">
                  <Radio className="w-3.5 h-3.5 mr-1.5 text-sky-600" />
                  CPE Hardware Diagnostics
                </h3>

                <div className="space-y-2 text-xs font-mono">
                  <div className="flex justify-between p-2 bg-slate-50 rounded-lg">
                    <span className="text-slate-500 font-sans">Device Model:</span>
                    <span className="font-bold text-slate-900">{`${device?.vendor || ''} ${device?.modelName || ''}`.trim() || 'No ONT Bound'}</span>
                  </div>
                  <div className="flex justify-between p-2 bg-slate-50 rounded-lg">
                    <span className="text-slate-500 font-sans">Serial Number:</span>
                    <span className="font-bold text-slate-900">{device?.serialNumber || 'N/A'}</span>
                  </div>
                  <div className="flex justify-between items-center p-2 bg-slate-50 rounded-lg">
                    <span className="text-slate-500 font-sans">MAC Address:</span>
                    <div className="flex items-center space-x-2">
                      <span className="font-bold text-slate-900">{device?.macAddress || 'N/A'}</span>
                      {device && (
                        <button
                          type="button"
                          onClick={handleUnbindDevice}
                          className="text-[10px] text-rose-600 hover:text-rose-800 font-bold px-1.5 py-0.5 rounded bg-rose-50 border border-rose-200 transition"
                          title="Unbind this ONT router from subscriber"
                        >
                          Unbind MAC
                        </button>
                      )}
                    </div>
                  </div>
                  <div className="flex justify-between p-2 bg-slate-50 rounded-lg">
                    <span className="text-slate-500 font-sans">Firmware Version:</span>
                    <span className="font-bold text-slate-900">{device?.softwareVersion || 'N/A'}</span>
                  </div>
                  <div className="p-2.5 bg-slate-50 rounded-lg space-y-1">
                    <div className="flex justify-between items-center">
                      <span className="text-slate-500 font-sans">Wi-Fi 2.4 GHz:</span>
                      <span className="font-bold text-slate-900">
                        {device?.wifi24?.ssid || 'N/A'} {device?.wifi24?.channel ? `(Ch ${device.wifi24.channel})` : ''} {device?.wifi24?.enabled !== false ? '• Active' : '• Disabled'}
                      </span>
                    </div>
                    <div className="flex justify-between items-center text-[11px] text-slate-600">
                      <span className="text-slate-400 font-sans">2.4G Key:</span>
                      <div className="flex items-center space-x-1.5">
                        <span className="font-mono font-bold text-slate-800">
                          {(isUnmasked || showWifiDirect['24'])
                            ? (device?.wifi24?.password || (device?.wifi24?.passwordConfigured ? '••••••••' : 'Not Configured'))
                            : '••••••••'}
                        </span>
                        <button
                          type="button"
                          onClick={() => setShowWifiDirect((prev) => ({ ...prev, '24': !prev['24'] }))}
                          className="p-1 rounded text-slate-400 hover:text-slate-700 transition"
                          title={showWifiDirect['24'] ? 'Hide Password' : 'Show Password'}
                        >
                          {showWifiDirect['24'] ? <EyeOff className="w-3 h-3" /> : <Eye className="w-3 h-3" />}
                        </button>
                        {device?.wifi24?.password && (
                          <button
                            type="button"
                            onClick={() => {
                              navigator.clipboard.writeText(device.wifi24.password);
                              setCopiedWifiKey('24');
                              setTimeout(() => setCopiedWifiKey(null), 2000);
                            }}
                            className="p-1 rounded text-slate-400 hover:text-slate-700 transition"
                            title="Copy Password"
                          >
                            {copiedWifiKey === '24' ? <Check className="w-3 h-3 text-green-600" /> : <Copy className="w-3 h-3" />}
                          </button>
                        )}
                      </div>
                    </div>
                  </div>

                  {Boolean(device?.isDualBand && device?.wifi5g && (device.wifi5g.ssid || (device.wifi5g.channel && device.wifi5g.channel >= 36))) && (
                    <div className="p-2.5 bg-slate-50 rounded-lg space-y-1">
                      <div className="flex justify-between items-center">
                        <span className="text-slate-500 font-sans">Wi-Fi 5 GHz:</span>
                        <span className="font-bold text-slate-900">
                          {device?.wifi5g?.ssid || 'N/A'} {device?.wifi5g?.channel ? `(Ch ${device.wifi5g.channel})` : ''} {device?.wifi5g?.enabled !== false ? '• Active' : '• Disabled'}
                        </span>
                      </div>
                      <div className="flex justify-between items-center text-[11px] text-slate-600">
                        <span className="text-slate-400 font-sans">5G Key:</span>
                        <div className="flex items-center space-x-1.5">
                          <span className="font-mono font-bold text-slate-800">
                            {(isUnmasked || showWifiDirect['5g'])
                              ? (device?.wifi5g?.password || (device?.wifi5g?.passwordConfigured ? '••••••••' : 'Not Configured'))
                              : '••••••••'}
                          </span>
                          <button
                            type="button"
                            onClick={() => setShowWifiDirect((prev) => ({ ...prev, '5g': !prev['5g'] }))}
                            className="p-1 rounded text-slate-400 hover:text-slate-700 transition"
                            title={showWifiDirect['5g'] ? 'Hide Password' : 'Show Password'}
                          >
                            {showWifiDirect['5g'] ? <EyeOff className="w-3 h-3" /> : <Eye className="w-3 h-3" />}
                          </button>
                          {device?.wifi5g?.password && (
                            <button
                              type="button"
                              onClick={() => {
                                navigator.clipboard.writeText(device.wifi5g.password);
                                setCopiedWifiKey('5g');
                                setTimeout(() => setCopiedWifiKey(null), 2000);
                              }}
                              className="p-1 rounded text-slate-400 hover:text-slate-700 transition"
                              title="Copy Password"
                            >
                              {copiedWifiKey === '5g' ? <Check className="w-3 h-3 text-green-600" /> : <Copy className="w-3 h-3" />}
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  )}

                  <div className="flex justify-between p-2 bg-slate-50 rounded-lg">
                    <span className="text-slate-500 font-sans">Connected Clients:</span>
                    <span className="font-bold text-slate-900">
                      {(device?.connectedClients || []).filter((c: any) => c.connected !== false && c.active !== false && c.status !== 'Offline').length} Active
                      {' • '}
                      {(device?.connectedClients || []).filter((c: any) => c.connected === false || c.active === false || c.status === 'Offline').length} Inactive
                    </span>
                  </div>

                  {/* Connected Wi-Fi Devices List with Device Names */}
                  {(device?.connectedClients || []).length > 0 && (
                    <div className="p-2.5 bg-slate-50 rounded-lg space-y-2">
                      <div className="flex items-center justify-between text-[11px] font-bold text-slate-700">
                        <span className="flex items-center space-x-1">
                          <Wifi className="w-3 h-3 text-emerald-600" />
                          <span>Active Connected Devices</span>
                        </span>
                        <button
                          type="button"
                          onClick={() => setActiveTab('optical')}
                          className="text-[10px] text-sky-600 hover:underline"
                        >
                          View Full Details &rarr;
                        </button>
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {(device?.connectedClients || [])
                          .filter((c: any) => c.connected !== false && c.active !== false && c.status !== 'Offline')
                          .map((c: any, i: number) => {
                            const name = c.name || c.hostname || `Device (${c.mac?.slice(-5) || i + 1})`;
                            return (
                              <span
                                key={`act-${i}`}
                                className="inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-medium bg-white border border-emerald-200 text-slate-800 shadow-2xs"
                                title={`MAC: ${c.mac || 'N/A'} | IP: ${c.ip || 'N/A'}`}
                              >
                                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 mr-1.5"></span>
                                {name}
                              </span>
                            );
                          })}
                      </div>
                      {(device?.connectedClients || []).some((c: any) => c.connected === false || c.active === false || c.status === 'Offline') && (
                        <>
                          <div className="text-[10px] font-bold text-slate-500 pt-1">Previously Connected / Inactive</div>
                          <div className="flex flex-wrap gap-1.5">
                            {(device?.connectedClients || [])
                              .filter((c: any) => c.connected === false || c.active === false || c.status === 'Offline')
                              .slice(0, 6)
                              .map((c: any, i: number) => {
                                const name = c.name || c.hostname || `Device (${c.mac?.slice(-5) || i + 1})`;
                                return (
                                  <span
                                    key={`inact-${i}`}
                                    className="inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-medium bg-slate-100 border border-slate-200 text-slate-500"
                                    title={`Offline • MAC: ${c.mac || 'N/A'}`}
                                  >
                                    <span className="w-1.5 h-1.5 rounded-full bg-slate-400 mr-1.5"></span>
                                    {name}
                                  </span>
                                );
                              })}
                          </div>
                        </>
                      )}
                    </div>
                  )}
                </div>
              </Card>

              {/* Quick Customer Snapshot */}
              <Card className="p-5 border border-slate-200 bg-white rounded-2xl shadow-xs space-y-3">
                <h3 className="text-xs font-bold uppercase text-slate-800 tracking-wider flex items-center">
                  <User className="w-3.5 h-3.5 mr-1.5 text-purple-600" />
                  Subscriber Profile & Installation
                </h3>

                <div className="space-y-2 text-xs font-sans">
                  <div className="p-2.5 bg-slate-50 rounded-xl space-y-1">
                    <span className="text-[10px] text-slate-400 uppercase font-bold font-mono">Physical Installation Address</span>
                    <p className="font-semibold text-slate-800">
                      {customer?.address?.street}, {customer?.address?.area}, {customer?.address?.city} - {customer?.address?.pincode}
                    </p>
                  </div>

                  <div className="p-2.5 bg-slate-50 rounded-xl space-y-1 font-mono text-[11px]">
                    <span className="text-[10px] text-slate-400 uppercase font-bold font-sans">Fiber Path Terminal</span>
                    <p className="text-slate-800 font-bold">{assets?.fiberTermination?.fatBoxName} (Port #{assets?.fiberTermination?.fatPortNumber})</p>
                    <p className="text-slate-500">Drop Cable: {assets?.fiberTermination?.dropCableLengthMeters}m to Premise</p>
                  </div>

                  <div className="p-2.5 bg-emerald-50 border border-emerald-100 rounded-xl flex items-center justify-between text-xs">
                    <div>
                      <span className="text-[10px] font-bold text-emerald-800 uppercase font-mono">Lifetime Billing</span>
                      <p className="font-black font-mono text-emerald-900 text-sm">₹{reports?.lifetimeValue?.toLocaleString() || 699}</p>
                    </div>
                    <Badge variant="success">Good Standing</Badge>
                  </div>
                </div>
              </Card>
            </div>
          )}

          {/* TAB 2: FIBER GIS ROUTE */}
          {activeTab === 'fiber' && (
            <Card className="p-5 border border-slate-200 bg-white rounded-2xl shadow-xs space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="font-bold text-slate-900 text-sm">Passive Optical Network (PON) Fiber Path</h3>
                  <p className="text-xs text-slate-500 mt-0.5">Carrier-grade optical signal path from Central OLT to Customer ONT</p>
                </div>
                <Badge variant="info" className="font-mono text-xs">
                  Total Optical Loss: {data?.fiberRoute?.totalOpticalLossDb?.toFixed(2) || '17.40'} dB
                </Badge>
              </div>

              <div className="relative border-l-2 border-sky-300 ml-4 pl-6 space-y-6 py-2">
                {(data?.fiberRoute?.breakdown || [
                  { step: 1, type: 'OLT', name: 'OLT-CORE-01', port: 'PON 0/1', power: '+3.5 dBm' },
                  { step: 2, type: 'FEEDER_CABLE', name: 'Feeder F-101', distance: '1.2 km', power: '+2.8 dBm' },
                  { step: 3, type: 'PRIMARY_SPLITTER', name: 'Splitter-1:8 (MH-04)', ratio: '1:8 (-10.2 dB)', power: '-7.4 dBm' },
                  { step: 4, type: 'DISTRIBUTION_CABLE', name: 'Dist Cable D-22', distance: '450m', power: '-8.1 dBm' },
                  { step: 5, type: 'FAT_SPLITTER', name: assets?.fiberTermination?.fatBoxName || 'FAT-KORAMANGALA-01', port: `Port #${assets?.fiberTermination?.fatPortNumber || 3}`, power: '-19.5 dBm' },
                  { step: 6, type: 'DROP_CABLE', name: '2-Core Armored Drop', distance: `${assets?.fiberTermination?.dropCableLengthMeters || 45}m`, power: '-19.8 dBm' },
                  { step: 7, type: 'ONT', name: device?.serialNumber || 'Subscriber ONT', power: `${rxPower || -19.8} dBm (Healthy)` },
                ]).map((node: any, idx: number) => (
                  <div key={idx} className="relative flex items-start justify-between bg-slate-50 p-3 rounded-xl border border-slate-200">
                    <div className="absolute -left-[31px] top-4 w-3.5 h-3.5 rounded-full bg-sky-600 border-2 border-white shadow-xs"></div>
                    <div>
                      <span className="text-[10px] font-bold text-sky-700 uppercase tracking-wider font-mono">
                        Step {idx + 1}: {node.type}
                      </span>
                      <h4 className="font-bold text-slate-900 text-xs mt-0.5">{node.name}</h4>
                      <p className="text-[11px] text-slate-500 font-mono">{node.port || node.distance || node.ratio || ''}</p>
                    </div>
                    <span className="font-mono font-bold text-xs text-slate-800 bg-white px-2 py-1 rounded border border-slate-200">
                      {node.power || node.powerDbm || '-19.8 dBm'}
                    </span>
                  </div>
                ))}
              </div>
            </Card>
          )}

          {/* TAB 3: OPTICAL, WAN & CONNECTED DEVICES */}
          {activeTab === 'optical' && (
            <div className="space-y-5">
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
                {/* Optical Telemetry */}
                <Card className="p-5 border border-slate-200 bg-white rounded-2xl shadow-xs space-y-3">
                  <div className="flex items-center justify-between">
                    <h3 className="text-xs font-bold uppercase text-slate-800 tracking-wider flex items-center">
                      <Radio className="w-3.5 h-3.5 mr-1.5 text-sky-600" />
                      Optical Transceiver Telemetry
                    </h3>
                    <Badge variant={rxPower != null ? 'info' : 'neutral'} className="text-[10px] font-mono">
                      {rxPower != null ? 'TR-069 Live PON' : 'Ethernet / Router Mode'}
                    </Badge>
                  </div>
                  <div className="grid grid-cols-2 gap-3 text-xs font-mono">
                    <div className="p-3 bg-slate-50 rounded-xl space-y-1">
                      <span className="text-[10px] text-slate-400 uppercase font-sans">RX Optical Power</span>
                      <p className={`text-xl font-black ${opticalColor}`}>{rxPower != null ? `${rxPower.toFixed(2)} dBm` : 'N/A'}</p>
                    </div>
                    <div className="p-3 bg-slate-50 rounded-xl space-y-1">
                      <span className="text-[10px] text-slate-400 uppercase font-sans">TX Optical Power</span>
                      <p className="text-xl font-black text-slate-800">{device?.currentTxPowerDbm != null ? `${device.currentTxPowerDbm.toFixed(2)} dBm` : 'N/A'}</p>
                    </div>
                    <div className="p-3 bg-slate-50 rounded-xl space-y-1">
                      <span className="text-[10px] text-slate-400 uppercase font-sans">Laser Bias Current</span>
                      <p className="text-lg font-black text-slate-800">{device?.biasCurrentMa != null ? `${device.biasCurrentMa} mA` : 'N/A'}</p>
                    </div>
                    <div className="p-3 bg-slate-50 rounded-xl space-y-1">
                      <span className="text-[10px] text-slate-400 uppercase font-sans">ONT Temperature</span>
                      <p className="text-lg font-black text-slate-800">{device?.temperatureC != null ? `${device.temperatureC} °C` : 'N/A'}</p>
                    </div>
                  </div>

                  {/* Optical Power History (12-Hour Format with Date) */}
                  {(device?.rxPowerHistory || []).length > 0 && (
                    <div className="pt-3 border-t border-slate-100 space-y-2">
                      <div className="flex items-center justify-between">
                        <span className="text-[11px] font-bold text-slate-700 uppercase tracking-wider font-sans">
                          Optical Power Shifts (Last 20 Changes)
                        </span>
                        <span className="text-[10px] text-slate-400 font-mono">12-Hour AM/PM Log</span>
                      </div>
                      <div className="max-h-48 overflow-y-auto rounded-lg border border-slate-100">
                        <table className="w-full text-left text-[11px]">
                          <thead className="bg-slate-50 text-slate-500 font-semibold sticky top-0">
                            <tr>
                              <th className="py-1.5 px-2.5">Date & Time</th>
                              <th className="py-1.5 px-2.5">RX Power</th>
                              <th className="py-1.5 px-2.5">TX Power</th>
                              <th className="py-1.5 px-2.5">Bias</th>
                              <th className="py-1.5 px-2.5 text-right">Status</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100 font-mono">
                            {[...(device.rxPowerHistory || [])].reverse().map((h: any, hIdx: number) => {
                              const d = new Date(h.timestamp);
                              const dateStr = d.toLocaleDateString('en-GB', { day: '2-digit', month: '2-digit', year: 'numeric' });
                              const timeStr = d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', second: '2-digit', hour12: true });
                              const rxVal = h.valueDbm != null ? Number(h.valueDbm) : null;
                              const stat = rxVal == null ? 'N/A' : rxVal >= -24.5 ? 'Normal' : rxVal >= -27 ? 'Warning' : 'Critical';
                              const statColor = stat === 'Normal' ? 'text-emerald-700' : stat === 'Warning' ? 'text-amber-700' : 'text-rose-700';

                              return (
                                <tr key={hIdx} className="hover:bg-slate-50">
                                  <td className="py-1.5 px-2.5 text-slate-700 font-medium">
                                    {dateStr}, {timeStr}
                                  </td>
                                  <td className="py-1.5 px-2.5 font-bold text-slate-900">
                                    {rxVal != null ? `${rxVal.toFixed(2)} dBm` : '-'}
                                  </td>
                                  <td className="py-1.5 px-2.5 text-slate-600">
                                    {h.txPowerDbm != null ? `${Number(h.txPowerDbm).toFixed(2)} dBm` : '-'}
                                  </td>
                                  <td className="py-1.5 px-2.5 text-slate-600">
                                    {h.biasCurrentMa != null ? `${h.biasCurrentMa} mA` : '-'}
                                  </td>
                                  <td className={`py-1.5 px-2.5 text-right font-bold ${statColor}`}>
                                    {stat}
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  )}

                  {/* OLT SNMP PON, Fiber Distance, Uplink vs Downlink Context */}
                  {data?.snmpOltContext && (
                    <div className="pt-3 border-t border-slate-100 space-y-2.5">
                      <div className="flex items-center justify-between">
                        <span className="text-[11px] font-bold uppercase text-slate-600">
                          OLT SNMP Context ({data.snmpOltContext.oltName})
                        </span>
                        <Badge variant="info" className="text-[10px]">
                          {data.snmpOltContext.matchedOnu
                            ? `${data.snmpOltContext.matchedOnu.ponPort} / ONU-${data.snmpOltContext.matchedOnu.onuIndex}`
                            : data.snmpOltContext.vendor}
                        </Badge>
                      </div>
                      {data.snmpOltContext.matchedOnu && (
                        <div className="grid grid-cols-2 gap-2 text-xs font-mono">
                          <div className="p-2 bg-slate-50 rounded-lg">
                            <span className="text-[10px] text-slate-400 uppercase font-sans block">ONU MAC / Serial</span>
                            <span className="font-bold text-slate-800">
                              {data.snmpOltContext.matchedOnu.macAddress || data.snmpOltContext.matchedOnu.serialNumber || 'Unavailable'}
                            </span>
                          </div>
                          <div className="p-2 bg-slate-50 rounded-lg">
                            <span className="text-[10px] text-slate-400 uppercase font-sans block">Fiber Distance (OLT)</span>
                            <span className="font-bold text-slate-800">
                              {data.snmpOltContext.matchedOnu.distanceMeters
                                ? `${data.snmpOltContext.matchedOnu.distanceMeters} m`
                                : 'Unavailable'}
                            </span>
                          </div>
                          <div className="p-2 bg-slate-50 rounded-lg">
                            <span className="text-[10px] text-slate-400 uppercase font-sans block">OLT Rx / Tx</span>
                            <span className="font-bold text-slate-800">
                              {data.snmpOltContext.matchedOnu.rxPowerDbm != null ? `${data.snmpOltContext.matchedOnu.rxPowerDbm} dBm` : 'N/A'} /{' '}
                              {data.snmpOltContext.matchedOnu.txPowerDbm != null ? `${data.snmpOltContext.matchedOnu.txPowerDbm} dBm` : 'N/A'}
                            </span>
                          </div>
                          <div className="p-2 bg-slate-50 rounded-lg">
                            <span className="text-[10px] text-slate-400 uppercase font-sans block">ONU Live Traffic</span>
                            <span className="font-bold text-emerald-700">
                              ↓{Number(data.snmpOltContext.matchedOnu.rxMbps || 0).toFixed(2)} / ↑{Number(data.snmpOltContext.matchedOnu.txMbps || 0).toFixed(2)} Mbps
                            </span>
                          </div>
                        </div>
                      )}
                      <div className="grid grid-cols-2 gap-2 text-[11px]">
                        <div className="p-2 rounded-lg border border-blue-200 bg-blue-50/40">
                          <div className="font-bold text-blue-700 uppercase">Optical Uplinks (G1–G4)</div>
                          <div className="font-mono text-slate-700 mt-0.5">
                            {data.snmpOltContext.totals?.uplink?.up || 0}/{data.snmpOltContext.totals?.uplink?.total || 0} Up • ↓
                            {Number(data.snmpOltContext.totals?.uplink?.rxMbps || 0).toFixed(1)} ↑
                            {Number(data.snmpOltContext.totals?.uplink?.txMbps || 0).toFixed(1)} Mbps
                          </div>
                        </div>
                        <div className="p-2 rounded-lg border border-emerald-200 bg-emerald-50/40">
                          <div className="font-bold text-emerald-700 uppercase">Ethernet Downlinks (G5–G8)</div>
                          <div className="font-mono text-slate-700 mt-0.5">
                            {data.snmpOltContext.totals?.downlink?.activeWithData || 0}/{data.snmpOltContext.totals?.downlink?.total || 0} Active • ↓
                            {Number(data.snmpOltContext.totals?.downlink?.rxMbps || 0).toFixed(1)} ↑
                            {Number(data.snmpOltContext.totals?.downlink?.txMbps || 0).toFixed(1)} Mbps
                          </div>
                        </div>
                      </div>
                    </div>
                  )}
                </Card>

                {/* PPPoE WAN Interface */}
                {(() => {
                  const customerInternetWan = (device?.wanProfiles || []).find((p: any) => {
                    const svc = `${p.name || ''} ${p.serviceType || ''} ${p.bearerService || ''}`.toUpperCase();
                    const isMgmtOnly = (/TR069|MGMT/.test(svc) || p.isProtected) && !/INTERNET/.test(svc);
                    return !isMgmtOnly && (p.bearerService === 'INTERNET' || p.serviceType === 'INTERNET' || p.connectionType === 'PPPoE' || /INTERNET/i.test(p.name || ''));
                  }) || (device?.wanProfiles || []).find((p: any) => !p.isProtected && p.serviceType !== 'TR069') || device?.wanProfiles?.[0];
                  const resolvedVlanId = customerInternetWan?.vlanId || data?.wanCredentials?.vlanId || device?.wanVlan || customer?.wanConfig?.vlanId || null;
                  const isVlanUntagged = customerInternetWan
                    ? (customerInternetWan.vlanMode === 'UNTAG' && !resolvedVlanId)
                    : (customer?.wanConfig?.vlanMode === 'UNTAG' && !resolvedVlanId);
                  const resolvedPppPassword = data?.wanCredentials?.pppoePassword || customerInternetWan?.pppoePassword || customer?.wanConfig?.pppoePassword || device?.pppoePassword || '';

                  return (
                    <Card className="p-5 border border-slate-200 bg-white rounded-2xl shadow-xs space-y-3">
                      <div className="flex items-center justify-between gap-2">
                        <h3 className="text-xs font-bold uppercase text-slate-800 tracking-wider flex items-center">
                          <Server className="w-3.5 h-3.5 mr-1.5 text-purple-600" />
                          PPPoE & WAN Network Interface
                        </h3>
                        <div className="flex items-center space-x-2">
                          <Badge variant={customerInternetWan?.status === 'Connected' || device?.status === 'online' ? 'success' : 'warning'}>
                            {customerInternetWan?.status || (device?.status === 'online' ? 'Connected' : 'Disconnected')}
                          </Badge>
                          {device?._id && (
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() => handleOpenEditWan(customerInternetWan)}
                              className="text-[11px] px-2.5 py-1 h-7"
                            >
                              <Edit3 className="w-3 h-3 mr-1" />
                              Edit WAN
                            </Button>
                          )}
                        </div>
                      </div>
                      <div className="space-y-2 text-xs font-mono">
                        <div className="flex justify-between p-2 bg-slate-50 rounded-lg">
                          <span className="text-slate-500 font-sans">Mode / Type:</span>
                          <span className="font-bold text-slate-900">
                            {customerInternetWan?.connectionType || customer?.wanConfig?.connectionType || 'PPPoE'}
                            {' • '}
                            {customerInternetWan?.natEnabled !== false ? 'NAT On' : 'NAT Off'}
                            {' • '}
                            MTU {customerInternetWan?.mtu || 1492}
                          </span>
                        </div>
                        <div className="flex justify-between p-2 bg-slate-50 rounded-lg">
                          <span className="text-slate-500 font-sans">PPPoE Username:</span>
                          <span className="font-bold text-slate-900">{customerInternetWan?.pppoeUsername || data?.wanCredentials?.pppoeUsername || device?.pppoeUsername || customer?.wanConfig?.pppoeUsername || 'Not Configured'}</span>
                        </div>
                        <div className="flex justify-between items-center p-2 bg-slate-50 rounded-lg">
                          <span className="text-slate-500 font-sans">PPPoE Password:</span>
                          <span className="font-bold text-slate-900">
                            {isUnmasked
                              ? (resolvedPppPassword || 'Not Reported by CPE (Click Edit WAN to set)')
                              : (resolvedPppPassword ? '••••••••' : (data?.wanCredentials?.passwordConfigured ? 'Configured (Unmask PII above)' : 'Not Configured'))}
                          </span>
                        </div>
                        <div className="flex justify-between p-2 bg-slate-50 rounded-lg">
                          <span className="text-slate-500 font-sans">Assigned External IP:</span>
                          <span className="font-bold text-slate-900">{customerInternetWan?.ipAddress || device?.externalIpAddress || 'No IP Assigned'}</span>
                        </div>
                        <div className="flex justify-between p-2 bg-slate-50 rounded-lg">
                          <span className="text-slate-500 font-sans">VLAN Tag:</span>
                          <span className="font-bold text-slate-900">
                            {!isVlanUntagged && resolvedVlanId && Number(resolvedVlanId) > 0
                              ? `${resolvedVlanId} (Tagged)`
                              : 'Untagged'}
                          </span>
                        </div>
                        <div className="flex justify-between p-2 bg-slate-50 rounded-lg">
                          <span className="text-slate-500 font-sans">DNS Servers:</span>
                          <span className="font-bold text-slate-900">
                            {customerInternetWan?.primaryDns || customer?.wanConfig?.dnsPrimary || 'Auto'}
                            {(customerInternetWan?.secondaryDns || customer?.wanConfig?.dnsSecondary)
                              ? `, ${customerInternetWan?.secondaryDns || customer?.wanConfig?.dnsSecondary}`
                              : ''}
                          </span>
                        </div>
                      </div>
                    </Card>
                  );
                })()}
              </div>

              {/* LIVE & PREVIOUSLY CONNECTED WI-FI & LAN CLIENTS */}
              {(() => {
                const matchingClients = (device?.connectedClients || []).filter((c: any) => {
                  if (!clientSearch) return true;
                  const q = clientSearch.toLowerCase();
                  return (
                    (c.name && c.name.toLowerCase().includes(q)) ||
                    (c.hostname && c.hostname.toLowerCase().includes(q)) ||
                    (c.ip && c.ip.toLowerCase().includes(q)) ||
                    (c.mac && c.mac.toLowerCase().includes(q))
                  );
                });
                const activeClientsList = matchingClients.filter((c: any) => c.connected !== false && c.active !== false && c.status !== 'Offline');
                const inactiveClientsList = matchingClients.filter((c: any) => c.connected === false || c.active === false || c.status === 'Offline');

                const renderClientRows = (rows: any[], emptyTitle: string, emptySub: string) => {
                  if (rows.length === 0) {
                    return (
                      <tr>
                        <td colSpan={8} className="py-8 text-center text-slate-400 font-sans">
                          <Network className="w-7 h-7 mx-auto text-slate-300 mb-1.5" />
                          <p className="font-semibold text-slate-600">{emptyTitle}</p>
                          <p className="text-xs text-slate-400 mt-0.5">{emptySub}</p>
                        </td>
                      </tr>
                    );
                  }
                  return rows.map((client: any, idx: number) => {
                    const bandVal = client.band || client.interfaceType || '2.4GHz';
                    const isWifi5G = bandVal === '5GHz' || /5g/i.test(bandVal);
                    const isEthernet = bandVal === 'Ethernet' || /eth|lan/i.test(bandVal);
                    const isOnline = client.connected !== false && client.active !== false && client.status !== 'Offline';
                    const hasRssi = client.rssiSupported && client.signalDbm != null;

                    const nameForCheck = `${client.name || ''} ${client.hostname || ''}`.toLowerCase();
                    const DeviceIcon = nameForCheck.match(/phone|iphone|galaxy|oppo|realme|vivo|xiaomi|redmi|poco|pixel|android|smartphone/i)
                      ? Smartphone
                      : nameForCheck.match(/desktop|pc|laptop|macbook|dell|lenovo|hp|thinkpad/i)
                      ? Laptop
                      : nameForCheck.match(/tv|smart|roku|firestick|cast/i)
                      ? HardDrive
                      : isEthernet ? Globe : Wifi;

                    return (
                      <tr key={client.mac || idx} className="hover:bg-slate-50/80 transition-colors">
                        <td className="py-3 px-4 font-sans font-bold text-slate-900 flex items-center space-x-2">
                          <div className="p-1.5 rounded-lg bg-slate-100 text-slate-600">
                            <DeviceIcon className="w-4 h-4" />
                          </div>
                          <div>
                            <p className="text-xs font-bold text-slate-900 truncate max-w-[200px]">
                              {client.name || client.hostname || `Device (${client.mac?.slice(-5) || idx + 1})`}
                            </p>
                            <span className="text-[10px] font-mono text-slate-400 font-normal">
                              {client.hostname || (client.isBlocked ? 'Paused' : isOnline ? 'Active Host' : 'Last Seen')}
                              {!isOnline && client.lastSeen ? ` • ${new Date(client.lastSeen).toLocaleString('en-IN', { hour: '2-digit', minute: '2-digit', day: '2-digit', month: 'short' })}` : ''}
                            </span>
                          </div>
                        </td>
                        <td className="py-3 px-4 font-sans">
                          <Badge variant={isWifi5G ? 'info' : isEthernet ? 'warning' : 'success'} className="text-[10px]">
                            {isWifi5G ? '5 GHz Wi-Fi' : isEthernet ? 'LAN Ethernet' : '2.4 GHz Wi-Fi'}
                          </Badge>
                        </td>
                        <td className="py-3 px-4 font-sans">
                          {isEthernet ? (
                            <span className="text-[11px] text-slate-500">Wired Link</span>
                          ) : hasRssi ? (
                            <div className="flex items-center space-x-1.5">
                              <span className={`font-mono font-bold text-[11px] ${
                                client.signalDbm >= -55 ? 'text-emerald-700' : client.signalDbm >= -70 ? 'text-amber-700' : 'text-rose-700'
                              }`}>
                                {client.signalDbm} dBm
                              </span>
                              {client.signalRange && (
                                <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-100 text-slate-700 font-semibold">
                                  {client.signalRange}
                                </span>
                              )}
                            </div>
                          ) : (
                            <span className="text-[11px] text-slate-400 italic">N/A</span>
                          )}
                        </td>
                        <td className="py-3 px-4 text-slate-700 font-semibold">
                          {client.linkSpeedMbps != null && client.linkSpeedMbps > 0 ? `${client.linkSpeedMbps} Mbps` : '—'}
                        </td>
                        <td className="py-3 px-4 font-bold text-slate-800">
                          {client.ip || client.ipAddress || 'DHCP Dynamic'}
                        </td>
                        <td className="py-3 px-4 text-slate-600 font-semibold">
                          {client.mac || 'N/A'}
                        </td>
                        <td className="py-3 px-4 text-center">
                          <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold font-sans ${
                            client.isBlocked
                              ? 'bg-rose-100 text-rose-800'
                              : isOnline
                              ? 'bg-emerald-100 text-emerald-800'
                              : 'bg-slate-100 text-slate-600'
                          }`}>
                            <span className={`w-1.5 h-1.5 rounded-full mr-1 ${client.isBlocked ? 'bg-rose-500' : isOnline ? 'bg-emerald-500 animate-pulse' : 'bg-slate-400'}`}></span>
                            {client.isBlocked ? 'Paused' : isOnline ? 'Active Connected' : 'Inactive / Disconnected'}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-right font-sans">
                          <button
                            type="button"
                            disabled={!client.mac || blockingClientMac === client.mac}
                            onClick={() => handleToggleClientBlock(client.mac, Boolean(client.isBlocked))}
                            className={`inline-flex items-center px-2.5 py-1 rounded-lg text-[11px] font-bold border transition disabled:opacity-50 ${
                              client.isBlocked
                                ? 'bg-emerald-50 text-emerald-700 border-emerald-200 hover:bg-emerald-100'
                                : 'bg-amber-50 text-amber-800 border-amber-200 hover:bg-amber-100'
                            }`}
                          >
                            {client.isBlocked ? (
                              <>
                                <Play className="w-3 h-3 mr-1" />
                                Unpause
                              </>
                            ) : (
                              <>
                                <Pause className="w-3 h-3 mr-1" />
                                Pause
                              </>
                            )}
                          </button>
                        </td>
                      </tr>
                    );
                  });
                };

                return (
                  <div className="space-y-4">
                    <Card className="overflow-hidden border border-emerald-200 bg-white rounded-2xl shadow-xs">
                      <div className="p-4 border-b border-emerald-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-emerald-50/40">
                        <div className="flex items-center space-x-2">
                          <Network className="w-4 h-4 text-emerald-600" />
                          <div>
                            <h3 className="font-bold text-slate-900 text-sm">
                              1. Active Connected Devices
                              <span className="ml-2 px-2 py-0.5 rounded-full text-xs bg-emerald-100 text-emerald-800 font-mono">
                                {activeClientsList.length} Active Now
                              </span>
                            </h3>
                            <p className="text-xs text-slate-500 mt-0.5">Devices currently online and associated with the router</p>
                          </div>
                        </div>
                        <div className="flex items-center space-x-2">
                          <div className="relative">
                            <Search className="w-3.5 h-3.5 absolute left-2.5 top-2.5 text-slate-400" />
                            <input
                              type="text"
                              placeholder="Search Host / IP / MAC..."
                              value={clientSearch}
                              onChange={(e) => setClientSearch(e.target.value)}
                              className="pl-8 pr-3 py-1.5 text-xs bg-white border border-slate-200 rounded-lg focus:outline-hidden focus:ring-2 focus:ring-sky-500 w-48 sm:w-60 font-sans"
                            />
                          </div>
                          <Button
                            size="sm"
                            onClick={handleRefreshOntLive}
                            disabled={isRefreshingOnt || !device?._id}
                            className="text-xs bg-sky-600 hover:bg-sky-700 text-white font-bold"
                          >
                            <RefreshCw className={`w-3.5 h-3.5 mr-1.5 ${isRefreshingOnt ? 'animate-spin' : ''}`} />
                            {isRefreshingOnt ? 'Querying ONT...' : 'Refresh Live from ONT'}
                          </Button>
                        </div>
                      </div>
                      <div className="overflow-x-auto">
                        <table className="w-full text-left text-xs">
                          <thead className="bg-slate-100/75 border-b border-slate-200 text-slate-600 font-bold uppercase text-[10px] tracking-wider">
                            <tr>
                              <th className="py-3 px-4">Device Hostname</th>
                              <th className="py-3 px-4">Band / Interface</th>
                              <th className="py-3 px-4">Signal Range</th>
                              <th className="py-3 px-4">Link Rate</th>
                              <th className="py-3 px-4">Assigned IP</th>
                              <th className="py-3 px-4">MAC Address</th>
                              <th className="py-3 px-4 text-center">Status</th>
                              <th className="py-3 px-4 text-right">Access</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100 font-mono">
                            {renderClientRows(
                              activeClientsList,
                              'No active connected devices right now',
                              'Click "Refresh Live from ONT" to poll current connections'
                            )}
                          </tbody>
                        </table>
                      </div>
                    </Card>

                    <Card className="overflow-hidden border border-slate-200 bg-white rounded-2xl shadow-xs">
                      <div className="p-4 border-b border-slate-100 flex items-center justify-between bg-slate-50/70">
                        <div className="flex items-center space-x-2">
                          <Clock className="w-4 h-4 text-slate-500" />
                          <div>
                            <h3 className="font-bold text-slate-900 text-sm">
                              2. Previously Connected / Inactive Devices
                              <span className="ml-2 px-2 py-0.5 rounded-full text-xs bg-slate-200 text-slate-700 font-mono">
                                {inactiveClientsList.length} Offline History
                              </span>
                            </h3>
                            <p className="text-xs text-slate-500 mt-0.5">Devices previously connected to this ONT that are now disconnected</p>
                          </div>
                        </div>
                      </div>
                      <div className="overflow-x-auto">
                        <table className="w-full text-left text-xs">
                          <thead className="bg-slate-100/75 border-b border-slate-200 text-slate-600 font-bold uppercase text-[10px] tracking-wider">
                            <tr>
                              <th className="py-3 px-4">Device Hostname</th>
                              <th className="py-3 px-4">Band / Interface</th>
                              <th className="py-3 px-4">Signal Range</th>
                              <th className="py-3 px-4">Link Rate</th>
                              <th className="py-3 px-4">Last IP</th>
                              <th className="py-3 px-4">MAC Address</th>
                              <th className="py-3 px-4 text-center">Status</th>
                              <th className="py-3 px-4 text-right">Access</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100 font-mono">
                            {renderClientRows(
                              inactiveClientsList,
                              'No previously disconnected devices recorded yet',
                              'Disconnected clients are retained here automatically after router reports'
                            )}
                          </tbody>
                        </table>
                      </div>
                    </Card>
                  </div>
                );
              })()}
            </div>
          )}

          {/* TAB 4: ASSIGNED HARDWARE ASSETS */}
          {activeTab === 'assets' && (
            <Card className="overflow-hidden border border-slate-200 bg-white rounded-2xl shadow-xs">
              <div className="p-4 border-b border-slate-100 flex items-center justify-between">
                <div>
                  <h3 className="font-bold text-slate-900 text-sm">Physical Hardware Assets Assigned to Subscriber</h3>
                  <p className="text-xs text-slate-500 mt-0.5">Track serial numbers, warranties, and warehouse stock records</p>
                </div>
                <Button size="sm" onClick={() => setIsAssetModalOpen(true)} className="text-xs bg-sky-600 hover:bg-sky-700 text-white font-bold">
                  <Plus className="w-3.5 h-3.5 mr-1" />
                  Assign Stock Item
                </Button>
              </div>

              <div className="p-4 grid grid-cols-1 md:grid-cols-3 gap-4">
                {/* ONT Card */}
                <div className="p-4 bg-slate-50 border border-slate-200 rounded-xl space-y-2 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="font-mono font-bold text-sky-700">OPTICAL NETWORK TERMINAL (ONT)</span>
                    <Badge variant={device?.status === 'online' ? 'success' : 'neutral'}>
                      {device?.status === 'online' ? 'Online' : 'Active'}
                    </Badge>
                  </div>
                  <p className="font-bold text-slate-900 text-sm">{assets?.ont?.brand || device?.vendor || ''} {assets?.ont?.model || device?.modelName || 'Premise ONT'}</p>
                  <p className="font-mono text-slate-600">Serial: {assets?.ont?.serialNumber || device?.serialNumber || 'N/A'}</p>
                  <p className="font-mono text-slate-600">MAC: {assets?.ont?.macAddress || device?.macAddress || 'N/A'}</p>
                  <p className="font-mono text-[11px] text-slate-500">Warranty Exp: {assets?.ont?.warrantyExpiry ? new Date(assets.ont.warrantyExpiry).toLocaleDateString() : 'Active'}</p>
                </div>

                {/* Secondary Router Card */}
                <div className="p-4 bg-slate-50 border border-slate-200 rounded-xl space-y-2 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="font-mono font-bold text-purple-700">SECONDARY ROUTER / MESH</span>
                    <Badge variant={assets?.secondaryRouter ? 'success' : 'neutral'}>
                      {assets?.secondaryRouter ? 'Assigned' : 'None'}
                    </Badge>
                  </div>
                  <p className="font-bold text-slate-900 text-sm">{assets?.secondaryRouter ? `${assets?.secondaryRouter?.brand} ${assets?.secondaryRouter?.model}` : 'Not Assigned'}</p>
                  <p className="font-mono text-slate-600">Serial: {assets?.secondaryRouter?.serialNumber || 'None'}</p>
                  <p className="font-mono text-[11px] text-slate-500">Status: {assets?.secondaryRouter ? 'Active' : 'Optional'}</p>
                </div>

                {/* SFP Transceiver & Fiber Drop */}
                <div className="p-4 bg-slate-50 border border-slate-200 rounded-xl space-y-2 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="font-mono font-bold text-emerald-700">SFP PON & FIBER DROP</span>
                    <Badge variant="info">Carrier Grade</Badge>
                  </div>
                  <p className="font-bold text-slate-900 text-sm">Class B+ GPON Optical SFP</p>
                  <p className="font-mono text-slate-600">FAT Terminal: {assets?.fiberTermination?.fatBoxName}</p>
                  <p className="font-mono text-slate-600">Splitter Port: #{assets?.fiberTermination?.fatPortNumber}</p>
                  <p className="font-mono text-[11px] text-slate-500">Drop Cable: {assets?.fiberTermination?.dropCableLengthMeters} meters</p>
                </div>
              </div>
            </Card>
          )}

          {/* TAB 5: CUSTOMER DOCUMENTS & PHOTOS */}
          {activeTab === 'documents' && (
            <Card className="p-5 border border-slate-200 bg-white rounded-2xl shadow-xs space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="font-bold text-slate-900 text-sm">Subscriber Document Vault & Photos</h3>
                  <p className="text-xs text-slate-500 mt-0.5">Aadhaar, CAF forms, and premise installation photo proofs</p>
                </div>
                <Button size="sm" onClick={() => setIsDocModalOpen(true)} className="text-xs bg-indigo-600 hover:bg-indigo-700 text-white font-bold">
                  <Plus className="w-3.5 h-3.5 mr-1" />
                  Upload Document / Photo
                </Button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-4">
                {(data?.documents || []).length === 0 ? (
                  <p className="text-xs text-slate-400 italic col-span-3 py-6 text-center">No documents or photos uploaded yet.</p>
                ) : (
                  data.documents.map((doc: any) => (
                    <div key={doc.documentId} className="border border-slate-200 rounded-xl overflow-hidden bg-slate-50 space-y-2 group">
                      <div
                        className="h-36 bg-slate-200 overflow-hidden cursor-pointer relative flex items-center justify-center"
                        onClick={() => setSelectedPhoto(doc.url)}
                      >
                        <img src={doc.url} alt={doc.name} className="w-full h-full object-cover group-hover:scale-105 transition-all" />
                        <div className="absolute inset-0 bg-black/30 opacity-0 group-hover:opacity-100 flex items-center justify-center transition-all text-white text-xs font-bold">
                          <Eye className="w-4 h-4 mr-1" /> View Lightbox
                        </div>
                      </div>
                      <div className="p-3 space-y-1.5">
                        <div className="flex items-center justify-between">
                          <Badge variant="neutral" className="text-[10px] font-mono">{doc.category}</Badge>
                          <button
                            onClick={() => handleDeleteDocument(doc.documentId)}
                            className="text-rose-500 hover:text-rose-700 p-1"
                            title="Delete Document"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                        <h4 className="font-bold text-slate-900 text-xs truncate">{doc.name}</h4>
                        <p className="text-[10px] text-slate-400 font-mono">
                          {new Date(doc.uploadedAt).toLocaleDateString()} • Verified
                        </p>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </Card>
          )}

          {/* TAB 6: UNIFIED CUSTOMER TIMELINE */}
          {activeTab === 'timeline' && (
            <Card className="p-5 border border-slate-200 bg-white rounded-2xl shadow-xs space-y-4">
              <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
                <div>
                  <h3 className="font-bold text-slate-900 text-sm">Unified 360° Chronological Customer Timeline</h3>
                  <p className="text-xs text-slate-500 mt-0.5">Stream combining billing, WhatsApp, tickets, field jobs, TR-069, and security events</p>
                </div>

                {/* Filter Pills */}
                <div className="flex flex-wrap items-center gap-1.5">
                  {['ALL', 'BILLING', 'WHATSAPP', 'TICKET', 'FIELD_JOB', 'TR069_COMMAND', 'SECURITY_AUDIT'].map((flt) => (
                    <button
                      key={flt}
                      onClick={() => setTimelineFilter(flt)}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-bold font-mono transition-all ${
                        timelineFilter === flt ? 'bg-sky-600 text-white' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                      }`}
                    >
                      {flt}
                    </button>
                  ))}
                </div>
              </div>

              <div className="relative border-l-2 border-slate-200 ml-4 pl-6 space-y-5 py-2">
                {filteredTimeline.length === 0 ? (
                  <p className="text-xs text-slate-400 italic py-6 text-center">No timeline events found for this filter.</p>
                ) : (
                  filteredTimeline.map((evt: any) => (
                    <div key={evt.id} className="relative bg-slate-50 p-3.5 rounded-xl border border-slate-200 flex items-start justify-between">
                      <div className="absolute -left-[31px] top-4 w-3.5 h-3.5 rounded-full bg-slate-400 border-2 border-white shadow-xs"></div>
                      <div className="space-y-1">
                        <div className="flex items-center space-x-2">
                          <Badge variant={evt.severity || 'info'} className="text-[10px] font-mono">
                            {evt.type}
                          </Badge>
                          <span className="font-bold text-slate-900 text-xs">{evt.title}</span>
                        </div>
                        <p className="text-xs text-slate-600 font-sans">{evt.subtitle}</p>
                        <span className="text-[10px] text-slate-400 font-mono block">Actor: {evt.actor || 'System'}</span>
                      </div>
                      <span className="text-[11px] font-mono text-slate-400 whitespace-nowrap">
                        {new Date(evt.timestamp).toLocaleString()}
                      </span>
                    </div>
                  ))
                )}
              </div>
            </Card>
          )}

          {/* TAB 7: WHATSAPP DISPATCHES */}
          {activeTab === 'whatsapp' && (
            <Card className="overflow-hidden border border-slate-200 bg-white rounded-2xl shadow-xs">
              <div className="p-4 border-b border-slate-100 flex items-center justify-between">
                <div>
                  <h3 className="font-bold text-slate-900 text-sm">Outbound WhatsApp Notification Dispatches</h3>
                  <p className="text-xs text-slate-500 mt-0.5">Receipts, expiry reminders, and payment confirmations</p>
                </div>
                <Button size="sm" onClick={() => setIsWhatsAppModalOpen(true)} className="text-xs bg-emerald-600 hover:bg-emerald-700 text-white font-bold">
                  <Send className="w-3.5 h-3.5 mr-1" />
                  Retrigger WhatsApp
                </Button>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs border-collapse">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-slate-500 font-semibold uppercase">
                      <th className="py-3 px-4">Template / Event</th>
                      <th className="py-3 px-4">Recipient Phone</th>
                      <th className="py-3 px-4">Status</th>
                      <th className="py-3 px-4">Dispatched Date</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 font-sans">
                    {(data?.messageHistory || []).length === 0 ? (
                      <tr>
                        <td colSpan={4} className="py-6 text-center text-slate-400 italic">No WhatsApp notifications dispatched yet.</td>
                      </tr>
                    ) : (
                      data.messageHistory.map((msg: any) => (
                        <tr key={msg._id} className="hover:bg-slate-50">
                          <td className="py-3 px-4 font-mono font-bold text-slate-900">{msg.templateName || msg.type || 'NOTIFICATION'}</td>
                          <td className="py-3 px-4 font-mono text-slate-700">{msg.recipient?.identifier || customer?.phone}</td>
                          <td className="py-3 px-4">
                            <Badge variant={msg.status === 'DELIVERED' || msg.status === 'SENT' ? 'success' : 'danger'}>
                              {msg.status}
                            </Badge>
                          </td>
                          <td className="py-3 px-4 font-mono text-slate-500 text-[11px]">
                            {new Date(msg.createdAt).toLocaleString()}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </Card>
          )}

          {/* TAB 8: TICKETS & COMPLAINTS */}
          {activeTab === 'tickets' && (
            <Card className="overflow-hidden border border-slate-200 bg-white rounded-2xl shadow-xs">
              <div className="p-4 border-b border-slate-100 flex items-center justify-between">
                <div>
                  <h3 className="font-bold text-slate-900 text-sm">Subscriber Complaints & Support Tickets</h3>
                  <p className="text-xs text-slate-500 mt-0.5">Active incident timeline and resolution SLAs</p>
                </div>
                <Button size="sm" onClick={() => setIsTicketModalOpen(true)} className="text-xs bg-amber-600 hover:bg-amber-700 text-white font-bold">
                  <Plus className="w-3.5 h-3.5 mr-1" />
                  Log New Ticket
                </Button>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs border-collapse">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-slate-500 font-semibold uppercase">
                      <th className="py-3 px-4">Ticket Reference</th>
                      <th className="py-3 px-4">Subject & Category</th>
                      <th className="py-3 px-4">Priority</th>
                      <th className="py-3 px-4">Status</th>
                      <th className="py-3 px-4">Assigned Staff</th>
                      <th className="py-3 px-4">Created Date</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 font-sans">
                    {(data?.openTickets || []).length === 0 ? (
                      <tr>
                        <td colSpan={6} className="py-6 text-center text-slate-400 italic">No support tickets recorded for this customer.</td>
                      </tr>
                    ) : (
                      data.openTickets.map((t: any) => (
                        <tr key={t._id} className="hover:bg-slate-50">
                          <td className="py-3 px-4 font-mono font-bold text-slate-900">{t.ticketNumber || t._id.slice(-6)}</td>
                          <td className="py-3 px-4">
                            <p className="font-bold text-slate-800">{t.title || t.subject}</p>
                            <span className="text-[11px] text-slate-400 font-mono">{t.category}</span>
                          </td>
                          <td className="py-3 px-4 font-mono font-bold text-rose-700">{t.priority}</td>
                          <td className="py-3 px-4">
                            <Badge variant={t.status === 'resolved' || t.status === 'closed' ? 'success' : 'warning'}>
                              {t.status}
                            </Badge>
                          </td>
                          <td className="py-3 px-4 text-slate-700">{t.assignedToUserId?.fullName || 'NOC Queue'}</td>
                          <td className="py-3 px-4 font-mono text-slate-500 text-[11px]">
                            {new Date(t.createdAt).toLocaleDateString()}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </Card>
          )}

          {/* TAB 9: BILLING & INVOICES */}
          {activeTab === 'billing' && (
            <Card className="overflow-hidden border border-slate-200 bg-white rounded-2xl shadow-xs">
              <div className="p-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="font-bold text-slate-900 text-sm">Tax Invoices & Payment Ledger</h3>
                  <p className="text-xs text-slate-500 mt-0.5">Official GST receipts and subscription payments</p>
                </div>
                <div className="flex items-center space-x-2">
                  <Button
                    size="sm"
                    variant="secondary"
                    isLoading={isGeneratingInvoice}
                    onClick={handleGenerateInvoice}
                    className="text-xs font-bold"
                  >
                    Generate Invoice
                  </Button>
                  <Button size="sm" onClick={() => setIsRenewModalOpen(true)} className="text-xs bg-emerald-600 hover:bg-emerald-700 text-white font-bold">
                    <CreditCard className="w-3.5 h-3.5 mr-1" />
                    Record Payment
                  </Button>
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs border-collapse">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-slate-500 font-semibold uppercase">
                      <th className="py-3 px-4">Reference #</th>
                      <th className="py-3 px-4">Description</th>
                      <th className="py-3 px-4">Amount</th>
                      <th className="py-3 px-4">Payment Mode</th>
                      <th className="py-3 px-4">Status</th>
                      <th className="py-3 px-4">Date</th>
                      <th className="py-3 px-4 text-right">Receipt</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 font-sans">
                    {(data?.billingHistory || []).length === 0 ? (
                      <tr>
                        <td colSpan={7} className="py-6 text-center text-slate-400 italic">No payment invoices recorded.</td>
                      </tr>
                    ) : (
                      data.billingHistory.map((b: any, idx: number) => {
                        const isPaid = /paid|success|settled/i.test(String(b.status || ''));
                        const invoiceTarget = b.invoiceId || b.referenceNumber;
                        return (
                          <tr key={idx} className="hover:bg-slate-50">
                            <td className="py-3 px-4 font-mono font-bold text-slate-900">{b.invoiceNumber || b.referenceNumber}</td>
                            <td className="py-3 px-4 font-semibold text-slate-800">{b.description}</td>
                            <td className="py-3 px-4 font-mono font-black text-emerald-700">₹{b.amount}</td>
                            <td className="py-3 px-4 text-slate-600 font-mono">{b.paymentMode}</td>
                            <td className="py-3 px-4">
                              <Badge variant={isPaid ? 'success' : 'warning'}>{b.invoiceStatus || b.status || 'PAID'}</Badge>
                            </td>
                            <td className="py-3 px-4 font-mono text-slate-500 text-[11px]">
                              {new Date(b.date).toLocaleDateString()}
                            </td>
                            <td className="py-3 px-4 text-right space-x-2">
                              {!isPaid && b.invoiceId && (
                                <button
                                  type="button"
                                  onClick={async () => {
                                    try {
                                      await api.settleInvoice(b.invoiceId, { paymentMethod: 'CASH', amountPaid: b.amount });
                                      setFeedback({ type: 'success', message: `Invoice ${b.invoiceNumber || b.invoiceId} marked PAID.` });
                                      fetch360Data();
                                    } catch (err: any) {
                                      alert(err?.message || 'Failed to mark invoice paid');
                                    }
                                  }}
                                  className="inline-flex items-center text-xs font-bold text-emerald-700 hover:underline cursor-pointer"
                                >
                                  Mark Paid
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={async () => {
                                  try {
                                    await api.openInvoiceReceipt(
                                      `/api/v1/operator/billing/invoices/${encodeURIComponent(invoiceTarget)}/download`,
                                      b.invoiceNumber || b.referenceNumber
                                    );
                                  } catch (err: any) {
                                    alert(err?.message || 'Unable to download invoice');
                                  }
                                }}
                                className="inline-flex items-center text-xs font-bold text-sky-700 hover:underline cursor-pointer"
                              >
                                <Download className="w-3 h-3 mr-1" />
                                Print / Download
                              </button>
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </Card>
          )}

          {/* TAB 10: SUBSCRIBER REPORTS & AUDIT */}
          {activeTab === 'reports' && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
              <Card className="p-5 border border-slate-200 bg-white rounded-2xl shadow-xs space-y-3">
                <h3 className="text-xs font-bold uppercase text-slate-800 tracking-wider flex items-center">
                  <TrendingUp className="w-3.5 h-3.5 mr-1.5 text-emerald-600" />
                  Subscriber Lifetime Value & SLA Performance
                </h3>
                <div className="grid grid-cols-2 gap-3 text-xs font-mono">
                  <div className="p-3 bg-slate-50 rounded-xl space-y-1">
                    <span className="text-[10px] text-slate-400 uppercase font-sans">Customer Lifetime Value (LTV)</span>
                    <p className="text-xl font-black text-emerald-700">₹{reports?.lifetimeValue?.toLocaleString() || 699}</p>
                  </div>
                  <div className="p-3 bg-slate-50 rounded-xl space-y-1">
                    <span className="text-[10px] text-slate-400 uppercase font-sans">Average Monthly Spend</span>
                    <p className="text-xl font-black text-slate-800">₹{reports?.averageMonthlyRevenue || 699}</p>
                  </div>
                  <div className="p-3 bg-slate-50 rounded-xl space-y-1">
                    <span className="text-[10px] text-slate-400 uppercase font-sans">Total Lifetime Complaints</span>
                    <p className="text-lg font-black text-slate-800">{reports?.totalTicketsCount || 0}</p>
                  </div>
                  <div className="p-3 bg-slate-50 rounded-xl space-y-1">
                    <span className="text-[10px] text-slate-400 uppercase font-sans">Average MTTR Resolution</span>
                    <p className="text-lg font-black text-sky-700">{reports?.averageResolutionHours || 2.8} hrs</p>
                  </div>
                </div>
              </Card>

              <Card className="p-5 border border-slate-200 bg-white rounded-2xl shadow-xs space-y-3">
                <h3 className="text-xs font-bold uppercase text-slate-800 tracking-wider flex items-center">
                  <Shield className="w-3.5 h-3.5 mr-1.5 text-purple-600" />
                  Security & Audit Trails
                </h3>
                <div className="space-y-2 max-h-64 overflow-y-auto font-sans">
                  {(data?.auditHistory || []).map((a: any) => (
                    <div key={a._id} className="p-2.5 bg-slate-50 rounded-xl border border-slate-200 flex items-center justify-between text-xs">
                      <div>
                        <span className="font-bold text-slate-900 font-mono">{a.action}</span>
                        <span className="text-[10px] text-slate-500 block">By {a.actor?.email || a.actor?.role}</span>
                      </div>
                      <span className="font-mono text-slate-400 text-[10px]">{new Date(a.timestamp).toLocaleDateString()}</span>
                    </div>
                  ))}
                </div>
              </Card>
            </div>
          )}
        </div>
      </StateWrapper>

      {/* MODAL: RENEW PLAN */}
      <Modal
        isOpen={isRenewModalOpen}
        onClose={() => setIsRenewModalOpen(false)}
        title={`Renew Plan for ${customer?.fullName}`}
        subtitle="Extends validity by 30 days and logs formal payment receipt."
      >
        <form onSubmit={handleRenewPlan} className="space-y-4">
          <div className="p-3 bg-slate-50 rounded-xl border border-slate-200 text-xs space-y-1">
            <span className="text-slate-500">Active Plan:</span>
            <p className="font-bold text-slate-900 text-sm">{plan?.name}</p>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">Validity Extension</label>
              <select
                value={renewForm.validityDays}
                onChange={(e) => setRenewForm({ ...renewForm, validityDays: Number(e.target.value) })}
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white font-semibold"
              >
                <option value={30}>30 Days (1 Month)</option>
                <option value={90}>90 Days (Quarterly)</option>
                <option value={180}>180 Days (Half-Yearly)</option>
                <option value={365}>365 Days (Annual)</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">Collected Amount (₹)</label>
              <input
                type="number"
                required
                value={renewForm.paymentAmount}
                onChange={(e) => setRenewForm({ ...renewForm, paymentAmount: Number(e.target.value) })}
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg font-mono font-bold"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">Payment Mode</label>
              <select
                value={renewForm.paymentMode}
                onChange={(e) => setRenewForm({ ...renewForm, paymentMode: e.target.value })}
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white font-semibold"
              >
                <option value="CASH">Cash In Hand</option>
                <option value="UPI_DIRECT">Direct UPI (GPay / PhonePe)</option>
                <option value="RAZORPAY">Razorpay</option>
                <option value="CASHFREE">Cashfree</option>
                <option value="PHONEPE">PhonePe PG</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">Reference / Txn ID</label>
              <input
                type="text"
                placeholder="e.g. UPI-9920199"
                value={renewForm.paymentReference}
                onChange={(e) => setRenewForm({ ...renewForm, paymentReference: e.target.value })}
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg font-mono"
              />
            </div>
          </div>

          <div className="flex justify-end space-x-2 pt-3 border-t border-slate-100">
            <Button type="button" variant="outline" onClick={() => setIsRenewModalOpen(false)} className="text-xs">
              Cancel
            </Button>
            <Button type="submit" className="text-xs bg-emerald-600 hover:bg-emerald-700 text-white font-bold">
              Confirm Plan Renewal
            </Button>
          </div>
        </form>
      </Modal>

      {/* MODAL: LOG TICKET */}
      <Modal
        isOpen={isTicketModalOpen}
        onClose={() => setIsTicketModalOpen(false)}
        title="Log Support Complaint Ticket"
        subtitle="Dispatches ticket to NOC queue and field technicians."
      >
        <form onSubmit={handleCreateTicket} className="space-y-4">
          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">Subject / Summary</label>
            <input
              type="text"
              required
              placeholder="e.g. Optical Loss / Red LOS light on ONT"
              value={ticketForm.title}
              onChange={(e) => setTicketForm({ ...ticketForm, title: e.target.value })}
              className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">Category</label>
              <select
                value={ticketForm.category}
                onChange={(e) => setTicketForm({ ...ticketForm, category: e.target.value })}
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white font-semibold"
              >
                <option value="NO_INTERNET">No Internet / LOS Red</option>
                <option value="SLOW_SPEED">Slow Speed / Latency</option>
                <option value="WIFI_COVERAGE">Wi-Fi Range Issue</option>
                <option value="BILLING_DISPUTE">Billing Dispute</option>
                <option value="RELOCATION">Fiber Relocation</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">Priority</label>
              <select
                value={ticketForm.priority}
                onChange={(e) => setTicketForm({ ...ticketForm, priority: e.target.value })}
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white font-semibold"
              >
                <option value="low">Low Priority</option>
                <option value="medium">Medium Priority</option>
                <option value="high">High Priority</option>
                <option value="critical">Critical (SLA 2h)</option>
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">Description / Call Notes</label>
            <textarea
              rows={3}
              placeholder="Caller reported connection dropout since morning..."
              value={ticketForm.description}
              onChange={(e) => setTicketForm({ ...ticketForm, description: e.target.value })}
              className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
            />
          </div>

          <div className="flex justify-end space-x-2 pt-3 border-t border-slate-100">
            <Button type="button" variant="outline" onClick={() => setIsTicketModalOpen(false)} className="text-xs">
              Cancel
            </Button>
            <Button type="submit" className="text-xs bg-amber-600 hover:bg-amber-700 text-white font-bold">
              Create & Assign Ticket
            </Button>
          </div>
        </form>
      </Modal>

      {/* MODAL: UPLOAD DOCUMENT / PHOTO */}
      <Modal
        isOpen={isDocModalOpen}
        onClose={() => setIsDocModalOpen(false)}
        title="Upload Subscriber Document / Photo"
        subtitle="Attach KYC proofs, CAF forms, or installation site photos."
      >
        <form onSubmit={handleUploadDocument} className="space-y-4">
          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">Document Label</label>
            <input
              type="text"
              required
              value={docForm.name}
              onChange={(e) => setDocForm({ ...docForm, name: e.target.value })}
              className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
            />
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">Category</label>
            <select
              value={docForm.category}
              onChange={(e) => setDocForm({ ...docForm, category: e.target.value })}
              className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white font-semibold"
            >
              <option value="INSTALLATION_PHOTO">Premise ONT Installation Photo</option>
              <option value="OPTICAL_TERMINATION">FAT Box Splice / Termination Photo</option>
              <option value="AADHAAR_FRONT">Aadhaar Front Card</option>
              <option value="AADHAAR_BACK">Aadhaar Back Card</option>
              <option value="PAN_CARD">PAN Card Document</option>
              <option value="CAF_FORM">Signed CAF Application Form</option>
              <option value="OTHER">Other Document</option>
            </select>
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">Photo / Document URL</label>
            <input
              type="url"
              required
              value={docForm.url}
              onChange={(e) => setDocForm({ ...docForm, url: e.target.value })}
              className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg font-mono"
            />
          </div>

          <div className="flex justify-end space-x-2 pt-3 border-t border-slate-100">
            <Button type="button" variant="outline" onClick={() => setIsDocModalOpen(false)} className="text-xs">
              Cancel
            </Button>
            <Button type="submit" className="text-xs bg-indigo-600 hover:bg-indigo-700 text-white font-bold">
              Save to Subscriber Vault
            </Button>
          </div>
        </form>
      </Modal>

      {/* MODAL: ASSIGN STOCK ASSET */}
      <Modal
        isOpen={isAssetModalOpen}
        onClose={() => setIsAssetModalOpen(false)}
        title="Assign Hardware Stock Item"
        subtitle="Binds an inventory item to this customer profile."
      >
        <form onSubmit={handleAssignAsset} className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">Asset Category</label>
              <select
                value={assetForm.category}
                onChange={(e) => setAssetForm({ ...assetForm, category: e.target.value })}
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white font-semibold"
              >
                <option value="ONT">ONT Terminal</option>
                <option value="ROUTER">Wi-Fi 6 Router</option>
                <option value="SFP_TRANSCEIVER">SFP Optical Module</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">Serial Number</label>
              <input
                type="text"
                required
                placeholder="e.g. GNXS-2026-991"
                value={assetForm.serialNumber}
                onChange={(e) => setAssetForm({ ...assetForm, serialNumber: e.target.value })}
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg font-mono font-bold"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">Brand</label>
              <input
                type="text"
                value={assetForm.brand}
                onChange={(e) => setAssetForm({ ...assetForm, brand: e.target.value })}
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">Model Name</label>
              <input
                type="text"
                value={assetForm.modelName}
                onChange={(e) => setAssetForm({ ...assetForm, modelName: e.target.value })}
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
              />
            </div>
          </div>

          <div className="flex justify-end space-x-2 pt-3 border-t border-slate-100">
            <Button type="button" variant="outline" onClick={() => setIsAssetModalOpen(false)} className="text-xs">
              Cancel
            </Button>
            <Button type="submit" className="text-xs bg-sky-600 hover:bg-sky-700 text-white font-bold">
              Assign to Customer
            </Button>
          </div>
        </form>
      </Modal>

      {/* MODAL: RETRIGGER WHATSAPP */}
      <Modal
        isOpen={isWhatsAppModalOpen}
        onClose={() => setIsWhatsAppModalOpen(false)}
        title="Retrigger WhatsApp Notification"
        subtitle={`Dispatches instant alert to ${customer?.phone}`}
      >
        <form onSubmit={handleSendWhatsApp} className="space-y-4">
          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">Notification Event Type</label>
            <select
              value={whatsAppForm.eventType}
              onChange={(e) => setWhatsAppForm({ ...whatsAppForm, eventType: e.target.value })}
              className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white font-semibold"
            >
              <option value="PAYMENT_RECEIVED">Payment Received & Receipt</option>
              <option value="PLAN_RENEWED">Plan Renewed Confirmation</option>
              <option value="PLAN_EXPIRING_3D">Plan Expiring in 3 Days Reminder</option>
              <option value="PLAN_EXPIRING_1D">Plan Expiring in 1 Day Final Reminder</option>
              <option value="PLAN_EXPIRED">Subscription Expired Alert</option>
            </select>
          </div>

          <div className="flex justify-end space-x-2 pt-3 border-t border-slate-100">
            <Button type="button" variant="outline" onClick={() => setIsWhatsAppModalOpen(false)} className="text-xs">
              Cancel
            </Button>
            <Button type="submit" className="text-xs bg-emerald-600 hover:bg-emerald-700 text-white font-bold">
              Dispatch WhatsApp Alert
            </Button>
          </div>
        </form>
      </Modal>

      {/* MODAL: EDIT WAN PROFILE */}
      <Modal
        isOpen={isEditWanModalOpen}
        onClose={() => setIsEditWanModalOpen(false)}
        title="Edit WAN / PPPoE Configuration"
        subtitle="Queues TR-069 SetParameterValues update directly to customer ONT"
      >
        <form onSubmit={handleSaveWanEdit} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">Profile Name</label>
              <input
                type="text"
                value={editWanForm.name}
                onChange={(e) => setEditWanForm({ ...editWanForm, name: e.target.value })}
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg font-mono"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">Connection Type</label>
              <select
                value={editWanForm.connectionType}
                onChange={(e) => setEditWanForm({ ...editWanForm, connectionType: e.target.value })}
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
              >
                <option value="PPPoE">PPPoE (Routed)</option>
                <option value="IPoE">IPoE (DHCP)</option>
                <option value="Static">Static IP</option>
                <option value="Bridge">Bridge Mode</option>
              </select>
            </div>
          </div>

          {editWanForm.connectionType === 'PPPoE' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">PPPoE Username</label>
                <input
                  type="text"
                  value={editWanForm.pppoeUsername}
                  onChange={(e) => setEditWanForm({ ...editWanForm, pppoeUsername: e.target.value })}
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg font-mono"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">PPPoE Password (leave blank to keep)</label>
                <input
                  type="password"
                  placeholder="••••••••"
                  value={editWanForm.pppoePassword}
                  onChange={(e) => setEditWanForm({ ...editWanForm, pppoePassword: e.target.value })}
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg font-mono"
                />
              </div>
            </div>
          )}

          {editWanForm.connectionType === 'Static' && (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">IP Address</label>
                <input
                  type="text"
                  value={editWanForm.ipAddress}
                  onChange={(e) => setEditWanForm({ ...editWanForm, ipAddress: e.target.value })}
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg font-mono"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Subnet Mask</label>
                <input
                  type="text"
                  value={editWanForm.subnetMask}
                  onChange={(e) => setEditWanForm({ ...editWanForm, subnetMask: e.target.value })}
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg font-mono"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Default Gateway</label>
                <input
                  type="text"
                  value={editWanForm.gateway}
                  onChange={(e) => setEditWanForm({ ...editWanForm, gateway: e.target.value })}
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg font-mono"
                />
              </div>
            </div>
          )}

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 items-end">
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">VLAN Mode</label>
              <select
                value={editWanForm.vlanEnabled ? 'TAG' : 'UNTAG'}
                onChange={(e) => setEditWanForm({ ...editWanForm, vlanEnabled: e.target.value === 'TAG' })}
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
              >
                <option value="TAG">Tagged</option>
                <option value="UNTAG">Untagged</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">VLAN ID</label>
              <input
                type="number"
                min={1}
                max={4094}
                disabled={!editWanForm.vlanEnabled}
                value={editWanForm.vlanId}
                onChange={(e) => setEditWanForm({ ...editWanForm, vlanId: e.target.value })}
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg font-mono disabled:bg-slate-100"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">MTU Size</label>
              <input
                type="number"
                min={576}
                max={1500}
                value={editWanForm.mtu}
                onChange={(e) => setEditWanForm({ ...editWanForm, mtu: e.target.value })}
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg font-mono"
              />
            </div>
            <label className="flex items-center space-x-2 text-xs font-bold text-slate-700 pb-2">
              <input
                type="checkbox"
                checked={editWanForm.connectionType === 'Bridge' ? false : editWanForm.natEnabled}
                disabled={editWanForm.connectionType === 'Bridge'}
                onChange={(e) => setEditWanForm({ ...editWanForm, natEnabled: e.target.checked })}
                className="rounded border-slate-300"
              />
              <span>Enable NAT</span>
            </label>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">Primary DNS</label>
              <input
                type="text"
                placeholder="8.8.8.8"
                value={editWanForm.primaryDns}
                onChange={(e) => setEditWanForm({ ...editWanForm, primaryDns: e.target.value })}
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg font-mono"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">Secondary DNS</label>
              <input
                type="text"
                placeholder="1.1.1.1"
                value={editWanForm.secondaryDns}
                onChange={(e) => setEditWanForm({ ...editWanForm, secondaryDns: e.target.value })}
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg font-mono"
              />
            </div>
          </div>

          <div className="flex justify-end space-x-2 pt-3 border-t border-slate-100">
            <Button type="button" variant="outline" onClick={() => setIsEditWanModalOpen(false)} className="text-xs">
              Cancel
            </Button>
            <Button type="submit" disabled={editWanSubmitting} className="text-xs bg-indigo-600 hover:bg-indigo-700 text-white font-bold">
              {editWanSubmitting ? 'Queuing Push...' : 'Save & Push to ONT'}
            </Button>
          </div>
        </form>
      </Modal>

      {/* MODAL: BIND / REASSIGN ONT ROUTER BY MAC OR SERIAL */}
      <Modal
        isOpen={isBindModalOpen}
        onClose={() => setIsBindModalOpen(false)}
        title={device ? 'Swap / Rebind ONT Router' : 'Bind ONT Router to Customer'}
        subtitle="Manually assign an ONT by its hardware MAC Address or Serial Number. Automatically syncs PPPoE and Wi-Fi."
      >
        <form onSubmit={handleBindDevice} className="space-y-4">
          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">
              ONT MAC Address or Serial Number
            </label>
            <input
              type="text"
              required
              placeholder="e.g. 70:2E:22:AA:BB:CC or GNXS2026991"
              value={bindMacOrSerial}
              onChange={(e) => setBindMacOrSerial(e.target.value)}
              className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg font-mono font-bold"
            />
            <p className="text-[11px] text-slate-500 mt-1">
              Enter the replacement router's MAC address printed on the ONT sticker. Any existing lock will be cleanly unlinked and subscriber credentials preserved.
            </p>
          </div>

          <div className="flex justify-end space-x-2 pt-3 border-t border-slate-100">
            <Button type="button" variant="outline" onClick={() => setIsBindModalOpen(false)} className="text-xs">
              Cancel
            </Button>
            <Button type="submit" disabled={bindLoading} className="text-xs bg-indigo-600 hover:bg-indigo-700 text-white font-bold">
              {bindLoading ? 'Binding...' : 'Bind & Sync Router'}
            </Button>
          </div>
        </form>
      </Modal>

      {/* LIGHTBOX MODAL */}
      {selectedPhoto && (
        <div
          className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4"
          onClick={() => setSelectedPhoto(null)}
        >
          <div className="relative max-w-3xl max-h-[90vh] overflow-hidden rounded-2xl bg-black p-2">
            <img src={selectedPhoto} alt="Preview" className="max-w-full max-h-[85vh] object-contain rounded-xl" />
            <button
              onClick={() => setSelectedPhoto(null)}
              className="absolute top-4 right-4 bg-white/20 hover:bg-white/40 text-white rounded-full p-2 text-xs font-bold font-mono"
            >
              ✕ Close
            </button>
          </div>
        </div>
      )}
    </Shell>
  );
};
