/**
 * Strict Read-Only SNMP & OLT/Switch NMS Service (Multi-Tenant Isolated)
 *
 * Security Guarantees:
 * - Strictly READ-ONLY: Only uses SNMP GET, SUBTREE/WALK, and Trap Listen (UDP 162).
 *   SNMP SET is never imported or invoked anywhere in this module.
 * - Multi-Tenant Isolation: Every target, poll result, alarm, and fiber correlation query
 *   is scoped strictly by `tenantId`.
 * - Dual Collection Modes: Supports direct polling (Public IP / WireGuard VPN) AND
 *   secure HTTPS Local Agent push (`x-agent-token`) for private-IP OLTs behind NAT.
 */

import netSnmp from 'net-snmp';
import { Types } from 'mongoose';
import {
  SnmpTarget,
  SnmpTrapLog,
  ISnmpTarget,
  ISnmpInterfaceSnapshot,
  ISnmpOnuOpticalSnapshot,
  SnmpAlarmEventType,
} from '../models/SnmpTarget.js';
import { OLT, PONPort, FiberNode } from '../models/FiberTopology.js';
import { Customer } from '../models/Customer.js';
import { Device } from '../models/Device.js';
import { Alert, Incident } from '../models/Incident.js';
import { Tenant } from '../models/Tenant.js';

const MIB_OIDS = {
  sysDescr: '1.3.6.1.2.1.1.1.0',
  sysUpTime: '1.3.6.1.2.1.1.3.0',
  sysName: '1.3.6.1.2.1.1.5.0',
  sysLocation: '1.3.6.1.2.1.1.6.0',
  ifTable: '1.3.6.1.2.1.2.2.1',
  ifXTable: '1.3.6.1.2.1.31.1.1.1',
  hrProcessorLoad: '1.3.6.1.2.1.25.3.3.1.2',
  mikrotikTemp: '1.3.6.1.4.1.14988.1.1.3.10.0',
  mikrotikVoltage: '1.3.6.1.4.1.14988.1.1.3.8.0',
};

const TRAP_OIDS = {
  coldStart: '1.3.6.1.6.3.1.1.5.1',
  warmStart: '1.3.6.1.6.3.1.1.5.2',
  linkDown: '1.3.6.1.6.3.1.1.5.3',
  linkUp: '1.3.6.1.6.3.1.1.5.4',
};

function bufferOrValToNumber(val: any): number {
  if (val === null || val === undefined) return 0;
  if (typeof val === 'number') return Number.isFinite(val) ? val : 0;
  if (typeof val === 'bigint') return Number(val);
  if (Buffer.isBuffer(val)) {
    if (val.length === 0) return 0;
    let acc = 0n;
    for (const byte of val) {
      acc = (acc << 8n) + BigInt(byte);
    }
    return Number(acc);
  }
  const n = Number(val);
  return Number.isFinite(n) ? n : 0;
}

function bufferOrValToString(val: any): string {
  if (val === null || val === undefined) return '';
  if (Buffer.isBuffer(val)) return val.toString('utf8').replace(/\0/g, '').trim();
  return String(val).trim();
}

export interface SnmpIngestPayload {
  systemSummary?: {
    sysName?: string;
    sysDescr?: string;
    sysLocation?: string;
    sysUpTimeSeconds?: number;
    cpuPercent?: number | null;
    memoryPercent?: number | null;
    temperatureC?: number | null;
  };
  interfaces?: ISnmpInterfaceSnapshot[];
  onuOpticalSnapshot?: ISnmpOnuOpticalSnapshot[];
  pollDurationMs?: number;
}

export class SnmpService {
  private static pollerTimer: NodeJS.Timeout | null = null;
  private static isPollingCycle = false;
  private static trapReceiver: any = null;
  private static eventEmitter: ((tenantSlug: string, event: string, data: any) => void) | null = null;

  static registerRealtimeEmitter(fn: (tenantSlug: string, event: string, data: any) => void) {
    this.eventEmitter = fn;
  }

  private static async emitTenantEvent(tenantId: Types.ObjectId | string, event: string, data: any) {
    if (!this.eventEmitter) return;
    try {
      const tenant = await Tenant.findById(tenantId).select('slug').lean();
      if (tenant?.slug) {
        this.eventEmitter(tenant.slug, event, data);
      }
    } catch {
      // Non-fatal
    }
  }

  private static createReadOnlySession(target: ISnmpTarget): netSnmp.Session {
    const port = target.snmpPort || 161;
    const baseOpts: netSnmp.SessionOptions = {
      port,
      retries: 1,
      timeout: 3500,
    };

    if (target.snmpVersion === 'v3' && target.v3Username) {
      const authProto =
        target.v3AuthProtocol === 'md5' ? netSnmp.AuthProtocols.md5 : netSnmp.AuthProtocols.sha;
      const privProto =
        target.v3PrivProtocol === 'des' ? netSnmp.PrivProtocols.des : netSnmp.PrivProtocols.aes;
      const level = target.v3PrivKey
        ? netSnmp.SecurityLevel.authPriv
        : target.v3AuthKey
        ? netSnmp.SecurityLevel.authNoPriv
        : netSnmp.SecurityLevel.noAuthNoPriv;

      return netSnmp.createV3Session(
        target.ipAddress,
        {
          name: target.v3Username,
          level,
          ...(target.v3AuthKey ? { authProtocol: authProto, authKey: target.v3AuthKey } : {}),
          ...(target.v3PrivKey ? { privProtocol: privProto, privKey: target.v3PrivKey } : {}),
        },
        {
          version: netSnmp.Version3,
          port,
          retries: 1,
          timeout: 3500,
        }
      );
    }

    return netSnmp.createSession(target.ipAddress, target.readOnlyCommunity || 'public', {
      ...baseOpts,
      version: target.snmpVersion === 'v1' ? netSnmp.Version1 : netSnmp.Version2c,
    });
  }

  private static snmpGet(session: netSnmp.Session, oids: string[]): Promise<Record<string, any>> {
    return new Promise((resolve, reject) => {
      session.get(oids, (err, varbinds) => {
        if (err) return reject(err);
        const out: Record<string, any> = {};
        for (const vb of varbinds || []) {
          if (!netSnmp.isVarbindError(vb)) {
            out[vb.oid] = vb.value;
          }
        }
        resolve(out);
      });
    });
  }

  private static snmpSubtree(session: netSnmp.Session, baseOid: string, maxRows = 400): Promise<Array<{ oid: string; value: any }>> {
    return new Promise((resolve) => {
      const rows: Array<{ oid: string; value: any }> = [];
      let done = false;
      const finish = () => {
        if (!done) {
          done = true;
          resolve(rows);
        }
      };

      try {
        session.subtree(
          baseOid,
          20,
          (varbinds) => {
            for (const vb of varbinds || []) {
              if (!netSnmp.isVarbindError(vb)) {
                rows.push({ oid: vb.oid, value: vb.value });
              }
              if (rows.length >= maxRows) {
                finish();
                return false;
              }
            }
            return true;
          },
          () => {
            finish();
          }
        );
      } catch {
        finish();
      }
    });
  }

  /**
   * Perform a strictly Read-Only SNMP poll on a target device (Public IP or VPN).
   */
  static async pollTargetDirect(target: ISnmpTarget): Promise<{
    success: boolean;
    error?: string;
    target: ISnmpTarget;
  }> {
    const startedAt = Date.now();
    const session = this.createReadOnlySession(target);

    try {
      // 1. Basic System Identity & Health (MIB-II)
      const scalarOids = [
        MIB_OIDS.sysDescr,
        MIB_OIDS.sysUpTime,
        MIB_OIDS.sysName,
        MIB_OIDS.sysLocation,
        ...(target.vendor === 'MIKROTIK' ? [MIB_OIDS.mikrotikTemp, MIB_OIDS.mikrotikVoltage] : []),
      ];
      const sysMap = await this.snmpGet(session, scalarOids);

      const sysDescr = bufferOrValToString(sysMap[MIB_OIDS.sysDescr]);
      const sysName = bufferOrValToString(sysMap[MIB_OIDS.sysName]) || target.name;
      const sysLocation = bufferOrValToString(sysMap[MIB_OIDS.sysLocation]);
      const upTicks = bufferOrValToNumber(sysMap[MIB_OIDS.sysUpTime]);
      const sysUpTimeSeconds = upTicks > 0 ? Math.floor(upTicks / 100) : target.systemSummary?.sysUpTimeSeconds;

      // CPU load via HOST-RESOURCES-MIB (average across cores)
      const cpuRows = await this.snmpSubtree(session, MIB_OIDS.hrProcessorLoad, 32);
      let cpuPercent: number | null = target.systemSummary?.cpuPercent ?? null;
      if (cpuRows.length > 0) {
        const vals = cpuRows.map((r) => bufferOrValToNumber(r.value)).filter((v) => v >= 0 && v <= 100);
        if (vals.length > 0) {
          cpuPercent = Math.round(vals.reduce((a, b) => a + b, 0) / vals.length);
        }
      }

      let temperatureC: number | null = target.systemSummary?.temperatureC ?? null;
      if (target.vendor === 'MIKROTIK' && sysMap[MIB_OIDS.mikrotikTemp] !== undefined) {
        const rawT = bufferOrValToNumber(sysMap[MIB_OIDS.mikrotikTemp]);
        if (rawT > 0) temperatureC = rawT > 150 ? Number((rawT / 10).toFixed(1)) : rawT;
      }

      // 2. Standard IF-MIB & IF-X-MIB Interface Table (Ports + 64-bit Bandwidth Counters)
      const [ifTableRows, ifXRows] = await Promise.all([
        this.snmpSubtree(session, MIB_OIDS.ifTable, 600),
        this.snmpSubtree(session, MIB_OIDS.ifXTable, 600),
      ]);

      const prevByIdx = new Map<number, ISnmpInterfaceSnapshot>();
      for (const prev of target.interfaces || []) {
        prevByIdx.set(prev.ifIndex, prev);
      }

      const ifDataMap = new Map<number, any>();
      const ensureIf = (idx: number) => {
        if (!ifDataMap.has(idx)) {
          ifDataMap.set(idx, { ifIndex: idx });
        }
        return ifDataMap.get(idx);
      };

      // Parse standard IF-MIB columns: 2=descr, 5=speed, 7=adminStatus, 8=operStatus, 10=inOctets, 14=inErrors, 16=outOctets, 20=outErrors
      for (const row of ifTableRows) {
        const suffix = row.oid.slice(MIB_OIDS.ifTable.length + 1);
        const dotIdx = suffix.indexOf('.');
        if (dotIdx === -1) continue;
        const col = parseInt(suffix.slice(0, dotIdx), 10);
        const ifIdx = parseInt(suffix.slice(dotIdx + 1), 10);
        if (isNaN(col) || isNaN(ifIdx)) continue;
        const entry = ensureIf(ifIdx);
        if (col === 2) entry.descr = bufferOrValToString(row.value);
        else if (col === 5) entry.speedBps = bufferOrValToNumber(row.value);
        else if (col === 7) entry.adminCode = bufferOrValToNumber(row.value);
        else if (col === 8) entry.operCode = bufferOrValToNumber(row.value);
        else if (col === 10) entry.inOctets32 = bufferOrValToNumber(row.value);
        else if (col === 14) entry.rxErrors = bufferOrValToNumber(row.value);
        else if (col === 16) entry.outOctets32 = bufferOrValToNumber(row.value);
        else if (col === 20) entry.txErrors = bufferOrValToNumber(row.value);
      }

      // Parse IF-X-MIB 64-bit counters: 1=ifName, 6=ifHCInOctets, 10=ifHCOutOctets, 15=ifHighSpeed (Mbps), 18=ifAlias
      for (const row of ifXRows) {
        const suffix = row.oid.slice(MIB_OIDS.ifXTable.length + 1);
        const dotIdx = suffix.indexOf('.');
        if (dotIdx === -1) continue;
        const col = parseInt(suffix.slice(0, dotIdx), 10);
        const ifIdx = parseInt(suffix.slice(dotIdx + 1), 10);
        if (isNaN(col) || isNaN(ifIdx)) continue;
        const entry = ensureIf(ifIdx);
        if (col === 1) entry.ifName = bufferOrValToString(row.value);
        else if (col === 6) entry.hcInOctets = bufferOrValToNumber(row.value);
        else if (col === 10) entry.hcOutOctets = bufferOrValToNumber(row.value);
        else if (col === 15) entry.highSpeedMbps = bufferOrValToNumber(row.value);
        else if (col === 18) entry.alias = bufferOrValToString(row.value);
      }

      const elapsedSec = target.lastPolledAt
        ? Math.max(5, (Date.now() - new Date(target.lastPolledAt).getTime()) / 1000)
        : 0;

      const interfaces: ISnmpInterfaceSnapshot[] = Array.from(ifDataMap.values())
        .filter((e) => e.ifName || e.descr)
        .map((e) => {
          const name = e.ifName || e.descr || `if-${e.ifIndex}`;
          const inOctets = e.hcInOctets !== undefined ? e.hcInOctets : (e.inOctets32 ?? 0);
          const outOctets = e.hcOutOctets !== undefined ? e.hcOutOctets : (e.outOctets32 ?? 0);
          const prev = prevByIdx.get(e.ifIndex);

          let rxMbps = 0;
          let txMbps = 0;
          if (prev && elapsedSec > 0) {
            const dIn = inOctets >= prev.inOctets ? inOctets - prev.inOctets : 0;
            const dOut = outOctets >= prev.outOctets ? outOctets - prev.outOctets : 0;
            rxMbps = Number((((dIn * 8) / elapsedSec) / 1_000_000).toFixed(2));
            txMbps = Number((((dOut * 8) / elapsedSec) / 1_000_000).toFixed(2));
          }

          const speedMbps =
            e.highSpeedMbps && e.highSpeedMbps > 0
              ? e.highSpeedMbps
              : e.speedBps && e.speedBps > 0
              ? Math.round(e.speedBps / 1_000_000)
              : 1000;

          const adminStatus: 'up' | 'down' | 'testing' =
            e.adminCode === 1 ? 'up' : e.adminCode === 3 ? 'testing' : 'down';
          const operStatus: 'up' | 'down' | 'unknown' =
            e.operCode === 1 ? 'up' : e.operCode === 2 ? 'down' : 'unknown';

          const isPonPort = /pon|epon|gpon|xgpon/i.test(`${name} ${e.descr || ''}`);
          const isUplink = /sfp|xg|10g|uplink|ge\d*\/0\/|ether1\b/i.test(`${name} ${e.alias || ''}`) && !isPonPort;

          return {
            ifIndex: e.ifIndex,
            name,
            descr: e.descr || undefined,
            alias: e.alias || undefined,
            adminStatus,
            operStatus,
            speedMbps,
            rxMbps,
            txMbps,
            rxErrors: e.rxErrors || 0,
            txErrors: e.txErrors || 0,
            inOctets,
            outOctets,
            isPonPort,
            isUplink,
            ponOpticalTxDbm: prev?.ponOpticalTxDbm ?? null,
            activeOnuCount: prev?.activeOnuCount,
            totalOnuCount: prev?.totalOnuCount,
          };
        })
        .sort((a, b) => a.ifIndex - b.ifIndex);

      const durationMs = Date.now() - startedAt;
      await this.ingestAndCorrelate(
        target,
        {
          systemSummary: {
            sysName,
            sysDescr,
            sysLocation,
            sysUpTimeSeconds,
            cpuPercent,
            temperatureC,
          },
          interfaces,
          pollDurationMs: durationMs,
        },
        false
      );

      return { success: true, target };
    } catch (err: any) {
      const errMsg = err?.message || 'SNMP Read-Only poll timed out or unreachable';
      const wasOnline = target.status === 'online';
      target.status = 'offline';
      target.lastError = errMsg;
      target.lastPollDurationMs = Date.now() - startedAt;
      await target.save();

      if (wasOnline) {
        await this.recordSnmpAlarm({
          tenantId: target.tenantId,
          targetId: target._id,
          sourceIp: target.ipAddress,
          targetName: target.name,
          severity: 'critical',
          eventType: 'OLT_UNREACHABLE',
          areaTag: target.locationName,
          message: `SNMP device ${target.name} (${target.ipAddress}) became unreachable: ${errMsg}`,
        });
      }

      return { success: false, error: errMsg, target };
    } finally {
      try {
        session.close();
      } catch {
        // Ignore close error
      }
    }
  }

  /**
   * Shared multi-tenant ingestion + Port-Down / Fiber-Splitter Outage Correlation Engine.
   * Used by both Direct SNMP Polls and Private-LAN Local Agent Pushes.
   */
  static async ingestAndCorrelate(
    target: ISnmpTarget,
    payload: SnmpIngestPayload,
    recomputeDeltas = true
  ): Promise<ISnmpTarget> {
    const prevInterfaces = new Map<string, ISnmpInterfaceSnapshot>();
    for (const oldIf of target.interfaces || []) {
      prevInterfaces.set(`${oldIf.ifIndex}:${oldIf.name}`, oldIf);
    }

    const elapsedSec = target.lastPolledAt
      ? Math.max(5, (Date.now() - new Date(target.lastPolledAt).getTime()) / 1000)
      : 0;

    const nextInterfaces: ISnmpInterfaceSnapshot[] = (payload.interfaces || []).map((inf) => {
      const prev = prevInterfaces.get(`${inf.ifIndex}:${inf.name}`);
      let rxMbps = inf.rxMbps || 0;
      let txMbps = inf.txMbps || 0;
      if (recomputeDeltas && rxMbps === 0 && txMbps === 0 && prev && elapsedSec > 0 && inf.inOctets > 0) {
        const dIn = inf.inOctets >= prev.inOctets ? inf.inOctets - prev.inOctets : 0;
        const dOut = inf.outOctets >= prev.outOctets ? inf.outOctets - prev.outOctets : 0;
        rxMbps = Number((((dIn * 8) / elapsedSec) / 1_000_000).toFixed(2));
        txMbps = Number((((dOut * 8) / elapsedSec) / 1_000_000).toFixed(2));
      }
      return { ...inf, rxMbps, txMbps };
    });

    // 1. Detect interface UP -> DOWN / DOWN -> UP transitions & generate real-time notifications
    for (const inf of nextInterfaces) {
      const prev = prevInterfaces.get(`${inf.ifIndex}:${inf.name}`);
      if (prev && prev.operStatus === 'up' && inf.operStatus === 'down' && inf.adminStatus !== 'down') {
        const isPon = Boolean(inf.isPonPort);
        await this.recordSnmpAlarm({
          tenantId: target.tenantId,
          targetId: target._id,
          sourceIp: target.ipAddress,
          targetName: target.name,
          severity: isPon || inf.isUplink ? 'critical' : 'major',
          eventType: isPon ? 'PON_LOS' : 'LINK_DOWN',
          interfaceName: inf.name,
          areaTag: target.locationName,
          message: isPon
            ? `PON Port DOWN / LOS on ${target.name} [${inf.name}] — check feeder fiber / OLT SFP.`
            : `Interface DOWN on ${target.name} [${inf.name}${inf.alias ? ` (${inf.alias})` : ''}]`,
        });
      } else if (prev && prev.operStatus === 'down' && inf.operStatus === 'up') {
        await this.recordSnmpAlarm({
          tenantId: target.tenantId,
          targetId: target._id,
          sourceIp: target.ipAddress,
          targetName: target.name,
          severity: 'info',
          eventType: 'LINK_UP',
          interfaceName: inf.name,
          areaTag: target.locationName,
          message: `Interface RECOVERED (UP) on ${target.name} [${inf.name}]`,
        });
      }
    }

    // 2. Detect ONU Optical Drops (Power Cut Dying-Gasp vs Fiber Cut LOS) & Correlate to Splitters/FATs
    const nextOnus = payload.onuOpticalSnapshot || target.onuOpticalSnapshot || [];
    if (Array.isArray(payload.onuOpticalSnapshot) && payload.onuOpticalSnapshot.length > 0) {
      const losOnus = payload.onuOpticalSnapshot.filter((o) => o.status === 'los');
      const dyingGaspOnus = payload.onuOpticalSnapshot.filter((o) => o.status === 'dying_gasp');
      const lowSignalOnus = payload.onuOpticalSnapshot.filter(
        (o) => o.rxPowerDbm !== null && o.rxPowerDbm !== undefined && o.rxPowerDbm < -27.0
      );

      // Group LOS by PON port to detect branch/feeder outage
      const losByPon = new Map<string, ISnmpOnuOpticalSnapshot[]>();
      for (const o of losOnus) {
        const list = losByPon.get(o.ponPort) || [];
        list.push(o);
        losByPon.set(o.ponPort, list);
      }
      for (const [ponPort, list] of losByPon.entries()) {
        if (list.length >= 3) {
          await this.recordSnmpAlarm({
            tenantId: target.tenantId,
            targetId: target._id,
            sourceIp: target.ipAddress,
            targetName: target.name,
            severity: 'critical',
            eventType: 'SPLITTER_OUTAGE',
            interfaceName: ponPort,
            areaTag: target.locationName,
            affectedCount: list.length,
            message: `Area / Splitter Fiber Cut on ${target.name} [${ponPort}]: ${list.length} ONUs report Optical LOS simultaneously.`,
          });
        }
      }

      if (dyingGaspOnus.length >= 3) {
        await this.recordSnmpAlarm({
          tenantId: target.tenantId,
          targetId: target._id,
          sourceIp: target.ipAddress,
          targetName: target.name,
          severity: 'major',
          eventType: 'DYING_GASP',
          areaTag: target.locationName,
          affectedCount: dyingGaspOnus.length,
          message: `Power Outage (Dying-Gasp) detected for ${dyingGaspOnus.length} ONUs on ${target.name} (${target.locationName || target.ipAddress}).`,
        });
      }

      if (lowSignalOnus.length > 0) {
        const worst = [...lowSignalOnus].sort((a, b) => (a.rxPowerDbm || 0) - (b.rxPowerDbm || 0))[0];
        await this.recordSnmpAlarm({
          tenantId: target.tenantId,
          targetId: target._id,
          sourceIp: target.ipAddress,
          targetName: target.name,
          severity: 'warning',
          eventType: 'HIGH_ATTENUATION',
          interfaceName: worst.ponPort,
          areaTag: target.locationName,
          affectedCount: lowSignalOnus.length,
          message: `${lowSignalOnus.length} ONU(s) on ${target.name} show high optical attenuation (worst: ${worst.serialNumber || worst.onuIndex} at ${worst.rxPowerDbm} dBm).`,
        });
      }
    }

    // 3. Persist updated target snapshot + rolling traffic history
    const portsUp = nextInterfaces.filter((i) => i.operStatus === 'up').length;
    const portsDown = nextInterfaces.filter((i) => i.operStatus === 'down' && i.adminStatus !== 'down').length;
    const totalRxMbps = Number(nextInterfaces.reduce((acc, i) => acc + (i.rxMbps || 0), 0).toFixed(2));
    const totalTxMbps = Number(nextInterfaces.reduce((acc, i) => acc + (i.txMbps || 0), 0).toFixed(2));

    target.status = portsDown > 0 && portsUp === 0 ? 'degraded' : 'online';
    target.lastPolledAt = new Date();
    if (payload.pollDurationMs !== undefined) target.lastPollDurationMs = payload.pollDurationMs;
    target.lastError = null;
    if (payload.systemSummary) {
      target.systemSummary = { ...target.systemSummary, ...payload.systemSummary };
    }
    if (nextInterfaces.length > 0) {
      target.interfaces = nextInterfaces;
    }
    if (Array.isArray(payload.onuOpticalSnapshot)) {
      target.onuOpticalSnapshot = nextOnus;
    }

    const hist = Array.isArray(target.trafficHistory) ? [...target.trafficHistory] : [];
    hist.push({
      timestamp: new Date(),
      totalRxMbps,
      totalTxMbps,
      cpuPercent: target.systemSummary?.cpuPercent ?? undefined,
      temperatureC: target.systemSummary?.temperatureC ?? undefined,
      portsUp,
      portsDown,
    });
    target.trafficHistory = hist.slice(-48);
    target.markModified('interfaces');
    target.markModified('onuOpticalSnapshot');
    target.markModified('trafficHistory');
    await target.save();

    // 4. Sync linked FiberTopology OLT & PONPort documents cleanly inside same tenant
    if (target.oltId) {
      const targetStatusStr = String(target.status);
      await OLT.updateOne(
        { _id: target.oltId, tenantId: target.tenantId },
        {
          $set: {
            status: targetStatusStr === 'offline' ? 'offline' : targetStatusStr === 'degraded' ? 'warning' : 'online',
            ...(target.systemSummary?.temperatureC != null ? { temperatureC: target.systemSummary.temperatureC } : {}),
            ...(target.systemSummary?.cpuPercent != null ? { cpuUsagePercent: target.systemSummary.cpuPercent } : {}),
          },
        }
      ).catch(() => {});

      for (const inf of nextInterfaces.filter((i) => i.isPonPort)) {
        await PONPort.updateMany(
          { tenantId: target.tenantId, oltId: target.oltId, portIdentifier: { $regex: new RegExp(inf.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i') } },
          {
            $set: {
              status: inf.operStatus === 'up' ? 'active' : 'los',
              ...(inf.ponOpticalTxDbm != null ? { txPowerDbm: inf.ponOpticalTxDbm } : {}),
              ...(inf.activeOnuCount != null ? { onlineOntsCount: inf.activeOnuCount } : {}),
              ...(inf.totalOnuCount != null ? { connectedOntsCount: inf.totalOnuCount } : {}),
            },
          }
        ).catch(() => {});
      }
    }

    // 5. Run Multi-Tenant Fiber Splitter / FAT Box Outage Localization across Customer & Device models
    await this.correlateFiberSplitterOutages(target.tenantId).catch(() => {});

    await this.emitTenantEvent(target.tenantId, 'snmp:update', {
      targetId: target._id,
      name: target.name,
      status: target.status,
      totalRxMbps,
      totalTxMbps,
      portsUp,
      portsDown,
    });

    return target;
  }

  /**
   * Correlates offline / optical-LOS customers grouped by Fiber FAT Box / Splitter / Area
   * strictly within one tenant so field engineers get immediate area outage localization.
   */
  static async correlateFiberSplitterOutages(tenantId: Types.ObjectId | string) {
    const tId = new Types.ObjectId(tenantId);
    const offlineOrCriticalDevices = await Device.find({
      tenantId: tId,
      $or: [{ status: 'offline' }, { opticalStatus: 'critical' }],
    })
      .select('_id serialNumber customerId currentRxPowerDbm status opticalStatus oltName ponPort')
      .lean();

    if (offlineOrCriticalDevices.length === 0) return [];

    const custIds = offlineOrCriticalDevices.map((d) => d.customerId).filter(Boolean);
    const customers = await Customer.find({ _id: { $in: custIds }, tenantId: tId })
      .select('_id fullName accountNumber fiberTermination address')
      .lean();

    const custById = new Map(customers.map((c: any) => [String(c._id), c]));
    interface OutageCluster {
      groupKey: string;
      nodeType: 'FAT_BOX' | 'SPLITTER' | 'PON_PORT';
      nodeName: string;
      areaLabel: string;
      customers: Array<{ id: string; name: string; accountNumber: string; serial: string; status: string; rxDbm?: number }>;
    }
    const clusters = new Map<string, OutageCluster>();

    for (const rawDev of offlineOrCriticalDevices) {
      const dev = rawDev as any;
      const cust: any = dev.customerId ? custById.get(String(dev.customerId)) : null;
      const ft = cust?.fiberTermination || {};
      const fatName = ft.fatBoxName || '';
      const splitterName = ft.splitterName || '';
      const ponName = ft.ponPortName || dev.ponPort || (dev.ponPortId ? String(dev.ponPortId) : '');

      const groupKey = fatName
        ? `FAT:${fatName}`
        : splitterName
        ? `SPL:${splitterName}`
        : ponName
        ? `PON:${dev.oltName || 'OLT'}:${ponName}`
        : '';
      if (!groupKey) continue;

      const areaLabel = cust?.address
        ? [cust.address.street, cust.address.city].filter(Boolean).join(', ')
        : 'Mapped Fiber Zone';

      const nodeType: 'FAT_BOX' | 'SPLITTER' | 'PON_PORT' = fatName
        ? 'FAT_BOX'
        : splitterName
        ? 'SPLITTER'
        : 'PON_PORT';

      let existing = clusters.get(groupKey);
      if (!existing) {
        existing = {
          groupKey,
          nodeType,
          nodeName: fatName || splitterName || ponName,
          areaLabel,
          customers: [],
        };
      }
      existing.customers.push({
        id: cust ? String(cust._id) : '',
        name: cust?.fullName || dev.serialNumber,
        accountNumber: cust?.accountNumber || '—',
        serial: dev.serialNumber,
        status: dev.status,
        rxDbm: dev.currentRxPowerDbm,
      });
      clusters.set(groupKey, existing);
    }

    const outages = Array.from(clusters.values()).filter((c) => c.customers.length >= 2);
    for (const outage of outages) {
      const fiveMinsAgo = new Date(Date.now() - 5 * 60 * 1000);
      const alreadyLogged = await SnmpTrapLog.exists({
        tenantId: tId,
        eventType: 'SPLITTER_OUTAGE',
        splitterOrFatName: outage.nodeName,
        createdAt: { $gte: fiveMinsAgo },
      });
      if (!alreadyLogged) {
        const nodeDoc: any = await FiberNode.findOne({
          tenantId: tId,
          $or: [{ name: outage.nodeName }, { code: outage.nodeName }],
        }).lean();

        await this.recordSnmpAlarm({
          tenantId: tId,
          sourceIp: 'FiberGIS-Correlation',
          targetName: nodeDoc?.name || outage.nodeName,
          severity: 'critical',
          eventType: 'SPLITTER_OUTAGE',
          splitterOrFatName: outage.nodeName,
          areaTag: nodeDoc?.location?.address || outage.areaLabel,
          affectedCount: outage.customers.length,
          message: `Fiber Cut / Splitter Outage at ${outage.nodeName} (${outage.areaLabel}): ${outage.customers.length} customers down/LOS (${outage.customers
            .slice(0, 4)
            .map((c) => c.name)
            .join(', ')}${outage.customers.length > 4 ? '...' : ''}).`,
        });
      }
    }

    return outages;
  }

  private static async recordSnmpAlarm(input: {
    tenantId: Types.ObjectId | string;
    targetId?: Types.ObjectId;
    sourceIp: string;
    targetName: string;
    trapOid?: string;
    severity: 'info' | 'warning' | 'major' | 'critical';
    eventType: SnmpAlarmEventType;
    interfaceName?: string;
    areaTag?: string;
    splitterOrFatName?: string;
    affectedCount?: number;
    message: string;
    rawVarbinds?: Record<string, any>;
  }) {
    const tId = new Types.ObjectId(input.tenantId);

    const log = await SnmpTrapLog.create({
      tenantId: tId,
      ...(input.targetId ? { targetId: input.targetId } : {}),
      sourceIp: input.sourceIp,
      targetName: input.targetName,
      trapOid: input.trapOid,
      severity: input.severity,
      eventType: input.eventType,
      interfaceName: input.interfaceName,
      areaTag: input.areaTag,
      splitterOrFatName: input.splitterOrFatName,
      affectedCount: input.affectedCount || 1,
      message: input.message,
      rawVarbinds: input.rawVarbinds,
    });

    if (input.severity === 'critical' || input.severity === 'major') {
      const sourceType =
        input.eventType === 'PON_LOS'
          ? 'PON_LOS'
          : input.eventType === 'SPLITTER_OUTAGE'
          ? 'FIBER_CUT'
          : input.eventType === 'OLT_UNREACHABLE'
          ? 'OLT_OFFLINE'
          : 'ONT_OPTICAL';

      await Alert.findOneAndUpdate(
        {
          tenantId: tId,
          sourceType,
          sourceId: `${input.sourceIp}:${input.interfaceName || input.splitterOrFatName || input.eventType}`,
          acknowledged: false,
        },
        {
          $set: {
            severity: input.severity,
            sourceName: input.targetName,
            message: input.message,
            lastSeenAt: new Date(),
          },
          $inc: { occurrencesCount: 1 },
          $setOnInsert: { firstSeenAt: new Date() },
        },
        { upsert: true, new: true }
      ).catch(() => {});

      if (input.eventType === 'SPLITTER_OUTAGE' || input.eventType === 'PON_LOS') {
        const recentInc = await Incident.findOne({
          tenantId: tId,
          status: { $nin: ['resolved', 'closed'] },
          title: { $regex: new RegExp((input.splitterOrFatName || input.interfaceName || input.targetName).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i') },
        });
        if (!recentInc) {
          await Incident.create({
            tenantId: tId,
            title:
              input.eventType === 'SPLITTER_OUTAGE'
                ? `Fiber Splitter Outage: ${input.splitterOrFatName || input.targetName} (${input.areaTag || 'Field Zone'})`
                : `OLT PON Link Down: ${input.targetName} [${input.interfaceName || 'Port'}]`,
            description: input.message,
            severity: 'critical',
            status: 'open',
            category: input.eventType === 'SPLITTER_OUTAGE' ? 'FIBER_CUT' : 'PON_OUTAGE',
            affectedCustomersCount: input.affectedCount || 1,
            slaDeadline: new Date(Date.now() + 2 * 3600 * 1000),
          }).catch(() => {});
        }
      }
    }

    await this.emitTenantEvent(tId, 'snmp:alarm', {
      _id: log._id,
      severity: log.severity,
      eventType: log.eventType,
      targetName: log.targetName,
      interfaceName: log.interfaceName,
      areaTag: log.areaTag,
      splitterOrFatName: log.splitterOrFatName,
      message: log.message,
      createdAt: log.createdAt,
    });

    return log;
  }

  /**
   * Starts periodic Read-Only polling across all tenants' DIRECT_POLL targets.
   */
  static startBackgroundPoller(intervalMs = 60_000) {
    if (this.pollerTimer || process.env.NODE_ENV === 'test') return;
    this.pollerTimer = setInterval(async () => {
      if (this.isPollingCycle) return;
      this.isPollingCycle = true;
      try {
        const targets = await SnmpTarget.find({
          enabled: true,
          collectionMode: 'DIRECT_POLL',
        });
        const now = Date.now();
        for (const t of targets) {
          const pollMs = Math.max(15_000, (t.pollIntervalSeconds || 60) * 1000);
          if (!t.lastPolledAt || now - new Date(t.lastPolledAt).getTime() >= pollMs) {
            await this.pollTargetDirect(t).catch(() => {});
          }
        }
      } catch (err: any) {
        console.warn('[SnmpService Poller] Cycle warning:', err?.message);
      } finally {
        this.isPollingCycle = false;
      }
    }, intervalMs);
    console.log(`[SnmpService] Read-Only SNMP poller initialized (interval ${intervalMs / 1000}s).`);
  }

  /**
   * Starts UDP 162 (or SNMP_TRAP_PORT) Read-Only Trap listener for real-time OLT port/power notifications.
   */
  static startTrapReceiver(port = Number(process.env.SNMP_TRAP_PORT || 162)) {
    if (this.trapReceiver || process.env.NODE_ENV === 'test') return;
    try {
      this.trapReceiver = netSnmp.createReceiver(
        {
          port,
          disableAuthorization: true,
          transport: 'udp4',
        },
        async (err: any, notification: any) => {
          if (err || !notification) return;
          try {
            const sourceIp = String(notification.rinfo?.address || '').replace(/^::ffff:/, '');
            const varbinds = notification.pdu?.varbinds || [];
            const vbMap: Record<string, any> = {};
            let trapOid = '';
            let ifIndexVal: string | undefined;
            for (const vb of varbinds) {
              const sVal = bufferOrValToString(vb.value);
              vbMap[vb.oid] = sVal;
              if (vb.oid === '1.3.6.1.6.3.1.1.4.1.0') trapOid = sVal;
              if (vb.oid.startsWith('1.3.6.1.2.1.2.2.1.1')) ifIndexVal = sVal;
              if (vb.oid.startsWith('1.3.6.1.2.1.31.1.1.1.1')) ifIndexVal = sVal;
            }

            const targets = await SnmpTarget.find({ ipAddress: sourceIp, enabled: true });
            for (const target of targets) {
              const isDown = trapOid === TRAP_OIDS.linkDown || /down|los|fail|dying/i.test(JSON.stringify(vbMap));
              const isDyingGasp = /dying|gasp|power/i.test(JSON.stringify(vbMap));
              const isUp = trapOid === TRAP_OIDS.linkUp;
              const eventType: SnmpAlarmEventType = isDyingGasp
                ? 'DYING_GASP'
                : isDown
                ? 'LINK_DOWN'
                : isUp
                ? 'LINK_UP'
                : 'PON_LOS';

              await this.recordSnmpAlarm({
                tenantId: target.tenantId,
                targetId: target._id,
                sourceIp,
                targetName: target.name,
                trapOid,
                severity: isUp ? 'info' : isDyingGasp ? 'major' : 'critical',
                eventType,
                interfaceName: ifIndexVal ? `ifIndex ${ifIndexVal}` : undefined,
                areaTag: target.locationName,
                message: `SNMP Trap (${eventType}) received from ${target.name} (${sourceIp})${ifIndexVal ? ` on ${ifIndexVal}` : ''}`,
                rawVarbinds: vbMap,
              });
            }
          } catch {
            // Keep trap receiver resilient
          }
        }
      );
      console.log(`[SnmpService] Read-Only SNMP Trap listener active on UDP port ${port}.`);
    } catch (err: any) {
      console.warn(`[SnmpService] SNMP Trap listener on UDP ${port} skipped (${err?.message || 'permission/port busy'}).`);
    }
  }

  /**
   * Generates a standalone Read-Only Local Network SNMP Agent script for Private-IP OLTs behind NAT.
   */
  static generateLocalAgentScript(target: ISnmpTarget, ingestEndpointUrl: string): string {
    return `#!/usr/bin/env node
/**
 * Read-Only Local SNMP Collector Agent for ${target.name} (${target.ipAddress})
 * Strictly READ-ONLY (SNMP GET / SUBTREE only). Sends encrypted HTTPS snapshots to ACS.
 * Usage:
 *   npm install net-snmp
 *   node snmp-agent-${target._id}.js
 */
const snmp = require('net-snmp');

const TARGET_IP = ${JSON.stringify(target.ipAddress)};
const SNMP_PORT = ${Number(target.snmpPort || 161)};
const SNMP_VERSION = ${JSON.stringify(target.snmpVersion || 'v2c')};
const COMMUNITY = ${JSON.stringify(target.readOnlyCommunity || 'public')};
const V3_USER = ${JSON.stringify(target.v3Username || '')};
const V3_AUTH_PROTO = ${JSON.stringify(target.v3AuthProtocol || 'sha')};
const V3_AUTH_KEY = ${JSON.stringify(target.v3AuthKey || '')};
const V3_PRIV_PROTO = ${JSON.stringify(target.v3PrivProtocol || 'des')};
const V3_PRIV_KEY = ${JSON.stringify(target.v3PrivKey || '')};
const POLL_INTERVAL_MS = ${Math.max(15, Number(target.pollIntervalSeconds || 60)) * 1000};
const INGEST_URL = ${JSON.stringify(ingestEndpointUrl)};
const AGENT_TOKEN = ${JSON.stringify(target.agentToken)};

function createReadOnlyClient() {
  if (SNMP_VERSION === 'v3' && V3_USER) {
    const level = V3_PRIV_KEY
      ? snmp.SecurityLevel.authPriv
      : V3_AUTH_KEY
      ? snmp.SecurityLevel.authNoPriv
      : snmp.SecurityLevel.noAuthNoPriv;
    return snmp.createV3Session(
      TARGET_IP,
      {
        name: V3_USER,
        level,
        ...(V3_AUTH_KEY ? { authProtocol: V3_AUTH_PROTO === 'md5' ? snmp.AuthProtocols.md5 : snmp.AuthProtocols.sha, authKey: V3_AUTH_KEY } : {}),
        ...(V3_PRIV_KEY ? { privProtocol: V3_PRIV_PROTO === 'aes' ? snmp.PrivProtocols.aes : snmp.PrivProtocols.des, privKey: V3_PRIV_KEY } : {}),
      },
      { port: SNMP_PORT, timeout: 4000, version: snmp.Version3 }
    );
  }
  return snmp.createSession(TARGET_IP, COMMUNITY, {
    port: SNMP_PORT,
    timeout: 4000,
    version: SNMP_VERSION === 'v1' ? snmp.Version1 : snmp.Version2c,
  });
}

function subtree(session, oid, max = 500) {
  return new Promise((resolve) => {
    const out = [];
    session.subtree(oid, 20, (vbs) => {
      for (const vb of vbs || []) {
        if (!snmp.isVarbindError(vb)) out.push({ oid: vb.oid, value: vb.value });
        if (out.length >= max) { resolve(out); return false; }
      }
      return true;
    }, () => resolve(out));
  });
}

function get(session, oids) {
  return new Promise((resolve, reject) => {
    session.get(oids, (err, vbs) => {
      if (err) return reject(err);
      const map = {};
      for (const vb of vbs || []) if (!snmp.isVarbindError(vb)) map[vb.oid] = vb.value;
      resolve(map);
    });
  });
}

function num(v) {
  if (v == null) return 0;
  if (Buffer.isBuffer(v)) {
    let a = 0n;
    for (const b of v) a = (a << 8n) + BigInt(b);
    return Number(a);
  }
  return Number(v) || 0;
}

function str(v) {
  return v == null ? '' : Buffer.isBuffer(v) ? v.toString('utf8').replace(/\\0/g, '').trim() : String(v).trim();
}

async function pollOnce() {
  const start = Date.now();
  const session = createReadOnlyClient();
  try {
    const sys = await get(session, ['1.3.6.1.2.1.1.1.0', '1.3.6.1.2.1.1.3.0', '1.3.6.1.2.1.1.5.0']);
    const [ifRows, ifXRows] = await Promise.all([
      subtree(session, '1.3.6.1.2.1.2.2.1', 600),
      subtree(session, '1.3.6.1.2.1.31.1.1.1', 600),
    ]);
    const map = new Map();
    const ensure = (i) => { if (!map.has(i)) map.set(i, { ifIndex: i }); return map.get(i); };
    for (const r of ifRows) {
      const s = r.oid.slice('1.3.6.1.2.1.2.2.1.'.length);
      const d = s.indexOf('.'); if (d < 0) continue;
      const c = +s.slice(0, d), i = +s.slice(d + 1), e = ensure(i);
      if (c === 2) e.descr = str(r.value);
      else if (c === 7) e.adminStatus = num(r.value) === 1 ? 'up' : 'down';
      else if (c === 8) e.operStatus = num(r.value) === 1 ? 'up' : 'down';
      else if (c === 10) e.inOctets32 = num(r.value);
      else if (c === 14) e.rxErrors = num(r.value);
      else if (c === 16) e.outOctets32 = num(r.value);
      else if (c === 20) e.txErrors = num(r.value);
    }
    for (const r of ifXRows) {
      const s = r.oid.slice('1.3.6.1.2.1.31.1.1.1.'.length);
      const d = s.indexOf('.'); if (d < 0) continue;
      const c = +s.slice(0, d), i = +s.slice(d + 1), e = ensure(i);
      if (c === 1) e.name = str(r.value);
      else if (c === 6) e.hcIn = num(r.value);
      else if (c === 10) e.hcOut = num(r.value);
      else if (c === 15) e.speedMbps = num(r.value) || 1000;
      else if (c === 18) e.alias = str(r.value);
    }
    const interfaces = Array.from(map.values()).filter((e) => e.name || e.descr).map((e) => ({
      ifIndex: e.ifIndex,
      name: e.name || e.descr,
      descr: e.descr,
      alias: e.alias,
      adminStatus: e.adminStatus || 'up',
      operStatus: e.operStatus || 'unknown',
      speedMbps: e.speedMbps || 1000,
      rxMbps: 0,
      txMbps: 0,
      rxErrors: e.rxErrors || 0,
      txErrors: e.txErrors || 0,
      inOctets: e.hcIn ?? e.inOctets32 ?? 0,
      outOctets: e.hcOut ?? e.outOctets32 ?? 0,
      isPonPort: /pon|epon|gpon/i.test((e.name || '') + ' ' + (e.descr || '')),
      isUplink: /sfp|10g|uplink|ether1/i.test((e.name || '') + ' ' + (e.alias || '')),
    }));

    const res = await fetch(INGEST_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-agent-token': AGENT_TOKEN },
      body: JSON.stringify({
        pollDurationMs: Date.now() - start,
        systemSummary: {
          sysDescr: str(sys['1.3.6.1.2.1.1.1.0']),
          sysUpTimeSeconds: Math.floor(num(sys['1.3.6.1.2.1.1.3.0']) / 100),
          sysName: str(sys['1.3.6.1.2.1.1.5.0']),
        },
        interfaces,
      }),
    });
    console.log('[SNMP Agent] Pushed', interfaces.length, 'interfaces -> HTTP', res.status);
  } catch (err) {
    console.error('[SNMP Agent] Poll failed:', err.message);
  } finally {
    try { session.close(); } catch (_) {}
  }
}

pollOnce();
setInterval(pollOnce, POLL_INTERVAL_MS);
`;
  }
}
