import { Schema, model, Document, Types } from 'mongoose';
import { protectSecrets } from '../utils/fieldSecrets.js';

export interface ITenantPlanConfig {
  name: string;
  maxCustomers: number;
  maxDevices: number;
  maxTechnicians: number;
  monthlyFee: number;
  currency: string;
  billingCycle: 'monthly' | 'quarterly' | 'annually';
  features: string[];
}

export interface ITenantBranding {
  logoUrl: string;
  primaryColor: string;
  secondaryColor: string;
  companyName: string;
  supportPhone: string;
  supportEmail: string;
  portalTitle: string;
}

export interface ITenant extends Document {
  _id: Types.ObjectId;
  name: string;
  displayName: string;
  slug: string; // e.g. 'rudra', 'speednet'
  subdomain: string; // e.g. 'rudra.ai-ispos.com'
  customDomain?: string;
  /** A page was already opened on its own web address */
  domainReady?: boolean;
  operatorKey: string;
  cwmpPassword?: string;
  previousCwmpPassword?: string; // still accepted from routers while they move to the new one
  cwmpPasswordChangedAt?: Date;
  previousCwmpPasswordLastUsedAt?: Date;
  upiId?: string; // operator's own UPI address for direct customer payments
  status: 'active' | 'trial' | 'suspended' | 'archived';
  companyId?: Types.ObjectId; // the company this operator belongs to; none = directly under the platform
  suspendedBy?: 'platform' | 'company';
  companySharePercent?: number; // part of the collected money that goes to the company
  owner: {
    name: string;
    email: string;
    phone: string;
  };
  address?: {
    door?: string;
    street?: string;
    city: string;
    state: string;
    pincode: string;
    country: string;
  };
  branding: ITenantBranding;
  plan: ITenantPlanConfig;
  featureEntitlements: {
    tr069Acs: boolean;
    tr369Usp: boolean;
    fiberGis: boolean;
    aiCommandCenter: boolean;
    technicianDispatch: boolean;
    customerApp: boolean;
    whatsappAlerts: boolean;
    opticalDiagnostics: boolean;
    snmpNms?: boolean;
  };
  opticalThresholds: {
    warningDbm: number;
    criticalDbm: number;
    chosen?: boolean; // the operator saved these; otherwise the usual limits are used
  };
  /** From `daysBefore` days ahead the customer hears every day that the plan is ending */
  planReminders?: { enabled: boolean; daysBefore?: number; lastDay?: string };
  dailySummary?: { enabled: boolean; lastDay?: string };
  radius?: { cutExpired: boolean; whenExpired: 'stop' | 'limit'; graceDays: number; limitKbps: number };
  alarms?: {
    oltDown: boolean;
    areaDown: boolean;
    phones: string[]; // empty = the owner's number
    tellCustomers: boolean;
    routerOff?: { tellTechnician: boolean; makeTicket: boolean; tellCustomer: boolean; afterMinutes: number };
  };
  /** "ask": the customer sends a request; "pay": the plan changes as soon as it is paid */
  planChange?: { mode: 'off' | 'ask' | 'pay' };
  technicianRules?: { photoToClose: boolean };
  gstin?: string;
  billing?: {
    gstMode?: 'none' | 'included' | 'extra'; // not chosen = "included" with a GSTIN, otherwise "none"
    gstRate: number;
    sendInvoices: boolean; // WhatsApp the PDF whenever a bill is made or paid
    autoBill: boolean; // make the next bill by itself before the plan ends
    billDaysBefore: number;
    remindUnpaid: boolean; // WhatsApp a day before the due date, 2 days after it and 7 days after it
    payLinks: boolean;
    note?: string;
  };
  whatsapp?: {
    status: 'NOT_CONNECTED' | 'SCAN_QR_REQUIRED' | 'CONNECTED' | 'DISCONNECTED';
    phone?: string;
    deviceInfo?: string;
    pairedAt?: Date;
    lastSeen?: Date;
    qrCodeDataUrl?: string;
    qrCodeRaw?: string;
  };
  timezone: string;
  locale: string;
  createdAt: Date;
  updatedAt: Date;
}

const TenantSchema = new Schema<ITenant>(
  {
    name: { type: String, required: true, trim: true },
    displayName: { type: String, default: function(this: any) { return this.name || 'ISP Tenant'; }, trim: true },
    slug: { type: String, required: true, unique: true, index: true, lowercase: true, trim: true },
    subdomain: { type: String, required: true, unique: true, index: true, lowercase: true },
    customDomain: { type: String, lowercase: true, sparse: true, unique: true },
    domainReady: Boolean,
    operatorKey: { type: String, required: true, unique: true, index: true },
    cwmpPassword: { type: String, trim: true },
    previousCwmpPassword: { type: String, trim: true },
    cwmpPasswordChangedAt: { type: Date },
    previousCwmpPasswordLastUsedAt: { type: Date },
    upiId: { type: String, trim: true },
    status: {
      type: String,
      enum: ['active', 'trial', 'suspended', 'archived'],
      default: 'active',
      index: true,
    },
    companyId: { type: Schema.Types.ObjectId, ref: 'Company', index: true },
    suspendedBy: { type: String, enum: ['platform', 'company'] },
    companySharePercent: { type: Number, min: 0, max: 100, default: 0 },
    owner: {
      name: { type: String, required: true },
      email: { type: String, required: true, lowercase: true, trim: true },
      phone: { type: String, required: true },
    },
    address: {
      door: { type: String, default: '' },
      street: { type: String, default: '' },
      city: { type: String, default: '' },
      state: { type: String, default: '' },
      pincode: { type: String, default: '' },
      country: { type: String, default: 'India' },
    },
    branding: {
      logoUrl: { type: String, default: '/brand/default-logo.svg' },
      primaryColor: { type: String, default: '#2563eb' },
      secondaryColor: { type: String, default: '#0f172a' },
      companyName: { type: String, default: 'AI ISP Operator' },
      supportPhone: { type: String, default: '+91 1800 123 4567' },
      supportEmail: { type: String, default: 'support@example.com' },
      portalTitle: { type: String, default: 'ISP Operations Portal' },
    },
    plan: {
      name: { type: String, default: 'Enterprise Pro' },
      maxCustomers: { type: Number, default: 5000 },
      maxDevices: { type: Number, default: 5000 },
      maxTechnicians: { type: Number, default: 20 },
      monthlyFee: { type: Number, default: 4999 },
      currency: { type: String, default: 'INR' },
      billingCycle: { type: String, enum: ['monthly', 'quarterly', 'annually'], default: 'monthly' },
      features: [{ type: String }],
    },
    featureEntitlements: {
      tr069Acs: { type: Boolean, default: true },
      tr369Usp: { type: Boolean, default: true },
      fiberGis: { type: Boolean, default: true },
      aiCommandCenter: { type: Boolean, default: true },
      technicianDispatch: { type: Boolean, default: true },
      customerApp: { type: Boolean, default: true },
      whatsappAlerts: { type: Boolean, default: true },
      opticalDiagnostics: { type: Boolean, default: true },
      snmpNms: { type: Boolean, default: true },
    },
    opticalThresholds: {
      warningDbm: { type: Number, default: -27.0 },
      criticalDbm: { type: Number, default: -30.0 },
      chosen: { type: Boolean, default: false },
    },
    planReminders: { enabled: { type: Boolean, default: false }, daysBefore: { type: Number, default: 4, min: 1, max: 10 }, lastDay: { type: String } },
    dailySummary: { enabled: { type: Boolean, default: false }, lastDay: { type: String } },
    radius: {
      cutExpired: { type: Boolean, default: false },
      whenExpired: { type: String, enum: ['stop', 'limit'], default: 'limit' },
      graceDays: { type: Number, default: 1, min: 0, max: 15 },
      limitKbps: { type: Number, default: 256, min: 64 },
    },
    alarms: {
      oltDown: { type: Boolean, default: true },
      areaDown: { type: Boolean, default: true },
      phones: [{ type: String, trim: true }],
      tellCustomers: { type: Boolean, default: false },
      routerOff: {
        tellTechnician: { type: Boolean, default: false },
        makeTicket: { type: Boolean, default: false },
        tellCustomer: { type: Boolean, default: false },
        afterMinutes: { type: Number, default: 60, min: 15, max: 1440 },
      },
    },
    planChange: { mode: { type: String, enum: ['off', 'ask', 'pay'], default: 'off' } },
    technicianRules: { photoToClose: { type: Boolean, default: false } },
    gstin: { type: String, trim: true, uppercase: true },
    billing: {
      gstMode: { type: String, enum: ['none', 'included', 'extra'] },
      gstRate: { type: Number, default: 18, min: 0, max: 40 },
      sendInvoices: { type: Boolean, default: true },
      autoBill: { type: Boolean, default: false },
      billDaysBefore: { type: Number, default: 4, min: 1, max: 20 },
      remindUnpaid: { type: Boolean, default: true },
      payLinks: { type: Boolean, default: true },
      note: { type: String, trim: true, maxlength: 300 },
    },
    whatsapp: {
      status: {
        type: String,
        enum: ['NOT_CONNECTED', 'SCAN_QR_REQUIRED', 'CONNECTED', 'DISCONNECTED'],
        default: 'NOT_CONNECTED',
      },
      phone: { type: String },
      deviceInfo: { type: String },
      pairedAt: { type: Date },
      lastSeen: { type: Date },
      qrCodeDataUrl: { type: String },
      qrCodeRaw: { type: String },
    },
    timezone: { type: String, default: 'Asia/Kolkata' },
    locale: { type: String, default: 'en-IN' },
  },
  {
    timestamps: true,
    toJSON: {
      transform: (_doc, ret: any) => {
        delete ret.cwmpPassword;
        delete ret.previousCwmpPassword;
        delete ret.operatorKey;
        return ret;
      },
    },
  }
);

export const Tenant = model<ITenant>('Tenant', TenantSchema);
protectSecrets(Tenant);
