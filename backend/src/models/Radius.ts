import { Schema, model, Document, Types } from 'mongoose';
import { protectSecrets } from '../utils/fieldSecrets.js';

/** A MikroTik (or other PPPoE server) that asks this server who may go online. */
export interface IRadiusNas extends Document {
  _id: Types.ObjectId;
  tenantId: Types.ObjectId;
  name: string;
  ip: string;
  sharedPassword: string;
  coaPort: number;
  /** Old RouterOS versions do not sign their requests; accepting that is less safe */
  allowUnsigned: boolean;
  active: boolean;
  lastSeenAt?: Date;
  lastProblem?: string;
  lastProblemAt?: Date;
}
const NasSchema = new Schema<IRadiusNas>(
  {
    tenantId: { type: Schema.Types.ObjectId, ref: 'Tenant', required: true, index: true },
    name: { type: String, required: true, trim: true, maxlength: 80 },
    // The sender's address decides whose customers are asked for, so it can belong to one ISP only
    ip: { type: String, required: true, unique: true },
    sharedPassword: { type: String, required: true },
    coaPort: { type: Number, default: 3799 },
    allowUnsigned: { type: Boolean, default: false },
    active: { type: Boolean, default: true },
    lastSeenAt: { type: Date },
    lastProblem: { type: String },
    lastProblemAt: { type: Date },
  },
  { timestamps: true, toJSON: { transform: (_doc, ret: any) => { delete ret.sharedPassword; return ret; } } }
);
export const RadiusNas = model<IRadiusNas>('RadiusNas', NasSchema);
protectSecrets(RadiusNas);

export type RadiusMode = 'full' | 'limited';

/** One time online. Kept two years: ISPs must be able to say who had an address at a given time. */
export interface IRadiusSession extends Document {
  _id: Types.ObjectId;
  tenantId: Types.ObjectId;
  nasId: Types.ObjectId;
  sessionId: string;
  username: string;
  customerId?: Types.ObjectId;
  mode: RadiusMode;
  /** Speed the line was started with, "down x up" in Mbps */
  speed?: string;
  ip?: string;
  mac?: string;
  startedAt: Date;
  lastSeenAt: Date;
  endedAt?: Date | null;
  endCause?: string;
  uploadBytes: number;
  downloadBytes: number;
  cutTriedAt?: Date;
  cutProblem?: string;
}
const SessionSchema = new Schema<IRadiusSession>({
  tenantId: { type: Schema.Types.ObjectId, ref: 'Tenant', required: true },
  nasId: { type: Schema.Types.ObjectId, ref: 'RadiusNas', required: true },
  sessionId: { type: String, required: true },
  username: { type: String, required: true },
  customerId: { type: Schema.Types.ObjectId, ref: 'Customer' },
  mode: { type: String, enum: ['full', 'limited'], default: 'full' },
  speed: { type: String },
  ip: { type: String },
  mac: { type: String },
  startedAt: { type: Date, required: true },
  lastSeenAt: { type: Date, required: true },
  endedAt: { type: Date, default: null },
  endCause: { type: String },
  uploadBytes: { type: Number, default: 0 },
  downloadBytes: { type: Number, default: 0 },
  cutTriedAt: { type: Date },
  cutProblem: { type: String },
});
SessionSchema.index({ nasId: 1, sessionId: 1, username: 1 }, { unique: true });
SessionSchema.index({ tenantId: 1, endedAt: 1, customerId: 1 });
SessionSchema.index({ tenantId: 1, ip: 1, startedAt: -1 });
SessionSchema.index({ endedAt: 1 }, { expireAfterSeconds: 730 * 86400 });
export const RadiusSession = model<IRadiusSession>('RadiusSession', SessionSchema);

/** Refused sign-ins, one row per name and reason, for a week. */
const RefusalSchema = new Schema({
  tenantId: { type: Schema.Types.ObjectId, ref: 'Tenant', required: true },
  username: { type: String, required: true },
  reason: { type: String, required: true },
  customerId: { type: Schema.Types.ObjectId, ref: 'Customer' },
  mac: { type: String },
  count: { type: Number, default: 0 },
  lastAt: { type: Date, required: true },
});
RefusalSchema.index({ tenantId: 1, username: 1, reason: 1 }, { unique: true });
RefusalSchema.index({ lastAt: 1 }, { expireAfterSeconds: 7 * 86400 });
export const RadiusRefusal = model('RadiusRefusal', RefusalSchema);
