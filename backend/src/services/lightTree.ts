import { FiberNetwork } from './fiberNetwork.js';
import { OpticalBudgetService } from './opticalBudgetService.js';
import type { DiscoveredOntNode } from './gisAutoDiscoveryService.js';

export interface LightLeaf {
  id: string;
  name: string;
  customerId: string | null;
  status: string;
  why?: 'power' | 'fibre' | null;
  rx: number | null;
  signal?: string;
  expected?: number;
  delta?: number;
  verdict: 'GOOD' | 'EXTRA_LOSS' | 'UNKNOWN';
}

export interface LightBox {
  id: string;
  code: string;
  name: string;
  type: string;
  ratio: number;
  condition: string;
  /** Light that should leave this box, in dBm */
  expected?: number;
  missing: string[];
  total: number;
  off: number;
  boxes: LightBox[];
  routers: LightLeaf[];
}

export interface LightPort {
  id: string;
  olt: string;
  port: string;
  launch?: number;
  launchKnown: boolean;
  boxes: LightBox[];
}

/** OLT port > splitters and boxes > routers, with the light that should arrive at each step. */
export const buildLightTree = (network: FiberNetwork, onts: DiscoveredOntNode[]): LightPort[] => {
  const byBox = new Map<string, DiscoveredOntNode[]>();
  for (const ont of onts) if (ont.fatBoxId) byBox.set(ont.fatBoxId, [...(byBox.get(ont.fatBoxId) || []), ont]);

  const used = new Set<string>();
  const box = (key: string): LightBox => {
    used.add(key);
    const node = network.nodes.get(key);
    const path = network.pathUp(key);
    const here = OpticalBudgetService.along(network, path);
    const routers = (byBox.get(key) || []).map((o): LightLeaf => {
      const expected = OpticalBudgetService.along(network, path, o.dropCableLengthMeters || 0).expectedRxPowerDbm;
      // An old reading of a router that is off says nothing about the line now
      const { deltaDb, verdict } = OpticalBudgetService.compare(expected, o.status === 'online' ? o.rxPowerDbm : null);
      return { id: o.id, name: o.customerName || o.serialNumber, customerId: o.customerId || null, status: o.status, why: o.why, rx: o.rxPowerDbm, signal: o.signal, expected, delta: deltaDb, verdict };
    });
    const boxes = (network.children.get(key) || []).filter((c) => !used.has(c)).map(box);
    return {
      id: key,
      code: node.nodeCode,
      name: node.name,
      type: node.type,
      ratio: network.splitterRatio(node),
      condition: node.status,
      expected: here.expectedRxPowerDbm,
      missing: here.missing,
      total: routers.length + boxes.reduce((n, b) => n + b.total, 0),
      off: routers.filter((r) => r.status === 'offline').length + boxes.reduce((n, b) => n + b.off, 0),
      boxes,
      routers,
    };
  };

  const ports = new Map<string, LightPort>();
  const roots = [...network.nodes.keys()].filter((key) => !network.nodes.has(String(network.nodes.get(key).upstreamNodeId || '')));
  for (const key of roots) {
    const { pon, olt } = network.pathUp(key);
    const id = pon ? String(pon._id) : olt ? String(olt._id) : 'none';
    const top = box(key);
    if (isLandmark(top)) continue;
    const launch = OpticalBudgetService.along(network, network.pathUp(key)).launchPowerDbm;
    const port: LightPort = ports.get(id) || {
      id,
      olt: olt?.name || '',
      port: pon?.portIdentifier || '',
      launch: olt ? launch : undefined,
      launchKnown: Number.isFinite(pon?.txPowerDbm) && pon.txPowerDbm !== 4.5,
      boxes: [],
    };
    port.boxes.push(top);
    ports.set(id, port);
  }
  return [...ports.values()].sort((a, b) => Number(!a.olt) - Number(!b.olt) || a.olt.localeCompare(b.olt) || a.port.localeCompare(b.port, undefined, { numeric: true }));
};

/** Poles and joints that feed nothing are landmarks, not part of the tree. */
const isLandmark = (b: LightBox) => !b.boxes.length && !b.routers.length && !b.ratio && b.type !== 'FAT_NAP_BOX';
