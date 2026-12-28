import { describe, expect, it, beforeEach } from 'vitest';
import mongoose from 'mongoose';
import request from 'supertest';
import { app } from '../src/index.js';
import { generateToken } from '../src/middleware/auth.js';
import { Tenant } from '../src/models/Tenant.js';
import { User } from '../src/models/User.js';
import { Customer } from '../src/models/Customer.js';
import { Device } from '../src/models/Device.js';
import { findProblems } from '../src/services/problemFinder.js';

const P = 'InternetGatewayDevice.WANDevice.1.WANConnectionDevice.1.WANPPPConnection.1';
const customer = { _id: 'c1', status: 'active', servicePlan: { endDate: new Date('2027-02-01') }, wanConfig: { connectionType: 'PPPoE', pppoeUsername: 'a@isp' } };
const device = { customerId: 'c1', status: 'online', currentRxPowerDbm: -19, lastInform: new Date(), wifi24: { ssid: 'Home', enabled: true, securityMode: 'WPA2-PSK' } };
const wan = { connectionType: 'PPPoE', cpeObjectPath: `${P}.` };
const good = { [`${P}.ConnectionStatus`]: 'Connected', [`${P}.ExternalIPAddress`]: '10.1.1.1', [`${P}.Username`]: 'a@isp' };
const base = { customer, device, liveness: { isOnline: true }, wan, raw: good, vlan: { router: 200, record: 200, result: 'match' }, now: new Date('2026-12-28') };
const cause = (over: any) => findProblems({ ...base, ...over }).cause;

describe('Find the problem', () => {
  it('finds nothing wrong when all is well', () => {
    const r = findProblems(base);
    expect(r.cause).toBeNull();
    expect(r.checks.every((c) => c.state === 'ok')).toBe(true);
  });
  it('names the cause a technician would look at first', () => {
    const down = { ...good, [`${P}.ConnectionStatus`]: 'Disconnected', [`${P}.ExternalIPAddress`]: '0.0.0.0' };
    expect(cause({ liveness: { isOnline: false, offlineReason: 'OPTICAL_LOS' }, raw: down })).toMatchObject({ id: 'router', code: 'no_light' });
    expect(cause({ device: { ...device, currentRxPowerDbm: -29.4 }, raw: down })).toMatchObject({ id: 'signal', code: 'weak', values: { rx: -29.4 } });
    expect(cause({ raw: { ...down, [`${P}.LastConnectionError`]: 'ERROR_AUTHENTICATION_FAILURE' } })).toMatchObject({ id: 'login', code: 'wrong_password' });
    expect(cause({ raw: { ...down, [`${P}.LastConnectionError`]: 'ERROR_ISP_TIME_OUT' }, vlan: { router: 100, record: 200, result: 'different' } })).toMatchObject({ id: 'vlan', values: { router: 100, record: 200 } });
    expect(cause({ raw: { ...good, [`${P}.Username`]: 'b@isp' } })).toMatchObject({ code: 'other_user' });
    expect(cause({ customer: { ...customer, status: 'suspended' }, raw: down })).toMatchObject({ id: 'account', code: 'suspended' });
    expect(cause({ device: undefined })).toMatchObject({ code: 'no_router' });
    expect(cause({ customer: { ...customer, servicePlan: { endDate: new Date('2026-12-20') } } })).toMatchObject({ state: 'warn', code: 'plan_over', values: { days: 8 } });
  });
  it('tells power, fibre, one house and a whole port apart', () => {
    const off = { liveness: { isOnline: false, offlineReason: 'MISSED_PERIODIC_INFORM', lastInformAgoSeconds: 600 } };
    const one = { name: 'OLT-1, PON 0/1', off: 1, total: 20 };
    expect(cause({ ...off, line: { seen: 'dying_gasp', group: one } })).toMatchObject({ id: 'router', code: 'no_power' });
    const cut = findProblems({ ...base, ...off, line: { seen: 'los', group: one } } as any);
    expect(cut.cause).toMatchObject({ id: 'router', code: 'no_light' });
    expect(cut.checks.find((c) => c.id === 'others')).toMatchObject({ state: 'ok', code: 'only_one', values: { working: 19 } });
    expect(cause({ ...off, line: { seen: 'online', group: one } })).toMatchObject({ code: 'silent_light_ok' });
    expect(cause({ ...off, line: { seen: 'los', group: { ...one, off: 18 } } })).toMatchObject({ id: 'others', code: 'many', values: { off: 18, total: 20 } });
    expect(cause({ ...off, line: { alarm: { cause: 'power', affected: 12, name: 'Nagar' } } })).toMatchObject({ code: 'area_power' });
    expect(cause({ ...off, line: { oltDown: 'OLT-1' } })).toMatchObject({ code: 'olt_down' });
    // The router works: what the OLT said a minute ago does not matter
    expect(cause({ line: { seen: 'los', group: { ...one, off: 18 } } })).toBeNull();
  });
  it('does not call an old reading a fact about now', () => {
    const c = findProblems({ ...base, liveness: { isOnline: false } }).checks;
    expect(c.find((x) => x.id === 'signal')).toMatchObject({ state: 'unknown', code: 'old_reading' });
    expect(c.find((x) => x.id === 'login')).toMatchObject({ state: 'unknown' });
  });
});

describe('Customer and router point at each other', () => {
  let token: string; let tenant: any;
  const person = (n: number) => ({
    tenantId: tenant._id, accountNumber: `L-${n}`, serviceId: `LS-${n}`, fullName: `L${n}`, phone: `+91980000003${n}`, email: `l${n}@l.test`,
    address: { street: '1', city: 'Hyd', state: 'TS', zipCode: '500001' }, servicePlan: { name: 'B', downloadSpeedMbps: 1, uploadSpeedMbps: 1, monthlyFee: 5, renewalDate: new Date('2030-01-01') },
  });
  beforeEach(async () => {
    await mongoose.connection.asPromise();
    await Promise.all([Tenant, User, Customer, Device].map((m: any) => m.deleteMany({})));
    tenant = await Tenant.create({ name: 'l', slug: `l${Date.now()}`, subdomain: 'l.isp.test', operatorKey: 'key-l', status: 'active', owner: { name: 'O', email: 'o@l.test', phone: '+919811111119' } } as any);
    const u = await User.create({ tenantId: tenant._id, email: 'a@l.test', phone: '+919800000039', fullName: 'A', role: 'operator_admin', status: 'active' } as any);
    token = generateToken({ userId: String(u._id), email: u.email, role: 'operator_admin', tenantId: String(tenant._id), permissions: [] });
  });
  it('shows the router in the customer list even when only the router knew the customer, and never guesses', async () => {
    const [one, two] = await Promise.all([Customer.create(person(1) as any), Customer.create(person(2) as any)]);
    const dev = (n: number, customerId?: any) => Device.create({ tenantId: tenant._id, deviceIdStr: `l${n}`, serialNumber: `LINK0000000${n}`, macAddress: `00:00:00:00:00:0${n}`, manufacturer: 'X', modelName: 'Y', status: 'offline', customerId } as any);
    await dev(1, one._id);
    await dev(2, two._id);
    await dev(3, two._id);
    const res = await request(app).get('/api/v1/operator/customers').set('Authorization', `Bearer ${token}`);
    const by = (id: any) => res.body.customers.find((c: any) => c._id === String(id));
    expect(by(one._id).assignedDeviceId.serialNumber).toBe('LINK00000001');
    expect(by(two._id).assignedDeviceId).toBeFalsy();
    const all = await request(app).get('/api/v1/operator/problems').set('Authorization', `Bearer ${token}`);
    expect(all.body.problems).toHaveLength(2);
    expect((await request(app).get(`/api/v1/operator/problems/customer/${one._id}`).set('Authorization', `Bearer ${token}`)).body.device.serialNumber).toBe('LINK00000001');
  });
});
