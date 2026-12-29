import { Types } from 'mongoose';
import { Customer } from '../models/Customer.js';
import { IInvoice, Invoice } from '../models/Invoice.js';
import { InvoiceError, InvoiceService, openBill } from './invoiceService.js';
import { EventBusService } from './eventBusService.js';

export interface InvoiceLineItem {
  description: string;
  quantity: number;
  unitPrice: number;
  total: number;
}

export interface GeneratedInvoice {
  invoiceId: string;
  invoiceNumber: string;
  tenantId: string;
  customerId: string;
  accountNumber: string;
  billingPeriod: {
    start: Date;
    end: Date;
  };
  lineItems: InvoiceLineItem[];
  subtotal: number;
  discountAmount: number;
  taxRatePercent: number;
  taxAmount: number;
  totalPayable: number;
  status: 'DRAFT' | 'ISSUED' | 'DUE' | 'PAID' | 'OVERDUE' | 'CANCELLED';
  issuedAt: Date;
  dueDate: Date;
  paidAt?: Date;
  paymentDetails?: {
    paymentMethod: string;
    transactionReference: string;
    amountPaid: number;
  };
  sentAt?: Date;
  receiptSentAt?: Date;
  sendProblem?: string;
}

export class BillingEngineService {
  /**
   * Generates an immutable, deterministic invoice for a subscriber and persists it to MongoDB
   */
  static async generateInvoice({
    tenantId,
    customerId,
    periodStart,
    periodEnd,
    discountAmount = 0,
    taxRatePercent,
    description,
    amount,
  }: {
    tenantId: Types.ObjectId | string;
    customerId: Types.ObjectId | string;
    periodStart?: Date;
    periodEnd?: Date;
    discountAmount?: number;
    taxRatePercent?: number;
    /** For a charge that is not the plan: installation, router, cable */
    description?: string;
    amount?: number;
  }): Promise<GeneratedInvoice> {
    const charge = description !== undefined || amount !== undefined;
    if (charge && (!String(description || '').trim() || !(Number(amount) > 0))) throw new InvoiceError('Write what the charge is for and its amount.');
    if (!charge) {
      const open = await openBill(new Types.ObjectId(tenantId), new Types.ObjectId(customerId));
      if (open) throw new InvoiceError(`This customer already has an unpaid bill (${open.invoiceNumber}). Send it again, or cancel it first.`, 409);
    }
    const first = charge || periodStart ? null : await this.firstPeriod(tenantId, customerId);
    const invoice = await InvoiceService.create({
      tenantId,
      customerId,
      discountAmount,
      taxRatePercent,
      periodStart,
      periodEnd,
      ...(first || {}),
      ...(charge ? { price: Number(amount), description: String(description).trim().slice(0, 200), renewsPlan: false } : {}),
    });
    await EventBusService.publish({
      eventType: 'CommandCompleted',
      tenantId: String(tenantId),
      correlationId: `inv_corr_${invoice.invoiceId}`,
      payload: { invoiceId: invoice.invoiceId, invoiceNumber: invoice.invoiceNumber, totalPayable: invoice.totalPayable, status: 'ISSUED' },
    });
    return this.plain(invoice);
  }

  /** A new customer's first bill is for the period that runs now; paying it must not add another one. */
  private static async firstPeriod(tenantId: Types.ObjectId | string, customerId: Types.ObjectId | string) {
    const customer = await Customer.findOne({ _id: customerId, tenantId }).lean();
    const plan: any = customer?.servicePlan;
    if (plan?.billingStatus !== 'pending' || !plan.startDate || !plan.endDate || new Date(plan.endDate) <= new Date()) return null;
    const billed = await Invoice.findOne({ tenantId: customer!.tenantId, customerId: customer!._id, status: { $nin: ['CANCELLED', 'VOID'] }, 'billingPeriod.start': { $lt: new Date(plan.endDate) }, 'billingPeriod.end': { $gt: new Date(plan.startDate) } }).lean();
    if (billed && ['ISSUED', 'PENDING'].includes(billed.status)) throw new InvoiceError(`This customer already has an unpaid bill (${billed.invoiceNumber}). Send it again, or cancel it first.`, 409);
    if (billed || plan.lastPaymentDate) return null;
    return { periodStart: new Date(plan.startDate), periodEnd: new Date(plan.endDate), dueDate: new Date(Date.now() + 7 * 24 * 3600_000), renewsPlan: false };
  }

  /**
   * Settles invoice payment and triggers automated network reactivation if suspended
   */
  static async settleInvoicePayment({
    tenantId,
    invoiceId,
    paymentMethod = 'UPI',
    transactionReference = `tx_${Date.now()}`,
    amountPaid,
    actor,
  }: {
    tenantId: Types.ObjectId | string;
    invoiceId: string;
    paymentMethod?: string;
    transactionReference?: string;
    amountPaid?: number;
    actor?: { id: string; email: string; role: string };
  }): Promise<GeneratedInvoice> {
    const invoice = await Invoice.findOne({ invoiceId, tenantId: new Types.ObjectId(tenantId) });
    if (!invoice) throw new InvoiceError('Invoice not found', 404);
    if (invoice.status === 'PAID') return this.plain(invoice);
    if (!['ISSUED', 'PENDING'].includes(invoice.status)) throw new InvoiceError('This invoice was cancelled.', 409);
    if (amountPaid !== undefined && amountPaid !== null && !(Number(amountPaid) + 1 >= invoice.totalPayable)) {
      throw new InvoiceError(`The full amount of ${invoice.totalPayable} is needed to mark this invoice as paid`);
    }
    const payment = { paymentMethod, transactionReference, amountPaid: Number(amountPaid) || invoice.totalPayable };

    if (invoice.renewsPlan) {
      // Paying the bill of the next period gives the next period
      const { CustomerPlanService } = await import('./customerPlanService.js');
      await CustomerPlanService.renewCustomerPlan({
        tenantId,
        customerId: invoice.customerId,
        invoiceId,
        billingCycleDays: invoice.validityDays || 30,
        paymentAmount: payment.amountPaid,
        paymentReference: transactionReference,
        paymentMode: paymentMethod,
        actor,
      });
    } else {
      const paid = await InvoiceService.markPaid(invoice, payment);
      if (paid) {
        const customer = await Customer.findOne({ _id: invoice.customerId, tenantId: invoice.tenantId });
        if (customer && !(await Invoice.exists({ tenantId: invoice.tenantId, customerId: customer._id, status: { $in: ['ISSUED', 'PENDING'] } }))) {
          const planRuns = !customer.servicePlan?.endDate || new Date(customer.servicePlan.endDate) > new Date();
          if (planRuns && customer.servicePlan) customer.servicePlan.billingStatus = 'paid';
          if (planRuns && customer.status === 'suspended') customer.status = 'active';
          await customer.save();
        }
        await InvoiceService.sendIfWanted(paid);
      }
    }

    await EventBusService.publish({
      eventType: 'CommandCompleted',
      tenantId: String(tenantId),
      correlationId: `pay_corr_${transactionReference}`,
      payload: { invoiceId, status: 'PAID', amountPaid: payment.amountPaid },
    });
    return this.plain((await Invoice.findById(invoice._id))!);
  }

  /**
   * Retrieves all invoices for a customer from MongoDB (with memory fallback)
   */
  static async getCustomerInvoices(
    tenantId: Types.ObjectId | string,
    customerId: Types.ObjectId | string
  ): Promise<GeneratedInvoice[]> {
    const tId = new Types.ObjectId(tenantId);
    const cId = new Types.ObjectId(customerId);

    const dbInvoices = await Invoice.find({ tenantId: tId, customerId: cId }).sort({ createdAt: -1 });
    return dbInvoices.map((d) => this.plain(d));
  }

  private static plain(d: IInvoice): GeneratedInvoice {
    return {
      invoiceId: d.invoiceId,
      invoiceNumber: d.invoiceNumber,
      tenantId: d.tenantId.toString(),
      customerId: d.customerId.toString(),
      accountNumber: d.accountNumber,
      billingPeriod: d.billingPeriod,
      lineItems: d.lineItems,
      subtotal: d.subtotal,
      discountAmount: d.discountAmount,
      taxRatePercent: d.taxRatePercent,
      taxAmount: d.taxAmount,
      totalPayable: d.totalPayable,
      status: d.status as any,
      issuedAt: d.issuedAt,
      dueDate: d.dueDate,
      paidAt: d.paidAt,
      paymentDetails: d.paymentDetails as any,
      sentAt: d.sentAt,
      receiptSentAt: d.receiptSentAt,
      sendProblem: d.sendProblem,
    };
  }
}
