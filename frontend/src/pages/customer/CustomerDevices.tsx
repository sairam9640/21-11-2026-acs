import React, { useCallback, useEffect, useState } from 'react';
import { Cable, Pause, Play, Wifi } from 'lucide-react';
import { MobileShell } from '../../components/layout/MobileShell.js';
import { StateWrapper } from '../../components/ui/StateWrapper.js';
import { Button } from '../../components/ui/Button.js';
import { DataUse } from '../../components/device/DataUse.js';
import { RouterTimers } from '../../components/device/RouterTimers.js';
import { WlanSignalMap3D } from '../../components/device/WlanSignalMap3D.js';
import { confirmDialog, toast } from '../../components/ui/Feedback.js';
import { useLanguage } from '../../context/LanguageContext.js';
import { api } from '../../services/api.js';
import { aboutMetres } from '../../utils/wifiDistance.js';

const isOnline = (d: any) => d.connected !== false && d.active !== false && d.status !== 'Offline';

export const CustomerDevices: React.FC = () => {
  const { lang } = useLanguage();
  const tt = (en: string, te: string) => (lang === 'te' ? te : en);
  const [devices, setDevices] = useState<any[] | null>(null);
  const [canBlock, setCanBlock] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busyMac, setBusyMac] = useState('');

  const load = useCallback(async () => {
    const res: any = await api.getCustomerDevices();
    if (!res.success) return setError(res.error || 'Could not load the devices');
    setError(null);
    setDevices(res.devices || []);
    setCanBlock(res.canBlock !== false);
  }, []);
  useEffect(() => {
    void load();
    const timer = window.setInterval(() => document.visibilityState !== 'hidden' && void load(), 60_000);
    return () => clearInterval(timer);
  }, [load]);

  const nameOf = (d: any) => d.hostname || d.name || tt('Device without a name', 'పేరు లేని డివైజ్');
  const block = async (d: any) => {
    const stop = !d.isBlocked;
    if (stop && !(await confirmDialog({ title: tt(`Stop the internet for ${nameOf(d)}?`, `${nameOf(d)} కి నెట్ ఆపాలా?`), message: tt('You can give it back at any time. Do not stop the phone you are using now.', 'ఎప్పుడైనా మళ్ళీ ఇవ్వొచ్చు. మీరు ఇప్పుడు వాడుతున్న ఫోన్‌ను ఆపకండి.'), confirmLabel: tt('Stop', 'ఆపు'), danger: true }))) return;
    setBusyMac(d.mac);
    const res: any = await api.blockCustomerClient(d.mac, stop);
    setBusyMac('');
    if (!res.success) return toast.error(res.error || 'The router did not take the change');
    toast.success(stop ? tt('Internet stopped for this device.', 'ఈ డివైజ్‌కు నెట్ ఆపాం.') : tt('Internet is back for this device.', 'ఈ డివైజ్‌కు నెట్ మళ్ళీ ఇచ్చాం.'));
    void load();
  };

  const row = (d: any, i: number) => {
    const band = d.band || d.interfaceType || '';
    const wired = /eth|lan/i.test(band);
    const metres = wired ? null : aboutMetres(d.rssiSupported === false ? null : d.signalDbm, band);
    return (
      <li key={d.mac || i} className="flex items-center justify-between gap-3 px-4 py-3">
        <div className="flex min-w-0 items-center gap-3">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-slate-600">{wired ? <Cable className="h-4 w-4" /> : <Wifi className="h-4 w-4" />}</span>
          <div className="min-w-0">
            <p className="truncate text-sm font-medium text-slate-900">{nameOf(d)}</p>
            <p className="text-xs text-slate-600">
              {[wired ? tt('Cable', 'కేబుల్') : band.replace('GHz', ' GHz'), metres !== null && isOnline(d) ? `${d.signalDbm} dBm · ${tt(`about ${metres} m away`, `సుమారు ${metres} మీ దూరం`)}` : '', d.linkSpeedMbps > 0 && isOnline(d) ? `${d.linkSpeedMbps} Mbps` : ''].filter(Boolean).join(' · ')}
            </p>
            <p className="font-mono text-xs text-slate-500">{[d.ip || d.ipAddress, d.mac].filter(Boolean).join(' · ')}</p>
          </div>
        </div>
        {(canBlock || d.isBlocked) && d.mac && (
          <Button size="sm" variant={d.isBlocked ? 'success' : 'secondary'} icon={d.isBlocked ? Play : Pause} isLoading={busyMac === d.mac} onClick={() => block(d)}>{d.isBlocked ? tt('Allow', 'ఇవ్వు') : tt('Stop', 'ఆపు')}</Button>
        )}
      </li>
    );
  };
  const list = devices || [];
  const blocked = list.filter((d) => d.isBlocked);
  const now = list.filter((d) => !d.isBlocked && isOnline(d));
  const before = list.filter((d) => !d.isBlocked && !isOnline(d));
  const group = (title: string, items: any[], empty?: string) =>
    items.length || empty ? (
      <section className="rounded-xl border border-slate-200 bg-white">
        <h3 className="border-b border-slate-100 px-4 py-3 text-sm font-semibold text-slate-900">{title} ({items.length})</h3>
        {items.length ? <ul className="divide-y divide-slate-100">{items.map(row)}</ul> : <p className="px-4 py-4 text-sm text-slate-500">{empty}</p>}
      </section>
    ) : null;

  return (
    <MobileShell portalType="customer" title="Devices">
      <StateWrapper isLoading={!devices && !error} hasData={Boolean(devices)} error={error} onRetry={load}>
        <div className="space-y-4">
          {group(tt('Connected now', 'ఇప్పుడు కనెక్ట్ అయినవి'), now, tt('No device is connected now.', 'ఇప్పుడు ఏ డివైజ్ కనెక్ట్ కాలేదు.'))}
          {!canBlock && list.length > 0 && <p className="px-1 text-xs text-slate-500">{tt('This router cannot stop a single device. You can set a time for a whole Wi-Fi name below.', 'ఈ రూటర్ ఒక్క డివైజ్‌ను ఆపలేదు. కింద మొత్తం Wi-Fi పేరుకు టైమ్ పెట్టొచ్చు.')}</p>}
          {group(tt('Stopped by you', 'మీరు ఆపినవి'), blocked)}
          {group(tt('Seen before', 'ఇంతకుముందు వాడినవి'), before)}
          {now.length > 0 && <WlanSignalMap3D clients={list} compact routerLabel={tt('Your router', 'మీ రూటర్')} />}
          <RouterTimers />
          <DataUse />
        </div>
      </StateWrapper>
    </MobileShell>
  );
};
