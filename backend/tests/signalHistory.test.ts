import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import mongoose from 'mongoose';
import { Customer } from '../src/models/Customer.js';
import { Device } from '../src/models/Device.js';
import { FiberNode, FiberSegment, OLT, PONPort } from '../src/models/FiberTopology.js';
import { SignalDay } from '../src/models/SignalDay.js';
import { Tenant } from '../src/models/Tenant.js';
import { GisAutoDiscoveryService } from '../src/services/gisAutoDiscoveryService.js';
import { OpticalBudgetService } from '../src/services/opticalBudgetService.js';
import { SignalHistory } from '../src/services/signalHistory.js';

describe('Signal over months, and light at every step', () => {
  let tenant: any;
  let other: any;
  let router: any;
  let quiet: any;
  let customer: any;
  const n = Date.now();
  const now = new Date();
  const dayBack = (d: number) => new Date(now.getTime() - d * 86_400_000);
  const makeTenant = (slug: string) => Tenant.create({ name: slug, slug, subdomain: `${slug}.x`, operatorKey: slug, status: 'active', owner: { name: 'O', email: 'o@x.in', phone: '9000000002' } } as any);
  const makeRouter = (tenantId: any, serialNumber: string, more: any = {}) =>
    Device.create({ tenantId, serialNumber, macAddress: serialNumber, manufacturer: 'M', modelName: 'X', oui: '001122', productClass: 'X', status: 'online', lastInform: now, currentRxPowerDbm: -20, ...more } as any);

  beforeAll(async () => {
    await mongoose.connect(process.env.MONGODB_URI!);
    await SignalDay.init();
    tenant = await makeTenant(`sig${n}`);
    other = await makeTenant(`oth${n}`);
    router = await makeRouter(tenant._id, `A${n}`);
    quiet = await makeRouter(tenant._id, `B${n}`, { status: 'offline', offlineReason: 'DYING_GASP', lastStatusChangeAt: dayBack(1) });
    const olt: any = await OLT.create({ tenantId: tenant._id, name: 'Head', code: 'H', ipAddress: '10.9.9.9', totalPonPorts: 8, location: { name: 'x', lat: 17, lng: 78, address: 'x' } } as any);
    const pon: any = await PONPort.create({ tenantId: tenant._id, oltId: olt._id, portIdentifier: '0/1', txPowerDbm: 5 } as any);
    const at = (lat: number) => ({ lat, lng: 78, address: 'x' });
    const splitter: any = await FiberNode.create({ tenantId: tenant._id, nodeCode: 'S', name: 'Split', type: 'PRIMARY_SPLITTER', splitterRatio: 8, totalCapacity: 8, oltId: olt._id, ponPortId: pon._id, location: at(17.01) } as any);
    const box: any = await FiberNode.create({ tenantId: tenant._id, nodeCode: 'F', name: 'Box', type: 'FAT_NAP_BOX', totalCapacity: 8, upstreamNodeId: splitter._id, location: at(17.02) } as any);
    await FiberNode.create({ tenantId: tenant._id, nodeCode: 'P', name: 'Pole', type: 'POLE', location: at(17.03) } as any);
    await FiberSegment.create({ tenantId: tenant._id, cableCode: 'C1', name: 'c1', category: 'FEEDER', totalCores: 12, lengthMeters: 1000, fromOltId: olt._id, toNodeId: splitter._id } as any);
    await FiberSegment.create({ tenantId: tenant._id, cableCode: 'C2', name: 'c2', category: 'DISTRIBUTION', totalCores: 12, lengthMeters: 1000, fromNodeId: splitter._id, toNodeId: box._id } as any);
    const make = (k: string, device: any) =>
      Customer.create({ tenantId: tenant._id, accountNumber: k, serviceId: k, fullName: `Name ${k}`, phone: '9876543210', status: 'active', assignedDeviceId: device._id, address: { street: 's', area: 'a', city: 'c', pincode: '5' }, servicePlan: { name: 'P', monthlyFee: 500, downloadSpeedMbps: 1, uploadSpeedMbps: 1 }, fiberDropInfo: { fatBoxId: box._id, dropCableLengthMeters: 100 } } as any);
    customer = await make('one', router);
    await make('two', quiet);
  });
  afterAll(() => mongoose.disconnect());

  it('keeps one record a day with the average, the worst and the best', async () => {
    await SignalHistory.sample(now);
    await Device.updateOne({ _id: router._id }, { currentRxPowerDbm: -22 });
    await SignalHistory.sample(now);
    const days = await SignalHistory.days(tenant._id, router._id, 30, now);
    expect(days).toHaveLength(1);
    expect(days[0]).toMatchObject({ average: -21, worst: -22, best: -20 });
    // A router that is off keeps its last value in the record; that is not a reading of today
    expect(await SignalHistory.days(tenant._id, quiet._id, 30, now)).toHaveLength(0);
    expect(await SignalHistory.days(other._id, router._id, 30, now)).toHaveLength(0);
  });

  it('names lines that get weaker, only for their own operator', async () => {
    const steady = await makeRouter(tenant._id, `C${n}`);
    await SignalHistory.sample(now);
    for (const d of [6, 7, 8, 9]) {
      const day = new Date(dayBack(d).getTime() + 5.5 * 3_600_000).toISOString().slice(0, 10);
      await SignalDay.create({ tenantId: tenant._id, deviceId: router._id, day, readings: 2, sum: -36, worst: -18, best: -18, at: dayBack(d) });
      await SignalDay.create({ tenantId: tenant._id, deviceId: steady._id, day, readings: 1, sum: -20, worst: -20, best: -20, at: dayBack(d) });
    }
    const list = await SignalHistory.falling(tenant._id, 2, now);
    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({ deviceId: String(router._id), before: -18, customerName: 'Name one' });
    expect(list[0].drop).toBeGreaterThan(3);
    expect(await SignalHistory.falling(other._id, 2, now)).toEqual([]);
  });

  it('shows the light at the splitter, the box and the house, the same as the customer sum', async () => {
    const map: any = await GisAutoDiscoveryService.syncAndBuildTopology(String(tenant._id), false);
    expect(map.lightTree).toHaveLength(1);
    const [port] = map.lightTree;
    expect(port).toMatchObject({ olt: 'Head', port: '0/1', launch: 5, launchKnown: true });
    // The pole feeds nothing, so it is not a branch
    expect(port.boxes).toHaveLength(1);
    const split = port.boxes[0];
    // 5 - 10.5 split - 0.35 for one km - one joint - one connector
    expect(split.expected).toBeCloseTo(5 - 10.5 - 0.35 - 0.1 - 0.3, 1);
    expect(split).toMatchObject({ ratio: 8, total: 2, off: 1 });
    const [box] = split.boxes;
    expect(box.expected).toBeLessThan(split.expected);
    const one = box.routers.find((r: any) => r.name === 'Name one');
    const sum = await OpticalBudgetService.calculateCustomerOpticalBudget(tenant._id, customer._id);
    expect(one.expected).toBe(sum.expectedRxPowerDbm);
    expect(one.delta).toBe(sum.deltaDb);
    expect(one.verdict).toBe('EXTRA_LOSS');
  });

  it('tells a power cut from a fibre cut, and since when', async () => {
    const read = async () => ((await GisAutoDiscoveryService.syncAndBuildTopology(String(tenant._id), false)) as any).onts.find((o: any) => o.id === String(quiet._id));
    expect(await read()).toMatchObject({ status: 'offline', why: 'power' });
    expect(new Date((await read()).since).getTime()).toBe(dayBack(1).getTime());
    await Device.updateOne({ _id: quiet._id }, { offlineReason: 'OPTICAL_LOS' });
    expect((await read()).why).toBe('fibre');
    await Device.updateOne({ _id: quiet._id }, { offlineReason: null });
    expect((await read()).why).toBeNull();
  });
});
