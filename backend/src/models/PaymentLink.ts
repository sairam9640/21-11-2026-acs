import crypto from 'crypto';
import { Document, model, Schema, Types } from 'mongoose';

/** A private address where one customer can pay without signing in. */
export interface IPaymentLink extends Document {
  _id: Types.ObjectId;
  token: string;
  tenantId: Types.ObjectId;
  customerId: Types.ObjectId;
  expiresAt: Date;
  openedAt?: Date;
  createdAt: Date;
}

const PaymentLinkSchema = new Schema<IPaymentLink>(
  {
    token: { type: String, required: true, unique: true, default: () => crypto.randomBytes(18).toString('base64url') },
    tenantId: { type: Schema.Types.ObjectId, ref: 'Tenant', required: true },
    customerId: { type: Schema.Types.ObjectId, ref: 'Customer', required: true, index: true },
    expiresAt: { type: Date, required: true },
    openedAt: Date,
  },
  { timestamps: true }
);
PaymentLinkSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export const PaymentLink = model<IPaymentLink>('PaymentLink', PaymentLinkSchema);
