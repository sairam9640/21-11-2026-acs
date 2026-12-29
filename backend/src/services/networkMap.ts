import { Types } from 'mongoose';
import { Device } from '../models/Device.js';
import { OLT, PONPort } from '../models/FiberTopology.js';
import { SnmpTarget } from '../models/SnmpTarget.js';

export interface MapPort { id: string; olt: string; name: string; total: number; online: number; powerOff: number; noLight: number }
const clean = (v?: string | null) => String(v || '').replace(/[^a-z0-9]/gi, '').toUpperCase();
const ALIVE_MS = 15 * 60_000;

/**
 * The network of one operator for the dashboard picture: OLTs, their PON ports, and how many routers are online on each.
 * What an OLT reports comes first; then the ports that staff wrote down; routers known only to the ACS are a number of their own.
 */
export async function networkMap(tenantId: Types.ObjectId) {
  const [targets, written, ports, routers] = await Promise.all([
    SnmpTarget.find({ tenantId, deviceRole: 'OLT' }).select('name ipAddress status oltId onuOpticalSnapshot.ponPort onuOpticalSnapshot.status onuOpticalSnapshot.serialNumber onuOpticalSnapshot.macAddress').lean(),
    OLT.find({ tenantId }).select('name ipAddress status').lean(),
    PONPort.find({ tenantId }).select('oltId portIdentifier').lean(),
    Device.find({ tenantId }).select('status serialNumber macAddress ponPortId lastInform offlineReason').lean(),
  ]);
  const olts: Array<{ id: string; name: string; down: boolean; reported: boolean }> = [];
  const byPort = new Map<string, MapPort>();
  const at = (olt: string, name: string) => {
    const id = `${olt}:${name}`;
    if (!byPort.has(id)) byPort.set(id, { id, olt, name, total: 0, online: 0, powerOff: 0, noLight: 0 });
    return byPort.get(id)!;
  };
  const count = (port: MapPort, status: string) => {
    port.total += 1;
    if (status === 'online') port.online += 1;
    if (status === 'dying_gasp') port.powerOff += 1;
    if (status === 'los') port.noLight += 1;
  };

  const known = new Map<string, any>();
  for (const r of routers) for (const key of [clean(r.serialNumber), clean(r.macAddress)]) if (key) known.set(key, r);
  const placed = new Set<string>();
  for (const t of targets) {
    const id = String(t._id);
    olts.push({ id, name: t.name, down: t.status === 'offline', reported: true });
    for (const o of t.onuOpticalSnapshot || []) {
      const router = known.get(clean(o.serialNumber)) || known.get(clean(o.macAddress));
      // The OLT's last answer can be older than the router's own report
      const alive = router?.status === 'online' && router.lastInform && Date.now() - new Date(router.lastInform).getTime() <= ALIVE_MS;
      if (router) placed.add(String(router._id));
      count(at(id, o.ponPort || '-'), o.status === 'offline' && alive ? 'online' : o.status);
    }
  }

  const reported = new Set(targets.flatMap((t) => [t.ipAddress, String(t.oltId || '')]));
  const own = written.filter((o) => !reported.has(o.ipAddress) && !reported.has(String(o._id)));
  own.forEach((o) => olts.push({ id: String(o._id), name: o.name, down: o.status === 'offline', reported: false }));
  const portOf = new Map(ports.map((p) => [String(p._id), p]));
  const unlinked = { total: 0, online: 0 };
  for (const r of routers) {
    if (placed.has(String(r._id))) continue;
    const port = portOf.get(String(r.ponPortId || ''));
    if (port && own.some((o) => String(o._id) === String(port.oltId))) {
      count(at(String(port.oltId), port.portIdentifier), r.status === 'online' ? 'online' : r.offlineReason === 'DYING_GASP' ? 'dying_gasp' : r.offlineReason === 'OPTICAL_LOS' ? 'los' : 'offline');
      continue;
    }
    unlinked.total += 1;
    if (r.status === 'online') unlinked.online += 1;
  }
  const order = new Map(olts.map((o, i) => [o.id, i]));
  return {
    olts,
    ports: [...byPort.values()].sort((a, b) => order.get(a.olt)! - order.get(b.olt)! || a.name.localeCompare(b.name, 'en', { numeric: true })),
    unlinked,
  };
}
