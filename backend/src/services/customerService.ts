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
import { isValidVlanId, readRouterVlan } from './wanVlan.js';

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
  averageResolutionHours: number | null;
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
  billingSummary?: any;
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
          if (!device.wifi24) device.wifi24 = {} as any;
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
            if (!device.wifi5g) device.wifi5g = {} as any;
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
      // The router's own answer first; the customer record is only used, and labelled, when the router says nothing.
      const record: any = customerPlain.wanConfig || {};
      const recordVlan =
        record.vlanMode === 'UNTAG' || record.vlanMode === 'TRANSPARENT' || record.vlanEnabled === false
          ? { vlanId: undefined, vlanMode: 'UNTAG', vlanEnabled: false, vlanSource: 'record' }
          : isValidVlanId(record.vlanId)
            ? { vlanId: Number(record.vlanId), vlanMode: 'TAG', vlanEnabled: true, vlanSource: 'record' }
            : { vlanId: undefined, vlanMode: undefined, vlanEnabled: undefined, vlanSource: null };
      const routerVlan = (prefix: string) => {
        const v = prefix ? readRouterVlan(prefix, rawParams) : undefined;
        return v?.reported
          ? { vlanId: v.vlanId, vlanMode: v.mode, vlanEnabled: v.mode === 'TAG', vlanSource: 'router' }
          : undefined;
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
        const dnsKey = rawKeys.find((k) => /(?:WAN(?:PPP|IP)Connection\.\d+\.DNSServers|Device\.DNS\.Client\.Server\.\d+\.DNSServer)$/i.test(k));

        const liveUser = pppoeUserKey ? String(rawParams[pppoeUserKey] || '') : '';
        const liveIp = pppoeIpKey && rawParams[pppoeIpKey] !== '0.0.0.0' ? rawParams[pppoeIpKey] : undefined;
        const dnsList = dnsKey && rawParams[dnsKey] ? String(rawParams[dnsKey]).split(',') : [];
        const known = pppoeUserKey || pppoeIpKey || record.pppoeUsername || recordVlan.vlanSource;

        device.wanProfiles = known
          ? [
              {
                name: 'INTERNET',
                bearerService: 'INTERNET',
                serviceType: 'INTERNET',
                connectionType: record.connectionType || 'PPPoE',
                pppoeUsername: liveUser || record.pppoeUsername || (device as any).pppoeUsername || '',
                ipAddress: liveIp || undefined,
                ...(routerVlan(pppoeUserKey ? pppoeUserKey.replace(/\.Username$/i, '') : '') || recordVlan),
                status: 'Unknown',
                primaryDns: dnsList[0]?.trim() || undefined,
                secondaryDns: dnsList[1]?.trim() || undefined,
              } as any,
            ]
          : [];
      } else {
        device.wanProfiles = (device.wanProfiles as any[]).map((p: any, idx: number) => {
          const slotMatch = String(p.cpeObjectPath || '').match(/WANConnectionDevice\.(\d+)\./i);
          const slotNum = slotMatch ? slotMatch[1] : String(idx + 1);
          const prefix = p.cpeObjectPath ? String(p.cpeObjectPath).replace(/\.$/, '') : '';
          const combinedSvc = `${p.name || ''} ${p.serviceType || ''} ${p.bearerService || ''}`.toUpperCase();
          const isMgmtOnly = (/TR069|MGMT/.test(combinedSvc) || p.isProtected) && !/INTERNET|VOIP|VOICE|IPTV/.test(combinedSvc);
          const stored = isValidVlanId(p.vlanId)
            ? { vlanId: Number(p.vlanId), vlanMode: 'TAG', vlanEnabled: true, vlanSource: 'saved' }
            : p.vlanMode === 'UNTAG'
              ? { vlanId: undefined, vlanMode: 'UNTAG', vlanEnabled: false, vlanSource: 'saved' }
              : undefined;
          const vlan = routerVlan(prefix) || stored || (isMgmtOnly ? {} : recordVlan);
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
            ...vlan,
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
      TechnicianJob.find({ customerId: customer._id }).select('-evidence.photoUrls').sort({ createdAt: -1 }).limit(15),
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
            brand: device.manufacturer || ontItem?.brand || '',
            model: device.modelName || ontItem?.modelName || '',
            macAddress: device.macAddress || '',
            hardwareVersion: device.hardwareVersion || '',
            softwareVersion: device.softwareVersion || '',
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
        fatBoxName: (fiberRoute?.pathNodes || []).find((n: any) => n.nodeType === 'FAT_NAP_BOX' && n.isConfigured)?.name,
        fatPortNumber: customer.fiberDropInfo?.fatPortNumber,
        dropCableLengthMeters: customer.fiberDropInfo?.fatBoxId ? customer.fiberDropInfo?.dropCableLengthMeters : undefined,
        splitterName: (fiberRoute?.pathNodes || []).find((n: any) => /SPLITTER/.test(n.nodeType) && n.isConfigured)?.name,
        ponPortName: fiberRoute?.ponPortIdentifier,
        oltName: fiberRoute?.oltName,
      },
      warehouseItems,
    };

    // 3. Build Comprehensive Billing History (Transactions + Generated Invoices)
    const { Invoice } = await import('../models/Invoice.js');
    const invoiceDocs = await Invoice.find({ tenantId: customer.tenantId, customerId: customer._id }).sort({ createdAt: -1 }).lean();

    const DAY_MS = 24 * 3600_000;
    const billingHistory: any[] = invoiceDocs.map((inv) => {
      const paid = inv.status === 'PAID';
      const open = inv.status === 'ISSUED' || inv.status === 'PENDING';
      const until = paid ? inv.paidAt : open ? new Date() : null;
      return {
        date: inv.issuedAt || inv.createdAt,
        description: inv.lineItems?.[0]?.description || `Invoice ${inv.invoiceNumber}`,
        amount: inv.totalPayable,
        status: paid ? 'paid' : open && new Date(inv.dueDate) < new Date() ? 'overdue' : open ? 'due' : 'cancelled',
        invoiceStatus: inv.status,
        invoiceId: inv.invoiceId,
        invoiceNumber: inv.invoiceNumber,
        periodStart: inv.billingPeriod?.start,
        periodEnd: inv.billingPeriod?.end,
        dueDate: inv.dueDate,
        paidAt: inv.paidAt,
        daysLate: until ? Math.max(0, Math.floor((new Date(until).getTime() - new Date(inv.dueDate).getTime()) / DAY_MS)) : 0,
        sentAt: inv.sentAt,
        receiptSentAt: inv.receiptSentAt,
        sendProblem: inv.sendProblem,
        remindersSent: inv.remindersSent || 0,
        cancelReason: inv.cancelReason,
        paymentMode: inv.paymentDetails?.paymentMethod || '',
        paymentReference: inv.paymentDetails?.transactionReference || '',
        referenceNumber: inv.invoiceNumber,
        receiptUrl: `/api/v1/operator/billing/invoices/${inv.invoiceId}/download`,
      };
    });
    // Payments that have no bill: from older versions, or still on the way
    const billed = new Set(invoiceDocs.flatMap((inv) => [inv.paymentDetails?.transactionReference, inv.invoiceId]).filter(Boolean));
    for (const txn of transactions) {
      if (billed.has(txn.transactionId)) continue;
      const paid = txn.status === 'SUCCESS' || txn.status === 'SETTLED';
      // An opened payment page that nobody finished is not a payment
      if (!paid && !(txn.status === 'PENDING' && txn.gatewayTransactionId) && txn.status !== 'REFUNDED') continue;
      billed.add(txn.transactionId);
      billingHistory.push({
        date: txn.createdAt,
        description: txn.description || txn.metadata?.planName || 'Payment',
        amount: txn.amount,
        status: paid ? 'paid' : txn.status === 'REFUNDED' ? 'refunded' : 'checking',
        paidAt: paid ? txn.updatedAt || txn.createdAt : undefined,
        paymentMode: txn.gateway,
        paymentReference: txn.gatewayTransactionId || txn.transactionId,
        referenceNumber: txn.transactionId,
        ...(paid ? { receiptUrl: `/api/v1/operator/billing/invoices/${txn.transactionId}/download` } : {}),
      });
    }
    const last = customer.servicePlan;
    if (last?.lastPaymentDate && Number(last.lastPaymentAmount) > 0 && !(last.paymentReference && billed.has(last.paymentReference)) && !billingHistory.some((b) => b.paidAt)) {
      const reference = last.paymentReference || `REC-${customer.accountNumber}-01`;
      billingHistory.push({
        date: last.lastPaymentDate, paidAt: last.lastPaymentDate, description: `Internet plan: ${last.name}`, amount: last.lastPaymentAmount, status: 'paid',
        paymentMode: '', paymentReference: last.paymentReference || '', referenceNumber: reference,
        receiptUrl: `/api/v1/operator/billing/invoices/${reference}/download`,
      });
    }
    billingHistory.sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());

    const paidOnes = billingHistory.filter((b) => b.status === 'paid').sort((a, b) => new Date(a.paidAt).getTime() - new Date(b.paidAt).getTime());
    const openOnes = billingHistory.filter((b) => b.status === 'due' || b.status === 'overdue');
    const total = (list: any[]) => Math.round(list.reduce((sum, b) => sum + Number(b.amount || 0), 0) * 100) / 100;
    const billingSummary = {
      connectedOn: customer.connectedOn || customer.createdAt,
      connectedOnKnown: Boolean(customer.connectedOn),
      planEnds: last?.endDate || last?.renewalDate || null,
      firstPayment: paidOnes[0]?.paidAt || null,
      lastPayment: paidOnes[paidOnes.length - 1]?.paidAt || null,
      paidCount: paidOnes.length,
      paidTotal: total(paidOnes),
      unpaidCount: openOnes.length,
      unpaidTotal: total(openOnes),
      paidLate: paidOnes.filter((b) => b.daysLate > 0).length,
      paidOnTime: paidOnes.filter((b) => b.invoiceId && !(b.daysLate > 0)).length,
    };

    // 4. Build Unified 360 Customer Timeline
    const timeline: ICustomerTimelineEvent[] = [];

    // Billing & payment timeline events
    for (const b of billingHistory) {
      timeline.push({
        id: `timeline-bill-${b.referenceNumber}`,
        timestamp: new Date(b.date),
        type: 'BILLING',
        title: b.description,
        subtitle: `₹${b.amount}${b.paymentMode ? ` • ${String(b.paymentMode).replace(/_/g, ' ')}` : ''} • ${b.referenceNumber}`,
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
    const avgMonthly = totalPayments.length > 0 ? Math.round(lifetimeValue / Math.max(1, totalPayments.length)) : customer.servicePlan?.price || customer.servicePlan?.monthlyFee || 0;
    const openTicks = openTickets.filter((t) => t.status !== 'resolved' && t.status !== 'closed');
    const slaBreaches = openTickets.filter((t) => t.slaBreached).length;

    const resolvedHours = openTickets
      .filter((t: any) => t.resolvedAt)
      .map((t: any) => (new Date(t.resolvedAt).getTime() - new Date(t.createdAt).getTime()) / 3600000);

    const operationalReports: ICustomerOperationalReports = {
      lifetimeValue,
      totalPaymentsCount: totalPayments.length,
      averageMonthlyRevenue: avgMonthly,
      totalTicketsCount: openTickets.length,
      openTicketsCount: openTicks.length,
      slaBreachCount: slaBreaches,
      averageResolutionHours: resolvedHours.length > 0 ? Number((resolvedHours.reduce((a, b) => a + b, 0) / resolvedHours.length).toFixed(1)) : null,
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
      billingSummary,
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
      fileSizeBytes: docData.fileSizeBytes || 0,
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
        brand: payload.brand || 'Unknown',
        modelName: payload.modelName || 'Unknown',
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
