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
    description: '',
  });
  const [isSaving, setIsSaving] = useState(false);

  const [deployModal, setDeployModal] = useState<{ mode: 'single' | 'batch'; firmware: any } | null>(null);
  const [targetDeviceId, setTargetDeviceId] = useState('');
  const [isDeploying, setIsDeploying] = useState(false);
  const [regFile, setRegFile] = useState<File | null>(null);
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
      if (!regFile) {
        setFeedback({ type: 'error', text: 'Choose the firmware file first.' });
        return;
      }
      const upload = await api.uploadFirmwareFile(regFile);
      if (!upload.success) {
        setFeedback({ type: 'error', text: upload.error || 'Upload failed.' });
        return;
      }
      const res = await api.registerFirmware({ ...regForm, fileName: regFile.name, uploadId: upload.uploadId });
      if (res?.success) {
        setFeedback({ type: 'success', text: res.message || 'Firmware registered.' });
        setIsRegisterOpen(false);
        setRegFile(null);
        setRegForm({
          vendor: 'SYROTECH',
          modelName: '',
          targetVersion: '',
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
          <p className="font-semibold text-slate-900">{f.vendor}</p>
          <p className="text-xs text-slate-500 font-mono">{f.modelName}</p>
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
          <p className="font-mono text-xs text-slate-900">{f.fileName}</p>
          <p className="text-xs text-slate-500 tabular-nums">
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
        <span className="text-xs text-slate-500 tabular-nums">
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
      title="Firmware"
      subtitle="Upload vendor firmware and send it to your ONTs"
      breadcrumbs={[{ label: 'Firmware' }]}
      primaryAction={
        <div className="flex items-center space-x-2">
          <Button size="sm" variant="secondary" icon={RefreshCw} isLoading={isLoading} onClick={loadData}>
            Refresh
          </Button>
          <Button size="sm" variant="primary" icon={Plus} onClick={() => setIsRegisterOpen(true)}>
            Add firmware
          </Button>
        </div>
      }
    >
      <div className="space-y-4">
        {feedback && (
          <div
            className={`px-4 py-2.5 rounded-xl border text-xs font-medium flex items-center justify-between ${
              feedback.type === 'success'
                ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
                : 'bg-rose-50 border-rose-200 text-rose-700'
            }`}
          >
            <span>{feedback.text}</span>
            <button type="button" onClick={() => setFeedback(null)} className="text-xs font-semibold">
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
        title="Add firmware"
        subtitle="Upload the file and say which model it is for"
      >
        <form onSubmit={handleRegister} className="space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Vendor</label>
              <input
                required
                value={regForm.vendor}
                onChange={(e) => setRegForm({ ...regForm, vendor: e.target.value })}
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
                placeholder="SYROTECH"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Model Name</label>
              <input
                required
                value={regForm.modelName}
                onChange={(e) => setRegForm({ ...regForm, modelName: e.target.value })}
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
                placeholder="SY-GPON-2010-WADONT"
              />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Target Version</label>
              <input
                required
                value={regForm.targetVersion}
                onChange={(e) => setRegForm({ ...regForm, targetVersion: e.target.value })}
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg font-mono"
                placeholder="V2.4.18"
              />
            </div>
            <div>
              <label htmlFor="fw-file" className="block text-xs font-semibold text-slate-700 mb-1">Firmware file</label>
              <input
                id="fw-file"
                required
                type="file"
                accept=".bin,.img,.tar,.zip,.w,.fw,.upf"
                onChange={(e) => setRegFile(e.target.files?.[0] || null)}
                className="w-full text-xs text-slate-700 file:mr-3 file:px-3 file:py-2 file:rounded-lg file:border-0 file:bg-slate-100 file:text-slate-700 file:font-semibold"
              />
            </div>
          </div>
          <p className="text-xs text-slate-500">Up to 128 MB. Use only the file your ONT vendor gave you for this exact model.</p>
          <div className="flex justify-end space-x-2 pt-2">
            <Button type="button" size="sm" variant="secondary" onClick={() => setIsRegisterOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" size="sm" variant="primary" isLoading={isSaving}>
              Upload and save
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
          <div className="p-3 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-700 flex items-start space-x-2">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>
              Pre-flight safety checks verify optical stability and online status. ONTs with optical LOS (&lt; -27 dBm) are automatically skipped.
            </span>
          </div>

          {deployModal?.mode === 'single' && (
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Select Target ONT</label>
              <select
                value={targetDeviceId}
                onChange={(e) => setTargetDeviceId(e.target.value)}
                className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg"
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
              Send upgrade
            </Button>
          </div>
        </div>
      </Modal>
    </Shell>
  );
};
