import { Types } from 'mongoose';
import { Customer } from '../models/Customer.js';
import { Device } from '../models/Device.js';
import { SignalDay } from '../models/SignalDay.js';

const DAY_MS = 86_400_000;
const dayOf = (at: Date) => new Date(at.getTime() + 5.5 * 3_600_000).toISOString().slice(0, 10);
const round = (n: number) => Number(n.toFixed(2));

/** Daily fibre signal of every router, and the lines that get worse little by little. */
export class SignalHistory {
  /** Adds the present signal of every router that reported lately to today. Runs every hour. */
  static async sample(now = new Date()): Promise<number> {
    const day = dayOf(now);
    let count = 0;
    let ops: any[] = [];
    const flush = async () => {
      if (ops.length) await SignalDay.bulkWrite(ops, { ordered: false });
      ops = [];
    };
    const routers = Device.find({ status: 'online', currentRxPowerDbm: { $lt: 0, $gt: -50 }, lastInform: { $gte: new Date(now.getTime() - 2 * 3_600_000) } })
      .select('tenantId currentRxPowerDbm')
      .lean()
      .cursor();
    for await (const d of routers as any) {
      const rx = d.currentRxPowerDbm;
      ops.push({
        updateOne: {
          filter: { deviceId: d._id, day },
          update: { $inc: { readings: 1, sum: rx }, $min: { worst: rx }, $max: { best: rx }, $set: { at: now, tenantId: d.tenantId } },
          upsert: true,
        },
      });
      count += 1;
      if (ops.length >= 500) await flush();
    }
    await flush();
    return count;
  }

  static async days(tenantId: string | Types.ObjectId, deviceId: string | Types.ObjectId, back = 90, now = new Date()) {
    const rows = await SignalDay.find({
      tenantId,
      deviceId,
      day: { $gt: dayOf(new Date(now.getTime() - back * DAY_MS)) },
    }).sort({ day: 1 }).lean();
    return rows.map((r) => ({ day: r.day, average: round(r.sum / r.readings), worst: r.worst, best: r.best }));
  }

  /** Routers whose signal of the last 3 days is at least `drop` dB weaker than in the weeks before. */
  static async falling(tenantId: string | Types.ObjectId, drop = 2, now = new Date()) {
    const recent = dayOf(new Date(now.getTime() - 3 * DAY_MS));
    const tId = new Types.ObjectId(String(tenantId));
    const part = (isRecent: boolean, field: string) => ({ $sum: { $cond: [{ [isRecent ? '$gt' : '$lte']: ['$day', recent] }, field === 'days' ? 1 : `$${field}`, 0] } });
    const rows = await SignalDay.aggregate([
      { $match: { tenantId: tId, day: { $gt: dayOf(new Date(now.getTime() - 30 * DAY_MS)) } } },
      { $group: { _id: '$deviceId', sumNow: part(true, 'sum'), nNow: part(true, 'readings'), sumOld: part(false, 'sum'), nOld: part(false, 'readings'), daysOld: part(false, 'days') } },
      // Fewer than 3 older days say nothing about what is usual for this line
      { $match: { nNow: { $gt: 0 }, daysOld: { $gte: 3 } } },
    ]);
    const weaker = rows
      .map((r) => ({ deviceId: String(r._id), before: round(r.sumOld / r.nOld), now: round(r.sumNow / r.nNow) }))
      .map((r) => ({ ...r, drop: round(r.before - r.now) }))
      .filter((r) => r.drop >= drop)
      .sort((a, b) => b.drop - a.drop)
      .slice(0, 200);
    if (!weaker.length) return [];
    const ids = weaker.map((r) => new Types.ObjectId(r.deviceId));
    const [devices, customers]: any[][] = await Promise.all([
      Device.find({ tenantId: tId, _id: { $in: ids } }).select('serialNumber customerId').lean(),
      Customer.find({ tenantId: tId, assignedDeviceId: { $in: ids } }).select('fullName phone assignedDeviceId address.area').lean(),
    ]);
    const linked = await Customer.find({ tenantId: tId, _id: { $in: devices.map((d) => d.customerId).filter(Boolean) } }).select('fullName phone address.area').lean();
    return weaker.flatMap((r) => {
      const device = devices.find((d) => String(d._id) === r.deviceId);
      if (!device) return [];
      const customer: any = customers.find((c) => String(c.assignedDeviceId) === r.deviceId) || linked.find((c) => String(c._id) === String(device.customerId));
      return [{
        ...r,
        serialNumber: device.serialNumber,
        customerId: customer ? String(customer._id) : null,
        customerName: customer?.fullName || null,
        phone: customer?.phone || null,
        area: customer?.address?.area || null,
      }];
    });
  }
}
