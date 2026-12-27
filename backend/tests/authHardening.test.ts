import { beforeEach, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import bcrypt from 'bcryptjs';
import mongoose from 'mongoose';
import { app } from '../src/index.js';
import { Tenant } from '../src/models/Tenant.js';
import { User } from '../src/models/User.js';
import { Customer } from '../src/models/Customer.js';
import { EmailService } from '../src/services/emailService.js';
import { WhatsAppService } from '../src/services/whatsAppService.js';
import { MAX_LOGIN_ATTEMPTS } from '../src/utils/authSecurity.js';

const AUTH = '/api/v1/auth';
const future = () => new Date(Date.now() + 600_000);

describe('Authentication hardening', () => {
  let tenant: any;

  const makeOperator = (extra: Record<string, unknown> = {}) =>
    User.create({
      tenantId: tenant._id,
      email: 'owner@hardening.test',
      phone: '+919812345678',
      fullName: 'Owner',
      role: 'operator_admin',
      status: 'active',
      ...extra,
    });

  beforeEach(async () => {
    await mongoose.connection.asPromise();
    vi.spyOn(WhatsAppService, 'sendOtpMessage').mockResolvedValue({ success: true } as any);
    vi.spyOn(EmailService, 'sendOtpEmail').mockResolvedValue({ success: true } as any);
    await Promise.all([Tenant.deleteMany({}), User.deleteMany({}), Customer.deleteMany({})]);
    tenant = await Tenant.create({
      name: 'Hardening ISP',
      displayName: 'Hardening ISP',
      slug: 'hardening',
      subdomain: 'hardening.isp.test',
      operatorKey: 'hardening-key',
      status: 'active',
      owner: { name: 'Owner', email: 'owner@hardening.test', phone: '+919812345678' },
    });
  });

  it('does not create a super admin from an OTP request', async () => {
    const res = await request(app).post(`${AUTH}/superadmin/request-otp`).send({ email: 'attacker@evil.test' });
    expect(res.status).toBe(403);
    expect(res.body.code).toBe('SETUP_REQUIRED');
    expect(await User.countDocuments({ role: 'super_admin' })).toBe(0);
  });

  it('refuses initial setup in production when no setup token is configured', async () => {
    const previous = process.env.NODE_ENV;
    process.env.NODE_ENV = 'production';
    try {
      const res = await request(app)
        .post(`${AUTH}/superadmin/register-initial`)
        .send({ fullName: 'A', email: 'attacker@evil.test', password: 'longenough1' });
      expect(res.status).toBe(403);
      expect(res.body.code).toBe('SETUP_TOKEN_NOT_CONFIGURED');
    } finally {
      process.env.NODE_ENV = previous;
    }
  });

  it('never accepts an arbitrary password for an operator that has none', async () => {
    const op = await makeOperator();
    const res = await request(app)
      .post(`${AUTH}/operator/login`)
      .send({ email: op.email, password: 'anything-goes', slug: 'hardening' });
    expect(res.status).toBe(401);
    expect((await User.findById(op._id))!.passwordHash).toBeUndefined();
  });

  it('keeps a suspended owner suspended when an OTP is requested', async () => {
    const op = await makeOperator({ status: 'suspended' });
    const res = await request(app).post(`${AUTH}/operator/request-otp`).send({ email: op.email });
    expect(res.status).toBe(403);
    const after = await User.findById(op._id);
    expect(after!.status).toBe('suspended');
    expect(after!.otpCode).toBeUndefined();
  });

  it('locks out guessing even when the correct code is finally sent', async () => {
    const op = await makeOperator({ otpCode: '123456', otpExpiresAt: future() });
    const attempt = (otp: string) =>
      request(app).post(`${AUTH}/operator/verify-otp`).send({ phone: op.email, slug: 'hardening', otp });
    for (let i = 0; i < MAX_LOGIN_ATTEMPTS; i++) expect((await attempt('000000')).status).toBe(401);
    expect((await attempt('123456')).status).toBe(429);
  });

  it('rejects an expired code', async () => {
    const op = await makeOperator({ otpCode: '123456', otpExpiresAt: new Date(Date.now() - 1000) });
    const res = await request(app)
      .post(`${AUTH}/operator/verify-otp`)
      .send({ phone: op.email, slug: 'hardening', otp: '123456' });
    expect(res.status).toBe(401);
  });

  describe('customer portal', () => {
    const makeCustomer = (extra: Record<string, unknown> = {}) =>
      Customer.create({
        tenantId: tenant._id,
        accountNumber: 'HRD-1001',
        serviceId: 'SRV-1001',
        fullName: 'Subscriber',
        phone: '+919800000001',
        email: 'subscriber@hardening.test',
        address: { street: '1 Main', city: 'Hyderabad', state: 'TS', zipCode: '500001' },
        servicePlan: {
          name: 'Basic',
          downloadSpeedMbps: 100,
          uploadSpeedMbps: 100,
          monthlyFee: 500,
          renewalDate: future(),
        },
        ...extra,
      } as any);

    it('accepts a code only once', async () => {
      await makeCustomer();
      const id = { customerNumber: 'HRD-1001', tenantSlug: 'hardening' };
      expect((await request(app).post(`${AUTH}/customer/request-otp`).send(id)).status).toBe(200);
      const otp = (await User.findOne({ role: 'customer' }))!.otpCode;
      expect((await request(app).post(`${AUTH}/customer/login`).send({ ...id, otp })).status).toBe(200);
      expect((await request(app).post(`${AUTH}/customer/login`).send({ ...id, otp })).status).toBe(401);
    });

    it('does not sign a subscriber in as staff who share an email or phone', async () => {
      const op = await makeOperator({ passwordHash: await bcrypt.hash('owner-password', 4) });
      await makeCustomer({ email: op.email, phone: op.phone });
      const id = { customerNumber: 'HRD-1001', tenantSlug: 'hardening' };
      expect((await request(app).post(`${AUTH}/customer/request-otp`).send(id)).status).toBe(200);
      expect((await User.findById(op._id))!.otpCode).toBeUndefined();
      const otp = (await User.findOne({ role: 'customer' }))!.otpCode;
      const res = await request(app).post(`${AUTH}/customer/login`).send({ ...id, otp });
      expect(res.status).toBe(200);
      expect(res.body.user.role).toBe('customer');
    });
  });
});

describe('Operator password sign-in without an ISP code', () => {
  const post = (body: any) => request(app).post('/api/v1/auth/operator/login').send(body);
  const isp = (slug: string) =>
    Tenant.create({
      name: slug, slug, subdomain: `${slug}.isp.test`, operatorKey: `${slug}-key`, status: 'active',
      owner: { name: 'O', email: `o@${slug}.test`, phone: '+919811111111' },
    } as any);
  const staff = async (tenantId: any) =>
    User.create({
      tenantId, email: 'staff@isp.test', phone: '+919822222222', fullName: 'Staff', role: 'operator_admin',
      status: 'active', passwordHash: await bcrypt.hash('Correct-Horse-9', 4),
    } as any);

  it('finds the ISP from the account, and asks for the code only when there are several', async () => {
    const one = await isp('ispone');
    await staff(one._id);
    const ok = await post({ email: 'staff@isp.test', password: 'Correct-Horse-9' });
    expect(ok.status).toBe(200);
    expect((await post({ email: 'nobody@isp.test', password: 'x' })).status).toBe(401);

    const two = await isp('isptwo');
    await staff(two._id);
    const many = await post({ email: 'staff@isp.test', password: 'Correct-Horse-9' });
    expect(many.body.code).toBe('ISP_CODE_REQUIRED');
    expect((await post({ email: 'staff@isp.test', password: 'Correct-Horse-9', slug: 'isptwo' })).status).toBe(200);
  });
});
