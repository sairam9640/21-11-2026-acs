import { Types } from 'mongoose';
import { Customer } from '../models/Customer.js';
import { Device } from '../models/Device.js';
import { Invoice } from '../models/Invoice.js';
import { NetworkAlarm } from '../models/NetworkAlarm.js';
import { TechnicianJob } from '../models/TechnicianJob.js';
import { Tenant } from '../models/Tenant.js';
import { Ticket } from '../models/Ticket.js';
import { NetworkAlarms } from './networkAlarms.js';

const DAY = 86_400_000;
const INDIA = 5.5 * 3_600_000;
const rupees = (n: number) => `₹${Math.round(n).toLocaleString('en-IN')}`;

/** One WhatsApp message to the office each evening with the day's figures. */
export class DailySummary {
  private static running = false;

  static async text(tenant: { _id: Types.ObjectId; name?: string; branding?: { companyName?: string } }, now = new Date()): Promise<string> {
    const tenantId = tenant._id;
    const start = new Date(Math.floor((now.getTime() + INDIA) / DAY) * DAY - INDIA);
    const today = { $gte: start, $lte: now };
    const [paid, unpaid, newCustomers, ending, ended, routers, offline, openTickets, newTickets, jobs, alarms] = await Promise.all([
      Invoice.aggregate([{ $match: { tenantId, status: 'PAID', paidAt: today } }, { $group: { _id: null, sum: { $sum: '$totalPayable' }, count: { $sum: 1 } } }]),
      Invoice.aggregate([{ $match: { tenantId, status: { $in: ['ISSUED', 'PENDING'] }, dueDate: { $lt: now } } }, { $group: { _id: null, sum: { $sum: '$totalPayable' }, count: { $sum: 1 } } }]),
      Customer.countDocuments({ tenantId, createdAt: today }),
      Customer.countDocuments({ tenantId, status: 'active', 'servicePlan.endDate': { $gt: now, $lte: new Date(now.getTime() + 3 * DAY) } }),
      Customer.countDocuments({ tenantId, status: 'active', 'servicePlan.endDate': { $lte: now } }),
      Device.countDocuments({ tenantId, customerId: { $ne: null } }),
      Device.countDocuments({ tenantId, customerId: { $ne: null }, status: { $ne: 'online' } }),
      Ticket.countDocuments({ tenantId, status: { $in: ['open', 'assigned', 'in_progress', 'pending_customer'] } }),
      Ticket.countDocuments({ tenantId, createdAt: today }),
      TechnicianJob.countDocuments({ tenantId, status: 'completed', updatedAt: today }),
      NetworkAlarm.countDocuments({ tenantId, startedAt: today }),
    ]);
    const money = paid[0] || { sum: 0, count: 0 };
    const due = unpaid[0] || { sum: 0, count: 0 };
    const date = now.toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata', day: '2-digit', month: 'short', year: 'numeric' });
    return [
      `📊 ${tenant.branding?.companyName || tenant.name || ''} - ${date}`,
      '',
      `💰 ఈ రోజు వచ్చింది / Received: ${rupees(money.sum)} (${money.count})`,
      `🧾 గడువు దాటిన బిల్లులు / Overdue bills: ${rupees(due.sum)} (${due.count})`,
      `🆕 కొత్త కస్టమర్లు / New customers: ${newCustomers}`,
      `⏳ 3 రోజుల్లో అయిపోయే ప్లాన్లు / Plans ending in 3 days: ${ending}`,
      `⛔ అయిపోయిన ప్లాన్లు / Plans already ended: ${ended}`,
      `📡 ఆఫ్‌లైన్ రూటర్లు / Offline routers: ${offline} / ${routers}`,
      `🛠 కంప్లైంట్లు / Complaints: ${newTickets} కొత్తవి (new), ${openTickets} మిగిలినవి (open)`,
      `✅ టెక్నీషియన్లు పూర్తి చేసిన పనులు / Jobs done: ${jobs}`,
      `🚨 నెట్‌వర్క్ అలారాలు / Network alarms: ${alarms}`,
    ].join('\n');
  }

  /** Called every few minutes; each ISP gets one message a day, between 8 and 10 in the evening. */
  static async run(now = new Date()): Promise<void> {
    const india = new Date(now.getTime() + INDIA);
    if (this.running || india.getUTCHours() < 20 || india.getUTCHours() >= 22) return;
    this.running = true;
    try {
      const day = india.toISOString().slice(0, 10);
      const due = { status: { $in: ['active', 'trial'] }, 'dailySummary.enabled': true, 'dailySummary.lastDay': { $ne: day } };
      for (const tenant of await Tenant.find(due as any).select('name branding.companyName owner.phone alarms').lean()) {
        const message = await this.text(tenant as any, now);
        let reached = false;
        for (const phone of NetworkAlarms.phones(tenant)) if (!(await NetworkAlarms.send(tenant, phone, message))) reached = true;
        // WhatsApp may be reconnecting: until ten o'clock it is tried again
        if (reached) await Tenant.updateOne({ _id: tenant._id }, { $set: { 'dailySummary.lastDay': day } });
      }
    } finally {
      this.running = false;
    }
  }
}
