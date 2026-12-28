import { Types } from 'mongoose';
import { CustomerPlan } from '../models/CustomerPlan.js';
import { Invoice } from '../models/Invoice.js';
import { Tenant } from '../models/Tenant.js';
import { Ticket } from '../models/Ticket.js';
import { nextNumber } from '../utils/sequence.js';
import { InvoiceError } from './invoiceService.js';

const DAY = 24 * 3600_000;

/** A customer changes to another plan in the portal. Off until the ISP allows it. */
export class PlanChange {
  static async mode(tenantId: any): Promise<'off' | 'ask' | 'pay'> {
    const tenant: any = await Tenant.findById(tenantId).select('planChange').lean();
    return tenant?.planChange?.mode || 'off';
  }

  /** Days already paid for are not lost: their worth is given as days on the new plan. */
  static extraDays(customer: any, plan: any, now = Date.now()): number {
    const old = customer.servicePlan || {};
    const left = (new Date(old.endDate || 0).getTime() - now) / DAY;
    const length = Math.max(1, (new Date(old.endDate || 0).getTime() - new Date(old.startDate || 0).getTime()) / DAY);
    const paid = Number(old.price ?? old.monthlyFee) || 0;
    if (!(left > 0) || !(paid > 0) || old.billingStatus !== 'paid' || !(plan.price > 0)) return 0;
    const worth = (paid / Math.min(length, 400)) * Math.min(left, length);
    return Math.floor(worth / (plan.price / (plan.billingCycleDays || 30)));
  }

  static async options(customer: any) {
    const mode = await this.mode(customer.tenantId);
    if (mode === 'off') return { mode, plans: [] };
    const plans: any[] = await CustomerPlan.find({ tenantId: customer.tenantId, isActive: true, price: { $gt: 0 } }).sort({ price: 1 }).lean();
    return {
      mode,
      plans: plans
        .filter((p) => String(p._id) !== String(customer.servicePlan?.planId) && p.name !== customer.servicePlan?.name)
        .map((p) => ({ id: String(p._id), name: p.name, price: p.price, days: p.billingCycleDays || 30, down: p.downloadSpeedMbps, up: p.uploadSpeedMbps, dataGb: p.dataLimitGb, description: p.description, extraDays: this.extraDays(customer, p) })),
    };
  }

  static async plan(customer: any, planId: unknown): Promise<any> {
    const plan = Types.ObjectId.isValid(String(planId)) ? await CustomerPlan.findOne({ _id: String(planId), tenantId: customer.tenantId, isActive: true, price: { $gt: 0 } }).lean() : null;
    if (!plan) throw new InvoiceError('This plan is not offered any more.', 404);
    return plan;
  }

  /** What has to be paid for the change */
  static async price(customer: any, planId: unknown) {
    if ((await this.mode(customer.tenantId)) !== 'pay') throw new InvoiceError('Please ask your ISP to change the plan.', 403);
    const plan = await this.plan(customer, planId);
    const late = await Invoice.exists({ tenantId: customer.tenantId, customerId: customer._id, status: { $in: ['ISSUED', 'PENDING'] }, dueDate: { $lt: new Date() } });
    if (late) throw new InvoiceError('Pay your open bill first. After that you can change the plan.', 409);
    return plan;
  }

  static async ask(customer: any, planId: unknown) {
    if ((await this.mode(customer.tenantId)) !== 'ask') throw new InvoiceError('Your ISP does not take plan requests here.', 403);
    const plan = await this.plan(customer, planId);
    const subject = `Plan change to ${plan.name}`.slice(0, 150);
    if (await Ticket.exists({ tenantId: customer.tenantId, customerId: customer._id, subject, status: { $nin: ['resolved', 'closed'] } })) throw new InvoiceError('You already asked for this plan.', 409);
    return Ticket.create({
      tenantId: customer.tenantId,
      ticketNumber: await nextNumber(customer.tenantId, 'TICK', (value) => Ticket.exists({ tenantId: customer.tenantId, ticketNumber: value })),
      customerId: customer._id,
      subject,
      description: `${customer.fullName} asks for the plan ${plan.name} (Rs. ${plan.price}). Present plan: ${customer.servicePlan?.name || 'none'}.`,
      category: 'BILLING', priority: 'medium', status: 'open', slaDueDate: new Date(Date.now() + DAY),
    } as any);
  }
}
