import { randomUUID } from 'crypto';
import { Types } from 'mongoose';
import { Device } from '../models/Device.js';
import { DeviceCommand } from '../models/DeviceCommand.js';
import { recordAuditLog } from '../middleware/audit.js';
import { ClientBlock } from './clientBlock.js';
import { triggerGenieAcsConnectionRequest } from './connectionRequestService.js';
import { DeviceManagementService } from './deviceManagementService.js';

/** Times at which one Wi-Fi name, or one device, has no internet. Times are Indian time. */
interface Quiet {
  id: string;
  name: string;
  kind: 'wifi' | 'device';
  instance?: number;
  mac?: string;
  from: string;
  to: string;
  days: number[]; // 0 = Sunday; the day on which the time begins
  on: boolean;
  /** Deleted by the person, but still to be opened again on the router */
  removed?: boolean;
  closed?: boolean;
  asked?: boolean;
  commandId?: string | null;
  retryAt?: Date | null;
  problem?: string | null;
}
interface Timers {
  restart?: { on: boolean; time: string; lastDay?: string };
  quiet?: Quiet[];
}
type User = { id: string; role: string; email: string };

const SYSTEM: User = { id: '', role: 'system', email: 'timer@system.local' };
const RETRY_MS = 10 * 60_000;
const DAY = 24 * 60;
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
const minutes = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3));
const india = (now: Date) => {
  const d = new Date(now.getTime() + 5.5 * 3600_000);
  return { minute: d.getUTCHours() * 60 + d.getUTCMinutes(), weekday: d.getUTCDay(), day: d.toISOString().slice(0, 10) };
};

export const isQuietNow = (q: Pick<Quiet, 'from' | 'to' | 'days'>, now: Date): boolean => {
  const { minute, weekday } = india(now);
  const from = minutes(q.from);
  const to = minutes(q.to);
  if (from < to) return q.days.includes(weekday) && minute >= from && minute < to;
  return (q.days.includes(weekday) && minute >= from) || (q.days.includes((weekday + 6) % 7) && minute < to);
};

const wifiNames = (raw: Record<string, any>) =>
  Object.keys(raw || {}).flatMap((key) => {
    const m = key.match(/^(InternetGatewayDevice\.LANDevice\.1\.WLANConfiguration|Device\.WiFi\.SSID)\.(\d+)\.SSID$/);
    const enable = m && `${m[1]}.${m[2]}.Enable`;
    return m && enable! in raw && String(raw[key] || '').trim() ? [{ instance: Number(m[2]), ssid: String(raw[key]).trim(), enable: enable! }] : [];
  });

export class TimerError extends Error {}

export class RouterTimers {
  private static running = false;

  static view(device: any) {
    const t: Timers = device.timers || {};
    const names = wifiNames(device.rawParameters);
    const canBlock = ClientBlock.possible(device);
    return {
      restart: { on: Boolean(t.restart?.on), time: t.restart?.time || '03:00' },
      quiet: (t.quiet || []).filter((q) => !q.removed).map(({ id, name, kind, instance, mac, from, to, days, on, closed, problem }) => ({ id, name, kind, instance, mac, from, to, days, on, closed: Boolean(closed), problem: problem || null })),
      wifi: names.map(({ instance, ssid }) => ({ instance, ssid })),
      canBlock,
      devices: canBlock
        ? (device.connectedClients || []).filter((c: any) => c.mac).slice(0, 60).map((c: any) => ({ mac: c.mac, name: c.hostname || c.name || c.mac }))
        : [],
    };
  }

  static async save(device: any, body: any, user: User, mayRestart: boolean) {
    const old: Timers = device.timers || {};
    const next: Timers = { restart: old.restart, quiet: old.quiet || [] };
    if (mayRestart && body?.restart) {
      if (!TIME.test(body.restart.time)) throw new TimerError('Choose a time.');
      next.restart = { on: Boolean(body.restart.on), time: body.restart.time, lastDay: old.restart?.time === body.restart.time ? old.restart?.lastDay : undefined };
    }
    if (Array.isArray(body?.quiet)) {
      if (body.quiet.length > 10) throw new TimerError('Up to 10 times can be set.');
      const names = wifiNames(device.rawParameters);
      const targets = new Set<string>();
      const wanted: Quiet[] = body.quiet.map((q: any): Quiet => {
        const before = next.quiet!.find((o) => o.id === q.id && !o.removed);
        const kind = q.kind === 'device' ? 'device' : 'wifi';
        const wifi = names.find((n) => n.instance === Number(q.instance));
        const mac = String(q.mac || '').toUpperCase();
        if (kind === 'wifi' && !wifi) throw new TimerError('Choose one of the Wi-Fi names of this router.');
        if (kind === 'device' && (!ClientBlock.possible(device) || !/^([0-9A-F]{2}:){5}[0-9A-F]{2}$/.test(mac))) throw new TimerError('This router cannot stop a single device. Choose a Wi-Fi name.');
        if (!TIME.test(q.from) || !TIME.test(q.to) || q.from === q.to) throw new TimerError('Choose a start time and a different end time.');
        const days = [...new Set((Array.isArray(q.days) ? q.days : []).map(Number))].filter((d) => Number.isInteger(d) && (d as number) >= 0 && (d as number) <= 6) as number[];
        if (!days.length) throw new TimerError('Choose at least one day.');
        const target = kind === 'wifi' ? `wifi:${wifi!.instance}` : `device:${mac}`;
        // Two times for one target would open and close it against each other
        if (targets.has(target)) throw new TimerError('There is already a time for this one. Change that instead.');
        targets.add(target);
        const same = before && before.kind === kind && (kind === 'wifi' ? before.instance === wifi!.instance : before.mac === mac);
        return {
          ...(same ? before : {}),
          id: same ? before!.id : randomUUID(),
          name: String(q.name || '').trim().slice(0, 40) || (kind === 'wifi' ? wifi!.ssid : mac),
          kind, instance: kind === 'wifi' ? wifi!.instance : undefined, mac: kind === 'device' ? mac : undefined,
          from: q.from, to: q.to, days: days.sort(), on: q.on !== false, retryAt: null, problem: null,
        };
      });
      // Something that is closed at this moment must be opened before it is forgotten
      const leaving = next.quiet!.filter((o) => (o.closed || o.commandId) && !wanted.some((w) => w.id === o.id)).map((o) => ({ ...o, on: false, removed: true }));
      next.quiet = [...wanted, ...leaving];
    }
    await Device.updateOne({ _id: device._id }, { $set: { timers: next } });
    device.timers = next;
    await recordAuditLog({
      tenantId: device.tenantId, actorId: user.id, actorEmail: user.email, actorRole: user.role, action: 'ROUTER_TIMERS_CHANGED', targetResource: 'Device',
      targetId: String(device._id), targetIdentifier: device.serialNumber, afterState: this.view(device), correlationId: `timers_${Date.now()}`,
    });
    void this.run().catch(() => {});
    return this.view(device);
  }

  /** Every minute. A router that was off at the time gets the change as soon as it is back. */
  static async run(now = new Date()): Promise<void> {
    if (this.running) return;
    this.running = true;
    try {
      const routers = Device.find({ $or: [{ 'timers.restart.on': true }, { 'timers.quiet.0': { $exists: true } }] }).cursor();
      for await (const device of routers as any) {
        await this.one(device, now).catch((error: any) => console.error(`[Timers] ${device.serialNumber}:`, error.message));
      }
    } finally {
      this.running = false;
    }
  }

  private static async one(device: any, now: Date) {
    const t: Timers = JSON.parse(JSON.stringify(device.timers));
    const before = JSON.stringify(t);
    const clock = india(now);
    const online = device.status === 'online';

    if (t.restart?.on && online && t.restart.lastDay !== clock.day) {
      const late = (clock.minute - minutes(t.restart.time) + DAY) % DAY;
      const busy = late < 60 && (await DeviceCommand.exists({ deviceId: device._id, action: { $in: ['FIRMWARE_UPGRADE', 'Download', 'ScheduleDownload', 'REBOOT_DEVICE'] }, status: { $in: ['pending', 'queued', 'sending', 'sent', 'applied_pending_verification'] } }));
      if (late < 60 && !busy) {
        t.restart.lastDay = clock.day;
        // Written first, so that a fault can never restart a router again and again
        await Device.updateOne({ _id: device._id }, { $set: { 'timers.restart.lastDay': clock.day } });
        await DeviceManagementService.queueAndExecuteCommand({ tenantId: device.tenantId, deviceId: device._id, action: 'REBOOT_DEVICE', parameters: { reason: 'Night restart' }, user: SYSTEM, correlationId: `timer_${Date.now()}` });
      }
    }

    for (const q of t.quiet || []) {
      if (q.commandId) {
        const cmd: any = await DeviceCommand.findById(q.commandId).select('status errorMessage').lean();
        if (cmd && !['success', 'verified', 'failed', 'rejected', 'verification_failed', 'timed_out', 'expired', 'canceled'].includes(cmd.status)) continue;
        if (cmd && ['success', 'verified'].includes(cmd.status)) Object.assign(q, { closed: q.asked, problem: null, retryAt: null });
        else Object.assign(q, { problem: cmd?.errorMessage || 'The router did not take the change.', retryAt: new Date(now.getTime() + RETRY_MS) });
        q.commandId = null;
      }
      const want = q.on && !q.removed && isQuietNow(q, now);
      if (want === Boolean(q.closed) || !online || (q.retryAt && new Date(q.retryAt) > now)) continue;
      try {
        q.commandId = q.kind === 'device' ? (await ClientBlock.set(device, q.mac!, want, SYSTEM)).commandId : await this.wifi(device, q.instance!, !want);
        q.asked = want;
      } catch (error: any) {
        Object.assign(q, { problem: error.message, retryAt: new Date(now.getTime() + RETRY_MS) });
      }
    }
    if (t.quiet) t.quiet = t.quiet.filter((q) => !q.removed || q.closed || q.commandId);
    // The person may have saved other times meanwhile; those win and the next minute settles the rest
    if (JSON.stringify(t) !== before) await Device.updateOne({ _id: device._id, 'timers.quiet': device.timers.quiet }, { $set: { 'timers.quiet': t.quiet } });
  }

  private static async wifi(device: any, instance: number, on: boolean): Promise<string> {
    const target = wifiNames(device.rawParameters).find((n) => n.instance === instance);
    if (!target) throw new Error('This Wi-Fi name is no longer on the router.');
    const cmd = await DeviceCommand.create({
      tenantId: device.tenantId, deviceId: device._id, customerId: device.customerId, action: 'SET_WIFI_CONFIG',
      parameters: { tr069ParamValues: [[target.enable, on, 'xsd:boolean']] }, status: 'pending',
      requestedBy: { userId: new Types.ObjectId(), role: SYSTEM.role, email: SYSTEM.email }, queuedAt: new Date(), correlationId: `timer_${Date.now()}`,
    } as any);
    triggerGenieAcsConnectionRequest(device.serialNumber).catch(() => {});
    return String(cmd._id);
  }
}
