import { Schema, model, Document, Types } from 'mongoose';

/**
 * 1. Historical Directional Optical Readings (never interpolated; records actual gaps)
 */
export interface INocOpticalReading extends Document {
  tenantId: Types.ObjectId;
  targetId: Types.ObjectId;
  ponPort: string;
  onuIndex: string;
  serialNumber?: string;
  macAddress?: string;
  ontRxPowerDbm: number | null;
  ontTxPowerDbm: number | null;
  oltRxPowerDbm: number | null;
  oltTxPowerDbm: number | null;
  distanceMeters: number | null;
  opticalTempC: number | null;
  opticalVoltageV: number | null;
  laserBiasMa: number | null;
  status: 'online' | 'los' | 'dying_gasp' | 'offline';
  collectionMethod: 'SNMP' | 'SSH_CLI' | 'TR069' | 'LOCAL_AGENT';
  timestamp: Date;
}

const NocOpticalReadingSchema = new Schema<INocOpticalReading>(
  {
    tenantId: { type: Schema.Types.ObjectId, ref: 'Tenant', required: true, index: true },
    targetId: { type: Schema.Types.ObjectId, ref: 'SnmpTarget', required: true, index: true },
    ponPort: { type: String, required: true, index: true },
    onuIndex: { type: String, required: true, index: true },
    serialNumber: { type: String },
    macAddress: { type: String },
    ontRxPowerDbm: { type: Number, default: null },
    ontTxPowerDbm: { type: Number, default: null },
    oltRxPowerDbm: { type: Number, default: null },
    oltTxPowerDbm: { type: Number, default: null },
    distanceMeters: { type: Number, default: null },
    opticalTempC: { type: Number, default: null },
    opticalVoltageV: { type: Number, default: null },
    laserBiasMa: { type: Number, default: null },
    status: { type: String, enum: ['online', 'los', 'dying_gasp', 'offline'], default: 'offline' },
    collectionMethod: { type: String, enum: ['SNMP', 'SSH_CLI', 'TR069', 'LOCAL_AGENT'], default: 'SNMP' },
    timestamp: { type: Date, default: Date.now, index: true },
  },
  { timestamps: false }
);
NocOpticalReadingSchema.index({ tenantId: 1, targetId: 1, ponPort: 1, onuIndex: 1, timestamp: -1 });
NocOpticalReadingSchema.index({ timestamp: 1 }, { expireAfterSeconds: 35 * 24 * 3600 });
export const NocOpticalReading = model<INocOpticalReading>('NocOpticalReading', NocOpticalReadingSchema);

/**
 * 2. ONT Status & Event Transition History
 */
export interface INocOntEventLog extends Document {
  tenantId: Types.ObjectId;
  targetId: Types.ObjectId;
  ponPort: string;
  onuIndex: string;
  serialNumber?: string;
  macAddress?: string;
  customerId?: Types.ObjectId;
  eventType: 'ONT_ONLINE' | 'ONT_OFFLINE' | 'LOS' | 'DYING_GASP' | 'OPTICAL_CHANGE' | 'CONFIG_CHANGE';
  previousValue?: string;
  currentValue?: string;
  details: string;
  timestamp: Date;
}

const NocOntEventLogSchema = new Schema<INocOntEventLog>(
  {
    tenantId: { type: Schema.Types.ObjectId, ref: 'Tenant', required: true, index: true },
    targetId: { type: Schema.Types.ObjectId, ref: 'SnmpTarget', required: true, index: true },
    ponPort: { type: String, required: true, index: true },
    onuIndex: { type: String, required: true },
    serialNumber: { type: String },
    macAddress: { type: String },
    customerId: { type: Schema.Types.ObjectId, ref: 'Customer' },
    eventType: {
      type: String,
      enum: ['ONT_ONLINE', 'ONT_OFFLINE', 'LOS', 'DYING_GASP', 'OPTICAL_CHANGE', 'CONFIG_CHANGE'],
      required: true,
      index: true,
    },
    previousValue: { type: String },
    currentValue: { type: String },
    details: { type: String, required: true },
    timestamp: { type: Date, default: Date.now, index: true },
  },
  { timestamps: false }
);
NocOntEventLogSchema.index({ tenantId: 1, targetId: 1, ponPort: 1, onuIndex: 1, timestamp: -1 });
NocOntEventLogSchema.index({ timestamp: 1 }, { expireAfterSeconds: 60 * 24 * 3600 });
export const NocOntEventLog = model<INocOntEventLog>('NocOntEventLog', NocOntEventLogSchema);

/**
 * 3. OLT & PON Health History (CPU, Memory, Temperature, ONT counts)
 */
export interface INocHealthHistory extends Document {
  tenantId: Types.ObjectId;
  targetId: Types.ObjectId;
  scope: 'OLT' | 'PON';
  ponPort?: string;
  cpuPercent?: number | null;
  memoryPercent?: number | null;
  temperatureC?: number | null;
  uptimeSeconds?: number | null;
  totalOnus: number;
  onlineOnus: number;
  offlineOnus: number;
  losOnus: number;
  dyingGaspOnus: number;
  avgRxDbm?: number | null;
  minRxDbm?: number | null;
  maxRxDbm?: number | null;
  timestamp: Date;
}

const NocHealthHistorySchema = new Schema<INocHealthHistory>(
  {
    tenantId: { type: Schema.Types.ObjectId, ref: 'Tenant', required: true, index: true },
    targetId: { type: Schema.Types.ObjectId, ref: 'SnmpTarget', required: true, index: true },
    scope: { type: String, enum: ['OLT', 'PON'], required: true, index: true },
    ponPort: { type: String },
    cpuPercent: { type: Number, default: null },
    memoryPercent: { type: Number, default: null },
    temperatureC: { type: Number, default: null },
    uptimeSeconds: { type: Number, default: null },
    totalOnus: { type: Number, default: 0 },
    onlineOnus: { type: Number, default: 0 },
    offlineOnus: { type: Number, default: 0 },
    losOnus: { type: Number, default: 0 },
    dyingGaspOnus: { type: Number, default: 0 },
    avgRxDbm: { type: Number, default: null },
    minRxDbm: { type: Number, default: null },
    maxRxDbm: { type: Number, default: null },
    timestamp: { type: Date, default: Date.now, index: true },
  },
  { timestamps: false }
);
NocHealthHistorySchema.index({ tenantId: 1, targetId: 1, scope: 1, timestamp: -1 });
NocHealthHistorySchema.index({ timestamp: 1 }, { expireAfterSeconds: 35 * 24 * 3600 });
export const NocHealthHistory = model<INocHealthHistory>('NocHealthHistory', NocHealthHistorySchema);

/**
 * 4. Configurable Optical Thresholds per Vendor / Technology
 */
export interface INocThresholdConfig extends Document {
  tenantId: Types.ObjectId;
  name: string;
  vendor: string;
  technology: 'EPON' | 'GPON' | 'XGPON' | 'ALL';
  normalMinDbm: number;     // e.g. -23.0 dBm
  warningMinDbm: number;    // e.g. -25.0 dBm (between warningMinDbm and normalMinDbm)
  criticalMaxDbm: number;   // e.g. -25.0 dBm (below criticalMaxDbm is Critical)
  overpowerMaxDbm: number;  // e.g. -8.0 dBm
  suddenDropDeltaDb: number; // e.g. 5.0 dB drop
  highTempC: number;        // e.g. 70 C
  enabled: boolean;
}

const NocThresholdConfigSchema = new Schema<INocThresholdConfig>(
  {
    tenantId: { type: Schema.Types.ObjectId, ref: 'Tenant', required: true, index: true },
    name: { type: String, required: true },
    vendor: { type: String, default: 'ALL' },
    technology: { type: String, enum: ['EPON', 'GPON', 'XGPON', 'ALL'], default: 'ALL' },
    normalMinDbm: { type: Number, default: -23.0 },
    warningMinDbm: { type: Number, default: -25.0 },
    criticalMaxDbm: { type: Number, default: -25.0 },
    overpowerMaxDbm: { type: Number, default: -8.0 },
    suddenDropDeltaDb: { type: Number, default: 5.0 },
    highTempC: { type: Number, default: 70 },
    enabled: { type: Boolean, default: true },
  },
  { timestamps: true }
);
NocThresholdConfigSchema.index({ tenantId: 1, vendor: 1, technology: 1 }, { unique: true });
export const NocThresholdConfig = model<INocThresholdConfig>('NocThresholdConfig', NocThresholdConfigSchema);

/**
 * 5. Vendor OID & Read-Only CLI Profile + Device Capability Registry
 */
export interface INocVendorProfile extends Document {
  tenantId?: Types.ObjectId | null; // null = global built-in profile
  vendor: string;
  modelPattern: string;
  technology: 'EPON' | 'GPON' | 'XGPON';
  enterpriseRootOid: string;
  oidMap: Record<string, string>;
  sshReadCommands: string[];
  verifiedTested: boolean;
  notes?: string;
}

const NocVendorProfileSchema = new Schema<INocVendorProfile>(
  {
    tenantId: { type: Schema.Types.ObjectId, ref: 'Tenant', default: null, index: true },
    vendor: { type: String, required: true, index: true },
    modelPattern: { type: String, required: true },
    technology: { type: String, enum: ['EPON', 'GPON', 'XGPON'], default: 'EPON' },
    enterpriseRootOid: { type: String, required: true },
    oidMap: { type: Schema.Types.Mixed, default: {} },
    sshReadCommands: { type: [String], default: [] },
    verifiedTested: { type: Boolean, default: false },
    notes: { type: String },
  },
  { timestamps: true }
);
export const NocVendorProfile = model<INocVendorProfile>('NocVendorProfile', NocVendorProfileSchema);

/**
 * 6. Collection Audit & Scheduler Job Logs (zero credentials stored)
 */
export interface INocCollectionLog extends Document {
  tenantId: Types.ObjectId;
  targetId: Types.ObjectId;
  targetName: string;
  method: 'SNMP' | 'SSH_CLI' | 'TR069' | 'LOCAL_AGENT';
  jobType: 'OLT_HEALTH' | 'PON_HEALTH' | 'ONT_STATUS' | 'OPTICAL' | 'DISCOVERY' | 'LIVE_TRAFFIC';
  status: 'SUCCESS' | 'PARTIAL' | 'FAILED';
  durationMs: number;
  itemsCollected: number;
  errorMessage?: string;
  commandSummary?: string;
  timestamp: Date;
}

const NocCollectionLogSchema = new Schema<INocCollectionLog>(
  {
    tenantId: { type: Schema.Types.ObjectId, ref: 'Tenant', required: true, index: true },
    targetId: { type: Schema.Types.ObjectId, ref: 'SnmpTarget', required: true, index: true },
    targetName: { type: String, required: true },
    method: { type: String, enum: ['SNMP', 'SSH_CLI', 'TR069', 'LOCAL_AGENT'], default: 'SNMP' },
    jobType: {
      type: String,
      enum: ['OLT_HEALTH', 'PON_HEALTH', 'ONT_STATUS', 'OPTICAL', 'DISCOVERY', 'LIVE_TRAFFIC'],
      default: 'ONT_STATUS',
    },
    status: { type: String, enum: ['SUCCESS', 'PARTIAL', 'FAILED'], default: 'SUCCESS' },
    durationMs: { type: Number, default: 0 },
    itemsCollected: { type: Number, default: 0 },
    errorMessage: { type: String },
    commandSummary: { type: String },
    timestamp: { type: Date, default: Date.now, index: true },
  },
  { timestamps: false }
);
NocCollectionLogSchema.index({ tenantId: 1, timestamp: -1 });
NocCollectionLogSchema.index({ timestamp: 1 }, { expireAfterSeconds: 14 * 24 * 3600 });
export const NocCollectionLog = model<INocCollectionLog>('NocCollectionLog', NocCollectionLogSchema);

/**
 * 7. Per-Tenant Background Scheduler Intervals Configuration
 */
export interface INocSchedulerConfig extends Document {
  tenantId: Types.ObjectId;
  oltHealthIntervalSec: number;
  ponHealthIntervalSec: number;
  ontStatusIntervalSec: number;
  opticalIntervalSec: number;
  maxConcurrentPerOlt: number;
  retryMaxAttempts: number;
  enabled: boolean;
}

const NocSchedulerConfigSchema = new Schema<INocSchedulerConfig>(
  {
    tenantId: { type: Schema.Types.ObjectId, ref: 'Tenant', required: true, unique: true },
    oltHealthIntervalSec: { type: Number, default: 60, min: 15, max: 3600 },
    ponHealthIntervalSec: { type: Number, default: 120, min: 30, max: 3600 },
    ontStatusIntervalSec: { type: Number, default: 120, min: 30, max: 3600 },
    opticalIntervalSec: { type: Number, default: 300, min: 60, max: 7200 },
    maxConcurrentPerOlt: { type: Number, default: 1, min: 1, max: 4 },
    retryMaxAttempts: { type: Number, default: 2, min: 0, max: 5 },
    enabled: { type: Boolean, default: true },
  },
  { timestamps: true }
);
export const NocSchedulerConfig = model<INocSchedulerConfig>('NocSchedulerConfig', NocSchedulerConfigSchema);
