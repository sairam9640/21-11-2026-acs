import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import mongoose from 'mongoose';
import request from 'supertest';
import { app } from '../src/index.js';
import { Tenant } from '../src/models/Tenant.js';
import { User } from '../src/models/User.js';
import { Customer } from '../src/models/Customer.js';
import { Device } from '../src/models/Device.js';
import { CustomerPlan } from '../src/models/CustomerPlan.js';
import { CwmpVendorProfiles } from '../src/services/cwmpVendorProfiles.js';
import { generateToken } from '../src/middleware/auth.js';
import { madeUp } from './helpers/madeUp.js';

const secret1 = madeUp('Pw1');
const secret2 = madeUp('Pw1');
const secret3 = madeUp('Pw1');
const secret4 = madeUp('Pw1');

describe('Customer Auth (Strict OTP & Password), Plan Sync, VLAN Tagging, Wi-Fi & Speedtest', () => {
  let tenant: any;
  let operatorUser: any;
  let operatorToken: string;
  let createdPlanId: string;
  let device: any;
  let customerId: string;
  let accountNumber: string;
  let customerToken: string;

  beforeAll(async () => {
    if (mongoose.connection.readyState === 0) {
      await mongoose.connect(process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/ai_isp_os_test_db');
    }

    const rand = Date.now();
    tenant = await Tenant.create({
      name: `Cust Auth Plan Test ISP ${rand}`,
      slug: `cust_plan_test_${rand}`,
      subdomain: `custplantest_${rand}.ai-ispos.com`,
      operatorKey: `opk_cust_plan_${rand}`,
      owner: { name: 'Admin', email: `admin_${rand}@test.local`, phone: `+919000${String(rand).slice(-6)}` },
      status: 'active',
    });

    operatorUser = await User.create({
      tenantId: tenant._id,
      email: `op_${rand}@test.local`,
      phone: `+919000${String(rand).slice(-6)}`,
      fullName: 'Plan & Auth Admin',
      role: 'operator_admin',
      permissions: ['CUSTOMER_ALL', 'DEVICE_ALL'],
      status: 'active',
    });

    operatorToken = generateToken({
      userId: operatorUser._id.toString(),
      email: operatorUser.email,
      role: operatorUser.role,
      tenantId: tenant._id.toString(),
      permissions: operatorUser.permissions,
    });

    device = await Device.create({
      tenantId: tenant._id,
      deviceIdStr: `ONT-PLAN-VLAN-${rand}`,
      serialNumber: `SYRO-VLAN-${rand}`,
      macAddress: `AA:BB:CC:11:22:${String(rand).slice(-2)}`,
      status: 'online',
      currentRxPowerDbm: -19.2,
      rawParameters: {
        'InternetGatewayDevice.LANDevice.1.WLANConfiguration.1.SSID': 'Home_24G_Test',
        'InternetGatewayDevice.LANDevice.1.WLANConfiguration.1.Standard': 'b,g,n',
        'InternetGatewayDevice.LANDevice.1.WLANConfiguration.1.PreSharedKey.1.KeyPassphrase': secret3,
        'InternetGatewayDevice.LANDevice.1.WLANConfiguration.5.SSID': 'Home_5G_Test',
        'InternetGatewayDevice.LANDevice.1.WLANConfiguration.5.Standard': 'a,n,ac',
        'InternetGatewayDevice.LANDevice.1.WLANConfiguration.5.PreSharedKey.1.KeyPassphrase': secret4,
        'InternetGatewayDevice.WANDevice.1.WANConnectionDevice.2.X_CT-COM_WANEponLinkConfig.VLANIDMark': '245',
        'InternetGatewayDevice.WANDevice.1.WANConnectionDevice.2.WANPPPConnection.1.Name': '2_INTERNET_R_VID_245',
        'InternetGatewayDevice.WANDevice.1.WANConnectionDevice.2.WANPPPConnection.1.X_CT-COM_ServiceList': 'INTERNET',
        'InternetGatewayDevice.WANDevice.1.WANConnectionDevice.2.WANPPPConnection.1.Username': 'pppoe_vlan245@isp',
      },
      wanProfiles: [
        {
          name: '2_INTERNET_R_VID_245',
          connectionType: 'PPPoE',
          serviceType: 'INTERNET',
          bearerService: 'INTERNET',
          cpeObjectPath: 'InternetGatewayDevice.WANDevice.1.WANConnectionDevice.2.WANPPPConnection.1.',
          pppoeUsername: 'pppoe_vlan245@isp',
          vlanId: undefined as any,
          vlanEnabled: false,
        },
      ],
    });
  });

  afterAll(async () => {
    if (tenant?._id) {
      await CustomerPlan.deleteMany({ tenantId: tenant._id });
      await Customer.deleteMany({ tenantId: tenant._id });
      await Device.deleteMany({ tenantId: tenant._id });
      await User.deleteMany({ tenantId: tenant._id });
      await Tenant.deleteOne({ _id: tenant._id });
    }
  });

  it('1. Operator creates a new plan in Plans & Subscriptions and sees it in active catalog', async () => {
    const createPlanRes = await request(app)
      .post('/api/v1/operator/plans/catalog')
      .set('Authorization', `Bearer ${operatorToken}`)
      .set('x-tenant-slug', tenant.slug)
      .send({
        name: 'Turbo Fiber 150 Mbps',
        code: 'TURBO-150',
        price: 799,
        billingCycleDays: 30,
        downloadSpeedMbps: 150,
        uploadSpeedMbps: 150,
        dataLimitGb: 0,
      });

    expect(createPlanRes.status).toBe(201);
    expect(createPlanRes.body.success).toBe(true);
    createdPlanId = createPlanRes.body.plan._id;

    const listRes = await request(app)
      .get('/api/v1/operator/plans/catalog?status=active')
      .set('Authorization', `Bearer ${operatorToken}`)
      .set('x-tenant-slug', tenant.slug);

    expect(listRes.status).toBe(200);
    expect(listRes.body.plans.some((p: any) => p._id === createdPlanId && p.name === 'Turbo Fiber 150 Mbps')).toBe(true);
  });

  it('2. Creating customer with catalog planId & ONT binds plan, increments subscribers, and preserves Tagged VLAN 245', async () => {
    const custPhone = `+9198765${String(Date.now()).slice(-5)}`;
    const createCustRes = await request(app)
      .post('/api/v1/operator/customers')
      .set('Authorization', `Bearer ${operatorToken}`)
      .set('x-tenant-slug', tenant.slug)
      .send({
        fullName: 'Ramesh Test Subscriber',
        phone: custPhone,
        email: `ramesh_${Date.now()}@example.com`,
        servicePlan: {
          planId: createdPlanId,
          name: 'Turbo Fiber 150 Mbps',
        },
        wanConfig: {
          connectionType: 'PPPoE',
          pppoeUsername: 'pppoe_vlan245@isp',
          pppoePassword: secret1,
          vlanMode: 'TAG',
          vlanEnabled: true,
          vlanId: 245,
        },
        assignedDeviceId: device._id.toString(),
      });

    expect(createCustRes.status).toBe(201);
    expect(createCustRes.body.success).toBe(true);
    customerId = createCustRes.body.customer._id;
    accountNumber = createCustRes.body.customer.accountNumber;
    expect(createCustRes.body.customer.servicePlan.name).toBe('Turbo Fiber 150 Mbps');
    expect(createCustRes.body.customer.servicePlan.downloadSpeedMbps).toBe(150);
    expect(createCustRes.body.customer.wanConfig.vlanId).toBe(245);
    expect(createCustRes.body.customer.wanConfig.vlanMode).toBe('TAG');
    expect(createCustRes.body.customer.wanConfig.vlanEnabled).toBe(true);

    const updatedPlan = await CustomerPlan.findById(createdPlanId);
    expect(updatedPlan?.activeSubscribersCount).toBe(1);

    const c360Res = await request(app)
      .get(`/api/v1/operator/customers/${customerId}/360`)
      .set('Authorization', `Bearer ${operatorToken}`)
      .set('x-tenant-slug', tenant.slug);

    expect(c360Res.status).toBe(200);
    const wanProf = c360Res.body.data.device.wanProfiles[0];
    expect(wanProf.vlanId).toBe(245);
    expect(wanProf.vlanMode).toBe('TAG');
    expect(wanProf.vlanEnabled).toBe(true);
    expect(c360Res.body.data.wanCredentials.pppoePassword).toBe(secret1);
    expect(c360Res.body.data.customer.wanConfig.pppoePassword).toBe(secret1);
  });

  it('3. Customer login strictly rejects hardcoded 123456 OTP and allows ONLY real DB OTP', async () => {
    // Request real OTP WITHOUT passing tenantSlug (verifying cross-tenant lookup)
    const reqOtpRes = await request(app)
      .post('/api/v1/auth/customer/request-otp')
      .send({ customerNumber: accountNumber });

    expect(reqOtpRes.status).toBe(200);
    expect(reqOtpRes.body.success).toBe(true);

    const custUser = await User.findOne({ customerId });
    const realOtp = custUser?.otpCode;
    expect(realOtp).toMatch(/^\d{6}$/);

    // Ensure 123456 is rejected when it differs from realOtp
    if (realOtp !== '123456') {
      const fakeOtpRes = await request(app)
        .post('/api/v1/auth/customer/login')
        .send({ customerNumber: accountNumber, otp: '123456' });
      expect(fakeOtpRes.status).toBe(401);
      expect(fakeOtpRes.body.success).toBe(false);
    }

    // Real OTP succeeds
    const validOtpRes = await request(app)
      .post('/api/v1/auth/customer/login')
      .send({ customerNumber: accountNumber, otp: realOtp });

    expect(validOtpRes.status).toBe(200);
    expect(validOtpRes.body.success).toBe(true);
    expect(validOtpRes.body.token).toBeTruthy();
    customerToken = validOtpRes.body.token;
  });

  it('4. Customer password login rejects uninitialized password, allows OTP set-password, and logs in with password', async () => {
    const uninitPwdRes = await request(app)
      .post('/api/v1/auth/customer/login')
      .send({ customerNumber: accountNumber, password: 'anypassword' });
    expect(uninitPwdRes.status).toBe(401);
    expect(uninitPwdRes.body.code).toBe('PASSWORD_NOT_SET');

    // Request OTP to set password
    const otpReq = await request(app)
      .post('/api/v1/auth/customer/request-otp')
      .send({ customerNumber: accountNumber });
    expect(otpReq.status).toBe(200);
    const custUser = await User.findOne({ customerId });
    const otp = custUser?.otpCode;

    const setPwdRes = await request(app)
      .post('/api/v1/auth/customer/set-password')
      .send({ customerNumber: accountNumber, otp, newPassword: secret2 });
    expect(setPwdRes.status).toBe(200);
    expect(setPwdRes.body.success).toBe(true);
    expect(setPwdRes.body.token).toBeTruthy();

    // Wrong password fails
    const badPwdRes = await request(app)
      .post('/api/v1/auth/customer/login')
      .send({ customerNumber: accountNumber, password: 'WrongPassword' });
    expect(badPwdRes.status).toBe(401);

    // Correct password logs in
    const okPwdRes = await request(app)
      .post('/api/v1/auth/customer/login')
      .send({ customerNumber: accountNumber, password: secret2 });
    expect(okPwdRes.status).toBe(200);
    expect(okPwdRes.body.success).toBe(true);
    customerToken = okPwdRes.body.token;
  });

  it('5. Customer home returns live Wi-Fi SSIDs, passwords, and Tagged VLAN 245', async () => {
    const homeRes = await request(app)
      .get('/api/v1/customer/home')
      .set('Authorization', `Bearer ${customerToken}`);

    expect(homeRes.status).toBe(200);
    expect(homeRes.body.wifi.ssid24).toBe('Home_24G_Test');
    expect(homeRes.body.wifi.password24).toBe(secret3);
    expect(homeRes.body.wifi.ssid5g).toBe('Home_5G_Test');
    expect(homeRes.body.wifi.password5g).toBe(secret4);
    expect(Array.isArray(homeRes.body.wifi.ssids)).toBe(true);
    expect(homeRes.body.wifi.ssids.length).toBeGreaterThanOrEqual(2);
    expect(homeRes.body.wan.vlanId).toBe(245);
    expect(homeRes.body.wan.vlanMode).toBe('TAG');
    expect(homeRes.body.wan.vlanEnabled).toBe(true);
    expect(homeRes.body.wan.pppoePassword).toBe(secret1);
  });

  it('7. Connected client extraction separates active online devices from previously connected offline history', () => {
    const merged = CwmpVendorProfiles.extractAndMergeConnectedClients(
      {
        'InternetGatewayDevice.LANDevice.1.Hosts.Host.1.MACAddress': '11:22:33:44:55:66',
        'InternetGatewayDevice.LANDevice.1.Hosts.Host.1.IPAddress': '192.168.1.10',
        'InternetGatewayDevice.LANDevice.1.Hosts.Host.1.HostName': 'Active-Phone',
        'InternetGatewayDevice.LANDevice.1.Hosts.Host.1.Active': '1',
        'InternetGatewayDevice.LANDevice.1.Hosts.Host.2.MACAddress': 'AA:BB:CC:DD:EE:FF',
        'InternetGatewayDevice.LANDevice.1.Hosts.Host.2.IPAddress': '192.168.1.11',
        'InternetGatewayDevice.LANDevice.1.Hosts.Host.2.HostName': 'Idle-TV',
        'InternetGatewayDevice.LANDevice.1.Hosts.Host.2.Active': '0',
      },
      {
        deviceOnline: true,
        existingClients: [
          {
            mac: '99:88:77:66:55:44',
            name: 'Old-Laptop',
            hostname: 'Old-Laptop',
            ip: '192.168.1.22',
            band: '5GHz',
            connected: true,
            lastSeen: new Date(Date.now() - 3600_000),
          },
        ],
      }
    );

    const active = merged.filter((c) => c.connected && c.status === 'Online');
    const inactive = merged.filter((c) => !c.connected && c.status === 'Offline');
    expect(active.map((c) => c.mac)).toEqual(['11:22:33:44:55:66']);
    expect(inactive.map((c) => c.mac).sort()).toEqual(['99:88:77:66:55:44', 'AA:BB:CC:DD:EE:FF']);
  });

  it('6. Ookla-style speedtest config, ping, download and upload endpoints stream cleanly without buffering', async () => {
    const cfgRes = await request(app).get('/api/speedtest/config');
    expect(cfgRes.status).toBe(200);
    expect(cfgRes.body.success).toBe(true);
    expect(cfgRes.headers['x-accel-buffering']).toBe('no');

    const pingRes = await request(app).get('/api/speedtest/ping?t=1000');
    expect(pingRes.status).toBe(200);
    expect(pingRes.body.pong).toBe(true);

    const dlRes = await request(app).get('/api/speedtest/download?bytes=262144');
    expect(dlRes.status).toBe(200);
    expect(dlRes.headers['content-encoding']).toBe('identity');
    expect(dlRes.body.length).toBe(262144);

    const uploadBuf = Buffer.alloc(131072, 0x7b);
    const ulRes = await request(app)
      .post('/api/speedtest/upload')
      .set('Content-Type', 'application/octet-stream')
      .send(uploadBuf);
    expect(ulRes.status).toBe(200);
    expect(ulRes.body.success).toBe(true);
    expect(ulRes.body.receivedBytes).toBe(131072);
    expect(ulRes.body.speedMbps).toBeGreaterThan(0);
  });
});
