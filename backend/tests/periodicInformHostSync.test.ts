import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import mongoose from 'mongoose';
import { Device } from '../src/models/Device.js';
import { Tenant } from '../src/models/Tenant.js';
import { CwmpService } from '../src/services/cwmpService.js';

describe('CWMP Periodic 5-Min Inform Automatic Subtree Sync', () => {
  const testSlug = 'periodic_sync_test_tenant';
  const serial = 'SYRO_PERIODIC_HOSTS_01';
  const testIp = '103.55.77.99';
  let tenant: any;

  beforeAll(async () => {
    const mongoUri = process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/ai_isp_os_test_db';
    if (mongoose.connection.readyState === 0) {
      await mongoose.connect(mongoUri);
    }
    await Tenant.deleteMany({ slug: testSlug });
    await Device.deleteMany({ serialNumber: serial });

    tenant = await Tenant.create({
      name: 'Periodic Sync ISP',
      displayName: 'Periodic Sync ISP',
      slug: testSlug,
      subdomain: 'periodicsync.test.in',
      operatorKey: 'op_periodic_sync',
      status: 'active',
      owner: { name: 'Admin', email: 'periodic@test.com', phone: '+919848000011' },
      plan: { name: 'Pro', maxCustomers: 500, maxDevices: 500, maxTechnicians: 10, monthlyFee: 5000, currency: 'INR', billingCycle: 'monthly', features: [] },
      branding: { logoUrl: '', primaryColor: '#2563eb', secondaryColor: '#0f172a', companyName: 'Periodic ISP', supportPhone: '', supportEmail: '', portalTitle: 'Portal' },
    });
  });

  afterAll(async () => {
    await Device.deleteMany({ serialNumber: serial });
    await Tenant.deleteMany({ slug: testSlug });
  });

  it('chains Host/WLAN/WAN subtree GPV on Periodic Inform without manual UI refresh, picks up new Wi-Fi clients, and marks removed clients offline', async () => {
    // 1. Simulate onboarded device with 1 old client from initial discovery 5 mins ago
    await Device.create({
      tenantId: tenant._id,
      serialNumber: serial,
      manufacturer: 'SYROTECH',
      modelName: 'SY-GPON-2020-WADONT',
      status: 'online',
      supportedParametersConfirmed: true,
      periodicInformConfigured: true,
      periodicInformInterval: 300,
      lastParameterSyncStatus: 'SUCCESS',
      lastParameterSyncAt: new Date(Date.now() - 305_000), // 5m 5s ago
      rawParameters: {
        'InternetGatewayDevice.DeviceInfo.UpTime': '100',
        'InternetGatewayDevice.LANDevice.1.Hosts.HostNumberOfEntries': '1',
        'InternetGatewayDevice.LANDevice.1.Hosts.Host.1.MACAddress': 'AA:BB:CC:11:22:33',
        'InternetGatewayDevice.LANDevice.1.Hosts.Host.1.IPAddress': '192.168.1.50',
        'InternetGatewayDevice.LANDevice.1.Hosts.Host.1.HostName': 'Old-Phone',
        'InternetGatewayDevice.LANDevice.1.Hosts.Host.1.Active': '1',
        'InternetGatewayDevice.LANDevice.1.Hosts.Host.1.InterfaceType': '802.11',
        'InternetGatewayDevice.LANDevice.1.WLANConfiguration.1.SSID': 'HomeWiFi_24G',
        'InternetGatewayDevice.WANDevice.1.WANConnectionDevice.2.WANPPPConnection.1.Username': 'cust01@isp.in',
      },
      connectedClients: [
        {
          mac: 'AA:BB:CC:11:22:33',
          hostname: 'Old-Phone',
          ip: '192.168.1.50',
          interfaceType: '2.4GHz',
          connected: true,
          isBlocked: false,
          lastSeen: new Date(Date.now() - 305_000),
        } as any,
      ],
    });

    // 2. CPE wakes up at 5-minute mark with standard minimal Periodic Inform
    const periodicInformXml = `<?xml version="1.0" encoding="UTF-8"?>
<soapenv:Envelope xmlns:soapenv="http://schemas.xmlsoap.org/soap/envelope/" xmlns:cwmp="urn:dslforum-org:cwmp-1-0">
  <soapenv:Body>
    <cwmp:Inform>
      <DeviceId>
        <Manufacturer>SYROTECH</Manufacturer>
        <OUI>00E04C</OUI>
        <ProductClass>SY-GPON-2020-WADONT</ProductClass>
        <SerialNumber>${serial}</SerialNumber>
      </DeviceId>
      <Event>
        <EventStruct><EventCode>2 PERIODIC</EventCode><CommandKey></CommandKey></EventStruct>
      </Event>
    </cwmp:Inform>
  </soapenv:Body>
</soapenv:Envelope>`;

    const infRes = await CwmpService.handleInform(periodicInformXml, testIp, undefined, testSlug, `${testIp}:41001`);
    const stage1Gpv = await CwmpService.checkPendingRpcOrPoll(testIp, infRes.sessionId, undefined, testSlug, `${testIp}:41001`);
    expect(stage1Gpv).toContain('<cwmp:GetParameterValues>');

    // 3. CPE answers Stage 1 GPV (note: HostNumberOfEntries changed to 2, uptime 405)
    const stage1Resp = `<?xml version="1.0" encoding="UTF-8"?>
<soapenv:Envelope xmlns:soapenv="http://schemas.xmlsoap.org/soap/envelope/" xmlns:cwmp="urn:dslforum-org:cwmp-1-0">
  <soapenv:Body>
    <cwmp:GetParameterValuesResponse>
      <ParameterList>
        <ParameterValueStruct><Name>InternetGatewayDevice.DeviceInfo.UpTime</Name><Value>405</Value></ParameterValueStruct>
        <ParameterValueStruct><Name>InternetGatewayDevice.LANDevice.1.Hosts.HostNumberOfEntries</Name><Value>2</Value></ParameterValueStruct>
        <ParameterValueStruct><Name>InternetGatewayDevice.LANDevice.1.WLANConfiguration.1.SSID</Name><Value>HomeWiFi_24G</Value></ParameterValueStruct>
        <ParameterValueStruct><Name>InternetGatewayDevice.WANDevice.1.WANConnectionDevice.2.WANPPPConnection.1.Username</Name><Value>cust01@isp.in</Value></ParameterValueStruct>
      </ParameterList>
    </cwmp:GetParameterValuesResponse>
  </soapenv:Body>
</soapenv:Envelope>`;

    const chainedStage2Gpv = await CwmpService.handleParameterValuesResponse(
      stage1Resp,
      testIp,
      infRes.sessionId,
      undefined,
      testSlug,
      `${testIp}:41001`
    );
    expect(chainedStage2Gpv).toContain('InternetGatewayDevice.LANDevice.1.Hosts.');
    expect(chainedStage2Gpv).toContain('InternetGatewayDevice.LANDevice.1.WLANConfiguration.');
    expect(chainedStage2Gpv).toContain('InternetGatewayDevice.WANDevice.1.WANConnectionDevice.');

    // 4. CPE answers Stage 2 subtree GPV with 2 NEW phones (Old-Phone disconnected!)
    const stage2Resp = `<?xml version="1.0" encoding="UTF-8"?>
<soapenv:Envelope xmlns:soapenv="http://schemas.xmlsoap.org/soap/envelope/" xmlns:cwmp="urn:dslforum-org:cwmp-1-0">
  <soapenv:Body>
    <cwmp:GetParameterValuesResponse>
      <ParameterList>
        <ParameterValueStruct><Name>InternetGatewayDevice.LANDevice.1.Hosts.HostNumberOfEntries</Name><Value>2</Value></ParameterValueStruct>
        <ParameterValueStruct><Name>InternetGatewayDevice.LANDevice.1.Hosts.Host.1.MACAddress</Name><Value>11:22:33:44:55:01</Value></ParameterValueStruct>
        <ParameterValueStruct><Name>InternetGatewayDevice.LANDevice.1.Hosts.Host.1.IPAddress</Name><Value>192.168.1.51</Value></ParameterValueStruct>
        <ParameterValueStruct><Name>InternetGatewayDevice.LANDevice.1.Hosts.Host.1.HostName</Name><Value>Galaxy-S24</Value></ParameterValueStruct>
        <ParameterValueStruct><Name>InternetGatewayDevice.LANDevice.1.Hosts.Host.1.Active</Name><Value>1</Value></ParameterValueStruct>
        <ParameterValueStruct><Name>InternetGatewayDevice.LANDevice.1.Hosts.Host.1.InterfaceType</Name><Value>802.11</Value></ParameterValueStruct>
        <ParameterValueStruct><Name>InternetGatewayDevice.LANDevice.1.Hosts.Host.2.MACAddress</Name><Value>11:22:33:44:55:02</Value></ParameterValueStruct>
        <ParameterValueStruct><Name>InternetGatewayDevice.LANDevice.1.Hosts.Host.2.IPAddress</Name><Value>192.168.1.52</Value></ParameterValueStruct>
        <ParameterValueStruct><Name>InternetGatewayDevice.LANDevice.1.Hosts.Host.2.HostName</Name><Value>iPhone-15</Value></ParameterValueStruct>
        <ParameterValueStruct><Name>InternetGatewayDevice.LANDevice.1.Hosts.Host.2.Active</Name><Value>1</Value></ParameterValueStruct>
        <ParameterValueStruct><Name>InternetGatewayDevice.LANDevice.1.Hosts.Host.2.InterfaceType</Name><Value>802.11</Value></ParameterValueStruct>
        <ParameterValueStruct><Name>InternetGatewayDevice.LANDevice.1.WLANConfiguration.1.AssociatedDevice.1.AssociatedDeviceMACAddress</Name><Value>11:22:33:44:55:01</Value></ParameterValueStruct>
        <ParameterValueStruct><Name>InternetGatewayDevice.LANDevice.1.WLANConfiguration.1.AssociatedDevice.1.AssociatedDeviceRSSI</Name><Value>-54</Value></ParameterValueStruct>
      </ParameterList>
    </cwmp:GetParameterValuesResponse>
  </soapenv:Body>
</soapenv:Envelope>`;

    const finalClose = await CwmpService.handleParameterValuesResponse(
      stage2Resp,
      testIp,
      infRes.sessionId,
      undefined,
      testSlug,
      `${testIp}:41001`
    );
    expect(finalClose).toBeNull();

    const updated: any = await Device.findOne({ serialNumber: serial }).lean();
    expect(updated.uptimeSeconds).toBe(405);
    const galaxy = updated.connectedClients.find((c: any) => c.mac === '11:22:33:44:55:01');
    const iphone = updated.connectedClients.find((c: any) => c.mac === '11:22:33:44:55:02');
    const oldPhone = updated.connectedClients.find((c: any) => c.mac === 'AA:BB:CC:11:22:33');
    expect(galaxy?.connected).toBe(true);
    expect(galaxy?.signalDbm).toBe(-54);
    expect(iphone?.connected).toBe(true);
    expect(oldPhone?.connected).toBe(false);
    expect(updated.totalClientsConnected).toBe(2);

    // 5. Next periodic cycle: ALL clients disconnect (HostNumberOfEntries = 0) -> existing clients must transition Offline!
    await Device.updateOne({ _id: updated._id }, { $set: { lastParameterSyncAt: new Date(Date.now() - 305_000) } });
    const inf2 = await CwmpService.handleInform(periodicInformXml, testIp, undefined, testSlug, `${testIp}:41002`);
    await CwmpService.checkPendingRpcOrPoll(testIp, inf2.sessionId, undefined, testSlug, `${testIp}:41002`);
    await CwmpService.handleParameterValuesResponse(
      stage1Resp.replace('<Value>2</Value>', '<Value>0</Value>'),
      testIp,
      inf2.sessionId,
      undefined,
      testSlug,
      `${testIp}:41002`
    );
    const emptyHostsResp = `<?xml version="1.0" encoding="UTF-8"?>
<soapenv:Envelope xmlns:soapenv="http://schemas.xmlsoap.org/soap/envelope/" xmlns:cwmp="urn:dslforum-org:cwmp-1-0">
  <soapenv:Body>
    <cwmp:GetParameterValuesResponse>
      <ParameterList>
        <ParameterValueStruct><Name>InternetGatewayDevice.LANDevice.1.Hosts.HostNumberOfEntries</Name><Value>0</Value></ParameterValueStruct>
      </ParameterList>
    </cwmp:GetParameterValuesResponse>
  </soapenv:Body>
</soapenv:Envelope>`;
    await CwmpService.handleParameterValuesResponse(emptyHostsResp, testIp, inf2.sessionId, undefined, testSlug, `${testIp}:41002`);
    const afterEmpty: any = await Device.findOne({ serialNumber: serial }).lean();
    expect(afterEmpty.totalClientsConnected).toBe(0);
    expect(afterEmpty.connectedClients.every((c: any) => c.connected === false)).toBe(true);
  });
});
