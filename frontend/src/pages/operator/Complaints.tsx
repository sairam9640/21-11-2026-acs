import React, { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Phone, RefreshCw } from 'lucide-react';
import { Shell } from '../../components/layout/Shell';
import { StateWrapper } from '../../components/ui/StateWrapper';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { Drawer } from '../../components/ui/Modal';
import { toast } from '../../components/ui/Feedback';
import { Segments } from '../../components/device/InternetConnections';
import { api } from '../../services/api';
import { dateTime, ticketKind, ticketState, ticketTone, timeLeft, urgency } from '../../utils/names';

const DONE = ['resolved', 'closed'];
const field = 'w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-brand-600 focus:outline-none focus:ring-1 focus:ring-brand-600';

/** Every complaint customers made: answer it, send a technician, close it. */
export const Complaints: React.FC = () => {
  const navigate = useNavigate();
  const [tickets, setTickets] = useState<any[] | null>(null);
  const [technicians, setTechnicians] = useState<any[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [view, setView] = useState('open');
  const [search, setSearch] = useState('');
  const [openId, setOpenId] = useState<string | null>(null);
  const [message, setMessage] = useState('');
  const [staffOnly, setStaffOnly] = useState(false);
  const [techId, setTechId] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const [a, b] = await Promise.all([api.getTickets(), api.getTechnicians()]);
    if (a.success) { setTickets(a.tickets || []); setError(null); } else setError(a.error || 'Could not load the complaints');
    if (b.success) setTechnicians((b.technicians || []).filter((t: any) => t.status === 'active'));
  }, []);
  useEffect(() => { load(); }, [load]);

  const open = tickets?.find((t) => t._id === openId) || null;
  const show = (id: string | null) => { setOpenId(id); setMessage(''); setStaffOnly(false); setTechId(''); };
  const send = async (request: Promise<any>, done: string) => {
    setBusy(true);
    const res = await request;
    setBusy(false);
    if (!res.success) return toast.error(res.error || 'That did not work');
    toast.success(done);
    setMessage(''); setTechId('');
    load();
  };
  const patch = (body: any, done: string) => send(api.patch(`/operator/tickets/${openId}`, body), done);

  const q = search.trim().toLowerCase();
  const all = tickets || [];
  const rows = all.filter((t) => (view === 'open' ? !DONE.includes(t.status) : view === 'done' ? DONE.includes(t.status) : true)
    && (!q || `${t.subject} ${t.ticketNumber} ${t.customerId?.fullName || ''} ${t.customerId?.phone || ''}`.toLowerCase().includes(q)));
  const openCount = all.filter((t) => !DONE.includes(t.status)).length;

  return (
    <Shell portalType="operator" title="Complaints" breadcrumbs={[{ label: 'Problems' }]}
      primaryAction={<Button size="sm" variant="secondary" icon={RefreshCw} onClick={load}>Refresh</Button>}>
      <StateWrapper isLoading={!tickets && !error} hasData={Boolean(tickets)} error={error} onRetry={load}>
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <Segments value={view} onChange={setView} items={[{ id: 'open', label: `Open (${openCount})` }, { id: 'done', label: `Finished (${all.length - openCount})` }, { id: 'all', label: 'All' }]} />
            <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Name, phone or number" aria-label="Search complaints" className={`${field} sm:w-72`} />
          </div>
          <ul className="divide-y divide-slate-200 rounded-xl border border-slate-200 bg-white">
            {rows.map((t) => {
              const left = DONE.includes(t.status) ? null : timeLeft(t.slaDueDate);
              return (
                <li key={t._id}>
                  <button type="button" onClick={() => show(t._id)} className="flex w-full flex-col gap-2 px-5 py-4 text-left hover:bg-slate-50 md:flex-row md:items-center">
                    <span className="min-w-0 flex-1">
                      <span className="block text-sm font-semibold text-slate-900">{t.subject}</span>
                      <span className="block text-xs text-slate-600">{[t.customerId?.fullName, t.customerId?.phone, ticketKind(t.category), dateTime(t.createdAt)].filter(Boolean).join(' · ')}</span>
                    </span>
                    <span className="flex flex-wrap items-center gap-3 text-xs">
                      {['high', 'urgent'].includes(t.priority) && !DONE.includes(t.status) && <span className="font-medium text-rose-700">{urgency(t.priority)}</span>}
                      {left && <span className={left.late ? 'text-rose-700' : 'text-slate-600'}>{left.text}</span>}
                      {t.assignedToUserId?.fullName && <span className="text-slate-600">{t.assignedToUserId.fullName}</span>}
                      <Badge variant={ticketTone(t.status)} dot>{ticketState(t.status)}</Badge>
                    </span>
                  </button>
                </li>
              );
            })}
            {rows.length === 0 && <li className="px-5 py-12 text-center text-sm text-slate-600">{q ? 'Nothing matches this search.' : view === 'open' ? 'No open complaints.' : 'Nothing here yet.'}</li>}
          </ul>
        </div>
      </StateWrapper>

      <Drawer isOpen={Boolean(open)} onClose={() => show(null)} title={open?.subject || ''} subtitle={open ? `${open.ticketNumber}, ${dateTime(open.createdAt)}` : ''}>
        {open && (
          <div className="space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <button type="button" disabled={!open.customerId?._id} onClick={() => navigate(`/operator/customers/${open.customerId._id}`)} className="text-sm font-semibold text-brand-700 hover:underline">{open.customerId?.fullName || 'Customer deleted'}</button>
                <p className="text-xs text-slate-600">{open.customerId?.accountNumber}</p>
              </div>
              {open.customerId?.phone && <a href={`tel:${open.customerId.phone}`} className="inline-flex items-center rounded-lg border border-slate-300 px-3 py-[7px] text-xs font-medium hover:bg-slate-50"><Phone className="mr-1.5 h-3.5 w-3.5" />{open.customerId.phone}</a>}
            </div>
            {open.description && <p className="whitespace-pre-wrap text-sm text-slate-800">{open.description}</p>}
            <div className="grid grid-cols-2 gap-3">
              <label className="text-xs text-slate-600">State
                <select className={`${field} mt-1`} value={open.status} disabled={busy} onChange={(e) => patch({ status: e.target.value }, 'Saved')}>
                  {['open', 'assigned', 'in_progress', 'pending_customer', 'resolved', 'closed'].map((s) => <option key={s} value={s}>{ticketState(s)}</option>)}
                </select>
              </label>
              <label className="text-xs text-slate-600">Urgency
                <select className={`${field} mt-1`} value={open.priority} disabled={busy} onChange={(e) => patch({ priority: e.target.value }, 'Saved')}>
                  {['low', 'medium', 'high', 'urgent'].map((s) => <option key={s} value={s}>{urgency(s)}</option>)}
                </select>
              </label>
            </div>

            {!DONE.includes(open.status) && (
              <div>
                <p className="mb-1.5 text-sm font-semibold">Send a technician</p>
                {technicians.length === 0 ? <p className="text-sm text-slate-600">No technicians yet. The platform admin can add them under Users.</p> : (
                  <div className="flex gap-2">
                    <select className={field} aria-label="Technician" value={techId} onChange={(e) => setTechId(e.target.value)}>
                      <option value="">Choose</option>
                      {technicians.map((t) => <option key={t._id} value={t._id}>{t.fullName}</option>)}
                    </select>
                    <Button size="sm" disabled={!techId || busy} onClick={() => send(api.post(`/operator/tickets/${openId}/job`, { technicianUserId: techId }), 'The technician has the job now')}>Send</Button>
                  </div>
                )}
              </div>
            )}

            <div>
              <p className="mb-2 text-sm font-semibold">Messages</p>
              <ul className="space-y-2">
                {(open.comments || []).map((c: any, i: number) => (
                  <li key={i} className={`rounded-lg px-3.5 py-2.5 text-sm ${c.isInternalOnly ? 'bg-amber-50' : 'bg-slate-100'}`}>
                    <p className="whitespace-pre-wrap text-slate-900">{c.message}</p>
                    <p className="mt-1 text-2xs text-slate-600">{c.authorName}, {dateTime(c.createdAt)}{c.isInternalOnly ? ', staff only' : ''}</p>
                  </li>
                ))}
                {(open.comments || []).length === 0 && <li className="text-sm text-slate-600">No messages yet.</li>}
              </ul>
              <textarea className={`${field} mt-3`} rows={3} maxLength={2000} value={message} onChange={(e) => setMessage(e.target.value)} placeholder="Write a message" aria-label="Message" />
              <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
                <label className="flex items-center gap-2 text-sm text-slate-700"><input type="checkbox" checked={staffOnly} onChange={(e) => setStaffOnly(e.target.checked)} />Only staff can see it</label>
                <div className="flex gap-2">
                  <Button size="sm" variant="secondary" disabled={!message.trim() || busy} onClick={() => patch({ message, staffOnly }, staffOnly ? 'Note saved' : 'The customer can see it now')}>Send</Button>
                  {!DONE.includes(open.status) && <Button size="sm" disabled={busy} onClick={() => patch({ status: 'resolved', message, staffOnly }, 'Complaint finished')}>Mark as fixed</Button>}
                </div>
              </div>
            </div>
          </div>
        )}
      </Drawer>
    </Shell>
  );
};
