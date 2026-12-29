import { issuesOf } from '../services/companyService.js';
import { Brand, BrandError } from '../services/brand.js';
import { OffsiteBackup, StorageError } from '../services/offsiteBackup.js';
import { TwoStep } from '../services/twoStep.js';
import { giveRouterToIsp } from '../services/routerIntake.js';
import { generateOtp, secretsMatch } from '../utils/authSecurity.js';
import crypto from 'crypto';
import { Router, Response } from 'express';
import { Types } from 'mongoose';
import bcrypt from 'bcryptjs';
import { Company } from '../models/Company.js';
import { CompanyError, CompanyService } from '../services/companyService.js';
import { TenantSetupError, createOperator } from '../services/tenantSetup.js';
import { Tenant } from '../models/Tenant.js';
import { User } from '../models/User.js';
import { Device } from '../models/Device.js';
import { Customer } from '../models/Customer.js';
import { Incident } from '../models/Incident.js';
import { AuditLog } from '../models/AuditLog.js';
import { TenantPlan } from '../models/TenantPlan.js';
import { SystemSetting } from '../models/SystemSetting.js';
import { PendingDeviceMapping } from '../models/PendingDeviceMapping.js';
import { AuthenticatedRequest } from '../middleware/tenantIsolation.js';
import { authenticateToken } from '../middleware/auth.js';
import { requireRole, STAFF_ROLES } from '../middleware/rbac.js';
import { recordAuditLog } from '../middleware/audit.js';
import { DeviceCommand } from '../models/DeviceCommand.js';
import { CwmpService } from '../services/cwmpService.js';
import mongoose from 'mongoose';
import { readSystemMetrics } from '../utils/systemMetrics.js';
import { EventBusService } from '../services/eventBusService.js';
import { EmailService } from '../services/emailService.js';
import { WhatsAppService, EvolutionApiClient } from '../services/whatsAppService.js';
import { buildPrimaryCwmpUrls, resolveTenantCwmpCredentials } from '../utils/cwmpCredentials.js';
import QRCode from 'qrcode';
import dns from 'dns';
import net from 'net';
import tls from 'tls';
import { escapeRegex } from '../utils/regex.js';
import { readBackupStatus } from '../services/backupStatus.js';
import {
  TENANT_STATUSES,
  changeAcsPassword,
  countUsage,
  deleteTenantData,
  newAcsPassword,
  planProblem,
  sendAcsPasswordToRouters,
  slugProblem,
} from '../services/tenantLifecycle.js';

export const superAdminRouter = Router();

function buildStaleReportingFilter(tenantId?: Types.ObjectId) {
  const fifteenMinsAgo = new Date(Date.now() - 15 * 60 * 1000);
  const threeHoursAgo = new Date(Date.now() - 3 * 60 * 60 * 1000);
  const baseFilter: any = {
    $or: [
      { status: { $ne: 'online' } },
      { lastInform: null },
      {
        lastInform: { $lt: fifteenMinsAgo },
        $or: [{ periodicInformInterval: { $lte: 600 } }, { periodicInformInterval: { $exists: false } }],
      },
      { lastInform: { $lt: threeHoursAgo }, periodicInformInterval: { $gt: 600 } },
    ],
  };
  if (tenantId) {
    baseFilter.tenantId = tenantId;
  }
  return baseFilter;
}

// Apply Super Admin security boundary
/** Health measured now, not assumed. */
const readPlatformHealth = async () => {
  const startedAt = Date.now();
  const dbOk = await mongoose.connection.db!.admin().ping().then(() => true, () => false);
  const queueDepth = await DeviceCommand.countDocuments({ status: { $in: ['pending', 'queued'] } });
  return {
    api: { status: 'healthy', uptimeSeconds: Math.round(process.uptime()) },
    database: { status: dbOk ? 'healthy' : 'down', latencyMs: Date.now() - startedAt },
    backup: await readBackupStatus(),
    acs: { status: 'healthy', activeSessions: CwmpService.getActiveSessionCount(), queueDepth },
  };
};

/** Only what routers really reported: a router that never sent a light reading is counted as neither good nor weak. */
const HAS_PPPOE = { 'wanProfiles.connectionType': 'PPPoE' };
const HAS_IPOE_ONLY = { 'wanProfiles.connectionType': { $in: ['IPoE_DHCP', 'IPoE', 'DHCP', 'Static'], $ne: 'PPPoE' } };
const GOOD_LIGHT = { currentRxPowerDbm: { $gte: -27 } };
const WEAK_LIGHT = { currentRxPowerDbm: { $lt: -27 } };
const LOW_LIGHT = { currentRxPowerDbm: { $lt: -24.5, $gte: -27 } };

superAdminRouter.use(authenticateToken);
superAdminRouter.use(requireRole(['super_admin']));

/**
 * 6.2 Executive Dashboard KPIs with Multi-Tenant Aggregation & Operator-Scoped Drilldown
 */
superAdminRouter.get('/dashboard', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { tenantId, slug } = req.query;
    let selectedTenant: any = null;

    if (tenantId && Types.ObjectId.isValid(String(tenantId))) {
      selectedTenant = await Tenant.findById(tenantId);
    } else if (slug) {
      selectedTenant = await Tenant.findOne({ slug: String(slug).toLowerCase() });
    }

    // 1. IF AN OPERATOR IS SELECTED BY SUPER ADMIN -> Scope 100% exclusively to that operator
    if (selectedTenant) {
      const staleReportingFilter = buildStaleReportingFilter(selectedTenant._id);
      const [
        totalCustomers,
        totalDevices,
        onlineDevices,
        pppoeDevices,
        ipoeDevices,
        goodOpticalPower,
        badOpticalPower,
        warningOpticalPower,
        criticalAlarms,
        activeIncidents,
        reportingDevices,
        failedDevices,
      ] = await Promise.all([
        Customer.countDocuments({ tenantId: selectedTenant._id }),
        Device.countDocuments({ tenantId: selectedTenant._id }),
        Device.countDocuments({ tenantId: selectedTenant._id, status: 'online' }),
        Device.countDocuments({ tenantId: selectedTenant._id, ...HAS_PPPOE }),
        Device.countDocuments({ tenantId: selectedTenant._id, ...HAS_IPOE_ONLY }),
        Device.countDocuments({ tenantId: selectedTenant._id, ...GOOD_LIGHT }),
        Device.countDocuments({ tenantId: selectedTenant._id, ...WEAK_LIGHT }),
        Device.countDocuments({ tenantId: selectedTenant._id, ...LOW_LIGHT }),
        Incident.countDocuments({ tenantId: selectedTenant._id, severity: 'critical', status: { $ne: 'resolved' } }),
        Incident.countDocuments({ tenantId: selectedTenant._id, status: { $ne: 'resolved' } }),
        Device.find({ tenantId: selectedTenant._id, status: 'online' }).sort({ lastInform: -1 }).limit(10),
        Device.find(staleReportingFilter).sort({ lastInform: -1 }).limit(10),
      ]);

      const offlineDevices = Math.max(0, totalDevices - onlineDevices);
      const onlineRatio = totalDevices > 0 ? (onlineDevices / totalDevices) * 100 : 0;

      const systemMetrics = await readSystemMetrics();

      const allTenantsList = await Tenant.find().sort({ createdAt: -1 });

      return res.json({
        success: true,
        scope: 'OPERATOR_SCOPED',
        selectedOperator: {
          id: selectedTenant._id.toString(),
          name: selectedTenant.name,
          displayName: selectedTenant.displayName,
          slug: selectedTenant.slug,
          status: selectedTenant.status,
        },
        allTenants: allTenantsList.map((t) => ({
          id: t._id.toString(),
          name: t.name,
          displayName: t.displayName || t.name,
          slug: t.slug, status: t.status,
        })),
        kpis: {
          totalTenants: 1,
          activeTenants: selectedTenant.status === 'active' ? 1 : 0,
          totalCustomers,
          totalDevices,
          onlineDevices,
          offlineDevices,
          goodOpticalPower,
          badOpticalPower,
          warningOpticalPower,
          pppoeDevices,
          ipoeDevices,
          onlineRatio: Number(onlineRatio.toFixed(1)),
          criticalAlarms,
          activeIncidents,
        },
        systemMetrics,
        reportingDevices,
        failedReportingDevices: failedDevices.map((d) => ({
          _id: d._id,
          tenantId: d.tenantId,
          serialNumber: d.serialNumber,
          modelName: d.modelName,
          manufacturer: d.manufacturer,
          status: d.status,
          opticalStatus: d.opticalStatus,
          lastInform: d.lastInform,
          reason: d.status === 'offline' ? 'OFFLINE_NO_HEARTBEAT' : d.lastInform ? 'STALE_TELEMETRY' : 'NEVER_REPORTED',
        })),
        platformHealth: await readPlatformHealth(),
      });
    }

    // 2. GLOBAL VIEW (SUPER ADMIN GLOBAL OVERVIEW WITH OPERATOR-WISE BREAKDOWN)
    const globalStaleFilter = buildStaleReportingFilter();
    const [
      totalTenants,
      activeTenants,
      totalCustomers,
      totalDevices,
      onlineDevices,
      pppoeDevices,
      ipoeDevices,
      goodOpticalPower,
      badOpticalPower,
      warningOpticalPower,
      criticalAlarms,
      activeIncidents,
      allTenants,
      globalOnlineList,
      globalOfflineList,
      pendingQuarantineCount,
    ] = await Promise.all([
      Tenant.countDocuments(),
      Tenant.countDocuments({ status: 'active' }),
      Customer.countDocuments(),
      Device.countDocuments(),
      Device.countDocuments({ status: 'online' }),
      Device.countDocuments({ ...HAS_PPPOE }),
      Device.countDocuments({ ...HAS_IPOE_ONLY }),
      Device.countDocuments({ ...GOOD_LIGHT }),
      Device.countDocuments({ ...WEAK_LIGHT }),
      Device.countDocuments({ ...LOW_LIGHT }),
      Incident.countDocuments({ severity: 'critical', status: { $ne: 'resolved' } }),
      Incident.countDocuments({ status: { $ne: 'resolved' } }),
      Tenant.find().sort({ createdAt: -1 }),
      Device.find({ status: 'online' }).sort({ lastInform: -1 }).limit(8).populate('tenantId', 'displayName slug'),
      Device.find(globalStaleFilter).sort({ lastInform: -1 }).limit(15).populate('tenantId', 'displayName slug'),
      PendingDeviceMapping.countDocuments({ status: 'PENDING' }),
    ]);

    const issues = await issuesOf(allTenants.map((t) => t._id));
    const totalIssues = allTenants.map((t) => issues(t._id)).reduce((sum, one) => ({
      complaints: sum.complaints + one.complaints, alarms: sum.alarms + one.alarms, weakSignal: sum.weakSignal + one.weakSignal, issues: sum.issues + one.issues,
    }), { complaints: 0, alarms: 0, weakSignal: 0, issues: 0 });
    const totalCompanies = await Company.countDocuments();

    // Compute operator-wise breakdown table
    const operatorBreakdown = await Promise.all(
      allTenants.map(async (t) => {
        const [subscribers, devices, onlineCount, lastInformDev, incidentCount] = await Promise.all([
          Customer.countDocuments({ tenantId: t._id }),
          Device.countDocuments({ tenantId: t._id }),
          Device.countDocuments({ tenantId: t._id, status: 'online' }),
          Device.findOne({ tenantId: t._id, lastInform: { $exists: true, $ne: null } }).sort({ lastInform: -1 }).select('lastInform'),
          Incident.countDocuments({ tenantId: t._id, status: { $ne: 'resolved' } }),
        ]);

        const offlineCount = Math.max(0, devices - onlineCount);
        return {
          tenantId: t._id.toString(),
          name: t.name,
          displayName: t.displayName || t.name,
          slug: t.slug,
          status: t.status,
          customerCount: subscribers,
          totalDevices: devices,
          onlineDevices: onlineCount,
          offlineDevices: offlineCount,
          reportingRatioPercent: devices > 0 ? Number(((onlineCount / devices) * 100).toFixed(1)) : 0,
          lastSuccessfulCommunication: lastInformDev?.lastInform || null,
          activeIncidents: incidentCount,
          ...issues(t._id),
        };
      })
    );

    const offlineDevices = Math.max(0, totalDevices - onlineDevices);
    const mrr = allTenants
      .filter((t: any) => t.status === 'active')
      .reduce((sum: number, t: any) => sum + Number(t.plan?.monthlyFee || 0), 0);
    const arr = mrr * 12;
    const onlineRatio = totalDevices > 0 ? (onlineDevices / totalDevices) * 100 : 0;

    const systemMetrics = await readSystemMetrics();

    return res.json({
      success: true,
      scope: 'GLOBAL',
      kpis: {
        totalTenants,
        activeTenants,
        totalCustomers,
        totalDevices,
        onlineDevices,
        offlineDevices,
        goodOpticalPower,
        badOpticalPower,
        warningOpticalPower,
        pppoeDevices,
        ipoeDevices,
        onlineRatio: Number(onlineRatio.toFixed(1)),
        criticalAlarms,
        activeIncidents,
        pendingQuarantineCount,
        totalCompanies,
        ...totalIssues,
        mrr,
        arr,
        currency: 'INR',
      },
      systemMetrics,
      allTenants: allTenants.map((t) => ({
        id: t._id.toString(),
        name: t.name,
        displayName: t.displayName || t.name,
        slug: t.slug, status: t.status,
      })),
      operatorBreakdown,
      reportingDevices: globalOnlineList || [],
      failedReportingDevices: globalOfflineList.map((d: any) => ({
        _id: d._id,
        tenantId: d.tenantId,
        serialNumber: d.serialNumber,
        modelName: d.modelName,
        manufacturer: d.manufacturer,
        operator: d.tenantId ? { id: d.tenantId._id, name: d.tenantId.displayName, slug: d.tenantId.slug } : null,
        status: d.status,
        opticalStatus: d.opticalStatus,
        lastInform: d.lastInform,
        reason: d.status === 'offline' ? 'OFFLINE_HEARTBEAT_LOST' : d.lastInform ? 'STALE_TELEMETRY' : 'NEVER_REPORTED',
      })),
      platformHealth: await readPlatformHealth(),
    });
  } catch (error: any) {
    return res.status(500).json({ success: false, error: error.message });
  }
});

/**
 * 6.2b Granular Reporting Failures & Diagnostics Monitor
 */
superAdminRouter.get('/reporting-failures', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { tenantId, limit = 50, page = 1 } = req.query;
    const filter = buildStaleReportingFilter(
      tenantId && Types.ObjectId.isValid(String(tenantId)) ? new Types.ObjectId(String(tenantId)) : undefined
    );

    const parsedLimit = Math.min(100, Math.max(1, Number(limit)));
    const parsedPage = Math.max(1, Number(page));
    const skip = (parsedPage - 1) * parsedLimit;

    const [totalFailed, devices, pendingQuarantine] = await Promise.all([
      Device.countDocuments(filter),
      Device.find(filter)
        .sort({ lastInform: -1 })
        .skip(skip)
        .limit(parsedLimit)
        .populate('tenantId', 'displayName slug name'),
      PendingDeviceMapping.find({ status: 'PENDING' }).sort({ lastSeenAt: -1 }).limit(20),
    ]);

    const formattedDevices = devices.map((d: any) => ({
      _id: d._id,
      serialNumber: d.serialNumber,
      manufacturer: d.manufacturer || null,
      modelName: d.modelName || 'GPON-ONT',
      ipAddress: d.ipAddress,
      opticalStatus: d.currentRxPowerDbm == null && d.opticalStatus !== 'loss_of_signal' ? null : d.opticalStatus || null,
      status: d.status,
      lastInform: d.lastInform,
      operator: d.tenantId ? {
        id: d.tenantId._id,
        name: d.tenantId.displayName || d.tenantId.name,
        slug: d.tenantId.slug,
      } : null,
      failureReason: d.status === 'offline' ? 'OFFLINE_HEARTBEAT_LOST' : d.lastInform ? 'STALE_TELEMETRY' : 'NEVER_REPORTED',
    }));

    return res.json({
      success: true,
      totalFailed,
      page: parsedPage,
      limit: parsedLimit,
      devices: formattedDevices,
      quarantinedDevices: pendingQuarantine.map((p) => ({
        _id: p._id,
        serialNumber: p.serialNumber,
        manufacturer: p.manufacturer,
        model: p.productClass,
        clientIp: p.clientIp,
        incomingUrl: p.incomingUrl,
        reason: p.reason,
        lastSeenAt: p.lastSeenAt,
      })),
    });
  } catch (error: any) {
    return res.status(500).json({ success: false, error: error.message });
  }
});

/**
 * 6.3 Tenant List with search, status filters, pagination
 */
superAdminRouter.get('/tenants', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { search, status } = req.query;
    const query: any = {};

    if (status && status !== 'all') {
      query.status = status;
    }

    if (search) {
      query.$or = [
        { name: new RegExp(escapeRegex(String(search)), 'i') },
        { slug: new RegExp(escapeRegex(String(search)), 'i') },
        { 'owner.email': new RegExp(escapeRegex(String(search)), 'i') },
      ];
    }

    if (req.query.companyId) query.companyId = req.query.companyId === 'none' ? null : String(req.query.companyId);
    const tenants = await Tenant.find(query).populate('companyId', 'name status').sort({ createdAt: -1 });

    const enrichedTenants = await Promise.all(
      tenants.map(async (t) => {
        const [subscriberCount, deviceCount, onlineDeviceCount, reportingDeviceCount, userCount] = await Promise.all([
          Customer.countDocuments({ tenantId: t._id }),
          Device.countDocuments({ tenantId: t._id }),
          Device.countDocuments({ tenantId: t._id, status: 'online' }),
          Device.countDocuments({ tenantId: t._id, lastInform: { $exists: true, $ne: null } }),
          User.countDocuments({ tenantId: t._id }),
        ]);

        return {
          ...t.toObject(),
          stats: {
            subscribers: subscriberCount,
            devices: deviceCount,
            onlineDevices: onlineDeviceCount,
            reportingDevices: reportingDeviceCount,
            users: userCount,
          },
        };
      })
    );

    return res.json({ success: true, tenants: enrichedTenants });
  } catch (error: any) {
    return res.status(500).json({ success: false, error: error.message });
  }
});

/**
 * 6.4 Tenant Create
 */
superAdminRouter.post('/tenants', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const rawHost = (req.headers['x-forwarded-host'] as string) || (req.headers['host'] as string) || process.env.ACS_HOST || 'localhost';
    const cleanHost = rawHost.split(':')[0];
    if (req.body.companyId && !(await Company.exists({ _id: req.body.companyId }))) {
      return res.status(404).json({ success: false, error: 'Company not found.' });
    }
    const { brand, ...body } = req.body;
    const look = await Brand.check(brand);
    const tenant = await createOperator(body, req.user!, cleanHost);
    await Brand.save('operator', tenant._id, look);

    const urls = buildPrimaryCwmpUrls(cleanHost, tenant.slug);
    const acsCredentials = resolveTenantCwmpCredentials(tenant.slug, (tenant as any).cwmpPassword);

    return res.status(201).json({
      success: true,
      tenant,
      cwmpUrl: urls.primaryUrl,
      cwmpPathUrl: urls.cwmpPathUrl,
      port7547CwmpUrl: urls.port7547Url,
      port80CwmpUrl: urls.port80Url,
      port9090CwmpUrl: urls.port9090Url,
      cwmpSubdomainUrl: urls.subdomainUrl,
      acsCredentials,
    });
  } catch (error: any) {
    return res.status(error instanceof TenantSetupError || error instanceof BrandError ? error.status : 500).json({ success: false, error: error.message });
  }
});

/**
 * 6.5 Tenant Detail with usage quotas vs real counts & CWMP URL
 */
superAdminRouter.get('/tenants/:id', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const tenant = await Tenant.findById(req.params.id);
    if (!tenant) return res.status(404).json({ success: false, error: 'Tenant not found' });

    const [used, incidentCount, auditLogs] = await Promise.all([
      countUsage(tenant._id),
      Incident.countDocuments({ tenantId: tenant._id }),
      AuditLog.find({ tenantId: tenant._id }).sort({ timestamp: -1 }).limit(10),
    ]);

    const rawHost = (req.headers['x-forwarded-host'] as string) || (req.headers['host'] as string) || process.env.ACS_HOST || 'localhost';
    const targetSlug = tenant.slug || '';
    const urls = buildPrimaryCwmpUrls(rawHost, targetSlug);
    const acsCredentials = resolveTenantCwmpCredentials(targetSlug, (tenant as any).cwmpPassword);

    return res.json({
      success: true,
      tenant,
      cwmpUrl: urls.primaryUrl,
      cwmpPathUrl: urls.cwmpPathUrl,
      port7547CwmpUrl: urls.port7547Url,
      port80CwmpUrl: urls.port80Url,
      port9090CwmpUrl: urls.port9090Url,
      cwmpSubdomainUrl: urls.subdomainUrl,
      acsCredentials,
      usage: {
        customers: { current: used.customers, limit: tenant.plan.maxCustomers },
        devices: { current: used.devices, limit: tenant.plan.maxDevices },
        technicians: { current: used.technicians, limit: tenant.plan.maxTechnicians },
      },
      acsPassword: {
        // Older versions used the public web name as the password
        guessable: acsCredentials.acsPassword.toLowerCase() === targetSlug.toLowerCase(),
        changedAt: tenant.cwmpPasswordChangedAt,
        oldStillAccepted: Boolean(tenant.previousCwmpPassword),
        oldLastUsedAt: tenant.previousCwmpPasswordLastUsedAt,
      },
      incidentCount,
      recentAuditLogs: auditLogs,
    });
  } catch (error: any) {
    return res.status(500).json({ success: false, error: error.message });
  }
});

/**
 * Tenant Suspend / Restore
 */
superAdminRouter.patch('/tenants/:id/status', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { status } = req.body;
    if (!TENANT_STATUSES.includes(status)) {
      return res.status(400).json({ success: false, error: `Status must be one of: ${TENANT_STATUSES.join(', ')}.` });
    }
    const tenant = await Tenant.findById(req.params.id);
    if (!tenant) return res.status(404).json({ success: false, error: 'Tenant not found' });

    const previousStatus = tenant.status;
    tenant.status = status;
    tenant.suspendedBy = status === 'suspended' ? 'platform' : undefined;
    await tenant.save();

    await recordAuditLog({
      actorId: req.user!.id,
      actorEmail: req.user!.email,
      actorRole: req.user!.role,
      action: `TENANT_STATUS_${status.toUpperCase()}`,
      targetResource: 'Tenant',
      targetId: tenant._id.toString(),
      targetIdentifier: tenant.slug,
      beforeState: { status: previousStatus },
      afterState: { status },
      correlationId: req.correlationId || `sa_stat_${Date.now()}`,
    });

    return res.json({ success: true, tenant });
  } catch (error: any) {
    return res.status(500).json({ success: false, error: error.message });
  }
});

/**
 * Super Admin: Upgrade / Downgrade Operator Subscription Plan & Limits
 */
superAdminRouter.patch('/tenants/:id/plan', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { planName, maxCustomers, maxDevices, maxTechnicians, monthlyFee, billingCycle, features, status } = req.body;
    if (status && !TENANT_STATUSES.includes(status)) {
      return res.status(400).json({ success: false, error: `Status must be one of: ${TENANT_STATUSES.join(', ')}.` });
    }
    const badNumber = Object.entries({ maxCustomers, maxDevices, maxTechnicians, monthlyFee }).find(
      ([, value]) => value != null && !(Number.isFinite(Number(value)) && Number(value) >= 0)
    );
    if (badNumber) return res.status(400).json({ success: false, error: 'Limits and the monthly fee must be numbers, 0 or more.' });
    const tenant = await Tenant.findById(req.params.id);
    if (!tenant) return res.status(404).json({ success: false, error: 'Tenant not found' });

    const beforeState = { ...tenant.plan };

    if (planName) tenant.plan.name = planName;
    if (maxCustomers != null) tenant.plan.maxCustomers = Number(maxCustomers);
    if (maxDevices != null) tenant.plan.maxDevices = Number(maxDevices);
    if (maxTechnicians != null) tenant.plan.maxTechnicians = Number(maxTechnicians);
    if (monthlyFee != null) tenant.plan.monthlyFee = Number(monthlyFee);
    if (billingCycle) tenant.plan.billingCycle = billingCycle;
    if (Array.isArray(features)) tenant.plan.features = features;
    if (status) {
      if (status !== tenant.status) tenant.suspendedBy = status === 'suspended' ? 'platform' : undefined;
      tenant.status = status;
    }

    await tenant.save();

    await recordAuditLog({
      actorId: req.user!.id,
      actorEmail: req.user!.email,
      actorRole: req.user!.role,
      action: 'TENANT_SUBSCRIPTION_PLAN_UPDATED',
      targetResource: 'Tenant',
      targetId: tenant._id.toString(),
      targetIdentifier: tenant.slug,
      beforeState,
      afterState: tenant.plan,
      correlationId: req.correlationId || `sa_plan_${Date.now()}`,
    });

    return res.json({
      success: true,
      message: `Operator ${tenant.displayName || tenant.name} plan successfully updated to ${tenant.plan.name} (${tenant.plan.maxDevices} Devices limit)`,
      tenant,
    });
  } catch (error: any) {
    return res.status(500).json({ success: false, error: error.message });
  }
});

/**
 * 6.5.1 Tenant Update / Edit Operator Data
 */
superAdminRouter.put('/tenants/:id', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { id } = req.params;
    const {
      name,
      displayName,
      slug,
      owner,
      address,
      branding,
      plan,
      status,
      timezone,
    } = req.body;

    const tenant = await Tenant.findById(id);
    if (!tenant) return res.status(404).json({ success: false, error: 'Tenant not found' });

    const beforeState = tenant.toObject();

    if (status && !TENANT_STATUSES.includes(status)) {
      return res.status(400).json({ success: false, error: `Status must be one of: ${TENANT_STATUSES.join(', ')}.` });
    }

    if (slug && String(slug).toLowerCase().trim() !== tenant.slug) {
      const badSlug = slugProblem(String(slug).toLowerCase().trim());
      if (badSlug) return res.status(400).json({ success: false, error: badSlug });
      // The name is part of the ACS address saved inside every router of this ISP
      const routers = await Device.countDocuments({ tenantId: tenant._id });
      if (routers > 0 && req.body.confirmSlugChange !== true) {
        return res.status(409).json({
          success: false,
          code: 'SLUG_USED_BY_ROUTERS',
          routers,
          error: `${routers} routers use the web name '${tenant.slug}' in their ACS address. They stop reporting if you change it, until each gets the new address.`,
        });
      }
      const existing = await Tenant.findOne({ slug: String(slug).toLowerCase().trim(), _id: { $ne: tenant._id } });
      if (existing) {
        return res.status(409).json({ success: false, error: `Slug '${slug}' is already in use by another tenant.` });
      }
      tenant.slug = slug.toLowerCase().trim();
      const rawHost = (req.headers['x-forwarded-host'] as string) || (req.headers['host'] as string) || process.env.ACS_HOST || 'localhost';
      const cleanHost = rawHost.split(':')[0];
      tenant.subdomain = `${tenant.slug}.${cleanHost}`;
    }

    if (name) tenant.name = name;
    if (displayName) tenant.displayName = displayName;
    if (status) {
      if (status !== tenant.status) tenant.suspendedBy = status === 'suspended' ? 'platform' : undefined;
      tenant.status = status;
    }
    if (timezone) tenant.timezone = timezone;

    if (owner) {
      const previousEmail = tenant.owner?.email;
      tenant.owner = {
        name: owner.name || tenant.owner?.name || '',
        email: owner.email ? owner.email.toLowerCase() : tenant.owner?.email || '',
        phone: owner.phone || tenant.owner?.phone || '',
      };

      if (owner.email || owner.phone) {
        // The owner's own login only; an ISP may have several admins
        const ownerLogin = await User.findOne({ tenantId: tenant._id, role: 'operator_admin', email: previousEmail });
        const taken =
          ownerLogin &&
          tenant.owner.email !== previousEmail &&
          (await User.exists({ tenantId: tenant._id, email: tenant.owner.email, _id: { $ne: ownerLogin._id } }));
        if (taken) return res.status(409).json({ success: false, error: 'Another login of this ISP already uses that e-mail address.' });
        await User.updateOne(
          { _id: ownerLogin?._id },
          {
            $set: {
              email: tenant.owner.email,
              phone: tenant.owner.phone,
              fullName: tenant.owner.name,
            },
          }
        );
      }
    }

    if (req.body.gstin !== undefined) tenant.gstin = String(req.body.gstin).trim();

    if (address) {
      tenant.address = {
        door: address.door ?? tenant.address?.door ?? '',
        street: address.street ?? tenant.address?.street ?? '',
        city: address.city ?? tenant.address?.city ?? '',
        state: address.state ?? tenant.address?.state ?? '',
        pincode: address.pincode ?? tenant.address?.pincode ?? '',
        country: address.country ?? tenant.address?.country ?? 'India',
      };
    }

    if (branding) {
      // One by one: logo and colour stay as they are
      tenant.branding.companyName = branding.companyName || tenant.name;
      tenant.branding.supportPhone = branding.supportPhone || tenant.owner?.phone || '';
      tenant.branding.supportEmail = branding.supportEmail || tenant.owner?.email || '';
    }

    if (plan) {
      tenant.plan = {
        ...tenant.plan,
        name: plan.name || tenant.plan?.name,
        maxCustomers: plan.maxCustomers || tenant.plan?.maxCustomers,
        maxDevices: plan.maxDevices || tenant.plan?.maxDevices,
        monthlyFee: plan.monthlyFee || tenant.plan?.monthlyFee,
      };
    }

    await tenant.save();

    await recordAuditLog({
      actorId: req.user!.id,
      actorEmail: req.user!.email,
      actorRole: req.user!.role,
      action: 'TENANT_UPDATED',
      targetResource: 'Tenant',
      targetId: tenant._id.toString(),
      targetIdentifier: tenant.slug,
      beforeState,
      afterState: tenant.toObject(),
      correlationId: req.correlationId || `sa_ten_upd_${Date.now()}`,
    });

    const rawHost = (req.headers['x-forwarded-host'] as string) || (req.headers['host'] as string) || process.env.ACS_HOST || 'localhost';
    const targetSlug = tenant.slug || '';
    const urls = buildPrimaryCwmpUrls(rawHost, targetSlug);
    const acsCredentials = resolveTenantCwmpCredentials(targetSlug, (tenant as any).cwmpPassword);

    return res.json({
      success: true,
      tenant,
      cwmpUrl: urls.primaryUrl,
      cwmpPathUrl: urls.cwmpPathUrl,
      port7547CwmpUrl: urls.port7547Url,
      port80CwmpUrl: urls.port80Url,
      port9090CwmpUrl: urls.port9090Url,
      cwmpSubdomainUrl: urls.subdomainUrl,
      acsCredentials,
    });
  } catch (error: any) {
    return res.status(500).json({ success: false, error: error.message });
  }
});

/**
 * New ACS password for one ISP. Routers may use the old one until it is retired.
 */
superAdminRouter.post('/tenants/:id/acs-password', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const tenant: any = await Tenant.findById(req.params.id);
    if (!tenant) return res.status(404).json({ success: false, error: 'Tenant not found' });
    const step = String(req.body?.step || 'change');
    const current = resolveTenantCwmpCredentials(tenant.slug, tenant.cwmpPassword).acsPassword;
    let routers = 0;

    if (step === 'change') await changeAcsPassword(tenant, current);
    else if (step === 'send') routers = await sendAcsPasswordToRouters(tenant, current, req.user!);
    else if (step === 'retire') {
      tenant.previousCwmpPassword = undefined;
      tenant.previousCwmpPasswordLastUsedAt = undefined;
      await tenant.save();
    } else return res.status(400).json({ success: false, error: 'Unknown step.' });

    await recordAuditLog({
      tenantId: tenant._id,
      actorId: req.user!.id,
      actorEmail: req.user!.email,
      actorRole: req.user!.role,
      action: `TENANT_ACS_PASSWORD_${step.toUpperCase()}`,
      targetResource: 'Tenant',
      targetId: tenant._id.toString(),
      targetIdentifier: tenant.slug,
      afterState: { routers },
      correlationId: req.correlationId || `sa_acs_pwd_${Date.now()}`,
    });
    return res.json({ success: true, routers });
  } catch (error: any) {
    return res.status(500).json({ success: false, error: error.message });
  }
});

/**
 * 6.5.2 Tenant Delete
 */
superAdminRouter.delete('/tenants/:id', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { id } = req.params;
    const tenant = await Tenant.findById(id);
    if (!tenant) return res.status(404).json({ success: false, error: 'Tenant not found' });
    if (String(req.query.confirm || req.body?.confirm || '').toLowerCase() !== tenant.slug) {
      const used = await countUsage(tenant._id);
      return res.status(400).json({
        success: false,
        code: 'CONFIRM_DELETE',
        used,
        error: `Type '${tenant.slug}' to delete this ISP with its ${used.customers} customers and ${used.devices} routers. This cannot be undone.`,
      });
    }

    const removed = await deleteTenantData(tenant._id);
    await Tenant.deleteOne({ _id: tenant._id });
    await Brand.forget(tenant._id);

    await recordAuditLog({
      actorId: req.user!.id,
      actorEmail: req.user!.email,
      actorRole: req.user!.role,
      action: 'TENANT_DELETED',
      targetResource: 'Tenant',
      targetId: id,
      targetIdentifier: tenant.slug,
      beforeState: tenant.toObject(),
      afterState: { removed },
      correlationId: req.correlationId || `sa_ten_del_${Date.now()}`,
    });

    return res.json({ success: true, message: `Tenant '${tenant.name}' deleted successfully.`, removed });
  } catch (error: any) {
    return res.status(500).json({ success: false, error: error.message });
  }
});

/**
 * 6.6 Global Users & Roles (CRUD)
 * Restricts superadmin users management to global super administrators
 */
superAdminRouter.get('/users', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { search, role, status } = req.query;
    const query: any = {};

    if (role && role !== 'all') {
      query.role = role;
    } else {
      query.role = 'super_admin';
    }
    if (status && status !== 'all') {
      query.status = status;
    }
    if (search) {
      const searchRegex = new RegExp(escapeRegex(String(search).trim()), 'i');
      query.$or = [
        { fullName: searchRegex },
        { email: searchRegex },
        { phone: searchRegex },
      ];
    }

    const users = await User.find(query)
      .select('-passwordHash -otpCode')
      .populate('tenantId', 'name slug displayName')
      .sort({ createdAt: -1 });
    return res.json({ success: true, users });
  } catch (error: any) {
    return res.status(500).json({ success: false, error: error.message });
  }
});

superAdminRouter.post('/users', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { fullName, email, phone, role, tenantId, status = 'active', permissions, password } = req.body;

    if (!fullName || !email || !phone || !role) {
      return res.status(400).json({ success: false, error: 'Full Name, Email, Phone, and Role are required.' });
    }
    if (password && String(password).length < 8) {
      return res.status(400).json({ success: false, error: 'Password must be at least 8 characters long.' });
    }

    // Role-based tenant validation
    let assignedTenantId = tenantId;
    if (role === 'super_admin') {
      assignedTenantId = undefined;
    } else if (!assignedTenantId) {
      return res.status(400).json({ success: false, error: 'Tenant context is required for non-superadmin roles.' });
    }

    if (!STAFF_ROLES.includes(role) && role !== 'super_admin' && role !== 'customer') {
      return res.status(400).json({ success: false, error: 'Unknown role.' });
    }
    if (assignedTenantId && !(await Tenant.exists({ _id: assignedTenantId }))) {
      return res.status(404).json({ success: false, error: 'ISP not found.' });
    }
    const full = role === 'technician' ? await planProblem(assignedTenantId, 'technicians') : null;
    if (full) return res.status(409).json({ success: false, code: 'PLAN_LIMIT', error: full });

    // Default permissions based on role
    let defaultPermissions = permissions;
    if (!defaultPermissions || defaultPermissions.length === 0) {
      if (role === 'super_admin') defaultPermissions = ['SUPERADMIN_ALL'];
      else if (role === 'operator_admin') defaultPermissions = ['CUSTOMER_ALL', 'DEVICE_ALL', 'GIS_ALL', 'AI_ALL', 'TECH_ALL'];
      else if (role === 'noc_operator') defaultPermissions = ['CUSTOMER_READ', 'DEVICE_READ', 'DEVICE_REBOOT', 'GIS_READ', 'AI_READ'];
      else if (role === 'fiber_planner') defaultPermissions = ['GIS_ALL', 'DEVICE_READ'];
      else if (role === 'technician') defaultPermissions = ['WORKORDER_READ', 'WORKORDER_UPDATE', 'DEVICE_READ'];
      else defaultPermissions = ['CUSTOMER_PORTAL'];
    }

    const passwordHash = password ? await bcrypt.hash(String(password), 10) : undefined;
    const newUser = await User.create({
      fullName: fullName.trim(),
      email: email.trim().toLowerCase(),
      phone: phone.trim(),
      role,
      tenantId: assignedTenantId || undefined,
      status,
      permissions: defaultPermissions,
      ...(passwordHash ? { passwordHash } : {}),
    });

    await recordAuditLog({
      actorId: req.user!.id,
      actorEmail: req.user!.email,
      actorRole: req.user!.role,
      action: 'USER_CREATED',
      targetResource: 'User',
      targetId: newUser._id.toString(),
      targetIdentifier: newUser.email,
      afterState: newUser.toObject(),
      correlationId: req.correlationId || `usr_create_${Date.now()}`,
    });

    const populatedUser = await User.findById(newUser._id).populate('tenantId', 'name slug displayName');

    return res.status(201).json({
      success: true,
      message: 'User created successfully.',
      user: populatedUser,
    });
  } catch (error: any) {
    return res.status(error.code === 11000 ? 409 : 500).json({ success: false, error: error.code === 11000 ? 'This e-mail address already has a login.' : error.message });
  }
});

superAdminRouter.put('/users/:id', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { fullName, email, phone, role, tenantId, status, permissions, password } = req.body;
    const user = await User.findById(req.params.id);

    if (!user) {
      return res.status(404).json({ success: false, error: 'User not found.' });
    }
    if (password && String(password).length < 8) {
      return res.status(400).json({ success: false, error: 'Password must be at least 8 characters long.' });
    }

    const beforeState = user.toObject();

    if (fullName) user.fullName = fullName.trim();
    if (email) user.email = email.trim().toLowerCase();
    if (phone) user.phone = phone.trim();
    if (password) user.passwordHash = await bcrypt.hash(String(password), 10);
    if (role && role !== user.role && (role === 'company_admin' || user.role === 'company_admin')) {
      return res.status(400).json({ success: false, error: 'Company admins are managed on the Companies page.' });
    }
    if (role) {
      user.role = role;
      if (role === 'super_admin') {
        user.tenantId = undefined;
      } else if (tenantId) {
        user.tenantId = tenantId;
      }
    }
    if (tenantId !== undefined && role !== 'super_admin' && user.role !== 'company_admin') {
      user.tenantId = tenantId || undefined;
    }
    if (status) user.status = status;
    if (permissions && Array.isArray(permissions)) user.permissions = permissions;
    if (req.body?.twoStepOff === true && user.twoFactorEnabled) await TwoStep.clear(user, req.user);

    user.updatedAt = new Date();
    await user.save();

    await recordAuditLog({
      actorId: req.user!.id,
      actorEmail: req.user!.email,
      actorRole: req.user!.role,
      action: 'USER_UPDATED',
      targetResource: 'User',
      targetId: user._id.toString(),
      targetIdentifier: user.email,
      beforeState,
      afterState: user.toObject(),
      correlationId: req.correlationId || `usr_update_${Date.now()}`,
    });

    const populatedUser = await User.findById(user._id).populate('tenantId', 'name slug displayName');

    return res.json({
      success: true,
      message: 'User updated successfully.',
      user: populatedUser,
    });
  } catch (error: any) {
    return res.status(500).json({ success: false, error: error.message });
  }
});

superAdminRouter.post('/users/:id/send-reset-otp', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const user = await User.findById(req.params.id).populate('tenantId', 'name displayName slug');
    if (!user) {
      return res.status(404).json({ success: false, error: 'User not found.' });
    }

    const otp = generateOtp();
    user.otpCode = otp;
    user.otpExpiresAt = new Date(Date.now() + 15 * 60 * 1000);
    await user.save();

    const tenantObj: any = user.tenantId;
    const tenantDisplay = tenantObj?.displayName || tenantObj?.name || 'AI ISP OS';
    let whatsappDelivered = false;
    let emailDelivered = false;

    if (user.phone) {
      try {
        const waRes = await WhatsAppService.sendOtpMessage(user.phone, otp, user.fullName, tenantDisplay);
        whatsappDelivered = waRes.success;
      } catch (e: any) {
        console.warn('[Admin Reset OTP] WhatsApp warning:', e?.message);
      }
    }
    if (user.email) {
      try {
        const emRes = await EmailService.sendOtpEmail(user.email, otp, user.fullName);
        emailDelivered = emRes.success;
      } catch (e: any) {
        console.warn('[Admin Reset OTP] Email warning:', e?.message);
      }
    }

    await recordAuditLog({
      actorId: req.user!.id,
      actorEmail: req.user!.email,
      actorRole: req.user!.role,
      action: 'ADMIN_SENT_RESET_OTP',
      targetResource: 'User',
      targetId: user._id.toString(),
      targetIdentifier: user.email,
      afterState: { whatsappDelivered, emailDelivered },
      correlationId: req.correlationId || `usr_reset_otp_${Date.now()}`,
    });

    const maskedPhone = (user.phone || '').replace(/(\+\d{2})(\d{2})(\d+)(\d{2})/, '$1 $2******$4');
    return res.json({
      success: whatsappDelivered || emailDelivered,
      ...(whatsappDelivered || emailDelivered ? {} : { error: 'The code could not be sent. Connect WhatsApp or set up e-mail in Settings.' }),
      message:
        whatsappDelivered || emailDelivered
          ? `Code sent to ${user.fullName} by ${[whatsappDelivered && 'WhatsApp', emailDelivered && 'e-mail'].filter(Boolean).join(' and ')}.`
          : 'The code could not be sent. Connect WhatsApp or set up e-mail in Settings.',
      destinationMasked: maskedPhone || user.email,
      whatsappDelivered,
      emailDelivered,
    });
  } catch (error: any) {
    return res.status(500).json({ success: false, error: error.message });
  }
});

superAdminRouter.post('/users/:id/reset-password', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { newPassword, otp } = req.body || {};
    if (!newPassword || String(newPassword).length < 8) {
      return res.status(400).json({ success: false, error: 'New password must be at least 8 characters long.' });
    }

    const user = await User.findById(req.params.id);
    if (!user) {
      return res.status(404).json({ success: false, error: 'User not found.' });
    }

    if (otp) {
      const cleanOtp = String(otp).trim();
      if (!secretsMatch(cleanOtp, user.otpCode)) {
        return res.status(401).json({ success: false, error: 'Invalid OTP code.' });
      }
      if (user.otpExpiresAt && new Date() > user.otpExpiresAt) {
        return res.status(401).json({ success: false, error: 'OTP has expired. Please send a new reset OTP.' });
      }
    }

    user.passwordHash = await bcrypt.hash(String(newPassword), 10);
    user.otpCode = undefined;
    user.otpExpiresAt = undefined;
    user.updatedAt = new Date();
    await user.save();

    await recordAuditLog({
      actorId: req.user!.id,
      actorEmail: req.user!.email,
      actorRole: req.user!.role,
      action: 'ADMIN_RESET_USER_PASSWORD',
      targetResource: 'User',
      targetId: user._id.toString(),
      targetIdentifier: user.email,
      afterState: { otpVerified: Boolean(otp) },
      correlationId: req.correlationId || `usr_pwd_reset_${Date.now()}`,
    });

    return res.json({
      success: true,
      message: `Password updated successfully for ${user.fullName}.`,
    });
  } catch (error: any) {
    return res.status(500).json({ success: false, error: error.message });
  }
});

superAdminRouter.delete('/users/:id', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const user = await User.findById(req.params.id);
    if (!user) {
      return res.status(404).json({ success: false, error: 'User not found.' });
    }

    if (user.role === 'super_admin') {
      const superAdminCount = await User.countDocuments({ role: 'super_admin' });
      if (superAdminCount <= 1) {
        return res.status(400).json({
          success: false,
          error: 'Cannot delete the only Super Administrator account. Please add another super admin first.',
        });
      }
    }

    const beforeState = user.toObject();
    await User.findByIdAndDelete(req.params.id);

    await recordAuditLog({
      actorId: req.user!.id,
      actorEmail: req.user!.email,
      actorRole: req.user!.role,
      action: 'USER_DELETED',
      targetResource: 'User',
      targetId: req.params.id,
      targetIdentifier: user.email,
      beforeState,
      correlationId: req.correlationId || `usr_del_${Date.now()}`,
    });

    return res.json({
      success: true,
      message: `User '${user.fullName}' (${user.email}) deleted successfully.`,
    });
  } catch (error: any) {
    return res.status(500).json({ success: false, error: error.message });
  }
});

/**
 * 6.7 Plans & Revenue
 */
superAdminRouter.get('/plans', async (req: AuthenticatedRequest, res: Response) => {
  try {
    let plans = await TenantPlan.find();
    if (plans.length === 0) {
      // Seed default SaaS plans
      plans = await TenantPlan.create([
        {
          name: 'Starter ISP',
          code: 'starter',
          maxCustomers: 1000,
          maxDevices: 1000,
          maxTechnicians: 5,
          monthlyFee: 1999,
          annualFee: 19990,
          features: ['TR-069 ACS', 'Customer Management', 'Basic Ticketing'],
        },
        {
          name: 'Growth ISP',
          code: 'growth',
          maxCustomers: 5000,
          maxDevices: 5000,
          maxTechnicians: 20,
          monthlyFee: 4999,
          annualFee: 49990,
          features: ['TR-069 & TR-369', 'Fiber GIS Topology', 'Technician Dispatch', 'WhatsApp Alerts'],
        },
        {
          name: 'Enterprise Carrier',
          code: 'enterprise',
          maxCustomers: 25000,
          maxDevices: 25000,
          maxTechnicians: 100,
          monthlyFee: 14999,
          annualFee: 149990,
          features: ['All Features', 'AI Command Center', 'Optical Predictive Engine', 'Dedicated SLA'],
        },
      ]);
    }
    return res.json({ success: true, plans });
  } catch (error: any) {
    return res.status(500).json({ success: false, error: error.message });
  }
});

/**
 * 6.10 Global Audit Log Explorer
 */
superAdminRouter.get('/audit', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { action, targetResource, limit = 50 } = req.query;
    const query: any = {};
    if (action) query.action = new RegExp(String(action), 'i');
    if (targetResource) query.targetResource = targetResource;

    const logs = await AuditLog.find(query).sort({ timestamp: -1 }).limit(Number(limit));
    return res.json({ success: true, logs });
  } catch (error: any) {
    return res.status(500).json({ success: false, error: error.message });
  }
});

/**
 * Part 1.3: Event Bus Dead-Letter Queue (DLQ) Inspector & Redrive
 */
superAdminRouter.get('/events/dlq', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const dlq = EventBusService.getDeadLetterQueue();
    return res.json({ success: true, dlq, count: dlq.length });
  } catch (error: any) {
    return res.status(500).json({ success: false, error: error.message });
  }
});

superAdminRouter.post('/events/dlq/:id/redrive', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const redrived = await EventBusService.redriveDeadLetter(req.params.id);
    return res.json({ success: redrived, message: redrived ? 'Event redriven successfully' : 'Redrive failed' });
  } catch (error: any) {
    return res.status(500).json({ success: false, error: error.message });
  }
});

/**
 * Super Admin Settings: Retrieve active SMTP and WhatsApp configuration
 */
superAdminRouter.get('/settings', async (req: AuthenticatedRequest, res: Response) => {
  try {
    let setting = await SystemSetting.findOne({ key: 'global_config' });
    if (!setting) {
      setting = await SystemSetting.create({
        key: 'global_config',
        smtp: {
          enabled: false,
          host: 'smtp.gmail.com',
          port: 465,
          secure: true,
          user: '',
          pass: '',
          fromEmail: '',
          fromName: 'AI ISP OS Security',
        },
        whatsapp: {
          enabled: true,
          status: 'DISCONNECTED',
          sessionName: 'primary_isp_session',
        },
      });
    }

    // Mask password before returning
    const rawSmtp: any = (setting.toObject ? setting.toObject().smtp : setting.smtp) || {};
    const safeSmtp = {
      host: rawSmtp.host || 'smtp.gmail.com',
      port: rawSmtp.port || 465,
      user: rawSmtp.user || '',
      pass: rawSmtp.pass ? '••••••••••••••••' : '',
      fromName: rawSmtp.fromName || 'AI ISP OS Security',
      fromEmail: rawSmtp.fromEmail || rawSmtp.user || '',
      isConfigured: Boolean(rawSmtp.user && rawSmtp.pass),
      enabled: Boolean(rawSmtp.enabled),
    };

    const operatorAuth = setting.operatorAuth || {
      allowOtp: true,
      allowPassword: true,
      primaryMethod: 'OTP',
    };

    return res.json({
      success: true,
      settings: {
        smtp: safeSmtp,
        whatsapp: setting.whatsapp,
        operatorAuth,
      },
    });
  } catch (error: any) {
    return res.status(500).json({ success: false, error: error.message });
  }
});

/**
 * Super Admin Settings: Save Operator Authentication Policy
 */
superAdminRouter.post('/settings/operator-auth', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { allowOtp = true, allowPassword = true, primaryMethod = 'OTP' } = req.body;

    if (!allowOtp && !allowPassword) {
      return res.status(400).json({
        success: false,
        error: 'At least one authentication method (WhatsApp OTP or Password) must remain enabled.',
      });
    }

    const updated = await SystemSetting.findOneAndUpdate(
      { key: 'global_config' },
      {
        $set: {
          'operatorAuth.allowOtp': Boolean(allowOtp),
          'operatorAuth.allowPassword': Boolean(allowPassword),
          'operatorAuth.primaryMethod': primaryMethod === 'PASSWORD' ? 'PASSWORD' : 'OTP',
          'operatorAuth.updatedAt': new Date(),
        },
      },
      { new: true, upsert: true }
    );

    await recordAuditLog({
      actorId: req.user!.id,
      actorEmail: req.user!.email,
      actorRole: req.user!.role,
      action: 'OPERATOR_AUTH_POLICY_UPDATED',
      targetResource: 'SystemSetting',
      targetId: 'operatorAuth',
      correlationId: req.correlationId || `auth_pol_${Date.now()}`,
    });

    return res.json({
      success: true,
      message: 'Operator authentication policy updated successfully.',
      operatorAuth: updated.operatorAuth,
    });
  } catch (error: any) {
    return res.status(500).json({ success: false, error: error.message });
  }
});

/**
 * Super Admin Settings: Save Google Email & App Password
 */
superAdminRouter.post('/settings/smtp', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { user, pass, fromName, host = 'smtp.gmail.com', port = 465, secure = true } = req.body;

    if (!user) {
      return res.status(400).json({ success: false, error: 'Google email address is required.' });
    }

    let setting = await SystemSetting.findOne({ key: 'global_config' });
    if (!setting) {
      setting = new SystemSetting({ key: 'global_config' });
    }

    setting.smtp.user = user.trim().toLowerCase();
    if (pass && pass !== '••••••••••••••••') {
      setting.smtp.pass = pass.replace(/\s+/g, ''); // 16-character Google App Password without spaces
    }
    setting.smtp.host = host;
    setting.smtp.port = Number(port);
    setting.smtp.secure = Boolean(secure);
    setting.smtp.fromEmail = user.trim().toLowerCase();
    setting.smtp.fromName = fromName || 'AI ISP OS Platform';
    setting.smtp.enabled = Boolean(setting.smtp.user && setting.smtp.pass);
    setting.smtp.updatedAt = new Date();

    await setting.save();

    await recordAuditLog({
      actorId: req.user!.id,
      actorEmail: req.user!.email,
      actorRole: req.user!.role,
      action: 'UPDATE_SMTP_SETTINGS',
      targetResource: 'SystemSetting',
      targetId: setting._id.toString(),
      correlationId: req.correlationId || `smtp_${Date.now()}`,
    });

    return res.json({
      success: true,
      message: 'Gmail SMTP credentials saved successfully. Email OTP dispatch is now enabled.',
      smtp: {
        user: setting.smtp.user,
        host: setting.smtp.host,
        port: setting.smtp.port,
        fromName: setting.smtp.fromName,
        isConfigured: Boolean(setting.smtp.user && setting.smtp.pass),
      },
    });
  } catch (error: any) {
    return res.status(500).json({ success: false, error: error.message });
  }
});

/**
 * Super Admin Settings: Test Gmail SMTP Connection & Send Verification Email
 */
superAdminRouter.post('/settings/smtp/test', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { user, pass, targetEmail = req.user!.email } = req.body;

    let smtpConfig = await EmailService.getSmtpConfig();
    if (user && pass && pass !== '••••••••••••••••') {
      smtpConfig = {
        enabled: true,
        host: req.body.host || 'smtp.gmail.com',
        port: Number(req.body.port) || 465,
        secure: req.body.secure ?? true,
        user: user.trim(),
        pass: pass.replace(/\s+/g, ''),
        fromEmail: user.trim(),
        fromName: req.body.fromName || 'AI ISP OS Platform',
      };
    }

    if (!smtpConfig || !smtpConfig.user || !smtpConfig.pass) {
      return res.status(400).json({ success: false, error: 'Google email and App Password are required to test.' });
    }

    const testResult = await EmailService.testConnection(smtpConfig, targetEmail);
    return res.json(testResult);
  } catch (error: any) {
    return res.status(500).json({ success: false, error: error.message });
  }
});

/**
 * Super Admin Settings: WhatsApp Web - Get Status / QR Code
 */
superAdminRouter.get('/settings/whatsapp/status', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const whatsapp = await WhatsAppService.getSessionConfig();
    return res.json({ success: true, whatsapp });
  } catch (error: any) {
    return res.status(500).json({ success: false, error: error.message });
  }
});

/**
 * Super Admin Settings: WhatsApp Web - Generate Fresh Pairing QR Code
 */
superAdminRouter.post('/settings/whatsapp/generate-qr', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { forceFresh } = req.body;
    const qrResult = await WhatsAppService.generateQrCode(Boolean(forceFresh));
    return res.json({ success: true, ...qrResult });
  } catch (error: any) {
    return res.status(500).json({ success: false, error: error.message });
  }
});

/**
 * Super Admin Settings: WhatsApp Web - Live Diagnostic Status
 */
superAdminRouter.get('/settings/whatsapp/debug', async (_req: AuthenticatedRequest, res: Response) => {
  try {
    const testHost = async (url: string) => {
      try {
        const t0 = Date.now();
        const r = await fetch(url, { signal: AbortSignal.timeout(4000) });
        return { ok: true, status: r.status, ms: Date.now() - t0 };
      } catch (e: any) {
        return { ok: false, error: e.message, code: (e as any).cause?.code, cause: String((e as any).cause || '') };
      }
    };

    const testDns = async (hostname: string) => {
      try {
        const t0 = Date.now();
        const records = await dns.promises.lookup(hostname, { all: true });
        return { ok: true, records, ms: Date.now() - t0 };
      } catch (e: any) {
        return { ok: false, error: e.message, code: (e as any).code };
      }
    };

    const testTcp = async (host: string, port: number) => {
      return new Promise<any>((resolve) => {
        const s = new net.Socket();
        s.setTimeout(4000);
        const t0 = Date.now();
        s.connect({ port, host, family: 4 }, () => {
          const ms = Date.now() - t0;
          s.destroy();
          resolve({ ok: true, ms });
        });
        s.on('error', (err: any) => {
          resolve({ ok: false, error: err.message, code: err.code });
        });
        s.on('timeout', () => {
          s.destroy();
          resolve({ ok: false, error: 'Timeout after 4000ms' });
        });
      });
    };

    const testTls = async (host: string, port: number) => {
      return new Promise<any>((resolve) => {
        const t0 = Date.now();
        const s = tls.connect(port, host, { servername: host, timeout: 4000 } as any, () => {
          const ms = Date.now() - t0;
          const authorized = s.authorized;
          s.destroy();
          resolve({ ok: true, authorized, ms });
        });
        s.on('error', (err: any) => {
          resolve({ ok: false, error: err.message, code: err.code });
        });
        s.on('timeout', () => {
          s.destroy();
          resolve({ ok: false, error: 'TLS timeout after 4000ms' });
        });
      });
    };

    const connectivity = {
      dnsServers: dns.getServers(),
      dnsGoogle: await testDns('google.com'),
      dnsWhatsApp: await testDns('web.whatsapp.com'),
      tcpWhatsApp443: await testTcp('web.whatsapp.com', 443),
      tlsWhatsApp443: await testTls('web.whatsapp.com', 443),
      httpGoogle: await testHost('https://google.com'),
      httpCloudflareDns: await testHost('https://1.1.1.1'),
      httpIpify: await testHost('https://api.ipify.org?format=json'),
      httpWhatsAppWeb: await testHost('https://web.whatsapp.com'),
      evolutionAvailable: await EvolutionApiClient.isAvailable(),
    };

    const debug = await WhatsAppService.getDebugStatus();
    return res.json({ success: true, connectivity, debug });
  } catch (error: any) {
    return res.status(500).json({ success: false, error: error.message });
  }
});

/**
 * Super Admin Settings: WhatsApp Web - Stream Live PNG QR Code Image Directly
 */
superAdminRouter.get('/settings/whatsapp/qr-image', async (_req: AuthenticatedRequest, res: Response) => {
  try {
    const qrResult = await WhatsAppService.generateQrCode(false);

    if (qrResult.rawCode) {
      res.setHeader('Content-Type', 'image/png');
      res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
      return QRCode.toFileStream(res, qrResult.rawCode, {
        errorCorrectionLevel: 'M',
        margin: 2,
        scale: 8,
        color: { dark: '#020617', light: '#ffffff' },
      });
    } else if (qrResult.qrDataUrl) {
      const base64Data = qrResult.qrDataUrl.replace(/^data:image\/[^;]+;base64,/, '');
      const imgBuffer = Buffer.from(base64Data, 'base64');
      res.setHeader('Content-Type', 'image/png');
      res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
      return res.end(imgBuffer);
    }
    return res.status(404).json({ success: false, error: 'QR Code not available yet' });
  } catch (error: any) {
    return res.status(500).json({ success: false, error: error.message });
  }
});

/**
 * Super Admin Settings: WhatsApp Web - Request Official 8-Digit Pairing Code
 */
superAdminRouter.post('/settings/whatsapp/pairing-code', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const phone = req.body.phone || req.body.phoneNumber;
    if (!phone) return res.status(400).json({ success: false, error: 'Phone number is required' });
    const result = await WhatsAppService.requestPhonePairingCode(phone);
    return res.json(result);
  } catch (error: any) {
    return res.status(500).json({ success: false, error: error.message });
  }
});

/**
 * Super Admin Settings: WhatsApp Web - Disconnect Session
 */
superAdminRouter.post('/settings/whatsapp/disconnect', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const session = await WhatsAppService.disconnectSession();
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
 * Super Admin Settings: WhatsApp Web - Send Test Message
 */
superAdminRouter.post('/settings/whatsapp/test', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { phone, message } = req.body;
    if (!phone) return res.status(400).json({ success: false, error: 'Target mobile number is required' });

    const result = await WhatsAppService.sendTestMessage(phone, message || 'Test alert from AI ISP OS Platform');
    if (!result.success) return res.status(502).json({ success: false, error: result.error });
    return res.json({
      success: true,
      message: `Test WhatsApp message sent to ${phone}`,
      messageId: result.messageId,
    });
  } catch (error: any) {
    return res.status(500).json({ success: false, error: error.message });
  }
});

/**
 * =========================================================================
 * 6.10 Pending Operator Mappings & WhatsApp Alert Settings (Strict CWMP Multi-Tenant Isolation)
 * =========================================================================
 */

/**
 * GET /api/superadmin/pending-mappings
 * List pending unmapped CPEs with search, status filters, and pagination
 */
superAdminRouter.get('/pending-mappings', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { status, search, page = '1', limit = '50' } = req.query;
    const pageNum = parseInt(page as string, 10) || 1;
    const limitNum = parseInt(limit as string, 10) || 50;

    const query: any = {};
    if (status && status !== 'ALL' && status !== 'undefined' && status !== 'null') {
      query.status = status;
    }
    if (search && search !== 'undefined' && search !== 'null') {
      const s = (search as string).trim();
      if (s) {
        query.$or = [
          { serialNumber: new RegExp(escapeRegex(s), 'i') },
          { productClass: new RegExp(escapeRegex(s), 'i') },
          { manufacturer: new RegExp(escapeRegex(s), 'i') },
          { oui: new RegExp(escapeRegex(s), 'i') },
          { clientIp: new RegExp(escapeRegex(s), 'i') },
          { incomingHost: new RegExp(escapeRegex(s), 'i') },
          { pathOrQuerySlug: new RegExp(escapeRegex(s), 'i') },
        ];
      }
    }

    const [items, total, pendingCount, mappedCount, ignoredCount] = await Promise.all([
      PendingDeviceMapping.find(query)
        .sort({ lastSeenAt: -1 })
        .skip((pageNum - 1) * limitNum)
        .limit(limitNum)
        .populate('mappedTenantId', 'name displayName slug')
        .populate('mappedBy', 'fullName email'),
      PendingDeviceMapping.countDocuments(query),
      PendingDeviceMapping.countDocuments({ status: 'PENDING' }),
      PendingDeviceMapping.countDocuments({ status: 'MAPPED' }),
      PendingDeviceMapping.countDocuments({ status: 'IGNORED' }),
    ]);

    const serials = items.map((i) => i.serialNumber);
    const existingDevices = await Device.find({ serialNumber: { $in: serials } }).lean();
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
        total: pendingCount + mappedCount + ignoredCount,
        pending: pendingCount,
        mapped: mappedCount,
        ignored: ignoredCount,
      },
    });
  } catch (error: any) {
    return res.status(500).json({ success: false, error: error.message });
  }
});

/**
 * GET /api/superadmin/pending-mappings/count
 * Returns pending badge count for navbar
 */
superAdminRouter.get('/pending-mappings/count', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const count = await PendingDeviceMapping.countDocuments({ status: 'PENDING' });
    return res.json({ success: true, count });
  } catch (error: any) {
    return res.status(500).json({ success: false, error: error.message });
  }
});

/**
 * POST /api/superadmin/pending-mappings/:id/assign
 * Super Admin manually binds an unmapped CPE to a chosen Operator Tenant
 */
superAdminRouter.post('/pending-mappings/:id/assign', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { id } = req.params;
    const { tenantId } = req.body;

    if (!tenantId) {
      return res.status(400).json({ success: false, error: 'Target Operator Tenant is required' });
    }

    const targetTenant = await Tenant.findById(tenantId);
    if (!targetTenant) {
      return res.status(404).json({ success: false, error: 'Selected Operator Tenant not found' });
    }

    const pending = await PendingDeviceMapping.findById(id);
    if (!pending) {
      return res.status(404).json({ success: false, error: 'Pending device record not found' });
    }

    const { device, movedFrom } = await giveRouterToIsp(pending, targetTenant, req.user!.id);
    const overLimit = await planProblem(targetTenant._id as any, 'devices', 0);

    await recordAuditLog({
      actorId: req.user!.id,
      actorEmail: req.user!.email,
      actorRole: req.user!.role,
      action: 'DEVICE_MAPPED_TO_TENANT',
      targetResource: 'PendingDeviceMapping',
      targetId: pending.serialNumber,
      correlationId: `map_${pending.serialNumber}_${Date.now()}`,
      afterState: {
        serialNumber: pending.serialNumber,
        targetTenantSlug: targetTenant.slug,
        targetTenantName: targetTenant.displayName || targetTenant.name,
        ...(movedFrom ? { movedFrom } : {}),
      },
    });

    return res.json({
      success: true,
      message: `Device ${pending.serialNumber} successfully assigned to ${targetTenant.displayName || targetTenant.name} (${targetTenant.slug})`,
      warning: overLimit || undefined,
      pending,
      device,
    });
  } catch (error: any) {
    return res.status(500).json({ success: false, error: error.message });
  }
});

/**
 * POST /api/superadmin/pending-mappings/bulk-assign
 * Super Admin bulk binds multiple unmapped CPEs to a chosen Operator Tenant
 */
superAdminRouter.post('/pending-mappings/bulk-assign', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { ids, tenantId, assignAllPending } = req.body;

    if (!tenantId) {
      return res.status(400).json({ success: false, error: 'Target Operator Tenant is required' });
    }

    const targetTenant = await Tenant.findById(tenantId);
    if (!targetTenant) {
      return res.status(404).json({ success: false, error: 'Selected Operator Tenant not found' });
    }

    let filter: any = {};
    if (assignAllPending) {
      filter = { status: 'PENDING' };
    } else if (Array.isArray(ids) && ids.length > 0) {
      filter = { _id: { $in: ids } };
    } else {
      return res.status(400).json({ success: false, error: 'No devices selected for bulk assignment' });
    }

    const pendings = await PendingDeviceMapping.find(filter);
    if (pendings.length === 0) {
      return res.status(404).json({ success: false, error: 'No matching pending devices found' });
    }

    let assignedCount = 0;
    for (const pending of pendings) {
      await giveRouterToIsp(pending, targetTenant, req.user!.id);
      assignedCount++;
    }

    await recordAuditLog({
      actorId: req.user!.id,
      actorEmail: req.user!.email,
      actorRole: req.user!.role,
      action: 'BULK_DEVICES_MAPPED_TO_TENANT',
      targetResource: 'PendingDeviceMapping',
      targetId: targetTenant.slug,
      correlationId: `bulk_map_${targetTenant.slug}_${Date.now()}`,
      afterState: {
        assignedCount,
        targetTenantSlug: targetTenant.slug,
        targetTenantName: targetTenant.displayName || targetTenant.name,
      },
    });

    return res.json({
      success: true,
      message: `Successfully assigned ${assignedCount} device(s) to ${targetTenant.displayName || targetTenant.name} (${targetTenant.slug})`,
      assignedCount,
    });
  } catch (error: any) {
    return res.status(500).json({ success: false, error: error.message });
  }
});

/**
 * POST /api/superadmin/pending-mappings/:id/ignore
 * Mark a pending mapping as IGNORED
 */
superAdminRouter.post('/pending-mappings/:id/ignore', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { id } = req.params;
    const pending = await PendingDeviceMapping.findByIdAndUpdate(
      id,
      { $set: { status: 'IGNORED', mappedBy: req.user!.id, mappedAt: new Date() } },
      { new: true }
    );
    if (!pending) return res.status(404).json({ success: false, error: 'Record not found' });
    return res.json({ success: true, message: `Device ${pending.serialNumber} marked as IGNORED`, pending });
  } catch (error: any) {
    return res.status(500).json({ success: false, error: error.message });
  }
});

/**
 * DELETE /api/superadmin/pending-mappings/:id
 * Delete a pending mapping record
 */
superAdminRouter.delete('/pending-mappings/:id', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { id } = req.params;
    await PendingDeviceMapping.findByIdAndDelete(id);
    return res.json({ success: true, message: 'Record deleted successfully' });
  } catch (error: any) {
    return res.status(500).json({ success: false, error: error.message });
  }
});

/**
 * GET /api/superadmin/settings/alerts
 * Get Super Admin alert configuration
 */
superAdminRouter.get('/settings/alerts', async (req: AuthenticatedRequest, res: Response) => {
  try {
    let setting = await SystemSetting.findOne({ key: 'global_config' });
    if (!setting) {
      setting = await SystemSetting.create({ key: 'global_config' });
    }
    const alerts = (setting.toObject ? setting.toObject().superAdminAlerts : setting.superAdminAlerts) || {
      whatsappEnabled: true,
      recipientPhone: '',
      alertOnPendingDevice: true,
      cooldownMinutes: 360,
    };
    return res.json({ success: true, alerts });
  } catch (error: any) {
    return res.status(500).json({ success: false, error: error.message });
  }
});

/**
 * PUT /api/superadmin/settings/alerts
 * Update Super Admin alert preferences
 */
superAdminRouter.put('/settings/alerts', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { whatsappEnabled, recipientPhone, alertOnPendingDevice, cooldownMinutes } = req.body;

    const setting = await SystemSetting.findOneAndUpdate(
      { key: 'global_config' },
      {
        $set: {
          'superAdminAlerts.whatsappEnabled': Boolean(whatsappEnabled),
          'superAdminAlerts.recipientPhone': recipientPhone || '',
          'superAdminAlerts.alertOnPendingDevice': Boolean(alertOnPendingDevice),
          'superAdminAlerts.cooldownMinutes': Number(cooldownMinutes) || 360,
          'superAdminAlerts.updatedAt': new Date(),
        },
      },
      { new: true, upsert: true }
    );

    await recordAuditLog({
      actorId: req.user!.id,
      actorEmail: req.user!.email,
      actorRole: req.user!.role,
      action: 'UPDATE_SUPERADMIN_ALERTS_CONFIG',
      targetResource: 'SystemSetting',
      targetId: 'superAdminAlerts',
      correlationId: `alert_cfg_${Date.now()}`,
    });

    return res.json({
      success: true,
      message: 'Super Admin notification preferences saved successfully',
      alerts: setting.superAdminAlerts,
    });
  } catch (error: any) {
    return res.status(500).json({ success: false, error: error.message });
  }
});

/**
 * POST /api/superadmin/settings/alerts/test-whatsapp
 * Dispatches an instant test WhatsApp alert to the configured Super Admin phone
 */
superAdminRouter.post('/settings/alerts/test-whatsapp', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { phone } = req.body;
    const targetPhone = phone || (await SystemSetting.findOne({ key: 'global_config' }))?.superAdminAlerts?.recipientPhone;

    if (!targetPhone) {
      return res.status(400).json({ success: false, error: 'Super Admin recipient WhatsApp phone number is required' });
    }

    const testPayload = {
      serialNumber: `TEST-ONT-${Math.floor(100000 + Math.random() * 900000)}`,
      manufacturer: 'GENEXIS / Syrotech (Test)',
      oui: '002207',
      productClass: 'Titanium-2122A',
      incomingHost: `${req.headers.host || 'acs.local'}`,
      incomingUrl: '/tr069',
      reason: 'MISSING_SLUG_AND_SUBDOMAIN (Test Alert)',
      clientIp: req.ip || '127.0.0.1',
    };

    const formattedTime = new Date().toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' });
    const appBaseUrl = process.env.APP_URL || `http://${req.headers.host || 'localhost'}`;
    const alertMessage =
      `🧪 *AI ISP OS — Super Admin WhatsApp Alert Test*\n\n` +
      `This is a verified test notification confirming your Super Admin alert channel is active!\n\n` +
      `📟 *Sample Serial:* \`${testPayload.serialNumber}\`\n` +
      `🏷️ *Model:* ${testPayload.productClass}\n` +
      `🌐 *Host:* ${testPayload.incomingHost}\n` +
      `❗ *Reason Code:* \`${testPayload.reason}\`\n` +
      `🕒 *Timestamp:* ${formattedTime} IST\n\n` +
      `👉 *Manage Devices:* ${appBaseUrl}/superadmin/pending-mappings\n\n` +
      `🛡️ _AI ISP OS Multi-Tenant TR-069 Controller_`;

    const result = await WhatsAppService.sendTestMessage(targetPhone, alertMessage);
    if (!result.success) return res.status(502).json({ success: false, error: result.error });

    return res.json({
      success: true,
      message: `Test alert dispatched to Super Admin mobile [${targetPhone}]`,
      messageId: result.messageId,
    });
  } catch (error: any) {
    return res.status(500).json({ success: false, error: error.message });
  }
});

/**
 * Companies: each has its own operators and sees only those
 */
const companyFailure = (res: Response, error: any) =>
  res.status(error instanceof CompanyError || error instanceof BrandError ? error.status : 500).json({ success: false, error: error.message });

const storageWork = (action: string | null, work: (req: AuthenticatedRequest) => Promise<unknown>) => async (req: AuthenticatedRequest, res: Response) => {
  try {
    await work(req);
    if (action) {
      await recordAuditLog({
        actorId: req.user!.id, actorEmail: req.user!.email, actorRole: req.user!.role, action, targetResource: 'SystemSetting', targetId: 'storage',
        correlationId: req.correlationId || `storage_${Date.now()}`,
      });
    }
    return res.json({ success: true, storage: await OffsiteBackup.settings() });
  } catch (error: any) {
    return res.status(error instanceof StorageError ? 400 : 500).json({ success: false, error: error.message });
  }
};
superAdminRouter.get('/storage', storageWork(null, async () => {}));
superAdminRouter.put('/storage', storageWork('STORAGE_SETTINGS_CHANGED', (req) => OffsiteBackup.save(req.body)));
superAdminRouter.post('/storage/send', storageWork('BACKUP_SENT', () => OffsiteBackup.run()));

const brandFor = (kind: 'operator' | 'company', change: boolean) => async (req: AuthenticatedRequest, res: Response) => {
  try {
    if (change) await Brand.save(kind, req.params.id, await Brand.check(req.body, req.params.id));
    return res.json({ success: true, brand: await Brand.settings(kind, req.params.id) });
  } catch (error: any) {
    return res.status(error instanceof BrandError ? error.status : 500).json({ success: false, error: error.message });
  }
};
superAdminRouter.get('/tenants/:id/brand', brandFor('operator', false));
superAdminRouter.put('/tenants/:id/brand', brandFor('operator', true));
superAdminRouter.get('/companies/:id/brand', brandFor('company', false));
superAdminRouter.put('/companies/:id/brand', brandFor('company', true));

superAdminRouter.get('/companies', async (_req: AuthenticatedRequest, res: Response) => {
  try {
    return res.json({ success: true, companies: await CompanyService.list() });
  } catch (error) {
    return companyFailure(res, error);
  }
});

superAdminRouter.get('/companies/:id', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const [overview, admins] = await Promise.all([CompanyService.overview(req.params.id), CompanyService.admins(req.params.id)]);
    return res.json({ success: true, ...overview, admins });
  } catch (error) {
    return companyFailure(res, error);
  }
});

superAdminRouter.post('/companies', async (req: AuthenticatedRequest, res: Response) => {
  try {
    return res.status(201).json({ success: true, company: await CompanyService.save(undefined, req.body || {}, req.user!) });
  } catch (error) {
    return companyFailure(res, error);
  }
});

superAdminRouter.put('/companies/:id', async (req: AuthenticatedRequest, res: Response) => {
  try {
    return res.json({ success: true, company: await CompanyService.save(req.params.id, req.body || {}, req.user!) });
  } catch (error) {
    return companyFailure(res, error);
  }
});

superAdminRouter.delete('/companies/:id', async (req: AuthenticatedRequest, res: Response) => {
  try {
    await CompanyService.remove(req.params.id, req.user!);
    return res.json({ success: true });
  } catch (error) {
    return companyFailure(res, error);
  }
});

superAdminRouter.post('/companies/:id/admins', async (req: AuthenticatedRequest, res: Response) => {
  try {
    return res.json({ success: true, admin: await CompanyService.saveAdmin(req.params.id, req.body || {}, req.user!) });
  } catch (error) {
    return companyFailure(res, error);
  }
});

/** Puts an operator under a company, or back directly under the platform (companyId null) */
superAdminRouter.put('/tenants/:id/company', async (req: AuthenticatedRequest, res: Response) => {
  try {
    await CompanyService.moveOperator(req.params.id, req.body?.companyId || null, req.user!);
    return res.json({ success: true });
  } catch (error) {
    return companyFailure(res, error);
  }
});
