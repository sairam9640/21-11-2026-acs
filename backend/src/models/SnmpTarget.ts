import { Schema, model, Document, Types } from 'mongoose';
import { protectSecrets } from '../utils/fieldSecrets.js';

export const SNMP_VENDORS = [
  'SYROTECH',
  'VSOL',
  'DBC',
  'NETLINK',
  'OPTILINK',
  'BDCOM',
  'CDATA',
  'TPLINK',
  'DASAN',
  'FIBERHOME',
  'UNIWAY',
  'NOKIA',
  'TEJAS',
  'OPTRONIX',
  'DIGISOL',
  'HUAWEI',
  'ZTE',
  'MIKROTIK',
  'CISCO',
  'GENERIC',
] as const;

export type SnmpVendor = (typeof SNMP_VENDORS)[number];

export type SnmpDeviceRole = 'OLT' | 'CORE_ROUTER' | 'SWITCH' | 'BNG_MIKROTIK' | 'OTHER';

export interface ISnmpInterfaceSnapshot {
  ifIndex: number;
  name: string;
  descr?: string;
  alias?: string;
  adminStatus: 'up' | 'down' | 'testing';
  operStatus: 'up' | 'down' | 'unknown';
  speedMbps: number;
  rxMbps: number;
  txMbps: number;
  rxErrors: number;
  txErrors: number;
  inOctets: number;
  outOctets: number;
  isPonPort?: boolean;
  isUplink?: boolean;
  portMedia?: 'optical' | 'ethernet' | 'pon' | 'onu' | 'vlan' | 'other';
  portRole?: 'uplink' | 'downlink' | 'pon' | 'onu' | 'vlan';
  macAddress?: string;
  ponOpticalTxDbm?: number | null;
  activeOnuCount?: number;
  totalOnuCount?: number;
}

export interface ISnmpOnuOpticalSnapshot {
  ponPort: string;
  onuIndex: string;
  onuName?: string;
  ontVendor?: string;
  modelName?: string;
  serialNumber?: string;
  macAddress?: string;
  rxPowerDbm?: number | null; // ONT Received Optical Power
  txPowerDbm?: number | null; // ONT Transmitted Optical Power
  oltRxPowerDbm?: number | null; // OLT PON Received Optical Power (where exposed)
  oltTxPowerDbm?: number | null; // OLT PON Transmitted Optical Power (where exposed)
  opticalTempC?: number | null;
  opticalVoltageV?: number | null;
  laserBiasMa?: number | null;
  status: 'online' | 'los' | 'dying_gasp' | 'offline';
  distanceMeters?: number | null;
  rttTimeQuanta?: number | null;
  propagationDelayUs?: number | null;
  expectedAttenuationDb?: number | null;
  rxMbps?: number;
  txMbps?: number;
  inOctets?: number;
  outOctets?: number;
  lastOnlineAt?: Date | null;
  lastOfflineAt?: Date | null;
  lastPolledAt?: Date | null;
}

export interface ISnmpTrafficSample {
  timestamp: Date;
  totalRxMbps: number;
  totalTxMbps: number;
  cpuPercent?: number;
  temperatureC?: number;
  portsUp: number;
  portsDown: number;
}

export interface ISnmpTarget extends Document {
  _id: Types.ObjectId;
  tenantId: Types.ObjectId;
  oltId?: Types.ObjectId;
  name: string;
  deviceRole: SnmpDeviceRole;
  vendor: SnmpVendor;
  ipAddress: string;
  snmpPort: number;
  collectionMode: 'DIRECT_POLL' | 'LOCAL_AGENT';
  agentToken: string;
  snmpVersion: 'v1' | 'v2c' | 'v3';
  readOnlyCommunity: string;
  v3Username?: string;
  v3AuthProtocol?: 'sha' | 'md5';
  v3AuthKey?: string;
  v3PrivProtocol?: 'aes' | 'des';
  v3PrivKey?: string;
  strictReadOnly: boolean;
  pollIntervalSeconds: number;
  enabled: boolean;
  locationName?: string;
  lat?: number;
  lng?: number;
  status: 'online' | 'degraded' | 'offline' | 'pending';
  oltType?: 'EPON' | 'GPON' | 'XGPON' | 'COMBO';
  sshEnabled?: boolean;
  sshPort?: number;
  sshUsername?: string;
  sshPassword?: string;
  sshEnablePassword?: string;
  staleData?: boolean;
  lastSuccessfulPollAt?: Date;
  lastPolledAt?: Date;
  lastPollDurationMs?: number;
  lastError?: string | null;
  capabilities?: Record<string, boolean>;
  systemSummary: {
    sysName?: string;
    sysDescr?: string;
    sysObjectID?: string;
    sysLocation?: string;
    modelName?: string;
    hardwareVersion?: string;
    firmwareVersion?: string;
    sysUpTimeSeconds?: number;
    cpuPercent?: number | null;
    memoryPercent?: number | null;
    temperatureC?: number | null;
    extraMetrics?: Array<{ label: string; oid: string; value: string }>;
  };
  interfaces: ISnmpInterfaceSnapshot[];
  portRoleOverrides?: Record<string, 'uplink' | 'downlink'>;
  onuOpticalSnapshot: ISnmpOnuOpticalSnapshot[];
  trafficHistory: ISnmpTrafficSample[];
  createdAt: Date;
  updatedAt: Date;
}

const SnmpInterfaceSchema = new Schema(
  {
    ifIndex: { type: Number, required: true },
    name: { type: String, required: true },
    descr: { type: String },
    alias: { type: String },
    adminStatus: { type: String, enum: ['up', 'down', 'testing'], default: 'up' },
    operStatus: { type: String, enum: ['up', 'down', 'unknown'], default: 'unknown' },
    speedMbps: { type: Number, default: 1000 },
    rxMbps: { type: Number, default: 0 },
    txMbps: { type: Number, default: 0 },
    rxErrors: { type: Number, default: 0 },
    txErrors: { type: Number, default: 0 },
    inOctets: { type: Number, default: 0 },
    outOctets: { type: Number, default: 0 },
    isPonPort: { type: Boolean, default: false },
    isUplink: { type: Boolean, default: false },
    portMedia: { type: String, enum: ['optical', 'ethernet', 'pon', 'onu', 'vlan', 'other'] },
    portRole: { type: String, enum: ['uplink', 'downlink', 'pon', 'onu', 'vlan'] },
    macAddress: { type: String },
    ponOpticalTxDbm: { type: Number, default: null },
    activeOnuCount: { type: Number },
    totalOnuCount: { type: Number },
  },
  { _id: false }
);

const SnmpOnuSchema = new Schema(
  {
    ponPort: { type: String, required: true },
    onuIndex: { type: String, required: true },
    onuName: { type: String },
    ontVendor: { type: String },
    modelName: { type: String },
    serialNumber: { type: String },
    macAddress: { type: String },
    rxPowerDbm: { type: Number, default: null },
    txPowerDbm: { type: Number, default: null },
    oltRxPowerDbm: { type: Number, default: null },
    oltTxPowerDbm: { type: Number, default: null },
    opticalTempC: { type: Number, default: null },
    opticalVoltageV: { type: Number, default: null },
    laserBiasMa: { type: Number, default: null },
    status: { type: String, enum: ['online', 'los', 'dying_gasp', 'offline'], default: 'online' },
    distanceMeters: { type: Number, default: null },
    rttTimeQuanta: { type: Number, default: null },
    propagationDelayUs: { type: Number, default: null },
    expectedAttenuationDb: { type: Number, default: null },
    rxMbps: { type: Number, default: 0 },
    txMbps: { type: Number, default: 0 },
    inOctets: { type: Number, default: 0 },
    outOctets: { type: Number, default: 0 },
    lastOnlineAt: { type: Date, default: null },
    lastOfflineAt: { type: Date, default: null },
    lastPolledAt: { type: Date, default: null },
  },
  { _id: false }
);

const SnmpTrafficSampleSchema = new Schema(
  {
    timestamp: { type: Date, default: Date.now },
    totalRxMbps: { type: Number, default: 0 },
    totalTxMbps: { type: Number, default: 0 },
    cpuPercent: { type: Number },
    temperatureC: { type: Number },
    portsUp: { type: Number, default: 0 },
    portsDown: { type: Number, default: 0 },
  },
  { _id: false }
);

const SnmpTargetSchema = new Schema<ISnmpTarget>(
  {
    tenantId: { type: Schema.Types.ObjectId, ref: 'Tenant', required: true, index: true },
    oltId: { type: Schema.Types.ObjectId, ref: 'OLT', index: true },
    name: { type: String, required: true, trim: true },
    deviceRole: {
      type: String,
      enum: ['OLT', 'CORE_ROUTER', 'SWITCH', 'BNG_MIKROTIK', 'OTHER'],
      default: 'OLT',
    },
    vendor: {
      type: String,
      enum: [...SNMP_VENDORS],
      default: 'SYROTECH',
    },
    ipAddress: { type: String, required: true, trim: true },
    snmpPort: { type: Number, default: 161 },
    collectionMode: {
      type: String,
      enum: ['DIRECT_POLL', 'LOCAL_AGENT'],
      default: 'DIRECT_POLL',
    },
    agentToken: { type: String, required: true, index: true },
    snmpVersion: { type: String, enum: ['v1', 'v2c', 'v3'], default: 'v2c' },
    readOnlyCommunity: { type: String, default: 'public' },
    v3Username: { type: String },
    v3AuthProtocol: { type: String, enum: ['sha', 'md5'], default: 'sha' },
    v3AuthKey: { type: String },
    v3PrivProtocol: { type: String, enum: ['aes', 'des'], default: 'aes' },
    v3PrivKey: { type: String },
    strictReadOnly: { type: Boolean, default: true, immutable: true },
    pollIntervalSeconds: { type: Number, default: 60, min: 15, max: 3600 },
    enabled: { type: Boolean, default: true },
    locationName: { type: String, trim: true },
    lat: { type: Number },
    lng: { type: Number },
    status: {
      type: String,
      enum: ['online', 'degraded', 'offline', 'pending'],
      default: 'pending',
      index: true,
    },
    oltType: { type: String, enum: ['EPON', 'GPON', 'XGPON', 'COMBO'], default: 'EPON' },
    sshEnabled: { type: Boolean, default: false },
    sshPort: { type: Number, default: 22 },
    sshUsername: { type: String },
    sshPassword: { type: String },
    sshEnablePassword: { type: String },
    staleData: { type: Boolean, default: false },
    lastSuccessfulPollAt: { type: Date },
    lastPolledAt: { type: Date },
    lastPollDurationMs: { type: Number },
    lastError: { type: String, default: null },
    capabilities: { type: Schema.Types.Mixed, default: {} },
    systemSummary: {
      sysName: { type: String },
      sysDescr: { type: String },
      sysObjectID: { type: String },
      sysLocation: { type: String },
      modelName: { type: String },
      hardwareVersion: { type: String },
      firmwareVersion: { type: String },
      sysUpTimeSeconds: { type: Number },
      cpuPercent: { type: Number, default: null },
      memoryPercent: { type: Number, default: null },
      temperatureC: { type: Number, default: null },
      extraMetrics: {
        type: [{ _id: false, label: String, oid: String, value: String }],
        default: [],
      },
    },
    interfaces: { type: [SnmpInterfaceSchema], default: [] },
    portRoleOverrides: { type: Schema.Types.Mixed, default: {} },
    onuOpticalSnapshot: { type: [SnmpOnuSchema], default: [] },
    trafficHistory: { type: [SnmpTrafficSampleSchema], default: [] },
  },
  {
    timestamps: true,
    toJSON: {
      transform: (_doc, ret: any) => {
        ret.communityConfigured = Boolean(ret.readOnlyCommunity);
        ret.sshPasswordConfigured = Boolean(ret.sshPassword);
        delete ret.readOnlyCommunity;
        delete ret.agentToken;
        delete ret.v3AuthKey;
        delete ret.v3PrivKey;
        delete ret.sshPassword;
        delete ret.sshEnablePassword;
        ret.strictReadOnly = true;
        return ret;
      },
    },
  }
);

SnmpTargetSchema.index({ tenantId: 1, ipAddress: 1, snmpPort: 1 }, { unique: true });
export const SnmpTarget = model<ISnmpTarget>('SnmpTarget', SnmpTargetSchema);

export type SnmpAlarmEventType =
  | 'LINK_DOWN'
  | 'LINK_UP'
  | 'PON_LOS'
  | 'DYING_GASP'
  | 'HIGH_ATTENUATION'
  | 'LOW_OPTICAL_POWER'
  | 'SUDDEN_OPTICAL_DROP'
  | 'ONT_OFFLINE'
  | 'ONU_TEMPERATURE_HIGH'
  | 'SNMP_POLL_FAILED'
  | 'SPLITTER_OUTAGE'
  | 'OLT_UNREACHABLE'
  | 'TRAFFIC_SPIKE';

export interface ISnmpTrapLog extends Document {
  _id: Types.ObjectId;
  tenantId: Types.ObjectId;
  targetId?: Types.ObjectId;
  sourceIp: string;
  targetName: string;
  trapOid?: string;
  severity: 'info' | 'warning' | 'major' | 'critical';
  eventType: SnmpAlarmEventType;
  interfaceName?: string;
  ponPort?: string;
  onuIndex?: string;
  customerId?: Types.ObjectId;
  customerName?: string;
  dedupKey?: string;
  active?: boolean;
  areaTag?: string;
  splitterOrFatName?: string;
  affectedCount?: number;
  message: string;
  acknowledged: boolean;
  acknowledgedAt?: Date;
  acknowledgedBy?: Types.ObjectId;
  rawVarbinds?: Record<string, any>;
  createdAt: Date;
  updatedAt: Date;
}

const SnmpTrapLogSchema = new Schema<ISnmpTrapLog>(
  {
    tenantId: { type: Schema.Types.ObjectId, ref: 'Tenant', required: true, index: true },
    targetId: { type: Schema.Types.ObjectId, ref: 'SnmpTarget', index: true },
    sourceIp: { type: String, required: true, index: true },
    targetName: { type: String, default: 'SNMP Device' },
    trapOid: { type: String },
    severity: {
      type: String,
      enum: ['info', 'warning', 'major', 'critical'],
      default: 'warning',
      index: true,
    },
    eventType: {
      type: String,
      enum: [
        'LINK_DOWN',
        'LINK_UP',
        'PON_LOS',
        'DYING_GASP',
        'HIGH_ATTENUATION',
        'LOW_OPTICAL_POWER',
        'SUDDEN_OPTICAL_DROP',
        'ONT_OFFLINE',
        'ONU_TEMPERATURE_HIGH',
        'SNMP_POLL_FAILED',
        'SPLITTER_OUTAGE',
        'OLT_UNREACHABLE',
        'TRAFFIC_SPIKE',
      ],
      required: true,
      index: true,
    },
    interfaceName: { type: String },
    ponPort: { type: String },
    onuIndex: { type: String },
    customerId: { type: Schema.Types.ObjectId, ref: 'Customer' },
    customerName: { type: String },
    dedupKey: { type: String, index: true },
    active: { type: Boolean, default: true, index: true },
    areaTag: { type: String },
    splitterOrFatName: { type: String },
    affectedCount: { type: Number, default: 1 },
    message: { type: String, required: true },
    acknowledged: { type: Boolean, default: false, index: true },
    acknowledgedAt: { type: Date },
    acknowledgedBy: { type: Schema.Types.ObjectId, ref: 'User' },
    rawVarbinds: { type: Schema.Types.Mixed },
  },
  { timestamps: true }
);

SnmpTrapLogSchema.index({ tenantId: 1, createdAt: -1 });
export const SnmpTrapLog = model<ISnmpTrapLog>('SnmpTrapLog', SnmpTrapLogSchema);
protectSecrets(SnmpTarget);
