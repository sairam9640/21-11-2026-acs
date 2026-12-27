import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { Users, Search, Plus, Eye, Radio, Signal, CheckCircle2, AlertTriangle, Edit, Trash2 } from 'lucide-react';
import { BrandLogo } from '../../components/device/BrandLogo.js';
import { Shell } from '../../components/layout/Shell.js';
import { StateWrapper } from '../../components/ui/StateWrapper.js';
import { DataTable, Column } from '../../components/ui/DataTable.js';
import { Badge } from '../../components/ui/Badge.js';
import { Button, Input } from '../../components/ui/Button.js';
import { Modal } from '../../components/ui/Modal.js';
import { StatCard } from '../../components/ui/StatCard.js';
import { toast } from '../../components/ui/Feedback.js';
import { api } from '../../services/api.js';
import { formatDbm } from '../../utils/format.js';

const STATUS_NAMES: Record<string, string> = { active: 'Active', pending_install: 'Waiting for installation', suspended: 'Suspended', cancelled: 'Cancelled', churned: 'Left' };

export const CustomerList: React.FC = () => {
  const [customers, setCustomers] = useState<any[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');

  // Edit / Delete State
  const [editingCustomer, setEditingCustomer] = useState<any | null>(null);
  const [editFormData, setEditFormData] = useState({
    fullName: '',
    phone: '',
    email: '',
    street: '',
    city: '',
    area: '',
    status: 'active',
  });
  const [isSavingEdit, setIsSavingEdit] = useState(false);
  const [deletingCustomer, setDeletingCustomer] = useState<any | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  const navigate = useNavigate();

  const fetchCustomers = async (silent = false) => {
    if (!silent) setIsLoading(true);
    setError(null);
    const res = await api.getCustomers({ search, status: statusFilter });
    if (!silent) setIsLoading(false);
    if (res.success) {
      setCustomers(res.customers || []);
    } else {
      if (!silent) setError(res.error || 'Failed to fetch customers');
    }
  };

  useEffect(() => {
    fetchCustomers(customers.length > 0);
  }, [statusFilter]);

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    fetchCustomers();
  };

  const handleOpenEdit = (c: any, e: React.MouseEvent) => {
    e.stopPropagation();
    setEditingCustomer(c);
    setEditFormData({
      fullName: c.fullName || '',
      phone: c.phone || '',
      email: c.email || '',
      street: c.address?.street || '',
      city: c.address?.city || '',
      area: c.address?.area || '',
      status: c.status || 'active',
    });
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingCustomer) return;
    setIsSavingEdit(true);
    try {
      const res = await api.updateCustomer(editingCustomer._id, {
        fullName: editFormData.fullName,
        phone: editFormData.phone,
        email: editFormData.email,
        address: {
          street: editFormData.street,
          city: editFormData.city,
          area: editFormData.area,
        },
        status: editFormData.status,
      });
      if (res.success) {
        setEditingCustomer(null);
        await fetchCustomers(true);
      } else {
        toast.error(res.error || 'Failed to update customer');
      }
    } catch (err: any) {
      toast.error(err.message || 'Error saving changes');
    } finally {
      setIsSavingEdit(false);
    }
  };

  const handleDeleteConfirm = async () => {
    if (!deletingCustomer) return;
    setIsDeleting(true);
    try {
      const res = await api.deleteCustomer(deletingCustomer._id);
      if (res.success) {
        setDeletingCustomer(null);
        await fetchCustomers(true);
      } else {
        toast.error(res.error || 'Failed to delete customer');
      }
    } catch (err: any) {
      toast.error(err.message || 'Error deleting customer');
    } finally {
      setIsDeleting(false);
    }
  };

  const columns: Column<any>[] = [
    {
      header: 'Customer',
      accessor: (c) => (
        <div>
          <p className="font-semibold text-slate-900">{c.fullName}</p>
          <div className="flex items-center space-x-2 text-xs text-slate-500">
            <span className="font-mono text-brand-600">{c.accountNumber}</span>
            <span>•</span>
            <span>{c.phone}</span>
          </div>
        </div>
      ),
    },
    {
      header: 'Plan',
      accessor: (c) => (
        <div>
          <p className="text-xs font-semibold text-slate-800">{c.servicePlan?.name || 'Broadband'}</p>
          <p className="text-xs text-slate-500">
            {c.servicePlan?.downloadSpeedMbps} Mbps | ₹{c.servicePlan?.monthlyFee}/mo
          </p>
        </div>
      ),
    },
    {
      header: 'Router',
      accessor: (c) => {
        const dev = c.assignedDeviceId;
        if (!dev) return <span className="text-xs text-slate-400 ">No router linked</span>;
        return (
          <div className="flex items-center space-x-2">
            <BrandLogo size="sm" vendor={dev.manufacturer} model={dev.modelName} serial={dev.serialNumber} />
            <div>
              <p className="flex items-center gap-1.5 text-sm text-slate-900">
                <span className={`h-2 w-2 shrink-0 rounded-full ${dev.status === 'online' ? 'bg-emerald-500' : 'bg-rose-500'}`} title={dev.status === 'online' ? 'Online' : 'Offline'} />
                {dev.serialNumber}
              </p>
              <p className="text-xs text-slate-500">{dev.modelName}</p>
            </div>
          </div>
        );
      },
    },
    {
      header: 'Signal',
      accessor: (c) => {
        const dev = c.assignedDeviceId;
        if (!dev || !dev.currentRxPowerDbm) return <span className="text-xs text-slate-400">-</span>;
        const pwr = dev.currentRxPowerDbm;
        let variant: 'success' | 'warning' | 'danger' = 'success';
        if (pwr < -27) variant = 'danger';
        else if (pwr < -25) variant = 'warning';

        return (
          <Badge variant={variant} dot>
            {formatDbm(pwr)}
          </Badge>
        );
      },
    },
    {
      header: 'Status',
      accessor: (c) => (
        <Badge variant={c.status === 'active' ? 'success' : c.status === 'suspended' ? 'danger' : 'warning'} dot>
          {STATUS_NAMES[c.status] || c.status}
        </Badge>
      ),
    },
    {
      header: 'Actions',
      accessor: (c) => (
        <div className="flex items-center space-x-1.5" onClick={(e) => e.stopPropagation()}>
          <Button
            size="sm"
            variant="outline"
            onClick={(e) => {
              e.stopPropagation();
              navigate(`/operator/customers/${c._id}`);
            }}
            title="Open customer"
          >
            <Eye className="w-3.5 h-3.5 mr-1 text-brand-600" />
            <span>Open</span>
          </Button>

          <Button
            size="sm"
            variant="outline"
            onClick={(e) => handleOpenEdit(c, e)}
            className="text-slate-600 hover:text-brand-600 hover:border-brand-300"
            title="Edit customer" aria-label="Edit customer"
          >
            <Edit className="w-3.5 h-3.5" />
          </Button>

          <Button
            size="sm"
            variant="outline"
            onClick={(e) => {
              e.stopPropagation();
              setDeletingCustomer(c);
            }}
            className="text-rose-600 hover:bg-rose-50 hover:border-rose-300"
            title="Delete customer" aria-label="Delete customer"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </Button>
        </div>
      ),
    },
  ];

  return (
    <Shell
      portalType="operator"
      title="Customers"
      breadcrumbs={[{ label: 'Customers' }]}
      primaryAction={
        <Button onClick={() => navigate('/operator/customers/new')} variant="primary" size="sm" className="bg-brand-600 hover:bg-brand-700 text-white font-semibold">
          <Plus className="w-4 h-4 mr-1.5" />
          <span>New customer</span>
        </Button>
      }
    >
      <div className="space-y-4">
        {/* Top 4 Enterprise KPI Cards */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
          <StatCard
            title="All customers"
            value={customers.length.toLocaleString()}
            subtitle="In your company"
            icon={Users}
            variant="sky"
          />
          <StatCard
            title="Active"
            value={customers.filter((c) => c.status === 'active').length.toLocaleString()}
            percentage={
              customers.length > 0
                ? `${Math.round((customers.filter((c) => c.status === 'active').length / customers.length) * 100)}%`
                : '0%'
            }
            subtitle="Plan is running"
            icon={CheckCircle2}
            variant="emerald"
          />
          <StatCard
            title="Waiting for installation"
            value={customers.filter((c) => c.status === 'pending_install').length.toLocaleString()}
            subtitle="A technician must visit"
            icon={Signal}
            variant="purple"
          />
          <StatCard
            title="Suspended"
            value={customers.filter((c) => c.status === 'suspended').length.toLocaleString()}
            subtitle="Stopped, mostly for payment"
            icon={AlertTriangle}
            variant="amber"
          />
        </div>

        {/* Search & Status Toolbar */}
        <div className="flex flex-col sm:flex-row items-center justify-between gap-3 bg-white p-4 border border-slate-200 rounded-xl">
          <form onSubmit={handleSearchSubmit} className="w-full sm:w-80">
            <Input
              placeholder="Name, phone, account or PPPoE user"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              icon={Search}
            />
          </form>

          <div className="flex items-center space-x-2 w-full sm:w-auto">
                        {['all', 'active', 'pending_install', 'suspended'].map((st) => (
              <button
                key={st}
                onClick={() => setStatusFilter(st)}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium transition ${
                  statusFilter === st
                    ? 'bg-brand-600 text-white'
                    : 'bg-slate-100 text-slate-500 hover:text-slate-800'
                }`}
              >
                {st === 'all' ? 'All' : STATUS_NAMES[st]}
              </button>
            ))}
          </div>
        </div>

        {/* Table View */}
        <StateWrapper
          isLoading={isLoading && customers.length === 0}
          hasData={customers.length > 0}
          isEmpty={customers.length === 0}
          emptyTitle="No customers found"
          emptyMessage="Nobody matches this search. Add a new customer, or clear the search."
          emptyActionLabel="New customer"
          onEmptyAction={() => navigate('/operator/customers/new')}
          error={error}
          onRetry={() => fetchCustomers(false)}
        >
          <DataTable
            columns={columns}
            data={customers}
            keyExtractor={(c) => c._id}
            isLoading={isLoading}
            onRowClick={(c) => navigate(`/operator/customers/${c._id}`)}
          />
        </StateWrapper>

        {/* MODAL: EDIT CUSTOMER */}
        <Modal
          isOpen={Boolean(editingCustomer)}
          onClose={() => setEditingCustomer(null)}
          title={`Edit customer: ${editingCustomer?.accountNumber || ''}`}
          subtitle="Contact details, address and status"
          maxWidth="lg"
        >
          <form onSubmit={handleSaveEdit} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Full Name</label>
                <Input
                  value={editFormData.fullName}
                  onChange={(e) => setEditFormData({ ...editFormData, fullName: e.target.value })}
                  required
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Mobile Phone</label>
                <Input
                  value={editFormData.phone}
                  onChange={(e) => setEditFormData({ ...editFormData, phone: e.target.value })}
                  required
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Email Address</label>
                <Input
                  type="email"
                  value={editFormData.email}
                  onChange={(e) => setEditFormData({ ...editFormData, email: e.target.value })}
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Account Status</label>
                <select
                  value={editFormData.status}
                  onChange={(e) => setEditFormData({ ...editFormData, status: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm bg-white font-medium focus:ring-2 focus:ring-brand-500 focus:outline-hidden"
                >
                  <option value="active">Active</option>
                  <option value="pending_install">Waiting for installation</option>
                  <option value="suspended">Suspended</option>
                  <option value="cancelled">Cancelled</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Street Address</label>
                <Input
                  value={editFormData.street}
                  onChange={(e) => setEditFormData({ ...editFormData, street: e.target.value })}
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Area / Neighborhood</label>
                <Input
                  value={editFormData.area}
                  onChange={(e) => setEditFormData({ ...editFormData, area: e.target.value })}
                />
              </div>

              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-slate-700 mb-1">City / Region</label>
                <Input
                  value={editFormData.city}
                  onChange={(e) => setEditFormData({ ...editFormData, city: e.target.value })}
                />
              </div>
            </div>

            <div className="pt-4 border-t border-slate-100 flex items-center justify-end space-x-2">
              <Button type="button" variant="outline" onClick={() => setEditingCustomer(null)}>
                Cancel
              </Button>
              <Button type="submit" variant="primary" disabled={isSavingEdit} className="bg-brand-600 hover:bg-brand-700 text-white font-semibold">
                {isSavingEdit ? 'Saving…' : 'Save'}
              </Button>
            </div>
          </form>
        </Modal>

        {/* MODAL: DELETE CONFIRMATION */}
        <Modal
          isOpen={Boolean(deletingCustomer)}
          onClose={() => setDeletingCustomer(null)}
          title="Delete customer"
          subtitle="This cannot be undone"
          maxWidth="md"
        >
          <div className="space-y-4">
            <div className="p-3 bg-rose-50 border border-rose-200 rounded-xl text-rose-800 text-xs flex items-start space-x-2">
              <AlertTriangle className="w-5 h-5 text-rose-600 shrink-0 mt-0.5" />
              <div>
                <p className="font-semibold">The customer will be removed for good</p>
                <p className="mt-0.5">
                  Delete <strong>{deletingCustomer?.fullName}</strong> ({deletingCustomer?.accountNumber})?
                  Their router will be unlinked and kept in your router list.
                </p>
              </div>
            </div>

            <div className="pt-3 border-t border-slate-100 flex items-center justify-end space-x-2">
              <Button type="button" variant="outline" onClick={() => setDeletingCustomer(null)}>
                Cancel
              </Button>
              <Button
                type="button"
                variant="primary"
                onClick={handleDeleteConfirm}
                disabled={isDeleting}
                className="bg-rose-600 hover:bg-rose-700 text-white font-semibold"
              >
                {isDeleting ? 'Deleting…' : 'Delete customer'}
              </Button>
            </div>
          </div>
        </Modal>
      </div>
    </Shell>
  );
};
