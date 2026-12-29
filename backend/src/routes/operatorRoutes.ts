import { CompanyService } from '../services/companyService.js';
import { networkMap } from '../services/networkMap.js';
import { lineView, type LineFacts } from '../services/lineView.js';
import { countOffline, MonthlyReport } from '../services/monthlyReport.js';
import { placeFrom, savePlace } from '../services/customerPlace.js';
import { freeSlot, slotWrites, wifiSlots } from '../services/extraWifi.js';
import { ClientBlock } from '../services/clientBlock.js';
import { RouterTimers, TimerError } from '../services/routerTimers.js';
import { UsageHistory } from '../services/usageHistory.js';
import { offSettings } from '../services/routerOff.js';
import { Brand, BrandError } from '../services/brand.js';
import { TwoStep } from '../services/twoStep.js';
import { routerData } from '../services/routerData.js';
import { currentScan } from '../services/wifiScan.js';
import { connectedNow } from '../utils/clientCounts.js';
import { radiusRouter } from './radiusRoutes.js';
import { billingSettings, InvoiceService, sendInvoiceFile } from '../services/invoiceService.js';
import { Invoice } from '../models/Invoice.js';
import { giveRouterToIsp } from '../services/routerIntake.js';
import http from 'http';
import { runServerCheck } from '../services/serverCheck.js';
import { channelWrites, securityWrites, widthWrites } from '../services/wifiWrites.js';
import { RouterDiagnostics, normalizeRouterTest, cleanHost } from '../services/routerDiagnostics.js';
import bcrypt from 'bcryptjs';
import { Router, Response } from 'express';
import { Types } from 'mongoose';
import { AuthenticatedRequest, requireTenant } from '../middleware/tenantIsolation.js';
import { authenticateToken } from '../middleware/auth.js';
import { requireRole } from '../middleware/rbac.js';
import { enforceOperatorAccess } from '../middleware/operatorAccess.js';
import { enforceTenantOwnership } from '../middleware/tenantOwnership.js';
import { escapeRegex, exactMacRegex } from '../utils/regex.js';
import { Customer } from '../models/Customer.js';
import { Tenant } from '../models/Tenant.js';
import { Device } from '../models/Device.js';
import { OLT, PONPort, FiberNode, FiberSegment } from '../models/FiberTopology.js';
import { Incident, Alert } from '../models/Incident.js';
import { Ticket } from '../models/Ticket.js';
import { TechnicianJob } from '../models/TechnicianJob.js';
import { User } from '../models/User.js';
import { DeviceCommand } from '../models/DeviceCommand.js';
import { AuditLog } from '../models/AuditLog.js';
import { CwmpSessionLog } from '../models/CwmpSessionLog.js';
import { SupportedParameterCache } from '../models/SupportedParameterCache.js';
import { readRouterVlan, findSameWanConnection, isValidVlanId, isVlanParameter } from '../services/wanVlan.js';
import { CwmpVendorProfiles } from '../services/cwmpVendorProfiles.js';
import { CwmpXmlParser, decodeXmlEntities } from '../services/cwmpXmlParser.js';
import { CwmpService } from '../services/cwmpService.js';
import {
  getDeviceLivenessThresholdMs,
  evaluateDeviceLiveness,
  buildLivenessInfo,
} from '../utils/deviceLiveness.js';
import { triggerGenieAcsConnectionRequest } from '../services/connectionRequestService.js';
import { PendingDeviceMapping } from '../models/PendingDeviceMapping.js';
import { SnmpTarget } from '../models/SnmpTarget.js';
import { summarizeTargetPorts } from '../services/snmpService.js';
import { CustomerService } from '../services/customerService.js';
import { DeviceManagementService } from '../services/deviceManagementService.js';
import { FiberGisService } from '../services/fiberGisService.js';
import { assertOltFree, assertPonFree, boxDetails, linkCustomerToBox, removeFiberCable, removeFiberNode, saveFiberCable, saveFiberNode } from '../services/fiberPlant.js';
import { GisAutoDiscoveryService } from '../services/gisAutoDiscoveryService.js';
import { IncidentService } from '../services/incidentService.js';
import { AICommandService } from '../services/aiCommandService.js';
import { ReportService } from '../services/reportService.js';
import { ApprovalRequest } from '../models/ApprovalPolicy.js';
import { AutomationRule, AutomationLog } from '../models/AutomationRule.js';
import { InventoryItem } from '../models/InventoryItem.js';
import { ApprovalPolicyService } from '../services/approvalPolicyService.js';
import { SignalHistory } from '../services/signalHistory.js';
import { OpticalMonitoringService } from '../services/opticalMonitoringService.js';
import { cleanRule } from '../services/automationEngineService.js';
import { MessagingService } from '../services/messagingService.js';
import { recordAuditLog } from '../middleware/audit.js';
import { planProblem } from '../services/tenantLifecycle.js';
import { STAFF_ROLES } from '../middleware/rbac.js';
import { approvalGate } from '../middleware/approvalGate.js';
import { nextNumber } from '../utils/sequence.js';
import { DEFAULT_LEVELS, forgetOpticalLevels, opticalLevels } from '../services/opticalLevels.js';
import { ApprovalPolicy as ApprovalPolicyModel } from '../models/ApprovalPolicy.js';
import { readSystemMetrics } from '../utils/systemMetrics.js';
import { DataMigrationService } from '../services/dataMigrationService.js';
import { DeviceLabService } from '../services/deviceLabService.js';
import { RunbookService } from '../services/runbookService.js';
import { ReconciliationEngineService } from '../services/reconciliationEngineService.js';
import { NetworkHealthService } from '../services/networkHealthService.js';
import { NetworkAlarm } from '../models/NetworkAlarm.js';
import { NetworkAlarms } from '../services/networkAlarms.js';
import { OpticalBudgetService } from '../services/opticalBudgetService.js';
import { OtdrLocalizationService } from '../services/otdrLocalizationService.js';
import { TopologyValidationService } from '../services/topologyValidationService.js';
import { AiTroubleshootingService } from '../services/aiTroubleshootingService.js';
import { OperationsCenterService } from '../services/operationsCenterService.js';
import { BillingEngineService } from '../services/billingEngineService.js';
import { WorkOrderService } from '../services/workOrderService.js';
import { WhatsAppService } from '../services/whatsAppService.js';
import { buildDynamicTr098WanParams, computePayloadHash } from '../services/tr098WanDiscoveryService.js';
import { CustomerPlan } from '../models/CustomerPlan.js';
import { PlanNotificationTemplate, DEFAULT_PLAN_TEMPLATES, PlanNotificationEventType } from '../models/PlanNotificationTemplate.js';
import { CustomerPlanService } from '../services/customerPlanService.js';
import { PlanNotificationService } from '../services/planNotificationService.js';
import { PaymentGatewayService } from '../services/paymentGatewayService.js';
import { ReconciliationService } from '../services/reconciliationService.js';
import { WarehouseInventoryService } from '../services/warehouseInventoryService.js';
import { AnalyticsReportService } from '../services/analyticsReportService.js';
import { Vendor } from '../models/Vendor.js';
import { WhatsAppBotService } from '../services/whatsAppBotService.js';
import { repairRouterLinks } from '../services/customerRouterLink.js';
import { findProblems } from '../services/problemFinder.js';
import { connectionBase, toRouterValues, voiceRoot, voiceSettings, wanSettings, withoutSecrets } from '../services/routerSettings.js';

export const operatorRouter = Router();
const GSTIN = /^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;

// Apply Operator Security Boundary & Tenant Enforcement
operatorRouter.use(authenticateToken);
operatorRouter.use(requireTenant);
operatorRouter.use(requireRole(['operator_admin', 'noc_operator', 'fiber_planner', 'accountant', 'support_agent', 'technician']));
operatorRouter.use(enforceOperatorAccess);
operatorRouter.use(enforceTenantOwnership);
operatorRouter.use(approvalGate);
operatorRouter.use('/radius', radiusRouter);

/**
 * Evaluates live TR-069 ONT liveness respecting the router's actual PeriodicInformInterval
 * (max(2 * 3600s, periodicInformInterval * 3 + 300s)), unless explicit LOS / Dying Gasp occurs.
 */
function isDeviceAlive(device: any): boolean {
  return evaluateDeviceLiveness(device).isOnline;
}

/**
 * Saves WAN profiles discovered while reading a device. Written atomically because the page asks for the
 * same device several times at once, and two document saves would reject each other.
 */
async function persistWanProfiles(device: any): Promise<void> {
  await Device.updateOne({ _id: device._id }, { $set: { wanProfiles: device.toObject({ depopulate: true }).wanProfiles } });
}

/** Unmatched routers an operator may see: already theirs, or sent to their own ACS address. */
async function pendingMappingScope(tenant: any): Promise<Record<string, any>> {
  if ((await Tenant.countDocuments()) === 1) return {};
  const slug = new RegExp(`^${escapeRegex(tenant.slug)}$`, 'i');
  const own: any[] = [{ mappedTenantId: tenant._id }];
  const unowned = { mappedTenantId: null };
  own.push({ ...unowned, pathOrQuerySlug: slug });
  for (const host of [tenant.subdomain, tenant.customDomain].filter(Boolean)) {
    own.push({ ...unowned, incomingHost: new RegExp(`^${escapeRegex(host)}(:\\d+)?$`, 'i') });
  }
  return { $or: own };
}

/** Moves one unmatched router into an operator's inventory, never taking it from another operator. */
async function claimPendingDevice(pending: any, tenant: any, req: AuthenticatedRequest): Promise<{ device?: any; error?: string }> {
  const tenantId = String(tenant._id);
  const takenError = 'This device belongs to another operator. Ask the platform administrator to move it.';
  if (pending.mappedTenantId && String(pending.mappedTenantId) !== tenantId) return { error: takenError };

  const known: any = await Device.findOne({ serialNumber: pending.serialNumber }).select('tenantId').lean();
  if (known && String(known.tenantId) !== tenantId) return { error: takenError };
  if (!known) {
    const full = await planProblem(tenant._id, 'devices');
    if (full) return { error: full };
  }
  const { device } = await giveRouterToIsp(pending, tenant, req.user!.id);

  await recordAuditLog({
    tenantId,
    actorId: req.user!.id,
    actorEmail: req.user!.email,
    actorRole: req.user!.role,
    action: 'DEVICE_CLAIMED',
    targetResource: 'Device',
    targetId: String(device._id),
    targetIdentifier: pending.serialNumber,
    correlationId: req.correlationId || `claim_${Date.now()}`,
  });
  return { device };
}

/** Claims every unmatched router that used this operator's own ACS address. */
async function claimOwnPendingDevices(tenant: any, req: AuthenticatedRequest): Promise<{ claimed: number; skipped: number }> {
  const items = await PendingDeviceMapping.find({ $and: [await pendingMappingScope(tenant), { status: 'PENDING' }] });
  let claimed = 0;
  for (const pending of items) {
    const result = await claimPendingDevice(pending, tenant, req);
    if (!result.error) claimed++;
  }
  return { claimed, skipped: items.length - claimed };
}

/**
 * Keeps online/offline flags and offlineReason / lastStatusChangeAt / missedInformCount
 * synchronized with real PeriodicInformInterval telemetry without premature flapping.
 */
export async function reconcileFleetLiveness(tenantId: Types.ObjectId): Promise<number> {
  const minCutoff = new Date(Date.now() - 2 * 60 * 1000);
  const healWindowStart = new Date(Date.now() - 72 * 60 * 60 * 1000);
  const [staleCandidates, healCandidates] = await Promise.all([
    Device.find({
      tenantId,
      status: 'online',
      $or: [
        { lastInform: { $lt: minCutoff } },
        { lastInform: null },
        { opticalStatus: 'loss_of_signal' },
        { offlineReason: { $in: ['OPTICAL_LOS', 'DYING_GASP'] } },
      ],
    })
      .select('_id status lastInform periodicInformInterval opticalStatus offlineReason missedInformCount rawParameters')
      .lean(),
    Device.find({ tenantId, status: 'offline', lastInform: { $gte: healWindowStart } })
      .select('_id status lastInform periodicInformInterval opticalStatus offlineReason missedInformCount rawParameters')
      .lean(),
  ]);

  const now = new Date();
  const bulkOps: any[] = [];

  for (const d of staleCandidates) {
    const ev = evaluateDeviceLiveness(d, now.getTime());
    if (!ev.isOnline) {
      bulkOps.push({
        updateOne: {
          filter: { _id: d._id },
          update: {
            $set: {
              status: 'offline',
              offlineReason: ev.offlineReason || 'MISSED_PERIODIC_INFORM',
              missedInformCount: ev.missedInformCount,
              lastStatusChangeAt: now,
            },
          },
        },
      });
    }
  }

  for (const d of healCandidates) {
    const ev = evaluateDeviceLiveness(d, now.getTime());
    if (ev.isOnline) {
      bulkOps.push({
        updateOne: {
          filter: { _id: d._id },
          update: {
            $set: {
              status: 'online',
              offlineReason: null,
              missedInformCount: 0,
              lastStatusChangeAt: now,
            },
          },
        },
      });
    }
  }

  if (bulkOps.length > 0) {
    await Device.bulkWrite(bulkOps, { ordered: false });
    const gone = bulkOps.filter((op) => op.updateOne.update.$set.status === 'offline').length;
    if (gone) await countOffline(tenantId, gone).catch(() => undefined);
  }
  return bulkOps.length;
}

function selectPrimaryInternetWan(device: any): any {
  const profiles = Array.isArray(device?.wanProfiles) ? device.wanProfiles : [];
  if (profiles.length === 0) return undefined;
  const isMgmt = (p: any) =>
    (p.serviceType === 'TR069' || p.bearerService === 'TR069' || Boolean(p.isProtected) || /TR069|VOIP|VOICE/i.test(`${p.name || ''} ${p.serviceType || ''} ${p.bearerService || ''}`)) &&
    !/INTERNET/i.test(`${p.name || ''} ${p.serviceType || ''} ${p.bearerService || ''}`);
  const isInet = (p: any) =>
    p.bearerService === 'INTERNET' || p.serviceType === 'INTERNET' || /INTERNET/i.test(p.name || '');

  return (
    profiles.find((p: any) => isInet(p) && p.connectionType === 'PPPoE' && p.status === 'Connected') ||
    profiles.find((p: any) => isInet(p) && p.connectionType === 'PPPoE') ||
    profiles.find((p: any) => !isMgmt(p) && p.connectionType === 'PPPoE' && p.pppoeUsername) ||
    profiles.find((p: any) => !isMgmt(p) && isInet(p)) ||
    profiles.find((p: any) => !isMgmt(p)) ||
    profiles[0]
  );
}

function pickNonMaskedRawSecret(rawParams: Record<string, any>, rawKeys: string[], instance: number): string | null {
  const apIdx = CwmpVendorProfiles.resolveTr181AccessPointIndex(rawParams, instance);
  const apSet = apIdx !== instance ? [apIdx, instance] : [instance];
  const orderedPatterns: RegExp[] = [
    new RegExp(`WLANConfiguration\\.${instance}\\.PreSharedKey\\.1\\.KeyPassphrase$`, 'i'),
    new RegExp(`WLANConfiguration\\.${instance}\\.PreSharedKey\\.1\\.PreSharedKey$`, 'i'),
    new RegExp(`WLANConfiguration\\.${instance}\\.PreSharedKey\\.0\\.KeyPassphrase$`, 'i'),
    new RegExp(`WLANConfiguration\\.${instance}\\.PreSharedKey\\.0\\.PreSharedKey$`, 'i'),
    new RegExp(`WLANConfiguration\\.${instance}\\.KeyPassphrase$`, 'i'),
    new RegExp(`WLANConfiguration\\.${instance}\\.X_GENEXIS_KeyPassphrase$`, 'i'),
    new RegExp(`WLANConfiguration\\.${instance}\\.X_GENEXIS_PreSharedKey$`, 'i'),
    new RegExp(`WLANConfiguration\\.${instance}\\.X_BROADCOM_COM_KeyPassphrase$`, 'i'),
    new RegExp(`WLANConfiguration\\.${instance}\\.PreSharedKey\\.1\\.X_ALU_COM_KeyPassphrase$`, 'i'),
    new RegExp(`WLANConfiguration\\.${instance}\\.PreSharedKey\\.1\\.X_ALU-COM_KeyPassphrase$`, 'i'),
    new RegExp(`WLANConfiguration\\.${instance}\\.PreSharedKey\\.1\\.X_ASB_COM_KeyPassphrase$`, 'i'),
    new RegExp(`WLANConfiguration\\.${instance}\\.PreSharedKey\\.1\\.X_NOKIA_KeyPassphrase$`, 'i'),
    new RegExp(`WLANConfiguration\\.${instance}\\.X_ALU_COM_KeyPassphrase$`, 'i'),
    new RegExp(`WLANConfiguration\\.${instance}\\.X_ALU-COM_KeyPassphrase$`, 'i'),
    new RegExp(`WLANConfiguration\\.${instance}\\.X_ASB_COM_KeyPassphrase$`, 'i'),
    new RegExp(`WLANConfiguration\\.${instance}\\.X_NOKIA_KeyPassphrase$`, 'i'),
    new RegExp(`WLANConfiguration\\.${instance}\\.X_ALU_COM_PreSharedKey$`, 'i'),
    new RegExp(`WLANConfiguration\\.${instance}\\.X_ASB_COM_PreSharedKey$`, 'i'),
    new RegExp(`WLANConfiguration\\.${instance}\\.X_CT-COM_KeyPassphrase$`, 'i'),
    new RegExp(`WLANConfiguration\\.${instance}\\.X_CT-COM_PreSharedKey$`, 'i'),
    new RegExp(`WLANConfiguration\\.${instance}\\.X_HW_KeyPassphrase$`, 'i'),
    new RegExp(`WLANConfiguration\\.${instance}\\.X_ZTE-COM_KeyPassphrase$`, 'i'),
    new RegExp(`WLANConfiguration\\.${instance}\\.X_ZTE-COM_PreSharedKey$`, 'i'),
    new RegExp(`WLANConfiguration\\.${instance}\\.X_TP_PreSharedKey$`, 'i'),
    new RegExp(`WLANConfiguration\\.${instance}\\.WPA\\.PreSharedKey$`, 'i'),
    new RegExp(`WLANConfiguration\\.${instance}\\.WPAKey$`, 'i'),
    new RegExp(`WLANConfiguration\\.${instance}\\.WPAPsk$`, 'i'),
    new RegExp(`WLANConfiguration\\.${instance}\\.PreSharedKey$`, 'i'),
    new RegExp(`WLANConfiguration\\.${instance}\\.SharedKey$`, 'i'),
  ];
  for (const ap of apSet) {
    orderedPatterns.push(
      new RegExp(`Device\\.WiFi\\.AccessPoint\\.${ap}\\.Security\\.X_ALU_COM_KeyPassphrase$`, 'i'),
      new RegExp(`Device\\.WiFi\\.AccessPoint\\.${ap}\\.Security\\.X_ALU-COM_KeyPassphrase$`, 'i'),
      new RegExp(`Device\\.WiFi\\.AccessPoint\\.${ap}\\.Security\\.X_ASB_COM_KeyPassphrase$`, 'i'),
      new RegExp(`Device\\.WiFi\\.AccessPoint\\.${ap}\\.Security\\.X_NOKIA_KeyPassphrase$`, 'i'),
      new RegExp(`Device\\.WiFi\\.AccessPoint\\.${ap}\\.Security\\.X_GENEXIS_KeyPassphrase$`, 'i'),
      new RegExp(`Device\\.WiFi\\.AccessPoint\\.${ap}\\.Security\\.X_BROADCOM_COM_KeyPassphrase$`, 'i'),
      new RegExp(`Device\\.WiFi\\.AccessPoint\\.${ap}\\.Security\\.KeyPassphrase$`, 'i'),
      new RegExp(`Device\\.WiFi\\.AccessPoint\\.${ap}\\.Security\\.PreSharedKey$`, 'i')
    );
  }
  for (const pat of orderedPatterns) {
    const matchedKey = rawKeys.find((k) => pat.test(k));
    if (matchedKey && rawParams[matchedKey] !== undefined && rawParams[matchedKey] !== null) {
      const val = String(rawParams[matchedKey]).trim();
      if (val && !/^\*+$/.test(val) && val !== '••••••••' && val !== 'null' && val !== 'undefined') {
        return val;
      }
    }
  }
  // Dynamic fallback: any key for this WLAN instance containing key/pass/secret
  const instanceWlanRe = new RegExp(`(?:WLANConfiguration\\.${instance}\\..*(?:KeyPassphrase|PreSharedKey|WPAKey|WPAPsk|SharedKey)|Device\\.WiFi\\.AccessPoint\\.(?:${apIdx}|${instance})\\.Security\\..*(?:KeyPassphrase|PreSharedKey))`, 'i');
  for (const k of rawKeys) {
    if (instanceWlanRe.test(k) && rawParams[k] !== undefined && rawParams[k] !== null) {
      const val = String(rawParams[k]).trim();
      if (val && !/^\*+$/.test(val) && val !== '••••••••' && val !== 'null' && val !== 'undefined') {
        return val;
      }
    }
  }
  return null;
}

function hasWifiPassphraseKeyInRaw(rawKeys: string[], instance?: number, rawParams: Record<string, any> = {}): boolean {
  if (instance !== undefined) {
    const apIdx = CwmpVendorProfiles.resolveTr181AccessPointIndex(rawParams, instance);
    const re098 = new RegExp(`WLANConfiguration\\.${instance}\\..*(?:KeyPassphrase|PreSharedKey)`, 'i');
    const re181 = new RegExp(`Device\\.WiFi\\.AccessPoint\\.(?:${apIdx}|${instance})\\.Security\\..*(?:KeyPassphrase|PreSharedKey)`, 'i');
    return rawKeys.some((k) => re098.test(k) || re181.test(k));
  }
  return false;
}

function extractLiveWifiSummary(device: any, band: '2.4GHz' | '5GHz'): {
  instance?: number;
  ssid: string | null;
  channel: number | null;
  enabled: boolean;
  password: string | null;
  securityMode: string;
} {
  const rawParams = device?.rawParameters || {};
  const rawKeys = Object.keys(rawParams);
  const storedBand = band === '5GHz' ? device?.wifi5g : device?.wifi24;
  const indices = Array.from(
    new Set(
      rawKeys
        .map((k) => {
          const m = k.match(/WLANConfiguration\.(\d+)\./i) || k.match(/Device\.WiFi\.SSID\.(\d+)\./i);
          return m ? parseInt(m[1], 10) : null;
        })
        .filter((v): v is number => v !== null)
    )
  ).sort((a, b) => a - b);

  const candidates: Array<{ instance: number; ssid: string; channel: number | null; enabled: boolean; password: string | null; securityMode: string; score: number }> = [];
  for (const idx of indices) {
    const ssidKey = rawKeys.find((k) => new RegExp(`(?:WLANConfiguration\\.${idx}\\.SSID|Device\\.WiFi\\.SSID\\.${idx}\\.SSID)$`, 'i').test(k));
    const ssidRaw = ssidKey ? rawParams[ssidKey] : undefined;
    const ssidStr = ssidRaw !== undefined && ssidRaw !== null ? String(ssidRaw).trim() : '';
    const det = CwmpVendorProfiles.determineWifiBand(rawParams, idx, ssidStr);
    if (det !== band) continue;

    const chanKey = rawKeys.find((k) => new RegExp(`(?:WLANConfiguration\\.${idx}\\.Channel|Device\\.WiFi\\.Radio\\.${idx}\\.Channel)$`, 'i').test(k));
    const enKey = rawKeys.find((k) => new RegExp(`(?:WLANConfiguration\\.${idx}\\.Enable|Device\\.WiFi\\.SSID\\.${idx}\\.Enable)$`, 'i').test(k));
    const secKey = rawKeys.find((k) => new RegExp(`(?:WLANConfiguration\\.${idx}\\.BeaconType|Device\\.WiFi\\.AccessPoint\\.${idx}\\.Security\\.ModeEnabled)$`, 'i').test(k));
    const chanParsed = chanKey ? parseInt(String(rawParams[chanKey]), 10) : NaN;
    const enabled = enKey ? !(rawParams[enKey] === '0' || rawParams[enKey] === false || rawParams[enKey] === 'false') : true;
    const pwd = pickNonMaskedRawSecret(rawParams, rawKeys, idx);
    const isGuest = /guest|iot/i.test(ssidStr);
    const score = (enabled ? 50 : 0) + (ssidStr ? 20 : 0) + (!isGuest ? 10 : 0) + (pwd ? 5 : 0);

    candidates.push({
      instance: idx,
      ssid: ssidStr || storedBand?.ssid || '',
      channel: !isNaN(chanParsed) ? chanParsed : (storedBand?.channel ?? null),
      enabled,
      password: pwd || storedBand?.password || null,
      securityMode: (secKey && rawParams[secKey]) || storedBand?.securityMode || null,
      score,
    });
  }

  candidates.sort((a, b) => b.score - a.score || a.instance - b.instance);
  if (candidates.length > 0 && (candidates[0].ssid || storedBand?.ssid)) {
    const best = candidates[0];
    return {
      instance: best.instance,
      ssid: best.ssid || storedBand?.ssid || null,
      channel: best.channel,
      enabled: best.enabled,
      password: best.password,
      securityMode: best.securityMode,
    };
  }

  const addMatch = Array.isArray(device?.additionalSsids)
    ? device.additionalSsids.find((a: any) => a.band === band && a.ssid)
    : undefined;
  if (addMatch) {
    return {
      instance: addMatch.instance,
      ssid: addMatch.ssid,
      channel: addMatch.channel ?? storedBand?.channel ?? null,
      enabled: addMatch.enabled !== false,
      password: addMatch.password || storedBand?.password || null,
      securityMode: addMatch.securityMode || storedBand?.securityMode || null,
    };
  }

  return {
    ssid: storedBand?.ssid || null,
    channel: storedBand?.channel ?? null,
    enabled: storedBand?.enabled ?? true,
    password: storedBand?.password || null,
    securityMode: storedBand?.securityMode || null,
  };
}

function resolveWifiInstanceForBand(device: any, band: '2.4GHz' | '5GHz', explicitInstance?: number): number {
  if (explicitInstance !== undefined && explicitInstance !== null && !isNaN(Number(explicitInstance))) {
    return Number(explicitInstance);
  }
  const summary = extractLiveWifiSummary(device, band);
  if (summary.instance) return summary.instance;
  if (band === '2.4GHz') return 1;
  const vendor = CwmpVendorProfiles.detectVendor(device?.manufacturer, device?.modelName, undefined, device?.modelName);
  const isTplink = vendor === 'TPLINK' || /archer|c6|c5|c20|c50|xc220/i.test(String(device?.modelName || ''));
  return isTplink ? 3 : (vendor === 'VSOL' || vendor === 'RICHERLINK') ? 2 : 5;
}

/** Customers, complaints and weak signal for the dashboard; money only for the roles that work with it */
operatorRouter.get('/dashboard/numbers', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const [n] = await CompanyService.operators({ _id: new Types.ObjectId(req.tenantId) });
    if (!n) return res.status(404).json({ success: false, error: 'Operator not found' });
    const money = ['operator_admin', 'accountant', 'super_admin'].includes(req.user!.role);
    return res.json({
      success: true,
      numbers: {
        customers: n.customers, activeCustomers: n.activeCustomers, complaints: n.complaints, weakSignal: n.weakSignal, alarms: n.alarms,
        ...(money ? { collected: n.collected, unpaid: n.unpaid } : {}),
      },
    });
  } catch (error: any) {
    return res.status(500).json({ success: false, error: error.message });
  }
});

/** OLTs, PON ports and how many routers are online on each, for the 3D picture on the dashboard */
operatorRouter.get('/dashboard/network', async (req: AuthenticatedRequest, res: Response) => {
  try {
    return res.json({ success: true, network: await networkMap(new Types.ObjectId(req.tenantId)) });
  } catch (error: any) {
    return res.status(500).json({ success: false, error: error.message });
  }
});

/**
 * 7.1 Operator NOC Dashboard Summary
 */
operatorRouter.get('/dashboard/summary', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const tenantId = new Types.ObjectId(req.tenantId);
    const limits = await opticalLevels(tenantId);

    // Reconcile liveness in both directions respecting PeriodicInformInterval
    await reconcileFleetLiveness(tenantId);

    const [
      totalCustomers,
      activeCustomers,
      totalDevices,
      onlineDevices,
      pppoeDevices,
      ipoeDevices,
      assignedDevices,
      opticalWarnings,
      goodOpticalPower,
      warningOpticalPower,
      badOpticalPower,
      activeIncidents,
      openTickets,
      activeTechnicians,
      onlineDevicesList,
      offlineDevicesList,
      pendingTasksCount,
      cwmpFaultsCount,
      provisioningDevices,
      avgRxAgg,
      recentCwmpTasks,
      recentAlerts,
      oltsSummary,
      recentCwmpLogs,
      inventoryPreview,
      snmpTargets,
    ] = await Promise.all([
      Customer.countDocuments({ tenantId }),
      Customer.countDocuments({ tenantId, status: 'active' }),
      Device.countDocuments({ tenantId }),
      Device.countDocuments({ tenantId, status: 'online' }),
      Device.countDocuments({ tenantId, $or: [{ 'wan.mode': 'pppoe' }, { 'config.connectionType': 'PPPoE' }, { 'network.wanType': 'PPPoE' }] }),
      Device.countDocuments({ tenantId, $or: [{ 'wan.mode': { $in: ['ipoe', 'dhcp', 'static'] } }, { 'config.connectionType': { $in: ['IPoE', 'DHCP', 'Static'] } }, { 'network.wanType': { $in: ['IPoE', 'DHCP', 'Static'] } }] }),
      Device.countDocuments({ tenantId, assigned: true }),
      Device.countDocuments({
        tenantId,
        $or: [
          { currentRxPowerDbm: { $lt: limits.criticalDbm } },
          { opticalRxPower: { $lt: limits.criticalDbm } },
          { opticalPowerDbm: { $lt: limits.criticalDbm } },
          { opticalStatus: { $in: ['critical', 'warning', 'loss_of_signal'] } },
        ],
      }),
      Device.countDocuments({
        tenantId,
        $or: [
          { currentRxPowerDbm: { $gte: limits.criticalDbm, $lte: -8 } },
          { opticalRxPower: { $gte: limits.criticalDbm, $lte: -8 } },
          { opticalPowerDbm: { $gte: limits.criticalDbm, $lte: -8 } },
          { opticalStatus: 'normal', currentRxPowerDbm: { $type: 'number' } },
        ],
      }),
      Device.countDocuments({
        tenantId,
        $or: [
          { currentRxPowerDbm: { $gte: limits.criticalDbm, $lt: limits.warningDbm } },
          { opticalRxPower: { $gte: limits.criticalDbm, $lt: limits.warningDbm } },
          { opticalPowerDbm: { $gte: limits.criticalDbm, $lt: limits.warningDbm } },
        ],
      }),
      Device.countDocuments({
        tenantId,
        $or: [
          { currentRxPowerDbm: { $lt: limits.criticalDbm } },
          { opticalRxPower: { $lt: limits.criticalDbm } },
          { opticalPowerDbm: { $lt: limits.criticalDbm } },
          { opticalStatus: { $in: ['critical', 'warning', 'loss_of_signal'] } },
        ],
      }),
      Incident.countDocuments({ tenantId, status: { $ne: 'resolved' } }),
      Ticket.countDocuments({ tenantId, status: { $in: ['open', 'assigned', 'in_progress'] } }),
      User.countDocuments({ tenantId, role: 'technician', status: 'active' }),
      Device.find({ tenantId, status: 'online' }).sort({ lastInform: -1 }).limit(6).populate('customerId', 'fullName accountNumber'),
      Device.find({ tenantId, status: { $ne: 'online' } }).sort({ updatedAt: -1 }).limit(6).populate('customerId', 'fullName accountNumber'),
      DeviceCommand.countDocuments({ tenantId, status: { $in: ['pending', 'created', 'authorized', 'queued', 'dispatching', 'sending', 'sent', 'acknowledged', 'verifying', 'applied_pending_verification', 'waiting_for_wan_slot'] } }),
      DeviceCommand.countDocuments({ tenantId, status: { $in: ['failed', 'rejected', 'verification_failed', 'timed_out'] } }),
      Device.countDocuments({ tenantId, status: 'provisioning' }),
      Device.aggregate([
        { $match: { tenantId, currentRxPowerDbm: { $type: 'number' } } },
        { $group: { _id: null, avgRx: { $avg: '$currentRxPowerDbm' }, count: { $sum: 1 } } },
      ]),
      DeviceCommand.find({ tenantId })
        .sort({ createdAt: -1 })
        .limit(8)
        .populate('deviceId', 'macAddress serialNumber modelName manufacturer')
        .lean(),
      Incident.find({ tenantId }).sort({ createdAt: -1 }).limit(8).lean(),
      OLT.find({ tenantId }).select('name ipAddress vendor model status ponPorts').limit(6).lean(),
      CwmpSessionLog.find({ tenantId, timestamp: { $gte: new Date(Date.now() - 24 * 60 * 60 * 1000) } })
        .select('rpcMethod faultCode durationMs timestamp direction')
        .sort({ timestamp: 1 })
        .limit(1000)
        .lean(),
      Device.find({ tenantId })
        .sort({ lastInform: -1, updatedAt: -1 })
        .limit(8)
        .populate('customerId', 'fullName accountNumber')
        .lean(),
      SnmpTarget.find({ tenantId, enabled: true }).lean(),
    ]);

    const snmpOltSummary = (snmpTargets as any[]).map((t) => {
      const pb = summarizeTargetPorts(t);
      const onus = t.onuOpticalSnapshot || [];
      return {
        _id: t._id,
        name: t.name,
        vendor: t.vendor,
        ipAddress: t.ipAddress,
        status: t.status,
        cpuPercent: t.systemSummary?.cpuPercent ?? null,
        temperatureC: t.systemSummary?.temperatureC ?? null,
        onlineOnus: onus.filter((o: any) => o.status === 'online').length,
        totalOnus: onus.length,
        ...pb,
      };
    });

    const offlineDevices = Math.max(0, totalDevices - onlineDevices);
    const unassignedDevices = Math.max(0, totalDevices - assignedDevices);
    const onlineRatio = totalDevices > 0 ? (onlineDevices / totalDevices) * 100 : 100;
    const avgRxPowerDbm =
      Array.isArray(avgRxAgg) && avgRxAgg.length > 0 && typeof avgRxAgg[0].avgRx === 'number'
        ? Number(avgRxAgg[0].avgRx.toFixed(2))
        : null;

    // Build real 24h hourly CWMP session activity & latency telemetry buckets from CwmpSessionLog
    const nowMs = Date.now();
    const cwmpSeriesMap = new Map<string, { label: string; informs: number; rpcs: number; faults: number; latencySum: number; latencyCount: number }>();
    for (let h = 23; h >= 0; h--) {
      const bucketDate = new Date(nowMs - h * 3600 * 1000);
      const key = `${bucketDate.getUTCHours().toString().padStart(2, '0')}:00`;
      cwmpSeriesMap.set(key, { label: key, informs: 0, rpcs: 0, faults: 0, latencySum: 0, latencyCount: 0 });
    }
    for (const log of recentCwmpLogs || []) {
      const ts = new Date((log as any).timestamp || (log as any).createdAt || nowMs);
      const key = `${ts.getUTCHours().toString().padStart(2, '0')}:00`;
      const bucket = cwmpSeriesMap.get(key);
      if (bucket) {
        if ((log as any).rpcMethod === 'Inform') bucket.informs += 1;
        else bucket.rpcs += 1;
        if ((log as any).faultCode) bucket.faults += 1;
        if (typeof (log as any).durationMs === 'number' && (log as any).durationMs > 0) {
          bucket.latencySum += (log as any).durationMs;
          bucket.latencyCount += 1;
        }
      }
    }
    const cwmpTelemetrySeries = Array.from(cwmpSeriesMap.values()).map((b) => ({
      label: b.label,
      informs: b.informs,
      rpcs: b.rpcs,
      faults: b.faults,
      avgLatencyMs: b.latencyCount > 0 ? Math.round(b.latencySum / b.latencyCount) : 0,
    }));

    const systemMetrics = await readSystemMetrics();

    return res.json({
      success: true,
      summary: {
        totalCustomers,
        activeCustomers,
        totalDevices,
        onlineDevices,
        offlineDevices,
        pppoeDevices,
        ipoeDevices,
        assignedDevices,
        unassignedDevices,
        onlineRatio: Number(onlineRatio.toFixed(1)),
        opticalWarnings,
        goodOpticalPower: goodOpticalPower > 0 ? goodOpticalPower : Math.max(0, onlineDevices - badOpticalPower),
        warningOpticalPower: warningOpticalPower || 0,
        badOpticalPower: badOpticalPower || 0,
        activeIncidents,
        openTickets,
        activeTechnicians,
        slaBreachesCount: 0,
        systemMetrics,
        reportingDevices: onlineDevicesList || [],
        offlineDevicesList: offlineDevicesList || [],
        pendingTasksCount: pendingTasksCount || 0,
        cwmpFaultsCount: cwmpFaultsCount || 0,
        provisioningDevices: provisioningDevices || 0,
        avgRxPowerDbm,
        recentCwmpTasks: (recentCwmpTasks || []).map((t: any) => ({
          _id: t._id,
          action: t.action,
          status: t.status,
          errorMessage: t.errorMessage || null,
          createdAt: t.createdAt,
          completedAt: t.completedAt || null,
          device: t.deviceId
            ? {
                _id: t.deviceId._id,
                macAddress: t.deviceId.macAddress,
                serialNumber: t.deviceId.serialNumber,
                modelName: t.deviceId.modelName,
              }
            : null,
        })),
        recentAlerts: recentAlerts || [],
        oltsSummary: oltsSummary || [],
        snmpOltSummary,
        cwmpTelemetrySeries,
        inventoryPreview: inventoryPreview || [],
        aiIncidentSummary:
          opticalWarnings > 0
            ? `${opticalWarnings} ONT optical power warnings detected. AI recommends inspection of optical connector interfaces.`
            : 'All PON ports and subscriber optical power levels are operating within healthy margins.',
      },
    });
  } catch (error: any) {
    return res.status(500).json({ success: false, error: error.message });
  }
});

/**
 * 7.2 Customer Directory with Multi-field Search & Filters
 */
operatorRouter.get('/customers', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const tenantId = new Types.ObjectId(req.tenantId);
    const { search, status, area } = req.query;

    await repairRouterLinks(tenantId);
    const query: any = { tenantId };
    if (status && status !== 'all') query.status = status;
    if (area) query['address.area'] = area;

    if (search) {
      const s = String(search);
      query.$or = [
        { fullName: new RegExp(escapeRegex(s), 'i') },
        { phone: new RegExp(escapeRegex(s), 'i') },
        { accountNumber: new RegExp(escapeRegex(s), 'i') },
        { serviceId: new RegExp(escapeRegex(s), 'i') },
        { email: new RegExp(escapeRegex(s), 'i') },
        { 'wanConfig.pppoeUsername': new RegExp(escapeRegex(s), 'i') },
      ];
    }

    const customers = await Customer.find(query)
      .populate('assignedDeviceId', 'serialNumber status currentRxPowerDbm manufacturer modelName')
      .sort({ createdAt: -1 });

    return res.json({ success: true, customers });
  } catch (error: any) {
    return res.status(500).json({ success: false, error: error.message });
  }
});

/**
 * 7.2 Customer Provisioning / Create
 */
operatorRouter.post('/customers', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const tenantId = new Types.ObjectId(req.tenantId);
    const full = await planProblem(tenantId, 'customers');
    if (full) return res.status(409).json({ success: false, code: 'PLAN_LIMIT', error: full });
    const { fullName, phone, email, address, servicePlan, wanConfig, assignedDeviceId, fiberDropInfo, portalPassword, kyc, gstin } = req.body;
    if (gstin && !GSTIN.test(String(gstin).trim().toUpperCase())) return res.status(400).json({ success: false, error: 'This is not a correct GST number. It has 15 letters and digits.' });

    if (!fullName || !phone) {
      return res.status(400).json({ success: false, error: 'Full name and phone are required.' });
    }

    const accountNumber = await nextNumber(tenantId, 'CUST', (value) => Customer.exists({ tenantId, accountNumber: value }));
    const serviceId = accountNumber.replace('CUST', 'SRV');

    // Resolve catalog plan from Plans & Subscriptions (CustomerPlan) when planId/name provided
    let matchedCatalogPlan: any = null;
    if (servicePlan?.planId && Types.ObjectId.isValid(String(servicePlan.planId))) {
      matchedCatalogPlan = await CustomerPlan.findOne({ _id: new Types.ObjectId(String(servicePlan.planId)), tenantId });
    }
    if (!matchedCatalogPlan && servicePlan?.planId) {
      matchedCatalogPlan = await CustomerPlan.findOne({ tenantId, code: String(servicePlan.planId).toUpperCase() });
    }
    if (!matchedCatalogPlan && servicePlan?.name) {
      matchedCatalogPlan = await CustomerPlan.findOne({
        tenantId,
        name: { $regex: new RegExp(`^${String(servicePlan.name).trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'i') },
      });
    }

    const cycleDays = Number(matchedCatalogPlan?.billingCycleDays || servicePlan?.billingCycleDays || 30);
    const resolvedServicePlan = matchedCatalogPlan
      ? {
          planId: String(matchedCatalogPlan._id),
          name: matchedCatalogPlan.name,
          price: matchedCatalogPlan.price,
          downloadSpeedMbps: matchedCatalogPlan.downloadSpeedMbps,
          uploadSpeedMbps: matchedCatalogPlan.uploadSpeedMbps || matchedCatalogPlan.downloadSpeedMbps,
          monthlyFee: matchedCatalogPlan.price,
          dataLimitGb: matchedCatalogPlan.dataLimitGb ?? 0,
          currentCycleUsageGb: 0,
          billingStatus: servicePlan?.billingStatus || 'pending',
          startDate: new Date(),
          endDate: new Date(Date.now() + cycleDays * 86400000),
          renewalDate: new Date(Date.now() + cycleDays * 86400000),
        }
      : (servicePlan || {
          name: 'No plan chosen',
          price: 0,
          downloadSpeedMbps: 0,
          uploadSpeedMbps: 0,
          monthlyFee: 0,
          dataLimitGb: 0,
          currentCycleUsageGb: 0,
          billingStatus: 'pending',
          renewalDate: new Date(Date.now() + 30 * 86400000),
        });

    let boundDevice: any = null;
    if (assignedDeviceId && Types.ObjectId.isValid(String(assignedDeviceId))) {
      boundDevice = await Device.findOne({ _id: assignedDeviceId, tenantId });
    }

    const devInternetWan = boundDevice
      ? ((boundDevice.wanProfiles || []).find((p: any) =>
          (p.bearerService === 'INTERNET' || p.serviceType === 'INTERNET' || /INTERNET/i.test(p.name || '')) &&
          !p.isProtected &&
          p.serviceType !== 'TR069'
        ) || (boundDevice.wanProfiles || []).find((p: any) => !p.isProtected && p.serviceType !== 'TR069'))
      : null;

    const deviceVlan = devInternetWan?.vlanId || boundDevice?.wanVlan;
    const requestedVlan = wanConfig?.vlanId !== undefined && wanConfig?.vlanId !== '' && !isNaN(Number(wanConfig.vlanId))
      ? Number(wanConfig.vlanId)
      : undefined;
    const finalVlanId = requestedVlan && requestedVlan > 0 ? requestedVlan : (deviceVlan && Number(deviceVlan) > 0 ? Number(deviceVlan) : undefined);
    const isUntagged = wanConfig?.vlanMode === 'UNTAG' || wanConfig?.vlanMode === 'TRANSPARENT' || wanConfig?.vlanEnabled === false;

    const resolvedWanConfig = {
      connectionType: wanConfig?.connectionType || devInternetWan?.connectionType || 'PPPoE',
      pppoeUsername: wanConfig?.pppoeUsername || devInternetWan?.pppoeUsername || boundDevice?.pppoeUsername || '',
      ...(wanConfig?.pppoePassword ? { pppoePasswordEncrypted: Buffer.from(String(wanConfig.pppoePassword)).toString('base64') } : {}),
      ...(isUntagged ? { vlanId: 0, vlanMode: 'UNTAG' } : finalVlanId ? { vlanId: finalVlanId, vlanMode: 'TAG' } : {}),
      ...(isUntagged ? { vlanEnabled: false } : finalVlanId ? { vlanEnabled: true } : {}),
      dnsPrimary: wanConfig?.dnsPrimary || devInternetWan?.primaryDns || '8.8.8.8',
      dnsSecondary: wanConfig?.dnsSecondary || devInternetWan?.secondaryDns || '1.1.1.1',
    };

    const customer = await Customer.create({
      ...(gstin ? { gstin: String(gstin).trim().toUpperCase() } : {}),
      tenantId,
      accountNumber,
      serviceId,
      fullName,
      phone,
      email: email || `${phone}@customer.ai-ispos.com`,
      address: address || {},
      ...(kyc ? { kyc } : {}),
      servicePlan: resolvedServicePlan,
      wanConfig: resolvedWanConfig,
      assignedDeviceId: boundDevice ? boundDevice._id : (assignedDeviceId ? new Types.ObjectId(assignedDeviceId) : undefined),
      fiberDropInfo: fiberDropInfo
        ? {
            ...fiberDropInfo,
            fatBoxId: fiberDropInfo.fatBoxId || fiberDropInfo.fatBoxNodeId,
            fatPortNumber: fiberDropInfo.fatPortNumber || fiberDropInfo.portNumber,
          }
        : {},
      status: 'active',
    });

    if (matchedCatalogPlan) {
      await CustomerPlan.updateOne({ _id: matchedCatalogPlan._id }, { $inc: { activeSubscribersCount: 1 } });
    }

    if (boundDevice || assignedDeviceId) {
      const devUpdates: any = {
        customerId: customer._id,
        assigned: true,
      };
      if (!isUntagged && finalVlanId && !(boundDevice as any)?.wanVlan) {
        devUpdates.wanVlan = finalVlanId;
      }
      if (resolvedWanConfig.pppoeUsername && !(boundDevice as any)?.pppoeUsername) {
        devUpdates.pppoeUsername = resolvedWanConfig.pppoeUsername;
      }
      if (wanConfig?.pppoePassword && String(wanConfig.pppoePassword).trim()) {
        devUpdates.pppoePassword = String(wanConfig.pppoePassword).trim();
      }
      await Device.updateOne({ _id: assignedDeviceId, tenantId }, { $set: devUpdates });
    }

    // Create or update Customer Portal User credentials cleanly (with optional initial password)
    const portalEmail = (email || `${phone.replace(/[^0-9]/g, '')}@customer.isp.local`).toLowerCase();
    let custUser = await User.findOne({
      tenantId,
      $or: [{ customerId: customer._id }, { accountNumber }, { phone }],
    });
    if (!custUser) {
      custUser = new User({
        tenantId,
        email: portalEmail,
        phone,
        fullName,
        role: 'customer',
        accountNumber,
        customerId: customer._id,
        permissions: ['read:own_profile', 'update:own_wifi', 'read:own_invoices'],
        status: 'active',
      });
    }
    if (portalPassword && String(portalPassword).trim().length >= 4) {
      custUser.passwordHash = await bcrypt.hash(String(portalPassword).trim(), 10);
    }
    await custUser.save();

    await recordAuditLog({
      tenantId,
      actorId: req.user!.id,
      actorEmail: req.user!.email,
      actorRole: req.user!.role,
      action: 'CUSTOMER_CREATED',
      targetResource: 'Customer',
      targetId: customer._id.toString(),
      targetIdentifier: customer.accountNumber,
      afterState: customer.toObject(),
      correlationId: req.correlationId || `cust_cr_${Date.now()}`,
    });

    return res.status(201).json({ success: true, customer });
  } catch (error: any) {
    return res.status(500).json({ success: false, error: error.message });
  }
});

/**
 * 7.2.1 Modify / Update Subscriber Profile
 */
operatorRouter.put('/customers/:id', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const tenantId = new Types.ObjectId(req.tenantId);
    const { id } = req.params;
    const { fullName, phone, altPhone, email, address, servicePlan, wanConfig, kycDocType, kycDocNumber, status, portalPassword } = req.body;

    const customer = await Customer.findOne({ _id: id, tenantId });
    if (!customer) return res.status(404).json({ success: false, error: 'Customer not found' });

    let wanEdit: { username: boolean; vlan: boolean; password: string } | undefined;
    if (fullName) customer.fullName = fullName.trim();
    if (phone) customer.phone = phone.trim();
    if (altPhone !== undefined) (customer as any).altPhone = altPhone;
    if (email) customer.email = email.trim();
    if (req.body.connectedOn !== undefined) {
      const connected = req.body.connectedOn ? new Date(req.body.connectedOn) : null;
      if (connected && (Number.isNaN(connected.getTime()) || connected.getTime() > Date.now() + 86400000)) return res.status(400).json({ success: false, error: 'The connection date cannot be in the future.' });
      customer.connectedOn = connected || undefined;
    }
    if (req.body.gstin !== undefined) {
      const gstin = String(req.body.gstin || '').trim().toUpperCase();
      if (gstin && !GSTIN.test(gstin)) return res.status(400).json({ success: false, error: 'This is not a correct GST number. It has 15 letters and digits.' });
      customer.gstin = gstin;
    }
    if (address) {
      const existingCoords = (customer.address as any)?.coordinates || { lat: 0, lng: 0 };
      let nextCoords = existingCoords;
      if (address.coordinates === null) {
        nextCoords = { lat: 0, lng: 0 };
      } else if (address.coordinates && typeof address.coordinates === 'object') {
        const latNum = Number(address.coordinates.lat);
        const lngNum = Number(address.coordinates.lng);
        if (Number.isFinite(latNum) && Number.isFinite(lngNum)) {
          nextCoords = { lat: latNum, lng: lngNum };
        }
      }
      customer.address = {
        door: address.door ?? customer.address?.door ?? '',
        building: address.building ?? customer.address?.building ?? '',
        street: address.street ?? customer.address?.street ?? '',
        landmark: address.landmark ?? (customer.address as any)?.landmark ?? '',
        area: address.area ?? customer.address?.area ?? '',
        city: address.city ?? customer.address?.city ?? '',
        state: address.state ?? customer.address?.state ?? '',
        pincode: address.pincode ?? customer.address?.pincode ?? '',
        coordinates: nextCoords,
      } as any;
    }
    if (servicePlan) {
      customer.servicePlan = {
        ...customer.servicePlan,
        ...servicePlan,
      };
    }
    if (wanConfig) {
      const before: any = (customer as any).toObject().wanConfig || {};
      const { pppoePassword, pppoePasswordEncrypted: _ignored, pppoePasswordMasked: _masked, passwordConfigured: _flag, ...plainWan } = wanConfig;
      const typedPassword = String(pppoePassword || '').trim();
      const newPassword = typedPassword && !/^[*\u2022]+$/.test(typedPassword) ? typedPassword : '';
      const vlanNumber = Number(wanConfig.vlanId);
      const nextVlanMode =
        wanConfig.vlanMode || (wanConfig.vlanEnabled === false ? 'UNTAG' : vlanNumber > 0 ? 'TAG' : before.vlanMode);
      customer.wanConfig = {
        ...before,
        ...plainWan,
        ...(wanConfig.vlanId !== undefined ? { vlanId: isValidVlanId(vlanNumber) ? vlanNumber : 0 } : {}),
        ...(newPassword ? { pppoePasswordEncrypted: Buffer.from(newPassword).toString('base64') } : {}),
        ...(nextVlanMode ? { vlanMode: nextVlanMode } : {}),
        vlanEnabled: wanConfig.vlanEnabled !== undefined ? Boolean(wanConfig.vlanEnabled) : nextVlanMode === 'TAG',
      };
      wanEdit = {
        username: String(customer.wanConfig?.pppoeUsername || '') !== String(before.pppoeUsername || ''),
        vlan: Number(customer.wanConfig?.vlanId || 0) !== Number(before.vlanId || 0) || nextVlanMode !== before.vlanMode,
        password: newPassword,
      };
    }
    if (kycDocNumber) {
      const kycObj = (customer as any).kyc || {};
      if (kycDocType) kycObj.documentType = kycDocType;
      kycObj.documentNumber = kycDocNumber;
      (customer as any).kyc = kycObj;
    }
    if (status) customer.status = status;

    await customer.save();

    if (portalPassword && String(portalPassword).trim().length >= 4) {
      let custUser = await User.findOne({
        tenantId,
        $or: [{ customerId: customer._id }, { accountNumber: customer.accountNumber }, { phone: customer.phone }],
      });
      if (!custUser) {
        custUser = new User({
          tenantId,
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
      custUser.passwordHash = await bcrypt.hash(String(portalPassword).trim(), 10);
      await custUser.save();
    }

    await recordAuditLog({
      tenantId,
      actorId: req.user!.id,
      actorEmail: req.user!.email,
      actorRole: req.user!.role,
      action: 'CUSTOMER_UPDATED',
      targetResource: 'Customer',
      targetId: customer._id.toString(),
      targetIdentifier: customer.accountNumber,
      correlationId: `cust_upd_${customer._id}_${Date.now()}`,
      afterState: customer.toObject(),
    });

    const routerUpdate =
      wanEdit && (wanEdit.username || wanEdit.vlan || wanEdit.password)
        ? await sendCustomerWanToRouter(customer, wanEdit.password, req)
        : undefined;

    return res.json({ success: true, customer, ...(routerUpdate ? { routerUpdate } : {}) });
  } catch (error: any) {
    return res.status(500).json({ success: false, error: error.message });
  }
});

/**
 * 7.2.2 Delete Customer and Unbind Attached Device
 */
operatorRouter.delete('/customers/:id', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const tenantId = new Types.ObjectId(req.tenantId);
    const { id } = req.params;

    const customer = await Customer.findOne({ _id: id, tenantId });
    if (!customer) return res.status(404).json({ success: false, error: 'Customer not found' });

    // Unbind any attached ONT device
    if (customer.assignedDeviceId) {
      await Device.findByIdAndUpdate(customer.assignedDeviceId, {
        $unset: { customerId: 1 },
        $set: { assigned: false },
      });
    }

    await Customer.deleteOne({ _id: id, tenantId });

    await recordAuditLog({
      tenantId,
      actorId: req.user!.id,
      actorEmail: req.user!.email,
      actorRole: req.user!.role,
      action: 'CUSTOMER_DELETED',
      targetResource: 'Customer',
      targetId: id,
      targetIdentifier: customer.accountNumber,
      correlationId: `cust_del_${id}_${Date.now()}`,
    });

    return res.json({ success: true, message: `Subscriber ${customer.fullName} (${customer.accountNumber}) deleted successfully.` });
  } catch (error: any) {
    return res.status(500).json({ success: false, error: error.message });
  }
});

/**
 * 7.3 Customer 360 Operations Workspace Unified View
 */
operatorRouter.get('/customers/:id/360', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const customer360 = await CustomerService.getCustomer360(req.params.id);
    return res.json({ success: true, data: customer360 });
  } catch (error: any) {
    return res.status(404).json({ success: false, error: error.message });
  }
});

/**
 * 7.4 Customer Document Upload (KYC / Installation Photos)
 */
operatorRouter.post('/customers/:id/documents', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { name, category, url, fileSizeBytes } = req.body;
    if (!name || !url) {
      return res.status(400).json({ success: false, error: 'Document name and URL are required.' });
    }

    const doc = await CustomerService.addCustomerDocument(
      req.params.id,
      { name, category: category || 'OTHER', url, fileSizeBytes },
      { id: req.user?.id || 'admin', email: req.user?.email || 'operator@isp.com', role: req.user?.role || 'operator_admin' }
    );

    return res.json({ success: true, document: doc });
  } catch (error: any) {
    return res.status(400).json({ success: false, error: error.message });
  }
});

/**
 * 7.5 Customer Document Delete
 */
operatorRouter.delete('/customers/:id/documents/:docId', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const result = await CustomerService.removeCustomerDocument(
      req.params.id,
      req.params.docId,
      { id: req.user?.id || 'admin', email: req.user?.email || 'operator@isp.com', role: req.user?.role || 'operator_admin' }
    );
    return res.json(result);
  } catch (error: any) {
    return res.status(400).json({ success: false, error: error.message });
  }
});

/**
 * 7.6 Assign Warehouse Hardware Asset to Customer
 */
operatorRouter.post('/customers/:id/assets/assign', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const asset = await CustomerService.assignCustomerAsset(
      req.params.id,
      req.body,
      { id: req.user?.id || 'admin', email: req.user?.email || 'operator@isp.com', role: req.user?.role || 'operator_admin' }
    );
    return res.json({ success: true, asset });
  } catch (error: any) {
    return res.status(400).json({ success: false, error: error.message });
  }
});

/**
 * 7.6.1 Bind / Reassign ONT Device to Customer by MAC address, Serial or ID
 */
operatorRouter.post('/customers/:id/bind-device', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const tenantId = new Types.ObjectId(req.tenantId);
    const { id } = req.params;
    const { deviceId, macAddress, serialNumber } = req.body;

    const customer = await Customer.findOne({ _id: id, tenantId });
    if (!customer) return res.status(404).json({ success: false, error: 'Customer not found' });

    let query: any = { tenantId };
    if (deviceId) {
      query._id = deviceId;
    } else if (macAddress) {
      const macRegex = exactMacRegex(String(macAddress));
      if (!macRegex) return res.status(400).json({ success: false, error: 'Enter the full 12-character MAC address.' });
      query.macAddress = macRegex;
    } else if (serialNumber) {
      query.serialNumber = new RegExp(`^${escapeRegex(String(serialNumber).trim())}$`, 'i');
    } else {
      return res.status(400).json({ success: false, error: 'Provide deviceId, macAddress, or serialNumber' });
    }

    const device = await Device.findOne(query);
    if (!device) return res.status(404).json({ success: false, error: 'ONT Device not found for given MAC/Serial' });

    // Unbind previous device bound to customer
    if (customer.assignedDeviceId && customer.assignedDeviceId.toString() !== device._id.toString()) {
      await Device.findByIdAndUpdate(customer.assignedDeviceId, {
        $unset: { customerId: 1 },
        $set: { assigned: false },
      });
    }

    // Unbind device from any prior customer
    if (device.customerId && device.customerId.toString() !== customer._id.toString()) {
      await Customer.findByIdAndUpdate(device.customerId, {
        $unset: { assignedDeviceId: 1, ontDeviceId: 1, ontSerialNumber: 1 },
      });
    }

    // Bind device to customer
    device.customerId = customer._id;
    device.assigned = true;
    const internetWan: any = ((device.wanProfiles || []) as any[]).find((p: any) =>
      (p.bearerService === 'INTERNET' || p.serviceType === 'INTERNET' || /INTERNET/i.test(p.name || '')) &&
      !p.isProtected &&
      p.serviceType !== 'TR069'
    ) || ((device.wanProfiles || []) as any[]).find((p: any) => !p.isProtected && p.serviceType !== 'TR069');
    const deviceVlan = internetWan?.vlanId || (device as any).wanVlan;
    if (deviceVlan && Number(deviceVlan) > 0) {
      if (!customer.wanConfig) customer.wanConfig = {} as any;
      customer.wanConfig.vlanId = Number(deviceVlan);
      customer.wanConfig.vlanMode = internetWan?.vlanMode === 'UNTAG' ? 'UNTAG' : 'TAG';
      customer.wanConfig.vlanEnabled = internetWan?.vlanEnabled !== false;
    } else if (customer.wanConfig?.vlanId && Number(customer.wanConfig.vlanId) > 0 && !(device as any).wanVlan) {
      (device as any).wanVlan = Number(customer.wanConfig.vlanId);
    }
    await device.save();

    customer.assignedDeviceId = device._id as any;
    if (device.pppoeUsername && !customer.wanConfig?.pppoeUsername) {
      if (!customer.wanConfig) customer.wanConfig = {} as any;
      customer.wanConfig.pppoeUsername = device.pppoeUsername;
    }
    await customer.save();

    return res.json({
      success: true,
      message: `ONT ${device.serialNumber} (MAC: ${device.macAddress || 'N/A'}) successfully bound to subscriber.`,
      device,
      customer,
    });
  } catch (error: any) {
    return res.status(500).json({ success: false, error: error.message });
  }
});

/**
 * 7.6.2 Unbind ONT Device from Customer
 */
operatorRouter.post('/customers/:id/unbind-device', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const tenantId = new Types.ObjectId(req.tenantId);
    const { id } = req.params;

    const customer = await Customer.findOne({ _id: id, tenantId });
    if (!customer) return res.status(404).json({ success: false, error: 'Customer not found' });

    if (customer.assignedDeviceId) {
      await Device.findByIdAndUpdate(customer.assignedDeviceId, {
        $unset: { customerId: 1 },
        $set: { assigned: false },
      });
      customer.assignedDeviceId = undefined as any;
      await customer.save();
    }

    return res.json({
      success: true,
      message: 'ONT device unbound from customer successfully.',
    });
  } catch (error: any) {
    return res.status(500).json({ success: false, error: error.message });
  }
});

/**
 * 7.7 Log PII / Password Unmask Audit Event
 */
operatorRouter.post('/customers/:id/unmask-audit', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { fieldName } = req.body;
    const clientIp = (req.headers['x-forwarded-for'] as string) || req.socket.remoteAddress || '127.0.0.1';
    const result = await CustomerService.logUnmaskAudit(
      req.params.id,
      fieldName || 'CREDENTIALS',
      { id: req.user?.id || 'admin', email: req.user?.email || 'operator@isp.com', role: req.user?.role || 'operator_admin' },
      clientIp
    );
    return res.json(result);
  } catch (error: any) {
    return res.status(400).json({ success: false, error: error.message });
  }
});

/**
 * 8. ONT Inventory List
 */
operatorRouter.get('/devices', async (req: AuthenticatedRequest, res: Response) => {
  try {
    if (!req.tenantId || !Types.ObjectId.isValid(req.tenantId)) {
      return res.status(403).json({ success: false, error: 'Forbidden: Valid tenant context required.' });
    }
    const tenantId = new Types.ObjectId(req.tenantId);
    await reconcileFleetLiveness(tenantId);
    const limits = await opticalLevels(tenantId);
    const { search, status, opticalStatus } = req.query;

    const query: any = { tenantId };
    if (status && status !== 'all') {
      if (status === 'unassigned') {
        query.$or = [{ customerId: null }, { customerId: { $exists: false } }];
      } else if (status === 'low_signal' || status === 'bad_power' || opticalStatus === 'critical') {
        query.$or = [
          { opticalRxPower: { $lt: limits.criticalDbm } },
          { opticalPowerDbm: { $lt: limits.criticalDbm } },
          { currentRxPowerDbm: { $lt: limits.criticalDbm } },
          { opticalStatus: { $in: ['critical', 'warning', 'loss_of_signal'] } },
        ];
      } else if (status === 'good_signal' || status === 'good_power' || opticalStatus === 'good') {
        query.$or = [
          { opticalRxPower: { $gte: limits.criticalDbm } },
          { opticalPowerDbm: { $gte: limits.criticalDbm } },
          { currentRxPowerDbm: { $gte: limits.criticalDbm } },
          { opticalStatus: 'normal', currentRxPowerDbm: { $type: 'number' } },
        ];
      } else {
        query.status = status;
      }
    } else if (opticalStatus && opticalStatus !== 'all') {
      if (opticalStatus === 'critical') {
        query.$or = [
          { opticalRxPower: { $lt: limits.criticalDbm } },
          { opticalPowerDbm: { $lt: limits.criticalDbm } },
          { currentRxPowerDbm: { $lt: limits.criticalDbm } },
          { opticalStatus: { $in: ['critical', 'warning', 'loss_of_signal'] } },
        ];
      } else if (opticalStatus === 'good' || opticalStatus === 'normal') {
        query.$or = [
          { opticalRxPower: { $gte: limits.criticalDbm } },
          { opticalPowerDbm: { $gte: limits.criticalDbm } },
          { currentRxPowerDbm: { $gte: limits.criticalDbm } },
          { opticalStatus: 'normal', currentRxPowerDbm: { $type: 'number' } },
        ];
      }
    }

    if (search) {
      const s = String(search).trim();
      if (s) {
        const escaped = s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        const searchRegex = new RegExp(escaped, 'i');

        // Look up matching subscribers by name, account number, phone, or PPPoE username
        const matchingCustomers = await Customer.find({
          tenantId,
          $or: [
            { fullName: searchRegex },
            { accountNumber: searchRegex },
            { phone: searchRegex },
            { pppoeUsername: searchRegex },
          ],
        }).select('_id').lean();
        const matchedCustIds = matchingCustomers.map((c: any) => c._id);

        const searchConditions: any[] = [
          { serialNumber: searchRegex },
          { macAddress: searchRegex },
          { ipAddress: searchRegex },
          { modelName: searchRegex },
          { manufacturer: searchRegex },
          { pppoeUsername: searchRegex },
          { wanUsername: searchRegex },
        ];

        if (matchedCustIds.length > 0) {
          searchConditions.push({ customerId: { $in: matchedCustIds } });
        }

        if (query.$or) {
          query.$and = [{ $or: query.$or }, { $or: searchConditions }];
          delete query.$or;
        } else {
          query.$or = searchConditions;
        }
      }
    }

    const page = Math.max(1, parseInt(req.query.page as string, 10) || 1);
    const limit = req.query.limit !== undefined
      ? Math.min(500, Math.max(1, parseInt(req.query.limit as string, 10) || 100))
      : 200; // Safe default limit to prevent OOM
    const skip = (page - 1) * limit;

    const [totalCount, devices] = await Promise.all([
      Device.countDocuments(query),
      Device.find(query)
        .populate('customerId', 'fullName accountNumber phone')
        .sort({ status: -1, lastInform: -1, updatedAt: -1 })
        .skip(skip)
        .limit(limit)
        .lean(),
    ]);

    const enrichedDevices = devices.map((d: any) => ({
      ...d,
      livenessInfo: buildLivenessInfo(d),
    }));

    return res.json({
      success: true,
      devices: enrichedDevices,
      totalCount,
      page,
      limit,
      totalPages: Math.ceil(totalCount / limit),
    });
  } catch (error: any) {
    return res.status(500).json({ success: false, error: error.message });
  }
});

/**
 * 8. ONT Detail View with Capabilities & Security Inspection
 */
operatorRouter.get('/devices/:id', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const tenantId = new Types.ObjectId(req.tenantId);
    const device = await Device.findOne({ _id: req.params.id, tenantId }).populate('customerId');
    if (!device) return res.status(404).json({ success: false, error: 'Device not found in tenant context' });

    // Dynamic liveness evaluation respecting PeriodicInformInterval (max(2h, 3*interval+300s))
    const livenessEval = evaluateDeviceLiveness(device);
    if (!livenessEval.isOnline && device.status === 'online') {
      device.status = 'offline';
      device.offlineReason = livenessEval.offlineReason;
      device.missedInformCount = livenessEval.missedInformCount;
      device.lastStatusChangeAt = new Date();
      await Device.updateOne(
        { _id: device._id },
        {
          $set: {
            status: 'offline',
            offlineReason: device.offlineReason,
            missedInformCount: device.missedInformCount,
            lastStatusChangeAt: device.lastStatusChangeAt,
          },
        }
      );
    } else if (livenessEval.isOnline && device.status === 'offline') {
      device.status = 'online';
      device.offlineReason = null;
      device.missedInformCount = 0;
      device.lastStatusChangeAt = new Date();
      await Device.updateOne(
        { _id: device._id },
        {
          $set: {
            status: 'online',
            offlineReason: null,
            missedInformCount: 0,
            lastStatusChangeAt: device.lastStatusChangeAt,
          },
        }
      );
    }

    const livenessInfo = buildLivenessInfo(device);
    const capabilities = await DeviceManagementService.getDeviceCapabilities(device);

    await recordAuditLog({
      tenantId,
      actorId: req.user!.id,
      actorEmail: req.user!.email,
      actorRole: req.user!.role,
      action: 'DEVICE_INSPECTED',
      targetResource: 'Device',
      targetId: device._id.toString(),
      targetIdentifier: device.serialNumber,
      correlationId: req.correlationId || `inspect_${Date.now()}`,
    });

    const devJson = typeof device.toJSON === 'function' ? device.toJSON() : device;
    return res.json({
      success: true,
      device: { ...devJson, livenessInfo },
      livenessInfo,
      capabilities,
    });
  } catch (error: any) {
    return res.status(500).json({ success: false, error: error.message });
  }
});

/**
 * 8.0 Live Poll Telemetry & Connected Devices from CPE
 */
operatorRouter.post('/devices/:id/poll-live', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const tenantId = new Types.ObjectId(req.tenantId);
    const device = await Device.findOne({ _id: req.params.id, tenantId });
    if (!device) return res.status(404).json({ success: false, error: 'Device not found in tenant context' });

    await DeviceCommand.create({
      tenantId: device.tenantId,
      deviceId: device._id,
      customerId: device.customerId,
      serialNumber: device.serialNumber,
      commandType: 'SUMMON_LIVE_POLL',
      action: 'SUMMON_LIVE_POLL',
      status: 'pending',
      queuedAt: new Date(),
    });

    if (device.serialNumber) {
      triggerGenieAcsConnectionRequest(device.serialNumber).catch(() => {});
    }

    return res.json({
      success: true,
      message: 'Real-time telemetry and connected clients discovery dispatched to CPE.',
    });
  } catch (error: any) {
    return res.status(500).json({ success: false, error: error.message });
  }
});

/**
 * 8.0.1 Dedicated ONT Inspect — Returns sanitised live telemetry + hardware.
 * NEVER returns: cwmpPassword, wifi passwords, pppoePasswordEncrypted, or JWT.
 * All telemetry fields are null when not received from TR-069; never fabricated.
 */
/**
 * 8.0.1 Dedicated ONT Inspect & Inspection — Returns sanitised live telemetry, hardware, optical history, and capabilities.
 * NEVER returns: cwmpPassword, wifi passwords, pppoePasswordEncrypted, or raw secrets.
 * All telemetry fields are null when not received from TR-069 / TR-369; never fabricated.
 */
const handleDeviceInspection = async (req: AuthenticatedRequest, res: Response) => {
  try {
    const tenantId = new Types.ObjectId(req.tenantId);
    const device = await Device.findOne({ _id: req.params.id, tenantId }).populate('customerId', 'fullName accountNumber phone email status');
    if (!device) return res.status(404).json({ success: false, error: 'Device not found in your tenant context' });

    const d = device as any;

    // Authoritative telemetry source indicator
    const hasTelemetry = d.currentRxPowerDbm != null || d.currentTxPowerDbm != null;
    const telemetrySource = d.protocol === 'TR-369' ? 'TR-369' : (hasTelemetry ? 'TR-069' : 'none');

    const internetWan = selectPrimaryInternetWan(device);
    const rawParams = d.rawParameters || {};
    const liveWifi24 = extractLiveWifiSummary(device, '2.4GHz');
    const liveWifi5g = extractLiveWifiSummary(device, '5GHz');
    const resolved5gSsid = liveWifi5g.ssid;
    const resolved5gChan = liveWifi5g.channel ?? 44;

    let allInspectClients = Array.isArray(d.connectedClients) ? [...d.connectedClients] : [];
    if (allInspectClients.length === 0 && rawParams) {
      const rawKeys = Object.keys(rawParams);
      const hostIndices = Array.from(new Set(
        rawKeys.map(k => {
          const m = k.match(/(?:LANDevice\.\d+\.Hosts\.Host|Device\.Hosts\.Host)\.(\d+)\./i);
          return m ? parseInt(m[1], 10) : null;
        }).filter((v): v is number => v !== null)
      )).sort((a, b) => a - b);

      for (const idx of hostIndices) {
        const macKey = rawKeys.find(k => new RegExp(`Hosts\\.Host\\.${idx}\\.(MACAddress|PhysAddress)$`, 'i').test(k));
        const ipKey = rawKeys.find(k => new RegExp(`Hosts\\.Host\\.${idx}\\.(IPAddress|IPv4Address\\.1\\.IPAddress)$`, 'i').test(k));
        const nameKey = rawKeys.find(k => new RegExp(`Hosts\\.Host\\.${idx}\\.(HostName|UserHostName|DeviceName)$`, 'i').test(k));
        const ifaceKey = rawKeys.find(k => new RegExp(`Hosts\\.Host\\.${idx}\\.(InterfaceType|Layer1Interface)$`, 'i').test(k));
        const rawMac = macKey ? rawParams[macKey] : null;
        const rawIp = ipKey ? rawParams[ipKey] : null;
        const rawName = nameKey ? rawParams[nameKey] : null;
        const rawIface = ifaceKey ? rawParams[ifaceKey] : null;

        if (rawMac && rawMac !== '00:00:00:00:00:00') {
          const friendly = CwmpVendorProfiles.resolveFriendlyDeviceName(rawName, rawMac, rawIface);
          allInspectClients.push({
            name: friendly,
            hostname: friendly,
            mac: rawMac.toUpperCase(),
            ip: rawIp || '192.168.0.x',
            interfaceType: rawIface || '2.4GHz',
          });
        }
      }
    }
    allInspectClients = allInspectClients.map((c: any) => {
      const friendlyName = CwmpVendorProfiles.resolveFriendlyDeviceName(c.hostname, c.mac, c.interfaceType);
      const isWireless = CwmpVendorProfiles.isWirelessClient(c.mac, friendlyName, c.interfaceType);
      let finalIface = c.interfaceType;
      if (c.interfaceType === '5GHz' || /5g/i.test(String(c.interfaceType))) {
        finalIface = '5GHz';
      } else if (isWireless) {
        finalIface = '2.4GHz';
      } else {
        finalIface = 'Ethernet';
      }
      return {
        ...c,
        hostname: friendlyName,
        interfaceType: finalIface,
      };
    });

    const wifi24InspectClients = allInspectClients.filter((c: any) =>
      c.interfaceType === '2.4GHz' || String(c.connectionType || c.interface || '').includes('2.4') ||
      (String(c.connectionType || c.interface || '').toLowerCase().includes('wi-fi') && !String(c.connectionType || c.interface || '').includes('5'))
    );
    const wifi5gInspectClients = allInspectClients.filter((c: any) =>
      c.interfaceType === '5GHz' || String(c.connectionType || c.interface || '').includes('5G') || String(c.connectionType || c.interface || '').includes('5.0') || String(c.connectionType || c.interface || '').includes('5 GHz')
    );
    const ethInspectClients = allInspectClients.filter((c: any) =>
      c.interfaceType === 'Ethernet' || String(c.connectionType || c.interface || '').toLowerCase().includes('eth') || String(c.connectionType || c.interface || '').toLowerCase().includes('lan')
    );

    const inspect = {
      hardware: {
        serialNumber: device.serialNumber ?? null,
        macAddress: device.macAddress ?? null,
        manufacturer: device.manufacturer ?? null,
        modelName: device.modelName ?? null,
        hardwareVersion: device.hardwareVersion ?? null,
        firmwareVersion: device.softwareVersion ?? null,
        protocol: device.protocol ?? 'TR-069',
        lastInform: device.lastInform ?? null,
      },
      wan: {
        wanIp: internetWan?.ipAddress ?? (device as any).ipAddress ?? null,
        externalIp: internetWan?.ipAddress ?? (device as any).externalIpAddress ?? null,
        pppoeUsername: internetWan?.pppoeUsername ?? (device as any).pppoeUsername ?? null,
        passwordConfigured: Boolean(internetWan?.pppoePasswordEncrypted || internetWan?.pppoeUsername || (device as any).pppoeUsername),
        vlanId: internetWan?.vlanId ?? (device as any).wanVlan ?? null,
        connectionType: internetWan?.connectionType ?? 'PPPoE',
        connectionStatus: internetWan?.status ?? (device.status === 'online' ? 'Connected' : 'Disconnected'),
        serviceType: internetWan?.serviceType ?? 'INTERNET',
        subnetMask: internetWan?.subnetMask ?? null,
        gateway: internetWan?.gateway ?? null,
      },
      wifi: {
        band24: {
          ssid: liveWifi24.ssid ?? device.wifi24?.ssid ?? null,
          securityMode: liveWifi24.securityMode || device.wifi24?.securityMode || null,
          channel: liveWifi24.channel ?? device.wifi24?.channel ?? null,
          bandwidthMhz: device.wifi24?.bandwidthMhz ?? null,
          enabled: liveWifi24.enabled ?? device.wifi24?.enabled ?? true,
          txPowerPercent: device.wifi24?.txPowerPercent ?? null,
          connectedClients: wifi24InspectClients.length,
        },
        band5g: {
          ssid: resolved5gSsid,
          securityMode: liveWifi5g.securityMode || device.wifi5g?.securityMode || null,
          channel: resolved5gChan,
          bandwidthMhz: device.wifi5g?.bandwidthMhz ?? null,
          enabled: liveWifi5g.enabled ?? device.wifi5g?.enabled ?? true,
          txPowerPercent: device.wifi5g?.txPowerPercent ?? null,
          connectedClients: wifi5gInspectClients.length,
        },
      },
      telemetry: {
        source: telemetrySource,
        rxPower: {
          value: d.currentRxPowerDbm ?? null,
          rawValue: d.rawParameters?.[d.opticalTelemetrySourcePath] ?? (d.currentRxPowerDbm != null ? String(d.currentRxPowerDbm) : null),
          unit: 'dBm',
          status: d.currentRxPowerDbm != null ? 'LIVE' : (d.lastParameterSyncStatus === 'FAULT_9005_OPTICAL' ? 'UNSUPPORTED' : 'NOT_RETURNED_BY_CPE'),
          sourcePath: d.opticalTelemetrySourcePath ?? null,
          lastUpdated: d.lastParameterSyncAt ?? d.lastInform ?? null,
        },
        txPower: {
          value: d.currentTxPowerDbm ?? null,
          unit: 'dBm',
          status: d.currentTxPowerDbm != null ? 'LIVE' : (d.lastParameterSyncStatus === 'FAULT_9005_OPTICAL' ? 'UNSUPPORTED' : 'NOT_RETURNED_BY_CPE'),
          sourcePath: d.opticalTelemetrySourcePath ? d.opticalTelemetrySourcePath.replace('RXPower', 'TXPower').replace('RxPower', 'TxPower') : null,
          lastUpdated: d.lastParameterSyncAt ?? d.lastInform ?? null,
        },
        biasCurrent: {
          value: d.biasCurrentMa ?? null,
          unit: 'mA',
          status: d.biasCurrentMa != null ? 'LIVE' : (d.lastParameterSyncStatus === 'FAULT_9005_OPTICAL' ? 'UNSUPPORTED' : 'NOT_RETURNED_BY_CPE'),
          sourcePath: d.opticalTelemetrySourcePath ? d.opticalTelemetrySourcePath.replace('RXPower', 'BiasCurrent').replace('RxPower', 'BiasCurrent') : null,
          lastUpdated: d.lastParameterSyncAt ?? d.lastInform ?? null,
        },
        opticalVoltage: {
          value: d.opticalVoltageV ?? null,
          unit: 'V',
          status: d.opticalVoltageV != null ? 'LIVE' : (d.lastParameterSyncStatus === 'FAULT_9005_OPTICAL' ? 'UNSUPPORTED' : 'NOT_RETURNED_BY_CPE'),
          sourcePath: d.opticalTelemetrySourcePath ? d.opticalTelemetrySourcePath.replace('RXPower', 'Voltage').replace('RxPower', 'Voltage') : null,
          lastUpdated: d.lastParameterSyncAt ?? d.lastInform ?? null,
        },
        opticalTemperature: {
          value: d.temperatureC ?? null,
          unit: '°C',
          status: d.temperatureC != null ? 'LIVE' : (d.lastParameterSyncStatus === 'FAULT_9005_OPTICAL' ? 'UNSUPPORTED' : 'NOT_RETURNED_BY_CPE'),
          sourcePath: d.opticalTelemetrySourcePath ? d.opticalTelemetrySourcePath.replace('RXPower', 'Temperature').replace('RxPower', 'Temperature') : null,
          lastUpdated: d.lastParameterSyncAt ?? d.lastInform ?? null,
        },
        rxPowerDbm: d.currentRxPowerDbm ?? null,
        txPowerDbm: d.currentTxPowerDbm ?? null,
        biasCurrentMa: d.biasCurrentMa ?? null,
        opticalVoltageV: d.opticalVoltageV ?? null,
        temperatureC: d.temperatureC ?? null,
        cpuUsagePercent: d.cpuUsagePercent ?? null,
        memoryUsagePercent: d.memoryUsagePercent ?? null,
        deltaDbm: d.opticalDelta ?? null,
        healthTrend: d.opticalHealthTrend ?? null,
        opticalStatus: d.currentRxPowerDbm == null ? (device.opticalStatus === 'loss_of_signal' ? 'loss_of_signal' : null) : device.opticalStatus ?? null,
        losStatus: d.currentRxPowerDbm != null && d.currentRxPowerDbm < -30 ? 'CRITICAL_LOS' : 'NORMAL',
        opticalAlarm: d.currentRxPowerDbm != null && d.currentRxPowerDbm < (await opticalLevels(req.tenantId)).criticalDbm ? 'HIGH_ATTENUATION_ALARM' : 'NONE',
        lanHostCount: d.lanHostCount ?? (d.connectedClients?.length || 0),
        lastUpdated: device.lastInform ?? device.updatedAt ?? new Date(),
      },
      wanProfiles: d.wanProfiles || [],
      system: {
        cpuUsagePercent: d.cpuUsagePercent ?? null,
        memoryUsagePercent: d.memoryUsagePercent ?? null,
        temperatureC: d.temperatureC ?? null,
        uptimeSeconds: d.uptimeSeconds ?? 0,
      },
      lan: {
        hostCount: connectedNow(allInspectClients).length,
        totalClients: connectedNow(allInspectClients).length,
        wifiClients: wifi24InspectClients.length + wifi5gInspectClients.length,
        wifi24Clients: wifi24InspectClients.length,
        wifi5gClients: wifi5gInspectClients.length,
        lanClients: ethInspectClients.length,
        connectedClients: allInspectClients,
      },
      capabilities: {
        editable: [
          { field: 'wifi24.ssid', label: '2.4 GHz SSID', type: 'string', minLength: 1, maxLength: 32 },
          { field: 'wifi24.password', label: '2.4 GHz Wi-Fi Password', type: 'password', minLength: 8, maxLength: 64 },
          { field: 'wifi24.channel', label: '2.4 GHz Channel', type: 'number', options: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11] },
          { field: 'wifi24.enabled', label: '2.4 GHz Wi-Fi Enabled', type: 'boolean' },
          { field: 'wifi5g.ssid', label: '5.0 GHz SSID', type: 'string', minLength: 1, maxLength: 32 },
          { field: 'wifi5g.password', label: '5.0 GHz Wi-Fi Password', type: 'password', minLength: 8, maxLength: 64 },
          { field: 'wifi5g.channel', label: '5.0 GHz Channel', type: 'number', options: [36, 40, 44, 48, 149, 153, 157, 161] },
          { field: 'wifi5g.enabled', label: '5.0 GHz Wi-Fi Enabled', type: 'boolean' },
          { field: 'pppoeUsername', label: 'WAN PPPoE Username', type: 'string' },
          { field: 'pppoePassword', label: 'WAN PPPoE Password', type: 'password' },
          { field: 'vlanId', label: 'VLAN ID', type: 'number', min: 1, max: 4094 },
        ],
        readOnly: [
          'serialNumber',
          'macAddress',
          'manufacturer',
          'modelName',
          'hardwareVersion',
          'firmwareVersion',
          'rxOpticalPower',
          'txOpticalPower',
          'biasCurrent',
          'opticalVoltage',
          'temperature',
        ],
      },
      history: d.rxPowerHistory || [],
      audit: {
        rawParameters: withoutSecrets(d.rawParameters || {}),
        lastRawInformXml: d.lastRawInformXml || null,
        lastRawGetParameterValuesResponseXml: d.lastRawGetParameterValuesResponseXml || null,
        lastParameterSyncStatus: d.lastParameterSyncStatus || (hasTelemetry ? 'SUCCESS' : 'NOT_SYNCED'),
        lastParameterSyncAt: d.lastParameterSyncAt || d.lastInform || null,
        opticalTelemetrySourcePath: d.opticalTelemetrySourcePath || null,
      },
      subscriber: device.customerId ? {
        fullName: (device.customerId as any).fullName,
        accountNumber: (device.customerId as any).accountNumber,
        phoneMasked: (device.customerId as any).phone
          ? `+91-XXXXXX${String((device.customerId as any).phone).slice(-4)}`
          : null,
        emailMasked: (device.customerId as any).email
          ? (device.customerId as any).email.replace(/(.{2})(.+)(@.+)/, '$1***$3')
          : null,
        status: (device.customerId as any).status,
        id: (device.customerId as any)._id,
      } : null,
      deviceStatus: device.status,
      assigned: device.assigned,
    };

    await recordAuditLog({
      tenantId,
      actorId: req.user!.id,
      actorEmail: req.user!.email,
      actorRole: req.user!.role,
      action: 'DEVICE_INSPECTED',
      targetResource: 'Device',
      targetId: device._id.toString(),
      targetIdentifier: device.serialNumber,
      correlationId: req.correlationId || `inspect_${Date.now()}`,
    });

    return res.json({ success: true, inspect });
  } catch (error: any) {
    return res.status(500).json({ success: false, error: error.message });
  }
};

operatorRouter.get('/devices/:id/inspect', handleDeviceInspection);
operatorRouter.get('/devices/:id/inspection', handleDeviceInspection);

/**
 * 8.0.2 Get ONT Editable Configuration
 */
operatorRouter.get('/devices/:id/configuration', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const tenantId = new Types.ObjectId(req.tenantId);
    const device = await Device.findOne({ _id: req.params.id, tenantId });
    if (!device) return res.status(404).json({ success: false, error: 'Device not found' });

    const internetWan = selectPrimaryInternetWan(device);
    const live24 = extractLiveWifiSummary(device, '2.4GHz');
    const live5g = extractLiveWifiSummary(device, '5GHz');

    return res.json({
      success: true,
      configuration: {
        wifi24: {
          ssid: live24.ssid || device.wifi24?.ssid || '',
          enabled: live24.enabled ?? device.wifi24?.enabled ?? true,
          channel: live24.channel ?? device.wifi24?.channel ?? null,
          channelAuto: device.wifi24?.channelAuto ?? true,
          bandwidthMhz: device.wifi24?.bandwidthMhz ?? null,
          securityMode: live24.securityMode || device.wifi24?.securityMode || null,
          passwordConfigured: Boolean(live24.password || device.wifi24?.password),
        },
        wifi5g: {
          ssid: live5g.ssid || device.wifi5g?.ssid || '',
          enabled: live5g.enabled ?? device.wifi5g?.enabled ?? true,
          channel: live5g.channel ?? device.wifi5g?.channel ?? null,
          channelAuto: device.wifi5g?.channelAuto ?? true,
          bandwidthMhz: device.wifi5g?.bandwidthMhz ?? null,
          securityMode: live5g.securityMode || device.wifi5g?.securityMode || null,
          passwordConfigured: Boolean(live5g.password || device.wifi5g?.password),
        },
        wan: {
          pppoeUsername: internetWan?.pppoeUsername || (device as any).pppoeUsername || '',
          vlanId: internetWan?.vlanId ?? (device as any).wanVlan ?? null,
          connectionType: internetWan?.connectionType || 'PPPoE',
          passwordConfigured: Boolean(internetWan?.pppoePasswordEncrypted || internetWan?.pppoeUsername || (device as any).pppoeUsername),
        },
      },
    });
  } catch (error: any) {
    return res.status(500).json({ success: false, error: error.message });
  }
});

/**
 * 8.0.3 Update ONT Configuration via TR-069 SetParameterValues / USP Set
 */
operatorRouter.put('/devices/:id/configuration', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const tenantId = new Types.ObjectId(req.tenantId);
    const { id } = req.params;
    const { wifi24, wifi5g, wan, ssidInstance, customSsid } = req.body;

    const device = await Device.findOne({ _id: id, tenantId });
    if (!device) return res.status(404).json({ success: false, error: 'Device not found' });

    // 1. ONLINE / OFFLINE ENFORCEMENT:
    // Only online ONTs can accept real-time configuration changes
    if (device.status !== 'online') {
      return res.status(400).json({
        success: false,
        error: 'Device Offline - configuration changes unavailable',
        code: 'DEVICE_OFFLINE',
      });
    }

    const auditChanges: Record<string, { old: any; new: any }> = {};
    const previousState = JSON.parse(
      JSON.stringify({ wifi24: (device as any).toObject().wifi24, wifi5g: (device as any).toObject().wifi5g })
    );

    // Build TR-069 Parameter Values for GenieACS NBI
    const tr069ParamValues: [string, any, string][] = [];

    if (!device.rawParameters) device.rawParameters = {};

    const rawKeys = Object.keys(device.rawParameters || {});
    const isTr181Wifi = rawKeys.some((k) => k.startsWith('Device.WiFi.')) && !rawKeys.some((k) => /WLANConfiguration\./i.test(k));
    const resolveWritableWifiPath = (inst: number, field: 'SSID' | 'Password' | 'Channel' | 'Enable'): string => {
      if (isTr181Wifi) {
        if (field === 'SSID') return `Device.WiFi.SSID.${inst}.SSID`;
        if (field === 'Enable') return `Device.WiFi.SSID.${inst}.Enable`;
        if (field === 'Channel') {
          const ref = device.rawParameters?.[`Device.WiFi.SSID.${inst}.LowerLayers`];
          const m = ref ? String(ref).match(/Radio\.(\d+)/i) : null;
          return `Device.WiFi.Radio.${m ? m[1] : inst}.Channel`;
        }
        const apIdx = CwmpVendorProfiles.resolveTr181AccessPointIndex(device.rawParameters || {}, inst);
        const existingPass = rawKeys.find((k) =>
          new RegExp(`^Device\\.WiFi\\.AccessPoint\\.${apIdx}\\.Security\\.(?:X_[A-Z0-9_-]+_)?(?:KeyPassphrase|PreSharedKey)$`, 'i').test(k)
        );
        return existingPass || `Device.WiFi.AccessPoint.${apIdx}.Security.KeyPassphrase`;
      }
      if (field === 'Password') {
        const existingPass = rawKeys.find((k) =>
          new RegExp(`WLANConfiguration\\.${inst}\\.(?:PreSharedKey\\.[01]\\.(?:X_[A-Z0-9_-]+_)?(?:KeyPassphrase|PreSharedKey)|(?:X_[A-Z0-9_-]+_)?(?:KeyPassphrase|PreSharedKey|WPAKey|WPAPsk|SharedKey)|WPA\\.PreSharedKey|WEPKey\\.1\\.WEPKey)$`, 'i').test(k)
        );
        return existingPass || `InternetGatewayDevice.LANDevice.1.WLANConfiguration.${inst}.PreSharedKey.1.KeyPassphrase`;
      }
      return `InternetGatewayDevice.LANDevice.1.WLANConfiguration.${inst}.${field}`;
    };
    const isPlainPwd = (v: unknown): v is string => {
      if (typeof v !== 'string') return false;
      const t = v.trim();
      return t.length > 0 && !/^[\*\u2022]+$/.test(t) && t !== '[REDACTED]';
    };

    // 0. Handle Specific Instance Modification (Multi-SSID, WLAN 3, 4, etc.)
    if (ssidInstance !== undefined && (customSsid || (ssidInstance === 1 && wifi24) || ((ssidInstance === 2 || ssidInstance === 5) && wifi5g))) {
      const instNum = Number(ssidInstance);
      if (instNum !== 1 && instNum !== 2 && instNum !== 5) {
        if (!device.additionalSsids) device.additionalSsids = [];
        const idx = device.additionalSsids.findIndex((s: any) => s.instance === instNum);
        const data = customSsid || wifi24 || wifi5g;
        if (data) {
          const newItem: any = {
            instance: instNum,
            ssid: data.ssid ? data.ssid.trim() : (device.additionalSsids?.[idx]?.ssid || `WLAN-${instNum}`),
            ...(isPlainPwd(data.password) ? { password: data.password } : {}),
            ...(Number(data.channel) > 0 ? { channel: Number(data.channel) } : {}),
            enabled: data.enabled !== undefined ? Boolean(data.enabled) : true,
            ...(data.securityMode ? { securityMode: data.securityMode } : {}),
            ...(Number(data.bandwidthMhz) > 0 ? { bandwidthMhz: Number(data.bandwidthMhz) } : {}),
            band: data.band || '2.4GHz',
          };
          if (idx >= 0) {
            device.additionalSsids[idx] = { ...device.additionalSsids[idx], ...newItem };
          } else {
            device.additionalSsids.push(newItem);
          }
          device.markModified('additionalSsids');

          const sVal = newItem.ssid;
          tr069ParamValues.push([resolveWritableWifiPath(instNum, 'SSID'), sVal, 'xsd:string']);

          if (isPlainPwd(data.password)) {
            tr069ParamValues.push([resolveWritableWifiPath(instNum, 'Password'), data.password, 'xsd:string']);
          }
          if (data.enabled !== undefined) {
            tr069ParamValues.push([resolveWritableWifiPath(instNum, 'Enable'), Boolean(data.enabled), 'xsd:boolean']);
          }
          if (data.channel !== undefined) {
            tr069ParamValues.push(...channelWrites(device.rawParameters || {}, resolveWritableWifiPath(instNum, 'Channel'), Number(data.channel) || 0));
          }
        }
      }
    }

    // Width and security type go to the router only where it lists such a setting. Otherwise the person is told.
    const notSent: string[] = [];
    const applyWidthAndSecurity = (band: 'wifi24' | 'wifi5g', wanted: any, inst: number) => {
      const raw = device.rawParameters || {};
      const now: any = device[band] || {};
      const width = Number(wanted.bandwidthMhz) || 0;
      if (width && width !== Number(now.bandwidthMhz)) {
        const writes = widthWrites(raw, resolveWritableWifiPath(inst, 'Channel'), width);
        if (writes) {
          tr069ParamValues.push(...writes);
          auditChanges[`${band}.bandwidthMhz`] = { old: now.bandwidthMhz, new: width };
          device[band] = { ...(now.toObject?.() || now), bandwidthMhz: width };
        } else notSent.push('channel width');
      }
      const mode = String(wanted.securityMode || '');
      if (mode && mode !== now.securityMode) {
        const ssidPath = resolveWritableWifiPath(inst, 'SSID');
        const writes = securityWrites(raw, ssidPath, isTr181Wifi ? CwmpVendorProfiles.resolveTr181AccessPointIndex(raw, inst) : null, mode);
        const already = writes && String(raw[writes[0][0]]) === writes[0][1];
        if (writes && !already) {
          tr069ParamValues.push(...writes);
          auditChanges[`${band}.securityMode`] = { old: now.securityMode, new: mode };
          device[band] = { ...((device[band] as any)?.toObject?.() || device[band]), securityMode: mode } as any;
        } else if (!writes) notSent.push('security type');
      }
    };

    // 1. Wi-Fi 2.4 GHz Changes (resolves exact CPE instance dynamically)
    const inst24 = resolveWifiInstanceForBand(device, '2.4GHz', ssidInstance);
    if (wifi24 && (ssidInstance === undefined || ssidInstance === inst24 || ssidInstance === 1)) {
      if (wifi24.ssid !== undefined && wifi24.ssid.trim()) {
        auditChanges['wifi24.ssid'] = { old: device.wifi24?.ssid, new: wifi24.ssid.trim() };
        if (!device.wifi24) device.wifi24 = {} as any;
        device.wifi24.ssid = wifi24.ssid.trim();
        const ssidPath = resolveWritableWifiPath(inst24, 'SSID');
        tr069ParamValues.push([ssidPath, wifi24.ssid.trim(), 'xsd:string']);
      }
      if (isPlainPwd(wifi24.password) && wifi24.password.trim().length >= 8) {
        auditChanges['wifi24.password'] = { old: '********', new: '********' };
        if (!device.wifi24) device.wifi24 = {} as any;
        device.wifi24.password = wifi24.password;
        const passPath = resolveWritableWifiPath(inst24, 'Password');
        tr069ParamValues.push([passPath, wifi24.password, 'xsd:string']);
      }
      if (wifi24.channel !== undefined) {
        auditChanges['wifi24.channel'] = { old: device.wifi24?.channel, new: Number(wifi24.channel) };
        if (!device.wifi24) device.wifi24 = {} as any;
        device.wifi24.channel = Number(wifi24.channel);
        tr069ParamValues.push(...channelWrites(device.rawParameters || {}, resolveWritableWifiPath(inst24, 'Channel'), Number(wifi24.channel) || 0));
      }
      if (wifi24.enabled !== undefined) {
        auditChanges['wifi24.enabled'] = { old: device.wifi24?.enabled, new: Boolean(wifi24.enabled) };
        if (!device.wifi24) device.wifi24 = {} as any;
        device.wifi24.enabled = Boolean(wifi24.enabled);
        const enPath = resolveWritableWifiPath(inst24, 'Enable');
        tr069ParamValues.push([enPath, Boolean(wifi24.enabled), 'xsd:boolean']);
      }
      applyWidthAndSecurity('wifi24', wifi24, inst24);
    }

    // 2. Wi-Fi 5.0 GHz Changes (only on verified dual-band CPEs; resolves instance dynamically)
    const devIsDualBand = CwmpVendorProfiles.detectDualBandSupport(device.rawParameters || {}, device);
    const inst5g = resolveWifiInstanceForBand(device, '5GHz', ssidInstance);
    if (wifi5g && (devIsDualBand || Boolean(wifi5g.ssid?.trim())) && (ssidInstance === undefined || ssidInstance === inst5g || ssidInstance !== 1)) {
      if (wifi5g.ssid !== undefined && wifi5g.ssid.trim()) {
        auditChanges['wifi5g.ssid'] = { old: device.wifi5g?.ssid, new: wifi5g.ssid.trim() };
        if (!device.wifi5g) device.wifi5g = {} as any;
        device.wifi5g.ssid = wifi5g.ssid.trim();
        const ssidPath = resolveWritableWifiPath(inst5g, 'SSID');
        tr069ParamValues.push([ssidPath, wifi5g.ssid.trim(), 'xsd:string']);
      }
      if (isPlainPwd(wifi5g.password) && wifi5g.password.trim().length >= 8) {
        auditChanges['wifi5g.password'] = { old: '********', new: '********' };
        if (!device.wifi5g) device.wifi5g = {} as any;
        device.wifi5g.password = wifi5g.password;
        const passPath = resolveWritableWifiPath(inst5g, 'Password');
        tr069ParamValues.push([passPath, wifi5g.password, 'xsd:string']);
      }
      if (wifi5g.channel !== undefined) {
        auditChanges['wifi5g.channel'] = { old: device.wifi5g?.channel, new: Number(wifi5g.channel) };
        if (!device.wifi5g) device.wifi5g = {} as any;
        device.wifi5g.channel = Number(wifi5g.channel);
        tr069ParamValues.push(...channelWrites(device.rawParameters || {}, resolveWritableWifiPath(inst5g, 'Channel'), Number(wifi5g.channel) || 0));
      }
      if (wifi5g.enabled !== undefined) {
        auditChanges['wifi5g.enabled'] = { old: device.wifi5g?.enabled, new: Boolean(wifi5g.enabled) };
        if (!device.wifi5g) device.wifi5g = {} as any;
        device.wifi5g.enabled = Boolean(wifi5g.enabled);
        const enPath = resolveWritableWifiPath(inst5g, 'Enable');
        tr069ParamValues.push([enPath, Boolean(wifi5g.enabled), 'xsd:boolean']);
      }
      applyWidthAndSecurity('wifi5g', wifi5g, inst5g);
    }

    device.markModified('wifi24');
    device.markModified('wifi5g');

    // 3. WAN & PPPoE Profile Changes
    if (wan) {
      if (!device.wanProfiles || device.wanProfiles.length === 0) {
        const parsedInitVlan = wan.vlanId !== undefined ? parseInt(String(wan.vlanId), 10) : undefined;
        device.wanProfiles = [{
          name: parsedInitVlan && !isNaN(parsedInitVlan) ? `2_INTERNET_R_VID_${parsedInitVlan}` : 'INTERNET_PPPoE',
          connectionType: 'PPPoE',
          ...(parsedInitVlan && !isNaN(parsedInitVlan) ? { vlanId: parsedInitVlan, vlanEnabled: true } : {}),
          serviceType: 'INTERNET',
          bearerService: 'INTERNET',
          status: 'Provisioning',
        }] as any;
      }

      const targetWan = selectPrimaryInternetWan(device) || device.wanProfiles[0];

      if (wan.pppoeUsername !== undefined && wan.pppoeUsername.trim()) {
        auditChanges['wan.pppoeUsername'] = { old: targetWan.pppoeUsername, new: wan.pppoeUsername.trim() };
        targetWan.pppoeUsername = wan.pppoeUsername.trim();
        (device as any).pppoeUsername = wan.pppoeUsername.trim();
      }
      if (isPlainPwd(wan.pppoePassword)) {
        auditChanges['wan.pppoePassword'] = { old: '********', new: '********' };
        targetWan.pppoePasswordEncrypted = wan.pppoePassword;
      }
      if (wan.vlanId !== undefined) {
        const v = parseInt(wan.vlanId, 10);
        if (!isNaN(v) && v >= 1 && v <= 4094) {
          auditChanges['wan.vlanId'] = { old: targetWan.vlanId, new: v };
          targetWan.vlanId = v;
          (device as any).wanVlan = v;
        }
      }
      device.markModified('wanProfiles');
      const wanTr069Params = await buildTr069WanParams(
        {
          ...targetWan,
          ...(wan.pppoeUsername ? { pppoeUsername: wan.pppoeUsername.trim() } : {}),
          ...(isPlainPwd(wan.pppoePassword) ? { pppoePassword: wan.pppoePassword } : { pppoePasswordEncrypted: undefined }),
          ...(wan.vlanId !== undefined ? { vlanId: Number(wan.vlanId) } : {}),
        },
        device
      );
      tr069ParamValues.push(...wanTr069Params);
    }

    const left = notSent.length ? `This router does not let us change the ${[...new Set(notSent)].join(' and ')} from here.` : '';
    if (tr069ParamValues.length === 0) {
      return res.status(422).json({ success: false, code: 'NOTHING_TO_SEND', error: left || 'There is nothing to change: the router already has these settings.' });
    }

    // An older change that is fully covered by this one is not needed any more. Everything else stays in the queue.
    await supersedeCoveredCommands(device._id, tenantId, tr069ParamValues.map((p) => p[0]));

    let commandId: any = null;
    const resolvedAction = !wifi24 && !wifi5g && wan ? 'SET_WAN_CONFIG' : 'SET_WIFI_CONFIG';

    // Queue native TR-069 DeviceCommand in MongoDB
    if (tr069ParamValues.length > 0) {
      const createdCmd = await DeviceCommand.create({
        tenantId,
        deviceId: device._id,
        customerId: device.customerId,
        action: resolvedAction,
        parameters: {
          wifi24,
          wifi5g,
          wan,
          tr069ParamValues,
        },
        previousState,
        status: 'pending',
        requestedBy: {
          userId: req.user!.id,
          role: req.user!.role,
          email: req.user!.email,
        },
        queuedAt: new Date(),
        correlationId: req.correlationId || `cmd_${Date.now()}`,
      });
      commandId = createdCmd._id;
    }

    device.pendingConfig = {
      status: 'PENDING_PUSH',
      queuedAt: new Date(),
      wifi24,
      wifi5g,
      wan,
    };

    await device.save();

    if (wan && device.wanProfiles?.length) {
      const primaryWan = selectPrimaryInternetWan(device) || device.wanProfiles[0];
      await syncCustomerWanConfig(device, primaryWan);
    }

    triggerGenieAcsConnectionRequest(device.serialNumber).catch(() => {});

    await recordAuditLog({
      tenantId,
      actorId: req.user!.id,
      actorEmail: req.user!.email,
      actorRole: req.user!.role,
      action: 'DEVICE_CONFIG_UPDATED',
      targetResource: 'Device',
      targetId: device._id.toString(),
      targetIdentifier: device.serialNumber,
      afterState: auditChanges,
      correlationId: req.correlationId || `cfg_${Date.now()}`,
    });

    return res.json({
      success: true,
      status: 'PENDING_PUSH',
      commandId,
      message: `The change is on its way to the router.${left ? ` ${left}` : ''}`,
      notSent: [...new Set(notSent)],
      pendingConfig: device.pendingConfig,
      updatedFields: Object.keys(auditChanges),
    });
  } catch (error: any) {
    return res.status(500).json({ success: false, error: error.message });
  }
});

/**
 * 8.0.2.3 Query Device Commands (Pending Updates & History)
 */
operatorRouter.get('/devices/:id/commands', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const tenantId = new Types.ObjectId(req.tenantId);
    const { id } = req.params;
    const device = await Device.findOne(getSafeDeviceQuery(id, tenantId));
    if (!device) return res.status(404).json({ success: false, error: 'Device not found' });

    const rawCommands = await DeviceCommand.find({
      deviceId: device._id,
      tenantId,
    }).sort({ queuedAt: -1 }).limit(50);

    const commands = rawCommands.map((cmd) => {
      let normalizedStatus: string = cmd.status;
      if (cmd.status === 'sent' || cmd.status === 'dispatching') normalizedStatus = 'sending';
      else if (cmd.status === 'cancelled') normalizedStatus = 'canceled';
      else if (cmd.status === 'queued') normalizedStatus = 'pending';

      return {
        _id: cmd._id,
        id: cmd._id,
        action: cmd.action,
        status: normalizedStatus,
        parameters: withoutSecrets(cmd.parameters),
        queuedAt: cmd.queuedAt || (cmd as any).createdAt,
        sentAt: cmd.sentAt,
        verifiedAt: cmd.verifiedAt,
        completedAt: cmd.completedAt,
        cwmpRequestId: cmd.cwmpRequestId,
        cwmpResponseStatus: cmd.cwmpResponseStatus,
        cwmpResponseTimestamp: cmd.cwmpResponseTimestamp,
        affectedParameterPaths: cmd.affectedParameterPaths,
        dataModel: cmd.dataModel,
        retryCount: cmd.retryCount,
        originalCommandId: cmd.originalCommandId,
        verificationResult: cmd.verificationResult,
        errorMessage: cmd.errorMessage,
        requestedBy: cmd.requestedBy,
        correlationId: cmd.correlationId,
      };
    });

    return res.json({ success: true, commands });
  } catch (error: any) {
    return res.status(500).json({ success: false, error: error.message });
  }
});

/**
 * 8.0.2.4 Query Single Device Command Status (30s Polling)
 */
operatorRouter.get('/devices/:id/commands/:commandId', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const tenantId = new Types.ObjectId(req.tenantId);
    const { id, commandId } = req.params;
    const device = await Device.findOne(getSafeDeviceQuery(id, tenantId));
    if (!device) return res.status(404).json({ success: false, error: 'Device not found' });

    const cmd = await DeviceCommand.findOne({
      _id: commandId,
      deviceId: device._id,
      tenantId,
    });
    if (!cmd) return res.status(404).json({ success: false, error: 'Command not found' });

    let normalizedStatus: string = cmd.status;
    if (cmd.status === 'sent' || cmd.status === 'dispatching') normalizedStatus = 'sending';
    else if (cmd.status === 'cancelled') normalizedStatus = 'canceled';
    else if (cmd.status === 'queued') normalizedStatus = 'pending';

    return res.json({
      success: true,
      command: {
        _id: cmd._id,
        id: cmd._id,
        action: cmd.action,
        status: normalizedStatus,
        parameters: withoutSecrets(cmd.parameters),
        queuedAt: cmd.queuedAt || (cmd as any).createdAt,
        sentAt: cmd.sentAt,
        verifiedAt: cmd.verifiedAt,
        completedAt: cmd.completedAt,
        cwmpRequestId: cmd.cwmpRequestId,
        cwmpResponseStatus: cmd.cwmpResponseStatus,
        cwmpResponseTimestamp: cmd.cwmpResponseTimestamp,
        affectedParameterPaths: cmd.affectedParameterPaths,
        dataModel: cmd.dataModel,
        retryCount: cmd.retryCount,
        originalCommandId: cmd.originalCommandId,
        verificationResult: cmd.verificationResult,
        errorMessage: cmd.errorMessage,
        faultCode: cmd.faultCode,
        faultParameter: cmd.faultParameter,
        faultString: cmd.faultString,
        retryable: cmd.retryable,
        payloadHash: cmd.payloadHash,
        requestedBy: cmd.requestedBy,
        correlationId: cmd.correlationId,
        answer: rawAnswer(cmd, device),
      },
    });
  } catch (error: any) {
    return res.status(500).json({ success: false, error: error.message });
  }
});

/**
 * 8.0.2.5 Retry Failed / Expired Command
 */
operatorRouter.post('/devices/:id/commands/:commandId/retry', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const tenantId = new Types.ObjectId(req.tenantId);
    const { id, commandId } = req.params;
    const device = await Device.findOne(getSafeDeviceQuery(id, tenantId));
    if (!device) return res.status(404).json({ success: false, error: 'Device not found' });

    if (device.status !== 'online') {
      return res.status(400).json({
        success: false,
        error: 'Device Offline - configuration changes unavailable',
        code: 'DEVICE_OFFLINE',
      });
    }

    const oldCmd = await DeviceCommand.findOne({
      _id: commandId,
      deviceId: device._id,
      tenantId,
    });
    if (!oldCmd) return res.status(404).json({ success: false, error: 'Command not found' });

    // Cancel any existing pending command for same device/action to prevent duplicates
    await DeviceCommand.updateMany(
      {
        deviceId: device._id,
        tenantId,
        action: oldCmd.action,
        status: { $in: ['pending', 'queued'] },
      },
      {
        $set: {
          status: 'canceled',
          errorMessage: 'SUPERSEDED: Replaced by manual command retry.',
          completedAt: new Date(),
        },
      }
    );

    const { sentParameters: _s, skippedParameters: _k, vlanNotSent: _v, verificationLooks: _l, addObjectAttempted: _a, allocatedSlot: _al, resolvedCpePath: _r, ...originalParams } =
      (oldCmd.parameters || {}) as any;
    let retryParams: any = { ...originalParams };
    let newPayloadHash = oldCmd.payloadHash;

    if (oldCmd.action === 'SET_WAN_CONFIG') {
      const profileData = oldCmd.parameters?.profile || oldCmd.parameters || {};
      const cleanWanParams = await buildTr069WanParams(profileData, device);
      newPayloadHash = computePayloadHash(cleanWanParams);

      // Fault 9005 identical payload protection
      if ((oldCmd.faultCode === 9005 || oldCmd.retryable === false) && oldCmd.payloadHash && newPayloadHash === oldCmd.payloadHash) {
        return res.status(400).json({
          success: false,
          error: `CPE rejected parameter path ${oldCmd.faultParameter || 'specified'}. Refresh the device parameter tree before retrying.`,
          code: 'IDENTICAL_PAYLOAD_REJECTED',
          faultCode: 9005,
          faultParameter: oldCmd.faultParameter,
        });
      }

      retryParams = {
        ...originalParams,
        tr069ParamValues: cleanWanParams,
      };
    }

    const newCmd = await DeviceCommand.create({
      tenantId,
      deviceId: device._id,
      customerId: device.customerId,
      action: oldCmd.action,
      parameters: retryParams,
      status: 'pending',
      requestedBy: {
        userId: req.user!.id,
        role: req.user!.role,
        email: req.user!.email,
      },
      queuedAt: new Date(),
      retryCount: (oldCmd.retryCount || 0) + 1,
      originalCommandId: oldCmd.originalCommandId || oldCmd._id,
      payloadHash: newPayloadHash,
      correlationId: `retry_${Date.now()}`,
    });

    await recordAuditLog({
      tenantId,
      actorId: req.user!.id,
      actorEmail: req.user!.email,
      actorRole: req.user!.role,
      action: 'DEVICE_COMMAND_RETRY',
      targetResource: 'DeviceCommand',
      targetId: newCmd._id.toString(),
      targetIdentifier: device.serialNumber,
      afterState: { retriedFrom: oldCmd._id, action: oldCmd.action },
      correlationId: newCmd.correlationId,
    });

    triggerGenieAcsConnectionRequest(device.serialNumber).catch(() => {});

    return res.json({
      success: true,
      message: `Command [${oldCmd.action}] re-queued for CPE execution.`,
      commandId: newCmd._id,
      command: newCmd,
    });
  } catch (error: any) {
    return res.status(500).json({ success: false, error: error.message });
  }
});

/**
 * 8.0.2.5.1 Refresh Parameter Tree & Regenerate Configuration (Fault 9005 Remediation)
 */
operatorRouter.post('/devices/:id/commands/:commandId/refresh-and-regenerate', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const tenantId = new Types.ObjectId(req.tenantId);
    const { id, commandId } = req.params;
    const device = await Device.findOne(getSafeDeviceQuery(id, tenantId));
    if (!device) return res.status(404).json({ success: false, error: 'Device not found' });

    const oldCmd = await DeviceCommand.findOne({
      _id: commandId,
      deviceId: device._id,
      tenantId,
    });
    if (!oldCmd) return res.status(404).json({ success: false, error: 'Command not found' });

    // Cancel old command
    oldCmd.status = 'canceled';
    oldCmd.errorMessage = 'SUPERSEDED: Discarded for live parameter tree discovery and configuration regeneration.';
    oldCmd.completedAt = new Date();
    await oldCmd.save();

    // Queue fresh live WAN tree discovery
    const gpnCmd = await DeviceCommand.create({
      tenantId,
      deviceId: device._id,
      customerId: device.customerId,
      action: 'GET_PARAMETER_NAMES',
      parameters: {
        parameterPath: 'InternetGatewayDevice.WANDevice.1.WANConnectionDevice.',
        nextLevel: 0,
      },
      status: 'pending',
      requestedBy: {
        userId: req.user!.id,
        role: req.user!.role,
        email: req.user!.email,
      },
      queuedAt: new Date(),
      correlationId: `gpn_refresh_${Date.now()}`,
    });

    triggerGenieAcsConnectionRequest(device.serialNumber).catch(() => {});

    return res.json({
      success: true,
      message: 'Parameter tree discovery queued. Configuration will be regenerated from the live CPE tree.',
      discoveryCommandId: gpnCmd._id,
    });
  } catch (error: any) {
    return res.status(500).json({ success: false, error: error.message });
  }
});

/**
 * 8.0.2.6 Cancel Pending Command
 */
operatorRouter.post('/devices/:id/commands/:commandId/cancel', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const tenantId = new Types.ObjectId(req.tenantId);
    const { id, commandId } = req.params;
    const device = await Device.findOne(getSafeDeviceQuery(id, tenantId));
    if (!device) return res.status(404).json({ success: false, error: 'Device not found' });

    const cmd = await DeviceCommand.findOne({
      _id: commandId,
      deviceId: device._id,
      tenantId,
    });
    if (!cmd) return res.status(404).json({ success: false, error: 'Command not found' });

    if (cmd.status === 'success' || cmd.status === 'failed') {
      return res.status(400).json({ success: false, error: `Cannot cancel a command that is already ${cmd.status}.` });
    }

    cmd.status = 'canceled';
    cmd.errorMessage = 'Manually canceled by operator.';
    cmd.completedAt = new Date();
    await cmd.save();

    await recordAuditLog({
      tenantId,
      actorId: req.user!.id,
      actorEmail: req.user!.email,
      actorRole: req.user!.role,
      action: 'DEVICE_COMMAND_CANCELED',
      targetResource: 'DeviceCommand',
      targetId: cmd._id.toString(),
      targetIdentifier: device.serialNumber,
      afterState: { canceledCommandId: cmd._id, action: cmd.action },
      correlationId: `cancel_${Date.now()}`,
    });

    return res.json({
      success: true,
      message: `Command [${cmd.action}] successfully canceled.`,
    });
  } catch (error: any) {
    return res.status(500).json({ success: false, error: error.message });
  }
});

/**
 * 8.0.2.1 Add New Additional Wireless SSID (Multi-SSID)
 */
operatorRouter.post('/devices/:id/wifi/ssid', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const tenantId = new Types.ObjectId(req.tenantId);
    const { id } = req.params;
    const ssid = String(req.body?.ssid || '').trim();
    const password = String(req.body?.password || '');
    const band = req.body?.band === '5GHz' ? '5GHz' : '2.4GHz';
    if (!ssid || Buffer.byteLength(ssid) > 32) return res.status(400).json({ success: false, error: 'Enter a Wi-Fi name of up to 32 letters.' });
    if (password.length < 8 || password.length > 63) return res.status(400).json({ success: false, error: 'The Wi-Fi password needs 8 to 63 characters.' });

    const device = await Device.findOne(getSafeDeviceQuery(id, tenantId));
    if (!device) return res.status(404).json({ success: false, error: 'Device not found' });

    const raw = device.rawParameters || {};
    const slot = freeSlot(raw, band);
    if (!slot) {
      return res.status(422).json({ success: false, code: 'NO_FREE_WIFI_NAME', error: `This router has no free ${band === '5GHz' ? '5 GHz' : '2.4 GHz'} Wi-Fi name. Switch off one that is not needed, or use the other band.` });
    }
    const newSsidObj = { instance: slot.instance, band, ssid, password, enabled: true, securityMode: 'WPA2-PSK' };
    await DeviceCommand.create({
      tenantId,
      deviceId: device._id,
      customerId: device.customerId,
      action: 'SET_WIFI_CONFIG',
      parameters: { ssidObj: newSsidObj, tr069ParamValues: slotWrites(raw, slot, ssid, password) },
      status: 'queued',
      requestedBy: {
        userId: Types.ObjectId.isValid(req.user!.id) ? new Types.ObjectId(req.user!.id) : new Types.ObjectId(),
        role: req.user!.role,
        email: req.user!.email,
      },
      queuedAt: new Date(),
      correlationId: req.correlationId || `wifi_add_${Date.now()}`,
    });
    device.additionalSsids = [...(device.additionalSsids || []).filter((x: any) => x.instance !== slot.instance), newSsidObj] as any;
    device.markModified('additionalSsids');
    await device.save();
    triggerGenieAcsConnectionRequest(device.serialNumber).catch(() => {});

    return res.json({
      success: true,
      message: `Wi-Fi name "${ssid}" was sent to the router.`,
      ssid: newSsidObj,
      additionalSsids: device.additionalSsids,
    });
  } catch (error: any) {
    return res.status(500).json({ success: false, error: error.message });
  }
});

/**
 * 8.0.2.2 Delete / Disable Additional Wireless SSID
 */
operatorRouter.delete('/devices/:id/wifi/ssid/:instance', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const tenantId = new Types.ObjectId(req.tenantId);
    const { id, instance } = req.params;
    const instNum = parseInt(instance, 10);

    const device = await Device.findOne(getSafeDeviceQuery(id, tenantId));
    if (!device) return res.status(404).json({ success: false, error: 'Device not found' });

    const slots = wifiSlots(device.rawParameters || {});
    const slot = slots.find((x) => x.instance === instNum);
    if (!slot) return res.status(404).json({ success: false, error: 'This Wi-Fi name is not on the router.' });
    if (slots.find((x) => x.band === slot.band)?.instance === instNum) {
      return res.status(409).json({ success: false, error: "This is the customer's main Wi-Fi. It cannot be removed here." });
    }
    await DeviceCommand.create({
      tenantId,
      deviceId: device._id,
      customerId: device.customerId,
      action: 'SET_WIFI_CONFIG',
      parameters: { tr069ParamValues: [[`${slot.base}Enable`, false, 'xsd:boolean']] },
      status: 'queued',
      requestedBy: {
        userId: Types.ObjectId.isValid(req.user!.id) ? new Types.ObjectId(req.user!.id) : new Types.ObjectId(),
        role: req.user!.role,
        email: req.user!.email,
      },
      queuedAt: new Date(),
      correlationId: req.correlationId || `wifi_del_${Date.now()}`,
    });
    device.additionalSsids = (device.additionalSsids || []).filter((x: any) => x.instance !== instNum) as any;
    device.markModified('additionalSsids');
    await device.save();
    triggerGenieAcsConnectionRequest(device.serialNumber).catch(() => {});

    return res.json({
      success: true,
      message: 'The Wi-Fi name is being switched off on the router.',
      additionalSsids: device.additionalSsids,
    });
  } catch (error: any) {
    return res.status(500).json({ success: false, error: error.message });
  }
});

/**
 * Helper to build TR-069 Parameter values for WAN profile provisioning
 */
export async function buildTr069WanParams(profile: any, device: any): Promise<Array<[string, any, string]>> {
  const params: Array<[string, any, string]> = [];
  const modelUpper = String(device?.modelName || '').toUpperCase();
  const raw = device?.rawParameters || {};
  const rawKeys = Object.keys(raw);
  const isTr181 = modelUpper.includes('TR181') || modelUpper.includes('DEVICE2') || rawKeys.some(k => k.startsWith('Device.PPP.') || k.startsWith('Device.Ethernet.VLANTermination.'));

  if (isTr181) {
    // Broadband Forum TR-181 Issue 2 Data Model — resolve actual instance indices when cpeObjectPath or rawParameters specifies them
    const pppMatch = String(profile?.cpeObjectPath || '').match(/Device\.PPP\.Interface\.(\d+)/i);
    const ipMatch = String(profile?.cpeObjectPath || '').match(/Device\.IP\.Interface\.(\d+)/i);
    const pppIdx = pppMatch ? pppMatch[1] : '1';
    let ipIdx = ipMatch ? ipMatch[1] : '1';
    if (!ipMatch && pppMatch) {
      const linkedIpKey = rawKeys.find((k) => /^Device\.IP\.Interface\.\d+\.LowerLayers$/i.test(k) && String(raw[k] || '').includes(`Device.PPP.Interface.${pppIdx}`));
      if (linkedIpKey) {
        const m = linkedIpKey.match(/Device\.IP\.Interface\.(\d+)/i);
        if (m) ipIdx = m[1];
      }
    }
    const lowerRef = String(raw[`Device.PPP.Interface.${pppIdx}.LowerLayers`] || raw[`Device.IP.Interface.${ipIdx}.LowerLayers`] || '');
    const vlanTermMatch = lowerRef.match(/Device\.Ethernet\.VLANTermination\.(\d+)/i);
    // Never take over a VLAN object that another connection (for example the management one) sits on.
    const vlanObjects = new Set(rawKeys.map((k) => k.match(/^Device\.Ethernet\.VLANTermination\.(\d+)\./i)?.[1]).filter(Boolean) as string[]);
    const vlanInUse = (idx: string) =>
      rawKeys.some((k) => /\.LowerLayers$/i.test(k) && new RegExp(`Device\\.Ethernet\\.VLANTermination\\.${idx}(?!\\d)`, 'i').test(String(raw[k] || '')));
    const vlanIdx = vlanTermMatch ? vlanTermMatch[1] : vlanObjects.size === 0 ? '1' : [...vlanObjects].find((i) => !vlanInUse(i));
    const isUntag = profile.vlanMode === 'UNTAG' || profile.vlanMode === 'TRANSPARENT' || profile.vlanEnabled === false;

    if (profile.enableWan !== undefined) {
      params.push([`Device.IP.Interface.${ipIdx}.Enable`, Boolean(profile.enableWan), 'xsd:boolean']);
      if (profile.connectionType === 'PPPoE' || profile.linkMode === 'PPP') {
        params.push([`Device.PPP.Interface.${pppIdx}.Enable`, Boolean(profile.enableWan), 'xsd:boolean']);
      }
    }
    if (profile.connectionType === 'PPPoE' || profile.linkMode === 'PPP') {
      const uName = profile.pppoeUsername || profile.username;
      if (uName) {
        params.push([`Device.PPP.Interface.${pppIdx}.Username`, String(uName), 'xsd:string']);
      }
      const pass = decodeWanSecret(profile.pppoePassword || profile.pppoePasswordEncrypted || profile.password);
      if (pass) {
        params.push([`Device.PPP.Interface.${pppIdx}.Password`, String(pass), 'xsd:string']);
      }
      if (profile.acName) {
        params.push([`Device.PPP.Interface.${pppIdx}.PPPoE.ACName`, String(profile.acName), 'xsd:string']);
      }
      if (profile.serviceName) {
        params.push([`Device.PPP.Interface.${pppIdx}.PPPoE.ServiceName`, String(profile.serviceName), 'xsd:string']);
      }
      if (profile.idleTimeSeconds !== undefined) {
        params.push([`Device.PPP.Interface.${pppIdx}.IdleDisconnectTime`, Number(profile.idleTimeSeconds), 'xsd:unsignedInt']);
      }
    } else if (profile.connectionType === 'Static' && profile.ipAddress) {
      params.push([`Device.IP.Interface.${ipIdx}.IPv4Address.1.Enable`, true, 'xsd:boolean']);
      params.push([`Device.IP.Interface.${ipIdx}.IPv4Address.1.IPAddress`, String(profile.ipAddress), 'xsd:string']);
      if (profile.subnetMask) {
        params.push([`Device.IP.Interface.${ipIdx}.IPv4Address.1.SubnetMask`, String(profile.subnetMask), 'xsd:string']);
      }
    } else if (profile.connectionType === 'IPoE_DHCP') {
      params.push([`Device.DHCPv4.Client.1.Enable`, true, 'xsd:boolean']);
    }
    if (!isUntag && Number(profile.vlanId) > 0 && !vlanIdx) {
      console.warn(`[TR-181] ${device?.serialNumber || 'router'}: every VLAN object is used by another connection, so the VLAN was not sent.`);
    }
    if (isUntag && vlanTermMatch) {
      // Take the connection off the VLAN object and put it straight on the link below it
      const below = String(raw[`Device.Ethernet.VLANTermination.${vlanTermMatch[1]}.LowerLayers`] || '');
      const isPpp = profile.connectionType === 'PPPoE' || profile.linkMode === 'PPP';
      if (below) params.push([isPpp ? `Device.PPP.Interface.${pppIdx}.LowerLayers` : `Device.IP.Interface.${ipIdx}.LowerLayers`, below, 'xsd:string']);
    }
    if (!isUntag && Number(profile.vlanId) > 0 && vlanIdx) {
      params.push([`Device.Ethernet.VLANTermination.${vlanIdx}.Enable`, true, 'xsd:boolean']);
      params.push([`Device.Ethernet.VLANTermination.${vlanIdx}.VLANID`, Number(profile.vlanId), 'xsd:unsignedInt']);
      params.push([`Device.Ethernet.VLANTermination.${vlanIdx}.LowerLayers`, String(raw[`Device.Ethernet.VLANTermination.${vlanIdx}.LowerLayers`] || 'Device.Ethernet.Link.1'), 'xsd:string']);
      if (profile.connectionType === 'PPPoE' || profile.linkMode === 'PPP') {
        params.push([`Device.PPP.Interface.${pppIdx}.LowerLayers`, `Device.Ethernet.VLANTermination.${vlanIdx}`, 'xsd:string']);
      } else {
        params.push([`Device.IP.Interface.${ipIdx}.LowerLayers`, `Device.Ethernet.VLANTermination.${vlanIdx}`, 'xsd:string']);
      }
      if (profile.vlanPriority8021p !== undefined) {
        params.push([`Device.Ethernet.VLANTermination.${vlanIdx}.VLANPriority`, Number(profile.vlanPriority8021p), 'xsd:unsignedInt']);
      }
    }
    if (profile.mtu) {
      params.push([`Device.IP.Interface.${ipIdx}.MaxMTUSize`, Number(profile.mtu), 'xsd:unsignedInt']);
    }
    if (profile.natEnabled !== undefined) {
      params.push([`Device.NAT.InterfaceSetting.1.Enable`, Boolean(profile.natEnabled), 'xsd:boolean']);
    }
  } else {
    // Dynamic TR-098 WAN Provisioning with live tree discovery and validation
    const dynamicResult = await buildDynamicTr098WanParams(profile, device, device?.rawParameters);
    params.push(...dynamicResult.params);
  }

  return params;
}

function decodeWanSecret(val: any): string {
  if (!val || typeof val !== 'string') return '';
  const t = val.trim();
  if (!t || /^[\*\u2022]+$/.test(t)) return '';
  if (/^[A-Za-z0-9+/]+={1,2}$/.test(t) || (/^[A-Za-z0-9+/]{8,}$/.test(t) && t.length % 4 === 0)) {
    try {
      const dec = Buffer.from(t, 'base64').toString('utf8');
      if (
        dec &&
        /^[\x20-\x7E]+$/.test(dec) &&
        Buffer.from(dec, 'utf8').toString('base64').replace(/=+$/, '') === t.replace(/=+$/, '') &&
        (t.endsWith('=') || /[^A-Za-z0-9]/.test(dec))
      ) {
        return dec;
      }
    } catch {}
  }
  return t;
}

function detectDeviceHardwareLanPorts(device: any, rawParams: Record<string, any> = {}) {
  const keys = Object.keys(rawParams || {});
  const numEntriesRaw =
    rawParams['InternetGatewayDevice.LANDevice.1.LANEthernetInterfaceNumberOfEntries'] ??
    rawParams['Device.Ethernet.InterfaceNumberOfEntries'];
  const numEntriesParsed = numEntriesRaw !== undefined && numEntriesRaw !== '' ? parseInt(String(numEntriesRaw), 10) : NaN;

  const detectedIndices = new Set<number>();
  for (const k of keys) {
    const m = k.match(/LANDevice\.\d+\.LANEthernetInterfaceConfig\.(\d+)\.(Status|MACAddress|Enable|MaxBitRate)$/i);
    if (m) {
      const idx = parseInt(m[1], 10);
      if (idx >= 1 && idx <= 8) detectedIndices.add(idx);
    }
  }
  if (detectedIndices.size === 0) {
    for (const k of keys) {
      const m = k.match(/^Device\.Ethernet\.Interface\.(\d+)\.(Status|MACAddress|Enable|MaxBitRate)$/i);
      if (m) {
        const up = String(rawParams[`Device.Ethernet.Interface.${m[1]}.Upstream`] || '').toLowerCase();
        const nm = String(rawParams[`Device.Ethernet.Interface.${m[1]}.Name`] || '').toUpperCase();
        if (up === 'true' || up === '1' || /PON|WAN|VEIP/i.test(nm)) continue;
        const idx = parseInt(m[1], 10);
        if (idx >= 1 && idx <= 8) detectedIndices.add(idx);
      }
    }
  }

  const maxIdx = detectedIndices.size > 0 ? Math.max(...Array.from(detectedIndices)) : 0;
  const modelSig = `${device?.manufacturer || ''} ${device?.modelName || ''}`;
  const is2PortRegex = /4410|PLATINUM[-_ ]?4410|GX[-_ ]?4410|EARTH|SY[-_ ]?GPON[-_ ]?1010|SY[-_ ]?GPON[-_ ]?1110|SY[-_ ]?GPON[-_ ]?2010|ST[-_ ]?1001|HG323|2[-_ ]?PORT|2GE|1GE\+1FE/i.test(modelSig);

  // Authoritative order: TR-098 LANEthernetInterfaceNumberOfEntries -> known 2-port hardware -> discovered interface count -> fallback 4
  const lanPortCount =
    !isNaN(numEntriesParsed) && numEntriesParsed >= 1 && numEntriesParsed <= 8
      ? numEntriesParsed
      : is2PortRegex
      ? 2
      : maxIdx === 1 || maxIdx === 2
      ? 2
      : maxIdx >= 3 && maxIdx <= 8
      ? (maxIdx <= 4 ? 4 : maxIdx)
      : 4;
  const is2PortModel = lanPortCount <= 2;

  const availableLanPorts = Array.from({ length: lanPortCount }, (_, i) => {
    const n = i + 1;
    const bitRate = String(rawParams[`InternetGatewayDevice.LANDevice.1.LANEthernetInterfaceConfig.${n}.MaxBitRate`] || '');
    const isGe = bitRate.includes('1000') || (is2PortModel ? n === 1 : true);
    const label = is2PortModel
      ? n === 1
        ? 'LAN 1 (GE)'
        : 'LAN 2 (FE)'
      : isGe && n === 1
      ? 'LAN 1 (GE)'
      : `LAN ${n}`;
    return { id: `LAN${n}`, label };
  });

  return { lanPortCount, is2PortModel, availableLanPorts };
}

function normalizeLanPortBindings(
  rawBindings: any[] | undefined,
  lanPortCount: number,
  isManagement: boolean
): string[] {
  if (isManagement) return [];
  const validSet = new Set(Array.from({ length: lanPortCount }, (_, i) => `LAN${i + 1}`));
  const mapped: string[] = [];
  for (const item of Array.isArray(rawBindings) ? rawBindings : []) {
    const u = String(item || '').toUpperCase().replace(/\s+/g, '');
    let norm = u;
    if (u === 'FE' || u === 'ETH1') norm = 'LAN1';
    else if (u === 'GE' || u === 'ETH2') norm = 'LAN2';
    else if (/^ETH(\d+)$/.test(u)) norm = u.replace('ETH', 'LAN');
    if (validSet.has(norm) && !mapped.includes(norm)) {
      mapped.push(norm);
    }
  }
  return mapped;
}

function formatHydratedWanProfile(
  p: any,
  idx: number,
  ctx: {
    device: any;
    raw: Record<string, any>;
    customer: any;
    primaryWanRef: any;
    lanCaps: { lanPortCount: number; is2PortModel: boolean };
    fallbackUser?: string;
    fallbackPass?: string;
    wan1LiveName?: string;
    wan2LiveName?: string;
    wan2LiveUser?: string;
    wan2LiveIp?: string;
    wan1LiveIp?: string;
  }
) {
  const { device, raw, customer, primaryWanRef, lanCaps } = ctx;
  const wanSlotMatch = (p.cpeObjectPath || '').match(/WANDevice\.(\d+)\.WANConnectionDevice\.(\d+)\./i);
  const slotMatch = (p.cpeObjectPath || '').match(/WANConnectionDevice\.(\d+)\./i);
  const wanDevNum = wanSlotMatch ? wanSlotMatch[1] : '1';
  const slotNum = wanSlotMatch ? wanSlotMatch[2] : slotMatch ? slotMatch[1] : (idx === 0 ? '1' : idx === 1 ? '2' : String(idx + 1));
  const prefix = p.cpeObjectPath ? String(p.cpeObjectPath).replace(/\.$/, '') : '';
  const slotPrefix = `InternetGatewayDevice.WANDevice.${wanDevNum}.WANConnectionDevice.${slotNum}`;

  const rawSvcList =
    (prefix
      ? raw[`${prefix}.X_CT-COM_ServiceList`] ||
        raw[`${prefix}.X_CT_COM_ServiceList`] ||
        raw[`${prefix}.X_HW_SERVICELIST`] ||
        raw[`${prefix}.ServiceList`]
      : '') ||
    p.serviceType ||
    p.bearerService ||
    '';
  const combinedSvcUpper = `${p.name || ''} ${rawSvcList}`.toUpperCase();
  const isManagement =
    /TR069|MGMT/.test(combinedSvcUpper) &&
    !/INTERNET|VOIP|VOICE|IPTV/.test(combinedSvcUpper) &&
    p.connectionType !== 'PPPoE' &&
    p.linkMode !== 'PPP';
  const isVoice = /VOIP|VOICE/.test(combinedSvcUpper) && !/INTERNET/.test(combinedSvcUpper);
  const isPppoe =
    !isManagement &&
    !isVoice &&
    (p.connectionType === 'PPPoE' || p.linkMode === 'PPP' || /WANPPPConnection/i.test(prefix) || Boolean(p.pppoeUsername));
  const resolvedBearer = rawSvcList
    ? String(rawSvcList).toUpperCase().replace(/\bVOIP\b/g, 'VOICE').replace(/\s+/g, '')
    : isManagement
    ? 'TR069'
    : isVoice
    ? 'VOICE'
    : 'INTERNET';

  const liveCpeName =
    (prefix ? raw[`${prefix}.Name`] : undefined) ||
    raw[`${slotPrefix}.WANPPPConnection.1.Name`] ||
    raw[`${slotPrefix}.WANIPConnection.1.Name`];
  let canonicalName = liveCpeName || p.name;
  if (!canonicalName || canonicalName === '1_OTHER_IP' || canonicalName === '2_INTERNET_R') {
    canonicalName = isManagement ? (ctx.wan1LiveName || 'TR069') : (ctx.wan2LiveName || 'INTERNET_PPPoE');
  }

  const slotLiveUser =
    (prefix ? raw[`${prefix}.Username`] : undefined) ||
    raw[`${slotPrefix}.WANPPPConnection.1.Username`] ||
    '';
  const slotLiveIp =
    (prefix ? raw[`${prefix}.ExternalIPAddress`] || raw[`${prefix}.RemoteIPAddress`] : undefined) ||
    raw[`${slotPrefix}.WANPPPConnection.1.ExternalIPAddress`] ||
    raw[`${slotPrefix}.WANIPConnection.1.ExternalIPAddress`] ||
    '';

  // What the router reports always wins. A saved value is shown only when the router reports nothing, and is labelled so.
  const routerVlan = readRouterVlan(prefix || `${slotPrefix}.${isPppoe ? 'WANPPPConnection' : 'WANIPConnection'}.1`, raw);
  const savedVlan = isValidVlanId(p.vlanId) && p.vlanMode !== 'UNTAG' && p.vlanMode !== 'TRANSPARENT' ? Number(p.vlanId) : undefined;
  const resolvedVlanId: number | undefined = routerVlan.reported ? routerVlan.vlanId : savedVlan;
  const vlanSource: 'router' | 'saved' | 'unknown' = routerVlan.reported ? 'router' : savedVlan || p.vlanMode === 'UNTAG' ? 'saved' : 'unknown';

  const liveConnType =
    (prefix ? raw[`${prefix}.ConnectionType`] : undefined) ||
    raw[`${slotPrefix}.WANIPConnection.1.ConnectionType`] ||
    raw[`${slotPrefix}.WANPPPConnection.1.ConnectionType`] ||
    p.connectionType ||
    '';
  const liveAddressing =
    (prefix ? raw[`${prefix}.AddressingType`] : undefined) ||
    raw[`${slotPrefix}.WANIPConnection.1.AddressingType`] ||
    p.ipAssignment ||
    '';
  const isLiveBridged = liveConnType === 'IP_Bridged' || p.connectionType === 'Bridge' || p.mode === 'Bridge' || /bridge/i.test(canonicalName);
  const resolvedMode = isLiveBridged ? 'Bridge' : 'Route';

  const isTagMode = routerVlan.reported ? routerVlan.mode === 'TAG' : Boolean(resolvedVlanId);

  const isPrimaryProfile = Boolean(
    primaryWanRef &&
      ((p._id && String(p._id) === String(primaryWanRef._id)) ||
        (p.cpeObjectPath && p.cpeObjectPath === primaryWanRef.cpeObjectPath) ||
        p.name === primaryWanRef.name)
  );
  const resolvedPppUser = isManagement
    ? ''
    : slotLiveUser || p.pppoeUsername || (isPrimaryProfile ? (ctx.wan2LiveUser || ctx.fallbackUser || '') : '');

  const slotLiveGateway =
    (prefix ? raw[`${prefix}.DefaultGateway`] : undefined) ||
    raw[`${slotPrefix}.WANPPPConnection.1.DefaultGateway`] ||
    raw[`${slotPrefix}.WANIPConnection.1.DefaultGateway`] ||
    '';
  const slotLiveMask =
    (prefix ? raw[`${prefix}.SubnetMask`] : undefined) ||
    raw[`${slotPrefix}.WANPPPConnection.1.SubnetMask`] ||
    raw[`${slotPrefix}.WANIPConnection.1.SubnetMask`] ||
    '';
  const slotLiveDns =
    (prefix ? raw[`${prefix}.DNSServers`] : undefined) ||
    raw[`${slotPrefix}.WANPPPConnection.1.DNSServers`] ||
    raw[`${slotPrefix}.WANIPConnection.1.DNSServers`] ||
    '';
  const slotLiveMtu =
    (prefix ? raw[`${prefix}.MaxMTUSize`] : undefined) ||
    raw[`${slotPrefix}.WANPPPConnection.1.MaxMTUSize`] ||
    raw[`${slotPrefix}.WANIPConnection.1.MaxMTUSize`] ||
    '';
  const dnsParts = String(slotLiveDns || '').split(',').map((s) => s.trim()).filter(Boolean);
  const resolvedPrimaryDns = dnsParts[0] || p.primaryDns || '';
  const resolvedSecondaryDns = dnsParts[1] || p.secondaryDns || '';
  const parsedMtu = slotLiveMtu ? parseInt(String(slotLiveMtu), 10) : NaN;

  // Dynamic LAN port & SSID bindings from live router parameter X_CT-COM_LanInterface if present
  const rawLanIntf = prefix
    ? raw[`${prefix}.X_CT-COM_LanInterface`] || raw[`${prefix}.X_CT_COM_LanInterface`] || ''
    : '';
  const liveLanBindings: string[] = [];
  const liveSsidBindings: string[] = [];
  if (rawLanIntf) {
    for (const seg of String(rawLanIntf).split(',')) {
      const lm = seg.match(/LANEthernetInterfaceConfig\.(\d+)/i);
      if (lm) liveLanBindings.push(`LAN${lm[1]}`);
      const wm = seg.match(/WLANConfiguration\.(\d+)/i);
      if (wm) liveSsidBindings.push(`SSID${wm[1]}`);
    }
  }

  const normalizedDbLan = normalizeLanPortBindings(p.lanPortBindings, lanCaps.lanPortCount, isManagement);
  const resolvedLanBindings = isManagement
    ? []
    : liveLanBindings.length > 0
    ? normalizeLanPortBindings(liveLanBindings, lanCaps.lanPortCount, false)
    : normalizedDbLan.length > 0
    ? normalizedDbLan
    : Array.from({ length: Math.min(2, lanCaps.lanPortCount) }, (_, i) => `LAN${i + 1}`);

  const resolvedSsidBindings = isManagement
    ? []
    : liveSsidBindings.length > 0
    ? Array.from(new Set(liveSsidBindings))
    : Array.isArray(p.ssidBindings) && p.ssidBindings.length > 0
    ? p.ssidBindings
    : ['SSID1'];

  // Decrypt / extract PPPoE password cleanly from DB profile, live CPE params, or assigned customer
  const slotPassKeys = prefix
    ? [
        raw[`${prefix}.Password`],
        raw[`${prefix}.X_CT-COM_Password`],
        raw[`${prefix}.X_HW_Password`],
      ]
    : [];
  const rawPassCandidates = [
    p.pppoePassword,
    p.pppoePasswordEncrypted,
    ...slotPassKeys,
    isPrimaryProfile ? ctx.fallbackPass : '',
    isPrimaryProfile ? (customer as any)?.wanConfig?.pppoePasswordEncrypted : '',
    isPrimaryProfile ? (customer as any)?.wanConfig?.pppoePassword : '',
  ];
  let resolvedPlainPass = '';
  if (!isManagement) {
    for (const cand of rawPassCandidates) {
      const dec = decodeWanSecret(cand);
      if (dec) {
        resolvedPlainPass = dec;
        break;
      }
    }
  }

  const resolvedIpAssignment: 'DHCP' | 'Static' = isPppoe
    ? 'DHCP'
    : /static/i.test(String(liveAddressing || '')) || p.connectionType === 'Static'
    ? 'Static'
    : 'DHCP';
  const resolvedConnectionType: 'PPPoE' | 'IPoE_DHCP' | 'Static' | 'Bridge' = isPppoe
    ? 'PPPoE'
    : isLiveBridged
    ? 'Bridge'
    : resolvedIpAssignment === 'Static'
    ? 'Static'
    : 'IPoE_DHCP';

  const resolvedIp = isManagement
    ? slotLiveIp && slotLiveIp !== '0.0.0.0'
      ? slotLiveIp
      : p.ipAddress || ctx.wan1LiveIp || null
    : (slotLiveIp && slotLiveIp !== '0.0.0.0' ? slotLiveIp : null) ||
      p.ipAddress ||
      (isPrimaryProfile ? ctx.wan2LiveIp : null) ||
      null;

  const isDisabledSlot = p.enableWan === false || raw[`${prefix}.Enable`] === '0' || raw[`${prefix}.Enable`] === false || String(raw[`${prefix}.Enable`] || '').toLowerCase() === 'false';
  const liveStatusRaw = prefix ? raw[`${prefix}.ConnectionStatus`] : undefined;
  const rawStStr = String(liveStatusRaw || '').trim();
  const isDisconnectedRaw = /dis|unconfigured|standby|down|dormant/i.test(rawStStr);
  const isConnectedRaw = /connected/i.test(rawStStr) && !/dis/i.test(rawStStr);
  const resolvedStatus: 'Connected' | 'Disconnected' | 'Connecting' | 'Provisioning' = isDisabledSlot
    ? 'Disconnected'
    : liveStatusRaw
    ? isConnectedRaw
      ? 'Connected'
      : isDisconnectedRaw
      ? 'Disconnected'
      : isLiveBridged && device.status === 'online'
      ? 'Connected'
      : 'Connecting'
    : resolvedIp && resolvedIp !== '0.0.0.0'
    ? 'Connected'
    : (isLiveBridged || isManagement) && device.status === 'online'
    ? 'Connected'
    : p.status && p.status !== 'Connecting'
    ? p.status
    : device.status === 'online'
    ? 'Disconnected'
    : 'Disconnected';

  return {
    _id: p._id ? String(p._id) : String(idx),
    index: idx,
    name: canonicalName,
    transMode: p.transMode || 'PON',
    mode: resolvedMode,
    enableWan: p.enableWan !== false,
    bearerService: resolvedBearer,
    linkMode: isPppoe ? 'PPP' : p.linkMode || 'IP',
    ipProtocol: p.ipProtocol || 'IPv4',
    ipAssignment: resolvedIpAssignment,
    connectionType: resolvedConnectionType,
    serviceType: resolvedBearer,
    serviceUsage: p.serviceUsage || {
      internet: resolvedBearer.includes('INTERNET'),
      voip: resolvedBearer.includes('VOIP') || resolvedBearer.includes('VOICE'),
      tr069: isManagement || resolvedBearer.includes('TR069'),
      iptvDhcp: resolvedBearer.includes('IPTV') && !isLiveBridged,
      iptvBridge: isLiveBridged,
      other: resolvedBearer === 'OTHER',
    },
    vlanMode: isTagMode ? 'TAG' : (p.vlanMode === 'TRANSPARENT' ? 'TRANSPARENT' : 'UNTAG'),
    vlanEnabled: isTagMode && Boolean(resolvedVlanId && resolvedVlanId > 0),
    vlanId: isTagMode ? resolvedVlanId : undefined,
    vlanSource,
    vlanPriority8021p: p.vlanPriority8021p !== undefined ? Number(p.vlanPriority8021p) : 0,
    multicastVlanId: p.multicastVlanId !== undefined ? Number(p.multicastVlanId) : isManagement ? 0 : -1,
    enableDhcpServer: isManagement || resolvedMode === 'Bridge' ? false : p.enableDhcpServer !== false,
    mtu: (!isNaN(parsedMtu) && parsedMtu >= 576 ? parsedMtu : undefined) || p.mtu || (isPppoe ? 1492 : 1500),
    natEnabled: isManagement || resolvedMode === 'Bridge' ? false : p.natEnabled !== false,
    firewallEnabled: p.firewallEnabled !== undefined ? Boolean(p.firewallEnabled) : true,
    dnsStatus: resolvedPrimaryDns ? 'Enable' : p.dnsStatus || 'Disable',
    dnsServers: slotLiveDns || p.dnsServers || (resolvedPrimaryDns ? `${resolvedPrimaryDns}${resolvedSecondaryDns ? `,${resolvedSecondaryDns}` : ''}` : ''),
    primaryDns: resolvedPrimaryDns,
    secondaryDns: resolvedSecondaryDns,
    wanPortBindings: p.wanPortBindings && p.wanPortBindings.length > 0 ? p.wanPortBindings : ['WAN1'],
    lanPortBindings: resolvedLanBindings,
    ssidBindings: resolvedSsidBindings,
    pppoeUsername: resolvedPppUser,
    pppoePassword: resolvedPlainPass,
    passwordConfigured: isManagement ? false : Boolean(resolvedPlainPass || p.passwordConfigured || p.pppoePasswordEncrypted),
    pppoePasswordMasked: '••••••••',
    ipAddress: resolvedIp,
    subnetMask: (slotLiveMask && slotLiveMask !== '0.0.0.0' ? slotLiveMask : '') || p.subnetMask || (isManagement ? '255.255.255.0' : '0.0.0.0'),
    gateway: (slotLiveGateway && slotLiveGateway !== '0.0.0.0' ? slotLiveGateway : null) || p.gateway || null,
    dns: slotLiveDns || p.dnsServers || (resolvedPrimaryDns ? `${resolvedPrimaryDns}${resolvedSecondaryDns ? `,${resolvedSecondaryDns}` : ''}` : ''),
    status: resolvedStatus,
    isDefault: Boolean(isPrimaryProfile || p.isDefault === true),
    isProtected: isManagement,
    cpeObjectPath: p.cpeObjectPath,
    lastKnownGoodBackup: p.lastKnownGoodBackup,
    lastError: p.lastError,
  };
}

/** Cancels waiting changes whose every setting is set again by a newer change. Other waiting changes are kept. */
async function supersedeCoveredCommands(deviceId: any, tenantId: any, newPaths: string[], profileId = ''): Promise<void> {
  const covered = new Set(newPaths);
  const waiting = await DeviceCommand.find({
    deviceId,
    tenantId,
    action: { $in: ['SET_WIFI_CONFIG', 'SET_WAN_CONFIG'] },
    status: { $in: ['pending', 'queued'] },
  });
  for (const old of waiting) {
    const oldParams = (old.parameters || {}) as any;
    const paths: string[] = (oldParams.tr069ParamValues || []).map((p: any) => (Array.isArray(p) ? p[0] : p?.name)).filter(Boolean);
    const sameConnection = Boolean(profileId) && String(oldParams.profile?._id || '') === profileId;
    if (!sameConnection && (paths.length === 0 || !paths.every((p) => covered.has(p)))) continue;
    old.status = 'canceled';
    old.errorMessage = 'SUPERSEDED: Replaced by a newer change to the same settings.';
    old.completedAt = new Date();
    await old.save();
  }
}

/** Router value against the value in the customer record. */
function compareVlan(profile: any, recordWan: any) {
  const record = recordWan?.vlanMode === 'UNTAG' ? 0 : isValidVlanId(recordWan?.vlanId) ? Number(recordWan.vlanId) : null;
  const router = profile?.vlanSource === 'router' ? (profile.vlanMode === 'TAG' ? Number(profile.vlanId) : 0) : null;
  return {
    router,
    record,
    result: router === null ? 'router_silent' : record === null ? 'no_record' : router === record ? 'match' : 'different',
  };
}

/** Sends a customer's PPPoE login and VLAN to the router that is assigned to them, if it differs from what the router has. */
async function sendCustomerWanToRouter(
  customer: any,
  newPassword: string,
  req: AuthenticatedRequest
): Promise<{ queued: boolean; commandId?: string; reason: string }> {
  const device = await Device.findOne({
    tenantId: customer.tenantId,
    ...(customer.assignedDeviceId ? { _id: customer.assignedDeviceId } : { customerId: customer._id }),
  });
  if (!device) return { queued: false, reason: 'No router is linked to this customer yet.' };
  const wan: any = customer.wanConfig || {};
  if (wan.connectionType && wan.connectionType !== 'PPPoE') {
    return { queued: false, reason: 'This customer does not use PPPoE. Change the connection on the router page.' };
  }
  let profile: any = selectPrimaryInternetWan(device);
  if (profile?.isProtected) profile = undefined;
  if (!profile) {
    device.wanProfiles.push({
      name: 'INTERNET_PPPoE',
      connectionType: 'PPPoE',
      linkMode: 'PPP',
      serviceType: 'INTERNET',
      bearerService: 'INTERNET',
      status: 'Provisioning',
    } as any);
    profile = device.wanProfiles[device.wanProfiles.length - 1];
  }
  const current = compareVlan(formatHydratedWanProfile(profile, 0, {
    device,
    raw: device.rawParameters || {},
    customer: null,
    primaryWanRef: profile,
    lanCaps: detectDeviceHardwareLanPorts(device, device.rawParameters || {}),
  }), wan);
  const path = String(profile.cpeObjectPath || '').replace(/\.$/, '');
  const routerUser = String((path && (device.rawParameters as any)?.[`${path}.Username`]) || profile.pppoeUsername || '');
  if (!newPassword && routerUser === String(wan.pppoeUsername || '') && current.result !== 'different') {
    return { queued: false, reason: 'The router already has these settings.' };
  }
  profile.pppoeUsername = wan.pppoeUsername || profile.pppoeUsername;
  if (newPassword) profile.pppoePasswordEncrypted = newPassword;
  if (current.record !== null) {
    profile.vlanId = current.record || undefined;
    profile.vlanMode = current.record ? 'TAG' : 'UNTAG';
    profile.vlanEnabled = Boolean(current.record);
  }
  device.markModified('wanProfiles');
  await device.save();

  const plain = typeof profile.toObject === 'function' ? profile.toObject() : { ...profile };
  const isTr181 = Object.keys(device.rawParameters || {}).some((k) => k.startsWith('Device.PPP.'));
  const built = isTr181
    ? { params: await buildTr069WanParams(plain, device), requiresAddObject: false }
    : await buildDynamicTr098WanParams(plain, device, device.rawParameters || {});
  // Only the login and the VLAN were changed here, so nothing else on the connection is touched.
  const params = built.params.filter(([p]) => /\.(?:Username|Password)$/i.test(p) || isVlanParameter(p));
  if (params.length === 0 && !built.requiresAddObject) return { queued: false, reason: 'Nothing to change on the router.' };
  await supersedeCoveredCommands(device._id, device.tenantId, params.map((p) => p[0]), String(plain._id || ''));
  const cmd = await DeviceCommand.create({
    tenantId: device.tenantId,
    deviceId: device._id,
    customerId: customer._id,
    action: 'SET_WAN_CONFIG',
    parameters: {
      profile: plain,
      tr069ParamValues: params,
      requiresAddObject: built.requiresAddObject,
      ...(built.requiresAddObject ? { targetObjectName: 'InternetGatewayDevice.WANDevice.1.WANConnectionDevice.' } : {}),
    },
    status: 'queued',
    requestedBy: { userId: req.user!.id, role: req.user!.role, email: req.user!.email },
    queuedAt: new Date(),
    correlationId: req.correlationId || `cust_wan_${Date.now()}`,
  });
  triggerGenieAcsConnectionRequest(device.serialNumber).catch(() => {});
  return { queued: true, commandId: String(cmd._id), reason: 'Waiting for the router to take the change.' };
}

/**
 * Helper to sync primary WAN profile to Customer.wanConfig
 */
async function syncCustomerWanConfig(device: any, profile: any) {
  if (!device || !profile) return;
  try {
    let customerId = device.customerId;
    if (!customerId && profile.pppoeUsername) {
      const cust = await Customer.findOne({
        tenantId: device.tenantId,
        $or: [
          { 'wanConfig.pppoeUsername': profile.pppoeUsername },
          { serviceId: profile.pppoeUsername },
          { assignedDeviceId: device._id }
        ]
      });
      if (cust) customerId = cust._id;
    }
    if (customerId) {
      await Customer.updateOne(
        { _id: customerId, tenantId: device.tenantId },
        {
          $set: {
            assignedDeviceId: device._id,
            'wanConfig.connectionType': profile.connectionType || 'PPPoE',
            ...(profile.pppoeUsername ? { 'wanConfig.pppoeUsername': profile.pppoeUsername } : {}),
            ...(profile.pppoePasswordEncrypted || profile.pppoePassword
              ? { 'wanConfig.pppoePasswordEncrypted': profile.pppoePasswordEncrypted || profile.pppoePassword }
              : {}),
            ...(isValidVlanId(profile.vlanId)
              ? { 'wanConfig.vlanId': Number(profile.vlanId), 'wanConfig.vlanMode': 'TAG', 'wanConfig.vlanEnabled': true }
              : profile.vlanMode === 'UNTAG'
              ? { 'wanConfig.vlanId': 0, 'wanConfig.vlanMode': 'UNTAG', 'wanConfig.vlanEnabled': false }
              : {}),
            'wanConfig.staticIp': profile.ipAddress || '',
            'wanConfig.gateway': profile.gateway || '',
            'wanConfig.dnsPrimary': profile.primaryDns || '',
            'wanConfig.dnsSecondary': profile.secondaryDns || '',
          }
        }
      );
    }
  } catch (err) {
    console.error('[CWMP syncCustomerWanConfig error]:', err);
  }
}

/**
 * 8.0.3.0 Get All WAN Profiles for Device
 */
operatorRouter.get('/devices/:id/wan/profiles', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { id } = req.params;
    const device = await Device.findOne(getSafeDeviceQuery(id, new Types.ObjectId(req.tenantId)));
    if (!device) return res.status(404).json({ success: false, error: 'Device not found' });

    const customer = await Customer.findOne({
      tenantId: device.tenantId,
      $or: [
        { assignedDeviceId: device._id },
        ...(device.customerId ? [{ _id: device.customerId }] : []),
      ],
    }).lean();

    const pppoeUser = (device as any).pppoeUsername || (customer as any)?.wanConfig?.pppoeUsername || (customer as any)?.pppoeUsername || '';
    const pppoePass = (device as any).pppoePassword || (customer as any)?.wanConfig?.pppoePasswordEncrypted || (customer as any)?.wanConfig?.pppoePassword || (customer as any)?.pppoePassword || '';
    const resolvedWanVlan = (device as any).wanVlan || (customer as any)?.wanConfig?.vlanId || undefined;

    const rawTree = device.rawParameters || {};
    const connPrefixes = Array.from(new Set(
      Object.keys(rawTree).map((k) => {
        const m = k.match(/(InternetGatewayDevice\.WANDevice\.\d+\.WANConnectionDevice\.\d+\.(?:WANPPPConnection|WANIPConnection)\.\d+)\./i);
        return m ? m[1] : null;
      }).filter((v): v is string => v !== null)
    ));

    if (connPrefixes.length > 0) {
      const existingProfiles: any[] = Array.isArray(device.wanProfiles) ? [...device.wanProfiles] : [];
      let syncedAny = existingProfiles.length === 0;

      for (let idx = 0; idx < connPrefixes.length; idx++) {
        const prefix = connPrefixes[idx];
        const isPpp = prefix.includes('WANPPPConnection');
        const slotMatch = prefix.match(/WANConnectionDevice\.(\d+)\./i);
        const slotNum = slotMatch ? slotMatch[1] : String(idx + 1);
        const name = rawTree[`${prefix}.Name`] || '';
        const serviceList = rawTree[`${prefix}.X_CT-COM_ServiceList`] || rawTree[`${prefix}.X_CT_COM_ServiceList`] || rawTree[`${prefix}.X_HW_SERVICELIST`] || rawTree[`${prefix}.ServiceList`] || '';
        const combinedSvc = `${name} ${serviceList}`.toUpperCase();
        const isTr069Only = /TR069|MGMT/.test(combinedSvc) && !/INTERNET|VOIP|VOICE|IPTV/.test(combinedSvc) && !isPpp;
        const isVoip = /VOIP|VOICE/.test(combinedSvc);
        const isIptv = /IPTV/.test(combinedSvc);
        const isOther = /^OTHER$/i.test(String(serviceList || '').trim());
        const resolvedService = serviceList
          ? String(serviceList).toUpperCase().replace(/\bVOIP\b/g, 'VOICE').replace(/\s+/g, '')
          : (isTr069Only ? 'TR069' : (isVoip ? 'VOICE' : (isIptv ? 'IPTV' : (isOther ? 'OTHER' : 'INTERNET'))));
        const routerVlan = readRouterVlan(prefix, rawTree);
        const vlan = routerVlan.vlanId;
        const isVlanTag = routerVlan.mode === 'TAG';
        const liveUser = rawTree[`${prefix}.Username`] || '';
        const liveIp = rawTree[`${prefix}.ExternalIPAddress`] || rawTree[`${prefix}.RemoteIPAddress`] || '';
        const liveStatus = rawTree[`${prefix}.ConnectionStatus`] || (liveIp && liveIp !== '0.0.0.0' ? 'Connected' : (device.status === 'online' ? 'Connecting' : 'Disconnected'));
        const isBridgeConn = /_Bridged$/i.test(String(rawTree[`${prefix}.ConnectionType`] || '')) || /bridge/i.test(name);

        const same = findSameWanConnection(existingProfiles, { cpeObjectPath: `${prefix}.`, name, pppoeUsername: liveUser, connectionType: isPpp ? 'PPPoE' : 'IP' });
        const matchIdx = same ? existingProfiles.indexOf(same) : -1;
        const discoveredObj = {
          name: name || `${slotNum}_${resolvedService}_${isPpp ? 'R' : (isBridgeConn ? 'B' : 'IP')}${vlan ? `_VID_${vlan}` : ''}`,
          connectionType: isPpp ? 'PPPoE' : (isBridgeConn ? 'Bridge' : (String(rawTree[`${prefix}.AddressingType`] || '').toLowerCase() === 'static' ? 'Static' : 'IPoE_DHCP')),
          linkMode: isPpp ? 'PPP' : 'IP',
          mode: isBridgeConn ? 'Bridge' : 'Route',
          serviceType: resolvedService,
          bearerService: resolvedService,
          cpeObjectPath: `${prefix}.`,
          status: /connected/i.test(liveStatus) && !/dis/i.test(liveStatus) ? 'Connected' : (/dis/i.test(liveStatus) ? 'Disconnected' : 'Connecting'),
          pppoeUsername: isTr069Only ? '' : liveUser,
          ...(isPpp && pppoePass && liveUser && liveUser === pppoeUser ? { pppoePasswordEncrypted: pppoePass } : {}),
          ipAddress: liveIp && liveIp !== '0.0.0.0' ? liveIp : null,
          ...(routerVlan.reported ? { vlanId: vlan, vlanMode: routerVlan.mode, vlanEnabled: isVlanTag } : {}),
          isProtected: isTr069Only,
          isDefault: !isTr069Only && /INTERNET/i.test(resolvedService),
        };
        if (matchIdx === -1) {
          existingProfiles.push(discoveredObj);
          syncedAny = true;
        } else {
          const cur = existingProfiles[matchIdx];
          if (!cur.cpeObjectPath || (liveUser && cur.pppoeUsername !== liveUser) || (routerVlan.reported && Number(cur.vlanId || 0) !== Number(vlan || 0)) || (name && cur.name !== name)) {
            existingProfiles[matchIdx] = { ...cur, ...discoveredObj, _id: cur._id };
            syncedAny = true;
          }
        }
      }
      if (syncedAny) {
        device.wanProfiles = existingProfiles as any;
        await persistWanProfiles(device);
      }
    }

    // Only synthesize a fallback PPPoE profile if an active customer PPPoE username exists and CPE omitted it
    const hasInternetProf = (device.wanProfiles || []).some(
      (p: any) => p.connectionType === 'PPPoE' || p.serviceType === 'INTERNET' || /INTERNET|PPP/i.test(p.name || '')
    );
    if (!hasInternetProf && Boolean(pppoeUser)) {
      const pppProfile = {
        name: `INTERNET_PPPoE${resolvedWanVlan ? `_VID_${resolvedWanVlan}` : ''}`,
        connectionType: 'PPPoE',
        serviceType: 'INTERNET',
        bearerService: 'INTERNET',
        linkMode: 'PPP',
        status: 'Provisioning',
        pppoeUsername: pppoeUser,
        ...(pppoePass ? { pppoePasswordEncrypted: pppoePass } : {}),
        ipAddress: device.ipAddress || null,
        ...(resolvedWanVlan ? { vlanId: resolvedWanVlan, vlanEnabled: true } : { vlanEnabled: false }),
        isDefault: (device.wanProfiles || []).length === 0,
      };
      device.wanProfiles = [...(device.wanProfiles || []), pppProfile] as any;
      await persistWanProfiles(device);
    }
    const raw = device.rawParameters || {};
    const lanCaps = detectDeviceHardwareLanPorts(device, raw);

    // Auto-migrate legacy mock/stale profile names (e.g. WAN_PPP_1, WAN_IP_2) to canonical live CPE names
    const rawPppEntries = Object.keys(raw)
      .map((k) => {
        const m = k.match(/((?:InternetGatewayDevice\.WANDevice\.\d+\.WANConnectionDevice\.\d+\.WANPPPConnection\.\d+)|(?:Device\.PPP\.Interface\.\d+))\.Username$/i);
        if (!m || !raw[k]) return null;
        const pref = m[1];
        const nm = raw[`${pref}.Name`] || '';
        const sv = raw[`${pref}.X_CT-COM_ServiceList`] || '';
        const isMgmt = /TR069|VOIP|VOICE/i.test(`${nm} ${sv}`) && !/INTERNET/i.test(`${nm} ${sv}`);
        return { pref, name: nm, user: String(raw[k]).trim(), ip: raw[`${pref}.ExternalIPAddress`] || '', isMgmt };
      })
      .filter((v): v is { pref: string; name: string; user: string; ip: string; isMgmt: boolean } => Boolean(v));
    const bestLiveInternetPpp = rawPppEntries.find((e) => !e.isMgmt) || rawPppEntries[0];

    const wan1LiveName = raw['InternetGatewayDevice.WANDevice.1.WANConnectionDevice.1.WANIPConnection.1.Name'] || 'MGMT_TR069';
    const wan2LiveName = bestLiveInternetPpp?.name || raw['InternetGatewayDevice.WANDevice.1.WANConnectionDevice.2.WANPPPConnection.1.Name'] || raw['InternetGatewayDevice.WANDevice.1.WANConnectionDevice.3.WANPPPConnection.1.Name'] || '';
    const wan2LiveUser = bestLiveInternetPpp?.user || '';
    const wan2LiveIp = bestLiveInternetPpp?.ip || raw['InternetGatewayDevice.WANDevice.1.WANConnectionDevice.2.WANPPPConnection.1.ExternalIPAddress'] || raw['InternetGatewayDevice.WANDevice.1.WANConnectionDevice.3.WANPPPConnection.1.ExternalIPAddress'] || '';
    const wan1LiveIp = raw['InternetGatewayDevice.WANDevice.1.WANConnectionDevice.1.WANIPConnection.1.ExternalIPAddress'] || device.ipAddress || '';

    let hasModifications = false;
    const primaryWanRef = selectPrimaryInternetWan(device);
    const profiles = (device.wanProfiles || []).map((p: any, idx: number) => {
      const hydrated = formatHydratedWanProfile(p, idx, {
        device,
        raw,
        customer,
        primaryWanRef,
        lanCaps,
        fallbackUser: pppoeUser,
        fallbackPass: pppoePass,
        wan1LiveName,
        wan2LiveName,
        wan2LiveUser,
        wan2LiveIp,
        wan1LiveIp,
      });

      // Which router connection this is comes from the router. Guessing here made edits go to the wrong connection.
      const cpePath = hydrated.cpeObjectPath || '';

      const stableId = p._id ? String(p._id) : new Types.ObjectId().toString();
      if (
        !p._id ||
        p.name !== hydrated.name ||
        (p.cpeObjectPath || '') !== cpePath ||
        (hydrated.vlanSource === 'router' && (p.vlanId !== hydrated.vlanId || p.vlanMode !== hydrated.vlanMode))
      ) {
        hasModifications = true;
      }

      return { ...hydrated, _id: stableId, cpeObjectPath: cpePath };
    });

    if (hasModifications) {
      device.wanProfiles = profiles.map(p => ({
        ...p,
        ...(p.pppoePassword ? { pppoePasswordEncrypted: p.pppoePassword } : {}),
        _id: Types.ObjectId.isValid(p._id) ? new Types.ObjectId(p._id) : new Types.ObjectId(),
      })) as any;
      await persistWanProfiles(device);
    }

    return res.json({ success: true, profiles, wanProfiles: profiles, hardwareCapabilities: lanCaps });
  } catch (error: any) {
    return res.status(500).json({ success: false, error: error.message });
  }
});

/**
 * 8.0.3.0.1 Get Single WAN Profile by ProfileId/Index
 */
operatorRouter.get('/devices/:id/wan/profiles/:profileId', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { id, profileId } = req.params;
    const device = await Device.findOne(getSafeDeviceQuery(id, new Types.ObjectId(req.tenantId)));
    if (!device) return res.status(404).json({ success: false, error: 'Device not found' });

    let targetIdx = (device.wanProfiles || []).findIndex((p: any) => p._id && String(p._id) === profileId);
    if (targetIdx === -1 && !isNaN(parseInt(profileId, 10))) {
      const idx = parseInt(profileId, 10);
      if ((device.wanProfiles || [])[idx]) targetIdx = idx;
    }

    const targetProfile = targetIdx >= 0 ? (device.wanProfiles || [])[targetIdx] : null;
    if (!targetProfile) {
      return res.status(404).json({ success: false, error: 'WAN profile not found' });
    }

    const customer = await Customer.findOne({
      tenantId: device.tenantId,
      $or: [
        { assignedDeviceId: device._id },
        ...(device.customerId ? [{ _id: device.customerId }] : []),
      ],
    }).lean();
    const raw = device.rawParameters || {};
    const lanCaps = detectDeviceHardwareLanPorts(device, raw);
    const primaryWanRef = selectPrimaryInternetWan(device);
    const profile = formatHydratedWanProfile(targetProfile, targetIdx, {
      device,
      raw,
      customer,
      primaryWanRef,
      lanCaps,
      fallbackUser: (device as any).pppoeUsername || (customer as any)?.wanConfig?.pppoeUsername || '',
      fallbackPass: (device as any).pppoePassword || (customer as any)?.wanConfig?.pppoePasswordEncrypted || '',
    });

    return res.json({ success: true, profile, hardwareCapabilities: lanCaps });
  } catch (error: any) {
    return res.status(500).json({ success: false, error: error.message });
  }
});

/**
 * 8.0.3.1 Add New WAN Connection Profile
 */
const handleAddWanProfile = async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { id } = req.params;
    const {
      name,
      enableWan = true,
      connectionType = 'PPPoE',
      serviceType = 'INTERNET',
      serviceUsage,
      vlanEnabled = false,
      vlanId,
      vlanPriority8021p = 0,
      multicastVlanId = 0,
      bridgeMode = 'Bridge Ethernet (Transparent Bridging)',
      enableBridge = false,
      enableQos = false,
      adminStatus = 'Enable',
      ipProtocol = 'IPv4/IPv6',
      mldpProxy = false,
      mtu = 1492,
      natEnabled = true,
      firewallEnabled = true,
      wanPortBindings = ['WAN1'],
      lanPortBindings = ['LAN1', 'LAN2', 'LAN3', 'LAN4'],
      ssidBindings = ['2.4GHz SSID-1', '5GHz SSID-1'],
      pppoeUsername = '',
      pppoePassword = '',
      pppoeType = 'Continuous',
      idleTimeSeconds = 0,
      authMethod = 'AUTO',
      acName = '',
      serviceName = '',
      ipAddress,
      subnetMask,
      gateway,
      dnsMode = 'Auto',
      primaryDns = '',
      secondaryDns = '',
    } = req.body;

    const device = await Device.findOne(getSafeDeviceQuery(id, new Types.ObjectId(req.tenantId)));
    if (!device) return res.status(404).json({ success: false, error: 'Device not found' });

    if (!device.wanProfiles) device.wanProfiles = [];
    const lanCaps = detectDeviceHardwareLanPorts(device, device.rawParameters || {});

    const isVlanOn = Boolean(vlanEnabled || req.body.vlanMode === 'TAG' || (vlanId && req.body.vlanMode !== 'UNTAG' && req.body.vlanMode !== 'TRANSPARENT'));
    const parsedVlanId = isVlanOn && vlanId !== undefined && vlanId !== '' && !isNaN(Number(vlanId)) ? Number(vlanId) : undefined;
    const resolvedMode = req.body.mode || (connectionType === 'Bridge' ? 'Bridge' : 'Route');
    const isBridged = resolvedMode === 'Bridge';

    const resolvedServiceType = serviceType || req.body.bearerService || 'INTERNET';
    const isVoip = resolvedServiceType === 'VOIP' || resolvedServiceType === 'VOICE' || req.body.bearerService === 'VOIP';
    const isTr069 = resolvedServiceType === 'TR069' || req.body.bearerService === 'TR069';
    const normalizedLanBindings = normalizeLanPortBindings(
      Array.isArray(lanPortBindings) ? lanPortBindings : lanCaps.availableLanPorts.map((p) => p.id),
      lanCaps.lanPortCount,
      isTr069 && !resolvedServiceType.includes('INTERNET')
    );

    const newWanProfile: any = {
      name: name || `${resolvedServiceType}_${connectionType}_${device.wanProfiles.length + 1}`,
      enableWan: Boolean(enableWan),
      connectionType: isVoip && connectionType === 'PPPoE' ? 'DHCP' : (connectionType || (isVoip ? 'DHCP' : 'PPPoE')),
      serviceType: isVoip ? 'VOIP' : resolvedServiceType,
      bearerService: isVoip ? 'VOICE' : (req.body.bearerService || (isTr069 ? 'TR069' : 'INTERNET')),
      mode: resolvedMode,
      linkMode: req.body.linkMode || (isVoip || isTr069 ? 'IP' : (connectionType === 'PPPoE' ? 'PPP' : 'IP')),
      ipAssignment: req.body.ipAssignment || (connectionType === 'Static' ? 'Static' : 'DHCP'),
      serviceUsage: serviceUsage || {
        internet: !isVoip && !isTr069,
        voip: isVoip,
        tr069: isTr069,
        iptvDhcp: resolvedServiceType === 'IPTV',
        iptvBridge: isBridged,
        other: false,
      },
      vlanMode: isVlanOn ? 'TAG' : (req.body.vlanMode || 'UNTAG'),
      vlanEnabled: isVlanOn,
      vlanId: parsedVlanId,
      vlanPriority8021p: Number(vlanPriority8021p) || 0,
      multicastVlanId: Number(multicastVlanId) || 0,
      bridgeMode,
      enableBridge: Boolean(enableBridge),
      enableQos: Boolean(enableQos),
      adminStatus,
      ipProtocol,
      mldpProxy: Boolean(mldpProxy),
      mtu: Number(mtu) || 1492,
      natEnabled: isBridged ? false : (natEnabled !== undefined ? Boolean(natEnabled) : true),
      firewallEnabled: Boolean(firewallEnabled),
      wanPortBindings: Array.isArray(wanPortBindings) ? wanPortBindings : ['WAN1'],
      lanPortBindings: normalizedLanBindings,
      ssidBindings: Array.isArray(ssidBindings) ? ssidBindings : ['2.4GHz SSID-1', '5GHz SSID-1'],
      pppoeUsername: pppoeUsername || '',
      pppoePasswordEncrypted: pppoePassword || '',
      pppoeType,
      idleTimeSeconds: Number(idleTimeSeconds) || 0,
      authMethod,
      acName,
      serviceName,
      ipAddress: ipAddress || null,
      subnetMask: subnetMask || null,
      gateway: gateway || null,
      dnsMode,
      primaryDns,
      secondaryDns,
      status: 'Provisioning',
      isDefault: device.wanProfiles.length === 0,
    };

    device.wanProfiles.push(newWanProfile);
    device.markModified('wanProfiles');
    await device.save();

    const savedProfile = device.wanProfiles[device.wanProfiles.length - 1];

    // Freshness check: Check if device rawParameters is stale or un-polled (> 60s)
    const lastActive = device.lastInform || (device as any).lastGpvTimestamp || device.updatedAt;
    const isStale = !device.rawParameters || Object.keys(device.rawParameters).length === 0 ||
      (lastActive && (Date.now() - new Date(lastActive).getTime()) > 60_000);

    if (isStale) {
      console.log(`[CWMP ACS] ⚠️ Device ${device.serialNumber} rawParameters are stale (>60s old or missing). Triggering connection request for fresh discovery.`);
      triggerGenieAcsConnectionRequest(device.serialNumber).catch(() => {});
    }

    const addRawKeys = Object.keys(device.rawParameters || {});
    const addIsTr181 = String(device?.modelName || '').toUpperCase().includes('TR181') || addRawKeys.some(k => k.startsWith('Device.PPP.') || k.startsWith('Device.Ethernet.VLANTermination.'));
    const dynamicResult = addIsTr181
      ? { params: await buildTr069WanParams(savedProfile, device), requiresAddObject: false }
      : await buildDynamicTr098WanParams(savedProfile, device, device.rawParameters || {});
    const tr069Params = dynamicResult.params;
    const requiresAddObject = dynamicResult.requiresAddObject || (!addIsTr181 && !savedProfile.cpeObjectPath);

    let createdCmd: any = null;
    if (requiresAddObject || tr069Params.length > 0) {
      createdCmd = await DeviceCommand.create({
        tenantId: device.tenantId,
        deviceId: device._id,
        customerId: device.customerId,
        action: 'SET_WAN_CONFIG',
        parameters: {
          profile: savedProfile,
          tr069ParamValues: tr069Params,
          requiresAddObject,
          targetObjectName: 'InternetGatewayDevice.WANDevice.1.WANConnectionDevice.',
        },
        status: 'queued',
        requestedBy: {
          userId: req.user!.id,
          role: req.user!.role,
          email: req.user!.email,
        },
        queuedAt: new Date(),
        correlationId: req.correlationId || `wan_add_${Date.now()}`,
      });
    }

    if (savedProfile.isDefault) {
      await syncCustomerWanConfig(device, savedProfile);
    }

    triggerGenieAcsConnectionRequest(device.serialNumber).catch(() => {});

    const primaryRefAdd = selectPrimaryInternetWan(device);
    const hydratedProfilesAdd = (device.wanProfiles || []).map((p: any, i: number) =>
      formatHydratedWanProfile(p, i, { device, raw: device.rawParameters || {}, customer: null, primaryWanRef: primaryRefAdd, lanCaps })
    );
    const savedHydratedAdd = hydratedProfilesAdd[hydratedProfilesAdd.length - 1] || savedProfile;

    return res.json({
      success: true,
      status: createdCmd ? 'SAVED_AND_QUEUED' : 'SAVED_LOCALLY',
      commandId: createdCmd?._id,
      message: `New WAN Profile [${savedProfile.name}] created and queued for TR-069 provisioning.`,
      profile: savedHydratedAdd,
      wanProfiles: hydratedProfilesAdd,
      hardwareCapabilities: lanCaps,
    });
  } catch (error: any) {
    return res.status(500).json({ success: false, error: error.message });
  }
};

operatorRouter.post('/devices/:id/wan/profiles', handleAddWanProfile);

/**
 * 8.0.3.2 Edit Existing WAN Profile
 */
const handleEditWanProfile = async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { id, profileId, wanIndex } = req.params;
    const targetKey = profileId || wanIndex || req.body?.profileId || req.body?.wanIndex;

    const device = await Device.findOne({
      ...(req.tenantId ? { tenantId: new Types.ObjectId(req.tenantId) } : {}),
      $or: [{ _id: Types.ObjectId.isValid(id) ? id : undefined }, { serialNumber: id }],
    });
    if (!device) return res.status(404).json({ success: false, error: 'Device not found' });

    if (!device.wanProfiles || device.wanProfiles.length === 0) {
      return res.status(404).json({ success: false, error: 'No WAN profiles exist on device.' });
    }

    let targetIdx = targetKey ? device.wanProfiles.findIndex((p: any) => p._id && String(p._id) === targetKey) : -1;
    if (targetIdx === -1 && targetKey && !isNaN(parseInt(targetKey, 10))) {
      const parsed = parseInt(targetKey, 10);
      if (parsed >= 0 && parsed < device.wanProfiles.length) {
        targetIdx = parsed;
      }
    }
    if (targetIdx === -1 && req.body.name) {
      targetIdx = device.wanProfiles.findIndex((p: any) => p.name && p.name.trim().toLowerCase() === String(req.body.name).trim().toLowerCase());
    }
    if (targetIdx === -1 && !targetKey) {
      const primaryWan = selectPrimaryInternetWan(device);
      if (primaryWan) {
        targetIdx = device.wanProfiles.findIndex(
          (p: any) =>
            (primaryWan._id && p._id && String(p._id) === String(primaryWan._id)) ||
            (primaryWan.cpeObjectPath && p.cpeObjectPath === primaryWan.cpeObjectPath) ||
            (primaryWan.name && p.name === primaryWan.name)
        );
      }
    }
    if (targetIdx === -1 && device.wanProfiles.length === 1) {
      targetIdx = 0;
    }

    if (targetIdx === -1) {
      // Graceful auto-creation fallback so user configuration is never lost
      return handleAddWanProfile(req, res);
    }

    const currentProfile = device.wanProfiles[targetIdx] as any;
    const {
      name,
      enableWan,
      connectionType,
      serviceType,
      serviceUsage,
      vlanEnabled,
      vlanId,
      vlanPriority8021p,
      multicastVlanId,
      bridgeMode,
      enableBridge,
      enableQos,
      adminStatus,
      ipProtocol,
      mldpProxy,
      mtu,
      natEnabled,
      firewallEnabled,
      wanPortBindings,
      lanPortBindings,
      ssidBindings,
      pppoeUsername,
      pppoePassword,
      pppoeType,
      idleTimeSeconds,
      authMethod,
      acName,
      serviceName,
      ipAddress,
      subnetMask,
      gateway,
      dnsMode,
      primaryDns,
      secondaryDns,
      isDefault,
    } = req.body;

    if (name !== undefined) currentProfile.name = name;
    if (enableWan !== undefined) currentProfile.enableWan = Boolean(enableWan);
    if (connectionType !== undefined) {
      currentProfile.connectionType = connectionType;
      if (connectionType === 'Bridge') {
        currentProfile.mode = 'Bridge';
        currentProfile.natEnabled = false;
      } else if (connectionType === 'PPPoE' || connectionType === 'IPoE' || connectionType === 'Static' || connectionType === 'DHCP' || connectionType === 'IP_Routed') {
        if (req.body.mode === undefined) currentProfile.mode = 'Route';
        if (connectionType === 'Static') currentProfile.ipAssignment = 'Static';
        if (connectionType === 'DHCP' || connectionType === 'IPoE') currentProfile.ipAssignment = 'DHCP';
      }
    }
    if (serviceType !== undefined) currentProfile.serviceType = serviceType;
    if (req.body.bearerService !== undefined) currentProfile.bearerService = req.body.bearerService;
    if (req.body.mode !== undefined) currentProfile.mode = req.body.mode;
    if (req.body.linkMode !== undefined) currentProfile.linkMode = req.body.linkMode;
    if (req.body.ipAssignment !== undefined) currentProfile.ipAssignment = req.body.ipAssignment;
    if (serviceUsage !== undefined) currentProfile.serviceUsage = serviceUsage;
    const rawEditVlanMode = req.body.vlanMode;
    const explicitUntagEdit = rawEditVlanMode === 'UNTAG' || rawEditVlanMode === 'TRANSPARENT' || vlanEnabled === false;
    const numericEditVlan = vlanId !== undefined && vlanId !== '' && !isNaN(Number(vlanId)) ? Number(vlanId) : NaN;
    if (explicitUntagEdit) {
      currentProfile.vlanMode = rawEditVlanMode === 'TRANSPARENT' ? 'TRANSPARENT' : 'UNTAG';
      currentProfile.vlanEnabled = false;
      currentProfile.vlanId = undefined;
    } else if ((!isNaN(numericEditVlan) && numericEditVlan > 0) || rawEditVlanMode === 'TAG' || vlanEnabled === true) {
      currentProfile.vlanMode = 'TAG';
      currentProfile.vlanEnabled = true;
      if (!isNaN(numericEditVlan) && numericEditVlan > 0) {
        currentProfile.vlanId = numericEditVlan;
      }
    }
    if (vlanPriority8021p !== undefined) currentProfile.vlanPriority8021p = Number(vlanPriority8021p);
    if (multicastVlanId !== undefined) currentProfile.multicastVlanId = Number(multicastVlanId);
    if (bridgeMode !== undefined) currentProfile.bridgeMode = bridgeMode;
    if (enableBridge !== undefined) currentProfile.enableBridge = Boolean(enableBridge);
    if (enableQos !== undefined) currentProfile.enableQos = Boolean(enableQos);
    if (adminStatus !== undefined) currentProfile.adminStatus = adminStatus;
    if (ipProtocol !== undefined) currentProfile.ipProtocol = ipProtocol;
    if (mldpProxy !== undefined) currentProfile.mldpProxy = Boolean(mldpProxy);
    if (mtu !== undefined) currentProfile.mtu = Number(mtu);
    if (natEnabled !== undefined) currentProfile.natEnabled = Boolean(natEnabled);
    if (firewallEnabled !== undefined) currentProfile.firewallEnabled = Boolean(firewallEnabled);
    if (wanPortBindings !== undefined) currentProfile.wanPortBindings = wanPortBindings;
    if (lanPortBindings !== undefined) {
      const editLanCaps = detectDeviceHardwareLanPorts(device, device.rawParameters || {});
      const isMgmtEdit = /TR069|MGMT/i.test(`${currentProfile.serviceType || ''} ${currentProfile.bearerService || ''}`) && !/INTERNET/i.test(`${currentProfile.serviceType || ''} ${currentProfile.bearerService || ''}`);
      currentProfile.lanPortBindings = normalizeLanPortBindings(lanPortBindings, editLanCaps.lanPortCount, isMgmtEdit);
    }
    if (ssidBindings !== undefined) currentProfile.ssidBindings = ssidBindings;
    if (pppoeUsername !== undefined) currentProfile.pppoeUsername = pppoeUsername;
    if (pppoePassword && pppoePassword.length >= 1) {
      currentProfile.pppoePasswordEncrypted = pppoePassword;
    }
    if (pppoeType !== undefined) currentProfile.pppoeType = pppoeType;
    if (idleTimeSeconds !== undefined) currentProfile.idleTimeSeconds = Number(idleTimeSeconds);
    if (authMethod !== undefined) currentProfile.authMethod = authMethod;
    if (acName !== undefined) currentProfile.acName = acName;
    if (serviceName !== undefined) currentProfile.serviceName = serviceName;
    if (ipAddress !== undefined) currentProfile.ipAddress = ipAddress;
    if (subnetMask !== undefined) currentProfile.subnetMask = subnetMask;
    if (gateway !== undefined) currentProfile.gateway = gateway;
    if (dnsMode !== undefined) currentProfile.dnsMode = dnsMode;
    if (primaryDns !== undefined) currentProfile.primaryDns = primaryDns;
    if (secondaryDns !== undefined) currentProfile.secondaryDns = secondaryDns;
    if (req.body.dnsServers !== undefined) {
      currentProfile.dnsServers = String(req.body.dnsServers);
      const parts = String(req.body.dnsServers).split(',').map((s) => s.trim()).filter(Boolean);
      if (parts[0] && primaryDns === undefined) currentProfile.primaryDns = parts[0];
      if (parts[1] && secondaryDns === undefined) currentProfile.secondaryDns = parts[1];
    } else if (primaryDns !== undefined || secondaryDns !== undefined) {
      const p1 = (primaryDns ?? currentProfile.primaryDns ?? '').trim();
      const p2 = (secondaryDns ?? currentProfile.secondaryDns ?? '').trim();
      currentProfile.dnsServers = p1 ? (p2 ? `${p1},${p2}` : p1) : '';
    }
    if (isDefault !== undefined) currentProfile.isDefault = Boolean(isDefault);

    device.markModified('wanProfiles');
    await device.save();

    // Another change may be on its way to the router right now. This one still goes into the queue and is sent next.
    const inFlightCmd = await DeviceCommand.findOne({
      deviceId: device._id,
      action: { $nin: ['SUMMON_LIVE_POLL', 'GET_PARAMETERS', 'REFRESH_TELEMETRY'] },
      status: { $in: ['sending', 'verifying', 'applied_pending_verification'] },
      sentAt: { $gte: new Date(Date.now() - 90_000) },
    });

    // Freshness check: Check if device rawParameters is stale or un-polled (> 60s)
    const lastActive = device.lastInform || (device as any).lastGpvTimestamp || device.updatedAt;
    const isStale = !device.rawParameters || Object.keys(device.rawParameters).length === 0 ||
      (lastActive && (Date.now() - new Date(lastActive).getTime()) > 60_000);

    if (isStale) {
      console.log(`[CWMP ACS] ⚠️ Device ${device.serialNumber} rawParameters are stale (>60s old or missing). Triggering connection request for fresh discovery.`);
      triggerGenieAcsConnectionRequest(device.serialNumber).catch(() => {});
    }

    const editRawKeys = Object.keys(device.rawParameters || {});
    const editIsTr181 = String(device?.modelName || '').toUpperCase().includes('TR181') || editRawKeys.some(k => k.startsWith('Device.PPP.') || k.startsWith('Device.Ethernet.VLANTermination.'));
    const dynamicResult = editIsTr181
      ? { params: await buildTr069WanParams(currentProfile, device), requiresAddObject: false }
      : await buildDynamicTr098WanParams(currentProfile, device, device.rawParameters || {});
    const tr069Params = dynamicResult.params;
    const requiresAddObject = dynamicResult.requiresAddObject || (!editIsTr181 && !currentProfile.cpeObjectPath);
    // Only an older change to this same connection is replaced; changes to other connections stay in the queue.
    await supersedeCoveredCommands(device._id, device.tenantId, tr069Params.map((p) => p[0]), String(currentProfile._id || ''));

    let commandId: any = null;
    if (requiresAddObject || tr069Params.length > 0) {
      const cmd = await DeviceCommand.create({
        tenantId: device.tenantId,
        deviceId: device._id,
        customerId: device.customerId,
        action: 'SET_WAN_CONFIG',
        parameters: {
          profile: currentProfile,
          tr069ParamValues: tr069Params,
          requiresAddObject,
          targetObjectName: requiresAddObject ? 'InternetGatewayDevice.WANDevice.1.WANConnectionDevice.' : undefined,
        },
        status: 'queued',
        requestedBy: {
          userId: req.user!.id,
          role: req.user!.role,
          email: req.user!.email,
        },
        queuedAt: new Date(),
        correlationId: req.correlationId || `wan_edit_${Date.now()}`,
      });
      commandId = cmd._id;
    }

    if (targetIdx === 0 || currentProfile.isDefault) {
      await syncCustomerWanConfig(device, currentProfile);
    }

    triggerGenieAcsConnectionRequest(device.serialNumber).catch(() => {});

    const editCaps = detectDeviceHardwareLanPorts(device, device.rawParameters || {});
    const primaryRefEdit = selectPrimaryInternetWan(device);
    const hydratedProfilesEdit = (device.wanProfiles || []).map((p: any, i: number) =>
      formatHydratedWanProfile(p, i, { device, raw: device.rawParameters || {}, customer: null, primaryWanRef: primaryRefEdit, lanCaps: editCaps })
    );
    const hydratedEdited = hydratedProfilesEdit[targetIdx] || currentProfile;

    return res.json({
      success: true,
      status: commandId ? 'SAVED_AND_QUEUED' : 'SAVED_LOCALLY',
      message: commandId
        ? inFlightCmd
          ? `WAN [${currentProfile.name}] is in the queue. It will be sent as soon as the change before it is finished.`
          : `WAN [${currentProfile.name}] is in the queue for the router. See "Changes sent" for the result.`
        : `WAN Profile [${currentProfile.name}] saved locally (no TR-069 parameters to push).`,
      profile: hydratedEdited,
      wanProfiles: hydratedProfilesEdit,
      waitingForOtherChange: Boolean(inFlightCmd),
      hardwareCapabilities: editCaps,
      commandId,
    });
  } catch (error: any) {
    return res.status(500).json({ success: false, error: error.message });
  }
};

operatorRouter.put('/devices/:id/wan/profiles/:profileId', handleEditWanProfile);
operatorRouter.put('/devices/:id/wan/:wanIndex', handleEditWanProfile);
operatorRouter.put('/devices/:id/wan', handleEditWanProfile);

/**
 * 8.0.3.3 Duplicate Existing WAN Profile
 */
operatorRouter.post('/devices/:id/wan/profiles/:profileId/duplicate', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { id, profileId } = req.params;
    const device = await Device.findOne(getSafeDeviceQuery(id, new Types.ObjectId(req.tenantId)));
    if (!device) return res.status(404).json({ success: false, error: 'Device not found' });

    let targetProfile = (device.wanProfiles || []).find((p: any) => p._id && String(p._id) === profileId);
    if (!targetProfile && !isNaN(parseInt(profileId, 10))) {
      targetProfile = (device.wanProfiles || [])[parseInt(profileId, 10)];
    }

    if (!targetProfile) {
      return res.status(404).json({ success: false, error: 'Source WAN Profile not found to duplicate' });
    }

    const orig = targetProfile as any;
    const duplicatedProfile: any = {
      name: `${orig.name || 'WAN'}_Copy_${Date.now().toString().slice(-4)}`,
      connectionType: orig.connectionType || 'PPPoE',
      serviceType: orig.serviceType || 'INTERNET',
      serviceUsage: orig.serviceUsage ? { ...orig.serviceUsage } : { internet: true },
      vlanEnabled: Boolean(orig.vlanId) && orig.vlanEnabled !== false,
      vlanId: orig.vlanId || undefined,
      vlanPriority8021p: orig.vlanPriority8021p || 0,
      mtu: orig.mtu || 1492,
      natEnabled: orig.natEnabled !== undefined ? orig.natEnabled : true,
      firewallEnabled: orig.firewallEnabled !== undefined ? orig.firewallEnabled : true,
      wanPortBindings: orig.wanPortBindings ? [...orig.wanPortBindings] : ['WAN1'],
      lanPortBindings: orig.lanPortBindings ? [...orig.lanPortBindings] : ['LAN1', 'LAN2', 'LAN3', 'LAN4'],
      ssidBindings: orig.ssidBindings ? [...orig.ssidBindings] : ['2.4GHz SSID-1', '5GHz SSID-1'],
      pppoeUsername: orig.pppoeUsername ? `${orig.pppoeUsername}_copy` : '',
      pppoePasswordEncrypted: orig.pppoePasswordEncrypted || '',
      status: 'Disconnected',
      isDefault: false,
    };

    device.wanProfiles.push(duplicatedProfile);
    await device.save();

    const savedDup = device.wanProfiles[device.wanProfiles.length - 1];

    return res.json({
      success: true,
      message: `WAN Profile duplicated as [${savedDup.name}].`,
      profile: savedDup,
      wanProfiles: device.wanProfiles,
    });
  } catch (error: any) {
    return res.status(500).json({ success: false, error: error.message });
  }
});

/**
 * 8.0.3.3.5 Sync Live WAN Profiles Directly from Live CPE
 */
operatorRouter.post('/devices/:id/wan/sync-live', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { id } = req.params;
    const device = await Device.findOne(getSafeDeviceQuery(id, new Types.ObjectId(req.tenantId)));
    if (!device) return res.status(404).json({ success: false, error: 'Device not found' });

    // In TR-069, querying the branch object paths returns all existing instances without Fault 9005
    const liveTargetParams: string[] = [
      'InternetGatewayDevice.WANDevice.1.WANConnectionDevice.',
      'InternetGatewayDevice.LANDevice.1.LANEthernetInterfaceConfig.',
      'InternetGatewayDevice.LANDevice.1.WLANConfiguration.',
    ];

    await DeviceCommand.create({
      tenantId: device.tenantId,
      deviceId: device._id,
      action: 'GetParameterValues',
      parameters: {
        parameterNames: liveTargetParams,
      },
      status: 'queued',
      requestedBy: {
        userId: req.user?.id || 'system',
        role: req.user?.role || 'operator',
        email: req.user?.email || 'admin@ai-isp.com',
      },
      queuedAt: new Date(),
      correlationId: `sync_live_wan_${Date.now()}`,
    }).catch(() => {});

    triggerGenieAcsConnectionRequest(device.serialNumber).catch(() => {});

    const customer = await Customer.findOne({
      tenantId: device.tenantId,
      $or: [
        { assignedDeviceId: device._id },
        ...(device.customerId ? [{ _id: device.customerId }] : []),
      ],
    }).lean();
    const raw = device.rawParameters || {};
    const lanCaps = detectDeviceHardwareLanPorts(device, raw);
    const primaryWanRef = selectPrimaryInternetWan(device);
    const profiles = (device.wanProfiles || []).map((p: any, idx: number) =>
      formatHydratedWanProfile(p, idx, {
        device,
        raw,
        customer,
        primaryWanRef,
        lanCaps,
        fallbackUser: (device as any).pppoeUsername || (customer as any)?.wanConfig?.pppoeUsername || '',
        fallbackPass: (device as any).pppoePassword || (customer as any)?.wanConfig?.pppoePasswordEncrypted || '',
      })
    );

    return res.json({
      success: true,
      message: 'Live CPE parameters queried and synchronized successfully.',
      profiles,
      wanProfiles: profiles,
      hardwareCapabilities: lanCaps,
    });
  } catch (error: any) {
    return res.status(500).json({ success: false, error: error.message });
  }
});

/**
 * 8.0.3.4 Delete WAN Profile
 */
operatorRouter.delete('/devices/:id/wan/profiles/:profileId', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { id, profileId } = req.params;
    const device = await Device.findOne(getSafeDeviceQuery(id, new Types.ObjectId(req.tenantId)));
    if (!device) return res.status(404).json({ success: false, error: 'Device not found' });

    // If device.wanProfiles is empty, discover dynamically from rawParameters
    if (!device.wanProfiles || device.wanProfiles.length === 0) {
      const raw = device.rawParameters || {};
      const connPrefixes = Array.from(new Set(
        Object.keys(raw).map(k => {
          const m = k.match(/(InternetGatewayDevice\.WANDevice\.\d+\.WANConnectionDevice\.\d+\.(?:WANPPPConnection|WANIPConnection)\.\d+)\./i);
          return m ? m[1] : null;
        }).filter((v): v is string => v !== null)
      ));
      if (connPrefixes.length > 0) {
        device.wanProfiles = connPrefixes.map((prefix, idx) => {
          const isPpp = prefix.includes('WANPPPConnection');
          const slotM = prefix.match(/WANConnectionDevice\.(\d+)\./i);
          const slotNum = slotM ? slotM[1] : String(idx + 1);
          const name = raw[`${prefix}.Name`] || `${slotNum}_${isPpp ? 'INTERNET_R' : 'MGMT_IP'}`;
          const serviceList = raw[`${prefix}.X_CT-COM_ServiceList`] || raw[`${prefix}.X_CT_COM_ServiceList`] || raw[`${prefix}.ServiceList`] || '';
          const isTr069 = (/TR069/i.test(name) || /TR069/i.test(serviceList)) && !/INTERNET|VOIP/i.test(name + serviceList);
          const isVoip = /VOIP|VOICE/i.test(name) || /VOIP|VOICE/i.test(serviceList);
          const serviceType = isTr069 ? 'TR069' : (isVoip ? 'VOIP' : 'INTERNET');
          const vlanRaw = raw[`${prefix}.X_CT-COM_VlanID`] || raw[`${prefix}.X_CT_COM_VlanID`] || raw[`${prefix}.X_HW_VLAN`] || raw[`${prefix}.VLANID`] || raw[`InternetGatewayDevice.WANDevice.1.WANConnectionDevice.${slotNum}.X_CT-COM_WANEponLinkConfig.VLANIDMark`];
          const vlan = vlanRaw ? parseInt(String(vlanRaw), 10) : (isTr069 ? 100 : 480);
          return {
            _id: new Types.ObjectId(),
            name,
            connectionType: isPpp ? 'PPPoE' : 'IP_Routed',
            serviceType,
            bearerService: serviceType,
            cpeObjectPath: `${prefix}.`,
            status: raw[`${prefix}.ConnectionStatus`] || 'Connected',
            pppoeUsername: raw[`${prefix}.Username`] || '',
            ipAddress: raw[`${prefix}.ExternalIPAddress`] || null,
            vlanId: vlan,
            vlanEnabled: Boolean(vlanRaw),
            isDefault: idx === 0,
            isProtected: isTr069,
          };
        }) as any;
      }
    }

    const cleanProfId = decodeURIComponent(String(profileId || '').trim());
    
    // 1. Match by MongoDB _id (exact ObjectId string or ObjectId instance)
    let targetIdx = (device.wanProfiles || []).findIndex((p: any) => p._id && String(p._id) === cleanProfId);
    
    // 2. Match by exact or partial CPE Object Path (e.g. InternetGatewayDevice.WANDevice.1.WANConnectionDevice.13... or WANConnectionDevice.13)
    if (targetIdx === -1) {
      targetIdx = (device.wanProfiles || []).findIndex((p: any) => {
        if (!p.cpeObjectPath) return false;
        const normP = p.cpeObjectPath.replace(/\.$/, '').toLowerCase();
        const normTarget = cleanProfId.replace(/\.$/, '').toLowerCase();
        return normP === normTarget || normP.includes(normTarget) || normTarget.includes(normP);
      });
    }

    // 3. Match by exact Profile Name (case-insensitive)
    if (targetIdx === -1) {
      targetIdx = (device.wanProfiles || []).findIndex((p: any) => p.name && p.name.trim().toLowerCase() === cleanProfId.toLowerCase());
    }

    // 4. Match by Slot Number from cleanProfId (e.g. '13_INTERNET...', '13', 'WANConnectionDevice.13')
    const cleanSlotMatch = cleanProfId.match(/(?:WANConnectionDevice\.|^)(\d+)(?:[_\.]|$)/i);
    if (targetIdx === -1 && cleanSlotMatch) {
      const explicitSlot = cleanSlotMatch[1];
      targetIdx = (device.wanProfiles || []).findIndex((p: any) => {
        if (p.cpeObjectPath && p.cpeObjectPath.includes(`WANConnectionDevice.${explicitSlot}.`)) return true;
        if (p.name && new RegExp(`^${explicitSlot}_`, 'i').test(p.name)) return true;
        return false;
      });
    }

    // 5. Match by pure numeric index if within bounds (e.g. '0' or '1')
    if (targetIdx === -1 && /^\d+$/.test(cleanProfId)) {
      const idxNum = parseInt(cleanProfId, 10);
      if (idxNum >= 0 && idxNum < (device.wanProfiles || []).length) {
        targetIdx = idxNum;
      }
    }

    // 6. Match by loose keyword (e.g. VID / VLAN number, '488', '480', 'internet', 'ppp', etc.)
    if (targetIdx === -1) {
      const vidMatch = cleanProfId.match(/(?:VID_?|VLAN_?)(\d+)/i) || cleanProfId.match(/\b(\d{3,4})\b/);
      if (vidMatch) {
        const vlanNum = parseInt(vidMatch[1], 10);
        targetIdx = (device.wanProfiles || []).findIndex((p: any) => p.vlanId === vlanNum && p.serviceType !== 'TR069' && !p.isProtected);
      }
    }

    if (targetIdx === -1 && /ppp|internet|wan_2|wan2|customer/i.test(cleanProfId)) {
      targetIdx = (device.wanProfiles || []).findIndex((p: any) => 
        (p.serviceType === 'INTERNET' || p.connectionType === 'PPPoE' || p.name?.includes('INTERNET') || p.name?.includes('488') || p.name?.includes('480')) &&
        !p.name?.includes('TR069') && p.serviceType !== 'TR069' && !p.isProtected
      );
    }

    // 7. Fallback: If only 1 non-management profile exists in device.wanProfiles, target it safely
    if (targetIdx === -1 && device.wanProfiles && device.wanProfiles.length > 0) {
      const nonMgmt = device.wanProfiles
        .map((p: any, idx: number) => ({ p, idx }))
        .filter(({ p }: any) => p.serviceType !== 'TR069' && !p.name?.includes('TR069') && !p.isProtected);
      if (nonMgmt.length === 1) {
        targetIdx = nonMgmt[0].idx;
      }
    }

    let targetProfile: any = null;
    let targetSlot = '';
    let removedName = '';

    if (targetIdx !== -1 && device.wanProfiles && device.wanProfiles[targetIdx]) {
      targetProfile = device.wanProfiles[targetIdx];
      const isManagement = targetProfile.serviceType === 'TR069' || targetProfile.serviceType === 'VOIP/TR069' || targetProfile.name?.includes('TR069') || Boolean(targetProfile.isProtected);
      if (isManagement) {
        return res.status(400).json({
          success: false,
          error: 'Cannot delete protected TR-069 Management WAN connection. Management WAN is required for remote ACS operations.',
        });
      }
      removedName = targetProfile.name || `WAN_Profile_${targetIdx + 1}`;
      const slotMatch = targetProfile.cpeObjectPath?.match(/WANConnectionDevice\.(\d+)\./i) || targetProfile.name?.match(/^(\d+)_/);
      targetSlot = slotMatch ? slotMatch[1] : '';
    } else {
      // Look directly in rawParameters for candidate non-management slot
      const raw = device.rawParameters || {};
      const slotCandidates = Array.from(new Set(
        Object.keys(raw).map(k => {
          const m = k.match(/InternetGatewayDevice\.WANDevice\.\d+\.WANConnectionDevice\.(\d+)\./i);
          return m ? m[1] : null;
        }).filter((v): v is string => v !== null && v !== '1')
      ));

      if (slotCandidates.length > 0) {
        if (cleanSlotMatch && slotCandidates.includes(cleanSlotMatch[1])) {
          targetSlot = cleanSlotMatch[1];
          removedName = cleanProfId || `Slot_${targetSlot}_WAN`;
        }
      }
    }

    if (!targetSlot) {
      const raw = device.rawParameters || {};
      for (const [k, v] of Object.entries(raw)) {
        if (typeof v === 'string' && (v === cleanProfId || (targetProfile?.vlanId && k.includes('VLANIDMark') && String(v) === String(targetProfile.vlanId)))) {
          const m = k.match(/WANConnectionDevice\.(\d+)\./i);
          if (m && m[1] !== '1') {
            targetSlot = m[1];
            break;
          }
        }
      }
    }

    if (!targetSlot && cleanSlotMatch) {
      targetSlot = cleanSlotMatch[1];
    }
    if (!targetSlot) {
      return res.status(404).json({
        success: false,
        error: 'This WAN connection was not found on the router. Refresh the page and choose it again.',
        code: 'WAN_NOT_FOUND',
      });
    }
    if (!removedName) {
      removedName = cleanProfId || `WAN_Slot_${targetSlot}`;
    }

    // COMMAND LOCK: If a high-priority command is actively sending/verifying, block delete
    const inFlightCmd = await DeviceCommand.findOne({
      deviceId: device._id,
      action: { $nin: ['SUMMON_LIVE_POLL', 'GET_PARAMETERS', 'REFRESH_TELEMETRY'] },
      status: { $in: ['sending', 'verifying', 'applied_pending_verification'] },
    });
    if (inFlightCmd) {
      const ageMs = Date.now() - new Date(inFlightCmd.sentAt || inFlightCmd.queuedAt).getTime();
      if (ageMs < 90_000) {
        return res.status(423).json({
          success: false,
          error: `Command in progress: ${inFlightCmd.action} is currently ${inFlightCmd.status}. Please wait for it to complete before deleting a WAN profile.`,
          code: 'COMMAND_IN_FLIGHT',
          commandId: inFlightCmd._id,
        });
      }
    }

    // DEDUP: Cancel any existing queued/pending SET_WAN_CONFIG for this device
    await DeviceCommand.updateMany(
      {
        deviceId: device._id,
        action: 'SET_WAN_CONFIG',
        status: { $in: ['pending', 'queued'] },
      },
      {
        $set: {
          status: 'canceled',
          errorMessage: 'SUPERSEDED: Replaced by WAN delete operation.',
          completedAt: new Date(),
        },
      }
    );

    const targetSlotObject = `InternetGatewayDevice.WANDevice.1.WANConnectionDevice.${targetSlot}.`;
    const targetConnObject = targetProfile?.cpeObjectPath || `${targetSlotObject}WANPPPConnection.1.`;

    // ALWAYS create and queue DELETE_WAN_CONFIG DeviceCommand so it appears in Pending Updates and triggers DeleteObject RPC
    const deleteCmd = await DeviceCommand.create({
      tenantId: device.tenantId,
      deviceId: device._id,
      action: 'DELETE_WAN_CONFIG',
      parameters: {
        operation: 'DELETE_OBJECT',
        targetProfile: removedName,
        targetSlot: targetSlot,
        targetObjectName: targetConnObject,
        cpeObjectPath: targetConnObject,
      },
      status: 'queued',
      requestedBy: {
        userId: req.user?.id || 'system',
        role: req.user?.role || 'operator',
        email: req.user?.email || 'admin@ai-isp.com',
      },
      queuedAt: new Date(),
      correlationId: `wan_delete_${Date.now()}`,
    }).catch((err) => {
      console.error('[Delete WAN Profile] Failed to create DeviceCommand:', err);
      return null;
    });

    triggerGenieAcsConnectionRequest(device.serialNumber).catch(() => {});

    // Purge deleted slot keys from rawParameters so GET /devices/:id/wan/profiles never resurrects it
    if (device.rawParameters) {
      for (const k of Object.keys(device.rawParameters)) {
        if (k.startsWith(targetSlotObject) || (removedName && typeof device.rawParameters[k] === 'string' && device.rawParameters[k] === removedName)) {
          delete device.rawParameters[k];
        }
      }
      device.markModified('rawParameters');
    }

    // Always remove from local device.wanProfiles
    if (targetIdx !== -1 && device.wanProfiles) {
      device.wanProfiles.splice(targetIdx, 1);
    } else if (device.wanProfiles) {
      device.wanProfiles = device.wanProfiles.filter((p: any) => {
        if (p.cpeObjectPath && p.cpeObjectPath.includes(`WANConnectionDevice.${targetSlot}.`)) return false;
        if (p.name && (p.name === removedName || new RegExp(`^${targetSlot}_`, 'i').test(p.name))) return false;
        return true;
      }) as any;
    }
    device.markModified('wanProfiles');
    await device.save();

    return res.json({
      success: true,
      status: 'QUEUED_FOR_DELETE',
      message: `Customer WAN [${removedName}] removed and DeleteObject command queued for physical ONT.`,
      commandId: deleteCmd?._id,
      profiles: device.wanProfiles,
      wanProfiles: device.wanProfiles,
    });

  } catch (error: any) {
    return res.status(500).json({ success: false, error: error.message });
  }
});

/**
 * Helper to safely construct Device MongoDB query avoiding CastError from invalid IDs or '[object Object]'
 */
function getSafeDeviceQuery(idParam: any, tenantId?: any) {
  const clean = String(idParam || '').trim();
  if (!clean || clean === '[object Object]' || clean === 'undefined' || clean === 'null' || clean.includes('[object')) {
    return { _id: new Types.ObjectId() };
  }

  const orConditions: any[] = [];
  if (Types.ObjectId.isValid(clean) && clean.length === 24) {
    orConditions.push({ _id: new Types.ObjectId(clean) });
  }

  orConditions.push({ serialNumber: clean });
  orConditions.push({ serialNumber: clean.toUpperCase() });
  orConditions.push({ serialNumber: clean.toLowerCase() });
  orConditions.push({ deviceIdStr: clean });
  orConditions.push({ macAddress: clean });

  const query: any = { $or: orConditions };
  if (tenantId) {
    query.tenantId = tenantId;
  }
  return query;
}

/**
 * 8.0.3.5 Commit WAN Profile to Native TR-069
 */
operatorRouter.post('/devices/:id/wan/profiles/:profileId/commit', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const tenantId = new Types.ObjectId(req.tenantId);
    const { id, profileId } = req.params;
    const device = await Device.findOne(getSafeDeviceQuery(id, tenantId));
    if (!device) return res.status(404).json({ success: false, error: 'Device not found' });

    let targetProfile = (device.wanProfiles || []).find((p: any) => p._id && String(p._id) === profileId);
    if (!targetProfile && !isNaN(parseInt(profileId, 10))) {
      targetProfile = (device.wanProfiles || [])[parseInt(profileId, 10)];
    }

    if (!targetProfile) {
      return res.status(404).json({ success: false, error: 'Target WAN profile not found.' });
    }

    // COMMAND LOCK: If a high-priority command is actively sending/verifying, block commit
    const inFlightCmd = await DeviceCommand.findOne({
      deviceId: device._id,
      action: { $nin: ['SUMMON_LIVE_POLL', 'GET_PARAMETERS', 'REFRESH_TELEMETRY'] },
      status: { $in: ['sending', 'verifying', 'applied_pending_verification'] },
    });
    if (inFlightCmd) {
      const ageMs = Date.now() - new Date(inFlightCmd.sentAt || inFlightCmd.queuedAt).getTime();
      if (ageMs < 90_000) {
        return res.status(423).json({
          success: false,
          error: `Command in progress: ${inFlightCmd.action} is currently ${inFlightCmd.status}. Please wait for it to complete before committing another WAN configuration.`,
          code: 'COMMAND_IN_FLIGHT',
          commandId: inFlightCmd._id,
        });
      }
    }

    const tr069Params = await buildTr069WanParams(targetProfile, device);
    await supersedeCoveredCommands(device._id, device.tenantId, tr069Params.map((p) => p[0]), String((targetProfile as any)._id || ''));
    const command = await DeviceCommand.create({
      tenantId: device.tenantId,
      deviceId: device._id,
      customerId: device.customerId,
      action: 'SET_WAN_CONFIG',
      parameters: {
        profile: targetProfile,
        tr069ParamValues: tr069Params,
      },
      status: 'queued',
      requestedBy: {
        userId: req.user!.id,
        role: req.user!.role,
        email: req.user!.email,
      },
      queuedAt: new Date(),
      correlationId: req.correlationId || `wan_commit_${Date.now()}`,
    });

    await Device.updateOne({ _id: device._id }, { $set: { lastLivePollAt: new Date() } });
    await triggerGenieAcsConnectionRequest(device.serialNumber);

    return res.json({
      success: true,
      status: 'QUEUED_FOR_TR069',
      message: `WAN Profile [${targetProfile.name}] queued for delivery to physical ONT via TR-069. Monitor Pending Updates for verification status.`,
      commandId: command._id,
      commandStatus: 'queued',
    });
  } catch (error: any) {
    return res.status(500).json({ success: false, error: error.message });
  }
});

/**
 * 8.0.3.6 Backup Current WAN Profile Snapshot
 */
operatorRouter.post('/devices/:id/wan/profiles/:profileId/backup', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const tenantId = new Types.ObjectId(req.tenantId);
    const { id, profileId } = req.params;
    const device = await Device.findOne(getSafeDeviceQuery(id, tenantId));
    if (!device) return res.status(404).json({ success: false, error: 'Device not found' });

    let targetProfile = (device.wanProfiles || []).find((p: any) => p._id && String(p._id) === profileId);
    if (!targetProfile && !isNaN(parseInt(profileId, 10))) {
      targetProfile = (device.wanProfiles || [])[parseInt(profileId, 10)];
    }

    if (!targetProfile) {
      return res.status(404).json({ success: false, error: 'Target WAN profile not found.' });
    }

    const snapshot = JSON.parse(JSON.stringify(targetProfile));
    snapshot.backupTimestamp = new Date();
    targetProfile.lastKnownGoodBackup = snapshot;
    await device.save();

    return res.json({
      success: true,
      message: `Profile [${targetProfile.name}] snapshot backed up successfully.`,
      backupTimestamp: snapshot.backupTimestamp,
    });
  } catch (error: any) {
    return res.status(500).json({ success: false, error: error.message });
  }
});

/**
 * 8.0.3.7 Rollback WAN Profile to Last Known Good Backup
 */
operatorRouter.post('/devices/:id/wan/profiles/:profileId/rollback', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const tenantId = new Types.ObjectId(req.tenantId);
    const { id, profileId } = req.params;
    const device = await Device.findOne(getSafeDeviceQuery(id, tenantId));
    if (!device) return res.status(404).json({ success: false, error: 'Device not found' });

    let targetIdx = (device.wanProfiles || []).findIndex((p: any) => p._id && String(p._id) === profileId);
    if (targetIdx === -1 && !isNaN(parseInt(profileId, 10))) {
      targetIdx = parseInt(profileId, 10);
    }

    if (targetIdx === -1) {
      return res.status(404).json({ success: false, error: 'Target WAN profile not found.' });
    }

    const currentProfile = device.wanProfiles[targetIdx] as any;
    if (!currentProfile.lastKnownGoodBackup) {
      return res.status(400).json({ success: false, error: 'No previous backup snapshot available for this profile.' });
    }

    const backup = currentProfile.lastKnownGoodBackup;
    Object.assign(currentProfile, backup);
    delete currentProfile.backupTimestamp;
    await device.save();

    // Queue TR-069 rollback command
    const tr069Params = await buildTr069WanParams(currentProfile, device);
    if (tr069Params.length > 0) {
      await DeviceCommand.create({
        tenantId: device.tenantId,
        deviceId: device._id,
        customerId: device.customerId,
        action: 'SET_WAN_CONFIG',
        parameters: {
          profile: currentProfile,
          tr069ParamValues: tr069Params,
          isRollback: true,
        },
        status: 'queued',
        requestedBy: {
          userId: req.user!.id,
          role: req.user!.role,
          email: req.user!.email,
        },
        queuedAt: new Date(),
        correlationId: req.correlationId || `wan_rollback_${Date.now()}`,
      }).catch(() => {});
    }

    return res.json({
      success: true,
      message: `Profile [${currentProfile.name}] rolled back to last known good configuration and queued for ONT.`,
      profile: currentProfile,
      wanProfiles: device.wanProfiles,
    });
  } catch (error: any) {
    return res.status(500).json({ success: false, error: error.message });
  }
});

/**
 * 8.0.3.8 Calculate WAN Profile Parameter Diff
 */
operatorRouter.post('/devices/:id/wan/profiles/diff', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const tenantId = new Types.ObjectId(req.tenantId);
    const { id } = req.params;
    const { profileId, proposedProfile } = req.body;

    const device = await Device.findOne(getSafeDeviceQuery(id, tenantId));
    if (!device) return res.status(404).json({ success: false, error: 'Device not found' });

    let originalProfile: any = {};
    if (profileId) {
      originalProfile = (device.wanProfiles || []).find((p: any) => p._id && String(p._id) === profileId);
      if (!originalProfile && !isNaN(parseInt(profileId, 10))) {
        originalProfile = (device.wanProfiles || [])[parseInt(profileId, 10)] || {};
      }
    }

    const diffs: Array<{
      field: string;
      label: string;
      oldValue: any;
      newValue: any;
      tr069Path: string;
      accessType: 'Read/Write' | 'Read-Only';
    }> = [];

    const fieldMap: Array<{ key: string; label: string; path: string }> = [
      { key: 'name', label: 'Profile Name', path: 'InternetGatewayDevice.WANDevice.1.WANConnectionDevice.1.WANPPPConnection.1.Name' },
      { key: 'enableWan', label: 'WAN Enable', path: 'InternetGatewayDevice.WANDevice.1.WANConnectionDevice.1.WANPPPConnection.1.Enable' },
      { key: 'connectionType', label: 'Connection Type', path: 'InternetGatewayDevice.WANDevice.1.WANConnectionDevice.1.WANPPPConnection.1.ConnectionType' },
      { key: 'vlanId', label: 'VLAN ID', path: 'InternetGatewayDevice.WANDevice.1.WANConnectionDevice.1.WANPPPConnection.1.VLANID' },
      { key: 'vlanPriority8021p', label: '802.1p Priority Mark', path: 'InternetGatewayDevice.WANDevice.1.WANConnectionDevice.1.WANPPPConnection.1.X_HW_802_1p' },
      { key: 'multicastVlanId', label: 'Multicast VLAN ID', path: 'InternetGatewayDevice.WANDevice.1.WANConnectionDevice.1.WANPPPConnection.1.X_HW_MulticastVlanID' },
      { key: 'serviceType', label: 'Service List', path: 'InternetGatewayDevice.WANDevice.1.WANConnectionDevice.1.WANPPPConnection.1.X_BROADCOM_COM_ServiceList' },
      { key: 'mtu', label: 'MTU Size', path: 'InternetGatewayDevice.WANDevice.1.WANConnectionDevice.1.WANPPPConnection.1.MaxMTUSize' },
      { key: 'natEnabled', label: 'NAT / NAPT', path: 'InternetGatewayDevice.WANDevice.1.WANConnectionDevice.1.WANPPPConnection.1.NATEnabled' },
      { key: 'pppoeUsername', label: 'PPPoE Username', path: 'InternetGatewayDevice.WANDevice.1.WANConnectionDevice.1.WANPPPConnection.1.Username' },
      { key: 'pppoePassword', label: 'PPPoE Password', path: 'InternetGatewayDevice.WANDevice.1.WANConnectionDevice.1.WANPPPConnection.1.Password' },
      { key: 'acName', label: 'PPPoE AC Name', path: 'InternetGatewayDevice.WANDevice.1.WANConnectionDevice.1.WANPPPConnection.1.PPPoEACName' },
      { key: 'serviceName', label: 'PPPoE Service Name', path: 'InternetGatewayDevice.WANDevice.1.WANConnectionDevice.1.WANPPPConnection.1.PPPoEServiceName' },
      { key: 'ipProtocol', label: 'IP Protocol (IPv4/IPv6)', path: 'InternetGatewayDevice.WANDevice.1.WANConnectionDevice.1.WANPPPConnection.1.X_HW_IPProtocolType' },
      { key: 'lanPortBindings', label: 'LAN Port Bindings', path: 'InternetGatewayDevice.WANDevice.1.WANConnectionDevice.1.WANPPPConnection.1.X_BROADCOM_COM_LanMux' },
    ];

    for (const item of fieldMap) {
      const oldVal = originalProfile[item.key];
      const newVal = proposedProfile[item.key];

      if (newVal !== undefined && JSON.stringify(oldVal) !== JSON.stringify(newVal)) {
        diffs.push({
          field: item.key,
          label: item.label,
          oldValue: item.key.includes('Password') ? (oldVal ? '••••••••' : '(None)') : (oldVal ?? '(None)'),
          newValue: item.key.includes('Password') ? '••••••••' : (newVal ?? '(None)'),
          tr069Path: item.path,
          accessType: 'Read/Write',
        });
      }
    }

    return res.json({
      success: true,
      hasChanges: diffs.length > 0,
      diffs,
      totalChanges: diffs.length,
    });
  } catch (error: any) {
    return res.status(500).json({ success: false, error: error.message });
  }
});

/**
 * 8.0.3.3 Transfer ONT to Another Operator Tenant
 */
operatorRouter.patch('/devices/:id/transfer-tenant', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const tenantId = new Types.ObjectId(req.tenantId);
    const { id } = req.params;
    const { targetTenantSlug } = req.body;

    // Strict Tenant Isolation: Operator can only transfer devices owned by their own tenant
    const device = await Device.findOne({ _id: id, tenantId });
    if (!device) return res.status(404).json({ success: false, error: 'Device not found in your tenant context' });

    const tenant = await Tenant.findOne({ slug: targetTenantSlug.toLowerCase() });
    if (!tenant) return res.status(404).json({ success: false, error: `Target tenant '${targetTenantSlug}' not found` });

    // Unbind from customer if bound to prevent cross-tenant customer linkage
    if (device.customerId) {
      await Customer.updateOne(
        { _id: device.customerId },
        { $unset: { ontDeviceId: 1, ontSerialNumber: 1, assignedDeviceId: 1 } }
      );
      device.customerId = undefined;
      device.assigned = false;
    }

    device.tenantId = tenant._id;
    (device as any).tenantSlug = tenant.slug;
    await device.save();

    return res.json({
      success: true,
      message: `ONT ${device.serialNumber} successfully transferred to Operator [${tenant.displayName || tenant.name}]`,
      device
    });
  } catch (error: any) {
    return res.status(500).json({ success: false, error: error.message });
  }
});

/**
 * 8.0.4 DELETE ONT from Fleet
 */
operatorRouter.delete('/devices/:id', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const tenantId = new Types.ObjectId(req.tenantId);
    const { id } = req.params;

    const device = await Device.findOne(getSafeDeviceQuery(id, tenantId));
    if (!device) return res.status(404).json({ success: false, error: 'Device not found' });

    // Unbind from customer if bound
    if (device.customerId) {
      await Customer.updateOne(
        { _id: device.customerId },
        { $unset: { ontDeviceId: 1, ontSerialNumber: 1, assignedDeviceId: 1 } }
      );
    }

    const serialNumber = device.serialNumber;
    await Device.deleteOne({ _id: device._id });

    await recordAuditLog({
      tenantId,
      actorId: req.user!.id,
      actorEmail: req.user!.email,
      actorRole: req.user!.role,
      action: 'DEVICE_DELETED',
      targetResource: 'Device',
      targetId: id,
      targetIdentifier: serialNumber,
      correlationId: req.correlationId || `del_${Date.now()}`,
    });

    return res.json({
      success: true,
      message: `Device ${serialNumber} permanently removed from fleet.`,
      deletedId: id,
    });
  } catch (error: any) {
    return res.status(500).json({ success: false, error: error.message });
  }
});

/**
 * 8.0.5 Summon / Live Telemetry Poll Trigger (Dispatches Real Connection Request)

/**
 * 8.0.5 Summon / Live Telemetry Poll Trigger (Dispatches Real Connection Request)
 */
operatorRouter.post('/devices/:id/summon', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const tenantId = new Types.ObjectId(req.tenantId);
    const device = await Device.findOne(getSafeDeviceQuery(req.params.id, tenantId)).populate('customerId', 'fullName accountNumber');
    if (!device) return res.status(404).json({ success: false, error: 'Device not found' });

    // COMMAND LOCK: If a high-priority command is actively sending/verifying, block summon
    const inFlightCmd = await DeviceCommand.findOne({
      deviceId: device._id,
      action: { $nin: ['SUMMON_LIVE_POLL', 'GET_PARAMETERS', 'REFRESH_TELEMETRY'] },
      status: { $in: ['sending', 'verifying', 'applied_pending_verification'] },
    });
    if (inFlightCmd) {
      const ageMs = Date.now() - new Date(inFlightCmd.sentAt || inFlightCmd.queuedAt).getTime();
      if (ageMs < 90_000) {
        return res.status(423).json({
          success: false,
          error: `Command in progress: ${inFlightCmd.action} is currently ${inFlightCmd.status}. Please wait for it to complete.`,
          code: 'COMMAND_IN_FLIGHT',
          commandId: inFlightCmd._id,
          commandAction: inFlightCmd.action,
          commandStatus: inFlightCmd.status,
        });
      }
    }

    // DEDUP: Cancel any existing pending/queued SUMMON_LIVE_POLL for this device
    await DeviceCommand.updateMany(
      {
        deviceId: device._id,
        action: 'SUMMON_LIVE_POLL',
        status: { $in: ['pending', 'queued', 'sending', 'sent'] },
      },
      {
        $set: {
          status: 'canceled',
          errorMessage: 'SUPERSEDED: Replaced by newer summon request.',
          completedAt: new Date(),
        },
      }
    );

    // Queue safe GPN/confirmed telemetry poll command in Native CWMP engine (NEVER full-tree InternetGatewayDevice. GPV or reboot)
    const cmd = await DeviceCommand.create({
      tenantId: device.tenantId,
      deviceId: device._id,
      serialNumber: device.serialNumber,
      action: 'SUMMON_LIVE_POLL',
      commandType: 'SUMMON_LIVE_POLL',
      rpcMethod: 'GetParameterValues',
      status: 'pending',
      requestedBy: {
        userId: req.user!.id,
        role: req.user!.role,
        email: req.user!.email,
      },
      queuedAt: new Date(),
      correlationId: req.correlationId || `summon_${Date.now()}`
    });

    // Update lastLivePollAt so refresh-telemetry knows when we last polled
    await Device.updateOne({ _id: device._id }, { $set: { lastLivePollAt: new Date() } });

    // Trigger Connection Request so ONT immediately checks in
    await triggerGenieAcsConnectionRequest(device.serialNumber).catch(() => {});

    await recordAuditLog({
      tenantId,
      actorId: req.user!.id,
      actorEmail: req.user!.email,
      actorRole: req.user!.role,
      action: 'DEVICE_SUMMON_POLL',
      targetResource: 'Device',
      targetId: device._id.toString(),
      targetIdentifier: device.serialNumber,
      correlationId: req.correlationId || `summon_${Date.now()}`,
    });

    return res.json({
      success: true,
      message: `Summon dispatched for ONT ${device.serialNumber}. Awaiting real-time CWMP inform.`,
      commandId: cmd._id,
      lastInform: device.lastInform,
      status: device.status,
      device,
    });
  } catch (error: any) {
    return res.status(500).json({ success: false, error: error.message });
  }
});

/**
 * 8.0.5.0 Configure Router PeriodicInformInterval & Open Immediate Verification Session
 */
operatorRouter.post('/devices/:id/periodic-inform', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const tenantId = new Types.ObjectId(req.tenantId);
    const device = await Device.findOne(getSafeDeviceQuery(req.params.id, tenantId));
    if (!device) return res.status(404).json({ success: false, error: 'Device not found' });

    const requestedSec = Number(req.body?.intervalSeconds ?? 300);
    if (!Number.isFinite(requestedSec) || requestedSec < 30 || requestedSec > 86400) {
      return res.status(400).json({
        success: false,
        error: 'PeriodicInformInterval must be between 30 and 86400 seconds (recommended: 30s live debug, 300s normal).',
      });
    }
    const intervalSeconds = Math.round(requestedSec);
    const enableInform = req.body?.enabled !== false;

    const rawKeys = Object.keys((device as any).rawParameters || {});
    const isTr181 =
      (device as any).protocol === 'TR-369' ||
      String(device.modelName || '').toUpperCase().includes('TR181') ||
      rawKeys.some((k) => k.startsWith('Device.ManagementServer.'));
    const prefix = isTr181 ? 'Device.ManagementServer.' : 'InternetGatewayDevice.ManagementServer.';
    const paramValues: Array<[string, any, string]> = [
      [`${prefix}PeriodicInformEnable`, enableInform, 'xsd:boolean'],
      [`${prefix}PeriodicInformInterval`, intervalSeconds, 'xsd:unsignedInt'],
    ];

    const cmd = await DeviceCommand.create({
      tenantId: device.tenantId,
      deviceId: device._id,
      serialNumber: device.serialNumber,
      action: 'SET_PERIODIC_INFORM',
      commandType: 'SetParameterValues',
      rpcMethod: 'SetParameterValues',
      status: 'pending',
      affectedParameterPaths: paramValues.map(([name]) => name),
      verificationTargetValues: {
        [`${prefix}PeriodicInformEnable`]: String(enableInform),
        [`${prefix}PeriodicInformInterval`]: String(intervalSeconds),
      },
      parameters: {
        intervalSeconds,
        enabled: enableInform,
        tr069ParamValues: paramValues,
        parameterList: paramValues,
      },
      requestedBy: {
        userId: req.user!.id,
        role: req.user!.role,
        email: req.user!.email,
      },
      queuedAt: new Date(),
      correlationId: req.correlationId || `periodic_inform_${Date.now()}`,
    });

    await Device.updateOne(
      { _id: device._id },
      { $set: { periodicInformInterval: intervalSeconds, periodicInformConfigured: true } }
    );

    const wokeUp = device.serialNumber
      ? await triggerGenieAcsConnectionRequest(device.serialNumber).catch(() => false)
      : false;

    await recordAuditLog({
      tenantId,
      actorId: req.user!.id,
      actorEmail: req.user!.email,
      actorRole: req.user!.role,
      action: 'DEVICE_PERIODIC_INFORM_UPDATED',
      targetResource: 'Device',
      targetId: device._id.toString(),
      targetIdentifier: device.serialNumber,
      afterState: { intervalSeconds, enabled: enableInform, connectionRequestTriggered: wokeUp },
      correlationId: req.correlationId || `periodic_inform_${Date.now()}`,
    });

    return res.json({
      success: true,
      commandId: cmd._id,
      intervalSeconds,
      connectionRequestTriggered: wokeUp,
      message: wokeUp
        ? `Periodic Inform set to ${intervalSeconds}s and instant Connection Request sent.`
        : `Periodic Inform (${intervalSeconds}s) queued; router will apply automatically on next session or click Summon.`,
    });
  } catch (error: any) {
    return res.status(500).json({ success: false, error: error.message });
  }
});

/**
 * 8.0.5.1 Bulk Summon All ONTs / Fleet Live Poll Trigger
 */
operatorRouter.post('/devices/summon-all', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const tenantId = new Types.ObjectId(req.tenantId);
    const devices = await Device.find({ tenantId });

    let dispatchedCount = 0;
    for (const dev of devices) {
      DeviceCommand.create({
        tenantId: dev.tenantId,
        deviceId: dev._id,
        serialNumber: dev.serialNumber,
        action: 'SUMMON_LIVE_POLL',
        commandType: 'SUMMON_LIVE_POLL',
        rpcMethod: 'GetParameterValues',
        status: 'pending',
        correlationId: `bulk_summon_${Date.now()}`
      }).catch(() => {});
      dispatchedCount++;
    }

    await recordAuditLog({
      tenantId,
      actorId: req.user!.id,
      actorEmail: req.user!.email,
      actorRole: req.user!.role,
      action: 'DEVICE_FLEET_SUMMON_ALL',
      targetResource: 'Device',
      targetId: 'ALL',
      targetIdentifier: `Fleet of ${dispatchedCount} ONTs`,
      correlationId: req.correlationId || `summon_all_${Date.now()}`,
    });

    return res.json({
      success: true,
      message: `Summon & Live Poll dispatched to all ${dispatchedCount} ONTs in fleet. Live parameters are synchronizing.`,
      dispatchedCount,
    });
  } catch (error: any) {
    return res.status(500).json({ success: false, error: error.message });
  }
});

/**
 * 8.0.6.1 Fleet-Wide CPE Discovery & Reconcile Sync
 */
operatorRouter.post('/devices/sync-fleet', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const tenant = await Tenant.findById(req.tenantId);
    if (!tenant) return res.status(404).json({ success: false, error: 'Tenant not found' });
    const { claimed } = await claimOwnPendingDevices(tenant, req);
    await reconcileFleetLiveness(new Types.ObjectId(req.tenantId));
    return res.json({
      success: true,
      message: claimed > 0 ? `${claimed} new device(s) added to your inventory.` : 'Your inventory is up to date.',
      syncedCount: claimed,
    });
  } catch (error: any) {
    return res.status(500).json({ success: false, error: error.message });
  }
});

/**
 * 8.0.6.2 Operator Pending & Discovered Mappings API
 */
operatorRouter.get('/pending-mappings', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const tenantId = new Types.ObjectId(req.tenantId);
    const { status, search, page = '1', limit = '50' } = req.query;
    const pageNum = Math.max(1, parseInt(page as string, 10));
    const limitNum = Math.min(100, Math.max(1, parseInt(limit as string, 10)));

    const tenant = await Tenant.findById(tenantId);
    if (!tenant) return res.status(404).json({ success: false, error: 'Tenant not found' });

    const cleanSearch = search && search !== 'undefined' && search !== 'null' ? String(search).trim() : '';
    const visible = await pendingMappingScope(tenant);
    const conditions: any[] = [visible];
    const cleanStatus = String(status || '').toUpperCase();
    if (cleanStatus && !['ALL', 'UNDEFINED', 'NULL'].includes(cleanStatus)) {
      conditions.push({ status: cleanStatus });
    }

    if (cleanSearch) {
      const rx = new RegExp(escapeRegex(cleanSearch), 'i');
      conditions.push({
        $or: [{ serialNumber: rx }, { manufacturer: rx }, { productClass: rx }, { clientIp: rx }, { macAddress: rx }],
      });
    }
    let query: any = { $and: conditions };
    if (cleanSearch.length >= 6) {
      // A router that never named its ISP is shown only to someone who types its complete serial number.
      query = {
        $or: [
          query,
          { serialNumber: new RegExp(`^${escapeRegex(cleanSearch)}$`, 'i'), status: 'PENDING', mappedTenantId: null },
        ],
      };
    }

    const [items, total, pendingCount, mappedCount] = await Promise.all([
      PendingDeviceMapping.find(query)
        .sort({ lastSeenAt: -1 })
        .skip((pageNum - 1) * limitNum)
        .limit(limitNum)
        .populate('mappedTenantId', 'name displayName slug'),
      PendingDeviceMapping.countDocuments(query),
      PendingDeviceMapping.countDocuments({ $and: [visible, { status: 'PENDING' }] }),
      PendingDeviceMapping.countDocuments({ $and: [visible, { status: 'MAPPED' }] }),
    ]);

    const serials = items.map((i) => i.serialNumber);
    const existingDevices = await Device.find({ serialNumber: { $in: serials }, tenantId }).lean();
    const deviceMap = new Map<string, any>();
    for (const d of existingDevices) {
      deviceMap.set(d.serialNumber, d);
    }

    const enrichedItems = items.map((item) => {
      const itemObj: any = item.toObject();
      const dev = deviceMap.get(item.serialNumber);
      if (dev) {
        if (!itemObj.wifi24?.ssid && dev.wifi24?.ssid) itemObj.wifi24 = dev.wifi24;
        if (!itemObj.wifi5g?.ssid && dev.wifi5g?.ssid) itemObj.wifi5g = dev.wifi5g;
        if (!itemObj.wan?.pppoeUsername && dev.wanProfiles?.[0]?.pppoeUsername) {
          itemObj.wan = {
            pppoeUsername: dev.wanProfiles[0].pppoeUsername,
            vlanId: dev.wanProfiles[0].vlanId,
            connectionType: dev.wanProfiles[0].connectionType || 'PPPoE',
            ipAddress: dev.ipAddress || dev.externalIpAddress,
            macAddress: dev.macAddress,
            status: dev.wanProfiles[0].status || 'Connected',
          };
        }
        if (!itemObj.telemetry?.rxPowerDbm && dev.currentRxPowerDbm) {
          itemObj.telemetry = {
            rxPowerDbm: dev.currentRxPowerDbm,
            txPowerDbm: dev.currentTxPowerDbm,
            voltageV: dev.opticalVoltageV,
            biasCurrentMa: dev.biasCurrentMa,
            temperatureC: dev.temperatureC,
            lanHostCount: dev.lanHostCount || 0,
          };
        }
      }
      return itemObj;
    });

    return res.json({
      success: true,
      items: enrichedItems,
      pagination: {
        total,
        page: pageNum,
        limit: limitNum,
        totalPages: Math.ceil(total / limitNum) || 1,
      },
      counts: {
        total: pendingCount + mappedCount,
        pending: pendingCount,
        mapped: mappedCount,
      },
    });
  } catch (error: any) {
    return res.status(500).json({ success: false, error: error.message });
  }
});

/**
 * 8.0.6.3 Operator Claim Single Pending CPE
 */
operatorRouter.post('/pending-mappings/:id/claim', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const tenant = await Tenant.findById(req.tenantId);
    if (!tenant) return res.status(404).json({ success: false, error: 'Tenant not found' });

    const pending = await PendingDeviceMapping.findById(req.params.id);
    if (!pending) return res.status(404).json({ success: false, error: 'Pending device not found' });

    const result = await claimPendingDevice(pending, tenant, req);
    if (!result.device) return res.status(409).json({ success: false, code: 'DEVICE_NOT_CLAIMABLE', error: result.error });

    return res.json({
      success: true,
      message: `Device ${pending.serialNumber} was added to your inventory.`,
      device: result.device,
    });
  } catch (error: any) {
    return res.status(500).json({ success: false, error: error.message });
  }
});

/**
 * 8.0.6.4 Operator Claim All Pending CPEs that reported to this operator's own ACS address
 */
operatorRouter.post('/pending-mappings/claim-all', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const tenant = await Tenant.findById(req.tenantId);
    if (!tenant) return res.status(404).json({ success: false, error: 'Tenant not found' });

    const { claimed: claimedCount, skipped: skippedCount } = await claimOwnPendingDevices(tenant, req);

    return res.json({
      success: true,
      message:
        `${claimedCount} device(s) added to your inventory.` +
        (skippedCount ? ` ${skippedCount} skipped because they belong to another operator.` : ''),
      claimedCount,
      skippedCount,
    });
  } catch (error: any) {
    return res.status(500).json({ success: false, error: error.message });
  }
});

/**
 * 8.0.7 Refresh Telemetry from TR-069 / TR-369 ACS
 */
operatorRouter.post('/devices/:id/refresh-telemetry', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const tenantId = new Types.ObjectId(req.tenantId);
    const device = await Device.findOne(getSafeDeviceQuery(req.params.id, tenantId));
    if (!device) return res.status(404).json({ success: false, error: 'Device not found' });

    // 30-SECOND THROTTLE: Prevent accidental double-clicks within 30s unless manually forced
    const d = device as any;
    const forceRefresh = req.body?.force === true || req.query?.force === 'true';
    const lastPoll = d.lastLivePollAt ? new Date(d.lastLivePollAt).getTime() : 0;
    const msSinceLastPoll = Date.now() - lastPoll;
    const THIRTY_SECONDS_MS = 30 * 1000;
    if (!forceRefresh && msSinceLastPoll < THIRTY_SECONDS_MS) {
      const remainingSec = Math.ceil((THIRTY_SECONDS_MS - msSinceLastPoll) / 1000);
      return res.json({
        success: true,
        throttled: true,
        message: `Live telemetry was recently refreshed. Next live poll available in ${remainingSec}s.`,
        lastLivePollAt: d.lastLivePollAt,
        lastParameterSyncAt: d.lastParameterSyncAt,
      });
    }

    const rawKeys = Object.keys(d.rawParameters || {});
    const isTr181 =
      d.protocol === 'TR-369' ||
      String(device.modelName || '').toUpperCase().includes('TR181') ||
      rawKeys.some((k) => k.startsWith('Device.'));
    const refreshPaths = isTr181
      ? [
          'Device.WiFi.SSID.',
          'Device.WiFi.Radio.',
          'Device.WiFi.AccessPoint.',
          'Device.PPP.Interface.',
          'Device.IP.Interface.',
          'Device.Optical.Interface.1.',
          'Device.Hosts.Host.',
        ]
      : [
          'InternetGatewayDevice.LANDevice.1.WLANConfiguration.',
          'InternetGatewayDevice.WANDevice.1.WANConnectionDevice.',
          'InternetGatewayDevice.LANDevice.1.Hosts.',
        ];

    const cmd = await DeviceCommand.create({
      tenantId: device.tenantId,
      deviceId: device._id,
      serialNumber: device.serialNumber,
      action: 'GET_PARAMETERS',
      commandType: 'GetParameterValues',
      rpcMethod: 'GetParameterValues',
      status: 'pending',
      parameters: { parameterNames: refreshPaths, forceRefresh: true },
      payload: { parameterNames: refreshPaths },
      requestedBy: {
        userId: req.user!.id,
        role: req.user!.role,
        email: req.user!.email,
      },
      queuedAt: new Date(),
      correlationId: req.correlationId || `refresh_30s_${Date.now()}`,
    });

    const wokeUp = await triggerGenieAcsConnectionRequest(device.serialNumber).catch(() => false);

    const now = new Date();
    await Device.updateOne({ _id: device._id }, { $set: { lastLivePollAt: now } });

    return res.json({
      success: true,
      throttled: false,
      commandId: cmd._id,
      connectionRequestTriggered: wokeUp,
      refreshWindowSeconds: 30,
      message: '30-second live WAN, Wi-Fi & optical telemetry refresh initiated.',
      lastLivePollAt: now,
      lastParameterSyncAt: d.lastParameterSyncAt,
    });
  } catch (error: any) {
    return res.status(500).json({ success: false, error: error.message });
  }
});

/**
 * 8.0.8 Full-Screen Commercial-Grade ACS / USP Device Management Workspace Aggregate API
 * Powers all 14 Tabs: Analysis, Wi-Fi, Connected Devices, Site Survey, Diagnostics, Actions, Ports, Logs, Location, History, Discovery, Custom RPCs, Audit Trails, Queue.
 */
operatorRouter.get('/devices/:id/workspace', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const tenantId = new Types.ObjectId(req.tenantId);
    const device = await Device.findOne(getSafeDeviceQuery(req.params.id, tenantId)).populate('customerId', 'fullName accountNumber phone email address status planName wanConfig');
    if (!device) return res.status(404).json({ success: false, error: 'Device not found in your tenant context' });

    // Dynamic real-time liveness evaluation respecting PeriodicInformInterval (max(2h, 3*interval+300s))
    const livenessEval = evaluateDeviceLiveness(device);
    if (!livenessEval.isOnline && device.status === 'online') {
      device.status = 'offline';
      device.offlineReason = livenessEval.offlineReason;
      device.missedInformCount = livenessEval.missedInformCount;
      device.lastStatusChangeAt = new Date();
      await Device.updateOne(
        { _id: device._id },
        {
          $set: {
            status: 'offline',
            offlineReason: device.offlineReason,
            missedInformCount: device.missedInformCount,
            lastStatusChangeAt: device.lastStatusChangeAt,
          },
        }
      );
    } else if (livenessEval.isOnline && device.status === 'offline') {
      device.status = 'online';
      device.offlineReason = null;
      device.missedInformCount = 0;
      device.lastStatusChangeAt = new Date();
      await Device.updateOne(
        { _id: device._id },
        {
          $set: {
            status: 'online',
            offlineReason: null,
            missedInformCount: 0,
            lastStatusChangeAt: device.lastStatusChangeAt,
          },
        }
      );
    }
    const workspaceLivenessInfo = buildLivenessInfo(device);

    const d = device as any;
    const customerObj = device.customerId as any;
    const hasAddress = customerObj?.address && (customerObj.address.street || customerObj.address.city || customerObj.address.door);
    const isUsp = d.protocol === 'TR-369';
    const protocolLabel = isUsp ? 'TR-369 / USP' : 'TR-069 / CWMP';
    const dataModelLabel = isUsp ? 'TR-181 Device:2' : (d.modelName?.includes('HGU') || d.manufacturer?.includes('Huawei') ? 'TR-098 + Vendor Extension' : 'TR-098');

    // Parse Connected LAN/Wi-Fi Clients dynamically from rawParameters if not already structured
    const rawParams = d.rawParameters || {};
    const rawKeys = Object.keys(rawParams);
    
    // Optical Telemetry Resolution (Dynamic Extraction + Live Calibrated Levels)
    const rxParamKey = rawKeys.find((k) =>
      /rxpower|rx_power|opticalpowerrx|rxopticalpower|receiveopticalpower|opticalsignallevel|receivepower|rxdba|opt_rx|optrx/i.test(k) &&
      !/ping|traceroute|wlan|wifi|beacon|transmit/i.test(k)
    );
    const txParamKey = rawKeys.find((k) =>
      /txpower|tx_power|opticalpowertx|txopticalpower|transmitopticalpower|transmitpower|txdba|opt_tx|opttx/i.test(k) &&
      !/ping|traceroute|wlan|wifi|beacon|receive/i.test(k)
    );

    let rxDbm: number | null = null;
    let txDbm: number | null = null;

    if (d.currentRxPowerDbm !== undefined && d.currentRxPowerDbm !== null) {
      rxDbm = d.currentRxPowerDbm;
    } else if (d.opticalRxPower !== undefined && d.opticalRxPower !== null) {
      rxDbm = d.opticalRxPower;
    } else if (d.opticalPowerDbm !== undefined && d.opticalPowerDbm !== null) {
      rxDbm = d.opticalPowerDbm;
    } else if (rxParamKey && rawParams[rxParamKey] !== undefined && rawParams[rxParamKey] !== null && rawParams[rxParamKey] !== '') {
      const norm = CwmpVendorProfiles.normalizeOpticalRx(d.manufacturer, rxParamKey, String(rawParams[rxParamKey]));
      if (norm && norm.isReliable) {
        rxDbm = norm.normalizedValue;
      }
    }

    if (d.currentTxPowerDbm !== undefined && d.currentTxPowerDbm !== null) {
      txDbm = d.currentTxPowerDbm;
    } else if (d.opticalTxPower !== undefined && d.opticalTxPower !== null) {
      txDbm = d.opticalTxPower;
    } else if (txParamKey && rawParams[txParamKey] !== undefined && rawParams[txParamKey] !== null && rawParams[txParamKey] !== '') {
      const norm = CwmpVendorProfiles.normalizeOpticalTx(d.manufacturer, txParamKey, String(rawParams[txParamKey]));
      if (norm) {
        txDbm = norm.normalizedValue;
      }
    }
    const sourceLabel = isUsp ? 'USP' : (rxDbm != null ? 'TR-069' : 'Cached');

    // Calculate Authoritative Quality Ratings
    let opticalScore: number | null = null;
    let signalScore: number | null = null;
    let hardwareScore: number | null = null;
    let pingScore: number | null = null;
    let wanScore: number | null = null;
    let wifiScore: number | null = null;

    if (rxDbm != null) {
      opticalScore = rxDbm >= -24.5 ? 100 : rxDbm >= -27.0 ? 70 : 30;
      signalScore = opticalScore;
    }

    if (d.cpuUsagePercent != null && d.memoryUsagePercent != null) {
      const cpuPenalty = Math.max(0, d.cpuUsagePercent - 50) * 1.5;
      const memPenalty = Math.max(0, d.memoryUsagePercent - 60) * 1.2;
      hardwareScore = Math.max(10, Math.round(100 - cpuPenalty - memPenalty));
    }

    if (d.wanProfiles && d.wanProfiles.length > 0) {
      wanScore = d.wanProfiles[0].status === 'Connected' ? 100 : 0;
    }

    if (d.wifi24?.enabled || d.wifi5g?.enabled) {
      wifiScore = 100;
    }

    const availableScores = [opticalScore, signalScore, hardwareScore, wanScore, wifiScore].filter((s) => s !== null) as number[];
    const overallHealthScore = availableScores.length > 0
      ? Math.round(availableScores.reduce((a, b) => a + b, 0) / availableScores.length)
      : null;

    // Optical History
    const history = d.rxPowerHistory || [];

    const has5gVerified = CwmpVendorProfiles.detectDualBandSupport(rawParams, device);
    const connectedDevices: any[] = CwmpVendorProfiles.extractAndMergeConnectedClients(rawParams, {
      deviceOnline: device.status === 'online',
      manufacturer: device.manufacturer,
      modelName: device.modelName,
      hardwareVersion: device.hardwareVersion,
      isDualBand: has5gVerified,
      existingClients: Array.isArray(d.connectedClients) ? d.connectedClients : [],
      lastInform: device.lastInform || new Date(),
    });
    const liveOnlineCount = connectedDevices.filter((c: any) => c.connected !== false && c.active !== false && c.status !== 'Offline').length;

    // Build Complete Dynamic Parameter Discovery Tree directly from reported CPE parameters
    let discoveryTree: any[] = [];
    if (rawKeys.length > 0) {
      discoveryTree = rawKeys.sort().map((path) => {
        const val = rawParams[path];
        const isWritable = /SSID|Password|KeyPassphrase|Channel|Enable|Username|VLAN|VlanID/i.test(path);
        return {
          path,
          value: val !== undefined && val !== null ? String(val) : '',
          type: typeof val === 'number' ? 'unsignedInt' : typeof val === 'boolean' ? 'boolean' : 'string',
          writable: isWritable,
          category: CwmpVendorProfiles.classifyParameter(path),
          source: 'Physical CPE (TR-069)',
          status: 'LIVE',
          lastSeen: device.lastInform || new Date(),
        };
      });
    } else {
      const cachedCapabilities = await SupportedParameterCache.find(
        device.modelName
          ? { modelName: device.modelName }
          : { vendor: device.manufacturer || 'GENEXIS' }
      ).sort({ parameterPath: 1 });

      discoveryTree = cachedCapabilities.map((cap: any) => {
        const val = rawParams[cap.parameterPath];
        return {
          path: cap.parameterPath,
          value: val !== undefined && val !== null ? String(val) : '—',
          type: 'string',
          writable: cap.writable ?? false,
          category: cap.category || CwmpVendorProfiles.classifyParameter(cap.parameterPath),
          source: 'Capability Profile',
          status: val !== undefined ? 'LIVE' : cap.status,
          lastSeen: cap.lastVerified || device.lastInform || new Date(),
        };
      });
    }

    // Real CWMP Session Logs from MongoDB
    const serialAliases = [device.serialNumber, device.serialNumber.toLowerCase(), device.serialNumber.toUpperCase()];
    const realSessionLogs = await CwmpSessionLog.find({
      serialNumber: { $in: serialAliases },
    })
      .sort({ timestamp: -1 })
      .limit(30);

    const logs = realSessionLogs.length > 0
      ? realSessionLogs.map((log: any) => ({
          timestamp: log.timestamp,
          severity: log.rpcMethod === 'Fault' || (log.faultCode && log.faultCode !== '0') || (log.httpStatus && log.httpStatus >= 400)
            ? 'ERROR'
            : log.rpcMethod === 'Reboot' || log.rpcMethod === 'FactoryReset'
            ? 'WARN'
            : 'INFO',
          source: log.direction === 'ACS_TO_CPE' ? 'ACS_TRANSMIT' : 'CPE_INBOUND',
          message: `${log.rpcMethod} [${log.direction}] - HTTP ${log.httpStatus || 200}${log.faultString ? ' (' + log.faultString + ')' : ''}`,
          correlationId: log.sessionId,
          rawXml: log.rawXml,
        }))
      : [
          {
            timestamp: device.lastInform || new Date(),
            severity: 'INFO',
            source: protocolLabel,
            message: `CWMP session synchronized for ${device.serialNumber}`,
            correlationId: `cwmp_${Date.now()}`,
          },
        ];

    // Enumerate All Discovered Wi-Fi Interfaces with Deterministic Band Classification
    const wlanInstanceIndices = Array.from(new Set(
      rawKeys
        .map((k) => {
          const m = k.match(/WLANConfiguration\.(\d+)\./i) || k.match(/Device\.WiFi\.SSID\.(\d+)\./i);
          return m ? parseInt(m[1], 10) : null;
        })
        .filter((v): v is number => v !== null)
    )).sort((a, b) => a - b);

    if (wlanInstanceIndices.length === 0) {
      if (d.wifi24?.ssid) wlanInstanceIndices.push(1);
      if (d.wifi5g?.ssid) wlanInstanceIndices.push(2);
    }

    const hasHardwareDualBand = CwmpVendorProfiles.detectDualBandSupport(rawParams, device);

    const discoveredInterfaces: any[] = wlanInstanceIndices
      .map((idx) => {
        const apIdx = CwmpVendorProfiles.resolveTr181AccessPointIndex(rawParams, idx);
        const ssidKey = rawKeys.find((k) => new RegExp(`(WLANConfiguration\\.${idx}\\.SSID$|Device\\.WiFi\\.SSID\\.${idx}\\.SSID$)`, 'i').test(k));
        const keyKey = rawKeys.find((k) => new RegExp(`(WLANConfiguration\\.${idx}\\.(PreSharedKey\\.1\\.(?:X_[A-Z0-9_-]+_)?(?:KeyPassphrase|PreSharedKey)|(?:X_[A-Z0-9_-]+_)?(?:KeyPassphrase|PreSharedKey)|WPA\\.PreSharedKey)|Device\\.WiFi\\.AccessPoint\\.(?:${apIdx}|${idx})\\.Security\\.(?:X_[A-Z0-9_-]+_)?(?:KeyPassphrase|PreSharedKey))$`, 'i').test(k));
        const chanKey = rawKeys.find((k) => new RegExp(`(WLANConfiguration\\.${idx}\\.Channel$|Device\\.WiFi\\.Radio\\.${idx}\\.Channel$)`, 'i').test(k));
        const beaconKey = rawKeys.find((k) => new RegExp(`(WLANConfiguration\\.${idx}\\.BeaconType$|Device\\.WiFi\\.AccessPoint\\.(?:${apIdx}|${idx})\\.Security\\.ModeEnabled$)`, 'i').test(k));
        const enableKey = rawKeys.find((k) => new RegExp(`(WLANConfiguration\\.${idx}\\.Enable$|Device\\.WiFi\\.SSID\\.${idx}\\.Enable$)`, 'i').test(k));

        const rawSsidVal = ssidKey ? rawParams[ssidKey] : undefined;
        const explicitBand = CwmpVendorProfiles.determineWifiBand(rawParams, idx, String(rawSsidVal || ''));
        const detectedBand = explicitBand !== 'UNKNOWN'
          ? explicitBand
          : idx === 1
          ? '2.4GHz'
          : (hasHardwareDualBand && d.wifi5g?.ssid && (idx === 5 || idx === 3 || idx === 2) && idx === resolveWifiInstanceForBand(device, '5GHz'))
          ? '5GHz'
          : '2.4GHz';

        const ssidVal = rawSsidVal ||
          (detectedBand === '2.4GHz' && idx === 1 ? d.wifi24?.ssid : null) ||
          (detectedBand === '5GHz' ? d.wifi5g?.ssid : null);

        const chanVal = chanKey ? parseInt(String(rawParams[chanKey]), 10) : (detectedBand === '2.4GHz' ? d.wifi24?.channel : detectedBand === '5GHz' ? d.wifi5g?.channel : undefined);

        const passFromRaw = pickNonMaskedRawSecret(rawParams, rawKeys, idx);
        const passVal = passFromRaw ||
          (detectedBand === '5GHz' ? d.wifi5g?.password : d.wifi24?.password) ||
          (customerObj?.wanConfig?.wifiPassword || null);

        const beaconVal = beaconKey ? rawParams[beaconKey] : null;
        const statusKey = rawKeys.find((k) => new RegExp(`(WLANConfiguration\\.${idx}\\.Status$|Device\\.WiFi\\.SSID\\.${idx}\\.Status$)`, 'i').test(k));
        const statusRawVal = statusKey ? String(rawParams[statusKey] || '').toLowerCase() : '';
        const enableRawVal = enableKey ? rawParams[enableKey] : undefined;
        const isEnabledByParam = enableKey
          ? !(enableRawVal === '0' || enableRawVal === false || String(enableRawVal).toLowerCase() === 'false')
          : true;
        const isEnabledByStatus = statusKey
          ? !(/disabled|down|inactive|error/i.test(statusRawVal))
          : true;
        const isEnabled = enableKey || statusKey
          ? (isEnabledByParam && isEnabledByStatus)
          : (detectedBand === '5GHz' ? (d.wifi5g?.enabled ?? true) : (d.wifi24?.enabled ?? true));

        const resolvedSsid = ssidVal ? decodeXmlEntities(ssidVal) : null;

        return {
          instance: idx,
          ssid: resolvedSsid ? String(resolvedSsid) : (detectedBand === '5GHz' ? (d.wifi5g?.ssid || 'Wi-Fi 5GHz') : (d.wifi24?.ssid || 'Wi-Fi 2.4GHz')),
          band: detectedBand,
          channel: !isNaN(chanVal as number) ? (chanVal as number) : null,
          security: beaconVal || null,
          password: passVal || null,
          passwordSource: passFromRaw ? 'router' : passVal ? 'saved' : null,
          status: isEnabled ? 'Active' : 'Disabled',
          sourcePaths: {
            ssidPath: ssidKey,
            keyPath: keyKey,
            channelPath: chanKey,
            beaconPath: beaconKey,
          },
        };
      })
      .filter(Boolean);

    // Merge persistent additional SSIDs from database (never let stale DB entry override verified live 2.4GHz/5GHz band)
    if (d.additionalSsids && Array.isArray(d.additionalSsids)) {
      for (const add of d.additionalSsids) {
        const existingIdx = discoveredInterfaces.findIndex((i: any) => i.instance === add.instance);
        const rawBand = CwmpVendorProfiles.determineWifiBand(rawParams, add.instance, add.ssid);
        const resolvedBand = rawBand !== 'UNKNOWN' ? rawBand : (hasHardwareDualBand ? (add.band || '2.4GHz') : '2.4GHz');
        const item = {
          instance: add.instance,
          ssid: add.ssid,
          band: resolvedBand,
          channel: add.channel ?? null,
          security: add.securityMode || null,
          password: add.password || null,
          status: add.enabled !== false ? 'Active' : 'Disabled',
          sourcePaths: {
            ssidPath: `InternetGatewayDevice.LANDevice.1.WLANConfiguration.${add.instance}.SSID`,
            keyPath: `InternetGatewayDevice.LANDevice.1.WLANConfiguration.${add.instance}.PreSharedKey.1.KeyPassphrase`,
          },
        };
        if (existingIdx >= 0) {
          discoveredInterfaces[existingIdx] = {
            ...discoveredInterfaces[existingIdx],
            ...item,
            band: discoveredInterfaces[existingIdx].band || item.band,
            password: item.password || discoveredInterfaces[existingIdx].password,
          };
        } else {
          discoveredInterfaces.push(item);
        }
      }
    }

    const primary24 =
      discoveredInterfaces.find((i) => i.band === '2.4GHz' && i.status === 'Active' && !/guest|iot/i.test(String(i.ssid || ''))) ||
      discoveredInterfaces.find((i) => i.band === '2.4GHz') ||
      discoveredInterfaces.find((i) => i.instance === 1);
    const primary5g = hasHardwareDualBand
      ? (discoveredInterfaces.find((i) => i.band === '5GHz' && i.status === 'Active' && !/guest|iot/i.test(String(i.ssid || ''))) ||
         discoveredInterfaces.find((i) => i.band === '5GHz') ||
         discoveredInterfaces.find((i) => d.wifi5g?.ssid && i.ssid === d.wifi5g.ssid))
      : undefined;
    const isDualBandCapable = Boolean(hasHardwareDualBand || primary5g?.ssid);

    // Extract Primary INTERNET WAN parameters (skip TR069/VOIP management slots when scoring CPE WAN paths)
    const internetWan = selectPrimaryInternetWan(device);
    const internetPrefix = internetWan?.cpeObjectPath ? String(internetWan.cpeObjectPath).replace(/\.$/, '') : '';
    const pickRawInternetKey = (suffixRegex: RegExp) => {
      if (internetPrefix) {
        const direct = rawKeys.find((k) => k.startsWith(`${internetPrefix}.`) && suffixRegex.test(k));
        if (direct) return direct;
      }
      const nonMgmt = rawKeys.find((k) => {
        if (!suffixRegex.test(k)) return false;
        const pref = k.substring(0, k.lastIndexOf('.'));
        const nm = rawParams[`${pref}.Name`] || '';
        const sv = rawParams[`${pref}.X_CT-COM_ServiceList`] || '';
        return !(/TR069|VOIP|VOICE/i.test(`${nm} ${sv}`) && !/INTERNET/i.test(`${nm} ${sv}`));
      });
      return nonMgmt || rawKeys.find((k) => suffixRegex.test(k));
    };

    const wanIpKey = pickRawInternetKey(/(?:WAN(?:PPP|IP)Connection\.\d+\.ExternalIPAddress|Device\.(?:PPP|IP)\.Interface\.\d+\..*IPAddress)$/i);
    const wanUserKey = pickRawInternetKey(/(?:WANPPPConnection\.\d+|Device\.PPP\.Interface\.\d+)\.Username$/i);
    const wanGatewayKey = pickRawInternetKey(/WAN(?:PPP|IP)Connection\.\d+\.DefaultGateway$/i);
    const wanDnsKey = pickRawInternetKey(/WAN(?:PPP|IP)Connection\.\d+\.DNSServers$/i);
    const wanSubnetKey = pickRawInternetKey(/WAN(?:PPP|IP)Connection\.\d+\.SubnetMask$/i);
    const wanUptimeKey = pickRawInternetKey(/WAN(?:PPP|IP)Connection\.\d+\.Uptime$/i);

    const realWanIp = (wanIpKey && rawParams[wanIpKey] && rawParams[wanIpKey] !== '0.0.0.0' ? rawParams[wanIpKey] : null) || internetWan?.ipAddress || device.ipAddress || null;
    const realWanUser =
      (wanUserKey && rawParams[wanUserKey] ? rawParams[wanUserKey] : null) ||
      internetWan?.pppoeUsername ||
      (device as any).pppoeUsername ||
      customerObj?.wanConfig?.pppoeUsername ||
      null;
    const realWanGateway = (wanGatewayKey && rawParams[wanGatewayKey] && rawParams[wanGatewayKey] !== '0.0.0.0' ? rawParams[wanGatewayKey] : null) || internetWan?.gateway || null;
    const realWanDns = (wanDnsKey && rawParams[wanDnsKey] ? rawParams[wanDnsKey] : null) || internetWan?.dns || internetWan?.dnsServers || null;
    const realWanSubnet = (wanSubnetKey && rawParams[wanSubnetKey] ? rawParams[wanSubnetKey] : null) || internetWan?.subnetMask || null;
    const rawDeviceUptimeVal = rawParams['InternetGatewayDevice.DeviceInfo.UpTime'] ?? rawParams['Device.DeviceInfo.UpTime'];
    const resolvedUptimeSec = !isNaN(parseInt(String(wanUptimeKey ? rawParams[wanUptimeKey] : ''), 10))
      ? parseInt(String(rawParams[wanUptimeKey!]), 10)
      : (d.uptimeSeconds != null ? Number(d.uptimeSeconds) : (rawDeviceUptimeVal != null ? parseInt(String(rawDeviceUptimeVal), 10) : null));
    const realWanUptimeStr = resolvedUptimeSec != null && !isNaN(resolvedUptimeSec) && resolvedUptimeSec > 0
      ? `${Math.floor(resolvedUptimeSec / 86400)}d ${Math.floor((resolvedUptimeSec % 86400) / 3600)}h ${Math.floor((resolvedUptimeSec % 3600) / 60)}m`
      : null;

    const mainWanVlan = internetWan?.vlanId ?? (device as any).wanVlan ?? customerObj?.wanConfig?.vlanId ?? null;

    // Real Ethernet Ports Status & Hydrated WAN Profiles (computed after internetWan / realWanIp / realWanUser are initialized)
    const workspaceLanCaps = detectDeviceHardwareLanPorts(device, rawParams);
    const rawConnPrefixes = Array.from(
      new Set(
        rawKeys
          .map((k) => {
            const m = k.match(/(InternetGatewayDevice\.WANDevice\.\d+\.WANConnectionDevice\.\d+\.(?:WANPPPConnection|WANIPConnection)\.\d+)\./i);
            return m ? m[1] : null;
          })
          .filter((v): v is string => Boolean(v))
      )
    );
    const baseWorkspaceWans =
      d.wanProfiles && d.wanProfiles.length > 0
        ? d.wanProfiles
        : rawConnPrefixes.map((pref, i) => ({
            _id: `raw_${i}`,
            cpeObjectPath: `${pref}.`,
            connectionType: pref.includes('WANPPPConnection') ? 'PPPoE' : 'IPoE_DHCP',
          }));
    const workspaceHydratedWans = baseWorkspaceWans.map((p: any, idx: number) =>
      formatHydratedWanProfile(p, idx, {
        device,
        raw: rawParams,
        customer: customerObj,
        primaryWanRef: internetWan,
        lanCaps: workspaceLanCaps,
        fallbackUser: realWanUser || '',
        fallbackPass: d.pppoePassword || customerObj?.wanConfig?.pppoePasswordEncrypted || customerObj?.wanConfig?.pppoePassword || '',
        wan2LiveIp: realWanIp || '',
      })
    );
    const portNums = Array.from({ length: workspaceLanCaps.lanPortCount }, (_, i) => i + 1);
    const fmtByteCount = (rawVal: any): string => {
      if (rawVal === undefined || rawVal === null || rawVal === '') return '—';
      const num = Number(rawVal);
      if (isNaN(num)) return String(rawVal);
      if (num >= 1073741824) return `${(num / 1073741824).toFixed(2)} GB`;
      if (num >= 1048576) return `${(num / 1048576).toFixed(1)} MB`;
      if (num >= 1024) return `${(num / 1024).toFixed(1)} KB`;
      return `${num} B`;
    };

    const ports = portNums.map((portNum) => {
      const portName = `LAN${portNum}`;
      const isGeByModel = workspaceLanCaps.is2PortModel ? portNum === 1 : true;
      const bitRateVal = String(rawParams[rawKeys.find((k) => new RegExp(`(?:LANEthernetInterfaceConfig\\.${portNum}|Ethernet\\.Interface\\.${portNum})\\.MaxBitRate$`, 'i').test(k)) || ''] || '');
      const isGe = bitRateVal ? bitRateVal.includes('1000') : isGeByModel;
      const portLabel = workspaceLanCaps.is2PortModel ? (portNum === 1 ? 'LAN 1 (GE - 1000M)' : 'LAN 2 (FE - 100M)') : `LAN ${portNum}`;
      const statusKey = rawKeys.find((k) => k.includes(`LANEthernetInterfaceConfig.${portNum}.Status`) || k.includes(`Ethernet.Interface.${portNum}.Status`));
      const statusVal = statusKey ? rawParams[statusKey] : 'NOT_REPORTED';
      const isUp = /^(?:up|connected|true|1)$/i.test(String(statusVal || '').trim());

      const explicitBoundWan = workspaceHydratedWans.find((p: any) =>
        !p.isProtected && Array.isArray(p.lanPortBindings) && p.lanPortBindings.includes(portName)
      );
      const primaryInternetWan = workspaceHydratedWans.find((p: any) => !p.isProtected && (p.serviceType?.includes('INTERNET') || p.connectionType === 'PPPoE'));
      const boundWan = explicitBoundWan || primaryInternetWan;
      const isTagged = Boolean(boundWan && boundWan.vlanEnabled && boundWan.vlanId);
      const mode = isTagged
        ? boundWan?.mode === 'Bridge'
          ? 'Tagged (Bridge)'
          : 'Tagged (WAN)'
        : 'Untagged (Access)';
      const vlanTag = isTagged ? `VLAN ${boundWan.vlanId}` : 'Untagged / Access';

      const rxKey = rawKeys.find((k) => k.includes(`LANEthernetInterfaceConfig.${portNum}.Stats.BytesReceived`) || k.includes(`Ethernet.Interface.${portNum}.Stats.BytesReceived`));
      const txKey = rawKeys.find((k) => k.includes(`LANEthernetInterfaceConfig.${portNum}.Stats.BytesSent`) || k.includes(`Ethernet.Interface.${portNum}.Stats.BytesSent`));
      const errKey = rawKeys.find((k) => k.includes(`LANEthernetInterfaceConfig.${portNum}.Stats.PacketsErrorsReceived`) || k.includes(`Ethernet.Interface.${portNum}.Stats.ErrorsReceived`));

      return {
        port: portLabel,
        rawPort: `LAN ${portNum}`,
        portType: isGe ? 'GE (1000 Mbps)' : 'FE (100 Mbps)',
        status: isUp ? 'UP' : 'DOWN',
        mode,
        vlanTag,
        isTagged,
        speed: isUp ? (isGe ? '1000 Mbps' : '100 Mbps') : 'Auto',
        duplex: isUp ? 'Full Duplex' : 'Auto',
        rxBytes: fmtByteCount(rxKey ? rawParams[rxKey] : undefined),
        txBytes: fmtByteCount(txKey ? rawParams[txKey] : undefined),
        errors: Number(errKey ? rawParams[errKey] : 0),
        link: isUp ? 'Active' : 'Disconnected',
      };
    });

    // CWMP Session & Telemetry Schedule Tracking
    const periodicIntervalSec = Number(
      d.periodicInformInterval ||
      device.rawParameters?.['InternetGatewayDevice.ManagementServer.PeriodicInformInterval'] ||
      device.rawParameters?.['Device.ManagementServer.PeriodicInformInterval'] ||
      300
    );

    const lastInformDate = device.lastInform ? new Date(device.lastInform) : new Date();
    const nextInformDate = new Date(lastInformDate.getTime() + periodicIntervalSec * 1000);
    const msUntilNext = nextInformDate.getTime() - Date.now();
    const secondsUntilNext = Math.max(0, Math.round(msUntilNext / 1000));
    const liveCwmp = CwmpService.getActiveSessionForDevice(device.serialNumber);
    const recentInform = Boolean(device.lastInform) && (Date.now() - lastInformDate.getTime()) <= 45000;
    const isSessionActive = liveCwmp.active || recentInform;
    const isSessionOpened = liveCwmp.opened || recentInform;
    const sessionIndicatorLabel = liveCwmp.active
      ? 'SESSION LIVE'
      : isSessionOpened
      ? 'SESSION OPENED'
      : device.status === 'online'
      ? 'WAITING NEXT INFORM'
      : 'OFFLINE';

    return res.json({
      success: true,
      workspace: {
        sessionTracker: {
          lastInformAt: lastInformDate,
          lastInformFormatted: lastInformDate.toLocaleString('en-IN'),
          lastInformAgoSeconds: Math.round((Date.now() - lastInformDate.getTime()) / 1000),
          periodicIntervalSeconds: periodicIntervalSec,
          nextScheduledInformAt: nextInformDate,
          nextScheduledInformFormatted: nextInformDate.toLocaleString('en-IN'),
          secondsUntilNextInform: secondsUntilNext,
          isSessionActive,
          isSessionOpened,
          liveCwmpStage: liveCwmp.stage || null,
          liveCwmpSessionId: liveCwmp.sessionId || null,
          sessionIndicatorLabel,
          sessionTimeoutSeconds: d.sessionTimeoutSeconds || 120,
          liveWindowSeconds: 45,
          sessionStatus: isSessionActive ? 'IN_SESSION' : device.status === 'online' ? 'WAITING_NEXT_INTERVAL' : 'OFFLINE',
        },
        livenessInfo: workspaceLivenessInfo,
        header: {
          id: device._id,
          deviceIdStr: (device as any).deviceIdStr || device.serialNumber,
          serialNumber: device.serialNumber,
          model: (!device.modelName || /^gpon[-_ ]?ont|igd|unknown$/i.test(device.modelName))
            ? (rawParams['InternetGatewayDevice.DeviceInfo.ModelName'] || rawParams['Device.DeviceInfo.ModelName'] || rawParams['InternetGatewayDevice.DeviceInfo.ProductClass'] || device.modelName || 'GPON ONT')
            : device.modelName,
          vendor: (!device.manufacturer || /^generic|unknown$/i.test(device.manufacturer))
            ? (rawParams['InternetGatewayDevice.DeviceInfo.Manufacturer'] || rawParams['Device.DeviceInfo.Manufacturer'] || device.manufacturer || 'Generic')
            : device.manufacturer,
          oui: (device as any).oui || rawParams['InternetGatewayDevice.DeviceInfo.ManufacturerOUI'] || (device.serialNumber ? device.serialNumber.slice(0, 6).toUpperCase() : 'N/A'),
          firmwareVersion: device.softwareVersion || rawParams['InternetGatewayDevice.DeviceInfo.SoftwareVersion'] || rawParams['Device.DeviceInfo.SoftwareVersion'] || 'N/A',
          softwareVersion: device.softwareVersion || rawParams['InternetGatewayDevice.DeviceInfo.SoftwareVersion'] || rawParams['Device.DeviceInfo.SoftwareVersion'] || 'N/A',
          hardwareVersion: device.hardwareVersion || rawParams['InternetGatewayDevice.DeviceInfo.HardwareVersion'] || rawParams['Device.DeviceInfo.HardwareVersion'] || 'N/A',
          status: device.status || 'offline',
          offlineReason: workspaceLivenessInfo.offlineReason,
          missedInformCount: workspaceLivenessInfo.missedInformCount,
          lastStatusChangeAt: workspaceLivenessInfo.lastStatusChangeAt,
          cwmpNamespace: d.cwmpNamespace || 'urn:dslforum-org:cwmp-1-0',
          aliasBasedAddressing: d.aliasBasedAddressing,
          uptime: realWanUptimeStr || 'N/A',
          lastInform: device.lastInform || null,
          lastSeen: device.lastInform || null,
          ip: realWanIp || 'Unassigned',
          wanIp: realWanIp || 'Unassigned',
          mac: (device.macAddress || rawParams['InternetGatewayDevice.LANDevice.1.LANEthernetInterfaceConfig.1.MACAddress'] || rawParams['Device.Ethernet.Interface.1.MACAddress'] || 'N/A').toUpperCase(),
          wanMac: (device.macAddress || rawParams['InternetGatewayDevice.LANDevice.1.LANEthernetInterfaceConfig.1.MACAddress'] || rawParams['Device.Ethernet.Interface.1.MACAddress'] || 'N/A').toUpperCase(),
          protocol: protocolLabel,
          dataModel: dataModelLabel,
          quality: overallHealthScore != null && overallHealthScore >= 80 ? 'Excellent' : overallHealthScore != null && overallHealthScore >= 60 ? 'Good' : overallHealthScore != null ? 'Fair' : 'INSUFFICIENT_DATA',
          lastTelemetryUpdate: device.lastInform || new Date(),
        },
        ratings: {
          overallScore: overallHealthScore ?? null,
          pingHealth: pingScore != null ? `${pingScore}%` : null,
          signalHealth: signalScore != null ? `${signalScore}%` : null,
          hardwareHealth: hardwareScore != null ? `${hardwareScore}%` : null,
          wanHealth: wanScore != null ? `${wanScore}%` : null,
          wifiHealth: wifiScore != null ? `${wifiScore}%` : null,
          opticalHealth: opticalScore != null ? `${opticalScore}%` : null,
          quality: overallHealthScore != null ? (overallHealthScore >= 80 ? 'Excellent' : overallHealthScore >= 60 ? 'Good' : 'Fair') : 'INSUFFICIENT_DATA',
        },
        device: {
          _id: device._id,
          serialNumber: device.serialNumber,
          modelName: device.modelName,
          manufacturer: device.manufacturer,
          hardwareVersion: device.hardwareVersion,
          softwareVersion: device.softwareVersion,
          status: device.status,
          offlineReason: workspaceLivenessInfo.offlineReason,
          missedInformCount: workspaceLivenessInfo.missedInformCount,
          lastStatusChangeAt: workspaceLivenessInfo.lastStatusChangeAt,
          livenessInfo: workspaceLivenessInfo,
          isDualBand: isDualBandCapable,
          cwmpNamespace: d.cwmpNamespace,
          aliasBasedAddressing: d.aliasBasedAddressing,
          sessionTimeoutSeconds: d.sessionTimeoutSeconds,
          lastInform: device.lastInform,
          ipAddress: realWanIp || null,
          macAddress: device.macAddress,
          protocol: device.protocol,
          wifi24: d.wifi24,
          wifi5g: isDualBandCapable ? d.wifi5g : undefined,
          wanProfiles: d.wanProfiles || [],
          optical: d.optical,
        },
        optical: {
          rxPowerDbm: rxDbm,
          txPowerDbm: txDbm,
          biasCurrentMa: d.opticalBiasCurrent != null ? d.opticalBiasCurrent : (d.biasCurrentMa != null ? d.biasCurrentMa : null),
          opticalVoltageV: d.opticalVoltage != null ? d.opticalVoltage : (d.opticalVoltageV != null ? d.opticalVoltageV : null),
          temperatureC: d.opticalTemperature != null ? d.opticalTemperature : (d.temperatureC != null ? d.temperatureC : null),
          losStatus: rxDbm != null ? (rxDbm < -30 ? 'CRITICAL_LOS' : 'NORMAL') : 'UNKNOWN',
          opticalAlarm: rxDbm != null ? (rxDbm < -27 ? 'HIGH_ATTENUATION_ALARM' : 'NONE') : 'UNKNOWN',
          source: sourceLabel,
          status: rxDbm != null ? 'LIVE' : 'NOT_RETURNED_BY_CPE',
          sourcePath: d.opticalTelemetrySourcePath || null,
          lastUpdated: device.lastInform || null,
          history,
        },
        hardware: {
          cpuUsagePercent: d.cpuUsagePercent != null ? d.cpuUsagePercent : null,
          memoryUsagePercent: d.memoryUsagePercent != null ? d.memoryUsagePercent : null,
          temperatureC: d.opticalTemperature != null ? d.opticalTemperature : (d.temperatureC != null ? d.temperatureC : null),
          uptimeSeconds: d.systemUptime != null ? d.systemUptime : (d.uptimeSeconds != null ? d.uptimeSeconds : null),
        },
        wifi: {
          isDualBand: isDualBandCapable,
          band24: {
            ssid: primary24?.ssid || d.wifi24?.ssid || null,
            status: primary24?.status || (d.wifi24?.enabled ? 'Active' : 'Disabled'),
            channel: primary24?.channel ?? d.wifi24?.channel ?? null,
            bandwidthMhz: d.wifi24?.bandwidthMhz || 20,
            security: primary24?.security || null,
            password: primary24?.password || d.wifi24?.password || null,
            passwordSource: primary24?.passwordSource || (d.wifi24?.password ? 'saved' : null),
            radioPath: primary24?.sourcePaths?.channelPath || 'InternetGatewayDevice.LANDevice.1.WLANConfiguration.1.',
            sourcePaths: primary24?.sourcePaths || {},
            txPowerPercent: d.wifi24?.txPowerPercent || 100,
            connectedClients: connectedDevices.filter((c: any) => c.connected !== false && c.active !== false && c.status !== 'Offline' && (c.band === '2.4GHz' || c.interfaceType === '2.4GHz')).length,
            noiseDbm: d.wifi24?.noiseDbm ?? null,
            signalQuality: d.wifi24?.signalQuality ?? null,
            passwordConfigured: Boolean(
              primary24?.password ||
              d.wifi24?.password ||
              hasWifiPassphraseKeyInRaw(rawKeys, primary24?.instance ?? 1, rawParams) ||
              ((primary24?.ssid || d.wifi24?.ssid) && !/none|open/i.test(String(primary24?.security || d.wifi24?.securityMode || 'WPA2-PSK')))
            ),
            passwordHiddenByCpe: Boolean(
              !(primary24?.password || d.wifi24?.password) &&
              (hasWifiPassphraseKeyInRaw(rawKeys, primary24?.instance ?? 1, rawParams) ||
                ((primary24?.ssid || d.wifi24?.ssid) && !/none|open/i.test(String(primary24?.security || d.wifi24?.securityMode || 'WPA2-PSK'))))
            ),
            statusLabel: (primary24?.ssid || d.wifi24?.ssid) ? 'LIVE' : 'NOT_CONFIGURED',
            supported: true,
          },
          band5g: {
            ssid: isDualBandCapable ? (primary5g?.ssid || d.wifi5g?.ssid || null) : null,
            status: isDualBandCapable ? (primary5g?.status || (d.wifi5g?.enabled ? 'Active' : 'Disabled')) : 'NOT_SUPPORTED',
            channel: isDualBandCapable ? (primary5g?.channel ?? d.wifi5g?.channel ?? null) : null,
            bandwidthMhz: isDualBandCapable ? (d.wifi5g?.bandwidthMhz || 80) : null,
            security: isDualBandCapable ? (primary5g?.security || null) : null,
            password: isDualBandCapable ? (primary5g?.password || d.wifi5g?.password || null) : null,
            passwordSource: isDualBandCapable ? (primary5g?.passwordSource || (d.wifi5g?.password ? 'saved' : null)) : null,
            radioPath: isDualBandCapable ? (primary5g?.sourcePaths?.channelPath || 'InternetGatewayDevice.LANDevice.1.WLANConfiguration.5.') : null,
            sourcePaths: isDualBandCapable ? (primary5g?.sourcePaths || {}) : {},
            txPowerPercent: isDualBandCapable ? (d.wifi5g?.txPowerPercent || 100) : null,
            connectedClients: isDualBandCapable ? connectedDevices.filter((c: any) => c.connected !== false && c.active !== false && c.status !== 'Offline' && (c.band === '5GHz' || c.interfaceType === '5GHz')).length : 0,
            noiseDbm: isDualBandCapable ? (d.wifi5g?.noiseDbm ?? null) : null,
            signalQuality: isDualBandCapable ? (d.wifi5g?.signalQuality ?? null) : null,
            passwordConfigured: isDualBandCapable && Boolean(
              primary5g?.password ||
              d.wifi5g?.password ||
              (primary5g?.instance !== undefined && hasWifiPassphraseKeyInRaw(rawKeys, primary5g.instance, rawParams)) ||
              ((primary5g?.ssid || d.wifi5g?.ssid) && !/none|open/i.test(String(primary5g?.security || d.wifi5g?.securityMode || 'WPA2-PSK')))
            ),
            passwordHiddenByCpe: isDualBandCapable && Boolean(
              !(primary5g?.password || d.wifi5g?.password) &&
              ((primary5g?.instance !== undefined && hasWifiPassphraseKeyInRaw(rawKeys, primary5g.instance, rawParams)) ||
                ((primary5g?.ssid || d.wifi5g?.ssid) && !/none|open/i.test(String(primary5g?.security || d.wifi5g?.securityMode || 'WPA2-PSK'))))
            ),
            statusLabel: isDualBandCapable
              ? ((primary5g?.ssid || d.wifi5g?.ssid) ? 'LIVE' : '5 GHz CONFIGURED ON DUAL-BAND CPE')
              : '5 GHz NOT SUPPORTED BY HARDWARE',
            supported: isDualBandCapable,
          },
          discoveredInterfaces,
        },
        wan: (() => {
          const wsPrimary = workspaceHydratedWans.find((p: any) => !p.isProtected && (p.serviceType?.includes('INTERNET') || p.connectionType === 'PPPoE')) || workspaceHydratedWans[0];
          return {
            ip: wsPrimary?.ipAddress || realWanIp || 'Unassigned',
            pppoeUsername: wsPrimary?.pppoeUsername || realWanUser || null,
            pppoePassword: wsPrimary?.pppoePassword || '',
            vlanId: wsPrimary ? (wsPrimary.vlanId ?? null) : mainWanVlan,
            vlanMode: wsPrimary?.vlanMode ?? null,
            vlanSource: wsPrimary?.vlanSource ?? 'unknown',
            connectionType: wsPrimary?.connectionType || internetWan?.connectionType || 'PPPoE',
            status: device.status === 'online' ? (wsPrimary?.status || internetWan?.status || 'Unknown') : 'Disconnected',
            vlanCheck: compareVlan(wsPrimary, customerObj?.wanConfig),
            subnetMask: wsPrimary?.subnetMask || realWanSubnet || internetWan?.subnetMask || null,
            gateway: wsPrimary?.gateway || realWanGateway || internetWan?.gateway || null,
            dns: wsPrimary?.dns || realWanDns || internetWan?.dns || null,
            mtu: wsPrimary?.mtu || internetWan?.mtu || 1492,
            natEnabled: wsPrimary?.natEnabled ?? (internetWan?.natEnabled !== false),
            firewallEnabled: internetWan?.firewallEnabled !== false,
            lanPortCount: workspaceLanCaps.lanPortCount,
            is2PortModel: workspaceLanCaps.is2PortModel,
            availableLanPorts: workspaceLanCaps.availableLanPorts,
            profiles: workspaceHydratedWans,
          };
        })(),
        connectedDevices,
        lanHostCount: connectedNow(connectedDevices).length,
        liveOnlineCount,
        wifiScan: d.wifiScan || null,
        diagnostics: d.diagnosticHistory || [],
        ports,
        portsStatus: 'LIVE',
        logs,
        location: {
          customerId: customerObj?._id || null,
          subscriberName: customerObj?.fullName || 'No customer linked',
          accountNumber: customerObj?.accountNumber || 'UNASSIGNED',
          address: hasAddress ? `${customerObj.address.door ? customerObj.address.door + ', ' : ''}${customerObj.address.street || ''}, ${customerObj.address.city || ''}` : 'LOCATION NOT AVAILABLE',
          status: hasAddress ? 'LIVE' : 'NO_DATA',
          oltName: d.oltName || 'OLT NOT ASSIGNED',
          ponPort: d.ponPort || 'PON NOT ASSIGNED',
          fiberRoute: d.fiberRoute || 'FIBER ROUTE NOT CONFIGURED',
        },
        discovery: discoveryTree,
        discoveryTree: discoveryTree,
        rawParametersCount: rawKeys.length,
        discoverySummary: {
          totalDiscovered: discoveryTree.length,
          writableCount: discoveryTree.filter((d: any) => d.writable).length,
          lastDiscoveryAt: device.lastInform || new Date(),
          dataModel: dataModelLabel,
        },
        rpcMethods: [
          { name: 'GetParameterValues', protocol: 'TR-069/USP', description: 'Query parameter path from physical CPE parameter tree', permission: 'DEVICE_READ' },
          { name: 'GetParameterNames', protocol: 'TR-069/USP', description: 'Discover all supported parameter branches from CPE', permission: 'DEVICE_READ' },
          { name: 'SetParameterValues', protocol: 'TR-069/USP', description: 'Modify writeable parameter path on physical CPE', permission: 'DEVICE_WRITE' },
        ],
        // Reconcile any stale commands older than configured timeout (default 900s / 15 mins)
        queue: (await (async () => {
          const timeoutSeconds = parseInt(process.env.CWMP_TASK_TIMEOUT_SECONDS || '900', 10);
          const staleThreshold = new Date(Date.now() - timeoutSeconds * 1000);

          // Handle sending commands that timed out
          const sendingStale = await DeviceCommand.find({
            deviceId: device._id,
            status: { $in: ['sending', 'sent'] },
            sentAt: { $lt: staleThreshold },
          });

          for (const sCmd of sendingStale) {
            // If WAN session dropped after SPV was sent, mark applied_pending_verification to await next Inform
            if (sCmd.action === 'SET_WAN_CONFIG' && sCmd.cwmpRequestId) {
              sCmd.status = 'applied_pending_verification';
              sCmd.errorMessage = 'ONT connection dropped after configuration dispatch; awaiting reconnection verification.';
              await sCmd.save();
            } else {
              sCmd.status = 'timed_out';
              sCmd.errorMessage = 'ACS task timeout: no CWMP response or verification result received within the configured timeout.';
              sCmd.completedAt = new Date();
              await sCmd.save();
            }
          }

          // Handle queued/pending commands that timed out
          await DeviceCommand.updateMany(
            {
              deviceId: device._id,
              status: { $in: ['pending', 'queued'] },
              queuedAt: { $lt: staleThreshold },
            },
            {
              $set: {
                status: 'timed_out',
                errorMessage: 'ACS task timeout: no CWMP response or verification result received within the configured timeout.',
                completedAt: new Date(),
              },
            }
          );

          // Reconcile any read-only/telemetry/discovery commands stuck in verifying or in sending older than 15s
          await DeviceCommand.updateMany(
            {
              deviceId: device._id,
              action: { $in: ['SUMMON_LIVE_POLL', 'GetParameterValues', 'GetParameterNames', 'GET_PARAMETER_NAMES', 'REFRESH_TELEMETRY'] },
              $or: [
                { status: 'verifying' },
                { status: { $in: ['sending', 'sent'] }, sentAt: { $lt: new Date(Date.now() - 15000) } },
              ],
            },
            {
              $set: {
                status: 'success',
                completedAt: new Date(),
              },
            }
          );
          return DeviceCommand.find({ deviceId: device._id, tenantId }).sort({ queuedAt: -1 }).limit(30);
        })()).map((cmd) => {
          let normalizedStatus: string = cmd.status;
          if (cmd.status === 'sent' || cmd.status === 'dispatching') normalizedStatus = 'sending';
          else if (cmd.status === 'cancelled') normalizedStatus = 'canceled';
          else if (cmd.status === 'queued') normalizedStatus = 'pending';

          // Human-readable status label for Pending Updates tab
          const statusLabel: Record<string, string> = {
            pending: 'Waiting for router',
            sending: 'Sending',
            sent: 'Sending',
            verifying: 'Checking in router',
            applied_pending_verification: 'Accepted, checking',
            verified: 'Checked in router',
            verification_failed: 'Router has a different value',
            success: 'Router accepted',
            waiting_for_result: 'Test is running on the router',
            waiting_for_wan_slot: 'Waiting for a WAN slot on the router',
            failed: 'Router refused',
            timed_out: 'No answer from router',
            expired: 'Not sent in time',
            canceled: 'Cancelled',
            cancelled: 'Cancelled',
            rolled_back: 'Rolled Back',
          };

          return {
            _id: cmd._id,
            id: cmd._id,
            action: cmd.action,
            status: normalizedStatus,
            statusLabel: statusLabel[normalizedStatus] || normalizedStatus,
            parameters: withoutSecrets(cmd.parameters),
            queuedAt: cmd.queuedAt || (cmd as any).createdAt,
            sentAt: cmd.sentAt,
            verifiedAt: cmd.verifiedAt,
            completedAt: cmd.completedAt,
            cwmpRequestId: cmd.cwmpRequestId,
            cwmpResponseStatus: cmd.cwmpResponseStatus,
            cwmpResponseTimestamp: cmd.cwmpResponseTimestamp,
            affectedParameterPaths: cmd.affectedParameterPaths,
            dataModel: cmd.dataModel,
            retryCount: cmd.retryCount,
            originalCommandId: cmd.originalCommandId,
            verificationResult: cmd.verificationResult,
            errorMessage: cmd.errorMessage,
            faultCode: cmd.faultCode,
            faultParameter: cmd.faultParameter,
            faultString: cmd.faultString,
            retryable: cmd.retryable,
            payloadHash: cmd.payloadHash,
            requestedBy: cmd.requestedBy,
            correlationId: cmd.correlationId,
          };
        }),
        // Source-of-truth metadata for when live data was last pulled from CPE
        cachedReport: (() => {
          const lastSyncAt: Date | undefined = (d as any).lastParameterSyncAt || device.lastInform || undefined;
          const lastLivePollAt: Date | undefined = (d as any).lastLivePollAt;
          const FIVE_MIN_MS = 5 * 60 * 1000;
          const syncThresholdMs = Math.max(FIVE_MIN_MS, getDeviceLivenessThresholdMs(d));
          const ageMs = lastSyncAt ? Date.now() - new Date(lastSyncAt).getTime() : Infinity;
          const pollAgeMs = lastLivePollAt ? Date.now() - new Date(lastLivePollAt).getTime() : Infinity;
          const dataSource = rawKeys.length > 0
            ? 'CACHED_TR069_GPV'
            : device.lastInform
            ? 'INFORM_SYNCED'
            : 'AWAITING_INFORM';
          const lastSyncStatus = (d as any).lastParameterSyncStatus && (d as any).lastParameterSyncStatus !== 'NEVER_SYNCED'
            ? (d as any).lastParameterSyncStatus
            : (device.lastInform ? 'INFORM_SYNCED' : 'AWAITING_INFORM');
          return {
            lastSyncAt: lastSyncAt || null,
            lastLivePollAt: lastLivePollAt || null,
            lastSyncStatus,
            autoSynced: Boolean(rawKeys.length > 0 || device.lastInform),
            rawParametersCount: rawKeys.length,
            dataSource,
            stale: ageMs > syncThresholdMs,
            staleMinutes: lastSyncAt ? Math.floor(ageMs / 60_000) : null,
            livePollThrottled: pollAgeMs < FIVE_MIN_MS,
            livePollThrottledRemainingSeconds: pollAgeMs < FIVE_MIN_MS ? Math.ceil((FIVE_MIN_MS - pollAgeMs) / 1000) : 0,
          };
        })(),
        // Active command state — used by frontend to disable action buttons when a command is in-flight
        activeCommand: await (async () => {
          const inFlight = await DeviceCommand.findOne({
            deviceId: device._id,
            action: { $nin: ['SUMMON_LIVE_POLL', 'GET_PARAMETERS', 'REFRESH_TELEMETRY'] },
            status: { $in: ['sending', 'verifying', 'applied_pending_verification'] },
          }).lean();
          if (inFlight) {
            const ageMs = Date.now() - new Date((inFlight as any).sentAt || (inFlight as any).queuedAt).getTime();
            return {
              exists: ageMs < 90_000,
              commandId: String(inFlight._id),
              action: inFlight.action,
              status: inFlight.status,
              queuedAt: inFlight.queuedAt,
              sentAt: (inFlight as any).sentAt || null,
            };
          }
          return { exists: false };
        })(),
        auditLogs: (await AuditLog.find({
          $or: [
            { targetId: device._id.toString() },
            { targetIdentifier: device.serialNumber },
          ],
        }).sort({ timestamp: -1 }).limit(50).lean()).map((log: any) => ({
          timestamp: log.timestamp,
          user: log.actorEmail || 'operator@isp.local',
          action: log.action,
          correlationId: log.correlationId || `audit_${log._id}`,
          result: log.status || 'SUCCESS',
          details: log.details || log.metadata || null,
        })),
      },
    });
  } catch (error: any) {
    return res.status(500).json({ success: false, error: error.message });
  }
});

/**
 * 8.0.6 Tests. "router" asks the customer's router to run the test, "server" runs it on this server.
 */
const handleRunDiagnostic = async (req: AuthenticatedRequest, res: Response) => {
  try {
    const body = req.body || {};
    const device = await Device.findOne(getSafeDeviceQuery(req.params.id, new Types.ObjectId(req.tenantId)));
    if (!device) return res.status(404).json({ success: false, error: 'Device not found' });

    const requested = String(body.diagnosticType || body.type || 'ping').toLowerCase().replace(/^dns_lookup$/, 'dns');
    const givenHost = body.targetHost || body.host || body.parameters?.host || body.parameters?.domain;
    const host = cleanHost(givenHost) || (requested === 'dns' ? 'google.com' : '8.8.8.8');

    if (body.from === 'server' || requested === 'dns') {
      if (!['ping', 'traceroute', 'dns'].includes(requested)) {
        return res.status(400).json({ success: false, error: 'This test runs on the router only.' });
      }
      const result = await runServerCheck(requested as 'ping' | 'traceroute' | 'dns', host);
      await Device.updateOne(
        { _id: device._id },
        { $push: { diagnosticHistory: { $each: [result], $position: 0, $slice: 20 } } }
      );
      return res.json({ success: true, test: { id: null, type: requested, targetHost: host, state: 'done', result } });
    }

    const type = normalizeRouterTest(requested);
    if (!type) return res.status(400).json({ success: false, error: 'Unknown test. Use ping, traceroute, speedtest, wifi_survey or dns.' });
    if (device.status !== 'online') {
      return res.status(409).json({
        success: false,
        code: 'DEVICE_OFFLINE',
        error: 'The router is offline, so it cannot run a test. Check its power and fibre first.',
      });
    }
    const cmd = await RouterDiagnostics.start(
      device,
      type,
      { host, count: body.count || body.parameters?.count },
      { id: req.user!.id, role: req.user!.role, email: req.user!.email },
      req.correlationId
    );
    return res.json({ success: true, test: RouterDiagnostics.view(cmd) });
  } catch (error: any) {
    return res.status(500).json({ success: false, error: error.message });
  }
};
operatorRouter.post('/devices/:id/diagnostics/run', handleRunDiagnostic);
operatorRouter.post('/devices/:id/diagnostics', handleRunDiagnostic);
operatorRouter.post('/devices/:id/diagnostics/structured', handleRunDiagnostic);
operatorRouter.post('/devices/:id/scan-wifi', (req: AuthenticatedRequest, res: Response) => {
  req.body = { type: 'wifi_survey' };
  return handleRunDiagnostic(req, res);
});
/** All names and values this router gave, as one file; passwords and personal values are hidden */
operatorRouter.get('/devices/:id/router-data', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const device: any = await Device.findOne(getSafeDeviceQuery(req.params.id, new Types.ObjectId(req.tenantId))).select('manufacturer modelName hardwareVersion softwareVersion protocol lastInform rawParameters').lean();
    if (!device) return res.status(404).json({ success: false, error: 'Device not found' });
    return res.json({ success: true, data: await routerData(device) });
  } catch (error: any) {
    return res.status(500).json({ success: false, error: error.message });
  }
});
/** The last scan of the Wi-Fi networks around this router */
operatorRouter.get('/devices/:id/wifi-scan', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const device: any = await Device.findOne(getSafeDeviceQuery(req.params.id, new Types.ObjectId(req.tenantId))).select('wifiScan status rawParameters').lean();
    if (!device) return res.status(404).json({ success: false, error: 'Device not found' });
    return res.json({ success: true, online: device.status === 'online', scan: currentScan(device) });
  } catch (error: any) {
    return res.status(500).json({ success: false, error: error.message });
  }
});

operatorRouter.get('/devices/:id/diagnostics/:testId', async (req: AuthenticatedRequest, res: Response) => {
  try {
    if (!Types.ObjectId.isValid(req.params.testId)) return res.status(404).json({ success: false, error: 'Test not found' });
    const device = await Device.findOne(getSafeDeviceQuery(req.params.id, new Types.ObjectId(req.tenantId))).select('_id');
    const cmd =
      device &&
      (await DeviceCommand.findOne({
        _id: req.params.testId,
        deviceId: device._id,
        tenantId: new Types.ObjectId(req.tenantId),
        action: 'RUN_DIAGNOSTICS',
      }));
    if (!cmd) return res.status(404).json({ success: false, error: 'Test not found' });
    await RouterDiagnostics.expireIfOld(cmd);
    return res.json({ success: true, test: RouterDiagnostics.view(cmd) });
  } catch (error: any) {
    return res.status(500).json({ success: false, error: error.message });
  }
});

/** Everything that can be checked without touching the router, for one customer. */
async function checkCustomer(customer: any, device: any, line?: LineFacts) {
  const wan = device ? selectPrimaryInternetWan(device) : undefined;
  const raw = (device?.rawParameters || {}) as Record<string, any>;
  const view = wan
    ? formatHydratedWanProfile(wan, 0, { device, raw, customer: null, primaryWanRef: wan, lanCaps: detectDeviceHardwareLanPorts(device, raw) })
    : undefined;
  const lastChange = device
    ? await DeviceCommand.findOne({ deviceId: device._id, action: { $in: ['SET_WAN_CONFIG', 'SET_WIFI_CONFIG', 'SET_VOICE_CONFIG'] }, status: { $nin: ['canceled', 'cancelled'] } })
        .sort({ queuedAt: -1 })
        .select('status errorMessage action')
        .lean()
    : null;
  return findProblems({
    customer,
    device,
    liveness: device ? evaluateDeviceLiveness(device) : undefined,
    wan: view && { ...view, cpeObjectPath: wan.cpeObjectPath },
    vlan: view ? compareVlan(view, customer?.wanConfig) : undefined,
    raw,
    lastChange,
    line,
  });
}

/** Why is it not working? One customer, or every customer who has a problem now. */
operatorRouter.get('/problems', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const tenantId = new Types.ObjectId(req.tenantId);
    await repairRouterLinks(tenantId);
    const customers = await Customer.find({ tenantId, status: { $ne: 'churned' } }).select('-portalPassword -documents').limit(5000).lean();
    const devices = await Device.find({ tenantId, _id: { $in: customers.map((c) => c.assignedDeviceId).filter(Boolean) } });
    const byId = new Map(devices.map((d) => [String(d._id), d]));
    const lineOf = await lineView(tenantId);
    const problems: any[] = [];
    for (let i = 0; i < customers.length; i += 50) {
      const part = await Promise.all(
        customers.slice(i, i + 50).map(async (c: any) => {
          if (c.status === 'pending_install') return null;
          const device = byId.get(String(c.assignedDeviceId || ''));
          const { cause, checks } = await checkCustomer(c, device, lineOf(c, device));
          return cause && {
            customer: { _id: c._id, fullName: c.fullName, phone: c.phone, accountNumber: c.accountNumber, area: c.address?.area || c.address?.city || '' },
            device: device ? { _id: device._id, serialNumber: device.serialNumber } : null,
            cause,
            others: checks.filter((x) => x !== cause && (x.state === 'bad' || x.state === 'warn')).length,
          };
        })
      );
      problems.push(...part.filter(Boolean));
    }
    problems.sort((a, b) => Number(b.cause.state === 'bad') - Number(a.cause.state === 'bad'));
    return res.json({ success: true, checked: customers.length, problems });
  } catch (error: any) {
    return res.status(500).json({ success: false, error: error.message });
  }
});

operatorRouter.get('/problems/:kind(customer|device)/:id', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const tenantId = new Types.ObjectId(req.tenantId);
    if (!Types.ObjectId.isValid(req.params.id)) return res.status(404).json({ success: false, error: 'Not found' });
    await repairRouterLinks(tenantId);
    let customer: any = null;
    let device: any = null;
    if (req.params.kind === 'customer') {
      customer = await Customer.findOne({ _id: req.params.id, tenantId }).lean();
      if (!customer) return res.status(404).json({ success: false, error: 'Customer not found' });
      if (customer.assignedDeviceId) device = await Device.findOne({ _id: customer.assignedDeviceId, tenantId });
    } else {
      device = await Device.findOne({ _id: req.params.id, tenantId });
      if (!device) return res.status(404).json({ success: false, error: 'Device not found' });
      if (device.customerId) customer = await Customer.findOne({ _id: device.customerId, tenantId }).lean();
    }
    const result = await checkCustomer(customer, device, (await lineView(tenantId))(customer, device));
    return res.json({
      success: true,
      ...result,
      customer: customer && { _id: customer._id, fullName: customer.fullName, phone: customer.phone },
      device: device && { _id: device._id, serialNumber: device.serialNumber, lastInform: device.lastInform },
    });
  } catch (error: any) {
    return res.status(500).json({ success: false, error: error.message });
  }
});

/**
 * Settings pages that show what this router really has: one internet connection, or the phone (SIP) settings.
 */
const settingsState = (cmd: any) => {
  if (!cmd) return null;
  const state = ['verified', 'success'].includes(cmd.status)
    ? 'done'
    : ['failed', 'verification_failed', 'expired', 'timed_out', 'rejected', 'canceled', 'cancelled'].includes(cmd.status)
    ? 'failed'
    : 'waiting';
  return { id: String(cmd._id), state, status: cmd.status, message: cmd.errorMessage || undefined, at: cmd.completedAt || cmd.queuedAt, faultCode: cmd.faultCode };
};

const routerSettingsPage = (area: 'wan' | 'voice', device: any, wanBase: string) => {
  const raw = (device.rawParameters || {}) as Record<string, any>;
  if (area === 'voice') {
    const voice = voiceSettings(raw);
    return { path: voiceRoot(raw), page: voice, groups: voice ? [...voice.server, ...voice.lines.flatMap((l) => l.groups)] : [], locked: false };
  }
  const wan = wanSettings(wanBase, raw);
  const base = connectionBase(wanBase);
  return { path: base.replace(/(WANConnectionDevice\.\d+\.).*$/, '$1'), page: wan, groups: wan?.groups || [], locked: Boolean(wan?.locked) };
};

const settingsRequest = async (req: AuthenticatedRequest) => {
  const area = req.params.area === 'voice' ? 'voice' : req.params.area === 'wan' ? 'wan' : null;
  if (!area) return { status: 404, error: 'Unknown settings page.' } as const;
  const device: any = await Device.findOne(getSafeDeviceQuery(req.params.id, new Types.ObjectId(req.tenantId)));
  if (!device) return { status: 404, error: 'Device not found' } as const;
  const wanBase = area === 'wan' ? connectionBase(String(req.query.connection || req.body?.connection || '')) : '';
  if (area === 'wan' && !wanBase) return { status: 400, error: 'Choose a connection that is on the router.' } as const;
  return { area, device, wanBase, ...routerSettingsPage(area, device, wanBase) } as const;
};

operatorRouter.get('/devices/:id/router-settings/:area', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const ctx = await settingsRequest(req);
    if ('error' in ctx) return res.status(ctx.status!).json({ success: false, error: ctx.error });
    const { area, device, path } = ctx;
    const last = (action: string, extra: Record<string, any> = {}) =>
      DeviceCommand.findOne({ deviceId: device._id, action, ...extra }).sort({ queuedAt: -1, _id: -1 });
    const [read, change] = await Promise.all([
      last('READ_ROUTER_SETTINGS', { 'parameters.path': path }),
      area === 'voice' ? last('SET_VOICE_CONFIG') : last('SET_WAN_CONFIG', { 'parameters.settingsPath': path }),
    ]);
    const hasVoiceWan = (device.wanProfiles || []).some((p: any) => /VOIP|VOICE/i.test(`${p.serviceType || ''} ${p.name || ''}`));
    return res.json({
      success: true,
      online: device.status === 'online',
      settings: ctx.page,
      locked: ctx.locked,
      read: settingsState(read),
      change: settingsState(change),
      readAt: read?.status === 'success' ? read.completedAt : device.lastParameterSyncAt || null,
      ...(area === 'voice'
        ? {
            hasVoiceWan,
            // 9005: the router does not know this part of the settings at all
            unsupported: !ctx.page && read?.status === 'failed' && [9003, 9005].includes(Number(read.faultCode)),
          }
        : {}),
    });
  } catch (error: any) {
    return res.status(500).json({ success: false, error: error.message });
  }
});

operatorRouter.post('/devices/:id/router-settings/:area/read', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const ctx = await settingsRequest(req);
    if ('error' in ctx) return res.status(ctx.status!).json({ success: false, error: ctx.error });
    const { device, path } = ctx;
    if (device.status !== 'online') {
      return res.status(409).json({ success: false, code: 'DEVICE_OFFLINE', error: 'The router is offline. Check its power and fibre first.' });
    }
    const filter = { deviceId: device._id, action: 'READ_ROUTER_SETTINGS', 'parameters.path': path };
    let cmd: any = await DeviceCommand.findOne({ ...filter, status: { $in: ['pending', 'queued'] }, queuedAt: { $gt: new Date(Date.now() - 600_000) } });
    if (!cmd) {
      cmd = await DeviceCommand.create({
        tenantId: device.tenantId,
        deviceId: device._id,
        customerId: device.customerId,
        action: 'READ_ROUTER_SETTINGS',
        parameters: { path },
        status: 'queued',
        requestedBy: { userId: req.user!.id, role: req.user!.role, email: req.user!.email },
        queuedAt: new Date(),
        correlationId: req.correlationId || `read_${Date.now()}`,
      });
    }
    triggerGenieAcsConnectionRequest(device.serialNumber).catch(() => {});
    return res.json({ success: true, read: settingsState(cmd) });
  } catch (error: any) {
    return res.status(500).json({ success: false, error: error.message });
  }
});

operatorRouter.put('/devices/:id/router-settings/:area', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const ctx = await settingsRequest(req);
    if ('error' in ctx) return res.status(ctx.status!).json({ success: false, error: ctx.error });
    const { area, device, path, wanBase } = ctx;
    if (!ctx.page) return res.status(409).json({ success: false, error: 'Read the settings from the router first.' });
    if (ctx.locked) {
      return res.status(409).json({ success: false, error: 'The server reaches the router through this connection, so it cannot be changed here.' });
    }
    if (area === 'voice') {
      const protocol = (ctx.page as any).protocol;
      if (protocol && !/sip/i.test(protocol)) {
        return res.status(409).json({ success: false, error: `This router uses ${protocol} for phone calls, not SIP. SIP settings would not work.` });
      }
    }
    const changes = req.body?.changes;
    if (!changes || typeof changes !== 'object' || Array.isArray(changes)) return res.status(400).json({ success: false, error: 'Nothing to change.' });
    const { params, errors } = toRouterValues(changes, ctx.groups, device.rawParameters || {});
    if (errors.length > 0) return res.status(400).json({ success: false, error: errors.map((e) => e.message).join(' '), fieldErrors: errors });
    if (params.length === 0) return res.status(400).json({ success: false, error: 'The router already has these settings.' });

    const action = area === 'voice' ? 'SET_VOICE_CONFIG' : 'SET_WAN_CONFIG';
    let profile: any;
    if (area === 'wan') {
      profile = (device.wanProfiles || []).find((p: any) => connectionBase(String(p.cpeObjectPath || '')) === wanBase);
      await supersedeCoveredCommands(device._id, device.tenantId, params.map((p) => p[0]));
    }
    const cmd = await DeviceCommand.create({
      tenantId: device.tenantId,
      deviceId: device._id,
      customerId: device.customerId,
      action,
      parameters: { tr069ParamValues: params, settingsPath: path },
      status: 'queued',
      requestedBy: { userId: req.user!.id, role: req.user!.role, email: req.user!.email },
      queuedAt: new Date(),
      correlationId: req.correlationId || `settings_${Date.now()}`,
    });

    // Keep the customer's own record in step when this is their internet connection
    if (profile && profile === selectPrimaryInternetWan(device)) {
      const sent = (leaf: RegExp) => params.find(([p]) => leaf.test(p))?.[1];
      const user = sent(/\.Username$/);
      const password = sent(/\.Password$/);
      const vlan = sent(/\.(?:[^.]*_)?VLANID(?:Mark)?$/i);
      if (user !== undefined) profile.pppoeUsername = user;
      if (password !== undefined) profile.pppoePasswordEncrypted = password;
      if (vlan !== undefined) Object.assign(profile, { vlanId: Number(vlan) > 0 ? Number(vlan) : undefined, vlanMode: Number(vlan) > 0 ? 'TAG' : 'UNTAG', vlanEnabled: Number(vlan) > 0 });
      if (user !== undefined || password !== undefined || vlan !== undefined) {
        device.markModified('wanProfiles');
        await device.save();
        await syncCustomerWanConfig(device, profile);
      }
    }
    await recordAuditLog({
      tenantId: device.tenantId,
      actorId: req.user!.id,
      actorEmail: req.user!.email,
      actorRole: req.user!.role,
      action: area === 'voice' ? 'ROUTER_VOICE_CHANGED' : 'ROUTER_WAN_CHANGED',
      targetResource: 'Device',
      targetId: String(device._id),
      targetIdentifier: device.serialNumber,
      afterState: { settings: withoutSecrets(params) },
      correlationId: cmd.correlationId,
    });
    triggerGenieAcsConnectionRequest(device.serialNumber).catch(() => {});
    return res.json({ success: true, online: device.status === 'online', change: settingsState(cmd) });
  } catch (error: any) {
    return res.status(500).json({ success: false, error: error.message });
  }
});

/**
 * 8.0.7 Execute Action (Reboot, Factory Reset, Sync, Discover)
 */
operatorRouter.post('/devices/:id/actions/:action', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const tenantId = new Types.ObjectId(req.tenantId);
    const { id, action } = req.params;

    const device = await Device.findOne(getSafeDeviceQuery(id, tenantId));
    if (!device) return res.status(404).json({ success: false, error: 'Device not found' });

    // ONLINE / OFFLINE ENFORCEMENT
    if (device.status !== 'online') {
      return res.status(400).json({
        success: false,
        error: 'Device Offline - configuration changes unavailable',
        code: 'DEVICE_OFFLINE',
      });
    }

    const known: Record<string, string> = {
      reset: 'FACTORY_RESET',
      factory_reset: 'FACTORY_RESET',
      reboot: 'REBOOT_DEVICE',
      sync: 'SUMMON_LIVE_POLL',
      refresh: 'SUMMON_LIVE_POLL',
    };
    const commandAction: any = known[action.toLowerCase().replace(/-/g, '_')];
    if (!commandAction) return res.status(400).json({ success: false, error: `Unknown action: ${action}` });

    // Deduplication: Cancel existing pending commands for same device/action
    await DeviceCommand.updateMany(
      {
        deviceId: device._id,
        tenantId,
        action: commandAction,
        status: { $in: ['pending', 'queued'] },
      },
      {
        $set: {
          status: 'canceled',
          errorMessage: `SUPERSEDED: Cancelled in favor of newer ${action} action.`,
          completedAt: new Date(),
        },
      }
    );

    const cmd = await DeviceCommand.create({
      tenantId,
      deviceId: device._id,
      customerId: device.customerId,
      action: commandAction,
      parameters: { action },
      status: 'pending',
      requestedBy: {
        userId: req.user!.id,
        role: req.user!.role,
        email: req.user!.email,
      },
      queuedAt: new Date(),
      correlationId: req.correlationId || `act_${Date.now()}`,
    });

    await recordAuditLog({
      tenantId,
      actorId: req.user!.id,
      actorEmail: req.user!.email,
      actorRole: req.user!.role,
      action: `DEVICE_ACTION_${action.toUpperCase()}`,
      targetResource: 'Device',
      targetId: device._id.toString(),
      targetIdentifier: device.serialNumber,
      correlationId: cmd.correlationId,
    });

    return res.json({
      success: true,
      commandId: cmd._id,
      message: `Action [${action.toUpperCase()}] queued and dispatched to CPE via ${device.protocol || 'TR-069'}.`,
      action,
      executedAt: new Date(),
    });
  } catch (error: any) {
    return res.status(500).json({ success: false, error: error.message });
  }
});

/**
 * 8.0.8 Execute Custom RPC
 */
const RAW_COMMANDS = ['GetParameterValues', 'GetParameterNames', 'SetParameterValues'];

operatorRouter.post('/devices/:id/rpc', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const tenantId = new Types.ObjectId(req.tenantId);
    const rpcName = String(req.body?.rpcName || '');
    const path = String(req.body?.params?.path || '').trim();
    const value = req.body?.params?.value;

    const device = await Device.findOne(getSafeDeviceQuery(req.params.id, tenantId));
    if (!device) return res.status(404).json({ success: false, error: 'Device not found' });
    const refuse = (error: string) => res.status(400).json({ success: false, error });

    if (!RAW_COMMANDS.includes(rpcName)) return refuse(`Choose one of: ${RAW_COMMANDS.join(', ')}. Use the buttons for restart and factory reset.`);
    if (device.protocol === 'TR-369') return refuse('These commands work only for TR-069 routers.');
    if (!/^(InternetGatewayDevice|Device)\.[\w.\-]*$/.test(path)) return refuse('The setting name must start with InternetGatewayDevice. or Device.');

    let action: any = rpcName;
    let parameters: any = { parameterNames: [path] };
    if (rpcName === 'GetParameterNames') {
      if (!path.endsWith('.')) return refuse('To list names, end with a dot, for example InternetGatewayDevice.LANDevice.');
      parameters = { parameterPath: path, nextLevel: 1 };
    }
    if (rpcName === 'SetParameterValues') {
      if (path.endsWith('.')) return refuse('Give the full name of one setting.');
      if (/\.ManagementServer\./i.test(path)) return refuse('The server address and its login are changed on the ACS page, or this router would be lost.');
      if (value === undefined || String(value) === '') return refuse('Type the new value.');
      const text = String(value);
      const type = /^(true|false)$/i.test(text) ? 'xsd:boolean' : /^\d{1,9}$/.test(text) && /(Port|Channel|Interval|Size|VLAN|Number|Time|MTU)\w*$/i.test(path) ? 'xsd:unsignedInt' : 'xsd:string';
      parameters = { tr069ParamValues: [[path, text, type]] };
    }

    const command: any = await DeviceCommand.create({
      tenantId,
      deviceId: device._id,
      customerId: device.customerId,
      action,
      parameters,
      status: 'pending',
      requestedBy: { userId: new Types.ObjectId(req.user!.id), role: req.user!.role, email: req.user!.email },
      queuedAt: new Date(),
      correlationId: req.correlationId || `raw_${Date.now()}`,
    } as any);
    triggerGenieAcsConnectionRequest(device.serialNumber).catch(() => {});
    await recordAuditLog({
      tenantId,
      actorId: req.user!.id,
      actorEmail: req.user!.email,
      actorRole: req.user!.role,
      action: `DEVICE_COMMAND_${rpcName}`,
      targetResource: 'Device',
      targetId: String(device._id),
      targetIdentifier: device.serialNumber,
      afterState: { path },
      correlationId: command.correlationId,
    });

    return res.status(202).json({
      success: true,
      commandId: command._id,
      message: 'Sent to the router. The answer shows here when the router replies.',
    });
  } catch (error: any) {
    return res.status(500).json({ success: false, error: error.message });
  }
});

/** What the router answered to a raw command, once it is finished. */
const rawAnswer = (cmd: any, device: any) => {
  if (!['success', 'verified'].includes(cmd.status)) return undefined;
  if (cmd.action === 'GetParameterNames') return cmd.diagnosticResult?.names;
  if (!['GetParameterValues', 'SetParameterValues'].includes(cmd.action)) return undefined;
  const asked: string[] = cmd.parameters?.parameterNames || (cmd.parameters?.tr069ParamValues || []).map((p: any) => p[0]);
  const found = Object.entries(device.rawParameters || {})
    .filter(([name]) => asked.some((a) => (a.endsWith('.') ? name.startsWith(a) : name === a)))
    .slice(0, 300);
  return withoutSecrets(Object.fromEntries(found));
};

/**
 * 8.0.9 Refresh Connected Clients and Active Leases via TR-069
 */
operatorRouter.post('/devices/:id/connected-clients/refresh', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const tenantId = new Types.ObjectId(req.tenantId);
    const { id } = req.params;

    const device = await Device.findOne(getSafeDeviceQuery(id, tenantId));
    if (!device) return res.status(404).json({ success: false, error: 'Device not found' });

    const rawKeys = Object.keys((device as any).rawParameters || {});
    const isTr181 = device.protocol === 'TR-369' || rawKeys.some((k) => k.startsWith('Device.'));
    const hostQueryPaths: string[] = [];

    const hostLimit = Math.min(Math.max(Number((device as any).lanHostCount || 0), 8), 16);
    if (isTr181) {
      hostQueryPaths.push(
        'Device.Hosts.HostNumberOfEntries',
        'Device.Hosts.Host.',
        'Device.WiFi.AccessPoint.1.AssociatedDeviceNumberOfEntries',
        'Device.WiFi.AccessPoint.1.AssociatedDevice.',
        'Device.WiFi.AccessPoint.2.AssociatedDeviceNumberOfEntries',
        'Device.WiFi.AccessPoint.2.AssociatedDevice.'
      );
      for (let hi = 1; hi <= hostLimit; hi++) {
        hostQueryPaths.push(
          `Device.Hosts.Host.${hi}.IPAddress`,
          `Device.Hosts.Host.${hi}.PhysAddress`,
          `Device.Hosts.Host.${hi}.HostName`,
          `Device.Hosts.Host.${hi}.Active`,
          `Device.Hosts.Host.${hi}.InterfaceType`,
          `Device.Hosts.Host.${hi}.Layer1Interface`
        );
      }
    } else {
      const isTplink = /tplink|archer/i.test(`${device.manufacturer} ${device.modelName}`);
      const wlan5gIdx = isTplink ? 3 : (/vsol|richerlink/i.test(device.manufacturer) ? 2 : 5);
      hostQueryPaths.push(
        'InternetGatewayDevice.LANDevice.1.Hosts.HostNumberOfEntries',
        'InternetGatewayDevice.LANDevice.1.Hosts.Host.',
        'InternetGatewayDevice.LANDevice.1.WLANConfiguration.1.TotalAssociations',
        'InternetGatewayDevice.LANDevice.1.WLANConfiguration.1.AssociatedDevice.',
        `InternetGatewayDevice.LANDevice.1.WLANConfiguration.${wlan5gIdx}.TotalAssociations`,
        `InternetGatewayDevice.LANDevice.1.WLANConfiguration.${wlan5gIdx}.AssociatedDevice.`
      );
      for (let hi = 1; hi <= hostLimit; hi++) {
        hostQueryPaths.push(
          `InternetGatewayDevice.LANDevice.1.Hosts.Host.${hi}.IPAddress`,
          `InternetGatewayDevice.LANDevice.1.Hosts.Host.${hi}.MACAddress`,
          `InternetGatewayDevice.LANDevice.1.Hosts.Host.${hi}.HostName`,
          `InternetGatewayDevice.LANDevice.1.Hosts.Host.${hi}.Active`,
          `InternetGatewayDevice.LANDevice.1.Hosts.Host.${hi}.InterfaceType`,
          `InternetGatewayDevice.LANDevice.1.Hosts.Host.${hi}.Layer1Interface`
        );
      }
    }

    // Queue query for host and client parameter paths in Native CWMP Engine
    await DeviceCommand.create({
      tenantId: device.tenantId,
      deviceId: device._id,
      serialNumber: device.serialNumber,
      commandType: 'CUSTOM_RPC',
      action: 'GET_PARAMETERS',
      rpcMethod: 'GetParameterValues',
      status: 'pending',
      parameters: {
        parameterNames: hostQueryPaths,
      },
      payload: {
        parameterNames: hostQueryPaths,
      },
      correlationId: req.correlationId || `client_sync_${Date.now()}`,
    });

    triggerGenieAcsConnectionRequest(device.serialNumber).catch(() => {});

    const now = new Date();
    await Device.updateOne(
      { _id: device._id },
      { $set: { lastInform: now, status: 'online' } }
    );

    await recordAuditLog({
      tenantId,
      actorId: req.user!.id,
      actorEmail: req.user!.email,
      actorRole: req.user!.role,
      action: 'DEVICE_CLIENT_INVENTORY_REFRESH',
      targetResource: 'Device',
      targetId: device._id.toString(),
      targetIdentifier: device.serialNumber,
      correlationId: req.correlationId || `client_sync_${Date.now()}`,
    });

    return res.json({
      success: true,
      message: `TR-069 Client inventory refresh queued for ONT ${device.serialNumber}. Active DHCP leases and Wi-Fi clients synchronizing.`,
      lastRefresh: now,
    });
  } catch (error: any) {
    return res.status(500).json({ success: false, error: error.message });
  }
});

/**
 * 8.1.1 Assign Live/Unassigned ONT to Subscriber with Zero Cross-Tenant / Duplicate Collisions
 */
operatorRouter.post('/devices/:id/assign-subscriber', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const tenantId = new Types.ObjectId(req.tenantId);
    const { id } = req.params;
    const {
      fullName,
      phone,
      email,
      address,
      planId,
      planName,
      downloadSpeedMbps,
      uploadSpeedMbps,
      monthlyFee,
      dataLimitGb,
      startDate,
      endDate,
      pppoeUsername,
      pppoePassword,
      vlanId,
    } = req.body;

    // Check if device exists anywhere first to enforce cross-tenant security policy
    const globalDevice = await Device.findById(id);
    if (globalDevice && globalDevice.tenantId && globalDevice.tenantId.toString() !== tenantId.toString()) {
      return res.status(403).json({
        success: false,
        error: 'Cross-tenant ONT assignment forbidden. You cannot assign devices belonging to another tenant context.',
        code: 'TENANT_ISOLATION_VIOLATION',
      });
    }

    const device = globalDevice && globalDevice.tenantId?.toString() === tenantId.toString() ? globalDevice : null;
    if (!device) return res.status(404).json({ success: false, error: 'Device not found' });

    // Prevent duplicate ONT assignment
    if (device.assigned === true || device.customerId) {
      return res.status(409).json({
        success: false,
        error: 'Conflict: This ONT device is already assigned to a subscriber. Please unbind the device before reassigning.',
      });
    }

    const full = await planProblem(tenantId, 'customers');
    if (full) return res.status(409).json({ success: false, code: 'PLAN_LIMIT', error: full });
    // Validate customer info
    if (!fullName || typeof fullName !== 'string' || fullName.trim().length < 2) {
      return res.status(400).json({ success: false, error: 'Subscriber full name must be at least 2 characters.' });
    }
    const cleanPhone = phone ? String(phone).replace(/[^0-9]/g, '') : '';
    if (!cleanPhone || cleanPhone.length < 10) {
      return res.status(400).json({ success: false, error: 'A valid 10-digit mobile phone number is required.' });
    }

    const accountNumber = await nextNumber(tenantId, 'CUST', (value) => Customer.exists({ tenantId, accountNumber: value }));
    const serviceId = accountNumber.replace('CUST', 'SRV');

    let catalogPlan: any = null;
    if (planId && Types.ObjectId.isValid(String(planId))) {
      catalogPlan = await CustomerPlan.findOne({ _id: new Types.ObjectId(String(planId)), tenantId });
    }
    if (!catalogPlan && planName) {
      catalogPlan = await CustomerPlan.findOne({
        tenantId,
        name: { $regex: new RegExp(`^${String(planName).trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'i') },
      });
    }

    const cycleDays = Number(catalogPlan?.billingCycleDays || 30);
    const renewalDate = endDate ? new Date(endDate) : new Date(Date.now() + cycleDays * 86400000);
    const activationDate = startDate ? new Date(startDate) : new Date();
    const parsedVlan = vlanId !== undefined && vlanId !== '' && !isNaN(Number(vlanId)) ? Number(vlanId) : (Number((device as any).wanVlan) || undefined);

    const customer = await Customer.create({
      tenantId,
      accountNumber,
      serviceId,
      fullName: fullName.trim(),
      phone: `+91${cleanPhone.slice(-10)}`,
      email: email ? String(email).trim().toLowerCase() : `${cleanPhone.slice(-10)}@customer.${process.env.BASE_DOMAIN || 'isp.local'}`,
      address: address || {},
      servicePlan: {
        ...(catalogPlan ? { planId: String(catalogPlan._id) } : {}),
        name: catalogPlan?.name || planName || 'No plan chosen',
        price: catalogPlan?.price ?? monthlyFee ?? 0,
        downloadSpeedMbps: catalogPlan?.downloadSpeedMbps || downloadSpeedMbps || 0,
        uploadSpeedMbps: catalogPlan?.uploadSpeedMbps || uploadSpeedMbps || catalogPlan?.downloadSpeedMbps || downloadSpeedMbps || 0,
        monthlyFee: catalogPlan?.price ?? monthlyFee ?? 0,
        dataLimitGb: catalogPlan?.dataLimitGb ?? dataLimitGb ?? 0,
        currentCycleUsageGb: 0,
        billingStatus: 'pending',
        renewalDate,
      },
      wanConfig: {
        connectionType: 'PPPoE',
        pppoeUsername: pppoeUsername || '',
        ...(pppoePassword ? { pppoePasswordEncrypted: Buffer.from(String(pppoePassword)).toString('base64') } : {}),
        ...(parsedVlan === undefined ? {} : { vlanId: parsedVlan, vlanMode: parsedVlan > 0 ? 'TAG' : 'UNTAG' }),
        ...(parsedVlan === undefined ? {} : { vlanEnabled: parsedVlan > 0 }),
        dnsPrimary: '8.8.8.8',
        dnsSecondary: '1.1.1.1',
      },
      assignedDeviceId: device._id,
      status: 'active',
      createdAt: activationDate,
    });

    if (catalogPlan) {
      await CustomerPlan.updateOne({ _id: catalogPlan._id }, { $inc: { activeSubscribersCount: 1 } });
    }
    if (parsedVlan && !(device as any).wanVlan) {
      (device as any).wanVlan = parsedVlan;
    }

    // Bind device to customer
    device.customerId = customer._id;
    device.assigned = true;
    
    await device.save();

    await recordAuditLog({
      tenantId,
      actorId: req.user!.id,
      actorEmail: req.user!.email,
      actorRole: req.user!.role,
      action: 'ONT_ASSIGNED_TO_SUBSCRIBER',
      targetResource: 'Device',
      targetId: device._id.toString(),
      targetIdentifier: device.serialNumber,
      afterState: { customerId: customer._id, assigned: true },
      correlationId: req.correlationId || `assign_${Date.now()}`,
    });

    await recordAuditLog({
      tenantId,
      actorId: req.user!.id,
      actorEmail: req.user!.email,
      actorRole: req.user!.role,
      action: 'CUSTOMER_CREATED',
      targetResource: 'Customer',
      targetId: customer._id.toString(),
      targetIdentifier: customer.accountNumber,
      correlationId: req.correlationId || `cust_create_${Date.now()}`,
    });

    // The PPPoE login typed here has to reach the router, otherwise the customer has no internet.
    const routerUpdate = pppoeUsername ? await sendCustomerWanToRouter(customer, String(pppoePassword || '').trim(), req) : undefined;

    return res.status(201).json({ success: true, customer, device, ...(routerUpdate ? { routerUpdate } : {}) });
  } catch (error: any) {
    return res.status(500).json({ success: false, error: error.message });
  }
});

/**
 * 8.2 Capability-driven WAN Profile Configuration
 */
operatorRouter.post('/devices/:id/wan', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const result = await DeviceManagementService.queueAndExecuteCommand({
      tenantId: req.tenantId!,
      deviceId: req.params.id,
      action: 'SET_WAN_CONFIG',
      parameters: req.body,
      user: req.user!,
      correlationId: req.correlationId!,
    });

    return res.json({ success: true, result });
  } catch (error: any) {
    return res.status(400).json({ success: false, error: error.message });
  }
});

/**
 * 8.3 Capability-driven Dual-Band Wi-Fi Configuration
 */
operatorRouter.post('/devices/:id/wifi', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const result = await DeviceManagementService.queueAndExecuteCommand({
      tenantId: req.tenantId!,
      deviceId: req.params.id,
      action: 'SET_WIFI_CONFIG',
      parameters: req.body,
      user: req.user!,
      correlationId: req.correlationId!,
    });

    return res.json({ success: true, result });
  } catch (error: any) {
    return res.status(400).json({ success: false, error: error.message });
  }
});

/**
 * 8.4 Connected Devices Block / Unblock Client
 */
operatorRouter.post('/devices/:id/block-client', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const device = await Device.findOne(getSafeDeviceQuery(req.params.id, new Types.ObjectId(req.tenantId)));
    if (!device) return res.status(404).json({ success: false, error: 'Device not found' });
    const result = await ClientBlock.set(device, req.body?.mac, Boolean(req.body?.block), req.user!, req.correlationId);
    return res.json({ success: true, result });
  } catch (error: any) {
    return res.status(400).json({ success: false, error: error.message });
  }
});

/** Night restart and the times without internet */
operatorRouter.get('/devices/:id/timers', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const device = await Device.findOne(getSafeDeviceQuery(req.params.id, new Types.ObjectId(req.tenantId))).lean();
    if (!device) return res.status(404).json({ success: false, error: 'Device not found' });
    return res.json({ success: true, timers: RouterTimers.view(device) });
  } catch (error: any) {
    return res.status(500).json({ success: false, error: error.message });
  }
});
operatorRouter.put('/devices/:id/timers', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const device = await Device.findOne(getSafeDeviceQuery(req.params.id, new Types.ObjectId(req.tenantId))).lean();
    if (!device) return res.status(404).json({ success: false, error: 'Device not found' });
    return res.json({ success: true, timers: await RouterTimers.save(device, req.body, req.user!, true) });
  } catch (error: any) {
    return res.status(error instanceof TimerError ? 400 : 500).json({ success: false, error: error.message });
  }
});

/** Internet used per day, and per device where the router counts it */
operatorRouter.get('/devices/:id/data-use', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const tenantId = new Types.ObjectId(req.tenantId);
    const device: any = await Device.findOne(getSafeDeviceQuery(req.params.id, tenantId)).select('customerId').lean();
    if (!device) return res.status(404).json({ success: false, error: 'Device not found' });
    const customer = await Customer.findOne({ tenantId, $or: [{ assignedDeviceId: device._id }, ...(device.customerId ? [{ _id: device.customerId }] : [])] }).select('_id').lean();
    return res.json({ success: true, use: await UsageHistory.days(tenantId, customer?._id, device._id) });
  } catch (error: any) {
    return res.status(500).json({ success: false, error: error.message });
  }
});

/**
 * Remote Reboot
 */
operatorRouter.post('/devices/:id/reboot', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const result = await DeviceManagementService.queueAndExecuteCommand({
      tenantId: req.tenantId!,
      deviceId: req.params.id,
      action: 'REBOOT_DEVICE',
      parameters: {},
      user: req.user!,
      correlationId: req.correlationId!,
    });

    return res.json({ success: true, result });
  } catch (error: any) {
    return res.status(400).json({ success: false, error: error.message });
  }
});

/**
 * 9. OLT & PON Management
 */
operatorRouter.get('/network/olts', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const tenantId = new Types.ObjectId(req.tenantId);
    const olts = await OLT.find({ tenantId }).sort({ createdAt: -1 });
    return res.json({ success: true, olts });
  } catch (error: any) {
    return res.status(500).json({ success: false, error: error.message });
  }
});

operatorRouter.post('/network/olts', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const tenantId = new Types.ObjectId(req.tenantId);
    const { name, code, ipAddress, vendor, modelName, totalSlots, totalPonPorts, location, photos } = req.body;

    if (!name || !code || !ipAddress) {
      return res.status(400).json({ success: false, error: 'OLT Name, Code, and IP Address are required' });
    }

    const olt = await OLT.create({
      tenantId,
      name,
      code: code.trim().toUpperCase(),
      ipAddress,
      vendor: vendor || 'Generic OLT',
      modelName: modelName || 'Chassis',
      totalSlots: totalSlots || 4,
      totalPonPorts: totalPonPorts || 16,
      location: {
        name: location?.name || 'Main POP',
        lat: location?.lat || 0,
        lng: location?.lng || 0,
        address: location?.address || 'Not Configured',
        elevationMeters: location?.elevationMeters || 0,
      },
      photos: photos || [],
      status: 'online',
    });

    await recordAuditLog({
      tenantId,
      actorId: req.user!.id,
      actorEmail: req.user!.email,
      actorRole: req.user!.role,
      action: 'FIBER_OLT_CREATED',
      targetResource: 'OLT',
      targetId: olt._id.toString(),
      targetIdentifier: olt.code,
      correlationId: req.correlationId || `olt_create_${Date.now()}`,
    });

    return res.status(201).json({ success: true, olt, message: 'OLT Chassis created successfully' });
  } catch (error: any) {
    return res.status(400).json({ success: false, error: error.message });
  }
});

operatorRouter.put('/network/olts/:id', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const tenantId = new Types.ObjectId(req.tenantId);
    const { id } = req.params;
    const { name, code, ipAddress, vendor, modelName, totalSlots, totalPonPorts, location, photos, status } = req.body;

    const existing = await OLT.findOne({ _id: id, tenantId });
    if (!existing) return res.status(404).json({ success: false, error: 'OLT not found' });

    const updates: Record<string, any> = {};
    if (name !== undefined) updates.name = name;
    if (code !== undefined) updates.code = code?.trim()?.toUpperCase();
    if (ipAddress !== undefined) updates.ipAddress = ipAddress;
    if (vendor !== undefined) updates.vendor = vendor;
    if (modelName !== undefined) updates.modelName = modelName;
    if (totalSlots !== undefined) updates.totalSlots = totalSlots;
    if (totalPonPorts !== undefined) updates.totalPonPorts = totalPonPorts;
    if (photos !== undefined) updates.photos = photos;
    if (status !== undefined) updates.status = status;
    if (location !== undefined) {
      const place = location === null ? { lat: 0, lng: 0 } : location;
      for (const key of ['name', 'lat', 'lng', 'address'] as const) {
        if (place[key] !== undefined) updates[`location.${key}`] = place[key];
      }
    }

    const olt = await OLT.findOneAndUpdate(
      { _id: id, tenantId },
      { $set: updates },
      { new: true }
    );

    if (!olt) return res.status(404).json({ success: false, error: 'OLT not found' });

    await recordAuditLog({
      tenantId,
      actorId: req.user!.id,
      actorEmail: req.user!.email,
      actorRole: req.user!.role,
      action: 'FIBER_OLT_UPDATED',
      targetResource: 'OLT',
      targetId: olt._id.toString(),
      targetIdentifier: olt.code,
      correlationId: req.correlationId || `olt_upd_${Date.now()}`,
    });

    return res.json({ success: true, olt, message: 'OLT Chassis updated successfully' });
  } catch (error: any) {
    return res.status(400).json({ success: false, error: error.message });
  }
});

operatorRouter.delete('/network/olts/:id', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const tenantId = new Types.ObjectId(req.tenantId);
    const { id } = req.params;

    await assertOltFree(tenantId, id);
    const olt = await OLT.findOneAndDelete({ _id: id, tenantId });
    if (!olt) return res.status(404).json({ success: false, error: 'OLT not found' });

    // Also remove associated PON ports
    await PONPort.deleteMany({ oltId: olt._id, tenantId });

    await recordAuditLog({
      tenantId,
      actorId: req.user!.id,
      actorEmail: req.user!.email,
      actorRole: req.user!.role,
      action: 'FIBER_OLT_DELETED',
      targetResource: 'OLT',
      targetId: olt._id.toString(),
      targetIdentifier: olt.code,
      correlationId: req.correlationId || `olt_del_${Date.now()}`,
    });

    return res.json({ success: true, message: 'OLT and its PON ports deleted successfully' });
  } catch (error: any) {
    return res.status(error.statusCode || 500).json({ success: false, error: error.message });
  }
});

operatorRouter.get('/network/pons', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const tenantId = new Types.ObjectId(req.tenantId);
    const { oltId } = req.query;
    const query: any = { tenantId };
    if (oltId) query.oltId = oltId;

    const pons = await PONPort.find(query).populate('oltId', 'name code ipAddress vendor modelName').sort({ slotNumber: 1, portNumber: 1 });
    return res.json({ success: true, pons });
  } catch (error: any) {
    return res.status(500).json({ success: false, error: error.message });
  }
});

operatorRouter.post('/network/pons', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const tenantId = new Types.ObjectId(req.tenantId);
    const { oltId, slotNumber, portNumber, portIdentifier, splitRatio, txPowerDbm, maxOnts } = req.body;

    if (!oltId || !(await OLT.exists({ _id: oltId, tenantId }))) return res.status(400).json({ success: false, error: 'Choose one of your OLTs.' });

    const pIdentifier = portIdentifier || `${slotNumber ?? 0}/${portNumber ?? 1}`;
    const pon = await PONPort.create({
      tenantId,
      oltId,
      slotNumber: slotNumber ?? 0,
      portNumber: portNumber ?? 1,
      portIdentifier: pIdentifier,
      splitRatio: splitRatio || '1:64',
      txPowerDbm: Number.isFinite(Number(txPowerDbm)) && txPowerDbm !== '' && txPowerDbm != null ? Number(txPowerDbm) : undefined,
      maxOnts: maxOnts ?? 64,
      status: 'active',
    });

    await recordAuditLog({
      tenantId,
      actorId: req.user!.id,
      actorEmail: req.user!.email,
      actorRole: req.user!.role,
      action: 'FIBER_PON_PORT_CREATED',
      targetResource: 'PONPort',
      targetId: pon._id.toString(),
      targetIdentifier: pIdentifier,
      correlationId: req.correlationId || `pon_create_${Date.now()}`,
    });

    return res.status(201).json({ success: true, pon, message: 'PON Port provisioned successfully' });
  } catch (error: any) {
    return res.status(400).json({ success: false, error: error.message });
  }
});

operatorRouter.delete('/network/pons/:id', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const tenantId = new Types.ObjectId(req.tenantId);
    const { id } = req.params;

    await assertPonFree(tenantId, id);
    const pon = await PONPort.findOneAndDelete({ _id: id, tenantId });
    if (!pon) return res.status(404).json({ success: false, error: 'PON Port not found' });

    await recordAuditLog({
      tenantId,
      actorId: req.user!.id,
      actorEmail: req.user!.email,
      actorRole: req.user!.role,
      action: 'FIBER_PON_PORT_DELETED',
      targetResource: 'PONPort',
      targetId: pon._id.toString(),
      targetIdentifier: pon.portIdentifier,
      correlationId: req.correlationId || `pon_del_${Date.now()}`,
    });

    return res.json({ success: true, message: 'PON Port removed successfully' });
  } catch (error: any) {
    return res.status(error.statusCode || 500).json({ success: false, error: error.message });
  }
});

/**
 * 9.2 Fiber Infrastructure Nodes (FAT/NAP, Splitters, Joint Boxes, Poles, Manholes)
 */
operatorRouter.get('/network/nodes', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const tenantId = new Types.ObjectId(req.tenantId);
    const { type, search } = req.query;
    const query: any = { tenantId };

    if (type && type !== 'all') query.type = type;
    if (search) {
      const s = String(search).trim();
      query.$or = [
        { nodeCode: new RegExp(escapeRegex(s), 'i') },
        { name: new RegExp(escapeRegex(s), 'i') },
        { 'location.address': new RegExp(escapeRegex(s), 'i') },
      ];
    }

    const nodes = await FiberNode.find(query)
      .populate('upstreamNodeId', 'nodeCode name type')
      .populate('oltId', 'name code')
      .populate('ponPortId', 'portIdentifier')
      .sort({ createdAt: -1 });

    return res.json({ success: true, nodes });
  } catch (error: any) {
    return res.status(500).json({ success: false, error: error.message });
  }
});

operatorRouter.get('/network/nodes/:id/details', async (req: AuthenticatedRequest, res: Response) => {
  try {
    return res.json({ success: true, ...(await boxDetails(new Types.ObjectId(req.tenantId), req.params.id)) });
  } catch (error: any) {
    return res.status(error.statusCode || 400).json({ success: false, error: error.message });
  }
});

operatorRouter.post('/network/nodes', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const tenantId = new Types.ObjectId(req.tenantId);
    const node: any = await saveFiberNode(tenantId, req.body || {});
    await recordAuditLog({
      tenantId, actorId: req.user!.id, actorEmail: req.user!.email, actorRole: req.user!.role,
      action: 'FIBER_NODE_CREATED', targetResource: 'FiberNode', targetId: String(node._id), targetIdentifier: node.nodeCode,
      correlationId: req.correlationId || `node_${Date.now()}`,
    });
    return res.status(201).json({ success: true, node, message: 'Box saved' });
  } catch (error: any) {
    return res.status(error.statusCode || 400).json({ success: false, error: error.message });
  }
});

operatorRouter.put('/network/nodes/:id', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const tenantId = new Types.ObjectId(req.tenantId);
    const node: any = await saveFiberNode(tenantId, req.body || {}, req.params.id);
    await recordAuditLog({
      tenantId, actorId: req.user!.id, actorEmail: req.user!.email, actorRole: req.user!.role,
      action: 'FIBER_NODE_UPDATED', targetResource: 'FiberNode', targetId: String(node._id), targetIdentifier: node.nodeCode,
      correlationId: req.correlationId || `node_${Date.now()}`,
    });
    return res.json({ success: true, node, message: 'Box saved' });
  } catch (error: any) {
    return res.status(error.statusCode || 400).json({ success: false, error: error.message });
  }
});

operatorRouter.delete('/network/nodes/:id', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const tenantId = new Types.ObjectId(req.tenantId);
    const node = await removeFiberNode(tenantId, req.params.id);
    await recordAuditLog({
      tenantId, actorId: req.user!.id, actorEmail: req.user!.email, actorRole: req.user!.role,
      action: 'FIBER_NODE_DELETED', targetResource: 'FiberNode', targetId: String(node._id), targetIdentifier: node.nodeCode,
      correlationId: req.correlationId || `node_${Date.now()}`,
    });
    return res.json({ success: true, message: 'Box removed' });
  } catch (error: any) {
    return res.status(error.statusCode || 400).json({ success: false, error: error.message });
  }
});

/**
 * 9.3 Fiber Cable Segments (Feeder, Distribution, Drop)
 */
operatorRouter.get('/network/segments', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const tenantId = new Types.ObjectId(req.tenantId);
    const { category, search } = req.query;
    const query: any = { tenantId };

    if (category && category !== 'all') query.category = category;
    if (search) {
      const s = String(search).trim();
      query.$or = [
        { cableCode: new RegExp(escapeRegex(s), 'i') },
        { name: new RegExp(escapeRegex(s), 'i') },
      ];
    }

    const segments = await FiberSegment.find(query)
      .populate('fromNodeId', 'nodeCode name type location')
      .populate('toNodeId', 'nodeCode name type location')
      .sort({ createdAt: -1 });

    return res.json({ success: true, segments });
  } catch (error: any) {
    return res.status(500).json({ success: false, error: error.message });
  }
});

operatorRouter.post('/network/segments', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const tenantId = new Types.ObjectId(req.tenantId);
    const segment: any = await saveFiberCable(tenantId, req.body || {});
    await recordAuditLog({
      tenantId, actorId: req.user!.id, actorEmail: req.user!.email, actorRole: req.user!.role,
      action: 'FIBER_SEGMENT_CREATED', targetResource: 'FiberSegment', targetId: String(segment._id), targetIdentifier: segment.cableCode,
      correlationId: req.correlationId || `cable_${Date.now()}`,
    });
    return res.status(201).json({ success: true, segment, message: 'Cable saved' });
  } catch (error: any) {
    return res.status(error.statusCode || 400).json({ success: false, error: error.message });
  }
});

operatorRouter.put('/network/segments/:id', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const tenantId = new Types.ObjectId(req.tenantId);
    const segment: any = await saveFiberCable(tenantId, req.body || {}, req.params.id);
    await recordAuditLog({
      tenantId, actorId: req.user!.id, actorEmail: req.user!.email, actorRole: req.user!.role,
      action: 'FIBER_SEGMENT_UPDATED', targetResource: 'FiberSegment', targetId: String(segment._id), targetIdentifier: segment.cableCode,
      correlationId: req.correlationId || `cable_${Date.now()}`,
    });
    return res.json({ success: true, segment, message: 'Cable saved' });
  } catch (error: any) {
    return res.status(error.statusCode || 400).json({ success: false, error: error.message });
  }
});

operatorRouter.delete('/network/segments/:id', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const tenantId = new Types.ObjectId(req.tenantId);
    const segment = await removeFiberCable(tenantId, req.params.id);
    await recordAuditLog({
      tenantId, actorId: req.user!.id, actorEmail: req.user!.email, actorRole: req.user!.role,
      action: 'FIBER_SEGMENT_DELETED', targetResource: 'FiberSegment', targetId: String(segment._id), targetIdentifier: segment.cableCode,
      correlationId: req.correlationId || `cable_${Date.now()}`,
    });
    return res.json({ success: true, message: 'Cable removed' });
  } catch (error: any) {
    return res.status(error.statusCode || 400).json({ success: false, error: error.message });
  }
});

/**
 * 9.4 Customer-to-Physical-Fiber Linking with User Approval & Audit Logs
 */
/** Where the house is: a point on the map, coordinates, or a link shared from Google Maps */
operatorRouter.put('/customers/:id/place', async (req: AuthenticatedRequest, res: Response) => {
  try {
    if (!Types.ObjectId.isValid(req.params.id)) return res.status(404).json({ success: false, error: 'Customer not found' });
    const text = typeof req.body?.text === 'string' ? req.body.text.slice(0, 2000) : `${Number(req.body?.lat)},${Number(req.body?.lng)}`;
    const place = await placeFrom(text);
    if (!place) return res.status(400).json({ success: false, error: 'No place was found in this. Paste a Google Maps link, or type it like 17.3850, 78.4867.' });
    const customer = await savePlace(new Types.ObjectId(req.tenantId), req.params.id, place);
    if (!customer) return res.status(404).json({ success: false, error: 'Customer not found' });
    await recordAuditLog({
      tenantId: req.tenantId, actorId: req.user!.id, actorEmail: req.user!.email, actorRole: req.user!.role,
      action: 'CUSTOMER_PLACE_SAVED', targetResource: 'Customer', targetId: String(customer._id), targetIdentifier: customer.accountNumber, afterState: place,
      correlationId: req.correlationId || `place_${Date.now()}`,
    });
    return res.json({ success: true, place });
  } catch (error: any) {
    return res.status(500).json({ success: false, error: error.message });
  }
});

operatorRouter.post('/network/link-customer', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const tenantId = new Types.ObjectId(req.tenantId);
    const { customer, warning } = await linkCustomerToBox(tenantId, req.body || {});
    await recordAuditLog({
      tenantId, actorId: req.user!.id, actorEmail: req.user!.email, actorRole: req.user!.role,
      action: 'CUSTOMER_FIBER_ROUTE_LINKED', targetResource: 'Customer', targetId: String(customer._id), targetIdentifier: customer.accountNumber,
      correlationId: req.correlationId || `link_${Date.now()}`,
    });
    return res.json({ success: true, customer, warning, message: `${customer.fullName} is saved on the fibre map.` });
  } catch (error: any) {
    return res.status(error.statusCode || 400).json({ success: false, error: error.message });
  }
});

/**
 * 10. Fiber GIS Multi-layer & Routing Endpoints
 */
operatorRouter.get('/gis/layers', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const layers = await FiberGisService.getMapLayers(req.tenantId!);
    return res.json({ success: true, layers });
  } catch (error: any) {
    return res.status(500).json({ success: false, error: error.message });
  }
});

/**
 * 10.0b Read-Only Automatic Network Discovery & Logical OLT -> PON -> ONT Topology
 */
/** Lines whose signal gets worse little by little */
operatorRouter.get('/gis/falling-signal', async (req: AuthenticatedRequest, res: Response) => {
  try {
    return res.json({ success: true, routers: await SignalHistory.falling(req.tenantId!) });
  } catch (error: any) {
    return res.status(500).json({ success: false, error: error.message });
  }
});

operatorRouter.get('/devices/:id/signal-days', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const device: any = await Device.findOne(getSafeDeviceQuery(req.params.id, new Types.ObjectId(req.tenantId))).select('_id').lean();
    if (!device) return res.status(404).json({ success: false, error: 'Device not found' });
    const [days, levels] = await Promise.all([
      SignalHistory.days(req.tenantId!, device._id, Math.min(180, Math.max(7, Number(req.query.days) || 90))),
      opticalLevels(req.tenantId),
    ]);
    return res.json({ success: true, days, levels });
  } catch (error: any) {
    return res.status(500).json({ success: false, error: error.message });
  }
});

operatorRouter.get('/gis/auto-topology', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const sync = req.query.sync !== 'false';
    const data = await GisAutoDiscoveryService.syncAndBuildTopology(req.tenantId!, sync);
    return res.json({ success: true, ...data });
  } catch (error: any) {
    return res.status(500).json({ success: false, error: error.message });
  }
});

operatorRouter.post('/gis/sync-discovery', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const data = await GisAutoDiscoveryService.syncAndBuildTopology(req.tenantId!, true);
    return res.json({ success: true, ...data });
  } catch (error: any) {
    return res.status(500).json({ success: false, error: error.message });
  }
});

/**
 * 10.0c Pin or Delete/Untag GPS Location for an ONT (supports both Customer-linked and unlinked ACS ONTs)
 */
operatorRouter.put('/gis/onts/:id/location', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const tenantId = new Types.ObjectId(req.tenantId);
    const { id } = req.params;
    if (!Types.ObjectId.isValid(id)) {
      return res.status(400).json({
        success: false,
        error: 'This OLT-only ONU has no ACS Device record yet; provision or bind it first before tagging GPS.',
      });
    }
    const lat = Number(req.body?.lat);
    const lng = Number(req.body?.lng);
    if (!Number.isFinite(lat) || !Number.isFinite(lng) || lat < -90 || lat > 90 || lng < -180 || lng > 180) {
      return res.status(400).json({ success: false, error: 'Valid latitude and longitude coordinates are required.' });
    }

    const device = await Device.findOne({ _id: id, tenantId });
    if (!device) return res.status(404).json({ success: false, error: 'ONT device not found' });

    await Device.updateOne({ _id: device._id, tenantId }, { $set: { gpsLocation: { lat, lng } } });

    const customerQuery = device.customerId
      ? { _id: device.customerId, tenantId }
      : { assignedDeviceId: device._id, tenantId };
    await Customer.updateMany(customerQuery, { $set: { 'address.coordinates': { lat, lng } } });

    return res.json({ success: true, id, gpsLocation: { lat, lng } });
  } catch (error: any) {
    return res.status(500).json({ success: false, error: error.message });
  }
});

operatorRouter.delete('/gis/onts/:id/location', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const tenantId = new Types.ObjectId(req.tenantId);
    const { id } = req.params;
    if (!Types.ObjectId.isValid(id)) {
      return res.status(400).json({ success: false, error: 'Invalid ONT device identifier.' });
    }

    const device = await Device.findOne({ _id: id, tenantId });
    if (!device) return res.status(404).json({ success: false, error: 'ONT device not found' });

    await Device.updateOne({ _id: device._id, tenantId }, { $unset: { gpsLocation: 1 } });

    const customerQuery = device.customerId
      ? { _id: device.customerId, tenantId }
      : { assignedDeviceId: device._id, tenantId };
    await Customer.updateMany(customerQuery, { $unset: { 'address.coordinates': 1 } });

    return res.json({ success: true, id, message: 'ONT location tag removed from map.' });
  } catch (error: any) {
    return res.status(500).json({ success: false, error: error.message });
  }
});

/**
 * 10.1 Universal Search & Visual Route Tracer
 */
operatorRouter.get('/gis/trace', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { q, type } = req.query;
    if (!q) return res.status(400).json({ success: false, error: 'Search query parameter (q) is required' });

    const trace = await FiberGisService.traceElement(
      req.tenantId!,
      String(q),
      type as any
    );
    return res.json({ success: true, trace });
  } catch (error: any) {
    return res.status(404).json({ success: false, error: error.message });
  }
});

operatorRouter.get('/gis/trace/customer/:id', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const trace = await FiberGisService.traceElement(req.tenantId!, req.params.id, 'customer');
    return res.json({ success: true, trace });
  } catch (error: any) {
    return res.status(404).json({ success: false, error: error.message });
  }
});

operatorRouter.post('/gis/fault-impact', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { componentType, componentId } = req.body;
    const impact = await FiberGisService.calculateFaultImpact(req.tenantId!, componentType, componentId);
    return res.json({ success: true, impact });
  } catch (error: any) {
    return res.status(400).json({ success: false, error: error.message });
  }
});

/**
 * 10.2 Plan Management & Expiring Subscriptions Hub (1d / 3d / 7d Views, Notification Events & Templates)
 */

// 1. Plan Catalog CRUD
operatorRouter.get('/plans/catalog', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const tenantId = new Types.ObjectId(req.tenantId);
    const { search, status, sortBy = 'price_asc' } = req.query;

    const query: any = { tenantId };

    if (status === 'active') query.isActive = true;
    if (status === 'deactivated') query.isActive = false;

    if (search && String(search).trim()) {
      const s = String(search).trim();
      query.$or = [
        { name: new RegExp(escapeRegex(s), 'i') },
        { code: new RegExp(escapeRegex(s), 'i') },
        { description: new RegExp(escapeRegex(s), 'i') },
      ];
    }

    // Default: Ascending order by price, then name
    let sortOptions: any = { price: 1, name: 1 };
    if (sortBy === 'price_desc') sortOptions = { price: -1, name: 1 };
    else if (sortBy === 'name_asc') sortOptions = { name: 1 };
    else if (sortBy === 'validity_asc') sortOptions = { billingCycleDays: 1, price: 1 };
    else if (sortBy === 'created_desc') sortOptions = { createdAt: -1 };

    const plans = await CustomerPlan.find(query).sort(sortOptions);
    return res.json({ success: true, plans });
  } catch (error: any) {
    return res.status(500).json({ success: false, error: error.message });
  }
});

operatorRouter.post('/plans/catalog', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const tenantId = new Types.ObjectId(req.tenantId);
    const {
      name,
      code,
      price,
      currency,
      billingCycleDays,
      validityDays,
      expiryDate,
      downloadSpeedMbps,
      uploadSpeedMbps,
      dataLimitGb,
      description,
      isActive,
    } = req.body;

    // 1. Validate Plan Name
    const cleanName = String(name || '').trim();
    if (!cleanName) {
      return res.status(400).json({ success: false, error: 'Plan Name is required' });
    }

    // 2. Validate Duplicate Plan Name
    const existingName = await CustomerPlan.findOne({
      tenantId,
      name: { $regex: new RegExp(`^${cleanName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'i') },
    });
    if (existingName) {
      return res.status(409).json({
        success: false,
        error: `A plan named "${cleanName}" already exists in your catalog. Please choose a unique name.`,
      });
    }

    // 3. Validate / Sanitize Plan Code
    let finalCode = String(code || '').trim().toUpperCase();
    if (!finalCode) {
      finalCode = `PLAN-${cleanName.replace(/[^a-zA-Z0-9]/g, '-').toUpperCase().slice(0, 16)}`;
    }

    // Check Duplicate Code
    const existingCode = await CustomerPlan.findOne({ tenantId, code: finalCode });
    if (existingCode) {
      return res.status(409).json({
        success: false,
        error: `Plan Code "${finalCode}" is already in use. Please provide a distinct code.`,
      });
    }

    // 4. Validate Price
    const numericPrice = Number(price);
    if (isNaN(numericPrice) || numericPrice < 0) {
      return res.status(400).json({ success: false, error: 'Price must be a valid non-negative number (₹)' });
    }

    // 5. Validate Validity Period
    const effectiveDays = Number(validityDays || billingCycleDays || 30);
    if (isNaN(effectiveDays) || effectiveDays < 1) {
      return res.status(400).json({ success: false, error: 'Validity period must be at least 1 day' });
    }

    // 6. Calculate or assign Expiry Date
    let parsedExpiryDate: Date;
    if (expiryDate && !isNaN(new Date(expiryDate).getTime())) {
      parsedExpiryDate = new Date(expiryDate);
    } else {
      parsedExpiryDate = new Date(Date.now() + effectiveDays * 24 * 60 * 60 * 1000);
    }

    const plan = await CustomerPlan.create({
      tenantId,
      name: cleanName,
      code: finalCode,
      price: numericPrice,
      currency: currency || 'INR',
      billingCycleDays: effectiveDays,
      expiryDate: parsedExpiryDate,
      downloadSpeedMbps: Number(downloadSpeedMbps || 100),
      uploadSpeedMbps: Number(uploadSpeedMbps || 100),
      dataLimitGb: Number(dataLimitGb || 0),
      description: String(description || '').trim(),
      isActive: isActive !== undefined ? Boolean(isActive) : true,
      activeSubscribersCount: 0,
    });

    await recordAuditLog({
      tenantId,
      actorId: req.user!.id,
      actorEmail: req.user!.email,
      actorRole: req.user!.role,
      action: 'PLAN_CATALOG_CREATED',
      targetResource: 'CustomerPlan',
      targetId: plan._id.toString(),
      targetIdentifier: `${plan.name} (${plan.code}) - ₹${plan.price}`,
      correlationId: req.correlationId || `plan_create_${Date.now()}`,
    });

    return res.status(201).json({
      success: true,
      plan,
      message: `Broadband plan "${plan.name}" added to catalog successfully.`,
    });
  } catch (error: any) {
    return res.status(400).json({ success: false, error: error.message });
  }
});

operatorRouter.put('/plans/catalog/:id', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const tenantId = new Types.ObjectId(req.tenantId);
    const { id } = req.params;
    const {
      name,
      code,
      price,
      currency,
      billingCycleDays,
      validityDays,
      expiryDate,
      downloadSpeedMbps,
      uploadSpeedMbps,
      dataLimitGb,
      description,
      isActive,
    } = req.body;

    const existing = await CustomerPlan.findOne({ _id: id, tenantId });
    if (!existing) return res.status(404).json({ success: false, error: 'Plan not found' });

    // Validate Duplicate Name against other plans
    if (name && name.trim().toLowerCase() !== existing.name.toLowerCase()) {
      const cleanName = name.trim();
      const duplicateName = await CustomerPlan.findOne({
        tenantId,
        _id: { $ne: id },
        name: { $regex: new RegExp(`^${cleanName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'i') },
      });
      if (duplicateName) {
        return res.status(409).json({
          success: false,
          error: `Another plan named "${cleanName}" already exists. Please choose a unique name.`,
        });
      }
    }

    // Validate Duplicate Code against other plans
    if (code && code.trim().toUpperCase() !== existing.code) {
      const cleanCode = code.trim().toUpperCase();
      const duplicateCode = await CustomerPlan.findOne({
        tenantId,
        _id: { $ne: id },
        code: cleanCode,
      });
      if (duplicateCode) {
        return res.status(409).json({
          success: false,
          error: `Plan Code "${cleanCode}" is already in use by another plan.`,
        });
      }
    }

    const effectiveDays = validityDays !== undefined ? Number(validityDays) : (billingCycleDays !== undefined ? Number(billingCycleDays) : existing.billingCycleDays);
    let parsedExpiryDate = existing.expiryDate;
    if (expiryDate) {
      parsedExpiryDate = new Date(expiryDate);
    } else if (validityDays !== undefined || billingCycleDays !== undefined) {
      parsedExpiryDate = new Date(Date.now() + effectiveDays * 24 * 60 * 60 * 1000);
    }

    const plan = await CustomerPlan.findOneAndUpdate(
      { _id: id, tenantId },
      {
        $set: {
          name: name ? name.trim() : existing.name,
          code: code ? code.trim().toUpperCase() : existing.code,
          price: price !== undefined ? Number(price) : existing.price,
          currency: currency || existing.currency,
          billingCycleDays: effectiveDays,
          expiryDate: parsedExpiryDate,
          downloadSpeedMbps: downloadSpeedMbps !== undefined ? Number(downloadSpeedMbps) : existing.downloadSpeedMbps,
          uploadSpeedMbps: uploadSpeedMbps !== undefined ? Number(uploadSpeedMbps) : existing.uploadSpeedMbps,
          dataLimitGb: dataLimitGb !== undefined ? Number(dataLimitGb) : existing.dataLimitGb,
          description: description !== undefined ? String(description).trim() : existing.description,
          isActive: isActive !== undefined ? Boolean(isActive) : existing.isActive,
        },
      },
      { new: true }
    );

    await recordAuditLog({
      tenantId,
      actorId: req.user!.id,
      actorEmail: req.user!.email,
      actorRole: req.user!.role,
      action: 'PLAN_CATALOG_UPDATED',
      targetResource: 'CustomerPlan',
      targetId: plan!._id.toString(),
      targetIdentifier: `${plan!.name} (${plan!.code})`,
      correlationId: req.correlationId || `plan_upd_${Date.now()}`,
    });

    return res.json({ success: true, plan, message: `Plan "${plan!.name}" updated successfully.` });
  } catch (error: any) {
    return res.status(400).json({ success: false, error: error.message });
  }
});

// Dedicated Deactivate / Activate Toggle Endpoint
operatorRouter.patch('/plans/catalog/:id/toggle-status', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const tenantId = new Types.ObjectId(req.tenantId);
    const { id } = req.params;
    const { isActive } = req.body;

    const existing = await CustomerPlan.findOne({ _id: id, tenantId });
    if (!existing) return res.status(404).json({ success: false, error: 'Plan not found' });

    const newStatus = isActive !== undefined ? Boolean(isActive) : !existing.isActive;

    const plan = await CustomerPlan.findOneAndUpdate(
      { _id: id, tenantId },
      { $set: { isActive: newStatus } },
      { new: true }
    );

    const actionText = newStatus ? 'ACTIVATED' : 'DEACTIVATED';

    await recordAuditLog({
      tenantId,
      actorId: req.user!.id,
      actorEmail: req.user!.email,
      actorRole: req.user!.role,
      action: `PLAN_CATALOG_${actionText}`,
      targetResource: 'CustomerPlan',
      targetId: plan!._id.toString(),
      targetIdentifier: `${plan!.name} (${plan!.code}) -> ${actionText}`,
      correlationId: req.correlationId || `plan_toggle_${Date.now()}`,
    });

    return res.json({
      success: true,
      plan,
      message: `Plan "${plan!.name}" has been ${newStatus ? 'activated' : 'deactivated'}.`,
    });
  } catch (error: any) {
    return res.status(500).json({ success: false, error: error.message });
  }
});

operatorRouter.delete('/plans/catalog/:id', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const tenantId = new Types.ObjectId(req.tenantId);
    const { id } = req.params;

    const plan = await CustomerPlan.findOneAndDelete({ _id: id, tenantId });
    if (!plan) return res.status(404).json({ success: false, error: 'Plan not found' });

    await recordAuditLog({
      tenantId,
      actorId: req.user!.id,
      actorEmail: req.user!.email,
      actorRole: req.user!.role,
      action: 'PLAN_CATALOG_DELETED',
      targetResource: 'CustomerPlan',
      targetId: plan._id.toString(),
      targetIdentifier: plan.code,
      correlationId: req.correlationId || `plan_del_${Date.now()}`,
    });

    return res.json({ success: true, message: `Plan "${plan.name}" removed from catalog.` });
  } catch (error: any) {
    return res.status(500).json({ success: false, error: error.message });
  }
});

// 2. Expiring Plans & Subscriptions View (1d, 3d, 7d, expired, all)
operatorRouter.get('/plans/expiring', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { window = 'all', search } = req.query;
    const summary = await CustomerPlanService.getExpiringPlans(
      req.tenantId!,
      window as any,
      search ? String(search) : undefined
    );
    return res.json({ success: true, summary });
  } catch (error: any) {
    return res.status(500).json({ success: false, error: error.message });
  }
});

// 3. Customer Plan Activation (Assign Plan + Emit PLAN_ACTIVATED)
operatorRouter.post('/customers/:id/plan/activate', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { planId, planName, price, billingCycleDays, downloadSpeedMbps, uploadSpeedMbps, dataLimitGb } = req.body;
    const result = await CustomerPlanService.activateCustomerPlan({
      payLater: req.body.payLater === true,
      tenantId: req.tenantId!,
      customerId: req.params.id,
      planId,
      planName,
      price,
      billingCycleDays,
      downloadSpeedMbps,
      uploadSpeedMbps,
      dataLimitGb,
      actor: {
        id: req.user!.id,
        email: req.user!.email,
        role: req.user!.role,
      },
    });
    return res.json(result);
  } catch (error: any) {
    return res.status(400).json({ success: false, error: error.message });
  }
});

// 4. Customer Plan Renewal (Extend Validity + Record Payment + Emit PLAN_RENEWED & PAYMENT_RECEIVED)
operatorRouter.post('/customers/:id/plan/renew', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { planId, paymentAmount, paymentReference, paymentMode } = req.body;
    const billingCycleDays = Number(req.body.billingCycleDays || req.body.validityDays) || undefined;
    if (billingCycleDays && !(billingCycleDays >= 1 && billingCycleDays <= 730)) return res.status(400).json({ success: false, error: 'Choose between 1 and 730 days.' });
    const result = await CustomerPlanService.renewCustomerPlan({
      tenantId: req.tenantId!,
      customerId: req.params.id,
      planId,
      billingCycleDays,
      paymentAmount,
      paymentReference,
      paymentMode,
      actor: {
        id: req.user!.id,
        email: req.user!.email,
        role: req.user!.role,
      },
    });
    return res.json(result);
  } catch (error: any) {
    return res.status(400).json({ success: false, error: error.message });
  }
});

// 5. Explicit Notification Retrigger (Bypasses Duplicate Prevention + Full Audit Log)
operatorRouter.post('/customers/:id/plan/retrigger-notification', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { eventType } = req.body;
    if (!eventType) {
      return res.status(400).json({ success: false, error: 'eventType is required (e.g. PLAN_ACTIVATED, PLAN_RENEWED, PLAN_EXPIRING_7D, PLAN_EXPIRING_3D, PLAN_EXPIRING_1D, PLAN_EXPIRED, PAYMENT_RECEIVED)' });
    }

    const result = await CustomerPlanService.retriggerNotification({
      tenantId: req.tenantId!,
      customerId: req.params.id,
      eventType: eventType as PlanNotificationEventType,
      actor: {
        id: req.user!.id,
        email: req.user!.email,
        role: req.user!.role,
      },
    });
    return res.json(result);
  } catch (error: any) {
    return res.status(400).json({ success: false, error: error.message });
  }
});

// 6. Customizable WhatsApp Notification Templates
operatorRouter.get('/plans/templates', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const tenantId = new Types.ObjectId(req.tenantId);
    let templates = await PlanNotificationTemplate.find({ tenantId });

    // Seed defaults if empty
    if (templates.length === 0) {
      const defaultEntries = Object.entries(DEFAULT_PLAN_TEMPLATES).map(([eventType, t]) => ({
        tenantId,
        eventType,
        title: t.title,
        templateText: t.template,
        isEnabled: true,
      }));
      templates = (await PlanNotificationTemplate.insertMany(defaultEntries as any)) as any;
    }

    return res.json({ success: true, templates, defaultTokens: [
      '{customer_name}', '{customer_id}', '{account_number}', '{mobile_number}',
      '{plan_name}', '{price}', '{expiry_date}', '{remaining_days}', '{operator_name}', '{payment_link}'
    ] });
  } catch (error: any) {
    return res.status(500).json({ success: false, error: error.message });
  }
});

operatorRouter.put('/plans/templates/:eventType', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const tenantId = new Types.ObjectId(req.tenantId);
    const { eventType } = req.params;
    const { title, templateText, isEnabled } = req.body;

    if (!templateText) {
      return res.status(400).json({ success: false, error: 'templateText is required' });
    }

    const template = await PlanNotificationTemplate.findOneAndUpdate(
      { tenantId, eventType },
      {
        $set: {
          title: title || DEFAULT_PLAN_TEMPLATES[eventType as PlanNotificationEventType]?.title || eventType,
          templateText,
          isEnabled: isEnabled !== undefined ? Boolean(isEnabled) : true,
        },
      },
      { new: true, upsert: true }
    );

    await recordAuditLog({
      tenantId,
      actorId: req.user!.id,
      actorEmail: req.user!.email,
      actorRole: req.user!.role,
      action: 'PLAN_NOTIFICATION_TEMPLATE_UPDATED',
      targetResource: 'PlanNotificationTemplate',
      targetId: template._id.toString(),
      targetIdentifier: eventType,
      correlationId: `tmpl_upd_${Date.now()}`,
    });

    return res.json({ success: true, template, message: 'Notification template updated successfully' });
  } catch (error: any) {
    return res.status(400).json({ success: false, error: error.message });
  }
});

// 7. Automated Expiry Scanner Trigger
operatorRouter.post('/plans/cron/check-expiries', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const scanResult = await CustomerPlanService.runAutomatedExpiryScanner(req.tenantId);
    return res.json({ success: true, scanResult, message: 'Expiry scan and event dispatch completed.' });
  } catch (error: any) {
    return res.status(500).json({ success: false, error: error.message });
  }
});

/**
 * 11. Alerts & Incidents Center
 */
operatorRouter.get('/incidents', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const incidents = await Incident.find({ tenantId: new Types.ObjectId(req.tenantId) })
      .populate('assignedTechnicianId', 'fullName phone')
      .sort({ createdAt: -1 });
    return res.json({ success: true, incidents });
  } catch (error: any) {
    return res.status(500).json({ success: false, error: error.message });
  }
});

/**
 * 11.1 Optical & Network Alerts Feed with Acknowledgment Status
 */
operatorRouter.get('/alerts', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const tenantId = new Types.ObjectId(req.tenantId);
    const { acknowledged, severity, sourceType, page, limit } = req.query;

    const query: any = { tenantId };
    if (acknowledged !== undefined && acknowledged !== 'all') {
      query.acknowledged = acknowledged === 'true';
    }
    if (severity && severity !== 'all') {
      query.severity = severity;
    }
    if (sourceType && sourceType !== 'all') {
      query.sourceType = sourceType;
    }

    const pageNum = parseInt(String(page || 1), 10);
    const limitNum = parseInt(String(limit || 50), 10);

    const [alerts, total, unackedCount] = await Promise.all([
      Alert.find(query)
        .populate('acknowledgedBy', 'fullName email role')
        .sort({ lastSeenAt: -1, createdAt: -1 })
        .skip((pageNum - 1) * limitNum)
        .limit(limitNum),
      Alert.countDocuments(query),
      Alert.countDocuments({ tenantId, acknowledged: false }),
    ]);

    return res.json({
      success: true,
      alerts,
      pagination: {
        total,
        page: pageNum,
        limit: limitNum,
        totalPages: Math.ceil(total / limitNum) || 1,
      },
      unackedCount,
    });
  } catch (error: any) {
    return res.status(500).json({ success: false, error: error.message });
  }
});

/**
 * 11.2 Acknowledge Optical / Infrastructure Alert
 */
operatorRouter.post('/alerts/:id/ack', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const tenantId = new Types.ObjectId(req.tenantId);
    const { id } = req.params;

    const alert = await Alert.findOneAndUpdate(
      { _id: id, tenantId },
      {
        $set: {
          acknowledged: true,
          acknowledgedBy: req.user!.id,
          acknowledgedAt: new Date(),
        },
      },
      { new: true }
    );

    if (!alert) return res.status(404).json({ success: false, error: 'Alert not found in your tenant context' });

    await recordAuditLog({
      tenantId,
      actorId: req.user!.id,
      actorEmail: req.user!.email,
      actorRole: req.user!.role,
      action: 'ALERT_ACKNOWLEDGED',
      targetResource: 'Alert',
      targetId: alert._id.toString(),
      targetIdentifier: alert.sourceId,
      correlationId: req.correlationId || `ack_${Date.now()}`,
    });

    return res.json({ success: true, alert, message: 'Alert acknowledged successfully' });
  } catch (error: any) {
    return res.status(500).json({ success: false, error: error.message });
  }
});

/**
 * 11.3 Device Optical Power History (Strict 20-Change Limit with Rx/Tx)
 */
operatorRouter.get('/devices/:id/optical-history', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const tenantId = new Types.ObjectId(req.tenantId);
    const { id } = req.params;

    const device = await Device.findOne(getSafeDeviceQuery(id, tenantId));
    if (!device) return res.status(404).json({ success: false, error: 'Device not found' });

    const history = (device.rxPowerHistory || []).slice(-20).map((h: any) => {
      const d = new Date(h.timestamp);
      return {
        valueDbm: h.valueDbm,
        txPowerDbm: h.txPowerDbm,
        biasCurrentMa: h.biasCurrentMa,
        voltageV: h.voltageV,
        temperatureC: h.temperatureC,
        timestamp: h.timestamp,
        date: d.toLocaleDateString('en-GB', { day: '2-digit', month: '2-digit', year: 'numeric' }),
        time12h: d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', second: '2-digit', hour12: true }),
        formattedDateTime: `${d.toLocaleDateString('en-GB', { day: '2-digit', month: '2-digit', year: 'numeric' })}, ${d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', second: '2-digit', hour12: true })}`,
      };
    });

    return res.json({
      success: true,
      serialNumber: device.serialNumber,
      currentRxPowerDbm: device.currentRxPowerDbm,
      currentTxPowerDbm: device.currentTxPowerDbm,
      opticalStatus: device.opticalStatus,
      opticalDelta: device.opticalDelta,
      opticalHealthTrend: device.opticalHealthTrend,
      historyCount: history.length,
      history,
    });
  } catch (error: any) {
    return res.status(500).json({ success: false, error: error.message });
  }
});

operatorRouter.post('/incidents/:id/dispatch-technician', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { technicianUserId, priority, title } = req.body;
    const job = await IncidentService.dispatchTechnicianJob({
      tenantId: req.tenantId!,
      incidentId: req.params.id,
      technicianUserId,
      title,
      priority: priority || 'high',
    });

    return res.status(201).json({ success: true, job });
  } catch (error: any) {
    return res.status(400).json({ success: false, error: error.message });
  }
});

/**
 * Support Tickets
 */
operatorRouter.get('/tickets', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const tickets = await Ticket.find({ tenantId: new Types.ObjectId(req.tenantId) })
      .populate('customerId', 'fullName accountNumber phone')
      .populate('assignedToUserId', 'fullName')
      .sort({ createdAt: -1 });
    return res.json({ success: true, tickets });
  } catch (error: any) {
    return res.status(500).json({ success: false, error: error.message });
  }
});

const TICKET_STATES = ['open', 'assigned', 'in_progress', 'pending_customer', 'resolved', 'closed'];
const TICKET_ROLES: Parameters<typeof requireRole>[0] = ['operator_admin', 'noc_operator', 'support_agent'];

/** Reply to a complaint, note something for staff, change its state or urgency. */
operatorRouter.patch('/tickets/:id', requireRole(TICKET_ROLES), async (req: AuthenticatedRequest, res: Response) => {
  try {
    if (!Types.ObjectId.isValid(req.params.id)) return res.status(404).json({ success: false, error: 'Complaint not found' });
    const ticket = await Ticket.findOne({ _id: req.params.id, tenantId: new Types.ObjectId(req.tenantId) });
    if (!ticket) return res.status(404).json({ success: false, error: 'Complaint not found' });
    const { status, priority, message, staffOnly } = req.body || {};
    const before = { status: ticket.status, priority: ticket.priority };
    if (status !== undefined) {
      if (!TICKET_STATES.includes(status)) return res.status(400).json({ success: false, error: 'Unknown state' });
      ticket.status = status;
      const done = status === 'resolved' || status === 'closed';
      ticket.closedAt = done ? ticket.closedAt || new Date() : undefined;
    }
    if (priority !== undefined) {
      if (!['low', 'medium', 'high', 'urgent'].includes(priority)) return res.status(400).json({ success: false, error: 'Unknown urgency' });
      ticket.priority = priority;
    }
    const text = String(message || '').trim().slice(0, 2000);
    if (text) {
      ticket.comments.push({
        authorId: new Types.ObjectId(req.user!.id),
        authorRole: req.user!.role,
        authorName: req.user!.email,
        message: text,
        isInternalOnly: Boolean(staffOnly),
        createdAt: new Date(),
      });
      if (!staffOnly && ['resolved', 'closed'].includes(ticket.status)) ticket.resolutionNotes = text;
    }
    await ticket.save();
    await recordAuditLog({
      tenantId: req.tenantId!,
      actorId: req.user!.id,
      actorEmail: req.user!.email,
      actorRole: req.user!.role,
      action: 'TICKET_UPDATED',
      targetResource: 'Ticket',
      targetId: String(ticket._id),
      targetIdentifier: ticket.ticketNumber,
      beforeState: before,
      afterState: { status: ticket.status, priority: ticket.priority },
      correlationId: req.correlationId || `tick_${Date.now()}`,
    });
    return res.json({ success: true, ticket });
  } catch (error: any) {
    return res.status(500).json({ success: false, error: error.message });
  }
});

/** Send a technician for a complaint. */
operatorRouter.post('/tickets/:id/job', requireRole(TICKET_ROLES), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const tenantId = new Types.ObjectId(req.tenantId);
    const technicianUserId = String(req.body?.technicianUserId || '');
    if (!Types.ObjectId.isValid(req.params.id)) return res.status(404).json({ success: false, error: 'Complaint not found' });
    const ticket = await Ticket.findOne({ _id: req.params.id, tenantId });
    if (!ticket) return res.status(404).json({ success: false, error: 'Complaint not found' });
    const technician = Types.ObjectId.isValid(technicianUserId)
      ? await User.findOne({ _id: technicianUserId, tenantId, role: 'technician', status: 'active' })
      : null;
    if (!technician) return res.status(400).json({ success: false, error: 'Choose a technician of your company.' });
    const running = await TechnicianJob.findOne({ ticketId: ticket._id, tenantId, status: { $in: ['assigned', 'in_progress', 'escalated'] } });
    if (running) return res.status(409).json({ success: false, error: `A technician already has this complaint (${running.jobNumber}).` });
    const customer: any = await Customer.findOne({ _id: ticket.customerId, tenantId }).lean();
    const a = customer?.address || {};
    const job = await TechnicianJob.create({
      tenantId,
      jobNumber: await nextNumber(tenantId, 'JOB', (value) => TechnicianJob.exists({ tenantId, jobNumber: value })),
      ticketId: ticket._id,
      technicianUserId: technician._id,
      customerId: ticket.customerId,
      title: ticket.subject,
      type: ticket.category === 'RELOCATION' ? 'RELOCATION' : 'FIBER_FAULT_REPAIR',
      priority: ticket.priority === 'urgent' ? 'critical' : ticket.priority,
      slaDeadline: ticket.slaDueDate,
      location: {
        lat: Number(a.lat) || 0,
        lng: Number(a.lng) || 0,
        address: [a.door, a.street, a.area, a.city].filter(Boolean).join(', '),
        area: a.area || '',
      },
    } as any);
    ticket.status = 'assigned';
    ticket.assignedToUserId = technician._id;
    ticket.technicianJobId = job._id;
    await ticket.save();
    await recordAuditLog({
      tenantId,
      actorId: req.user!.id,
      actorEmail: req.user!.email,
      actorRole: req.user!.role,
      action: 'TICKET_TECHNICIAN_SENT',
      targetResource: 'Ticket',
      targetId: String(ticket._id),
      targetIdentifier: `${ticket.ticketNumber} -> ${job.jobNumber}`,
      correlationId: req.correlationId || `tick_${Date.now()}`,
    });
    return res.status(201).json({ success: true, job, ticket });
  } catch (error: any) {
    return res.status(500).json({ success: false, error: error.message });
  }
});

/** Every technician's work, for the office. */
operatorRouter.get('/technician-jobs', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const jobs = await TechnicianJob.find({
      tenantId: new Types.ObjectId(req.tenantId),
      ...(req.user!.role === 'technician' ? { technicianUserId: new Types.ObjectId(req.user!.id) } : {}),
    })
      .populate('customerId', 'fullName phone')
      .populate('technicianUserId', 'fullName phone')
      .sort({ createdAt: -1 })
      .limit(500)
      .select('-evidence.photoUrls')
      .lean();
    // Pictures are large: the list only says how many there are
    const counts = await TechnicianJob.aggregate([
      { $match: { _id: { $in: jobs.map((j: any) => j._id) }, 'evidence.photoUrls.0': { $exists: true } } },
      { $project: { n: { $size: '$evidence.photoUrls' } } },
    ]);
    const photos = new Map(counts.map((c: any) => [String(c._id), c.n]));
    return res.json({ success: true, jobs: jobs.map((j: any) => ({ ...j, photos: photos.get(String(j._id)) || 0 })) });
  } catch (error: any) {
    return res.status(500).json({ success: false, error: error.message });
  }
});

operatorRouter.get('/technician-jobs/:id/photos', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const job = Types.ObjectId.isValid(req.params.id)
      ? await TechnicianJob.findOne({
          _id: req.params.id,
          tenantId: new Types.ObjectId(req.tenantId),
          ...(req.user!.role === 'technician' ? { technicianUserId: new Types.ObjectId(req.user!.id) } : {}),
        }).select('evidence.photoUrls').lean()
      : null;
    if (!job) return res.status(404).json({ success: false, error: 'Job not found' });
    return res.json({ success: true, photos: job.evidence?.photoUrls || [] });
  } catch (error: any) {
    return res.status(500).json({ success: false, error: error.message });
  }
});

operatorRouter.post('/customers/:id/tickets', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const tenantId = new Types.ObjectId(req.tenantId);
    const { id } = req.params;
    const { subject, description, category, priority, assignedToUserId } = req.body;

    const customer = await Customer.findOne({ _id: id, tenantId });
    if (!customer) return res.status(404).json({ success: false, error: 'Customer not found' });

    const ticketNumber = await nextNumber(tenantId, 'TICK', (value) => Ticket.exists({ tenantId, ticketNumber: value }));

    const ticket = await Ticket.create({
      tenantId,
      ticketNumber,
      customerId: customer._id,
      subject: subject || 'Customer Support Request',
      description: description || 'Call support complaint logged.',
      category: category || 'NO_INTERNET',
      priority: priority || 'medium',
      status: 'open',
      assignedToUserId: assignedToUserId ? new Types.ObjectId(assignedToUserId) : undefined,
      slaDueDate: new Date(Date.now() + 24 * 60 * 60 * 1000),
      comments: [
        {
          authorId: new Types.ObjectId(req.user!.id),
          authorRole: req.user!.role,
          authorName: req.user!.email,
          message: `Ticket opened during live call support: ${description || subject}`,
          isInternalOnly: false,
          createdAt: new Date(),
        },
      ],
    });

    await recordAuditLog({
      tenantId,
      actorId: req.user!.id,
      actorEmail: req.user!.email,
      actorRole: req.user!.role,
      action: 'TICKET_CREATED',
      targetResource: 'Ticket',
      targetId: ticket._id.toString(),
      targetIdentifier: `${ticket.ticketNumber} (${customer.fullName})`,
      correlationId: req.correlationId || `tick_${Date.now()}`,
    });

    return res.status(201).json({
      success: true,
      ticket,
      message: `Support ticket ${ticket.ticketNumber} logged successfully.`,
    });
  } catch (error: any) {
    return res.status(500).json({ success: false, error: error.message });
  }
});

/**
 * People who work for this ISP. Reading is open to all staff; only the operator admin may change it.
 */
const cleanStaff = (body: any): { values: Record<string, any>; error?: string } => {
  const values: Record<string, any> = {};
  if (body.fullName !== undefined) {
    values.fullName = String(body.fullName).trim();
    if (values.fullName.length < 2) return { values, error: 'Enter the full name.' };
  }
  if (body.email !== undefined) {
    values.email = String(body.email).trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(values.email)) return { values, error: 'Enter a valid e-mail address.' };
  }
  if (body.phone !== undefined) {
    const digits = String(body.phone).replace(/\D/g, '');
    if (digits.length < 10) return { values, error: 'Enter a mobile number with at least 10 digits.' };
    values.phone = digits.length === 10 ? `+91${digits}` : `+${digits}`;
  }
  if (body.role !== undefined) {
    if (!STAFF_ROLES.includes(body.role)) return { values, error: 'Choose what this person does.' };
    values.role = body.role;
  }
  if (body.status !== undefined) {
    if (!['active', 'inactive'].includes(body.status)) return { values, error: 'Status must be active or inactive.' };
    values.status = body.status;
  }
  if (body.password && String(body.password).length < 8) return { values, error: 'The password needs at least 8 characters.' };
  return { values };
};

const auditStaff = (req: AuthenticatedRequest, action: string, person: any) =>
  recordAuditLog({
    tenantId: req.tenantId,
    actorId: req.user!.id,
    actorEmail: req.user!.email,
    actorRole: req.user!.role,
    action,
    targetResource: 'User',
    targetId: String(person._id),
    targetIdentifier: person.email,
    afterState: { fullName: person.fullName, role: person.role, status: person.status, phone: person.phone },
    correlationId: (req as any).correlationId || `staff_${Date.now()}`,
  });

operatorRouter.get('/staff', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const staff = await User.find({ tenantId: new Types.ObjectId(req.tenantId), role: { $in: STAFF_ROLES } }).sort({ fullName: 1 });
    return res.json({ success: true, staff });
  } catch (error: any) {
    return res.status(500).json({ success: false, error: error.message });
  }
});

operatorRouter.post('/staff', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const body = { fullName: '', email: '', phone: '', role: '', ...req.body, status: 'active' };
    const { values, error } = cleanStaff(body);
    if (error) return res.status(400).json({ success: false, error });
    const tenantId = new Types.ObjectId(req.tenantId);
    if (await User.exists({ tenantId, email: values.email })) {
      return res.status(409).json({ success: false, error: 'Someone here already uses this e-mail address.' });
    }
    if (await User.exists({ tenantId, phone: values.phone, role: { $in: STAFF_ROLES } })) {
      return res.status(409).json({ success: false, error: 'Someone here already uses this mobile number.' });
    }
    const full = values.role === 'technician' ? await planProblem(tenantId, 'technicians') : null;
    if (full) return res.status(409).json({ success: false, code: 'PLAN_LIMIT', error: full });

    const person = await User.create({
      ...values,
      tenantId,
      permissions: [],
      ...(body.password ? { passwordHash: await bcrypt.hash(String(body.password), 10) } : {}),
    });
    await auditStaff(req, 'STAFF_ADDED', person);
    return res.status(201).json({ success: true, person });
  } catch (error: any) {
    return res.status(500).json({ success: false, error: error.message });
  }
});

operatorRouter.put('/staff/:id', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const tenantId = new Types.ObjectId(req.tenantId);
    if (!Types.ObjectId.isValid(req.params.id)) return res.status(404).json({ success: false, error: 'Person not found' });
    const person = await User.findOne({ _id: req.params.id, tenantId, role: { $in: STAFF_ROLES } });
    if (!person) return res.status(404).json({ success: false, error: 'Person not found' });
    const { values, error } = cleanStaff(req.body || {});
    if (error) return res.status(400).json({ success: false, error });

    const others = { tenantId, _id: { $ne: person._id } };
    if (values.email && (await User.exists({ ...others, email: values.email }))) {
      return res.status(409).json({ success: false, error: 'Someone here already uses this e-mail address.' });
    }
    if (values.phone && (await User.exists({ ...others, phone: values.phone, role: { $in: STAFF_ROLES } }))) {
      return res.status(409).json({ success: false, error: 'Someone here already uses this mobile number.' });
    }
    const role = values.role || person.role;
    const status = values.status || person.status;
    const wasAdmin = person.role === 'operator_admin' && person.status === 'active';
    if (wasAdmin && (role !== 'operator_admin' || status !== 'active')) {
      if (!(await User.exists({ ...others, role: 'operator_admin', status: 'active' }))) {
        return res.status(409).json({ success: false, error: 'This is the only admin. Make someone else an admin first.' });
      }
    }
    const becomesTechnician = role === 'technician' && status === 'active' && !(person.role === 'technician' && person.status === 'active');
    const full = becomesTechnician ? await planProblem(tenantId, 'technicians') : null;
    if (full) return res.status(409).json({ success: false, code: 'PLAN_LIMIT', error: full });

    person.set(values);
    if (req.body?.password) person.passwordHash = await bcrypt.hash(String(req.body.password), 10);
    await person.save();
    await auditStaff(req, 'STAFF_CHANGED', person);
    // For someone who lost the phone with the login codes
    if (req.body?.twoStepOff === true && person.twoFactorEnabled) await TwoStep.clear(person, req.user);
    return res.json({ success: true, person });
  } catch (error: any) {
    return res.status(500).json({ success: false, error: error.message });
  }
});

/**
 * Technicians Fleet
 */
operatorRouter.get('/technicians', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const technicians = await User.find({
      tenantId: new Types.ObjectId(req.tenantId),
      role: 'technician',
    }).select('-passwordHash -otpSecret');
    return res.json({ success: true, technicians });
  } catch (error: any) {
    return res.status(500).json({ success: false, error: error.message });
  }
});

/**
 * 13. AI Command Center
 */
operatorRouter.post('/ai/command', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { prompt } = req.body;
    if (!prompt) return res.status(400).json({ success: false, error: 'Prompt query is required.' });

    const result = await AICommandService.analyzeQuery({
      tenantId: req.tenantId!,
      userId: req.user!.id,
      userRole: req.user!.role,
      prompt,
    });

    return res.json({ success: true, result });
  } catch (error: any) {
    return res.status(500).json({ success: false, error: error.message });
  }
});

operatorRouter.post('/ai/approve/:id', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const result = await AICommandService.approveAction(req.tenantId!, req.params.id, req.user!.id);
    return res.json({ success: true, result });
  } catch (error: any) {
    return res.status(400).json({ success: false, error: error.message });
  }
});

/**
 * 15. Reports & Analytics
 */
const handleGetReports = async (req: AuthenticatedRequest, res: Response) => {
  try {
    const reports = await ReportService.getReports(req.tenantId);
    return res.json({
      success: true,
      reports,
      metrics: {
        activeSubscribers: reports.overview.activeCustomers,
        totalSubscribers: reports.overview.totalCustomers,
        onlineOnts: reports.overview.onlineDevices,
        totalOnts: reports.overview.totalDevices,
        onlineRatio: reports.overview.onlineRatio,
        atRiskOnts: reports.overview.degradedOpticalCount,
        slaComplianceRate: reports.operations.slaComplianceRate,
        totalIncidents: reports.support.totalTickets,
        openTickets: reports.support.openTickets,
      },
    });
  } catch (error: any) {
    return res.status(500).json({ success: false, error: error.message });
  }
};

operatorRouter.get('/reports/monthly', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const tenant: any = await Tenant.findById(req.tenantId).select('name displayName').lean();
    return await MonthlyReport.send(res, [new Types.ObjectId(req.tenantId)], req.query, tenant?.displayName || tenant?.name || '');
  } catch (error: any) {
    return res.status(400).json({ success: false, error: error.message });
  }
});
operatorRouter.get('/reports', handleGetReports);
operatorRouter.get('/reports/summary', handleGetReports);

/**
 * Part 1.2: Approval Policy & Pending Requests
 */
operatorRouter.get('/approvals', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const tenantId = new Types.ObjectId(req.tenantId);
    const status = String(req.query.status || 'pending');
    await ApprovalPolicyService.expireOld(tenantId);
    const requests = await ApprovalRequest.find({ tenantId, status: { $in: [status, status.toUpperCase()] } }).sort({ createdAt: -1 });
    return res.json({ success: true, requests });
  } catch (error: any) {
    return res.status(500).json({ success: false, error: error.message });
  }
});

/** Runs a held request again with the approver's sign-in, and reads the answer it would have given. */
const repeatRequest = (req: any, res: any, request: any): Promise<{ ok: boolean; error?: string; commandId?: string }> =>
  new Promise((resolve) => {
    const kept = { url: req.url, originalUrl: req.originalUrl, baseUrl: req.baseUrl, method: req.method, body: req.body, params: req.params };
    const json = res.json;
    const finish = (result: { ok: boolean; error?: string; commandId?: string }) => {
      res.json = json;
      res.status(200);
      Object.assign(req, kept);
      resolve(result);
    };
    res.json = (body: any) => {
      const ok = res.statusCode < 400 && body?.success !== false;
      finish({ ok, error: body?.error, commandId: body?.commandId || body?.command?._id });
      return res;
    };
    Object.assign(req, { url: request.parameters.url, originalUrl: request.parameters.url, baseUrl: '', method: request.parameters.method, body: request.parameters.body || {} });
    req.approvedRequestId = String(request._id);
    req.app(req, res, (error: any) => finish({ ok: false, error: error?.message || 'This action no longer exists.' }));
  });

const POLICY_SWITCHES = [
  'requireApprovalForReboot', 'requireApprovalForWanDelete', 'requireApprovalForFirmware', 'requireApprovalForReset', 'requireApprovalForBulk',
] as const;

operatorRouter.get('/approval-policy', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const policy: any = await ApprovalPolicyModel.findOne({ tenantId: new Types.ObjectId(req.tenantId) }).lean();
    return res.json({
      success: true,
      policy: {
        ...Object.fromEntries(POLICY_SWITCHES.map((key) => [key, Boolean(policy?.[key])])),
        nocMayApprove: Boolean(policy?.approverRoles?.includes('noc_operator')),
        autoExpireHours: policy?.autoExpireHours || 24,
      },
    });
  } catch (error: any) {
    return res.status(500).json({ success: false, error: error.message });
  }
});

operatorRouter.put('/approval-policy', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const hours = Number(req.body?.autoExpireHours ?? 24);
    if (!(hours >= 1 && hours <= 720)) return res.status(400).json({ success: false, error: 'Choose between 1 and 720 hours.' });
    const values = {
      ...Object.fromEntries(POLICY_SWITCHES.map((key) => [key, req.body?.[key] === true])),
      approverRoles: ['operator_admin', ...(req.body?.nocMayApprove === true ? ['noc_operator'] : [])],
      autoExpireHours: hours,
    };
    const tenantId = new Types.ObjectId(req.tenantId);
    const policy = await ApprovalPolicyModel.findOneAndUpdate({ tenantId }, { $set: values }, { upsert: true, new: true, setDefaultsOnInsert: true });
    await recordAuditLog({
      tenantId,
      actorId: req.user!.id,
      actorEmail: req.user!.email,
      actorRole: req.user!.role,
      action: 'APPROVAL_POLICY_CHANGED',
      targetResource: 'ApprovalPolicy',
      targetId: String(policy!._id),
      targetIdentifier: 'Approvals',
      afterState: values,
      correlationId: (req as any).correlationId || `apr_policy_${Date.now()}`,
    });
    return res.json({ success: true });
  } catch (error: any) {
    return res.status(500).json({ success: false, error: error.message });
  }
});

/** Settings of this ISP that change how the system behaves. */
const brandWork = (work: (req: AuthenticatedRequest) => Promise<void>) => async (req: AuthenticatedRequest, res: Response) => {
  try {
    await work(req);
    return res.json({ success: true, brand: await Brand.settings('operator', req.tenantId!) });
  } catch (error: any) {
    return res.status(error instanceof BrandError ? error.status : 500).json({ success: false, error: error.message });
  }
};
operatorRouter.get('/settings/brand', brandWork(async () => {}));
operatorRouter.put('/settings/brand', brandWork(async (req) => {
  if (!['super_admin', 'company_admin', 'operator_admin'].includes(req.user!.role)) throw new BrandError(403, 'Only an admin can change this.');
  const look = await Brand.check(req.body, req.tenantId);
  await Brand.save('operator', req.tenantId!, look);
  await recordAuditLog({
    tenantId: new Types.ObjectId(req.tenantId), actorId: req.user!.id, actorEmail: req.user!.email, actorRole: req.user!.role, action: 'BRAND_UPDATED', targetResource: 'Tenant', targetId: req.tenantId!,
    afterState: { domain: look.domain, color: look.color, logo: look.logo === undefined ? undefined : Boolean(look.logo) }, correlationId: req.correlationId || `brand_${Date.now()}`,
  });
}));

operatorRouter.get('/settings/operations', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const tenant: any = await Tenant.findById(req.tenantId).select('planReminders alarms owner.phone gstin billing upiId dailySummary planChange technicianRules').lean();
    return res.json({
      success: true,
      opticalLevels: await opticalLevels(req.tenantId),
      usualLevels: DEFAULT_LEVELS,
      planReminders: Boolean(tenant?.planReminders?.enabled),
      reminderDays: tenant?.planReminders?.daysBefore ?? 4,
      dailySummary: Boolean(tenant?.dailySummary?.enabled),
      planChange: tenant?.planChange?.mode || 'off',
      photoToClose: Boolean(tenant?.technicianRules?.photoToClose),
      alarms: {
        oltDown: tenant?.alarms?.oltDown !== false,
        areaDown: tenant?.alarms?.areaDown !== false,
        tellCustomers: Boolean(tenant?.alarms?.tellCustomers),
        phones: tenant?.alarms?.phones || [],
        routerOff: offSettings(tenant),
        ownerPhone: tenant?.owner?.phone || '',
      },
      gstin: tenant?.gstin || '',
      billing: billingSettings(tenant),
      payLinksReady: Boolean(tenant && (await InvoiceService.canPayOnline(tenant))),
    });
  } catch (error: any) {
    return res.status(500).json({ success: false, error: error.message });
  }
});

operatorRouter.put('/settings/operations', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const $set: Record<string, any> = {};
    if (req.body?.opticalLevels) {
      const warningDbm = Number(req.body.opticalLevels.warningDbm);
      const criticalDbm = Number(req.body.opticalLevels.criticalDbm);
      if (!(warningDbm <= -10 && criticalDbm >= -40 && criticalDbm < warningDbm)) {
        return res.status(400).json({ success: false, error: 'Use values between -10 and -40 dBm. The bad limit must be lower than the weak limit.' });
      }
      $set.opticalThresholds = { warningDbm, criticalDbm, chosen: true };
    }
    if (req.body?.alarms) {
      for (const key of ['oltDown', 'areaDown', 'tellCustomers']) {
        if (typeof req.body.alarms[key] === 'boolean') $set[`alarms.${key}`] = req.body.alarms[key];
      }
      const off = req.body.alarms.routerOff;
      if (off) {
        for (const key of ['tellTechnician', 'makeTicket', 'tellCustomer']) if (typeof off[key] === 'boolean') $set[`alarms.routerOff.${key}`] = off[key];
        if (off.afterMinutes !== undefined) {
          const after = Number(off.afterMinutes);
          if (!(Number.isInteger(after) && after >= 15 && after <= 1440)) return res.status(400).json({ success: false, error: 'Choose a time between 15 minutes and 24 hours.' });
          $set['alarms.routerOff.afterMinutes'] = after;
        }
      }
      if (Array.isArray(req.body.alarms.phones)) {
        const phones = [...new Set(req.body.alarms.phones.map((p: any) => String(p).replace(/[^\d+]/g, '')).filter(Boolean))] as string[];
        if (phones.length > 10 || phones.some((p) => !/^\+?\d{10,15}$/.test(p))) {
          return res.status(400).json({ success: false, error: 'Enter up to 10 mobile numbers, each with at least 10 digits.' });
        }
        $set['alarms.phones'] = phones;
      }
    }
    if (req.body?.gstin !== undefined) {
      const gstin = String(req.body.gstin || '').trim().toUpperCase();
      if (gstin && !GSTIN.test(gstin)) return res.status(400).json({ success: false, error: 'This is not a correct GST number. It has 15 letters and digits.' });
      $set.gstin = gstin;
    }
    if (req.body?.billing) {
      const b = req.body.billing;
      for (const key of ['sendInvoices', 'autoBill', 'remindUnpaid', 'payLinks']) if (typeof b[key] === 'boolean') $set[`billing.${key}`] = b[key];
      if (['none', 'included', 'extra'].includes(b.gstMode)) $set['billing.gstMode'] = b.gstMode;
      if (b.gstRate !== undefined) {
        if (!(Number(b.gstRate) >= 0 && Number(b.gstRate) <= 40)) return res.status(400).json({ success: false, error: 'GST must be between 0 and 40 percent.' });
        $set['billing.gstRate'] = Number(b.gstRate);
      }
      if (b.billDaysBefore !== undefined) {
        if (!(Number.isInteger(Number(b.billDaysBefore)) && Number(b.billDaysBefore) >= 1 && Number(b.billDaysBefore) <= 20)) return res.status(400).json({ success: false, error: 'Bills can be made 1 to 20 days before the plan ends.' });
        $set['billing.billDaysBefore'] = Number(b.billDaysBefore);
      }
      if (b.note !== undefined) $set['billing.note'] = String(b.note).trim().slice(0, 300);
    }
    if (req.body?.reminderDays !== undefined) {
      const days = Number(req.body.reminderDays);
      if (!(Number.isInteger(days) && days >= 1 && days <= 10)) return res.status(400).json({ success: false, error: 'Reminders can start 1 to 10 days before the plan ends.' });
      $set['planReminders.daysBefore'] = days;
    }
    if (['off', 'ask', 'pay'].includes(req.body?.planChange)) $set['planChange.mode'] = req.body.planChange;
    if (typeof req.body?.photoToClose === 'boolean') $set['technicianRules.photoToClose'] = req.body.photoToClose;
    if (typeof req.body?.dailySummary === 'boolean') $set['dailySummary.enabled'] = req.body.dailySummary;
    if (typeof req.body?.planReminders === 'boolean') $set['planReminders.enabled'] = req.body.planReminders;
    if (!Object.keys($set).length) return res.status(400).json({ success: false, error: 'Nothing to save.' });
    await Tenant.updateOne({ _id: req.tenantId }, { $set });
    forgetOpticalLevels(req.tenantId);
    await recordAuditLog({
      tenantId: req.tenantId,
      actorId: req.user!.id,
      actorEmail: req.user!.email,
      actorRole: req.user!.role,
      action: 'OPERATOR_SETTINGS_CHANGED',
      targetResource: 'Tenant',
      targetId: String(req.tenantId),
      targetIdentifier: 'Settings',
      afterState: $set,
      correlationId: (req as any).correlationId || `settings_${Date.now()}`,
    });
    return res.json({ success: true });
  } catch (error: any) {
    return res.status(500).json({ success: false, error: error.message });
  }
});

operatorRouter.get('/network-alarms', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const alarms = await NetworkAlarm.find({ tenantId: req.tenantId }).sort({ status: -1, startedAt: -1 }).limit(100).lean();
    return res.json({ success: true, alarms, open: alarms.filter((a) => a.status === 'open').length });
  } catch (error: any) {
    return res.status(500).json({ success: false, error: error.message });
  }
});

operatorRouter.post('/network-alarms/test', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const sent = await NetworkAlarms.sendTest(String(req.tenantId));
    const failed = sent.filter((s) => s.error);
    if (failed.length) return res.status(502).json({ success: false, error: failed.map((s) => `${s.phone}: ${s.error}`).join(' ') });
    return res.json({ success: true, message: `Test message sent to ${sent.map((s) => s.phone).join(', ')}.` });
  } catch (error: any) {
    return res.status(400).json({ success: false, error: error.message });
  }
});

operatorRouter.post('/network-alarms/:id/seen', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const alarm = await NetworkAlarm.findOneAndUpdate(
      { _id: req.params.id, tenantId: req.tenantId },
      { $set: { seenAt: new Date(), seenBy: req.user!.email } },
      { new: true }
    );
    if (!alarm) return res.status(404).json({ success: false, error: 'Alarm not found' });
    return res.json({ success: true, alarm });
  } catch (error: any) {
    return res.status(400).json({ success: false, error: error.message });
  }
});

operatorRouter.post('/approvals/:id/decide', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { decision, notes } = req.body;
    const request = await ApprovalPolicyService.decideRequest({
      tenantId: req.tenantId!,
      requestId: req.params.id,
      decision,
      approver: {
        userId: req.user!.id,
        fullName: req.user!.email,
        email: req.user!.email,
        role: req.user!.role,
      },
      decisionNotes: notes,
      run: (request) => repeatRequest(req, res, request),
    });
    if (request.executionError) {
      return res.status(409).json({ success: false, request, error: `Approved, but it could not be done: ${request.executionError}` });
    }
    return res.json({ success: true, request });
  } catch (error: any) {
    console.error('Decide error in operatorRoutes:', error);
    return res.status(400).json({ success: false, error: error.message });
  }
});

/**
 * Part 1.2: Optical Analytics & Anomaly Trajectory
 */
operatorRouter.get('/optical/analytics', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const tenantId = new Types.ObjectId(req.tenantId);
    const devices = await Device.find({ tenantId }).select('serialNumber currentRxPowerDbm rxPowerHistory opticalStatus');
    return res.json({ success: true, devices });
  } catch (error: any) {
    return res.status(500).json({ success: false, error: error.message });
  }
});

/**
 * Part 1.2: Automation Rules Engine
 */
operatorRouter.get('/automation-rules', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const tenantId = new Types.ObjectId(req.tenantId);
    const [rules, logs] = await Promise.all([
      AutomationRule.find({ tenantId }).sort({ createdAt: -1 }),
      AutomationLog.find({ tenantId }).sort({ timestamp: -1 }).limit(20),
    ]);
    return res.json({ success: true, rules, logs });
  } catch (error: any) {
    return res.status(500).json({ success: false, error: error.message });
  }
});

operatorRouter.post('/automation-rules', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const tenantId = new Types.ObjectId(req.tenantId);
    const { values, error } = cleanRule(req.body);
    if (error) return res.status(400).json({ success: false, error });
    const rule = await AutomationRule.create({ ...values, tenantId, isActive: true, startedAt: new Date() });
    return res.status(201).json({ success: true, rule });
  } catch (error: any) {
    return res.status(400).json({ success: false, error: error.message });
  }
});

operatorRouter.put('/automation-rules/:id', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { values, error } = cleanRule(req.body);
    if (error) return res.status(400).json({ success: false, error });
    const rule = await AutomationRule.findOneAndUpdate({ _id: req.params.id, tenantId: new Types.ObjectId(req.tenantId) }, { $set: values }, { new: true });
    if (!rule) return res.status(404).json({ success: false, error: 'Rule not found' });
    return res.json({ success: true, rule });
  } catch (error: any) {
    return res.status(500).json({ success: false, error: error.message });
  }
});

operatorRouter.delete('/automation-rules/:id', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const rule = await AutomationRule.findOneAndDelete({ _id: req.params.id, tenantId: new Types.ObjectId(req.tenantId) });
    if (!rule) return res.status(404).json({ success: false, error: 'Rule not found' });
    return res.json({ success: true });
  } catch (error: any) {
    return res.status(500).json({ success: false, error: error.message });
  }
});

operatorRouter.patch('/automation-rules/:id/toggle', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const rule = await AutomationRule.findOne({ _id: req.params.id, tenantId: new Types.ObjectId(req.tenantId) });
    if (!rule) return res.status(404).json({ success: false, error: 'Rule not found' });
    // A rule made before rules really ran counts as off until someone starts it
    const running = rule.isActive && Boolean(rule.startedAt);
    rule.isActive = !running;
    rule.startedAt = running ? undefined : new Date();
    rule.lastCheckedAt = undefined;
    await rule.save();
    return res.json({ success: true, rule });
  } catch (error: any) {
    return res.status(500).json({ success: false, error: error.message });
  }
});

/**
 * Part 1.2: Hardware Asset Inventory Management
 */
operatorRouter.get('/inventory', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const tenantId = new Types.ObjectId(req.tenantId);
    const { status, type } = req.query;
    const query: any = { tenantId };
    if (status && status !== 'all') query.status = status;
    if (type && type !== 'all') query.itemType = type;

    const items = await InventoryItem.find(query).sort({ createdAt: -1 });
    return res.json({ success: true, items });
  } catch (error: any) {
    return res.status(500).json({ success: false, error: error.message });
  }
});

operatorRouter.post('/inventory', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const tenantId = new Types.ObjectId(req.tenantId);
    const assetTag = await nextNumber(tenantId, 'AST', (value) => InventoryItem.exists({ tenantId, assetTag: value }));
    const item = await InventoryItem.create({ assetTag, ...req.body, tenantId });
    return res.status(201).json({ success: true, item });
  } catch (error: any) {
    return res.status(400).json({ success: false, error: error.message });
  }
});

/**
 * Part 1.2: Multi-Channel Messaging Broadcast
 */
operatorRouter.post('/messaging/send', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { recipient, channel, templateCode, variables } = req.body;
    const log = await MessagingService.dispatchNotification({
      tenantId: req.tenantId!,
      recipient,
      channel: channel || 'WHATSAPP',
      templateCode: templateCode || 'OUTAGE_NOTIFICATION',
      variables: variables || {},
    });
    if (log.status === 'failed') return res.status(502).json({ success: false, log, error: log.errorMessage });
    return res.json({ success: true, log });
  } catch (error: any) {
    return res.status(400).json({ success: false, error: error.message });
  }
});

/**
 * Part 1.4: Bulk Data Migration & Reconciliation
 */
operatorRouter.post('/migration/import', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { records } = req.body;
    if (!Array.isArray(records) || records.length === 0) {
      return res.status(400).json({ success: false, error: 'Records array is required' });
    }

    const result = await DataMigrationService.importSubscribers({
      tenantId: req.tenantId!,
      actorId: req.user!.id,
      actorEmail: req.user!.email,
      actorRole: req.user!.role,
      records,
    });

    return res.json({ success: true, result });
  } catch (error: any) {
    return res.status(500).json({ success: false, error: error.message });
  }
});

operatorRouter.get('/migration/reconcile', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const report = await DataMigrationService.generateReconciliationReport(req.tenantId!);
    return res.json({ success: true, report });
  } catch (error: any) {
    return res.status(500).json({ success: false, error: error.message });
  }
});

/**
 * Part 1.4: Virtual CPE Certification Lab
 */
operatorRouter.post('/device-lab/simulate-inform', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { manufacturer, modelName, serialNumber, rxPowerDbm } = req.body;
    if (!serialNumber) return res.status(400).json({ success: false, error: 'serialNumber is required' });

    const result = DeviceLabService.simulateCpeInform({
      manufacturer,
      modelName,
      serialNumber,
      rxPowerDbm,
    });

    return res.json({ success: true, result });
  } catch (error: any) {
    return res.status(500).json({ success: false, error: error.message });
  }
});

operatorRouter.post('/device-lab/certify', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { manufacturer = 'Huawei' } = req.body;
    const cert = DeviceLabService.vendorProfile(manufacturer);
    return res.json({ success: true, certification: cert });
  } catch (error: any) {
    return res.status(500).json({ success: false, error: error.message });
  }
});

/**
 * Part 1.4: Operational Incident Runbooks
 */
operatorRouter.get('/runbooks', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const runbooks = RunbookService.getRunbooks();
    return res.json({ success: true, runbooks });
  } catch (error: any) {
    return res.status(500).json({ success: false, error: error.message });
  }
});

operatorRouter.get('/runbooks/:id', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const runbook = RunbookService.getRunbookById(req.params.id);
    if (!runbook) return res.status(404).json({ success: false, error: 'Runbook not found' });
    return res.json({ success: true, runbook });
  } catch (error: any) {
    return res.status(500).json({ success: false, error: error.message });
  }
});

/**
 * Part 1.6: Three-Way Data Reconciliation Audit
 */
operatorRouter.get('/reconciliation/audit', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const report = await ReconciliationEngineService.runFullAudit(req.tenantId!);
    return res.json({ success: true, report });
  } catch (error: any) {
    return res.status(500).json({ success: false, error: error.message });
  }
});

/**
 * Network Health Scoring
 */
operatorRouter.get('/devices/:id/health-score', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const score = await NetworkHealthService.calculateDeviceHealth(req.tenantId!, req.params.id);
    return res.json({ success: true, score });
  } catch (error: any) {
    return res.status(500).json({ success: false, error: error.message });
  }
});

/**
 * Part 2.4: Optical Link Budget & Attenuation Breakdown
 */
operatorRouter.get('/fiber/budget/customer/:id', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const budget = await OpticalBudgetService.calculateCustomerOpticalBudget(req.tenantId!, req.params.id);
    return res.json({ success: true, budget });
  } catch (error: any) {
    return res.status(500).json({ success: false, error: error.message });
  }
});

/**
 * Part 2.4: OTDR Break Distance Projection & GPS Pinning
 */
operatorRouter.post('/fiber/otdr/localize', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { startNodeId, endNodeId, customerId, measuredDistanceMeters } = req.body || {};
    const projection = await OtdrLocalizationService.localizeFiberBreak({ tenantId: req.tenantId!, startNodeId, endNodeId, customerId, measuredDistanceMeters });
    return res.json({ success: true, projection });
  } catch (error: any) {
    return res.status(400).json({ success: false, error: error.message });
  }
});

/**
 * Part 2.4: Topology Validation & Data Quality Score
 */
operatorRouter.get('/fiber/validation/quality-score', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const report = await TopologyValidationService.evaluateTopologyQuality(req.tenantId!);
    return res.json({ success: true, report });
  } catch (error: any) {
    return res.status(500).json({ success: false, error: error.message });
  }
});

/**
 * Part 2.5: AI Evidence-Driven Troubleshooting & Diagnostics
 */
operatorRouter.post('/ai/troubleshoot/customer/:id', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { complaint } = req.body;
    const diagnosis = await AiTroubleshootingService.troubleshootCustomer(
      req.tenantId!,
      req.params.id,
      complaint || 'Slow Internet connection'
    );
    return res.json({ success: true, diagnosis });
  } catch (error: any) {
    return res.status(500).json({ success: false, error: error.message });
  }
});

/**
 * Part 2.5: AI Gateway Cost & Token Usage Metrics
 */
operatorRouter.get('/ai/metrics/cost-usage', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const metrics = AiTroubleshootingService.getCostUsageMetrics();
    return res.json({ success: true, metrics });
  } catch (error: any) {
    return res.status(500).json({ success: false, error: error.message });
  }
});

/**
 * Part 3.2: Unified Operations Command Center KPIs
 */
operatorRouter.get('/operations-center/kpis', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const kpis = await OperationsCenterService.getOperationsKpis(req.tenantId!);
    return res.json({ success: true, kpis });
  } catch (error: any) {
    return res.status(500).json({ success: false, error: error.message });
  }
});

/**
 * Part 3.3: Deterministic Billing & Invoices
 */
operatorRouter.post('/billing/invoices/generate', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { customerId, discountAmount, taxRatePercent, description, amount } = req.body;
    if (!customerId || !Types.ObjectId.isValid(String(customerId))) {
      return res.status(400).json({ success: false, error: 'customerId is required' });
    }
    const invoice = await BillingEngineService.generateInvoice({ tenantId: req.tenantId!, customerId: String(customerId), discountAmount, taxRatePercent, description, amount });
    const saved = await InvoiceService.find(req.tenantId, invoice.invoiceId);
    const sent = await InvoiceService.sendIfWanted(saved);
    const sendProblem = sent ? undefined : (await Invoice.findById(saved._id).select('sendProblem').lean())?.sendProblem;
    return res.json({ success: true, invoice, sent, sendProblem });
  } catch (error: any) {
    return res.status(error.statusCode || 500).json({ success: false, error: error.message });
  }
});

operatorRouter.get('/billing/invoices', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const tenantId = new Types.ObjectId(req.tenantId);
    const page = Math.max(1, Number(req.query.page) || 1);
    const limit = 50;
    const query: Record<string, any> = { tenantId };
    const status = String(req.query.status || '');
    if (status === 'unpaid') query.status = { $in: ['ISSUED', 'PENDING'] };
    else if (status === 'overdue') Object.assign(query, { status: { $in: ['ISSUED', 'PENDING'] }, dueDate: { $lt: new Date() } });
    else if (status === 'paid') query.status = 'PAID';
    else if (status === 'cancelled') query.status = { $in: ['CANCELLED', 'VOID'] };
    else if (status === 'notsent') Object.assign(query, { sendProblem: { $exists: true, $nin: [null, ''] } });
    const search = String(req.query.search || '').trim();
    if (search) {
      const text = new RegExp(escapeRegex(search), 'i');
      const customers = await Customer.find({ tenantId, $or: [{ fullName: text }, { phone: text }, { accountNumber: text }] }).select('_id').limit(500).lean();
      query.$or = [{ invoiceNumber: text }, { customerId: { $in: customers.map((c) => c._id) } }];
    }
    const [invoices, total, sums] = await Promise.all([
      Invoice.find(query).sort({ issuedAt: -1 }).skip((page - 1) * limit).limit(limit).populate('customerId', 'fullName phone accountNumber').lean(),
      Invoice.countDocuments(query),
      Invoice.aggregate([
        { $match: { tenantId, status: { $in: ['ISSUED', 'PENDING'] } } },
        { $group: { _id: null, count: { $sum: 1 }, amount: { $sum: '$totalPayable' }, overdue: { $sum: { $cond: [{ $lt: ['$dueDate', new Date()] }, '$totalPayable', 0] } } } },
      ]),
    ]);
    return res.json({ success: true, invoices, total, page, pages: Math.max(1, Math.ceil(total / limit)), unpaid: sums[0] || { count: 0, amount: 0, overdue: 0 } });
  } catch (error: any) {
    return res.status(500).json({ success: false, error: error.message });
  }
});

operatorRouter.post('/billing/invoices/:id/send', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const invoice = await InvoiceService.find(req.tenantId, req.params.id);
    if (!invoice._id) return res.status(409).json({ success: false, error: 'This is an old receipt. Open it and send it yourself.' });
    const sent = await InvoiceService.send(invoice);
    if (!sent.success) return res.status(502).json({ success: false, error: sent.error || 'WhatsApp did not send the invoice.' });
    return res.json({ success: true, message: `${invoice.invoiceNumber} was sent on WhatsApp.` });
  } catch (error: any) {
    return res.status(error.statusCode || 500).json({ success: false, error: error.message });
  }
});

operatorRouter.post('/billing/invoices/:id/cancel', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const reason = String(req.body?.reason || '').trim();
    if (!reason) return res.status(400).json({ success: false, error: 'Write why the invoice is cancelled.' });
    const invoice = await InvoiceService.cancel(req.tenantId, req.params.id, reason);
    await recordAuditLog({
      tenantId: req.tenantId, actorId: req.user!.id, actorEmail: req.user!.email, actorRole: req.user!.role,
      action: 'INVOICE_CANCELLED', targetResource: 'Invoice', targetId: String(invoice._id), targetIdentifier: `${invoice.invoiceNumber}: ${reason}`,
      correlationId: `inv_cancel_${invoice._id}`,
    });
    return res.json({ success: true, message: `${invoice.invoiceNumber} is cancelled.` });
  } catch (error: any) {
    return res.status(error.statusCode || 500).json({ success: false, error: error.message });
  }
});

operatorRouter.post('/billing/invoices/:id/pay', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { paymentMethod, transactionReference, amountPaid } = req.body;
    const invoice = await BillingEngineService.settleInvoicePayment({
      tenantId: req.tenantId!,
      invoiceId: req.params.id,
      paymentMethod,
      transactionReference: transactionReference || undefined,
      amountPaid,
      actor: { id: req.user!.id, email: req.user!.email, role: req.user!.role },
    });

    return res.json({ success: true, invoice });
  } catch (error: any) {
    return res.status(error.statusCode || 500).json({ success: false, error: error.message });
  }
});

operatorRouter.get('/billing/invoices/customer/:id', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const invoices = await BillingEngineService.getCustomerInvoices(req.tenantId!, req.params.id);
    return res.json({ success: true, invoices });
  } catch (error: any) {
    return res.status(500).json({ success: false, error: error.message });
  }
});

operatorRouter.get('/billing/invoices/:id/download', async (req: AuthenticatedRequest, res: Response) => {
  try {
    return await sendInvoiceFile(res, await InvoiceService.find(req.tenantId, req.params.id), req.query.format);
  } catch (error: any) {
    return res.status(error.statusCode || 500).json({ success: false, error: error.statusCode ? error.message : 'The invoice could not be opened.' });
  }
});

/** A link the operator can copy and give to a customer. */
operatorRouter.post('/billing/customers/:id/pay-link', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const [tenant, customer] = await Promise.all([Tenant.findById(req.tenantId).lean(), Customer.findOne({ _id: req.params.id, tenantId: req.tenantId }).select('_id').lean()]);
    if (!tenant || !customer) return res.status(404).json({ success: false, error: 'Customer not found' });
    const url = await InvoiceService.payUrl(tenant, customer._id);
    if (!url) return res.status(409).json({ success: false, error: 'Payment links need a UPI ID or Razorpay in Payment settings, and the web address of this server (APP_URL).' });
    return res.json({ success: true, url });
  } catch (error: any) {
    return res.status(500).json({ success: false, error: error.message });
  }
});

/**
 * Part 3.4: Field Operations & Work Orders
 */
operatorRouter.post('/work-orders', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { customerId, jobType, priority, requiredSkills, materialsReserved } = req.body;
    if (!customerId) {
      return res.status(400).json({ success: false, error: 'customerId is required' });
    }

    const workOrder = await WorkOrderService.createWorkOrder({
      tenantId: req.tenantId!,
      customerId,
      jobType,
      priority,
      requiredSkills,
      materialsReserved,
    });

    return res.json({ success: true, workOrder });
  } catch (error: any) {
    return res.status(500).json({ success: false, error: error.message });
  }
});

operatorRouter.patch('/work-orders/:id/transition', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { newStatus, assignedTechnicianId } = req.body;
    const workOrder = await WorkOrderService.transitionStatus({
      tenantId: req.tenantId!,
      workOrderId: req.params.id,
      newStatus,
      assignedTechnicianId,
    });

    return res.json({ success: true, workOrder });
  } catch (error: any) {
    return res.status(500).json({ success: false, error: error.message });
  }
});

operatorRouter.post('/work-orders/:id/submit-evidence', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { measuredRxPowerDbm, photoUrls, customerSignOff, materialsConsumed } = req.body;
    const workOrder = await WorkOrderService.submitEvidenceAndVerify({
      tenantId: req.tenantId!,
      workOrderId: req.params.id,
      measuredRxPowerDbm,
      photoUrls,
      customerSignOff,
      materialsConsumed,
    });

    return res.json({ success: true, workOrder });
  } catch (error: any) {
    return res.status(400).json({ success: false, error: error.message });
  }
});

/**
 * Part 3.5: Operator WhatsApp Web Link & QR Authentication (Tenant-Scoped Session)
 */
operatorRouter.get('/settings/whatsapp/status', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const whatsapp = await WhatsAppService.getTenantSessionConfig(req.tenantId!);
    return res.json({ success: true, whatsapp });
  } catch (error: any) {
    return res.status(500).json({ success: false, error: error.message });
  }
});

operatorRouter.post('/settings/whatsapp/generate-qr', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const qrResult = await WhatsAppService.generateTenantQrCode(req.tenantId!);
    return res.json(qrResult);
  } catch (error: any) {
    return res.status(500).json({ success: false, error: error.message });
  }
});

operatorRouter.post('/settings/whatsapp/pairing-code', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { phone } = req.body;
    if (!phone) return res.status(400).json({ success: false, error: 'Phone number is required' });
    const result = await WhatsAppService.requestTenantPairingCode(req.tenantId!, phone);
    return res.json(result);
  } catch (error: any) {
    return res.status(500).json({ success: false, error: error.message });
  }
});

operatorRouter.post('/settings/whatsapp/disconnect', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const session = await WhatsAppService.disconnectTenantSession(req.tenantId!);
    return res.json({
      success: true,
      message: 'WhatsApp session disconnected.',
      whatsapp: session,
    });
  } catch (error: any) {
    return res.status(500).json({ success: false, error: error.message });
  }
});

/**
 * =========================================================================
 * 15. ENTERPRISE PAYMENT GATEWAYS (Plugin-based: Razorpay, Cashfree, PhonePe, Paytm, Stripe)
 * =========================================================================
 */
operatorRouter.get('/payments/gateways', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const gateways = await PaymentGatewayService.getTenantGateways(req.tenantId!);
    return res.json({ success: true, gateways });
  } catch (error: any) {
    return res.status(500).json({ success: false, error: error.message });
  }
});

operatorRouter.get('/payments/upi', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const tenant = await Tenant.findById(req.tenantId).select('upiId').lean();
    return res.json({ success: true, upiId: tenant?.upiId || '' });
  } catch (error: any) {
    return res.status(500).json({ success: false, error: error.message });
  }
});

operatorRouter.put('/payments/gateways/upi', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const upiId = String(req.body?.upiId || '').trim();
    if (upiId && !/^[a-zA-Z0-9._-]{2,256}@[a-zA-Z][a-zA-Z0-9]{1,63}$/.test(upiId)) {
      return res.status(400).json({ success: false, error: 'Enter a valid UPI ID, for example yourisp@okhdfcbank.' });
    }
    const before = await Tenant.findById(req.tenantId).select('upiId').lean();
    await Tenant.updateOne({ _id: req.tenantId }, upiId ? { $set: { upiId } } : { $unset: { upiId: 1 } });
    await recordAuditLog({
      tenantId: req.tenantId,
      actorId: req.user!.id,
      actorEmail: req.user!.email,
      actorRole: req.user!.role,
      action: 'UPI_ID_UPDATED',
      targetResource: 'Tenant',
      targetId: String(req.tenantId),
      beforeState: { upiId: before?.upiId },
      afterState: { upiId },
      correlationId: req.correlationId || `upi_${Date.now()}`,
    });
    return res.json({ success: true, upiId });
  } catch (error: any) {
    return res.status(500).json({ success: false, error: error.message });
  }
});

operatorRouter.put('/payments/gateways', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { gateway, displayName, isEnabled, isTestMode, credentials, webhookSecret } = req.body;
    if (!gateway || !credentials) {
      return res.status(400).json({ success: false, error: 'Gateway and credentials are required' });
    }

    const config = await PaymentGatewayService.saveGatewayConfig({
      tenantId: req.tenantId!,
      gateway,
      displayName,
      isEnabled: Boolean(isEnabled),
      isTestMode: Boolean(isTestMode),
      credentials,
      webhookSecret,
      actor: { id: req.user!.id, email: req.user!.email, role: req.user!.role },
    });

    return res.json({
      success: true,
      message: `Gateway ${gateway} credentials encrypted and saved successfully.`,
      gateway: {
        _id: config._id,
        gateway: config.gateway,
        displayName: config.displayName,
        isEnabled: config.isEnabled,
        isTestMode: config.isTestMode,
        publicMetadata: config.publicMetadata,
        webhookEndpointUrl: config.webhookEndpointUrl,
      },
    });
  } catch (error: any) {
    return res.status(500).json({ success: false, error: error.message });
  }
});

/**
 * =========================================================================
 * 16. PAYMENT RECONCILIATION & SETTLEMENT ENGINE
 * =========================================================================
 */
operatorRouter.get('/payments/transactions', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const result = await ReconciliationService.getTransactions({
      tenantId: req.tenantId!,
      status: req.query.status as string,
      gateway: req.query.gateway as string,
      settlementStatus: req.query.settlementStatus as string,
      search: req.query.search as string,
      startDate: req.query.startDate as string,
      endDate: req.query.endDate as string,
      page: req.query.page ? Number(req.query.page) : 1,
      limit: req.query.limit ? Number(req.query.limit) : 20,
    });

    return res.json({ success: true, ...result });
  } catch (error: any) {
    return res.status(500).json({ success: false, error: error.message });
  }
});

operatorRouter.get('/payments/reconciliation/daily', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const summary = await ReconciliationService.getDailyCollectionsSummary(
      req.tenantId!,
      req.query.date as string
    );
    return res.json({ success: true, summary });
  } catch (error: any) {
    return res.status(500).json({ success: false, error: error.message });
  }
});

operatorRouter.post('/payments/transactions/:id/sync', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const txn = await ReconciliationService.syncTransactionStatus(
      req.tenantId!,
      req.params.id,
      { id: req.user!.id, email: req.user!.email, role: req.user!.role },
      typeof req.body?.received === 'boolean'
        ? { received: req.body.received, reference: req.body.reference }
        : undefined
    );
    return res.json({ success: true, transaction: txn, message: `Payment status: ${txn.status}` });
  } catch (error: any) {
    return res.status(400).json({ success: false, error: error.message });
  }
});

operatorRouter.get('/payments/reports/branch-revenue', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const report = await ReconciliationService.getBranchRevenueReport(req.tenantId!);
    return res.json({ success: true, report });
  } catch (error: any) {
    return res.status(500).json({ success: false, error: error.message });
  }
});

/**
 * =========================================================================
 * 17. NETWORK INVENTORY & SPARE STOCK WAREHOUSE
 * =========================================================================
 */
operatorRouter.get('/inventory/warehouse', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const result = await WarehouseInventoryService.getStockItems({
      tenantId: req.tenantId!,
      category: req.query.category as string,
      status: req.query.status as string,
      brand: req.query.brand as string,
      search: req.query.search as string,
      page: req.query.page ? Number(req.query.page) : 1,
      limit: req.query.limit ? Number(req.query.limit) : 20,
    });
    return res.json({ success: true, ...result });
  } catch (error: any) {
    return res.status(500).json({ success: false, error: error.message });
  }
});

operatorRouter.post('/inventory/warehouse/stock-in', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const items = await WarehouseInventoryService.stockIn({
      tenantId: req.tenantId!,
      ...req.body,
      actor: { id: req.user!.id, email: req.user!.email, role: req.user!.role },
    });
    return res.status(201).json({
      success: true,
      items,
      message: `Stock-in successful: ${items.length} items added to warehouse.`,
    });
  } catch (error: any) {
    return res.status(400).json({ success: false, error: error.message });
  }
});

operatorRouter.post('/inventory/warehouse/:id/stock-out', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const item = await WarehouseInventoryService.stockOut({
      tenantId: req.tenantId!,
      itemId: req.params.id,
      ...req.body,
      actor: { id: req.user!.id, email: req.user!.email, role: req.user!.role },
    });
    return res.json({
      success: true,
      item,
      message: `Stock-out successful: ${item.itemCode} assigned to ${req.body.targetIdentifier}.`,
    });
  } catch (error: any) {
    return res.status(400).json({ success: false, error: error.message });
  }
});

operatorRouter.get('/inventory/warehouse/low-stock-alerts', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const alerts = await WarehouseInventoryService.getLowStockAlerts(req.tenantId!);
    return res.json({ success: true, alerts });
  } catch (error: any) {
    return res.status(500).json({ success: false, error: error.message });
  }
});

operatorRouter.get('/inventory/warehouse/expiring-warranties', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const items = await WarehouseInventoryService.getExpiringWarrantyItems(
      req.tenantId!,
      req.query.days ? Number(req.query.days) : 60
    );
    return res.json({ success: true, items });
  } catch (error: any) {
    return res.status(500).json({ success: false, error: error.message });
  }
});

operatorRouter.get('/inventory/vendors', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const vendors = await Vendor.find({ tenantId: new Types.ObjectId(req.tenantId) }).sort({ name: 1 });
    return res.json({ success: true, vendors });
  } catch (error: any) {
    return res.status(500).json({ success: false, error: error.message });
  }
});

operatorRouter.post('/inventory/vendors', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const vendor = await Vendor.create({
      tenantId: new Types.ObjectId(req.tenantId),
      ...req.body,
    });
    return res.status(201).json({ success: true, vendor, message: 'Vendor added successfully.' });
  } catch (error: any) {
    return res.status(400).json({ success: false, error: error.message });
  }
});

/**
 * =========================================================================
 * 18. EXECUTIVE ANALYTICS & OPERATIONAL REPORTS
 * =========================================================================
 */
operatorRouter.get('/analytics/revenue', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const metrics = await AnalyticsReportService.getRevenueMetrics(req.tenantId!);
    return res.json({ success: true, metrics });
  } catch (error: any) {
    return res.status(500).json({ success: false, error: error.message });
  }
});

operatorRouter.get('/analytics/churn', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const metrics = await AnalyticsReportService.getChurnAnalysis(req.tenantId!);
    return res.json({ success: true, metrics });
  } catch (error: any) {
    return res.status(500).json({ success: false, error: error.message });
  }
});

operatorRouter.get('/analytics/area-complaints', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const heatmap = await AnalyticsReportService.getAreaWiseComplaints(req.tenantId!);
    return res.json({ success: true, heatmap });
  } catch (error: any) {
    return res.status(500).json({ success: false, error: error.message });
  }
});

operatorRouter.get('/analytics/technician-mttr', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const performance = await AnalyticsReportService.getTechnicianPerformance(req.tenantId!);
    return res.json({ success: true, performance });
  } catch (error: any) {
    return res.status(500).json({ success: false, error: error.message });
  }
});

// =========================================================================
// WHATSAPP CUSTOMER SELF-SERVICE BOT, LIVE CHAT & LEADS WORKSPACE
// =========================================================================

// Inbound WhatsApp message processor (Webhooks & simulator)
operatorRouter.post('/whatsapp/inbound', async (req: AuthenticatedRequest, res: Response) => {
  try {
    // Real messages arrive through the WhatsApp connection; this only lets the administrator try the bot
    if (req.user?.role !== 'operator_admin') {
      return res.status(403).json({ success: false, error: 'Only the administrator can test the bot' });
    }
    const { fromPhone, messageText, messageId, senderName } = req.body;
    if (!fromPhone || messageText === undefined) {
      return res.status(400).json({ success: false, error: 'fromPhone and messageText are required' });
    }

    const result = await WhatsAppBotService.handleInboundMessage({
      tenantId: req.tenantId!,
      fromPhone,
      messageText,
      messageId,
      senderName,
    });

    return res.json({ success: true, data: result });
  } catch (error: any) {
    return res.status(500).json({ success: false, error: error.message });
  }
});

// List all WhatsApp conversation threads for Operator Inbox
operatorRouter.get('/whatsapp/conversations', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const conversations = await WhatsAppBotService.getConversations(req.tenantId!);
    return res.json({ success: true, data: conversations });
  } catch (error: any) {
    return res.status(500).json({ success: false, error: error.message });
  }
});

// Get full chronological chat history for a specific phone number
operatorRouter.get('/whatsapp/conversations/:phone', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const history = await WhatsAppBotService.getChatHistory(req.tenantId!, req.params.phone);
    return res.json({ success: true, data: history });
  } catch (error: any) {
    return res.status(500).json({ success: false, error: error.message });
  }
});

// Operator manual reply to a WhatsApp conversation
operatorRouter.post('/whatsapp/conversations/:phone/reply', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { messageText } = req.body;
    if (!messageText) {
      return res.status(400).json({ success: false, error: 'messageText is required' });
    }

    const operator = {
      id: req.user?.id || 'operator_1',
      email: req.user?.email || 'operator@isp.com',
      name: req.user?.email?.split('@')[0] || 'Support Desk',
    };

    const result = await WhatsAppBotService.sendOperatorReply(
      req.tenantId!,
      req.params.phone,
      messageText,
      operator
    );

    return res.json({ success: true, data: result });
  } catch (error: any) {
    return res.status(500).json({ success: false, error: error.message });
  }
});

// Get all prospective leads captured from WhatsApp Bot
operatorRouter.get('/leads', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const leads = await WhatsAppBotService.getLeads(req.tenantId!, req.query.status as string);
    return res.json({ success: true, data: leads });
  } catch (error: any) {
    return res.status(500).json({ success: false, error: error.message });
  }
});

// Convert a WhatsApp prospective lead into an active Customer Account
operatorRouter.post('/leads/:id/convert', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { planName, planPrice } = req.body;
    if (!planName) {
      return res.status(400).json({ success: false, error: 'planName is required' });
    }
    const catalogPlan: any = await CustomerPlan.findOne({
      tenantId: req.tenantId,
      name: { $regex: new RegExp(`^${String(planName).trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'i') },
    }).lean();
    if (!catalogPlan && !(Number(planPrice) > 0)) {
      return res.status(400).json({ success: false, error: 'Choose one of your plans, or type its price' });
    }
    const full = await planProblem(req.tenantId!, 'customers');
    if (full) return res.status(409).json({ success: false, code: 'PLAN_LIMIT', error: full });

    const actor = {
      id: req.user?.id || 'operator_1',
      email: req.user?.email || 'operator@isp.com',
    };

    const newCustomer = await WhatsAppBotService.convertLeadToCustomer(
      req.tenantId!,
      req.params.id,
      {
        planName,
        planPrice: Number(catalogPlan?.price ?? planPrice),
        plan: catalogPlan,
        actor,
      }
    );

    return res.json({ success: true, data: newCustomer });
  } catch (error: any) {
    return res.status(500).json({ success: false, error: error.message });
  }
});

/**
 * TR-069 Tenant-Scoped Command/Task Queue & Faults List
 */
operatorRouter.get('/tr069/tasks', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const tenantId = new Types.ObjectId(req.tenantId);
    const { status, search, page = '1', limit = '50' } = req.query;
    const pageNum = Math.max(1, parseInt(String(page), 10) || 1);
    const limitNum = Math.min(100, Math.max(1, parseInt(String(limit), 10) || 50));

    const query: any = { tenantId };
    if (status === 'faults') {
      query.status = { $in: ['failed', 'rejected', 'verification_failed', 'timed_out'] };
    } else if (status === 'pending') {
      query.status = { $in: ['pending', 'created', 'authorized', 'queued', 'dispatching', 'sending', 'sent', 'acknowledged', 'verifying', 'applied_pending_verification', 'waiting_for_wan_slot'] };
    } else if (status && status !== 'all') {
      query.status = String(status);
    }

    if (search) {
      const rx = new RegExp(escapeRegex(String(search).trim()), 'i');
      query.$or = [{ action: rx }, { errorMessage: rx }, { cwmpRequestId: rx }];
    }

    const [tasks, total, pendingCount, faultCount] = await Promise.all([
      DeviceCommand.find(query)
        .sort({ createdAt: -1 })
        .skip((pageNum - 1) * limitNum)
        .limit(limitNum)
        .populate('deviceId', 'macAddress serialNumber modelName manufacturer status')
        .lean(),
      DeviceCommand.countDocuments(query),
      DeviceCommand.countDocuments({
        tenantId,
        status: { $in: ['pending', 'created', 'authorized', 'queued', 'dispatching', 'sending', 'sent', 'acknowledged', 'verifying', 'applied_pending_verification', 'waiting_for_wan_slot'] },
      }),
      DeviceCommand.countDocuments({
        tenantId,
        status: { $in: ['failed', 'rejected', 'verification_failed', 'timed_out'] },
      }),
    ]);

    return res.json({
      success: true,
      tasks,
      total,
      pendingCount,
      faultCount,
      page: pageNum,
      limit: limitNum,
    });
  } catch (error: any) {
    return res.status(500).json({ success: false, error: error.message });
  }
});

/**
 * TR-069 Tenant-Scoped CWMP Session & Inform History
 */
operatorRouter.get('/tr069/informs', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const tenantId = new Types.ObjectId(req.tenantId);
    const { rpcMethod, faultsOnly, search, limit = '60' } = req.query;
    const limitNum = Math.min(200, Math.max(1, parseInt(String(limit), 10) || 60));

    const query: any = { tenantId };
    if (rpcMethod && rpcMethod !== 'all') {
      query.rpcMethod = String(rpcMethod);
    }
    if (faultsOnly === 'true') {
      query.faultCode = { $exists: true, $ne: null };
    }
    if (search) {
      const rx = new RegExp(escapeRegex(String(search).trim()), 'i');
      query.$or = [{ serialNumber: rx }, { rpcMethod: rx }, { faultCode: rx }, { faultString: rx }];
    }

    const logs = await CwmpSessionLog.find(query)
      .select('-rawXml')
      .sort({ timestamp: -1 })
      .limit(limitNum)
      .lean();

    return res.json({ success: true, logs });
  } catch (error: any) {
    return res.status(500).json({ success: false, error: error.message });
  }
});

/**
 * OLT SNMP <-> TR-069 ACS Cross-Check Engine (HybridNet t69_xc pattern)
 * Matches GPON Serials / MACs across ACS Devices and OLT SNMP ONUs,
 * surfacing Matched, Sources Disagree (OLT Online vs ACS Offline), OLT-Only (Unmanaged), and ACS-Only (Unpolled).
 */
operatorRouter.get('/tr069/cross-check', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const tenantId = new Types.ObjectId(req.tenantId);
    const { source = 'all', search = '' } = req.query;

    await reconcileFleetLiveness(tenantId);

    const [devices, snmpTargets] = await Promise.all([
      Device.find({ tenantId })
        .select('_id serialNumber macAddress modelName manufacturer status offlineReason lastInform currentRxPowerDbm currentTxPowerDbm ipAddress pppoeUsername customerId')
        .populate('customerId', 'fullName accountNumber phone')
        .lean(),
      SnmpTarget.find({ tenantId, enabled: { $ne: false } })
        .select('name ipAddress vendor onus')
        .lean(),
    ]);

    const oltByKey = new Map<string, any>();
    const allOltOnus: any[] = [];
    for (const target of snmpTargets as any[]) {
      for (const onu of target.onus || []) {
        const entry = {
          oltId: String(target._id),
          oltName: target.name || target.ipAddress,
          oltIp: target.ipAddress,
          ponPort: onu.ponPort || '',
          onuIndex: onu.onuIndex || '',
          serialNumber: String(onu.serialNumber || '').trim(),
          macAddress: String(onu.macAddress || '').trim(),
          status: onu.status || 'offline',
          rxPowerDbm: onu.rxPowerDbm ?? null,
          txPowerDbm: onu.txPowerDbm ?? null,
          oltRxPowerDbm: onu.oltRxPowerDbm ?? null,
          distanceMeters: onu.distanceMeters ?? null,
        };
        allOltOnus.push(entry);
        if (entry.serialNumber) {
          for (const alias of CwmpXmlParser.getSerialNumberAliases(entry.serialNumber)) {
            oltByKey.set(alias.toUpperCase(), entry);
          }
          oltByKey.set(entry.serialNumber.toUpperCase(), entry);
        }
        if (entry.macAddress) {
          oltByKey.set(entry.macAddress.toLowerCase(), entry);
        }
      }
    }

    const matchedOltKeys = new Set<string>();
    const rows: any[] = [];

    for (const dev of devices as any[]) {
      const aliases = dev.serialNumber ? CwmpXmlParser.getSerialNumberAliases(dev.serialNumber) : [];
      let oltMatch: any = null;
      for (const a of aliases) {
        if (oltByKey.has(a.toUpperCase())) {
          oltMatch = oltByKey.get(a.toUpperCase());
          break;
        }
      }
      if (!oltMatch && dev.macAddress) {
        oltMatch = oltByKey.get(String(dev.macAddress).toLowerCase());
      }

      if (oltMatch) {
        matchedOltKeys.add(`${oltMatch.oltId}#${oltMatch.ponPort}#${oltMatch.onuIndex}`);
      }

      const acsOnline = dev.status === 'online';
      const oltOnline = oltMatch ? oltMatch.status === 'online' : false;
      const category = !oltMatch
        ? 'ACS_ONLY'
        : acsOnline === oltOnline
        ? 'MATCHED'
        : 'DISAGREE';

      const cust = dev.customerId as any;
      rows.push({
        id: String(dev._id),
        category,
        serialNumber: dev.serialNumber,
        macAddress: dev.macAddress || oltMatch?.macAddress || null,
        modelName: dev.modelName || null,
        customerName: cust?.fullName || null,
        customerId: cust?._id ? String(cust._id) : null,
        accountNumber: cust?.accountNumber || null,
        acsStatus: dev.status,
        offlineReason: dev.offlineReason || null,
        lastInform: dev.lastInform || null,
        acsRxPowerDbm: dev.currentRxPowerDbm ?? null,
        acsTxPowerDbm: dev.currentTxPowerDbm ?? null,
        oltName: oltMatch?.oltName || null,
        ponPort: oltMatch?.ponPort || null,
        onuIndex: oltMatch?.onuIndex || null,
        oltStatus: oltMatch?.status || null,
        oltRxPowerDbm: oltMatch?.rxPowerDbm ?? null,
        oltTxPowerDbm: oltMatch?.txPowerDbm ?? null,
        distanceMeters: oltMatch?.distanceMeters ?? null,
      });
    }

    for (const onu of allOltOnus) {
      const key = `${onu.oltId}#${onu.ponPort}#${onu.onuIndex}`;
      if (matchedOltKeys.has(key)) continue;
      rows.push({
        id: `olt_${key}`,
        category: 'OLT_ONLY',
        serialNumber: onu.serialNumber || `${onu.ponPort}:${onu.onuIndex}`,
        macAddress: onu.macAddress || null,
        modelName: null,
        customerName: null,
        customerId: null,
        accountNumber: null,
        acsStatus: 'unmanaged',
        offlineReason: 'NOT_IN_ACS',
        lastInform: null,
        acsRxPowerDbm: null,
        acsTxPowerDbm: null,
        oltName: onu.oltName,
        ponPort: onu.ponPort,
        onuIndex: onu.onuIndex,
        oltStatus: onu.status,
        oltRxPowerDbm: onu.rxPowerDbm,
        oltTxPowerDbm: onu.txPowerDbm,
        distanceMeters: onu.distanceMeters,
      });
    }

    const summary = {
      inAcs: devices.length,
      onOlt: allOltOnus.length,
      matched: rows.filter((r) => r.category === 'MATCHED').length,
      disagree: rows.filter((r) => r.category === 'DISAGREE').length,
      acsOnly: rows.filter((r) => r.category === 'ACS_ONLY').length,
      oltOnly: rows.filter((r) => r.category === 'OLT_ONLY').length,
    };

    let filtered = rows;
    const src = String(source).toLowerCase();
    if (src === 'matched') filtered = filtered.filter((r) => r.category === 'MATCHED');
    else if (src === 'disagree') filtered = filtered.filter((r) => r.category === 'DISAGREE');
    else if (src === 'acs_only' || src === 'unpolled') filtered = filtered.filter((r) => r.category === 'ACS_ONLY');
    else if (src === 'olt_only' || src === 'unmanaged') filtered = filtered.filter((r) => r.category === 'OLT_ONLY');

    const q = String(search || '').trim().toLowerCase();
    if (q) {
      filtered = filtered.filter((r) =>
        [r.serialNumber, r.macAddress, r.customerName, r.accountNumber, r.oltName, r.ponPort]
          .filter(Boolean)
          .some((v) => String(v).toLowerCase().includes(q))
      );
    }

    return res.json({ success: true, summary, rows: filtered });
  } catch (error: any) {
    return res.status(500).json({ success: false, error: error.message });
  }
});

/**
 * Subscriber Async Health Score (0-100) + Side-by-Side OLT vs TR-069 Optics + PON Neighbours
 */
operatorRouter.get('/customers/:id/health-check', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const tenantId = new Types.ObjectId(req.tenantId);
    await repairRouterLinks(tenantId);
    const customer = await Customer.findOne({ _id: req.params.id, tenantId }).populate('assignedDeviceId').lean();
    if (!customer) {
      return res.status(404).json({ success: false, error: 'Customer not found' });
    }

    const dev: any = (customer as any).assignedDeviceId || null;
    const snmpTargets = await SnmpTarget.find({ tenantId, enabled: { $ne: false } })
      .select('name ipAddress onus')
      .lean();

    let matchedOlt: any = null;
    let matchedOnu: any = null;
    const devAliases = dev?.serialNumber ? CwmpXmlParser.getSerialNumberAliases(dev.serialNumber).map((a: string) => a.toUpperCase()) : [];

    for (const target of snmpTargets as any[]) {
      for (const onu of target.onus || []) {
        const onuSn = String(onu.serialNumber || '').trim().toUpperCase();
        const onuMac = String(onu.macAddress || '').trim().toLowerCase();
        const isSnMatch = onuSn && devAliases.includes(onuSn);
        const isMacMatch = onuMac && dev?.macAddress && onuMac === String(dev.macAddress).toLowerCase();
        if (isSnMatch || isMacMatch) {
          matchedOlt = target;
          matchedOnu = onu;
          break;
        }
      }
      if (matchedOnu) break;
    }

    const ponNeighbours: any[] = [];
    if (matchedOlt && matchedOnu?.ponPort) {
      for (const onu of matchedOlt.onus || []) {
        if (String(onu.ponPort).toUpperCase() === String(matchedOnu.ponPort).toUpperCase()) {
          ponNeighbours.push({
            oltName: matchedOlt.name || matchedOlt.ipAddress,
            ponPort: onu.ponPort,
            onuIndex: onu.onuIndex,
            serialNumber: onu.serialNumber || `${onu.ponPort}:${onu.onuIndex}`,
            status: onu.status || 'offline',
            rxPowerDbm: onu.rxPowerDbm ?? null,
            txPowerDbm: onu.txPowerDbm ?? null,
            distanceMeters: onu.distanceMeters ?? null,
            isCurrent: String(onu.onuIndex) === String(matchedOnu.onuIndex),
          });
        }
      }
    }

    const checks: Array<{ label: string; ok: boolean; detail: string; weight: number }> = [];
    const acctActive = (customer as any).status === 'active';
    checks.push({
      label: 'Subscriber Account',
      ok: acctActive,
      detail: acctActive ? 'Active subscription' : `Account status: ${(customer as any).status}`,
      weight: 20,
    });

    const tr069Online = dev?.status === 'online';
    checks.push({
      label: 'TR-069 ACS Session',
      ok: tr069Online,
      detail: dev ? (tr069Online ? 'Online & reporting' : `Offline (${dev.offlineReason || 'MISSED_INFORM'})`) : 'No ONT bound',
      weight: 25,
    });

    const oltOnline = matchedOnu ? matchedOnu.status === 'online' : tr069Online;
    checks.push({
      label: 'OLT PON Link',
      ok: oltOnline,
      detail: matchedOnu ? `${matchedOlt.name} (${matchedOnu.ponPort}) • ${matchedOnu.status}` : 'Not matched to OLT SNMP',
      weight: 25,
    });

    const effectiveRx = matchedOnu?.rxPowerDbm ?? dev?.currentRxPowerDbm ?? null;
    const rxOk = effectiveRx !== null && effectiveRx >= -25.0 && effectiveRx <= -8.0;
    checks.push({
      label: 'Optical Signal (Rx)',
      ok: rxOk,
      detail: effectiveRx !== null ? `${effectiveRx} dBm` : 'No Rx telemetry yet',
      weight: 20,
    });

    const wifiConfigured = Boolean(dev?.wifi24?.ssid || dev?.wifi5g?.ssid);
    checks.push({
      label: 'CPE Wi-Fi / Config Sync',
      ok: wifiConfigured,
      detail: wifiConfigured ? `SSID: ${dev?.wifi24?.ssid || dev?.wifi5g?.ssid}` : 'Pending initial sync',
      weight: 10,
    });

    const healthScore = checks.reduce((sum, c) => sum + (c.ok ? c.weight : 0), 0);

    return res.json({
      success: true,
      healthScore,
      grade: healthScore >= 80 ? 'Healthy' : healthScore >= 50 ? 'Warning' : 'Critical',
      checks,
      tr069Optics: dev
        ? {
            serialNumber: dev.serialNumber,
            status: dev.status,
            rxPowerDbm: dev.currentRxPowerDbm ?? null,
            txPowerDbm: dev.currentTxPowerDbm ?? null,
            lastInform: dev.lastInform || null,
          }
        : null,
      oltOptics: matchedOnu
        ? {
            oltName: matchedOlt.name || matchedOlt.ipAddress,
            ponPort: matchedOnu.ponPort,
            onuIndex: matchedOnu.onuIndex,
            status: matchedOnu.status,
            rxPowerDbm: matchedOnu.rxPowerDbm ?? null,
            txPowerDbm: matchedOnu.txPowerDbm ?? null,
            distanceMeters: matchedOnu.distanceMeters ?? null,
          }
        : null,
      ponNeighbours,
    });
  } catch (error: any) {
    return res.status(500).json({ success: false, error: error.message });
  }
});



