import { Schema, model, Types } from 'mongoose';

/** Internet used on one day (Indian date): by a customer's line as the PPPoE server counted it, or by a router as it counted itself. */
export interface IUsageDay {
  tenantId: Types.ObjectId;
  source: 'line' | 'router';
  refId: Types.ObjectId; // the customer for "line", the router for "router"
  day: string;
  down: number;
  up: number;
  /** Per device, where the router counts that. The key is the address without colons. */
  clients?: Record<string, { name: string; down: number; up: number }>;
  at: Date;
}
const UsageDaySchema = new Schema<IUsageDay>({
  tenantId: { type: Schema.Types.ObjectId, ref: 'Tenant', required: true },
  source: { type: String, enum: ['line', 'router'], required: true },
  refId: { type: Schema.Types.ObjectId, required: true },
  day: { type: String, required: true },
  down: { type: Number, default: 0 },
  up: { type: Number, default: 0 },
  clients: { type: Schema.Types.Mixed },
  at: { type: Date, default: Date.now },
});
UsageDaySchema.index({ refId: 1, source: 1, day: 1 }, { unique: true });
UsageDaySchema.index({ at: 1 }, { expireAfterSeconds: 185 * 86400 });
export const UsageDay = model<IUsageDay>('UsageDay', UsageDaySchema);
