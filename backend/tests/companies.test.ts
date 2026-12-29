import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import mongoose from 'mongoose';
import request from 'supertest';
import bcrypt from 'bcryptjs';
import { app } from '../src/index.js';
import { Company } from '../src/models/Company.js';
import { Customer } from '../src/models/Customer.js';
import { Invoice } from '../src/models/Invoice.js';
import { Tenant } from '../src/models/Tenant.js';
import { User } from '../src/models/User.js';
import { generateToken } from '../src/middleware/auth.js';
import { planProblem } from '../src/services/tenantLifecycle.js';
import { madeUp } from './helpers/madeUp.js';

const secret1 = madeUp('Pw1');
const secret2 = madeUp('Pw1');

const uri = process.env.TEST_MONGODB_URI || 'mongodb://127.0.0.1:27118/acs_test_5';
const stamp = Date.now();
const phone = () => `9${String(Math.floor(Math.random() * 1e9)).padStart(9, '0')}`;

describe('Companies above operators', () => {
  let root = '';
  let a: any, b: any, tokenA = '', tokenB = '', opA: any, opB: any, custB: any;
  const as = (token: string) => ({ Authorization: `Bearer ${token}` });
  const login = async (email: string) => (await request(app).post('/api/v1/auth/superadmin/verify-otp').send({ email, otp: secret2 })).body;

  beforeAll(async () => {
    if (mongoose.connection.readyState !== 1) await mongoose.connect(uri);
    const sa = await User.create({ email: `root${stamp}@co.test`, phone: phone(), fullName: 'Root', role: 'super_admin', status: 'active', passwordHash: await bcrypt.hash('x', 4) });
    root = generateToken({ userId: String(sa._id), email: sa.email, role: 'super_admin', permissions: [] });
    const make = async (name: string) =>
      (await request(app).post('/api/v1/superadmin/companies').set(as(root)).send({ name: `${name} ${stamp}`, limits: { operators: 2, customers: 3 }, admin: { fullName: name, email: `${name}${stamp}@co.test`, phone: phone(), password: secret2 } })).body.company;
    a = await make('ant');
    b = await make('bee');
    tokenA = (await login(`ant${stamp}@co.test`)).token;
    tokenB = (await login(`bee${stamp}@co.test`)).token;
  });
  afterAll(async () => {
    const ids = await Tenant.find({ slug: new RegExp(`${stamp}$`) }).distinct('_id');
    await Promise.all([Customer.deleteMany({ tenantId: { $in: ids } }), Invoice.deleteMany({ tenantId: { $in: ids } }), User.deleteMany({ $or: [{ tenantId: { $in: ids } }, { email: new RegExp(`${stamp}@co\\.test$`) }] })]);
    await Tenant.deleteMany({ _id: { $in: ids } });
    await Company.deleteMany({ _id: { $in: [a?._id, b?._id] } });
    await mongoose.disconnect();
  });

  const operator = (token: string, slug: string) =>
    request(app).post('/api/v1/company/operators').set(as(token)).send({ name: slug, slug: `${slug}${stamp}`, owner: { name: 'O', email: `${slug}${stamp}@co.test`, phone: phone() }, ownerPassword: secret1, sharePercent: 10, companyId: String(b._id) });

  it('lets a company make its own operators, up to its limit, and never for another company', async () => {
    const one = await operator(tokenA, 'opa');
    expect(one.status, JSON.stringify(one.body)).toBe(200);
    opA = await Tenant.findById(one.body.operator._id);
    expect(String(opA.companyId)).toBe(String(a._id));
    expect((await operator(tokenA, 'opa2')).status).toBe(200);
    expect((await operator(tokenA, 'opa3')).status).toBe(409);
    opB = await Tenant.findById((await operator(tokenB, 'opb')).body.operator._id);
    const person = (tenant: any, n: number) => Customer.create({ tenantId: tenant._id, accountNumber: `C${n}${stamp}`, serviceId: `S${n}${stamp}`, fullName: `P${n}`, phone: phone(), status: 'active', address: { street: 'x', city: 'y', state: 'z', pincode: '520001' } });
    await person(opA, 1);
    custB = await person(opB, 2);
    await Invoice.create({ tenantId: opA._id, customerId: (await Customer.findOne({ tenantId: opA._id }))!._id, accountNumber: 'C1', invoiceId: `i${stamp}`, invoiceNumber: `INV-${stamp}`, billingPeriod: { start: new Date(), end: new Date() }, dueDate: new Date(), subtotal: 500, taxAmount: 0, discountAmount: 0, totalPayable: 500, status: 'PAID', paidAt: new Date(), lineItems: [] } as any);
  });

  it('shows each company only its own operators and money', async () => {
    const mine = (await request(app).get('/api/v1/company/overview').set(as(tokenA))).body;
    expect(mine.operators.map((o: any) => o.slug).sort()).toEqual([`opa${stamp}`, `opa2${stamp}`].sort());
    expect(mine.totals).toMatchObject({ operators: 2, customers: 1, collected: 500, companyShare: 50 });
    const theirs = (await request(app).get('/api/v1/company/overview').set(as(tokenB))).body;
    expect(theirs.totals).toMatchObject({ operators: 1, customers: 1, collected: 0 });
    expect(JSON.stringify(mine)).not.toMatch(/cwmpPassword|operatorKey|passwordHash/);
  });

  it('opens its own operator as admin and is refused in every other', async () => {
    const own = await request(app).get('/api/v1/operator/customers').set(as(tokenA)).set('x-tenant-slug', opA.slug);
    expect(own.status).toBe(200);
    expect(JSON.stringify(own.body)).not.toContain(String(custB._id));
    for (const path of ['/operator/customers', '/noc/overview', '/snmp/olts', `/operator/customers/${custB._id}`, '/customer/profile']) {
      expect((await request(app).get(`/api/v1${path}`).set(as(tokenA)).set('x-tenant-slug', opB.slug)).status, path).toBe(403);
    }
    // Its own operator chosen, but a customer of the other company asked for
    expect([403, 404]).toContain((await request(app).get(`/api/v1/operator/customers/${custB._id}`).set(as(tokenA)).set('x-tenant-slug', opA.slug)).status);
    expect([400, 403]).toContain((await request(app).get('/api/v1/operator/customers').set(as(tokenA))).status);
    expect((await request(app).get('/api/v1/superadmin/companies').set(as(tokenA))).status).toBe(403);
    expect((await request(app).get('/api/v1/superadmin/tenants').set(as(tokenA)).set('x-tenant-slug', opA.slug)).status).toBe(403);
    expect((await request(app).put(`/api/v1/company/operators/${opB._id}`).set(as(tokenA)).send({ status: 'suspended' })).status).toBe(404);
    expect((await request(app).get(`/api/v1/company/operators/${opB._id}/router-setup`).set(as(tokenA))).status).toBe(404);
  });

  it('keeps operator staff out of the company pages', async () => {
    const staff = await User.findOne({ tenantId: opA._id, role: 'operator_admin' });
    const token = generateToken({ userId: String(staff!._id), email: staff!.email, role: 'operator_admin', tenantId: String(opA._id), permissions: [] });
    expect((await request(app).get('/api/v1/company/overview').set(as(token))).status).toBe(403);
    expect((await request(app).get('/api/v1/company/overview').set(as(root))).status).toBe(403);
  });

  it('counts the limit over all operators of the company', async () => {
    expect(await planProblem(opA._id, 'customers', 2)).toBeNull();
    expect(await planProblem(opA._id, 'customers', 3)).toMatch(/no room/);
  });

  it('cannot start an operator the platform stopped', async () => {
    await request(app).patch(`/api/v1/superadmin/tenants/${opA._id}/status`).set(as(root)).send({ status: 'suspended' });
    expect((await request(app).put(`/api/v1/company/operators/${opA._id}`).set(as(tokenA)).send({ status: 'active' })).status).toBe(403);
    await request(app).patch(`/api/v1/superadmin/tenants/${opA._id}/status`).set(as(root)).send({ status: 'active' });
    expect((await request(app).put(`/api/v1/company/operators/${opA._id}`).set(as(tokenA)).send({ status: 'suspended' })).status).toBe(200);
    expect((await request(app).put(`/api/v1/company/operators/${opA._id}`).set(as(tokenA)).send({ status: 'active' })).status).toBe(200);
  });

  it('stops everything below a stopped company, and only that', async () => {
    await request(app).put(`/api/v1/superadmin/companies/${a._id}`).set(as(root)).send({ status: 'suspended' });
    const staff = await User.findOne({ tenantId: opA._id, role: 'operator_admin' });
    const token = generateToken({ userId: String(staff!._id), email: staff!.email, role: 'operator_admin', tenantId: String(opA._id), permissions: [] });
    expect((await request(app).get('/api/v1/operator/customers').set(as(token))).status).toBe(403);
    expect((await request(app).get('/api/v1/company/overview').set(as(tokenA))).status).toBe(403);
    expect((await request(app).get('/api/v1/company/overview').set(as(tokenB))).status).toBe(200);
    await request(app).put(`/api/v1/superadmin/companies/${a._id}`).set(as(root)).send({ status: 'active' });
    expect((await request(app).get('/api/v1/operator/customers').set(as(token))).status).toBe(200);
  });

  it('moves operators between companies and refuses to delete a company that has some', async () => {
    expect((await request(app).delete(`/api/v1/superadmin/companies/${a._id}`).set(as(root))).status).toBe(409);
    expect((await request(app).put(`/api/v1/superadmin/tenants/${opA._id}/company`).set(as(root)).send({ companyId: String(b._id) })).status).toBe(200);
    expect((await request(app).get('/api/v1/operator/customers').set(as(tokenA)).set('x-tenant-slug', opA.slug)).status).toBe(403);
    expect((await request(app).get('/api/v1/operator/customers').set(as(tokenB)).set('x-tenant-slug', opA.slug)).status).toBe(200);
  });
});
