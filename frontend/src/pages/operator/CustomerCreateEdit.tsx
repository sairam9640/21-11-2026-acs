import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  User,
  Phone,
  Mail,
  MapPin,
  Radio,
  FileText,
  UploadCloud,
  CheckCircle2,
  Image as ImageIcon,
  ShieldCheck,
  Zap,
} from 'lucide-react';
import { Shell } from '../../components/layout/Shell.js';
import { Button, Input } from '../../components/ui/Button.js';
import { Badge } from '../../components/ui/Badge.js';
import { api } from '../../services/api.js';

export const CustomerCreateEdit: React.FC = () => {
  const [formData, setFormData] = useState({
    fullName: '',
    phone: '',
    altPhone: '',
    email: '',
    portalPassword: '',
    door: '',
    building: '',
    street: '',
    landmark: '',
    area: '',
    city: 'Hyderabad',
    state: 'Telangana',
    pincode: '500081',
    planId: '',
    planName: '',
    downloadSpeedMbps: 100,
    uploadSpeedMbps: 100,
    monthlyFee: 699,
    dataLimitGb: 0,
    billingCycleDays: 30,
    assignedDeviceId: '',
    pppoeUsername: '',
    pppoePassword: '',
    vlanMode: 'TAG' as 'TAG' | 'UNTAG',
    vlanId: 100,
    kycDocType: 'aadhaar',
    kycDocNumber: '',
  });

  const [idFrontPreview, setIdFrontPreview] = useState<string | null>(null);
  const [idBackPreview, setIdBackPreview] = useState<string | null>(null);
  const [photoPreview, setPhotoPreview] = useState<string | null>(null);

  const [catalogPlans, setCatalogPlans] = useState<any[]>([]);
  const [plansLoading, setPlansLoading] = useState(true);
  const [devices, setDevices] = useState<any[]>([]);
  const [showOnlyUnassigned, setShowOnlyUnassigned] = useState(true);
  const [deviceSearch, setDeviceSearch] = useState('');
  const [selectedDevDetails, setSelectedDevDetails] = useState<any | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const navigate = useNavigate();

  const resolveDeviceInternetWan = (dev: any) => {
    const profiles = Array.isArray(dev?.wanProfiles) ? dev.wanProfiles : [];
    return (
      profiles.find((p: any) => {
        const svc = `${p.name || ''} ${p.serviceType || ''} ${p.bearerService || ''}`.toUpperCase();
        const isMgmtOnly = (/TR069|MGMT/.test(svc) || p.isProtected) && !/INTERNET/.test(svc);
        return !isMgmtOnly && (p.bearerService === 'INTERNET' || p.serviceType === 'INTERNET' || p.connectionType === 'PPPoE' || /INTERNET/i.test(p.name || ''));
      }) ||
      profiles.find((p: any) => !p.isProtected && p.serviceType !== 'TR069') ||
      profiles[0]
    );
  };

  const handleDeviceSelect = (deviceId: string) => {
    const dev = devices.find((d) => d._id === deviceId);
    if (dev) {
      const internetWan = resolveDeviceInternetWan(dev);
      const pppoeUser =
        dev.pppoeUsername ||
        internetWan?.pppoeUsername ||
        (dev.macAddress ? `${dev.macAddress.replace(/[:.-]/g, '').slice(-8).toLowerCase()}@isp` : '');
      const rawVlan = dev.wanVlan || internetWan?.vlanId;
      const vidFromName = String(internetWan?.name || '').match(/VID_(\d+)/i);
      const vlan = rawVlan && Number(rawVlan) > 0
        ? Number(rawVlan)
        : (vidFromName ? Number(vidFromName[1]) : 100);
      const isUntagged = internetWan?.vlanMode === 'UNTAG' || internetWan?.vlanEnabled === false;

      setFormData((prev) => ({
        ...prev,
        assignedDeviceId: deviceId,
        pppoeUsername: pppoeUser || prev.pppoeUsername,
        vlanMode: isUntagged && !rawVlan ? 'UNTAG' : 'TAG',
        vlanId: vlan || prev.vlanId || 100,
      }));
      setSelectedDevDetails({ ...dev, _resolvedInternetWan: internetWan, _resolvedVlan: vlan });
    } else {
      setFormData((prev) => ({ ...prev, assignedDeviceId: '' }));
      setSelectedDevDetails(null);
    }
  };

  useEffect(() => {
    const loadInitialCatalogAndInventory = async () => {
      setPlansLoading(true);
      const [plansRes, devRes] = await Promise.all([
        api.getPlanCatalog({ status: 'active' }).catch(() => ({ success: false, plans: [] })),
        api.getDevices({ limit: 500 }).catch(() => ({ success: false, devices: [] })),
      ]);

      if (plansRes?.success && Array.isArray(plansRes.plans)) {
        const activePlans = plansRes.plans;
        setCatalogPlans(activePlans);
        if (activePlans.length > 0) {
          const first = activePlans[0];
          setFormData((prev) => ({
            ...prev,
            planId: first._id,
            planName: first.name,
            downloadSpeedMbps: Number(first.downloadSpeedMbps || 100),
            uploadSpeedMbps: Number(first.uploadSpeedMbps || first.downloadSpeedMbps || 100),
            monthlyFee: Number(first.price ?? 699),
            dataLimitGb: Number(first.dataLimitGb ?? 0),
            billingCycleDays: Number(first.billingCycleDays || 30),
          }));
        }
      }
      setPlansLoading(false);

      if (devRes?.success) {
        setDevices(devRes.devices || []);
      }
    };
    loadInitialCatalogAndInventory();
  }, []);

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>, target: 'front' | 'back' | 'photo') => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = () => {
      const result = reader.result as string;
      if (target === 'front') setIdFrontPreview(result);
      if (target === 'back') setIdBackPreview(result);
      if (target === 'photo') setPhotoPreview(result);
    };
    reader.readAsDataURL(file);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsLoading(true);

    const fullStreetAddress = [formData.door, formData.building, formData.street, formData.landmark]
      .filter(Boolean)
      .join(', ');

    const cycleDays = Number(formData.billingCycleDays || 30);
    const res = await api.createCustomer({
      fullName: formData.fullName,
      phone: formData.phone,
      email: formData.email || `${formData.phone.replace(/[^0-9]/g, '')}@customer.isp.local`,
      ...(formData.portalPassword.trim() ? { portalPassword: formData.portalPassword.trim() } : {}),
      address: {
        door: formData.door,
        building: formData.building,
        street: fullStreetAddress || formData.street || 'Main Road',
        area: formData.area || 'Central Area',
        city: formData.city,
        state: formData.state,
        pincode: formData.pincode,
        coordinates: { lat: 17.385, lng: 78.4867 },
      },
      kyc: {
        documentType: formData.kycDocType as any,
        documentNumber: formData.kycDocNumber || 'NOT_PROVIDED',
        idProofFrontUrl: idFrontPreview || undefined,
        idProofBackUrl: idBackPreview || undefined,
        customerPhotoUrl: photoPreview || undefined,
        status: 'verified',
        verifiedAt: new Date(),
      },
      servicePlan: {
        planId: formData.planId || `plan_${formData.downloadSpeedMbps}m`,
        name: formData.planName || `${formData.downloadSpeedMbps} Mbps Broadband Plan`,
        downloadSpeedMbps: Number(formData.downloadSpeedMbps),
        uploadSpeedMbps: Number(formData.uploadSpeedMbps || formData.downloadSpeedMbps),
        monthlyFee: Number(formData.monthlyFee),
        dataLimitGb: Number(formData.dataLimitGb || 0),
        billingCycleDays: cycleDays,
        currentCycleUsageGb: 0,
        billingStatus: 'paid',
        renewalDate: new Date(Date.now() + cycleDays * 86400000),
      },
      wanConfig: {
        connectionType: 'PPPoE',
        pppoeUsername: formData.pppoeUsername || `${formData.phone.replace(/[^0-9]/g, '')}@isp`,
        ...(formData.pppoePassword ? { pppoePassword: formData.pppoePassword } : {}),
        vlanMode: formData.vlanMode,
        vlanEnabled: formData.vlanMode === 'TAG',
        vlanId: formData.vlanMode === 'TAG' ? Number(formData.vlanId) : 0,
        dnsPrimary: '8.8.8.8',
        dnsSecondary: '1.1.1.1',
      },
      assignedDeviceId: formData.assignedDeviceId || undefined,
    });

    setIsLoading(false);

    if (res.success && res.customer) {
      navigate(`/operator/customers/${res.customer._id}`);
    } else {
      alert(res.error || 'Failed to provision customer');
    }
  };

  return (
    <Shell
      portalType="operator"
      title="Provision Subscriber & Service Binding"
      breadcrumbs={[{ label: 'Customers', href: '/operator/customers' }, { label: 'New Subscriber' }]}
    >
      <div className="max-w-4xl mx-auto pb-12">
        <form onSubmit={handleSubmit} className="bg-white border border-[#E2E8F0] rounded-2xl p-6 sm:p-8 space-y-8 shadow-xl">
          
          {/* SECTION 1: CUSTOMER IDENTITY */}
          <div className="space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-[#E2E8F0]">
              <h3 className="text-sm font-bold text-[#0F172A] flex items-center space-x-2">
                <User className="w-4 h-4 text-[#1677FF]" />
                <span>1. Subscriber Profile & Contact Info</span>
              </h3>
              <Badge variant="info">Primary Info</Badge>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <Input
                label="Full Name / Subscriber Name"
                required
                placeholder="e.g. Kiran Rao"
                value={formData.fullName}
                onChange={(e) => setFormData({ ...formData, fullName: e.target.value })}
              />
              <Input
                label="Primary Mobile Number"
                required
                placeholder="+91 98450 12345"
                value={formData.phone}
                onChange={(e) => setFormData({ ...formData, phone: e.target.value })}
                helperText="Used for customer self-service login and billing alerts."
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <Input
                label="Alternate Phone Number"
                placeholder="+91 98450 54321"
                value={formData.altPhone}
                onChange={(e) => setFormData({ ...formData, altPhone: e.target.value })}
              />
              <Input
                label="Email Address"
                type="email"
                placeholder="kiran.rao@example.com"
                value={formData.email}
                onChange={(e) => setFormData({ ...formData, email: e.target.value })}
              />
              <Input
                label="Portal Password (Optional)"
                type="password"
                placeholder="Min 4 chars for customer login"
                value={formData.portalPassword}
                onChange={(e) => setFormData({ ...formData, portalPassword: e.target.value })}
              />
            </div>
          </div>

          {/* SECTION 2: INSTALLATION ADDRESS */}
          <div className="border-t border-[#E2E8F0] pt-6 space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-[#E2E8F0]">
              <h3 className="text-sm font-bold text-[#0F172A] flex items-center space-x-2">
                <MapPin className="w-4 h-4 text-[#047857]" />
                <span>2. Installation Premise & Billing Address</span>
              </h3>
              <Badge variant="success">Premise Details</Badge>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <Input
                label="Flat / House / Door #"
                placeholder="Flat 402, 4th Floor"
                value={formData.door}
                onChange={(e) => setFormData({ ...formData, door: e.target.value })}
              />
              <Input
                label="Building / Society Name"
                placeholder="Green Glen Residency"
                value={formData.building}
                onChange={(e) => setFormData({ ...formData, building: e.target.value })}
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <Input
                label="Street / Main Road"
                required
                placeholder="100 Feet Road, 4th Cross"
                value={formData.street}
                onChange={(e) => setFormData({ ...formData, street: e.target.value })}
              />
              <Input
                label="Landmark"
                placeholder="Opposite Water Tank / Near Metro Station"
                value={formData.landmark}
                onChange={(e) => setFormData({ ...formData, landmark: e.target.value })}
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <Input
                label="Area / Colony"
                required
                placeholder="Madhapur / Hitech City"
                value={formData.area}
                onChange={(e) => setFormData({ ...formData, area: e.target.value })}
              />
              <Input
                label="City"
                required
                placeholder="Hyderabad"
                value={formData.city}
                onChange={(e) => setFormData({ ...formData, city: e.target.value })}
              />
              <Input
                label="State"
                required
                placeholder="Telangana"
                value={formData.state}
                onChange={(e) => setFormData({ ...formData, state: e.target.value })}
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <Input
                label="PIN Code"
                required
                placeholder="500081"
                value={formData.pincode}
                onChange={(e) => setFormData({ ...formData, pincode: e.target.value })}
              />
            </div>
          </div>

          {/* SECTION 3: KYC COMPLIANCE & DOCUMENT UPLOAD */}
          <div className="border-t border-[#E2E8F0] pt-6 space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-[#E2E8F0]">
              <h3 className="text-sm font-bold text-[#0F172A] flex items-center space-x-2">
                <ShieldCheck className="w-4 h-4 text-[#6D28D9]" />
                <span>3. KYC Verification & Document Upload</span>
              </h3>
              <Badge variant="warning">Compliance</Badge>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <label className="block text-xs font-semibold text-[#334155]">KYC ID Document Type</label>
                <select
                  className="w-full bg-[#F8FAFC] border border-[#E2E8F0] rounded-lg px-3.5 py-2 text-sm text-[#0F172A] focus:outline-none focus:ring-1 focus:ring-sky-500"
                  value={formData.kycDocType}
                  onChange={(e) => setFormData({ ...formData, kycDocType: e.target.value })}
                >
                  <option value="aadhaar">Aadhaar Card (UIDAI)</option>
                  <option value="pan">PAN Card (Income Tax Dept)</option>
                  <option value="voter_id">Voter ID Card (Election Commission)</option>
                  <option value="driving_license">Driving License</option>
                  <option value="passport">Passport</option>
                  <option value="other">Other Official Government ID</option>
                </select>
              </div>

              <Input
                label="KYC Document Number"
                required
                placeholder="e.g. 12-digit Aadhaar / 10-digit PAN"
                value={formData.kycDocNumber}
                onChange={(e) => setFormData({ ...formData, kycDocNumber: e.target.value })}
              />
            </div>

            {/* Document Upload Grid */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-2">
              {/* ID Proof Front */}
              <div className="p-4 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0] text-center space-y-3">
                <p className="text-xs font-semibold text-[#334155]">ID Proof (Front Side)</p>
                {idFrontPreview ? (
                  <div className="relative rounded-lg overflow-hidden border border-emerald-500/40 h-28 bg-white flex items-center justify-center">
                    <img src={idFrontPreview} alt="ID Front" className="max-h-full object-contain" />
                    <button
                      type="button"
                      onClick={() => setIdFrontPreview(null)}
                      className="absolute top-1 right-1 bg-rose-600/80 text-white rounded px-1.5 py-0.5 text-[10px]"
                    >
                      Remove
                    </button>
                  </div>
                ) : (
                  <label className="border-2 border-dashed border-[#CBD5E1] hover:border-sky-500 rounded-lg p-4 flex flex-col items-center justify-center cursor-pointer transition h-28 text-[#64748B] hover:text-[#1E293B]">
                    <UploadCloud className="w-6 h-6 mb-1 text-[#1677FF]" />
                    <span className="text-[11px]">Upload Front Photo</span>
                    <input type="file" accept="image/*,.pdf" className="hidden" onChange={(e) => handleFileUpload(e, 'front')} />
                  </label>
                )}
              </div>

              {/* ID Proof Back */}
              <div className="p-4 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0] text-center space-y-3">
                <p className="text-xs font-semibold text-[#334155]">ID Proof (Back Side)</p>
                {idBackPreview ? (
                  <div className="relative rounded-lg overflow-hidden border border-emerald-500/40 h-28 bg-white flex items-center justify-center">
                    <img src={idBackPreview} alt="ID Back" className="max-h-full object-contain" />
                    <button
                      type="button"
                      onClick={() => setIdBackPreview(null)}
                      className="absolute top-1 right-1 bg-rose-600/80 text-white rounded px-1.5 py-0.5 text-[10px]"
                    >
                      Remove
                    </button>
                  </div>
                ) : (
                  <label className="border-2 border-dashed border-[#CBD5E1] hover:border-sky-500 rounded-lg p-4 flex flex-col items-center justify-center cursor-pointer transition h-28 text-[#64748B] hover:text-[#1E293B]">
                    <UploadCloud className="w-6 h-6 mb-1 text-[#047857]" />
                    <span className="text-[11px]">Upload Back Photo</span>
                    <input type="file" accept="image/*,.pdf" className="hidden" onChange={(e) => handleFileUpload(e, 'back')} />
                  </label>
                )}
              </div>

              {/* Customer Live Photo */}
              <div className="p-4 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0] text-center space-y-3">
                <p className="text-xs font-semibold text-[#334155]">Subscriber Photo</p>
                {photoPreview ? (
                  <div className="relative rounded-lg overflow-hidden border border-emerald-500/40 h-28 bg-white flex items-center justify-center">
                    <img src={photoPreview} alt="Subscriber Photo" className="max-h-full object-contain" />
                    <button
                      type="button"
                      onClick={() => setPhotoPreview(null)}
                      className="absolute top-1 right-1 bg-rose-600/80 text-white rounded px-1.5 py-0.5 text-[10px]"
                    >
                      Remove
                    </button>
                  </div>
                ) : (
                  <label className="border-2 border-dashed border-[#CBD5E1] hover:border-sky-500 rounded-lg p-4 flex flex-col items-center justify-center cursor-pointer transition h-28 text-[#64748B] hover:text-[#1E293B]">
                    <ImageIcon className="w-6 h-6 mb-1 text-[#6D28D9]" />
                    <span className="text-[11px]">Upload Photo</span>
                    <input type="file" accept="image/*" className="hidden" onChange={(e) => handleFileUpload(e, 'photo')} />
                  </label>
                )}
              </div>
            </div>
          </div>

          {/* SECTION 4: SERVICE PLAN SELECTION */}
          <div className="border-t border-[#E2E8F0] pt-6 space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-[#E2E8F0]">
              <h3 className="text-sm font-bold text-[#0F172A] flex items-center space-x-2">
                <Zap className="w-4 h-4 text-[#B45309]" />
                <span>4. FTTH Broadband Service Plan (Plans &amp; Subscriptions Catalog)</span>
              </h3>
              <button
                type="button"
                onClick={() => navigate('/operator/plans')}
                className="text-xs font-semibold text-[#1677FF] hover:underline"
              >
                + Manage Plans &amp; Subscriptions
              </button>
            </div>

            {plansLoading ? (
              <div className="p-4 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0] text-xs text-[#64748B]">
                Loading active plans from Plans &amp; Subscriptions...
              </div>
            ) : catalogPlans.length > 0 ? (
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                {catalogPlans.map((p) => {
                  const isSelected = formData.planId === p._id;
                  return (
                    <div
                      key={p._id}
                      onClick={() =>
                        setFormData({
                          ...formData,
                          planId: p._id,
                          planName: p.name,
                          downloadSpeedMbps: Number(p.downloadSpeedMbps || 100),
                          uploadSpeedMbps: Number(p.uploadSpeedMbps || p.downloadSpeedMbps || 100),
                          monthlyFee: Number(p.price ?? 0),
                          dataLimitGb: Number(p.dataLimitGb ?? 0),
                          billingCycleDays: Number(p.billingCycleDays || 30),
                        })
                      }
                      className={`p-3.5 rounded-xl border cursor-pointer transition ${
                        isSelected
                          ? 'bg-[#EFF6FF] border-sky-500 ring-1 ring-sky-500 text-[#0F172A]'
                          : 'bg-[#F8FAFC] border-[#E2E8F0] text-[#334155] hover:border-[#CBD5E1]'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <p className="font-semibold text-xs">{p.name}</p>
                        {p.code && (
                          <span className="text-[9px] font-mono px-1.5 py-0.5 rounded bg-white border border-[#E2E8F0] text-[#64748B]">
                            {p.code}
                          </span>
                        )}
                      </div>
                      <p className="text-sm font-bold text-[#1677FF] mt-1">
                        ₹{p.price}
                        <span className="text-[10px] font-normal text-[#64748B]"> / {p.billingCycleDays || 30}d</span>
                      </p>
                      <p className="text-[10px] text-[#64748B] mt-0.5">
                        {p.downloadSpeedMbps} Mbps Down / {p.uploadSpeedMbps || p.downloadSpeedMbps} Mbps Up •{' '}
                        {p.dataLimitGb && p.dataLimitGb > 0 ? `${p.dataLimitGb} GB` : 'Unlimited'}
                      </p>
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="p-4 rounded-xl bg-amber-50 border border-amber-200 space-y-3">
                <div className="flex items-center justify-between gap-3">
                  <p className="text-xs font-semibold text-amber-900">
                    No active plans found in Plans &amp; Subscriptions. Add your plans first or enter custom plan details below:
                  </p>
                  <Button type="button" size="sm" variant="outline" onClick={() => navigate('/operator/plans')}>
                    Go to Plans &amp; Subscriptions
                  </Button>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <Input
                    label="Plan Name"
                    required
                    value={formData.planName}
                    placeholder="e.g. Ultra 100 Mbps"
                    onChange={(e) => setFormData({ ...formData, planName: e.target.value })}
                  />
                  <Input
                    label="Speed (Mbps)"
                    type="number"
                    required
                    value={formData.downloadSpeedMbps}
                    onChange={(e) => setFormData({ ...formData, downloadSpeedMbps: Number(e.target.value), uploadSpeedMbps: Number(e.target.value) })}
                  />
                  <Input
                    label="Monthly Fee (₹)"
                    type="number"
                    required
                    value={formData.monthlyFee}
                    onChange={(e) => setFormData({ ...formData, monthlyFee: Number(e.target.value) })}
                  />
                </div>
              </div>
            )}
          </div>

          {/* SECTION 5: ONT HARDWARE & WAN PROVISIONING */}
          <div className="border-t border-[#E2E8F0] pt-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[#E2E8F0]">
              <h3 className="text-sm font-bold text-[#0F172A] flex items-center space-x-2">
                <Radio className="w-4 h-4 text-[#6D28D9]" />
                <span>5. ONT Hardware Assignment (Device Inventory) &amp; WAN PPPoE / VLAN</span>
              </h3>
              <label className="flex items-center space-x-1.5 text-xs text-[#475569] cursor-pointer">
                <input
                  type="checkbox"
                  checked={showOnlyUnassigned}
                  onChange={(e) => setShowOnlyUnassigned(e.target.checked)}
                  className="rounded border-slate-300"
                />
                <span>Only Unassigned ONTs ({devices.filter((d) => !d.customerId && !d.assigned).length})</span>
              </label>
            </div>

            {(() => {
              const filteredInventory = devices.filter((d) => {
                if (showOnlyUnassigned && (d.customerId || d.assigned) && d._id !== formData.assignedDeviceId) {
                  return false;
                }
                if (deviceSearch.trim()) {
                  const q = deviceSearch.trim().toLowerCase();
                  return (
                    String(d.serialNumber || '').toLowerCase().includes(q) ||
                    String(d.macAddress || '').toLowerCase().includes(q) ||
                    String(d.modelName || '').toLowerCase().includes(q) ||
                    String(d.manufacturer || '').toLowerCase().includes(q)
                  );
                }
                return true;
              });

              return (
                <div className="space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                    <Input
                      label="Search Device Inventory (Serial / MAC / Model)"
                      placeholder="Filter ONTs..."
                      value={deviceSearch}
                      onChange={(e) => setDeviceSearch(e.target.value)}
                    />
                    <div className="sm:col-span-2 space-y-1.5">
                      <label className="block text-xs font-semibold text-[#334155]">
                        Select ONT / Router from Device Inventory ({filteredInventory.length} matching)
                      </label>
                      <select
                        className="w-full bg-[#F8FAFC] border border-[#E2E8F0] rounded-lg px-3.5 py-2 text-sm text-[#0F172A] focus:outline-none focus:ring-1 focus:ring-sky-500 font-mono"
                        value={formData.assignedDeviceId}
                        onChange={(e) => handleDeviceSelect(e.target.value)}
                      >
                        <option value="">-- Assign ONT Later --</option>
                        {filteredInventory.map((d) => {
                          const assignedBadge = d.customerId
                            ? ` [Assigned: ${d.customerId?.fullName || d.customerId?.accountNumber || 'Customer'}]`
                            : ' [Available]';
                          return (
                            <option key={d._id} value={d._id}>
                              {d.macAddress ? `[MAC: ${d.macAddress}] ` : ''}{d.serialNumber} ({d.manufacturer || ''} {d.modelName || ''} • {d.status}){assignedBadge}
                            </option>
                          );
                        })}
                      </select>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
                    <Input
                      label="PPPoE Username"
                      placeholder={`${formData.phone || '9845012345'}@isp`}
                      value={formData.pppoeUsername}
                      onChange={(e) => setFormData({ ...formData, pppoeUsername: e.target.value })}
                    />
                    <Input
                      label="PPPoE Password (Optional)"
                      type="password"
                      placeholder="••••••••"
                      value={formData.pppoePassword}
                      onChange={(e) => setFormData({ ...formData, pppoePassword: e.target.value })}
                    />
                    <div className="space-y-1.5">
                      <label className="block text-xs font-semibold text-[#334155]">VLAN Tagging Mode</label>
                      <select
                        className="w-full bg-[#F8FAFC] border border-[#E2E8F0] rounded-lg px-3.5 py-2 text-sm text-[#0F172A] focus:outline-none focus:ring-1 focus:ring-sky-500"
                        value={formData.vlanMode}
                        onChange={(e) => setFormData({ ...formData, vlanMode: e.target.value as 'TAG' | 'UNTAG' })}
                      >
                        <option value="TAG">Tagged (802.1Q)</option>
                        <option value="UNTAG">Untagged / Transparent</option>
                      </select>
                    </div>
                    <Input
                      label="VLAN ID (1 - 4094)"
                      type="number"
                      min={1}
                      max={4094}
                      disabled={formData.vlanMode === 'UNTAG'}
                      value={formData.vlanId}
                      onChange={(e) => setFormData({ ...formData, vlanId: Number(e.target.value) })}
                    />
                  </div>
                </div>
              );
            })()}

            {/* ONT AUTO-SYNCED DATA PREVIEW CARD */}
            {selectedDevDetails && (
              <div className="p-4 bg-emerald-50/70 border border-emerald-200 rounded-xl space-y-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center space-x-2">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                    <span className="text-xs font-bold text-emerald-900 uppercase">ONT Data Auto-Synced from Device Inventory</span>
                  </div>
                  <Badge variant={selectedDevDetails.status === 'online' ? 'success' : 'warning'} className="text-[10px]">
                    {selectedDevDetails.status === 'online' ? 'TR-069 Online' : 'Offline'}
                  </Badge>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 text-xs font-mono">
                  <div className="p-2 bg-white rounded-lg border border-emerald-100">
                    <span className="text-[10px] text-slate-400 uppercase font-sans font-bold block">MAC Address</span>
                    <span className="font-bold text-slate-800">{selectedDevDetails.macAddress || 'N/A'}</span>
                  </div>
                  <div className="p-2 bg-white rounded-lg border border-emerald-100">
                    <span className="text-[10px] text-slate-400 uppercase font-sans font-bold block">Hardware Serial</span>
                    <span className="font-bold text-slate-800">{selectedDevDetails.serialNumber}</span>
                  </div>
                  <div className="p-2 bg-white rounded-lg border border-emerald-100">
                    <span className="text-[10px] text-slate-400 uppercase font-sans font-bold block">Wi-Fi 2.4G SSID</span>
                    <span className="font-bold text-slate-800 truncate block">{selectedDevDetails.wifi24?.ssid || 'Default SSID'}</span>
                  </div>
                  <div className="p-2 bg-white rounded-lg border border-emerald-100">
                    <span className="text-[10px] text-slate-400 uppercase font-sans font-bold block">Optical RX Power</span>
                    <span className={`font-bold ${selectedDevDetails.currentRxPowerDbm != null && selectedDevDetails.currentRxPowerDbm < -27 ? 'text-rose-600' : 'text-emerald-700'}`}>
                      {selectedDevDetails.currentRxPowerDbm != null ? `${Number(selectedDevDetails.currentRxPowerDbm).toFixed(2)} dBm` : 'N/A'}
                    </span>
                  </div>
                  <div className="p-2 bg-white rounded-lg border border-emerald-100">
                    <span className="text-[10px] text-slate-400 uppercase font-sans font-bold block">Synced PPPoE</span>
                    <span className="font-bold text-slate-800 truncate block">
                      {selectedDevDetails.pppoeUsername || selectedDevDetails._resolvedInternetWan?.pppoeUsername || 'Pending'}
                    </span>
                  </div>
                  <div className="p-2 bg-white rounded-lg border border-emerald-100">
                    <span className="text-[10px] text-slate-400 uppercase font-sans font-bold block">Synced VLAN</span>
                    <span className="font-bold text-slate-800">
                      {selectedDevDetails._resolvedVlan ? `VLAN ${selectedDevDetails._resolvedVlan}` : 'Untagged'}
                    </span>
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Form Actions */}
          <div className="flex justify-end space-x-3 pt-6 border-t border-[#E2E8F0]">
            <Button type="button" variant="outline" onClick={() => navigate('/operator/customers')}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" isLoading={isLoading}>
              <CheckCircle2 className="w-4 h-4 mr-1.5" />
              Provision & Activate Subscriber
            </Button>
          </div>
        </form>
      </div>
    </Shell>
  );
};
