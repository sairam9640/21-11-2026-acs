import { Schema, model } from 'mongoose';
import type { WorkOrderRecord } from '../services/workOrderService.js';

const WorkOrderSchema = new Schema<WorkOrderRecord>(
  {
    workOrderId: { type: String, required: true, unique: true },
    orderNumber: { type: String, required: true },
    tenantId: { type: String, required: true, index: true },
    customerId: { type: String, required: true, index: true },
    jobType: { type: String, required: true },
    priority: { type: String, required: true },
    status: { type: String, required: true, index: true },
    assignedTechnicianId: { type: String },
    scheduledWindow: { date: Date, slot: String },
    requiredSkills: [{ type: String }],
    materialsReserved: [{ _id: false, itemCode: String, description: String, quantity: Number }],
    materialsConsumed: [{ _id: false, itemCode: String, quantity: Number }],
    evidence: { measuredRxPowerDbm: Number, photoUrls: [String], customerSignOff: Boolean },
    completedAt: { type: Date },
  },
  { timestamps: true }
);

export const WorkOrder = model<WorkOrderRecord>('WorkOrder', WorkOrderSchema);
