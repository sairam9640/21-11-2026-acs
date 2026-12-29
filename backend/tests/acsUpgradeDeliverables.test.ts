import fs from 'fs';
import path from 'path';
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import mongoose from 'mongoose';
import request from 'supertest';
import { app } from '../src/index.js';
import { generateToken } from '../src/middleware/auth.js';
import { Tenant } from '../src/models/Tenant.js';
import { Device } from '../src/models/Device.js';
import { DeviceCommand } from '../src/models/DeviceCommand.js';
import { User } from '../src/models/User.js';
import { CwmpService } from '../src/services/cwmpService.js';
import { CwmpVendorProfiles } from '../src/services/cwmpVendorProfiles.js';
import { CwmpXmlParser } from '../src/services/cwmpXmlParser.js';
import {
  Tr069Spec,
  TR069_NAMESPACES,
  TR069_CONSTANTS,
  TR069_EVENT_CODES,
  TR069_FAULT_CODES,
  TR069_WINDOW_MODES,
  ACS_SUPPORTED_RPC_METHODS,
} from '../src/services/tr069Spec.js';
import {
  getDeviceLivenessThresholdMs,
  evaluateDeviceLiveness,
  buildLivenessInfo,
} from '../src/utils/deviceLiveness.js';
import { buildDynamicTr098WanParams } from '../src/services/tr098WanDiscoveryService.js';
import { madeUp } from './helpers/madeUp.js';

const secret1 = madeUp('Pw1');

describe('AI ACS OS Comprehensive Upgrade & TR-069 v1.3 Verification', () => {
  let tenant: any;
  let adminUser: any;
  let authToken: string;
  const createdDeviceSerials: string[] = [];

  beforeAll(async () => {
    const mongoUri = process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/ai_isp_os_test_db';
    if (mongoose.connection.readyState === 0) {
      await mongoose.connect(mongoUri);
    }

    await Tenant.deleteMany({ slug: 'acs_upgrade_test' });
    await User.deleteMany({ email: 'upgrade-op@test.in' });

    tenant = await Tenant.create({
      name: 'ACS Upgrade Verify',
      displayName: 'ACS Upgrade',
      slug: 'acs_upgrade_test',
      subdomain: 'upgrade.test.in',
      operatorKey: 'op_upgrade_verify',
      status: 'active',
      owner: { name: 'Admin', email: 'upgrade-op@test.in', phone: '+919999990001' },
      plan: { name: 'Enterprise', maxCustomers: 5000, maxDevices: 5000, maxTechnicians: 50, monthlyFee: 10000, currency: 'INR', billingCycle: 'monthly', features: [] },
      branding: { logoUrl: '', primaryColor: '#2563eb', secondaryColor: '#0f172a', companyName: 'ACS Upgrade', supportPhone: '', supportEmail: '', portalTitle: 'ACS Upgrade' },
      featureEntitlements: { tr069Acs: true, tr369Usp: true, fiberGis: true, aiCommandCenter: true, technicianDispatch: true, customerApp: true, whatsappAlerts: true, opticalDiagnostics: true },
      opticalThresholds: { warningDbm: -24.5, criticalDbm: -27.0 },
      timezone: 'Asia/Kolkata',
      locale: 'en-IN',
    });

    adminUser = await User.create({
      tenantId: tenant._id,
      email: 'upgrade-op@test.in',
      phone: '+919999990001',
      passwordHash: 'hash',
      role: 'operator_admin',
      fullName: 'Upgrade Operator',
      permissions: ['CUSTOMER_ALL', 'DEVICE_ALL'],
    });

    authToken = generateToken({
      userId: adminUser._id.toString(),
      email: adminUser.email,
      role: adminUser.role,
      tenantId: tenant._id.toString(),
      permissions: adminUser.permissions,
    });
  });

  afterAll(async () => {
    if (createdDeviceSerials.length > 0) {
      await Device.deleteMany({ serialNumber: { $in: createdDeviceSerials } });
    }
    if (tenant?._id) {
      await DeviceCommand.deleteMany({ tenantId: tenant._id });
      await User.deleteMany({ tenantId: tenant._id });
      await Tenant.deleteOne({ _id: tenant._id });
    }
  });

  it('1. Deliverable 1: docker-compose exposes 9090 without Prometheus collision & CwmpService.getStats reports 7547/9090/80', () => {
    const composePath = path.resolve(process.cwd(), '..', 'docker-compose.yml');
    const composeText = fs.readFileSync(composePath, 'utf-8');
    expect(composeText).toContain('0.0.0.0:9090:9090');
    expect(composeText).toContain('0.0.0.0:7547:7547');
    expect(composeText).toContain('CWMP_ALT_PORT: 9090');
    expect(composeText).toContain('127.0.0.1:9091:9090');

    CwmpService.registerListeningPort(7547);
    CwmpService.registerListeningPort(9090);
    const stats = CwmpService.getStats('acs_upgrade_test', '203.0.113.50:4000');
    expect(stats.port9090CwmpUrl).toBe('http://203.0.113.50:9090/tr069/acs_upgrade_test');
    expect(stats.port7547CwmpUrl).toBe('http://203.0.113.50:7547/tr069/acs_upgrade_test');
    expect(stats.port80CwmpUrl).toBe('http://203.0.113.50/tr069/acs_upgrade_test');
    expect(stats.cwmpPathUrl).toBe('http://203.0.113.50/tr069/acs_upgrade_test');
    expect(stats.listeningPorts).toEqual(expect.arrayContaining([7547, 9090]));
  });

  it('2. Deliverable 2: Liveness threshold enforces max(180s, interval*3+120s) and reports accurate offlineReason', () => {
    expect(getDeviceLivenessThresholdMs({ periodicInformInterval: 300 })).toBe(1020 * 1000);
    expect(getDeviceLivenessThresholdMs({ periodicInformInterval: 1800 })).toBe(5520 * 1000);
    expect(getDeviceLivenessThresholdMs({ periodicInformInterval: 3600 })).toBe((3600 * 3 + 120) * 1000);

    const now = Date.now();
    // 1.5h old Inform on a 3600s periodic device must stay ONLINE (threshold 3h 2m)
    const devLongInterval = {
      periodicInformInterval: 3600,
      lastInform: new Date(now - 1.5 * 3600 * 1000),
      opticalStatus: 'normal',
    };
    const evAlive = evaluateDeviceLiveness(devLongInterval, now);
    expect(evAlive.isOnline).toBe(true);
    expect(evAlive.offlineReason).toBeNull();

    // Past 3*3600+120s -> MISSED_PERIODIC_INFORM
    const devExpired = {
      periodicInformInterval: 3600,
      lastInform: new Date(now - 3.2 * 3600 * 1000),
      opticalStatus: 'normal',
    };
    const evExpired = evaluateDeviceLiveness(devExpired, now);
    expect(evExpired.isOnline).toBe(false);
    expect(evExpired.offlineReason).toBe('MISSED_PERIODIC_INFORM');
    expect(evExpired.missedInformCount).toBeGreaterThanOrEqual(2);

    // Explicit Optical LOS marks offline immediately with OPTICAL_LOS
    const devLos = {
      periodicInformInterval: 300,
      lastInform: new Date(now - 30 * 1000),
      opticalStatus: 'loss_of_signal',
    };
    expect(evaluateDeviceLiveness(devLos, now).offlineReason).toBe('OPTICAL_LOS');

    // Never reported device -> NEVER_REPORTED
    const neverInfo = buildLivenessInfo({ periodicInformInterval: 300 }, now);
    expect(neverInfo.isOnline).toBe(false);
    expect(neverInfo.offlineReason).toBe('NEVER_REPORTED');
  });

  it('3. Deliverable 3: Single-band CPE with Guest SSIDs on index 2/3/5 never reports 5GHz; dual-band Auto-channel CPE reports 5GHz', async () => {
    const sbSerial = 'SINGLEBAND_MULTI_SSID_01';
    const dbSerial = 'DUALBAND_AUTO_CH_02';
    createdDeviceSerials.push(sbSerial, dbSerial);

    const sbDev = await Device.create({
      tenantId: tenant._id,
      serialNumber: sbSerial,
      manufacturer: 'GENEXIS',
      modelName: 'EARTH-2022',
      hardwareVersion: 'EARTH-2022',
      status: 'online',
      lastInform: new Date(),
      rawParameters: {
        'InternetGatewayDevice.LANDevice.1.WLANConfiguration.1.SSID': 'Home_24G',
        'InternetGatewayDevice.LANDevice.1.WLANConfiguration.1.Channel': '6',
        'InternetGatewayDevice.LANDevice.1.WLANConfiguration.1.Standard': 'b,g,n',
        'InternetGatewayDevice.LANDevice.1.WLANConfiguration.1.Enable': '1',
        'InternetGatewayDevice.LANDevice.1.WLANConfiguration.2.SSID': 'Guest_WiFi',
        'InternetGatewayDevice.LANDevice.1.WLANConfiguration.2.Channel': '6',
        'InternetGatewayDevice.LANDevice.1.WLANConfiguration.2.Standard': 'b,g,n',
        'InternetGatewayDevice.LANDevice.1.WLANConfiguration.2.Enable': '1',
        'InternetGatewayDevice.LANDevice.1.WLANConfiguration.5.SSID': 'Office_2G',
        'InternetGatewayDevice.LANDevice.1.WLANConfiguration.5.Channel': '11',
        'InternetGatewayDevice.LANDevice.1.WLANConfiguration.5.Standard': 'b,g,n',
        'InternetGatewayDevice.LANDevice.1.WLANConfiguration.5.Enable': '1',
      },
    });

    const dbDev = await Device.create({
      tenantId: tenant._id,
      serialNumber: dbSerial,
      manufacturer: 'SYROTECH',
      modelName: 'SY-GPON-2010-WADONT',
      hardwareVersion: 'V2',
      status: 'online',
      lastInform: new Date(),
      rawParameters: {
        'InternetGatewayDevice.LANDevice.1.WLANConfiguration.1.SSID': 'Syro_24G',
        'InternetGatewayDevice.LANDevice.1.WLANConfiguration.1.Channel': '1',
        'InternetGatewayDevice.LANDevice.1.WLANConfiguration.1.Standard': 'b,g,n',
        'InternetGatewayDevice.LANDevice.1.WLANConfiguration.5.SSID': 'Syro_5G',
        'InternetGatewayDevice.LANDevice.1.WLANConfiguration.5.Channel': '0',
        'InternetGatewayDevice.LANDevice.1.WLANConfiguration.5.OperatingStandards': 'a,n,ac',
        'InternetGatewayDevice.LANDevice.1.WLANConfiguration.5.X_CT-COM_RFBand': '5GHz',
        'InternetGatewayDevice.LANDevice.1.WLANConfiguration.5.OperatingChannelBandwidth': '80MHz',
        'InternetGatewayDevice.LANDevice.1.WLANConfiguration.5.Enable': '1',
      },
    });

    expect(CwmpVendorProfiles.detectDualBandSupport(sbDev.rawParameters!, sbDev)).toBe(false);
    expect(CwmpVendorProfiles.detectDualBandSupport(dbDev.rawParameters!, dbDev)).toBe(true);

    const sbWs = await request(app)
      .get(`/api/v1/operator/devices/${sbDev._id}/workspace`)
      .set('Authorization', `Bearer ${authToken}`);
    expect(sbWs.status).toBe(200);
    expect(sbWs.body.workspace.wifi.isDualBand).toBe(false);
    expect(sbWs.body.workspace.wifi.band5g.supported).toBe(false);
    expect(sbWs.body.workspace.wifi.band5g.ssid).toBeNull();

    const dbWs = await request(app)
      .get(`/api/v1/operator/devices/${dbDev._id}/workspace`)
      .set('Authorization', `Bearer ${authToken}`);
    expect(dbWs.status).toBe(200);
    expect(dbWs.body.workspace.wifi.isDualBand).toBe(true);
    expect(dbWs.body.workspace.wifi.band5g.supported).toBe(true);
    expect(dbWs.body.workspace.wifi.band5g.ssid).toBe('Syro_5G');
  });

  it('4. Deliverable 4: Connected clients merge Hosts.Host & AssociatedDevice by MAC with exact band, real RSSI, link speed, and null when omitted', () => {
    const rawParams: Record<string, string> = {
      'InternetGatewayDevice.LANDevice.1.WLANConfiguration.1.SSID': 'Main_24G',
      'InternetGatewayDevice.LANDevice.1.WLANConfiguration.1.Standard': 'b,g,n',
      'InternetGatewayDevice.LANDevice.1.WLANConfiguration.5.SSID': 'Main_5G',
      'InternetGatewayDevice.LANDevice.1.WLANConfiguration.5.OperatingStandards': 'a,n,ac',
      // Host 1 (on 5GHz via AssociatedDevice)
      'InternetGatewayDevice.LANDevice.1.Hosts.Host.1.MACAddress': 'aa:bb:cc:11:22:33',
      'InternetGatewayDevice.LANDevice.1.Hosts.Host.1.IPAddress': '192.168.1.25',
      'InternetGatewayDevice.LANDevice.1.Hosts.Host.1.HostName': 'iPhone-15-Pro',
      'InternetGatewayDevice.LANDevice.1.Hosts.Host.1.Active': '1',
      // Host 2 (on 2.4GHz without RSSI reported)
      'InternetGatewayDevice.LANDevice.1.Hosts.Host.2.MACAddress': 'dd:ee:ff:44:55:66',
      'InternetGatewayDevice.LANDevice.1.Hosts.Host.2.IPAddress': '192.168.1.30',
      'InternetGatewayDevice.LANDevice.1.Hosts.Host.2.HostName': 'Smart-Plug-ESP',
      'InternetGatewayDevice.LANDevice.1.Hosts.Host.2.Active': '1',
      // Host 3 (wired LAN Ethernet)
      'InternetGatewayDevice.LANDevice.1.Hosts.Host.3.MACAddress': '10:20:30:40:50:60',
      'InternetGatewayDevice.LANDevice.1.Hosts.Host.3.IPAddress': '192.168.1.40',
      'InternetGatewayDevice.LANDevice.1.Hosts.Host.3.HostName': 'Office-Desktop',
      'InternetGatewayDevice.LANDevice.1.Hosts.Host.3.InterfaceType': 'Ethernet',
      'InternetGatewayDevice.LANDevice.1.Hosts.Host.3.Active': '1',
      // 5GHz AssociatedDevice with RSSI + link speed (kbps)
      'InternetGatewayDevice.LANDevice.1.WLANConfiguration.5.AssociatedDevice.1.AssociatedDeviceMACAddress': 'AA:BB:CC:11:22:33',
      'InternetGatewayDevice.LANDevice.1.WLANConfiguration.5.AssociatedDevice.1.AssociatedDeviceRSSI': '-48',
      'InternetGatewayDevice.LANDevice.1.WLANConfiguration.5.AssociatedDevice.1.LastDataTransmitRate': '866700',
      'InternetGatewayDevice.LANDevice.1.WLANConfiguration.5.AssociatedDevice.1.AssociatedDeviceAuthenticationState': '1',
      // 2.4GHz AssociatedDevice WITHOUT RSSI
      'InternetGatewayDevice.LANDevice.1.WLANConfiguration.1.AssociatedDevice.1.AssociatedDeviceMACAddress': 'DD:EE:FF:44:55:66',
      'InternetGatewayDevice.LANDevice.1.WLANConfiguration.1.AssociatedDevice.1.AssociatedDeviceAuthenticationState': '1',
    };

    const clients = CwmpVendorProfiles.extractAndMergeConnectedClients(rawParams, {
      deviceOnline: true,
      isDualBand: true,
    });

    const iphone = clients.find((c) => c.mac === 'AA:BB:CC:11:22:33');
    expect(iphone).toBeDefined();
    expect(iphone!.band).toBe('5GHz');
    expect(iphone!.hostname).toBe('iPhone-15-Pro');
    expect(iphone!.rssiSupported).toBe(true);
    expect(iphone!.signalDbm).toBe(-48);
    expect(iphone!.signalRange).toBe('Excellent');
    expect(iphone!.linkSpeedMbps).toBe(867);

    const plug = clients.find((c) => c.mac === 'DD:EE:FF:44:55:66');
    expect(plug).toBeDefined();
    expect(plug!.band).toBe('2.4GHz');
    expect(plug!.rssiSupported).toBe(false);
    expect(plug!.signalDbm).toBeNull();
    expect(plug!.signal).toBeNull();

    const desktop = clients.find((c) => c.mac === '10:20:30:40:50:60');
    expect(desktop).toBeDefined();
    expect(desktop!.band).toBe('Ethernet');
    expect(desktop!.interfaceType).toBe('Ethernet');
  });

  it('5. Deliverable 5: Dynamic WAN profile params validate MTU/DNS/NAT cleanly for PPPoE & IPoE edits', async () => {
    const mockDev = {
      manufacturer: 'GENEXIS',
      modelName: 'Platinum-4410',
    };
    const rawTree = {
      'InternetGatewayDevice.WANDevice.1.WANConnectionDevice.2.WANPPPConnection.1.Username': 'old_user',
      'InternetGatewayDevice.WANDevice.1.WANConnectionDevice.2.WANPPPConnection.1.Password': 'old_pass',
      'InternetGatewayDevice.WANDevice.1.WANConnectionDevice.2.WANPPPConnection.1.Enable': '1',
      'InternetGatewayDevice.WANDevice.1.WANConnectionDevice.2.WANPPPConnection.1.NATEnabled': '1',
      'InternetGatewayDevice.WANDevice.1.WANConnectionDevice.2.WANPPPConnection.1.MaxMTUSize': '1492',
      'InternetGatewayDevice.WANDevice.1.WANConnectionDevice.2.WANPPPConnection.1.DNSServers': '8.8.8.8',
      'InternetGatewayDevice.WANDevice.1.WANConnectionDevice.2.X_CT-COM_WANEponLinkConfig.VLANIDMark': '100',
    };
    const res = await buildDynamicTr098WanParams(
      {
        cpeObjectPath: 'InternetGatewayDevice.WANDevice.1.WANConnectionDevice.2.WANPPPConnection.1.',
        connectionType: 'PPPoE',
        serviceType: 'INTERNET',
        pppoeUsername: 'cust_updated@isp',
        pppoePassword: secret1,
        vlanId: 105,
        vlanEnabled: true,
        mtu: 1480,
        natEnabled: true,
        primaryDns: '1.1.1.1',
        secondaryDns: '8.8.8.8',
      },
      mockDev,
      rawTree
    );

    const paramNames = res.params.map(([p]) => p);
    expect(paramNames).toContain('InternetGatewayDevice.WANDevice.1.WANConnectionDevice.2.WANPPPConnection.1.Username');
    expect(paramNames).toContain('InternetGatewayDevice.WANDevice.1.WANConnectionDevice.2.WANPPPConnection.1.MaxMTUSize');
    expect(paramNames).toContain('InternetGatewayDevice.WANDevice.1.WANConnectionDevice.2.WANPPPConnection.1.DNSServers');
    expect(paramNames).toContain('InternetGatewayDevice.WANDevice.1.WANConnectionDevice.2.X_CT-COM_WANEponLinkConfig.VLANIDMark');
  });

  it('6. TR-069 v1.3 (Amendment 4): Namespaces, strict v1.0 fallback, SessionTimeout, AutonomousTransferComplete, ScheduleDownload, CancelTransfer, ChangeDUState, Faults 9014-9032, & Alias guard', async () => {
    // Namespaces & strict v1.0 fallback
    expect(TR069_NAMESPACES.CWMP_DSL_1_2).toBe('urn:dslforum-org:cwmp-1-2');
    expect(Tr069Spec.resolveCwmpNamespace('urn:dslforum-org:cwmp-1-2')).toBe('urn:dslforum-org:cwmp-1-2');
    expect(Tr069Spec.resolveCwmpNamespace('urn:dslforum-org:cwmp-1-2', 'urn:dslforum-org:cwmp-1-0')).toBe('urn:dslforum-org:cwmp-1-0');

    // Event codes & expanded faults 9014-9032 & retry formula
    expect(TR069_EVENT_CODES.AUTONOMOUS_TRANSFER_COMPLETE).toBe('10 AUTONOMOUS TRANSFER COMPLETE');
    expect(TR069_EVENT_CODES.DU_STATE_CHANGE_COMPLETE).toBe('11 DU STATE CHANGE COMPLETE');
    expect(TR069_EVENT_CODES.AUTONOMOUS_DU_STATE_CHANGE_COMPLETE).toBe('12 AUTONOMOUS DU STATE CHANGE COMPLETE');
    expect(TR069_EVENT_CODES.M_CHANGE_DU_STATE).toBe('M ChangeDUState');
    expect(TR069_EVENT_CODES.M_SCHEDULE_DOWNLOAD).toBe('M ScheduleDownload');
    expect(TR069_FAULT_CODES[9020].description).toContain('time windows');
    expect(TR069_FAULT_CODES[9022].description).toContain('UUID');
    expect(TR069_FAULT_CODES[9032].description).toContain('Version already exists');
    expect(TR069_CONSTANTS.DHCP_OPTION_43_RETRY_MIN_WAIT_INTERVAL).toBe(3);
    expect(TR069_CONSTANTS.DHCP_OPTION_43_RETRY_INTERVAL_MULTIPLIER).toBe(4);
    expect(TR069_CONSTANTS.DHCP_OPTION_60_VENDOR_CLASS).toBe('dslforum.org');
    expect(Tr069Spec.computeRetryIntervalRange(1, 5, 2000)).toEqual({ attempt: 1, minSec: 5, maxSec: 10 });
    expect(Tr069Spec.computeRetryIntervalRange(3, 5, 2000)).toEqual({ attempt: 3, minSec: 20, maxSec: 40 });
    expect(ACS_SUPPORTED_RPC_METHODS).toEqual(expect.arrayContaining(['AutonomousTransferComplete', 'DUStateChangeComplete', 'AutonomousDUStateChangeComplete']));

    // SessionTimeout header parsing & generation
    const informV13 = `<?xml version="1.0" encoding="UTF-8"?>
<soapenv:Envelope xmlns:soapenv="http://schemas.xmlsoap.org/soap/envelope/" xmlns:cwmp="urn:dslforum-org:cwmp-1-2">
  <soapenv:Header>
    <cwmp:ID soapenv:mustUnderstand="1">42</cwmp:ID>
    <cwmp:SessionTimeout soapenv:mustUnderstand="0">180</cwmp:SessionTimeout>
  </soapenv:Header>
  <soapenv:Body>
    <cwmp:Inform>
      <DeviceId><Manufacturer>Genexis</Manufacturer><OUI>000E5B</OUI><ProductClass>Titanium-2122A</ProductClass><SerialNumber>GNXS_V13_TEST_01</SerialNumber></DeviceId>
      <Event><EventStruct><EventCode>2 PERIODIC</EventCode><CommandKey></CommandKey></EventStruct></Event>
      <ParameterList>
        <ParameterValueStruct><Name>Device.ManagementServer.AliasBasedAddressing</Name><Value>false</Value></ParameterValueStruct>
        <ParameterValueStruct><Name>Device.ManagementServer.InstanceMode</Name><Value>InstanceNumber</Value></ParameterValueStruct>
        <ParameterValueStruct><Name>Device.ManagementServer.AutoCreateInstances</Name><Value>0</Value></ParameterValueStruct>
      </ParameterList>
    </cwmp:Inform>
  </soapenv:Body>
</soapenv:Envelope>`;
    createdDeviceSerials.push('GNXS_V13_TEST_01');
    expect(CwmpXmlParser.extractSessionTimeout(informV13)).toBe(180);
    expect(CwmpXmlParser.extractSessionTimeout('<cwmp:SessionTimeout>15</cwmp:SessionTimeout>')).toBeUndefined();

    const parsedV13 = CwmpService.parseInformXml(informV13);
    expect(parsedV13.cwmpNamespace).toBe('urn:dslforum-org:cwmp-1-2');
    expect(parsedV13.sessionTimeoutSeconds).toBe(180);
    expect(parsedV13.aliasBasedAddressing).toBe(false);
    expect(parsedV13.instanceMode).toBe('InstanceNumber');
    expect(parsedV13.autoCreateInstances).toBe(false);

    // Alias-based addressing safety guard
    expect(Tr069Spec.sanitizeAliasPathForAddressing('Device.WiFi.SSID.[guest-wifi].SSID', false)).toBe('Device.WiFi.SSID.SSID');
    expect(Tr069Spec.sanitizeAliasPathForAddressing('Device.WiFi.SSID.[guest-wifi].SSID', true)).toBe('Device.WiFi.SSID.[guest-wifi].SSID');

    // AutonomousTransferComplete response builder & service handler
    const atcXml = `<?xml version="1.0" encoding="UTF-8"?>
<soapenv:Envelope xmlns:soapenv="http://schemas.xmlsoap.org/soap/envelope/" xmlns:cwmp="urn:dslforum-org:cwmp-1-2">
  <soapenv:Header><cwmp:ID soapenv:mustUnderstand="1">99</cwmp:ID></soapenv:Header>
  <soapenv:Body>
    <cwmp:AutonomousTransferComplete>
      <AnnounceURL>http://acs.local/announce</AnnounceURL>
      <TransferURL>http://acs.local/cfg/config.bin</TransferURL>
      <IsDownload>0</IsDownload>
      <FileType>6 Vendor Configuration File 1</FileType>
      <FileSize>4096</FileSize>
      <TargetFileName>backup-cfg.bin</TargetFileName>
      <FaultStruct><FaultCode>0</FaultCode><FaultString></FaultString></FaultStruct>
      <StartTime>2026-01-01T00:00:00Z</StartTime>
      <CompleteTime>2026-01-01T00:00:05Z</CompleteTime>
    </cwmp:AutonomousTransferComplete>
  </soapenv:Body>
</soapenv:Envelope>`;
    const atcResp = await CwmpService.handleAutonomousTransferComplete(atcXml, '127.0.0.1');
    expect(atcResp).toContain('urn:dslforum-org:cwmp-1-2');
    expect(atcResp).toContain('<cwmp:AutonomousTransferCompleteResponse/>');

    // ScheduleDownload, CancelTransfer, GetAllQueuedTransfers, ChangeDUState + UUIDv3
    const sdlXml = Tr069Spec.buildScheduleDownload({
      commandKey: 'SDL-1',
      url: 'http://acs.local/fw.bin',
      timeWindowList: [{ windowStart: 60, windowEnd: 600, windowMode: TR069_WINDOW_MODES.WHEN_IDLE, maxRetries: 3 }],
      cwmpNamespace: TR069_NAMESPACES.CWMP_DSL_1_2,
    });
    expect(sdlXml).toContain('<cwmp:ScheduleDownload>');
    expect(sdlXml).toContain('3 When Idle');

    const cduXml = Tr069Spec.buildChangeDUState({
      commandKey: 'CDU-1',
      operations: [{ type: 'Install', url: 'https://repo.local/app.ipk' }],
      cwmpNamespace: TR069_NAMESPACES.CWMP_DSL_1_2,
    });
    expect(cduXml).toContain('<cwmp:ChangeDUState>');
    expect(cduXml).toContain('cwmp:InstallOpStruct');
    expect(Tr069Spec.buildUuidV3FromName('https://repo.local/app.ipk')).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-3[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    expect(Tr069Spec.buildCancelTransfer('SDL-1', '5', TR069_NAMESPACES.CWMP_DSL_1_2)).toContain('<cwmp:CancelTransfer>');
    expect(Tr069Spec.buildGetAllQueuedTransfers('6', TR069_NAMESPACES.CWMP_DSL_1_2)).toContain('<cwmp:GetAllQueuedTransfers/>');
  });
});
