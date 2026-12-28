import { Types } from 'mongoose';
import { Customer } from '../models/Customer.js';
import { Device } from '../models/Device.js';
import { recordAuditLog } from '../middleware/audit.js';
import { roomInPlan } from './tenantLifecycle.js';

export interface MigrationSubscriberRecord {
  fullName: string;
  phone: string;
  email?: string;
  accountNumber: string;
  address: { street: string; area: string; city: string; pincode: string };
  planName: string;
  downloadSpeedMbps: number;
  uploadSpeedMbps?: number;
  monthlyFee: number;
  /** When the current plan ends. Left out: 30 days from today. */
  renewalDate?: string;
  billingStatus?: 'paid' | 'overdue' | 'grace_period' | 'pending';
  pppoeUsername?: string;
  vlanId?: number;
  ontSerial?: string;
  macAddress?: string;
}

export interface MigrationResult {
  batchId: string;
  totalRecordsProcessed: number;
  successfullyImported: number;
  skippedDuplicates: number;
  errors: Array<{ recordIndex: number; error: string }>;
}

const BILLING = ['paid', 'overdue', 'grace_period', 'pending'];

const problemWith = (rec: MigrationSubscriberRecord): string | null => {
  if (!rec?.fullName || !rec.phone || !rec.accountNumber) return 'Name, phone and account number are needed';
  if (!rec.planName) return 'Plan name is missing';
  if (!(Number(rec.monthlyFee) >= 0) || rec.monthlyFee === (null as any) || String(rec.monthlyFee).trim() === '') return 'Monthly fee is missing or not a number';
  if (!(Number(rec.downloadSpeedMbps) > 0)) return 'Download speed is missing or not a number';
  if (rec.renewalDate && Number.isNaN(new Date(rec.renewalDate).getTime())) return 'Renewal date is not a date';
  if (rec.billingStatus && !BILLING.includes(rec.billingStatus)) return `Payment status must be one of: ${BILLING.join(', ')}`;
  return null;
};

export class DataMigrationService {
  /** Adds customers from another system. A row with missing facts is reported back, never filled in. */
  static async importSubscribers({
    tenantId,
    actorId,
    actorEmail,
    actorRole,
    records,
  }: {
    tenantId: Types.ObjectId | string;
    actorId: string;
    actorEmail: string;
    actorRole: string;
    records: MigrationSubscriberRecord[];
  }): Promise<MigrationResult> {
    const tId = new Types.ObjectId(tenantId);
    const batchId = `MIG_${Date.now()}`;
    let successfullyImported = 0;
    let skippedDuplicates = 0;
    const errors: Array<{ recordIndex: number; error: string }> = [];
    let [customerRoom, routerRoom] = await Promise.all([roomInPlan(tId, 'customers'), roomInPlan(tId, 'devices')]);

    for (let i = 0; i < records.length; i++) {
      const rec = records[i];
      try {
        const problem = problemWith(rec);
        if (problem) {
          errors.push({ recordIndex: i, error: problem });
          continue;
        }

        const phone = String(rec.phone).trim();
        const accountNumber = String(rec.accountNumber).trim();
        if (await Customer.exists({ tenantId: tId, $or: [{ phone }, { accountNumber }] })) {
          skippedDuplicates += 1;
          continue;
        }
        if (customerRoom < 1) {
          errors.push({ recordIndex: i, error: 'Your plan has no room for more customers' });
          continue;
        }

        let device: any = null;
        const serial = String(rec.ontSerial || '').trim();
        if (serial) {
          device = await Device.findOne({ serialNumber: serial });
          if (device && String(device.tenantId) !== String(tId)) {
            errors.push({ recordIndex: i, error: `Router ${serial} belongs to another operator` });
            continue;
          }
          if (device?.customerId) {
            errors.push({ recordIndex: i, error: `Router ${serial} is already with another customer` });
            continue;
          }
          if (!device && routerRoom < 1) {
            errors.push({ recordIndex: i, error: 'Your plan has no room for more routers' });
            continue;
          }
        }

        const renewalDate = rec.renewalDate ? new Date(rec.renewalDate) : new Date(Date.now() + 30 * 86400000);
        const vlanId = Number(rec.vlanId);
        const customer = await Customer.create({
          tenantId: tId,
          accountNumber,
          serviceId: `SRV-${accountNumber}`,
          fullName: rec.fullName,
          phone,
          email: rec.email || undefined,
          address: {
            street: rec.address?.street || '',
            area: rec.address?.area || '',
            city: rec.address?.city || '',
            pincode: rec.address?.pincode || '',
          },
          servicePlan: {
            name: rec.planName,
            price: Number(rec.monthlyFee),
            monthlyFee: Number(rec.monthlyFee),
            downloadSpeedMbps: Number(rec.downloadSpeedMbps),
            uploadSpeedMbps: Number(rec.uploadSpeedMbps) || Number(rec.downloadSpeedMbps),
            currentCycleUsageGb: 0,
            billingStatus: rec.billingStatus || 'pending',
            endDate: renewalDate,
            renewalDate,
          },
          wanConfig: {
            connectionType: 'PPPoE',
            pppoeUsername: rec.pppoeUsername || '',
            ...(vlanId > 0 ? { vlanId, vlanMode: 'TAG', vlanEnabled: true } : {}),
          },
          status: 'active',
        } as any);
        customerRoom -= 1;

        if (serial) {
          if (!device) {
            // The router fills in its make, model and signal itself when it first connects
            device = await Device.create({
              tenantId: tId,
              deviceIdStr: `ONT-${serial}`,
              serialNumber: serial,
              ...(rec.macAddress ? { macAddress: rec.macAddress } : {}),
              status: 'offline',
            } as any);
            routerRoom -= 1;
          }
          device.customerId = customer._id;
          device.assigned = true;
          await device.save();
          customer.assignedDeviceId = device._id;
          await customer.save();
        }

        successfullyImported += 1;
      } catch (err: any) {
        errors.push({ recordIndex: i, error: err.message });
      }
    }

    await recordAuditLog({
      tenantId: tId,
      actorId,
      actorEmail,
      actorRole,
      action: 'DATA_MIGRATION_IMPORT',
      targetResource: 'Customer',
      targetId: batchId,
      targetIdentifier: `Batch ${batchId}`,
      afterState: { successfullyImported, skippedDuplicates, errorCount: errors.length },
      correlationId: batchId,
    });

    return { batchId, totalRecordsProcessed: records.length, successfullyImported, skippedDuplicates, errors };
  }

  /** Checks that customers and routers point at each other, and says which ones do not. */
  static async generateReconciliationReport(tenantId: Types.ObjectId | string) {
    const tId = new Types.ObjectId(tenantId);
    const [customers, devices] = await Promise.all([
      Customer.find({ tenantId: tId }).select('accountNumber status assignedDeviceId').lean(),
      Device.find({ tenantId: tId }).select('serialNumber customerId').lean(),
    ]);
    const routerById = new Map(devices.map((d: any) => [String(d._id), d]));
    const customerIds = new Set(customers.map((c: any) => String(c._id)));

    const customersWithBrokenRouterLink = customers
      .filter((c: any) => c.assignedDeviceId && String(routerById.get(String(c.assignedDeviceId))?.customerId) !== String(c._id))
      .map((c: any) => c.accountNumber);
    const routersWithMissingCustomer = devices
      .filter((d: any) => d.customerId && !customerIds.has(String(d.customerId)))
      .map((d: any) => d.serialNumber);

    const total = customers.length + devices.length;
    const wrong = customersWithBrokenRouterLink.length + routersWithMissingCustomer.length;
    return {
      tenantId: tId.toString(),
      generatedAt: new Date(),
      reconciliation: {
        totalSubscribersInDb: customers.length,
        activeSubscriptions: customers.filter((c: any) => c.status === 'active').length,
        associatedCpeDevices: devices.length,
        customersWithBrokenRouterLink,
        routersWithMissingCustomer,
        dataIntegrityScore: total ? Math.round(((total - wrong) / total) * 1000) / 10 : 100,
      },
    };
  }
}
