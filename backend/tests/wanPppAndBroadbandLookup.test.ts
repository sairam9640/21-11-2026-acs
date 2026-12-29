import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import mongoose from 'mongoose';
import { app } from '../src/index.js';
import { Tenant } from '../src/models/Tenant.js';
import { User } from '../src/models/User.js';
import { Customer } from '../src/models/Customer.js';
import { Device } from '../src/models/Device.js';
import { DeviceCommand } from '../src/models/DeviceCommand.js';
import { generateToken } from '../src/middleware/auth.js';
import { CwmpService } from '../src/services/cwmpService.js';
import { DeviceManagementService } from '../src/services/deviceManagementService.js';
import { evaluateDeviceLiveness } from '../src/utils/deviceLiveness.js';
import { madeUp } from './helpers/madeUp.js';

const secret1 = madeUp('Pw1');
const secret2 = madeUp('Pw1');

describe('WAN PPPoE Multi-Slot / TR-181 Sync & Broadband Lookup Telemetry', () => {
  const testSlug = 'wan_ppp_lookup_test';
  const serialTr098 = 'SYRO_WAN_PPP_098';
  const serialTr181 = 'NOKIA_WAN_PPP_181';
  let tenant: any;
  let operatorToken: string;

  beforeAll(async () => {
    const mongoUri = process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/ai_isp_os_test_db';
    if (mongoose.connection.readyState === 0) {
      await mongoose.connect(mongoUri);
    }
    await Device.deleteMany({ serialNumber: { $in: [serialTr098, serialTr181] } });
    await Customer.deleteMany({ accountNumber: { $in: ['ACC-WAN-098', 'ACC-WAN-181'] } });
    await User.deleteMany({ email: 'noc-wan-test@isp.local' });
    await Tenant.deleteMany({ slug: testSlug });

    tenant = await Tenant.create({
      name: 'Sri Sai Fiber Net',
      displayName: 'Sri Sai Fiber Net',
      slug: testSlug,
      subdomain: 'wanppp.test.in',
      operatorKey: 'op_wan_ppp_test',
      status: 'active',
      owner: { name: 'Admin', email: 'noc-wan-test@isp.local', phone: '+919848000022' },
      plan: { name: 'Pro', maxCustomers: 500, maxDevices: 500, maxTechnicians: 10, monthlyFee: 5000, currency: 'INR', billingCycle: 'monthly', features: [] },
      branding: { logoUrl: '', primaryColor: '#2563eb', secondaryColor: '#0f172a', companyName: 'Sri Sai', supportPhone: '', supportEmail: '', portalTitle: 'Portal' },
    });

    const opUser = await User.create({
      tenantId: tenant._id,
      email: 'noc-wan-test@isp.local',
      phone: '+919848000022',
      fullName: 'NOC Tester',
      role: 'operator_admin',
      permissions: ['ALL'],
    });

    operatorToken = generateToken({
      userId: opUser._id.toString(),
      email: opUser.email,
      role: opUser.role,
      tenantId: tenant._id.toString(),
      permissions: ['ALL'],
    });
  });

  afterAll(async () => {
    await Device.deleteMany({ serialNumber: { $in: [serialTr098, serialTr181] } });
    await Customer.deleteMany({ accountNumber: { $in: ['ACC-WAN-098', 'ACC-WAN-181'] } });
    await User.deleteMany({ email: 'noc-wan-test@isp.local' });
    await Tenant.deleteMany({ slug: testSlug });
  });

  it('extracts multi-slot TR-098 PPPoE on Slot 2 without letting Slot 1 TR069 overwrite username or partial GPV wipe Slot 1', async () => {
    await Device.create({
      tenantId: tenant._id,
      serialNumber: serialTr098,
      manufacturer: 'SYROTECH',
      modelName: 'SY-GPON-2020-WADONT',
      status: 'online',
    });

    const informXml = `<?xml version="1.0" encoding="UTF-8"?>
<soapenv:Envelope xmlns:soapenv="http://schemas.xmlsoap.org/soap/envelope/" xmlns:cwmp="urn:dslforum-org:cwmp-1-0">
  <soapenv:Body>
    <cwmp:Inform>
      <DeviceId><Manufacturer>SYROTECH</Manufacturer><OUI>00E04C</OUI><ProductClass>SY-GPON-2020-WADONT</ProductClass><SerialNumber>${serialTr098}</SerialNumber></DeviceId>
      <Event><EventStruct><EventCode>2 PERIODIC</EventCode><CommandKey></CommandKey></EventStruct></Event>
    </cwmp:Inform>
  </soapenv:Body>
</soapenv:Envelope>`;
    const infRes = await CwmpService.handleInform(informXml, '203.0.113.77', undefined, testSlug, '203.0.113.77:51001');
    await CwmpService.checkPendingRpcOrPoll('203.0.113.77', infRes.sessionId, undefined, testSlug, '203.0.113.77:51001');

    const gpvXml = `<?xml version="1.0" encoding="UTF-8"?>
<soapenv:Envelope xmlns:soapenv="http://schemas.xmlsoap.org/soap/envelope/" xmlns:cwmp="urn:dslforum-org:cwmp-1-0">
  <soapenv:Body>
    <cwmp:GetParameterValuesResponse>
      <ParameterList>
        <ParameterValueStruct><Name>InternetGatewayDevice.WANDevice.1.WANConnectionDevice.1.WANIPConnection.1.Name</Name><Value>1_TR069_VOIP_R_VID_100</Value></ParameterValueStruct>
        <ParameterValueStruct><Name>InternetGatewayDevice.WANDevice.1.WANConnectionDevice.1.WANIPConnection.1.X_CT-COM_ServiceList</Name><Value>TR069,VOICE</Value></ParameterValueStruct>
        <ParameterValueStruct><Name>InternetGatewayDevice.WANDevice.1.WANConnectionDevice.1.WANIPConnection.1.ConnectionStatus</Name><Value>Connected</Value></ParameterValueStruct>
        <ParameterValueStruct><Name>InternetGatewayDevice.WANDevice.1.WANConnectionDevice.1.WANIPConnection.1.ExternalIPAddress</Name><Value>10.220.4.18</Value></ParameterValueStruct>
        <ParameterValueStruct><Name>InternetGatewayDevice.WANDevice.1.WANConnectionDevice.1.X_CT-COM_WANGponLinkConfig.VLANIDMark</Name><Value>100</Value></ParameterValueStruct>
        <ParameterValueStruct><Name>InternetGatewayDevice.WANDevice.1.WANConnectionDevice.2.WANPPPConnection.1.Name</Name><Value>2_INTERNET_R_VID_502</Value></ParameterValueStruct>
        <ParameterValueStruct><Name>InternetGatewayDevice.WANDevice.1.WANConnectionDevice.2.WANPPPConnection.1.X_CT-COM_ServiceList</Name><Value>INTERNET</Value></ParameterValueStruct>
        <ParameterValueStruct><Name>InternetGatewayDevice.WANDevice.1.WANConnectionDevice.2.WANPPPConnection.1.Username</Name><Value>cust_multislot@ftth.isp.in</Value></ParameterValueStruct>
        <ParameterValueStruct><Name>InternetGatewayDevice.WANDevice.1.WANConnectionDevice.2.WANPPPConnection.1.ConnectionStatus</Name><Value>Connected</Value></ParameterValueStruct>
        <ParameterValueStruct><Name>InternetGatewayDevice.WANDevice.1.WANConnectionDevice.2.WANPPPConnection.1.ExternalIPAddress</Name><Value>203.0.113.77</Value></ParameterValueStruct>
        <ParameterValueStruct><Name>InternetGatewayDevice.WANDevice.1.WANConnectionDevice.2.WANPPPConnection.1.X_CT-COM_VlanID</Name><Value>502</Value></ParameterValueStruct>
        <ParameterValueStruct><Name>InternetGatewayDevice.WANDevice.1.WANConnectionDevice.2.WANPPPConnection.1.Enable</Name><Value>1</Value></ParameterValueStruct>
      </ParameterList>
    </cwmp:GetParameterValuesResponse>
  </soapenv:Body>
</soapenv:Envelope>`;

    await CwmpService.handleParameterValuesResponse(gpvXml, '203.0.113.77', infRes.sessionId, undefined, testSlug, '203.0.113.77:51001');

    const updated = await Device.findOne({ serialNumber: serialTr098 }).lean();
    expect(updated?.pppoeUsername).toBe('cust_multislot@ftth.isp.in');
    expect(updated?.externalIpAddress).toBe('203.0.113.77');
    expect((updated as any)?.wanVlan).toBe(502);
    expect(updated?.wanProfiles?.length).toBe(2);

    const inf2 = await CwmpService.handleInform(informXml, '203.0.113.77', undefined, testSlug, '203.0.113.77:51002');
    await CwmpService.checkPendingRpcOrPoll('203.0.113.77', inf2.sessionId, undefined, testSlug, '203.0.113.77:51002');

    const partialDisconnectXml = `<?xml version="1.0" encoding="UTF-8"?>
<soapenv:Envelope xmlns:soapenv="http://schemas.xmlsoap.org/soap/envelope/" xmlns:cwmp="urn:dslforum-org:cwmp-1-0">
  <soapenv:Body>
    <cwmp:GetParameterValuesResponse>
      <ParameterList>
        <ParameterValueStruct><Name>InternetGatewayDevice.WANDevice.1.WANConnectionDevice.2.WANPPPConnection.1.ConnectionStatus</Name><Value>Disconnected</Value></ParameterValueStruct>
        <ParameterValueStruct><Name>InternetGatewayDevice.WANDevice.1.WANConnectionDevice.2.WANPPPConnection.1.ExternalIPAddress</Name><Value>0.0.0.0</Value></ParameterValueStruct>
      </ParameterList>
    </cwmp:GetParameterValuesResponse>
  </soapenv:Body>
</soapenv:Envelope>`;

    await CwmpService.handleParameterValuesResponse(partialDisconnectXml, '203.0.113.77', inf2.sessionId, undefined, testSlug, '203.0.113.77:51002');

    const afterDisconnect = await Device.findOne({ serialNumber: serialTr098 }).lean();
    expect(afterDisconnect?.wanProfiles?.length).toBe(2);
    const slot2 = (afterDisconnect?.wanProfiles as any[])?.find((w) => w.connectionType === 'PPPoE');
    expect(slot2?.pppoeUsername).toBe('cust_multislot@ftth.isp.in');
    expect(slot2?.status).toBe('Disconnected');
    expect(slot2?.ipAddress).toBeNull();
  });

  it('discovers TR-181 Device.PPP.Interface.* profile + VLAN + linked IPv4 address', async () => {
    await Device.create({
      tenantId: tenant._id,
      serialNumber: serialTr181,
      manufacturer: 'Nokia',
      modelName: 'G-2425G-A',
      status: 'online',
    });

    const inform181 = `<?xml version="1.0" encoding="UTF-8"?>
<soapenv:Envelope xmlns:soapenv="http://schemas.xmlsoap.org/soap/envelope/" xmlns:cwmp="urn:dslforum-org:cwmp-1-0">
  <soapenv:Body>
    <cwmp:Inform>
      <DeviceId><Manufacturer>Nokia</Manufacturer><OUI>001122</OUI><ProductClass>G-2425G-A</ProductClass><SerialNumber>${serialTr181}</SerialNumber></DeviceId>
      <Event><EventStruct><EventCode>2 PERIODIC</EventCode><CommandKey></CommandKey></EventStruct></Event>
    </cwmp:Inform>
  </soapenv:Body>
</soapenv:Envelope>`;
    const infRes = await CwmpService.handleInform(inform181, '100.64.55.12', undefined, testSlug, '100.64.55.12:51003');
    await CwmpService.checkPendingRpcOrPoll('100.64.55.12', infRes.sessionId, undefined, testSlug, '100.64.55.12:51003');

    const tr181Xml = `<?xml version="1.0" encoding="UTF-8"?>
<soapenv:Envelope xmlns:soapenv="http://schemas.xmlsoap.org/soap/envelope/" xmlns:cwmp="urn:dslforum-org:cwmp-1-0">
  <soapenv:Body>
    <cwmp:GetParameterValuesResponse>
      <ParameterList>
        <ParameterValueStruct><Name>Device.PPP.Interface.1.Enable</Name><Value>1</Value></ParameterValueStruct>
        <ParameterValueStruct><Name>Device.PPP.Interface.1.Alias</Name><Value>INTERNET_PPPoE</Value></ParameterValueStruct>
        <ParameterValueStruct><Name>Device.PPP.Interface.1.Username</Name><Value>nokia181_user@ftth.in</Value></ParameterValueStruct>
        <ParameterValueStruct><Name>Device.PPP.Interface.1.Status</Name><Value>Up</Value></ParameterValueStruct>
        <ParameterValueStruct><Name>Device.PPP.Interface.1.LowerLayers</Name><Value>Device.Ethernet.VLANTermination.1</Value></ParameterValueStruct>
        <ParameterValueStruct><Name>Device.Ethernet.VLANTermination.1.VLANID</Name><Value>205</Value></ParameterValueStruct>
        <ParameterValueStruct><Name>Device.IP.Interface.1.LowerLayers</Name><Value>Device.PPP.Interface.1</Value></ParameterValueStruct>
        <ParameterValueStruct><Name>Device.IP.Interface.1.IPv4Address.1.IPAddress</Name><Value>100.64.55.12</Value></ParameterValueStruct>
      </ParameterList>
    </cwmp:GetParameterValuesResponse>
  </soapenv:Body>
</soapenv:Envelope>`;

    await CwmpService.handleParameterValuesResponse(tr181Xml, '100.64.55.12', infRes.sessionId, undefined, testSlug, '100.64.55.12:51003');

    const updated = await Device.findOne({ serialNumber: serialTr181 }).lean();
    expect(updated?.pppoeUsername).toBe('nokia181_user@ftth.in');
    expect(updated?.externalIpAddress).toBe('100.64.55.12');
    expect((updated as any)?.wanVlan).toBe(205);
    expect(updated?.wanProfiles?.length).toBeGreaterThanOrEqual(1);
    const pppProf = (updated?.wanProfiles as any[])?.find((w) => w.connectionType === 'PPPoE');
    expect(pppProf?.pppoeUsername).toBe('nokia181_user@ftth.in');
    expect(pppProf?.ipAddress).toBe('100.64.55.12');
    expect(pppProf?.vlanId).toBe(205);
    expect(pppProf?.status).toBe('Connected');
  });

  it('GET /api/v1/noc/broadband-lookup returns best PPPoE profile, pppProfiles[], connectedClients, and lastReportingTime', async () => {
    const dev = await Device.findOneAndUpdate(
      { serialNumber: serialTr098 },
      {
        $set: {
          lastInform: new Date('2026-12-05T10:15:30.000Z'),
          lastParameterSyncAt: new Date('2026-12-05T10:15:35.000Z'),
          uptimeSeconds: 3600,
          wanProfiles: [
            {
              name: '1_TR069_VOIP_R_VID_100',
              connectionType: 'IPoE_DHCP',
              serviceType: 'TR069,VOICE',
              vlanId: 100,
              ipAddress: '10.220.4.18',
              status: 'Connected',
            },
            {
              name: '2_INTERNET_R_UNTAG',
              connectionType: 'PPPoE',
              serviceType: 'INTERNET',
              pppoeUsername: 'untagged_cust@ftth.bsnl.in',
              ipAddress: '203.0.113.99',
              status: 'Connected',
            },
          ],
          connectedClients: [
            {
              mac: '11:22:33:44:55:66',
              hostname: 'Redmi-Note-13',
              ip: '192.168.1.21',
              interfaceType: '5GHz',
              signalDbm: -52,
              connected: true,
            },
          ],
          wifi24: { ssid: 'SriSai_24G', enabled: true },
          wifi5g: { ssid: 'SriSai_5G', enabled: true },
        },
      },
      { new: true }
    );

    await Customer.create({
      tenantId: tenant._id,
      accountNumber: 'ACC-WAN-098',
      serviceId: '08549-293717',
      fullName: 'PRADEEP REDDY',
      phone: '09640135086',
      address: { door: '4-12', street: 'Main Rd', area: 'Town', city: 'Kurnool', state: 'AP', pincode: '509360' },
      status: 'active',
      assignedDeviceId: dev?._id,
      wanConfig: { pppoeUsername: 'untagged_cust@ftth.bsnl.in', vlanId: 0 },
    });

    const res = await request(app)
      .get('/api/v1/noc/broadband-lookup?q=08549-293717')
      .set('Authorization', `Bearer ${operatorToken}`);

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.general.lastReportingTime).toBe('2026-12-05T10:15:35.000Z');
    expect(res.body.internetAndWifi.lastReportingTime).toBe('2026-12-05T10:15:35.000Z');
    expect(res.body.internetAndWifi.deviceLastInform).toBe('2026-12-05T10:15:30.000Z');
    expect(res.body.internetAndWifi.pppoeUsername).toBe('untagged_cust@ftth.bsnl.in');
    expect(res.body.internetAndWifi.wanIp).toBe('203.0.113.99');
    expect(res.body.internetAndWifi.wanConnectionType).toBe('PPPoE');
    expect(res.body.internetAndWifi.connectedClientsCount).toBe(1);
    expect(res.body.internetAndWifi.pppProfiles.length).toBe(2);
    expect(res.body.internetAndWifi.pppProfiles[0].name).toBe('2_INTERNET_R_UNTAG');
  });

  it('prevents masked ******** password overwrite, auto-verifies write-only Wi-Fi passphrase updates, and clears offlineReason on Inform recovery', async () => {
    const devWifi = await Device.create({
      tenantId: tenant._id,
      serialNumber: 'WIFI_RECOVERY_TEST_01',
      manufacturer: 'SYROTECH',
      modelName: 'SY-GPON-2020-WADONT',
      status: 'offline',
      offlineReason: 'DYING_GASP',
      missedInformCount: 3,
      periodicInformInterval: 300,
      wifi24: { ssid: 'Home_24G', password: secret1, enabled: true, channel: 6, channelAuto: true, bandwidthMhz: 20, securityMode: 'WPA2-PSK', txPowerPercent: 100 },
      rawParameters: {
        'InternetGatewayDevice.LANDevice.1.WLANConfiguration.1.SSID': 'Home_24G',
        'InternetGatewayDevice.LANDevice.1.WLANConfiguration.1.PreSharedKey.1.KeyPassphrase': secret1,
      },
    });

    // 1. Sending masked '********' password must NOT overwrite real password or push asterisks in TR-069
    await DeviceManagementService.queueAndExecuteCommand({
      tenantId: tenant._id.toString(),
      deviceId: devWifi._id,
      action: 'SET_WIFI_CONFIG',
      parameters: { wifi24: { ssid: 'Home_Updated', password: '********' } },
      user: { id: tenant._id.toString(), role: 'operator_admin', email: 'noc@test.local' },
      correlationId: 'corr_masked_guard',
    });

    const reloadedAfterMask = await Device.findById(devWifi._id).lean();
    expect(reloadedAfterMask?.wifi24?.ssid).toBe('Home_Updated');
    expect(reloadedAfterMask?.wifi24?.password).toBe(secret1);

    const cmdMask = await DeviceCommand.findOne({ deviceId: devWifi._id, correlationId: 'corr_masked_guard' }).lean();
    const sentPathsMask = ((cmdMask?.parameters as any)?.tr069ParamValues || []).map((t: any) => t[0]);
    expect(sentPathsMask).not.toContain('InternetGatewayDevice.LANDevice.1.WLANConfiguration.1.PreSharedKey.1.KeyPassphrase');

    // 2. Real password-only update via KeyPassphrase finalizes as verified on SPV Status 0 without sticking in 'verifying'
    await DeviceCommand.deleteMany({ deviceId: devWifi._id });
    const passCmd = await DeviceCommand.create({
      tenantId: tenant._id,
      deviceId: devWifi._id,
      action: 'SET_WIFI_CONFIG',
      status: 'sent',
      affectedParameterPaths: ['InternetGatewayDevice.LANDevice.1.WLANConfiguration.1.PreSharedKey.1.KeyPassphrase'],
      verificationTargetValues: {
        'InternetGatewayDevice.LANDevice.1.WLANConfiguration.1.PreSharedKey.1.KeyPassphrase': secret2,
      },
      queuedAt: new Date(),
    });

    const informRecoveryXml = `<?xml version="1.0" encoding="UTF-8"?>
<soapenv:Envelope xmlns:soapenv="http://schemas.xmlsoap.org/soap/envelope/" xmlns:cwmp="urn:dslforum-org:cwmp-1-0">
  <soapenv:Body>
    <cwmp:Inform>
      <DeviceId><Manufacturer>SYROTECH</Manufacturer><OUI>00E04C</OUI><ProductClass>SY-GPON-2020-WADONT</ProductClass><SerialNumber>WIFI_RECOVERY_TEST_01</SerialNumber></DeviceId>
      <Event><EventStruct><EventCode>2 PERIODIC</EventCode><CommandKey></CommandKey></EventStruct></Event>
    </cwmp:Inform>
  </soapenv:Body>
</soapenv:Envelope>`;
    const infRec = await CwmpService.handleInform(informRecoveryXml, '203.0.113.55', undefined, testSlug, '203.0.113.55:52001');
    expect(infRec.sessionId).toBeTruthy();

    const recoveredDev = await Device.findById(devWifi._id).lean();
    expect(recoveredDev?.status).toBe('online');
    expect(recoveredDev?.offlineReason).toBeNull();
    expect(evaluateDeviceLiveness(recoveredDev).isOnline).toBe(true);

    const spvRespXml = `<?xml version="1.0" encoding="UTF-8"?>
<soapenv:Envelope xmlns:soapenv="http://schemas.xmlsoap.org/soap/envelope/" xmlns:cwmp="urn:dslforum-org:cwmp-1-0">
  <soapenv:Body><cwmp:SetParameterValuesResponse><Status>0</Status></cwmp:SetParameterValuesResponse></soapenv:Body>
</soapenv:Envelope>`;
    await CwmpService.handleParameterValuesResponse(spvRespXml, '203.0.113.55', infRec.sessionId, undefined, testSlug, '203.0.113.55:52001');

    const verifiedPassCmd = await DeviceCommand.findById(passCmd._id).lean();
    // Routers never show a password back, so this is "accepted", not "checked".
    expect(verifiedPassCmd?.status).toBe('success');
    expect(verifiedPassCmd?.verificationResult?.verified).toBe(false);

    await Device.deleteOne({ _id: devWifi._id });
    await DeviceCommand.deleteMany({ deviceId: devWifi._id });
  });

  it('GET /api/v1/mobile/version reports OTA release version and handles APK release metadata', async () => {
    const res = await request(app).get('/api/v1/mobile/version');
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.versionCode).toBeGreaterThanOrEqual(3);
    expect(typeof res.body.versionName).toBe('string');
  });
});
