import { beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import { app } from '../src/index.js';
import { generateToken } from '../src/middleware/auth.js';
import { Device } from '../src/models/Device.js';
import { OLT, PONPort } from '../src/models/FiberTopology.js';
import { SnmpTarget } from '../src/models/SnmpTarget.js';
import { Tenant } from '../src/models/Tenant.js';
import { User } from '../src/models/User.js';

describe('Network picture on the dashboard', () => {
  let mine: any, other: any, phone = 9800000100;
  const tokenFor = async (tenant: any, role: string) => {
    const u = await User.create({ tenantId: tenant._id, email: `${role}@${tenant.slug}.test`, phone: `+91${++phone}`, fullName: role, role, status: 'active', passwordHash: 'x' } as any);
    return generateToken({ userId: String(u._id), email: u.email, role: u.role, tenantId: String(tenant._id), permissions: [] });
  };
  const network = async (token: string) => (await request(app).get('/api/v1/operator/dashboard/network').set('Authorization', `Bearer ${token}`)).body.network;
  const router = (tenant: any, n: number, more = {}) => Device.create({ tenantId: tenant._id, deviceIdStr: `map-${tenant.slug}-${n}`, serialNumber: `MAP${tenant.slug}${n}`, status: 'offline', ...more } as any);

  beforeEach(async () => {
    await Promise.all([Tenant, User, Device, OLT, PONPort, SnmpTarget].map((m: any) => m.deleteMany({})));
    [mine, other] = await Promise.all(['mapa', 'mapb'].map((slug) => Tenant.create({ name: slug, slug, subdomain: `${slug}.t.test`, operatorKey: `k-${slug}`, status: 'active', owner: { name: 'O', email: `o@${slug}.test`, phone: '+919811111112' } } as any)));
  });

  it('counts each router once, on the port where the OLT sees it, and only for its own operator', async () => {
    await SnmpTarget.create({ tenantId: mine._id, name: 'Main', deviceRole: 'OLT', ipAddress: '10.0.0.1', agentToken: 'a'.repeat(48), status: 'online', onuOpticalSnapshot: [
      { ponPort: '0/2', onuIndex: 1, serialNumber: 'MAPmapa1', status: 'offline' },
      { ponPort: '0/2', onuIndex: 2, serialNumber: 'ZZ2', status: 'dying_gasp' },
      { ponPort: '0/10', onuIndex: 1, serialNumber: 'ZZ3', status: 'los' },
    ] } as any);
    // Written down by hand as well: the same OLT must not appear twice
    await OLT.create({ tenantId: mine._id, name: 'Main by hand', ipAddress: '10.0.0.1', vendor: 'V', modelName: 'M', location: { name: 'x', lat: 1, lng: 1, address: 'x' } } as any);
    const hand = await OLT.create({ tenantId: mine._id, name: 'Village', ipAddress: '10.0.0.2', vendor: 'V', modelName: 'M', location: { name: 'x', lat: 1, lng: 1, address: 'x' } } as any);
    const pon = await PONPort.create({ tenantId: mine._id, oltId: hand._id, portIdentifier: '0/1' } as any);
    await router(mine, 1, { status: 'online', lastInform: new Date() });
    await router(mine, 2, { ponPortId: pon._id });
    await router(mine, 3, { status: 'online' });
    await router(other, 1, { status: 'online' });

    const seen = await network(await tokenFor(mine, 'accountant'));
    expect(seen.olts.map((o: any) => [o.name, o.reported])).toEqual([['Main', true], ['Village', false]]);
    expect(seen.ports.map((p: any) => [p.name, p.total, p.online, p.powerOff, p.noLight])).toEqual([['0/2', 2, 1, 1, 0], ['0/10', 1, 0, 0, 1], ['0/1', 1, 0, 0, 0]]);
    expect(seen.unlinked).toEqual({ total: 1, online: 1 });

    expect(await network(await tokenFor(other, 'operator_admin'))).toEqual({ olts: [], ports: [], unlinked: { total: 1, online: 1 } });
    expect(await network(await tokenFor(mine, 'customer'))).toBeUndefined();
  });
});
