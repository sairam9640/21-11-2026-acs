import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Building2,
  Plus,
  Search,
  ExternalLink,
  Eye,
  Edit,
  Trash2,
  Globe,
  Radio,
  Users,
  MapPin,
  ShieldCheck,
  Zap,
} from 'lucide-react';
import { BrandFields, type BrandValue } from '../../components/settings/BrandSettings.js';
import { Shell } from '../../components/layout/Shell.js';
import { Button, Input } from '../../components/ui/Button.js';
import { Modal } from '../../components/ui/Modal.js';
import { DataTable, Column } from '../../components/ui/DataTable.js';
import { Badge } from '../../components/ui/Badge.js';
import { StateWrapper } from '../../components/ui/StateWrapper.js';
import { StatCard } from '../../components/ui/StatCard.js';
import { confirmDialog, toast } from '../../components/ui/Feedback.js';
import { api } from '../../services/api.js';
import { useAuth } from '../../context/AuthContext.js';

interface Tenant {
  _id: string;
  name: string;
  displayName: string;
  slug: string;
  subdomain: string;
  status: 'active' | 'trial' | 'suspended';
  owner: {
    name: string;
    email: string;
    phone: string;
  };
  address?: {
    door?: string;
    street?: string;
    city?: string;
    state?: string;
    pincode?: string;
    country?: string;
  };
  branding?: {
    companyName?: string;
    supportPhone?: string;
    supportEmail?: string;
  };
  plan: {
    name: string;
    maxCustomers: number;
    maxDevices: number;
    maxTechnicians?: number;
    monthlyFee?: number;
  };
  createdAt: string;
  gstin?: string;
  companyId?: { _id: string; name: string } | null;
}

export const TenantList: React.FC = () => {
  const [tenants, setTenants] = useState<Tenant[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  
  // Create Modal State
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Edit Modal State
  const [isEditModalOpen, setIsEditModalOpen] = useState(false);
  const [editingTenantId, setEditingTenantId] = useState<string | null>(null);

  // Delete Modal State
  const [isDeleteModalOpen, setIsDeleteModalOpen] = useState(false);
  const [deletingTenant, setDeletingTenant] = useState<Tenant | null>(null);
  const [typedName, setTypedName] = useState('');

  const [formData, setFormData] = useState({
    name: '',
    displayName: '',
    slug: '',
    gstin: '',
    ownerName: '',
    ownerEmail: '',
    ownerPhone: '',
    supportPhone: '',
    supportEmail: '',
    door: '',
    street: '',
    city: '',
    state: '',
    pincode: '',
    planTier: 'Growth ISP Plan',
    status: 'active' as 'active' | 'trial' | 'suspended',
  });

  const navigate = useNavigate();
  const { impersonateTenant } = useAuth();

  const fetchTenants = async (silent = false) => {
    if (!silent) setIsLoading(true);
    setError(null);
    try {
      const res = await api.getTenants({ search, status: statusFilter });
      if (res.success) {
        setTenants(res.tenants || []);
      } else {
        if (!silent) setError(res.error || 'Failed to fetch ISP Tenants');
      }
    } catch (err: any) {
      if (!silent) setError(err.message || 'Network error fetching tenants');
    } finally {
      if (!silent) setIsLoading(false);
    }
  };

  useEffect(() => {
    fetchTenants(tenants.length > 0);
    const interval = setInterval(() => {
      fetchTenants(true);
    }, 12000);
    return () => clearInterval(interval);
  }, [statusFilter]);

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    fetchTenants();
  };

  const handleCreateTenant = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSubmitting(true);

    const computedSlug = formData.slug.toLowerCase().trim();

    const res = await api.createTenant({
      ...({ brand } as any),
      name: formData.name,
      gstin: formData.gstin.trim(),
      displayName: formData.displayName || formData.name,
      slug: computedSlug,
      owner: {
        name: formData.ownerName,
        email: formData.ownerEmail,
        phone: formData.ownerPhone,
      },
      address: {
        door: formData.door,
        street: formData.street,
        city: formData.city,
        state: formData.state,
        pincode: formData.pincode,
      },
      branding: {
        companyName: formData.name,
        supportPhone: formData.supportPhone || formData.ownerPhone,
        supportEmail: formData.supportEmail || formData.ownerEmail,
      },
      plan: {
        name: formData.planTier,
        maxCustomers: formData.planTier.includes('Enterprise') ? 25000 : formData.planTier.includes('Starter') ? 1000 : 5000,
        maxDevices: formData.planTier.includes('Enterprise') ? 25000 : formData.planTier.includes('Starter') ? 1000 : 5000,
        maxTechnicians: 25,
        monthlyFee: formData.planTier.includes('Enterprise') ? 14999 : formData.planTier.includes('Starter') ? 1999 : 4999,
        billingCycle: 'monthly',
      },
    });

    setIsSubmitting(false);

    if (res.success) {
      setIsCreateModalOpen(false);
      resetForm();
      // The page of the new operator shows the ACS address and password for its routers
      if (res.tenant?._id) navigate(`/superadmin/tenants/${res.tenant._id}`);
      else fetchTenants(true);
    } else {
      toast.error(res.error || 'Failed to provision ISP Tenant');
    }
  };

  const [brand, setBrand] = useState<BrandValue>({});

  const openEditModal = (t: Tenant) => {
    setEditingTenantId(t._id);
    setFormData({
      name: t.name || '',
      displayName: t.displayName || t.name || '',
      slug: t.slug || '',
      gstin: t.gstin || '',
      ownerName: t.owner?.name || '',
      ownerEmail: t.owner?.email || '',
      ownerPhone: t.owner?.phone || '',
      supportPhone: t.branding?.supportPhone || t.owner?.phone || '',
      supportEmail: t.branding?.supportEmail || t.owner?.email || '',
      door: t.address?.door || '',
      street: t.address?.street || '',
      city: t.address?.city || '',
      state: t.address?.state || '',
      pincode: t.address?.pincode || '',
      planTier: t.plan?.name || '',
      status: t.status || 'active',
    });
    setIsEditModalOpen(true);
  };

  const handleUpdateTenant = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingTenantId) return;
    setIsSubmitting(true);

    const before = tenants.find((t) => t._id === editingTenantId);
    const changes = {
      name: formData.name,
      gstin: formData.gstin.trim(),
      displayName: formData.displayName || formData.name,
      slug: formData.slug.toLowerCase().trim(),
      status: formData.status,
      owner: {
        name: formData.ownerName,
        email: formData.ownerEmail,
        phone: formData.ownerPhone,
      },
      address: {
        door: formData.door,
        street: formData.street,
        city: formData.city,
        state: formData.state,
        pincode: formData.pincode,
      },
      branding: {
        companyName: formData.name,
        supportPhone: formData.supportPhone || formData.ownerPhone,
        supportEmail: formData.supportEmail || formData.ownerEmail,
      },
      // Limits set by hand on the operator's page stay, unless another plan is chosen here
      ...(formData.planTier && formData.planTier !== before?.plan?.name
        ? {
            plan: {
              ...before?.plan,
              name: formData.planTier,
              maxCustomers: formData.planTier.includes('Enterprise') ? 25000 : formData.planTier.includes('Starter') ? 1000 : 5000,
              maxDevices: formData.planTier.includes('Enterprise') ? 25000 : formData.planTier.includes('Starter') ? 1000 : 5000,
              monthlyFee: formData.planTier.includes('Enterprise') ? 14999 : formData.planTier.includes('Starter') ? 1999 : 4999,
            },
          }
        : {}),
    };
    let res: any = await api.updateTenant(editingTenantId, changes);
    if (res.code === 'SLUG_USED_BY_ROUTERS') {
      const sure = await confirmDialog({
        title: 'Change the web name?',
        message: `${res.error} You will have to enter the new address in each router.`,
        confirmLabel: 'Change it anyway',
        danger: true,
      });
      if (!sure) {
        setIsSubmitting(false);
        return;
      }
      res = await api.updateTenant(editingTenantId, { ...changes, confirmSlugChange: true } as any);
    }

    setIsSubmitting(false);

    if (res.success) {
      setIsEditModalOpen(false);
      setEditingTenantId(null);
      resetForm();
      fetchTenants(true);
    } else {
      toast.error(res.error || 'Failed to update ISP Tenant');
    }
  };

  const openDeleteModal = (t: Tenant) => {
    setDeletingTenant(t);
    setTypedName('');
    setIsDeleteModalOpen(true);
  };

  const handleDeleteTenant = async () => {
    if (!deletingTenant) return;
    setIsSubmitting(true);

    const res = await api.deleteTenant(deletingTenant._id, typedName.trim().toLowerCase());
    setIsSubmitting(false);

    if (res.success) {
      setIsDeleteModalOpen(false);
      setDeletingTenant(null);
      fetchTenants(true);
    } else {
      toast.error(res.error || 'Failed to delete ISP Tenant');
    }
  };

  const resetForm = () => {
    setFormData({
      name: '',
      displayName: '',
      slug: '',
      gstin: '',
      ownerName: '',
      ownerEmail: '',
      ownerPhone: '',
      supportPhone: '',
      supportEmail: '',
      door: '',
      street: '',
      city: '',
      state: '',
      pincode: '',
      planTier: 'Growth ISP Plan',
      status: 'active',
    });
  };

  const currentSlug = formData.slug.toLowerCase().trim() || 'operator-slug';
  const currentHost = window.location.hostname || 'localhost';
  const previewCwmpPathUrl = `http://${currentHost}:7547/tr069/${currentSlug}`;

  const columns: Column<Tenant>[] = [
    { header: 'Company', accessor: (t) => t.companyId?.name || <span className="text-slate-500">Direct</span>, sortValue: (t) => t.companyId?.name || '' },
    {
      header: 'Operator',
      accessor: (t) => {
        const host = window.location.hostname || 'localhost';
        const displayDomain = t.subdomain || `${t.slug}.${host}`;
        return (
          <div className="flex items-center space-x-3">
            <div className="w-9 h-9 rounded-lg bg-brand-50 border border-brand-200 flex items-center justify-center text-brand-600 font-semibold">
              <Building2 className="w-5 h-5" />
            </div>
            <div>
              <p className="font-semibold text-slate-900">{t.displayName || t.name}</p>
              <p className="text-xs text-slate-500 font-mono flex items-center space-x-1">
                <Globe className="w-3 h-3 inline text-brand-600 mr-1" />
                <span>{displayDomain}</span>
                <span className="text-emerald-700 ml-2 font-semibold">(Slug: {t.slug})</span>
              </p>
            </div>
          </div>
        );
      },
    },
    {
      header: 'Plan Tier',
      accessor: (t) => <Badge variant="neutral">{t.plan?.name || 'Standard'}</Badge>,
    },
    {
      header: 'Owner / WhatsApp',
      accessor: (t) => (
        <div>
          <p className="text-slate-800">{t.owner?.name}</p>
          <p className="text-xs text-emerald-700 font-mono">{t.owner?.phone}</p>
          <p className="text-xs text-slate-500">{t.owner?.email}</p>
        </div>
      ),
    },
    {
      header: 'City / Region',
      accessor: (t) => (
        <div className="text-xs text-slate-700">
          <p>{t.address?.city || 'India'}, {t.address?.state || ''}</p>
          <p className="text-slate-400 font-mono">{t.address?.pincode || ''}</p>
        </div>
      ),
    },
    {
      header: 'Customers and routers',
      accessor: (t: any) => {
        const subs = t.stats?.subscribers ?? 0;
        const devs = t.stats?.devices ?? 0;
        const online = t.stats?.onlineDevices ?? 0;
        return (
          <div className="space-y-1 text-xs">
            <div className="flex items-center space-x-1.5">
              <Users className="w-3.5 h-3.5 text-brand-600" />
              <span className="font-semibold text-slate-800">{subs} Subscribers</span>
            </div>
            <div className="flex items-center space-x-1.5 text-xs text-slate-500 font-mono">
              <Radio className="w-3 h-3 text-emerald-700" />
              <span>{online} / {devs} ONTs Reporting</span>
            </div>
          </div>
        );
      },
    },
    {
      header: 'Status',
      accessor: (t) => (
        <Badge variant={t.status === 'active' ? 'success' : 'warning'} dot>
          {t.status}
        </Badge>
      ),
    },
    {
      header: 'Actions',
      accessor: (t) => (
        <div className="flex items-center space-x-1.5">
          <Button
            size="sm"
            variant="outline"
            onClick={(e) => {
              e.stopPropagation();
              navigate(`/superadmin/tenants/${t._id}`);
            }}
            title="View Details"
          >
            <Eye className="w-3.5 h-3.5 mr-1" />
            <span>Detail</span>
          </Button>

          <Button
            size="sm"
            variant="outline"
            className="text-amber-700 hover:text-amber-800 border-amber-200 hover:bg-amber-50"
            onClick={(e) => {
              e.stopPropagation();
              openEditModal(t);
            }}
            title="Edit Operator Data"
          >
            <Edit className="w-3.5 h-3.5 mr-1" />
            <span>Edit</span>
          </Button>

          <Button
            size="sm"
            variant="ghost"
            onClick={(e) => {
              e.stopPropagation();
              impersonateTenant({
                id: t._id,
                name: t.name,
                displayName: t.displayName || t.name,
                slug: t.slug,
              });
              navigate('/operator/dashboard');
            }}
            title="Open as this operator"
          >
            <ExternalLink className="w-3.5 h-3.5 mr-1 text-brand-600" />
            <span>NOC</span>
          </Button>

          <Button
            size="sm"
            variant="ghost"
            className="text-rose-700 hover:text-rose-800 hover:bg-rose-50"
            onClick={(e) => {
              e.stopPropagation();
              openDeleteModal(t);
            }}
            title="Delete Operator"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </Button>
        </div>
      ),
    },
  ];

  return (
    <Shell
      portalType="superadmin"
      title="Operators"
      breadcrumbs={[{ label: 'Operators' }]}
      primaryAction={
        <Button
          onClick={() => {
            resetForm();
            setBrand({});
            setIsCreateModalOpen(true);
          }}
          variant="primary"
          size="sm"
          className="bg-brand-600 hover:bg-brand-700 text-white font-semibold"
        >
          <Plus className="w-4 h-4 mr-1.5" />
          <span>New operator</span>
        </Button>
      }
    >
      <div className="space-y-4">
        {/* Top 4 Enterprise KPI Cards */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
          <StatCard
            title="Total ISP Operators"
            value={tenants.length.toLocaleString()}
            subtitle="Multi-tenant fleet instances"
            icon={Building2}
            variant="sky"
          />
          <StatCard
            title="Active Subscriptions"
            value={tenants.filter((t) => t.status === 'active').length.toLocaleString()}
            percentage={
              tenants.length > 0
                ? `${Math.round((tenants.filter((t) => t.status === 'active').length / tenants.length) * 100)}%`
                : '0%'
            }
            subtitle="Operational tenants"
            icon={ShieldCheck}
            variant="emerald"
          />
          <StatCard
            title="Trial Onboarding"
            value={tenants.filter((t) => t.status === 'trial').length.toLocaleString()}
            subtitle="New ISP evaluations"
            icon={Zap}
            variant="purple"
          />
          <StatCard
            title="Suspended / Past Due"
            value={tenants.filter((t) => t.status === 'suspended').length.toLocaleString()}
            subtitle="Requires administrator review"
            icon={Globe}
            variant="amber"
          />
        </div>

        {/* Filters & Search Toolbar */}
        <div className="flex flex-col sm:flex-row items-center justify-between gap-3 bg-white p-4 border border-slate-200 rounded-xl">
          <form onSubmit={handleSearchSubmit} className="w-full sm:w-80">
            <Input
              placeholder="Search by name, slug, phone, email..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              icon={Search}
            />
          </form>

          <div className="flex items-center space-x-2 w-full sm:w-auto">
            <span className="text-xs text-slate-500">Status:</span>
            {['all', 'active', 'trial', 'suspended'].map((st) => (
              <button
                key={st}
                onClick={() => setStatusFilter(st)}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium capitalize transition ${
                  statusFilter === st
                    ? 'bg-brand-600 text-white'
                    : 'bg-slate-100 text-slate-500 hover:text-slate-800'
                }`}
              >
                {st}
              </button>
            ))}
          </div>
        </div>

        {/* Tenant Table */}
        <StateWrapper
          isLoading={isLoading && tenants.length === 0}
          hasData={tenants.length > 0}
          isEmpty={tenants.length === 0}
          emptyTitle="No operators found"
          emptyMessage="Nothing matches. Create the first operator, or clear the search."
          emptyActionLabel="Provision First ISP Operator"
          onEmptyAction={() => {
            resetForm();
            setIsCreateModalOpen(true);
          }}
          error={error}
          onRetry={() => fetchTenants(false)}
        >
          <DataTable
            columns={columns}
            data={tenants}
            keyExtractor={(t) => t._id}
            isLoading={isLoading}
            onRowClick={(t) => navigate(`/superadmin/tenants/${t._id}`)}
          />
        </StateWrapper>
      </div>

      {/* CREATE MODAL */}
      <Modal
        isOpen={isCreateModalOpen}
        onClose={() => setIsCreateModalOpen(false)}
        title="New operator"
        subtitle="Complete legal registration, routing subdomain, TR-069 ACS URL, and operator admin assignment."
        maxWidth="2xl"
      >
        <form onSubmit={handleCreateTenant} className="space-y-6 max-h-[80vh] overflow-y-auto px-1">
          {/* Section 1: Business Identity */}
          <div className="space-y-4">
            <h3 className="text-xs font-semibold text-brand-600 flex items-center space-x-2">
              <Building2 className="w-4 h-4" />
              <span>1. ISP Business Identity & Brand</span>
            </h3>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <Input
                label="Legal Entity / Company Name"
                required
                placeholder="e.g. Rudra Telecom & Broadband Pvt Ltd"
                value={formData.name}
                onChange={(e) => setFormData({ ...formData, name: e.target.value })}
              />
              <Input
                label="Network Brand / Display Name"
                required
                placeholder="e.g. Rudra Fiber"
                value={formData.displayName}
                onChange={(e) => setFormData({ ...formData, displayName: e.target.value })}
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <Input
                label="Subdomain Slug (e.g. 'rudra')"
                required
                placeholder="rudra"
                value={formData.slug}
                onChange={(e) =>
                  setFormData({
                    ...formData,
                    slug: e.target.value.toLowerCase().replace(/[^a-z0-9_-]/g, ''),
                  })
                }
                helperText="Used for isolated tenant routing and TR-069 ACS URLs."
              />
              <Input
                label="GSTIN / Business Tax ID"
                placeholder="e.g. 36AABCR1234F1Z9"
                value={formData.gstin}
                onChange={(e) => setFormData({ ...formData, gstin: e.target.value })}
              />
            </div>

            {/* Live Subdomain & CWMP URL Preview Box */}
            <div className="p-4 rounded-xl bg-slate-50 border border-brand-200 space-y-2">
              <div className="flex items-center justify-between text-xs font-semibold text-brand-700">
                <span className="flex items-center space-x-1.5">
                  <Zap className="w-4 h-4 text-amber-700" />
                  <span>What goes into this operator's routers</span>
                </span>
                
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs font-mono pt-1">
                <div className="p-2.5 rounded-lg bg-white border border-slate-200">
                  <span className="text-slate-500 text-2xs block font-sans font-semibold">Unified TR-069 CWMP ACS URL (ONT Config):</span>
                  <span className="text-emerald-700 font-semibold select-all">{previewCwmpPathUrl}</span>
                </div>
                <div className="p-2.5 rounded-lg bg-white border border-slate-200">
                  <span className="text-slate-500 text-2xs block font-sans font-semibold">ACS username and password for the routers:</span>
                  <span className="text-brand-600 font-semibold select-all">{currentSlug}</span>
                  <span className="block font-sans text-slate-600">A strong password is made for you and shown after you create the operator.</span>
                </div>
              </div>
            </div>
          </div>

          {/* Section 2: Owner & Principal Administrator */}
          <div className="border-t border-slate-200 pt-5 space-y-4">
            <h3 className="text-xs font-semibold text-emerald-700 flex items-center space-x-2">
              <ShieldCheck className="w-4 h-4" />
              <span>2. Operator Administrator & WhatsApp Auth</span>
            </h3>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <Input
                label="Admin Full Name"
                required
                placeholder="Rudra Sharma"
                value={formData.ownerName}
                onChange={(e) => setFormData({ ...formData, ownerName: e.target.value })}
              />
              <Input
                label="Admin Mobile (WhatsApp OTP)"
                required
                placeholder="+91 98450 00001"
                value={formData.ownerPhone}
                onChange={(e) => setFormData({ ...formData, ownerPhone: e.target.value })}
                helperText="Dynamic WhatsApp OTP sent here on login."
              />
              <Input
                label="Admin Email"
                type="email"
                required
                placeholder="admin@rudrafiber.in"
                value={formData.ownerEmail}
                onChange={(e) => setFormData({ ...formData, ownerEmail: e.target.value })}
              />
            </div>
          </div>

          {/* Section 3: Registered Office Address */}
          <div className="border-t border-slate-200 pt-5 space-y-4">
            <h3 className="text-xs font-semibold text-violet-700 flex items-center space-x-2">
              <MapPin className="w-4 h-4" />
              <span>3. Registered Office & Operating Address</span>
            </h3>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <Input
                label="Door / Building / Flat"
                placeholder="Plot 42, 2nd Floor, Telecom Hub"
                value={formData.door}
                onChange={(e) => setFormData({ ...formData, door: e.target.value })}
              />
              <Input
                label="Street / Main Road"
                placeholder="Hitech City Main Road"
                value={formData.street}
                onChange={(e) => setFormData({ ...formData, street: e.target.value })}
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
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
              <Input
                label="PIN Code"
                required
                placeholder="500081"
                value={formData.pincode}
                onChange={(e) => setFormData({ ...formData, pincode: e.target.value })}
              />
            </div>
          </div>

          <BrandFields value={brand} onChange={setBrand} />

          {/* Section 4: SaaS Plan Tier Selection */}
          <div className="border-t border-slate-200 pt-5 space-y-4">
            <h3 className="text-xs font-semibold text-amber-700 flex items-center space-x-2">
              <Radio className="w-4 h-4" />
              <span>4. Subscription Plan Tier</span>
            </h3>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              {[
                { name: 'Starter ISP Plan', subs: '1,000 ONTs', fee: '₹1,999/mo' },
                { name: 'Growth ISP Plan', subs: '5,000 ONTs', fee: '₹4,999/mo' },
                { name: 'Enterprise Carrier Plan', subs: '25,000 ONTs', fee: '₹14,999/mo' },
              ].map((tier) => (
                <div
                  key={tier.name}
                  onClick={() => setFormData({ ...formData, planTier: tier.name })}
                  className={`p-3.5 rounded-xl border cursor-pointer transition ${
                    formData.planTier === tier.name
                      ? 'bg-brand-50 border-brand-500 text-slate-900'
                      : 'bg-white border-slate-200 text-slate-700 hover:border-slate-300'
                  }`}
                >
                  <p className="font-semibold text-xs">{tier.name}</p>
                  <p className="text-xs text-slate-500 mt-1">Capacity: {tier.subs}</p>
                  <p className="text-xs font-semibold text-brand-600 mt-0.5">{tier.fee}</p>
                </div>
              ))}
            </div>
          </div>

          {/* Actions */}
          <div className="flex justify-end space-x-3 pt-4 border-t border-slate-200 sticky bottom-0 bg-white py-2">
            <Button type="button" variant="outline" onClick={() => setIsCreateModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" isLoading={isSubmitting}>
              Create operator
            </Button>
          </div>
        </form>
      </Modal>

      {/* EDIT MODAL */}
      <Modal
        isOpen={isEditModalOpen}
        onClose={() => {
          setIsEditModalOpen(false);
          setEditingTenantId(null);
        }}
        title="Edit ISP Operator Data"
        subtitle="Update business profile, contact information, registered address, and subscription tier."
        maxWidth="2xl"
      >
        <form onSubmit={handleUpdateTenant} className="space-y-6 max-h-[80vh] overflow-y-auto px-1">
          {/* Business Profile */}
          <div className="space-y-4">
            <h3 className="text-xs font-semibold text-amber-700 flex items-center space-x-2">
              <Building2 className="w-4 h-4" />
              <span>1. ISP Business Identity</span>
            </h3>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <Input
                label="Legal Business Name"
                required
                value={formData.name}
                onChange={(e) => setFormData({ ...formData, name: e.target.value })}
              />
              <Input
                label="Brand / Display Name"
                required
                value={formData.displayName}
                onChange={(e) => setFormData({ ...formData, displayName: e.target.value })}
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <Input
                label="Subdomain Slug"
                required
                value={formData.slug}
                onChange={(e) =>
                  setFormData({
                    ...formData,
                    slug: e.target.value.toLowerCase().replace(/[^a-z0-9_-]/g, ''),
                  })
                }
              />
              <div className="space-y-1.5">
                <label className="block text-xs font-semibold text-slate-700">Operator Status</label>
                <select
                  className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3.5 py-2 text-sm text-slate-900 focus:outline-none focus:ring-1 focus:ring-brand-500"
                  value={formData.status}
                  onChange={(e) => setFormData({ ...formData, status: e.target.value as any })}
                >
                  <option value="active">Active (Operational)</option>
                  <option value="trial">Trial Period</option>
                  <option value="suspended">Suspended</option>
                </select>
              </div>
            </div>
          </div>

          {/* Administrator / WhatsApp Login */}
          <div className="border-t border-slate-200 pt-5 space-y-4">
            <h3 className="text-xs font-semibold text-emerald-700 flex items-center space-x-2">
              <ShieldCheck className="w-4 h-4" />
              <span>2. Operator Administrator Info</span>
            </h3>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <Input
                label="Admin Full Name"
                required
                value={formData.ownerName}
                onChange={(e) => setFormData({ ...formData, ownerName: e.target.value })}
              />
              <Input
                label="Admin Mobile (WhatsApp OTP)"
                required
                value={formData.ownerPhone}
                onChange={(e) => setFormData({ ...formData, ownerPhone: e.target.value })}
              />
              <Input
                label="Admin Email"
                type="email"
                required
                value={formData.ownerEmail}
                onChange={(e) => setFormData({ ...formData, ownerEmail: e.target.value })}
              />
            </div>
          </div>

          {/* Registered Address */}
          <div className="border-t border-slate-200 pt-5 space-y-4">
            <h3 className="text-xs font-semibold text-violet-700 flex items-center space-x-2">
              <MapPin className="w-4 h-4" />
              <span>3. Office & Operating Address</span>
            </h3>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <Input
                label="Door / Building / Flat"
                value={formData.door}
                onChange={(e) => setFormData({ ...formData, door: e.target.value })}
              />
              <Input
                label="Street / Main Road"
                value={formData.street}
                onChange={(e) => setFormData({ ...formData, street: e.target.value })}
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <Input
                label="City"
                required
                value={formData.city}
                onChange={(e) => setFormData({ ...formData, city: e.target.value })}
              />
              <Input
                label="State"
                required
                value={formData.state}
                onChange={(e) => setFormData({ ...formData, state: e.target.value })}
              />
              <Input
                label="PIN Code"
                required
                value={formData.pincode}
                onChange={(e) => setFormData({ ...formData, pincode: e.target.value })}
              />
            </div>
          </div>

          {/* Subscription Tier */}
          <div className="border-t border-slate-200 pt-5 space-y-4">
            <h3 className="text-xs font-semibold text-brand-600 flex items-center space-x-2">
              <Radio className="w-4 h-4" />
              <span>4. Subscription Plan Tier</span>
            </h3>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              {[
                { name: 'Starter ISP Plan', subs: '1,000 ONTs', fee: '₹1,999/mo' },
                { name: 'Growth ISP Plan', subs: '5,000 ONTs', fee: '₹4,999/mo' },
                { name: 'Enterprise Carrier Plan', subs: '25,000 ONTs', fee: '₹14,999/mo' },
              ].map((tier) => (
                <div
                  key={tier.name}
                  onClick={() => setFormData({ ...formData, planTier: tier.name })}
                  className={`p-3.5 rounded-xl border cursor-pointer transition ${
                    formData.planTier === tier.name
                      ? 'bg-brand-50 border-brand-500 text-slate-900'
                      : 'bg-white border-slate-200 text-slate-700 hover:border-slate-300'
                  }`}
                >
                  <p className="font-semibold text-xs">{tier.name}</p>
                  <p className="text-xs text-slate-500 mt-1">Capacity: {tier.subs}</p>
                  <p className="text-xs font-semibold text-brand-600 mt-0.5">{tier.fee}</p>
                </div>
              ))}
            </div>
          </div>

          {/* Actions */}
          <div className="flex justify-end space-x-3 pt-4 border-t border-slate-200 sticky bottom-0 bg-white py-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                setIsEditModalOpen(false);
                setEditingTenantId(null);
              }}
            >
              Cancel
            </Button>
            <Button type="submit" variant="primary" isLoading={isSubmitting}>
              Save Changes
            </Button>
          </div>
        </form>
      </Modal>

      {/* DELETE CONFIRMATION MODAL */}
      <Modal
        isOpen={isDeleteModalOpen}
        onClose={() => {
          setIsDeleteModalOpen(false);
          setDeletingTenant(null);
        }}
        title="Delete operator"
        subtitle="Everything this operator has is removed. It cannot be undone."
        maxWidth="md"
      >
        <div className="space-y-4">
          <p className="text-sm text-slate-700">
            Are you sure you want to permanently delete{' '}
            <strong className="text-slate-900">{deletingTenant?.displayName || deletingTenant?.name}</strong> (
            <code className="text-rose-700">{deletingTenant?.slug}</code>)?
          </p>
          <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-800 text-xs">
            {(deletingTenant as any)?.stats?.subscribers ?? 0} customers, {(deletingTenant as any)?.stats?.devices ?? 0} routers, all bills, complaints, OLTs and logins will be deleted.
          </div>
          <Input label={`Type ${deletingTenant?.slug || ''} to confirm`} value={typedName} onChange={(e) => setTypedName(e.target.value)} autoComplete="off" />

          <div className="flex justify-end space-x-3 pt-4 border-t border-slate-200">
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                setIsDeleteModalOpen(false);
                setDeletingTenant(null);
              }}
            >
              Cancel
            </Button>
            <Button type="button" variant="danger" isLoading={isSubmitting} disabled={typedName.trim().toLowerCase() !== deletingTenant?.slug} onClick={handleDeleteTenant}>
              Delete operator
            </Button>
          </div>
        </div>
      </Modal>
    </Shell>
  );
};
