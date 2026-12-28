import { Schema, model, Document, Types } from 'mongoose';

/**
 * A company that runs several operators (ISPs) on this server. The platform owner is above it,
 * its operators (`Tenant.companyId`) are below it. An operator without a company belongs to the platform directly.
 */
export interface ICompany extends Document {
  _id: Types.ObjectId;
  name: string;
  status: 'active' | 'suspended';
  contact: { name?: string; phone?: string; email?: string };
  city?: string;
  gstin?: string;
  /** 0 = no limit */
  limits: { operators: number; customers: number; devices: number };
  /** What the company pays the platform owner each month */
  monthlyFee: number;
  note?: string;
  /** Own web address, and whether a page was already opened on it */
  domain?: string;
  domainReady?: boolean;
  brand?: { logoUrl?: string; color?: string };
  createdAt: Date;
}

const CompanySchema = new Schema<ICompany>(
  {
    name: { type: String, required: true, trim: true, maxlength: 120, unique: true },
    status: { type: String, enum: ['active', 'suspended'], default: 'active' },
    contact: { name: { type: String, trim: true }, phone: { type: String, trim: true }, email: { type: String, trim: true, lowercase: true } },
    city: { type: String, trim: true },
    gstin: { type: String, trim: true, uppercase: true },
    limits: { operators: { type: Number, default: 0, min: 0 }, customers: { type: Number, default: 0, min: 0 }, devices: { type: Number, default: 0, min: 0 } },
    monthlyFee: { type: Number, default: 0, min: 0 },
    note: { type: String, maxlength: 500 },
    domain: { type: String, lowercase: true, sparse: true, unique: true },
    domainReady: Boolean,
    brand: { logoUrl: String, color: String },
  },
  { timestamps: true }
);

export const Company = model<ICompany>('Company', CompanySchema);

/** A stopped company stops all of its operators, their staff and their customers' portal. */
export const companyStopped = async (companyId?: Types.ObjectId | string | null): Promise<boolean> =>
  Boolean(companyId && !(await Company.exists({ _id: companyId, status: 'active' })));
