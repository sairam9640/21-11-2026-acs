import { Types } from 'mongoose';
import { Customer } from '../models/Customer.js';
import { Device } from '../models/Device.js';

const lastRun = new Map<string, number>();

/**
 * A customer and a router point at each other. Older code sometimes wrote only one side, and then one page showed
 * the router while the next one said "no router". This fills in the missing side; it never changes a link that
 * points somewhere else.
 */
export async function repairRouterLinks(tenantId: Types.ObjectId | string, everyMs = 60_000): Promise<number> {
  const key = String(tenantId);
  if (Date.now() - (lastRun.get(key) || 0) < everyMs) return 0;
  lastRun.set(key, Date.now());
  const tenant = new Types.ObjectId(key);
  let repaired = 0;

  const unlinked = await Customer.find({ tenantId: tenant, assignedDeviceId: null }).select('_id').lean();
  if (unlinked.length > 0) {
    const devices = await Device.find({ tenantId: tenant, customerId: { $in: unlinked.map((c) => c._id) } }).select('_id customerId').lean();
    const perCustomer = new Map<string, any[]>();
    for (const d of devices) perCustomer.set(String(d.customerId), [...(perCustomer.get(String(d.customerId)) || []), d]);
    for (const [customerId, list] of perCustomer) {
      if (list.length !== 1) continue; // two routers claim this customer: a person has to choose
      const res = await Customer.updateOne({ _id: customerId, tenantId: tenant, assignedDeviceId: null }, { $set: { assignedDeviceId: list[0]._id } });
      repaired += res.modifiedCount;
    }
  }

  const linked = await Customer.find({ tenantId: tenant, assignedDeviceId: { $ne: null } }).select('_id assignedDeviceId').lean();
  const free = await Device.find({ tenantId: tenant, _id: { $in: linked.map((c) => c.assignedDeviceId!) }, customerId: null }).select('_id').lean();
  for (const d of free) {
    const owners = linked.filter((c) => String(c.assignedDeviceId) === String(d._id));
    if (owners.length !== 1) continue;
    const res = await Device.updateOne({ _id: d._id, tenantId: tenant, customerId: null }, { $set: { customerId: owners[0]._id, assigned: true } });
    repaired += res.modifiedCount;
  }
  return repaired;
}
