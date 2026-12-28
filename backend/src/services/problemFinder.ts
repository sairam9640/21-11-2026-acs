import type { LineFacts } from './lineView.js';
/**
 * Answers "why is this customer's internet not working?" from what is really known: each check says what was seen,
 * and the first bad one, in the order power -> fibre -> login -> address -> Wi-Fi -> bill, is the likely cause.
 */
export type CheckState = 'ok' | 'warn' | 'bad' | 'unknown';
export type CheckId = 'account' | 'link' | 'router' | 'signal' | 'login' | 'vlan' | 'address' | 'wifi' | 'change' | 'others';

export interface Check {
  id: CheckId;
  state: CheckState;
  /** Which sentence to show; the website has it in English and Telugu */
  code: string;
  values?: Record<string, string | number>;
}

export interface ProblemInput {
  customer?: any;
  device?: any;
  liveness?: { isOnline: boolean; offlineReason?: string | null; lastInformAgoSeconds?: number | null };
  wan?: any;
  vlan?: { router: number | null; record: number | null; result: string };
  /** What the OLT, the alarms and the neighbours say */
  line?: LineFacts;
  /** The router's own values */
  raw?: Record<string, any>;
  lastChange?: { status: string; errorMessage?: string; action?: string } | null;
  now?: Date;
}

const LOGIN_ERROR = /AUTHENTICATION|AUTH_FAIL/i;
const NO_ANSWER = /ISP_TIME_OUT|SERVER_NOT|NO_ANSWER|PPP_NEGOTIATION|TIMED?_?OUT/i;

export function findProblems(input: ProblemInput): { checks: Check[]; cause: Check | null } {
  const { customer, device, liveness, wan, vlan, lastChange } = input;
  const raw = input.raw || {};
  const now = input.now || new Date();
  const checks: Check[] = [];
  const add = (id: CheckId, state: CheckState, code: string, values?: Check['values']) => checks.push({ id, state, code, ...(values ? { values } : {}) });

  if (customer) {
    const due = customer.servicePlan?.endDate || customer.servicePlan?.renewalDate;
    const daysLate = due ? Math.floor((now.getTime() - new Date(due).getTime()) / 86_400_000) : null;
    if (customer.status === 'suspended') add('account', 'bad', 'suspended');
    else if (customer.status === 'churned') add('account', 'bad', 'left');
    else if (customer.servicePlan?.billingStatus === 'overdue' || (daysLate !== null && daysLate > 0)) add('account', 'warn', 'plan_over', { days: Math.max(daysLate ?? 0, 0) });
    else add('account', 'ok', 'active');
  }
  if (!device) {
    add('link', 'bad', 'no_router');
    return { checks, cause: checks.find((c) => c.state === 'bad') || null };
  }
  if (customer && device.customerId && String(device.customerId?._id || device.customerId) !== String(customer._id)) add('link', 'bad', 'other_customer');

  const online = liveness ? liveness.isOnline : device.status === 'online';
  const ago = liveness?.lastInformAgoSeconds;
  const rx = Number.isFinite(Number(device.currentRxPowerDbm)) && device.currentRxPowerDbm !== null && device.currentRxPowerDbm !== undefined ? Number(device.currentRxPowerDbm) : null;
  if (online) add('router', 'ok', 'online', ago != null ? { minutes: Math.round(ago / 60) } : undefined);
  else {
    // The OLT knows within a minute; the reason saved with the router may be from an earlier time
    const seen = input.line?.seen;
    const reason = seen === 'dying_gasp' ? 'DYING_GASP' : seen === 'los' ? 'OPTICAL_LOS' : seen === 'online' ? null : liveness?.offlineReason || device.offlineReason;
    if (input.line?.oltDown) add('router', 'bad', 'olt_down', { olt: input.line.oltDown });
    else if (seen === 'online' && device.lastInform) add('router', 'bad', 'silent_light_ok', ago != null ? { minutes: Math.round(ago / 60) } : undefined);
    else if (reason === 'DYING_GASP') add('router', 'bad', 'no_power');
    else if (reason === 'OPTICAL_LOS') add('router', 'bad', 'no_light');
    else if (reason === 'NEVER_REPORTED' || !device.lastInform) add('router', 'bad', 'never_seen');
    else add('router', 'bad', 'silent', ago != null ? { minutes: Math.round(ago / 60) } : undefined);
  }

  if (!online && !input.line?.oltDown) {
    const { group, alarm } = input.line || {};
    if (alarm) add('others', 'bad', alarm.cause === 'power' ? 'area_power' : alarm.cause === 'fibre' ? 'area_fibre' : 'area_down', { count: alarm.affected, place: alarm.name });
    else if (group && group.off >= 3 && group.off * 2 > group.total) add('others', 'bad', 'many', { off: group.off, total: group.total, place: group.name });
    else if (group && group.off <= 1) add('others', 'ok', 'only_one', { working: group.total - 1, place: group.name });
    else if (group) add('others', 'warn', 'some', { off: group.off, total: group.total, place: group.name });
  }

  if (rx === null) add('signal', 'unknown', 'no_reading');
  else {
    // An offline router's last reading says how the fibre was, not how it is
    const values = { rx: Number(rx.toFixed(1)) };
    if (!online) add('signal', rx < -27 ? 'warn' : 'unknown', 'old_reading', values);
    else if (rx < -27) add('signal', 'bad', 'weak', values);
    else if (rx < -25) add('signal', 'warn', 'low', values);
    else if (rx > -8) add('signal', 'warn', 'too_strong', values);
    else add('signal', 'ok', 'good', values);
  }

  if (vlan) {
    if (vlan.result === 'different') add('vlan', 'bad', 'different', { router: vlan.router || 0, record: vlan.record || 0 });
    else if (vlan.result === 'match') add('vlan', 'ok', 'match', { router: vlan.router || 0 });
    else if (vlan.result === 'no_record') add('vlan', 'ok', 'router_only', { router: vlan.router || 0 });
    else add('vlan', 'unknown', 'not_reported');
  }

  const base = String(wan?.cpeObjectPath || '').replace(/\.$/, '');
  const state = String((base && raw[`${base}.ConnectionStatus`]) || '');
  const error = String((base && raw[`${base}.LastConnectionError`]) || '');
  const recordUser = String(customer?.wanConfig?.pppoeUsername || '').trim();
  const routerUser = String((base && raw[`${base}.Username`]) || '').trim();
  const isPppoe = wan ? /ppp/i.test(`${wan.connectionType || ''} ${base}`) : /ppp/i.test(customer?.wanConfig?.connectionType || '');
  if (!wan) add('login', online ? 'bad' : 'unknown', 'no_connection');
  else if (isPppoe) {
    if (recordUser && routerUser && recordUser.toLowerCase() !== routerUser.toLowerCase()) add('login', 'bad', 'other_user', { router: routerUser, record: recordUser });
    else if (!online) add('login', 'unknown', 'offline');
    else if (/^connected$/i.test(state)) add('login', 'ok', 'connected', routerUser ? { router: routerUser } : undefined);
    else if (LOGIN_ERROR.test(error)) add('login', 'bad', 'wrong_password');
    else if (NO_ANSWER.test(error)) add('login', 'bad', 'server_silent');
    else if (/disabled/i.test(error) || String(raw[`${base}.Enable`]) === '0') add('login', 'bad', 'turned_off');
    else if (state) add('login', 'bad', 'not_connected', error && !/^error_none$/i.test(error) ? { error } : undefined);
    else add('login', 'unknown', 'not_reported');
  }

  const ip = String((base && raw[`${base}.ExternalIPAddress`]) || '').trim();
  if (online && wan) {
    if (ip && ip !== '0.0.0.0') add('address', 'ok', 'has_ip', { ip });
    else if (base && raw[`${base}.ExternalIPAddress`] !== undefined) add('address', 'bad', 'no_ip');
    else add('address', 'unknown', 'not_reported');
  }

  const bands = [device.wifi24, device.wifi5g].filter((b) => b?.ssid);
  if (bands.length === 0) add('wifi', 'unknown', 'not_reported');
  else if (bands.every((b) => b.enabled === false)) add('wifi', 'bad', 'off');
  else if (bands.some((b) => /^(?:none|open|basic)$/i.test(String(b.securityMode || '')))) add('wifi', 'warn', 'open', { name: bands[0].ssid });
  else add('wifi', 'ok', 'on', { name: bands[0].ssid });

  if (lastChange && ['failed', 'verification_failed', 'expired', 'timed_out', 'rejected'].includes(lastChange.status)) add('change', 'warn', 'last_failed');
  else if (lastChange && ['pending', 'queued', 'sending', 'sent', 'applied_pending_verification', 'verifying'].includes(lastChange.status)) add('change', 'warn', 'waiting');

  // The order in which a technician would look
  const order: CheckId[] = ['link', 'others', 'router', 'signal', 'account', 'login', 'vlan', 'address', 'wifi', 'change'];
  const bad = order.flatMap((id) => checks.filter((c) => c.id === id && c.state === 'bad'));
  // A wrong VLAN is why the login gets no answer
  const vlanFirst = bad.find((c) => c.id === 'login' && c.code === 'server_silent') && bad.find((c) => c.id === 'vlan');
  const suspended = bad.find((c) => c.id === 'account');
  return { checks, cause: suspended && online ? suspended : vlanFirst || bad[0] || checks.find((c) => c.state === 'warn') || null };
}
