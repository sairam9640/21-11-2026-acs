import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import mongoose, { Types } from 'mongoose';
import request from 'supertest';
import crypto from 'crypto';
import { app, cwmpApp } from '../src/index.js';
import { generateToken } from '../src/middleware/auth.js';
import { Tenant } from '../src/models/Tenant.js';
import { User } from '../src/models/User.js';
import { Customer } from '../src/models/Customer.js';
import { Device } from '../src/models/Device.js';
import { DeviceCommand } from '../src/models/DeviceCommand.js';
import { SnmpTarget } from '../src/models/SnmpTarget.js';
import { Ticket } from '../src/models/Ticket.js';
import { decryptStoredSecrets, encryptStoredSecrets } from '../src/services/secretStorage.js';
import { decryptSecret, encryptSecret } from '../src/utils/fieldSecrets.js';
import { NocService } from '../src/services/nocService.js';

const owner = { name: 'Owner', email: 'owner@one.test', phone: '+919000000001' };
let tenant: any;
let sa: string;
const tokens: Record<string, string> = {};

const makeUser = async (role: string, tenantId?: any) => {
  const user = await User.create({
    tenantId, role, fullName: role, email: `${role}.${new Types.ObjectId()}@t.test`, phone: `+91${crypto.randomInt(1e9, 9e9)}`, permissions: [], status: 'active',
  });
  return { user, token: generateToken({ userId: String(user._id), email: user.email, role, tenantId: tenantId && String(tenantId), permissions: [] }) };
};
const as = (token: string, method: 'get' | 'post' | 'put' | 'patch' | 'delete', url: string) =>
  (request(app) as any)[method](`/api/v1${url}`).set('Authorization', `Bearer ${token}`);
const raw = (model: any) => mongoose.connection.db!.collection(model.collection.collectionName);

beforeAll(async () => {
  await mongoose.connection.asPromise();
  sa = (await makeUser('super_admin')).token;
});
afterAll(async () => { await mongoose.disconnect(); });

beforeEach(async () => {
  for (const model of [Tenant, Customer, Device, SnmpTarget, DeviceCommand, Ticket]) await (model as any).deleteMany({});
  await User.deleteMany({ role: { $ne: 'super_admin' } });
  tenant = await Tenant.create({ name: 'One', slug: 'one', subdomain: 'one.test', operatorKey: 'k1', cwmpPassword: 'one', owner, plan: { maxCustomers: 2, maxDevices: 2, maxTechnicians: 1 } });
  for (const role of ['operator_admin', 'support_agent', 'technician', 'accountant', 'customer']) tokens[role] = (await makeUser(role, tenant._id)).token;
});

describe('Customers cannot read network data', () => {
  it.each(['/noc/olts', '/noc/onts', '/noc/broadband-lookup?q=x', '/noc/export/excel', '/noc/dashboard', '/snmp/targets', '/snmp/alarms', '/operator/noc/onts', '/operator/snmp/targets'])('%s', async (url) => {
    expect((await as(tokens.customer, 'get', url)).status).toBe(403);
    expect((await as(tokens.support_agent, 'get', url)).status).not.toBe(403);
  });

  it('only network staff get the collector script, and lists never show its key', async () => {
    const olt = await SnmpTarget.create({ tenantId: tenant._id, name: 'OLT', deviceRole: 'OLT', ipAddress: '10.0.0.1', agentToken: 'a'.repeat(48) });
    expect((await as(tokens.technician, 'get', `/snmp/targets/${olt._id}/agent-script`)).status).toBe(403);
    expect((await as(tokens.operator_admin, 'get', `/snmp/targets/${olt._id}/agent-script`)).body.agentToken).toBe('a'.repeat(48));
    expect(JSON.stringify((await as(tokens.technician, 'get', '/noc/olts')).body)).not.toContain('a'.repeat(48));
  });

  it('never sends a saved OLT password to another address', async () => {
    const olt = await SnmpTarget.create({ tenantId: tenant._id, name: 'OLT', deviceRole: 'OLT', ipAddress: '10.0.0.1', agentToken: 'b'.repeat(48), sshUsername: 'u', sshPassword: 'olt-secret' });
    const original = NocService.executeReadOnlySsh;
    const calls: any[] = [];
    (NocService as any).executeReadOnlySsh = async (...args: any[]) => { calls.push(args); return { success: true, latencyMs: 1, outputs: {} }; };
    try {
      expect((await as(tokens.operator_admin, 'post', `/noc/olts/${olt._id}/test-ssh`).send({ ipAddress: '203.0.113.9' })).status).toBe(400);
      expect((await as(tokens.operator_admin, 'put', `/noc/olts/${olt._id}`).send({ ipAddress: '203.0.113.9' })).status).toBe(400);
      expect((await as(tokens.operator_admin, 'put', `/snmp/targets/${olt._id}`).send({ ipAddress: '203.0.113.9' })).status).toBe(400);
      expect(calls).toHaveLength(0);
      expect((await as(tokens.operator_admin, 'post', `/noc/olts/${olt._id}/test-ssh`).send({})).body.success).toBe(true);
      expect(calls[0].slice(0, 4)).toEqual(['10.0.0.1', 22, 'u', 'olt-secret']);
    } finally {
      (NocService as any).executeReadOnlySsh = original;
    }
  });
});

describe('Passwords in the database', () => {
  const PATH = 'InternetGatewayDevice.LANDevice.1.WLANConfiguration.1.KeyPassphrase';
  const make = () => Device.create({
    tenantId: tenant._id, deviceIdStr: 'd1', serialNumber: 'SN1', macAddress: 'AA:BB:CC:00:00:01', connectionRequestPassword: 'crq-secret',
    wifi24: { ssid: 'Home', password: 'wifi-secret' }, wanProfiles: [{ name: 'w', pppoeUsername: 'u', pppoePasswordEncrypted: 'ppp-secret' }],
    rawParameters: { [PATH]: 'raw-secret', 'InternetGatewayDevice.DeviceInfo.ModelName': 'M1' },
  } as any);

  it('are stored encrypted and read back as they were, whatever query is used', async () => {
    const device = await make();
    const stored = JSON.stringify(await raw(Device).findOne({ _id: device._id }));
    for (const secret of ['crq-secret', 'wifi-secret', 'ppp-secret', 'raw-secret']) expect(stored).not.toContain(secret);
    expect(stored).toContain('M1');

    const doc: any = await Device.findById(device._id);
    const lean: any = await Device.findOne({ serialNumber: 'SN1' }).lean();
    const [listed]: any[] = await Device.find({ tenantId: tenant._id }).lean();
    const [summed]: any[] = await Device.aggregate([{ $match: { _id: device._id } }]);
    for (const seen of [doc, lean, listed, summed]) {
      expect(seen.wifi24.password).toBe('wifi-secret');
      expect(seen.connectionRequestPassword).toBe('crq-secret');
      expect(seen.wanProfiles[0].pppoePasswordEncrypted).toBe('ppp-secret');
      expect(seen.rawParameters[PATH]).toBe('raw-secret');
    }
  });

  it('stay encrypted through every kind of update', async () => {
    const device = await make();
    await Device.updateOne({ _id: device._id }, { $set: { 'wifi24.password': 'second-secret' } });
    const updated: any = await Device.findOneAndUpdate({ _id: device._id }, { $set: { connectionRequestPassword: 'third-secret' } }, { new: true });
    expect(updated.wifi24.password).toBe('second-secret');
    expect(updated.connectionRequestPassword).toBe('third-secret');
    updated.wanProfiles[0].pppoePasswordEncrypted = 'fourth-secret';
    updated.markModified('wanProfiles');
    await updated.save();
    await Device.bulkWrite([{ updateOne: { filter: { _id: device._id }, update: { $set: { 'wifi5g.password': 'fifth-secret' } } } }]);
    const stored = JSON.stringify(await raw(Device).findOne({ _id: device._id }));
    for (const secret of ['second-secret', 'third-secret', 'fourth-secret', 'fifth-secret']) expect(stored).not.toContain(secret);
    const after: any = await Device.findById(device._id).lean();
    expect([after.wifi24.password, after.wanProfiles[0].pppoePasswordEncrypted, after.wifi5g.password]).toEqual(['second-secret', 'fourth-secret', 'fifth-secret']);
  });

  it('are also hidden in commands waiting for a router', async () => {
    const command = await DeviceCommand.create({
      tenantId: tenant._id, deviceId: new Types.ObjectId(), action: 'SetParameterValues', status: 'queued',
      parameters: { parameterList: [[PATH, 'queued-secret', 'xsd:string'], ['InternetGatewayDevice.X.SSID', 'Home', 'xsd:string']] },
      requestedBy: { userId: new Types.ObjectId(), role: 'operator_admin', email: 'a@b.c' }, correlationId: 'c1',
    } as any);
    const stored = JSON.stringify(await raw(DeviceCommand).findOne({ _id: command._id }));
    expect(stored).not.toContain('queued-secret');
    expect(stored).toContain('Home');
    expect((await DeviceCommand.findById(command._id).lean() as any).parameters.parameterList[0][1]).toBe('queued-secret');
  });

  it('of older versions are encrypted at start-up, and can be turned back', async () => {
    const _id = new Types.ObjectId();
    await raw(Device).insertOne({ _id, tenantId: tenant._id, serialNumber: 'OLD', wifi24: { ssid: 'x', password: 'old-secret' } });
    expect((await Device.findById(_id).lean() as any).wifi24.password).toBe('old-secret');
    await encryptStoredSecrets();
    expect(JSON.stringify(await raw(Device).findOne({ _id }))).not.toContain('old-secret');
    expect((await Device.findById(_id).lean() as any).wifi24.password).toBe('old-secret');
    expect((await encryptStoredSecrets()).changed).toBe(0);
    await decryptStoredSecrets();
    expect((await raw(Device).findOne({ _id }) as any).wifi24.password).toBe('old-secret');
  });

  it('still find an OLT collector by its key', async () => {
    const token = 'c'.repeat(48);
    await SnmpTarget.create({ tenantId: tenant._id, name: 'OLT', deviceRole: 'OLT', ipAddress: '10.0.0.2', agentToken: token });
    expect(JSON.stringify(await raw(SnmpTarget).findOne({}))).not.toContain(token);
    expect(await SnmpTarget.findOne({ agentToken: token })).toBeTruthy();
    expect(await SnmpTarget.findOne({ agentToken: 'd'.repeat(48) })).toBeNull();
  });

  it('can be read after a separate key is introduced, and never come out as encrypted text', () => {
    const before = { ...process.env };
    try {
      process.env.JWT_SECRET = 'first-key';
      delete process.env.DATA_ENCRYPTION_KEY;
      const old = encryptSecret('hello');
      process.env.DATA_ENCRYPTION_KEY = 'second-key';
      expect(decryptSecret(old)).toBe('hello');
      expect(decryptSecret(encryptSecret('hello'))).toBe('hello');
      process.env.JWT_SECRET = 'lost';
      expect(decryptSecret(old)).toBe('');
      expect(decryptSecret(encryptSecret('enc:v1:typed by someone'))).toBe('enc:v1:typed by someone');
    } finally {
      process.env = before;
    }
  });
});

describe('ISPs', () => {
  const body = { name: 'Two', slug: 'two', owner: { name: 'B', email: 'b@two.test', phone: '+919000000002' } };

  it('get a router password nobody can guess', async () => {
    const res = await as(sa, 'post', '/superadmin/tenants').send(body);
    expect(res.status).toBe(201);
    expect(res.body.acsCredentials.acsPassword).toMatch(/^[A-Za-z0-9]{16}$/);
    expect(JSON.stringify(res.body.tenant)).not.toContain(res.body.acsCredentials.acsPassword);
  });

  it.each([['API'], ['tr069'], ['a b'], ['../x'], ['-x']])('cannot be called "%s"', async (slug) => {
    expect((await as(sa, 'post', '/superadmin/tenants').send({ ...body, slug })).status).toBe(400);
  });

  it('change the ACS password without cutting off a router', async () => {
    const signIn = async (password: string) => {
      const md5 = (v: string) => crypto.createHash('md5').update(v).digest('hex');
      const uri = '/tr069/one';
      process.env.CWMP_REQUIRE_AUTH = 'true';
      const first = await request(cwmpApp).post(uri).set('Content-Type', 'text/xml').send('<x/>');
      const nonce = /nonce="([^"]+)"/.exec(first.headers['www-authenticate'])![1];
      const response = md5(`${md5(`one:ACS:${password}`)}:${nonce}:00000001:abc:auth:${md5(`POST:${uri}`)}`);
      const res = await request(cwmpApp).post(uri).set('Content-Type', 'text/xml')
        .set('Authorization', `Digest username="one", realm="ACS", nonce="${nonce}", uri="${uri}", qop=auth, nc=00000001, cnonce="abc", response="${response}"`).send('<x/>');
      delete process.env.CWMP_REQUIRE_AUTH;
      return res.status !== 401;
    };
    await Device.create({ tenantId: tenant._id, deviceIdStr: 'd', serialNumber: 'R1', macAddress: 'AA:BB:CC:00:00:02', lastInform: new Date() } as any);
    const url = `/superadmin/tenants/${tenant._id}`;
    expect((await as(sa, 'get', url)).body.acsPassword.guessable).toBe(true);
    expect(await signIn('one')).toBe(true);

    await as(sa, 'post', `${url}/acs-password`).send({ step: 'change' });
    const detail = (await as(sa, 'get', url)).body;
    const password = detail.acsCredentials.acsPassword;
    expect(detail.acsPassword).toMatchObject({ guessable: false, oldStillAccepted: true });
    expect([await signIn(password), await signIn('one'), await signIn('wrong')]).toEqual([true, true, false]);

    expect((await as(sa, 'post', `${url}/acs-password`).send({ step: 'send' })).body.routers).toBe(1);
    const command: any = await DeviceCommand.findOne({ tenantId: tenant._id }).lean();
    expect(command.parameters.parameterList[0].slice(0, 2)).toEqual(['InternetGatewayDevice.ManagementServer.Password', password]);

    await as(sa, 'post', `${url}/acs-password`).send({ step: 'retire' });
    expect([await signIn(password), await signIn('one')]).toEqual([true, false]);
  });

  it('warn before a new web name disconnects routers', async () => {
    await Device.create({ tenantId: tenant._id, deviceIdStr: 'd', serialNumber: 'R1', macAddress: 'AA:BB:CC:00:00:02' } as any);
    const url = `/superadmin/tenants/${tenant._id}`;
    expect((await as(sa, 'put', url).send({ slug: 'uno' })).body.code).toBe('SLUG_USED_BY_ROUTERS');
    expect((await as(sa, 'put', url).send({ slug: 'uno', confirmSlugChange: true })).body.tenant.slug).toBe('uno');
    expect((await as(sa, 'patch', `${url}/status`).send({ status: 'whatever' })).status).toBe(400);
  });

  it('lock out their staff when suspended', async () => {
    await as(sa, 'patch', `/superadmin/tenants/${tenant._id}/status`).send({ status: 'suspended' });
    expect((await as(tokens.operator_admin, 'get', '/operator/customers')).status).toBe(403);
  });

  it('are deleted with everything they own, and only after typing the name', async () => {
    const other = await Tenant.create({ name: 'Other', slug: 'other', subdomain: 'other.test', operatorKey: 'k2', owner });
    for (const t of [tenant, other]) {
      await SnmpTarget.create({ tenantId: t._id, name: 'OLT', deviceRole: 'OLT', ipAddress: '10.0.0.3', agentToken: crypto.randomBytes(24).toString('hex') });
    }
    expect((await as(sa, 'delete', `/superadmin/tenants/${tenant._id}`)).body.code).toBe('CONFIRM_DELETE');
    expect((await as(sa, 'delete', `/superadmin/tenants/${tenant._id}?confirm=one`)).body.removed).toMatchObject({ SnmpTarget: 1, User: 5 });
    expect(await SnmpTarget.countDocuments({ tenantId: tenant._id })).toBe(0);
    expect(await SnmpTarget.countDocuments({ tenantId: other._id })).toBe(1);
  });

  it('cannot go over the limits of their plan', async () => {
    const add = (n: number) => as(tokens.operator_admin, 'post', '/operator/customers').send({ fullName: `Customer ${n}`, phone: `900000010${n}` });
    expect([(await add(1)).status, (await add(2)).status]).toEqual([201, 201]);
    expect((await add(3)).body).toMatchObject({ success: false, code: 'PLAN_LIMIT' });
  });
});

describe('Staff', () => {
  const person = { fullName: 'Ravi', email: 'ravi@one.test', phone: '9000000022', role: 'support_agent' };
  it('are managed by the operator admin only, inside one ISP', async () => {
    expect((await as(tokens.support_agent, 'post', '/operator/staff').send(person)).status).toBe(403);
    const added = await as(tokens.operator_admin, 'post', '/operator/staff').send({ ...person, password: 'long-enough' });
    expect(added.status).toBe(201);
    expect(added.body.person).toMatchObject({ phone: '+919000000022', hasPassword: true });
    expect(added.body.person.passwordHash).toBeUndefined();
    const id = added.body.person._id;
    expect((await as(tokens.operator_admin, 'put', `/operator/staff/${id}`).send({ role: 'super_admin' })).status).toBe(400);
    expect((await as(tokens.operator_admin, 'put', `/operator/staff/${id}`).send({ role: 'technician' })).body.code).toBe('PLAN_LIMIT');
    expect((await as(tokens.operator_admin, 'put', `/operator/staff/${id}`).send({ status: 'inactive' })).body.person.status).toBe('inactive');

    const other = await Tenant.create({ name: 'Other', slug: 'other', subdomain: 'other.test', operatorKey: 'k2', owner });
    const foreign = (await makeUser('operator_admin', other._id)).token;
    expect((await as(foreign, 'put', `/operator/staff/${id}`).send({ status: 'active' })).status).toBe(404);
  });
  it('always keep one admin', async () => {
    const admin = await User.findOne({ tenantId: tenant._id, role: 'operator_admin' });
    expect((await as(tokens.operator_admin, 'put', `/operator/staff/${admin!._id}`).send({ status: 'inactive' })).status).toBe(409);
  });
});
