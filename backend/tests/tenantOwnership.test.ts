import { beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import mongoose, { Types } from 'mongoose';
import { app } from '../src/index.js';
import { generateToken } from '../src/middleware/auth.js';
import { Tenant } from '../src/models/Tenant.js';
import { User } from '../src/models/User.js';
import { Customer } from '../src/models/Customer.js';
import { Device } from '../src/models/Device.js';
import { PendingDeviceMapping } from '../src/models/PendingDeviceMapping.js';
import { TechnicianJob } from '../src/models/TechnicianJob.js';
import { Firmware } from '../src/models/Firmware.js';
import { UspService } from '../src/services/uspService.js';

describe('One ISP can never reach another ISP', () => {
  let a: any;
  let b: any;
  let deviceB: any;
  let customerB: any;
  let adminA: string;
  let techA: any;
  let techToken: string;

  const mkTenant = (slug: string) =>
    Tenant.create({
      name: slug,
      slug,
      subdomain: `${slug}.isp.test`,
      operatorKey: `key-${slug}`,
      status: 'active',
      owner: { name: 'O', email: `o@${slug}.test`, phone: '+919811111111' },
    } as any);
  const mkDevice = (tenant: any, serialNumber: string) =>
    Device.create({ tenantId: tenant._id, deviceIdStr: `d_${serialNumber}`, serialNumber, macAddress: `AA:BB:CC:00:00:${serialNumber.slice(-2)}`, manufacturer: 'X', modelName: 'M' } as any);
  const mkUser = async (tenant: any, role: string, email: string) => {
    const user = await User.create({ tenantId: tenant._id, email, phone: '+919800000001', fullName: role, role: role as any, status: 'active' });
    return { user, token: generateToken({ userId: user._id.toString(), email, role, tenantId: tenant._id.toString(), permissions: [] }) };
  };
  const pend = (serialNumber: string, extra: any = {}) =>
    PendingDeviceMapping.create({ serialNumber, manufacturer: 'X', status: 'PENDING', reason: 'UNKNOWN_TENANT_SLUG', alertCount: 0, firstSeenAt: new Date(), lastSeenAt: new Date(), ...extra } as any);
  const call = (token: string, method: 'get' | 'post' | 'put' | 'delete' | 'patch', path: string) =>
    request(app)[method](`/api/v1${path}`).set('Authorization', `Bearer ${token}`);

  beforeEach(async () => {
    await mongoose.connection.asPromise();
    await Promise.all([Tenant, User, Customer, Device, PendingDeviceMapping, TechnicianJob, Firmware].map((m: any) => m.deleteMany({})));
    [a, b] = await Promise.all([mkTenant('ispa'), mkTenant('ispb')]);
    deviceB = await mkDevice(b, 'BBBB00000011');
    customerB = await Customer.create({
      tenantId: b._id, accountNumber: 'B-1', serviceId: 'SB-1', fullName: 'B Customer', phone: '+919800000009', email: 'b@b.test',
      address: { street: '1', city: 'Hyd', state: 'TS', zipCode: '500001' },
      servicePlan: { name: 'Basic', downloadSpeedMbps: 100, uploadSpeedMbps: 100, monthlyFee: 500, renewalDate: new Date() },
    } as any);
    adminA = (await mkUser(a, 'operator_admin', 'admin@ispa.test')).token;
    const t = await mkUser(a, 'technician', 'tech@ispa.test');
    techA = t.user;
    techToken = t.token;
  });

  it('hides another ISP\'s devices and customers by id and by serial number', async () => {
    const id = deviceB._id.toString();
    const cid = customerB._id.toString();
    const results = await Promise.all([
      call(adminA, 'get', `/operator/devices/${id}/wan/profiles`),
      call(adminA, 'get', `/operator/devices/BBBB00000011/wan/profiles`),
      call(adminA, 'delete', `/operator/devices/${id}/wan/profiles/0`),
      call(adminA, 'put', `/operator/devices/${id}/wan/0`).send({ name: 'x' }),
      call(adminA, 'get', `/operator/customers/${cid}/360`),
      call(adminA, 'post', `/operator/customers/${cid}/documents`).send({ name: 'x', url: 'y' }),
    ]);
    expect(results.map((r) => r.status)).toEqual(Array(6).fill(404));
  });

  it('claim-all takes only this ISP\'s unmatched routers and leaves other fleets alone', async () => {
    await pend('AAAA00000001', { pathOrQuerySlug: 'ispa' });
    await pend('CCCC00000001', { pathOrQuerySlug: 'someone-else' });
    await pend('BBBB00000011', { pathOrQuerySlug: 'ispa', reason: 'CONFLICTING_HEADER' });

    const list = await call(adminA, 'get', '/operator/pending-mappings?status=pending');
    expect(list.body.items.map((i: any) => i.serialNumber)).not.toContain('CCCC00000001');

    const res = await call(adminA, 'post', '/operator/pending-mappings/claim-all').send({});
    expect(res.body).toMatchObject({ success: true, claimedCount: 1, skippedCount: 1 });
    expect(String((await Device.findOne({ serialNumber: 'BBBB00000011' }))!.tenantId)).toBe(String(b._id));
    expect(await Device.countDocuments({ tenantId: a._id })).toBe(1);

    const exact = await call(adminA, 'get', '/operator/pending-mappings?search=CCCC00000001');
    expect(exact.body.items.map((i: any) => i.serialNumber)).toEqual(['CCCC00000001']);
  });

  it('opens only the technician\'s own jobs and never invents evidence', async () => {
    const mkJob = (tenant: any, tech: any, n: string) =>
      TechnicianJob.create({ tenantId: tenant._id, jobNumber: n, technicianUserId: tech, customerId: customerB._id, title: 'Fix', type: 'FIBER_FAULT_REPAIR' } as any);
    const [foreign, other, mine] = await Promise.all([
      mkJob(b, new Types.ObjectId(), 'J1'), mkJob(a, new Types.ObjectId(), 'J2'), mkJob(a, techA._id, 'J3'),
    ]);
    expect((await call(techToken, 'get', `/technician/jobs/${foreign._id}`)).status).toBe(404);
    expect((await call(techToken, 'post', `/technician/jobs/${other._id}/complete`).send({ technicianNotes: 'done it' })).status).toBe(404);
    expect((await call(techToken, 'post', `/technician/jobs/${mine._id}/measure-optical`).send({})).status).toBe(400);
    expect((await call(techToken, 'post', `/technician/jobs/${mine._id}/complete`).send({ technicianNotes: 'Cleaned connector' })).status).toBe(200);
    const saved: any = await TechnicianJob.findById(mine._id).lean();
    expect(saved.evidence.photoUrls).toEqual([]);
    expect(saved.evidence.customerOtpVerified).toBe(false);
    expect(saved.evidence.postRxPowerDbm).toBeUndefined();
  });

  it('registers firmware only from a file this ISP uploaded, never from a server path', async () => {
    const meta = { vendor: 'X', modelName: 'M', targetVersion: '2', fileName: 'fw.bin' };
    const bad = await call(adminA, 'post', '/operator/firmware/register').send({ ...meta, filePath: '/etc/passwd', fileSize: 1, uploadId: '../../package.json' });
    expect(bad.status).toBe(400);

    const up = await call(adminA, 'post', '/operator/firmware/upload').set('Content-Type', 'application/octet-stream').send(Buffer.from('firmware-bytes'));
    expect(up.status).toBe(201);
    const ok = await call(adminA, 'post', '/operator/firmware/register').send({ ...meta, uploadId: up.body.uploadId });
    expect(ok.body.firmware).toMatchObject({ fileSize: 14 });
    expect(ok.body.firmware.filePath).toBeUndefined();
    const deploy = await call(adminA, 'post', '/operator/firmware/deploy').send({ deviceId: deviceB._id.toString(), firmwareId: ok.body.firmware._id });
    expect(deploy.status).toBe(422);
    const fs = await import('fs');
    fs.rmSync((await Firmware.findById(ok.body.firmware._id))!.filePath, { force: true });
  });

  it('does not let a USP agent of one ISP overwrite another ISP\'s device', async () => {
    const r: any = await UspService.handleUspMessage(
      { endpointId: 'proto::BBBB00000011', msgType: 'NOTIFY', parameters: [{ path: 'Device.DeviceInfo.Manufacturer', value: 'evil' }] }, '1.1.1.1', 'ispa.isp.test');
    expect(r.success).toBe(false);
    expect((await Device.findById(deviceB._id))!.manufacturer).toBe('X');
  });

  it('ignores MongoDB operators sent by a client', async () => {
    await mkDevice(a, 'AAAA00000022');
    const res = await call(adminA, 'get', '/operator/tr069/tasks?status[$ne]=x');
    expect(res.status).toBe(200);
    const login = await request(app).post('/api/v1/auth/operator/login').send({ email: { $gt: '' }, password: { $gt: '' } });
    expect(login.status).toBeGreaterThanOrEqual(400);
    expect(login.status).toBeLessThan(500);
  });

  it('answers many first-time page loads at once without an error', async () => {
    const d = await mkDevice(a, 'AAAA00000033');
    await Device.updateOne({ _id: d._id }, { $set: { pppoeUsername: 'u1' } });
    const all = await Promise.all([
      ...Array.from({ length: 5 }, () => call(adminA, 'get', `/operator/devices/${d._id}/wan/profiles`)),
      ...Array.from({ length: 5 }, () => call(adminA, 'get', '/operator/noc/scheduler')),
    ]);
    expect(all.map((r) => r.status)).toEqual(Array(10).fill(200));
  });

  it('opening or syncing the device list never pulls in another ISP\'s routers', async () => {
    await pend('CCCC00000002', { pathOrQuerySlug: 'someone-else' });
    await pend('BBBB00000011', { pathOrQuerySlug: 'ispa' });
    expect((await call(adminA, 'get', '/operator/devices')).status).toBe(200);
    expect((await call(adminA, 'post', '/operator/devices/sync-fleet')).body.syncedCount).toBe(0);
    expect(await Device.countDocuments({ tenantId: a._id })).toBe(0);
    expect(String((await Device.findOne({ serialNumber: 'BBBB00000011' }))!.tenantId)).toBe(String(b._id));
  });

  it('shows ACS credentials only to the ISP\'s own network staff', async () => {
    const customer = (await mkUser(a, 'customer', 'c@ispa.test')).token;
    const support = (await mkUser(a, 'support_agent', 's@ispa.test')).token;
    const status = (token: string) => call(token, 'get', '/operator/cwmp/status');
    expect((await status(customer)).status).toBe(403);
    expect((await status(support)).body.authCredentials).toBeUndefined();
    const own = await status(adminA);
    expect(own.body).toMatchObject({ success: true, tenantSlug: 'ispa' });
    // Naming another ISP in the request is refused
    expect((await status(adminA).set('x-tenant-slug', 'ispb')).status).toBe(403);
  });
});
