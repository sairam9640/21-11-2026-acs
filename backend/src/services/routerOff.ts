import { Types } from 'mongoose';
import { Customer } from '../models/Customer.js';
import { Device } from '../models/Device.js';
import { NetworkAlarm } from '../models/NetworkAlarm.js';
import { TechnicianJob } from '../models/TechnicianJob.js';
import { Tenant } from '../models/Tenant.js';
import { Ticket } from '../models/Ticket.js';
import { User } from '../models/User.js';
import { nextNumber } from '../utils/sequence.js';
import { NetworkAlarms } from './networkAlarms.js';

const MINUTE = 60_000;
/** After a restart of this server all routers look silent for a while */
const WARM_UP = 20 * MINUTE;
/** An outage nobody was told about for this long is old news */
const TOO_LATE = 24 * 60 * MINUTE;
const AT_ONCE = 10;
const OPEN = ['open', 'assigned', 'in_progress', 'pending_customer'];

/** What is done when one customer's router stays off. Everything is off until the ISP switches it on. */
export const offSettings = (tenant: any) => {
  const o = tenant?.alarms?.routerOff || {};
  return { tellTechnician: Boolean(o.tellTechnician), makeTicket: Boolean(o.makeTicket), tellCustomer: Boolean(o.tellCustomer), afterMinutes: o.afterMinutes || 60 };
};

export class RouterOff {
  private static running = false;
  private static readonly serverStarted = Date.now();

  static async run(now = new Date(), serverStarted = this.serverStarted): Promise<void> {
    if (this.running) return;
    this.running = true;
    try {
      const tenants = await Tenant.find({ status: { $in: ['active', 'trial'] }, $or: [{ 'alarms.routerOff.tellTechnician': true }, { 'alarms.routerOff.makeTicket': true }, { 'alarms.routerOff.tellCustomer': true }] })
        .select('name alarms branding.companyName').lean();
      for (const tenant of tenants) {
        await this.back(tenant, now).catch((error) => console.error('[Router off]', error.message));
        if (now.getTime() - serverStarted >= WARM_UP) await this.gone(tenant, now).catch((error) => console.error('[Router off]', error.message));
      }
    } finally {
      this.running = false;
    }
  }

  private static async gone(tenant: any, now: Date) {
    const want = offSettings(tenant);
    // Nobody is woken at night for one house
    const hour = new Date(now.getTime() + 5.5 * 60 * MINUTE).getUTCHours();
    if (hour < 7 || hour >= 21) return;
    const known = new Set((await NetworkAlarm.find({ tenantId: tenant._id, status: 'open' }).select('deviceIds').lean()).flatMap((a: any) => a.deviceIds));
    const routers: any[] = await Device.find({
      tenantId: tenant._id,
      status: 'offline',
      offlineReason: { $nin: ['NEVER_REPORTED', 'DYING_GASP'] },
      lastStatusChangeAt: { $lte: new Date(now.getTime() - want.afterMinutes * MINUTE), $gte: new Date(now.getTime() - TOO_LATE) },
      $expr: { $ne: ['$offCare.since', '$lastStatusChangeAt'] },
    }).select('serialNumber customerId lastStatusChangeAt offlineReason opticalStatus').sort({ lastStatusChangeAt: 1 }).limit(200).lean();

    let handled = 0;
    for (const router of routers) {
      if (handled >= AT_ONCE) return;
      // Part of a line cut: that alarm is already out
      if (known.has(String(router._id))) continue;
      const customer: any = await Customer.findOne({ tenantId: tenant._id, status: 'active', $or: [{ assignedDeviceId: router._id }, ...(router.customerId ? [{ _id: router.customerId }] : [])] })
        .select('fullName phone address').lean();
      if (!customer) continue;
      // Taken by this run; a lost message now and then is better than the same one twice
      const mine = await Device.updateOne({ _id: router._id, status: 'offline', 'offCare.since': { $ne: router.lastStatusChangeAt } }, { $set: { offCare: { since: router.lastStatusChangeAt, at: now } } });
      if (!mine.modifiedCount) continue;
      handled += 1;
      await this.care(tenant, want, router, customer);
    }
  }

  private static async care(tenant: any, want: ReturnType<typeof offSettings>, router: any, customer: any) {
    const since = new Date(router.lastStatusChangeAt).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
    const fibre = router.opticalStatus === 'loss_of_signal' || router.offlineReason === 'OPTICAL_LOS';
    const running = await Ticket.findOne({ tenantId: tenant._id, customerId: customer._id, status: { $in: OPEN } }).select('ticketNumber assignedToUserId').lean();
    const technician = want.tellTechnician || want.makeTicket ? await this.technician(tenant._id, running?.assignedToUserId) : null;
    const care: any = { 'offCare.technicianId': technician?._id || null };

    if (want.makeTicket && !running) {
      const ticket = await Ticket.create({
        tenantId: tenant._id,
        ticketNumber: await nextNumber(tenant._id, 'TICK', (value) => Ticket.exists({ tenantId: tenant._id, ticketNumber: value })),
        customerId: customer._id,
        subject: fibre ? 'Router offline: no light on the fibre' : 'Router offline',
        description: `Router ${router.serialNumber} is offline since ${since}. This complaint was made automatically.`,
        category: 'NO_INTERNET', priority: 'high', status: technician ? 'assigned' : 'open', assignedToUserId: technician?._id,
        slaDueDate: new Date(Date.now() + 24 * 3600_000),
      } as any);
      care['offCare.ticketId'] = ticket._id;
    }
    const problems: string[] = [];
    if (want.tellTechnician) {
      const a = customer.address || {};
      const at = a.coordinates?.lat && a.coordinates?.lng ? `\nhttps://maps.google.com/?q=${a.coordinates.lat},${a.coordinates.lng}` : '';
      const text = `🔴 రూటర్ ఆఫ్‌లైన్: ${customer.fullName}\n${customer.phone}\n${[a.door, a.street, a.area, a.city].filter(Boolean).join(', ')}\n${since} నుంచి${fibre ? ' - ఫైబర్‌లో లైట్ లేదు' : ''}\nRouter offline since ${since}${fibre ? ', no light on the fibre' : ''}.${at}`;
      const problem = technician?.phone ? await NetworkAlarms.send(tenant, technician.phone, text, 'OPERATOR', technician.fullName) : 'There is no active technician with a mobile number.';
      if (problem) problems.push(problem);
    }
    if (want.tellCustomer && customer.phone) {
      const problem = await NetworkAlarms.send(
        tenant, customer.phone,
        `${customer.fullName} గారు, మీ రూటర్ ${since} నుంచి ఆఫ్‌లో ఉంది. కరెంట్, స్విచ్ చూడండి. ఆన్‌లో ఉన్నా నెట్ రాకపోతే మాకు చెప్పండి.\nYour router is off since ${since}. Please check its power. If it is on and there is no internet, tell us.\n- ${tenant.branding?.companyName || tenant.name}`,
        'CUSTOMER', customer.fullName
      );
      if (problem) problems.push(problem);
    }
    if (problems.length) care['offCare.problem'] = problems.join(' ');
    await Device.updateOne({ _id: router._id }, { $set: care });
  }

  /** The one who already has the complaint, otherwise the one with the fewest open jobs and complaints */
  private static async technician(tenantId: Types.ObjectId, has?: Types.ObjectId): Promise<any> {
    const all: any[] = await User.find({ tenantId, role: 'technician', status: 'active' }).select('fullName phone').lean();
    const already = all.find((t) => String(t._id) === String(has));
    if (already || !all.length) return already || null;
    const load = await Promise.all(all.map(async (t) =>
      (await TechnicianJob.countDocuments({ tenantId, technicianUserId: t._id, status: { $in: ['assigned', 'in_progress', 'escalated'] } })) +
      (await Ticket.countDocuments({ tenantId, assignedToUserId: t._id, status: { $in: OPEN } }))));
    return all[load.indexOf(Math.min(...load))];
  }

  /** Closes the automatic complaint when the router works again and nobody has started on it. */
  private static async back(tenant: any, now: Date) {
    const routers: any[] = await Device.find({ tenantId: tenant._id, status: 'online', 'offCare.ticketId': { $exists: true }, 'offCare.done': { $ne: true }, lastStatusChangeAt: { $lte: new Date(now.getTime() - 5 * MINUTE) } }).select('offCare').limit(100).lean();
    for (const router of routers) {
      await Ticket.updateOne(
        { _id: router.offCare.ticketId, tenantId: tenant._id, status: { $in: ['open', 'assigned'] } },
        { $set: { status: 'resolved', closedAt: now, resolutionNotes: 'The router is online again. Closed automatically.' } }
      );
      await Device.updateOne({ _id: router._id }, { $set: { 'offCare.done': true } });
    }
  }
}
