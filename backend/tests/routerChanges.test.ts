import { beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import mongoose from 'mongoose';
import { app } from '../src/index.js';
import { generateToken } from '../src/middleware/auth.js';
import { Tenant } from '../src/models/Tenant.js';
import { User } from '../src/models/User.js';
import { Customer } from '../src/models/Customer.js';
import { Device } from '../src/models/Device.js';
import { DeviceCommand } from '../src/models/DeviceCommand.js';
import { SupportedParameterCache } from '../src/models/SupportedParameterCache.js';
import { downloadSpeed, speedTestUrl } from '../src/services/routerDiagnostics.js';
import { parsePing } from '../src/services/serverCheck.js';
import { FakeRouter, tr098 } from './helpers/fakeRouter.js';
import { madeUp } from './helpers/madeUp.js';

const secret1 = madeUp('Pw1');
const secret2 = madeUp('Pw1');
const secret3 = madeUp('Pw1');

// The & must reach the router unchanged
const newLogin = madeUp('a&b');
const typedLogin = madeUp();

const WAN = 'InternetGatewayDevice.WANDevice.1.WANConnectionDevice.2.';
const PPP = `${WAN}WANPPPConnection.1.`;
const WLAN = 'InternetGatewayDevice.LANDevice.1.WLANConfiguration.1.';

describe('Changes and tests on a simulated router', () => {
  let tenant: any;
  let device: any;
  let router: FakeRouter;
  let token: string;
  let customer: any;
  const call = (method: 'get' | 'post' | 'put', path: string) => request(app)[method](`/api/v1/operator${path}`).set('Authorization', `Bearer ${token}`);
  const latest = (action: string) => DeviceCommand.findOne({ deviceId: device._id, action }).sort({ queuedAt: -1, _id: -1 });
  const reload = async () => (device = await Device.findById(device._id));
  // The router is read again only when the last full read is older than 30 seconds
  const connectLater = async () => {
    await Device.updateOne({ _id: device._id }, { lastParameterSyncAt: new Date(Date.now() - 300_000) });
    await router.connect();
  };
  const internet = async () => {
    const res = await call('get', `/devices/${device._id}/wan/profiles`);
    return res.body.profiles.find((p: any) => String(p.cpeObjectPath || '').includes('WANConnectionDevice.2.'));
  };

  beforeEach(async () => {
    await mongoose.connection.asPromise();
    await Promise.all([Tenant, User, Customer, Device, DeviceCommand, SupportedParameterCache].map((m: any) => m.deleteMany({})));
    tenant = await Tenant.create({
      name: 'sim', slug: 'simisp', subdomain: 'sim.isp.test', operatorKey: 'key-sim', status: 'active',
      owner: { name: 'O', email: 'o@sim.test', phone: '+919811111111' },
    } as any);
    const user = await User.create({ tenantId: tenant._id, email: 'a@sim.test', phone: '+919800000001', fullName: 'A', role: 'operator_admin', status: 'active' } as any);
    token = generateToken({ userId: String(user._id), email: 'a@sim.test', role: 'operator_admin', tenantId: String(tenant._id), permissions: [] });
    device = await Device.create({
      tenantId: tenant._id, deviceIdStr: 'd-sim', serialNumber: 'SIM000000001', manufacturer: 'SYROTECH', modelName: 'SY-GPON-2010', status: 'online',
    } as any);
    customer = await Customer.create({
      tenantId: tenant._id, accountNumber: 'S-1', serviceId: 'SS-1', fullName: 'S Customer', phone: '+919800000009', email: 's@s.test',
      address: { street: '1', city: 'Hyd', state: 'TS', zipCode: '500001' },
      servicePlan: { name: 'Basic', downloadSpeedMbps: 100, uploadSpeedMbps: 100, monthlyFee: 500, renewalDate: new Date() },
      wanConfig: { connectionType: 'PPPoE', pppoeUsername: 'old@isp', vlanId: 200, vlanMode: 'TAG' }, assignedDeviceId: device._id,
    } as any);
    await Device.updateOne({ _id: device._id }, { customerId: customer._id, assigned: true });
    router = new FakeRouter(app, 'simisp', 'SIM000000001', tr098());
    for (let i = 0; i < 3; i++) await router.connect();
    await reload();
  });

  it('shows the router\'s real Wi-Fi name, VLAN and PPPoE user', async () => {
    expect(device.wifi24.ssid).toBe('HomeNet');
    expect(await internet()).toMatchObject({ vlanId: 200, vlanMode: 'TAG', vlanSource: 'router', pppoeUsername: 'old@isp' });
  });

  it('follows a VLAN that was changed or removed on the router', async () => {
    router.values[`${WAN}X_CT-COM_WANGponLinkConfig.VLANIDMark`] = '310';
    await connectLater();
    expect((await internet()).vlanId).toBe(310);
    router.values[`${WAN}X_CT-COM_WANGponLinkConfig.Mode`] = '0';
    router.values[`${WAN}X_CT-COM_WANGponLinkConfig.VLANIDMark`] = '0';
    router.values[`${PPP}Name`] = 'INTERNET';
    await connectLater();
    const wan = await internet();
    expect(wan.vlanId).toBeUndefined();
    expect(wan.vlanMode).toBe('UNTAG');
  });

  it('writes a new PPPoE login and VLAN to the right connection and checks it', async () => {
    const wan = await internet();
    const res = await call('put', `/devices/${device._id}/wan/profiles/${wan._id}`).send({ pppoeUsername: 'new@isp', pppoePassword: newLogin, vlanEnabled: true, vlanId: 321 });
    expect(res.body.success).toBe(true);
    for (let i = 0; i < 2; i++) await router.connect();
    expect(router.values[`${PPP}Username`]).toBe('new@isp');
    expect(router.values[`${PPP}Password`]).toBe(newLogin);
    expect(router.values[`${WAN}X_CT-COM_WANGponLinkConfig.VLANIDMark`]).toBe('321');
    // The management connection is untouched
    expect(router.values['InternetGatewayDevice.WANDevice.1.WANConnectionDevice.1.X_CT-COM_WANGponLinkConfig.VLANIDMark']).toBe('50');
    expect((await latest('SET_WAN_CONFIG'))!.status).toBe('verified');
  });

  it('uses the number this router uses for "tagged", and can remove the VLAN', async () => {
    for (const tagged of ['1', '2']) {
      for (const slot of [1, 2]) router.values[`InternetGatewayDevice.WANDevice.1.WANConnectionDevice.${slot}.X_CT-COM_WANGponLinkConfig.Mode`] = tagged;
      router.values[`${WAN}X_CT-COM_WANGponLinkConfig.VLANIDMark`] = '200';
      await connectLater();
      let wan = await internet();
      expect(wan).toMatchObject({ vlanId: 200, vlanMode: 'TAG' });
      await call('put', `/devices/${device._id}/wan/profiles/${wan._id}`).send({ vlanMode: 'TAG', vlanEnabled: true, vlanId: 222 });
      for (let i = 0; i < 2; i++) await router.connect();
      expect(router.values[`${WAN}X_CT-COM_WANGponLinkConfig.Mode`]).toBe(tagged);
      expect((await internet()).vlanId).toBe(222);
      wan = await internet();
      await call('put', `/devices/${device._id}/wan/profiles/${wan._id}`).send({ vlanMode: 'UNTAG', vlanEnabled: false });
      for (let i = 0; i < 2; i++) await router.connect();
      expect(router.values[`${WAN}X_CT-COM_WANGponLinkConfig.Mode`]).not.toBe(tagged);
      expect((await internet()).vlanMode).toBe('UNTAG');
    }
  });

  it('sends the rest when the router refuses an extra setting', async () => {
    router.readOnly.add(`${PPP}NATEnabled`);
    const wan = await internet();
    await call('put', `/devices/${device._id}/wan/profiles/${wan._id}`).send({ pppoeUsername: 'new@isp', natEnabled: true });
    for (let i = 0; i < 2; i++) await router.connect();
    expect(router.values[`${PPP}Username`]).toBe('new@isp');
  });

  it('says so when the router accepts a change but keeps the old value', async () => {
    router.ignores.add(`${PPP}Username`);
    const wan = await internet();
    await call('put', `/devices/${device._id}/wan/profiles/${wan._id}`).send({ pppoeUsername: 'new@isp' });
    for (let i = 0; i < 4; i++) await router.connect();
    const cmd = await latest('SET_WAN_CONFIG');
    expect(cmd!.status).toBe('verification_failed');
    expect(cmd!.verificationResult!.mismatches.join()).toContain('Username');
  });

  it('keeps a change made while another one is running', async () => {
    await DeviceCommand.create({ tenantId: tenant._id, deviceId: device._id, action: 'SET_WIFI_CONFIG', status: 'sending', sentAt: new Date(), parameters: {} } as any);
    const wan = await internet();
    const res = await call('put', `/devices/${device._id}/wan/profiles/${wan._id}`).send({ pppoeUsername: 'later@isp' });
    expect(res.body).toMatchObject({ success: true, waitingForOtherChange: true });
    await DeviceCommand.updateMany({ action: 'SET_WIFI_CONFIG' }, { status: 'success' });
    for (let i = 0; i < 2; i++) await router.connect();
    expect(router.values[`${PPP}Username`]).toBe('later@isp');
  });

  it('a Wi-Fi change does not cancel a waiting PPPoE change; both reach the router', async () => {
    const wan = await internet();
    await call('put', `/devices/${device._id}/wan/profiles/${wan._id}`).send({ pppoeUsername: 'new@isp' });
    const res = await call('put', `/devices/${device._id}/configuration`).send({ wifi24: { ssid: 'Naidu Home', password: secret3 } });
    expect(res.body.success).toBe(true);
    for (let i = 0; i < 4; i++) await router.connect();
    expect(router.values[`${PPP}Username`]).toBe('new@isp');
    expect(router.values[`${WLAN}SSID`]).toBe('Naidu Home');
    expect(router.values[`${WLAN}PreSharedKey.1.KeyPassphrase`]).toBe(secret3);
    await reload();
    expect(device.wifi24).toMatchObject({ ssid: 'Naidu Home', password: secret3 });
  });

  it('puts the old Wi-Fi password back on screen when the router refuses the new one', async () => {
    await call('put', `/devices/${device._id}/configuration`).send({ wifi24: { password: secret2 } });
    for (let i = 0; i < 2; i++) await router.connect();
    router.readOnly.add(`${WLAN}PreSharedKey.1.KeyPassphrase`);
    await call('put', `/devices/${device._id}/configuration`).send({ wifi24: { password: secret1 } });
    for (let i = 0; i < 2; i++) await router.connect();
    await reload();
    expect((await latest('SET_WIFI_CONFIG'))!.status).toBe('failed');
    expect(device.wifi24.password).toBe(secret2);
  });

  it('a new PPPoE login typed on the customer page reaches the router', async () => {
    const res = await call('put', `/customers/${customer._id}`).send({ wanConfig: { pppoeUsername: 'cust@isp', pppoePassword: typedLogin, vlanId: 200 } });
    expect(res.body.routerUpdate).toMatchObject({ queued: true });
    for (let i = 0; i < 2; i++) await router.connect();
    expect(router.values[`${PPP}Username`]).toBe('cust@isp');
    expect(router.values[`${PPP}Password`]).toBe(typedLogin);
  });

  it('ping runs on the router and shows exactly what the router measured', async () => {
    router.onDiagnostic = (root) =>
      Object.assign(router.values, {
        [`${root}SuccessCount`]: '3', [`${root}FailureCount`]: '1', [`${root}AverageResponseTime`]: '23', [`${root}MinimumResponseTime`]: '19', [`${root}MaximumResponseTime`]: '31',
      });
    const start = await call('post', `/devices/${device._id}/diagnostics/run`).send({ type: 'ping', targetHost: '1.1.1.1' });
    expect(start.body.test).toMatchObject({ state: 'waiting', result: null });
    const look = async () => (await call('get', `/devices/${device._id}/diagnostics/${start.body.test.id}`)).body.test;
    await router.connect('6 CONNECTION REQUEST');
    expect(router.values['InternetGatewayDevice.IPPingDiagnostics.Host']).toBe('1.1.1.1');
    expect((await look()).state).toBe('running');
    await router.connect();
    const done = await look();
    expect(done.state).toBe('done');
    expect(done.result).toMatchObject({ source: 'router', success: true, packetsSent: 4, packetsReceived: 3, latencyAvgMs: 23, targetHost: '1.1.1.1' });
    // Reading the router again does not add the same result twice
    for (let i = 0; i < 2; i++) await router.connect();
    await reload();
    expect(device.diagnosticHistory).toHaveLength(1);
  });

  it('reports a failed ping as failed, and an offline router at once', async () => {
    router.onDiagnostic = (root) => (router.values[`${root}DiagnosticsState`] = 'Error_CannotResolveHostName');
    const start = await call('post', `/devices/${device._id}/diagnostics/run`).send({ type: 'ping', targetHost: 'nope.invalid' });
    for (let i = 0; i < 2; i++) await router.connect();
    const done = (await call('get', `/devices/${device._id}/diagnostics/${start.body.test.id}`)).body.test;
    expect(done.result).toMatchObject({ success: false });
    expect(done.result.latencyAvgMs).toBeUndefined();
    await Device.updateOne({ _id: device._id }, { status: 'offline' });
    expect((await call('post', `/devices/${device._id}/diagnostics/run`).send({ type: 'ping' })).status).toBe(409);
  });

  it('router speed test downloads from the address the router already uses', async () => {
    router.onDiagnostic = (root) =>
      Object.assign(router.values, { [`${root}BOMTime`]: '2026-12-27T10:00:00.100000', [`${root}EOMTime`]: '2026-12-27T10:00:02.100000', [`${root}TestBytesReceived`]: '25000000' });
    const start = await call('post', `/devices/${device._id}/diagnostics/run`).send({ type: 'speedtest' });
    await router.connect();
    expect(router.values['InternetGatewayDevice.DownloadDiagnostics.DownloadURL']).toMatch(/^http:\/\/acs\.example\.net:7547\/api\/speedtest\/download/);
    await router.connect();
    const done = (await call('get', `/devices/${device._id}/diagnostics/${start.body.test.id}`)).body.test;
    expect(done.result).toMatchObject({ success: true, downloadMbps: 100 });
  });
});

describe('Measuring', () => {
  it('never turns an unmeasurable download into a huge speed', () => {
    expect(downloadSpeed(10_485_760, '2026-01-01T10:00:00', '2026-01-01T10:00:00').mbps).toBeNull();
    expect(downloadSpeed(10_485_760, '2026-01-01T10:00:00', '2026-01-01T10:00:01').mbps).toBeNull();
    expect(downloadSpeed(50_000_000, '2026-01-01T10:00:00', '2026-01-01T10:00:04').mbps).toBe(100);
    expect(downloadSpeed(0, '2026-01-01T10:00:00', '2026-01-01T10:00:04').mbps).toBeNull();
  });
  it('does not send a router to a local or placeholder address', () => {
    expect(speedTestUrl({ 'InternetGatewayDevice.ManagementServer.URL': 'http://127.0.0.1:7547/' })).toBeNull();
  });
  it('reads ping output of Linux and Windows', () => {
    expect(parsePing('4 packets transmitted, 3 received, 25% packet loss, time 3004ms\nrtt min/avg/max/mdev = 11.1/12.5/14.0/0.9 ms')).toEqual({ sent: 4, received: 3, min: 11.1, avg: 12.5, max: 14 });
    expect(parsePing('Reply from 10.0.0.1: Destination host unreachable.\nPackets: Sent = 4, Received = 4, Lost = 0 (0% loss)')).toMatchObject({ sent: 4, received: 0 });
  });
  it('speed test endpoints send and count exact sizes', async () => {
    const dl = await request(app).get('/api/speedtest/download?bytes=300000').buffer(true).parse((res, cb) => {
      let n = 0;
      res.on('data', (c: Buffer) => (n += c.length));
      res.on('end', () => cb(null, n));
    });
    expect(dl.body).toBe(300000);
    const up = await request(app).post('/api/speedtest/upload').set('Content-Type', 'application/octet-stream').send(Buffer.alloc(200000));
    expect(up.body.receivedBytes).toBe(200000);
    expect((await request(app).get('/api/speedtest/ping')).body).toEqual({ pong: true });
  });
});
