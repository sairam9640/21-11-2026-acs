import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import mongoose from 'mongoose';
import { Customer } from '../src/models/Customer.js';
import { Device } from '../src/models/Device.js';
import { Incident } from '../src/models/Incident.js';
import { NetworkAlarm } from '../src/models/NetworkAlarm.js';
import { SnmpTarget } from '../src/models/SnmpTarget.js';
import { Tenant } from '../src/models/Tenant.js';
import { NetworkAlarms } from '../src/services/networkAlarms.js';
import { WhatsAppService } from '../src/services/whatsAppService.js';

describe('Network alarms', () => {
  const MIN = 60_000;
  const start = Date.now();
  const at = (minutes: number) => new Date(start + minutes * MIN);
  const booted = start - 60 * MIN;
  const messages: Array<{ phone: string; text: string }> = [];
  let connected = true;
  let tenant: any;
  let olt: any;
  const routers: any[] = [];
  const run = (minute: number, since = booted) => NetworkAlarms.run(at(minute), since);
  const turn = (list: any[], status: string, minute: number, offlineReason: string | null = null) =>
    Device.updateMany({ _id: { $in: list.map((r) => r._id) } }, { $set: { status, offlineReason, lastStatusChangeAt: at(minute) } });
  const poll = (minute: number, onus?: any[]) =>
    SnmpTarget.updateOne({ _id: olt._id }, { $set: { status: 'online', lastSuccessfulPollAt: at(minute), ...(onus ? { onuOpticalSnapshot: onus } : {}) } });

  beforeAll(async () => {
    await mongoose.connect(process.env.MONGODB_URI!);
    vi.spyOn(WhatsAppService, 'sendFromOperator').mockImplementation(async (_t, phone, text) => {
      if (!connected) return { success: false, messageId: '', error: 'WhatsApp is not connected.' };
      messages.push({ phone, text });
      return { success: true, messageId: 'm' };
    });
    await Tenant.updateMany({}, { $set: { status: 'archived' } });
    const n = Date.now();
    tenant = await Tenant.create({ name: 'Alarm ISP', slug: `alarm${n}`, subdomain: `alarm${n}.x`, operatorKey: `k${n}`, owner: { name: 'O', email: 'o@x.in', phone: '9000000001' } });
    olt = await SnmpTarget.create({ tenantId: tenant._id, name: 'Main OLT', ipAddress: '10.0.0.1', agentToken: 't', enabled: true, status: 'online', lastSuccessfulPollAt: at(0) });
    for (let i = 0; i < 20; i++) {
      const customer: any = await Customer.create({ tenantId: tenant._id, accountNumber: `N${i}`, serviceId: `N${i}`, fullName: `C ${i}`, phone: `98765432${10 + i}`, status: 'active', address: { street: 's', area: i < 8 ? 'East' : 'West', city: 'c', pincode: '5' }, servicePlan: { name: 'P', monthlyFee: 1, downloadSpeedMbps: 1, uploadSpeedMbps: 1 } });
      routers.push(await Device.create({ tenantId: tenant._id, deviceIdStr: `N${i}`, serialNumber: `NSER${1000 + i}`, macAddress: `AA:00:00:00:01:${10 + i}`, status: 'online', customerId: customer._id }));
    }
  });
  beforeEach(() => {
    messages.length = 0;
    connected = true;
  });
  afterAll(async () => {
    vi.restoreAllMocks();
    await mongoose.disconnect();
  });

  it('says nothing while all is well', async () => {
    await run(1);
    expect(messages).toHaveLength(0);
  });

  it('tells the office once when an OLT stops, tries again when WhatsApp is off, and tells when it is back', async () => {
    await SnmpTarget.updateOne({ _id: olt._id }, { status: 'offline' });
    await run(2);
    expect(await NetworkAlarm.countDocuments({ tenantId: tenant._id })).toBe(0); // one lost answer
    connected = false;
    await run(4);
    const alarm = (await NetworkAlarm.findOne({ tenantId: tenant._id }))!;
    expect(alarm).toMatchObject({ kind: 'OLT_DOWN', status: 'open', sendProblem: 'WhatsApp is not connected.' });
    expect((await Incident.findById(alarm.incidentId))!.status).toBe('open');
    connected = true;
    await run(5);
    await run(6);
    expect(messages).toHaveLength(1);
    expect(messages[0].phone).toBe('9000000001');
    expect(messages[0].text).toContain('Main OLT (10.0.0.1)');
    await poll(7);
    await run(7);
    expect((await NetworkAlarm.findById(alarm._id))!.status).toBe('open'); // must stay up for two minutes
    await poll(10);
    await run(10);
    expect(messages).toHaveLength(2);
    expect(messages[1].text).toContain('works again');
    expect((await Incident.findById(alarm.incidentId))!.status).toBe('resolved');
    await run(11);
    expect(messages).toHaveLength(2);
  });

  it('warns about an OLT that was added but never answered', async () => {
    const wrong = await SnmpTarget.create({ tenantId: tenant._id, name: 'New OLT', ipAddress: '10.0.0.9', agentToken: 't2', enabled: true, status: 'pending' });
    await run(20);
    expect(messages[0].text).toContain('has never answered');
    await SnmpTarget.deleteOne({ _id: wrong._id });
    await run(21);
    expect(await NetworkAlarm.countDocuments({ tenantId: tenant._id, status: 'open' })).toBe(0);
    expect(messages).toHaveLength(1); // removed, so there is no "works again"
  });

  it('finds one area that went off together, and tells the end', async () => {
    await poll(30);
    const east = routers.slice(0, 8);
    await turn(east.slice(0, 4), 'offline', 30);
    await run(30);
    expect(messages).toHaveLength(0); // four single customers
    await turn(east, 'offline', 31, 'OPTICAL_LOS');
    await run(31);
    expect(messages).toHaveLength(1);
    expect(messages[0].text).toContain('Fibre cut at East: 8 routers');
    const alarm = (await NetworkAlarm.findOne({ tenantId: tenant._id, status: 'open' }))!;
    expect(alarm).toMatchObject({ kind: 'AREA_DOWN', cause: 'fibre', affected: 8 });
    expect((await Incident.findById(alarm.incidentId))!.category).toBe('FIBER_CUT');
    await turn(east.slice(0, 6), 'online', 40);
    await poll(40);
    await run(40);
    await run(43);
    expect(messages).toHaveLength(2);
    await turn(east, 'online', 44);
  });

  it('ignores routers that have been off for long, and a restart of this server', async () => {
    await poll(100);
    await turn(routers.slice(8, 16), 'offline', 60, null);
    await run(100);
    expect(messages).toHaveLength(0);
    await turn(routers.slice(8, 16), 'offline', 99, null);
    await run(100, at(95).getTime());
    expect(messages).toHaveLength(0);
    await turn(routers, 'online', 101);
  });

  it('hears from the OLT itself that a port lost power, before the routers are missed', async () => {
    const onus = (status: string) => routers.slice(0, 7).map((r) => ({ serialNumber: r.serialNumber, ponPort: '1/2', status, onuIndex: r.serialNumber }));
    await poll(200, onus('online'));
    await run(200);
    await poll(201, onus('dying_gasp'));
    await run(201);
    expect(messages).toHaveLength(1);
    expect(messages[0].text).toContain('Power cut at Main OLT, PON 1/2: 7 routers');
    await poll(204, onus('online'));
    await run(204);
    await poll(207);
    await run(207);
    expect(messages).toHaveLength(2);
  });

  it('calls it the main line when nearly everybody is off, and never writes to customers then', async () => {
    await Tenant.updateOne({ _id: tenant._id }, { 'alarms.tellCustomers': true, 'alarms.phones': ['9111111111', '9222222222'] });
    await poll(300, []);
    await turn(routers, 'offline', 300);
    await run(300);
    await run(315);
    expect(messages.map((m) => m.phone)).toEqual(['9111111111', '9222222222']);
    expect(messages[0].text).toContain('Check the main internet line');
    await turn(routers, 'online', 316);
    await poll(316);
    await run(316);
    await poll(319);
    await run(319);
    expect(messages).toHaveLength(4);
  });

  it('tells the customers of a cut only after ten minutes, each once', async () => {
    await poll(400);
    await turn(routers.slice(0, 8), 'offline', 400, 'OPTICAL_LOS');
    await run(400);
    messages.length = 0;
    await poll(411);
    await run(411);
    await run(412);
    expect(messages).toHaveLength(8);
    expect(new Set(messages.map((m) => m.phone)).size).toBe(8);
    messages.length = 0;
    await turn(routers.slice(0, 8), 'online', 413);
    await poll(413);
    await run(413);
    await run(416);
    await run(417);
    expect(messages.filter((m) => m.text.includes('The line is repaired'))).toHaveLength(8);
  });
});
