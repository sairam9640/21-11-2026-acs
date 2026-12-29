import { Schema, model, Types } from 'mongoose';

/** The fibre signal of one router on one day (Indian date). Kept for half a year so slow damage can be seen. */
export interface ISignalDay {
  tenantId: Types.ObjectId;
  deviceId: Types.ObjectId;
  day: string;
  readings: number;
  sum: number;
  worst: number;
  best: number;
  at: Date;
}

const SignalDaySchema = new Schema<ISignalDay>({
  tenantId: { type: Schema.Types.ObjectId, ref: 'Tenant', required: true },
  deviceId: { type: Schema.Types.ObjectId, ref: 'Device', required: true },
  day: { type: String, required: true },
  readings: { type: Number, default: 0 },
  sum: { type: Number, default: 0 },
  worst: { type: Number },
  best: { type: Number },
  at: { type: Date, default: Date.now },
});
SignalDaySchema.index({ deviceId: 1, day: 1 }, { unique: true });
SignalDaySchema.index({ tenantId: 1, day: 1 });
SignalDaySchema.index({ at: 1 }, { expireAfterSeconds: 185 * 24 * 3600 });
export const SignalDay = model<ISignalDay>('SignalDay', SignalDaySchema);
