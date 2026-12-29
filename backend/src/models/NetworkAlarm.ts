import { Document, model, Schema, Types } from 'mongoose';

export interface INetworkAlarm extends Document {
  _id: Types.ObjectId;
  tenantId: Types.ObjectId;
  kind: 'OLT_DOWN' | 'AREA_DOWN' | 'ALL_DOWN';
  key: string;
  status: 'open' | 'closed';
  name: string;
  text: string;
  textTe: string;
  cause: 'fibre' | 'power' | 'unknown';
  place?: { lat: number; lng: number };
  deviceIds: string[];
  customerIds: Types.ObjectId[];
  affected: number;
  startedAt: Date;
  endedAt?: Date;
  workingSince?: Date | null;
  incidentId?: Types.ObjectId;
  seenAt?: Date;
  seenBy?: string;
  /** Who was told about the start and the end, and why a message is still waiting */
  toldStart: string[];
  toldEnd: string[];
  tries: number;
  nextTryAt?: Date;
  sendProblem?: string;
  finished: boolean;
  customersTold: string[];
}

const NetworkAlarmSchema = new Schema<INetworkAlarm>(
  {
    tenantId: { type: Schema.Types.ObjectId, ref: 'Tenant', required: true },
    kind: { type: String, enum: ['OLT_DOWN', 'AREA_DOWN', 'ALL_DOWN'], required: true },
    key: { type: String, required: true },
    status: { type: String, enum: ['open', 'closed'], default: 'open' },
    name: { type: String, required: true },
    text: { type: String, required: true },
    textTe: { type: String, required: true },
    cause: { type: String, enum: ['fibre', 'power', 'unknown'], default: 'unknown' },
    place: { type: { _id: false, lat: Number, lng: Number } },
    deviceIds: [String],
    customerIds: [{ type: Schema.Types.ObjectId, ref: 'Customer' }],
    affected: { type: Number, default: 0 },
    startedAt: { type: Date, required: true },
    endedAt: Date,
    workingSince: Date,
    incidentId: { type: Schema.Types.ObjectId, ref: 'Incident' },
    seenAt: Date,
    seenBy: String,
    toldStart: [String],
    toldEnd: [String],
    tries: { type: Number, default: 0 },
    nextTryAt: Date,
    sendProblem: String,
    finished: { type: Boolean, default: false },
    customersTold: [String],
  },
  { timestamps: true }
);
// The same trouble is one alarm, also when two servers check at once
NetworkAlarmSchema.index({ tenantId: 1, key: 1 }, { unique: true, partialFilterExpression: { status: 'open' } });
NetworkAlarmSchema.index({ tenantId: 1, startedAt: -1 });
NetworkAlarmSchema.index({ finished: 1, nextTryAt: 1 });

export const NetworkAlarm = model<INetworkAlarm>('NetworkAlarm', NetworkAlarmSchema);
