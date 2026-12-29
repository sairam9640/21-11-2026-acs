import { Types } from 'mongoose';
import { Customer } from '../models/Customer.js';
import { boxOfCustomer, FiberNetwork, placeOf } from './fiberNetwork.js';

export interface TopologyValidationError {
  category: 'NOT_CONNECTED' | 'NO_PLACE' | 'NO_SPLIT' | 'NO_CABLE' | 'LOOSE_CABLE' | 'CUSTOMER_NOT_LINKED' | 'TOO_MANY' | 'SAME_PORT';
  severity: 'CRITICAL' | 'WARNING';
  resourceType: 'NODE' | 'SEGMENT' | 'CUSTOMER';
  resourceId: string;
  resourceCode: string;
  description: string;
}

export interface TopologyQualityReport {
  tenantId: string;
  evaluatedAt: Date;
  totalNodes: number;
  totalSegments: number;
  totalCustomers: number;
  linkedCustomers: number;
  dataQualityScore: number;
  grade: 'EXCELLENT' | 'GOOD' | 'NEEDS_ATTENTION' | 'POOR';
  validationErrors: TopologyValidationError[];
}

export class TopologyValidationService {
  /** Lists what is missing on the fibre map. The score is the share of boxes, cables and customers without a problem. */
  static async evaluateTopologyQuality(tenantId: Types.ObjectId | string): Promise<TopologyQualityReport> {
    const tId = new Types.ObjectId(String(tenantId));
    const [network, customers] = await Promise.all([
      FiberNetwork.load(tId),
      Customer.find({ tenantId: tId, status: { $ne: 'churned' } }).select('fullName accountNumber fiberDropInfo').lean(),
    ]);
    const errors: TopologyValidationError[] = [];
    const add = (resourceType: 'NODE' | 'SEGMENT' | 'CUSTOMER', item: any, code: string, category: TopologyValidationError['category'], severity: 'CRITICAL' | 'WARNING', description: string) =>
      errors.push({ category, severity, resourceType, resourceId: String(item._id), resourceCode: code, description });

    const ports = new Map<string, any[]>();
    let linkedCustomers = 0;
    for (const customer of customers as any[]) {
      const box = boxOfCustomer(customer);
      if (!network.nodes.has(box)) {
        add('CUSTOMER', customer, customer.accountNumber, 'CUSTOMER_NOT_LINKED', 'WARNING', `${customer.fullName} is not linked to a FAT box.`);
        continue;
      }
      linkedCustomers += 1;
      const port = customer.fiberDropInfo?.fatPortNumber ?? customer.fiberDropInfo?.portNumber;
      if (port) ports.set(`${box}:${port}`, [...(ports.get(`${box}:${port}`) || []), customer]);
    }

    for (const node of network.nodes.values()) {
      const path = network.pathUp(String(node._id));
      if (!path.complete) add('NODE', node, node.nodeCode, 'NOT_CONNECTED', 'CRITICAL', `${node.name} has no way up to an OLT.`);
      if (!placeOf(node)) add('NODE', node, node.nodeCode, 'NO_PLACE', 'WARNING', `${node.name} is not placed on the map.`);
      if (String(node.type).includes('SPLITTER') && !network.splitterRatio(node)) {
        add('NODE', node, node.nodeCode, 'NO_SPLIT', 'WARNING', `The split (1:8, 1:16…) of ${node.name} is not entered.`);
      }
      if (network.cables.length && node.upstreamNodeId && !path.steps[0]?.cable) {
        add('NODE', node, node.nodeCode, 'NO_CABLE', 'WARNING', `No cable is recorded into ${node.name}.`);
      }
      if (node.totalCapacity && node.usedCapacity > node.totalCapacity) {
        add('NODE', node, node.nodeCode, 'TOO_MANY', 'CRITICAL', `${node.name} has ${node.usedCapacity} connections but only ${node.totalCapacity} ports.`);
      }
    }
    for (const cable of network.cables) {
      const from = network.nodes.has(String(cable.fromNodeId)) || network.olts.has(String(cable.fromOltId));
      if (!from || !network.nodes.has(String(cable.toNodeId))) {
        add('SEGMENT', cable, cable.cableCode, 'LOOSE_CABLE', 'WARNING', `Choose where cable ${cable.cableCode} starts and ends.`);
      }
    }
    for (const [key, sharing] of ports) {
      if (sharing.length < 2) continue;
      const [box, port] = key.split(':');
      add('NODE', network.nodes.get(box), network.nodes.get(box).nodeCode, 'SAME_PORT', 'CRITICAL', `Port ${port} of ${network.nodes.get(box).name} is given to ${sharing.map((c) => c.fullName).join(' and ')}.`);
    }

    const items = network.nodes.size + network.cables.length + customers.length;
    const bad = new Set(errors.map((e) => `${e.resourceType}:${e.resourceId}`)).size;
    const score = items ? Math.max(0, Math.round(((items - bad) / items) * 100)) : 0;
    return {
      tenantId: tId.toString(),
      evaluatedAt: new Date(),
      totalNodes: network.nodes.size,
      totalSegments: network.cables.length,
      totalCustomers: customers.length,
      linkedCustomers,
      dataQualityScore: score,
      grade: score >= 90 ? 'EXCELLENT' : score >= 75 ? 'GOOD' : score >= 50 ? 'NEEDS_ATTENTION' : 'POOR',
      validationErrors: errors.sort((a, b) => Number(a.severity !== 'CRITICAL') - Number(b.severity !== 'CRITICAL')),
    };
  }
}
