import { promises as fs } from 'fs';
import http from 'http';
import os from 'os';
import path from 'path';
import mongoose from 'mongoose';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { app } from '../src/index.js';
import { generateToken } from '../src/middleware/auth.js';
import { BrandLogo } from '../src/models/BrandLogo.js';
import { Company } from '../src/models/Company.js';
import { CwmpSessionLog } from '../src/models/CwmpSessionLog.js';
import { Device } from '../src/models/Device.js';
import { SystemSetting } from '../src/models/SystemSetting.js';
import { Tenant } from '../src/models/Tenant.js';
import { User } from '../src/models/User.js';
import { Brand } from '../src/services/brand.js';
import { OffsiteBackup } from '../src/services/offsiteBackup.js';
import { madeUp } from './helpers/madeUp.js';

const PNG = `data:image/png;base64,${Buffer.concat([Buffer.from('89504e470d0a1a0a', 'hex'), Buffer.from('rest')]).toString('base64')}`;
const DAY = 86_400_000;

describe('Own brand, own domain, copies in a cloud', () => {
  let one: any, two: any, company: any;
  const tokens: Record<string, string> = {};
  const call = (method: 'get' | 'post' | 'put', url: string, as: string) => request(app)[method](`/api/v1${url}`).set('Authorization', `Bearer ${tokens[as]}`);
  const operator = (slug: string, companyId?: any) =>
    Tenant.create({ name: slug, displayName: `${slug} Broadband`, slug, subdomain: `${slug}.t.test`, operatorKey: `k-${slug}`, status: 'active', companyId, owner: { name: 'O', email: `o@${slug}.test`, phone: '+919800000001' } } as any);

  beforeAll(async () => { await mongoose.connection.asPromise(); await Promise.all([Tenant.init(), Company.init()]); });
  beforeEach(async () => {
    await Promise.all([Tenant, Company, User, Device, BrandLogo, SystemSetting, CwmpSessionLog].map((m: any) => m.deleteMany({})));
    company = await Company.create({ name: 'Big Net' } as any);
    [one, two] = [await operator('oneisp', company._id), await operator('twoisp')];
    const people: Array<[string, any]> = [
      ['root', { role: 'super_admin' }],
      ['boss', { role: 'company_admin', companyId: company._id }],
      ['one', { role: 'operator_admin', tenantId: one._id }],
      ['two', { role: 'operator_admin', tenantId: two._id }],
      ['desk', { role: 'support_agent', tenantId: one._id }],
    ];
    for (const [i, [name, more]] of people.entries()) {
      const u: any = await User.create({ email: `${name}@b.test`, phone: `+91980000010${i}`, fullName: name, status: 'active', ...more } as any);
      tokens[name] = generateToken({ userId: String(u._id), email: u.email, role: u.role, tenantId: u.tenantId && String(u.tenantId), companyId: u.companyId && String(u.companyId), permissions: [] } as any);
    }
  });

  it('shows the operator on its own domain, and sends links with it only after it worked', async () => {
    const saved = await call('put', '/operator/settings/brand', 'one').send({ domain: 'https://Portal.One-Net.com/login', color: '#0f766e', logo: PNG });
    expect(saved.body).toMatchObject({ success: true, brand: { domain: 'portal.one-net.com', color: '#0f766e', working: false, dns: { type: 'A', name: 'portal.one-net.com' } } });
    expect(await Brand.linkBase(await Tenant.findById(one._id).lean())).not.toContain('one-net');

    const site = await request(app).get('/api/v1/public/brand').set('Host', 'portal.one-net.com').set('X-Forwarded-Proto', 'https');
    expect(site.body.brand).toMatchObject({ kind: 'operator', slug: 'oneisp', name: 'oneisp Broadband', color: '#0f766e' });
    expect(await Brand.linkBase(await Tenant.findById(one._id).lean())).toBe('https://portal.one-net.com');
    const logo = await request(app).get(site.body.brand.logoUrl);
    expect([logo.status, logo.headers['content-type']]).toEqual([200, 'image/png']);

    expect((await request(app).get('/api/v1/public/brand').set('Host', 'unknown.com')).body.brand).toBeNull();
    expect((await request(app).get('/api/v1/public/domain-ok?domain=portal.one-net.com')).status).toBe(200);
    expect((await request(app).get('/api/v1/public/domain-ok?domain=someone-else.com')).status).toBe(404);

    // A new domain has to prove itself again; no domain at all is fine for many operators
    await call('put', '/operator/settings/brand', 'one').send({ domain: '' });
    expect((await call('put', '/operator/settings/brand', 'two').send({ domain: '', logo: null })).body.success).toBe(true);
    expect(await Tenant.findById(one._id).lean()).not.toHaveProperty('customDomain');
  });

  it('refuses taken, wrong and foreign entries', async () => {
    await call('put', '/operator/settings/brand', 'one').send({ domain: 'a.one-net.com' });
    expect((await call('put', '/operator/settings/brand', 'two').send({ domain: 'a.one-net.com' })).status).toBe(409);
    expect((await call('put', '/superadmin/companies/' + company._id + '/brand', 'root').send({ domain: 'A.one-net.com' })).status).toBe(409);
    for (const domain of ['one', '10.0.0.1', 'a b.com', 'x..com', '-a.com']) expect((await call('put', '/operator/settings/brand', 'two').send({ domain })).status, domain).toBe(400);
    expect((await call('put', '/operator/settings/brand', 'two').send({ logo: 'data:image/svg+xml;base64,PHN2Zz4=' })).status).toBe(400);
    expect((await call('put', '/operator/settings/brand', 'two').send({ logo: PNG.replace('png', 'jpeg') })).status).toBe(400);
    expect((await call('put', '/operator/settings/brand', 'desk').send({ color: '#0f766e' })).status).toBe(403);
    expect((await call('get', `/company/operators/${two._id}/brand`, 'boss')).status).toBe(404);
    expect((await call('get', '/superadmin/storage', 'boss')).status).toBe(403);
  });

  it('takes the brand while registering, and an operator shows the brand of its company', async () => {
    const made = await call('post', '/superadmin/companies', 'root').send({ name: 'New Co', contact: {}, brand: { domain: 'my.newco.in', color: '#b91c1c', logo: PNG } });
    expect(made.status).toBe(201);
    expect((await request(app).get('/api/v1/public/brand').set('Host', 'my.newco.in')).body.brand).toMatchObject({ kind: 'company', name: 'New Co', color: '#b91c1c' });
    expect((await call('post', '/superadmin/companies', 'root').send({ name: 'Other Co', contact: {}, brand: { domain: 'my.newco.in' } })).status).toBe(409);
    expect(await Company.exists({ name: 'Other Co' })).toBeNull();

    await call('put', '/company/brand', 'boss').send({ color: '#7c3aed', logo: PNG });
    const seen = (await request(app).get('/api/v1/public/brand?isp=oneisp')).body.brand;
    expect(seen).toMatchObject({ name: 'oneisp Broadband', color: '#7c3aed' });
    expect(seen.logoUrl).toContain(String(company._id));
    expect((await call('get', '/auth/me', 'boss')).body.user.companyId).toBe(String(company._id));

    const born = await call('post', '/company/operators', 'boss').send({ name: 'Kid', slug: 'kidisp', owner: { name: 'K', phone: '9800000055', email: 'k@k.test' }, brand: { domain: 'kid.net.in' } });
    expect(born.body.success).toBe(true);
    expect((await Tenant.findOne({ slug: 'kidisp' }).lean() as any).customDomain).toBe('kid.net.in');
  });

  it('gives the settings of a router in one file without passwords or personal values', async () => {
    const wifiKey = madeUp();
    const d: any = await Device.create({
      tenantId: one._id, deviceIdStr: 'd1', serialNumber: 'BR0000000001', manufacturer: 'M', modelName: 'X1', status: 'online',
      rawParameters: { 'InternetGatewayDevice.LANDevice.1.WLANConfiguration.1.SSID': 'Home of Ravi', 'InternetGatewayDevice.LANDevice.1.WLANConfiguration.1.KeyPassphrase': wifiKey, 'InternetGatewayDevice.LANDevice.1.WLANConfiguration.1.Channel': '6', 'InternetGatewayDevice.LANDevice.1.Hosts.Host.1.MACAddress': 'AA:BB:CC:11:22:33' },
    } as any);
    const res = await call('get', `/operator/devices/${d._id}/router-data`, 'one');
    const text = JSON.stringify(res.body);
    expect(res.body.data.values['InternetGatewayDevice.LANDevice.1.WLANConfiguration.1.Channel']).toBe('6');
    for (const hidden of [wifiKey, 'Ravi', '11:22:33']) expect(text).not.toContain(hidden);
    expect((await call('get', `/operator/devices/${d._id}/router-data`, 'two')).status).toBe(404);
  });

  describe('with a store', () => {
    const files = new Map<string, Buffer>();
    let store: http.Server, endpoint = '', folder = '', refuse = false;
    beforeAll(async () => {
      store = http.createServer((req, res) => {
        const parts: Buffer[] = [];
        req.on('data', (c) => parts.push(c)).on('end', () => {
          if (refuse || !req.headers.authorization) return res.writeHead(403).end('<Error><Code>SignatureDoesNotMatch</Code></Error>');
          if (req.method === 'PUT') files.set(req.url!, Buffer.concat(parts));
          if (req.method === 'DELETE') files.delete(req.url!);
          res.writeHead(req.method === 'DELETE' ? 204 : 200, req.method === 'HEAD' ? { 'content-length': files.get(req.url!)?.length || 0 } : {}).end();
        });
      });
      await new Promise<void>((r) => store.listen(0, '127.0.0.1', r));
      endpoint = `http://127.0.0.1:${(store.address() as any).port}`;
      folder = await fs.mkdtemp(path.join(os.tmpdir(), 'acs-copies-'));
    });
    afterAll(async () => { store.close(); await fs.rm(folder, { recursive: true, force: true }); });

    it('tests the key, sends each copy once, removes old ones and keeps the secret hidden', async () => {
      const password = madeUp();
      const remote = { on: true, endpoint, bucket: 'copies', folder: 'acs/main', keyId: 'id', password, keepDays: 30 };
      refuse = true;
      expect((await call('put', '/superadmin/storage', 'root').send({ remote })).body.error).toContain('secret key is not right');
      refuse = false;
      const saved = await call('put', '/superadmin/storage', 'root').send({ remote, keepDays: 45 });
      expect(saved.body.storage).toMatchObject({ keepDays: 45, remote: { on: true, hasSecret: true } });
      expect(JSON.stringify(saved.body)).not.toContain(password);
      expect(files.size).toBe(0);
      const raw: any = await mongoose.connection.db!.collection(SystemSetting.collection.collectionName).findOne({ key: 'global_config' });
      expect(raw.storage.remote.password).toMatch(/^enc:v1:/);
      expect((await call('put', '/superadmin/storage', 'root').send({ remote: { endpoint: 'https://elsewhere.example.com' } })).status).toBe(400);
      expect((await call('put', '/superadmin/storage', 'root').send({ remote: { ...remote, endpoint: 'http://store.example.com' } })).status).toBe(400);

      // Old logs stay until a fresh copy is away
      await CwmpSessionLog.collection.insertMany([{ createdAt: new Date(Date.now() - 50 * DAY) }, { createdAt: new Date() }] as any);
      expect(await OffsiteBackup.clean()).toBe(0);
      await expect(OffsiteBackup.run(folder)).rejects.toThrow('No copy');
      await fs.writeFile(path.join(folder, 'acs-20260101-000000.archive.gz'), 'first');
      await fs.writeFile(path.join(folder, 'acs-20260102-000000.archive.gz.part'), 'not finished');
      expect(await OffsiteBackup.run(folder)).toBe('acs-20260101-000000.archive.gz');
      expect(files.get('/copies/acs/main/acs-20260101-000000.archive.gz')?.toString()).toBe('first');
      expect(await OffsiteBackup.run(folder)).toBeNull();
      expect(await OffsiteBackup.clean()).toBe(1);
      expect(await CwmpSessionLog.countDocuments()).toBe(1);

      await fs.writeFile(path.join(folder, 'acs-20260301-000000.archive.gz'), 'second');
      await OffsiteBackup.run(folder, new Date(Date.now() + 40 * DAY));
      expect([...files.keys()]).toEqual(['/copies/acs/main/acs-20260301-000000.archive.gz']);
      expect((await call('get', '/superadmin/storage', 'root')).body.storage).toMatchObject({ copies: 1, error: '' });
    });
  });
});
