import { Types } from 'mongoose';
import { Customer } from '../models/Customer.js';
import { Device } from '../models/Device.js';
import { OLT, PONPort, FiberNode, FiberSegment } from '../models/FiberTopology.js';
import { escapeRegex } from '../utils/regex.js';
import { boxOfCustomer, coreColour, FiberNetwork, lineLength, metersBetween, placeOf } from './fiberNetwork.js';
import { SPLITTER_LOSS_DB } from './opticalBudgetService.js';

/** The cores of this cable that are joined in this box, e.g. "Core 3 (Green)". */
const coresOn = (box: any, cable: any): string | undefined => {
  const cores = (box.splices || [])
    .filter((s: any) => String(s.fromCableId) === String(cable._id))
    .map((s: any) => `${s.fromCore} (${coreColour(s.fromCore)})`);
  return cores.length ? `Core ${cores.join(', ')}` : undefined;
};

export interface IRouteTraceSegment {
  step: number;
  nodeType: 'CUSTOMER_PREMISE' | 'ONT_DEVICE' | 'DROP_CABLE' | 'FAT_NAP_BOX' | 'JOINT_BOX' | 'DISTRIBUTION_CABLE' | 'PRIMARY_SPLITTER' | 'SECONDARY_SPLITTER' | 'FEEDER_CABLE' | 'PON_PORT' | 'OLT_CHASSIS';
  nodeCode: string;
  name: string;
  coordinates?: { lat: number; lng: number };
  address?: string;
  photos?: string[];
  totalCapacity?: number;
  usedCapacity?: number;
  darkCores?: number;
  liveCores?: number;
  segmentLengthMeters?: number;
  segmentLossDb?: number;
  cableCode?: string;
  status: string;
  isConfigured: boolean;
  notes?: string;
}

export interface IRouteTraceResult {
  query: string;
  searchType: string;
  matchedTarget: {
    id: string;
    label: string;
    type: string;
  };
  customerId?: string;
  customerName?: string;
  serviceId?: string;
  ontSerial?: string;
  macAddress?: string;
  currentRxPowerDbm?: number;
  currentTxPowerDbm?: number;
  opticalStatus?: string;
  oltName?: string;
  oltCode?: string;
  ponPortIdentifier?: string;
  totalDistanceMeters: number;
  estimatedTotalLossDb: number;
  pathNodes: IRouteTraceSegment[];
  polylineCoordinates: Array<{ lat: number; lng: number }>;
  isFullyLinked: boolean;
  unlinkedReason?: string;
}

export interface IFaultImpactResult {
  faultComponentType: string;
  faultComponentCode: string;
  faultName: string;
  totalImpactedCustomers: number;
  impactedCustomers: Array<{
    customerId: string;
    accountNumber: string;
    name: string;
    phone: string;
    address: string;
    ontSerial?: string;
    ontStatus?: string;
    monthlyFee: number;
  }>;
  affectedPonPort?: string;
  affectedOlt?: string;
  totalMonthlyRevenueAtRisk: number;
}

type TraceType = 'customer' | 'ont' | 'mac' | 'splitter' | 'fat' | 'olt' | 'auto';
const NOT_SET = 'Not Configured';
const round = (n: number) => Number(n.toFixed(2));

export class FiberGisService {
  /** Finds what was typed. An exact code or number wins over a name that only contains the text. */
  private static async find(tId: Types.ObjectId, query: string, type: TraceType) {
    const exact = new RegExp(`^${escapeRegex(query)}$`, 'i');
    const part = new RegExp(escapeRegex(query), 'i');
    const byId = Types.ObjectId.isValid(query) && query.length === 24 ? [{ _id: new Types.ObjectId(query) }] : [];
    const wants = (...types: TraceType[]) => type === 'auto' || types.includes(type);
    const digits = query.replace(/\D/g, '');

    if (wants('customer')) {
      const customer = await Customer.findOne({
        tenantId: tId,
        $or: [{ accountNumber: exact }, { serviceId: exact }, ...(digits.length >= 10 ? [{ phone: new RegExp(`${digits.slice(-10)}$`) }] : []), ...byId],
      });
      if (customer) return { customer, type: 'customer' as TraceType };
    }
    if (wants('ont', 'mac')) {
      const device = await Device.findOne({ tenantId: tId, $or: [{ serialNumber: exact }, { macAddress: exact }, ...byId] });
      if (device) {
        const customer = await Customer.findOne({ tenantId: tId, $or: [{ _id: device.customerId }, { assignedDeviceId: device._id }] });
        return { device, customer, type: (exact.test(device.macAddress || '') ? 'mac' : 'ont') as TraceType };
      }
    }
    for (const match of [exact, part]) {
      if (wants('fat', 'splitter')) {
        const node = await FiberNode.findOne({ tenantId: tId, $or: [{ nodeCode: match }, { name: match }, ...byId] });
        if (node) return { node, type: (node.type.includes('SPLITTER') ? 'splitter' : 'fat') as TraceType };
      }
      if (wants('olt')) {
        const olt = await OLT.findOne({ tenantId: tId, $or: [{ code: match }, { name: match }, { ipAddress: query }, ...byId] });
        if (olt) return { olt, type: 'olt' as TraceType };
      }
      if (match === exact && wants('customer')) {
        const customer = await Customer.findOne({ tenantId: tId, fullName: part });
        if (customer) return { customer, type: 'customer' as TraceType };
      }
    }
    return null;
  }

  /** The way from a customer, router, box or OLT up to the OLT. A link that is not recorded is shown as missing. */
  static async traceElement(tenantId: string, query: string, queryType?: TraceType): Promise<IRouteTraceResult> {
    const tId = new Types.ObjectId(String(tenantId));
    const cleanQuery = String(query || '').trim();
    if (!cleanQuery) throw new Error('Search query is required');
    const found: any = await this.find(tId, cleanQuery, queryType || 'auto');
    if (!found) throw new Error(`Nothing found for "${cleanQuery}".`);

    const network = await FiberNetwork.load(tId);
    const pathNodes: IRouteTraceSegment[] = [];
    const line: Array<{ lat: number; lng: number }> = [];
    let distance = 0;
    let loss = 0;
    let gap: string | undefined;
    const push = (hop: Omit<IRouteTraceSegment, 'step'>) => pathNodes.push({ step: pathNodes.length + 1, ...hop });
    const missing = (nodeType: IRouteTraceSegment['nodeType'], name: string, reason: string) => {
      push({ nodeType, nodeCode: NOT_SET, name, status: 'NOT_CONFIGURED', isConfigured: false });
      gap ||= reason;
    };
    const draw = (...points: Array<{ lat: number; lng: number } | null | undefined>) =>
      points.forEach((p) => p && line.push({ lat: Number(p.lat), lng: Number(p.lng) }));

    const { customer, node, olt } = found as { customer?: any; node?: any; olt?: any };
    let device: any = found.device || null;
    if (customer && !device) {
      device = await Device.findOne({ tenantId: tId, $or: [{ _id: customer.assignedDeviceId }, { customerId: customer._id }] });
    }

    let startBox = '';
    if (customer || device) {
      const drop: any = customer?.fiberDropInfo || {};
      if (customer) {
        const home = customer.address?.coordinates?.lat && customer.address?.coordinates?.lng ? customer.address.coordinates : null;
        push({
          nodeType: 'CUSTOMER_PREMISE',
          nodeCode: customer.accountNumber,
          name: customer.fullName,
          coordinates: home ? { lat: home.lat, lng: home.lng } : undefined,
          address: [customer.address?.street, customer.address?.area, customer.address?.city].filter(Boolean).join(', ') || NOT_SET,
          status: customer.status,
          isConfigured: true,
        });
        draw(home);
      }
      if (device) {
        push({
          nodeType: 'ONT_DEVICE',
          nodeCode: device.serialNumber,
          name: [device.manufacturer, device.modelName].filter(Boolean).join(' ') || 'Router',
          status: device.status,
          isConfigured: true,
          notes: device.currentRxPowerDbm != null ? `Signal ${device.currentRxPowerDbm} dBm` : 'Signal not reported',
        });
      } else missing('ONT_DEVICE', 'No router is linked to this customer', 'No router is linked to this customer');

      startBox = boxOfCustomer(customer);
      const port = drop.fatPortNumber ?? drop.portNumber;
      const box = network.nodes.get(startBox);
      const meters = Number(drop.dropCableLengthMeters) || 0;
      if (box) {
        const dropLoss = round((meters / 1000) * 0.35);
        push({
          nodeType: 'DROP_CABLE',
          nodeCode: port ? `Port ${port}` : 'Port not entered',
          name: meters ? `Drop cable (${meters} m)` : 'Drop cable (length not entered)',
          segmentLengthMeters: meters,
          segmentLossDb: dropLoss,
          status: 'healthy',
          isConfigured: true,
        });
        distance += meters;
        loss += dropLoss;
      } else {
        startBox = '';
        missing('FAT_NAP_BOX', 'FAT box not linked', 'The customer is not linked to a FAT box');
      }
    } else if (node) startBox = String(node._id);

    const path = network.pathUp(startBox);
    let below: any = customer || null;
    path.steps.forEach(({ node: box, cable }) => {
      const ratio = network.splitterRatio(box);
      const place = placeOf(box);
      const splitLoss = ratio ? SPLITTER_LOSS_DB[ratio] ?? 3.5 * Math.log2(ratio) : 0;
      push({
        nodeType: box.type.includes('SPLITTER') ? (box.type.includes('SECONDARY') ? 'SECONDARY_SPLITTER' : 'PRIMARY_SPLITTER') : box.type === 'FAT_NAP_BOX' ? 'FAT_NAP_BOX' : 'JOINT_BOX',
        nodeCode: box.nodeCode,
        name: ratio ? `${box.name} (1:${ratio})` : box.name,
        coordinates: place || undefined,
        address: box.location?.address || NOT_SET,
        photos: box.photos || [],
        totalCapacity: box.totalCapacity,
        usedCapacity: box.usedCapacity,
        segmentLossDb: splitLoss || undefined,
        status: box.status,
        isConfigured: true,
      });
      loss += splitLoss + 0.1;
      draw(place);
      if (cable) {
        const shape = (cable.coordinates || []).map((p: any) => ({ lat: Number(p.lat), lng: Number(p.lng) }));
        const meters = Number(cable.lengthMeters) || lineLength(shape);
        const cableLoss = Number(cable.measuredLossDb) || round((meters / 1000) * (cable.attenuationDbPerKm || 0.35));
        const cores = coresOn(box, cable);
        push({
          nodeType: cable.category === 'FEEDER' ? 'FEEDER_CABLE' : 'DISTRIBUTION_CABLE',
          nodeCode: cable.cableCode,
          name: `${cable.name} (${cable.totalCores} cores)`,
          totalCapacity: cable.totalCores,
          liveCores: cable.liveCores,
          darkCores: cable.darkCores,
          segmentLengthMeters: Math.round(meters),
          segmentLossDb: cableLoss,
          status: cable.status,
          isConfigured: true,
          notes: cores,
        });
        distance += meters + (Number(box.slackMeters) || 0);
        loss += cableLoss;
        // Drawn from either end, so turn it round when it starts at the far side
        if (place && shape.length > 1 && metersBetween(shape[0], place) > metersBetween(shape[shape.length - 1], place)) shape.reverse();
        draw(...shape);
      }
      below = box;
    });

    if (olt) {
      const place = placeOf(olt);
      push({
        nodeType: 'OLT_CHASSIS', nodeCode: olt.code, name: `${olt.name} (${olt.ipAddress})`, coordinates: place || undefined,
        address: olt.location?.address || NOT_SET, photos: olt.photos || [], totalCapacity: olt.totalPonPorts, status: olt.status, isConfigured: true,
      });
      draw(place);
      for (const pon of [...network.pons.values()].filter((p) => String(p.oltId) === String(olt._id))) {
        push({
          nodeType: 'PON_PORT', nodeCode: `PON-${pon.portIdentifier}`, name: `PON ${pon.portIdentifier}`,
          totalCapacity: pon.maxOnts, usedCapacity: pon.connectedOntsCount, status: pon.status, isConfigured: true,
        });
      }
    } else {
      if ((customer || device) && startBox && !path.steps.some((s) => network.splitterRatio(s.node) || s.node.type.includes('SPLITTER'))) {
        missing('PRIMARY_SPLITTER', 'Splitter not recorded', 'No splitter is recorded on this path');
      }
      // What the OLT itself reported about the router fills in a path that nobody drew yet
      const drop: any = customer?.fiberDropInfo || {};
      const pon = path.pon || network.pons.get(String(drop.ponPortId || device?.ponPortId || ''));
      const root = path.olt || network.olts.get(String(pon?.oltId || drop.oltId || device?.oltId || ''));
      if (pon) {
        push({
          nodeType: 'PON_PORT', nodeCode: `PON-${pon.portIdentifier}`, name: `PON ${pon.portIdentifier}`,
          totalCapacity: pon.maxOnts, usedCapacity: pon.connectedOntsCount, status: pon.status, isConfigured: true,
        });
      } else missing('PON_PORT', 'PON port not linked', 'No PON port is linked to this path');
      if (root) {
        const place = placeOf(root);
        push({
          nodeType: 'OLT_CHASSIS', nodeCode: root.code, name: `${root.name} (${root.ipAddress})`, coordinates: place || undefined,
          address: root.location?.address || NOT_SET, photos: root.photos || [], totalCapacity: root.totalPonPorts, status: root.status, isConfigured: true,
        });
        draw(place);
        found.root = root;
        if (startBox && !path.complete) gap ||= `${below?.name || 'The last box'} is not linked to the OLT`;
      } else missing('OLT_CHASSIS', 'OLT not linked', 'The path does not reach an OLT');
      found.pon = pon;
    }

    const type = found.type as TraceType;
    const root = olt || found.root;
    return {
      query: cleanQuery,
      searchType: type,
      matchedTarget: customer || device
        ? { id: String((customer || device)._id), label: customer?.fullName || device.serialNumber, type: type.toUpperCase() }
        : node
          ? { id: String(node._id), label: `${node.nodeCode} — ${node.name}`, type: node.type.includes('SPLITTER') ? 'SPLITTER' : node.type === 'FAT_NAP_BOX' ? 'FAT_NODE' : 'FIBER_NODE' }
          : { id: String(olt._id), label: `${olt.code} — ${olt.name}`, type: 'OLT' },
      customerId: customer ? String(customer._id) : undefined,
      customerName: customer?.fullName,
      serviceId: customer?.serviceId,
      ontSerial: device?.serialNumber,
      macAddress: device?.macAddress,
      currentRxPowerDbm: device?.currentRxPowerDbm,
      currentTxPowerDbm: device?.currentTxPowerDbm,
      opticalStatus: device?.opticalStatus,
      oltName: root?.name,
      oltCode: root?.code,
      ponPortIdentifier: found.pon?.portIdentifier,
      totalDistanceMeters: Math.round(distance),
      estimatedTotalLossDb: round(loss),
      pathNodes,
      polylineCoordinates: line,
      isFullyLinked: olt ? true : node ? path.complete : !gap,
      unlinkedReason: olt || (node && path.complete) ? undefined : gap,
    };
  }

  static async traceCustomerRoute(customerId: string): Promise<IRouteTraceResult> {
    const customer = Types.ObjectId.isValid(String(customerId)) ? await Customer.findById(customerId).select('tenantId').lean() : null;
    if (!customer) throw new Error('Customer not found');
    return this.traceElement(String(customer.tenantId), String(customerId), 'customer');
  }

  /** Everyone who loses internet when this box, cable, PON port or OLT fails. */
  static async calculateFaultImpact(
    tenantId: string,
    componentType: 'FIBER_SEGMENT' | 'FIBER_NODE' | 'PON_PORT' | 'OLT',
    componentId: string
  ): Promise<IFaultImpactResult> {
    const tId = new Types.ObjectId(String(tenantId));
    const network = await FiberNetwork.load(tId);
    const key = String(componentId);
    let code = '';
    let name = '';
    let boxes = new Set<string>();
    const extra: any[] = [];

    if (componentType === 'FIBER_NODE' && network.nodes.has(key)) {
      const node = network.nodes.get(key);
      [code, name, boxes] = [node.nodeCode, node.name, network.below(key)];
    } else if (componentType === 'FIBER_SEGMENT') {
      const cable = network.cables.find((c) => String(c._id) === key);
      if (cable) {
        const end = network.farEnd(cable);
        if (!network.nodes.has(end)) throw new Error('Choose where this cable starts and ends first.');
        [code, name, boxes] = [cable.cableCode, cable.name, network.below(end)];
      }
    } else if (componentType === 'PON_PORT' && network.pons.has(key)) {
      const pon = network.pons.get(key);
      [code, name] = [`PON-${pon.portIdentifier}`, `PON ${pon.portIdentifier}`];
      for (const nodeId of network.nodes.keys()) if (String(network.pathUp(nodeId).pon?._id) === key) boxes.add(nodeId);
      const routers = await Device.find({ tenantId: tId, ponPortId: pon._id }).distinct('_id');
      extra.push({ 'fiberDropInfo.ponPortId': pon._id }, { assignedDeviceId: { $in: routers } });
    } else if (componentType === 'OLT' && network.olts.has(key)) {
      const olt = network.olts.get(key);
      [code, name] = [olt.code, olt.name];
      for (const nodeId of network.nodes.keys()) if (String(network.pathUp(nodeId).olt?._id) === key) boxes.add(nodeId);
      const pons = [...network.pons.values()].filter((p) => String(p.oltId) === key).map((p) => p._id);
      const routers = await Device.find({ tenantId: tId, oltId: olt._id }).distinct('_id');
      extra.push({ 'fiberDropInfo.oltId': olt._id }, { 'fiberDropInfo.ponPortId': { $in: pons } }, { assignedDeviceId: { $in: routers } });
    }
    if (!code) throw new Error('That item is not on your fibre map.');

    const customers: any[] = await FiberNetwork.customersOf(tId, boxes, extra)
      .select('accountNumber fullName phone address servicePlan.monthlyFee assignedDeviceId')
      .populate('assignedDeviceId', 'serialNumber status')
      .lean();
    const impactedCustomers = customers.map((c) => ({
      customerId: String(c._id),
      accountNumber: c.accountNumber,
      name: c.fullName,
      phone: c.phone,
      address: [c.address?.street, c.address?.area].filter(Boolean).join(', ') || NOT_SET,
      ontSerial: c.assignedDeviceId?.serialNumber,
      ontStatus: c.assignedDeviceId?.status,
      monthlyFee: c.servicePlan?.monthlyFee || 0,
    }));
    return {
      faultComponentType: componentType,
      faultComponentCode: code,
      faultName: name,
      totalImpactedCustomers: impactedCustomers.length,
      impactedCustomers,
      totalMonthlyRevenueAtRisk: impactedCustomers.reduce((sum, c) => sum + c.monthlyFee, 0),
    };
  }

  /**
   * Retrieves all Real GIS spatial layers and Core Inventory Stats for a tenant
   */
  static async getMapLayers(tenantId: string) {
    const tId = new Types.ObjectId(tenantId);
    const [olts, pons, nodes, segments, customers] = await Promise.all([
      OLT.find({ tenantId: tId }),
      PONPort.find({ tenantId: tId }),
      FiberNode.find({ tenantId: tId }),
      FiberSegment.find({ tenantId: tId }).populate('fromNodeId toNodeId'),
      Customer.find({ tenantId: tId }).populate('assignedDeviceId'),
    ]);

    // Fiber Core Capacity Aggregation
    const totalCores = segments.reduce((sum, s) => sum + (s.totalCores || 0), 0);
    const liveCores = segments.reduce((sum, s) => sum + (s.liveCores || 0), 0);
    const darkCores = segments.reduce((sum, s) => sum + (s.darkCores ?? Math.max(0, (s.totalCores || 0) - (s.liveCores || 0))), 0);
    const totalFiberLengthMeters = segments.reduce((sum, s) => sum + (s.lengthMeters || 0), 0);

    return {
      summary: {
        totalOlts: olts.length,
        totalPonPorts: pons.length,
        totalNodes: nodes.length,
        totalSegments: segments.length,
        totalCustomers: customers.length,
        totalFiberLengthMeters,
        coreMetrics: {
          totalCores,
          liveCores,
          darkCores,
          utilizationPercent: totalCores > 0 ? Number(((liveCores / totalCores) * 100).toFixed(1)) : 0,
        },
      },
      olts: olts.map((o) => ({
        id: o._id,
        code: o.code,
        name: o.name,
        ipAddress: o.ipAddress,
        vendor: o.vendor,
        modelName: o.modelName,
        totalSlots: o.totalSlots,
        totalPonPorts: o.totalPonPorts,
        status: o.status,
        lat: o.location?.lat || 0,
        lng: o.location?.lng || 0,
        address: o.location?.address || 'Not Configured',
        elevationMeters: o.location?.elevationMeters || 0,
        photos: o.photos || [],
        hasGps: Boolean(o.location?.lat && o.location?.lng),
      })),
      pons: pons.map((p) => ({
        id: p._id,
        oltId: p.oltId,
        portIdentifier: p.portIdentifier,
        slotNumber: p.slotNumber,
        portNumber: p.portNumber,
        splitRatio: p.splitRatio,
        txPowerDbm: p.txPowerDbm,
        maxOnts: p.maxOnts,
        connectedOntsCount: p.connectedOntsCount,
        onlineOntsCount: p.onlineOntsCount,
        status: p.status,
      })),
      nodes: nodes.map((n) => ({
        id: n._id,
        code: n.nodeCode,
        name: n.name,
        type: n.type,
        status: n.status,
        totalCapacity: n.totalCapacity,
        usedCapacity: n.usedCapacity,
        darkCores: Math.max(0, n.totalCapacity - n.usedCapacity),
        liveCores: n.usedCapacity,
        lat: n.location?.lat || 0,
        lng: n.location?.lng || 0,
        address: n.location?.address || 'Not Configured',
        elevationMeters: n.location?.elevationMeters || 0,
        upstreamNodeId: n.upstreamNodeId,
        ponPortId: n.ponPortId,
        oltId: n.oltId,
        photos: n.photos || [],
        notes: n.notes,
        hasGps: Boolean(n.location?.lat && n.location?.lng),
      })),
      segments: segments.map((s) => ({
        id: s._id,
        code: s.cableCode,
        name: s.name,
        category: s.category,
        fiberStandard: s.fiberStandard,
        totalCores: s.totalCores,
        liveCores: s.liveCores,
        darkCores: s.darkCores,
        lengthMeters: s.lengthMeters,
        attenuationDbPerKm: s.attenuationDbPerKm,
        measuredLossDb: s.measuredLossDb,
        fromNodeId: s.fromNodeId,
        toNodeId: s.toNodeId,
        photos: s.photos || [],
        status: s.status,
        coordinates: s.coordinates || [],
        hasCoordinates: Boolean(s.coordinates && s.coordinates.length > 0),
      })),
      customers: customers.map((c) => {
        const dev = c.assignedDeviceId as any;
        const hasGps = Boolean(c.address?.coordinates?.lat && c.address?.coordinates?.lng);
        return {
          id: c._id,
          accountNumber: c.accountNumber,
          serviceId: c.serviceId,
          name: c.fullName,
          phone: c.phone,
          status: c.status,
          plan: c.servicePlan?.name,
          lat: c.address?.coordinates?.lat || 0,
          lng: c.address?.coordinates?.lng || 0,
          address: `${c.address?.street || ''}, ${c.address?.area || ''}`.trim() || 'Not Configured',
          hasGps,
          ontSerial: dev?.serialNumber,
          ontStatus: dev?.status,
          opticalStatus: dev?.opticalStatus,
          offlineReason: dev?.offlineReason,
          rxPowerDbm: dev?.currentRxPowerDbm,
          txPowerDbm: dev?.currentTxPowerDbm,
          fatBoxId: c.fiberDropInfo?.fatBoxId,
          fatPortNumber: c.fiberDropInfo?.fatPortNumber,
          splitterId: c.fiberDropInfo?.splitterId,
          ponPortId: c.fiberDropInfo?.ponPortId,
          oltId: c.fiberDropInfo?.oltId,
          dropCableLengthMeters: c.fiberDropInfo?.dropCableLengthMeters,
          isLinked: Boolean(c.fiberDropInfo?.fatBoxId || c.fiberDropInfo?.oltId),
        };
      }),
    };
  }
}

