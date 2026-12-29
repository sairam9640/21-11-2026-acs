import React, { useState } from 'react';
import { Globe, Lock, Phone, Plus, Settings2, Tv } from 'lucide-react';
import { Badge } from '../ui/Badge';
import { Button } from '../ui/Button';
import { vlanLabel } from '../../utils/vlan';
import { RouterSettingsForm } from './RouterSettingsForm';

/** The router's connections on the left, the chosen one's own settings on the right, as on the router's own WAN page. */
export const InternetConnections: React.FC<{
  deviceId: string;
  profiles: any[];
  selected: string | null;
  onSelect: (path: string) => void;
  onAdd: () => void;
  onQuickEdit: (profile: any) => void;
  onChanged: () => void;
}> = ({ deviceId, profiles, selected, onSelect, onAdd, onQuickEdit, onChanged }) => {
  const real = profiles.filter((p) => p.cpeObjectPath);
  const first = real.find((p) => !p.isProtected && /INTERNET/i.test(p.serviceType || 'INTERNET')) || real[0];
  const open = real.find((p) => p.cpeObjectPath === selected) || first;
  return (
    <div className="grid grid-cols-1 gap-5 lg:grid-cols-[280px_minmax(0,1fr)]">
      <div className="space-y-2">
        {profiles.map((p, i) => {
          const service = String(p.serviceType || 'INTERNET');
          const Icon = p.isProtected ? Lock : /VOIP|VOICE/i.test(service) ? Phone : /IPTV/i.test(service) ? Tv : Globe;
          const active = open && p.cpeObjectPath === open.cpeObjectPath;
          const up = /^(connected|up)$/i.test(p.status || '');
          return (
            <button key={p.cpeObjectPath || i} type="button" disabled={!p.cpeObjectPath} onClick={() => onSelect(p.cpeObjectPath)}
              className={`w-full rounded-xl border bg-white p-3.5 text-left disabled:cursor-default ${active ? 'border-brand-600 ring-1 ring-brand-600' : 'border-slate-200 hover:border-slate-300'}`}>
              <span className="flex items-start gap-2.5">
                <Icon className="mt-0.5 h-4 w-4 shrink-0 text-slate-600" />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-semibold text-slate-900">{p.name || service}</span>
                  <span className="block truncate text-xs text-slate-600">{p.connectionType || 'PPPoE'} · {vlanLabel(p)}</span>
                  {p.pppoeUsername && <span className="block truncate text-xs text-slate-600">{p.pppoeUsername}</span>}
                </span>
              </span>
              <span className="mt-2 flex items-center justify-between gap-2">
                <Badge variant={up ? 'success' : 'neutral'} dot>{!p.cpeObjectPath ? 'Not on the router yet' : p.status || 'Not reported'}</Badge>
                {p.ipAddress && <span className="truncate text-xs text-slate-700">{p.ipAddress}</span>}
              </span>
            </button>
          );
        })}
        <Button variant="secondary" size="sm" className="w-full" icon={Plus} onClick={onAdd}>Add connection</Button>
      </div>
      <div className="min-w-0">
        {open ? (
          <>
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
              <h2 className="text-lg font-semibold text-slate-900">{open.name || 'Internet connection'}</h2>
              <Button size="sm" variant="ghost" icon={Settings2} onClick={() => onQuickEdit(open)}>Quick edit</Button>
            </div>
            <RouterSettingsForm key={open.cpeObjectPath} deviceId={deviceId} area="wan" connection={open.cpeObjectPath} onChanged={onChanged} />
          </>
        ) : (
          <div className="rounded-xl border border-slate-200 bg-white px-6 py-12 text-center">
            <p className="text-sm font-semibold text-slate-900">The router has not reported any internet connection</p>
            <p className="mt-1 text-sm text-slate-600">Press “Read router” at the top, or add a connection.</p>
          </div>
        )}
      </div>
    </div>
  );
};

export const Segments: React.FC<{ items: Array<{ id: string; label: string }>; value: string; onChange: (id: string) => void; className?: string }> = ({ items, value, onChange, className = '' }) => (
  <div className={`inline-flex max-w-full flex-wrap gap-1 rounded-lg bg-slate-100 p-1 ${className}`} role="tablist">
    {items.map((i) => (
      <button key={i.id} type="button" role="tab" aria-selected={value === i.id} onClick={() => onChange(i.id)}
        className={`whitespace-nowrap rounded-md px-3 py-1.5 text-sm font-medium ${value === i.id ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'}`}>
        {i.label}
      </button>
    ))}
  </div>
);
