import { FiberNetwork, boxOfCustomer } from '../services/fiberNetwork.js';
import crypto from 'crypto';
import { Router, Response, NextFunction } from 'express';
import { Types } from 'mongoose';
import { authenticateToken } from '../middleware/auth.js';
import { requireTenant, AuthenticatedRequest } from '../middleware/tenantIsolation.js';
import { requireRole, STAFF_ROLES } from '../middleware/rbac.js';
import { UserRole } from '../models/User.js';
import { SnmpTarget, SnmpTrapLog } from '../models/SnmpTarget.js';
import { SnmpService, classifyOltPort, summarizeTargetPorts } from '../services/snmpService.js';
import { OLT } from '../models/FiberTopology.js';
import { Tenant } from '../models/Tenant.js';
import { Device } from '../models/Device.js';
import { Customer } from '../models/Customer.js';

export const snmpRouter = Router();

/**
 * Unauthenticated (token-authenticated via unique per-target `x-agent-token`)
 * Push endpoint for Private-LAN Read-Only Local SNMP Agents behind NAT/firewall.
 * MUST be registered BEFORE `authenticateToken`.
 */
snmpRouter.post('/agent-ingest', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const token = String(req.headers['x-agent-token'] || req.body?.agentToken || '').trim();
    if (!token || token.length < 16) {
      return res.status(401).json({ success: false, error: 'Missing or invalid x-agent-token' });
    }

    const target = await SnmpTarget.findOne({ agentToken: token, enabled: true });
    if (!target) {
      return res.status(401).json({ success: false, error: 'Unknown or disabled SNMP agent token' });
    }

    const tenant = await Tenant.findById(target.tenantId).select('status featureEntitlements').lean();
    if (!tenant || tenant.status === 'suspended' || tenant.featureEntitlements?.snmpNms === false) {
      return res.status(403).json({ success: false, error: 'Tenant SNMP NMS entitlement inactive' });
    }

    const updated = await SnmpService.ingestAndCorrelate(
      target,
      {
        systemSummary: req.body?.systemSummary,
        interfaces: Array.isArray(req.body?.interfaces) ? req.body.interfaces : [],
        onuOpticalSnapshot: Array.isArray(req.body?.onuOpticalSnapshot) ? req.body.onuOpticalSnapshot : [],
        pollDurationMs: typeof req.body?.pollDurationMs === 'number' ? req.body.pollDurationMs : undefined,
      },
      true
    );

    return res.json({
      success: true,
      targetId: updated._id,
      status: updated.status,
      interfacesCount: updated.interfaces?.length || 0,
      lastPolledAt: updated.lastPolledAt,
    });
  } catch (error: any) {
    return res.status(500).json({ success: false, error: error?.message || 'Agent ingest failed' });
  }
});

// All remaining SNMP NMS routes require single-login JWT + strict multi-tenant context
snmpRouter.use(authenticateToken);
snmpRouter.use(requireRole(STAFF_ROLES));
snmpRouter.use(requireTenant);

// Enforce Subscription Plan Entitlement (default true unless explicitly disabled on plan)
snmpRouter.use((req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  if (req.tenant?.featureEntitlements?.snmpNms === false) {
    return res.status(403).json({
      success: false,
      error: 'SNMP & OLT Monitoring module is not enabled on your current subscription plan.',
    });
  }
  next();
});

const WRITE_ROLES: UserRole[] = ['operator_admin', 'noc_operator'];
const DESK_ROLES: UserRole[] = [...WRITE_ROLES, 'support_agent'];

/**
 * GET /api/v1/snmp/olts
 * List tenant OLTs from Fiber Topology so operator can bind SNMP targets to OLT inventory.
 */
snmpRouter.get('/olts', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const tenantId = new Types.ObjectId(req.tenantId);
    const olts = await OLT.find({ tenantId })
      .select('name vendor model ipAddress totalPonPorts status location')
      .sort({ name: 1 })
      .lean();
    res.json({ success: true, olts });
  } catch (error: any) {
    res.status(500).json({ success: false, error: error?.message || 'Failed to load tenant OLTs' });
  }
});

/**
 * GET /api/v1/snmp/targets
 * List all tenant-scoped SNMP Read-Only targets + aggregated KPI summary.
 */
snmpRouter.get('/targets', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const tenantId = new Types.ObjectId(req.tenantId);
    const targets = await SnmpTarget.find({ tenantId }).sort({ createdAt: -1 });
    const activeAlarmsCount = await SnmpTrapLog.countDocuments({ tenantId, acknowledged: false });

    let totalRxMbps = 0;
    let totalTxMbps = 0;
    let uplinkRxMbps = 0;
    let uplinkTxMbps = 0;
    let downlinkRxMbps = 0;
    let downlinkTxMbps = 0;
    let uplinksUp = 0;
    let downlinksUp = 0;
    let onlineTargets = 0;
    let offlineTargets = 0;

    const enrichedTargets = targets.map((t) => {
      if (t.status === 'online') onlineTargets += 1;
      else if (t.status === 'offline') offlineTargets += 1;
      for (const inf of t.interfaces || []) {
        totalRxMbps += inf.rxMbps || 0;
        totalTxMbps += inf.txMbps || 0;
      }
      const portBreakdown = summarizeTargetPorts(t);
      uplinkRxMbps += portBreakdown.totals.uplink.rxMbps;
      uplinkTxMbps += portBreakdown.totals.uplink.txMbps;
      downlinkRxMbps += portBreakdown.totals.downlink.rxMbps;
      downlinkTxMbps += portBreakdown.totals.downlink.txMbps;
      uplinksUp += portBreakdown.totals.uplink.up;
      downlinksUp += portBreakdown.totals.downlink.up;
      return {
        ...t.toJSON(),
        portBreakdown,
      };
    });

    res.json({
      success: true,
      targets: enrichedTargets,
      summary: {
        totalTargets: targets.length,
        onlineTargets,
        offlineTargets,
        totalRxMbps: Number(totalRxMbps.toFixed(2)),
        totalTxMbps: Number(totalTxMbps.toFixed(2)),
        uplinkRxMbps: Number(uplinkRxMbps.toFixed(2)),
        uplinkTxMbps: Number(uplinkTxMbps.toFixed(2)),
        downlinkRxMbps: Number(downlinkRxMbps.toFixed(2)),
        downlinkTxMbps: Number(downlinkTxMbps.toFixed(2)),
        uplinksUp,
        downlinksUp,
        activeAlarmsCount,
        strictReadOnly: true,
      },
    });
  } catch (error: any) {
    res.status(500).json({ success: false, error: error?.message || 'Failed to fetch SNMP targets' });
  }
});

/**
 * POST /api/v1/snmp/targets/test
 * Fast Read-Only SNMP probe before/during OLT onboarding to diagnose UDP Firewall vs Auth vs Connected.
 */
snmpRouter.post(
  '/targets/test',
  requireRole(WRITE_ROLES),
  async (req: AuthenticatedRequest, res: Response) => {
    try {
      const b = req.body || {};
      if (!b.ipAddress) {
        return res.status(400).json({ success: false, error: 'IP address is required for SNMP test' });
      }
      const result = await SnmpService.testTargetConnection({
        ipAddress: String(b.ipAddress).trim(),
        snmpPort: Number(b.snmpPort || 161),
        snmpVersion: ['v1', 'v2c', 'v3'].includes(b.snmpVersion) ? b.snmpVersion : 'v2c',
        readOnlyCommunity: b.readOnlyCommunity ? String(b.readOnlyCommunity).trim() : 'public',
        v3Username: b.v3Username ? String(b.v3Username).trim() : undefined,
        v3AuthProtocol: b.v3AuthProtocol,
        v3AuthKey: b.v3AuthKey,
        v3PrivProtocol: b.v3PrivProtocol,
        v3PrivKey: b.v3PrivKey,
      });
      res.json(result);
    } catch (error: any) {
      res.status(500).json({ success: false, error: error?.message || 'SNMP connection test failed' });
    }
  }
);

/**
 * POST /api/v1/snmp/targets
 * Register a new Strictly Read-Only SNMP device (OLT / Switch / MikroTik / Router).
 */
snmpRouter.post(
  '/targets',
  requireRole(WRITE_ROLES),
  async (req: AuthenticatedRequest, res: Response) => {
    try {
      const tenantId = new Types.ObjectId(req.tenantId);
      const {
        name,
        deviceRole,
        vendor,
        ipAddress,
        snmpPort,
        collectionMode,
        snmpVersion,
        readOnlyCommunity,
        v3Username,
        v3AuthProtocol,
        v3AuthKey,
        v3PrivProtocol,
        v3PrivKey,
        pollIntervalSeconds,
        locationName,
        oltId,
        lat,
        lng,
      } = req.body || {};

      if (!name || !ipAddress) {
        return res.status(400).json({ success: false, error: 'Device name and IP address are required' });
      }

      const agentToken = crypto.randomBytes(24).toString('hex');
      const created = await SnmpTarget.create({
        tenantId,
        ...(oltId && Types.ObjectId.isValid(oltId) ? { oltId: new Types.ObjectId(oltId) } : {}),
        name: String(name).trim(),
        deviceRole: deviceRole || 'OLT',
        vendor: vendor || 'SYROTECH',
        ipAddress: String(ipAddress).trim(),
        snmpPort: Number(snmpPort || 161),
        collectionMode: collectionMode === 'LOCAL_AGENT' ? 'LOCAL_AGENT' : 'DIRECT_POLL',
        agentToken,
        snmpVersion: ['v1', 'v2c', 'v3'].includes(snmpVersion) ? snmpVersion : 'v2c',
        readOnlyCommunity: String(readOnlyCommunity || 'public').trim(),
        ...(v3Username ? { v3Username: String(v3Username).trim() } : {}),
        ...(v3AuthProtocol ? { v3AuthProtocol } : {}),
        ...(v3AuthKey ? { v3AuthKey } : {}),
        ...(v3PrivProtocol ? { v3PrivProtocol } : {}),
        ...(v3PrivKey ? { v3PrivKey } : {}),
        strictReadOnly: true,
        pollIntervalSeconds: Math.min(3600, Math.max(15, Number(pollIntervalSeconds || 60))),
        enabled: true,
        locationName: locationName ? String(locationName).trim() : undefined,
        ...(typeof lat === 'number' ? { lat } : {}),
        ...(typeof lng === 'number' ? { lng } : {}),
        status: 'pending',
      });

      // Kick off an immediate non-blocking Read-Only poll if DIRECT_POLL
      if (created.collectionMode === 'DIRECT_POLL') {
        SnmpService.pollTargetDirect(created).catch(() => {});
      }

      res.status(201).json({ success: true, target: created.toJSON() });
    } catch (error: any) {
      if (error?.code === 11000) {
        return res.status(409).json({
          success: false,
          error: 'An SNMP target with this IP and port already exists for your tenant.',
        });
      }
      res.status(500).json({ success: false, error: error?.message || 'Failed to create SNMP target' });
    }
  }
);

/**
 * PUT /api/v1/snmp/targets/:id
 * Update Read-Only SNMP target configuration (strictReadOnly cannot be disabled).
 */
snmpRouter.put(
  '/targets/:id',
  requireRole(WRITE_ROLES),
  async (req: AuthenticatedRequest, res: Response) => {
    try {
      const tenantId = new Types.ObjectId(req.tenantId);
      const target = await SnmpTarget.findOne({ _id: req.params.id, tenantId });
      if (!target) {
        return res.status(404).json({ success: false, error: 'SNMP target not found' });
      }

      const b = req.body || {};
      if (b.name !== undefined) target.name = String(b.name).trim();
      if (b.deviceRole !== undefined) target.deviceRole = b.deviceRole;
      if (b.vendor !== undefined) target.vendor = b.vendor;
      if (b.ipAddress !== undefined && String(b.ipAddress).trim() !== target.ipAddress) {
        if (target.sshPassword) {
          return res.status(400).json({
            success: false,
            error: 'This OLT has a saved SSH password. Change its IP address on the OLTs page, where you enter the password again.',
          });
        }
        target.ipAddress = String(b.ipAddress).trim();
      }
      if (b.snmpPort !== undefined) target.snmpPort = Number(b.snmpPort) || 161;
      if (b.collectionMode !== undefined) {
        target.collectionMode = b.collectionMode === 'LOCAL_AGENT' ? 'LOCAL_AGENT' : 'DIRECT_POLL';
      }
      if (b.snmpVersion !== undefined && ['v1', 'v2c', 'v3'].includes(b.snmpVersion)) {
        target.snmpVersion = b.snmpVersion;
      }
      if (b.readOnlyCommunity) target.readOnlyCommunity = String(b.readOnlyCommunity).trim();
      if (b.v3Username !== undefined) target.v3Username = b.v3Username;
      if (b.v3AuthProtocol !== undefined) target.v3AuthProtocol = b.v3AuthProtocol;
      if (b.v3AuthKey) target.v3AuthKey = b.v3AuthKey;
      if (b.v3PrivProtocol !== undefined) target.v3PrivProtocol = b.v3PrivProtocol;
      if (b.v3PrivKey) target.v3PrivKey = b.v3PrivKey;
      if (b.pollIntervalSeconds !== undefined) {
        target.pollIntervalSeconds = Math.min(3600, Math.max(15, Number(b.pollIntervalSeconds) || 60));
      }
      if (typeof b.enabled === 'boolean') target.enabled = b.enabled;
      if (b.locationName !== undefined) target.locationName = b.locationName;
      if (b.oltId && Types.ObjectId.isValid(b.oltId)) target.oltId = new Types.ObjectId(b.oltId);
      if (typeof b.lat === 'number') target.lat = b.lat;
      if (typeof b.lng === 'number') target.lng = b.lng;

      await target.save();
      res.json({ success: true, target: target.toJSON() });
    } catch (error: any) {
      res.status(500).json({ success: false, error: error?.message || 'Failed to update SNMP target' });
    }
  }
);

/**
 * PUT /api/v1/snmp/targets/:id/port-roles
 * Stores Uplink / Downlink role tags per interface in ACS database only (zero SNMP writes).
 */
snmpRouter.put(
  '/targets/:id/port-roles',
  requireRole(WRITE_ROLES),
  async (req: AuthenticatedRequest, res: Response) => {
    try {
      const tenantId = new Types.ObjectId(req.tenantId);
      const target = await SnmpTarget.findOne({ _id: req.params.id, tenantId });
      if (!target) {
        return res.status(404).json({ success: false, error: 'SNMP target not found' });
      }
      const incoming = req.body?.portRoleOverrides;
      if (!incoming || typeof incoming !== 'object') {
        return res.status(400).json({ success: false, error: 'portRoleOverrides object is required' });
      }

      const cleanOverrides: Record<string, 'uplink' | 'downlink'> = {
        ...(target.portRoleOverrides || {}),
      };
      for (const [k, v] of Object.entries(incoming)) {
        if (v === 'uplink' || v === 'downlink') {
          cleanOverrides[String(k).trim()] = v;
        }
      }
      target.portRoleOverrides = cleanOverrides;
      target.markModified('portRoleOverrides');

      target.interfaces = (target.interfaces || []).map((inf) => {
        const cls = classifyOltPort(inf.name, inf.alias, inf.descr, cleanOverrides);
        return {
          ...inf,
          isPonPort: cls.isPonPort,
          isUplink: cls.isUplink,
          portMedia: cls.portMedia,
          portRole: cls.portRole,
        };
      });

      await target.save();
      res.json({
        success: true,
        target: {
          ...target.toJSON(),
          portBreakdown: summarizeTargetPorts(target),
        },
      });
    } catch (error: any) {
      res.status(500).json({ success: false, error: error?.message || 'Failed to update port roles' });
    }
  }
);

/**
 * DELETE /api/v1/snmp/targets/:id
 */
snmpRouter.delete(
  '/targets/:id',
  requireRole(WRITE_ROLES),
  async (req: AuthenticatedRequest, res: Response) => {
    try {
      const tenantId = new Types.ObjectId(req.tenantId);
      const deleted = await SnmpTarget.findOneAndDelete({ _id: req.params.id, tenantId });
      if (!deleted) {
        return res.status(404).json({ success: false, error: 'SNMP target not found' });
      }
      res.json({ success: true, deletedId: deleted._id });
    } catch (error: any) {
      res.status(500).json({ success: false, error: error?.message || 'Failed to delete SNMP target' });
    }
  }
);

/**
 * POST /api/v1/snmp/targets/:id/poll
 * Trigger an immediate Read-Only SNMP GET/SUBTREE poll.
 */
snmpRouter.post('/targets/:id/poll', requireRole(DESK_ROLES), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const tenantId = new Types.ObjectId(req.tenantId);
    const target = await SnmpTarget.findOne({ _id: req.params.id, tenantId });
    if (!target) {
      return res.status(404).json({ success: false, error: 'SNMP target not found' });
    }

    if (target.collectionMode === 'LOCAL_AGENT') {
      return res.json({
        success: true,
        mode: 'LOCAL_AGENT',
        message: 'Target uses a Private-LAN Local Agent. Ensure your local collector script is running.',
        target: target.toJSON(),
      });
    }

    const result = await SnmpService.pollTargetDirect(target);
    res.json({
      success: result.success,
      error: result.error,
      target: {
        ...result.target.toJSON(),
        portBreakdown: summarizeTargetPorts(result.target),
      },
    });
  } catch (error: any) {
    res.status(500).json({ success: false, error: error?.message || 'SNMP poll failed' });
  }
});

/**
 * POST /api/v1/snmp/targets/:id/live-traffic
 * High-frequency Read-Only interface byte counter poll (~250ms) for real-time dynamic UI streaming.
 */
snmpRouter.post('/targets/:id/live-traffic', requireRole(DESK_ROLES), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const tenantId = new Types.ObjectId(req.tenantId);
    const target = await SnmpTarget.findOne({ _id: req.params.id, tenantId });
    if (!target) {
      return res.status(404).json({ success: false, error: 'SNMP target not found' });
    }
    const result = await SnmpService.pollTargetLiveTraffic(target);
    res.json({
      success: result.success,
      error: result.error,
      target: {
        ...result.target.toJSON(),
        portBreakdown: summarizeTargetPorts(result.target),
      },
    });
  } catch (error: any) {
    res.status(500).json({ success: false, error: error?.message || 'Live traffic poll failed' });
  }
});

/**
 * GET /api/v1/snmp/targets/:id/oid-walk?oid=1.3.6.1.4.1.37950
 * Strictly Read-Only live MIB/OID subtree probe for inspecting OLT vendor tables.
 */
snmpRouter.get('/targets/:id/oid-walk', requireRole(WRITE_ROLES), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const tenantId = new Types.ObjectId(req.tenantId);
    const target = await SnmpTarget.findOne({ _id: req.params.id, tenantId });
    if (!target) {
      return res.status(404).json({ success: false, error: 'SNMP target not found' });
    }
    if (target.collectionMode === 'LOCAL_AGENT') {
      return res.status(400).json({ success: false, error: 'Direct OID walk requires DIRECT_POLL mode.' });
    }
    const oid = String(req.query.oid || '1.3.6.1.4.1.37950').trim();
    const maxRows = Math.min(200, Math.max(10, Number(req.query.limit || 120)));
    const result = await SnmpService.probeOidSubtree(target, oid, maxRows);
    res.json(result);
  } catch (error: any) {
    res.status(500).json({ success: false, error: error?.message || 'OID probe failed' });
  }
});

/**
 * GET /api/v1/snmp/targets/:id/discover
 * Phase-2 Complete OLT SNMP Discovery Dump (sysDescr, sysObjectID, Enterprise MIBs, MAC & EPON tables).
 */
snmpRouter.get('/targets/:id/discover', requireRole(WRITE_ROLES), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const tenantId = new Types.ObjectId(req.tenantId);
    const target = await SnmpTarget.findOne({ _id: req.params.id, tenantId });
    if (!target) {
      return res.status(404).json({ success: false, error: 'SNMP target not found' });
    }
    if (target.collectionMode === 'LOCAL_AGENT') {
      return res.status(400).json({ success: false, error: 'Complete discovery requires DIRECT_POLL mode.' });
    }
    const result = await SnmpService.discoverOltComplete(target);
    res.json(result);
  } catch (error: any) {
    res.status(500).json({ success: false, error: error?.message || 'Complete OLT discovery failed' });
  }
});

/**
 * GET /api/v1/snmp/targets/:id/onu-fleet
 * Returns dynamic PON Ports + ONU Fleet enriched with TR-069 Device & Customer Fiber GIS metadata (strictly Read-Only).
 */
snmpRouter.get('/targets/:id/onu-fleet', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const tenantId = new Types.ObjectId(req.tenantId);
    const target = await SnmpTarget.findOne({ _id: req.params.id, tenantId });
    if (!target) {
      return res.status(404).json({ success: false, error: 'SNMP target not found' });
    }

    const interfaces = target.interfaces || [];
    const rawOnus = target.onuOpticalSnapshot || [];

    // Fetch tenant TR-069 Devices & Customers for Read-Only optical/customer correlation
    const [devices, customers] = await Promise.all([
      Device.find({ tenantId })
        .select('_id serialNumber macAddress status opticalStatus currentRxPowerDbm currentTxPowerDbm ponPort oltName customerId')
        .lean(),
      Customer.find({ tenantId })
        .select('_id fullName phone accountNumber address fiberDropInfo gpsCoordinates')
        .lean(),
    ]);

    const custById = new Map<string, any>(customers.map((c: any) => [String(c._id), c]));
    const network = await FiberNetwork.load(tenantId);
    const placeOnMap = (customer: any) => {
      const box = customer && network.nodes.get(boxOfCustomer(customer));
      if (!box) return null;
      const splitter = network.pathUp(String(box._id)).steps.map((step) => step.node).find((n: any) => /SPLITTER/.test(n.nodeType));
      return { box: box.name || box.nodeCode, splitter: splitter?.name || splitter?.nodeCode || null, colour: null };
    };
    const normMac = (v?: string) => String(v || '').replace(/[^a-fA-F0-9]/g, '').toUpperCase();

    const devBySerial = new Map<string, any>();
    const devByMac = new Map<string, any>();
    for (const rawDev of devices) {
      const dev = rawDev as any;
      if (dev.serialNumber) devBySerial.set(String(dev.serialNumber).toUpperCase(), dev);
      if (dev.macAddress) devByMac.set(normMac(dev.macAddress), dev);
    }

    const ponPorts = interfaces
      .filter((i) => i.isPonPort && !/onu\d+|ont\d+/i.test(i.name || ''))
      .map((i) => ({
        ifIndex: i.ifIndex,
        name: i.name,
        descr: i.descr,
        operStatus: i.operStatus,
        speedMbps: i.speedMbps,
        rxMbps: i.rxMbps,
        txMbps: i.txMbps,
        rxErrors: i.rxErrors,
        txErrors: i.txErrors,
        activeOnuCount: i.activeOnuCount ?? 0,
        totalOnuCount: i.totalOnuCount ?? 0,
      }))
      .sort((a, b) => a.ifIndex - b.ifIndex);

    const onuIfByKey = new Map<string, any>();
    for (const inf of interfaces) {
      const m = (inf.name || '').match(/^(epon|gpon|xgpon)0?(\d+)[/:_]?onu0?(\d+)$/i);
      if (m) {
        const key = `${m[1].toUpperCase()}0/${m[2]}#${parseInt(m[3], 10)}`;
        onuIfByKey.set(key, inf);
      }
    }

    const isEponTech =
      /epon|v1600d/i.test(target.systemSummary?.sysDescr || '') ||
      ponPorts.some((p) => /^epon/i.test(p.name));
    const critThreshold = isEponTech ? -25.0 : -28.0;

    const onuFleet = rawOnus
      .map((o) => {
        const key = `${(o.ponPort || 'PON-1').toUpperCase()}#${parseInt(String(o.onuIndex || '0'), 10) || o.onuIndex}`;
        const vIf = onuIfByKey.get(key);
        const snUpper = String(o.serialNumber || '').toUpperCase();
        const macClean = normMac(o.macAddress);
        const matchedDev = (macClean && devByMac.get(macClean)) || (snUpper && devBySerial.get(snUpper)) || null;
        const matchedCust = matchedDev?.customerId ? custById.get(String(matchedDev.customerId)) : null;

        const rxDbm = o.rxPowerDbm ?? matchedDev?.currentRxPowerDbm ?? null;
        const txDbm = o.txPowerDbm ?? matchedDev?.currentTxPowerDbm ?? null;

        let healthBucket: 'stable' | 'warning' | 'critical' | 'overpowered' | 'offline' = 'offline';
        if (o.status !== 'online' && (!matchedDev || matchedDev.status !== 'online')) {
          healthBucket = 'offline';
        } else if (rxDbm !== null && rxDbm !== undefined) {
          if (rxDbm >= -8.0) healthBucket = 'overpowered';
          else if (rxDbm <= critThreshold) healthBucket = 'critical';
          else if (rxDbm <= -23.0) healthBucket = 'warning';
          else healthBucket = 'stable';
        } else {
          healthBucket = o.status === 'online' ? 'stable' : 'offline';
        }

        return {
          ponPort: o.ponPort,
          onuIndex: o.onuIndex,
          serialNumber: o.serialNumber || matchedDev?.serialNumber || null,
          macAddress: o.macAddress || matchedDev?.macAddress || null,
          status: o.status,
          healthBucket,
          rxPowerDbm: rxDbm,
          txPowerDbm: txDbm,
          opticalTempC: o.opticalTempC ?? null,
          opticalVoltageV: o.opticalVoltageV ?? null,
          laserBiasMa: o.laserBiasMa ?? null,
          distanceMeters: o.distanceMeters ?? null,
          rttTimeQuanta: o.rttTimeQuanta ?? null,
          propagationDelayUs: o.propagationDelayUs ?? null,
          expectedAttenuationDb: o.expectedAttenuationDb ?? null,
          rxMbps: o.rxMbps ?? vIf?.rxMbps ?? 0,
          txMbps: o.txMbps ?? vIf?.txMbps ?? 0,
          inOctets: o.inOctets ?? vIf?.inOctets ?? 0,
          outOctets: o.outOctets ?? vIf?.outOctets ?? 0,
          tr069Linked: Boolean(matchedDev),
          tr069DeviceId: matchedDev ? String(matchedDev._id) : null,
          tr069Status: matchedDev?.status || null,
          customerName: matchedCust?.fullName || null,
          customerPhone: matchedCust?.phone || null,
          accountNumber: matchedCust?.accountNumber || null,
          fatBoxName: placeOnMap(matchedCust)?.box || null,
          splitterName: placeOnMap(matchedCust)?.splitter || null,
          fiberCoreColor: placeOnMap(matchedCust)?.colour || null,
          gpsLat: matchedCust?.gpsCoordinates?.lat ?? null,
          gpsLng: matchedCust?.gpsCoordinates?.lng ?? null,
        };
      })
      .sort((a, b) => {
        if (a.ponPort !== b.ponPort) return a.ponPort.localeCompare(b.ponPort);
        return (Number(a.onuIndex) || 0) - (Number(b.onuIndex) || 0);
      });

    // Ensure PON port counts match enriched fleet accurately
    for (const p of ponPorts) {
      const ponOnus = onuFleet.filter((o) => o.ponPort.toUpperCase() === p.name.toUpperCase());
      if (ponOnus.length > 0) {
        p.totalOnuCount = ponOnus.length;
        p.activeOnuCount = ponOnus.filter((o) => o.status === 'online' || o.tr069Status === 'online').length;
      }
    }

    const fleetSummary = {
      isEponTech,
      critThreshold,
      totalOnus: onuFleet.length,
      onlineOnus: onuFleet.filter((o) => o.healthBucket !== 'offline').length,
      offlineOnus: onuFleet.filter((o) => o.healthBucket === 'offline').length,
      stableCount: onuFleet.filter((o) => o.healthBucket === 'stable').length,
      warningCount: onuFleet.filter((o) => o.healthBucket === 'warning').length,
      criticalCount: onuFleet.filter((o) => o.healthBucket === 'critical').length,
      overpoweredCount: onuFleet.filter((o) => o.healthBucket === 'overpowered').length,
      tr069LinkedCount: onuFleet.filter((o) => o.tr069Linked).length,
      maxDistanceMeters: onuFleet.reduce((m, o) => Math.max(m, o.distanceMeters || 0), 0),
    };

    const portBreakdown = summarizeTargetPorts(target);

    res.json({
      success: true,
      target: target.toJSON(),
      portBreakdown,
      ponPorts,
      onuFleet,
      fleetSummary,
    });
  } catch (error: any) {
    res.status(500).json({ success: false, error: error?.message || 'Failed to build ONU fleet view' });
  }
});

/**
 * GET /api/v1/snmp/targets/:id/agent-script
 * Generates a customized Read-Only Local Network Collector script (.js) for Private-IP OLTs behind NAT.
 */
snmpRouter.get('/targets/:id/agent-script', requireRole(WRITE_ROLES), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const tenantId = new Types.ObjectId(req.tenantId);
    const target = await SnmpTarget.findOne({ _id: req.params.id, tenantId });
    if (!target) {
      return res.status(404).json({ success: false, error: 'SNMP target not found' });
    }

    const proto = (req.headers['x-forwarded-proto'] as string) || req.protocol || 'https';
    const host = (req.headers['x-forwarded-host'] as string) || req.get('host') || 'localhost:3000';
    const baseUrl = String(req.query.baseUrl || `${proto}://${host}`).replace(/\/$/, '');
    const ingestUrl = `${baseUrl}/api/v1/snmp/agent-ingest`;
    const script = SnmpService.generateLocalAgentScript(target, ingestUrl);
    const filename = `snmp-agent-${target._id}.js`;

    if (req.query.download === '1' || req.query.download === 'true') {
      res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
      return res.send(script);
    }

    res.json({
      success: true,
      filename,
      ingestUrl,
      agentToken: target.agentToken,
      script,
    });
  } catch (error: any) {
    res.status(500).json({ success: false, error: error?.message || 'Failed to generate agent script' });
  }
});

/**
 * GET /api/v1/snmp/alarms
 * Lists real-time SNMP Port-Down / Link-Down / LOS / Dying-Gasp / Splitter Outage notifications.
 */
snmpRouter.get('/alarms', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const tenantId = new Types.ObjectId(req.tenantId);
    const filter: Record<string, any> = { tenantId };
    if (req.query.acknowledged === 'false') filter.acknowledged = false;
    else if (req.query.acknowledged === 'true') filter.acknowledged = true;
    if (req.query.targetId && Types.ObjectId.isValid(String(req.query.targetId))) {
      filter.targetId = new Types.ObjectId(String(req.query.targetId));
    }

    const alarms = await SnmpTrapLog.find(filter).sort({ createdAt: -1 }).limit(100).lean();
    res.json({ success: true, alarms });
  } catch (error: any) {
    res.status(500).json({ success: false, error: error?.message || 'Failed to fetch SNMP alarms' });
  }
});

/**
 * POST /api/v1/snmp/alarms/:alarmId/acknowledge
 */
snmpRouter.post('/alarms/:alarmId/acknowledge', requireRole(DESK_ROLES), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const tenantId = new Types.ObjectId(req.tenantId);
    const alarm = await SnmpTrapLog.findOneAndUpdate(
      { _id: req.params.alarmId, tenantId },
      {
        $set: {
          acknowledged: true,
          acknowledgedAt: new Date(),
          ...(req.user?.id && Types.ObjectId.isValid(req.user.id)
            ? { acknowledgedBy: new Types.ObjectId(req.user.id) }
            : {}),
        },
      },
      { new: true }
    );
    if (!alarm) {
      return res.status(404).json({ success: false, error: 'Alarm not found' });
    }
    res.json({ success: true, alarm });
  } catch (error: any) {
    res.status(500).json({ success: false, error: error?.message || 'Failed to acknowledge alarm' });
  }
});

/**
 * GET /api/v1/snmp/fiber-outages
 * Runs & returns tenant-scoped Fiber Mapping Outage Correlation grouped by FAT_BOX / SPLITTER / PON_PORT.
 */
snmpRouter.get('/fiber-outages', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const outages = await SnmpService.correlateFiberSplitterOutages(req.tenantId!);
    res.json({ success: true, outages });
  } catch (error: any) {
    res.status(500).json({ success: false, error: error?.message || 'Fiber outage correlation failed' });
  }
});
