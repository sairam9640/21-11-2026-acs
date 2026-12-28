import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import mongoose from 'mongoose';
import { Customer } from '../src/models/Customer.js';
import { Device } from '../src/models/Device.js';
import { FiberNode, OLT, PONPort } from '../src/models/FiberTopology.js';
import { FiberNetwork } from '../src/services/fiberNetwork.js';
import { FiberGisService } from '../src/services/fiberGisService.js';
import { boxDetails, linkCustomerToBox, removeFiberCable, removeFiberNode, saveFiberCable, saveFiberNode } from '../src/services/fiberPlant.js';

/** OLT - joint box - splitter 1:8 - FAT A (2 customers), FAT B (2 customers) */
describe('Fibre map', () => {
  const tenantId = new mongoose.Types.ObjectId();
  const other = new mongoose.Types.ObjectId();
  let olt: any, pon: any, joint: any, splitter: any, fatA: any, fatB: any;
  const people: any[] = [];
  const at = (n: number) => ({ location: { lat: 17.4 + n / 1000, lng: 78.4 } });

  beforeAll(async () => {
    await mongoose.connect(process.env.MONGODB_URI!);
    olt = await OLT.create({ tenantId, name: 'Main OLT', code: 'OLT-1', vendor: 'ZTE', modelName: 'C320', ipAddress: '10.1.1.1', location: { name: 'x', lat: 17.4, lng: 78.4, address: 'Office' } });
    pon = await PONPort.create({ tenantId, oltId: olt._id, slotNumber: 1, portNumber: 1, portIdentifier: '1/1' });
    joint = await saveFiberNode(tenantId, { nodeCode: 'jb-1', name: 'Joint', type: 'JOINT_BOX', ponPortId: String(pon._id), ...at(1) });
    // The old form sent the split inside the type; it was refused and nobody was told
    splitter = await saveFiberNode(tenantId, { nodeCode: 'SPL-1', name: 'Splitter', type: 'SPLITTER_1X8', upstreamNodeId: String(joint._id), ...at(2) });
    fatA = await saveFiberNode(tenantId, { nodeCode: 'FAT-A', name: 'Box A', type: 'FAT_NAP_BOX', totalCapacity: 8, ...at(3) });
    fatB = await saveFiberNode(tenantId, { nodeCode: 'FAT-B', name: 'Box B', type: 'FAT_NAP_BOX', totalCapacity: 8, upstreamNodeId: String(splitter._id), upstreamPortNumber: 2, ...at(4) });
    for (let i = 1; i <= 4; i++) {
      const customer: any = await Customer.create({ tenantId, accountNumber: `F-${i}`, serviceId: `FS-${i}`, fullName: `Person ${i}`, phone: `900000000${i}`, status: 'active', address: { street: 's', area: 'East', city: 'c', pincode: '500001' }, servicePlan: { name: 'P', monthlyFee: 500, downloadSpeedMbps: 50, uploadSpeedMbps: 50 } });
      const device: any = await Device.create({ tenantId, deviceIdStr: `FD-${i}`, serialNumber: `FSER${i}`, macAddress: `AA:00:00:00:00:0${i}`, status: 'online', customerId: customer._id });
      await Customer.updateOne({ _id: customer._id }, { assignedDeviceId: device._id });
      people.push({ customer, device });
    }
  });
  afterAll(async () => {
    await mongoose.disconnect();
  });

  it('saves a splitter, and drawing a cable connects the box', async () => {
    expect(splitter.type).toBe('PRIMARY_SPLITTER');
    expect(splitter.splitterRatio).toBe(8);
    const cable = await saveFiberCable(tenantId, { cableCode: 'CAB-A', name: 'To A', totalCores: 12, fromNodeId: String(splitter._id), toNodeId: String(fatA._id), coordinates: [at(2).location, at(3).location] });
    expect(cable.lengthMeters).toBeGreaterThan(100);
    expect(String((await FiberNode.findById(fatA._id))!.upstreamNodeId)).toBe(String(splitter._id));
  });

  it('puts customers on ports, fills in the path, and refuses a port twice', async () => {
    for (const [i, box, port] of [[0, fatA, 1], [1, fatA, 2], [2, fatB, 1], [3, fatB, 2]] as const) {
      const { customer } = await linkCustomerToBox(tenantId, { customerId: String(people[i].customer._id), fatBoxId: String(box._id), fatPortNumber: port, dropCableLengthMeters: 40 });
      expect(String(customer.fiberDropInfo!.oltId)).toBe(String(olt._id));
      expect(String(customer.fiberDropInfo!.splitterId)).toBe(String(splitter._id));
    }
    const twice = { customerId: String(people[1].customer._id), fatBoxId: String(fatA._id) };
    await expect(linkCustomerToBox(tenantId, { ...twice, fatPortNumber: 1 })).rejects.toThrow(/already used by Person 1/);
    await expect(linkCustomerToBox(tenantId, { ...twice, fatPortNumber: 9 })).rejects.toThrow(/only 8 ports/);
    expect((await FiberNode.findById(fatA._id))!.usedCapacity).toBe(2);
    const details = await boxDetails(tenantId, String(fatA._id));
    expect(details.freePorts).toEqual([3, 4, 5, 6, 7, 8]);
    expect(details.path).toEqual(['Splitter', 'Joint', 'PON 1/1', 'Main OLT']);
  });

  it('frees the old port when a customer moves', async () => {
    const customerId = String(people[1].customer._id);
    await linkCustomerToBox(tenantId, { customerId, fatBoxId: String(fatB._id), fatPortNumber: 5 });
    expect((await FiberNode.findById(fatA._id))!.usedCapacity).toBe(1);
    expect((await FiberNode.findById(fatB._id))!.usedCapacity).toBe(3);
    await linkCustomerToBox(tenantId, { customerId, fatBoxId: String(fatA._id), fatPortNumber: 2 });
  });

  it('counts only the customers behind the fault', async () => {
    const hit = async (type: any, id: any) => (await FiberGisService.calculateFaultImpact(String(tenantId), type, String(id))).totalImpactedCustomers;
    const cable = (await FiberNetwork.load(tenantId)).cables[0];
    expect(await hit('FIBER_SEGMENT', cable._id)).toBe(2);
    expect(await hit('FIBER_NODE', fatB._id)).toBe(2);
    expect(await hit('FIBER_NODE', joint._id)).toBe(4);
    expect(await hit('PON_PORT', pon._id)).toBe(4);
    expect(await hit('OLT', olt._id)).toBe(4);
    await expect(hit('FIBER_NODE', new mongoose.Types.ObjectId())).rejects.toThrow(/not on your fibre map/);
    await expect(FiberGisService.calculateFaultImpact(String(other), 'OLT', String(olt._id))).rejects.toThrow();
  });

  it('traces the way up through every box in order', async () => {
    const trace = await FiberGisService.traceElement(String(tenantId), 'F-1');
    expect(trace.isFullyLinked).toBe(true);
    expect(trace.pathNodes.map((n) => n.nodeCode).filter((c) => /FAT|SPL|JB|OLT|PON/.test(c))).toEqual(['FAT-A', 'SPL-1', 'JB-1', 'PON-1/1', 'OLT-1']);
    const lats = trace.polylineCoordinates.map((p) => p.lat);
    expect(lats).toEqual([...lats].sort((a, b) => b - a));
    // Typed text is searched as it is, not as a pattern
    await expect(FiberGisService.traceElement(String(tenantId), '.*')).rejects.toThrow(/Nothing found/);
  });

  it('points to the cable when one box is dark, and to the joint when all are', async () => {
    const off = (i: number, offlineReason?: string) => Device.updateOne({ _id: people[i].device._id }, { status: 'offline', offlineReason });
    const network = await FiberNetwork.load(tenantId);
    await off(0, 'OPTICAL_LOS');
    expect(await network.suspectedFaults()).toHaveLength(0);
    await off(1, 'OPTICAL_LOS');
    let [fault, ...more] = await network.suspectedFaults();
    expect(more).toHaveLength(0);
    expect(fault).toMatchObject({ nodeCode: 'FAT-A', kind: 'fibre', cableCode: 'CAB-A', offline: 2 });
    await off(2, 'DYING_GASP');
    await off(3, 'DYING_GASP');
    [fault, ...more] = await network.suspectedFaults();
    expect(more).toHaveLength(0);
    expect(fault.nodeCode).toBe('JB-1');
  });

  it('changes only what was sent, and never makes a loop', async () => {
    const saved: any = await saveFiberNode(tenantId, { status: 'fault' }, String(fatB._id));
    expect(saved).toMatchObject({ status: 'fault', name: 'Box B', upstreamPortNumber: 2, totalCapacity: 8 });
    expect(String(saved.upstreamNodeId)).toBe(String(splitter._id));
    await expect(saveFiberNode(tenantId, { upstreamNodeId: String(fatB._id) }, String(joint._id))).rejects.toThrow(/fed by this box/);
    await expect(saveFiberNode(tenantId, { upstreamNodeId: String(splitter._id), upstreamPortNumber: 2 }, String(fatA._id))).rejects.toThrow(/already used/);
    await expect(saveFiberNode(other, { name: 'x' }, String(fatA._id))).rejects.toThrow(/not found/);
    await expect(saveFiberNode(other, { nodeCode: 'Z', name: 'Z', upstreamNodeId: String(fatA._id) })).rejects.toThrow(/not found/);
  });

  it('keeps boxes that are still in use', async () => {
    await expect(removeFiberNode(tenantId, String(fatA._id))).rejects.toThrow(/2 customers, 1 cables/);
    const cable = (await FiberNetwork.load(tenantId)).cables[0];
    await expect(removeFiberCable(other, String(cable._id))).rejects.toThrow(/not found/);
    await removeFiberCable(tenantId, String(cable._id));
    const spare: any = await saveFiberNode(tenantId, { nodeCode: 'SPARE', name: 'Spare', upstreamNodeId: String(splitter._id) });
    expect((await FiberNode.findById(splitter._id))!.usedCapacity).toBe(3);
    await removeFiberNode(tenantId, String(spare._id));
    expect((await FiberNode.findById(splitter._id))!.usedCapacity).toBe(2);
  });
});
