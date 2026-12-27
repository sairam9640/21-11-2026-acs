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
import { toRouterValues, voiceSettings, withoutSecrets } from '../src/services/routerSettings.js';
import { FakeRouter, tr098 } from './helpers/fakeRouter.js';

const PROFILE = 'InternetGatewayDevice.Services.VoiceService.1.VoiceProfile.1.';
const LINE = `${PROFILE}Line.1.`;
const SLOT = 'InternetGatewayDevice.WANDevice.1.WANConnectionDevice.2.';
const PPP = `${SLOT}WANPPPConnection.1.`;
const phone = {
  [`${PROFILE}Enable`]: 'Enabled', [`${PROFILE}SignalingProtocol`]: 'SIP', [`${PROFILE}DTMFMethod`]: 'RFC2833',
  [`${PROFILE}SIP.ProxyServer`]: '', [`${PROFILE}SIP.ProxyServerPort`]: '5060', [`${PROFILE}SIP.RegistrarServer`]: '', [`${PROFILE}SIP.RegistrationPeriod`]: '3600',
  [`${LINE}Enable`]: 'Disabled', [`${LINE}DirectoryNumber`]: '', [`${LINE}Status`]: 'Disabled',
  [`${LINE}SIP.AuthUserName`]: '', [`${LINE}SIP.AuthPassword`]: '', [`${LINE}SIP.URI`]: '',
  [`${LINE}CallingFeatures.CallWaitingEnable`]: '0', [`${LINE}Codec.List.1.Codec`]: 'G.711ALaw', [`${LINE}Codec.List.1.Enable`]: '1', [`${LINE}Codec.List.1.Priority`]: '1',
};

describe('Settings pages that show what the router has', () => {
  let device: any; let router: FakeRouter; let token: string; let customer: any; let tenant: any;
  const start = async (values: Record<string, string>) => {
    router = new FakeRouter(app, 'setisp', 'SET000000001', values);
    for (let i = 0; i < 3; i++) await router.connect();
  };
  const call = (method: 'get' | 'post' | 'put', path: string, as = token) => request(app)[method](`/api/v1/operator/devices/${device._id}/router-settings/${path}`).set('Authorization', `Bearer ${as}`);
  const tokenFor = async (role: string, tenantId: any) => {
    const u = await User.create({ tenantId, email: `${role}${tenantId}@s.test`, phone: `+9198${Math.floor(10000000 + Math.random() * 89999999)}`, fullName: role, role, status: 'active' } as any);
    return generateToken({ userId: String(u._id), email: u.email, role: role as any, tenantId: String(tenantId), permissions: [] });
  };

  beforeEach(async () => {
    await mongoose.connection.asPromise();
    await Promise.all([Tenant, User, Customer, Device, DeviceCommand].map((m: any) => m.deleteMany({})));
    tenant = await Tenant.create({ name: 'set', slug: 'setisp', subdomain: 'set.isp.test', operatorKey: 'key-set', status: 'active', owner: { name: 'O', email: 'o@set.test', phone: '+919811111112' } } as any);
    token = await tokenFor('operator_admin', tenant._id);
    device = await Device.create({ tenantId: tenant._id, deviceIdStr: 'd-set', serialNumber: 'SET000000001', manufacturer: 'SYROTECH', modelName: 'SY-GPON-2010', status: 'online' } as any);
    customer = await Customer.create({
      tenantId: tenant._id, accountNumber: 'V-1', serviceId: 'VS-1', fullName: 'V Customer', phone: '+919800000019', email: 'v@s.test',
      address: { street: '1', city: 'Hyd', state: 'TS', zipCode: '500001' },
      servicePlan: { name: 'Basic', downloadSpeedMbps: 100, uploadSpeedMbps: 100, monthlyFee: 500, renewalDate: new Date() },
      wanConfig: { connectionType: 'PPPoE', pppoeUsername: 'old@isp', vlanId: 200, vlanMode: 'TAG' }, assignedDeviceId: device._id,
    } as any);
    await Device.updateOne({ _id: device._id }, { customerId: customer._id, assigned: true });
  });

  it('phone: writes server, number and login to the router, checks them, never shows the password', async () => {
    await start(tr098(phone));
    expect((await call('post', 'voice/read')).body.success).toBe(true);
    await router.connect();
    const before = (await call('get', 'voice')).body;
    expect(before).toMatchObject({ read: { state: 'done' }, hasVoiceWan: false, unsupported: false });
    expect(before.settings.lines[0]).toMatchObject({ registered: false, status: 'Disabled' });
    const res = await call('put', 'voice').send({ changes: {
      [`${PROFILE}SIP.ProxyServer`]: 'sip.isp.test', [`${PROFILE}SIP.RegistrarServer`]: 'sip.isp.test', [`${LINE}Enable`]: true,
      [`${LINE}DirectoryNumber`]: '04012345678', [`${LINE}SIP.AuthUserName`]: '04012345678', [`${LINE}SIP.AuthPassword`]: 'S1p&Secret', [`${LINE}CallingFeatures.CallWaitingEnable`]: true,
    } });
    expect(res.body.change.state).toBe('waiting');
    for (let i = 0; i < 2; i++) await router.connect();
    expect(router.values).toMatchObject({ [`${PROFILE}SIP.ProxyServer`]: 'sip.isp.test', [`${LINE}Enable`]: 'Enabled', [`${LINE}SIP.AuthPassword`]: 'S1p&Secret', [`${LINE}CallingFeatures.CallWaitingEnable`]: '1' });
    const after = await call('get', 'voice');
    expect(after.body.change).toMatchObject({ state: 'done', status: 'verified' });
    expect(after.body.settings.lines[0].number).toBe('04012345678');
    const history = await request(app).get(`/api/v1/operator/devices/${device._id}/workspace`).set('Authorization', `Bearer ${token}`);
    expect(JSON.stringify(after.body) + JSON.stringify(history.body)).not.toContain('S1p&Secret');
  });

  it('phone: says so when the router has no phone port', async () => {
    await start(tr098());
    await call('post', 'voice/read');
    await router.connect();
    expect((await call('get', 'voice')).body).toMatchObject({ settings: null, unsupported: true });
    expect((await call('put', 'voice').send({ changes: { [`${LINE}Enable`]: true } })).status).toBe(409);
  });

  it('phone: does not send SIP settings to a router that uses H.248', async () => {
    await start(tr098({ ...phone, [`${PROFILE}SignalingProtocol`]: 'H.248' }));
    await call('post', 'voice/read');
    await router.connect();
    const res = await call('put', 'voice').send({ changes: { [`${LINE}DirectoryNumber`]: '1' } });
    expect(res.status).toBe(409);
    expect(res.body.error).toContain('H.248');
  });

  it('internet: shows this router\'s own fields, sends only what changed, and updates the customer', async () => {
    await start(tr098());
    const url = `wan?connection=${PPP}`;
    const page = (await call('get', url)).body;
    const all = page.settings.groups.flatMap((g: any) => g.fields);
    const of = (p: string) => all.find((f: any) => f.path === p);
    expect(of(`${PPP}Username`)).toMatchObject({ value: 'old@isp', editable: true });
    expect(of(`${PPP}ExternalIPAddress`)).toMatchObject({ value: '100.64.0.9', editable: false });
    expect(of(`${PPP}Password`)).toMatchObject({ kind: 'secret', value: '' });
    expect(of(`${SLOT}X_CT-COM_WANGponLinkConfig.Mode`)).toMatchObject({ label: 'VLAN tag', value: '2', options: expect.arrayContaining([{ value: '2', label: 'With VLAN' }]) });
    router.sent = [];
    await call('put', url).send({ changes: { [`${PPP}Username`]: 'live@isp', [`${PPP}NATEnabled`]: true, [`${SLOT}X_CT-COM_WANGponLinkConfig.VLANIDMark`]: '444' } });
    for (let i = 0; i < 2; i++) await router.connect();
    const spv = router.sent.find((x) => x.includes('<cwmp:SetParameterValues>'))!;
    expect(spv.match(/<Name>/g)).toHaveLength(2); // NAT was already on
    expect(router.values).toMatchObject({ [`${PPP}Username`]: 'live@isp', [`${SLOT}X_CT-COM_WANGponLinkConfig.VLANIDMark`]: '444' });
    expect((await call('get', url)).body.change.status).toBe('verified');
    expect((await Customer.findById(customer._id))!.wanConfig).toMatchObject({ pppoeUsername: 'live@isp', vlanId: 444 });
  });

  it('refuses wrong values, unknown settings, the management connection, other ISPs and office-only staff', async () => {
    await start(tr098());
    const url = `wan?connection=${PPP}`;
    for (const changes of [{ [`${SLOT}X_CT-COM_WANGponLinkConfig.VLANIDMark`]: '5000' }, { 'InternetGatewayDevice.ManagementServer.URL': 'http://x' }, { [`${PPP}ConnectionStatus`]: 'Connected' }, { [`${PPP}Username`]: { a: 1 } }]) {
      expect((await call('put', url).send({ changes })).status).toBe(400);
    }
    const mgmt = 'InternetGatewayDevice.WANDevice.1.WANConnectionDevice.1.WANIPConnection.1.';
    expect((await call('put', `wan?connection=${mgmt}`).send({ changes: { [`${mgmt}Enable`]: false } })).status).toBe(409);
    expect((await call('put', url, await tokenFor('accountant', tenant._id)).send({ changes: { [`${PPP}Username`]: 'x' } })).status).toBe(403);
    const other = await Tenant.create({ name: 'o', slug: 'othisp', subdomain: 'oth.isp.test', operatorKey: 'key-o', status: 'active', owner: { name: 'O', email: 'o@o.test', phone: '+919811111113' } } as any);
    expect((await call('get', url, await tokenFor('operator_admin', other._id))).status).toBe(404);
    expect(await DeviceCommand.countDocuments({ action: 'SET_WAN_CONFIG' })).toBe(0);
  });

  it('understands TR-181 phones and hides secrets in command history', () => {
    const r = 'Device.Services.VoiceService.1.';
    const raw = { [`${r}SIP.Network.1.ProxyServer`]: 'a.test', [`${r}SIP.Client.1.AuthUserName`]: '100', [`${r}SIP.Client.1.AuthPassword`]: '', [`${r}SIP.Client.1.Status`]: 'Registered', [`${r}SIP.Client.2.AuthUserName`]: '101' };
    const v = voiceSettings(raw)!;
    expect(v.lines.map((l) => [l.number, l.registered])).toEqual([['100', true], ['101', null]]);
    expect(toRouterValues({ [`${r}SIP.Client.1.AuthPassword`]: '' }, v.lines[0].groups, raw).params).toEqual([]);
    expect(JSON.stringify(withoutSecrets({ a: [['X.Password', 'p1', 'xsd:string']], sent: [{ name: 'X.AuthPassword', value: 'p2' }], profile: { pppoePasswordEncrypted: 'p3' } }))).not.toMatch(/p1|p2|p3/);
  });
});
