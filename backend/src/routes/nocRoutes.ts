import crypto from 'crypto';
import { Router, Response, NextFunction } from 'express';
import { Types } from 'mongoose';
import { authenticateToken } from '../middleware/auth.js';
import { requireTenant, AuthenticatedRequest } from '../middleware/tenantIsolation.js';
import { requireRole, STAFF_ROLES } from '../middleware/rbac.js';
import { UserRole } from '../models/User.js';
import { SnmpTarget, SnmpTrapLog } from '../models/SnmpTarget.js';
import { Customer } from '../models/Customer.js';
import { Device } from '../models/Device.js';
import { Invoice } from '../models/Invoice.js';
import { Tenant } from '../models/Tenant.js';
import { SnmpService, summarizeTargetPorts } from '../services/snmpService.js';
import { NocService } from '../services/nocService.js';
import { NocExcelService, NocExcelReportType } from '../services/nocExcelService.js';
import {
  NocOpticalReading,
  NocOntEventLog,
  NocHealthHistory,
  NocThresholdConfig,
  NocVendorProfile,
  NocCollectionLog,
} from '../models/NocModels.js';

export const nocRouter = Router();

const WRITE_ROLES: UserRole[] = ['operator_admin', 'noc_operator'];
const DESK_ROLES: UserRole[] = [...WRITE_ROLES, 'support_agent'];

nocRouter.use(authenticateToken);
nocRouter.use(requireRole(STAFF_ROLES));
nocRouter.use(requireTenant);
nocRouter.use((req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  if (req.tenant?.featureEntitlements?.snmpNms === false) {
    return res.status(403).json({
      success: false,
      error: 'NOC & OLT Monitoring module is disabled on your current subscription plan.',
    });
  }
  next();
});

/**
 * GET /api/v1/noc/dashboard
 * NOC KPIs + Live Charts from database records & real timestamps (Mobile + Web ready).
 */
nocRouter.get('/dashboard', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const tenantId = new Types.ObjectId(req.tenantId);
    const targetId = req.query.targetId ? String(req.query.targetId) : undefined;

    const [{ targets, rows, thresholds }, totalCustomers, events7d, healthHist] = await Promise.all([
      NocService.buildCompleteOntInventory(tenantId, targetId),
      Customer.countDocuments({ tenantId }),
      NocOntEventLog.find({
        tenantId,
        timestamp: { $gte: new Date(Date.now() - 7 * 24 * 3600 * 1000) },
      })
        .select('eventType timestamp')
        .lean(),
      NocHealthHistory.find({
        tenantId,
        scope: 'OLT',
        timestamp: { $gte: new Date(Date.now() - 24 * 3600 * 1000) },
      })
        .sort({ timestamp: -1 })
        .limit(120)
        .lean()
        .then((rows) => rows.reverse()),
    ]);

    let totalPonPorts = 0;
    for (const t of targets) {
      totalPonPorts += (t.interfaces || []).filter((i) => i.isPonPort).length;
    }
    if (totalPonPorts === 0) {
      totalPonPorts = new Set(rows.map((r) => `${r.targetId}:${r.ponPort}`)).size;
    }

    const totalOlts = targets.length;
    const onlineOlts = targets.filter((t) => t.status === 'online').length;
    const offlineOlts = totalOlts - onlineOlts;
    const onlineOnts = rows.filter((r) => r.status === 'online').length;
    const offlineOnts = rows.filter((r) => r.status === 'offline').length;
    const losOnts = rows.filter((r) => r.status === 'los').length;
    const dyingGaspOnts = rows.filter((r) => r.status === 'dying_gasp').length;
    const warningOnts = rows.filter((r) => r.healthBucket === 'warning').length;
    const criticalOnts = rows.filter((r) => r.healthBucket === 'critical').length;
    const overpoweredOnts = rows.filter((r) => r.healthBucket === 'overpowered').length;
    const lowOpticalOnts = warningOnts + criticalOnts;
    const unmatchedOnts = rows.filter((r) => !r.matchedCustomer).length;

    // PON-wise distribution
    const ponMap = new Map<string, { name: string; total: number; online: number; offline: number; los: number }>();
    for (const r of rows) {
      const k = `${r.oltName} • ${r.ponPort}`;
      if (!ponMap.has(k)) ponMap.set(k, { name: k, total: 0, online: 0, offline: 0, los: 0 });
      const b = ponMap.get(k)!;
      b.total += 1;
      if (r.status === 'online') b.online += 1;
      else if (r.status === 'los') b.los += 1;
      else b.offline += 1;
    }

    // Daily ONT disconnections & LOS events (last 7 days)
    const dailyMap = new Map<string, { day: string; disconnections: number; losEvents: number }>();
    for (let d = 6; d >= 0; d--) {
      const dt = new Date(Date.now() - d * 86400 * 1000).toISOString().slice(0, 10);
      dailyMap.set(dt, { day: dt, disconnections: 0, losEvents: 0 });
    }
    for (const ev of events7d as any[]) {
      const day = new Date(ev.timestamp).toISOString().slice(0, 10);
      const b = dailyMap.get(day);
      if (!b) continue;
      if (ev.eventType === 'ONT_OFFLINE' || ev.eventType === 'DYING_GASP') b.disconnections += 1;
      if (ev.eventType === 'LOS') b.losEvents += 1;
    }

    res.json({
      success: true,
      kpis: {
        totalOlts,
        onlineOlts,
        offlineOlts,
        totalPonPorts,
        totalOnts: rows.length,
        onlineOnts,
        offlineOnts,
        losOnts,
        dyingGaspOnts,
        lowOpticalOnts,
        warningOnts,
        criticalOnts,
        overpoweredOnts,
        unmatchedOnts,
        totalRegisteredCustomers: totalCustomers,
      },
      thresholds,
      charts: {
        oltAvailability: [
          { label: 'Online OLTs', value: onlineOlts },
          { label: 'Offline/Degraded', value: offlineOlts },
        ],
        onlineVsOffline: [
          { label: 'Online', value: onlineOnts },
          { label: 'Offline', value: offlineOnts },
          { label: 'LOS', value: losOnts },
          { label: 'Dying Gasp', value: dyingGaspOnts },
        ],
        opticalPowerDistribution: [
          { label: `Normal (>= ${thresholds.normalMinDbm} dBm)`, value: rows.filter((r) => r.healthBucket === 'normal').length },
          { label: `Warning (${thresholds.warningMinDbm} to ${thresholds.normalMinDbm})`, value: warningOnts },
          { label: `Critical (< ${thresholds.criticalMaxDbm})`, value: criticalOnts },
          { label: `Overpowered (>= ${thresholds.overpowerMaxDbm})`, value: overpoweredOnts },
          { label: 'LOS / No Signal', value: losOnts },
        ],
        ponWiseDistribution: Array.from(ponMap.values()),
        dailyEvents: Array.from(dailyMap.values()),
        opticalPowerHistory: (healthHist as any[]).map((h) => ({
          timestamp: h.timestamp,
          avgRxDbm: h.avgRxDbm,
          minRxDbm: h.minRxDbm,
          maxRxDbm: h.maxRxDbm,
          onlineOnus: h.onlineOnus,
        })),
      },
      lastUpdatedAt: new Date().toISOString(),
    });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err?.message || 'Failed to load NOC dashboard' });
  }
});

/**
 * OLT Management CRUD + SNMP/SSH Test + Discovery + Poll + Enable/Disable
 */
nocRouter.get('/olts', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const tenantId = new Types.ObjectId(req.tenantId);
    const olts = await SnmpTarget.find({ tenantId, deviceRole: 'OLT' }).sort({ createdAt: -1 });
    res.json({
      success: true,
      olts: olts.map((t) => ({
        ...t.toJSON(),
        ponCount: (t.interfaces || []).filter((i) => i.isPonPort).length,
        ontCount: (t.onuOpticalSnapshot || []).length,
        onlineOntCount: (t.onuOpticalSnapshot || []).filter((o) => o.status === 'online').length,
        totalOntsCount: (t.onuOpticalSnapshot || []).length,
        onlineOntsCount: (t.onuOpticalSnapshot || []).filter((o) => o.status === 'online').length,
        portBreakdown: summarizeTargetPorts(t),
      })),
    });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err?.message || 'Failed to fetch OLTs' });
  }
});

nocRouter.post('/olts', requireRole(WRITE_ROLES), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const tenantId = new Types.ObjectId(req.tenantId);
    const b = req.body || {};
    if (!b.name || !b.ipAddress) {
      return res.status(400).json({ success: false, error: 'OLT Name and IP Address are required' });
    }
    const agentToken = crypto.randomBytes(24).toString('hex');
    const created = await SnmpTarget.create({
      tenantId,
      name: String(b.name).trim(),
      deviceRole: 'OLT',
      vendor: b.vendor || 'SYROTECH',
      oltType: b.oltType || 'EPON',
      ipAddress: String(b.ipAddress).trim(),
      snmpPort: Number(b.snmpPort || 161),
      collectionMode: b.collectionMode === 'LOCAL_AGENT' ? 'LOCAL_AGENT' : 'DIRECT_POLL',
      agentToken,
      snmpVersion: ['v1', 'v2c', 'v3'].includes(b.snmpVersion) ? b.snmpVersion : 'v2c',
      readOnlyCommunity: String(b.readOnlyCommunity || b.community || 'public').trim(),
      ...(b.v3Username ? { v3Username: String(b.v3Username).trim() } : {}),
      ...(b.v3AuthProtocol ? { v3AuthProtocol: b.v3AuthProtocol } : {}),
      ...(b.v3AuthKey ? { v3AuthKey: b.v3AuthKey } : {}),
      ...(b.v3PrivProtocol ? { v3PrivProtocol: b.v3PrivProtocol } : {}),
      ...(b.v3PrivKey ? { v3PrivKey: b.v3PrivKey } : {}),
      sshEnabled: Boolean(b.sshEnabled),
      sshPort: Number(b.sshPort || 22),
      ...(b.sshUsername ? { sshUsername: String(b.sshUsername).trim() } : {}),
      ...(b.sshPassword ? { sshPassword: String(b.sshPassword) } : {}),
      ...(b.sshEnablePassword ? { sshEnablePassword: String(b.sshEnablePassword) } : {}),
      strictReadOnly: true,
      pollIntervalSeconds: Math.min(3600, Math.max(15, Number(b.pollIntervalSeconds || 60))),
      enabled: b.enabled !== false,
      locationName: b.locationName ? String(b.locationName).trim() : undefined,
      status: 'pending',
    });

    if (created.enabled && created.collectionMode === 'DIRECT_POLL') {
      SnmpService.pollTargetDirect(created).catch(() => {});
    }
    res.status(201).json({ success: true, olt: created.toJSON() });
  } catch (err: any) {
    res.status(err?.code === 11000 ? 409 : 500).json({
      success: false,
      error: err?.code === 11000 ? 'An OLT with this IP and SNMP port already exists.' : err?.message || 'Failed to add OLT',
    });
  }
});

nocRouter.put('/olts/:id', requireRole(WRITE_ROLES), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const tenantId = new Types.ObjectId(req.tenantId);
    const target = await SnmpTarget.findOne({ _id: req.params.id, tenantId });
    if (!target) return res.status(404).json({ success: false, error: 'OLT not found' });
    const b = req.body || {};
    if (b.name !== undefined) target.name = String(b.name).trim();
    if (b.vendor !== undefined) target.vendor = b.vendor;
    if (b.oltType !== undefined) target.oltType = b.oltType;
    if (b.ipAddress !== undefined && String(b.ipAddress).trim() !== target.ipAddress) {
      if (target.sshPassword && !b.sshPassword) {
        return res.status(400).json({ success: false, error: 'Enter the SSH password again when you change the IP address.' });
      }
      target.ipAddress = String(b.ipAddress).trim();
    }
    if (b.snmpPort !== undefined) target.snmpPort = Number(b.snmpPort) || 161;
    if (b.snmpVersion !== undefined && ['v1', 'v2c', 'v3'].includes(b.snmpVersion)) target.snmpVersion = b.snmpVersion;
    if (b.readOnlyCommunity || b.community) target.readOnlyCommunity = String(b.readOnlyCommunity || b.community).trim();
    if (b.v3Username !== undefined) target.v3Username = b.v3Username;
    if (b.v3AuthProtocol !== undefined) target.v3AuthProtocol = b.v3AuthProtocol;
    if (b.v3AuthKey) target.v3AuthKey = b.v3AuthKey;
    if (b.v3PrivProtocol !== undefined) target.v3PrivProtocol = b.v3PrivProtocol;
    if (b.v3PrivKey) target.v3PrivKey = b.v3PrivKey;
    if (typeof b.sshEnabled === 'boolean') target.sshEnabled = b.sshEnabled;
    if (b.sshPort !== undefined) target.sshPort = Number(b.sshPort) || 22;
    if (b.sshUsername !== undefined) target.sshUsername = b.sshUsername;
    if (b.sshPassword) target.sshPassword = b.sshPassword;
    if (b.sshEnablePassword) target.sshEnablePassword = b.sshEnablePassword;
    if (b.locationName !== undefined) target.locationName = b.locationName;
    if (b.pollIntervalSeconds !== undefined) target.pollIntervalSeconds = Math.min(3600, Math.max(15, Number(b.pollIntervalSeconds) || 60));
    if (typeof b.enabled === 'boolean') target.enabled = b.enabled;
    await target.save();
    res.json({ success: true, olt: target.toJSON() });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err?.message || 'Failed to update OLT' });
  }
});

nocRouter.delete('/olts/:id', requireRole(WRITE_ROLES), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const tenantId = new Types.ObjectId(req.tenantId);
    const deleted = await SnmpTarget.findOneAndDelete({ _id: req.params.id, tenantId });
    if (!deleted) return res.status(404).json({ success: false, error: 'OLT not found' });
    res.json({ success: true, deletedId: deleted._id });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err?.message || 'Failed to delete OLT' });
  }
});

nocRouter.post('/olts/:id/toggle', requireRole(WRITE_ROLES), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const tenantId = new Types.ObjectId(req.tenantId);
    const target = await SnmpTarget.findOne({ _id: req.params.id, tenantId });
    if (!target) return res.status(404).json({ success: false, error: 'OLT not found' });
    target.enabled = !target.enabled;
    await target.save();
    res.json({ success: true, enabled: target.enabled, olt: target.toJSON() });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err?.message || 'Failed to toggle OLT monitoring' });
  }
});

nocRouter.post('/olts/:id/test-ssh', requireRole(WRITE_ROLES), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const tenantId = new Types.ObjectId(req.tenantId);
    const target = await SnmpTarget.findOne({ _id: req.params.id, tenantId });
    if (!target) return res.status(404).json({ success: false, error: 'OLT not found' });
    const b = req.body || {};
    const host = b.ipAddress || target.ipAddress;
    const port = Number(b.sshPort || target.sshPort || 22);
    const user = b.sshUsername || target.sshUsername || '';
    // The saved password belongs to the saved address. Sending it elsewhere would hand it to that machine.
    if (String(host).trim() !== target.ipAddress && !b.sshPassword) {
      return res.status(400).json({ success: false, error: 'Enter the SSH password again to test a different IP address.' });
    }
    const pass = b.sshPassword || target.sshPassword || '';
    if (!user || !pass) {
      return res.status(400).json({ success: false, error: 'SSH username and password are required to test read-only CLI.' });
    }
    const result = await NocService.executeReadOnlySsh(host, port, user, pass, ['show version'], 8000);
    await NocCollectionLog.create({
      tenantId,
      targetId: target._id,
      targetName: target.name,
      method: 'SSH_CLI',
      jobType: 'DISCOVERY',
      status: result.success ? 'SUCCESS' : 'FAILED',
      durationMs: result.latencyMs,
      itemsCollected: result.success ? 1 : 0,
      errorMessage: result.error,
      commandSummary: 'show version (Read-Only SSH Test)',
    }).catch(() => {});
    res.json({
      success: result.success,
      latencyMs: result.latencyMs,
      versionSummary: result.outputs['show version']?.slice(0, 400),
      error: result.error,
    });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err?.message || 'SSH test failed' });
  }
});

nocRouter.post('/olts/:id/test-snmp', requireRole(WRITE_ROLES), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const tenantId = new Types.ObjectId(req.tenantId);
    const target = await SnmpTarget.findOne({ _id: req.params.id, tenantId });
    if (!target) return res.status(404).json({ success: false, error: 'OLT not found' });
    const result = await SnmpService.testTargetConnection({
      ipAddress: target.ipAddress,
      snmpPort: target.snmpPort,
      snmpVersion: target.snmpVersion,
      readOnlyCommunity: target.readOnlyCommunity,
      v3Username: target.v3Username,
      v3AuthProtocol: target.v3AuthProtocol,
      v3AuthKey: target.v3AuthKey,
      v3PrivProtocol: target.v3PrivProtocol,
      v3PrivKey: target.v3PrivKey,
    });
    res.json(result);
  } catch (err: any) {
    res.status(500).json({ success: false, error: err?.message || 'SNMP connection test failed' });
  }
});

nocRouter.post('/olts/:id/poll', requireRole(DESK_ROLES), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const tenantId = new Types.ObjectId(req.tenantId);
    const target = await SnmpTarget.findOne({ _id: req.params.id, tenantId });
    if (!target) return res.status(404).json({ success: false, error: 'OLT not found' });
    const result = await SnmpService.pollTargetDirect(target);
    res.json({ success: result.success, error: result.error, olt: result.target.toJSON() });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err?.message || 'Manual poll failed' });
  }
});

nocRouter.get('/olts/:id/discover', requireRole(WRITE_ROLES), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const tenantId = new Types.ObjectId(req.tenantId);
    const target = await SnmpTarget.findOne({ _id: req.params.id, tenantId });
    if (!target) return res.status(404).json({ success: false, error: 'OLT not found' });
    const result = await SnmpService.discoverOltComplete(target);
    res.json({ ...result, capabilities: target.capabilities || {} });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err?.message || 'OLT discovery failed' });
  }
});

/**
 * PON-Wise Summary & Drill-Down
 */
nocRouter.get('/pons', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const tenantId = new Types.ObjectId(req.tenantId);
    const targetId = req.query.targetId ? String(req.query.targetId) : undefined;
    const { targets, rows } = await NocService.buildCompleteOntInventory(tenantId, targetId);

    const pons: any[] = [];
    for (const t of targets) {
      const ponIfs = (t.interfaces || []).filter((i) => i.isPonPort);
      const tRows = rows.filter((r) => r.targetId === String(t._id));
      const names = Array.from(
        new Set([...ponIfs.map((i) => i.name.toUpperCase()), ...tRows.map((r) => r.ponPort.toUpperCase())])
      );
      for (const pName of names) {
        const inf = ponIfs.find((i) => i.name.toUpperCase() === pName);
        const pRows = tRows.filter((r) => r.ponPort.toUpperCase() === pName);
        const rxList = pRows.map((r) => r.ontRxPowerDbm).filter((v): v is number => v !== null && v !== undefined);
        pons.push({
          targetId: String(t._id),
          oltName: t.name,
          ponPort: inf?.name || pName,
          operStatus: inf?.operStatus || 'unknown',
          totalRegisteredOnts: pRows.length,
          onlineOnts: pRows.filter((r) => r.status === 'online').length,
          offlineOnts: pRows.filter((r) => r.status === 'offline').length,
          losOnts: pRows.filter((r) => r.status === 'los').length,
          dyingGaspOnts: pRows.filter((r) => r.status === 'dying_gasp').length,
          avgRxDbm: rxList.length > 0 ? Number((rxList.reduce((a, b) => a + b, 0) / rxList.length).toFixed(2)) : null,
          minRxDbm: rxList.length > 0 ? Math.min(...rxList) : null,
          maxRxDbm: rxList.length > 0 ? Math.max(...rxList) : null,
          ponTxPowerDbm: inf?.ponOpticalTxDbm ?? null,
          rxMbps: inf?.rxMbps ?? 0,
          txMbps: inf?.txMbps ?? 0,
          lastPollTime: t.lastPolledAt || null,
        });
      }
    }
    res.json({ success: true, pons });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err?.message || 'Failed to load PON inventory' });
  }
});

/**
 * Complete ONT Inventory (with Search, Filters, Pagination, and Unmatched Queue)
 */
nocRouter.get('/onts', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const tenantId = new Types.ObjectId(req.tenantId);
    const targetId = req.query.targetId ? String(req.query.targetId) : undefined;
    const ponPort = req.query.ponPort ? String(req.query.ponPort) : 'ALL';
    const status = req.query.status ? String(req.query.status) : 'all';
    const health = String(req.query.health ?? req.query.signal ?? 'all');
    const vendor = req.query.vendor ? String(req.query.vendor) : 'all';
    const unmatchedOnly = req.query.unmatchedOnly === 'true';
    const search = String(req.query.search ?? req.query.q ?? '').trim().toLowerCase();
    const page = Math.max(1, parseInt(String(req.query.page || '1'), 10) || 1);
    const limit = Math.min(200, Math.max(10, parseInt(String(req.query.limit || '50'), 10) || 50));

    const { rows, thresholds } = await NocService.buildCompleteOntInventory(tenantId, targetId);
    const filtered = rows.filter((r) => {
      if (ponPort !== 'ALL' && r.ponPort.toUpperCase() !== ponPort.toUpperCase()) return false;
      if (status !== 'all' && r.status !== status) return false;
      if (health !== 'all' && r.healthBucket !== health) return false;
      if (vendor !== 'all' && String(r.vendor).toUpperCase() !== vendor.toUpperCase()) return false;
      if (unmatchedOnly && r.matchedCustomer) return false;
      if (search) {
        const hay = [
          r.serialNumber,
          r.macAddress,
          r.customerName,
          r.customerAccountNumber,
          r.pppoeUsername,
          r.oltName,
          r.ponPort,
          r.ontId,
        ]
          .filter(Boolean)
          .join(' ')
          .toLowerCase();
        if (!hay.includes(search)) return false;
      }
      return true;
    });

    const total = filtered.length;
    const paginated = filtered.slice((page - 1) * limit, page * limit);
    res.json({
      success: true,
      total,
      page,
      limit,
      totalPages: Math.max(1, Math.ceil(total / limit)),
      unmatchedCount: rows.filter((r) => !r.matchedCustomer).length,
      thresholds,
      onts: paginated,
    });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err?.message || 'Failed to load ONT table' });
  }
});

/**
 * Broadband Detail Lookup (Customer Telephone / Account / PPPoE / SN / MAC -> General + OLT/Optical + Internet/Wi-Fi)
 */
nocRouter.get('/broadband-lookup', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const tenantId = new Types.ObjectId(req.tenantId);
    const q = String(req.query.q || '').trim();
    if (!q) {
      return res.status(400).json({ success: false, error: 'Please enter a registered customer number, account, PPPoE ID, MAC, or serial.' });
    }

    const escaped = q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const regex = new RegExp(escaped, 'i');
    const digits = q.replace(/[^0-9]/g, '');
    const last10 = digits.length >= 6 ? digits.slice(-10) : '';

    const orClauses: any[] = [
      { accountNumber: regex },
      { serviceId: regex },
      { phone: regex },
      { fullName: regex },
      { 'wanConfig.pppoeUsername': regex },
    ];
    if (last10) {
      orClauses.push({ phone: { $regex: new RegExp(`${last10}$`) } });
      orClauses.push({ accountNumber: { $regex: new RegExp(`${last10}$`) } });
    }

    const [tenant, inventory, directCustomer] = await Promise.all([
      Tenant.findById(tenantId).select('name displayName slug').lean(),
      NocService.buildCompleteOntInventory(tenantId),
      Customer.findOne({ tenantId, $or: orClauses })
        .select('-wanConfig.pppoePasswordEncrypted')
        .lean(),
    ]);

    const normSearch = q.replace(/[^a-fA-F0-9]/g, '').toUpperCase();
    let ontRow = inventory.rows.find((r) => {
      if (directCustomer && r.customerId && String(r.customerId) === String(directCustomer._id)) return true;
      const rMac = String(r.macAddress || '').replace(/[^a-fA-F0-9]/g, '').toUpperCase();
      const rSn = String(r.serialNumber || '').toUpperCase();
      return (
        (normSearch.length >= 4 && (rMac.includes(normSearch) || rSn.includes(normSearch))) ||
        String(r.customerAccountNumber || '').toUpperCase() === q.toUpperCase() ||
        String(r.pppoeUsername || '').toLowerCase() === q.toLowerCase() ||
        String(r.customerName || '').toLowerCase().includes(q.toLowerCase())
      );
    }) || null;

    let customer: any = directCustomer;
    if (!customer && ontRow?.customerId) {
      customer = await Customer.findById(ontRow.customerId)
        .select('-wanConfig.pppoePasswordEncrypted')
        .lean();
    }

    let matchedTrDev: any = null;
    if (!customer && !ontRow) {
      const trDev = await Device.findOne({
        tenantId,
        $or: [{ serialNumber: regex }, { macAddress: regex }, { pppoeUsername: regex }, { 'wanProfiles.pppoeUsername': regex }],
      }).lean();
      if (!trDev) {
        return res.status(404).json({
          success: false,
          error: `No registered customer or ONT found matching '${q}'.`,
        });
      }
      matchedTrDev = trDev;
      if ((trDev as any).customerId) {
        customer = await Customer.findById((trDev as any).customerId)
          .select('-wanConfig.pppoePasswordEncrypted')
          .lean();
      }
    }

    // Load linked TR-069 Device & Unpaid Invoices
    let device: any = matchedTrDev;
    if (!device && customer?.assignedDeviceId) {
      device = await Device.findById(customer.assignedDeviceId).lean();
    }
    if (!device && ontRow?.tr069DeviceId) {
      device = await Device.findById(ontRow.tr069DeviceId).lean();
    }
    if (!device && (customer?._id || customer?.wanConfig?.pppoeUsername || ontRow?.serialNumber)) {
      const devOr: any[] = [];
      if (customer?._id) devOr.push({ customerId: customer._id });
      if (customer?.wanConfig?.pppoeUsername) {
        devOr.push({ pppoeUsername: customer.wanConfig.pppoeUsername });
        devOr.push({ 'wanProfiles.pppoeUsername': customer.wanConfig.pppoeUsername });
      }
      if (ontRow?.serialNumber) devOr.push({ serialNumber: ontRow.serialNumber });
      if (devOr.length > 0) {
        device = await Device.findOne({ tenantId, $or: devOr }).lean();
      }
    }

    if (!ontRow && device) {
      const devMac = String(device.macAddress || '').replace(/[^a-fA-F0-9]/g, '').toUpperCase();
      const devSn = String(device.serialNumber || '').toUpperCase();
      ontRow =
        inventory.rows.find(
          (r) =>
            (devMac && String(r.macAddress || '').replace(/[^a-fA-F0-9]/g, '').toUpperCase() === devMac) ||
            (devSn && String(r.serialNumber || '').toUpperCase() === devSn)
        ) || null;
    }

    let outstandingAmount = 0;
    if (customer?._id) {
      const unpaid = await Invoice.find({
        tenantId,
        customerId: customer._id,
        status: { $in: ['ISSUED', 'PENDING'] },
      })
        .select('totalPayable')
        .lean();
      outstandingAmount = unpaid.reduce((acc, inv: any) => acc + Number(inv.totalPayable || 0), 0);
      if (outstandingAmount === 0 && customer.servicePlan?.billingStatus === 'overdue') {
        outstandingAmount = Number(customer.servicePlan?.monthlyFee || 0);
      }
    }

    const addrParts = customer?.address
      ? [
          customer.address.door,
          customer.address.building,
          customer.address.street,
          customer.address.area,
          customer.address.city,
          customer.address.state,
          customer.address.pincode,
        ].filter((x: any) => Boolean(x && String(x).trim()))
      : [];

    const wanList: any[] = Array.isArray(device?.wanProfiles) ? device.wanProfiles : [];
    const scoreWanProfile = (w: any): number => {
      const isPpp = w?.connectionType === 'PPPoE' || w?.linkMode === 'PPP';
      const hasUser = Boolean(String(w?.pppoeUsername || '').trim());
      const svc = `${w?.serviceType || ''} ${w?.name || ''}`;
      const isInternet = w?.serviceUsage?.internet === true || /internet/i.test(svc);
      const isMgmtOnly = /tr069|mgmt|voip|voice|iptv/i.test(svc) && !isInternet;
      const isConnected = /connected/i.test(String(w?.status || '')) && !/dis/i.test(String(w?.status || ''));
      return (
        (isInternet ? 100 : isMgmtOnly ? 0 : 40) +
        (isPpp ? 60 : 0) +
        (hasUser ? 50 : 0) +
        (isConnected ? 30 : 0) +
        (Number(w?.vlanId) > 0 ? 10 : 0)
      );
    };
    const sortedWans = [...wanList].sort((a, b) => scoreWanProfile(b) - scoreWanProfile(a));
    const activeWan = sortedWans[0] || null;
    const bestPppProfile = sortedWans.find(
      (w: any) => (w?.connectionType === 'PPPoE' || w?.linkMode === 'PPP') && String(w?.pppoeUsername || '').trim()
    ) || sortedWans.find((w: any) => w?.connectionType === 'PPPoE' || w?.linkMode === 'PPP') || null;

    const vlanId =
      (bestPppProfile?.vlanId && Number(bestPppProfile.vlanId) > 0 ? Number(bestPppProfile.vlanId) : null) ??
      (activeWan?.vlanId && Number(activeWan.vlanId) > 0 ? Number(activeWan.vlanId) : null) ??
      (device?.wanVlan && Number(device.wanVlan) > 0 ? Number(device.wanVlan) : null) ??
      // Only when the router has not told us
      (customer?.wanConfig?.vlanId && customer.wanConfig.vlanId > 0 ? customer.wanConfig.vlanId : null);

    const clientsList = Array.isArray(device?.connectedClients)
      ? device.connectedClients.filter((c: any) => c.connected !== false)
      : [];

    const timestampCandidates = [
      device?.lastInform ? new Date(device.lastInform).getTime() : 0,
      device?.lastParameterSyncAt ? new Date(device.lastParameterSyncAt).getTime() : 0,
      ontRow?.lastPollTime ? new Date(ontRow.lastPollTime).getTime() : 0,
    ].filter((ts) => Number.isFinite(ts) && ts > 0);
    const lastReportingTime = timestampCandidates.length
      ? new Date(Math.max(...timestampCandidates)).toISOString()
      : null;

    const resolvedPppoeUser =
      bestPppProfile?.pppoeUsername ||
      activeWan?.pppoeUsername ||
      customer?.wanConfig?.pppoeUsername ||
      device?.pppoeUsername ||
      ontRow?.pppoeUsername ||
      null;

    const plan = customer?.servicePlan;
    const bandwidthLabel = plan
      ? `Upto ${plan.downloadSpeedMbps ?? 0} Mbps Down / ${plan.uploadSpeedMbps ?? 0} Mbps Up • ${
          plan.dataLimitGb && plan.dataLimitGb > 0 ? `${plan.dataLimitGb} GB` : 'Unlimited'
        }`
      : null;

    return res.json({
      success: true,
      general: {
        customerId: customer?._id ? String(customer._id) : null,
        fullName: customer?.fullName || ontRow?.customerName || ontRow?.ontName || 'Unmatched ONT',
        address: addrParts.length ? addrParts.join(', ') : null,
        phone: customer?.phone || null,
        telephone: customer?.accountNumber || customer?.serviceId || customer?.phone || ontRow?.serialNumber || null,
        bbUserId: resolvedPppoeUser,
        status: customer?.status || (ontRow?.status === 'online' ? 'active' : 'inactive'),
        billingStatus: plan?.billingStatus || null,
        outstandingAmount: customer ? Number(outstandingAmount.toFixed(2)) : null,
        staticIp: customer?.wanConfig?.staticIp || null,
        planName: plan?.name || null,
        monthlyFee: plan?.monthlyFee ?? null,
        bandwidth: bandwidthLabel,
        vlanId,
        lastReportingTime,
      },
      olt: {
        networkName: (tenant as any)?.displayName || (tenant as any)?.name || null,
        oltName: ontRow?.oltName || null,
        port: ontRow ? `${ontRow.oltName} (${ontRow.vendor || ontRow.oltVendor || 'OLT'})` : null,
        targetId: ontRow?.targetId || null,
        ontId: ontRow?.ontId ?? null,
        ontMac: ontRow?.macAddress || device?.macAddress || null,
        serialNumber: ontRow?.serialNumber || device?.serialNumber || null,
        vlanId,
        status:
          ontRow?.status === 'los' || ontRow?.status === 'dying_gasp'
            ? ontRow.status
            : ontRow?.status === 'online' ||
                (device?.status === 'online' &&
                  device?.lastInform &&
                  Date.now() - new Date(device.lastInform).getTime() <= 15 * 60 * 1000)
            ? 'online'
            : ontRow?.status || device?.status || 'offline',
        ponPort: ontRow?.ponPort || null,
        distanceMeters: ontRow?.distanceMeters ?? null,
        ontTxPowerDbm: ontRow?.ontTxPowerDbm ?? device?.currentTxPowerDbm ?? null,
        ontRxPowerDbm: ontRow?.ontRxPowerDbm ?? device?.currentRxPowerDbm ?? null,
        oltRxPowerDbm: ontRow?.oltRxPowerDbm ?? null,
        oltTxPowerDbm: ontRow?.oltTxPowerDbm ?? null,
        opticalTempC: ontRow?.opticalTempC ?? device?.temperatureC ?? null,
        opticalVoltageV: ontRow?.opticalVoltageV ?? null,
        laserBiasMa: ontRow?.laserBiasMa ?? null,
        healthBucket: ontRow?.healthBucket || null,
        lastPollTime: ontRow?.lastPollTime || null,
      },
      internetAndWifi: {
        connected: Boolean(device?.status === 'online' || ontRow?.status === 'online'),
        sessionUptimeSeconds: device?.uptimeSeconds ?? null,
        wanIp: bestPppProfile?.ipAddress || activeWan?.ipAddress || device?.externalIpAddress || device?.ipAddress || null,
        pppoeUsername: resolvedPppoeUser,
        wanStatus: bestPppProfile?.status || activeWan?.status || (device?.status === 'online' ? 'Connected' : 'Disconnected'),
        wanConnectionType: bestPppProfile?.connectionType || activeWan?.connectionType || (resolvedPppoeUser ? 'PPPoE' : null),
        wanVlanId: vlanId,
        lastReportingTime,
        deviceLastInform: device?.lastInform || null,
        lastParameterSyncAt: device?.lastParameterSyncAt || null,
        oltLastPollTime: ontRow?.lastPollTime || null,
        pppProfiles: sortedWans.slice(0, 6).map((w: any) => ({
          name: w.name || null,
          connectionType: w.connectionType || null,
          serviceType: w.serviceType || null,
          mode: w.mode || null,
          pppoeUsername: w.pppoeUsername || null,
          hasPassword: Boolean(w.pppoePasswordEncrypted),
          ipAddress: w.ipAddress || null,
          gateway: w.gateway || null,
          vlanId: w.vlanId ?? null,
          status: w.status || null,
        })),
        rxMbps: ontRow?.rxMbps ?? null,
        txMbps: ontRow?.txMbps ?? null,
        wifi24Ssid: device?.wifi24?.ssid || null,
        wifi24Enabled: device?.wifi24?.enabled ?? null,
        wifi5gSsid: device?.wifi5g?.ssid || null,
        wifi5gEnabled: device?.wifi5g?.enabled ?? null,
        wifiConnected: Boolean(
          (device?.status === 'online' || ontRow?.status === 'online') &&
            (device?.wifi24?.enabled || device?.wifi5g?.enabled || clientsList.some((c: any) => /gh/i.test(c.interfaceType || '')))
        ),
        connectedClientsCount: clientsList.length,
        connectedClients: clientsList.slice(0, 12).map((c: any) => ({
          hostname: c.hostname || c.mac,
          mac: c.mac,
          ip: c.ip,
          interfaceType: c.interfaceType,
          signalDbm: c.signalDbm ?? null,
        })),
      },
    });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err?.message || 'Broadband lookup failed' });
  }
});

/**
 * Dedicated ONT Detailed Profile + Historical Optical Series (1h / 6h / 24h / 7d / 30d)
 */
nocRouter.get('/onts/:targetId/:ponPort/:onuIndex', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const tenantId = new Types.ObjectId(req.tenantId);
    const targetId = decodeURIComponent(req.params.targetId);
    const ponPort = decodeURIComponent(req.params.ponPort);
    const onuIndex = decodeURIComponent(req.params.onuIndex);
    const range = String(req.query.range || '24h');

    const hours =
      range === '1h' ? 1 : range === '6h' ? 6 : range === '7d' ? 168 : range === '30d' ? 720 : 24;
    const since = new Date(Date.now() - hours * 3600 * 1000);

    const { rows } = await NocService.buildCompleteOntInventory(tenantId, targetId);
    const ont = rows.find(
      (r) => r.ponPort.toUpperCase() === ponPort.toUpperCase() && String(r.ontId) === String(onuIndex)
    );
    if (!ont) {
      return res.status(404).json({ success: false, error: 'ONT record not found' });
    }

    const [opticalHistory, eventHistory, tr069Device, customer] = await Promise.all([
      NocOpticalReading.find({
        tenantId,
        targetId: new Types.ObjectId(targetId),
        ponPort: new RegExp(`^${ponPort.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'i'),
        onuIndex: String(onuIndex),
        timestamp: { $gte: since },
      })
        .sort({ timestamp: -1 })
        .limit(500)
        .lean()
        .then((rows) => rows.reverse()),
      NocOntEventLog.find({
        tenantId,
        targetId: new Types.ObjectId(targetId),
        ponPort: new RegExp(`^${ponPort.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'i'),
        onuIndex: String(onuIndex),
      })
        .sort({ timestamp: -1 })
        .limit(100)
        .lean(),
      ont.tr069DeviceId ? Device.findById(ont.tr069DeviceId).lean() : Promise.resolve(null),
      ont.customerId ? Customer.findById(ont.customerId).select('-wanConfig.pppoePasswordEncrypted').lean() : Promise.resolve(null),
    ]);

    res.json({
      success: true,
      ont,
      customer,
      tr069Network: tr069Device
        ? {
            deviceId: (tr069Device as any)._id,
            serialNumber: (tr069Device as any).serialNumber,
            manufacturer: (tr069Device as any).manufacturer,
            modelName: (tr069Device as any).modelName,
            hardwareVersion: (tr069Device as any).hardwareVersion,
            softwareVersion: (tr069Device as any).softwareVersion,
            uptimeSeconds: (tr069Device as any).uptimeSeconds,
            ipAddress: (tr069Device as any).ipAddress,
            wanVlan: (tr069Device as any).wanVlan,
            pppoeUsername: (tr069Device as any).pppoeUsername,
            wanProfiles: ((tr069Device as any).wanProfiles || []).map((w: any) => ({
              name: w.name,
              connectionType: w.connectionType,
              vlanId: w.vlanId,
              ipAddress: w.ipAddress,
              status: w.status,
              pppoeUsername: w.pppoeUsername,
            })),
            wifi24: (tr069Device as any).wifi24
              ? { ssid: (tr069Device as any).wifi24.ssid, enabled: (tr069Device as any).wifi24.enabled, channel: (tr069Device as any).wifi24.channel }
              : null,
            wifi5g: (tr069Device as any).wifi5g
              ? { ssid: (tr069Device as any).wifi5g.ssid, enabled: (tr069Device as any).wifi5g.enabled, channel: (tr069Device as any).wifi5g.channel }
              : null,
            connectedClientsCount: ((tr069Device as any).connectedClients || []).length,
          }
        : null,
      opticalHistory,
      eventHistory: eventHistory.map((ev: any) => ({
        ...ev,
        message: ev.details || ev.message || `${ev.eventType || 'EVENT'} (${ev.previousValue ?? ''} → ${ev.currentValue ?? ''})`.trim(),
      })),
      range,
    });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err?.message || 'Failed to load ONT profile' });
  }
});

/**
 * Alerts & Configurable Optical Thresholds
 */
nocRouter.get('/alerts', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const tenantId = new Types.ObjectId(req.tenantId);
    const filter: any = { tenantId };
    if (req.query.severity && req.query.severity !== 'all') filter.severity = String(req.query.severity);
    if (req.query.eventType && req.query.eventType !== 'all') filter.eventType = String(req.query.eventType);
    if (req.query.acknowledged === 'false') filter.acknowledged = false;
    else if (req.query.acknowledged === 'true') filter.acknowledged = true;
    const alerts = await SnmpTrapLog.find(filter).sort({ createdAt: -1 }).limit(200).lean();
    res.json({ success: true, alerts });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err?.message || 'Failed to fetch alerts' });
  }
});

nocRouter.post('/alerts/:alarmId/acknowledge', requireRole(DESK_ROLES), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const tenantId = new Types.ObjectId(req.tenantId);
    const alarm = await SnmpTrapLog.findOneAndUpdate(
      { _id: req.params.alarmId, tenantId },
      { $set: { acknowledged: true, acknowledgedAt: new Date() } },
      { new: true }
    );
    if (!alarm) return res.status(404).json({ success: false, error: 'Alert not found' });
    res.json({ success: true, alarm });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err?.message || 'Acknowledge failed' });
  }
});

nocRouter.get('/thresholds', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const tenantId = new Types.ObjectId(req.tenantId);
    const list = await NocThresholdConfig.find({ tenantId }).sort({ technology: 1 }).lean();
    res.json({
      success: true,
      thresholds: list,
      defaults: {
        EPON: await NocService.resolveThresholds(tenantId, 'ALL', 'EPON'),
        GPON: await NocService.resolveThresholds(tenantId, 'ALL', 'GPON'),
      },
    });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err?.message || 'Failed to load thresholds' });
  }
});

nocRouter.put('/thresholds', requireRole(WRITE_ROLES), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const tenantId = new Types.ObjectId(req.tenantId);
    const b = req.body || {};
    const vendor = String(b.vendor || 'ALL').toUpperCase();
    const technology = ['EPON', 'GPON', 'XGPON', 'ALL'].includes(b.technology) ? b.technology : 'EPON';
    const doc = await NocThresholdConfig.findOneAndUpdate(
      { tenantId, vendor, technology },
      {
        $set: {
          name: b.name || `${vendor} ${technology} Optical Policy`,
          normalMinDbm: Number(b.normalMinDbm ?? -23.0),
          warningMinDbm: Number(b.warningMinDbm ?? -25.0),
          criticalMaxDbm: Number(b.criticalMaxDbm ?? -25.0),
          overpowerMaxDbm: Number(b.overpowerMaxDbm ?? -8.0),
          suddenDropDeltaDb: Number(b.suddenDropDeltaDb ?? 5.0),
          highTempC: Number(b.highTempC ?? 70),
          enabled: b.enabled !== false,
        },
      },
      { upsert: true, new: true }
    );
    res.json({ success: true, threshold: doc });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err?.message || 'Failed to save optical thresholds' });
  }
});

/**
 * Vendor Profiles, Collection Logs & Scheduler Config
 */
nocRouter.get('/vendors', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const profiles = await NocService.getVendorProfiles(req.tenantId!);
    res.json({ success: true, ...profiles });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err?.message || 'Failed to load vendor profiles' });
  }
});

nocRouter.post('/vendors', requireRole(WRITE_ROLES), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const tenantId = new Types.ObjectId(req.tenantId);
    const b = req.body || {};
    const doc = await NocVendorProfile.create({
      tenantId,
      vendor: String(b.vendor || 'CUSTOM').toUpperCase(),
      modelPattern: String(b.modelPattern || 'Generic').trim(),
      technology: ['EPON', 'GPON', 'XGPON'].includes(b.technology) ? b.technology : 'EPON',
      enterpriseRootOid: String(b.enterpriseRootOid || '1.3.6.1.4.1').trim(),
      oidMap: b.oidMap || {},
      sshReadCommands: Array.isArray(b.sshReadCommands) ? b.sshReadCommands : [],
      verifiedTested: Boolean(b.verifiedTested),
      notes: b.notes || '',
    });
    res.status(201).json({ success: true, profile: doc });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err?.message || 'Failed to save custom vendor profile' });
  }
});

nocRouter.get('/scheduler', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const scheduler = await NocService.getOrCreateScheduler(req.tenantId!);
    res.json({ success: true, scheduler });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err?.message || 'Failed to load scheduler config' });
  }
});

nocRouter.put('/scheduler', requireRole(WRITE_ROLES), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const tenantId = new Types.ObjectId(req.tenantId);
    const b = req.body || {};
    const cfg = await NocService.getOrCreateScheduler(tenantId);
    if (b.oltHealthIntervalSec !== undefined) cfg.oltHealthIntervalSec = Math.max(15, Number(b.oltHealthIntervalSec));
    if (b.ponHealthIntervalSec !== undefined) cfg.ponHealthIntervalSec = Math.max(30, Number(b.ponHealthIntervalSec));
    if (b.ontStatusIntervalSec !== undefined) cfg.ontStatusIntervalSec = Math.max(30, Number(b.ontStatusIntervalSec));
    if (b.opticalIntervalSec !== undefined) cfg.opticalIntervalSec = Math.max(60, Number(b.opticalIntervalSec));
    if (b.maxConcurrentPerOlt !== undefined) cfg.maxConcurrentPerOlt = Math.min(4, Math.max(1, Number(b.maxConcurrentPerOlt)));
    if (b.retryMaxAttempts !== undefined) cfg.retryMaxAttempts = Math.min(5, Math.max(0, Number(b.retryMaxAttempts)));
    if (typeof b.enabled === 'boolean') cfg.enabled = b.enabled;
    await cfg.save();
    res.json({ success: true, scheduler: cfg });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err?.message || 'Failed to update scheduler config' });
  }
});

nocRouter.get('/collection-logs', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const tenantId = new Types.ObjectId(req.tenantId);
    const filter: any = { tenantId };
    if (req.query.targetId) filter.targetId = req.query.targetId;
    if (req.query.status) filter.status = String(req.query.status).toUpperCase();
    const logs = await NocCollectionLog.find(filter).sort({ timestamp: -1 }).limit(150).lean();
    res.json({ success: true, logs });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err?.message || 'Failed to load collection logs' });
  }
});

nocRouter.get('/history', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const tenantId = new Types.ObjectId(req.tenantId);
    const range = String(req.query.range || '24h');
    const rangeMs: Record<string, number> = {
      '1h': 3600 * 1000,
      '6h': 6 * 3600 * 1000,
      '24h': 24 * 3600 * 1000,
      '7d': 7 * 24 * 3600 * 1000,
      '30d': 30 * 24 * 3600 * 1000,
    };
    const since = new Date(Date.now() - (rangeMs[range] || rangeMs['24h']));
    const baseFilter: any = { tenantId, timestamp: { $gte: since } };
    if (req.query.targetId) baseFilter.targetId = req.query.targetId;
    if (req.query.ponPort) baseFilter.ponPort = String(req.query.ponPort);

    const [healthHistory, opticalHistory, events] = await Promise.all([
      NocHealthHistory.find({ tenantId, timestamp: { $gte: since }, ...(req.query.targetId ? { targetId: req.query.targetId } : {}) })
        .sort({ timestamp: -1 })
        .limit(300)
        .lean()
        .then((rows) => rows.reverse()),
      NocOpticalReading.find(baseFilter).sort({ timestamp: -1 }).limit(300).lean(),
      NocOntEventLog.find(baseFilter).sort({ timestamp: -1 }).limit(200).lean(),
    ]);

    res.json({
      success: true,
      range,
      healthHistory,
      opticalHistory: opticalHistory.reverse(),
      events: events.map((ev: any) => ({
        ...ev,
        message: ev.details || ev.message || `${ev.eventType || 'EVENT'} (${ev.previousValue ?? ''} → ${ev.currentValue ?? ''})`.trim(),
      })),
    });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err?.message || 'Failed to load historical reports' });
  }
});

/**
 * Multi-Sheet Excel (.xlsx) Export System
 */
nocRouter.get('/export/excel', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const tenantId = new Types.ObjectId(req.tenantId);
    const reportType = (String(req.query.reportType || 'complete') as NocExcelReportType);
    const { buffer, filename } = await NocExcelService.generateWorkbook(tenantId, {
      reportType,
      targetId: req.query.targetId ? String(req.query.targetId) : undefined,
      ponPort: req.query.ponPort ? String(req.query.ponPort) : undefined,
      status: req.query.status ? String(req.query.status) : undefined,
      vendor: req.query.vendor ? String(req.query.vendor) : undefined,
      search: req.query.search ? String(req.query.search) : undefined,
    });
    res.setHeader(
      'Content-Type',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    );
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.send(buffer);
  } catch (err: any) {
    res.status(500).json({ success: false, error: err?.message || 'Excel export failed' });
  }
});
