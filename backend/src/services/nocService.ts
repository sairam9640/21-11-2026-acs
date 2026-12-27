import { Types } from 'mongoose';
import { Client as SshClient } from 'ssh2';
import { SnmpTarget, ISnmpTarget, SnmpTrapLog } from '../models/SnmpTarget.js';
import { Customer } from '../models/Customer.js';
import { Device } from '../models/Device.js';
import {
  NocOpticalReading,
  NocOntEventLog,
  NocHealthHistory,
  NocThresholdConfig,
  NocVendorProfile,
  NocCollectionLog,
  NocSchedulerConfig,
} from '../models/NocModels.js';
import { isCommandSafe } from './oltCollectorService.js';

export interface ThresholdValues {
  normalMinDbm: number;
  warningMinDbm: number;
  criticalMaxDbm: number;
  overpowerMaxDbm: number;
  suddenDropDeltaDb: number;
  highTempC: number;
}

export const DEFAULT_EPON_THRESHOLDS: ThresholdValues = {
  normalMinDbm: -23.0,
  warningMinDbm: -25.0,
  criticalMaxDbm: -25.0,
  overpowerMaxDbm: -8.0,
  suddenDropDeltaDb: 5.0,
  highTempC: 70,
};

export const DEFAULT_GPON_THRESHOLDS: ThresholdValues = {
  normalMinDbm: -23.0,
  warningMinDbm: -27.0,
  criticalMaxDbm: -27.0,
  overpowerMaxDbm: -8.0,
  suddenDropDeltaDb: 5.0,
  highTempC: 70,
};

export const BUILTIN_VENDOR_PROFILES = [
  {
    vendor: 'SYROTECH',
    modelPattern: 'V1600D / GO-OLT-EPON-4 / 8',
    technology: 'EPON' as const,
    enterpriseRootOid: '1.3.6.1.4.1.37950.1.1.5.12',
    oidMap: {
      sysCpu: '1.3.6.1.4.1.37950.1.1.5.10.12.3.0',
      sysTemp: '1.3.6.1.4.1.37950.1.1.5.10.12.5.9.0',
      onuAuthInfo: '1.3.6.1.4.1.37950.1.1.5.12.1.12.1',
      onuRtt: '1.3.6.1.4.1.37950.1.1.5.12.1.17.1',
      onuStatusDistance: '1.3.6.1.4.1.37950.1.1.5.12.1.25.1',
      onuSnInfo: '1.3.6.1.4.1.37950.1.1.5.12.2.1.2.1',
      onuOpmDiag: '1.3.6.1.4.1.37950.1.1.5.12.2.1.8.1',
      onuOpmPower: '1.3.6.1.4.1.37950.1.1.5.12.2.1.14.1',
    },
    sshReadCommands: ['show version', 'show onu auth-info all', 'show pon optical transceiver', 'show onu opm-diag all'],
    verifiedTested: true,
    notes: 'Verified live on Syrotech V1600D 4-Port EPON OLT over SNMPv3 SHA/DES.',
  },
  {
    vendor: 'SYROTECH',
    modelPattern: 'SY-GPON-4OLT / V1600G',
    technology: 'GPON' as const,
    enterpriseRootOid: '1.3.6.1.4.1.37950.101',
    oidMap: {
      gponRunState: '1.3.6.1.4.1.37950.1.1.6.1.1',
      gponRx: '1.3.6.1.4.1.37950.101.108.1',
      gponTx: '1.3.6.1.4.1.37950.101.108.2',
    },
    sshReadCommands: ['show version', 'show ont info 0 all', 'show ont optical-info 0 all'],
    verifiedTested: false,
    notes: 'V-SOL GPON MIB template; validate OID leaves against specific firmware before production reliance.',
  },
  {
    vendor: 'VSOL',
    modelPattern: 'V1600D4 / V1600D8 EPON',
    technology: 'EPON' as const,
    enterpriseRootOid: '1.3.6.1.4.1.37950.1.1.5.12',
    oidMap: {
      onuAuthInfo: '1.3.6.1.4.1.37950.1.1.5.12.1.12.1',
      onuRtt: '1.3.6.1.4.1.37950.1.1.5.12.1.17.1',
      onuStatusDistance: '1.3.6.1.4.1.37950.1.1.5.12.1.25.1',
      onuOpmDiag: '1.3.6.1.4.1.37950.1.1.5.12.2.1.8.1',
    },
    sshReadCommands: ['show version', 'show onu auth-info all', 'show onu opm-diag all'],
    verifiedTested: true,
    notes: 'Compatible with V-Solution V1600D EPON firmware.',
  },
  {
    vendor: 'BDCOM',
    modelPattern: 'P3310 / P3600 / GP3600',
    technology: 'EPON' as const,
    enterpriseRootOid: '1.3.6.1.4.1.3320.101',
    oidMap: {
      onuStatus: '1.3.6.1.4.1.3320.101.11.1.1.6',
      onuDistance: '1.3.6.1.4.1.3320.101.11.1.1.7',
      onuRtt: '1.3.6.1.4.1.3320.101.11.1.1.8',
      onuRx: '1.3.6.1.4.1.3320.101.11.4.1.5',
    },
    sshReadCommands: ['show version', 'show epon active-onu', 'show epon optical-transceiver-diagnosis'],
    verifiedTested: false,
    notes: 'BDCOM enterprise OID mapping (untested in this lab; validate on target hardware).',
  },
  {
    vendor: 'CDATA',
    modelPattern: 'FD1204S / FD1608S',
    technology: 'GPON' as const,
    enterpriseRootOid: '1.3.6.1.4.1.17409.2.3.4',
    oidMap: {
      nscrtvOnuInfo: '1.3.6.1.4.1.17409.2.3.4.1.1',
      nscrtvOnuOptical: '1.3.6.1.4.1.17409.2.3.4.2.1',
    },
    sshReadCommands: ['display ont info all', 'display ont optical-info all'],
    verifiedTested: false,
    notes: 'NSCRTV EPON/GPON standard MIB profile.',
  },
  {
    vendor: 'HUAWEI',
    modelPattern: 'MA5608T / MA5800',
    technology: 'GPON' as const,
    enterpriseRootOid: '1.3.6.1.4.1.2011.6.128',
    oidMap: {
      ontStatus: '1.3.6.1.4.1.2011.6.128.1.1.2.62.1.22',
      ontDistance: '1.3.6.1.4.1.2011.6.128.1.1.2.46.1.20',
      ontRx: '1.3.6.1.4.1.2011.6.128.1.1.2.51.1.4',
    },
    sshReadCommands: ['display version', 'display ont info 0 all'],
    verifiedTested: false,
    notes: 'Huawei SmartAX GPON MIB mapping (verify OID access on target slot).',
  },
  {
    vendor: 'ZTE',
    modelPattern: 'ZXA10 C300 / C320',
    technology: 'GPON' as const,
    enterpriseRootOid: '1.3.6.1.4.1.3902.1012',
    oidMap: {
      ontPhaseState: '1.3.6.1.4.1.3902.1012.3.28.2.1.4',
    },
    sshReadCommands: ['show version', 'show gpon onu state'],
    verifiedTested: false,
    notes: 'ZTE ZXA10 GPON profile.',
  },
  {
    vendor: 'FIBERHOME',
    modelPattern: 'AN5516 / AN6000',
    technology: 'GPON' as const,
    enterpriseRootOid: '1.3.6.1.4.1.5875.800',
    oidMap: {},
    sshReadCommands: ['show version'],
    verifiedTested: false,
    notes: 'FiberHome catalog template.',
  },
  {
    vendor: 'NOKIA',
    modelPattern: 'ISAM 7360 FX',
    technology: 'GPON' as const,
    enterpriseRootOid: '1.3.6.1.4.1.637.61.1',
    oidMap: {},
    sshReadCommands: ['show equipment slot'],
    verifiedTested: false,
    notes: 'Nokia ISAM catalog template.',
  },
];

export class NocService {
  /**
   * Resolves effective optical thresholds for a tenant + vendor/technology.
   */
  static async resolveThresholds(
    tenantId: Types.ObjectId | string,
    vendor = 'ALL',
    technology: 'EPON' | 'GPON' | 'XGPON' = 'EPON'
  ): Promise<ThresholdValues> {
    const tId = typeof tenantId === 'string' ? new Types.ObjectId(tenantId) : tenantId;
    const configs = await NocThresholdConfig.find({ tenantId: tId, enabled: true }).lean();
    const match =
      configs.find((c) => c.vendor.toUpperCase() === vendor.toUpperCase() && c.technology === technology) ||
      configs.find((c) => c.vendor === 'ALL' && c.technology === technology) ||
      configs.find((c) => c.vendor === 'ALL' && c.technology === 'ALL');

    const fallback = technology === 'EPON' ? DEFAULT_EPON_THRESHOLDS : DEFAULT_GPON_THRESHOLDS;
    if (!match) return fallback;
    return {
      normalMinDbm: match.normalMinDbm ?? fallback.normalMinDbm,
      warningMinDbm: match.warningMinDbm ?? fallback.warningMinDbm,
      criticalMaxDbm: match.criticalMaxDbm ?? fallback.criticalMaxDbm,
      overpowerMaxDbm: match.overpowerMaxDbm ?? fallback.overpowerMaxDbm,
      suddenDropDeltaDb: match.suddenDropDeltaDb ?? fallback.suddenDropDeltaDb,
      highTempC: match.highTempC ?? fallback.highTempC,
    };
  }

  /**
   * Read-Only SSH CLI Tester & Safe Command Runner (strictly read-only 'show'/'display' commands).
   * Never logs or returns SSH passwords.
   */
  static async executeReadOnlySsh(
    host: string,
    port: number,
    username: string,
    password: string,
    commands: string[],
    timeoutMs = 10000
  ): Promise<{ success: boolean; outputs: Record<string, string>; latencyMs: number; error?: string }> {
    const safeCmds = commands.filter((c) => isCommandSafe(c));
    if (safeCmds.length === 0) {
      return { success: false, outputs: {}, latencyMs: 0, error: 'No strictly read-only commands supplied' };
    }
    const started = Date.now();
    return new Promise((resolve) => {
      const conn = new SshClient();
      const outputs: Record<string, string> = {};
      let settled = false;
      const done = (ok: boolean, error?: string) => {
        if (settled) return;
        settled = true;
        try { conn.end(); } catch {}
        resolve({ success: ok, outputs, latencyMs: Date.now() - started, error });
      };

      const guard = setTimeout(() => done(false, 'SSH Read-Only connection timed out'), timeoutMs);

      conn.on('ready', async () => {
        try {
          for (const cmd of safeCmds) {
            const txt = await new Promise<string>((resCmd) => {
              conn.exec(cmd, (err, stream) => {
                if (err) return resCmd('');
                let buf = '';
                stream.on('data', (d: Buffer) => { buf += d.toString('utf8'); });
                stream.stderr.on('data', () => {});
                stream.on('close', () => resCmd(buf.trim()));
              });
            });
            outputs[cmd] = txt;
          }
          clearTimeout(guard);
          done(true);
        } catch (e: any) {
          clearTimeout(guard);
          done(false, e?.message || 'SSH read-only execution failed');
        }
      });

      conn.on('error', (err) => {
        clearTimeout(guard);
        done(false, err?.message || 'SSH connection failed');
      });

      conn.connect({
        host,
        port: port || 22,
        username,
        password,
        readyTimeout: timeoutMs,
        algorithms: {
          kex: [
            'diffie-hellman-group14-sha256',
            'diffie-hellman-group14-sha1',
            'diffie-hellman-group1-sha1',
            'ecdh-sha2-nistp256',
          ],
        },
      });
    });
  }

  /**
   * Optional Secondary Read-Only SSH Collection for OLTs that omit optical/distance via SNMP.
   */
  static async testTargetSsh(target: ISnmpTarget): Promise<{
    success: boolean;
    latencyMs: number;
    versionSummary?: string;
    error?: string;
  }> {
    if (!target.sshUsername || !target.sshPassword) {
      return { success: false, latencyMs: 0, error: 'SSH username and password are not configured on this OLT.' };
    }
    const r = await this.executeReadOnlySsh(
      target.ipAddress,
      target.sshPort || 22,
      target.sshUsername,
      target.sshPassword,
      ['show version'],
      8000
    );
    return {
      success: r.success,
      latencyMs: r.latencyMs,
      versionSummary: r.outputs['show version']?.slice(0, 280),
      error: r.error,
    };
  }

  /**
   * Deduplicated Alarm Upsert / Resolve Engine (prevents duplicate alerts for ongoing conditions).
   */
  static async upsertDedupAlarm(params: {
    tenantId: Types.ObjectId;
    targetId: Types.ObjectId;
    sourceIp: string;
    targetName: string;
    severity: 'info' | 'warning' | 'major' | 'critical';
    eventType: any;
    dedupKey: string;
    interfaceName?: string;
    ponPort?: string;
    onuIndex?: string;
    customerId?: Types.ObjectId;
    customerName?: string;
    areaTag?: string;
    message: string;
  }) {
    const existing = await SnmpTrapLog.findOne({
      tenantId: params.tenantId,
      dedupKey: params.dedupKey,
      active: true,
      acknowledged: false,
    });
    if (existing) {
      existing.message = params.message;
      existing.severity = params.severity;
      await existing.save();
      return existing;
    }
    return SnmpTrapLog.create({
      tenantId: params.tenantId,
      targetId: params.targetId,
      sourceIp: params.sourceIp,
      targetName: params.targetName,
      severity: params.severity,
      eventType: params.eventType,
      dedupKey: params.dedupKey,
      active: true,
      interfaceName: params.interfaceName,
      ponPort: params.ponPort,
      onuIndex: params.onuIndex,
      customerId: params.customerId,
      customerName: params.customerName,
      areaTag: params.areaTag,
      message: params.message,
      acknowledged: false,
    });
  }

  static async resolveDedupAlarm(tenantId: Types.ObjectId, dedupKey: string) {
    await SnmpTrapLog.updateMany(
      { tenantId, dedupKey, active: true },
      { $set: { active: false } }
    );
  }

  /**
   * Records Historical Optical Readings, Health History, Event Transitions, Capability Map & Threshold Alerts.
   * Called automatically on every SnmpService full/live poll.
   */
  static async recordPollTelemetry(
    target: ISnmpTarget,
    prevOnuMap: Map<string, any>,
    collectionMethod: 'SNMP' | 'SSH_CLI' | 'LOCAL_AGENT' = 'SNMP',
    durationMs = 0
  ) {
    const tenantId = target.tenantId;
    const onus = target.onuOpticalSnapshot || [];
    const now = new Date();

    const isEpon =
      target.oltType === 'EPON' ||
      /epon|v1600d/i.test(target.systemSummary?.sysDescr || '') ||
      onus.some((o) => /^epon/i.test(o.ponPort || ''));
    const tech = isEpon ? 'EPON' : 'GPON';
    const thresholds = await this.resolveThresholds(tenantId, target.vendor, tech);

    // 1. Update capabilities truthfully from observed fields
    target.capabilities = {
      ...(target.capabilities || {}),
      snmpSupported: true,
      sshCliConfigured: Boolean(target.sshEnabled && target.sshUsername),
      onuDiscoverySupported: onus.length > 0,
      macSupported: onus.some((o) => Boolean(o.macAddress)),
      serialSupported: onus.some((o) => Boolean(o.serialNumber)),
      ontRxSupported: onus.some((o) => o.rxPowerDbm !== null && o.rxPowerDbm !== undefined),
      ontTxSupported: onus.some((o) => o.txPowerDbm !== null && o.txPowerDbm !== undefined),
      oltRxSupported: onus.some((o) => o.oltRxPowerDbm !== null && o.oltRxPowerDbm !== undefined),
      oltTxSupported: onus.some((o) => o.oltTxPowerDbm !== null && o.oltTxPowerDbm !== undefined),
      distanceSupported: onus.some((o) => (o.distanceMeters || 0) > 0),
      cpuSupported: target.systemSummary?.cpuPercent != null,
      memorySupported: target.systemSummary?.memoryPercent != null,
      temperatureSupported: target.systemSummary?.temperatureC != null,
    };

    const opticalDocs: any[] = [];
    const eventDocs: any[] = [];
    const ponAgg = new Map<string, { total: number; online: number; offline: number; los: number; dg: number; rxList: number[] }>();

    // Lookup customers/devices once for alert customer enrichment
    const devices = await Device.find({ tenantId }).select('_id serialNumber macAddress customerId').lean();
    const custIds = devices.map((d: any) => d.customerId).filter(Boolean);
    const customers = await Customer.find({ _id: { $in: custIds } }).select('_id fullName').lean();
    const custNameById = new Map<string, string>(customers.map((c: any) => [String(c._id), c.fullName]));
    const normMac = (v?: string) => String(v || '').replace(/[^a-fA-F0-9]/g, '').toUpperCase();
    const devByMac = new Map<string, any>();
    const devBySer = new Map<string, any>();
    for (const d of devices as any[]) {
      if (d.macAddress) devByMac.set(normMac(d.macAddress), d);
      if (d.serialNumber) devBySer.set(String(d.serialNumber).toUpperCase(), d);
    }

    for (const onu of onus) {
      const key = `${onu.ponPort.toUpperCase()}#${onu.onuIndex}`;
      const prev = prevOnuMap.get(key);

      // Track lastOnlineAt / lastOfflineAt transitions accurately
      if (onu.status === 'online') {
        onu.lastOnlineAt = prev?.lastOnlineAt || now;
        onu.lastOfflineAt = prev?.lastOfflineAt ?? null;
      } else {
        onu.lastOnlineAt = prev?.lastOnlineAt ?? null;
        if (!prev || prev.status === 'online') onu.lastOfflineAt = now;
        else onu.lastOfflineAt = prev.lastOfflineAt ?? now;
      }
      onu.lastPolledAt = now;

      const devMatch =
        (onu.macAddress && devByMac.get(normMac(onu.macAddress))) ||
        (onu.serialNumber && devBySer.get(String(onu.serialNumber).toUpperCase())) ||
        null;
      const customerId = devMatch?.customerId;
      const customerName = customerId ? custNameById.get(String(customerId)) : undefined;

      // Collect PON summary stats
      const pKey = onu.ponPort.toUpperCase();
      if (!ponAgg.has(pKey)) ponAgg.set(pKey, { total: 0, online: 0, offline: 0, los: 0, dg: 0, rxList: [] });
      const agg = ponAgg.get(pKey)!;
      agg.total += 1;
      if (onu.status === 'online') agg.online += 1;
      else if (onu.status === 'los') agg.los += 1;
      else if (onu.status === 'dying_gasp') agg.dg += 1;
      else agg.offline += 1;
      if (onu.rxPowerDbm !== null && onu.rxPowerDbm !== undefined) agg.rxList.push(onu.rxPowerDbm);

      // Historical optical reading sample
      opticalDocs.push({
        tenantId,
        targetId: target._id,
        ponPort: onu.ponPort,
        onuIndex: onu.onuIndex,
        serialNumber: onu.serialNumber,
        macAddress: onu.macAddress,
        ontRxPowerDbm: onu.rxPowerDbm ?? null,
        ontTxPowerDbm: onu.txPowerDbm ?? null,
        oltRxPowerDbm: onu.oltRxPowerDbm ?? null,
        oltTxPowerDbm: onu.oltTxPowerDbm ?? null,
        distanceMeters: onu.distanceMeters ?? null,
        opticalTempC: onu.opticalTempC ?? null,
        opticalVoltageV: onu.opticalVoltageV ?? null,
        laserBiasMa: onu.laserBiasMa ?? null,
        status: onu.status,
        collectionMethod,
        timestamp: now,
      });

      // State transition events
      if (prev && prev.status !== onu.status) {
        const evtType =
          onu.status === 'online'
            ? 'ONT_ONLINE'
            : onu.status === 'los'
            ? 'LOS'
            : onu.status === 'dying_gasp'
            ? 'DYING_GASP'
            : 'ONT_OFFLINE';
        eventDocs.push({
          tenantId,
          targetId: target._id,
          ponPort: onu.ponPort,
          onuIndex: onu.onuIndex,
          serialNumber: onu.serialNumber,
          macAddress: onu.macAddress,
          customerId,
          eventType: evtType,
          previousValue: prev.status,
          currentValue: onu.status,
          details: `ONT ${onu.ponPort} / ONU-${onu.onuIndex}${customerName ? ` (${customerName})` : ''} changed ${prev.status} -> ${onu.status}`,
          timestamp: now,
        });
      }

      // Deduplicated threshold alerts
      const baseKey = `${target._id}:${key}`;
      if (onu.status === 'los') {
        await this.upsertDedupAlarm({
          tenantId,
          targetId: target._id,
          sourceIp: target.ipAddress,
          targetName: target.name,
          severity: 'critical',
          eventType: 'PON_LOS',
          dedupKey: `LOS:${baseKey}`,
          interfaceName: onu.ponPort,
          ponPort: onu.ponPort,
          onuIndex: onu.onuIndex,
          customerId,
          customerName,
          areaTag: target.locationName,
          message: `LOS on ${onu.ponPort} / ONU-${onu.onuIndex}${customerName ? ` (${customerName})` : ''} (${onu.macAddress || onu.serialNumber || 'Unknown'})`,
        });
      } else {
        await this.resolveDedupAlarm(tenantId, `LOS:${baseKey}`);
      }

      if (onu.status === 'dying_gasp') {
        await this.upsertDedupAlarm({
          tenantId,
          targetId: target._id,
          sourceIp: target.ipAddress,
          targetName: target.name,
          severity: 'major',
          eventType: 'DYING_GASP',
          dedupKey: `DG:${baseKey}`,
          interfaceName: onu.ponPort,
          ponPort: onu.ponPort,
          onuIndex: onu.onuIndex,
          customerId,
          customerName,
          areaTag: target.locationName,
          message: `Dying-Gasp power loss on ${onu.ponPort} / ONU-${onu.onuIndex}${customerName ? ` (${customerName})` : ''}`,
        });
      } else {
        await this.resolveDedupAlarm(tenantId, `DG:${baseKey}`);
      }

      if (onu.status === 'offline') {
        await this.upsertDedupAlarm({
          tenantId,
          targetId: target._id,
          sourceIp: target.ipAddress,
          targetName: target.name,
          severity: 'warning',
          eventType: 'ONT_OFFLINE',
          dedupKey: `OFF:${baseKey}`,
          interfaceName: onu.ponPort,
          ponPort: onu.ponPort,
          onuIndex: onu.onuIndex,
          customerId,
          customerName,
          areaTag: target.locationName,
          message: `ONT Offline on ${onu.ponPort} / ONU-${onu.onuIndex}${customerName ? ` (${customerName})` : ''}`,
        });
      } else {
        await this.resolveDedupAlarm(tenantId, `OFF:${baseKey}`);
      }

      if (onu.rxPowerDbm !== null && onu.rxPowerDbm !== undefined) {
        if (
          prev?.rxPowerDbm !== null &&
          prev?.rxPowerDbm !== undefined &&
          prev.rxPowerDbm - onu.rxPowerDbm >= thresholds.suddenDropDeltaDb
        ) {
          eventDocs.push({
            tenantId,
            targetId: target._id,
            ponPort: onu.ponPort,
            onuIndex: onu.onuIndex,
            serialNumber: onu.serialNumber,
            macAddress: onu.macAddress,
            customerId,
            eventType: 'OPTICAL_CHANGE',
            previousValue: `${prev.rxPowerDbm} dBm`,
            currentValue: `${onu.rxPowerDbm} dBm`,
            details: `Sudden optical RX drop of ${(prev.rxPowerDbm - onu.rxPowerDbm).toFixed(2)} dB (${prev.rxPowerDbm} -> ${onu.rxPowerDbm} dBm)`,
            timestamp: now,
          });
          await this.upsertDedupAlarm({
            tenantId,
            targetId: target._id,
            sourceIp: target.ipAddress,
            targetName: target.name,
            severity: 'critical',
            eventType: 'SUDDEN_OPTICAL_DROP',
            dedupKey: `DROP:${baseKey}`,
            interfaceName: onu.ponPort,
            ponPort: onu.ponPort,
            onuIndex: onu.onuIndex,
            customerId,
            customerName,
            areaTag: target.locationName,
            message: `Sudden Optical Drop on ${onu.ponPort} / ONU-${onu.onuIndex}: ${prev.rxPowerDbm} -> ${onu.rxPowerDbm} dBm`,
          });
        }

        if (onu.rxPowerDbm < thresholds.criticalMaxDbm) {
          await this.upsertDedupAlarm({
            tenantId,
            targetId: target._id,
            sourceIp: target.ipAddress,
            targetName: target.name,
            severity: 'critical',
            eventType: 'LOW_OPTICAL_POWER',
            dedupKey: `LOWRX:${baseKey}`,
            interfaceName: onu.ponPort,
            ponPort: onu.ponPort,
            onuIndex: onu.onuIndex,
            customerId,
            customerName,
            areaTag: target.locationName,
            message: `Critical Low Optical RX (${onu.rxPowerDbm} dBm < ${thresholds.criticalMaxDbm} dBm) on ${onu.ponPort} / ONU-${onu.onuIndex}${customerName ? ` (${customerName})` : ''}`,
          });
        } else if (onu.rxPowerDbm < thresholds.normalMinDbm) {
          await this.upsertDedupAlarm({
            tenantId,
            targetId: target._id,
            sourceIp: target.ipAddress,
            targetName: target.name,
            severity: 'warning',
            eventType: 'LOW_OPTICAL_POWER',
            dedupKey: `LOWRX:${baseKey}`,
            interfaceName: onu.ponPort,
            ponPort: onu.ponPort,
            onuIndex: onu.onuIndex,
            customerId,
            customerName,
            areaTag: target.locationName,
            message: `Optical Warning (${onu.rxPowerDbm} dBm) on ${onu.ponPort} / ONU-${onu.onuIndex}${customerName ? ` (${customerName})` : ''}`,
          });
        } else {
          await this.resolveDedupAlarm(tenantId, `LOWRX:${baseKey}`);
        }
      }

      if (onu.opticalTempC !== null && onu.opticalTempC !== undefined && onu.opticalTempC >= thresholds.highTempC) {
        await this.upsertDedupAlarm({
          tenantId,
          targetId: target._id,
          sourceIp: target.ipAddress,
          targetName: target.name,
          severity: 'warning',
          eventType: 'ONU_TEMPERATURE_HIGH',
          dedupKey: `TEMP:${baseKey}`,
          interfaceName: onu.ponPort,
          ponPort: onu.ponPort,
          onuIndex: onu.onuIndex,
          customerId,
          customerName,
          areaTag: target.locationName,
          message: `High ONU transceiver temp ${onu.opticalTempC}°C on ${onu.ponPort} / ONU-${onu.onuIndex}`,
        });
      }
    }

    if (opticalDocs.length > 0) {
      await NocOpticalReading.insertMany(opticalDocs, { ordered: false }).catch(() => {});
    }
    if (eventDocs.length > 0) {
      await NocOntEventLog.insertMany(eventDocs, { ordered: false }).catch(() => {});
    }

    // OLT & PON Health history
    const allRx = onus.map((o) => o.rxPowerDbm).filter((v): v is number => v !== null && v !== undefined);
    const healthDocs: any[] = [
      {
        tenantId,
        targetId: target._id,
        scope: 'OLT',
        cpuPercent: target.systemSummary?.cpuPercent ?? null,
        memoryPercent: target.systemSummary?.memoryPercent ?? null,
        temperatureC: target.systemSummary?.temperatureC ?? null,
        uptimeSeconds: target.systemSummary?.sysUpTimeSeconds ?? null,
        totalOnus: onus.length,
        onlineOnus: onus.filter((o) => o.status === 'online').length,
        offlineOnus: onus.filter((o) => o.status === 'offline').length,
        losOnus: onus.filter((o) => o.status === 'los').length,
        dyingGaspOnus: onus.filter((o) => o.status === 'dying_gasp').length,
        avgRxDbm: allRx.length > 0 ? Number((allRx.reduce((a, b) => a + b, 0) / allRx.length).toFixed(2)) : null,
        minRxDbm: allRx.length > 0 ? Math.min(...allRx) : null,
        maxRxDbm: allRx.length > 0 ? Math.max(...allRx) : null,
        timestamp: now,
      },
    ];
    for (const [ponPort, p] of ponAgg.entries()) {
      healthDocs.push({
        tenantId,
        targetId: target._id,
        scope: 'PON',
        ponPort,
        totalOnus: p.total,
        onlineOnus: p.online,
        offlineOnus: p.offline,
        losOnus: p.los,
        dyingGaspOnus: p.dg,
        avgRxDbm: p.rxList.length > 0 ? Number((p.rxList.reduce((a, b) => a + b, 0) / p.rxList.length).toFixed(2)) : null,
        minRxDbm: p.rxList.length > 0 ? Math.min(...p.rxList) : null,
        maxRxDbm: p.rxList.length > 0 ? Math.max(...p.rxList) : null,
        timestamp: now,
      });
    }
    await NocHealthHistory.insertMany(healthDocs, { ordered: false }).catch(() => {});

    await NocCollectionLog.create({
      tenantId,
      targetId: target._id,
      targetName: target.name,
      method: collectionMethod,
      jobType: 'ONT_STATUS',
      status: 'SUCCESS',
      durationMs,
      itemsCollected: onus.length,
      commandSummary: `${collectionMethod} poll (${target.interfaces?.length || 0} interfaces, ${onus.length} ONTs)`,
      timestamp: now,
    }).catch(() => {});

    await this.resolveDedupAlarm(tenantId, `POLLFAIL:${target._id}`);
  }

  /**
   * Builds normalized Complete ONT list + Unmatched queue enriched with Customer, TR-069 & directional Optical metrics.
   */
  static async buildCompleteOntInventory(tenantId: Types.ObjectId | string, targetId?: string) {
    const tId = typeof tenantId === 'string' ? new Types.ObjectId(tenantId) : tenantId;
    const targetFilter: any = { tenantId: tId, deviceRole: 'OLT' };
    if (targetId && Types.ObjectId.isValid(targetId)) targetFilter._id = new Types.ObjectId(targetId);

    const [targets, devices, customers] = await Promise.all([
      SnmpTarget.find(targetFilter),
      Device.find({ tenantId: tId }).lean(),
      Customer.find({ tenantId: tId }).select('_id accountNumber fullName phone address wanConfig fiberTermination').lean(),
    ]);

    const custById = new Map<string, any>(customers.map((c: any) => [String(c._id), c]));
    const normMac = (v?: string) => String(v || '').replace(/[^a-fA-F0-9]/g, '').toUpperCase();
    const devByMac = new Map<string, any>();
    const devBySer = new Map<string, any>();
    for (const d of devices as any[]) {
      if (d.macAddress) devByMac.set(normMac(d.macAddress), d);
      if (d.serialNumber) devBySer.set(String(d.serialNumber).toUpperCase(), d);
    }

    const thresholdsByOlt = new Map<string, ThresholdValues>();
    const rows: any[] = [];

    for (const t of targets) {
      const isEpon =
        t.oltType === 'EPON' ||
        /epon|v1600d/i.test(t.systemSummary?.sysDescr || '') ||
        (t.interfaces || []).some((i) => /^epon/i.test(i.name || ''));
      const tech = isEpon ? 'EPON' : 'GPON';
      const thKey = `${t.vendor}:${tech}`;
      if (!thresholdsByOlt.has(thKey)) {
        thresholdsByOlt.set(thKey, await this.resolveThresholds(tId, t.vendor, tech));
      }
      const th = thresholdsByOlt.get(thKey)!;

      const ponTxByName = new Map<string, number | null>();
      for (const inf of t.interfaces || []) {
        if (inf.isPonPort) ponTxByName.set(inf.name.toUpperCase(), inf.ponOpticalTxDbm ?? null);
      }

      for (const o of t.onuOpticalSnapshot || []) {
        const snUpper = String(o.serialNumber || '').toUpperCase();
        const macClean = normMac(o.macAddress);
        const dev = (macClean && devByMac.get(macClean)) || (snUpper && devBySer.get(snUpper)) || null;
        const cust = dev?.customerId ? custById.get(String(dev.customerId)) : null;

        const ontRxPowerDbm = o.rxPowerDbm ?? dev?.currentRxPowerDbm ?? null;
        const ontTxPowerDbm = o.txPowerDbm ?? dev?.currentTxPowerDbm ?? null;
        const oltRxPowerDbm = o.oltRxPowerDbm ?? null;
        const oltTxPowerDbm = o.oltTxPowerDbm ?? ponTxByName.get((o.ponPort || '').toUpperCase()) ?? null;

        const devIsAliveOnline = Boolean(
          dev?.status === 'online' &&
          dev?.lastInform &&
          Date.now() - new Date(dev.lastInform).getTime() <= 15 * 60 * 1000
        );
        const effectiveStatus =
          o.status === 'los' || o.status === 'dying_gasp'
            ? o.status
            : devIsAliveOnline && o.status === 'offline'
            ? 'online'
            : o.status;

        let healthBucket: 'normal' | 'warning' | 'critical' | 'overpowered' | 'los' | 'dying_gasp' | 'offline' = 'offline';
        if (effectiveStatus === 'los') healthBucket = 'los';
        else if (effectiveStatus === 'dying_gasp') healthBucket = 'dying_gasp';
        else if (effectiveStatus !== 'online' && dev?.status !== 'online') healthBucket = 'offline';
        else if (ontRxPowerDbm !== null && ontRxPowerDbm !== undefined) {
          if (ontRxPowerDbm >= th.overpowerMaxDbm) healthBucket = 'overpowered';
          else if (ontRxPowerDbm < th.criticalMaxDbm) healthBucket = 'critical';
          else if (ontRxPowerDbm < th.normalMinDbm) healthBucket = 'warning';
          else healthBucket = 'normal';
        } else {
          healthBucket = 'normal';
        }

        rows.push({
          ontKey: `${t._id}:${o.ponPort}:${o.onuIndex}`,
          targetId: String(t._id),
          oltName: t.name,
          oltIp: t.ipAddress,
          oltVendor: t.vendor,
          oltType: tech,
          serialNumber: o.serialNumber || dev?.serialNumber || null,
          macAddress: o.macAddress || dev?.macAddress || null,
          ontId: o.onuIndex,
          ontName: o.onuName || `${o.ponPort} / ONU-${o.onuIndex}`,
          ponPort: o.ponPort,
          customerName: cust?.fullName || null,
          customerId: cust?._id ? String(cust._id) : null,
          customerAccountNumber: cust?.accountNumber || null,
          pppoeUsername: (dev as any)?.pppoeUsername || cust?.wanConfig?.pppoeUsername || null,
          ontModel: o.modelName || dev?.modelName || null,
          vendor: o.ontVendor || dev?.manufacturer || t.vendor,
          status: effectiveStatus,
          healthBucket,
          ontRxPowerDbm,
          ontTxPowerDbm,
          oltRxPowerDbm,
          oltTxPowerDbm,
          distanceMeters: o.distanceMeters ?? null,
          opticalTempC: o.opticalTempC ?? null,
          opticalVoltageV: o.opticalVoltageV ?? null,
          laserBiasMa: o.laserBiasMa ?? null,
          rxMbps: o.rxMbps ?? 0,
          txMbps: o.txMbps ?? 0,
          inOctets: o.inOctets ?? 0,
          outOctets: o.outOctets ?? 0,
          lastOnlineAt: o.lastOnlineAt ?? null,
          lastOfflineAt: o.lastOfflineAt ?? null,
          lastPollTime: o.lastPolledAt || t.lastPolledAt || null,
          staleData: Boolean(t.staleData),
          tr069DeviceId: dev?._id ? String(dev._id) : null,
          matchedCustomer: Boolean(cust),
        });
      }
    }

    return { targets, rows, thresholds: Array.from(thresholdsByOlt.values())[0] || DEFAULT_EPON_THRESHOLDS };
  }

  /**
   * Ensures built-in vendor profiles and tenant scheduler config exist.
   */
  static async getVendorProfiles(tenantId: Types.ObjectId | string) {
    const tId = typeof tenantId === 'string' ? new Types.ObjectId(tenantId) : tenantId;
    const custom = await NocVendorProfile.find({ tenantId: tId }).lean();
    return {
      builtin: BUILTIN_VENDOR_PROFILES,
      custom,
    };
  }

  static async getOrCreateScheduler(tenantId: Types.ObjectId | string) {
    const tId = typeof tenantId === 'string' ? new Types.ObjectId(tenantId) : tenantId;
    const existing = await NocSchedulerConfig.findOne({ tenantId: tId });
    if (existing) return existing;
    try {
      return await NocSchedulerConfig.create({ tenantId: tId });
    } catch (error: any) {
      // Another request created it at the same moment.
      const created = error?.code === 11000 ? await NocSchedulerConfig.findOne({ tenantId: tId }) : null;
      if (created) return created;
      throw error;
    }
  }
}
