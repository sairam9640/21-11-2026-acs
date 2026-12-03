import React, { useCallback, useEffect, useState } from 'react';
import {
  DownloadCloud,
  Plus,
  RefreshCw,
  Send,
  Layers,
  CheckCircle2,
  AlertTriangle,
} from 'lucide-react';
import { Shell } from '../../components/layout/Shell.js';
import { StatCard } from '../../components/ui/StatCard.js';
import { DataTable, Column } from '../../components/ui/DataTable.js';
import { Badge } from '../../components/ui/Badge.js';
import { Button } from '../../components/ui/Button.js';
import { Modal } from '../../components/ui/Modal.js';
import { api } from '../../services/api.js';

export const FirmwareManagement: React.FC = () => {
  const [firmwares, setFirmwares] = useState<any[]>([]);
  const [devices, setDevices] = useState<any[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [search, setSearch] = useState('');

  const [isRegisterOpen, setIsRegisterOpen] = useState(false);
  const [regForm, setRegForm] = useState({
    vendor: 'SYROTECH',
    modelName: '',
    targetVersion: '',
    fileName: '',
    fileSize: '',
    filePath: '',
    description: '',
  });
  const [isSaving, setIsSaving] = useState(false);

  const [deployModal, setDeployModal] = useState<{ mode: 'single' | 'batch'; firmware: any } | null>(null);
  const [targetDeviceId, setTargetDeviceId] = useState('');
  const [isDeploying, setIsDeploying] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const loadData = useCallback(async () => {
    setIsLoading(true);
    try {
      const [fwRes, devRes] = await Promise.all([
        api.getFirmwares(),
        api.getDevices({ limit: 200 }),
      ]);
      if (fwRes?.success) setFirmwares(fwRes.firmwares || []);
      if (devRes?.success) {
        const list = devRes.devices || [];
        setDevices(list);
        if (list.length > 0 && !targetDeviceId) setTargetDeviceId(list[0]._id);
      }
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSaving(true);
    setFeedback(null);
    try {
      const res = await api.registerFirmware({
        ...regForm,
        fileSize: Number(regForm.fileSize) || 0,
      });
      if (res?.success) {
        setFeedback({ type: 'success', text: res.message || 'Firmware registered.' });
        setIsRegisterOpen(false);
        setRegForm({
          vendor: 'SYROTECH',
          modelName: '',
          targetVersion: '',
          fileName: '',
          fileSize: '',
          filePath: '',
          description: '',
        });
        await loadData();
      } else {
        setFeedback({ type: 'error', text: res?.error || 'Registration failed.' });
      }
    } catch (err: any) {
      setFeedback({ type: 'error', text: err.message || 'Registration failed.' });
    } finally {
      setIsSaving(false);
    }
  };

  const handleConfirmDeploy = async () => {
    if (!deployModal) return;
    setIsDeploying(true);
    setFeedback(null);
    try {
      if (deployModal.mode === 'single') {
        const res = await api.deployFirmware(targetDeviceId, deployModal.firmware._id);
        setFeedback({
          type: res?.success ? 'success' : 'error',
          text: res?.success
            ? res.message || 'TR-069 Download RPC queued.'
            : res?.error || 'Deploy failed.',
        });
      } else {
        const res = await api.batchDeployFirmware(deployModal.firmware._id);
        setFeedback({
          type: res?.success ? 'success' : 'error',
          text: res?.success
            ? `${res.message} — Deployed: ${res.deployedCount ?? 0}, Skipped: ${res.skippedCount ?? 0}`
            : res?.error || 'Batch deploy failed.',
        });
      }
      setDeployModal(null);
    } catch (err: any) {
      setFeedback({ type: 'error', text: err.message || 'Firmware deployment failed.' });
    } finally {
      setIsDeploying(false);
    }
  };

  const filtered = firmwares.filter((f) =>
    [f.vendor, f.modelName, f.targetVersion, f.fileName]
      .filter(Boolean)
      .join(' ')
      .toLowerCase()
      .includes(search.trim().toLowerCase())
  );

  const columns: Column<any>[] = [
    {
      header: 'Vendor & Model',
      accessor: (f) => (
        <div>
          <p className="font-semibold text-[#0F172A]">{f.vendor}</p>
          <p className="text-[11px] text-[#64748B] font-mono">{f.modelName}</p>
        </div>
      ),
      sortValue: (f) => `${f.vendor} ${f.modelName}`,
    },
    {
      header: 'Target Version',
      accessor: (f) => <Badge variant="info">{f.targetVersion}</Badge>,
    },
    {
      header: 'Binary Package',
      accessor: (f) => (
        <div>
          <p className="font-mono text-xs text-[#0F172A]">{f.fileName}</p>
          <p className="text-[11px] text-[#64748B] tabular-nums">
            {f.fileSize ? `${(Number(f.fileSize) / (1024 * 1024)).toFixed(2)} MB` : '—'}
          </p>
        </div>
      ),
    },
    {
      header: 'Status',
      accessor: (f) => (
        <Badge variant={f.isPublished ? 'success' : 'neutral'} dot>
          {f.isPublished ? 'Published' : 'Draft'}
        </Badge>
      ),
    },
    {
      header: 'Registered',
      accessor: (f) => (
        <span className="text-xs text-[#64748B] tabular-nums">
          {new Date(f.createdAt).toLocaleDateString('en-GB')}
        </span>
      ),
    },
    {
      header: 'Deploy Actions',
      className: 'text-right',
      accessor: (f) => (
        <div className="inline-flex items-center space-x-2">
          <Button
            size="sm"
            variant="outline"
            icon={Send}
            onClick={() => setDeployModal({ mode: 'single', firmware: f })}
          >
            Deploy to ONT
          </Button>
          <Button
            size="sm"
            variant="primary"
            icon={Layers}
            onClick={() => setDeployModal({ mode: 'batch', firmware: f })}
          >
            Batch Deploy
          </Button>
        </div>
      ),
    },
  ];

  return (
    <Shell
      portalType="operator"
      title="ONT Firmware Repository & OTA Rollout"
      subtitle="Manage signed vendor firmware packages and schedule safe TR-069 CWMP Download RPCs"
      breadcrumbs={[{ label: 'Firmware' }]}
      primaryAction={
        <div className="flex items-center space-x-2">
          <Button size="sm" variant="secondary" icon={RefreshCw} isLoading={isLoading} onClick={loadData}>
            Refresh
          </Button>
          <Button size="sm" variant="primary" icon={Plus} onClick={() => setIsRegisterOpen(true)}>
            Register Firmware
          </Button>
        </div>
      }
    >
      <div className="space-y-4">
        {feedback && (
          <div
            className={`px-4 py-2.5 rounded-xl border text-xs font-medium flex items-center justify-between ${
              feedback.type === 'success'
                ? 'bg-[#ECFDF5] border-[#A7F3D0] text-[#047857]'
                : 'bg-[#FEF2F2] border-[#FECACA] text-[#B91C1C]'
            }`}
          >
            <span>{feedback.text}</span>
            <button type="button" onClick={() => setFeedback(null)} className="text-xs font-bold">
              Dismiss
            </button>
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <StatCard title="Registered Packages" value={firmwares.length} icon={DownloadCloud} variant="sky" />
          <StatCard title="Published Images" value={firmwares.filter((f) => f.isPublished).length} icon={CheckCircle2} variant="emerald" />
          <StatCard title="Online Eligible ONTs" value={devices.filter((d) => d.status === 'online').length} icon={Layers} variant="purple" />
        </div>

        <DataTable
          title="Firmware Image Catalog"
          columns={columns}
          data={filtered}
          keyExtractor={(f) => f._id}
          isLoading={isLoading}
          searchable
          searchValue={search}
          onSearchChange={setSearch}
          searchPlaceholder="Search vendor, model, version..."
          emptyMessage="No firmware images registered yet."
        />
      </div>

      {/* Register Firmware Modal */}
      <Modal
        isOpen={isRegisterOpen}
        onClose={() => setIsRegisterOpen(false)}
        title="Register Firmware Package"
        subtitle="Add vendor ONT firmware metadata & storage path for CWMP Download RPC"
      >
        <form onSubmit={handleRegister} className="space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-[#334155] mb-1">Vendor</label>
              <input
                required
                value={regForm.vendor}
                onChange={(e) => setRegForm({ ...regForm, vendor: e.target.value })}
                className="w-full px-3 py-2 text-xs border border-[#CBD5E1] rounded-lg"
                placeholder="SYROTECH"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#334155] mb-1">Model Name</label>
              <input
                required
                value={regForm.modelName}
                onChange={(e) => setRegForm({ ...regForm, modelName: e.target.value })}
                className="w-full px-3 py-2 text-xs border border-[#CBD5E1] rounded-lg"
                placeholder="SY-GPON-2010-WADONT"
              />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-[#334155] mb-1">Target Version</label>
              <input
                required
                value={regForm.targetVersion}
                onChange={(e) => setRegForm({ ...regForm, targetVersion: e.target.value })}
                className="w-full px-3 py-2 text-xs border border-[#CBD5E1] rounded-lg font-mono"
                placeholder="V2.4.18"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#334155] mb-1">File Size (Bytes)</label>
              <input
                required
                type="number"
                value={regForm.fileSize}
                onChange={(e) => setRegForm({ ...regForm, fileSize: e.target.value })}
                className="w-full px-3 py-2 text-xs border border-[#CBD5E1] rounded-lg font-mono"
                placeholder="16777216"
              />
            </div>
          </div>
          <div>
            <label className="block text-xs font-semibold text-[#334155] mb-1">File Name</label>
            <input
              required
              value={regForm.fileName}
              onChange={(e) => setRegForm({ ...regForm, fileName: e.target.value })}
              className="w-full px-3 py-2 text-xs border border-[#CBD5E1] rounded-lg font-mono"
              placeholder="syrotech_v2.4.18.bin"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-[#334155] mb-1">Server Storage Path</label>
            <input
              required
              value={regForm.filePath}
              onChange={(e) => setRegForm({ ...regForm, filePath: e.target.value })}
              className="w-full px-3 py-2 text-xs border border-[#CBD5E1] rounded-lg font-mono"
              placeholder="/var/acs/firmware/syrotech_v2.4.18.bin"
            />
          </div>
          <div className="flex justify-end space-x-2 pt-2">
            <Button type="button" size="sm" variant="secondary" onClick={() => setIsRegisterOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" size="sm" variant="primary" isLoading={isSaving}>
              Save Package
            </Button>
          </div>
        </form>
      </Modal>

      {/* Confirmation Modal for Firmware Deploy */}
      <Modal
        isOpen={Boolean(deployModal)}
        onClose={() => setDeployModal(null)}
        title={deployModal?.mode === 'batch' ? 'Confirm Batch Firmware Rollout' : 'Confirm Single-ONT Firmware Upgrade'}
        subtitle={
          deployModal
            ? `${deployModal.firmware.vendor} ${deployModal.firmware.modelName} → ${deployModal.firmware.targetVersion}`
            : ''
        }
      >
        <div className="space-y-4">
          <div className="p-3 rounded-lg bg-[#FFFBEB] border border-[#FDE68A] text-xs text-[#B45309] flex items-start space-x-2">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>
              Pre-flight safety checks verify optical stability and online status. ONTs with optical LOS (&lt; -27 dBm) are automatically skipped.
            </span>
          </div>

          {deployModal?.mode === 'single' && (
            <div>
              <label className="block text-xs font-semibold text-[#334155] mb-1">Select Target ONT</label>
              <select
                value={targetDeviceId}
                onChange={(e) => setTargetDeviceId(e.target.value)}
                className="w-full px-3 py-2 text-xs bg-white border border-[#CBD5E1] rounded-lg"
              >
                {devices.map((d) => (
                  <option key={d._id} value={d._id}>
                    {d.serialNumber} · {d.modelName} ({d.status})
                  </option>
                ))}
              </select>
            </div>
          )}

          <div className="flex justify-end space-x-2 pt-2">
            <Button size="sm" variant="secondary" onClick={() => setDeployModal(null)}>
              Cancel
            </Button>
            <Button
              size="sm"
              variant="primary"
              isLoading={isDeploying}
              disabled={deployModal?.mode === 'single' && !targetDeviceId}
              onClick={handleConfirmDeploy}
            >
              Confirm &amp; Queue Download RPC
            </Button>
          </div>
        </div>
      </Modal>
    </Shell>
  );
};
