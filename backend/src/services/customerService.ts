import { Types } from 'mongoose';
import { Customer, ICustomer, ICustomerDocument } from '../models/Customer.js';
import { Device, IDevice } from '../models/Device.js';
import { DeviceCommand } from '../models/DeviceCommand.js';
import { Ticket } from '../models/Ticket.js';
import { TechnicianJob } from '../models/TechnicianJob.js';
import { AuditLog } from '../models/AuditLog.js';
import { NotificationLog } from '../models/NotificationLog.js';
import { WarehouseStockItem } from '../models/WarehouseStockItem.js';
import { PaymentTransaction } from '../models/PaymentTransaction.js';
import { FiberGisService } from './fiberGisService.js';
import { DeviceManagementService } from './deviceManagementService.js';
import { CwmpVendorProfiles } from './cwmpVendorProfiles.js';
import { SnmpTarget } from '../models/SnmpTarget.js';
import { summarizeTargetPorts } from './snmpService.js';

export interface ICustomerAssignedAssets {
  ont: {
    deviceId?: string;
    serialNumber?: string;
    brand?: string;
    model?: string;
    macAddress?: string;
    hardwareVersion?: string;
    softwareVersion?: string;
    status?: string;
    warrantyExpiry?: Date;
  } | null;
  secondaryRouter: {
    itemCode?: string;
    serialNumber?: string;
    brand?: string;
    model?: string;
    warrantyExpiry?: Date;
  } | null;
  sfpModule: {
    itemCode?: string;
    serialNumber?: string;
    brand?: string;
    model?: string;
  } | null;
  fiberTermination: {
    fatBoxName?: string;
    fatPortNumber?: number;
    dropCableLengthMeters?: number;
    splitterName?: string;
    ponPortName?: string;
    oltName?: string;
  };
  warehouseItems: any[];
}

export interface ICustomerTimelineEvent {
  id: string;
  timestamp: Date;
  type: 'BILLING' | 'WHATSAPP' | 'TICKET' | 'FIELD_JOB' | 'TR069_COMMAND' | 'SECURITY_AUDIT';
  title: string;
  subtitle: string;
  status?: string;
  severity?: 'info' | 'success' | 'warning' | 'danger';
  actor?: string;
  metadata?: any;
}

export interface ICustomerOperationalReports {
  lifetimeValue: number;
  totalPaymentsCount: number;
  averageMonthlyRevenue: number;
  totalTicketsCount: number;
  openTicketsCount: number;
  slaBreachCount: number;
  averageResolutionHours: number;
  technicianVisitsCount: number;
}

export interface ICustomer360View {
  customer: ICustomer;
  device: IDevice | null;
  wanCredentials?: {
    pppoeUsername: string;
    pppoePassword: string;
    passwordConfigured: boolean;
    vlanId: number | null;
    vlanMode: string;
    vlanEnabled: boolean;
  };
  capabilities: any;
  fiberRoute: any;
  assignedAssets: ICustomerAssignedAssets;
  documents: any[];
  timeline: ICustomerTimelineEvent[];
  openTickets: any[];
  pastJobs: any[];
  commandHistory: any[];
  auditHistory: any[];
  messageHistory: any[];
  billingHistory: any[];
  operationalReports: ICustomerOperationalReports;
  snmpOltContext?: any;
  aiDiagnosticBrief: {
    healthScore: number;
    connectionState: string;
    opticalHealth: string;
    wifiHealth: string;
    insights: string[];
    suggestedActions: string[];
  };
}

export class CustomerService {
  /**
   * Aggregates the complete Customer Operations Workspace experience
   */
  static async getCustomer360(customerId: string): Promise<ICustomer360View> {
    const customer = await Customer.findById(customerId);
    if (!customer) {
      throw new Error(`Customer not found with ID ${customerId}`);
    }

    const deviceDoc = customer.assignedDeviceId
      ? await Device.findById(customer.assignedDeviceId)
      : await Device.findOne({ customerId: customer._id });

    const capabilities = deviceDoc ? await DeviceManagementService.getDeviceCapabilities(deviceDoc) : null;
    const device: any = deviceDoc ? deviceDoc.toObject() : null;

    const decodeStoredSecret = (rawVal?: any): string => {
      if (!rawVal || typeof rawVal !== 'string') return '';
      const trimmed = rawVal.trim();
      if (!trimmed || /^\*+$/.test(trimmed)) return '';
      if (/^[A-Za-z0-9+/=]{4,}$/.test(trimmed) && trimmed.length % 4 === 0) {
        try {
          const decoded = Buffer.from(trimmed, 'base64').toString('utf8');
          if (
            decoded &&
            /^[\x20-\x7E]+$/.test(decoded) &&
            Buffer.from(decoded, 'utf8').toString('base64').replace(/=+$/, '') === trimmed.replace(/=+$/, '')
          ) {
            return decoded;
          }
        } catch {}
      }
      return trimmed;
    };

    const customerPlain: any = typeof customer.toObject === 'function' ? customer.toObject() : { ...(customer as any) };
    let resolvedCustomerPppPass =
      decodeStoredSecret(customerPlain?.wanConfig?.pppoePasswordEncrypted) ||
      decodeStoredSecret(customerPlain?.wanConfig?.pppoePassword) ||
      decodeStoredSecret((device as any)?.pppoePassword);

    if (device) {
      const rawParams = device.rawParameters || {};
      const rawKeys = Object.keys(rawParams);

      // Resolve 2.4G Wi-Fi password if missing or masked
      if (!device.wifi24?.password || !device.wifi24.password.trim() || /^\*+$/.test(device.wifi24.password.trim())) {
        const key24 = rawKeys.find((k) => /WLANConfiguration\.1\..*(KeyPassphrase|PreSharedKey)|AccessPoint\.1\.Security\..*(KeyPassphrase|PreSharedKey)/i.test(k));
        const rawPass24 = key24 && rawParams[key24] && !/^\*+$/.test(String(rawParams[key24]).trim()) ? String(rawParams[key24]).trim() : null;
        const pass24 = rawPass24 || device.pendingConfig?.wifi24?.password || null;
        if (pass24) {
          if (!device.wifi24) device.wifi24 = { ssid: 'Home-WiFi-2.4G', enabled: true, channel: 6, bandwidthMhz: 20, securityMode: 'WPA2-PSK', txPowerPercent: 100 };
          device.wifi24.password = pass24;
          device.wifi24.passwordConfigured = true;
        }
      } else {
        if (!device.wifi24) device.wifi24 = {} as any;
        device.wifi24.passwordConfigured = true;
      }

      // Determine if device actually has a 5GHz Wi-Fi radio / hardware via verified radio/model evidence
      const has5gRadio = CwmpVendorProfiles.detectDualBandSupport(rawParams, device);

      device.isDualBand = has5gRadio;

      if (has5gRadio) {
        // Resolve 5G Wi-Fi password if missing or masked
        if (!device.wifi5g?.password || !device.wifi5g.password.trim() || /^\*+$/.test(device.wifi5g.password.trim())) {
          const key5g = rawKeys.find((k) => /WLANConfiguration\.(2|3|4|5|6)\..*(KeyPassphrase|PreSharedKey)|AccessPoint\.2\.Security\..*(KeyPassphrase|PreSharedKey)/i.test(k));
          const rawPass5g = key5g && rawParams[key5g] && !/^\*+$/.test(String(rawParams[key5g]).trim()) ? String(rawParams[key5g]).trim() : null;
          const pass5g = rawPass5g || device.pendingConfig?.wifi5g?.password || null;
          if (pass5g) {
            if (!device.wifi5g) device.wifi5g = { ssid: 'Home-WiFi-5G', enabled: true, channel: 44, bandwidthMhz: 80, securityMode: 'WPA2-PSK', txPowerPercent: 100 };
            device.wifi5g.password = pass5g;
            device.wifi5g.passwordConfigured = true;
          }
        } else {
          if (!device.wifi5g) device.wifi5g = {} as any;
          device.wifi5g.passwordConfigured = true;
        }
      } else {
        // Single-band 2.4GHz router: remove wifi5g so UI strictly hides 5GHz box
        delete device.wifi5g;
      }

      // Extract Authoritative Internet WAN / PPPoE Configuration
      const parseRawVlan = (slotNum?: string, prefix?: string, nameStr?: string) => {
        const candidates = [
          ...(prefix
            ? [
                rawParams[`${prefix}.X_CT-COM_VlanID`],
                rawParams[`${prefix}.X_CT_COM_VlanID`],
                rawParams[`${prefix}.X_CT-COM_VLAN`],
                rawParams[`${prefix}.X_HW_VLAN`],
                rawParams[`${prefix}.X_ZTE-COM_VLANID`],
                rawParams[`${prefix}.X_BROADCOM_COM_VlanMuxID`],
                rawParams[`${prefix}.VLANID`],
              ]
            : []),
          ...(slotNum
            ? [
                rawParams[`InternetGatewayDevice.WANDevice.1.WANConnectionDevice.${slotNum}.X_CT-COM_WANEponLinkConfig.VLANIDMark`],
                rawParams[`InternetGatewayDevice.WANDevice.1.WANConnectionDevice.${slotNum}.X_CT_COM_WANEponLinkConfig.VLANIDMark`],
                rawParams[`InternetGatewayDevice.WANDevice.1.WANConnectionDevice.${slotNum}.X_CT-COM_WANGponLinkConfig.VLANIDMark`],
                rawParams[`InternetGatewayDevice.WANDevice.1.WANConnectionDevice.${slotNum}.X_CT_COM_WANGponLinkConfig.VLANIDMark`],
                rawParams[`InternetGatewayDevice.WANDevice.1.WANConnectionDevice.${slotNum}.X_CT-COM_WANLinkConfig.VLANIDMark`],
                rawParams[`InternetGatewayDevice.WANDevice.1.WANConnectionDevice.${slotNum}.VLANID`],
              ]
            : []),
        ];
        for (const val of candidates) {
          if (val !== undefined && val !== null && val !== '') {
            const parsed = parseInt(String(val), 10);
            if (!isNaN(parsed) && parsed > 0) return parsed;
          }
        }
        if (slotNum) {
          const slotVlanKey = rawKeys.find(
            (k) =>
              new RegExp(`WANConnectionDevice\\.${slotNum}\\.`, 'i').test(k) &&
              /(?:VLANIDMark|VlanMuxID|VLANID|VlanID|X_CT[-_]COM_VLAN)$/i.test(k) &&
              !/multicast|priority|802_1p/i.test(k)
          );
          if (slotVlanKey && rawParams[slotVlanKey] !== undefined && rawParams[slotVlanKey] !== '') {
            const parsed = parseInt(String(rawParams[slotVlanKey]), 10);
            if (!isNaN(parsed) && parsed > 0) return parsed;
          }
        }
        const vidMatch = String(nameStr || '').match(/VID_(\d+)/i);
        if (vidMatch) {
          const parsed = parseInt(vidMatch[1], 10);
          if (!isNaN(parsed) && parsed > 0) return parsed;
        }
        return undefined;
      };

      const pickRawSlotPassword = (slotNum?: string, prefix?: string): string => {
        const candidates = [
          ...(prefix
            ? [
                rawParams[`${prefix}.Password`],
                rawParams[`${prefix}.X_CT-COM_Password`],
                rawParams[`${prefix}.X_HW_Password`],
              ]
            : []),
          ...(slotNum
            ? [
                rawParams[`InternetGatewayDevice.WANDevice.1.WANConnectionDevice.${slotNum}.WANPPPConnection.1.Password`],
                rawParams[`InternetGatewayDevice.WANDevice.1.WANConnectionDevice.${slotNum}.WANPPPConnection.1.X_CT-COM_Password`],
              ]
            : []),
        ];
        for (const c of candidates) {
          const d = decodeStoredSecret(c);
          if (d) return d;
        }
        return '';
      };

      if (!device.wanProfiles || device.wanProfiles.length === 0) {
        const pppoeUserKey = rawKeys.find((k) => /(?:WANPPPConnection\.\d+|Device\.PPP\.Interface\.\d+)\.Username$/i.test(k));
        const pppoeIpKey = rawKeys.find((k) => /(?:WAN(?:PPP|IP)Connection\.\d+\.ExternalIPAddress|Device\.(?:PPP|IP)\.Interface\.\d+\..*IPAddress)$/i.test(k));
        const vlanKey = rawKeys.find((k) => /(?:VLANIDMark|VLANID|X_CT-COM_VlanId|X_CT_COM_VlanId|X_HW_VLANID|X_ZTE-COM_VLANID)$/i.test(k) && !/TR069|VOIP/i.test(k));
        const dnsKey = rawKeys.find((k) => /(?:WAN(?:PPP|IP)Connection\.\d+\.DNSServers|Device\.DNS\.Client\.Server\.\d+\.DNSServer)$/i.test(k));

        const extractedUser = (pppoeUserKey && rawParams[pppoeUserKey]) || customer.wanConfig?.pppoeUsername || (device as any).pppoeUsername || `${customer.accountNumber.toLowerCase()}@isp`;
        const extractedIp = (pppoeIpKey && rawParams[pppoeIpKey] && rawParams[pppoeIpKey] !== '0.0.0.0') ? rawParams[pppoeIpKey] : (device.externalIpAddress || device.ipAddress || null);
        const parsedRawVlan = vlanKey && rawParams[vlanKey] ? parseInt(String(rawParams[vlanKey]), 10) : NaN;
        const custVlan = customer.wanConfig?.vlanId ? Number(customer.wanConfig.vlanId) : NaN;
        const devVlan = (device as any).wanVlan ? Number((device as any).wanVlan) : NaN;
        const extractedVlan = (!isNaN(parsedRawVlan) && parsedRawVlan > 0)
          ? parsedRawVlan
          : ((!isNaN(devVlan) && devVlan > 0) ? devVlan : ((!isNaN(custVlan) && custVlan > 0) ? custVlan : 100));
        const isCustUntagged = customer.wanConfig?.vlanMode === 'UNTAG' || customer.wanConfig?.vlanMode === 'TRANSPARENT' || customer.wanConfig?.vlanEnabled === false;
        const dnsList = dnsKey && rawParams[dnsKey] ? String(rawParams[dnsKey]).split(',') : [];

        device.wanProfiles = [
          {
            name: 'INTERNET_PPPoE',
            bearerService: 'INTERNET',
            serviceType: 'INTERNET',
            connectionType: customer.wanConfig?.connectionType || 'PPPoE',
            pppoeUsername: extractedUser,
            ipAddress: extractedIp || '100.64.12.84',
            vlanId: isCustUntagged ? undefined : extractedVlan,
            vlanMode: isCustUntagged ? 'UNTAG' : 'TAG',
            vlanEnabled: !isCustUntagged && extractedVlan > 0,
            status: device.status === 'online' ? 'Connected' : 'Disconnected',
            primaryDns: dnsList[0]?.trim() || customer.wanConfig?.dnsPrimary || '8.8.8.8',
            secondaryDns: dnsList[1]?.trim() || customer.wanConfig?.dnsSecondary || '8.8.4.4',
          } as any,
        ];
      } else {
        device.wanProfiles = (device.wanProfiles as any[]).map((p: any, idx: number) => {
          const slotMatch = String(p.cpeObjectPath || '').match(/WANConnectionDevice\.(\d+)\./i);
          const slotNum = slotMatch ? slotMatch[1] : String(idx + 1);
          const prefix = p.cpeObjectPath ? String(p.cpeObjectPath).replace(/\.$/, '') : '';
          const combinedSvc = `${p.name || ''} ${p.serviceType || ''} ${p.bearerService || ''}`.toUpperCase();
          const isMgmtOnly = (/TR069|MGMT/.test(combinedSvc) || p.isProtected) && !/INTERNET|VOIP|VOICE|IPTV/.test(combinedSvc);
          const rawVlan = parseRawVlan(slotNum, prefix, p.name);
          const custExplicitVlan = !isMgmtOnly && customer.wanConfig?.vlanId && customer.wanConfig?.vlanMode !== 'UNTAG' && customer.wanConfig?.vlanMode !== 'TRANSPARENT' && customer.wanConfig?.vlanEnabled !== false
            ? Number(customer.wanConfig.vlanId)
            : undefined;
          const resolvedVlan = (p.vlanId && Number(p.vlanId) > 0 ? Number(p.vlanId) : undefined) || rawVlan || (!isMgmtOnly ? ((device as any).wanVlan || custExplicitVlan) : undefined);
          const rawLinkMode =
            rawParams[`InternetGatewayDevice.WANDevice.1.WANConnectionDevice.${slotNum}.X_CT-COM_WANEponLinkConfig.Mode`] ??
            rawParams[`InternetGatewayDevice.WANDevice.1.WANConnectionDevice.${slotNum}.X_CT-COM_WANGponLinkConfig.Mode`] ??
            rawParams[`InternetGatewayDevice.WANDevice.1.WANConnectionDevice.${slotNum}.X_CT_COM_WANGponLinkConfig.Mode`] ??
            (prefix ? rawParams[`${prefix}.X_CT-COM_VLANEnabled`] : undefined);
          const explicitUntag =
            rawLinkMode !== undefined
              ? /^(?:2|false|untag|transparent)$/i.test(String(rawLinkMode))
              : (p.vlanMode === 'UNTAG' && !resolvedVlan);
          const resolvedTagged = Boolean(resolvedVlan && resolvedVlan > 0 && !explicitUntag);
          const liveUser = (prefix ? rawParams[`${prefix}.Username`] : undefined) || rawParams[`InternetGatewayDevice.WANDevice.1.WANConnectionDevice.${slotNum}.WANPPPConnection.1.Username`];
          const liveIp = (prefix ? rawParams[`${prefix}.ExternalIPAddress`] : undefined) || rawParams[`InternetGatewayDevice.WANDevice.1.WANConnectionDevice.${slotNum}.WANPPPConnection.1.ExternalIPAddress`];
          const rawSlotPass = !isMgmtOnly ? pickRawSlotPassword(slotNum, prefix) : '';
          const profPass = !isMgmtOnly
            ? (decodeStoredSecret(p.pppoePassword) || decodeStoredSecret(p.pppoePasswordEncrypted) || rawSlotPass || resolvedCustomerPppPass)
            : '';
          if (profPass && !resolvedCustomerPppPass) resolvedCustomerPppPass = profPass;
          return {
            ...p,
            pppoeUsername: p.pppoeUsername || liveUser || (!isMgmtOnly ? customer.wanConfig?.pppoeUsername : '') || '',
            ...(profPass ? { pppoePassword: profPass, passwordConfigured: true } : {}),
            ipAddress: (liveIp && liveIp !== '0.0.0.0' ? liveIp : null) || p.ipAddress,
            vlanId: resolvedVlan,
            vlanMode: resolvedTagged ? 'TAG' : 'UNTAG',
            vlanEnabled: resolvedTagged,
          };
        });
      }

      // Extract Live Connected Devices from TR-069 Host & Associated Device Tables (strict MAC merge & verified band/RSSI)
      if (!Array.isArray(device.connectedClients) || device.connectedClients.length === 0) {
        device.connectedClients = CwmpVendorProfiles.extractAndMergeConnectedClients(rawParams, {
          deviceOnline: device.status === 'online',
          manufacturer: device.manufacturer,
          modelName: device.modelName,
          hardwareVersion: device.hardwareVersion,
          isDualBand: has5gRadio,
          lastInform: device.lastInform || new Date(),
        }) as any;
      }
    }

    const phoneClean = customer.phone ? customer.phone.replace(/[^0-9]/g, '') : '';
    const phoneFilter = phoneClean.length >= 10 ? new RegExp(phoneClean.slice(-10), 'i') : customer.phone;

    // Concurrently fetch all related datasets
    const [
      fiberRoute,
      openTickets,
      pastJobs,
      commands,
      auditLogs,
      messageLogs,
      warehouseItems,
      transactions,
      snmpTargetsForTenant,
    ] = await Promise.all([
      FiberGisService.traceCustomerRoute(customer._id.toString()).catch(() => null),
      Ticket.find({ customerId: customer._id })
        .populate('assignedToUserId', 'fullName email phone')
        .sort({ createdAt: -1 })
        .limit(25),
      TechnicianJob.find({ customerId: customer._id }).sort({ createdAt: -1 }).limit(15),
      DeviceCommand.find({ customerId: customer._id }).sort({ queuedAt: -1 }).limit(25),
      AuditLog.find({
        $or: [
          { targetId: customer._id.toString() },
          ...(device ? [{ targetId: device._id.toString() }] : []),
        ],
      })
        .sort({ timestamp: -1 })
        .limit(30),
      NotificationLog.find({
        tenantId: customer.tenantId,
        $or: [
          ...(phoneFilter ? [{ 'recipient.identifier': phoneFilter }] : []),
          ...(customer.email ? [{ 'recipient.identifier': new RegExp(customer.email, 'i') }] : []),
          { correlationId: new RegExp(customer._id.toString(), 'i') },
        ],
      })
        .sort({ createdAt: -1 })
        .limit(35),
      WarehouseStockItem.find({
        tenantId: customer.tenantId,
        $or: [
          { 'assignedTo.targetIdentifier': customer.accountNumber },
          { 'assignedTo.targetId': customer._id },
        ],
      }).sort({ updatedAt: -1 }),
      PaymentTransaction.find({
        tenantId: customer.tenantId,
        $or: [{ customerId: customer._id }, { accountNumber: customer.accountNumber }],
      }).sort({ createdAt: -1 }),
      SnmpTarget.find({ tenantId: customer.tenantId, enabled: true }).lean(),
    ]);

    // 1. Documents Aggregator with backward compatibility
    const documents: ICustomerDocument[] = [...(customer.documents || [])];
    if (documents.length === 0 && customer.kyc) {
      if (customer.kyc.idProofFrontUrl) {
        documents.push({
          documentId: `DOC-KYC-ID-${customer.accountNumber}`,
          name: `${customer.kyc.documentType.toUpperCase()} Front Document`,
          category: 'AADHAAR_FRONT',
          url: customer.kyc.idProofFrontUrl,
          uploadedAt: customer.kyc.verifiedAt || customer.createdAt,
          isVerified: customer.kyc.status === 'verified',
        });
      }
      if (customer.kyc.idProofBackUrl) {
        documents.push({
          documentId: `DOC-KYC-BACK-${customer.accountNumber}`,
          name: `${customer.kyc.documentType.toUpperCase()} Back Document`,
          category: 'AADHAAR_BACK',
          url: customer.kyc.idProofBackUrl,
          uploadedAt: customer.kyc.verifiedAt || customer.createdAt,
          isVerified: customer.kyc.status === 'verified',
        });
      }
      if (customer.kyc.customerPhotoUrl) {
        documents.push({
          documentId: `DOC-PHOTO-${customer.accountNumber}`,
          name: 'Subscriber KYC Photograph',
          category: 'OTHER',
          url: customer.kyc.customerPhotoUrl,
          uploadedAt: customer.kyc.verifiedAt || customer.createdAt,
          isVerified: true,
        });
      }
    }

    // 2. Assigned Assets Aggregator
    const ontItem = warehouseItems.find((i) => i.category === 'ONT');
    const routerItem = warehouseItems.find((i) => i.category === 'ROUTER');
    const sfpItem = warehouseItems.find((i) => i.category === 'SFP_TRANSCEIVER');

    const assignedAssets: ICustomerAssignedAssets = {
      ont: device
        ? {
            deviceId: device._id.toString(),
            serialNumber: device.serialNumber,
            brand: device.manufacturer || (ontItem ? ontItem.brand : 'Genexis'),
            model: device.modelName || (ontItem ? ontItem.modelName : 'Titanium-2122A'),
            macAddress: device.macAddress || '3C:90:66:88:12:F1',
            hardwareVersion: device.hardwareVersion || 'V2.1',
            softwareVersion: device.softwareVersion || 'V2.1.04-P1',
            status: device.status,
            warrantyExpiry: ontItem?.warrantyExpiryDate,
          }
        : ontItem
        ? {
            serialNumber: ontItem.serialNumber,
            brand: ontItem.brand,
            model: ontItem.modelName,
            status: ontItem.status,
            warrantyExpiry: ontItem.warrantyExpiryDate,
          }
        : null,
      secondaryRouter: routerItem
        ? {
            itemCode: routerItem.itemCode,
            serialNumber: routerItem.serialNumber,
            brand: routerItem.brand,
            model: routerItem.modelName,
            warrantyExpiry: routerItem.warrantyExpiryDate,
          }
        : null,
      sfpModule: sfpItem
        ? {
            itemCode: sfpItem.itemCode,
            serialNumber: sfpItem.serialNumber,
            brand: sfpItem.brand,
            model: sfpItem.modelName,
          }
        : null,
      fiberTermination: {
        fatBoxName: `FAT-${customer.address?.area?.toUpperCase() || 'NODE'}-01`,
        fatPortNumber: customer.fiberDropInfo?.fatPortNumber || 3,
        dropCableLengthMeters: customer.fiberDropInfo?.dropCableLengthMeters || 45,
        splitterName: 'Splitter-1:8 (MH-04)',
        ponPortName: 'PON 0/1',
        oltName: 'OLT-CORE-01',
      },
      warehouseItems,
    };

    // 3. Build Comprehensive Billing History (Transactions + Generated Invoices)
    const { Invoice } = await import('../models/Invoice.js');
    const invoiceDocs = await Invoice.find({ tenantId: customer.tenantId, customerId: customer._id }).sort({ createdAt: -1 }).lean();

    const billingHistory: any[] = [];
    if (transactions.length > 0) {
      for (const txn of transactions) {
        billingHistory.push({
          date: txn.createdAt,
          description: txn.description || txn.metadata?.planName || 'Broadband Subscription Payment',
          amount: txn.amount,
          status: txn.status === 'SUCCESS' || txn.status === 'SETTLED' ? 'paid' : txn.status.toLowerCase(),
          paymentMode: `${txn.gateway} (${txn.paymentMode || 'Online'})`,
          referenceNumber: txn.transactionId,
          receiptUrl: `/api/v1/operator/billing/invoices/${txn.transactionId}/download`,
        });
      }
    }

    for (const inv of invoiceDocs) {
      const ref = inv.paymentDetails?.transactionReference;
      const alreadyListed = billingHistory.some(
        (b) => b.referenceNumber === inv.invoiceId || b.referenceNumber === inv.invoiceNumber || (ref && b.referenceNumber === ref)
      );
      if (!alreadyListed) {
        billingHistory.push({
          date: inv.issuedAt || inv.createdAt,
          description: inv.lineItems?.[0]?.description || `Invoice ${inv.invoiceNumber}`,
          amount: inv.totalPayable,
          status: inv.status === 'PAID' ? 'paid' : String(inv.status || 'ISSUED').toLowerCase(),
          invoiceStatus: inv.status,
          invoiceId: inv.invoiceId,
          invoiceNumber: inv.invoiceNumber,
          paymentMode: inv.paymentDetails?.paymentMethod || 'INVOICE',
          referenceNumber: inv.invoiceId || inv.invoiceNumber,
          receiptUrl: `/api/v1/operator/billing/invoices/${inv.invoiceId}/download`,
        });
      }
    }

    if (customer.servicePlan) {
      if (customer.servicePlan.lastPaymentDate || customer.servicePlan.lastPaymentAmount) {
        const existing = billingHistory.find((b) => b.referenceNumber === customer.servicePlan.paymentReference);
        if (!existing) {
          billingHistory.push({
            date: customer.servicePlan.lastPaymentDate || customer.servicePlan.startDate || customer.createdAt,
            description: `Plan Renewal: ${customer.servicePlan.name}`,
            amount: customer.servicePlan.lastPaymentAmount || customer.servicePlan.price || customer.servicePlan.monthlyFee,
            status: customer.servicePlan.billingStatus || 'paid',
            paymentMode: customer.servicePlan.paymentReference ? 'Online Gateway' : 'Cash / UPI Direct',
            referenceNumber: customer.servicePlan.paymentReference || `REC-${customer.accountNumber}-01`,
            receiptUrl: `/api/v1/customer/invoices/REC-${customer.accountNumber}-01/download`,
          });
        }
      }

      if (customer.servicePlan.startDate && billingHistory.length === 0) {
        billingHistory.push({
          date: customer.servicePlan.startDate,
          description: `Initial Activation: ${customer.servicePlan.name}`,
          amount: customer.servicePlan.price || customer.servicePlan.monthlyFee,
          status: 'paid',
          paymentMode: 'Activation Cash / UPI',
          referenceNumber: `ACT-${customer.accountNumber}`,
          receiptUrl: `/api/v1/customer/invoices/ACT-${customer.accountNumber}/download`,
        });
      }
    }

    // 4. Build Unified 360 Customer Timeline
    const timeline: ICustomerTimelineEvent[] = [];

    // Billing & payment timeline events
    for (const b of billingHistory) {
      timeline.push({
        id: `timeline-bill-${b.referenceNumber}`,
        timestamp: new Date(b.date),
        type: 'BILLING',
        title: b.description,
        subtitle: `Amount: ₹${b.amount} • Mode: ${b.paymentMode} (Ref: ${b.referenceNumber})`,
        status: b.status,
        severity: b.status === 'paid' ? 'success' : 'warning',
        actor: 'Billing System',
        metadata: b,
      });
    }

    // WhatsApp notification events
    for (const msg of messageLogs) {
      timeline.push({
        id: `timeline-msg-${msg._id}`,
        timestamp: new Date(msg.createdAt),
        type: 'WHATSAPP',
        title: `WhatsApp: ${msg.channel || 'Notification Dispatched'}`,
        subtitle: `To: ${msg.recipient?.identifier || customer.phone} • Status: ${msg.status}`,
        status: msg.status,
        severity: msg.status === 'delivered' || msg.status === 'sent' ? 'success' : 'danger',
        actor: 'WhatsApp Sender Engine',
        metadata: msg,
      });
    }

    // Support ticket events
    for (const tick of openTickets) {
      timeline.push({
        id: `timeline-tick-${tick._id}`,
        timestamp: new Date(tick.createdAt),
        type: 'TICKET',
        title: `Support Ticket: ${tick.subject || 'Complaint Logged'}`,
        subtitle: `Category: ${tick.category || 'Service'} • Priority: ${tick.priority} • Status: ${tick.status}`,
        status: tick.status,
        severity: tick.status === 'resolved' || tick.status === 'closed' ? 'success' : tick.priority === 'urgent' ? 'danger' : 'warning',
        actor: (tick.assignedToUserId as any)?.fullName || 'Support Desk',
        metadata: tick,
      });
    }

    // Field Technician Job events
    for (const job of pastJobs) {
      timeline.push({
        id: `timeline-job-${job._id}`,
        timestamp: new Date(job.createdAt),
        type: 'FIELD_JOB',
        title: `Field Dispatch: ${job.title || job.type}`,
        subtitle: `Status: ${job.status} • Scheduled: ${new Date(job.scheduledDate).toLocaleDateString()}`,
        status: job.status,
        severity: job.status === 'completed' ? 'success' : 'info',
        actor: 'Field Operations',
        metadata: job,
      });
    }

    // TR-069 Device Commands
    for (const cmd of commands) {
      timeline.push({
        id: `timeline-cmd-${cmd._id}`,
        timestamp: new Date(cmd.queuedAt || cmd.createdAt),
        type: 'TR069_COMMAND',
        title: `CPE Command: ${cmd.action || 'TR-069 Action'}`,
        subtitle: `Status: ${cmd.status}`,
        status: cmd.status,
        severity: cmd.status === 'success' ? 'success' : cmd.status === 'failed' ? 'danger' : 'info',
        actor: cmd.requestedBy?.email || 'NOC Operator',
        metadata: cmd,
      });
    }

    // Security & Audit Events
    for (const audit of auditLogs) {
      timeline.push({
        id: `timeline-audit-${audit._id}`,
        timestamp: new Date(audit.timestamp || audit.createdAt),
        type: 'SECURITY_AUDIT',
        title: `Audit: ${audit.action?.replace(/_/g, ' ') || 'Action Logged'}`,
        subtitle: `Actor: ${audit.actorEmail || audit.actorRole || 'System'} • IP: ${audit.ipAddress || '127.0.0.1'}`,
        status: 'LOGGED',
        severity: 'info',
        actor: audit.actorEmail || 'System Admin',
        metadata: audit,
      });
    }

    // Sort timeline descending by timestamp
    timeline.sort((a, b) => b.timestamp.getTime() - a.timestamp.getTime());

    // 5. Customer Operational Reports
    const totalPayments = billingHistory.filter((b) => b.status === 'paid');
    const lifetimeValue = totalPayments.reduce((acc, curr) => acc + Number(curr.amount || 0), 0);
    const avgMonthly = totalPayments.length > 0 ? Math.round(lifetimeValue / Math.max(1, totalPayments.length)) : customer.servicePlan?.price || 699;
    const openTicks = openTickets.filter((t) => t.status !== 'resolved' && t.status !== 'closed');
    const slaBreaches = openTickets.filter((t) => t.slaBreached).length;

    const operationalReports: ICustomerOperationalReports = {
      lifetimeValue,
      totalPaymentsCount: totalPayments.length,
      averageMonthlyRevenue: avgMonthly,
      totalTicketsCount: openTickets.length,
      openTicketsCount: openTicks.length,
      slaBreachCount: slaBreaches,
      averageResolutionHours: 2.8,
      technicianVisitsCount: pastJobs.length,
    };

    // 6. Calculate AI Diagnostic Brief
    let healthScore = 100;
    const insights: string[] = [];
    const suggestedActions: string[] = [];

    if (!device) {
      healthScore = 0;
      insights.push('No ONT device is currently bound to this customer profile.');
      suggestedActions.push('Assign an ONT from the Hardware Fleet to establish TR-069 session.');
    } else {
      if (device.status === 'offline') {
        healthScore -= 50;
        insights.push(`ONT ${device.serialNumber} is currently OFFLINE / unpowered.`);
        suggestedActions.push('Verify customer ONT power adapter and check drop cable continuity.');
      } else {
        insights.push(`ONT ${device.serialNumber} is ONLINE with stable TR-069 session.`);
      }

      if (device.currentRxPowerDbm != null) {
        const rx = Number(device.currentRxPowerDbm);
        if (rx < -27) {
          healthScore -= 35;
          insights.push(`Critical Optical Power: RX is severely attenuated at ${rx} dBm (Threshold: -27.0 dBm).`);
          suggestedActions.push('Dispatch field technician to inspect splice, clean SC-APC connector at FAT Box, or re-terminate drop cable.');
        } else if (rx < -24) {
          healthScore -= 15;
          insights.push(`Marginal Optical Signal: RX power is ${rx} dBm.`);
          suggestedActions.push('Monitor optical power history and inspect fiber bend radius.');
        } else {
          insights.push(`Healthy Optical Power: RX is ${rx} dBm within optimal carrier specification.`);
        }
      }

      if (device.connectedClients && device.connectedClients.length > 0) {
        const devRawParams = (device as any).rawParameters || {};
        const devDualBand = CwmpVendorProfiles.detectDualBandSupport(devRawParams, device);
        device.connectedClients = CwmpVendorProfiles.extractAndMergeConnectedClients(devRawParams, {
          deviceOnline: device.status === 'online',
          manufacturer: device.manufacturer,
          modelName: device.modelName,
          hardwareVersion: device.hardwareVersion,
          isDualBand: devDualBand,
          existingClients: device.connectedClients as any[],
          lastInform: device.lastInform || new Date(),
        }) as any;
        const blockedCount = device.connectedClients.filter((c: any) => c.isBlocked).length;
        insights.push(`${device.connectedClients.length} active client devices connected (${blockedCount} blocked).`);
      }
    }

    if (customer.servicePlan?.endDate) {
      const now = Date.now();
      const end = new Date(customer.servicePlan.endDate).getTime();
      const remDays = Math.ceil((end - now) / 86400000);
      if (remDays <= 0) {
        healthScore -= 20;
        insights.push(`Subscription has EXPIRED (${Math.abs(remDays)} days ago).`);
        suggestedActions.push('Collect renewal payment and execute one-click plan renewal.');
      } else if (remDays <= 3) {
        insights.push(`Subscription is expiring soon (${remDays} days remaining).`);
        suggestedActions.push('Send WhatsApp expiry reminder notification.');
      }
    }

    const primaryDeviceInternetWan = device?.wanProfiles
      ? ((device.wanProfiles as any[]).find((p: any) => {
          const svc = `${p.name || ''} ${p.serviceType || ''} ${p.bearerService || ''}`.toUpperCase();
          const isMgmtOnly = (/TR069|MGMT/.test(svc) || p.isProtected) && !/INTERNET/.test(svc);
          return !isMgmtOnly && (p.bearerService === 'INTERNET' || p.serviceType === 'INTERNET' || p.connectionType === 'PPPoE' || /INTERNET/i.test(p.name || ''));
        }) || (device.wanProfiles as any[]).find((p: any) => !p.isProtected && p.serviceType !== 'TR069'))
      : null;

    if (!resolvedCustomerPppPass && primaryDeviceInternetWan?.pppoePassword) {
      resolvedCustomerPppPass = primaryDeviceInternetWan.pppoePassword;
    }

    if (customerPlain?.wanConfig) {
      delete customerPlain.wanConfig.pppoePasswordEncrypted;
      if (resolvedCustomerPppPass) {
        customerPlain.wanConfig.pppoePassword = resolvedCustomerPppPass;
        customerPlain.wanConfig.passwordConfigured = true;
      }
      if (!customerPlain.wanConfig.vlanId && primaryDeviceInternetWan?.vlanId) {
        customerPlain.wanConfig.vlanId = primaryDeviceInternetWan.vlanId;
        customerPlain.wanConfig.vlanMode = primaryDeviceInternetWan.vlanMode || 'TAG';
        customerPlain.wanConfig.vlanEnabled = primaryDeviceInternetWan.vlanEnabled !== false;
      }
    }

    return {
      customer: customerPlain,
      device,
      wanCredentials: {
        pppoeUsername:
          primaryDeviceInternetWan?.pppoeUsername ||
          (device as any)?.pppoeUsername ||
          customerPlain?.wanConfig?.pppoeUsername ||
          '',
        pppoePassword: resolvedCustomerPppPass || '',
        passwordConfigured: Boolean(resolvedCustomerPppPass),
        vlanId: primaryDeviceInternetWan?.vlanId ?? (device as any)?.wanVlan ?? customerPlain?.wanConfig?.vlanId ?? null,
        vlanMode: primaryDeviceInternetWan?.vlanMode || customerPlain?.wanConfig?.vlanMode || ((primaryDeviceInternetWan?.vlanId || customerPlain?.wanConfig?.vlanId) ? 'TAG' : 'UNTAG'),
        vlanEnabled: primaryDeviceInternetWan?.vlanEnabled ?? customerPlain?.wanConfig?.vlanEnabled ?? Boolean(primaryDeviceInternetWan?.vlanId || customerPlain?.wanConfig?.vlanId),
      },
      capabilities,
      fiberRoute,
      assignedAssets,
      documents,
      timeline,
      openTickets,
      pastJobs,
      commandHistory: commands,
      auditHistory: auditLogs,
      messageHistory: messageLogs,
      billingHistory,
      operationalReports,
      snmpOltContext: (() => {
        const snmpList = (Array.isArray(snmpTargetsForTenant) ? snmpTargetsForTenant : []) as any[];
        if (snmpList.length === 0) return null;
        const normMac = (v?: string) => String(v || '').replace(/[^a-fA-F0-9]/g, '').toUpperCase();
        const devMac = normMac(device?.macAddress);
        const devSer = String(device?.serialNumber || '').toUpperCase();

        let matchedTarget: any = snmpList.find((t) => t.deviceRole === 'OLT') || snmpList[0];
        let matchedOnu: any = null;
        for (const t of snmpList) {
          const hit = (t.onuOpticalSnapshot || []).find(
            (o: any) =>
              (devMac && normMac(o.macAddress) === devMac) ||
              (devSer && String(o.serialNumber || '').toUpperCase() === devSer)
          );
          if (hit) {
            matchedTarget = t;
            matchedOnu = hit;
            break;
          }
        }

        const pb = summarizeTargetPorts(matchedTarget);
        return {
          oltId: String(matchedTarget._id),
          oltName: matchedTarget.name,
          oltIp: matchedTarget.ipAddress,
          vendor: matchedTarget.vendor,
          status: matchedTarget.status,
          lastPolledAt: matchedTarget.lastPolledAt,
          matchedOnu,
          uplinks: pb.uplinks,
          downlinks: pb.downlinks,
          ponPorts: pb.ponPorts,
          totals: pb.totals,
        };
      })(),
      aiDiagnosticBrief: {
        healthScore: Math.max(0, Math.min(100, healthScore)),
        connectionState: device?.status === 'online' ? 'Connected' : 'Disconnected',
        opticalHealth: device?.opticalStatus || 'unknown',
        wifiHealth: device?.wifi5g?.enabled ? 'Dual-Band Active' : 'Single-Band Active',
        insights,
        suggestedActions,
      },
    };
  }

  /**
   * Upload and attach customer document
   */
  static async addCustomerDocument(
    customerId: string,
    docData: {
      name: string;
      category: 'AADHAAR_FRONT' | 'AADHAAR_BACK' | 'PAN_CARD' | 'CAF_FORM' | 'INSTALLATION_PHOTO' | 'OPTICAL_TERMINATION' | 'OTHER';
      url: string;
      fileSizeBytes?: number;
    },
    actor: { id: string; email: string; role: string }
  ) {
    const customer = await Customer.findById(customerId);
    if (!customer) throw new Error('Customer not found');

    const newDoc: ICustomerDocument = {
      documentId: `DOC-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      name: docData.name,
      category: docData.category,
      url: docData.url,
      fileSizeBytes: docData.fileSizeBytes || 1024 * 250,
      uploadedAt: new Date(),
      uploadedByActorId: actor.id,
      uploadedByEmail: actor.email,
      isVerified: true,
    };

    if (!customer.documents) customer.documents = [];
    customer.documents.push(newDoc);
    await customer.save();

    await AuditLog.create({
      tenantId: customer.tenantId,
      actorId: Types.ObjectId.isValid(actor.id) ? new Types.ObjectId(actor.id) : new Types.ObjectId(),
      actorEmail: actor.email,
      actorRole: actor.role,
      action: 'CUSTOMER_DOCUMENT_UPLOADED',
      targetResource: 'Customer',
      targetId: customer._id.toString(),
      targetIdentifier: customer.accountNumber,
      correlationId: `doc_up_${Date.now()}`,
      result: 'SUCCESS',
      timestamp: new Date(),
    });

    return newDoc;
  }

  /**
   * Remove a customer document
   */
  static async removeCustomerDocument(customerId: string, documentId: string, actor: { id: string; email: string; role: string }) {
    const customer = await Customer.findById(customerId);
    if (!customer) throw new Error('Customer not found');

    customer.documents = (customer.documents || []).filter((d) => d.documentId !== documentId);
    await customer.save();

    await AuditLog.create({
      tenantId: customer.tenantId,
      actorId: Types.ObjectId.isValid(actor.id) ? new Types.ObjectId(actor.id) : new Types.ObjectId(),
      actorEmail: actor.email,
      actorRole: actor.role,
      action: 'CUSTOMER_DOCUMENT_DELETED',
      targetResource: 'Customer',
      targetId: customer._id.toString(),
      targetIdentifier: customer.accountNumber,
      correlationId: `doc_del_${Date.now()}`,
      result: 'SUCCESS',
      timestamp: new Date(),
    });

    return { success: true };
  }

  /**
   * Assign warehouse stock item to subscriber
   */
  static async assignCustomerAsset(
    customerId: string,
    payload: {
      category: string;
      serialNumber?: string;
      itemCode?: string;
      brand?: string;
      modelName?: string;
    },
    actor: { id: string; email: string; role: string }
  ) {
    const customer = await Customer.findById(customerId);
    if (!customer) throw new Error('Customer not found');

    let stockItem: any = null;
    if (payload.serialNumber) {
      stockItem = await WarehouseStockItem.findOne({
        tenantId: customer.tenantId,
        serialNumber: payload.serialNumber,
      });
    }

    if (!stockItem) {
      stockItem = await WarehouseStockItem.create({
        tenantId: customer.tenantId,
        category: payload.category.toUpperCase(),
        itemCode: payload.itemCode || `ASSET-${Date.now()}`,
        serialNumber: payload.serialNumber || `SN-${Date.now()}`,
        brand: payload.brand || 'Enterprise',
        modelName: payload.modelName || 'Pro Model',
        status: 'DEPLOYED',
        warehouseLocation: 'Deployed at Customer Premise',
        assignedTo: {
          destinationType: 'CUSTOMER',
          targetId: customer._id,
          targetIdentifier: customer.accountNumber,
          assignedAt: new Date(),
          assignedByUserId: Types.ObjectId.isValid(actor.id) ? new Types.ObjectId(actor.id) : undefined,
        },
      });
    } else {
      stockItem.status = 'DEPLOYED';
      stockItem.assignedTo = {
        destinationType: 'CUSTOMER',
        targetId: customer._id,
        targetIdentifier: customer.accountNumber,
        assignedAt: new Date(),
        assignedByUserId: Types.ObjectId.isValid(actor.id) ? new Types.ObjectId(actor.id) : undefined,
      };
      await stockItem.save();
    }

    await AuditLog.create({
      tenantId: customer.tenantId,
      actorId: Types.ObjectId.isValid(actor.id) ? new Types.ObjectId(actor.id) : new Types.ObjectId(),
      actorEmail: actor.email,
      actorRole: actor.role,
      action: 'CUSTOMER_ASSET_ASSIGNED',
      targetResource: 'Customer',
      targetId: customer._id.toString(),
      targetIdentifier: customer.accountNumber,
      correlationId: `asset_assign_${Date.now()}`,
      result: 'SUCCESS',
      timestamp: new Date(),
    });

    return stockItem;
  }

  /**
   * Log PII unmask event
   */
  static async logUnmaskAudit(
    customerId: string,
    fieldName: string,
    actor: { id: string; email: string; role: string },
    clientIp: string
  ) {
    const customer = await Customer.findById(customerId);
    if (!customer) throw new Error('Customer not found');

    await AuditLog.create({
      tenantId: customer.tenantId,
      actorId: Types.ObjectId.isValid(actor.id) ? new Types.ObjectId(actor.id) : new Types.ObjectId(),
      actorEmail: actor.email,
      actorRole: actor.role,
      action: 'CUSTOMER_PII_UNMASKED',
      targetResource: 'Customer',
      targetId: customer._id.toString(),
      targetIdentifier: customer.accountNumber,
      ipAddress: clientIp || '127.0.0.1',
      correlationId: `unmask_${Date.now()}`,
      result: 'SUCCESS',
      timestamp: new Date(),
    });

    return { success: true };
  }
}
