import { Types } from 'mongoose';
import { Customer } from '../models/Customer.js';
import { Device } from '../models/Device.js';
import { NetworkAlarm } from '../models/NetworkAlarm.js';
import { SnmpTarget } from '../models/SnmpTarget.js';
import { CwmpXmlParser } from './cwmpXmlParser.js';

/** What the OLT, the fibre map and the open alarms say about one customer's line. */
export interface LineFacts {
  /** What the OLT sees of this router now */
  seen?: 'online' | 'los' | 'dying_gasp' | 'offline';
  /** The OLT itself does not answer */
  oltDown?: string;
  /** The others on the same PON port, or else on the same box */
  group?: { name: string; off: number; total: number };
  alarm?: { cause: 'fibre' | 'power' | 'unknown'; affected: number; name: string };
}

const isOff = (status: string) => status !== 'online';

/** Reads everything once, then answers for any number of customers. */
export async function lineView(tenantId: Types.ObjectId, now = Date.now()): Promise<(customer: any, device: any) => LineFacts> {
  const [targets, alarms, tagged] = await Promise.all([
    SnmpTarget.find({ tenantId, enabled: true })
      .select('name status pollIntervalSeconds lastSuccessfulPollAt onuOpticalSnapshot.serialNumber onuOpticalSnapshot.status onuOpticalSnapshot.ponPort').lean(),
    NetworkAlarm.find({ tenantId, status: 'open' }).select('kind name cause affected deviceIds').lean(),
    Customer.find({ tenantId, status: { $in: ['active', 'suspended'] }, 'fiberDropInfo.fatBoxId': { $exists: true, $ne: null } }).select('assignedDeviceId fiberDropInfo.fatBoxId').lean(),
  ]);
  const onus = new Map<string, { status: any; port: string; olt: any; fresh: boolean }>();
  const ports = new Map<string, { name: string; off: number; total: number }>();
  for (const olt of targets as any[]) {
    const limit = Math.max(5 * 60_000, 3 * (olt.pollIntervalSeconds || 60) * 1000);
    const fresh = Boolean(olt.lastSuccessfulPollAt) && now - new Date(olt.lastSuccessfulPollAt).getTime() <= limit;
    for (const onu of olt.onuOpticalSnapshot || []) {
      const port = `${olt._id}#${onu.ponPort || ''}`;
      if (fresh && onu.ponPort) {
        const p = ports.get(port) || { name: `${olt.name}, PON ${onu.ponPort}`, off: 0, total: 0 };
        p.total++;
        if (isOff(onu.status)) p.off++;
        ports.set(port, p);
      }
      if (onu.serialNumber) for (const alias of CwmpXmlParser.getSerialNumberAliases(onu.serialNumber)) onus.set(alias.toUpperCase(), { status: onu.status, port, olt, fresh });
    }
  }
  const boxOf = new Map((tagged as any[]).filter((c) => c.assignedDeviceId).map((c) => [String(c.assignedDeviceId), String(c.fiberDropInfo.fatBoxId)]));
  const boxes = new Map<string, { off: number; total: number }>();
  if (boxOf.size) {
    for (const d of (await Device.find({ tenantId, _id: { $in: [...boxOf.keys()] } }).select('status').lean()) as any[]) {
      const box = boxOf.get(String(d._id))!;
      const b = boxes.get(box) || { off: 0, total: 0 };
      b.total++;
      if (d.status === 'offline') b.off++;
      boxes.set(box, b);
    }
  }

  return (_customer, device) => {
    if (!device) return {};
    const facts: LineFacts = {};
    const onu = CwmpXmlParser.getSerialNumberAliases(String(device.serialNumber || '')).map((a) => onus.get(a.toUpperCase())).find(Boolean);
    const alarm = (alarms as any[]).filter((a) => (a.deviceIds || []).includes(String(device._id)));
    const oltAlarm = alarm.find((a) => a.kind === 'OLT_DOWN');
    if (onu && !onu.fresh && onu.olt.status === 'offline') facts.oltDown = onu.olt.name;
    else if (oltAlarm) facts.oltDown = oltAlarm.name;
    if (onu?.fresh) facts.seen = onu.status;
    const box = boxOf.get(String(device._id));
    const port = onu?.fresh ? ports.get(onu.port) : undefined;
    if (port && port.total > 1) facts.group = port;
    else if (box && boxes.get(box)!.total > 1) facts.group = { name: '', ...boxes.get(box)! };
    const area = alarm.find((a) => a.kind !== 'OLT_DOWN');
    if (area) facts.alarm = { cause: area.cause, affected: area.affected, name: area.name };
    return facts;
  };
}
