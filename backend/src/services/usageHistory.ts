import { Types } from 'mongoose';
import { UsageDay } from '../models/UsageDay.js';

const WRAP = 2 ** 32;
const DAY_MS = 86_400_000;
const dayOf = (at: Date) => new Date(at.getTime() + 5.5 * 3_600_000).toISOString().slice(0, 10);
const num = (v: unknown): number | null => {
  const n = Number(v);
  return v === undefined || v === null || v === '' || !Number.isFinite(n) || n < 0 ? null : n;
};

interface Count { down: number; up: number; uptime?: number | null }
interface Counters { line?: Count & { path: string }; clients: Record<string, Count> }

/** The byte counters a router reports about its internet connection and, on some routers, about each device. */
export function readCounters(raw: Record<string, any>): Counters {
  let line: Counters['line'];
  const clients: Counters['clients'] = {};
  for (const key of Object.keys(raw || {})) {
    let m = key.match(/^(.*\.WAN(?:PPP|IP)Connection\.\d+\.|Device\.PPP\.Interface\.\d+\.)Stats\.(?:Ethernet)?BytesReceived$/);
    if (m) {
      const label = `${raw[`${m[1]}Name`] || ''} ${raw[`${m[1]}X_CT-COM_ServiceList`] || ''}`;
      if (/tr-?069|voip|voice|iptv/i.test(label) && !/internet/i.test(label)) continue;
      const down = num(raw[key]);
      const up = num(raw[key.replace('BytesReceived', 'BytesSent')]);
      if (down !== null && up !== null && (!line || down + up > line.down + line.up)) line = { path: m[1], down, up, uptime: num(raw[`${m[1]}Uptime`] ?? raw[`${m[1]}LastChange`]) };
      continue;
    }
    // Seen from the access point: what it sent is what the device downloaded
    m = key.match(/^(.*\.AssociatedDevice\.\d+\.)(?:Stats\.)?(?:X_[\w-]+_)?(?:Total)?BytesSent$/);
    if (m) {
      const mac = String(raw[`${m[1]}MACAddress`] || raw[`${m[1]}AssociatedDeviceMACAddress`] || '').replace(/[^0-9a-f]/gi, '').toUpperCase();
      const down = num(raw[key]);
      const up = num(raw[key.replace('BytesSent', 'BytesReceived')]);
      if (mac.length === 12 && down !== null && up !== null) clients[mac] = { down, up };
    }
  }
  return { line, clients };
}

/** What was used between two readings. A counter that went back either started again or, on a line that stayed up, ran over at 4 GB. */
export const usedBetween = (before: Count | undefined, now: Count): { down: number; up: number } => {
  if (!before) return { down: 0, up: 0 };
  const sameLine = before.uptime != null && now.uptime != null && now.uptime > before.uptime;
  const part = (a: number, b: number) => (b >= a ? b - a : sameLine && a < WRAP ? b + WRAP - a : b);
  return { down: part(before.down, now.down), up: part(before.up, now.up) };
};

export class UsageHistory {
  static async add(tenantId: any, source: 'line' | 'router', refId: any, used: { down: number; up: number }, clients: Record<string, { name: string; down: number; up: number }> = {}, now = new Date()): Promise<void> {
    if (used.down + used.up <= 0 && !Object.keys(clients).length) return;
    const $inc: Record<string, number> = { down: used.down, up: used.up };
    const $set: Record<string, any> = { at: now, tenantId };
    for (const [mac, c] of Object.entries(clients)) {
      $inc[`clients.${mac}.down`] = c.down;
      $inc[`clients.${mac}.up`] = c.up;
      $set[`clients.${mac}.name`] = c.name.slice(0, 60);
    }
    await UsageDay.updateOne({ refId, source, day: dayOf(now) }, { $inc, $set }, { upsert: true });
  }

  /** Called with each full reading of a router. The counters are kept on the router for the next comparison. */
  static async fromRouter(device: any, raw: Record<string, any>, now = new Date()): Promise<void> {
    const counters = readCounters(raw);
    if (!counters.line && !Object.keys(counters.clients).length) return;
    const before: Counters | undefined = device.usageCounters;
    device.usageCounters = counters;
    device.markModified?.('usageCounters');
    if (!before) return;
    const line = counters.line && before.line?.path === counters.line.path ? usedBetween(before.line, counters.line) : { down: 0, up: 0 };
    const names = new Map((device.connectedClients || []).map((c: any) => [String(c.mac || '').replace(/[^0-9a-f]/gi, '').toUpperCase(), String(c.hostname || c.name || '')]));
    const clients: Record<string, { name: string; down: number; up: number }> = {};
    for (const [mac, c] of Object.entries(counters.clients)) {
      const used = usedBetween(before.clients?.[mac], c);
      if (used.down + used.up > 0) clients[mac] = { ...used, name: (names.get(mac) as string) || mac.match(/../g)!.join(':') };
    }
    await this.add(device.tenantId, 'router', device._id, line, clients, now);
  }

  static async days(tenantId: any, customerId: any, deviceId: any, back = 30, now = new Date()) {
    const since = { $gt: dayOf(new Date(now.getTime() - back * DAY_MS)) };
    const read = (source: 'line' | 'router', refId: any) =>
      refId ? UsageDay.find({ tenantId: new Types.ObjectId(String(tenantId)), refId, source, day: since }).sort({ day: 1 }).lean() : Promise.resolve([]);
    const [line, router] = await Promise.all([read('line', customerId), read('router', deviceId)]);
    // The PPPoE server counts every byte; the router's own count can miss some
    const best = line.length ? line : router.filter((d) => d.down + d.up > 0);
    const clients = new Map<string, { mac: string; name: string; down: number; up: number }>();
    for (const d of router) {
      for (const [key, c] of Object.entries(d.clients || {})) {
        const sum = clients.get(key) || { mac: key.match(/../g)!.join(':'), name: c.name, down: 0, up: 0 };
        clients.set(key, { ...sum, name: c.name, down: sum.down + (c.down || 0), up: sum.up + (c.up || 0) });
      }
    }
    return {
      source: best.length ? (line.length ? 'line' : 'router') : null,
      days: best.map(({ day, down, up }) => ({ day, down, up })),
      clients: [...clients.values()].sort((a, b) => b.down + b.up - a.down - a.up).slice(0, 30),
    };
  }
}
