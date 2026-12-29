import { Types } from 'mongoose';
import { Customer } from '../models/Customer.js';
import { Device } from '../models/Device.js';
import { FiberNode, FiberSegment, OLT, PONPort } from '../models/FiberTopology.js';

export interface Place {
  lat: number;
  lng: number;
}

/** One step of the way from a box up to the OLT. `cable` is the cable that enters `node` from above. */
export interface PathStep {
  node: any;
  cable: any | null;
}

export interface PathUp {
  steps: PathStep[];
  pon: any | null;
  olt: any | null;
  /** Reaches an OLT without a gap */
  complete: boolean;
}

export interface SuspectedFault {
  nodeId: string;
  nodeCode: string;
  nodeName: string;
  place: Place | null;
  area: string;
  kind: 'fibre' | 'power' | 'unknown';
  offline: number;
  total: number;
  customerIds: string[];
  deviceIds: string[];
  /** Where to look: the cable that enters the box, and the box above it that still works */
  cableId: string | null;
  cableCode: string | null;
  fromName: string | null;
  text: string;
}

export const metersBetween = (a: Place, b: Place): number => {
  const rad = Math.PI / 180;
  const s1 = Math.sin(((b.lat - a.lat) * rad) / 2);
  const s2 = Math.sin(((b.lng - a.lng) * rad) / 2);
  const c = s1 * s1 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * s2 * s2;
  return 2 * 6371000 * Math.atan2(Math.sqrt(c), Math.sqrt(1 - c));
};

export const lineLength = (points: Place[]): number =>
  points.slice(1).reduce((sum, point, i) => sum + metersBetween(points[i], point), 0);

export const placeOf = (item: any): Place | null => {
  const at = item?.location?.lat && item?.location?.lng ? item.location : item?.coordinates?.lat && item?.coordinates?.lng ? item.coordinates : null;
  return at ? { lat: Number(at.lat), lng: Number(at.lng) } : null;
};

/** Colours of the cores in a cable, in order (TIA-598). They repeat in every tube of twelve. */
export const CORE_COLOURS = ['Blue', 'Orange', 'Green', 'Brown', 'Slate', 'White', 'Red', 'Black', 'Yellow', 'Violet', 'Rose', 'Aqua'];
export const coreColour = (core: number): string => {
  const colour = CORE_COLOURS[(core - 1) % 12];
  return core > 12 ? `${colour}, tube ${Math.floor((core - 1) / 12) + 1} (${CORE_COLOURS[Math.floor((core - 1) / 12) % 12]})` : colour;
};

const id = (value: any): string => (value ? String(value._id ?? value) : '');

/** Older records keep the box of a customer under another name. */
export const boxOfCustomer = (customer: any): string => id(customer?.fiberDropInfo?.fatBoxId || customer?.fiberDropInfo?.fatBoxNodeId);

/**
 * The fibre plant of one ISP as a tree: OLT > PON port > boxes and splitters > customer.
 * Every node has one way up, so tracing, "who is affected" and fault finding all read the same links.
 */
export class FiberNetwork {
  readonly nodes = new Map<string, any>();
  readonly pons = new Map<string, any>();
  readonly olts = new Map<string, any>();
  readonly children = new Map<string, string[]>();

  private constructor(readonly tenantId: Types.ObjectId, nodes: any[], readonly cables: any[], pons: any[], olts: any[]) {
    nodes.forEach((n) => this.nodes.set(id(n), n));
    pons.forEach((p) => this.pons.set(id(p), p));
    olts.forEach((o) => this.olts.set(id(o), o));
    for (const node of nodes) {
      const up = id(node.upstreamNodeId);
      if (up && this.nodes.has(up)) this.children.set(up, [...(this.children.get(up) || []), id(node)]);
    }
  }

  static async load(tenantId: string | Types.ObjectId): Promise<FiberNetwork> {
    const tId = new Types.ObjectId(String(tenantId));
    const [nodes, cables, pons, olts] = await Promise.all([
      FiberNode.find({ tenantId: tId }).lean(),
      FiberSegment.find({ tenantId: tId }).lean(),
      PONPort.find({ tenantId: tId }).lean(),
      OLT.find({ tenantId: tId }).lean(),
    ]);
    return new FiberNetwork(tId, nodes, cables, pons, olts);
  }

  /** The cable between a box and the box or OLT above it. */
  cableInto(node: any, above: string): any | null {
    const own = id(node);
    const ends = (c: any) => [id(c.fromNodeId) || id(c.fromOltId), id(c.toNodeId)];
    return (
      this.cables.find((c) => ends(c)[0] === above && ends(c)[1] === own) ||
      this.cables.find((c) => ends(c)[1] === above && ends(c)[0] === own) ||
      null
    );
  }

  pathUp(nodeId: string): PathUp {
    const steps: PathStep[] = [];
    const seen = new Set<string>();
    let node = this.nodes.get(nodeId);
    let pon: any = null;
    let olt: any = null;
    while (node && !seen.has(id(node))) {
      seen.add(id(node));
      pon ||= this.pons.get(id(node.ponPortId)) || null;
      olt ||= this.olts.get(id(node.oltId)) || null;
      const above = this.nodes.get(id(node.upstreamNodeId));
      const root = above ? id(above) : id(node.oltId) || id(this.pons.get(id(node.ponPortId))?.oltId);
      steps.push({ node, cable: root ? this.cableInto(node, root) : null });
      node = above;
    }
    // The PON port decides the OLT; a box can be told a different one by mistake
    olt = (pon && this.olts.get(id(pon.oltId))) || olt;
    return { steps, pon, olt, complete: Boolean(olt) };
  }

  /** This box and everything that hangs below it. */
  below(nodeId: string): Set<string> {
    const found = new Set<string>();
    const todo = [nodeId];
    while (todo.length) {
      const next = todo.pop()!;
      if (found.has(next)) continue;
      found.add(next);
      todo.push(...(this.children.get(next) || []));
    }
    return found;
  }

  /** The end of a cable that is further from the OLT. */
  farEnd(cable: any): string {
    const from = id(cable.fromNodeId);
    const to = id(cable.toNodeId);
    if (from && to && id(this.nodes.get(from)?.upstreamNodeId) === to) return from;
    return to || from;
  }

  splitterRatio(node: any): number {
    if (node?.splitterRatio) return Number(node.splitterRatio);
    // Written in the name on older records, e.g. "Primary 1:8 Splitter"
    const named = String(node?.type || '').includes('SPLITTER') && /1\s*[:x/]\s*(\d{1,3})/i.exec(`${node.name} ${node.nodeCode}`);
    return named ? Number(named[1]) : 0;
  }

  /** Customers fed through these boxes. */
  static customersOf(tenantId: Types.ObjectId, nodeIds: Iterable<string>, extra: any[] = []) {
    const ids = [...nodeIds].map((n) => new Types.ObjectId(n));
    return Customer.find({
      tenantId,
      $or: [
        { 'fiberDropInfo.fatBoxId': { $in: ids } },
        { 'fiberDropInfo.fatBoxNodeId': { $in: ids } },
        { 'fiberDropInfo.splitterId': { $in: ids }, 'fiberDropInfo.fatBoxId': { $exists: false }, 'fiberDropInfo.fatBoxNodeId': { $exists: false } },
        ...extra,
      ],
    });
  }

  /**
   * Finds the box nearest to the OLT below which every router is off. The trouble is then on the cable that
   * enters this box, because its neighbours on the same splitter still work.
   */
  async suspectedFaults(minimum = 2, seen?: Map<string, { off: boolean; reason?: string | null }>): Promise<SuspectedFault[]> {
    const customers: any[] = await Customer.find({
      tenantId: this.tenantId,
      status: 'active',
      $or: [{ 'fiberDropInfo.fatBoxId': { $ne: null } }, { 'fiberDropInfo.fatBoxNodeId': { $ne: null } }],
    }).select('fullName address assignedDeviceId fiberDropInfo').lean();
    if (!customers.length) return [];
    const devices: any[] = await Device.find({
      tenantId: this.tenantId,
      $or: [{ _id: { $in: customers.map((c) => c.assignedDeviceId).filter(Boolean) } }, { customerId: { $in: customers.map((c) => c._id) } }],
    }).select('customerId status offlineReason opticalStatus').lean();
    const byId = new Map(devices.map((d) => [id(d), d]));
    const byCustomer = new Map(devices.filter((d) => d.customerId).map((d) => [id(d.customerId), d]));

    type Tally = { total: number; off: any[]; customers: any[] };
    const tally = new Map<string, Tally>();
    for (const customer of customers) {
      let device = byId.get(id(customer.assignedDeviceId)) || byCustomer.get(id(customer));
      if (!device) continue;
      // What the OLT saw a minute ago is fresher than the last report of the router
      const now = seen?.get(id(device));
      if (now) device = { ...device, status: now.off ? 'offline' : 'online', offlineReason: now.reason, opticalStatus: null };
      const off = device.status === 'offline' || device.opticalStatus === 'loss_of_signal';
      for (const { node } of this.pathUp(boxOfCustomer(customer)).steps) {
        const t = tally.get(id(node)) || { total: 0, off: [], customers: [] };
        t.total += 1;
        if (off) {
          t.off.push(device);
          t.customers.push(customer);
        }
        tally.set(id(node), t);
      }
    }

    const dead = (key: string) => {
      const t = tally.get(key);
      return Boolean(t && t.off.length >= minimum && t.off.length === t.total);
    };
    const faults: SuspectedFault[] = [];
    for (const [key, t] of tally) {
      const node = this.nodes.get(key);
      if (!dead(key) || dead(id(node.upstreamNodeId))) continue;
      const step = this.pathUp(key).steps[0];
      const above = this.nodes.get(id(node.upstreamNodeId));
      const power = t.off.filter((d) => d.offlineReason === 'DYING_GASP').length;
      const light = t.off.filter((d) => d.offlineReason === 'OPTICAL_LOS' || d.opticalStatus === 'loss_of_signal').length;
      const kind = power * 2 > t.off.length ? 'power' : light * 2 > t.off.length ? 'fibre' : 'unknown';
      const where = step.cable ? `Check cable ${step.cable.cableCode}` : above ? `Check the fibre between ${above.name} and ${node.name}` : `Check ${node.name}`;
      const area = t.customers.map((c) => c.address?.area).find(Boolean) || '';
      faults.push({
        nodeId: key,
        nodeCode: node.nodeCode,
        nodeName: node.name,
        place: placeOf(node),
        area,
        kind,
        offline: t.off.length,
        total: t.total,
        customerIds: t.customers.map(id),
        deviceIds: t.off.map(id),
        cableId: step.cable ? id(step.cable) : null,
        cableCode: step.cable?.cableCode || null,
        fromName: above?.name || null,
        text:
          kind === 'power'
            ? `Power cut at ${node.name}: all ${t.off.length} routers lost power.`
            : `All ${t.off.length} routers below ${node.name} are off. ${where}.`,
      });
    }
    return faults.sort((a, b) => b.offline - a.offline);
  }
}

/** Counts the used ports again from what is really connected, so a moved customer never leaves a ghost behind. */
export const recountPorts = async (tenantId: Types.ObjectId, nodeIds: any[], ponIds: any[] = []): Promise<void> => {
  const unique = (values: any[]) => [...new Set(values.map(id).filter((v) => Types.ObjectId.isValid(v)))].map((v) => new Types.ObjectId(v));
  await Promise.all([
    ...unique(nodeIds).map(async (nodeId) => {
      const [customers, boxes] = await Promise.all([
        Customer.countDocuments({ tenantId, $or: [{ 'fiberDropInfo.fatBoxId': nodeId }, { 'fiberDropInfo.fatBoxNodeId': nodeId }] }),
        FiberNode.countDocuments({ tenantId, upstreamNodeId: nodeId }),
      ]);
      await FiberNode.updateOne({ _id: nodeId, tenantId }, { $set: { usedCapacity: customers + boxes } });
    }),
    ...unique(ponIds).map(async (ponId) => {
      const customers = await Customer.countDocuments({ tenantId, 'fiberDropInfo.ponPortId': ponId });
      await PONPort.updateOne({ _id: ponId, tenantId }, { $set: { connectedOntsCount: customers } });
    }),
  ]);
};
