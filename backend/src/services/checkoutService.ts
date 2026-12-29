import { PlanChange } from './planChange.js';
import crypto from 'crypto';
import QRCode from 'qrcode';
import { IInvoice, Invoice } from '../models/Invoice.js';
import { PaymentTransaction } from '../models/PaymentTransaction.js';
import { Tenant } from '../models/Tenant.js';
import { amountDue, InvoiceError, validityOf } from './invoiceService.js';
import { ONLINE_CHECKOUT_GATEWAYS, PaymentGatewayService } from './paymentGatewayService.js';

const unpaid = (customer: any) =>
  Invoice.find({ tenantId: customer.tenantId, customerId: customer._id, status: { $in: ['ISSUED', 'PENDING'] } }).sort({ dueDate: 1 });

/** Paying a bill, the same way from the customer portal and from a payment link. */
export class CheckoutService {
  static async methods(tenantId: any): Promise<Array<{ gateway: string; displayName: string; isEnabled: boolean }>> {
    const all = await PaymentGatewayService.getTenantGateways(tenantId);
    const list = all
      .filter((g) => g.isEnabled && ONLINE_CHECKOUT_GATEWAYS.includes(g.gateway))
      .map((g) => ({ gateway: g.gateway as string, displayName: g.displayName, isEnabled: true }));
    const tenant = await Tenant.findById(tenantId).select('upiId').lean();
    if (tenant?.upiId) list.push({ gateway: 'UPI_DIRECT', displayName: 'UPI (GPay, PhonePe, Paytm, BHIM)', isEnabled: true });
    return list;
  }

  /** The unpaid bills, or the next period of the plan when there are none. */
  static async toPay(customer: any) {
    const bills: IInvoice[] = await unpaid(customer);
    const items: Array<{ invoiceId?: string; number?: string; label: string; amount: number; dueDate?: Date }> = bills.map((b) => ({
      invoiceId: b.invoiceId,
      number: b.invoiceNumber,
      label: b.lineItems?.[0]?.description || 'Internet bill',
      amount: b.totalPayable,
      dueDate: b.dueDate,
    }));
    const endDate = customer.servicePlan?.endDate;
    if (!bills.some((b) => b.renewsPlan)) {
      const { amount } = await amountDue(customer);
      if (amount > 0) items.push({ label: `Internet plan: ${customer.servicePlan?.name || 'Broadband'}`, amount, dueDate: endDate });
    }
    const waiting = await PaymentTransaction.findOne({
      tenantId: customer.tenantId,
      customerId: customer._id,
      gateway: 'UPI_DIRECT',
      status: 'PENDING',
      gatewayTransactionId: { $exists: true, $ne: '' },
    }).select('amount gatewayTransactionId createdAt').lean();
    return {
      items,
      unpaidBills: bills.length,
      planEnds: endDate,
      waiting: waiting ? { amount: waiting.amount, reference: waiting.gatewayTransactionId, since: waiting.createdAt } : null,
    };
  }

  /** The amount always comes from the ISP's records, never from the request. */
  static async start(customer: any, wanted: unknown, invoiceId?: unknown, changePlanId?: unknown) {
    const gateway = String(wanted || '').toUpperCase();
    let bill: IInvoice | null = null;
    let amount: number;
    const newPlan = changePlanId ? await PlanChange.price(customer, changePlanId) : null;
    if (newPlan) amount = newPlan.price;
    else if (invoiceId) {
      bill = await Invoice.findOne({ tenantId: customer.tenantId, customerId: customer._id, invoiceId: String(invoiceId), status: { $in: ['ISSUED', 'PENDING'] } });
      if (!bill) throw new InvoiceError('This bill is already paid or was cancelled.', 409);
      amount = bill.totalPayable;
    } else ({ amount, invoice: bill } = await amountDue(customer));
    if (!(amount > 0)) throw new InvoiceError('No payable plan is set on your account. Please contact your ISP.');

    const planName = newPlan?.name || customer.servicePlan?.name || 'Broadband plan';
    const validityDays = newPlan ? newPlan.billingCycleDays || 30 : bill?.validityDays || (await validityOf(customer));
    const description = newPlan ? `Change to plan ${planName}` : bill ? `${bill.invoiceNumber}: ${bill.lineItems?.[0]?.description || planName}` : `Broadband Subscription: ${planName}`;

    if (gateway !== 'UPI_DIRECT') {
      return PaymentGatewayService.createPaymentOrder({
        tenantId: customer.tenantId,
        customerId: customer._id.toString(),
        gateway: gateway as any,
        amount,
        planName,
        validityDays,
        invoiceId: bill?.invoiceId,
        changePlanId: newPlan ? String(newPlan._id) : undefined,
        description,
      });
    }

    const tenant = await Tenant.findById(customer.tenantId).select('upiId displayName name').lean();
    if (!tenant?.upiId) throw new InvoiceError('UPI payment is not set up by your ISP yet.');
    // Opening the page again shows the same payment, not a new one each time
    let transaction = await PaymentTransaction.findOne({
      tenantId: customer.tenantId,
      customerId: customer._id,
      gateway: 'UPI_DIRECT',
      status: 'PENDING',
      amount,
      'metadata.invoiceId': bill?.invoiceId ?? null,
      'metadata.changePlanId': newPlan ? String(newPlan._id) : null,
      gatewayTransactionId: { $exists: false },
      createdAt: { $gte: new Date(Date.now() - 24 * 3600_000) },
    });
    if (!transaction) {
      const transactionId = `TXN-${Date.now()}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
      transaction = await PaymentTransaction.create({
        tenantId: customer.tenantId,
        customerId: customer._id,
        accountNumber: customer.accountNumber,
        customerName: customer.fullName,
        customerPhone: customer.phone,
        transactionId,
        gateway: 'UPI_DIRECT',
        amount,
        netAmount: amount,
        paymentMode: 'UPI',
        status: 'PENDING',
        description,
        metadata: { planName, validityDays, invoiceId: bill?.invoiceId, ...(newPlan ? { changePlanId: String(newPlan._id) } : {}) },
        idempotencyKey: transactionId,
      });
    }
    const upiLink = `upi://pay?${new URLSearchParams({
      pa: tenant.upiId,
      pn: tenant.displayName || tenant.name,
      am: amount.toFixed(2),
      cu: 'INR',
      tn: transaction.transactionId,
    })
      .toString()
      .replace(/\+/g, '%20')}`;
    return {
      success: true,
      gateway,
      transactionId: transaction.transactionId,
      amount,
      currency: 'INR',
      upiId: tenant.upiId,
      upiLink,
      qrCodeDataUrl: await QRCode.toDataURL(upiLink, { margin: 1, width: 240 }),
    };
  }

  static async reference(customer: any, transactionId: unknown, value: unknown) {
    const reference = String(value || '').trim();
    if (!/^[A-Za-z0-9]{8,35}$/.test(reference)) throw new InvoiceError('Enter the UPI reference (UTR) number shown in your UPI app.');
    const updated = await PaymentTransaction.findOneAndUpdate(
      { tenantId: customer.tenantId, customerId: customer._id, transactionId: String(transactionId || '').trim(), gateway: 'UPI_DIRECT', status: 'PENDING' },
      { $set: { gatewayTransactionId: reference } }
    );
    if (!updated) throw new InvoiceError('Pending UPI payment not found.', 404);
    return { success: true, message: 'Thank you. Your plan will be renewed as soon as your ISP confirms the payment.' };
  }

  private static lastCheck = new Map<string, number>();

  static async check(customer: any, transactionId: unknown) {
    const find = () => PaymentTransaction.findOne({ tenantId: customer.tenantId, customerId: customer._id, transactionId: String(transactionId || '') });
    let transaction = await find();
    if (!transaction) throw new InvoiceError('Payment not found.', 404);
    const id = transaction.transactionId;
    if (transaction.gateway === 'RAZORPAY' && ['INITIATED', 'FAILED'].includes(transaction.status) && Date.now() - (this.lastCheck.get(id) || 0) > 4000) {
      if (this.lastCheck.size > 2000) this.lastCheck.clear();
      this.lastCheck.set(id, Date.now());
      await PaymentGatewayService.refreshFromGateway(transaction, { id: String(customer._id), email: customer.email || '', role: 'customer' }).catch((error) =>
        console.warn(`[Payments] ${id}:`, error.message)
      );
      transaction = await find();
    }
    return { success: true, paid: ['SUCCESS', 'SETTLED'].includes(transaction!.status), status: transaction!.status };
  }
}
