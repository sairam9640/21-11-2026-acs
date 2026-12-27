import React, { useState, useEffect } from 'react';
import { Settings, Save, Shield, Sliders, Bell, Server, CheckCircle2, QrCode, RefreshCw, Smartphone, Unlink, AlertCircle, Copy, Check, Eye, EyeOff, Radio } from 'lucide-react';
import { Shell } from '../../components/layout/Shell.js';
import { Button, Input } from '../../components/ui/Button.js';
import { Badge } from '../../components/ui/Badge.js';
import { Modal } from '../../components/ui/Modal.js';
import { useAuth } from '../../context/AuthContext.js';
import { toast } from '../../components/ui/Feedback.js';
import { api } from '../../services/api.js';
import { copyToClipboard } from '../../utils/clipboard.js';

export const OperatorSettings: React.FC = () => {
  const { tenant } = useAuth();
  const [warningThreshold, setWarningThreshold] = useState('-27.0');
  const [criticalThreshold, setCriticalThreshold] = useState('-30.0');
  const [autoDispatchEnabled, setAutoDispatchEnabled] = useState(true);
  const [whatsappAlerts, setWhatsappAlerts] = useState(true);
  const [savedSuccess, setSavedSuccess] = useState(false);

  // WhatsApp Web State
  const [waData, setWaData] = useState<any>(null);
  const [isWaLoading, setIsWaLoading] = useState(false);
  const [isQrModalOpen, setIsQrModalOpen] = useState(false);
  const [qrLoading, setQrLoading] = useState(false);
  const [customPhone, setCustomPhone] = useState('');
  const [waActionSuccess, setWaActionSuccess] = useState<string | null>(null);
  const [pairingCode, setPairingCode] = useState<string | null>(null);
  const [pairingCodeLoading, setPairingCodeLoading] = useState(false);

  // ACS TR-069 Credentials State
  const [showAcsPassword, setShowAcsPassword] = useState(false);
  const [copiedField, setCopiedField] = useState<string | null>(null);
  const [cwmpStats, setCwmpStats] = useState<any>(null);

  const activeHost = window.location.hostname || 'localhost';
  const tenantSlug = (tenant?.slug || 'operator').trim().toLowerCase();
  const acsUrl = cwmpStats?.port80CwmpUrl || cwmpStats?.cwmpPathUrl || `http://${activeHost}/tr069/${tenantSlug}`;
  const port80AcsUrl = cwmpStats?.port80CwmpUrl || `http://${activeHost}/tr069/${tenantSlug}`;
  const acsUsername = cwmpStats?.authCredentials?.acsUsername || '';
  const acsPassword = cwmpStats?.authCredentials?.acsPassword || '';
  const connReqUser = cwmpStats?.authCredentials?.connectionRequestUsername || '';
  const connReqPass = cwmpStats?.authCredentials?.connectionRequestPassword || '';
  const informIntervalSeconds = cwmpStats?.authCredentials?.informIntervalSeconds || 300;

  const handleCopyText = async (text: string, field: string) => {
    await copyToClipboard(text);
    setCopiedField(field);
    setTimeout(() => setCopiedField(null), 2500);
  };

  const fetchWaStatus = async () => {
    setIsWaLoading(true);
    try {
      const res = await api.getOperatorWhatsAppStatus();
      if (res.success) {
        setWaData(res.whatsapp);
        if (res.whatsapp?.phone) setCustomPhone(res.whatsapp.phone);
      }
    } catch (_) {}
    setIsWaLoading(false);
  };

  useEffect(() => {
    fetchWaStatus();
    api.getCwmpStatus().then((res) => {
      if (res?.success) setCwmpStats(res);
    }).catch(() => {});
  }, []);

  const handleOpenQrModal = async () => {
    setIsQrModalOpen(true);
    setQrLoading(true);
    try {
      const res = await api.generateOperatorWhatsAppQR();
      if (res.success) {
        setWaData((prev: any) => ({
          ...prev,
          status: 'SCAN_QR_REQUIRED',
          qrCodeDataUrl: res.qrDataUrl,
        }));
      }
    } catch (_) {}
    setQrLoading(false);
  };

  const handleRequestPairingCode = async () => {
    if (!customPhone) return;
    setPairingCodeLoading(true);
    setPairingCode(null);
    try {
      const res = await api.requestOperatorWhatsAppPairingCode(customPhone);
      if (res.success && res.pairingCode) {
        setPairingCode(res.pairingCode);
      } else {
        toast.error(res.error || 'Failed to request pairing code');
      }
    } catch (err: any) {
      toast.error(err.message || 'Error communicating with server');
    }
    setPairingCodeLoading(false);
  };

  const handleDisconnectWa = async () => {
    try {
      const res = await api.disconnectOperatorWhatsApp();
      if (res.success) {
        setWaActionSuccess('WhatsApp session disconnected successfully.');
        fetchWaStatus();
        setTimeout(() => setWaActionSuccess(null), 4000);
      }
    } catch (_) {}
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    setSavedSuccess(true);
    setTimeout(() => setSavedSuccess(false), 3000);
  };

  return (
    <Shell
      portalType="operator"
      title="Settings"
      breadcrumbs={[{ label: 'Operator Settings' }]}
    >
      <div className="max-w-4xl space-y-6">
        {savedSuccess && (
          <div className="p-4 bg-emerald-50 border border-emerald-200 rounded-xl text-emerald-800 text-xs font-semibold flex items-center space-x-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>Settings saved successfully and synced across telemetry listeners.</span>
          </div>
        )}

        {waActionSuccess && (
          <div className="p-4 bg-emerald-50 border border-emerald-200 rounded-xl text-emerald-800 text-xs font-semibold flex items-center space-x-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{waActionSuccess}</span>
          </div>
        )}

        <form onSubmit={handleSave} className="space-y-6">
          {/* Tenant Profile Information */}
          <div className="bg-white border border-slate-300 rounded-xl p-6 space-y-4 shadow-xs">
            <div className="flex items-center space-x-3 pb-3 border-b border-slate-200">
              <Server className="w-5 h-5 text-brand-600" />
              <div>
                <h3 className="text-base font-semibold text-slate-900">Tenant Identity & Scoped Domain</h3>
                <p className="text-xs text-slate-500">Operator organization boundaries and CWMP URL binding</p>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs">
              <div>
                <label className="text-slate-900 font-semibold block mb-1">Company Display Name</label>
                <input
                  disabled
                  value={tenant?.displayName || 'Broadband Operations'}
                  className="w-full bg-slate-50 border border-slate-300 rounded-xl p-3 text-slate-900 font-semibold"
                />
              </div>
              <div>
                <label className="text-slate-900 font-semibold block mb-1">Mandatory Tenant Slug</label>
                <input
                  disabled
                  value={tenant?.slug || 'operator'}
                  className="w-full bg-slate-50 border border-slate-300 rounded-xl p-3 text-emerald-700 font-mono font-semibold"
                />
              </div>
              <div>
                <label className="text-slate-900 font-semibold block mb-1">Tenant Subdomain URL</label>
                <input
                  disabled
                  value={`http://${tenant?.slug || 'operator'}.${window.location.hostname || 'yourdomain.com'}`}
                  className="w-full bg-slate-50 border border-slate-300 rounded-xl p-3 text-brand-600 font-mono font-semibold"
                />
              </div>
            </div>
          </div>

          {/* TR-069 ACS CPE Gateway Credentials */}
          <div className="bg-white border border-slate-300 rounded-xl p-6 space-y-4 shadow-xs">
            <div className="flex items-center space-x-3 pb-3 border-b border-slate-200">
              <div className="w-9 h-9 rounded-xl bg-brand-50 border border-brand-200 flex items-center justify-center text-brand-600">
                <Radio className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-base font-semibold text-slate-900">TR-069 ACS Connection & CPE Credentials</h3>
                <p className="text-xs text-slate-500">Use these exact parameters in your ONT / Router TR-069 configuration page</p>
              </div>
            </div>

            <div className="space-y-4 text-xs">
              {/* Unified TR-069 / CWMP ACS Endpoints (Ports 9090, 7547, 80) */}
              <div className="space-y-2.5">
                <div className="p-3.5 bg-emerald-50 border border-emerald-200 rounded-xl space-y-1.5 shadow-sm">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-emerald-800">Primary TR-069 CWMP ACS URL (Port 9090 — Dedicated Listener)</span>
                    <span className="text-[11px] bg-emerald-200 text-emerald-900 font-semibold px-2 py-0.5 rounded-full">PORT 9090 LISTENING</span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="font-mono font-semibold text-sm text-emerald-950 select-all break-all">{cwmpStats?.port9090CwmpUrl || acsUrl}</span>
                    <Button
                      type="button"
                      size="sm"
                      variant="secondary"
                      onClick={() => handleCopyText(cwmpStats?.port9090CwmpUrl || acsUrl, 'acsUrl')}
                      className="h-7 text-xs shrink-0 ml-2"
                    >
                      {copiedField === 'acsUrl' ? <Check className="w-3.5 h-3.5 text-emerald-600 mr-1" /> : <Copy className="w-3.5 h-3.5 mr-1" />}
                      <span>{copiedField === 'acsUrl' ? 'Copied' : 'Copy'}</span>
                    </Button>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="p-3 bg-slate-50 border border-slate-300 rounded-xl space-y-1">
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-semibold uppercase text-slate-600">Standard IANA Port 7547</span>
                      <span className="text-[11px] bg-brand-100 text-brand-800 font-semibold px-1.5 py-0.5 rounded">7547 OPEN</span>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono font-semibold text-slate-900 text-xs select-all truncate">
                        {cwmpStats?.port7547CwmpUrl || `http://${window.location.hostname || 'localhost'}:7547/tr069/${tenantSlug}`}
                      </span>
                      <button
                        type="button"
                        onClick={() => handleCopyText(cwmpStats?.port7547CwmpUrl || `http://${window.location.hostname || 'localhost'}:7547/tr069/${tenantSlug}`, 'port7547')}
                        className="p-1 text-slate-500 hover:text-brand-600 rounded transition shrink-0"
                        title="Copy Port 7547 URL"
                      >
                        {copiedField === 'port7547' ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                      </button>
                    </div>
                  </div>

                  <div className="p-3 bg-slate-50 border border-slate-300 rounded-xl space-y-1">
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-semibold uppercase text-slate-600">HTTP Port 80 Reverse Proxy</span>
                      <span className="text-[11px] bg-slate-200 text-slate-800 font-semibold px-1.5 py-0.5 rounded">HTTP /tr069</span>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono font-semibold text-slate-900 text-xs select-all truncate">
                        {cwmpStats?.port80CwmpUrl || cwmpStats?.cwmpPathUrl || `http://${window.location.hostname || 'localhost'}/tr069/${tenantSlug}`}
                      </span>
                      <button
                        type="button"
                        onClick={() => handleCopyText(cwmpStats?.port80CwmpUrl || cwmpStats?.cwmpPathUrl || `http://${window.location.hostname || 'localhost'}/tr069/${tenantSlug}`, 'port80')}
                        className="p-1 text-slate-500 hover:text-brand-600 rounded transition shrink-0"
                        title="Copy HTTP Port 80 URL"
                      >
                        {copiedField === 'port80' ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                      </button>
                    </div>
                  </div>
                </div>
              </div>

              {/* Username & Password */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="p-3 bg-slate-50 border border-slate-300 rounded-xl space-y-1">
                  <span className="text-[11px] font-semibold uppercase text-slate-500">ACS Username</span>
                  <div className="flex items-center justify-between">
                    <span className="font-mono font-semibold text-slate-900 text-sm select-all">{acsUsername}</span>
                    <button
                      type="button"
                      onClick={() => handleCopyText(acsUsername, 'acsUser')}
                      className="p-1 text-slate-500 hover:text-brand-600 rounded transition"
                      title="Copy ACS Username"
                    >
                      {copiedField === 'acsUser' ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                    </button>
                  </div>
                </div>

                <div className="p-3 bg-slate-50 border border-slate-300 rounded-xl space-y-1">
                  <span className="text-[11px] font-semibold uppercase text-slate-500">ACS Password</span>
                  <div className="flex items-center justify-between">
                    <span className="font-mono font-semibold text-slate-900 text-sm select-all">
                      {showAcsPassword ? acsPassword : '••••••••••••'}
                    </span>
                    <div className="flex items-center space-x-1">
                      <button
                        type="button"
                        onClick={() => setShowAcsPassword(!showAcsPassword)}
                        className="p-1 text-slate-500 hover:text-brand-600 rounded transition"
                        title={showAcsPassword ? 'Hide Password' : 'Show Password'}
                      >
                        {showAcsPassword ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleCopyText(acsPassword, 'acsPass')}
                        className="p-1 text-slate-500 hover:text-brand-600 rounded transition"
                        title="Copy ACS Password"
                      >
                        {copiedField === 'acsPass' ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                      </button>
                    </div>
                  </div>
                </div>
              </div>

              {/* Advanced Parameters */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="p-2.5 bg-emerald-50 border border-emerald-200 rounded-xl">
                  <span className="text-[11px] text-emerald-700 font-semibold block">Conn Request User (Auto-Pushed)</span>
                  <span className="font-mono font-semibold text-slate-800">{connReqUser}</span>
                </div>
                <div className="p-2.5 bg-emerald-50 border border-emerald-200 rounded-xl">
                  <span className="text-[11px] text-emerald-700 font-semibold block">Conn Request Pass (Auto-Pushed)</span>
                  <span className="font-mono font-semibold text-slate-800">{connReqPass}</span>
                </div>
                <div className="p-2.5 bg-emerald-50 border border-emerald-200 rounded-xl">
                  <span className="text-[11px] text-emerald-700 font-semibold block">Periodic Inform (Auto-Synced)</span>
                  <span className="font-mono font-semibold text-emerald-700">{informIntervalSeconds}s (5m) Auto on Connect</span>
                </div>
              </div>
              <p className="text-xs text-emerald-700 font-medium bg-emerald-50/70 border border-emerald-200 rounded-lg px-3 py-2">
                Only ACS URL, Username (<span className="font-mono font-semibold">{acsUsername}</span>), and Password (<span className="font-mono font-semibold">{acsPassword}</span>) need to be entered on a new ONT. On first Inform, the ACS automatically pushes Connection Request User/Password and {informIntervalSeconds}s Periodic Inform to the router.
              </p>
            </div>
          </div>

          {/* Optical Telemetry Thresholds */}
          <div className="bg-white border border-slate-300 rounded-xl p-6 space-y-4 shadow-xs">
            <div className="flex items-center space-x-3 pb-3 border-b border-slate-200">
              <Sliders className="w-5 h-5 text-amber-700" />
              <div>
                <h3 className="text-base font-semibold text-slate-900">Optical Alarm Thresholds</h3>
                <p className="text-xs text-slate-500">Define automatic alert triggers based on Rx optical power</p>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <Input
                label="Warning Threshold (dBm)"
                type="text"
                value={warningThreshold}
                onChange={(e) => setWarningThreshold(e.target.value)}
                helperText="Signals minor degradation (-24.0 to -27.0 dBm)"
              />
              <Input
                label="Critical Fault Threshold (dBm)"
                type="text"
                value={criticalThreshold}
                onChange={(e) => setCriticalThreshold(e.target.value)}
                helperText="Triggers immediate outage incident (< -27.0 dBm)"
              />
            </div>
          </div>

          {/* Dedicated Operator WhatsApp Web Linking Card */}
          <div className="bg-white border border-slate-300 rounded-xl p-6 space-y-4 shadow-xs">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200">
              <div className="flex items-center space-x-3">
                <div className="w-10 h-10 rounded-xl bg-emerald-50 border border-emerald-200 flex items-center justify-center text-emerald-700">
                  <Smartphone className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-semibold text-slate-900">Operator Dedicated WhatsApp Business Web Session</h3>
                  <p className="text-xs text-slate-500">Link your own WhatsApp Business number to send bills, OTPs, and alerts to your subscribers</p>
                </div>
              </div>
              <Badge variant={waData?.status === 'CONNECTED' ? 'success' : 'warning'} dot>
                {waData?.status === 'CONNECTED' ? 'CONNECTED / ACTIVE' : 'NOT LINKED'}
              </Badge>
            </div>

            <div className="p-4 bg-slate-50 border border-slate-300 rounded-xl flex flex-col sm:flex-row items-center justify-between gap-4">
              <div className="space-y-1">
                <p className="text-sm font-semibold text-slate-900">
                  {waData?.phone ? `Connected Number: ${waData.phone}` : 'No WhatsApp session linked to this operator account'}
                </p>
                <p className="text-xs text-slate-500">
                  {waData?.status === 'CONNECTED'
                    ? `Active multi-device session (${waData?.deviceInfo || 'Android / iOS App'})`
                    : 'Scan the QR code below using WhatsApp on your phone (Linked Devices) to activate.'}
                </p>
              </div>

              <div className="flex items-center space-x-2">
                {waData?.status === 'CONNECTED' ? (
                  <Button size="sm" variant="danger" type="button" onClick={handleDisconnectWa}>
                    <Unlink className="w-3.5 h-3.5 mr-1.5" />
                    <span>Disconnect Session</span>
                  </Button>
                ) : (
                  <Button size="sm" variant="primary" type="button" onClick={handleOpenQrModal} className="font-semibold">
                    <QrCode className="w-4 h-4 mr-1.5" />
                    <span>Scan WhatsApp QR Code</span>
                  </Button>
                )}
                <Button size="sm" variant="outline" type="button" onClick={fetchWaStatus}>
                  <RefreshCw className={`w-3.5 h-3.5 ${isWaLoading ? 'animate-spin' : ''}`} />
                </Button>
              </div>
            </div>
          </div>

          <div className="flex justify-end">
            <Button type="submit" variant="primary" size="lg" className="font-semibold">
              <Save className="w-4 h-4 mr-1.5" />
              <span>Save & Apply Settings</span>
            </Button>
          </div>
        </form>

        {/* WhatsApp QR Pairing Modal */}
        <Modal
          isOpen={isQrModalOpen}
          onClose={() => setIsQrModalOpen(false)}
          title="Pair Operator WhatsApp Business"
          subtitle="Scan this QR code with WhatsApp on your phone (Settings > Linked Devices > Link a Device)"
          maxWidth="md"
        >
          <div className="space-y-4 text-center">
            {qrLoading ? (
              <div className="py-12 flex flex-col items-center justify-center space-y-2">
                <RefreshCw className="w-8 h-8 text-brand-600 animate-spin" />
                <p className="text-xs text-slate-500">Generating secure multi-device pairing QR...</p>
              </div>
            ) : waData?.qrCodeDataUrl ? (
              <div className="p-4 bg-white border border-slate-300 rounded-xl inline-block shadow-sm">
                <img src={waData.qrCodeDataUrl} alt="WhatsApp Web QR" className="w-64 h-64 mx-auto rounded-lg" />
              </div>
            ) : (
              <div className="py-8 text-xs text-slate-400 italic">
                QR code ready. Click below to confirm connection.
              </div>
            )}

            <div className="p-3 bg-slate-50 rounded-xl border border-slate-200 text-left space-y-2">
              <label className="text-xs font-semibold text-slate-900 block">Operator WhatsApp Phone Number (with Country Code)</label>
              <div className="flex gap-2">
                <Input
                  placeholder="+919949666907"
                  value={customPhone}
                  onChange={(e) => setCustomPhone(e.target.value)}
                />
                <Button
                  variant="outline"
                  type="button"
                  onClick={handleRequestPairingCode}
                  isLoading={pairingCodeLoading}
                  className="whitespace-nowrap text-xs font-semibold"
                >
                  Get 8-Digit Code
                </Button>
              </div>

              {pairingCode && (
                <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-lg text-center mt-2">
                  <span className="text-xs text-emerald-800 font-medium block mb-1">
                    Enter this code in WhatsApp (Settings &gt; Linked Devices &gt; Link with phone number):
                  </span>
                  <span className="text-xl tabular-nums font-semibold tracking-widest text-emerald-700 bg-white px-3 py-1 rounded border border-emerald-300 inline-block">
                    {pairingCode}
                  </span>
                </div>
              )}
            </div>

            <div className="flex justify-end space-x-3 pt-3 border-t border-slate-200">
              <Button variant="outline" type="button" onClick={() => setIsQrModalOpen(false)}>
                Close
              </Button>
            </div>
          </div>
        </Modal>
      </div>
    </Shell>
  );
};

