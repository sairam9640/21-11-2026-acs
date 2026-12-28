const te = localStorage.getItem('acs_lang') === 'te';
const w = (english: string, telugu: string) => (te ? telugu : english);

/** Words shown for the codes the server uses. */
export const ticketState = (s?: string) =>
  ({ open: w('New', 'కొత్తది'), assigned: w('Technician sent', 'టెక్నీషియన్‌ను పంపాం'), in_progress: w('Working on it', 'పని జరుగుతోంది'), pending_customer: w('Waiting for customer', 'కస్టమర్ కోసం చూస్తున్నాం'), resolved: w('Fixed', 'బాగైంది'), closed: w('Closed', 'ముగిసింది') } as Record<string, string>)[s || ''] || s || '';
export const ticketTone = (s?: string): 'success' | 'warning' | 'danger' | 'info' =>
  s === 'resolved' || s === 'closed' ? 'success' : s === 'open' ? 'danger' : s === 'pending_customer' ? 'warning' : 'info';
export const TICKET_KINDS: Array<[string, string]> = [
  ['NO_INTERNET', w('No internet', 'ఇంటర్నెట్ లేదు')], ['SLOW_SPEED', w('Slow speed', 'స్పీడ్ తక్కువ')], ['WIFI_ISSUE', w('Wi-Fi problem', 'Wi-Fi సమస్య')], ['BILLING', w('Bill or payment', 'బిల్లు లేదా పేమెంట్')], ['RELOCATION', w('Moving house', 'ఇల్లు మారడం')], ['GENERAL', w('Something else', 'వేరే సమస్య')],
];
export const ticketKind = (k?: string) => TICKET_KINDS.find(([id]) => id === k)?.[1] || w('Something else', 'వేరే సమస్య');
export const urgency = (p?: string) => ({ low: w('Low', 'తొందర లేదు'), medium: w('Normal', 'మామూలు'), high: w('High', 'తొందర'), urgent: w('Urgent', 'చాలా తొందర'), critical: w('Urgent', 'చాలా తొందర') } as Record<string, string>)[p || ''] || p || '';
export const jobState = (s?: string) =>
  ({ assigned: w('Not started', 'మొదలవలేదు'), in_progress: w('Working', 'జరుగుతోంది'), escalated: w('Needs help', 'సహాయం కావాలి'), completed: w('Done', 'అయిపోయింది'), cancelled: w('Cancelled', 'రద్దు అయింది') } as Record<string, string>)[s || ''] || s || '';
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
