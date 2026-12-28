import { Model } from 'mongoose';
import { Tenant } from '../models/Tenant.js';
import { Device } from '../models/Device.js';
import { Customer } from '../models/Customer.js';
import { SnmpTarget } from '../models/SnmpTarget.js';
import { PendingDeviceMapping } from '../models/PendingDeviceMapping.js';
import { DeviceCommand } from '../models/DeviceCommand.js';
import { ApprovalRequest } from '../models/ApprovalPolicy.js';
import { User } from '../models/User.js';
import { SystemSetting } from '../models/SystemSetting.js';
import { encryptFields, decryptFields } from '../utils/fieldSecrets.js';

const MODELS: Model<any>[] = [
  Tenant, Device, Customer, SnmpTarget, PendingDeviceMapping, DeviceCommand, ApprovalRequest, User, SystemSetting,
];

/**
 * Rewrites passwords that are already stored. A record changed by someone else in between is left alone:
 * that write has already stored its passwords in the right form.
 */
const convertAll = async (change: <T>(value: T) => T): Promise<{ changed: number; skipped: number }> => {
  let changed = 0;
  let skipped = 0;
  for (const model of MODELS) {
    // Straight from the driver, so the values are seen as they are stored
    const raw = model.db.db!.collection(model.collection.collectionName);
    for await (const doc of raw.find({})) {
      const next = change(doc) as Record<string, any>;
      if (next === doc) continue;
      const $set = Object.fromEntries(Object.keys(next).filter((key) => next[key] !== doc[key]).map((key) => [key, next[key]]));
      const result = await raw.updateOne({ _id: doc._id, ...(doc.updatedAt ? { updatedAt: doc.updatedAt } : {}) }, { $set });
      if (result.modifiedCount) changed += 1;
      else skipped += 1;
    }
  }
  return { changed, skipped };
};

/** Runs at start-up: encrypts passwords saved by versions that stored them as plain text. */
export const encryptStoredSecrets = () => convertAll(encryptFields);

/** Only for going back to a version without encryption. Stop the backend first. */
export const decryptStoredSecrets = () => convertAll(decryptFields);
