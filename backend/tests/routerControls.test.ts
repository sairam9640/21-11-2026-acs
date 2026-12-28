import { beforeEach, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import mongoose from 'mongoose';
import { app } from '../src/index.js';
import { generateToken } from '../src/middleware/auth.js';
import { Tenant } from '../src/models/Tenant.js';
import { User } from '../src/models/User.js';
import { Customer } from '../src/models/Customer.js';
import { Device } from '../src/models/Device.js';
import { DeviceCommand } from '../src/models/DeviceCommand.js';
import { NetworkAlarm } from '../src/models/NetworkAlarm.js';
import { TechnicianJob } from '../src/models/TechnicianJob.js';
import { Ticket } from '../src/models/Ticket.js';
import { UsageDay } from '../src/models/UsageDay.js';
import { SupportedParameterCache } from '../src/models/SupportedParameterCache.js';
import { NetworkAlarms } from '../src/services/networkAlarms.js';
import { RouterOff } from '../src/services/routerOff.js';
import { isQuietNow, RouterTimers } from '../src/services/routerTimers.js';
import { readCounters, usedBetween } from '../src/services/usageHistory.js';
import { madeUp } from './helpers/madeUp.js';
import { FakeRouter, tr098, tr181 } from './helpers/fakeRouter.js';

const LIST = 'Device.Hosts.AccessControl.';
const PHONE = 'AA:00:00:00:00:01';
/** A time of day in India, on Monday 2026-12-28 */
const at = (time: string, day = '2026-12-28') => new Date(`${day}T${time}:00+05:30`);

describe('Blocking, times and data use on a simulated router', () => {
  let tenant: any;
  let device: any;
  let customer: any;
  let router: FakeRouter;
  let token = '';
  let customerToken = '';
  const call = (method: 'get' | 'post' | 'put' | 'delete', path: string, as = token) => request(app)[method](`/api/v1${path}`).set('Authorization', `Bearer ${as}`);
  const reload = async () => (device = await Device.findById(device._id));
  const fresh = async () => {
    await Device.updateOne({ _id: device._id }, { lastParameterSyncAt: new Date(Date.now() - 300_000) });
    await router.connect();
    await reload();
  };
  const start = async (values: Record<string, string>) => {
    router = new FakeRouter(app, 'ctlisp', 'CTL000000001', values);
    for (let i = 0; i < 3; i++) await router.connect();
    await reload();
  };

  beforeEach(async () => {
    await mongoose.connection.asPromise();
    vi.restoreAllMocks();
    await Promise.all([Tenant, User, Customer, Device, DeviceCommand, SupportedParameterCache, UsageDay, Ticket, TechnicianJob, NetworkAlarm].map((m: any) => m.deleteMany({})));
    tenant = await Tenant.create({ name: 'ctl', slug: 'ctlisp', subdomain: 'ctl.t.test', operatorKey: 'k-ctl', status: 'active', owner: { name: 'O', email: 'o@ctl.test', phone: '+919811111111' } } as any);
    const user = await User.create({ tenantId: tenant._id, email: 'a@ctl.test', phone: '+919800000001', fullName: 'A', role: 'operator_admin', status: 'active' } as any);
    token = generateToken({ userId: String(user._id), email: user.email, role: 'operator_admin', tenantId: String(tenant._id), permissions: [] });
    device = await Device.create({ tenantId: tenant._id, deviceIdStr: 'd-ctl', serialNumber: 'CTL000000001', manufacturer: 'SYROTECH', modelName: 'SY-GPON-2010', status: 'online' } as any);
    customer = await Customer.create({
      tenantId: tenant._id, accountNumber: 'C-1', serviceId: 'CS-1', fullName: 'C One', phone: '+919800000009', email: 'c@c.test', status: 'active',
      address: { street: '1', area: 'Nagar', city: 'Hyd', state: 'TS', pincode: '500001', coordinates: { lat: 17.4, lng: 78.5 } },
      servicePlan: { name: 'Basic', downloadSpeedMbps: 100, uploadSpeedMbps: 100, monthlyFee: 500, renewalDate: new Date() }, assignedDeviceId: device._id,
    } as any);
    await Device.updateOne({ _id: device._id }, { customerId: customer._id });
    const cu = await User.create({ tenantId: tenant._id, email: 'c@c.test', phone: '+919800000009', fullName: 'C One', role: 'customer', status: 'active', customerId: customer._id, accountNumber: 'C-1' } as any);
    customerToken = generateToken({ userId: String(cu._id), email: cu.email, role: 'customer', tenantId: String(tenant._id), permissions: [] });
  });

  it('counts only devices that are connected now', async () => {
    await start(tr181());
    expect([device.totalClientsConnected, device.lanHostCount, device.wifiClients24, device.lanClients]).toEqual([1, 1, 1, 0]);
    const home = await call('get', '/customer/home', customerToken);
    expect(home.status).toBe(200);
    expect(JSON.stringify(home.body)).toContain('"connectedDevicesCount":1');
    // The phone leaves
    router.values['Device.Hosts.Host.1.Active'] = '0';
    for (const k of Object.keys(router.values)) if (k.includes('AssociatedDevice.1.')) delete router.values[k];
    await fresh();
    expect(device.totalClientsConnected).toBe(0);
  });

  it('blocks one device and lets it in again', async () => {
    await start(tr181());
    router.addable[LIST] = { PhysAddress: '', AccessPolicy: 'Allow', Enable: '0' };
    expect((await call('post', `/operator/devices/${device._id}/block-client`).send({ mac: PHONE, block: true })).body.success).toBe(true);
    for (let i = 0; i < 3; i++) await router.connect();
    expect([router.values[`${LIST}1.PhysAddress`], router.values[`${LIST}1.AccessPolicy`], router.values[`${LIST}1.Enable`]]).toEqual([PHONE, 'Deny', 'true']);
    await fresh();
    expect(device.connectedClients.find((c: any) => c.mac === PHONE).isBlocked).toBe(true);
    expect((await DeviceCommand.findOne({ deviceId: device._id, action: 'BLOCK_CLIENT' }))!.status).toMatch(/success|verified/);

    expect((await call('post', '/customer/devices/block', customerToken).send({ mac: PHONE, block: false })).body.success).toBe(true);
    for (let i = 0; i < 2; i++) await router.connect();
    expect(router.values[`${LIST}1.Enable`]).toBe('false');
    // The same row is used the next time
    await fresh();
    await call('post', `/operator/devices/${device._id}/block-client`).send({ mac: PHONE, block: true });
    for (let i = 0; i < 2; i++) await router.connect();
    expect([router.values[`${LIST}1.Enable`], router.values[`${LIST}2.Enable`]]).toEqual(['true', undefined]);
  });

  it('says so when the router cannot block a device', async () => {
    await start(tr181());
    await call('post', `/operator/devices/${device._id}/block-client`).send({ mac: PHONE, block: true });
    for (let i = 0; i < 2; i++) await router.connect();
    await reload();
    expect(device.clientBlockRefused).toBe(true);
    expect((await DeviceCommand.findOne({ action: 'BLOCK_CLIENT' }))!.status).toBe('failed');
    expect((await call('post', `/operator/devices/${device._id}/block-client`).send({ mac: PHONE, block: true })).status).toBe(400);
    expect((await call('get', `/operator/devices/${device._id}/timers`)).body.timers.canBlock).toBe(false);
  });

  it('closes a Wi-Fi name at the chosen time and opens it again', async () => {
    const W = 'InternetGatewayDevice.LANDevice.1.WLANConfiguration.2.';
    await start(tr098({ [`${W}SSID`]: 'Kids', [`${W}Enable`]: '1', [`${W}Channel`]: '6' }));
    const put = (quiet: any[], as = customerToken) => call('put', '/customer/timers', as).send({ quiet, restart: { on: true, time: '03:00' } });
    expect((await put([{ kind: 'wifi', instance: 9, from: '21:00', to: '06:00', days: [1] }])).status).toBe(400);
    expect((await put([{ kind: 'device', mac: PHONE, from: '21:00', to: '06:00', days: [1] }])).body.error).toMatch(/cannot stop a single device/);
    vi.spyOn(RouterTimers, 'run').mockResolvedValueOnce();
    const saved = await put([{ kind: 'wifi', instance: 2, from: '21:00', to: '06:00', days: [1] }]);
    // The night restart is not the customer's to set
    expect(saved.body.timers).toMatchObject({ restart: { on: false }, quiet: [{ name: 'Kids', from: '21:00', closed: false }] });

    await RouterTimers.run(at('20:59'));
    expect(await DeviceCommand.countDocuments({ action: 'SET_WIFI_CONFIG' })).toBe(0);
    await RouterTimers.run(at('21:00'));
    for (let i = 0; i < 2; i++) await router.connect();
    expect(router.values[`${W}Enable`]).toBe('false');
    await RouterTimers.run(at('21:03'));
    await RouterTimers.run(at('23:00'));
    expect(await DeviceCommand.countDocuments({ action: 'SET_WIFI_CONFIG' })).toBe(1);
    // Taken away by the operator while closed: it must open, then it is forgotten
    vi.spyOn(RouterTimers, 'run').mockResolvedValueOnce();
    expect((await call('put', `/operator/devices/${device._id}/timers`).send({ quiet: [] })).body.timers.quiet).toEqual([]);
    await RouterTimers.run(at('23:10'));
    for (let i = 0; i < 2; i++) await router.connect();
    expect(router.values[`${W}Enable`]).toBe('true');
    await RouterTimers.run(at('23:12'));
    await reload();
    expect(device.timers.quiet).toEqual([]);
  });

  it('knows a time that runs over midnight', () => {
    const q = { from: '21:00', to: '06:00', days: [1] };
    expect(['21:00', '23:59'].map((t) => isQuietNow(q, at(t)))).toEqual([true, true]);
    expect([isQuietNow(q, at('05:59', '2026-12-29')), isQuietNow(q, at('06:00', '2026-12-29')), isQuietNow(q, at('05:00'))]).toEqual([true, false, false]);
  });

  it('restarts at night once, and never during a software update', async () => {
    await start(tr098());
    const waiting = () => DeviceCommand.countDocuments({ deviceId: device._id, action: 'REBOOT_DEVICE' });
    await RouterTimers.run(at('03:05'));
    expect(await waiting()).toBe(0);
    vi.spyOn(RouterTimers, 'run').mockResolvedValueOnce();
    await call('put', `/operator/devices/${device._id}/timers`).send({ restart: { on: true, time: '03:00' } });
    const update = await DeviceCommand.create({ tenantId: tenant._id, deviceId: device._id, action: 'FIRMWARE_UPGRADE', status: 'sending', requestedBy: { userId: new mongoose.Types.ObjectId(), role: 'x', email: 'x' } } as any);
    await RouterTimers.run(at('03:05'));
    expect(await waiting()).toBe(0);
    await update.deleteOne();
    await RouterTimers.run(at('04:30'));
    expect(await waiting()).toBe(0);
    await RouterTimers.run(at('03:06'));
    await RouterTimers.run(at('03:07'));
    expect(await waiting()).toBe(1);
  });

  it('adds up data use of the line and of each device', async () => {
    await start(tr181());
    await fresh();
    Object.assign(router.values, {
      'Device.PPP.Interface.1.Stats.BytesReceived': '6000000', 'Device.PPP.Interface.1.Stats.BytesSent': '700000', 'Device.PPP.Interface.1.LastChange': '1200',
      'Device.WiFi.AccessPoint.1.AssociatedDevice.1.Stats.BytesSent': '4001000', 'Device.WiFi.AccessPoint.1.AssociatedDevice.1.Stats.BytesReceived': '100500',
    });
    await fresh();
    const { use } = (await call('get', '/customer/data-use', customerToken)).body;
    expect(use.source).toBe('router');
    expect(use.days).toMatchObject([{ down: 5_000_000, up: 500_000 }]);
    expect(use.clients).toMatchObject([{ mac: PHONE, name: 'Phone', down: 4_000_000, up: 100_000 }]);
    expect((await call('get', `/operator/devices/${device._id}/data-use`)).body.use.days).toHaveLength(1);
  });

  it('handles counters that start again or run over', () => {
    expect(usedBetween({ down: 4_294_967_000, up: 10, uptime: 10 }, { down: 704, up: 20, uptime: 20 })).toEqual({ down: 1000, up: 10 });
    expect(usedBetween({ down: 9000, up: 10, uptime: 500 }, { down: 700, up: 5, uptime: 20 })).toEqual({ down: 700, up: 5 });
    const P = 'InternetGatewayDevice.WANDevice.1.WANConnectionDevice.1.WANPPPConnection.1.';
    expect(readCounters({ [`${P}Name`]: '1_TR069_R', [`${P}Stats.EthernetBytesReceived`]: '5', [`${P}Stats.EthernetBytesSent`]: '5' }).line).toBeUndefined();
  });

  it('uses a free Wi-Fi name for guests and refuses when there is none', async () => {
    const W = 'InternetGatewayDevice.LANDevice.1.WLANConfiguration.2.';
    await start(tr098());
    const add = () => call('post', `/operator/devices/${device._id}/wifi/ssid`).send({ ssid: 'Guests', password: madeUp('guest'), band: '2.4GHz' });
    expect((await add()).body.code).toBe('NO_FREE_WIFI_NAME');
    await start(tr098({ [`${W}SSID`]: 'SSID2', [`${W}Enable`]: '0', [`${W}Channel`]: '6', [`${W}BeaconType`]: 'None', [`${W}PreSharedKey.1.KeyPassphrase`]: '' }));
    await fresh();
    expect((await add()).body.success).toBe(true);
    for (let i = 0; i < 2; i++) await router.connect();
    expect([router.values[`${W}SSID`], router.values[`${W}Enable`], router.values[`${W}BeaconType`]]).toEqual(['Guests', 'true', '11i']);
    await fresh();
    expect((await call('delete', `/operator/devices/${device._id}/wifi/ssid/1`)).status).toBe(409);
    await call('delete', `/operator/devices/${device._id}/wifi/ssid/2`);
    for (let i = 0; i < 2; i++) await router.connect();
    expect(router.values[`${W}Enable`]).toBe('false');
  });

  it('acts on a router that stays off only as the ISP chose, and once', async () => {
    const sent: Array<[string, string]> = [];
    vi.spyOn(NetworkAlarms, 'send').mockImplementation(async (_t: any, phone: string, text: string) => { sent.push([phone, text]); return undefined; });
    const tech = await User.create({ tenantId: tenant._id, email: 't@ctl.test', phone: '+919800000005', fullName: 'T', role: 'technician', status: 'active' } as any);
    const now = at('12:00');
    const long = new Date(0);
    await Device.updateOne({ _id: device._id }, { status: 'offline', offlineReason: 'MISSED_PERIODIC_INFORM', lastStatusChangeAt: at('10:30') });
    await RouterOff.run(now, long);
    expect([sent.length, await Ticket.countDocuments()]).toEqual([0, 0]);

    const set = await call('put', '/operator/settings/operations').send({ alarms: { routerOff: { tellTechnician: true, makeTicket: true, afterMinutes: 60 } } });
    expect(set.body.success).toBe(true);
    expect((await call('get', '/operator/settings/operations')).body.alarms.routerOff).toEqual({ tellTechnician: true, makeTicket: true, tellCustomer: false, afterMinutes: 60 });
    await RouterOff.run(at('11:15'), long);
    await RouterOff.run(at('23:00'), long);
    expect(sent).toHaveLength(0);
    await RouterOff.run(now, now);
    expect(sent).toHaveLength(0);
    await RouterOff.run(now, long);
    await RouterOff.run(at('12:05'), long);
    expect(sent.map(([p]) => p)).toEqual(['+919800000005']);
    expect(sent[0][1]).toContain('C One');
    const ticket = await Ticket.findOne({ customerId: customer._id });
    expect([ticket!.status, String(ticket!.assignedToUserId)]).toEqual(['assigned', String(tech._id)]);

    // Back again: the automatic complaint closes by itself
    await Device.updateOne({ _id: device._id }, { status: 'online', lastStatusChangeAt: at('12:30') });
    await RouterOff.run(at('12:40'), long);
    expect((await Ticket.findById(ticket!._id))!.status).toBe('resolved');

    // A power cut is not the technician's work
    await Device.updateOne({ _id: device._id }, { status: 'offline', offlineReason: 'DYING_GASP', lastStatusChangeAt: at('13:00') });
    await RouterOff.run(at('15:00'), long);
    expect(sent).toHaveLength(1);
  });
});
