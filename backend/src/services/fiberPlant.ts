import { Types } from 'mongoose';
import { Customer } from '../models/Customer.js';
import { Device } from '../models/Device.js';
import { FiberNode, FiberSegment, OLT, PONPort } from '../models/FiberTopology.js';
import { boxOfCustomer, FiberNetwork, lineLength, recountPorts } from './fiberNetwork.js';

/** Everything that changes the fibre map. It keeps the map one tree, so tracing and fault finding stay right. */

const NODE_TYPES = ['CENTRAL_OFFICE', 'JOINT_BOX', 'PRIMARY_SPLITTER', 'SECONDARY_SPLITTER', 'FAT_NAP_BOX', 'MANHOLE', 'POLE'];
const RATIOS = [2, 4, 8, 16, 32, 64];
const CABLE_STATUS = ['healthy', 'attenuated', 'cut', 'maintenance'];
const NODE_STATUS = ['healthy', 'maintenance', 'fault', 'planned'];

export class PlantError extends Error {
  constructor(message: string, readonly statusCode = 400) {
    super(message);
  }
}

const objectId = (value: any, what: string): Types.ObjectId => {
  if (!Types.ObjectId.isValid(String(value?._id ?? value))) throw new PlantError(`Choose ${what} from the list.`);
  return new Types.ObjectId(String(value?._id ?? value));
};
/** undefined = not sent, null = cleared */
const link = (value: any, what: string) => (value === undefined ? undefined : value ? objectId(value, what) : null);

const wholeNumber = (value: any, what: string, max: number): number | undefined => {
  if (value === undefined) return undefined;
  const n = Number(value);
  if (!Number.isInteger(n) || n < 0 || n > max) throw new PlantError(`${what} must be a whole number up to ${max}.`);
  return n;
};
const metres = (value: any, what: string): number | undefined => {
  if (value === undefined || value === '' || value === null) return undefined;
  const n = Number(value);
  if (!Number.isFinite(n) || n < 0 || n > 200_000) throw new PlantError(`${what} must be in metres.`);
  return n;
};
const point = (value: any) => {
  const lat = Number(value?.lat);
  const lng = Number(value?.lng);
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) throw new PlantError('This place on the map is not valid.');
  return { lat, lng };
};
const oneOf = (value: any, list: any[], what: string) => {
  if (value !== undefined && !list.includes(value)) throw new PlantError(`Choose ${what} from the list.`);
  return value;
};
/** Drops what was not sent, and turns null into "remove the field". */
const change = (fields: Record<string, any>) => {
  const $set: Record<string, any> = {};
  const $unset: Record<string, any> = {};
  for (const [key, value] of Object.entries(fields)) {
    if (value === null) $unset[key] = 1;
    else if (value !== undefined) $set[key] = value;
  }
  return { ...(Object.keys($set).length ? { $set } : {}), ...(Object.keys($unset).length ? { $unset } : {}) };
};
const nice = (error: any): never => {
  if (error?.code === 11000) throw new PlantError('This code is already used. Choose another one.', 409);
  throw error;
};

export const saveFiberNode = async (tenantId: Types.ObjectId, body: any, nodeId?: string) => {
  const existing: any = nodeId ? await FiberNode.findOne({ _id: objectId(nodeId, 'a box'), tenantId }).lean() : null;
  if (nodeId && !existing) throw new PlantError('Box not found', 404);

  // The map used to send the split inside the type
  const old = /^SPLITTER_1X(\d+)$/.exec(String(body.type || ''));
  const type = old ? 'PRIMARY_SPLITTER' : body.type || undefined;
  oneOf(type, NODE_TYPES, 'the kind of box');
  oneOf(body.status, NODE_STATUS, 'the condition');
  const code = body.nodeCode === undefined ? undefined : String(body.nodeCode).trim().toUpperCase();
  const name = body.name === undefined ? undefined : String(body.name).trim();
  if ((!existing && (!code || !name)) || code === '' || name === '') throw new PlantError('Enter a code and a name.');
  let splitterRatio: number | null | undefined = old ? Number(old[1]) : body.splitterRatio === undefined ? undefined : Number(body.splitterRatio) || null;
  if (splitterRatio && !RATIOS.includes(splitterRatio)) throw new PlantError('The split must be 1:2, 1:4, 1:8, 1:16, 1:32 or 1:64.');

  const network = await FiberNetwork.load(tenantId);
  const upstreamNodeId = link(body.upstreamNodeId, 'the box above');
  const upstreamPortNumber = body.upstreamPortNumber === null || body.upstreamPortNumber === '' ? null : wholeNumber(body.upstreamPortNumber, 'The port', 1024);
  let ponPortId = link(body.ponPortId, 'the PON port');
  let oltId = link(body.oltId, 'the OLT');
  if (ponPortId) {
    const pon = network.pons.get(String(ponPortId));
    if (!pon) throw new PlantError('PON port not found', 404);
    oltId = pon.oltId;
  }
  if (oltId && !network.olts.has(String(oltId))) throw new PlantError('OLT not found', 404);

  const above = upstreamNodeId === undefined ? existing?.upstreamNodeId : upstreamNodeId;
  const port = upstreamPortNumber === undefined ? existing?.upstreamPortNumber : upstreamPortNumber;
  if (above) {
    const parent = network.nodes.get(String(above));
    if (!parent) throw new PlantError('The box above was not found', 404);
    if (nodeId && network.below(nodeId).has(String(above))) throw new PlantError(`${parent.name} is itself fed by this box.`);
    const outputs = network.splitterRatio(parent) || parent.totalCapacity;
    if (port && outputs && port > outputs) throw new PlantError(`${parent.name} has only ${outputs} outputs.`);
    if (port) {
      const taken = [...network.nodes.values()].find((n) => String(n.upstreamNodeId) === String(above) && n.upstreamPortNumber === port && String(n._id) !== nodeId);
      if (taken) throw new PlantError(`Output ${port} of ${parent.name} is already used by ${taken.name}.`, 409);
    }
  }

  let splices;
  if (body.splices !== undefined) {
    if (!Array.isArray(body.splices)) throw new PlantError('The joints are not valid.');
    const used = new Set<string>();
    splices = body.splices.map((s: any) => {
      const row = { fromCableId: objectId(s.fromCableId, 'the cable'), fromCore: Number(s.fromCore), toCableId: objectId(s.toCableId, 'the cable'), toCore: Number(s.toCore) };
      for (const [cableId, core] of [[row.fromCableId, row.fromCore], [row.toCableId, row.toCore]] as Array<[Types.ObjectId, number]>) {
        const cable = network.cables.find((c) => String(c._id) === String(cableId));
        if (!cable) throw new PlantError('Cable not found', 404);
        if (nodeId && ![String(cable.fromNodeId), String(cable.toNodeId)].includes(nodeId)) throw new PlantError(`Cable ${cable.cableCode} does not come to this box.`);
        if (!Number.isInteger(core) || core < 1 || core > cable.totalCores) throw new PlantError(`Cable ${cable.cableCode} has cores 1 to ${cable.totalCores}.`);
        if (used.has(`${cableId}:${core}`)) throw new PlantError(`Core ${core} of cable ${cable.cableCode} is joined twice.`);
        used.add(`${cableId}:${core}`);
      }
      return row;
    });
  }

  const fields: Record<string, any> = {
    nodeCode: code,
    name,
    type,
    splitterRatio,
    slackMeters: metres(body.slackMeters, 'The coiled cable'),
    totalCapacity: wholeNumber(body.totalCapacity, 'The number of ports', 1024) || undefined,
    upstreamNodeId,
    upstreamPortNumber,
    ponPortId,
    oltId,
    splices,
    photos: Array.isArray(body.photos) ? body.photos : undefined,
    notes: body.notes === undefined ? undefined : String(body.notes),
    status: body.status,
  };
  if (body.location) {
    const { lat, lng } = point({ lat: body.location.lat ?? 0, lng: body.location.lng ?? 0 });
    Object.assign(fields, { 'location.lat': lat, 'location.lng': lng });
    if (body.location.address !== undefined) fields['location.address'] = String(body.location.address);
    if (body.location.elevationMeters !== undefined) fields['location.elevationMeters'] = Number(body.location.elevationMeters) || 0;
  }

  let node: any;
  if (existing) {
    node = await FiberNode.findOneAndUpdate({ _id: existing._id, tenantId }, change(fields), { new: true, runValidators: true }).catch(nice);
  } else {
    const { $set } = change(fields) as any;
    const location = { lat: $set['location.lat'] || 0, lng: $set['location.lng'] || 0, address: $set['location.address'] || 'Not Configured', elevationMeters: $set['location.elevationMeters'] || 0 };
    for (const key of Object.keys($set)) if (key.startsWith('location.')) delete $set[key];
    node = await FiberNode.create({ type: 'FAT_NAP_BOX', totalCapacity: splitterRatio || 16, ...$set, location, tenantId, status: $set.status || 'healthy' }).catch(nice);
  }
  await recountPorts(tenantId, [existing?.upstreamNodeId, node.upstreamNodeId, node._id]);
  return FiberNode.findById(node._id);
};

export const removeFiberNode = async (tenantId: Types.ObjectId, nodeId: string) => {
  const _id = objectId(nodeId, 'a box');
  const node = await FiberNode.findOne({ _id, tenantId });
  if (!node) throw new PlantError('Box not found', 404);
  const [boxes, customers, cables] = await Promise.all([
    FiberNode.countDocuments({ tenantId, upstreamNodeId: _id }),
    Customer.countDocuments({ tenantId, $or: [{ 'fiberDropInfo.fatBoxId': _id }, { 'fiberDropInfo.fatBoxNodeId': _id }, { 'fiberDropInfo.splitterId': _id }] }),
    FiberSegment.countDocuments({ tenantId, $or: [{ fromNodeId: _id }, { toNodeId: _id }] }),
  ]);
  const held = [boxes && `${boxes} boxes`, customers && `${customers} customers`, cables && `${cables} cables`].filter(Boolean);
  if (held.length) throw new PlantError(`${node.name} still has ${held.join(', ')}. Move or remove them first.`, 409);
  await node.deleteOne();
  await recountPorts(tenantId, [node.upstreamNodeId]);
  return node;
};

export const saveFiberCable = async (tenantId: Types.ObjectId, body: any, cableId?: string) => {
  const existing: any = cableId ? await FiberSegment.findOne({ _id: objectId(cableId, 'a cable'), tenantId }).lean() : null;
  if (cableId && !existing) throw new PlantError('Cable not found', 404);
  const code = body.cableCode === undefined ? undefined : String(body.cableCode).trim().toUpperCase();
  const name = body.name === undefined ? undefined : String(body.name).trim();
  if ((!existing && (!code || !name)) || code === '' || name === '') throw new PlantError('Enter a code and a name.');
  oneOf(body.category, ['FEEDER', 'DISTRIBUTION', 'DROP'], 'the kind of cable');
  oneOf(body.status, CABLE_STATUS, 'the condition');

  const fromNodeId = link(body.fromNodeId, 'the starting box');
  const toNodeId = link(body.toNodeId, 'the end box');
  const fromOltId = link(body.fromOltId, 'the OLT');
  for (const nodeId of [fromNodeId, toNodeId]) {
    if (nodeId && !(await FiberNode.exists({ _id: nodeId, tenantId }))) throw new PlantError('Box not found', 404);
  }
  if (fromOltId && !(await OLT.exists({ _id: fromOltId, tenantId }))) throw new PlantError('OLT not found', 404);
  if (fromNodeId && fromOltId) throw new PlantError('A cable starts at one place: a box or the OLT.');
  if (fromNodeId && String(fromNodeId) === String(toNodeId)) throw new PlantError('Choose two different boxes.');

  const totalCores = wholeNumber(body.totalCores, 'The number of cores', 1728) ?? existing?.totalCores ?? 24;
  if (totalCores < 1) throw new PlantError('A cable has at least one core.');
  const liveCores = wholeNumber(body.liveCores, 'The used cores', 1728) ?? existing?.liveCores ?? 0;
  if (liveCores > totalCores) throw new PlantError('More cores are used than the cable has.');
  const coordinates = body.coordinates === undefined ? undefined : (Array.isArray(body.coordinates) ? body.coordinates : []).slice(0, 5000).map(point);
  const typed = metres(body.lengthMeters, 'The length');
  const lengthMeters = typed || (coordinates?.length > 1 && !existing?.lengthMeters ? Math.round(lineLength(coordinates)) : typed);

  const fields = {
    cableCode: code,
    name,
    category: body.category,
    fiberStandard: body.fiberStandard || undefined,
    totalCores,
    liveCores,
    darkCores: totalCores - liveCores,
    fromNodeId: fromOltId ? null : fromNodeId,
    fromOltId: fromNodeId ? null : fromOltId,
    toNodeId,
    lengthMeters,
    attenuationDbPerKm: body.attenuationDbPerKm === undefined ? undefined : Number(body.attenuationDbPerKm) || 0.35,
    measuredLossDb: body.measuredLossDb === undefined ? undefined : Math.max(0, Number(body.measuredLossDb) || 0),
    coordinates,
    photos: Array.isArray(body.photos) ? body.photos : undefined,
    status: body.status,
  };
  const cable: any = existing
    ? await FiberSegment.findOneAndUpdate({ _id: existing._id, tenantId }, change(fields), { new: true, runValidators: true }).catch(nice)
    : await FiberSegment.create({ category: 'DISTRIBUTION', ...((change(fields) as any).$set), tenantId, status: body.status || 'healthy' }).catch(nice);

  // Drawing the cable is enough to connect the box, unless it already has another way up
  if (cable.toNodeId && (cable.fromNodeId || cable.fromOltId)) {
    const network = await FiberNetwork.load(tenantId);
    const end = network.nodes.get(String(cable.toNodeId));
    const free = end && !end.upstreamNodeId && !end.oltId && !end.ponPortId;
    if (free && cable.fromOltId) await FiberNode.updateOne({ _id: end._id }, { $set: { oltId: cable.fromOltId } });
    else if (free && !network.below(String(end._id)).has(String(cable.fromNodeId))) {
      await FiberNode.updateOne({ _id: end._id }, { $set: { upstreamNodeId: cable.fromNodeId } });
      await recountPorts(tenantId, [cable.fromNodeId]);
    }
  }
  return cable;
};

export const removeFiberCable = async (tenantId: Types.ObjectId, cableId: string) => {
  const cable = await FiberSegment.findOneAndDelete({ _id: objectId(cableId, 'a cable'), tenantId });
  if (!cable) throw new PlantError('Cable not found', 404);
  await FiberNode.updateMany({ tenantId }, { $pull: { splices: { $or: [{ fromCableId: cable._id }, { toCableId: cable._id }] } } } as any);
  return cable;
};

/** Boxes and customers must not be left pointing at an OLT or port that is gone. */
export const assertOltFree = async (tenantId: Types.ObjectId, oltId: any) => {
  const ports = await PONPort.find({ tenantId, oltId }).distinct('_id');
  const boxes = await FiberNode.countDocuments({ tenantId, $or: [{ oltId }, { ponPortId: { $in: ports } }] });
  const cables = await FiberSegment.countDocuments({ tenantId, fromOltId: oltId });
  if (boxes || cables) throw new PlantError(`This OLT still feeds ${boxes} boxes and ${cables} cables on the map. Move them first.`, 409);
};
export const assertPonFree = async (tenantId: Types.ObjectId, ponPortId: any) => {
  const boxes = await FiberNode.countDocuments({ tenantId, ponPortId });
  if (boxes) throw new PlantError(`This PON port still feeds ${boxes} boxes on the map. Move them first.`, 409);
};

/** Puts a customer on a port of a FAT box. The splitter, PON port and OLT follow from the box. */
export const linkCustomerToBox = async (tenantId: Types.ObjectId, body: any) => {
  const customer = await Customer.findOne({ _id: objectId(body.customerId, 'a customer'), tenantId });
  if (!customer) throw new PlantError('Customer not found', 404);
  const before: any = customer.fiberDropInfo || {};
  const oldBox = boxOfCustomer(customer);
  const network = await FiberNetwork.load(tenantId);
  const boxId = link(body.fatBoxId, 'a FAT box') || null;
  const port = wholeNumber(body.fatPortNumber || undefined, 'The port', 1024);

  let splitterId = link(body.splitterId, 'a splitter') || undefined;
  let ponPortId = link(body.ponPortId, 'a PON port') || undefined;
  let oltId = link(body.oltId, 'an OLT') || undefined;
  if (splitterId && !network.nodes.has(String(splitterId))) throw new PlantError('Splitter not found', 404);
  if (ponPortId && !network.pons.has(String(ponPortId))) throw new PlantError('PON port not found', 404);
  if (oltId && !network.olts.has(String(oltId))) throw new PlantError('OLT not found', 404);
  if (boxId) {
    const box = network.nodes.get(String(boxId));
    if (!box) throw new PlantError('FAT box not found', 404);
    if (port && box.totalCapacity && port > box.totalCapacity) throw new PlantError(`${box.name} has only ${box.totalCapacity} ports.`);
    if (port) {
      const taken = await Customer.findOne({
        tenantId,
        _id: { $ne: customer._id },
        status: { $ne: 'churned' },
        'fiberDropInfo.fatPortNumber': port,
        $or: [{ 'fiberDropInfo.fatBoxId': boxId }, { 'fiberDropInfo.fatBoxNodeId': boxId }],
      }).select('fullName').lean();
      if (taken) throw new PlantError(`Port ${port} of ${box.name} is already used by ${taken.fullName}.`, 409);
    }
    const path = network.pathUp(String(boxId));
    splitterId = path.steps.find((s) => String(s.node.type).includes('SPLITTER'))?.node._id || splitterId;
    ponPortId = path.pon?._id || ponPortId;
    oltId = path.olt?._id || oltId;
  }
  // The OLT itself knows best on which port the router hangs
  const router: any = await Device.findOne({ tenantId, $or: [{ _id: customer.assignedDeviceId }, { customerId: customer._id }] }).select('ponPortId oltId').lean();
  ponPortId ||= router?.ponPortId;
  oltId ||= router?.oltId;

  customer.fiberDropInfo = {
    fatBoxId: boxId || undefined,
    fatPortNumber: boxId ? port : undefined,
    splitterId: splitterId as any,
    ponPortId: ponPortId as any,
    oltId: oltId as any,
    dropCableLengthMeters: metres(body.dropCableLengthMeters, 'The drop cable'),
  };
  await customer.save();
  await recountPorts(tenantId, [oldBox, boxId], [before.ponPortId, ponPortId]);
  const differs = router?.ponPortId && ponPortId && String(router.ponPortId) !== String(ponPortId);
  return { customer, warning: differs ? 'The OLT sees this router on another PON port than this box. Check the box.' : undefined };
};

/** One box with its ports: who is on each, what is free, and the way up to the OLT. */
export const boxDetails = async (tenantId: Types.ObjectId, nodeId: string) => {
  const network = await FiberNetwork.load(tenantId);
  const node = network.nodes.get(String(objectId(nodeId, 'a box')));
  if (!node) throw new PlantError('Box not found', 404);
  const path = network.pathUp(nodeId);
  const customers: any[] = await Customer.find({ tenantId, $or: [{ 'fiberDropInfo.fatBoxId': node._id }, { 'fiberDropInfo.fatBoxNodeId': node._id }] })
    .select('fullName accountNumber phone status fiberDropInfo assignedDeviceId')
    .populate('assignedDeviceId', 'serialNumber status currentRxPowerDbm')
    .lean();
  const boxes = (network.children.get(nodeId) || []).map((child) => network.nodes.get(child));
  const used = new Set<number>(
    [...customers.map((c) => c.fiberDropInfo?.fatPortNumber ?? c.fiberDropInfo?.portNumber), ...boxes.map((b) => b.upstreamPortNumber)].filter(Boolean)
  );
  const ports = Math.min(Number(node.totalCapacity) || 0, 1024);
  return {
    node,
    splitterRatio: network.splitterRatio(node) || null,
    path: path.steps.slice(1).map((s) => s.node.name).concat(path.pon ? [`PON ${path.pon.portIdentifier}`] : [], path.olt ? [path.olt.name] : []),
    connected: path.complete,
    freePorts: Array.from({ length: ports }, (_, i) => i + 1).filter((port) => !used.has(port)),
    boxes: boxes.map((b) => ({ id: String(b._id), name: b.name, code: b.nodeCode, port: b.upstreamPortNumber ?? null })),
    customers: customers.map((c) => ({
      id: String(c._id),
      name: c.fullName,
      accountNumber: c.accountNumber,
      phone: c.phone,
      port: c.fiberDropInfo?.fatPortNumber ?? c.fiberDropInfo?.portNumber ?? null,
      dropCableLengthMeters: c.fiberDropInfo?.dropCableLengthMeters ?? null,
      deviceId: c.assignedDeviceId ? String(c.assignedDeviceId._id) : null,
      online: c.assignedDeviceId ? c.assignedDeviceId.status === 'online' : null,
      rxPowerDbm: c.assignedDeviceId?.currentRxPowerDbm ?? null,
    })),
  };
};
