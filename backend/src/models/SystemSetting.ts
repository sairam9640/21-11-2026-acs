import { Schema, model, Document, Types } from 'mongoose';
import { protectSecrets } from '../utils/fieldSecrets.js';

export interface ISmtpSettings {
  enabled: boolean;
  host: string;
  port: number;
  secure: boolean;
  user: string; // e.g. "admin@gmail.com"
  pass: string; // Google App Password (16 characters)
  fromEmail: string;
  fromName: string;
  updatedAt?: Date;
}

export interface IWhatsAppSettings {
  enabled: boolean;
  status: 'DISCONNECTED' | 'SCAN_QR_REQUIRED' | 'CONNECTING' | 'CONNECTED';
  sessionName: string;
  connectedPhone?: string;
  deviceInfo?: string;
  qrCodeDataUrl?: string;
  qrCodeRaw?: string;
  lastConnectedAt?: Date;
  updatedAt?: Date;
}

export interface ISuperAdminAlertSettings {
  whatsappEnabled: boolean;
  recipientPhone?: string; // e.g. "+919999999999"
  alertOnPendingDevice: boolean;
  cooldownMinutes: number; // default 360 (6 hours per serial)
  updatedAt?: Date;
}

export interface IOperatorAuthSettings {
  allowOtp: boolean; // default: true
  allowPassword: boolean; // default: true
  primaryMethod: 'OTP' | 'PASSWORD'; // default: 'OTP'
  updatedAt?: Date;
}

export interface ISystemSetting extends Document {
  _id: Types.ObjectId;
  key: string; // 'global_config'
  smtp: ISmtpSettings;
  whatsapp: IWhatsAppSettings;
  superAdminAlerts: ISuperAdminAlertSettings;
  operatorAuth: IOperatorAuthSettings;
  /** Copies on another server or in a cloud; `password` is the secret key and is stored encrypted */
  storage?: {
    keepDays: number;
    remote: { on: boolean; endpoint: string; region: string; bucket: string; folder: string; keyId: string; password: string; keepDays: number };
    sent: Array<{ name: string; bytes: number; at: Date }>;
    error?: string;
    cleanedAt?: Date;
  };
  createdAt: Date;
  updatedAt: Date;
}

const SystemSettingSchema = new Schema<ISystemSetting>(
  {
    key: { type: String, required: true, unique: true, default: 'global_config' },
    smtp: {
      enabled: { type: Boolean, default: false },
      host: { type: String, default: 'smtp.gmail.com' },
      port: { type: Number, default: 465 },
      secure: { type: Boolean, default: true },
      user: { type: String, default: '' },
      pass: { type: String, default: '' },
      fromEmail: { type: String, default: '' },
      fromName: { type: String, default: 'AI ISP OS Platform' },
      updatedAt: { type: Date, default: Date.now },
    },
    whatsapp: {
      enabled: { type: Boolean, default: true },
      status: {
        type: String,
        enum: ['DISCONNECTED', 'SCAN_QR_REQUIRED', 'CONNECTING', 'CONNECTED'],
        default: 'DISCONNECTED',
      },
      sessionName: { type: String, default: 'primary_isp_session' },
      connectedPhone: { type: String },
      deviceInfo: { type: String },
      qrCodeDataUrl: { type: String },
      qrCodeRaw: { type: String },
      lastConnectedAt: { type: Date },
      updatedAt: { type: Date, default: Date.now },
    },
    superAdminAlerts: {
      whatsappEnabled: { type: Boolean, default: true },
      recipientPhone: { type: String, default: '' },
      alertOnPendingDevice: { type: Boolean, default: true },
      cooldownMinutes: { type: Number, default: 360 },
      updatedAt: { type: Date, default: Date.now },
    },
    operatorAuth: {
      allowOtp: { type: Boolean, default: true },
      allowPassword: { type: Boolean, default: true },
      primaryMethod: { type: String, enum: ['OTP', 'PASSWORD'], default: 'OTP' },
      updatedAt: { type: Date, default: Date.now },
    },
    storage: {
      keepDays: { type: Number, default: 0 },
      remote: { on: { type: Boolean, default: false }, endpoint: String, region: String, bucket: String, folder: String, keyId: String, password: String, keepDays: { type: Number, default: 365 } },
      sent: [{ _id: false, name: String, bytes: Number, at: Date }],
      error: String,
      cleanedAt: Date,
    },
  },
  { timestamps: true }
);

export const SystemSetting = model<ISystemSetting>('SystemSetting', SystemSettingSchema);
protectSecrets(SystemSetting);
