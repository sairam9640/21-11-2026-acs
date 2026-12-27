import React, { useState } from 'react';
import { Search } from 'lucide-react';
import { MobileShell } from '../../components/layout/MobileShell';
import { Badge } from '../../components/ui/Badge';
import { Button, Input } from '../../components/ui/Button';
import { BrandLogo } from '../../components/device/BrandLogo';
import { ProblemCheck } from '../../components/device/ProblemCheck';
import { RouterTests } from '../../components/device/RouterTests';
import { useLanguage } from '../../context/LanguageContext';
import { api } from '../../services/api';

/** At the customer's house: find the router, see what is wrong, test it. */
export const TechnicianTest: React.FC = () => {
  const te = useLanguage().lang === 'te';
  const [text, setText] = useState('');
  const [found, setFound] = useState<any[] | null>(null);
  const [device, setDevice] = useState<any>(null);
  const [history, setHistory] = useState<any[]>([]);
  const [checks, setChecks] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const open = async (d: any) => {
    setDevice(d);
    const res: any = await api.getDeviceDetail(d._id);
    const w = res?.data || res;
    setHistory(Array.isArray(w?.diagnostics) ? w.diagnostics : []);
  };
  const search = async (e: React.FormEvent) => {
    e.preventDefault();
    if (text.trim().length < 3) return;
    setBusy(true); setError(null); setDevice(null);
    const res: any = await api.getDevices({ search: text.trim() });
    setBusy(false);
    if (!res.success) return setError(res.error || 'Search did not work');
    const list = (res.devices || []).slice(0, 20);
    setFound(list);
    if (list.length === 1) open(list[0]);
  };

  return (
    <MobileShell portalType="technician" title={te ? 'రూటర్ టెస్ట్' : 'Test a router'}>
      <form onSubmit={search} className="flex gap-2">
        <Input icon={Search} value={text} onChange={(e) => setText(e.target.value)} placeholder={te ? 'సీరియల్, ఫోన్ లేదా పేరు' : 'Serial, phone or name'} aria-label={te ? 'వెతుకు' : 'Search'} />
        <Button type="submit" isLoading={busy}>{te ? 'వెతుకు' : 'Find'}</Button>
      </form>
      {error && <p className="text-sm text-rose-700">{error}</p>}
      {!device && found && (
        <ul className="divide-y divide-slate-200 rounded-xl border border-slate-200 bg-white">
          {found.map((d) => (
            <li key={d._id}>
              <button type="button" onClick={() => open(d)} className="flex w-full items-center gap-3 px-4 py-3 text-left hover:bg-slate-50">
                <BrandLogo size="sm" vendor={d.manufacturer} model={d.modelName} serial={d.serialNumber} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-semibold">{d.customerId?.fullName || (te ? 'కస్టమర్ లేరు' : 'No customer')}</span>
                  <span className="block truncate text-xs text-slate-600">{d.serialNumber}</span>
                </span>
                <Badge variant={d.status === 'online' ? 'success' : 'danger'} dot>{d.status === 'online' ? 'Online' : 'Offline'}</Badge>
              </button>
            </li>
          ))}
          {found.length === 0 && <li className="px-4 py-10 text-center text-sm text-slate-600">{te ? 'దొరకలేదు. సీరియల్ నంబర్ మళ్లీ చూడండి.' : 'Not found. Check the serial number.'}</li>}
        </ul>
      )}
      {device && (
        <>
          <div className="flex items-center gap-3">
            <BrandLogo vendor={device.manufacturer} model={device.modelName} serial={device.serialNumber} />
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-semibold">{device.customerId?.fullName || (te ? 'కస్టమర్ లేరు' : 'No customer')}</p>
              <p className="truncate text-xs text-slate-600">{device.serialNumber}</p>
            </div>
            {found && found.length > 1 && <Button size="sm" variant="secondary" onClick={() => setDevice(null)}>{te ? 'వెనక్కి' : 'Back'}</Button>}
          </div>
          <ProblemCheck kind="device" id={device._id} refreshKey={checks} />
          <RouterTests deviceId={device._id} online={device.status === 'online'} history={history} onFinished={() => { setChecks((n) => n + 1); open(device); }} />
        </>
      )}
    </MobileShell>
  );
};
