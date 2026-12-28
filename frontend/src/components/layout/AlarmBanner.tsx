import React, { useCallback, useEffect, useState } from 'react';
import { Siren } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext.js';
import { useLanguage } from '../../context/LanguageContext.js';
import { canOpenOperatorPage } from '../../config/access.js';
import { api } from '../../services/api.js';
import { subscribeTenantRealtime } from '../../services/socketService.js';
import { toast } from '../ui/Feedback.js';

/** Big network trouble, on every page until somebody says they have seen it. */
export const AlarmBanner: React.FC = () => {
  const { user, tenant } = useAuth();
  const { lang } = useLanguage();
  const te = lang === 'te';
  const [alarms, setAlarms] = useState<any[]>([]);
  const allowed = canOpenOperatorPage(user?.role, '/operator/noc');

  const load = useCallback(async () => {
    const res: any = await api.getNetworkAlarms();
    if (res.success) setAlarms((res.alarms || []).filter((a: any) => a.status === 'open' && !a.seenAt));
  }, []);
  useEffect(() => {
    if (!allowed) return;
    void load();
    const timer = setInterval(load, 60_000);
    const stop = subscribeTenantRealtime(tenant?.slug, (event) => event === 'network:alarm' && void load());
    return () => {
      clearInterval(timer);
      stop();
    };
  }, [allowed, load, tenant?.slug]);

  if (!allowed || alarms.length === 0) return null;
  const seen = async (id: string) => {
    const res: any = await api.markNetworkAlarmSeen(id);
    if (!res.success) return toast.error(res.error);
    setAlarms((list) => list.filter((a) => a._id !== id));
  };
  return (
    <div role="alert" className="mb-5 divide-y divide-rose-200 rounded-xl border border-rose-300 bg-rose-50">
      {alarms.slice(0, 3).map((a) => (
        <div key={a._id} className="flex flex-wrap items-center gap-3 px-4 py-3">
          <Siren className="h-5 w-5 shrink-0 text-rose-700" />
          <p className="min-w-0 flex-1 whitespace-pre-line text-sm text-rose-950">{te ? a.textTe : a.text}</p>
          <div className="flex gap-3 text-sm font-medium">
            {a.kind === 'AREA_DOWN' && <Link to="/operator/gis" className="text-rose-800 underline">{te ? 'మ్యాప్‌లో చూడండి' : 'See on the map'}</Link>}
            <button type="button" onClick={() => seen(a._id)} className="text-rose-800 underline">{te ? 'చూశాను' : 'I have seen it'}</button>
          </div>
        </div>
      ))}
      {alarms.length > 3 && <p className="px-4 py-2 text-sm text-rose-900"><Link className="underline" to="/operator/incidents">{te ? `ఇంకా ${alarms.length - 3}` : `${alarms.length - 3} more`}</Link></p>}
    </div>
  );
};
