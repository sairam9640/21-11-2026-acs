import { Schema, model, Document, Types } from 'mongoose';

// 1. OLT Chassis Model
export interface IOLT extends Document {
  _id: Types.ObjectId;
  tenantId: Types.ObjectId;
  name: string;
  code: string;
  ipAddress: string;
  vendor: string; // e.g. "Huawei MA5800", "ZTE C320", "Nokia FX-4"
  modelName: string;
  totalSlots: number;
  totalPonPorts: number;
  location: {
    name: string;
    lat: number;
    lng: number;
    address: string;
    elevationMeters?: number;
  };
  photos?: string[];
  status: 'online' | 'warning' | 'critical' | 'offline';
  temperatureC?: number;
  cpuUsagePercent?: number;
  createdAt: Date;
  updatedAt: Date;
}

const OLTSchema = new Schema<IOLT>(
  {
    tenantId: { type: Schema.Types.ObjectId, ref: 'Tenant', required: true, index: true },
    name: { type: String, required: true, trim: true },
    code: { type: String, required: true, trim: true, default: () => 'OLT-' + Math.random().toString(36).substring(2, 8).toUpperCase() },
    ipAddress: { type: String, required: true },
    vendor: { type: String, default: 'Generic OLT' },
    modelName: { type: String, default: 'Chassis' },
    totalSlots: { type: Number, default: 4 },
    totalPonPorts: { type: Number, default: 16 },
    location: {
      name: { type: String, default: 'Main POP' },
      lat: { type: Number, default: 0 },
      lng: { type: Number, default: 0 },
      address: { type: String, default: 'Not Configured' },
      elevationMeters: { type: Number, default: 0 },
    },
    photos: [{ type: String }],
    status: {
      type: String,
      enum: ['online', 'warning', 'critical', 'offline'],
      default: 'online',
    },
    temperatureC: { type: Number },
    cpuUsagePercent: { type: Number },
  },
  { timestamps: true }
);

OLTSchema.pre('validate', function (next) {
  if (!this.code) {
    this.code = 'OLT-' + Math.random().toString(36).substring(2, 8).toUpperCase();
  }
  const anyThis = this as any;
  if (anyThis.coordinates && (!this.location || (this.location.lat === 0 && this.location.lng === 0))) {
    this.location = {
      name: this.location?.name || 'Main POP',
      lat: anyThis.coordinates.lat || 0,
      lng: anyThis.coordinates.lng || 0,
      address: this.location?.address || 'Not Configured',
      elevationMeters: this.location?.elevationMeters || 0,
    };
  }
  next();
});

OLTSchema.index({ tenantId: 1, code: 1 }, { unique: true });
export const OLT = model<IOLT>('OLT', OLTSchema);

// 2. PON Port Model
export interface IPONPort extends Document {
  _id: Types.ObjectId;
  tenantId: Types.ObjectId;
  oltId: Types.ObjectId;
  slotNumber: number;
  portNumber: number;
  portIdentifier: string; // e.g. "0/1/3"
  splitRatio: string; // e.g. "1:64"
  txPowerDbm?: number; // only when the OLT reported it or someone typed it
  maxOnts: number;
  connectedOntsCount: number;
  onlineOntsCount: number;
  status: 'active' | 'degraded' | 'los' | 'disabled';
  createdAt: Date;
  updatedAt: Date;
}

const PONPortSchema = new Schema<IPONPort>(
  {
    tenantId: { type: Schema.Types.ObjectId, ref: 'Tenant', required: true, index: true },
    oltId: { type: Schema.Types.ObjectId, ref: 'OLT', required: true, index: true },
    slotNumber: { type: Number, default: 0 },
    portNumber: { type: Number, default: 1 },
    portIdentifier: {
      type: String,
      required: true,
      default: function (this: any) {
        return this.name || `PON-${this.slotNumber ?? 0}/${this.portNumber ?? 1}`;
      },
    },
    splitRatio: { type: String, default: '1:64' },
    txPowerDbm: { type: Number },
    maxOnts: { type: Number, default: 64 },
    connectedOntsCount: { type: Number, default: 0 },
    onlineOntsCount: { type: Number, default: 0 },
    status: {
      type: String,
      enum: ['active', 'degraded', 'los', 'disabled'],
      default: 'active',
    },
  },
  { timestamps: true }
);

PONPortSchema.pre('validate', function (next) {
  if (!this.portIdentifier) {
    this.portIdentifier = (this as any).name || `PON-${this.slotNumber ?? 0}/${this.portNumber ?? 1}`;
  }
  next();
});

PONPortSchema.index({ tenantId: 1, oltId: 1, portIdentifier: 1 }, { unique: true });
export const PONPort = model<IPONPort>('PONPort', PONPortSchema);

// 3. Fiber Passive Infrastructure Node (Joint Box, Splitter, FAT/NAP)
export type FiberNodeType =
  | 'CENTRAL_OFFICE'
  | 'JOINT_BOX'
  | 'PRIMARY_SPLITTER'
  | 'SECONDARY_SPLITTER'
  | 'FAT_NAP_BOX'
  | 'MANHOLE'
  | 'POLE';

export interface IFiberNode extends Document {
  _id: Types.ObjectId;
  tenantId: Types.ObjectId;
  nodeCode: string; // e.g. "FAT-KORM-04", "JB-SOUTH-02"
  name: string;
  type: FiberNodeType;
  nodeType?: string;
  location: {
    lat: number;
    lng: number;
    address: string;
    elevationMeters?: number;
  };
  photos?: string[];
  totalCapacity: number; // e.g. 8 ports, 16 ports, 24 splices
  usedCapacity: number;
  upstreamNodeId?: Types.ObjectId;
  upstreamPortNumber?: number;
  splitterRatio?: number; // 8 = 1:8. A FAT box can have a splitter inside
  slackMeters?: number; // cable coiled up in this box
  splices?: Array<{ fromCableId: Types.ObjectId; fromCore: number; toCableId: Types.ObjectId; toCore: number }>;
  ponPortId?: Types.ObjectId;
  oltId?: Types.ObjectId;
  qrCodeToken?: string;
  status: 'healthy' | 'maintenance' | 'fault' | 'planned';
  notes?: string;
  createdAt: Date;
  updatedAt: Date;
}

const FiberNodeSchema = new Schema<IFiberNode>(
  {
    tenantId: { type: Schema.Types.ObjectId, ref: 'Tenant', required: true, index: true },
    nodeCode: { type: String, required: true, trim: true },
    name: { type: String, required: true, trim: true },
    type: {
      type: String,
      enum: [
        'CENTRAL_OFFICE',
        'JOINT_BOX',
        'PRIMARY_SPLITTER',
        'SECONDARY_SPLITTER',
        'FAT_NAP_BOX',
        'MANHOLE',
        'POLE',
      ],
      default: 'FAT_NAP_BOX',
      index: true,
    },
    nodeType: {
      type: String,
    },
    location: {
      lat: { type: Number, default: 0 },
      lng: { type: Number, default: 0 },
      address: { type: String, default: 'Not Configured' },
      elevationMeters: { type: Number, default: 0 },
    },
    photos: [{ type: String }],
    totalCapacity: { type: Number, default: 16 },
    usedCapacity: { type: Number, default: 0 },
    upstreamNodeId: { type: Schema.Types.ObjectId, ref: 'FiberNode', index: true },
    upstreamPortNumber: { type: Number },
    splitterRatio: { type: Number, enum: [2, 4, 8, 16, 32, 64] },
    slackMeters: { type: Number, default: 0, min: 0 },
    splices: [
      {
        _id: false,
        fromCableId: { type: Schema.Types.ObjectId, ref: 'FiberSegment', required: true },
        fromCore: { type: Number, required: true, min: 1 },
        toCableId: { type: Schema.Types.ObjectId, ref: 'FiberSegment', required: true },
        toCore: { type: Number, required: true, min: 1 },
      },
    ],
    ponPortId: { type: Schema.Types.ObjectId, ref: 'PONPort', index: true },
    oltId: { type: Schema.Types.ObjectId, ref: 'OLT', index: true },
    qrCodeToken: { type: String },
    status: {
      type: String,
      enum: ['healthy', 'maintenance', 'fault', 'planned'],
      default: 'healthy',
    },
    notes: { type: String, default: '' },
  },
  { timestamps: true }
);

FiberNodeSchema.pre('validate', function (next) {
  if (!this.nodeCode) {
    this.nodeCode = 'NODE-' + Math.random().toString(36).substring(2, 8).toUpperCase();
  }
  const anyThis = this as any;
  if (!this.type && anyThis.nodeType) {
    this.type = anyThis.nodeType;
  }
  if (anyThis.coordinates && (!this.location || (this.location.lat === 0 && this.location.lng === 0))) {
    this.location = {
      lat: anyThis.coordinates.lat || 0,
      lng: anyThis.coordinates.lng || 0,
      address: this.location?.address || 'Not Configured',
    };
  }
  next();
});

FiberNodeSchema.index({ tenantId: 1, nodeCode: 1 }, { unique: true });
export const FiberNode = model<IFiberNode>('FiberNode', FiberNodeSchema);

// 4. Fiber Cable Segment Model
export interface IFiberSegment extends Document {
  _id: Types.ObjectId;
  tenantId: Types.ObjectId;
  cableCode: string; // e.g. "FIB-FEED-01", "FIB-DIST-04"
  name: string;
  category: 'FEEDER' | 'DISTRIBUTION' | 'DROP';
  fiberStandard: string; // e.g. "G.652.D Single-Mode"
  totalCores: number; // e.g. 24, 48, 96
  liveCores: number;
  darkCores: number;
  fromNodeId?: Types.ObjectId;
  fromOltId?: Types.ObjectId; // a feeder that starts at the OLT itself
  toNodeId?: Types.ObjectId;
  lengthMeters: number;
  attenuationDbPerKm: number;
  measuredLossDb: number;
  photos?: string[];
  status: 'healthy' | 'attenuated' | 'cut' | 'maintenance';
  coordinates: Array<{ lat: number; lng: number }>; // Geo polyline
  createdAt: Date;
  updatedAt: Date;
}

const FiberSegmentSchema = new Schema<IFiberSegment>(
  {
    tenantId: { type: Schema.Types.ObjectId, ref: 'Tenant', required: true, index: true },
    cableCode: { type: String, required: true, trim: true },
    name: { type: String, required: true, trim: true },
    category: {
      type: String,
      enum: ['FEEDER', 'DISTRIBUTION', 'DROP'],
      default: 'DISTRIBUTION',
      index: true,
    },
    fiberStandard: { type: String, default: 'G.652.D Single-Mode' },
    totalCores: { type: Number, default: 24 },
    liveCores: { type: Number, default: 0 },
    darkCores: { type: Number, default: 24 },
    fromNodeId: { type: Schema.Types.ObjectId, ref: 'FiberNode', index: true },
    fromOltId: { type: Schema.Types.ObjectId, ref: 'OLT' },
    toNodeId: { type: Schema.Types.ObjectId, ref: 'FiberNode', index: true },
    lengthMeters: { type: Number, default: 0 },
    attenuationDbPerKm: { type: Number, default: 0.35 },
    measuredLossDb: { type: Number, default: 0 },
    photos: [{ type: String }],
    status: {
      type: String,
      enum: ['healthy', 'attenuated', 'cut', 'maintenance'],
      default: 'healthy',
      index: true,
    },
    coordinates: [
      {
        lat: { type: Number, required: true },
        lng: { type: Number, required: true },
      },
    ],
  },
  { timestamps: true }
);

FiberSegmentSchema.index({ tenantId: 1, cableCode: 1 }, { unique: true });
export const FiberSegment = model<IFiberSegment>('FiberSegment', FiberSegmentSchema);

