import crypto from 'crypto';
import mongoose, { Types } from 'mongoose';
import { Tenant } from '../models/Tenant.js';
import { Company } from '../models/Company.js';
import { Customer } from '../models/Customer.js';
import { Device } from '../models/Device.js';
import { User } from '../models/User.js';
import { DeviceCommand } from '../models/DeviceCommand.js';

export const TENANT_STATUSES = ['active', 'trial', 'suspended', 'archived'] as const;

/** Names that are already paths or hosts of this server; an ISP with such a name could not be reached. */
const RESERVED_SLUGS = new Set([
  'www', 'api', 'admin', 'superadmin', 'operator', 'tech', 'customer', 'app', 'mail', 'localhost', 'default', 'global',
  'quarantine_pending', 'cwmp', 'tr069', 'tr69', 'inform', 'acs', 'service', 'openacs', 'genieacs', 'usp', 'firmware', 'health',
]);

/** Returns what is wrong with the name, or null when it can be used. */
export const slugProblem = (slug: string): string | null => {
  if (!/^[a-z0-9](?:[a-z0-9_-]{0,38}[a-z0-9])$/.test(slug)) {
    return 'The web name must be 2 to 40 characters: small letters, numbers, - or _, starting and ending with a letter or number.';
  }
  return RESERVED_SLUGS.has(slug) ? `The web name '${slug}' is used by the server itself. Choose another one.` : null;
};

/** Letters and digits only: some router pages reject or silently drop other characters. */
export const newAcsPassword = (): string => {
  const letters = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789';
  return Array.from({ length: 16 }, () => letters[crypto.randomInt(letters.length)]).join('');
};

const LIMITS = {
  customers: {
    field: 'maxCustomers',
    label: 'customers',
    count: (tenantId: Types.ObjectId) => Customer.countDocuments({ tenantId }),
  },
  devices: {
    field: 'maxDevices',
    label: 'routers',
    count: (tenantId: Types.ObjectId) => Device.countDocuments({ tenantId }),
  },
  technicians: {
    field: 'maxTechnicians',
    label: 'technicians',
    count: (tenantId: Types.ObjectId) => User.countDocuments({ tenantId, role: 'technician', status: 'active' }),
  },
} as const;

export const countUsage = async (tenantId: Types.ObjectId) => {
  const [customers, devices, technicians] = await Promise.all(
    [LIMITS.customers, LIMITS.devices, LIMITS.technicians].map((limit) => limit.count(tenantId))
  );
  return { customers, devices, technicians };
};

/** How many more may be added. No limit set means no limit. */
export const roomInPlan = async (tenantId: Types.ObjectId | string, kind: keyof typeof LIMITS): Promise<number> => {
  const id = new Types.ObjectId(tenantId);
  const tenant = await Tenant.findById(id).select('plan companyId').lean();
  const max = Number((tenant?.plan as any)?.[LIMITS[kind].field]);
  const own = max > 0 ? Math.max(0, max - (await LIMITS[kind].count(id))) : Infinity;
  if (!tenant?.companyId || kind === 'technicians') return own;
  // The company's limit counts all of its operators together
  const company = await Company.findById(tenant.companyId).select('limits').lean();
  const all = Number(company?.limits?.[kind]);
  if (!(all > 0)) return own;
  const ids = await Tenant.find({ companyId: tenant.companyId }).distinct('_id');
  const used = await (kind === 'customers' ? Customer : (Device as any)).countDocuments({ tenantId: { $in: ids } });
  return Math.min(own, Math.max(0, all - used));
};

/**
 * Why nothing more may be added, or null. Only for records an operator adds: a router that is already
 * connected is never turned away.
 */
export const planProblem = async (
  tenantId: Types.ObjectId | string,
  kind: keyof typeof LIMITS,
  adding = 1
): Promise<string | null> => {
  const room = await roomInPlan(tenantId, kind);
  if (adding <= room) return null;
  return `Your plan has no room for ${adding === 1 ? 'more' : adding} ${LIMITS[kind].label} (${room} left). Ask the platform administrator to raise the limit.`;
};

/** Removes every record that belongs to an ISP. The audit log stays, as proof of who did it. */
export const deleteTenantData = async (tenantId: Types.ObjectId): Promise<Record<string, number>> => {
  const removed: Record<string, number> = {};
  for (const model of Object.values(mongoose.models)) {
    if (model.modelName === 'AuditLog' || model.modelName === 'Tenant' || !model.schema.path('tenantId')) continue;
    const { deletedCount } = await model.deleteMany({ tenantId });
    if (deletedCount) removed[model.modelName] = deletedCount;
  }
  const pending = mongoose.models.PendingDeviceMapping;
  if (pending) {
    // The router itself may still be connected; let it show up again as one without an ISP.
    await pending.updateMany(
      { mappedTenantId: tenantId },
      { $set: { status: 'PENDING' }, $unset: { mappedTenantId: 1, mappedTenantSlug: 1, mappedBy: 1, mappedAt: 1 } }
    );
  }
  return removed;
};

/** The new password starts now; the old one keeps working until `retireOldAcsPassword`. */
export const changeAcsPassword = async (tenant: any, currentPassword: string): Promise<string> => {
  const password = newAcsPassword();
  // A second change before the first is finished must not lock out routers still on the oldest password.
  if (!tenant.previousCwmpPassword) tenant.previousCwmpPassword = currentPassword;
  tenant.cwmpPassword = password;
  tenant.cwmpPasswordChangedAt = new Date();
  tenant.previousCwmpPasswordLastUsedAt = undefined;
  await tenant.save();
  return password;
};

/** Queues the current ACS password for every router of the ISP; each takes it at its next check-in. */
export const sendAcsPasswordToRouters = async (
  tenant: any,
  password: string,
  user: { id: string; email: string; role: string }
): Promise<number> => {
  const devices = await Device.find({ tenantId: tenant._id, protocol: 'TR-069', lastInform: { $ne: null } })
    .select('serialNumber modelName customerId rawParameters')
    .lean();
  const batch = `acs_pwd_${Date.now()}`;
  const commands = devices.map((device: any) => {
    const isTr181 = Object.keys(device.rawParameters || {}).some((name) => name.startsWith('Device.'));
    const path = `${isTr181 ? 'Device' : 'InternetGatewayDevice'}.ManagementServer.Password`;
    return {
      tenantId: tenant._id,
      deviceId: device._id,
      ...(device.customerId ? { customerId: device.customerId } : {}),
      action: 'SetParameterValues',
      status: 'queued',
      queuedAt: new Date(),
      parameters: { parameterList: [[path, password, 'xsd:string']] },
      requestedBy: { userId: new Types.ObjectId(user.id), role: user.role, email: user.email },
      correlationId: `${batch}_${device.serialNumber}`,
      rollbackOnFailure: false,
    };
  });
  await DeviceCommand.deleteMany({ tenantId: tenant._id, status: 'queued', correlationId: /^acs_pwd_/ });
  if (commands.length) await DeviceCommand.insertMany(commands);
  return commands.length;
};
