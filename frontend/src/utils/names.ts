/** Words shown for the codes the server uses. */
export const ticketState = (s?: string) =>
  ({ open: 'New', assigned: 'Technician sent', in_progress: 'Working on it', pending_customer: 'Waiting for customer', resolved: 'Fixed', closed: 'Closed' } as Record<string, string>)[s || ''] || s || '';
export const ticketTone = (s?: string): 'success' | 'warning' | 'danger' | 'info' =>
  s === 'resolved' || s === 'closed' ? 'success' : s === 'open' ? 'danger' : s === 'pending_customer' ? 'warning' : 'info';
export const TICKET_KINDS: Array<[string, string]> = [
  ['NO_INTERNET', 'No internet'], ['SLOW_SPEED', 'Slow speed'], ['WIFI_ISSUE', 'Wi-Fi problem'], ['BILLING', 'Bill or payment'], ['RELOCATION', 'Moving house'], ['GENERAL', 'Something else'],
];
export const ticketKind = (k?: string) => TICKET_KINDS.find(([id]) => id === k)?.[1] || 'Something else';
export const urgency = (p?: string) => ({ low: 'Low', medium: 'Normal', high: 'High', urgent: 'Urgent', critical: 'Urgent' } as Record<string, string>)[p || ''] || p || '';
export const jobState = (s?: string) =>
  ({ assigned: 'Not started', in_progress: 'Working', escalated: 'Needs help', completed: 'Done', cancelled: 'Cancelled' } as Record<string, string>)[s || ''] || s || '';
export const jobTone = (s?: string): 'success' | 'warning' | 'danger' | 'info' => (s === 'completed' ? 'success' : s === 'escalated' ? 'danger' : s === 'in_progress' ? 'info' : 'warning');

/** "3 hours left" or "2 days late" */
export function timeLeft(when?: string | Date | null): { text: string; late: boolean } | null {
  if (!when) return null;
  const ms = new Date(when).getTime() - Date.now();
  if (!Number.isFinite(ms)) return null;
  const min = Math.round(Math.abs(ms) / 60000);
  const n = min < 90 ? [min, 'minute'] : min < 2880 ? [Math.round(min / 60), 'hour'] : [Math.round(min / 1440), 'day'];
  return { text: `${n[0]} ${n[1]}${n[0] === 1 ? '' : 's'} ${ms < 0 ? 'late' : 'left'}`, late: ms < 0 };
}
export const dateTime = (d?: string | Date | null) => (d ? new Date(d).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' }) : '');
