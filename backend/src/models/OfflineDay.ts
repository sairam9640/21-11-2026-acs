import { Schema, model, Types } from 'mongoose';

/** How often routers of an operator went offline on one day (Indian date). For the monthly report. */
const OfflineDaySchema = new Schema<{ tenantId: Types.ObjectId; day: string; count: number }>({
  tenantId: { type: Schema.Types.ObjectId, ref: 'Tenant', required: true },
  day: { type: String, required: true },
  count: { type: Number, default: 0 },
});
OfflineDaySchema.index({ tenantId: 1, day: 1 }, { unique: true });
export const OfflineDay = model('OfflineDay', OfflineDaySchema);
