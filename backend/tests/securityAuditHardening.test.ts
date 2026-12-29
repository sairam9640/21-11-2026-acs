import crypto from 'crypto';
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import mongoose, { Types } from 'mongoose';
import request from 'supertest';
import bcrypt from 'bcryptjs';
import { app } from '../src/index.js';
import { Tenant } from '../src/models/Tenant.js';
import { User } from '../src/models/User.js';
import { Device } from '../src/models/Device.js';
import { Customer } from '../src/models/Customer.js';
import { PaymentGatewayConfig } from '../src/models/PaymentGatewayConfig.js';
import { PaymentTransaction } from '../src/models/PaymentTransaction.js';
import { Firmware } from '../src/models/Firmware.js';
import { PaymentGatewayService, GatewayCrypto } from '../src/services/paymentGatewayService.js';
import { CwmpService } from '../src/services/cwmpService.js';
import { FirmwareService } from '../src/services/firmwareService.js';
import { DeviceManagementService } from '../src/services/deviceManagementService.js';
import { DeviceCommand } from '../src/models/DeviceCommand.js';
import { seedDatabase } from '../src/seed.js';
import { madeUp } from './helpers/madeUp.js';

const secret1 = madeUp('Pw1');
const secret2 = madeUp('Pw1');
const secret3 = madeUp('Pw1');
const secret4 = madeUp('Pw1');
const secret5 = madeUp('Pw1');
const secret6 = madeUp('Pw1');

describe('Security Audit Hardening & Regression Suite', () => {
  let tenantA: any;
  let tenantB: any;
  let techWithPass: any;
  let techWithoutPass: any;
  let testFirmware: any;

  beforeAll(async () => {
    const mongoUri = process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/ai_isp_os_test_db';
    if (mongoose.connection.readyState === 0) {
      await mongoose.connect(mongoUri);
    }

    await Tenant.deleteMany({ slug: { $in: ['sec_alpha', 'sec_alpha_two'] } });
    await User.deleteMany({ email: { $in: ['tech_pass@sec.local', 'tech_nopass@sec.local'] } });
    await Device.deleteMany({ serialNumber: { $in: ['SEC-DEV-A', 'SEC-DEV-B'] } });

    tenantA = await Tenant.create({
      name: 'Security Alpha Fiber',
      displayName: 'Security Alpha',
      slug: 'sec_alpha',
      subdomain: 'sec-alpha.test.local',
      operatorKey: 'op_sec_alpha',
      cwmpPassword: secret1,
      status: 'active',
      owner: { name: 'Alpha Admin', email: 'alpha@sec.local', phone: '+919111111111' },
      plan: {
        name: 'Standard',
        maxCustomers: 100,
        maxDevices: 100,
        maxTechnicians: 10,
        monthlyFee: 1000,
        currency: 'INR',
        billingCycle: 'monthly',
        features: [],
      },
      branding: {
        logoUrl: '',
        primaryColor: '#2563eb',
        secondaryColor: '#0f172a',
        companyName: 'Alpha',
        supportPhone: '',
        supportEmail: '',
        portalTitle: 'Alpha Portal',
      },
      featureEntitlements: {
        tr069Acs: true,
        tr369Usp: true,
        fiberGis: true,
        aiCommandCenter: true,
        technicianDispatch: true,
        customerApp: true,
        whatsappAlerts: true,
        opticalDiagnostics: true,
      },
      opticalThresholds: { warningDbm: -24.5, criticalDbm: -27.0 },
      timezone: 'Asia/Kolkata',
      locale: 'en-IN',
    });

    tenantB = await Tenant.create({
      name: 'Security Alpha Two',
      displayName: 'Security Alpha Two',
      slug: 'sec_alpha_two',
      subdomain: 'sec-alpha-two.test.local',
      operatorKey: 'op_sec_alpha_two',
      cwmpPassword: secret3,
      status: 'active',
      owner: { name: 'Beta Admin', email: 'beta@sec.local', phone: '+919222222222' },
      plan: {
        name: 'Standard',
        maxCustomers: 100,
        maxDevices: 100,
        maxTechnicians: 10,
        monthlyFee: 1000,
        currency: 'INR',
        billingCycle: 'monthly',
        features: [],
      },
      branding: {
        logoUrl: '',
        primaryColor: '#2563eb',
        secondaryColor: '#0f172a',
        companyName: 'Alpha Two',
        supportPhone: '',
        supportEmail: '',
        portalTitle: 'Alpha Two Portal',
      },
      featureEntitlements: {
        tr069Acs: true,
        tr369Usp: true,
        fiberGis: true,
        aiCommandCenter: true,
        technicianDispatch: true,
        customerApp: true,
        whatsappAlerts: true,
        opticalDiagnostics: true,
      },
      opticalThresholds: { warningDbm: -24.5, criticalDbm: -27.0 },
      timezone: 'Asia/Kolkata',
      locale: 'en-IN',
    });

    const hash = await bcrypt.hash(secret5, 10);
    techWithPass = await User.create({
      tenantId: tenantA._id,
      email: 'tech_pass@sec.local',
      phone: '+919876500001',
      fullName: 'Verified Tech',
      role: 'technician',
      status: 'active',
      passwordHash: hash,
      permissions: ['WORKORDER_READ', 'WORKORDER_UPDATE'],
    });

    techWithoutPass = await User.create({
      tenantId: tenantA._id,
      email: 'tech_nopass@sec.local',
      phone: '+919876500002',
      fullName: 'Unset Password Tech',
      role: 'technician',
      status: 'active',
      permissions: ['WORKORDER_READ', 'WORKORDER_UPDATE'],
    });

    testFirmware = await Firmware.create({
      tenantId: tenantA._id,
      vendor: 'Nokia',
      modelName: 'G-140W-F',
      targetVersion: `V_SEC_${Date.now()}`,
      fileName: 'sec-test.bin',
      fileSize: 1024,
      filePath: '/tmp/nonexistent-sec-test.bin',
      isPublished: true,
    });
  });

  afterAll(async () => {
    await Firmware.deleteMany({ _id: testFirmware?._id });
    await PaymentGatewayConfig.deleteMany({ tenantId: tenantA?._id });
    await PaymentTransaction.deleteMany({ tenantId: tenantA?._id });
    await Customer.deleteMany({ tenantId: tenantA?._id });
    await User.deleteMany({ _id: { $in: [techWithPass?._id, techWithoutPass?._id].filter(Boolean) } });
    await Device.deleteMany({ serialNumber: { $in: ['SEC-DEV-A', 'SEC-DEV-B'] } });
    await Tenant.deleteMany({ _id: { $in: [tenantA?._id, tenantB?._id].filter(Boolean) } });
  });

  it('1. Technician login strictly rejects phone-only requests and unset passwords', async () => {
    const resNoCreds = await request(app)
      .post('/api/v1/auth/technician/login')
      .send({ phone: '9876500001', tenantSlug: 'sec_alpha' });
    expect(resNoCreds.status).toBe(400);
    expect(resNoCreds.body.token).toBeUndefined();

    const resUnsetHash = await request(app)
      .post('/api/v1/auth/technician/login')
      .send({ phone: '9876500002', password: secret4, tenantSlug: 'sec_alpha' });
    expect(resUnsetHash.status).toBe(401);
    expect(resUnsetHash.body.token).toBeUndefined();

    const resWrongPass = await request(app)
      .post('/api/v1/auth/technician/login')
      .send({ phone: '9876500001', password: 'WrongPassword', tenantSlug: 'sec_alpha' });
    expect(resWrongPass.status).toBe(401);

    const resValid = await request(app)
      .post('/api/v1/auth/technician/login')
      .send({ phone: '9876500001', password: secret5, tenantSlug: 'sec_alpha' });
    expect(resValid.status).toBe(200);
    expect(resValid.body.success).toBe(true);
    expect(resValid.body.token).toBeTruthy();
  });

  it('2. Payment webhooks enforce cryptographic HMAC verification over raw body bytes', async () => {
    const webhookSecret = secret2;
    await PaymentGatewayConfig.create({
      tenantId: tenantA._id,
      gateway: 'RAZORPAY',
      displayName: 'Razorpay Test',
      isEnabled: true,
      isTestMode: true,
      encryptedCredentials: GatewayCrypto.encrypt({ keyId: 'rzp_test_1', keySecret: 'secret_1' }),
      publicMetadata: { keyId: 'rzp_test_1', currency: 'INR' },
      webhookEndpointUrl: '/api/v1/webhooks/payments/razorpay/sec_alpha',
      webhookSecretEncrypted: JSON.stringify(GatewayCrypto.encrypt({ secret: webhookSecret })),
    });

    const customer = await Customer.create({
      tenantId: tenantA._id,
      accountNumber: `SEC-ACC-${Date.now()}`,
      serviceId: `SEC-SVC-${Date.now()}`,
      fullName: 'Webhook Test Subscriber',
      phone: '+919777777771',
      status: 'active',
    });

    const txnId = `TXN-SEC-${Date.now()}`;
    const orderId = `ord_sec_${Date.now()}`;
    await PaymentTransaction.create({
      tenantId: tenantA._id,
      customerId: customer._id,
      accountNumber: customer.accountNumber,
      customerName: customer.fullName,
      customerPhone: customer.phone,
      transactionId: txnId,
      orderId,
      gateway: 'RAZORPAY',
      amount: 999,
      currency: 'INR',
      netAmount: 999,
      status: 'INITIATED',
      settlementStatus: 'PENDING',
      paymentMode: 'UPI',
      idempotencyKey: `idem_${txnId}`,
    });

    const payloadBody = {
      event: 'payment.captured',
      payload: { payment: { entity: { id: 'pay_sec_1', order_id: orderId, amount: 99900 } } },
    };
    const rawStr = JSON.stringify(payloadBody);

    // Unsigned request must be rejected 401
    const unsignedRes = await request(app)
      .post('/api/v1/webhooks/payments/razorpay/sec_alpha')
      .set('Content-Type', 'application/json')
      .send(rawStr);
    expect(unsignedRes.status).toBe(401);

    // Tampered signature must be rejected 401
    const tamperedRes = await request(app)
      .post('/api/v1/webhooks/payments/razorpay/sec_alpha')
      .set('Content-Type', 'application/json')
      .set('x-razorpay-signature', 'deadbeefdeadbeef')
      .send(rawStr);
    expect(tamperedRes.status).toBe(401);

    // Valid HMAC signature must succeed and settle transaction
    const validSig = crypto.createHmac('sha256', webhookSecret).update(rawStr).digest('hex');
    const validRes = await request(app)
      .post('/api/v1/webhooks/payments/razorpay/sec_alpha')
      .set('Content-Type', 'application/json')
      .set('x-razorpay-signature', validSig)
      .send(rawStr);
    expect(validRes.status).toBe(200);
    expect(validRes.body.success).toBe(true);

    const updatedTxn = await PaymentTransaction.findOne({ transactionId: txnId });
    expect(updatedTxn?.status).toBe('SUCCESS');
  });

  it('3. CORS does not reflect arbitrary untrusted origins', async () => {
    const res = await request(app)
      .get('/health/live')
      .set('Origin', 'https://evil-attacker.example.com');
    expect(res.status).toBe(200);
    expect(res.headers['access-control-allow-origin']).toBeUndefined();
  });

  it('4. CwmpService.resolveTenant requires exact slug match (no prefix collision or fallback)', async () => {
    const exactMatch = await CwmpService.resolveTenant(undefined, 'sec_alpha');
    expect(exactMatch?._id.toString()).toBe(tenantA._id.toString());

    const partialPrefix = await CwmpService.resolveTenant(undefined, 'sec_alp');
    expect(partialPrefix).toBeNull();

    const regexInjectionAttempt = await CwmpService.resolveTenant(undefined, 'sec_.*');
    expect(regexInjectionAttempt).toBeNull();

    const unmapped = await CwmpService.resolveTenant('unknown.example.net:7547', undefined);
    expect(unmapped).toBeNull();
  });

  it('5. TR-069 CWMP Auth rejects username/slug as password and enforces configured secrets', async () => {
    const prevAuth = process.env.CWMP_REQUIRE_AUTH;
    const prevEnv = process.env.NODE_ENV;
    process.env.CWMP_REQUIRE_AUTH = 'true';
    process.env.NODE_ENV = 'production';
    try {
      const challenge = await request(app).post('/tr069/sec_alpha').set('Content-Type', 'text/xml').send('<Inform/>');
      expect(challenge.status).toBe(401);
      const authHeader = challenge.headers['www-authenticate'] as string;
      const nonce = authHeader.match(/nonce="([^"]+)"/)![1];

      const md5 = (s: string) => crypto.createHash('md5').update(s).digest('hex');
      const uri = '/tr069/sec_alpha';
      const nc = '00000001';
      const cnonce = 'abcdef01';
      const makeDigest = (user: string, pass: string) => {
        const ha1 = md5(`${user}:ACS:${pass}`);
        const ha2 = md5(`POST:${uri}`);
        const resp = md5(`${ha1}:${nonce}:${nc}:${cnonce}:auth:${ha2}`);
        return `Digest username="${user}", realm="ACS", nonce="${nonce}", uri="${uri}", qop=auth, nc=${nc}, cnonce="${cnonce}", response="${resp}"`;
      };

      // Reject slug-as-password
      const slugPassRes = await request(app)
        .post(uri)
        .set('Content-Type', 'text/xml')
        .set('Authorization', makeDigest('ont_user', 'sec_alpha'))
        .send('<Inform/>');
      expect(slugPassRes.status).toBe(401);

      // Reject username-as-password
      const userPassRes = await request(app)
        .post(uri)
        .set('Content-Type', 'text/xml')
        .set('Authorization', makeDigest('ont_user', 'ont_user'))
        .send('<Inform/>');
      expect(userPassRes.status).toBe(401);
    } finally {
      if (prevAuth === undefined) delete process.env.CWMP_REQUIRE_AUTH;
      else process.env.CWMP_REQUIRE_AUTH = prevAuth;
      process.env.NODE_ENV = prevEnv;
    }
  });

  it('6. Firmware download requires valid signed CPE token or authenticated operator JWT', async () => {
    const unauth = await request(app).get(`/firmware/download/${testFirmware._id}`);
    expect(unauth.status).toBe(401);

    const forged = await request(app).get(`/firmware/download/${testFirmware._id}?exp=9999999999&token=badhex`);
    expect(forged.status).toBe(401);

    const { exp, token } = FirmwareService.generateSignedDownloadParams(testFirmware._id, tenantA._id);
    expect(FirmwareService.verifySignedDownloadParams(testFirmware._id, tenantA._id, token, exp)).toBe(true);
    expect(FirmwareService.verifySignedDownloadParams(testFirmware._id, tenantB._id, token, exp)).toBe(false);
  });

  it('7. seedDatabase refuses to wipe non-empty database without CONFIRM_DESTRUCTIVE_SEED', async () => {
    const prevConfirm = process.env.CONFIRM_DESTRUCTIVE_SEED;
    delete process.env.CONFIRM_DESTRUCTIVE_SEED;
    try {
      await expect(seedDatabase()).rejects.toThrow(/REFUSING DESTRUCTIVE SEED/i);
    } finally {
      if (prevConfirm !== undefined) process.env.CONFIRM_DESTRUCTIVE_SEED = prevConfirm;
    }
  });

  it('8. BLOCK_CLIENT / UNBLOCK_CLIENT transitions cleanly without stalling in pending queue', async () => {
    const dev = await Device.create({
      tenantId: tenantA._id,
      serialNumber: 'SEC-DEV-A',
      vendor: 'SYROTECH',
      modelName: 'SY-GPON-1110',
      status: 'online',
      connectedClients: [
        {
          mac: 'AA:BB:CC:DD:EE:11',
          hostname: 'Phone-01',
          ip: '192.168.1.50',
          interfaceType: '5GHz',
          connected: true,
          isBlocked: false,
          lastSeen: new Date(),
        },
      ],
    });

    try {
      // One device cannot be shut out over TR-069; saying so is better than a mark that does nothing
      await expect(
        DeviceManagementService.queueAndExecuteCommand({
          tenantId: tenantA._id,
          deviceId: dev._id,
          action: 'BLOCK_CLIENT',
          parameters: { mac: 'AA:BB:CC:DD:EE:11' },
          user: { id: techWithPass._id.toString(), role: 'operator_admin', email: 'alpha@sec.local' },
          correlationId: 'blk_test_1',
        })
      ).rejects.toThrow('change the Wi-Fi password');
      const afterBlock = await Device.findById(dev._id);
      expect(afterBlock?.connectedClients?.[0]?.isBlocked).toBe(false);
      expect(await DeviceCommand.countDocuments({ deviceId: dev._id })).toBe(0);
      await Device.updateOne({ _id: dev._id }, { $set: { 'connectedClients.0.isBlocked': true } });

      const unblockRes = await DeviceManagementService.queueAndExecuteCommand({
        tenantId: tenantA._id,
        deviceId: dev._id,
        action: 'UNBLOCK_CLIENT',
        parameters: { mac: 'AA:BB:CC:DD:EE:11' },
        user: { id: techWithPass._id.toString(), role: 'operator_admin', email: 'alpha@sec.local' },
        correlationId: 'unblk_test_1',
      });
      expect(unblockRes.status).toBe('verified');

      const afterUnblock = await Device.findById(dev._id);
      expect(afterUnblock?.connectedClients?.[0]?.isBlocked).toBe(false);
    } finally {
      await DeviceCommand.deleteMany({ deviceId: dev._id });
      await Device.deleteOne({ _id: dev._id });
    }
  });

  it('9. DeviceCommand schema accepts all TR-069 v1.3 actions without ValidationError', async () => {
    const dev = await Device.create({
      tenantId: tenantA._id,
      serialNumber: `V13-ENUM-${Date.now()}`,
      macAddress: 'AA:CC:DD:EE:FF:01',
      status: 'online',
    });

    try {
      for (const action of ['GetAllQueuedTransfers', 'ScheduleDownload', 'CancelTransfer', 'ChangeDUState'] as const) {
        const cmd = await DeviceCommand.create({
          tenantId: tenantA._id,
          deviceId: dev._id,
          action,
          status: 'queued',
          parameters: {},
          requestedBy: { userId: techWithPass._id.toString(), role: 'operator_admin', email: 'alpha@sec.local' },
          correlationId: `v13_${action}_${Date.now()}`,
        });
        expect(cmd.action).toBe(action);
      }
    } finally {
      await DeviceCommand.deleteMany({ deviceId: dev._id });
      await Device.deleteOne({ _id: dev._id });
    }
  });

  it('10. Cross-tenant DeviceManagementService command queueing fails & customer IDOR ?customerId is blocked', async () => {
    const { generateToken } = await import('../src/middleware/auth.js');
    const devB = await Device.create({
      tenantId: tenantB._id,
      serialNumber: `CROSS-T-${Date.now()}`,
      macAddress: 'BB:CC:DD:EE:FF:02',
      status: 'online',
    });
    const custA1 = await Customer.create({
      tenantId: tenantA._id,
      accountNumber: `ACC-IDOR-1-${Date.now()}`,
      serviceId: `SRV-IDOR-1-${Date.now()}`,
      fullName: 'Alice Owner',
      phone: '+919911001101',
      email: `alice_${Date.now()}@sec.local`,
      status: 'active',
    });
    const custA2 = await Customer.create({
      tenantId: tenantA._id,
      accountNumber: `ACC-IDOR-2-${Date.now()}`,
      serviceId: `SRV-IDOR-2-${Date.now()}`,
      fullName: 'Bob Victim',
      phone: '+919911001102',
      email: `bob_${Date.now()}@sec.local`,
      status: 'active',
      wanConfig: { pppoeUsername: 'bob_secret_user', pppoePasswordEncrypted: 'BobTopSecret!' },
    });
    const aliceUser = await User.create({
      tenantId: tenantA._id,
      fullName: 'Alice Owner',
      email: custA1.email,
      phone: '+919911001103',
      passwordHash: await bcrypt.hash(secret6, 4),
      role: 'customer',
      customerId: custA1._id,
      status: 'active',
    });

    try {
      await expect(
        DeviceManagementService.queueAndExecuteCommand({
          tenantId: tenantA._id,
          deviceId: devB._id,
          action: 'GET_PARAMETERS',
          parameters: {},
          user: { id: techWithPass._id.toString(), role: 'operator_admin', email: 'alpha@sec.local' },
          correlationId: 'cross_tenant_block',
        })
      ).rejects.toThrow();

      const aliceToken = generateToken({
        userId: aliceUser._id.toString(),
        email: aliceUser.email,
        role: 'customer',
        tenantId: tenantA._id.toString(),
        permissions: ['read:own_profile'],
      });

      const homeRes = await request(app)
        .get(`/api/v1/customer/home?customerId=${custA2._id.toString()}`)
        .set('Authorization', `Bearer ${aliceToken}`);
      expect(homeRes.status).toBe(200);
      expect(homeRes.body.customer.id).toBe(custA1._id.toString());
      expect(homeRes.body.wan.pppoeUsername).not.toBe('bob_secret_user');
    } finally {
      await User.deleteOne({ _id: aliceUser._id });
      await Customer.deleteMany({ _id: { $in: [custA1._id, custA2._id] } });
      await Device.deleteOne({ _id: devB._id });
    }
  });

  it('11. Invoice generation & Bearer-authenticated download work and reject unauthenticated downloads', async () => {
    const { BillingEngineService } = await import('../src/services/billingEngineService.js');
    const { Invoice } = await import('../src/models/Invoice.js');
    const { generateToken } = await import('../src/middleware/auth.js');

    const opUser = await User.create({
      tenantId: tenantA._id,
      fullName: 'Op Billing Admin',
      email: `opbill_${Date.now()}@sec.local`,
      phone: '+919922003345',
      passwordHash: await bcrypt.hash(secret6, 4),
      role: 'operator_admin',
      status: 'active',
    });
    const cust = await Customer.create({
      tenantId: tenantA._id,
      accountNumber: `ACC-INV-${Date.now()}`,
      serviceId: `SRV-INV-${Date.now()}`,
      fullName: 'Invoice Subscriber',
      phone: '+919922003344',
      status: 'active',
      servicePlan: { name: 'Fiber 200M', monthlyFee: 999, price: 999, downloadSpeedMbps: 200 },
    });

    try {
      const opToken = generateToken({
        userId: opUser._id.toString(),
        email: opUser.email,
        role: 'operator_admin',
        tenantId: tenantA._id.toString(),
        permissions: ['*'],
      });

      const genRes = await request(app)
        .post('/api/v1/operator/billing/invoices/generate')
        .set('Authorization', `Bearer ${opToken}`)
        .send({ customerId: cust._id.toString(), taxRatePercent: 18 });
      expect(genRes.status).toBe(200);
      expect(genRes.body.success).toBe(true);
      const invId = genRes.body.invoice.invoiceId;

      const unauthDl = await request(app).get(`/api/v1/operator/billing/invoices/${invId}/download`);
      expect(unauthDl.status).toBe(401);

      const authDl = await request(app)
        .get(`/api/v1/operator/billing/invoices/${invId}/download`)
        .set('Authorization', `Bearer ${opToken}`);
      expect(authDl.status).toBe(200);
      expect(authDl.text).toContain('INVOICE');
      expect(authDl.text).toContain('Invoice Subscriber');
    } finally {
      await Invoice.deleteMany({ customerId: cust._id });
      await Customer.deleteOne({ _id: cust._id });
      await User.deleteOne({ _id: opUser._id });
    }
  });
});
