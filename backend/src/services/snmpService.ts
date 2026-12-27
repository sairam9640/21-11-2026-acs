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

// Node 18+/OpenSSL 3 disables legacy single-DES ('des-cbc') by default, causing ERR_OSSL_EVP_UNSUPPORTED
// when talking SNMPv3 DES_PRIV to Syrotech/V-SOL/BDCOM OLTs. Since E_K(D_K(E_K(x))) === E_K(x),
// des-ede3-cbc with [K, K, K] is bit-for-bit identical to single DES without requiring --openssl-legacy-provider.
(function ensureDesOpenSsl3Compat() {
  try {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const nodeCrypto: any = require('crypto');
    if (nodeCrypto.__acsDesPatched) return;
    const origCipher = nodeCrypto.createCipheriv.bind(nodeCrypto);
    const origDecipher = nodeCrypto.createDecipheriv.bind(nodeCrypto);
    nodeCrypto.createCipheriv = (alg: string, key: any, iv: any, opts?: any) => {
      if (alg === 'des-cbc') {
        try {
          return origCipher(alg, key, iv, opts);
        } catch {
          const k = Buffer.isBuffer(key) ? key : Buffer.from(key);
          return origCipher('des-ede3-cbc', Buffer.concat([k, k, k]), iv, opts);
        }
      }
      return origCipher(alg, key, iv, opts);
    };
    nodeCrypto.createDecipheriv = (alg: string, key: any, iv: any, opts?: any) => {
      if (alg === 'des-cbc') {
        try {
          return origDecipher(alg, key, iv, opts);
        } catch {
          const k = Buffer.isBuffer(key) ? key : Buffer.from(key);
          return origDecipher('des-ede3-cbc', Buffer.concat([k, k, k]), iv, opts);
        }
      }
      return origDecipher(alg, key, iv, opts);
    };
    nodeCrypto.__acsDesPatched = true;
  } catch {
    // Non-fatal
  }
})();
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
import { NocCollectionLog } from '../models/NocModels.js';
import { NocService } from './nocService.js';

const MIB_OIDS = {
  sysDescr: '1.3.6.1.2.1.1.1.0',
  sysObjectID: '1.3.6.1.2.1.1.2.0',
  sysUpTime: '1.3.6.1.2.1.1.3.0',
  sysName: '1.3.6.1.2.1.1.5.0',
  sysLocation: '1.3.6.1.2.1.1.6.0',
  ifTable: '1.3.6.1.2.1.2.2.1',
  ifXTable: '1.3.6.1.2.1.31.1.1.1',
  hrProcessorLoad: '1.3.6.1.2.1.25.3.3.1.2',
  hrStorageDescr: '1.3.6.1.2.1.25.2.3.1.3',
  hrStorageSize: '1.3.6.1.2.1.25.2.3.1.5',
  hrStorageUsed: '1.3.6.1.2.1.25.2.3.1.6',
  entitySensorValue: '1.3.6.1.2.1.99.1.1.1.4',
  mikrotikTemp: '1.3.6.1.4.1.14988.1.1.3.10.0',
  mikrotikVoltage: '1.3.6.1.4.1.14988.1.1.3.8.0',
};

// Verified Enterprise Read-Only Optical & Ranging MIBs (GET / SUBTREE only)
const VENDOR_ENTERPRISE_OIDS = {
  // Syrotech / V-SOL / DBC / Netlink / Optilink (.37950)
  v1600dSysInfo: '1.3.6.1.4.1.37950.1.1.5.1',
  vsolCpu: '1.3.6.1.4.1.37950.1.1.5.1.1',
  vsolCpu10: '1.3.6.1.4.1.37950.1.1.5.10.12.3.0',
  vsolTemp10: '1.3.6.1.4.1.37950.1.1.5.10.12.5.9.0',
  vsolTemp: '1.3.6.1.4.1.37950.1.1.12.1',
  // V1600D EPON MIB tree (.37950.1.1.5.12)
  v1600dOnuAuthEntry: '1.3.6.1.4.1.37950.1.1.5.12.1.1',
  v1600dOnuAuthInfoTable: '1.3.6.1.4.1.37950.1.1.5.12.1.12',
  v1600dOnuRttTable: '1.3.6.1.4.1.37950.1.1.5.12.1.17',
  v1600dOnuStatus25: '1.3.6.1.4.1.37950.1.1.5.12.1.25',
  v1600dOnuSnInfoTable: '1.3.6.1.4.1.37950.1.1.5.12.2.1.2',
  v1600dOnuOptics: '1.3.6.1.4.1.37950.1.1.5.12.2.1.8',
  v1600dOnuOpmPower: '1.3.6.1.4.1.37950.1.1.5.12.2.1.14',
  // V1600G GPON MIB tree & alternate EPON root (.37950.12)
  vsolGponRx: '1.3.6.1.4.1.37950.101.108.1',
  vsolGponTx: '1.3.6.1.4.1.37950.101.108.2',
  vsolGponRunState: '1.3.6.1.4.1.37950.1.1.6.1.1',
  vsolEponAuthAlt: '1.3.6.1.4.1.37950.12.1',
  vsolEponRx: '1.3.6.1.4.1.37950.12.2.1.8',
  vsolEponOpmAlt: '1.3.6.1.4.1.37950.12.2.1.14',
  // NSCRTV / C-Data EPON MIB (.17409.2.3) used by Syrotech / C-Data OPM DIAG OLTs
  nscrtvDeviceRoot: '1.3.6.1.4.1.17409.2.3.1',
  nscrtvOnuInfoEntry: '1.3.6.1.4.1.17409.2.3.4.1.1',
  nscrtvOnuOpticalEntry: '1.3.6.1.4.1.17409.2.3.4.2.1',
  // BDCOM / C-Data (.3320)
  bdcomMemUsage: '1.3.6.1.4.1.3320.9.48.1',
  bdcomOnuStatus: '1.3.6.1.4.1.3320.101.11.1.1.6',
  bdcomOnuDistance: '1.3.6.1.4.1.3320.101.11.1.1.7',
  bdcomOnuRtt: '1.3.6.1.4.1.3320.101.11.1.1.8',
  bdcomOnuRx: '1.3.6.1.4.1.3320.101.11.4.1.5',
  // Huawei SmartAX (.2011)
  huaweiOnuDistance: '1.3.6.1.4.1.2011.6.128.1.1.2.46.1.20',
  huaweiGponRx: '1.3.6.1.4.1.2011.6.128.1.1.2.51.1.4',
  huaweiOnuStatus: '1.3.6.1.4.1.2011.6.128.1.1.2.62.1.22',
  // ZTE (.3902)
  zteOnuPhaseState: '1.3.6.1.4.1.3902.1012.3.28.2.1.4',
};

// SMF G.652 Fiber speed (~2.042e8 m/s) & IEEE 802.3ah EPON Time Quantum (16 ns)
const FIBER_VELOCITY_MPS = 204_200_000;
const EPON_TQ_SECONDS = 16e-9;

function extractFloat(val: any): number | null {
  if (val === null || val === undefined) return null;
  if (typeof val === 'number') return Number.isFinite(val) ? val : null;
  const s = bufferOrValToString(val);
  if (!s) return null;
  const m = s.match(/(-?\d+(?:\.\d+)?)/);
  if (!m) return null;
  const n = Number(m[1]);
  return Number.isFinite(n) ? n : null;
}

function parseOpticalDbm(val: any): number | null {
  if (val === null || val === undefined) return null;
  if (typeof val === 'number') {
    if (!Number.isFinite(val) || val === 2147483648 || val === -2147483648) return null;
    if (val === 0) return 0;
    if (val >= -45 && val <= 10) return Number(val.toFixed(2));
    if (val >= -450 && val <= 100) return Number((val / 10).toFixed(2));
    if (val >= -4500 && val <= 1000) return Number((val / 100).toFixed(2));
    return null;
  }
  const rawStr = bufferOrValToString(val);
  if (!rawStr || /^(?:n\/?a|--+|null|none|offline|-)$/i.test(rawStr) || rawStr.includes('2147483648')) {
    return null;
  }
  // V-SOL / Syrotech V1600D commonly formats strings as "0.4119 mW (-3.8521 dbm)" — always prefer the dBm value!
  const dbmMatch = rawStr.match(/(-?\d+(?:\.\d+)?)\s*dBm/i);
  if (dbmMatch) {
    const d = Number(dbmMatch[1]);
    if (Number.isFinite(d) && d >= -45 && d <= 15) return Number(d.toFixed(2));
    return null;
  }
  const mwMatch = rawStr.match(/(\d+(?:\.\d+)?)\s*mW/i);
  if (mwMatch) {
    const mw = Number(mwMatch[1]);
    if (Number.isFinite(mw) && mw > 0) {
      const dbm = 10 * Math.log10(mw);
      if (dbm >= -45 && dbm <= 15) return Number(dbm.toFixed(2));
    }
    return null;
  }
  const n = extractFloat(val);
  if (n === null || !Number.isFinite(n) || n === 2147483648) return null;
  if (n === 0) return 0;
  if (n >= -45 && n <= 10) return Number(n.toFixed(2));
  if (n >= -450 && n <= 100) return Number((n / 10).toFixed(2));
  if (n >= -4500 && n <= 1000) return Number((n / 100).toFixed(2));
  return null;
}

function extractMacAddress(val: any): string | undefined {
  if (val === null || val === undefined) return undefined;
  if (Buffer.isBuffer(val) && (val.length === 6 || (val.length === 7 && val[6] === 0))) {
    const slice = val.subarray(0, 6);
    const isZeroOrBroadcast =
      slice.every((b) => b === 0) || slice.every((b) => b === 0xff);
    if (isZeroOrBroadcast) return undefined;
    return Array.from(slice)
      .map((b: number) => b.toString(16).padStart(2, '0'))
      .join(':')
      .toUpperCase();
  }
  const s = bufferOrValToString(val);
  if (!s) return undefined;
  const sepMatch = s.match(/([0-9a-f]{2}[:\-\s]){5}[0-9a-f]{2}/i);
  if (sepMatch) {
    const mac = sepMatch[0].replace(/[\-\s]/g, ':').toUpperCase();
    if (mac !== '00:00:00:00:00:00' && mac !== 'FF:FF:FF:FF:FF:FF') return mac;
  }
  const ciscoDot = s.match(/\b([0-9a-f]{4})\.([0-9a-f]{4})\.([0-9a-f]{4})\b/i);
  if (ciscoDot) {
    const raw = `${ciscoDot[1]}${ciscoDot[2]}${ciscoDot[3]}`.toUpperCase();
    const mac = raw.match(/.{2}/g)?.join(':');
    if (mac && mac !== '00:00:00:00:00:00' && mac !== 'FF:FF:FF:FF:FF:FF') return mac;
  }
  const bareHex = s.match(/\b([0-9a-f]{12})\b/i);
  if (bareHex) {
    const raw = bareHex[1].toUpperCase();
    const mac = raw.match(/.{2}/g)?.join(':');
    if (mac && mac !== '00:00:00:00:00:00' && mac !== 'FF:FF:FF:FF:FF:FF') return mac;
  }
  return undefined;
}

export function classifyOltPort(
  name: string,
  alias?: string,
  descr?: string,
  overrides?: Record<string, 'uplink' | 'downlink'> | Map<string, 'uplink' | 'downlink'>
): {
  portMedia: 'optical' | 'ethernet' | 'pon' | 'onu' | 'vlan' | 'other';
  portRole: 'uplink' | 'downlink' | 'pon' | 'onu' | 'vlan';
  isPonPort: boolean;
  isUplink: boolean;
} {
  const n = (name || '').trim();
  const meta = `${n} ${alias || ''} ${descr || ''}`;

  if (/onu\d+|ont\d+/i.test(n) || /onu\d+|ont\d+/i.test(descr || '')) {
    return { portMedia: 'onu', portRole: 'onu', isPonPort: false, isUplink: false };
  }
  if (/^vlan|^default$|^br-|^loopback/i.test(n)) {
    return { portMedia: 'vlan', portRole: 'vlan', isPonPort: false, isUplink: false };
  }
  if (/pon|epon|gpon|xgpon/i.test(n)) {
    return { portMedia: 'pon', portRole: 'pon', isPonPort: true, isUplink: false };
  }

  let overrideRole: 'uplink' | 'downlink' | undefined;
  if (overrides instanceof Map) {
    overrideRole = overrides.get(n) || overrides.get(n.toUpperCase());
  } else if (overrides && typeof overrides === 'object') {
    overrideRole = overrides[n] || overrides[n.toUpperCase()];
  }

  // Syrotech / V1600D GE0/1..GE0/4 (Optical Uplinks SFP) vs GE0/5..GE0/8 (Ethernet RJ45 ports)
  const geMatch = n.match(/^(?:ge|gi|gigabitethernet|g)\s*\d*\/?(\d+)$/i);
  if (geMatch) {
    const slotNum = parseInt(geMatch[1], 10);
    const isSfpKeyword = /sfp|optical|xge|10g|fiber/i.test(meta);
    const portMedia: 'optical' | 'ethernet' =
      isSfpKeyword || (slotNum >= 1 && slotNum <= 4) ? 'optical' : 'ethernet';
    let portRole: 'uplink' | 'downlink' =
      overrideRole ||
      (/downlink|lan|client/i.test(alias || '')
        ? 'downlink'
        : /uplink/i.test(alias || '')
        ? 'uplink'
        : portMedia === 'optical'
        ? 'uplink'
        : 'downlink');
    return { portMedia, portRole, isPonPort: false, isUplink: portRole === 'uplink' };
  }

  const portMedia: 'optical' | 'ethernet' = /sfp|xg|10g|fiber/i.test(meta) ? 'optical' : 'ethernet';
  const portRole: 'uplink' | 'downlink' =
    overrideRole ||
    (/uplink|sfp|xg|10g|ether1\b/i.test(meta) ? 'uplink' : 'downlink');
  return { portMedia, portRole, isPonPort: false, isUplink: portRole === 'uplink' };
}

export function summarizeTargetPorts(target: any) {
  const overrides = target?.portRoleOverrides || {};
  const list: any[] = target?.interfaces || [];
  const uplinks: any[] = [];
  const downlinks: any[] = [];
  const ponPorts: any[] = [];

  for (const inf of list) {
    const cls = classifyOltPort(inf.name, inf.alias, inf.descr, overrides);
    const row = {
      ifIndex: inf.ifIndex,
      name: inf.name,
      descr: inf.descr,
      alias: inf.alias,
      operStatus: inf.operStatus || 'unknown',
      speedMbps: inf.speedMbps || 1000,
      rxMbps: Number((inf.rxMbps || 0).toFixed(2)),
      txMbps: Number((inf.txMbps || 0).toFixed(2)),
      inOctets: inf.inOctets || 0,
      outOctets: inf.outOctets || 0,
      rxErrors: inf.rxErrors || 0,
      txErrors: inf.txErrors || 0,
      portMedia: inf.portMedia || cls.portMedia,
      portRole: inf.portRole || cls.portRole,
      hasLiveTraffic: (inf.rxMbps || 0) > 0 || (inf.txMbps || 0) > 0 || (inf.inOctets || 0) > 0 || (inf.outOctets || 0) > 0,
      activeOnuCount: inf.activeOnuCount,
      totalOnuCount: inf.totalOnuCount,
    };
    if (cls.portRole === 'uplink') uplinks.push(row);
    else if (cls.portRole === 'downlink') downlinks.push(row);
    else if (cls.portRole === 'pon') ponPorts.push(row);
  }

  const sumTraffic = (arr: any[]) => ({
    total: arr.length,
    up: arr.filter((p) => p.operStatus === 'up').length,
    down: arr.filter((p) => p.operStatus === 'down').length,
    activeWithData: arr.filter((p) => p.operStatus === 'up' || p.rxMbps > 0 || p.txMbps > 0).length,
    rxMbps: Number(arr.reduce((s, p) => s + (p.rxMbps || 0), 0).toFixed(2)),
    txMbps: Number(arr.reduce((s, p) => s + (p.txMbps || 0), 0).toFixed(2)),
  });

  return {
    uplinks,
    downlinks,
    ponPorts,
    totals: {
      uplink: sumTraffic(uplinks),
      downlink: sumTraffic(downlinks),
      pon: sumTraffic(ponPorts),
    },
  };
}

export function calculateOnuRangingMetrics(
  raw: Partial<ISnmpOnuOpticalSnapshot>
): ISnmpOnuOpticalSnapshot {
  const status = raw.status || 'online';
  let rxPowerDbm = raw.rxPowerDbm ?? null;
  let txPowerDbm = raw.txPowerDbm ?? null;
  let distanceMeters = raw.distanceMeters ?? null;
  const rttTimeQuanta = raw.rttTimeQuanta ?? null;

  // Filter Syrotech/V-SOL offline placeholder values (0.00 dBm / 0m)
  if (status !== 'online' && rxPowerDbm === 0) {
    rxPowerDbm = null;
  }
  if (status !== 'online' && txPowerDbm === 0) {
    txPowerDbm = null;
  }
  if (status !== 'online' && distanceMeters === 0) {
    distanceMeters = null;
  }

  // Derive fiber distance in meters from IEEE 802.3ah EPON RTT (TQ) if distance is absent
  if ((distanceMeters === null || distanceMeters === undefined || distanceMeters <= 0) && rttTimeQuanta && rttTimeQuanta > 0) {
    distanceMeters = Math.round((rttTimeQuanta * EPON_TQ_SECONDS * FIBER_VELOCITY_MPS) / 2);
  }

  let propagationDelayUs: number | null = raw.propagationDelayUs ?? null;
  let expectedAttenuationDb: number | null = raw.expectedAttenuationDb ?? null;

  if (distanceMeters !== null && distanceMeters !== undefined && distanceMeters > 0) {
    propagationDelayUs = Number(((2 * distanceMeters) / 204.2).toFixed(2));
    // Standard single-mode fiber attenuation (~0.35 dB/km @ 1310nm) + 0.5 dB splice/connector baseline
    expectedAttenuationDb = Number(((distanceMeters / 1000) * 0.35 + 0.5).toFixed(2));
  }

  return {
    ponPort: raw.ponPort || 'PON-1',
    onuIndex: String(raw.onuIndex || '1'),
    serialNumber: raw.serialNumber,
    macAddress: raw.macAddress,
    rxPowerDbm,
    txPowerDbm,
    opticalTempC: raw.opticalTempC ?? null,
    opticalVoltageV: raw.opticalVoltageV ?? null,
    laserBiasMa: raw.laserBiasMa ?? null,
    status,
    distanceMeters,
    rttTimeQuanta,
    propagationDelayUs,
    expectedAttenuationDb,
    rxMbps: raw.rxMbps ?? 0,
    txMbps: raw.txMbps ?? 0,
    inOctets: raw.inOctets ?? 0,
    outOctets: raw.outOctets ?? 0,
  };
}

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
    sysObjectID?: string;
    sysLocation?: string;
    sysUpTimeSeconds?: number;
    cpuPercent?: number | null;
    memoryPercent?: number | null;
    temperatureC?: number | null;
    extraMetrics?: Array<{ label: string; oid: string; value: string }>;
  };
  interfaces?: ISnmpInterfaceSnapshot[];
  onuOpticalSnapshot?: ISnmpOnuOpticalSnapshot[];
  pollDurationMs?: number;
}

const POLL_CONCURRENCY = 10;

/** Maps a trap to an alarm type, or null when it does not describe a link or power event. */
export function classifyTrap(
  trapOid: string,
  varbinds: Record<string, unknown>,
  genericTrap?: number
): SnmpAlarmEventType | null {
  const values = Object.values(varbinds).map(String).join(' ');
  if (/dying[\s_-]*gasp|power[\s_-]*(off|fail|loss|down)/i.test(values)) return 'DYING_GASP';
  if (trapOid === TRAP_OIDS.linkUp || genericTrap === 3) return 'LINK_UP';
  if (trapOid === TRAP_OIDS.linkDown || genericTrap === 2) return 'LINK_DOWN';
  if (/\blos\b|loss of signal/i.test(values)) return 'PON_LOS';
  if (/\b(link|port|onu|ont|pon)\b.*\b(down|offline|fail\w*)\b/i.test(values)) return 'LINK_DOWN';
  return null;
}

export class SnmpService {
  private static pollerTimer: NodeJS.Timeout | null = null;
  private static isPollingCycle = false;
  private static inFlightTargetPolls = new Set<string>();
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
      const level = target.v3PrivKey && target.v3AuthKey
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
          10,
          (varbinds) => {
            for (const vb of varbinds || []) {
              if (!netSnmp.isVarbindError(vb)) {
                rows.push({ oid: vb.oid, value: vb.value });
              }
              if (rows.length >= maxRows) {
                finish();
                return true; // net-snmp convention: return true to STOP walking
              }
            }
            return false; // net-snmp convention: return false to CONTINUE walking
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
   * Read-only Enterprise MIB Walk for OLT CPU/Temp/Memory + ONU Optical Power & Ranging Distance.
   */
  private static async pollVendorOpticalAndRanging(
    session: netSnmp.Session,
    target: ISnmpTarget,
    currentCpu: number | null,
    currentMem: number | null,
    currentTemp: number | null,
    isEponHint = false,
    ifIndexToPonOnu?: Map<string, { pon: string; onu: string }>
  ): Promise<{
    cpuPercent: number | null;
    memoryPercent: number | null;
    temperatureC: number | null;
    extraMetrics: Array<{ label: string; oid: string; value: string }>;
    onuSnapshots: ISnmpOnuOpticalSnapshot[];
  }> {
    let cpuPercent = currentCpu;
    let memoryPercent = currentMem;
    let temperatureC = currentTemp;
    const extraMetrics: Array<{ label: string; oid: string; value: string }> = [];
    const byKey = new Map<string, Partial<ISnmpOnuOpticalSnapshot>>();
    const ensure = (suffix: string, isEponStyle = false) => {
      const mapped = ifIndexToPonOnu?.get(suffix);
      let ponPort: string;
      let onuIndex: string;
      if (mapped) {
        ponPort = mapped.pon;
        onuIndex = mapped.onu;
      } else {
        const parts = suffix.split('.').filter(Boolean);
        onuIndex = parts[parts.length - 1] || suffix;
        const ponNum = parts.length >= 2 ? parts[parts.length - 2] : '1';
        ponPort = isEponStyle
          ? `EPON0/${ponNum}`
          : parts.length >= 2
          ? `PON-${parts.slice(0, -1).join('/')}`
          : 'PON-1';
      }
      const mapKey = `${ponPort.toUpperCase()}#${onuIndex}`;
      if (!byKey.has(mapKey)) {
        byKey.set(mapKey, { ponPort, onuIndex, status: isEponStyle ? 'offline' : 'online' });
      }
      return byKey.get(mapKey)!;
    };

    try {
      const vendor = String(target.vendor || '').toUpperCase();

      if (['SYROTECH', 'VSOL', 'DBC', 'NETLINK', 'OPTILINK'].includes(vendor)) {
        // Direct V1600D OLT Chassis CPU & Temperature scalars + sysInfo
        const [v10Scalars, sysInfoRows, tempRows, nscrtvSysRows] = await Promise.all([
          this.snmpGet(session, [VENDOR_ENTERPRISE_OIDS.vsolCpu10, VENDOR_ENTERPRISE_OIDS.vsolTemp10]).catch(() => ({} as Record<string, any>)),
          this.snmpSubtree(session, VENDOR_ENTERPRISE_OIDS.v1600dSysInfo, 60),
          temperatureC == null ? this.snmpSubtree(session, VENDOR_ENTERPRISE_OIDS.vsolTemp, 16) : Promise.resolve([]),
          this.snmpSubtree(session, VENDOR_ENTERPRISE_OIDS.nscrtvDeviceRoot, 40),
        ]);

        if (cpuPercent == null && v10Scalars[VENDOR_ENTERPRISE_OIDS.vsolCpu10] !== undefined) {
          const v = bufferOrValToNumber(v10Scalars[VENDOR_ENTERPRISE_OIDS.vsolCpu10]);
          if (v >= 0 && v <= 100) cpuPercent = Math.round(v);
        }
        if (temperatureC == null && v10Scalars[VENDOR_ENTERPRISE_OIDS.vsolTemp10] !== undefined) {
          const rawT = bufferOrValToNumber(v10Scalars[VENDOR_ENTERPRISE_OIDS.vsolTemp10]);
          const t = rawT > 150 ? rawT / 10 : rawT;
          if (t >= 15 && t <= 110) temperatureC = Number(t.toFixed(1));
        }

        for (const row of [...sysInfoRows, ...nscrtvSysRows]) {
          const text = bufferOrValToString(row.value);
          const num = bufferOrValToNumber(row.value);
          const isNscrtv = row.oid.startsWith(VENDOR_ENTERPRISE_OIDS.nscrtvDeviceRoot);
          const tail = row.oid.slice((isNscrtv ? VENDOR_ENTERPRISE_OIDS.nscrtvDeviceRoot : VENDOR_ENTERPRISE_OIDS.v1600dSysInfo).length + 1);
          if (text) {
            extraMetrics.push({ label: isNscrtv ? `NSCRTV.${tail}` : `OLT Sys.${tail}`, oid: row.oid, value: text });
          }
          if (cpuPercent == null && /cpu/i.test(text)) {
            const m = text.match(/(\d+(?:\.\d+)?)\s*%/);
            if (m) cpuPercent = Math.round(Number(m[1]));
          }
          if (memoryPercent == null && /mem|ram/i.test(text)) {
            const m = text.match(/(\d+(?:\.\d+)?)\s*%/);
            if (m) memoryPercent = Math.round(Number(m[1]));
          }
          if (temperatureC == null && (/temp|celsius|°c/i.test(text) || /^2[5-9]$|^[3-7]\d$/.test(text))) {
            const m = text.match(/(\d+(?:\.\d+)?)/);
            const val = m ? Number(m[1]) : num;
            if (val >= 20 && val <= 95) temperatureC = Number(val.toFixed(1));
          }
          if (cpuPercent == null && tail === '1.0' && num >= 0 && num <= 100 && /^\d+$/.test(text)) {
            cpuPercent = Math.round(num);
          }
        }
        if (temperatureC == null && tempRows.length > 0) {
          const t = bufferOrValToNumber(tempRows[0].value);
          if (t > 0 && t < 130) temperatureC = Number(t.toFixed(1));
        }

        if (isEponHint) {
          // Helper to walk exact table columns in gentle batches of 3 (prevents multi-column truncation at row limit)
          const walkTableCols = async (tableBase: string, cols: number[], maxPerCol = 500) => {
            const allRows: Array<{ oid: string; value: any }> = [];
            for (let i = 0; i < cols.length; i += 3) {
              const batch = cols.slice(i, i + 3);
              const resArr = await Promise.all(
                batch.map((c) => this.snmpSubtree(session, `${tableBase}.1.${c}`, maxPerCol))
              );
              for (const rows of resArr) {
                for (const r of rows) allRows.push(r);
              }
            }
            return allRows;
          };

          // Helper to group flat or [pon].[onu] indexed V1600D rows before assigning to byKey
          const collectTableRows = (rows: Array<{ oid: string; value: any }>, baseOid: string) => {
            const byRawIdx = new Map<string, { ponHint?: string; onuHint?: string; cols: Array<{ col: number; value: any }> }>();
            for (const r of rows) {
              const suffix = r.oid.slice(baseOid.length + 1);
              const segs = suffix.split('.').filter(Boolean);
              if (segs.length < 3) continue;
              const col = Number(segs[1]);
              const rawIdx = segs.slice(2).join('.');
              if (!byRawIdx.has(rawIdx)) {
                byRawIdx.set(rawIdx, {
                  ...(segs.length >= 4 ? { ponHint: segs[2], onuHint: segs[3] } : {}),
                  cols: [],
                });
              }
              byRawIdx.get(rawIdx)!.cols.push({ col, value: r.value });
            }
            return byRawIdx;
          };

          // 1) Walk specific V1600D columns directly so Rx/Tx/Distance/MAC never get starved by columns 1..4
          const [authInfoRows, rttRows, status25Rows, snInfoRows] = await Promise.all([
            walkTableCols(VENDOR_ENTERPRISE_OIDS.v1600dOnuAuthInfoTable, [2, 3, 4, 5, 6, 10], 400),
            walkTableCols(VENDOR_ENTERPRISE_OIDS.v1600dOnuRttTable, [1, 2, 3], 400),
            walkTableCols(VENDOR_ENTERPRISE_OIDS.v1600dOnuStatus25, [1, 2, 3, 4, 17], 400),
            walkTableCols(VENDOR_ENTERPRISE_OIDS.v1600dOnuSnInfoTable, [3, 5], 400),
          ]);
          const [optRows, opmPowerRows, authModeRows] = await Promise.all([
            walkTableCols(VENDOR_ENTERPRISE_OIDS.v1600dOnuOptics, [2, 3, 4, 5, 6, 7], 400),
            walkTableCols(VENDOR_ENTERPRISE_OIDS.v1600dOnuOpmPower, [2, 3, 4], 400),
            this.snmpSubtree(session, VENDOR_ENTERPRISE_OIDS.v1600dOnuAuthEntry, 300),
          ]);
          const [nscrtvInfoRows, nscrtvOptRows] = await Promise.all([
            this.snmpSubtree(session, VENDOR_ENTERPRISE_OIDS.nscrtvOnuInfoEntry, 400),
            this.snmpSubtree(session, VENDOR_ENTERPRISE_OIDS.nscrtvOnuOpticalEntry, 400),
          ]);

          // Fallback to alternate .37950.12.* root (without .1.1.5 prefix) if primary V1600D optical/RTT tables are empty
          const [altOptRows, altOpmRows, altRttRows] =
            optRows.length === 0 && opmPowerRows.length === 0
              ? await Promise.all([
                  walkTableCols(VENDOR_ENTERPRISE_OIDS.vsolEponRx, [2, 3, 4, 5, 6, 7], 300),
                  walkTableCols(VENDOR_ENTERPRISE_OIDS.vsolEponOpmAlt, [2, 3, 4], 300),
                  walkTableCols('1.3.6.1.4.1.37950.12.1.17', [1, 2, 3], 300),
                ])
              : [[], [], []];

          // Table: onuAuthInfoTable (.12.1.12.1): .2=ponNo, .3=llid/onuNo, .4=lineStatus, .5/.6=macAddr, .10=onuInterface
          for (const [rawIdx, group] of collectTableRows(authInfoRows, VENDOR_ENTERPRISE_OIDS.v1600dOnuAuthInfoTable)) {
            let pon = group.ponHint;
            let onu = group.onuHint;
            for (const c of group.cols) {
              const txt = bufferOrValToString(c.value);
              if (c.col === 2) {
                const n = bufferOrValToNumber(c.value);
                if (n > 0 && n <= 16) pon = pon || String(n);
              } else if (c.col === 3) {
                const n = bufferOrValToNumber(c.value);
                if (n > 0 && n <= 256) onu = onu || String(n);
              } else if (c.col === 10 || /epon\s*0?(\d+)[/:_](\d+)/i.test(txt)) {
                const ifaceM = txt.match(/(\d+)[/:_](\d+)/);
                if (ifaceM) {
                  pon = ifaceM[1];
                  onu = ifaceM[2];
                }
              }
            }
            const entry = ensure(`${pon || '1'}.${onu || rawIdx}`, true);
            for (const c of group.cols) {
              const mac = extractMacAddress(c.value);
              if (mac) entry.macAddress = entry.macAddress || mac;
              const txt = bufferOrValToString(c.value).toLowerCase();
              if (c.col === 4) {
                if (txt.includes('up') || txt.includes('online')) entry.status = 'online';
                else if (txt.includes('los')) entry.status = 'los';
                else if (txt.includes('dying')) entry.status = 'dying_gasp';
                else if (txt.includes('down') || txt.includes('off')) entry.status = 'offline';
              } else if (c.col === 10 && txt && !entry.serialNumber && !/^epon/i.test(txt)) {
                entry.serialNumber = bufferOrValToString(c.value);
              }
            }
          }

          // Table: onuSnInfoTable (.12.2.1.2.1): .3=serial/desc, .5=macAddr
          for (const [rawIdx, group] of collectTableRows(snInfoRows, VENDOR_ENTERPRISE_OIDS.v1600dOnuSnInfoTable)) {
            const key = group.ponHint && group.onuHint ? `${group.ponHint}.${group.onuHint}` : rawIdx;
            const entry = ensure(key, true);
            for (const c of group.cols) {
              const mac = extractMacAddress(c.value);
              if (mac) entry.macAddress = entry.macAddress || mac;
              else if (c.col === 3) {
                const s = bufferOrValToString(c.value);
                if (s && !/^\d+$/.test(s)) entry.serialNumber = entry.serialNumber || s;
              }
            }
          }

          // Fallback MAC / serial capture from .12.1.1 if any
          for (const r of authModeRows) {
            const suffix = r.oid.slice(VENDOR_ENTERPRISE_OIDS.v1600dOnuAuthEntry.length + 1);
            const segs = suffix.split('.').filter(Boolean);
            if (segs.length < 3) continue;
            const col = Number(segs[1]);
            const idxSuffix = segs.slice(2).join('.');
            const entry = ensure(idxSuffix, true);
            const mac = extractMacAddress(r.value);
            if (mac) entry.macAddress = entry.macAddress || mac;
            else {
              const s = bufferOrValToString(r.value);
              if ((col === 2 || col === 3) && s && !/^\d+$/.test(s)) entry.serialNumber = entry.serialNumber || s;
            }
          }

          // Table: onuRttTable (.12.1.17.1 & alt): .1=ponNo, .2=onuNo, .3=rttValue (TQ or meters)
          const parseRttTable = (rows: Array<{ oid: string; value: any }>, baseOid: string) => {
            for (const [rawIdx, group] of collectTableRows(rows, baseOid)) {
              let pon = group.ponHint;
              let onu = group.onuHint;
              for (const c of group.cols) {
                const n = bufferOrValToNumber(c.value);
                if (c.col === 1 && !pon && n > 0 && n <= 16) pon = String(n);
                else if (c.col === 2 && !onu && n > 0 && n <= 256) onu = String(n);
              }
              const entry = ensure(`${pon || '1'}.${onu || rawIdx}`, true);
              for (const c of group.cols) {
                if (c.col !== 3) continue;
                const txt = bufferOrValToString(c.value);
                const mMatch = txt.match(/(\d+(?:\.\d+)?)\s*m\b/i);
                const kmMatch = txt.match(/(\d+(?:\.\d+)?)\s*km\b/i);
                const tqMatch = txt.match(/(\d+)\s*tq/i);
                const rawNum = extractFloat(c.value) ?? bufferOrValToNumber(c.value);
                if (kmMatch) {
                  entry.distanceMeters = Math.round(Number(kmMatch[1]) * 1000);
                } else if (mMatch) {
                  entry.distanceMeters = Math.round(Number(mMatch[1]));
                } else if (tqMatch) {
                  entry.rttTimeQuanta = Number(tqMatch[1]);
                } else if (rawNum > 0 && rawNum < 65535) {
                  entry.rttTimeQuanta = Math.round(rawNum);
                }
              }
            }
          };
          parseRttTable(rttRows, VENDOR_ENTERPRISE_OIDS.v1600dOnuRttTable);
          if (altRttRows.length > 0) parseRttTable(altRttRows, '1.3.6.1.4.1.37950.12.1.17');

          // Table: onuAuthInfo2Table (.12.1.25.1): .1=ponNo, .2=onuNo, .3=lineStatus, .4=macAddr, .17=distanceMeters
          for (const [rawIdx, group] of collectTableRows(status25Rows, VENDOR_ENTERPRISE_OIDS.v1600dOnuStatus25)) {
            let pon = group.ponHint;
            let onu = group.onuHint;
            for (const c of group.cols) {
              const n = bufferOrValToNumber(c.value);
              if (c.col === 1 && !pon && n > 0 && n <= 16) pon = String(n);
              else if (c.col === 2 && !onu && n > 0 && n <= 256) onu = String(n);
            }
            const entry = ensure(`${pon || '1'}.${onu || rawIdx}`, true);
            for (const c of group.cols) {
              const code = bufferOrValToNumber(c.value);
              const txt = bufferOrValToString(c.value).toLowerCase();
              const mac = extractMacAddress(c.value);
              if (mac && (c.col === 4 || c.col === 5 || c.col === 6 || !entry.macAddress)) {
                entry.macAddress = entry.macAddress || mac;
              }
              if (c.col === 17 && code > 0 && code < 50000) {
                entry.distanceMeters = code;
              } else if (c.col === 3) {
                if (txt.includes('up') || txt.includes('online')) entry.status = 'online';
                else if (txt.includes('los')) entry.status = 'los';
                else if (txt.includes('dying') || txt.includes('pwr')) entry.status = 'dying_gasp';
                else if (txt.includes('down') || txt.includes('off')) entry.status = 'offline';
              } else if (txt.includes('up') || txt.includes('online')) {
                entry.status = 'online';
              } else if (txt.includes('los')) {
                entry.status = 'los';
              } else if (txt.includes('dying') || txt.includes('pwr')) {
                entry.status = 'dying_gasp';
              } else if (txt.includes('down') || txt.includes('off')) {
                entry.status = 'offline';
              }
            }
          }

          // Table: onuOpmPowerTable (.12.2.1.14.1 & alt): .2=name, .3=rxPower, .4=txPower
          const parseOpmPowerTable = (rows: Array<{ oid: string; value: any }>, baseOid: string) => {
            for (const [rawIdx, group] of collectTableRows(rows, baseOid)) {
              let pon = group.ponHint;
              let onu = group.onuHint;
              for (const c of group.cols) {
                const nm = bufferOrValToString(c.value);
                const m = nm.match(/(\d+)[/:_](\d+)/);
                if (c.col === 2 && m) {
                  pon = pon || m[1];
                  onu = onu || m[2];
                }
              }
              const entry = ensure(`${pon || '1'}.${onu || rawIdx}`, true);
              for (const c of group.cols) {
                if (c.col === 2) {
                  const nm = bufferOrValToString(c.value);
                  const mac = extractMacAddress(c.value);
                  if (mac) entry.macAddress = entry.macAddress || mac;
                  if (nm) entry.serialNumber = entry.serialNumber || nm;
                } else if (c.col === 3) {
                  const dbm = parseOpticalDbm(c.value);
                  if (dbm !== null && dbm !== 0) {
                    entry.rxPowerDbm = dbm;
                    if (dbm <= -5 && dbm >= -40 && entry.status !== 'los' && entry.status !== 'dying_gasp') {
                      entry.status = 'online';
                    }
                  }
                } else if (c.col === 4) {
                  const dbm = parseOpticalDbm(c.value);
                  if (dbm !== null && dbm !== 0) entry.txPowerDbm = dbm;
                }
              }
            }
          };
          parseOpmPowerTable(opmPowerRows, VENDOR_ENTERPRISE_OIDS.v1600dOnuOpmPower);
          if (altOpmRows.length > 0) parseOpmPowerTable(altOpmRows, VENDOR_ENTERPRISE_OIDS.vsolEponOpmAlt);

          // Table: opmDiagInfoTable (.12.2.1.8.1 & alt)
          // Handles both firmware variants cleanly:
          // - Variant A (has col 7): .3=temp, .4=volt, .5=bias, .6=txPower, .7=rxPower
          // - Variant B (no col 7):  .2=temp, .3=volt, .4=bias, .5=txPower, .6=rxPower
          const parseOpmDiagTable = (rows: Array<{ oid: string; value: any }>, baseOid: string) => {
            for (const [rawIdx, group] of collectTableRows(rows, baseOid)) {
              let pon = group.ponHint;
              let onu = group.onuHint;
              const colMap = new Map<number, any>();
              for (const c of group.cols) {
                colMap.set(c.col, c.value);
                const n = bufferOrValToNumber(c.value);
                if (c.col === 1 && !pon && n > 0 && n <= 16) pon = String(n);
              }
              const col2Str = colMap.has(2) ? bufferOrValToString(colMap.get(2)) : '';
              const hasCol7 = colMap.has(7);
              const isVariantA = hasCol7 || (/^\d+$/.test(col2Str) && Number(col2Str) >= 1 && Number(col2Str) <= 256);
              if (isVariantA && !onu && /^\d+$/.test(col2Str)) {
                onu = col2Str;
              }

              const entry = ensure(`${pon || '1'}.${onu || rawIdx}`, true);
              const tempCol = isVariantA ? 3 : 2;
              const voltCol = isVariantA ? 4 : 3;
              const biasCol = isVariantA ? 5 : 4;
              const txCol = isVariantA ? 6 : 5;
              const rxCol = isVariantA ? 7 : 6;

              if (colMap.has(tempCol)) {
                const t = extractFloat(colMap.get(tempCol));
                if (t !== null && t > -10 && t < 110) entry.opticalTempC = Number(t.toFixed(1));
              }
              if (colMap.has(voltCol)) {
                const v = extractFloat(colMap.get(voltCol));
                if (v !== null && v > 0 && v < 15) entry.opticalVoltageV = Number(v.toFixed(2));
              }
              if (colMap.has(biasCol)) {
                const b = extractFloat(colMap.get(biasCol));
                if (b !== null && b >= 0 && b < 200) entry.laserBiasMa = Number(b.toFixed(2));
              }
              if (colMap.has(txCol)) {
                const dbm = parseOpticalDbm(colMap.get(txCol));
                if (dbm !== null && dbm !== 0) entry.txPowerDbm = dbm;
              }
              if (colMap.has(rxCol)) {
                const dbm = parseOpticalDbm(colMap.get(rxCol));
                if (dbm !== null && dbm !== 0) {
                  entry.rxPowerDbm = dbm;
                  if (dbm <= -5 && dbm >= -40 && entry.status !== 'los' && entry.status !== 'dying_gasp') {
                    entry.status = 'online';
                  }
                }
              }
            }
          };
          parseOpmDiagTable(optRows, VENDOR_ENTERPRISE_OIDS.v1600dOnuOptics);
          if (altOptRows.length > 0) parseOpmDiagTable(altOptRows, VENDOR_ENTERPRISE_OIDS.vsolEponRx);

          // Parse NSCRTV-EPON-ONU-MIB (.17409.2.3.4) if present
          const decodeNscrtvIdx = (rawIdx: string) => {
            const parts = rawIdx.split('.').filter(Boolean);
            if (parts.length >= 2) return parts.slice(-2).join('.');
            const n = Number(parts[0]);
            if (Number.isFinite(n) && n > 65535) {
              const onuId = n & 0xff;
              const ponRaw = (n >> 8) & 0xff;
              return `${ponRaw}.${onuId}`;
            }
            return `1.${parts[0] || '1'}`;
          };

          for (const r of nscrtvInfoRows) {
            const suffix = r.oid.slice(VENDOR_ENTERPRISE_OIDS.nscrtvOnuInfoEntry.length + 1);
            const dot = suffix.indexOf('.');
            if (dot < 0) continue;
            const col = Number(suffix.slice(0, dot));
            const entry = ensure(decodeNscrtvIdx(suffix.slice(dot + 1)), true);
            const mac = extractMacAddress(r.value);
            if (mac && (col === 6 || !entry.macAddress)) {
              entry.macAddress = entry.macAddress || mac;
            } else if (col === 7) {
              const st = bufferOrValToNumber(r.value);
              entry.status = st === 1 ? 'online' : st === 2 ? 'offline' : 'offline';
            }
          }

          for (const r of nscrtvOptRows) {
            const suffix = r.oid.slice(VENDOR_ENTERPRISE_OIDS.nscrtvOnuOpticalEntry.length + 1);
            const dot = suffix.indexOf('.');
            if (dot < 0) continue;
            const col = Number(suffix.slice(0, dot));
            const entry = ensure(decodeNscrtvIdx(suffix.slice(dot + 1)), true);
            const val = bufferOrValToNumber(r.value);
            if (col === 4) {
              const dbm = Number((val / 100).toFixed(2));
              if (dbm >= -45 && dbm <= 10) {
                entry.rxPowerDbm = dbm;
                if (dbm <= -5 && dbm >= -40) entry.status = 'online';
              }
            } else if (col === 5) {
              const dbm = Number((val / 100).toFixed(2));
              if (dbm >= -20 && dbm <= 15) entry.txPowerDbm = dbm;
            } else if (col === 6) {
              entry.laserBiasMa = Number((val / 100).toFixed(2));
            } else if (col === 7) {
              entry.opticalVoltageV = Number((val / 100).toFixed(2));
            } else if (col === 8) {
              entry.opticalTempC = Number((val / 100).toFixed(1));
            }
          }

          // Fallback to BDCOM .3320 tree if neither V1600D nor NSCRTV yielded ONU optical/distance rows
          if (byKey.size === 0) {
            const [stR, dR, rttR, rxR] = await Promise.all([
              this.snmpSubtree(session, VENDOR_ENTERPRISE_OIDS.bdcomOnuStatus, 250),
              this.snmpSubtree(session, VENDOR_ENTERPRISE_OIDS.bdcomOnuDistance, 250),
              this.snmpSubtree(session, VENDOR_ENTERPRISE_OIDS.bdcomOnuRtt, 250),
              this.snmpSubtree(session, VENDOR_ENTERPRISE_OIDS.bdcomOnuRx, 250),
            ]);
            for (const r of stR) ensure(r.oid.slice(VENDOR_ENTERPRISE_OIDS.bdcomOnuStatus.length + 1), true).status = bufferOrValToNumber(r.value) === 1 ? 'online' : 'offline';
            for (const r of dR) ensure(r.oid.slice(VENDOR_ENTERPRISE_OIDS.bdcomOnuDistance.length + 1), true).distanceMeters = bufferOrValToNumber(r.value);
            for (const r of rttR) ensure(r.oid.slice(VENDOR_ENTERPRISE_OIDS.bdcomOnuRtt.length + 1), true).rttTimeQuanta = bufferOrValToNumber(r.value);
            for (const r of rxR) ensure(r.oid.slice(VENDOR_ENTERPRISE_OIDS.bdcomOnuRx.length + 1), true).rxPowerDbm = parseOpticalDbm(r.value);
          }
        } else {
          const [gponRxRows, gponTxRows, gponStateRows] = await Promise.all([
            this.snmpSubtree(session, VENDOR_ENTERPRISE_OIDS.vsolGponRx, 200),
            this.snmpSubtree(session, VENDOR_ENTERPRISE_OIDS.vsolGponTx, 200),
            this.snmpSubtree(session, VENDOR_ENTERPRISE_OIDS.vsolGponRunState, 200),
          ]);
          for (const r of gponStateRows) {
            const suffix = r.oid.slice(VENDOR_ENTERPRISE_OIDS.vsolGponRunState.length + 1);
            const code = bufferOrValToNumber(r.value);
            const entry = ensure(suffix);
            entry.status = code === 3 ? 'online' : code === 4 ? 'los' : code === 6 ? 'dying_gasp' : 'offline';
          }
          for (const r of gponRxRows) {
            const suffix = r.oid.slice(VENDOR_ENTERPRISE_OIDS.vsolGponRx.length + 1);
            ensure(suffix).rxPowerDbm = parseOpticalDbm(r.value);
          }
          for (const r of gponTxRows) {
            const suffix = r.oid.slice(VENDOR_ENTERPRISE_OIDS.vsolGponTx.length + 1);
            ensure(suffix).txPowerDbm = parseOpticalDbm(r.value);
          }
        }
      } else if (vendor === 'BDCOM' || vendor === 'CDATA') {
        const [statusRows, distRows, rttRows, rxRows] = await Promise.all([
          this.snmpSubtree(session, VENDOR_ENTERPRISE_OIDS.bdcomOnuStatus, 250),
          this.snmpSubtree(session, VENDOR_ENTERPRISE_OIDS.bdcomOnuDistance, 250),
          this.snmpSubtree(session, VENDOR_ENTERPRISE_OIDS.bdcomOnuRtt, 250),
          this.snmpSubtree(session, VENDOR_ENTERPRISE_OIDS.bdcomOnuRx, 250),
        ]);
        for (const r of statusRows) {
          const suffix = r.oid.slice(VENDOR_ENTERPRISE_OIDS.bdcomOnuStatus.length + 1);
          ensure(suffix).status = bufferOrValToNumber(r.value) === 1 ? 'online' : 'offline';
        }
        for (const r of distRows) {
          const suffix = r.oid.slice(VENDOR_ENTERPRISE_OIDS.bdcomOnuDistance.length + 1);
          ensure(suffix).distanceMeters = bufferOrValToNumber(r.value);
        }
        for (const r of rttRows) {
          const suffix = r.oid.slice(VENDOR_ENTERPRISE_OIDS.bdcomOnuRtt.length + 1);
          ensure(suffix).rttTimeQuanta = bufferOrValToNumber(r.value);
        }
        for (const r of rxRows) {
          const suffix = r.oid.slice(VENDOR_ENTERPRISE_OIDS.bdcomOnuRx.length + 1);
          ensure(suffix).rxPowerDbm = parseOpticalDbm(r.value);
        }
      } else if (vendor === 'HUAWEI') {
        const [statusRows, distRows, rxRows] = await Promise.all([
          this.snmpSubtree(session, VENDOR_ENTERPRISE_OIDS.huaweiOnuStatus, 250),
          this.snmpSubtree(session, VENDOR_ENTERPRISE_OIDS.huaweiOnuDistance, 250),
          this.snmpSubtree(session, VENDOR_ENTERPRISE_OIDS.huaweiGponRx, 250),
        ]);
        for (const r of statusRows) {
          const suffix = r.oid.slice(VENDOR_ENTERPRISE_OIDS.huaweiOnuStatus.length + 1);
          ensure(suffix).status = bufferOrValToNumber(r.value) === 1 ? 'online' : 'offline';
        }
        for (const r of distRows) {
          const suffix = r.oid.slice(VENDOR_ENTERPRISE_OIDS.huaweiOnuDistance.length + 1);
          ensure(suffix).distanceMeters = bufferOrValToNumber(r.value);
        }
        for (const r of rxRows) {
          const suffix = r.oid.slice(VENDOR_ENTERPRISE_OIDS.huaweiGponRx.length + 1);
          ensure(suffix).rxPowerDbm = parseOpticalDbm(r.value);
        }
      } else if (vendor === 'ZTE') {
        const phaseRows = await this.snmpSubtree(session, VENDOR_ENTERPRISE_OIDS.zteOnuPhaseState, 250);
        for (const r of phaseRows) {
          const suffix = r.oid.slice(VENDOR_ENTERPRISE_OIDS.zteOnuPhaseState.length + 1);
          const raw = bufferOrValToNumber(r.value);
          ensure(suffix).status =
            raw === 3 ? 'online' : raw === 4 ? 'los' : raw === 5 ? 'dying_gasp' : 'offline';
        }
      }
    } catch {
      // Vendor subtree unsupported on this firmware; IF-MIB interface poll remains intact
    }

    const onuSnapshots = Array.from(byKey.values()).map((o) => calculateOnuRangingMetrics(o));
    return {
      cpuPercent,
      memoryPercent,
      temperatureC,
      extraMetrics: extraMetrics.slice(0, 24),
      onuSnapshots,
    };
  }

  /**
   * Complete Read-Only Phase-2 OLT Discovery Dump:
   * Fetches sysDescr, sysObjectID, enterprise OID walk, DOT3-EPON MIB, and Bridge MAC tables.
   */
  static async discoverOltComplete(target: ISnmpTarget) {
    const startedAt = Date.now();
    const session = this.createReadOnlySession(target);
    try {
      const sysMap = await this.snmpGet(session, [
        MIB_OIDS.sysDescr,
        MIB_OIDS.sysObjectID,
        MIB_OIDS.sysName,
        MIB_OIDS.sysLocation,
        MIB_OIDS.sysUpTime,
      ]);

      const sysDescr = bufferOrValToString(sysMap[MIB_OIDS.sysDescr]);
      const sysObjectID = bufferOrValToString(sysMap[MIB_OIDS.sysObjectID]);
      const sysName = bufferOrValToString(sysMap[MIB_OIDS.sysName]) || target.name;
      const sysLocation = bufferOrValToString(sysMap[MIB_OIDS.sysLocation]);
      const sysUpTimeSeconds = Math.floor(bufferOrValToNumber(sysMap[MIB_OIDS.sysUpTime]) / 100);

      // Extract actual enterprise root (e.g. 1.3.6.1.4.1.<entId>)
      const entMatch = sysObjectID.replace(/^\.+/, '').match(/^(1\.3\.6\.1\.4\.1\.\d+)/);
      const detectedEnterpriseRoot = entMatch ? entMatch[1] : null;

      const enterpriseRoots = Array.from(
        new Set(
          [
            detectedEnterpriseRoot,
            '1.3.6.1.4.1.37950.1.1.5.10.12',
            '1.3.6.1.4.1.37950.1.1.5.11',
            '1.3.6.1.4.1.37950.1.1.5.12.1.12',
            '1.3.6.1.4.1.37950.1.1.5.12.1.17',
            '1.3.6.1.4.1.37950.1.1.5.12.1.25',
            '1.3.6.1.4.1.37950.1.1.5.12.2.1.2',
            '1.3.6.1.4.1.37950.1.1.5.12.2.1.8',
            '1.3.6.1.4.1.37950.1.1.5.12.2.1.14',
            '1.3.6.1.4.1.37950.1.1.5.12.1',
            '1.3.6.1.4.1.37950.1.1.5.12.2',
            '1.3.6.1.4.1.37950.1.1.5.13',
            '1.3.6.1.4.1.37950.12',
            '1.3.6.1.4.1.17409.2.3.4',
            '1.3.6.1.4.1.3320.101',
          ].filter(Boolean) as string[]
        )
      );

      const enterpriseWalks: Record<string, Array<{ oid: string; text: string; hex?: string; num: number }>> = {};
      for (const root of enterpriseRoots) {
        const rows = await this.snmpSubtree(session, root, 300);
        if (rows.length > 0) {
          enterpriseWalks[root] = rows.map((r) => ({
            oid: r.oid,
            text: bufferOrValToString(r.value),
            ...(Buffer.isBuffer(r.value) ? { hex: r.value.toString('hex') } : {}),
            num: bufferOrValToNumber(r.value),
          }));
        }
      }

      const [dot3EponRows, dot1dMacRows, dot1qMacRows] = await Promise.all([
        this.snmpSubtree(session, '1.3.6.1.2.1.155', 200),
        this.snmpSubtree(session, '1.3.6.1.2.1.17.4.3', 200),
        this.snmpSubtree(session, '1.3.6.1.2.1.17.7.1.2.2', 200),
      ]);

      const formatRows = (rows: Array<{ oid: string; value: any }>) =>
        rows.map((r) => ({
          oid: r.oid,
          text: bufferOrValToString(r.value),
          ...(Buffer.isBuffer(r.value) ? { hex: r.value.toString('hex') } : {}),
          num: bufferOrValToNumber(r.value),
        }));

      const tablePrefixes: Record<string, number> = {};
      for (const list of Object.values(enterpriseWalks)) {
        for (const row of list) {
          const prefix = row.oid.split('.').slice(0, 11).join('.');
          tablePrefixes[prefix] = (tablePrefixes[prefix] || 0) + 1;
        }
      }

      return {
        success: true,
        discoveredAt: new Date().toISOString(),
        durationMs: Date.now() - startedAt,
        target: { id: target._id, name: target.name, ipAddress: target.ipAddress, snmpPort: target.snmpPort, vendor: target.vendor },
        system: { sysDescr, sysObjectID, sysName, sysLocation, sysUpTimeSeconds, detectedEnterpriseRoot },
        tablePrefixes,
        enterpriseWalks,
        dot3EponMib: formatRows(dot3EponRows),
        bridgeMacTables: {
          dot1dTpFdb: formatRows(dot1dMacRows),
          dot1qTpFdb: formatRows(dot1qMacRows),
        },
        interfacesCount: target.interfaces?.length || 0,
        interfacesSample: (target.interfaces || []).slice(0, 30),
      };
    } finally {
      try {
        session.close();
      } catch {
        // Ignore
      }
    }
  }

  /**
   * Safe Read-Only OID subtree probe (used by MIB Inspector to inspect vendor enterprise OIDs live).
   */
  static async probeOidSubtree(
    target: ISnmpTarget,
    baseOid = '1.3.6.1.4.1.37950',
    maxRows = 120
  ): Promise<{ success: boolean; baseOid: string; count: number; rows: Array<{ oid: string; text: string; num: number }> }> {
    const cleanOid = String(baseOid || '1.3.6.1.4.1.37950').replace(/[^0-9.]/g, '').replace(/^\.+|\.+$/g, '') || '1.3.6.1.4.1.37950';
    const session = this.createReadOnlySession(target);
    try {
      const raw = await this.snmpSubtree(session, cleanOid, Math.min(200, Math.max(10, maxRows)));
      return {
        success: true,
        baseOid: cleanOid,
        count: raw.length,
        rows: raw.map((r) => ({
          oid: r.oid,
          text: bufferOrValToString(r.value),
          num: bufferOrValToNumber(r.value),
        })),
      };
    } finally {
      try {
        session.close();
      } catch {
        // Ignore
      }
    }
  }

  /**
   * Fast Read-Only SNMP connectivity diagnostic for Add/Test UI flow.
   */
  static async testTargetConnection(input: {
    ipAddress: string;
    snmpPort?: number;
    snmpVersion?: 'v1' | 'v2c' | 'v3';
    readOnlyCommunity?: string;
    v3Username?: string;
    v3AuthProtocol?: 'sha' | 'md5';
    v3AuthKey?: string;
    v3PrivProtocol?: 'aes' | 'des';
    v3PrivKey?: string;
  }) {
    const startedAt = Date.now();
    const port = Number(input.snmpPort || 161);
    const fakeTarget = {
      ipAddress: String(input.ipAddress || '').trim(),
      snmpPort: port,
      snmpVersion: input.snmpVersion || 'v2c',
      readOnlyCommunity: input.readOnlyCommunity || 'public',
      v3Username: input.v3Username,
      v3AuthProtocol: input.v3AuthProtocol || 'sha',
      v3AuthKey: input.v3AuthKey,
      v3PrivProtocol: input.v3PrivProtocol || 'des',
      v3PrivKey: input.v3PrivKey,
    } as ISnmpTarget;

    const session = this.createReadOnlySession(fakeTarget);
    try {
      const sysMap = await this.snmpGet(session, [
        MIB_OIDS.sysDescr,
        MIB_OIDS.sysName,
        MIB_OIDS.sysUpTime,
      ]);
      const upTicks = bufferOrValToNumber(sysMap[MIB_OIDS.sysUpTime]);
      return {
        success: true,
        reachable: true,
        latencyMs: Date.now() - startedAt,
        sysName: bufferOrValToString(sysMap[MIB_OIDS.sysName]) || input.ipAddress,
        sysDescr: bufferOrValToString(sysMap[MIB_OIDS.sysDescr]),
        sysUpTimeSeconds: upTicks > 0 ? Math.floor(upTicks / 100) : 0,
        diagnosis: 'CONNECTED',
        hint: 'SNMP Read-Only probe succeeded.',
      };
    } catch (err: any) {
      const msg = String(err?.message || 'Unknown SNMP error');
      const isTimeout = /timed out|timeout|econnrefused|ehostunreach/i.test(msg);
      return {
        success: false,
        reachable: false,
        latencyMs: Date.now() - startedAt,
        error: msg,
        diagnosis: isTimeout ? 'UDP_TIMEOUT' : 'SNMP_AUTH_ERROR',
        hint: isTimeout
          ? `No UDP SNMP reply from ${fakeTarget.ipAddress}:${port}. Verify MikroTik DST-NAT forwards external UDP ${port} -> OLT_IP:161 (many ISPs block UDP 161 externally; try 2161) and check OLT Login Access List / ACL.`
          : 'Device replied but rejected SNMP credentials. Verify Read-Only Community (v2c) or SNMPv3 Username / SHA / DES passwords.',
      };
    } finally {
      try {
        session.close();
      } catch {
        // Ignore
      }
    }
  }

  /**
   * Perform a strictly Read-Only SNMP poll on a target device (Public IP or VPN).
   */
  static async pollTargetDirect(target: ISnmpTarget): Promise<{
    success: boolean;
    error?: string;
    target: ISnmpTarget;
  }> {
    const lockKey = String(target._id);
    if (this.inFlightTargetPolls.has(lockKey)) {
      return { success: true, target };
    }
    this.inFlightTargetPolls.add(lockKey);
    const startedAt = Date.now();
    const session = this.createReadOnlySession(target);

    try {
      // 1. Basic System Identity & Health (MIB-II)
      const scalarOids = [
        MIB_OIDS.sysDescr,
        MIB_OIDS.sysObjectID,
        MIB_OIDS.sysUpTime,
        MIB_OIDS.sysName,
        MIB_OIDS.sysLocation,
        ...(target.vendor === 'MIKROTIK' ? [MIB_OIDS.mikrotikTemp, MIB_OIDS.mikrotikVoltage] : []),
      ];
      const sysMap = await this.snmpGet(session, scalarOids);

      const sysDescr = bufferOrValToString(sysMap[MIB_OIDS.sysDescr]);
      const sysObjectID = bufferOrValToString(sysMap[MIB_OIDS.sysObjectID]);
      const sysName = bufferOrValToString(sysMap[MIB_OIDS.sysName]) || target.name;
      const sysLocation = bufferOrValToString(sysMap[MIB_OIDS.sysLocation]);
      const upTicks = bufferOrValToNumber(sysMap[MIB_OIDS.sysUpTime]);
      const sysUpTimeSeconds = upTicks > 0 ? Math.floor(upTicks / 100) : target.systemSummary?.sysUpTimeSeconds;

      // CPU, Memory & Hardware Sensors via HOST-RESOURCES-MIB & ENTITY-SENSOR-MIB
      const [cpuRows, memDescrRows, memSizeRows, memUsedRows, sensorRows] = await Promise.all([
        this.snmpSubtree(session, MIB_OIDS.hrProcessorLoad, 32),
        this.snmpSubtree(session, MIB_OIDS.hrStorageDescr, 24),
        this.snmpSubtree(session, MIB_OIDS.hrStorageSize, 24),
        this.snmpSubtree(session, MIB_OIDS.hrStorageUsed, 24),
        this.snmpSubtree(session, MIB_OIDS.entitySensorValue, 32),
      ]);
      let cpuPercent: number | null = target.systemSummary?.cpuPercent ?? null;
      if (cpuRows.length > 0) {
        const vals = cpuRows.map((r) => bufferOrValToNumber(r.value)).filter((v) => v >= 0 && v <= 100);
        if (vals.length > 0) {
          cpuPercent = Math.round(vals.reduce((a, b) => a + b, 0) / vals.length);
        }
      }

      let memoryPercent: number | null = target.systemSummary?.memoryPercent ?? null;
      if (memDescrRows.length > 0 && memSizeRows.length > 0 && memUsedRows.length > 0) {
        const sizeByIdx = new Map(memSizeRows.map((r) => [r.oid.split('.').pop(), bufferOrValToNumber(r.value)]));
        const usedByIdx = new Map(memUsedRows.map((r) => [r.oid.split('.').pop(), bufferOrValToNumber(r.value)]));
        for (const r of memDescrRows) {
          const d = bufferOrValToString(r.value);
          if (/ram|physical memory|main memory/i.test(d)) {
            const idx = r.oid.split('.').pop();
            const sz = sizeByIdx.get(idx) || 0;
            const us = usedByIdx.get(idx) || 0;
            if (sz > 0) {
              memoryPercent = Math.min(100, Math.round((us / sz) * 100));
              break;
            }
          }
        }
      }

      let temperatureC: number | null = target.systemSummary?.temperatureC ?? null;
      if (target.vendor === 'MIKROTIK' && sysMap[MIB_OIDS.mikrotikTemp] !== undefined) {
        const rawT = bufferOrValToNumber(sysMap[MIB_OIDS.mikrotikTemp]);
        if (rawT > 0) temperatureC = rawT > 150 ? Number((rawT / 10).toFixed(1)) : rawT;
      }
      if (temperatureC == null && sensorRows.length > 0) {
        const cand = sensorRows
          .map((r) => bufferOrValToNumber(r.value))
          .find((v) => v >= 20 && v <= 95);
        if (cand !== undefined) temperatureC = Number(cand.toFixed(1));
      }

      // 2. Standard IF-MIB & IF-X-MIB Interface Table (query exact needed columns so large ONU tables never truncate)
      const ifCols = [
        { key: 'descr', oid: `${MIB_OIDS.ifTable}.2` },
        { key: 'speedBps', oid: `${MIB_OIDS.ifTable}.5` },
        { key: 'macRaw', oid: `${MIB_OIDS.ifTable}.6` },
        { key: 'adminCode', oid: `${MIB_OIDS.ifTable}.7` },
        { key: 'operCode', oid: `${MIB_OIDS.ifTable}.8` },
        { key: 'inOctets32', oid: `${MIB_OIDS.ifTable}.10` },
        { key: 'rxErrors', oid: `${MIB_OIDS.ifTable}.14` },
        { key: 'outOctets32', oid: `${MIB_OIDS.ifTable}.16` },
        { key: 'txErrors', oid: `${MIB_OIDS.ifTable}.20` },
        { key: 'ifName', oid: `${MIB_OIDS.ifXTable}.1` },
        { key: 'hcInOctets', oid: `${MIB_OIDS.ifXTable}.6` },
        { key: 'hcOutOctets', oid: `${MIB_OIDS.ifXTable}.10` },
        { key: 'highSpeedMbps', oid: `${MIB_OIDS.ifXTable}.15` },
        { key: 'alias', oid: `${MIB_OIDS.ifXTable}.18` },
      ];

      const ifDataMap = new Map<number, any>();
      const ensureIf = (idx: number) => {
        if (!ifDataMap.has(idx)) {
          ifDataMap.set(idx, { ifIndex: idx });
        }
        return ifDataMap.get(idx);
      };

      // Walk in small batches of 3 columns (gentle on Syrotech/V-SOL SNMPv3 & NAT)
      for (let i = 0; i < ifCols.length; i += 3) {
        const batch = ifCols.slice(i, i + 3);
        const results = await Promise.all(batch.map((c) => this.snmpSubtree(session, c.oid, 1200)));
        results.forEach((rows, bi) => {
          const colSpec = batch[bi];
          const prefixLen = colSpec.oid.length + 1;
          for (const row of rows) {
            const ifIdx = parseInt(row.oid.slice(prefixLen), 10);
            if (isNaN(ifIdx)) continue;
            const entry = ensureIf(ifIdx);
            if (colSpec.key === 'macRaw') {
              const mac = extractMacAddress(row.value);
              if (mac) entry.macAddress = mac;
            } else if (colSpec.key === 'descr' || colSpec.key === 'ifName' || colSpec.key === 'alias') {
              entry[colSpec.key] = bufferOrValToString(row.value);
            } else {
              entry[colSpec.key] = bufferOrValToNumber(row.value);
            }
          }
        });
      }

      const prevByIdx = new Map<number, ISnmpInterfaceSnapshot>();
      for (const prev of target.interfaces || []) {
        prevByIdx.set(prev.ifIndex, prev);
      }

      const elapsedSec = target.lastPolledAt
        ? Math.max(5, (Date.now() - new Date(target.lastPolledAt).getTime()) / 1000)
        : 0;

      const calcDelta = (curr: number, prevVal: number): number => {
        if (curr >= prevVal) return curr - prevVal;
        if (prevVal > 0 && prevVal < 0x1_0000_0000 && curr < 0x1_0000_0000) {
          return 0x1_0000_0000 - prevVal + curr;
        }
        return 0;
      };

      const interfaces: ISnmpInterfaceSnapshot[] = Array.from(ifDataMap.values())
        .filter((e) => e.ifName || e.descr)
        .map((e) => {
          const name = e.ifName || e.descr || `if-${e.ifIndex}`;
          const inOctets =
            e.hcInOctets && e.hcInOctets > 0 ? e.hcInOctets : e.inOctets32 ?? e.hcInOctets ?? 0;
          const outOctets =
            e.hcOutOctets && e.hcOutOctets > 0 ? e.hcOutOctets : e.outOctets32 ?? e.hcOutOctets ?? 0;
          const prev = prevByIdx.get(e.ifIndex);

          let rxMbps = 0;
          let txMbps = 0;
          if (prev && elapsedSec > 0) {
            const dIn = calcDelta(inOctets, prev.inOctets || 0);
            const dOut = calcDelta(outOctets, prev.outOctets || 0);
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

          const cls = classifyOltPort(name, e.alias, e.descr, target.portRoleOverrides);

          return {
            ifIndex: e.ifIndex,
            name,
            descr: e.descr || undefined,
            alias: e.alias || undefined,
            macAddress: e.macAddress,
            adminStatus,
            operStatus,
            speedMbps,
            rxMbps,
            txMbps,
            rxErrors: e.rxErrors || 0,
            txErrors: e.txErrors || 0,
            inOctets,
            outOctets,
            isPonPort: cls.isPonPort,
            isUplink: cls.isUplink,
            portMedia: cls.portMedia,
            portRole: cls.portRole,
            ponOpticalTxDbm: prev?.ponOpticalTxDbm ?? null,
            activeOnuCount: prev?.activeOnuCount,
            totalOnuCount: prev?.totalOnuCount,
          };
        })
        .sort((a, b) => a.ifIndex - b.ifIndex);

      const durationMs = Date.now() - startedAt;

      // 3. Multi-Vendor Read-Only OLT Health + ONU Optical Power & Distance Ranging (best-effort)
      let onuOpticalSnapshot: ISnmpOnuOpticalSnapshot[] = [];
      let extraMetrics: Array<{ label: string; oid: string; value: string }> = [];
      if (target.deviceRole === 'OLT') {
        const isEponHint =
          /epon|v1600d/i.test(sysDescr || '') ||
          interfaces.some((i) => /^epon/i.test(i.name || ''));
        const ifIndexToPonOnu = new Map<string, { pon: string; onu: string }>();
        for (const inf of interfaces) {
          const m = (inf.name || '').match(/^(epon|gpon|xgpon)0?(\d+)[/:_]?onu0?(\d+)$/i);
          if (m) {
            ifIndexToPonOnu.set(String(inf.ifIndex), {
              pon: `${m[1].toUpperCase()}0/${m[2]}`,
              onu: String(parseInt(m[3], 10)),
            });
          }
        }
        const vendorExtra = await this.pollVendorOpticalAndRanging(
          session,
          target,
          cpuPercent,
          memoryPercent,
          temperatureC,
          isEponHint,
          ifIndexToPonOnu
        );
        cpuPercent = vendorExtra.cpuPercent;
        memoryPercent = vendorExtra.memoryPercent;
        temperatureC = vendorExtra.temperatureC;
        extraMetrics = vendorExtra.extraMetrics;
        onuOpticalSnapshot = vendorExtra.onuSnapshots;
      }

      await this.ingestAndCorrelate(
        target,
        {
          systemSummary: {
            sysName,
            sysDescr,
            sysObjectID,
            sysLocation,
            sysUpTimeSeconds,
            cpuPercent,
            memoryPercent,
            temperatureC,
            extraMetrics,
          },
          interfaces,
          ...(onuOpticalSnapshot.length > 0 ? { onuOpticalSnapshot } : {}),
          pollDurationMs: Date.now() - startedAt || durationMs,
        },
        false
      );

      return { success: true, target };
    } catch (err: any) {
      const errMsg = err?.message || 'SNMP Read-Only poll timed out or unreachable';
      const wasOnline = target.status === 'online';
      target.status = 'offline';
      target.staleData = true;
      target.lastError = errMsg;
      target.lastPollDurationMs = Date.now() - startedAt;
      await target.save();

      await NocCollectionLog.create({
        tenantId: target.tenantId,
        targetId: target._id,
        targetName: target.name,
        method: 'SNMP',
        jobType: 'ONT_STATUS',
        status: 'FAILED',
        durationMs: target.lastPollDurationMs,
        itemsCollected: 0,
        errorMessage: errMsg,
      }).catch(() => {});

      await NocService.upsertDedupAlarm({
        tenantId: target.tenantId,
        targetId: target._id,
        sourceIp: target.ipAddress,
        targetName: target.name,
        severity: wasOnline ? 'critical' : 'warning',
        eventType: 'SNMP_POLL_FAILED',
        dedupKey: `POLLFAIL:${target._id}`,
        areaTag: target.locationName,
        message: `SNMP polling failed on ${target.name} (${target.ipAddress}): ${errMsg}`,
      }).catch(() => {});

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
      this.inFlightTargetPolls.delete(lockKey);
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
      const cls = classifyOltPort(inf.name, inf.alias, inf.descr, target.portRoleOverrides);
      return {
        ...inf,
        rxMbps,
        txMbps,
        isPonPort: cls.isPonPort,
        isUplink: cls.isUplink,
        portMedia: inf.portMedia || cls.portMedia,
        portRole: inf.portRole || cls.portRole,
      };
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

    // 2. Detect ONU Optical Drops & Auto-Synthesize EPON/GPON Logical ONU Interfaces (e.g. EPON01ONU1 -> EPON0/1 ONU-1)
    const onuSynthMap = new Map<string, ISnmpOnuOpticalSnapshot>();
    const existingList = Array.isArray(payload.onuOpticalSnapshot)
      ? payload.onuOpticalSnapshot
      : target.onuOpticalSnapshot || [];
    for (const o of existingList) {
      const norm = calculateOnuRangingMetrics(o);
      onuSynthMap.set(`${norm.ponPort.toUpperCase()}#${norm.onuIndex}`, norm);
    }

    const ponCounts = new Map<string, { total: number; active: number }>();
    for (const inf of nextInterfaces) {
      const m = inf.name.match(/^(epon|gpon|xgpon)0?(\d+)[/:_]?onu0?(\d+)$/i);
      if (m) {
        const prefix = m[1].toUpperCase();
        const ponPort = `${prefix}0/${m[2]}`;
        const onuIndex = String(parseInt(m[3], 10));
        const key = `${ponPort.toUpperCase()}#${onuIndex}`;
        const prevOnu = onuSynthMap.get(key);
        const hasActiveActivity =
          inf.operStatus === 'up' ||
          inf.rxMbps > 0 ||
          inf.txMbps > 0 ||
          (inf.operStatus === 'unknown' && (inf.inOctets > 0 || inf.outOctets > 0));
        const derivedStatus: ISnmpOnuOpticalSnapshot['status'] =
          hasActiveActivity
            ? 'online'
            : prevOnu && (prevOnu.status === 'los' || prevOnu.status === 'dying_gasp')
            ? prevOnu.status
            : prevOnu?.status === 'online'
            ? 'online'
            : 'offline';
        const merged = calculateOnuRangingMetrics({
          ...(prevOnu || {}),
          ponPort,
          onuIndex,
          serialNumber:
            prevOnu?.serialNumber ||
            (inf.alias && inf.alias !== inf.name ? inf.alias : undefined),
          macAddress: prevOnu?.macAddress || inf.macAddress,
          status: derivedStatus,
          rxMbps: inf.rxMbps || prevOnu?.rxMbps || 0,
          txMbps: inf.txMbps || prevOnu?.txMbps || 0,
          inOctets: inf.inOctets || prevOnu?.inOctets || 0,
          outOctets: inf.outOctets || prevOnu?.outOctets || 0,
        });
        onuSynthMap.set(key, merged);
      }
    }

    const nextOnus = Array.from(onuSynthMap.values());
    for (const onu of nextOnus) {
      const ponKey = onu.ponPort.toUpperCase();
      const c = ponCounts.get(ponKey) || { total: 0, active: 0 };
      c.total += 1;
      if (onu.status === 'online') c.active += 1;
      ponCounts.set(ponKey, c);
    }

    for (const inf of nextInterfaces) {
      if (inf.isPonPort) {
        const c = ponCounts.get(inf.name.toUpperCase());
        if (c) {
          inf.totalOnuCount = c.total;
          inf.activeOnuCount = c.active;
        }
      }
    }
    const normalizedIncomingOnus = nextOnus.length > 0 ? nextOnus : undefined;
    if (normalizedIncomingOnus && normalizedIncomingOnus.length > 0) {
      const losOnus = normalizedIncomingOnus.filter((o) => o.status === 'los');
      const dyingGaspOnus = normalizedIncomingOnus.filter((o) => o.status === 'dying_gasp');
      const lowSignalOnus = normalizedIncomingOnus.filter(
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

    const prevOnuMap = new Map<string, ISnmpOnuOpticalSnapshot>();
    for (const oldOnu of target.onuOpticalSnapshot || []) {
      prevOnuMap.set(`${(oldOnu.ponPort || '').toUpperCase()}#${oldOnu.onuIndex}`, oldOnu);
    }

    target.status = portsDown > 0 && portsUp === 0 ? 'degraded' : 'online';
    target.staleData = false;
    target.lastPolledAt = new Date();
    target.lastSuccessfulPollAt = target.lastPolledAt;
    if (payload.pollDurationMs !== undefined) target.lastPollDurationMs = payload.pollDurationMs;
    target.lastError = null;
    if (payload.systemSummary) {
      target.systemSummary = { ...target.systemSummary, ...payload.systemSummary };
    }
    if (nextInterfaces.length > 0) {
      target.interfaces = nextInterfaces;
    }
    if (nextOnus.length > 0) {
      target.onuOpticalSnapshot = nextOnus;
    }

    await NocService.recordPollTelemetry(
      target,
      prevOnuMap,
      target.collectionMode === 'LOCAL_AGENT' ? 'LOCAL_AGENT' : 'SNMP',
      payload.pollDurationMs || 0
    ).catch((e) => console.warn('[NocService] Telemetry recording warning:', e?.message));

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
    target.markModified('capabilities');
    await target.save();

    await this.emitTenantEvent(target.tenantId, 'snmp:telemetry', {
      targetId: String(target._id),
      name: target.name,
      status: target.status,
      lastPolledAt: target.lastPolledAt,
      totalRxMbps,
      totalTxMbps,
      portBreakdown: summarizeTargetPorts(target),
    });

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
   * Lightweight Read-Only Live Interface Traffic Poll (takes ~250-400 ms).
   * Walks ONLY interface operStatus + 32/64-bit octet counters to stream real-time Mbps without full ONU MIB walk.
   */
  static async pollTargetLiveTraffic(target: ISnmpTarget): Promise<{
    success: boolean;
    target: ISnmpTarget;
    error?: string;
  }> {
    if (target.collectionMode !== 'DIRECT_POLL') {
      return { success: true, target };
    }
    if (!target.interfaces || target.interfaces.length === 0) {
      return this.pollTargetDirect(target);
    }

    const startedAt = Date.now();
    const session = this.createReadOnlySession(target);
    try {
      const liveCols = [
        { key: 'operCode', oid: `${MIB_OIDS.ifTable}.8` },
        { key: 'inOctets32', oid: `${MIB_OIDS.ifTable}.10` },
        { key: 'outOctets32', oid: `${MIB_OIDS.ifTable}.16` },
        { key: 'hcInOctets', oid: `${MIB_OIDS.ifXTable}.6` },
        { key: 'hcOutOctets', oid: `${MIB_OIDS.ifXTable}.10` },
      ];

      const colMap = new Map<number, any>();
      const ensureRow = (idx: number) => {
        if (!colMap.has(idx)) colMap.set(idx, {});
        return colMap.get(idx);
      };

      const resArr = await Promise.all(
        liveCols.map((c) => this.snmpSubtree(session, c.oid, 1200))
      );
      resArr.forEach((rows, bi) => {
        const spec = liveCols[bi];
        const prefixLen = spec.oid.length + 1;
        for (const r of rows) {
          const idx = parseInt(r.oid.slice(prefixLen), 10);
          if (isNaN(idx)) continue;
          ensureRow(idx)[spec.key] = bufferOrValToNumber(r.value);
        }
      });

      const elapsedSec = target.lastPolledAt
        ? Math.max(1.5, (Date.now() - new Date(target.lastPolledAt).getTime()) / 1000)
        : 0;

      const calcDelta = (curr: number, prevVal: number): number => {
        if (curr >= prevVal) return curr - prevVal;
        if (prevVal > 0 && prevVal < 0x1_0000_0000 && curr < 0x1_0000_0000) {
          return 0x1_0000_0000 - prevVal + curr;
        }
        return 0;
      };

      const nextInterfaces: ISnmpInterfaceSnapshot[] = (target.interfaces || []).map((prev) => {
        const cur = colMap.get(prev.ifIndex);
        if (!cur) return prev;
        const inOctets =
          cur.hcInOctets && cur.hcInOctets > 0
            ? cur.hcInOctets
            : cur.inOctets32 ?? prev.inOctets ?? 0;
        const outOctets =
          cur.hcOutOctets && cur.hcOutOctets > 0
            ? cur.hcOutOctets
            : cur.outOctets32 ?? prev.outOctets ?? 0;
        let rxMbps = prev.rxMbps || 0;
        let txMbps = prev.txMbps || 0;
        if (elapsedSec > 0 && cur && (inOctets !== prev.inOctets || outOctets !== prev.outOctets || elapsedSec >= 3)) {
          const dIn = calcDelta(inOctets, prev.inOctets || 0);
          const dOut = calcDelta(outOctets, prev.outOctets || 0);
          rxMbps = Number((((dIn * 8) / elapsedSec) / 1_000_000).toFixed(2));
          txMbps = Number((((dOut * 8) / elapsedSec) / 1_000_000).toFixed(2));
        }
        const operStatus: 'up' | 'down' | 'unknown' =
          cur.operCode === 1 ? 'up' : cur.operCode === 2 ? 'down' : prev.operStatus;
        return {
          ...(typeof (prev as any).toObject === 'function' ? (prev as any).toObject() : prev),
          operStatus,
          inOctets,
          outOctets,
          rxMbps,
          txMbps,
        };
      });

      const ifaceByOnuKey = new Map<string, ISnmpInterfaceSnapshot>();
      for (const inf of nextInterfaces) {
        const m = (inf.name || '').match(/^(epon|gpon|xgpon)0?(\d+)[/:_]?onu0?(\d+)$/i);
        if (m) {
          ifaceByOnuKey.set(`${m[1].toUpperCase()}0/${m[2]}#${parseInt(m[3], 10)}`, inf);
        }
      }

      const nextOnus = (target.onuOpticalSnapshot || []).map((onu) => {
        const plain = typeof (onu as any).toObject === 'function' ? (onu as any).toObject() : onu;
        const key = `${(plain.ponPort || 'PON-1').toUpperCase()}#${parseInt(String(plain.onuIndex || '0'), 10) || plain.onuIndex}`;
        const vIf = ifaceByOnuKey.get(key);
        if (!vIf) return plain;
        return {
          ...plain,
          rxMbps: vIf.rxMbps ?? plain.rxMbps ?? 0,
          txMbps: vIf.txMbps ?? plain.txMbps ?? 0,
          inOctets: vIf.inOctets ?? plain.inOctets ?? 0,
          outOctets: vIf.outOctets ?? plain.outOctets ?? 0,
        };
      });

      const totalRxMbps = Number(nextInterfaces.reduce((acc, i) => acc + (i.rxMbps || 0), 0).toFixed(2));
      const totalTxMbps = Number(nextInterfaces.reduce((acc, i) => acc + (i.txMbps || 0), 0).toFixed(2));
      const portsUp = nextInterfaces.filter((i) => i.operStatus === 'up').length;
      const portsDown = nextInterfaces.filter((i) => i.operStatus === 'down' && i.adminStatus !== 'down').length;

      target.status = 'online';
      target.lastPolledAt = new Date();
      target.lastPollDurationMs = Date.now() - startedAt;
      target.lastError = null;
      target.interfaces = nextInterfaces;
      if (nextOnus.length > 0) target.onuOpticalSnapshot = nextOnus;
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

      await this.emitTenantEvent(target.tenantId, 'snmp:telemetry', {
        targetId: String(target._id),
        name: target.name,
        status: target.status,
        lastPolledAt: target.lastPolledAt,
        totalRxMbps,
        totalTxMbps,
        portBreakdown: summarizeTargetPorts(target),
      });

      return { success: true, target };
    } catch (err: any) {
      return { success: false, target, error: err?.message || 'Live traffic poll failed' };
    } finally {
      try {
        session.close();
      } catch {}
    }
  }

  /**
   * Starts periodic Read-Only polling across all tenants' DIRECT_POLL targets.
   */
  static startBackgroundPoller(intervalMs = 15_000) {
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
        const due = targets.filter((t) => {
          const pollMs = Math.max(5_000, (t.pollIntervalSeconds || 15) * 1000);
          return !t.lastPolledAt || now - new Date(t.lastPolledAt).getTime() >= pollMs;
        });
        // Several at a time, so one unreachable OLT cannot hold up every other tenant.
        const worker = async () => {
          for (let t = due.shift(); t; t = due.shift()) await this.pollTargetDirect(t).catch(() => {});
        };
        await Promise.all(Array.from({ length: Math.min(POLL_CONCURRENCY, due.length) }, worker));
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
              if (vb.oid.startsWith('1.3.6.1.2.1.2.2.1.1.')) ifIndexVal = sVal;
              if (vb.oid.startsWith('1.3.6.1.2.1.31.1.1.1.1.')) ifIndexVal = sVal;
            }

            const eventType = classifyTrap(trapOid, vbMap, notification.pdu?.generic);
            if (!eventType) return;

            let targets = await SnmpTarget.find({ ipAddress: sourceIp, enabled: true });
            if (new Set(targets.map((t) => String(t.tenantId))).size > 1) {
              // Tenants can reuse the same private address; the community says whose device this is.
              targets = targets.filter((t) => t.readOnlyCommunity === notification.pdu?.community);
            }
            for (const target of targets) {
              await this.recordSnmpAlarm({
                tenantId: target.tenantId,
                targetId: target._id,
                sourceIp,
                targetName: target.name,
                trapOid,
                severity: eventType === 'LINK_UP' ? 'info' : eventType === 'DYING_GASP' ? 'major' : 'critical',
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
 * Read-Only Local SNMP Collector Agent for ${String(target.name).replace(/\*\/|[\r\n]/g, ' ')}
 * Strictly READ-ONLY (SNMP GET / SUBTREE only). Sends encrypted HTTPS snapshots to ACS.
 * Usage:
 *   npm install net-snmp
 *   node snmp-agent-${target._id}.js
 */
// OpenSSL 3 DES_PRIV compatibility shim for Node 18+
const nodeCrypto = require('crypto');
const _origCipher = nodeCrypto.createCipheriv.bind(nodeCrypto);
const _origDecipher = nodeCrypto.createDecipheriv.bind(nodeCrypto);
nodeCrypto.createCipheriv = (alg, key, iv, opts) => {
  if (alg === 'des-cbc') {
    try { return _origCipher(alg, key, iv, opts); } catch { const k = Buffer.isBuffer(key) ? key : Buffer.from(key); return _origCipher('des-ede3-cbc', Buffer.concat([k, k, k]), iv, opts); }
  }
  return _origCipher(alg, key, iv, opts);
};
nodeCrypto.createDecipheriv = (alg, key, iv, opts) => {
  if (alg === 'des-cbc') {
    try { return _origDecipher(alg, key, iv, opts); } catch { const k = Buffer.isBuffer(key) ? key : Buffer.from(key); return _origDecipher('des-ede3-cbc', Buffer.concat([k, k, k]), iv, opts); }
  }
  return _origDecipher(alg, key, iv, opts);
};

const snmp = require('net-snmp');

const TARGET_IP = ${JSON.stringify(target.ipAddress)};
const DEVICE_ROLE = ${JSON.stringify(target.deviceRole || 'OLT')};
const VENDOR = ${JSON.stringify(String(target.vendor || 'SYROTECH').toUpperCase())};
const SNMP_PORT = ${Number(target.snmpPort || 161)};
const SNMP_VERSION = ${JSON.stringify(target.snmpVersion || 'v2c')};
const COMMUNITY = ${JSON.stringify(target.readOnlyCommunity || 'public')};
const V3_USER = ${JSON.stringify(target.v3Username || '')};
const V3_AUTH_PROTO = ${JSON.stringify(target.v3AuthProtocol || 'sha')};
const V3_AUTH_KEY = ${JSON.stringify(target.v3AuthKey || '')};
const V3_PRIV_PROTO = ${JSON.stringify(target.v3PrivProtocol || 'aes')};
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

function subtree(session, oid, max = 1200) {
  return new Promise((resolve) => {
    const out = [];
    session.subtree(oid, 10, (vbs) => {
      for (const vb of vbs || []) {
        if (!snmp.isVarbindError(vb)) out.push({ oid: vb.oid, value: vb.value });
        if (out.length >= max) { resolve(out); return true; }
      }
      return false;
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
    const cols = [
      ['descr', '1.3.6.1.2.1.2.2.1.2'],
      ['speedBps', '1.3.6.1.2.1.2.2.1.5'],
      ['adminCode', '1.3.6.1.2.1.2.2.1.7'],
      ['operCode', '1.3.6.1.2.1.2.2.1.8'],
      ['inOctets32', '1.3.6.1.2.1.2.2.1.10'],
      ['rxErrors', '1.3.6.1.2.1.2.2.1.14'],
      ['outOctets32', '1.3.6.1.2.1.2.2.1.16'],
      ['txErrors', '1.3.6.1.2.1.2.2.1.20'],
      ['name', '1.3.6.1.2.1.31.1.1.1.1'],
      ['hcIn', '1.3.6.1.2.1.31.1.1.1.6'],
      ['hcOut', '1.3.6.1.2.1.31.1.1.1.10'],
      ['speedMbps', '1.3.6.1.2.1.31.1.1.1.15'],
      ['alias', '1.3.6.1.2.1.31.1.1.1.18'],
    ];
    const map = new Map();
    const ensure = (i) => { if (!map.has(i)) map.set(i, { ifIndex: i }); return map.get(i); };
    for (let k = 0; k < cols.length; k += 3) {
      const batch = cols.slice(k, k + 3);
      const resArr = await Promise.all(batch.map((c) => subtree(session, c[1], 1200)));
      resArr.forEach((rows, bi) => {
        const [field, oid] = batch[bi];
        const pLen = oid.length + 1;
        for (const r of rows) {
          const i = +r.oid.slice(pLen);
          if (isNaN(i)) continue;
          const e = ensure(i);
          e[field] = (field === 'descr' || field === 'name' || field === 'alias') ? str(r.value) : num(r.value);
        }
      });
    }
    const interfaces = Array.from(map.values()).filter((e) => e.name || e.descr).map((e) => {
      const nm = e.name || e.descr;
      const isOnuVirtual = /onu\\d+|ont\\d+/i.test(nm + ' ' + (e.descr || ''));
      const isPonPort = !isOnuVirtual && /pon|epon|gpon|xgpon/i.test(nm + ' ' + (e.descr || ''));
      const isUplink = !isOnuVirtual && !isPonPort && /sfp|10g|uplink|ge\\d*\\/0\\/|ether1\\b/i.test(nm + ' ' + (e.alias || ''));
      return {
        ifIndex: e.ifIndex,
        name: nm,
        descr: e.descr,
        alias: e.alias,
        adminStatus: e.adminCode === 2 ? 'down' : 'up',
        operStatus: e.operCode === 1 ? 'up' : e.operCode === 2 ? 'down' : 'unknown',
        speedMbps: e.speedMbps || (e.speedBps ? Math.round(e.speedBps / 1000000) : 1000),
        rxMbps: 0,
        txMbps: 0,
        rxErrors: e.rxErrors || 0,
        txErrors: e.txErrors || 0,
        inOctets: e.hcIn ?? e.inOctets32 ?? 0,
        outOctets: e.hcOut ?? e.outOctets32 ?? 0,
        isPonPort,
        isUplink,
      };
    });

    // Vendor Read-Only ONU Optical & Distance/Ranging snapshot (best-effort)
    const onuOpticalSnapshot = [];
    if (DEVICE_ROLE === 'OLT') {
      const onuMap = new Map();
      const ensureOnu = (s) => {
        const p = s.split('.').filter(Boolean);
        const onuIndex = p[p.length - 1] || s;
        const ponPort = p.length >= 2 ? 'PON-' + p.slice(0, -1).join('/') : 'PON-1';
        if (!onuMap.has(s)) onuMap.set(s, { ponPort, onuIndex, status: 'online' });
        return onuMap.get(s);
      };
      const parseDbm = (v) => {
        const n = Number(str(v).replace(/dBm/gi, ''));
        if (!Number.isFinite(n)) return null;
        if (n >= -45 && n <= 10) return Number(n.toFixed(2));
        if (n >= -450 && n <= 100) return Number((n / 10).toFixed(2));
        if (n >= -4500 && n <= 1000) return Number((n / 100).toFixed(2));
        return null;
      };
      if (['SYROTECH', 'VSOL', 'DBC', 'NETLINK', 'OPTILINK'].includes(VENDOR)) {
        const [rxRows, stateRows, eponRows] = await Promise.all([
          subtree(session, '1.3.6.1.4.1.37950.101.108.1', 200),
          subtree(session, '1.3.6.1.4.1.37950.1.1.6.1.1', 200),
          subtree(session, '1.3.6.1.4.1.37950.12.2.1.8', 200),
        ]);
        for (const r of stateRows) { const c = num(r.value); ensureOnu(r.oid.slice(29)).status = c === 3 ? 'online' : c === 4 ? 'los' : c === 6 ? 'dying_gasp' : 'offline'; }
        for (const r of rxRows) ensureOnu(r.oid.slice(29)).rxPowerDbm = parseDbm(r.value);
        for (const r of eponRows) ensureOnu(r.oid.slice(28)).rxPowerDbm = parseDbm(r.value);
      } else if (VENDOR === 'BDCOM' || VENDOR === 'CDATA') {
        const [stR, dR, rttR, rxR] = await Promise.all([
          subtree(session, '1.3.6.1.4.1.3320.101.11.1.1.6', 250),
          subtree(session, '1.3.6.1.4.1.3320.101.11.1.1.7', 250),
          subtree(session, '1.3.6.1.4.1.3320.101.11.1.1.8', 250),
          subtree(session, '1.3.6.1.4.1.3320.101.11.4.1.5', 250),
        ]);
        for (const r of stR) ensureOnu(r.oid.slice(29)).status = num(r.value) === 1 ? 'online' : 'offline';
        for (const r of dR) ensureOnu(r.oid.slice(29)).distanceMeters = num(r.value);
        for (const r of rttR) ensureOnu(r.oid.slice(29)).rttTimeQuanta = num(r.value);
        for (const r of rxR) ensureOnu(r.oid.slice(29)).rxPowerDbm = parseDbm(r.value);
      } else if (VENDOR === 'HUAWEI') {
        const [dR, rxR] = await Promise.all([
          subtree(session, '1.3.6.1.4.1.2011.6.128.1.1.2.46.1.20', 250),
          subtree(session, '1.3.6.1.4.1.2011.6.128.1.1.2.51.1.4', 250),
        ]);
        for (const r of dR) ensureOnu(r.oid.slice(36)).distanceMeters = num(r.value);
        for (const r of rxR) ensureOnu(r.oid.slice(36)).rxPowerDbm = parseDbm(r.value);
      }
      for (const o of onuMap.values()) onuOpticalSnapshot.push(o);
    }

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
        ...(onuOpticalSnapshot.length > 0 ? { onuOpticalSnapshot } : {}),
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
