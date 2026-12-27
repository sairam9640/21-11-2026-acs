import { isValidVlanId, readRouterVlan } from '../services/wanVlan.js';
import crypto from 'crypto';
import QRCode from 'qrcode';
import { Router, Response } from 'express';
import { Types } from 'mongoose';
import bcrypt from 'bcryptjs';
import { AuthenticatedRequest, requireTenant } from '../middleware/tenantIsolation.js';
import { authenticateToken } from '../middleware/auth.js';
import { requireRole } from '../middleware/rbac.js';
import { Customer } from '../models/Customer.js';
import { CustomerPlan } from '../models/CustomerPlan.js';
import { PaymentTransaction } from '../models/PaymentTransaction.js';
import { Tenant } from '../models/Tenant.js';
import { User } from '../models/User.js';
import { Device } from '../models/Device.js';
import { DeviceCommand } from '../models/DeviceCommand.js';
import { Ticket } from '../models/Ticket.js';
import { DeviceManagementService } from '../services/deviceManagementService.js';
import { CustomerPortalService } from '../services/customerPortalService.js';
import { triggerGenieAcsConnectionRequest } from '../services/connectionRequestService.js';
import { CwmpVendorProfiles } from '../services/cwmpVendorProfiles.js';

export const customerRouter = Router();

customerRouter.use(authenticateToken);
customerRouter.use(requireTenant);
customerRouter.use(requireRole(['customer', 'operator_admin']));

const escapeRegex = (v: string) => v.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * Resolves the authenticated subscriber's Customer document with 100% precision:
 * 1. Checks customerId / accountNumber directly on req.user
 * 2. Matches via User document (customerId, accountNumber, phone)
 * 3. Matches via email or 10-digit mobile phone
 * 4. Operator/Admin NOC preview override (?customerId= only permitted for operator/admin roles)
 * 5. Direct _id match
 */
async function getAuthenticatedCustomer(req: AuthenticatedRequest) {
  if (!req.user) return null;
  const tenantFilter = req.tenantId ? { tenantId: new Types.ObjectId(req.tenantId) } : {};
  const isOperatorPreview = ['operator_admin', 'noc_operator', 'super_admin'].includes(req.user.role || '');

  // Operator NOC preview override takes priority ONLY for privileged operator/admin roles
  if (isOperatorPreview && req.query?.customerId && typeof req.query.customerId === 'string' && Types.ObjectId.isValid(req.query.customerId)) {
    const cust = await Customer.findOne({ _id: req.query.customerId, ...tenantFilter });
    if (cust) return cust;
  }

  // 1. Direct customerId on req.user if set
  if ((req.user as any).customerId) {
    const cust = await Customer.findOne({ _id: (req.user as any).customerId, ...tenantFilter });
    if (cust) return cust;
  }

  // 2. Direct accountNumber on req.user if set
  if ((req.user as any).accountNumber) {
    const cust = await Customer.findOne({
      accountNumber: new RegExp(`^${escapeRegex(String((req.user as any).accountNumber))}$`, 'i'),
      ...tenantFilter,
    });
    if (cust) return cust;
  }

  // 3. User document lookup
  const userDoc = await User.findById(req.user.id);
  if (userDoc) {
    if (userDoc.customerId) {
      const cust = await Customer.findOne({ _id: userDoc.customerId, ...tenantFilter });
      if (cust) return cust;
    }
    if (userDoc.accountNumber) {
      const cust = await Customer.findOne({
        accountNumber: new RegExp(`^${escapeRegex(String(userDoc.accountNumber))}$`, 'i'),
        ...tenantFilter,
      });
      if (cust) return cust;
    }
    if (userDoc.phone) {
      const cleanDigits = userDoc.phone.replace(/[^0-9]/g, '').slice(-10);
      if (cleanDigits) {
        const cust = await Customer.findOne({
          phone: new RegExp(`${escapeRegex(cleanDigits)}$`),
          ...tenantFilter,
        });
        if (cust) return cust;
      }
    }
  }

  // 4. Try matching req.user.email
  if (req.user.email) {
    const cleanDigits = req.user.email.replace(/[^0-9]/g, '').slice(-10);
    const cust = await Customer.findOne({
      ...tenantFilter,
      $or: [
        { email: req.user.email.toLowerCase() },
        ...(cleanDigits ? [{ phone: new RegExp(`${escapeRegex(cleanDigits)}$`) }] : []),
      ],
    });
    if (cust) return cust;
  }

  // 5. Direct _id match
  return await Customer.findOne({ _id: req.user.id, ...tenantFilter });
}

/**
 * Robust Dynamic Connected Client Extraction:
 * Extracts active LAN/WiFi devices from device.connectedClients OR parses
 * raw TR-069 LANDevice.Hosts & WLANConfiguration.AssociatedDevice tables
 */
function extractLiveConnectedClients(device: any): any[] {
  if (!device) return [];
  const rawParams = device.rawParameters || {};
  const isDualBand = CwmpVendorProfiles.detectDualBandSupport(rawParams, device);
  const extracted = CwmpVendorProfiles.extractAndMergeConnectedClients(rawParams, {
    deviceOnline: device.status === 'online',
    manufacturer: device.manufacturer,
    modelName: device.modelName,
    hardwareVersion: device.hardwareVersion,
    isDualBand,
    existingClients: Array.isArray(device.connectedClients) ? device.connectedClients : [],
    lastInform: device.lastInform || new Date(),
  });

  if (extracted.length > 0 && device._id) {
    Device.findByIdAndUpdate(device._id, {
      $set: {
        connectedClients: extracted,
        wifiClients24: extracted.filter((c) => c.band === '2.4GHz' || c.interfaceType === '2.4GHz').length,
        wifiClients5: extracted.filter((c) => c.band === '5GHz' || c.interfaceType === '5GHz').length,
        lanClients: extracted.filter((c) => c.band === 'Ethernet' || c.interfaceType === 'Ethernet').length,
        totalClientsConnected: extracted.length,
        lanHostCount: extracted.length,
      },
    }).catch(() => {});
  }
  return extracted;
}

/**
 * 12.1 Customer Home Dashboard
 */
customerRouter.get('/home', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const customer = await getAuthenticatedCustomer(req);
    if (!customer) return res.status(404).json({ success: false, error: 'Customer account not found' });

    let device = null;
    if (customer.assignedDeviceId) {
      device = await Device.findById(customer.assignedDeviceId);
    }
    if (!device) {
      device = await Device.findOne({ customerId: customer._id });
    }

    const devAny = device as any;
    const rx = devAny?.opticalRxPower !== undefined && devAny?.opticalRxPower !== null
      ? devAny.opticalRxPower
      : (devAny?.currentRxPowerDbm !== undefined && devAny?.currentRxPowerDbm !== null
        ? devAny.currentRxPowerDbm
        : null);

    const tx = devAny?.opticalTxPower !== undefined && devAny?.opticalTxPower !== null
      ? devAny.opticalTxPower
      : (devAny?.currentTxPowerDbm !== undefined && devAny?.currentTxPowerDbm !== null
        ? devAny.currentTxPowerDbm
        : null);

    const rawParams = devAny?.rawParameters || {};
    const rawKeys = Object.keys(rawParams);

    const pickNonMaskedPassword = (slotIdx: number): string => {
      const passKeys = [
        rawKeys.find((k) => new RegExp(`WLANConfiguration\\.${slotIdx}\\.PreSharedKey\\.1\\.KeyPassphrase$`, 'i').test(k)),
        rawKeys.find((k) => new RegExp(`WLANConfiguration\\.${slotIdx}\\.KeyPassphrase$`, 'i').test(k)),
        rawKeys.find((k) => new RegExp(`WLANConfiguration\\.${slotIdx}\\.PreSharedKey\\.1\\.PreSharedKey$`, 'i').test(k)),
        rawKeys.find((k) => new RegExp(`WLANConfiguration\\.${slotIdx}\\.WEPKey\\.1\\.WEPKey$`, 'i').test(k)),
        rawKeys.find((k) => new RegExp(`Device\\.WiFi\\.AccessPoint\\.${slotIdx}\\.Security\\.KeyPassphrase$`, 'i').test(k)),
        rawKeys.find((k) => new RegExp(`Device\\.WiFi\\.AccessPoint\\.${slotIdx}\\.Security\\.PreSharedKey$`, 'i').test(k)),
      ].filter(Boolean) as string[];
      for (const pk of passKeys) {
        const val = rawParams[pk];
        if (val !== undefined && val !== null) {
          const s = String(val).trim();
          if (s && !/^[\*\u2022]+$/.test(s)) return s;
        }
      }
      return '';
    };

    const pickRawBand = (band: '2.4GHz' | '5GHz') => {
      const stored = band === '5GHz' ? devAny?.wifi5g : devAny?.wifi24;
      const pendingBand = band === '5GHz' ? devAny?.pendingConfig?.wifi5g : devAny?.pendingConfig?.wifi24;
      const storedPass = stored?.password && !/^[\*\u2022]+$/.test(String(stored.password).trim()) ? String(stored.password).trim() : '';
      const pendingPass = pendingBand?.password && !/^[\*\u2022]+$/.test(String(pendingBand.password).trim()) ? String(pendingBand.password).trim() : '';
      const addEntry = Array.isArray(devAny?.additionalSsids)
        ? devAny.additionalSsids.find((s: any) => s.band === band && s.ssid && !/guest|iot/i.test(s.ssid)) ||
          devAny.additionalSsids.find((s: any) => s.band === band && s.ssid)
        : undefined;
      for (let i = 1; i <= 8; i++) {
        const ssidKey = rawKeys.find((k) => new RegExp(`(?:WLANConfiguration\\.${i}\\.SSID|Device\\.WiFi\\.SSID\\.${i}\\.SSID)$`, 'i').test(k));
        const sVal = ssidKey ? rawParams[ssidKey] : undefined;
        if (!sVal || /guest|iot/i.test(String(sVal))) continue;
        if (CwmpVendorProfiles.determineWifiBand(rawParams, i, String(sVal)) === band) {
          const chanKey = rawKeys.find((k) => new RegExp(`(?:WLANConfiguration\\.${i}\\.Channel|Device\\.WiFi\\.Radio\\.${i}\\.Channel)$`, 'i').test(k));
          const enKey = rawKeys.find((k) => new RegExp(`(?:WLANConfiguration\\.${i}\\.Enable|Device\\.WiFi\\.SSID\\.${i}\\.Enable)$`, 'i').test(k));
          const secKey = rawKeys.find((k) => new RegExp(`(?:WLANConfiguration\\.${i}\\.BeaconType|Device\\.WiFi\\.AccessPoint\\.${i}\\.Security\\.ModeEnabled)$`, 'i').test(k));
          const chanNum = chanKey ? parseInt(String(rawParams[chanKey]), 10) : NaN;
          const rawPass = pickNonMaskedPassword(i);
          return {
            ssid: String(sVal),
            password: storedPass || rawPass || pendingPass || addEntry?.password || '',
            channel: !isNaN(chanNum) ? chanNum : (stored?.channel ?? (band === '5GHz' ? 44 : 6)),
            enabled: enKey ? !(rawParams[enKey] === '0' || rawParams[enKey] === false || rawParams[enKey] === 'false') : (stored?.enabled ?? true),
            securityMode: (secKey && rawParams[secKey]) ? String(rawParams[secKey]) : (stored?.securityMode || 'WPA2-PSK'),
          };
        }
      }
      return {
        ssid: stored?.ssid || addEntry?.ssid || '',
        password: storedPass || pendingPass || addEntry?.password || '',
        channel: stored?.channel ?? addEntry?.channel ?? (band === '5GHz' ? 44 : 6),
        enabled: stored?.enabled ?? (addEntry?.enabled ?? true),
        securityMode: stored?.securityMode || addEntry?.securityMode || 'WPA2-PSK',
      };
    };

    const wifi24Data = pickRawBand('2.4GHz');
    const wifi5gData = pickRawBand('5GHz');

    // Collect all configured Wi-Fi SSIDs & passwords across radios (primary + guest/secondary)
    const allSsidsMap = new Map<string, any>();
    for (let i = 1; i <= 8; i++) {
      const ssidKey = rawKeys.find((k) => new RegExp(`(?:WLANConfiguration\\.${i}\\.SSID|Device\\.WiFi\\.SSID\\.${i}\\.SSID)$`, 'i').test(k));
      const sVal = ssidKey ? String(rawParams[ssidKey] || '').trim() : '';
      if (!sVal) continue;
      const band = CwmpVendorProfiles.determineWifiBand(rawParams, i, sVal) === '5GHz' ? '5GHz' : '2.4GHz';
      const chanKey = rawKeys.find((k) => new RegExp(`(?:WLANConfiguration\\.${i}\\.Channel|Device\\.WiFi\\.Radio\\.${i}\\.Channel)$`, 'i').test(k));
      const enKey = rawKeys.find((k) => new RegExp(`(?:WLANConfiguration\\.${i}\\.Enable|Device\\.WiFi\\.SSID\\.${i}\\.Enable)$`, 'i').test(k));
      const secKey = rawKeys.find((k) => new RegExp(`(?:WLANConfiguration\\.${i}\\.BeaconType|Device\\.WiFi\\.AccessPoint\\.${i}\\.Security\\.ModeEnabled)$`, 'i').test(k));
      const chanNum = chanKey ? parseInt(String(rawParams[chanKey]), 10) : NaN;
      const enabled = enKey ? !(rawParams[enKey] === '0' || rawParams[enKey] === false || rawParams[enKey] === 'false') : true;
      const addMatch = Array.isArray(devAny?.additionalSsids)
        ? devAny.additionalSsids.find((a: any) => a.ssid === sVal || a.wlanIndex === i)
        : undefined;
      const primaryStored = band === '5GHz' ? wifi5gData : wifi24Data;
      const pass = pickNonMaskedPassword(i) || (primaryStored.ssid === sVal ? primaryStored.password : '') || addMatch?.password || '';
      allSsidsMap.set(`${band}:${sVal}`, {
        slotIndex: i,
        band,
        ssid: sVal,
        password: pass,
        passwordConfigured: Boolean(pass || addMatch?.passwordConfigured),
        channel: !isNaN(chanNum) ? chanNum : (band === '5GHz' ? 44 : 6),
        enabled,
        securityMode: (secKey && rawParams[secKey]) ? String(rawParams[secKey]) : 'WPA2-PSK',
      });
    }
    if (wifi24Data.ssid && !allSsidsMap.has(`2.4GHz:${wifi24Data.ssid}`)) {
      allSsidsMap.set(`2.4GHz:${wifi24Data.ssid}`, {
        slotIndex: 1,
        band: '2.4GHz',
        ...wifi24Data,
        passwordConfigured: Boolean(wifi24Data.password),
      });
    }
    if (wifi5gData.ssid && !allSsidsMap.has(`5GHz:${wifi5gData.ssid}`)) {
      allSsidsMap.set(`5GHz:${wifi5gData.ssid}`, {
        slotIndex: 5,
        band: '5GHz',
        ...wifi5gData,
        passwordConfigured: Boolean(wifi5gData.password),
      });
    }
    if (Array.isArray(devAny?.additionalSsids)) {
      for (const extra of devAny.additionalSsids) {
        if (!extra?.ssid) continue;
        const b = extra.band === '5GHz' ? '5GHz' : '2.4GHz';
        if (!allSsidsMap.has(`${b}:${extra.ssid}`)) {
          allSsidsMap.set(`${b}:${extra.ssid}`, {
            slotIndex: extra.wlanIndex || 0,
            band: b,
            ssid: extra.ssid,
            password: extra.password || '',
            passwordConfigured: Boolean(extra.password || extra.passwordConfigured),
            channel: extra.channel || (b === '5GHz' ? 44 : 6),
            enabled: extra.enabled !== false,
            securityMode: extra.securityMode || 'WPA2-PSK',
          });
        }
      }
    }

    const wanList = Array.isArray(devAny?.wanProfiles) ? devAny.wanProfiles : [];
    const internetWan =
      wanList.find((p: any) => !p.isProtected && p.serviceType !== 'TR069' && (p.bearerService === 'INTERNET' || p.serviceType === 'INTERNET') && p.connectionType === 'PPPoE' && p.status === 'Connected') ||
      wanList.find((p: any) => !p.isProtected && p.serviceType !== 'TR069' && (p.bearerService === 'INTERNET' || p.serviceType === 'INTERNET') && p.connectionType === 'PPPoE') ||
      wanList.find((p: any) => p.serviceType !== 'TR069' && !p.isProtected && p.pppoeUsername) ||
      wanList.find((p: any) => p.serviceType !== 'TR069' && !p.isProtected) ||
      wanList[0];

    // What the router reports wins; then what we stored for this connection; then the customer record.
    const wanPath = String(internetWan?.cpeObjectPath || '').replace(/\.$/, '');
    const reported = wanPath ? readRouterVlan(wanPath, rawParams) : undefined;
    const recordWan: any = customer.wanConfig || {};
    const fallbackWan = [internetWan, recordWan].find((w: any) => w?.vlanMode === 'UNTAG' || isValidVlanId(w?.vlanId));
    const resolvedVlanId = reported?.reported
      ? reported.vlanId ?? null
      : fallbackWan && fallbackWan.vlanMode !== 'UNTAG'
        ? Number(fallbackWan.vlanId)
        : null;
    const isVlanTagged = resolvedVlanId !== null;

    let liveRawPppUser = '';
    for (const k of rawKeys) {
      const m = k.match(/(.*(?:WANPPPConnection\.\d+|Device\.PPP\.Interface\.\d+))\.Username$/i);
      if (m && rawParams[k]) {
        const pref = m[1];
        const nm = rawParams[`${pref}.Name`] || '';
        const sv = rawParams[`${pref}.X_CT-COM_ServiceList`] || '';
        if (!/TR069/i.test(`${nm} ${sv}`)) {
          liveRawPppUser = String(rawParams[k]).trim();
          break;
        }
      }
    }

    const liveClients = extractLiveConnectedClients(devAny);
    const activeClientsOnly = liveClients.filter((c) => c.connected !== false && c.active !== false && c.status !== 'Offline');
    const connectedCount = activeClientsOnly.length > 0 ? activeClientsOnly.length : (devAny?.lanHostCount || 0);

    const decodeCustomerSecret = (rawVal?: any): string => {
      if (!rawVal || typeof rawVal !== 'string') return '';
      const t = rawVal.trim();
      if (!t || /^\*+$/.test(t)) return '';
      if (/^[A-Za-z0-9+/=]{4,}$/.test(t) && t.length % 4 === 0) {
        try {
          const dec = Buffer.from(t, 'base64').toString('utf8');
          if (dec && /^[\x20-\x7E]+$/.test(dec) && Buffer.from(dec, 'utf8').toString('base64').replace(/=+$/, '') === t.replace(/=+$/, '')) {
            return dec;
          }
        } catch {}
      }
      return t;
    };

    const resolvedPppPass =
      decodeCustomerSecret((internetWan as any)?.pppoePassword) ||
      decodeCustomerSecret((internetWan as any)?.pppoePasswordEncrypted) ||
      decodeCustomerSecret(devAny?.pppoePassword) ||
      decodeCustomerSecret(customer.wanConfig?.pppoePasswordEncrypted) ||
      decodeCustomerSecret(customer.wanConfig?.pppoePassword);

    // Compute seconds until next periodic inform sync using actual PeriodicInformInterval
    const periodicIntervalSec = Number(devAny?.periodicInformInterval) > 0 ? Number(devAny.periodicInformInterval) : 300;
    const lastInformTime = devAny?.lastInform ? new Date(devAny.lastInform).getTime() : Date.now();
    const elapsedSec = Math.max(0, Math.floor((Date.now() - lastInformTime) / 1000));
    const nextInformSec = Math.max(5, periodicIntervalSec - (elapsedSec % periodicIntervalSec));

    const resolvedDualBand = CwmpVendorProfiles.detectDualBandSupport(devAny?.rawParameters || {}, devAny);

    return res.json({
      success: true,
      customer: {
        id: customer._id,
        name: customer.fullName,
        accountNumber: customer.accountNumber,
        phone: customer.phone,
        plan: customer.servicePlan,
      },
      connection: {
        status: devAny?.status || 'offline',
        uptimeHours: Math.round((devAny?.uptimeSeconds || devAny?.systemUptime || 0) / 3600),
        opticalPowerDbm: rx,
        opticalTxPowerDbm: tx,
        opticalStatus: devAny?.opticalStatus || (rx && rx < -27 ? 'critical' : rx && rx < -24.5 ? 'warning' : 'normal'),
        lastReported: devAny?.lastInform,
        periodicInformIntervalSeconds: periodicIntervalSec,
      },
      wifi: {
        isDualBand: resolvedDualBand,
        ssid24: wifi24Data.ssid,
        password24: wifi24Data.password,
        channel24: wifi24Data.channel,
        enabled24: wifi24Data.enabled,
        securityMode24: wifi24Data.securityMode,
        ssid5g: wifi5gData.ssid,
        password5g: wifi5gData.password,
        channel5g: wifi5gData.channel,
        enabled5g: wifi5gData.enabled,
        securityMode5g: wifi5gData.securityMode,
        ssids: Array.from(allSsidsMap.values()),
        enabled: wifi24Data.enabled,
        pendingConfig: devAny?.pendingConfig || null,
        nextInformSec,
        lastSyncedAt: devAny?.lastInform || devAny?.updatedAt || new Date(),
        syncStatus: devAny?.pendingConfig?.status === 'PENDING_PUSH'
          ? 'PENDING_PUSH'
          : devAny?.status === 'online'
          ? 'APPLIED'
          : 'QUEUED',
      },
      wan: {
        connectionType: internetWan?.connectionType || customer.wanConfig?.connectionType || 'PPPoE',
        pppoeUsername: internetWan?.pppoeUsername || liveRawPppUser || devAny?.pppoeUsername || customer.wanConfig?.pppoeUsername || '',
        pppoePassword: resolvedPppPass || null,
        passwordConfigured: Boolean(resolvedPppPass),
        ipAddress: internetWan?.ipAddress || devAny?.ipAddress || '',
        vlanId: resolvedVlanId,
        vlanMode: isVlanTagged ? 'TAG' : reported?.reported || fallbackWan ? 'UNTAG' : null,
        vlanEnabled: isVlanTagged,
        status: internetWan?.status || 'Unknown',
      },
      connectedDevicesCount: connectedCount,
      maintenanceBanner: null,
    });
  } catch (error: any) {
    return res.status(500).json({ success: false, error: error.message });
  }
});

/**
 * 12.2 Wi-Fi Configuration
 */
customerRouter.post('/wifi', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const customer = await getAuthenticatedCustomer(req);
    if (!customer) return res.status(404).json({ success: false, error: 'Customer account not found' });

    let device = null;
    if (customer.assignedDeviceId) {
      device = await Device.findById(customer.assignedDeviceId);
    }
    if (!device) {
      device = await Device.findOne({ customerId: customer._id });
    }
    if (!device) return res.status(400).json({ success: false, error: 'No router assigned to this customer profile' });

    // Mark pending config state so the UI's live sync section reflects the queued push
    await Device.findByIdAndUpdate(device._id, {
      $set: {
        'pendingConfig.status': 'PENDING_PUSH',
        'pendingConfig.queuedAt': new Date(),
        'pendingConfig.wifi24': req.body.wifi24,
        'pendingConfig.wifi5g': req.body.wifi5g,
      },
    });

    const result = await DeviceManagementService.queueAndExecuteCommand({
      tenantId: req.tenantId!,
      deviceId: device._id,
      action: 'SET_WIFI_CONFIG',
      parameters: req.body,
      user: req.user!,
      correlationId: req.correlationId!,
    });

    // Dispatched connection request to push immediately
    triggerGenieAcsConnectionRequest(device.serialNumber, req.tenantId).catch(() => {});

    return res.json({ success: true, result, message: 'Wi-Fi configuration queued and pushed to router via TR-069.' });
  } catch (error: any) {
    return res.status(400).json({ success: false, error: error.message });
  }
});

/**
 * 12.2.1 Force Instant TR-069 Sync / Connection Request
 */
customerRouter.post('/wifi/force-sync', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const customer = await getAuthenticatedCustomer(req);
    if (!customer) return res.status(404).json({ success: false, error: 'Customer account not found' });

    let device = null;
    if (customer.assignedDeviceId) {
      device = await Device.findById(customer.assignedDeviceId);
    }
    if (!device) {
      device = await Device.findOne({ customerId: customer._id });
    }
    if (!device) return res.status(404).json({ success: false, error: 'No router assigned' });

    // Trigger Connection Request without blocking HTTP request for worst-case timeout cascades
    const initiated = await Promise.race([
      triggerGenieAcsConnectionRequest(device.serialNumber, req.tenantId).catch(() => false),
      new Promise<boolean>((resolve) => setTimeout(() => resolve(false), 3000)),
    ]);
    return res.json({
      success: true,
      dispatchedImmediately: initiated,
      message: 'Instant TR-069 Connection Request dispatched to router. Sync will occur within 3-10 seconds.',
    });
  } catch (error: any) {
    return res.status(500).json({ success: false, error: error.message });
  }
});

/**
 * 12.3 Connected Devices List & Block/Unblock
 */
customerRouter.get('/devices', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const customer = await getAuthenticatedCustomer(req);
    if (!customer) return res.status(404).json({ success: false, error: 'Customer account not found' });

    let device = null;
    if (customer.assignedDeviceId) {
      device = await Device.findById(customer.assignedDeviceId);
    }
    if (!device) {
      device = await Device.findOne({ customerId: customer._id });
    }
    if (!device) return res.json({ success: true, devices: [] });

    const clients = extractLiveConnectedClients(device);
    return res.json({ success: true, devices: clients });
  } catch (error: any) {
    return res.status(500).json({ success: false, error: error.message });
  }
});

customerRouter.post('/devices/block', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { mac, block } = req.body;
    const customer = await getAuthenticatedCustomer(req);
    if (!customer) return res.status(404).json({ success: false, error: 'Customer account not found' });

    let device = null;
    if (customer.assignedDeviceId) {
      device = await Device.findById(customer.assignedDeviceId);
    }
    if (!device) {
      device = await Device.findOne({ customerId: customer._id });
    }
    if (!device) return res.status(400).json({ success: false, error: 'No router assigned' });

    await Device.updateOne(
      { _id: device._id, 'connectedClients.mac': mac },
      { $set: { 'connectedClients.$.isBlocked': Boolean(block) } }
    ).catch(() => {});

    const result = await DeviceManagementService.queueAndExecuteCommand({
      tenantId: req.tenantId!,
      deviceId: device._id,
      action: block ? 'BLOCK_CLIENT' : 'UNBLOCK_CLIENT',
      parameters: { mac },
      user: req.user!,
      correlationId: req.correlationId!,
    });

    return res.json({ success: true, verified: result?.verified ?? true, result });
  } catch (error: any) {
    return res.status(400).json({ success: false, error: error.message });
  }
});

/**
 * 12.4 Support Tickets
 */
customerRouter.get('/tickets', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const customer = await getAuthenticatedCustomer(req);
    if (!customer) return res.json({ success: true, tickets: [] });

    const tickets = await Ticket.find({ customerId: customer._id }).sort({ createdAt: -1 }).lean();
    // Notes for staff and staff e-mail addresses are not for the customer
    return res.json({
      success: true,
      tickets: tickets.map((t: any) => ({
        _id: t._id,
        ticketNumber: t.ticketNumber,
        subject: t.subject,
        description: t.description,
        category: t.category,
        status: t.status,
        createdAt: t.createdAt,
        closedAt: t.closedAt,
        comments: (t.comments || [])
          .filter((c: any) => !c.isInternalOnly)
          .map((c: any) => ({ message: c.message, createdAt: c.createdAt, fromCustomer: c.authorRole === 'customer' })),
      })),
    });
  } catch (error: any) {
    return res.status(500).json({ success: false, error: error.message });
  }
});

customerRouter.post('/tickets', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const subject = String(req.body?.subject || '').trim().slice(0, 150);
    const description = String(req.body?.description || '').trim().slice(0, 2000);
    const category = ['NO_INTERNET', 'SLOW_SPEED', 'WIFI_ISSUE', 'BILLING', 'RELOCATION', 'GENERAL'].includes(req.body?.category) ? req.body.category : 'GENERAL';
    const customer = await getAuthenticatedCustomer(req);
    if (!customer) return res.status(400).json({ success: false, error: 'Customer not found' });
    if (!subject) return res.status(400).json({ success: false, error: 'Write what the problem is.' });
    if ((await Ticket.countDocuments({ customerId: customer._id, status: { $nin: ['resolved', 'closed'] } })) >= 5) {
      return res.status(409).json({ success: false, error: 'You already have 5 open complaints. We are working on them.' });
    }

    const ticketNumber = `TICK-${Math.floor(100000 + Math.random() * 900000)}`;
    const ticket = await Ticket.create({
      tenantId: customer.tenantId,
      ticketNumber,
      customerId: customer._id,
      subject,
      description,
      category,
      priority: category === 'NO_INTERNET' ? 'high' : 'medium',
      status: 'open',
      slaDueDate: new Date(Date.now() + 24 * 3600 * 1000),
    });

    return res.status(201).json({ success: true, ticket });
  } catch (error: any) {
    return res.status(500).json({ success: false, error: error.message });
  }
});

/** Guided help built only from what the customer's own router last reported. */
const answerSupportQuestion = (lower: string, device: any): { reply: string; suggestedAction: string | null } => {
  const rx = device?.currentRxPowerDbm;
  const line = !device
    ? 'No router is linked to your account yet.'
    : device.status !== 'online'
      ? 'Your router is not reaching our network right now.'
      : rx && rx < -27
        ? `Your router is online, but the fiber signal is weak (${Number(rx).toFixed(1)} dBm).`
        : rx
          ? `Your router is online and the fiber signal is normal (${Number(rx).toFixed(1)} dBm).`
          : 'Your router is online.';

  if (/slow|buffer|speed/.test(lower)) {
    return { reply: `${line} Run a speed test near the router. If Wi-Fi is slow only in far rooms, use the 5 GHz network when you are close to the router.`, suggestedAction: 'SPEEDTEST' };
  }
  if (/password|wi-?fi name|change wi-?fi|ssid/.test(lower)) {
    return { reply: 'You can change your Wi-Fi name and password from the Wi-Fi tab.', suggestedAction: 'NAVIGATE_WIFI' };
  }
  if (/down|red light|\blos\b|no internet|not working|offline/.test(lower)) {
    return { reply: `${line} Check that the router has power and that the thin yellow fiber cable is not bent or loose. If the red light stays on, raise a service ticket.`, suggestedAction: 'CREATE_TICKET' };
  }
  if (/bill|pay|due|renew/.test(lower)) {
    return { reply: 'Your plan, bills and payment options are in the Billing tab.', suggestedAction: 'NAVIGATE_BILLING' };
  }
  return { reply: `${line} I can help with slow speed, no internet, Wi-Fi password and bills. For anything else, raise a service ticket.`, suggestedAction: null };
};

/**
 * AI Assistant Chatbot for Home Troubleshooting
 */
customerRouter.post('/ai/chat', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const customer = await getAuthenticatedCustomer(req);
    if (!customer) return res.status(404).json({ success: false, error: 'Customer account not found' });
    const device = await Device.findOne({
      tenantId: customer.tenantId,
      $or: [{ _id: customer.assignedDeviceId || null }, { customerId: customer._id }],
    })
      .select('status currentRxPowerDbm lastInform periodicInformInterval opticalStatus offlineReason')
      .lean();
    const lower = String(req.body?.message || '').toLowerCase();
    const { reply, suggestedAction } = answerSupportQuestion(lower, device);

    return res.json({
      success: true,
      reply,
      suggestedAction,
    });
  } catch (error: any) {
    return res.status(500).json({ success: false, error: error.message });
  }
});

/**
 * Part 3.5: Customer Portal Dashboard & Knowledge Base
 */
customerRouter.get('/dashboard', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const customer = await getAuthenticatedCustomer(req);
    if (!customer) return res.status(404).json({ success: false, error: 'Customer account not found' });

    const summary = await CustomerPortalService.getCustomerDashboard(req.tenantId!, customer._id);
    return res.json({ success: true, summary });
  } catch (error: any) {
    return res.status(500).json({ success: false, error: error.message });
  }
});

customerRouter.post('/wifi/update', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { ssid, password } = req.body;
    const customer = await getAuthenticatedCustomer(req);
    if (!customer) return res.status(404).json({ success: false, error: 'Customer account not found' });

    const result = await CustomerPortalService.updateWifiCredentials(req.tenantId!, customer._id, ssid, password);
    return res.json({ success: true, result });
  } catch (error: any) {
    return res.status(400).json({ success: false, error: error.message });
  }
});

customerRouter.get('/knowledge-base/search', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { q } = req.query;
    const articles = CustomerPortalService.searchKnowledgeBase(q as string);
    return res.json({ success: true, articles });
  } catch (error: any) {
    return res.status(500).json({ success: false, error: error.message });
  }
});

/**
 * 12.6 Customer Self-Service ONT / CPE Reboot
 */
customerRouter.post('/device/reboot', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const customer = await getAuthenticatedCustomer(req);
    if (!customer) return res.status(404).json({ success: false, error: 'Customer account not found' });

    let device = null;
    if (customer.assignedDeviceId) {
      device = await Device.findById(customer.assignedDeviceId);
    }
    if (!device) {
      device = await Device.findOne({ customerId: customer._id });
    }

    if (!device) return res.status(404).json({ success: false, error: 'No ONT/CPE router assigned to your subscription' });

    // Check if a reboot command is already queued or active
    const existing = await DeviceCommand.findOne({
      deviceId: device._id,
      action: { $in: ['REBOOT_DEVICE', 'Reboot'] },
      status: { $in: ['pending', 'queued', 'sending', 'sent'] },
    });
    if (existing) {
      return res.json({
        success: true,
        message: 'Reboot command is already queued. Your router will restart shortly.',
        commandId: existing._id,
      });
    }

    const command = await DeviceCommand.create({
      tenantId: customer.tenantId,
      deviceId: device._id,
      customerId: customer._id,
      action: 'REBOOT_DEVICE',
      parameters: { reason: 'Customer Self-Service Reboot via Subscriber Portal' },
      requestedBy: {
        userId: customer._id.toString(),
        email: customer.email || customer.phone || customer.accountNumber,
        role: 'customer',
      },
      status: 'pending',
      queuedAt: new Date(),
    });

    // Instant Connection Request trigger to speed up execution
    triggerGenieAcsConnectionRequest(device.serialNumber).catch(() => {});

    return res.json({
      success: true,
      message: 'Reboot command queued successfully. Your Wi-Fi router will restart within 30-60 seconds.',
      commandId: command._id,
    });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: err.message });
  }
});

/**
 * 12.7 Customer ONT Telemetry & Raw Parameters Inspection
 */
customerRouter.get('/device/parameters', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const customer = await getAuthenticatedCustomer(req);
    if (!customer) return res.status(404).json({ success: false, error: 'Customer account not found' });

    const device = customer.assignedDeviceId
      ? await Device.findById(customer.assignedDeviceId).lean()
      : await Device.findOne({ customerId: customer._id }).lean();

    if (!device) return res.status(404).json({ success: false, error: 'No ONT device assigned' });

    const devAny = device as any;
    const rawParams = devAny.rawParameters || {};
    const rawKeys = Object.keys(rawParams).sort();

    const parameterList = rawKeys.map((path) => {
      const isSecretKey = /(password|presharedkey|keypassphrase|secret|pppoepassword)/i.test(path);
      return {
        path,
        value: isSecretKey
          ? '••••••••'
          : rawParams[path] !== undefined && rawParams[path] !== null
          ? String(rawParams[path])
          : '',
        type: typeof rawParams[path] === 'number' ? 'unsignedInt' : typeof rawParams[path] === 'boolean' ? 'boolean' : 'string',
        isMasked: isSecretKey,
      };
    });

    const liveClients = extractLiveConnectedClients(devAny);

    return res.json({
      success: true,
      device: {
        id: devAny._id,
        serialNumber: devAny.serialNumber,
        macAddress: devAny.macAddress,
        manufacturer: devAny.manufacturer,
        modelName: devAny.modelName,
        softwareVersion: devAny.softwareVersion,
        hardwareVersion: devAny.hardwareVersion,
        status: devAny.status,
        lastInform: devAny.lastInform,
        opticalRxPower: devAny.currentRxPowerDbm ?? devAny.opticalRxPower,
        opticalTxPower: devAny.currentTxPowerDbm ?? devAny.opticalTxPower,
        opticalStatus: devAny.opticalStatus,
        wifi24: devAny.wifi24 ? { ...devAny.wifi24, password: devAny.wifi24.password ? '••••••••' : undefined } : undefined,
        wifi5g: devAny.wifi5g ? { ...devAny.wifi5g, password: devAny.wifi5g.password ? '••••••••' : undefined } : undefined,
        connectedClients: liveClients,
      },
      parameters: parameterList,
      totalParameters: parameterList.length,
    });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: err.message });
  }
});

/**
 * =========================================================================
 * 12.5 Self-Service Online Payment Checkout & Invoice Generation
 * =========================================================================
 */
customerRouter.get('/gateways', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { PaymentGatewayService, ONLINE_CHECKOUT_GATEWAYS } = await import('../services/paymentGatewayService.js');
    const all = await PaymentGatewayService.getTenantGateways(req.tenantId!);
    const gateways: any[] = all.filter((g) => g.isEnabled && ONLINE_CHECKOUT_GATEWAYS.includes(g.gateway));
    const tenant = await Tenant.findById(req.tenantId).select('upiId').lean();
    if (tenant?.upiId) gateways.push({ gateway: 'UPI_DIRECT', displayName: 'UPI (GPay, PhonePe, Paytm, BHIM)', isEnabled: true });
    return res.json({ success: true, gateways });
  } catch (error: any) {
    return res.status(500).json({ success: false, error: error.message });
  }
});

customerRouter.post('/pay/initiate', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const gateway = String(req.body?.gateway || '').toUpperCase();
    const customer = await getAuthenticatedCustomer(req);
    if (!customer) return res.status(404).json({ success: false, error: 'Customer account not found' });

    // Price and validity always come from the operator's records, never from the request.
    const amount = Number(customer.servicePlan?.monthlyFee || customer.servicePlan?.price || 0);
    const planName = customer.servicePlan?.name || 'Broadband plan';
    if (!(amount > 0)) {
      return res.status(400).json({ success: false, error: 'No payable plan is set on your account. Please contact your ISP.' });
    }
    const catalogPlan = await CustomerPlan.findOne({ tenantId: customer.tenantId, name: customer.servicePlan?.name })
      .select('billingCycleDays')
      .lean();
    const validityDays = catalogPlan?.billingCycleDays || 30;

    if (gateway === 'UPI_DIRECT') {
      const tenant = await Tenant.findById(customer.tenantId).select('upiId displayName name').lean();
      if (!tenant?.upiId) {
        return res.status(400).json({ success: false, error: 'UPI payment is not set up by your ISP yet.' });
      }
      const transactionId = `TXN-${Date.now()}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
      await PaymentTransaction.create({
        tenantId: customer.tenantId,
        customerId: customer._id,
        accountNumber: customer.accountNumber,
        customerName: customer.fullName,
        customerPhone: customer.phone,
        transactionId,
        gateway: 'UPI_DIRECT',
        amount,
        netAmount: amount,
        paymentMode: 'UPI',
        status: 'PENDING',
        description: `Broadband Subscription: ${planName}`,
        metadata: { planName, validityDays },
        idempotencyKey: transactionId,
      });
      const upiLink = `upi://pay?${new URLSearchParams({
        pa: tenant.upiId,
        pn: tenant.displayName || tenant.name,
        am: amount.toFixed(2),
        cu: 'INR',
        tn: transactionId,
      })
        .toString()
        .replace(/\+/g, '%20')}`;
      return res.json({
        success: true,
        gateway,
        transactionId,
        amount,
        currency: 'INR',
        upiId: tenant.upiId,
        upiLink,
        qrCodeDataUrl: await QRCode.toDataURL(upiLink, { margin: 1, width: 240 }),
      });
    }

    const { PaymentGatewayService } = await import('../services/paymentGatewayService.js');
    const order = await PaymentGatewayService.createPaymentOrder({
      tenantId: req.tenantId!,
      customerId: customer._id.toString(),
      gateway: gateway as any,
      amount,
      planName,
      validityDays,
    });
    return res.json(order);
  } catch (error: any) {
    return res.status(400).json({ success: false, error: error.message });
  }
});

/**
 * Subscriber reports the UPI reference after paying. The plan is renewed only once the operator
 * has confirmed the money arrived.
 */
customerRouter.post('/pay/submit-reference', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const transactionId = String(req.body?.transactionId || '').trim();
    const reference = String(req.body?.reference || '').trim();
    if (!/^[A-Za-z0-9]{8,35}$/.test(reference)) {
      return res.status(400).json({ success: false, error: 'Enter the UPI reference (UTR) number shown in your UPI app.' });
    }
    const customer = await getAuthenticatedCustomer(req);
    if (!customer) return res.status(404).json({ success: false, error: 'Customer account not found' });
    const updated = await PaymentTransaction.findOneAndUpdate(
      { tenantId: customer.tenantId, customerId: customer._id, transactionId, gateway: 'UPI_DIRECT', status: 'PENDING' },
      { $set: { gatewayTransactionId: reference } },
      { new: true }
    );
    if (!updated) return res.status(404).json({ success: false, error: 'Pending UPI payment not found.' });
    return res.json({
      success: true,
      message: 'Thank you. Your plan will be renewed as soon as your ISP confirms the payment.',
    });
  } catch (error: any) {
    return res.status(500).json({ success: false, error: error.message });
  }
});

customerRouter.get('/invoices', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const customer = await getAuthenticatedCustomer(req);
    if (!customer) return res.status(404).json({ success: false, error: 'Customer account not found' });

    const { PaymentTransaction } = await import('../models/PaymentTransaction.js');
    const { Invoice } = await import('../models/Invoice.js');

    const [transactions, invoiceDocs] = await Promise.all([
      PaymentTransaction.find({
        tenantId: customer.tenantId,
        customerId: customer._id,
      }).sort({ createdAt: -1 }).lean(),
      Invoice.find({
        tenantId: customer.tenantId,
        customerId: customer._id,
      }).sort({ createdAt: -1 }).lean(),
    ]);

    const seenRefs = new Set<string>();
    const invoices: any[] = [];

    for (const inv of invoiceDocs) {
      const ref = inv.paymentDetails?.transactionReference || '';
      if (ref) seenRefs.add(ref);
      invoices.push({
        invoiceId: inv.invoiceNumber || inv.invoiceId,
        rawInvoiceId: inv.invoiceId,
        transactionId: ref || inv.invoiceId,
        date: inv.issuedAt || inv.createdAt,
        planName: inv.lineItems?.[0]?.description || customer.servicePlan?.name || 'Fiber Broadband Package',
        amount: inv.totalPayable,
        paymentMode: inv.paymentDetails?.paymentMethod || 'INVOICE',
        status: inv.status,
        receiptUrl: `/api/v1/customer/invoices/${inv.invoiceId}/download`,
      });
    }

    for (const t of transactions) {
      if (seenRefs.has(t.transactionId)) continue;
      invoices.push({
        invoiceId: `INV-${t.transactionId}`,
        transactionId: t.transactionId,
        date: t.createdAt,
        planName: t.metadata?.planName || 'Fiber Broadband Package',
        amount: t.amount,
        paymentMode: t.paymentMode || t.gateway,
        status: t.status,
        receiptUrl: `/api/v1/customer/invoices/${t.transactionId}/download`,
      });
    }

    invoices.sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());

    return res.json({ success: true, invoices });
  } catch (error: any) {
    return res.status(500).json({ success: false, error: error.message });
  }
});

customerRouter.get('/invoices/:id/download', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { id } = req.params;
    const { PaymentTransaction } = await import('../models/PaymentTransaction.js');
    const { Invoice } = await import('../models/Invoice.js');
    const { BillingEngineService } = await import('../services/billingEngineService.js');

    const authCustomer = await getAuthenticatedCustomer(req);
    const isOperatorViewer = ['operator_admin', 'noc_operator', 'super_admin'].includes(req.user?.role || '');

    let txn = await PaymentTransaction.findOne({
      tenantId: new Types.ObjectId(req.tenantId),
      $or: [{ transactionId: id }, { _id: Types.ObjectId.isValid(id) ? new Types.ObjectId(id) : undefined }],
    });

    let invDoc = null;
    if (!txn) {
      invDoc = await Invoice.findOne({
        tenantId: new Types.ObjectId(req.tenantId),
        $or: [
          { invoiceId: id },
          { invoiceNumber: id },
          { 'paymentDetails.transactionReference': id },
          { _id: Types.ObjectId.isValid(id) ? new Types.ObjectId(id) : undefined },
        ],
      });
    }

    if (!txn && !invDoc) {
      const custMatch = authCustomer &&
        (authCustomer.servicePlan?.paymentReference === id ||
          id === `REC-${authCustomer.accountNumber}-01` ||
          id === `ACT-${authCustomer.accountNumber}`);
      if (!custMatch || !authCustomer) {
        return res.status(404).json({ success: false, error: 'Invoice not found' });
      }
      const html = BillingEngineService.renderInvoiceHtml({
        invoiceId: id,
        invoiceDate: new Date(authCustomer.servicePlan?.lastPaymentDate || authCustomer.createdAt || Date.now()).toLocaleDateString(),
        status: (authCustomer.servicePlan?.billingStatus || 'PAID').toUpperCase(),
        customerName: authCustomer.fullName,
        accountNumber: authCustomer.accountNumber,
        phone: authCustomer.phone || 'N/A',
        address: [authCustomer.address?.street, authCustomer.address?.city].filter(Boolean).join(', '),
        gateway: 'ACS Billing Engine',
        paymentMode: authCustomer.servicePlan?.paymentReference ? 'ONLINE' : 'CASH / UPI',
        planName: authCustomer.servicePlan?.name || 'Fiber Broadband Service',
        amount: Number(authCustomer.servicePlan?.lastPaymentAmount || authCustomer.servicePlan?.monthlyFee || authCustomer.servicePlan?.price || 0),
      });
      res.setHeader('Content-Type', 'text/html');
      return res.send(html);
    }

    const ownerCustomerId = (txn ? txn.customerId : invDoc?.customerId)?.toString();
    if (!isOperatorViewer && (!authCustomer || authCustomer._id.toString() !== ownerCustomerId)) {
      return res.status(403).json({ success: false, error: 'Forbidden: Invoice belongs to another subscriber.' });
    }

    const customer = ownerCustomerId ? await Customer.findById(ownerCustomerId) : null;
    const invoiceHtml = BillingEngineService.renderInvoiceHtml({
      invoiceId: txn ? txn.transactionId : (invDoc?.invoiceNumber || invDoc?.invoiceId || id),
      invoiceDate: txn
        ? new Date(txn.createdAt).toLocaleDateString()
        : invDoc?.issuedAt
        ? new Date(invDoc.issuedAt).toLocaleDateString()
        : new Date().toLocaleDateString(),
      status: txn ? txn.status : invDoc?.status || 'PAID',
      customerName: customer?.fullName || txn?.customerName || 'Subscriber',
      accountNumber: customer?.accountNumber || txn?.accountNumber || invDoc?.accountNumber || 'N/A',
      phone: customer?.phone || txn?.customerPhone || 'N/A',
      address: [customer?.address?.street, customer?.address?.city].filter(Boolean).join(', '),
      gateway: txn ? txn.gateway : 'ACS Billing Engine',
      paymentMode: txn ? txn.paymentMode || 'ONLINE' : invDoc?.paymentDetails?.paymentMethod || 'ONLINE / UPI',
      planName: txn?.metadata?.planName || invDoc?.lineItems?.[0]?.description || customer?.servicePlan?.name || 'Fiber Broadband Service',
      subtotal: invDoc?.subtotal,
      taxAmount: invDoc?.taxAmount,
      taxRatePercent: invDoc?.taxRatePercent,
      amount: txn ? txn.amount : invDoc?.totalPayable ?? 0,
    });

    res.setHeader('Content-Type', 'text/html');
    return res.send(invoiceHtml);
  } catch (error: any) {
    return res.status(500).json({ success: false, error: 'Error generating invoice' });
  }
});

/**
 * 12.10 Authenticated Customer Password Setup / Change
 */
customerRouter.post('/change-password', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const customer = await getAuthenticatedCustomer(req);
    if (!customer) return res.status(404).json({ success: false, error: 'Customer account not found' });

    const { currentPassword, newPassword } = req.body;
    if (!newPassword || String(newPassword).length < 6) {
      return res.status(400).json({ success: false, error: 'New password must be at least 6 characters long.' });
    }

    let userDoc = await User.findById(req.user?.id);
    if (!userDoc) {
      userDoc = await User.findOne({ tenantId: customer.tenantId, $or: [{ customerId: customer._id }, { accountNumber: customer.accountNumber }] });
    }
    if (!userDoc) {
      userDoc = new User({
        tenantId: customer.tenantId,
        email: customer.email || `${customer.phone.replace(/[^0-9]/g, '')}@customer.isp.local`,
        phone: customer.phone,
        fullName: customer.fullName,
        role: 'customer',
        accountNumber: customer.accountNumber,
        customerId: customer._id,
        permissions: ['read:own_profile', 'update:own_wifi', 'read:own_invoices'],
        status: 'active',
      });
    }

    if (userDoc.passwordHash && currentPassword) {
      const ok = await bcrypt.compare(String(currentPassword), userDoc.passwordHash);
      if (!ok) {
        return res.status(401).json({ success: false, error: 'Current password is incorrect.' });
      }
    }

    userDoc.passwordHash = await bcrypt.hash(String(newPassword), 10);
    await userDoc.save();
    return res.json({ success: true, message: 'Portal login password updated successfully.' });
  } catch (error: any) {
    return res.status(500).json({ success: false, error: error.message });
  }
});

