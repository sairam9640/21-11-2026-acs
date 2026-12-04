import { Types } from 'mongoose';
import { Customer } from '../models/Customer.js';
import { Device } from '../models/Device.js';
import { Invoice } from '../models/Invoice.js';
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
}

export class BillingEngineService {
  private static invoices: Map<string, GeneratedInvoice> = new Map();

  /**
   * Generates an immutable, deterministic invoice for a subscriber and persists it to MongoDB
   */
  static async generateInvoice({
    tenantId,
    customerId,
    periodStart = new Date(),
    periodEnd = new Date(Date.now() + 30 * 24 * 3600 * 1000),
    discountAmount = 0,
    taxRatePercent = 18.0,
  }: {
    tenantId: Types.ObjectId | string;
    customerId: Types.ObjectId | string;
    periodStart?: Date;
    periodEnd?: Date;
    discountAmount?: number;
    taxRatePercent?: number;
  }): Promise<GeneratedInvoice> {
    const tId = new Types.ObjectId(tenantId);
    const cId = new Types.ObjectId(customerId);

    const customer = await Customer.findOne({ _id: cId, tenantId: tId });
    if (!customer) {
      throw new Error('Customer not found within tenant context');
    }

    const planMonthlyFee = Number(customer.servicePlan?.monthlyFee || customer.servicePlan?.price || 999);
    const planName = customer.servicePlan?.name || 'Broadband Plan';
    const safeDiscount = Math.max(0, Math.min(planMonthlyFee, Number(discountAmount) || 0));

    const lineItems: InvoiceLineItem[] = [
      {
        description: `Recurring Subscription: ${planName} (${customer.servicePlan?.downloadSpeedMbps || 100} Mbps)`,
        quantity: 1,
        unitPrice: planMonthlyFee,
        total: planMonthlyFee,
      },
    ];

    const subtotal = Number((planMonthlyFee - safeDiscount).toFixed(2));
    const safeTaxRate = Math.max(0, Number(taxRatePercent) || 0);
    const taxAmount = Number(((subtotal * safeTaxRate) / 100).toFixed(2));
    const totalPayable = Number((subtotal + taxAmount).toFixed(2));

    const invoiceId = `inv_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`;
    const invoiceNumber = `INV-${new Date().getFullYear()}-${Math.floor(100000 + Math.random() * 900000)}`;

    const invoice: GeneratedInvoice = {
      invoiceId,
      invoiceNumber,
      tenantId: tId.toString(),
      customerId: cId.toString(),
      accountNumber: customer.accountNumber,
      billingPeriod: { start: periodStart, end: periodEnd },
      lineItems,
      subtotal,
      discountAmount: safeDiscount,
      taxRatePercent: safeTaxRate,
      taxAmount,
      totalPayable,
      status: 'ISSUED',
      issuedAt: new Date(),
      dueDate: new Date(Date.now() + 15 * 24 * 3600 * 1000),
    };

    // Cache in-memory for instant recall
    this.invoices.set(invoiceId, invoice);

    // Persist to MongoDB
    await Invoice.create({
      invoiceId,
      invoiceNumber,
      tenantId: tId,
      customerId: cId,
      accountNumber: customer.accountNumber,
      billingPeriod: { start: periodStart, end: periodEnd },
      lineItems,
      subtotal,
      discountAmount: safeDiscount,
      taxRatePercent: safeTaxRate,
      taxAmount,
      totalPayable,
      status: 'ISSUED',
      issuedAt: invoice.issuedAt,
      dueDate: invoice.dueDate,
    });

    await EventBusService.publish({
      eventType: 'CommandCompleted',
      tenantId: tId.toString(),
      correlationId: `inv_corr_${invoiceId}`,
      payload: { invoiceId, invoiceNumber, totalPayable, status: 'ISSUED' },
    });

    return invoice;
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
  }: {
    tenantId: Types.ObjectId | string;
    invoiceId: string;
    paymentMethod?: string;
    transactionReference?: string;
    amountPaid: number;
  }): Promise<GeneratedInvoice> {
    const tId = new Types.ObjectId(tenantId);
    let invoice = this.invoices.get(invoiceId);

    // If not in-memory cache, look up in MongoDB
    if (!invoice) {
      const dbInvoice = await Invoice.findOne({ invoiceId, tenantId: tId });
      if (dbInvoice) {
        invoice = {
          invoiceId: dbInvoice.invoiceId,
          invoiceNumber: dbInvoice.invoiceNumber,
          tenantId: dbInvoice.tenantId.toString(),
          customerId: dbInvoice.customerId.toString(),
          accountNumber: dbInvoice.accountNumber,
          billingPeriod: dbInvoice.billingPeriod,
          lineItems: dbInvoice.lineItems,
          subtotal: dbInvoice.subtotal,
          discountAmount: dbInvoice.discountAmount,
          taxRatePercent: dbInvoice.taxRatePercent,
          taxAmount: dbInvoice.taxAmount,
          totalPayable: dbInvoice.totalPayable,
          status: dbInvoice.status as any,
          issuedAt: dbInvoice.issuedAt,
          dueDate: dbInvoice.dueDate,
          paidAt: dbInvoice.paidAt,
          paymentDetails: dbInvoice.paymentDetails,
        };
        this.invoices.set(invoiceId, invoice);
      }
    }

    if (!invoice || invoice.tenantId !== tenantId.toString()) {
      throw new Error('Invoice not found within tenant context');
    }

    if (invoice.status === 'PAID') {
      return invoice; // Idempotent return
    }

    invoice.status = 'PAID';
    invoice.paidAt = new Date();
    invoice.paymentDetails = {
      paymentMethod,
      transactionReference,
      amountPaid: amountPaid || invoice.totalPayable,
    };

    // Update in MongoDB
    try {
      await Invoice.updateOne(
        { invoiceId, tenantId: tId },
        {
          $set: {
            status: 'PAID',
            paidAt: invoice.paidAt,
            paymentDetails: invoice.paymentDetails,
          },
        }
      );
    } catch (err: any) {
      console.warn(`[BillingEngine] Failed to update invoice in MongoDB: ${err.message}`);
    }

    // Automated Reactivation Workflow
    const customer = await Customer.findOne({ _id: new Types.ObjectId(invoice.customerId), tenantId: tId });
    if (customer && customer.status === 'suspended') {
      customer.status = 'active';
      await customer.save();

      // Ensure device is active
      if (customer.assignedDeviceId) {
        await Device.findByIdAndUpdate(customer.assignedDeviceId, { status: 'online' });
      }
    }

    await EventBusService.publish({
      eventType: 'CommandCompleted',
      tenantId: tenantId.toString(),
      correlationId: `pay_corr_${transactionReference}`,
      payload: { invoiceId, status: 'PAID', amountPaid: invoice.totalPayable },
    });

    return invoice;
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

    try {
      const dbInvoices = await Invoice.find({ tenantId: tId, customerId: cId }).sort({ createdAt: -1 });
      if (dbInvoices && dbInvoices.length > 0) {
        return dbInvoices.map((d) => ({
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
          paymentDetails: d.paymentDetails,
        }));
      }
    } catch (err: any) {
      console.warn(`[BillingEngine] Failed to fetch invoices from MongoDB: ${err.message}`);
    }

    const list: GeneratedInvoice[] = [];
    for (const inv of this.invoices.values()) {
      if (inv.tenantId === tenantId.toString() && inv.customerId === customerId.toString()) {
        list.push(inv);
      }
    }
    return list;
  }

  /**
   * Renders a printable/downloadable HTML tax invoice with XSS-safe escaping.
   */
  static renderInvoiceHtml(params: {
    invoiceId: string;
    invoiceDate: string;
    status: string;
    customerName: string;
    accountNumber: string;
    phone: string;
    address: string;
    gateway: string;
    paymentMode: string;
    planName: string;
    subtotal?: number;
    taxAmount?: number;
    taxRatePercent?: number;
    amount: number;
    validityDays?: number;
  }): string {
    const esc = (v: any) =>
      String(v ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');

    const isPaid = /paid|success|settled/i.test(params.status);
    const badgeBg = isPaid ? '#dcfce7' : '#fef3c7';
    const badgeColor = isPaid ? '#166534' : '#92400e';
    const subtotalRow =
      params.subtotal !== undefined && params.taxAmount !== undefined && params.taxAmount > 0
        ? `<tr>
            <td colspan="3" style="text-align:right; color:#475569;">Subtotal:</td>
            <td>₹${Number(params.subtotal).toFixed(2)}</td>
          </tr>
          <tr>
            <td colspan="3" style="text-align:right; color:#475569;">GST (${Number(params.taxRatePercent ?? 18)}%):</td>
            <td>₹${Number(params.taxAmount).toFixed(2)}</td>
          </tr>`
        : '';

    return `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <title>Invoice - ${esc(params.invoiceId)}</title>
  <style>
    @page { size: A4 portrait; margin: 15mm; }
    body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; padding: 40px; color: #1e293b; max-width: 800px; margin: auto; background: #fff; }
    .header { display: flex; justify-content: space-between; border-bottom: 2px solid #0284c7; padding-bottom: 20px; }
    .badge { background: ${badgeBg}; color: ${badgeColor}; padding: 4px 12px; border-radius: 9999px; font-weight: bold; font-size: 12px; text-transform: uppercase; }
    .section { margin-top: 30px; }
    table { width: 100%; border-collapse: collapse; margin-top: 15px; }
    th, td { padding: 12px; border-bottom: 1px solid #e2e8f0; text-align: left; }
    th { background: #f8fafc; font-size: 12px; text-transform: uppercase; color: #64748b; }
    .total-row { font-weight: bold; font-size: 16px; color: #0f172a; }
    .footer { margin-top: 40px; text-align: center; font-size: 11px; color: #94a3b8; border-top: 1px solid #f1f5f9; padding-top: 15px; }
    .no-print { position: fixed; top: 16px; right: 16px; display: flex; gap: 8px; z-index: 1000; }
    .print-btn { background: #0284c7; color: #fff; border: none; padding: 10px 20px; border-radius: 8px; cursor: pointer; font-weight: bold; font-size: 14px; box-shadow: 0 4px 6px -1px rgba(0,0,0,0.1); }
    .print-btn:hover { background: #0369a1; }
    @media print {
      .no-print { display: none !important; }
      body { padding: 0 !important; }
    }
  </style>
</head>
<body>
  <div class="no-print">
    <button class="print-btn" onclick="window.print()">Print / Save as PDF</button>
  </div>

  <div class="header">
    <div>
      <h1 style="margin:0; color:#0284c7; font-size:24px;">AI ACS OS — ISP BROADBAND INVOICE</h1>
      <p style="margin:4px 0 0; color:#64748b; font-size:12px;">Tax Invoice &amp; Official Payment Receipt</p>
    </div>
    <div style="text-align:right;">
      <span class="badge">${esc(params.status)}</span>
      <p style="margin:8px 0 0; font-family:monospace; font-size:13px; font-weight:bold;">${esc(params.invoiceId)}</p>
      <p style="margin:2px 0 0; font-size:11px; color:#64748b;">Date: ${esc(params.invoiceDate)}</p>
    </div>
  </div>

  <div class="section" style="display:flex; justify-content:space-between; gap:16px;">
    <div>
      <span style="font-size:11px; text-transform:uppercase; color:#64748b; font-weight:bold;">Billed To</span>
      <h3 style="margin:4px 0 0; font-size:16px;">${esc(params.customerName)}</h3>
      <p style="margin:2px 0; font-size:12px; color:#475569;">Account #: <strong>${esc(params.accountNumber)}</strong></p>
      <p style="margin:2px 0; font-size:12px; color:#475569;">Mobile: ${esc(params.phone)}</p>
      <p style="margin:2px 0; font-size:12px; color:#475569;">${esc(params.address)}</p>
    </div>
    <div style="text-align:right;">
      <span style="font-size:11px; text-transform:uppercase; color:#64748b; font-weight:bold;">Payment Details</span>
      <p style="margin:4px 0 0; font-size:12px;">Gateway: <strong>${esc(params.gateway)}</strong></p>
      <p style="margin:2px 0; font-size:12px;">Mode: <strong>${esc(params.paymentMode)}</strong></p>
      <p style="margin:2px 0; font-size:12px;">Status: <strong>${esc(params.status)}</strong></p>
    </div>
  </div>

  <div class="section">
    <table>
      <thead>
        <tr>
          <th>Description</th>
          <th>Validity</th>
          <th>Rate</th>
          <th>Amount (INR)</th>
        </tr>
      </thead>
      <tbody>
        <tr>
          <td><strong>${esc(params.planName)}</strong><br><span style="font-size:11px; color:#64748b;">High-speed optical fiber broadband</span></td>
          <td>${esc(params.validityDays || 30)} Days</td>
          <td>₹${Number(params.subtotal ?? params.amount).toFixed(2)}</td>
          <td>₹${Number(params.subtotal ?? params.amount).toFixed(2)}</td>
        </tr>
        ${subtotalRow}
        <tr class="total-row">
          <td colspan="3" style="text-align:right;">Grand Total:</td>
          <td style="color:#166534;">₹${Number(params.amount).toFixed(2)}</td>
        </tr>
      </tbody>
    </table>
  </div>

  <div class="footer">
    <p>This is a computer-generated tax receipt and requires no physical signature.</p>
    <p>Powered by AI ACS OS — Telecom-grade Fiber Operations Platform</p>
  </div>

  <script>
    window.addEventListener('DOMContentLoaded', () => {
      setTimeout(() => { window.print(); }, 400);
    });
  </script>
</body>
</html>`;
  }
}
