import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import crypto from 'crypto';
import dgram from 'dgram';
import mongoose from 'mongoose';
import request from 'supertest';
import { app } from '../src/index.js';
import { Customer } from '../src/models/Customer.js';
import { Invoice } from '../src/models/Invoice.js';
import { RadiusNas, RadiusRefusal, RadiusSession } from '../src/models/Radius.js';
import { Tenant } from '../src/models/Tenant.js';
import { User } from '../src/models/User.js';
import { generateToken } from '../src/middleware/auth.js';
import { CustomerPlanService } from '../src/services/customerPlanService.js';
import { RadiusService } from '../src/services/radiusService.js';
import {
  ATTR, CODE, VENDOR, answerCheckOk, attribute, buildAccessRequest, buildAnswer, buildCheckedRequest, chapResponse, checkSignature, md4, msChapV2, papCipher, parsePacket, requestCheckOk, textOf, vendorAttribute, vendorOut,
  type Out,
} from '../src/utils/radiusPacket.js';

const uri = process.env.TEST_MONGODB_URI || 'mongodb://127.0.0.1:27118/acs_test_5';
const DAY = 86400_000;
const stamp = Date.now();
const hex = (s: string) => Buffer.from(s.replace(/\s/g, ''), 'hex');

describe('RADIUS arithmetic', () => {
  it('matches the published MD4 values', () => {
    expect(md4(Buffer.from('')).toString('hex')).toBe('31d6cfe0d16ae931b73c59d7e0c089c0');
    expect(md4(Buffer.from('abc')).toString('hex')).toBe('a448017aaf21d8525fc10ae87aa6729d');
    expect(md4(Buffer.from('12345678901234567890123456789012345678901234567890123456789012345678901234567890')).toString('hex')).toBe('e33b4ddc9c38f2199c3e7b164fcc0536');
  });
  it('matches the MS-CHAPv2 example of RFC 2759', () => {
    const r = msChapV2('User', 'clientPass', hex('5B5D7C7D7B3F2F3E3C2C602132262628'), hex('21402324255E262A28295F2B3A337C7E'));
    expect(r.response.toString('hex').toUpperCase()).toBe('82309ECD8D708B5EA08FAA3981CD83544233114A3D85D6DF');
    expect(r.success).toBe('S=407A5589115FD0D6209F510FE9C04566932CDA56');
  });
  it('matches the hidden password of RFC 2865 section 7.1', () => {
    const auth = hex('0f403f9473978057bd83d5cb98f4227a');
    expect(papCipher(Buffer.from('arctangent'), 'xyzzy5461', auth, true).toString('hex')).toBe('0dbe708d93d413ce3196e43f782a0aee');
  });
  it('never fails on broken packets', () => {
    expect(parsePacket(Buffer.alloc(3))).toBeNull();
    expect(parsePacket(Buffer.concat([hex('01010016'), Buffer.alloc(16), hex('0100')]))).toBeNull();
    for (let i = 0; i < 2000; i++) expect(() => parsePacket(crypto.randomBytes(crypto.randomInt(80)))).not.toThrow();
  });
});

describe('PPPoE sign-in and cutting', () => {
  let tenant: any, other: any, token = '', nas: any, id = 0;
  const secretOf = async () => (await RadiusNas.findById(nas._id))!.sharedPassword;
  const customer = (name: string, extra: any = {}, plan: any = {}) =>
    Customer.create({
      tenantId: tenant._id, accountNumber: `R-${name}-${stamp}`, serviceId: `RS-${name}-${stamp}`, fullName: name, phone: '9812345678', status: 'active', address: { street: 'x', city: 'y', state: 'z', pincode: '520001' },
      wanConfig: { connectionType: 'PPPoE', pppoeUsername: name, pppoePasswordEncrypted: 'pass-word-9' }, servicePlan: { name: 'P', price: 500, monthlyFee: 500, downloadSpeedMbps: 100, uploadSpeedMbps: 50, startDate: new Date(), endDate: new Date(Date.now() + 10 * DAY), status: 'active', ...plan }, ...extra,
    });
  const ask = async (name: string, password: string, how: 'pap' | 'chap' | 'ms' = 'pap', o: { signed?: boolean; secret?: string; ip?: string } = {}) => {
    const secret = o.secret ?? (await secretOf());
    const auth = crypto.randomBytes(16);
    const out: Out[] = [[ATTR.USER_NAME, name], [ATTR.CALLING_STATION, 'AA:BB:CC:00:11:22']];
    let ms: any;
    if (how === 'pap') out.push([ATTR.USER_PASSWORD, papCipher(Buffer.from(password), secret, auth, true)]);
    if (how === 'chap') out.push([ATTR.CHAP_CHALLENGE, Buffer.from('challenge-123456')], [ATTR.CHAP_PASSWORD, Buffer.concat([Buffer.from([7]), chapResponse(7, password, Buffer.from('challenge-123456'))])]);
    if (how === 'ms') {
      const [server, peer] = [crypto.randomBytes(16), crypto.randomBytes(16)];
      ms = msChapV2(name, password, server, peer);
      out.push(vendorOut(VENDOR.MICROSOFT, 11, server), vendorOut(VENDOR.MICROSOFT, 25, Buffer.concat([Buffer.from([5, 0]), peer, Buffer.alloc(8), ms.response])));
    }
    const raw = await RadiusService.receive('auth', buildAccessRequest(++id % 256, auth, secret, out, o.signed !== false), o.ip || nas.ip, 40000 + id);
    if (!raw) return null;
    const packet = parsePacket(raw)!;
    expect(answerCheckOk(packet, auth, secret)).toBe(true);
    // The signature of an answer is made over the authenticator of the question
    const copy = Buffer.from(raw);
    auth.copy(copy, 4);
    expect(checkSignature(parsePacket(copy)!, secret)).toBe('ok');
    return { packet, ms, ok: packet.code === CODE.ACCESS_ACCEPT, rate: vendorAttribute(packet, VENDOR.MIKROTIK, 8)?.toString(), mode: textOf(packet, ATTR.CLASS).split(':')[0], given: textOf(packet, ATTR.CLASS) };
  };
  const account = async (status: number, name: string, session: string, more: Out[] = []) => {
    const raw = await RadiusService.receive('accounting', buildCheckedRequest(CODE.ACCOUNTING_REQUEST, ++id % 256, await secretOf(), [[ATTR.ACCT_STATUS, status], [ATTR.USER_NAME, name], [ATTR.ACCT_SESSION_ID, session], ...more]), nas.ip, 41000 + id);
    return raw && parsePacket(raw)!.code;
  };
  const api = (method: 'get' | 'post' | 'put' | 'delete', path: string) => request(app)[method](`/api/v1/operator/radius${path}`).set({ Authorization: `Bearer ${token}` });
  const cut = async (settings: any) => {
    const first = await api('put', '/settings').send(settings);
    return first.status === 409 ? api('put', '/settings').send({ ...settings, confirmCount: first.body.count }) : first;
  };

  beforeAll(async () => {
    if (mongoose.connection.readyState !== 1) await mongoose.connect(uri);
    const make = (slug: string) => Tenant.create({ name: slug, slug: `${slug}${stamp}`, subdomain: `${slug}${stamp}.x`, operatorKey: `k${slug}${stamp}`, owner: { name: 'O', email: 'o@r.test', phone: '9000000001' }, billing: { sendInvoices: false } } as any);
    tenant = await make('rada');
    other = await make('radb');
    const user = await User.create({ tenantId: tenant._id, email: `r${stamp}@r.test`, phone: '9000000002', fullName: 'R', role: 'operator_admin', status: 'active' });
    token = generateToken({ userId: String(user._id), email: user.email, role: 'operator_admin', tenantId: String(tenant._id), permissions: [] });
    await RadiusNas.deleteMany({ ip: { $in: ['10.99.0.1', '10.99.0.2'] } });
    const res = await api('post', '/nas').send({ name: 'Main', ip: '10.99.0.1' });
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect(JSON.stringify(res.body)).not.toMatch(/sharedPassword/);
    nas = res.body.nas;
    await customer('ravi');
  });
  afterAll(async () => {
    const q = { tenantId: { $in: [tenant._id, other._id] } };
    await Promise.all([Customer, Invoice, RadiusNas, RadiusSession, RadiusRefusal, User].map((m: any) => m.deleteMany(q)));
    await Tenant.deleteMany({ _id: { $in: [tenant._id, other._id] } });
    await mongoose.disconnect();
  });

  it('accepts the right password in every way a router may send it, with the speed of the plan', async () => {
    for (const how of ['pap', 'chap', 'ms'] as const) {
      const yes = await ask('ravi', 'pass-word-9', how);
      expect(yes!.ok, how).toBe(true);
      expect(yes!.rate).toBe('50000k/100000k');
      expect((await ask('ravi', 'wrong', how))!.ok, how).toBe(false);
      if (how === 'ms') expect(vendorAttribute(yes!.packet, VENDOR.MICROSOFT, 26)!.subarray(1).toString()).toBe(yes!.ms.success);
    }
    expect((await ask('nobody', 'x'))!.ok).toBe(false);
    expect((await RadiusRefusal.findOne({ tenantId: tenant._id, username: 'nobody' }))!.reason).toBe('UNKNOWN_NAME');
  });

  it('answers nobody it does not know, and says why a known router gets no answer', async () => {
    expect(await ask('ravi', 'pass-word-9', 'pap', { ip: '10.99.0.77' })).toBeNull();
    expect(await ask('ravi', 'pass-word-9', 'pap', { secret: 'guess' })).toBeNull();
    expect((await RadiusNas.findById(nas._id))!.lastProblem).toBe('WRONG_SECRET');
    expect(await ask('ravi', 'pass-word-9', 'pap', { signed: false })).toBeNull();
    expect((await RadiusNas.findById(nas._id))!.lastProblem).toBe('NOT_SIGNED');
  });

  it('never finds a customer of another ISP', async () => {
    await Customer.create({ ...(await customer('sita')).toObject(), _id: new mongoose.Types.ObjectId(), tenantId: other._id, accountNumber: `o${stamp}`, serviceId: `o${stamp}`, wanConfig: { connectionType: 'PPPoE', pppoeUsername: 'theirs', pppoePasswordEncrypted: 'abc-12345' } } as any);
    expect((await ask('theirs', 'abc-12345'))!.ok).toBe(false);
  });

  it('leaves an ended plan alone until cutting is on, and asks with the number first', async () => {
    await customer('late', {}, { endDate: new Date(Date.now() - 5 * DAY) });
    expect((await ask('late', 'pass-word-9'))!.mode).toBe('full');
    const first = await api('put', '/settings').send({ cutExpired: true, whenExpired: 'limit', graceDays: 1 });
    expect(first.status).toBe(409);
    expect(first.body).toMatchObject({ code: 'CONFIRM_CUT', count: 1 });
    expect((await api('put', '/settings').send({ cutExpired: true, whenExpired: 'limit', graceDays: 1, confirmCount: 1 })).status).toBe(200);
    const slow = await ask('late', 'pass-word-9');
    expect(slow).toMatchObject({ ok: true, mode: 'limited', rate: '256k/256k' });
    expect((await ask('ravi', 'pass-word-9'))!.mode).toBe('full');
    expect(attribute((await ask('ravi', 'pass-word-9'))!.packet, ATTR.SESSION_TIMEOUT)!.readUInt32BE(0)).toBeGreaterThan(9 * 86400);
    expect((await cut({ whenExpired: 'stop' })).status).toBe(200);
    expect((await ask('late', 'pass-word-9'))!.ok).toBe(false);
  });

  it('counts real usage once, also beyond 4 GB and when a message comes twice', async () => {
    const gig = (n: number): Out[] => [[ATTR.ACCT_OUTPUT_GIGAWORDS, n], [ATTR.ACCT_OUTPUT_OCTETS, 0], [ATTR.CLASS, 'full'], [ATTR.FRAMED_IP, Buffer.from([10, 5, 0, 9])]];
    expect(await account(1, 'ravi', 's1', gig(0))).toBe(CODE.ACCOUNTING_RESPONSE);
    await account(3, 'ravi', 's1', gig(1));
    await account(3, 'ravi', 's1', gig(1));
    await account(3, 'ravi', 's1', gig(2));
    const c = await Customer.findOne({ tenantId: tenant._id, 'wanConfig.pppoeUsername': 'ravi' });
    expect(c!.servicePlan.currentCycleUsageGb).toBeCloseTo((2 * 2 ** 32) / 1e9, 3);
    expect(await RadiusSession.findOne({ tenantId: tenant._id, sessionId: 's1' })).toMatchObject({ ip: '10.5.0.9', endedAt: null });
    await account(2, 'ravi', 's1', gig(2));
    expect((await RadiusSession.findOne({ tenantId: tenant._id, sessionId: 's1' }))!.endedAt).toBeTruthy();
  });

  it('drops the slow line after a payment so that full speed returns, on a real socket', async () => {
    await cut({ whenExpired: 'limit' });
    const heard: string[] = [];
    const mikrotik = dgram.createSocket('udp4');
    await new Promise<void>((r) => mikrotik.bind(0, '127.0.0.1', r));
    const secret = await secretOf();
    mikrotik.on('message', (data, from) => {
      const packet = parsePacket(data)!;
      if (packet.code !== CODE.DISCONNECT_REQUEST || !requestCheckOk(packet, secret)) return;
      heard.push(textOf(packet, ATTR.USER_NAME));
      mikrotik.send(buildAnswer(CODE.DISCONNECT_ACK, packet, secret, [], false), from.port, from.address);
    });
    // The page refuses 127.0.0.1; the test puts its own "MikroTik" there directly
    const own = nas.ip;
    await RadiusNas.updateOne({ _id: nas._id }, { $set: { ip: '127.0.0.1', coaPort: mikrotik.address().port } });
    nas.ip = '127.0.0.1';
    await account(1, 'late', 's2', [[ATTR.CLASS, 'limited']]);
    await account(1, 'ravi', 's3', [[ATTR.CLASS, 'full']]);
    await RadiusService.matchSessions();
    expect(heard).toEqual([]);
    const late: any = await Customer.findOne({ tenantId: tenant._id, 'wanConfig.pppoeUsername': 'late' });
    await CustomerPlanService.renewCustomerPlan({ tenantId: tenant._id, customerId: late._id, paymentAmount: 500, paymentMode: 'UPI' });
    await RadiusService.matchSessions();
    expect(heard).toEqual(['late']);
    expect((await ask('late', 'pass-word-9'))!.mode).toBe('full');
    // Another plan: the line starts again with the new speed
    const given = (await ask('ravi', 'pass-word-9'))!.given;
    expect(given).toBe('full:100x50');
    await account(1, 'ravi', 's9', [[ATTR.CLASS, given]]);
    await Customer.updateOne({ tenantId: tenant._id, 'wanConfig.pppoeUsername': 'ravi' }, { $set: { 'servicePlan.downloadSpeedMbps': 200 } });
    await RadiusService.matchSessions();
    expect(heard).toEqual(['late', 'ravi']);
    expect((await ask('ravi', 'pass-word-9'))!.rate).toBe('50000k/200000k');
    heard.length = 1;
    // A blocked customer goes off at once, the others stay
    await Customer.updateOne({ tenantId: tenant._id, 'wanConfig.pppoeUsername': 'ravi' }, { $set: { status: 'suspended' } });
    await RadiusService.matchSessions();
    expect(heard).toEqual(['late', 'ravi']);
    expect((await ask('ravi', 'pass-word-9'))!.ok).toBe(false);
    mikrotik.close();
    await RadiusNas.updateOne({ _id: nas._id }, { $set: { ip: own } });
    nas.ip = own;
  });

  it('answers over the network and shows the page and the MikroTik commands', async () => {
    await RadiusService.start(0, 0);
    expect(RadiusService.running.auth).toBeGreaterThan(0);
    const page = await api('get', '');
    expect(page.body.counts).toMatchObject({ customers: 2 });
    expect(JSON.stringify(page.body)).not.toMatch(/sharedPassword|pppoePassword/);
    expect((await api('post', `/nas/${nas._id}/setup`)).body.commands[0]).toContain(await secretOf());
    expect((await api('post', '/nas').send({ name: 'x', ip: '10.99.0.1' })).status).toBe(409);
    RadiusService.stop();
  });
});
