import { Brand } from './brand.js';
import { Types } from 'mongoose';
import type { Response } from 'express';
import QRCode from 'qrcode';
import { Customer } from '../models/Customer.js';
import { IInvoice, IInvoiceParty, Invoice } from '../models/Invoice.js';
import { PaymentLink } from '../models/PaymentLink.js';
import { PaymentTransaction } from '../models/PaymentTransaction.js';
import { CustomerPlan } from '../models/CustomerPlan.js';
import { Tenant } from '../models/Tenant.js';
import { PaymentGatewayConfig } from '../models/PaymentGatewayConfig.js';
import { NotificationLog } from '../models/NotificationLog.js';
import { nextNumber } from '../utils/sequence.js';
import { pictureWords } from '../utils/indianText.js';
import { SimplePdf } from '../utils/simplePdf.js';
import { WhatsAppService } from './whatsAppService.js';

const DAY = 24 * 3600_000;
/** Internet telecommunication services */
const SAC = '998422';
const money = (n: number) => Number(n || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const cents = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;
const day = (d?: Date | string | null) =>
  d ? new Date(d).toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata', day: '2-digit', month: 'short', year: 'numeric' }) : '';

/** Written by the database when a new ISP is made; they belong to nobody and must not be printed on a bill */
const PLACEHOLDERS = ['+91 1800 123 4567', 'support@example.com', 'AI ISP Operator'];
export const real = (value?: string) => (value && !PLACEHOLDERS.includes(value.trim()) ? value.trim() : '');

const STATE_OF_GSTIN: Record<string, string> = {
  '01': 'Jammu and Kashmir', '02': 'Himachal Pradesh', '03': 'Punjab', '04': 'Chandigarh', '05': 'Uttarakhand', '06': 'Haryana', '07': 'Delhi', '08': 'Rajasthan',
  '09': 'Uttar Pradesh', '10': 'Bihar', '11': 'Sikkim', '12': 'Arunachal Pradesh', '13': 'Nagaland', '14': 'Manipur', '15': 'Mizoram', '16': 'Tripura', '17': 'Meghalaya',
  '18': 'Assam', '19': 'West Bengal', '20': 'Jharkhand', '21': 'Odisha', '22': 'Chhattisgarh', '23': 'Madhya Pradesh', '24': 'Gujarat', '26': 'Dadra and Nagar Haveli and Daman and Diu',
  '27': 'Maharashtra', '29': 'Karnataka', '30': 'Goa', '31': 'Lakshadweep', '32': 'Kerala', '33': 'Tamil Nadu', '34': 'Puducherry', '35': 'Andaman and Nicobar Islands',
  '36': 'Telangana', '37': 'Andhra Pradesh', '38': 'Ladakh',
};

export const amountInWords = (amount: number): string => {
  const ones = ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen'];
  const tens = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];
  const below = (n: number): string =>
    n < 20 ? ones[n] : n < 100 ? `${tens[Math.floor(n / 10)]} ${ones[n % 10]}`.trim() : `${ones[Math.floor(n / 100)]} Hundred ${below(n % 100)}`.trim();
  const whole = (n: number): string => {
    const parts: string[] = [];
    if (n >= 1e7) { parts.push(`${whole(Math.floor(n / 1e7))} Crore`); n %= 1e7; }
    if (n >= 1e5) { parts.push(`${below(Math.floor(n / 1e5))} Lakh`); n %= 1e5; }
    if (n >= 1e3) { parts.push(`${below(Math.floor(n / 1e3))} Thousand`); n %= 1e3; }
    if (n) parts.push(below(n));
    return parts.join(' ');
  };
  const total = Math.round(amount * 100);
  const rupees = Math.floor(total / 100);
  const paise = total % 100;
  return `Rupees ${whole(rupees) || 'Zero'}${paise ? ` and ${below(paise)} Paise` : ''} Only`;
};

/** Bill numbers start again every April: 2627 is April 2026 to March 2027 */
const financialYear = (date: Date): string => {
  const india = new Date(date.getTime() + 5.5 * 3600_000);
  const start = india.getUTCFullYear() - (india.getUTCMonth() < 3 ? 1 : 0);
  return `${String(start % 100).padStart(2, '0')}${String((start + 1) % 100).padStart(2, '0')}`;
};

export interface BillingSettings {
  gstMode: 'none' | 'included' | 'extra';
  gstRate: number;
  sendInvoices: boolean;
  autoBill: boolean;
  billDaysBefore: number;
  remindUnpaid: boolean;
  payLinks: boolean;
  note: string;
}

export const billingSettings = (tenant: any): BillingSettings => {
  const b = tenant?.billing || {};
  // Without a GST number nobody may collect GST
  const gstMode = !tenant?.gstin ? 'none' : b.gstMode || 'included';
  return {
    gstMode,
    gstRate: b.gstRate ?? 18,
    sendInvoices: b.sendInvoices !== false,
    autoBill: Boolean(b.autoBill),
    billDaysBefore: b.billDaysBefore ?? 4,
    remindUnpaid: b.remindUnpaid !== false,
    payLinks: b.payLinks !== false,
    note: b.note || '',
  };
};

/** Splits what the customer pays into price and GST. */
export const billAmounts = (price: number, settings: Pick<BillingSettings, 'gstMode' | 'gstRate'>, discount = 0) => {
  const net = cents(Math.max(0, price - Math.max(0, discount)));
  const rate = settings.gstMode === 'none' ? 0 : settings.gstRate;
  if (settings.gstMode === 'included') {
    const subtotal = cents(net / (1 + rate / 100));
    return { subtotal, taxRatePercent: rate, taxAmount: cents(net - subtotal), totalPayable: net };
  }
  const taxAmount = cents((net * rate) / 100);
  return { subtotal: net, taxRatePercent: rate, taxAmount, totalPayable: cents(net + taxAmount) };
};

const planPrice = (customer: any) => Number(customer?.servicePlan?.monthlyFee || customer?.servicePlan?.price || 0);

export const validityOf = async (customer: any): Promise<number> => {
  const plan = await CustomerPlan.findOne({ tenantId: customer.tenantId, name: customer.servicePlan?.name }).select('billingCycleDays').lean();
  return plan?.billingCycleDays || 30;
};

export const openBill = (tenantId: any, customerId: any) =>
  Invoice.findOne({ tenantId, customerId, status: { $in: ['ISSUED', 'PENDING'] }, renewsPlan: true }).sort({ issuedAt: 1 });

/** What a customer has to pay now: the open bill, or else the price of the next period. */
export const amountDue = async (customer: any): Promise<{ amount: number; invoice: IInvoice | null }> => {
  const invoice = await openBill(customer.tenantId, customer._id);
  if (invoice) return { amount: invoice.totalPayable, invoice };
  const tenant = await Tenant.findById(customer.tenantId).select('gstin billing').lean();
  return { amount: billAmounts(planPrice(customer), billingSettings(tenant)).totalPayable, invoice: null };
};

/** Answers a download request: a page to read, or the PDF with ?format=pdf */
export const sendInvoiceFile = async (res: Response, invoice: any, format: unknown): Promise<unknown> => {
  if (format !== 'pdf') return res.type('html').send(await InvoiceService.render(invoice, 'html'));
  res.setHeader('Content-Disposition', `inline; filename="${String(invoice.invoiceNumber).replace(/[^\w-]/g, '_')}.pdf"`);
  return res.type('application/pdf').send(await InvoiceService.render(invoice, 'pdf'));
};

interface View {
  title: string;
  number: string;
  date: string;
  due: string;
  status: 'PAID' | 'DUE' | 'OVERDUE' | 'CANCELLED';
  seller: IInvoiceParty;
  buyer: IInvoiceParty;
  account: string;
  period: string;
  rows: Array<{ description: string; sac: string; quantity: number; rate: number; amount: number }>;
  sums: Array<[string, number]>;
  total: number;
  payment: Array<[string, string]>;
  scan?: { data: string; label: string };
  payUrl?: string;
  note: string;
  color: string;
  supply: string;
}

const addressText = (a: any) => [a?.door, a?.building, a?.street, a?.area, a?.city, a?.state, a?.pincode].map((x) => String(x || '').trim()).filter(Boolean).join(', ');

export class InvoiceError extends Error {
  constructor(message: string, readonly statusCode = 400) {
    super(message);
  }
}

export class InvoiceService {
  static parties(tenant: any, customer: any): { seller: IInvoiceParty; buyer: IInvoiceParty } {
    return {
      seller: {
        name: tenant?.displayName || tenant?.name || real(tenant?.branding?.companyName) || 'Internet provider',
        address: addressText({ ...tenant?.address }),
        phone: real(tenant?.branding?.supportPhone) || tenant?.owner?.phone || '',
        email: real(tenant?.branding?.supportEmail) || tenant?.owner?.email || '',
        gstin: tenant?.gstin || '',
        state: tenant?.gstin ? STATE_OF_GSTIN[tenant.gstin.slice(0, 2)] : tenant?.address?.state || '',
      },
      buyer: {
        name: customer?.fullName || '',
        address: addressText(customer?.address),
        phone: customer?.phone || '',
        email: customer?.email || '',
        gstin: customer?.gstin || '',
        state: customer?.gstin ? STATE_OF_GSTIN[customer.gstin.slice(0, 2)] : customer?.address?.state || '',
      },
    };
  }

  /** The one place where a bill is written. */
  static async create(input: {
    tenantId: Types.ObjectId | string;
    customerId: Types.ObjectId | string;
    price?: number;
    /** The amount that was really received; the GST in it is worked out backwards */
    received?: number;
    discountAmount?: number;
    taxRatePercent?: number;
    description?: string;
    periodStart?: Date;
    periodEnd?: Date;
    dueDate?: Date;
    validityDays?: number;
    renewsPlan?: boolean;
    invoiceId?: string;
    payment?: { paymentMethod: string; transactionReference: string };
  }): Promise<IInvoice> {
    const tenantId = new Types.ObjectId(String(input.tenantId));
    const [customer, tenant] = await Promise.all([Customer.findOne({ _id: input.customerId, tenantId }), Tenant.findById(tenantId).lean()]);
    if (!customer) throw new InvoiceError('Customer not found', 404);
    const settings = billingSettings(tenant);
    if (input.taxRatePercent !== undefined) Object.assign(settings, Number(input.taxRatePercent) > 0 ? { gstMode: 'extra', gstRate: Number(input.taxRatePercent) } : { gstMode: 'none' });
    if (input.received !== undefined && settings.gstMode === 'extra') settings.gstMode = 'included';

    const price = input.received ?? input.price ?? planPrice(customer);
    if (!(price > 0)) throw new InvoiceError('Set a plan price for this customer before creating an invoice');
    const discountAmount = Math.max(0, Math.min(price, Number(input.discountAmount) || 0));
    const amounts = billAmounts(price, settings, discountAmount);
    const validityDays = input.validityDays || (await validityOf(customer));
    // The next bill starts where the present plan ends
    const end = customer.servicePlan?.endDate ? new Date(customer.servicePlan.endDate) : null;
    const start = input.periodStart || (end && end > new Date() ? end : new Date());
    const speed = customer.servicePlan?.downloadSpeedMbps;
    const unit = cents(settings.gstMode === 'included' ? price / (1 + settings.gstRate / 100) : price);
    const now = new Date();
    const invoice = await Invoice.create({
      invoiceId: input.invoiceId || `inv_${new Types.ObjectId()}`,
      invoiceNumber: await nextNumber(tenantId, `INV-${financialYear(now)}`, (value) => Invoice.exists({ tenantId, invoiceNumber: value })),
      tenantId,
      customerId: customer._id,
      accountNumber: customer.accountNumber,
      billingPeriod: { start, end: input.periodEnd || new Date(start.getTime() + validityDays * DAY) },
      lineItems: [{ description: input.description || `Internet plan: ${customer.servicePlan?.name || 'Broadband'}${speed ? ` (${speed} Mbps)` : ''}`, quantity: 1, unitPrice: unit, total: unit }],
      ...amounts,
      discountAmount: cents(settings.gstMode === 'included' ? discountAmount / (1 + settings.gstRate / 100) : discountAmount),
      status: input.payment ? 'PAID' : 'ISSUED',
      issuedAt: now,
      dueDate: input.payment ? now : input.dueDate || (end && end.getTime() > now.getTime() + DAY ? end : new Date(now.getTime() + 7 * DAY)),
      ...(input.payment ? { paidAt: now, paymentDetails: { ...input.payment, amountPaid: amounts.totalPayable } } : {}),
      renewsPlan: input.renewsPlan ?? true,
      validityDays,
      ...this.parties(tenant, customer),
    });
    return invoice;
  }

  /** Only one caller can turn an open bill into a paid one. */
  static markPaid(invoice: IInvoice, payment: { paymentMethod: string; transactionReference: string; amountPaid: number }): Promise<IInvoice | null> {
    return Invoice.findOneAndUpdate(
      { _id: invoice._id, status: { $in: ['ISSUED', 'PENDING'] } },
      { $set: { status: 'PAID', paidAt: new Date(), paymentDetails: payment, sendTries: 0 } },
      { new: true }
    );
  }

  static async cancel(tenantId: any, invoiceId: string, reason: string): Promise<IInvoice> {
    const invoice = await Invoice.findOneAndUpdate(
      { tenantId, invoiceId, status: { $in: ['ISSUED', 'PENDING'] } },
      { $set: { status: 'CANCELLED', cancelledAt: new Date(), cancelReason: reason.slice(0, 200) } },
      { new: true }
    );
    if (!invoice) throw new InvoiceError('Only an unpaid invoice can be cancelled.', 409);
    return invoice;
  }

  static async canPayOnline(tenant: any): Promise<boolean> {
    return Boolean(tenant.upiId || (await PaymentGatewayConfig.exists({ tenantId: tenant._id, isEnabled: true, gateway: 'RAZORPAY' })));
  }

  static async payUrl(tenant: any, customerId: any): Promise<string | undefined> {
    const base = await Brand.linkBase(tenant);
    if (!/^https?:\/\//.test(base) || !billingSettings(tenant).payLinks) return undefined;
    if (!(await this.canPayOnline(tenant))) return undefined;
    let link = await PaymentLink.findOne({ tenantId: tenant._id, customerId, expiresAt: { $gt: new Date(Date.now() + 10 * DAY) } }).sort({ createdAt: -1 });
    link ||= await PaymentLink.create({ tenantId: tenant._id, customerId, expiresAt: new Date(Date.now() + 45 * DAY) });
    return `${base}/pay/${link.token}`;
  }

  private static async view(invoice: any, tenant: any, customer: any): Promise<View> {
    const { seller, buyer } = invoice.seller?.name ? { seller: invoice.seller, buyer: invoice.buyer } : this.parties(tenant, customer);
    const open = ['ISSUED', 'PENDING'].includes(invoice.status);
    const status = invoice.status === 'PAID' ? 'PAID' : !open ? 'CANCELLED' : new Date(invoice.dueDate).getTime() < Date.now() ? 'OVERDUE' : 'DUE';
    const tax = Number(invoice.taxAmount) || 0;
    const rate = Number(invoice.taxRatePercent) || 0;
    const sameState = !seller.state || !buyer.state || seller.state.trim().toLowerCase() === buyer.state.trim().toLowerCase();
    const half = cents(tax / 2);
    const sums: Array<[string, number]> = [];
    if (invoice.discountAmount > 0) sums.push(['Discount', -invoice.discountAmount]);
    if (tax > 0) {
      sums.push(['Taxable value', invoice.subtotal]);
      if (sameState) sums.push([`CGST ${rate / 2}%`, half], [`SGST ${rate / 2}%`, cents(tax - half)]);
      else sums.push([`IGST ${rate}%`, tax]);
    }
    const payUrl = open && tenant && customer ? await this.payUrl(tenant, customer._id) : undefined;
    const upi = open && tenant?.upiId
      ? `upi://pay?pa=${encodeURIComponent(tenant.upiId)}&pn=${encodeURIComponent(seller.name)}&am=${invoice.totalPayable.toFixed(2)}&cu=INR&tn=${encodeURIComponent(invoice.invoiceNumber)}`
      : undefined;
    return {
      title: seller.gstin && tax > 0 ? 'TAX INVOICE' : 'INVOICE',
      number: invoice.invoiceNumber,
      date: day(invoice.issuedAt),
      due: open ? day(invoice.dueDate) : '',
      status,
      seller,
      buyer,
      account: invoice.accountNumber,
      period: invoice.billingPeriod?.start ? `${day(invoice.billingPeriod.start)} - ${day(invoice.billingPeriod.end)}` : '',
      rows: (invoice.lineItems || []).map((r: any) => ({ description: r.description, sac: tax > 0 ? SAC : '', quantity: r.quantity, rate: r.unitPrice, amount: r.total })),
      sums,
      total: invoice.totalPayable,
      payment: invoice.status === 'PAID'
        ? ([['Paid on', day(invoice.paidAt)], ['Paid by', String(invoice.paymentDetails?.paymentMethod || '').replace(/_/g, ' ')], ['Reference', invoice.paymentDetails?.transactionReference || '']] as Array<[string, string]>).filter(([, v]) => v)
        : [],
      scan: payUrl ? { data: payUrl, label: 'Scan to pay online' } : upi ? { data: upi, label: 'Scan with any UPI app' } : undefined,
      payUrl,
      note: tenant?.billing?.note || '',
      color: /^#[0-9a-f]{6}$/i.test(tenant?.branding?.primaryColor || '') ? tenant.branding.primaryColor : '#1a52d6',
      supply: tax > 0 ? buyer.state || seller.state || '' : '',
    };
  }

  private static async pdf(v: View): Promise<Buffer> {
    const pdf = new SimplePdf(await pictureWords([v.seller.name, v.seller.address, v.buyer.name, v.buyer.address, v.note, v.supply, ...v.rows.map((r) => r.description), ...v.payment.map(([, value]) => value)]));
    const [L, R] = [42, SimplePdf.WIDTH - 42];
    const grey = '#475569';
    const tone = { PAID: '#15803d', DUE: '#b45309', OVERDUE: '#b91c1c', CANCELLED: '#64748b' }[v.status];
    pdf.rect(0, 0, SimplePdf.WIDTH, 8, v.color);

    // The seller on the left, the bill on the right
    let y = pdf.paragraph(pdf.readable(v.seller.name) || 'Internet provider', L, 50, 290, { size: 18, bold: true, color: v.color });
    y = pdf.paragraph(v.seller.address, L, y, 280, { size: 9, color: grey });
    if (v.seller.phone || v.seller.email) y = pdf.paragraph([v.seller.phone, v.seller.email].filter(Boolean).join('   '), L, y, 280, { size: 9, color: grey });
    if (v.seller.gstin) { pdf.text(`GSTIN: ${v.seller.gstin}`, L, y, { size: 9, bold: true }); y += 13; }
    pdf.text(v.title, R, 50, { size: 16, bold: true, align: 'right' });
    let ry = 70;
    for (const [label, value] of [['Number', v.number], ['Date', v.date], ['Due date', v.due]]) {
      if (!value) continue;
      pdf.text(label, R - 130, ry, { size: 9, color: grey, align: 'right' });
      pdf.text(value, R, ry, { size: 10, bold: true, align: 'right' });
      ry += 15;
    }
    const badge = SimplePdf.width(v.status, 10, true) + 20;
    pdf.rect(R - badge, ry, badge, 19, tone);
    pdf.text(v.status, R - badge / 2, ry + 13, { size: 10, bold: true, color: '#ffffff', align: 'center' });
    y = Math.max(y, ry + 32) + 6;
    pdf.line(L, y, R, y);

    y += 20;
    const top = y;
    pdf.text('BILL TO', L, y, { size: 8, bold: true, color: grey });
    y = pdf.paragraph(pdf.readable(v.buyer.name) || `Customer ${v.account}`, L, y + 16, 270, { size: 12, bold: true });
    y = pdf.paragraph(v.buyer.address, L, y, 270, { size: 9, color: grey });
    if (v.buyer.phone) y = pdf.paragraph(`Phone: ${v.buyer.phone}`, L, y, 270, { size: 9, color: grey });
    if (v.buyer.gstin) y = pdf.paragraph(`GSTIN: ${v.buyer.gstin}`, L, y, 270, { size: 9, bold: true });
    ry = top;
    for (const [label, value] of [['CUSTOMER NUMBER', v.account], ['PERIOD', v.period], ['PLACE OF SUPPLY', v.supply]]) {
      if (!value) continue;
      pdf.text(label, R, ry, { size: 8, bold: true, color: grey, align: 'right' });
      pdf.text(value, R, ry + 14, { size: 10, align: 'right' });
      ry += 34;
    }
    y = Math.max(y, ry) + 10;

    pdf.rect(L, y, R - L, 24, v.color);
    const head = { size: 9, bold: true, color: '#ffffff' };
    pdf.text('Description', L + 10, y + 16, head);
    if (v.rows.some((r) => r.sac)) pdf.text('SAC', 335, y + 16, head);
    pdf.text('Qty', 400, y + 16, { ...head, align: 'right' });
    pdf.text('Rate (Rs.)', 475, y + 16, { ...head, align: 'right' });
    pdf.text('Amount (Rs.)', R - 10, y + 16, { ...head, align: 'right' });
    y += 24;
    for (const row of v.rows) {
      const base = y + 18;
      const after = pdf.paragraph(row.description, L + 10, base, 270, { size: 10 });
      pdf.text(row.sac, 335, base, { size: 10, color: grey });
      pdf.text(row.quantity, 400, base, { size: 10, align: 'right' });
      pdf.text(money(row.rate), 475, base, { size: 10, align: 'right' });
      pdf.text(money(row.amount), R - 10, base, { size: 10, align: 'right' });
      y = after + 2;
      pdf.line(L, y, R, y);
    }
    y += 6;
    const sumsTop = y;
    for (const [label, value] of v.sums) {
      y += 17;
      pdf.text(label, 475, y, { size: 10, color: grey, align: 'right' });
      pdf.text(money(value), R - 10, y, { size: 10, align: 'right' });
    }
    y += 12;
    pdf.rect(330, y, R - 330, 32, '#f1f5f9');
    pdf.text(v.status === 'PAID' ? 'Total paid' : 'Total to pay', 342, y + 21, { size: 11, bold: true });
    pdf.text(`Rs. ${money(v.total)}`, R - 10, y + 21, { size: 14, bold: true, color: v.color, align: 'right' });
    y += 50;

    let ly = pdf.paragraph(amountInWords(v.total), L, sumsTop + 17, 260, { size: 9, bold: true }) + 8;
    for (const [label, value] of v.payment) {
      pdf.text(label, L, ly, { size: 9, color: grey });
      ly = pdf.paragraph(value, L + 62, ly, 200, { size: 9 });
    }
    y = Math.max(y, ly + 10);
    if (v.scan) {
      const { modules } = QRCode.create(v.scan.data, { errorCorrectionLevel: 'M' });
      pdf.squares(modules as any, L, y, 104);
      pdf.text(v.scan.label, L + 122, y + 22, { size: 12, bold: true });
      const line = pdf.paragraph(v.payUrl || `Pay before ${v.due}. Write ${v.number} in the payment note.`, L + 122, y + 42, R - L - 122, { size: 9, color: v.payUrl ? v.color : grey });
      if (v.payUrl) pdf.text(`Pay before ${v.due}.`, L + 122, line + 4, { size: 9, color: grey });
      y += 122;
    }
    if (v.note) pdf.paragraph(v.note, L, y + 8, R - L, { size: 9, color: grey });
    pdf.line(L, 790, R, 790);
    pdf.text('This invoice was made by computer and needs no signature.', SimplePdf.WIDTH / 2, 806, { size: 8, color: '#64748b', align: 'center' });
    return pdf.build(`${v.title} ${v.number}`);
  }

  private static async html(v: View): Promise<string> {
    const e = (x: unknown) => String(x ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
    const qr = v.scan ? await QRCode.toDataURL(v.scan.data, { margin: 0, width: 130 }) : '';
    const tone = { PAID: '#15803d', DUE: '#b45309', OVERDUE: '#b91c1c', CANCELLED: '#64748b' }[v.status];
    const sac = v.rows.some((r) => r.sac);
    return `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${e(v.title)} ${e(v.number)}</title><style>
@page{size:A4;margin:14mm}*{box-sizing:border-box}body{font:14px/1.45 system-ui,"Segoe UI","Noto Sans Telugu",Arial,sans-serif;color:#0f172a;max-width:820px;margin:0 auto;padding:32px;border-top:8px solid ${v.color}}
h1{font-size:24px;margin:0;color:${v.color}}h2{font-size:18px;margin:0 0 8px}.row{display:flex;justify-content:space-between;gap:24px;flex-wrap:wrap}.right{text-align:right}.muted{color:#475569;font-size:13px}.cap{font-size:11px;font-weight:700;color:#475569;letter-spacing:.04em}
.badge{display:inline-block;background:${tone};color:#fff;font-weight:700;font-size:12px;padding:3px 12px;border-radius:4px;margin-top:6px}hr{border:0;border-top:1px solid #e2e8f0;margin:20px 0}table{width:100%;border-collapse:collapse;margin-top:20px}th{background:${v.color};color:#fff;font-size:12px;text-align:left;padding:9px}td{padding:10px 9px;border-bottom:1px solid #e2e8f0}.n{text-align:right;white-space:nowrap}
.sums{margin-left:auto;width:320px;max-width:100%}.sums td{border:0;padding:4px 9px}.total td{background:#f1f5f9;font-size:17px;font-weight:700;padding:10px 9px}.pay{display:flex;gap:18px;align-items:center;margin-top:22px}button{position:fixed;top:16px;right:16px;background:${v.color};color:#fff;border:0;border-radius:8px;padding:10px 18px;font-weight:600;cursor:pointer}@media print{button{display:none}body{padding:0}}
</style></head><body><button onclick="window.print()">Print / Save as PDF</button>
<div class="row"><div style="max-width:420px"><h1>${e(v.seller.name)}</h1><div class="muted">${e(v.seller.address)}<br>${e([v.seller.phone, v.seller.email].filter(Boolean).join(' · '))}</div>${v.seller.gstin ? `<strong>GSTIN: ${e(v.seller.gstin)}</strong>` : ''}</div>
<div class="right"><h2>${e(v.title)}</h2><div>Number <strong>${e(v.number)}</strong></div><div>Date <strong>${e(v.date)}</strong></div>${v.due ? `<div>Due date <strong>${e(v.due)}</strong></div>` : ''}<span class="badge">${v.status}</span></div></div><hr>
<div class="row"><div><div class="cap">BILL TO</div><strong style="font-size:16px">${e(v.buyer.name || `Customer ${v.account}`)}</strong><div class="muted">${e(v.buyer.address)}${v.buyer.phone ? `<br>Phone: ${e(v.buyer.phone)}` : ''}${v.buyer.gstin ? `<br>GSTIN: ${e(v.buyer.gstin)}` : ''}</div></div>
<div class="right"><div class="cap">CUSTOMER NUMBER</div>${e(v.account)}${v.period ? `<div class="cap" style="margin-top:8px">PERIOD</div>${e(v.period)}` : ''}${v.supply ? `<div class="cap" style="margin-top:8px">PLACE OF SUPPLY</div>${e(v.supply)}` : ''}</div></div>
<table><tr><th>Description</th>${sac ? '<th>SAC</th>' : ''}<th class="n">Qty</th><th class="n">Rate</th><th class="n">Amount</th></tr>${v.rows.map((r) => `<tr><td>${e(r.description)}</td>${sac ? `<td>${e(r.sac)}</td>` : ''}<td class="n">${e(r.quantity)}</td><td class="n">₹${money(r.rate)}</td><td class="n">₹${money(r.amount)}</td></tr>`).join('')}</table>
<table class="sums" style="margin-top:8px">${v.sums.map(([l, n]) => `<tr><td>${e(l)}</td><td class="n">₹${money(n)}</td></tr>`).join('')}<tr class="total"><td>${v.status === 'PAID' ? 'Total paid' : 'Total to pay'}</td><td class="n">₹${money(v.total)}</td></tr></table>
<p><strong>${e(amountInWords(v.total))}</strong></p>${v.payment.map(([l, x]) => `<div><span class="muted">${e(l)}:</span> ${e(x)}</div>`).join('')}
${v.scan ? `<div class="pay"><img src="${qr}" width="130" height="130" alt="QR code"><div><strong>${e(v.scan.label)}</strong>${v.payUrl ? `<br><a href="${e(v.payUrl)}">${e(v.payUrl)}</a>` : ''}<br><span class="muted">Pay before ${e(v.due)}.</span></div></div>` : ''}
${v.note ? `<p class="muted">${e(v.note)}</p>` : ''}<hr><p class="muted" style="text-align:center">This invoice was made by computer and needs no signature.</p></body></html>`;
  }

  /** Finds a bill by its number, its id or the reference of its payment. */
  static async find(tenantId: any, id: string, ownerId?: any): Promise<any> {
    const byId = Types.ObjectId.isValid(id) && id.length === 24 ? [{ _id: new Types.ObjectId(id) }] : [];
    const tId = new Types.ObjectId(String(tenantId));
    const invoice = await Invoice.findOne({ tenantId: tId, $or: [{ invoiceId: id }, { invoiceNumber: id }, { 'paymentDetails.transactionReference': id }, ...byId] });
    const owned = (customerId: any) => {
      if (ownerId && String(customerId) !== String(ownerId)) throw new InvoiceError('This invoice belongs to another customer.', 403);
    };
    if (invoice) {
      owned(invoice.customerId);
      return invoice;
    }
    // Payments from before bills were kept
    const txn: any = await PaymentTransaction.findOne({ tenantId: tId, $or: [{ transactionId: id }, ...byId] }).lean();
    if (txn) {
      owned(txn.customerId);
      if (!['SUCCESS', 'SETTLED'].includes(txn.status)) throw new InvoiceError('This payment is not completed, so there is no receipt.', 409);
      return this.old(txn.customerId, id, txn.amount, txn.createdAt, txn.metadata?.planName, txn.paymentMode || txn.gateway, txn.transactionId, tId);
    }
    const account = id.match(/^(?:REC|ACT)-(.+?)(?:-01)?$/)?.[1];
    const customer: any = await Customer.findOne({ tenantId: tId, $or: [{ 'servicePlan.paymentReference': id }, ...(account ? [{ accountNumber: account }] : [])] }).lean();
    if (!customer || !(customer.servicePlan?.lastPaymentAmount > 0)) throw new InvoiceError('Invoice not found', 404);
    owned(customer._id);
    return this.old(customer._id, id, customer.servicePlan.lastPaymentAmount, customer.servicePlan.lastPaymentDate || customer.createdAt, customer.servicePlan.name, '', customer.servicePlan.paymentReference || '', tId);
  }

  private static async old(customerId: any, number: string, amount: number, date: Date, plan: string | undefined, method: string, reference: string, tenantId: any) {
    const customer = await Customer.findById(customerId).select('accountNumber').lean();
    return {
      tenantId, customerId, invoiceNumber: number, accountNumber: customer?.accountNumber || '', issuedAt: date, status: 'PAID', paidAt: date,
      lineItems: [{ description: `Internet plan: ${plan || 'Broadband'}`, quantity: 1, unitPrice: amount, total: amount }],
      subtotal: amount, taxAmount: 0, taxRatePercent: 0, discountAmount: 0, totalPayable: amount,
      paymentDetails: { paymentMethod: method, transactionReference: reference, amountPaid: amount },
    };
  }

  static async render(invoice: any, format: 'pdf' | 'html'): Promise<Buffer | string> {
    const [tenant, customer] = await Promise.all([Tenant.findById(invoice.tenantId).lean(), Customer.findById(invoice.customerId).lean()]);
    const view = await this.view(invoice, tenant, customer);
    return format === 'pdf' ? this.pdf(view) : this.html(view);
  }

  /** Sends the PDF to the customer on the ISP's own WhatsApp. */
  static async send(invoice: IInvoice, reminder = false): Promise<{ success: boolean; error?: string }> {
    const [tenant, customer] = await Promise.all([Tenant.findById(invoice.tenantId).lean(), Customer.findOne({ _id: invoice.customerId, tenantId: invoice.tenantId }).lean()]);
    if (!tenant || !customer) return { success: false, error: 'Customer not found' };
    const view = await this.view(invoice, tenant, customer);
    const paid = view.status === 'PAID';
    if (view.status === 'CANCELLED') return { success: false, error: 'A cancelled invoice is not sent.' };
    const text = paid
      ? `${customer.fullName} గారు, మీ ₹${money(view.total)} పేమెంట్ అందింది. ధన్యవాదాలు. రసీదు జత చేశాం.\nPayment of ₹${money(view.total)} received. Thank you.\n- ${view.seller.name}`
      : `${reminder ? '⏰ గుర్తు చేస్తున్నాం / Reminder\n' : ''}${customer.fullName} గారు, మీ ఇంటర్నెట్ బిల్ ₹${money(view.total)}. గడువు: ${view.due}.\nYour internet bill is ₹${money(view.total)}, due on ${view.due}.${view.payUrl ? `\n\nఇక్కడ కట్టండి / Pay here:\n${view.payUrl}` : ''}\n- ${view.seller.name}`;
    const digits = String(customer.phone || '').replace(/\D/g, '');
    const sent = digits.length < 10
      ? { success: false, error: 'The customer has no valid mobile number.', messageId: '' }
      : await WhatsAppService.sendFromOperator(String(tenant._id), customer.phone, text, { data: await this.pdf(view), fileName: `${view.number}.pdf`, mimetype: 'application/pdf' });
    await Invoice.updateOne(
      { _id: invoice._id },
      sent.success
        ? { $set: { [paid ? 'receiptSentAt' : 'sentAt']: new Date(), sendTries: 0 }, $unset: { sendProblem: 1 } }
        : { $set: { sendProblem: sent.error }, $inc: { sendTries: 1 } }
    );
    await NotificationLog.create({
      tenantId: tenant._id, channel: 'WHATSAPP', recipient: { identifier: customer.phone, name: customer.fullName, type: 'CUSTOMER' }, templateCode: paid ? 'PAYMENT_RECEIPT' : reminder ? 'INVOICE_REMINDER' : 'INVOICE',
      contentRenderedSanitized: `${view.number}.pdf\n${text}`, status: sent.success ? 'sent' : 'failed', errorMessage: sent.error, externalMessageId: sent.messageId, correlationId: `inv_${invoice._id}_${Date.now()}`,
    }).catch((error) => console.error('[Invoices] Could not record a message:', error.message));
    return { success: sent.success, error: sent.error };
  }

  /** Sends when the ISP wants that; a failure is kept with the bill and tried again later. */
  static async sendIfWanted(invoice: IInvoice): Promise<boolean> {
    const tenant = await Tenant.findById(invoice.tenantId).select('gstin billing').lean();
    if (!billingSettings(tenant).sendInvoices) return false;
    return (await this.send(invoice).catch((error) => ({ success: false, error: error.message }))).success;
  }

  private static working = false;
  private static readonly gap = process.env.NODE_ENV === 'test' ? 0 : 3000;

  /** Makes the bills that are due soon and sends whatever did not go out yet. Daytime in India only. */
  static async runDue(now = new Date()): Promise<{ made: number; sent: number }> {
    const hour = new Date(now.getTime() + 5.5 * 3600_000).getUTCHours();
    const result = { made: 0, sent: 0 };
    if (this.working || hour < 9 || hour >= 20) return result;
    this.working = true;
    const send = async (invoice: IInvoice) => {
      if (await this.sendIfWanted(invoice)) result.sent += 1;
      // WhatsApp blocks numbers that write to everybody in one moment
      await new Promise((resolve) => setTimeout(resolve, this.gap));
    };
    try {
      for (const tenant of await Tenant.find({ status: { $in: ['active', 'trial'] } }).select('gstin billing planReminders').lean()) {
        const settings = billingSettings(tenant);
        if (settings.autoBill) {
          const customers = await Customer.find({
            tenantId: tenant._id,
            status: 'active',
            'servicePlan.endDate': { $gt: new Date(now.getTime() - 3 * DAY), $lte: new Date(now.getTime() + settings.billDaysBefore * DAY) },
          });
          for (const customer of customers) {
            if (!(planPrice(customer) > 0) || (await openBill(tenant._id, customer._id))) continue;
            const end = new Date(customer.servicePlan.endDate!);
            // One bill per period, also when the last one was cancelled on purpose
            const made = await Invoice.exists({ tenantId: tenant._id, customerId: customer._id, renewsPlan: true, 'billingPeriod.start': { $gte: new Date(end.getTime() - DAY), $lte: new Date(end.getTime() + DAY) } });
            if (made) continue;
            try {
              await this.create({ tenantId: tenant._id as any, customerId: customer._id, periodStart: end, dueDate: end, invoiceId: `auto_${customer._id}_${end.toISOString().slice(0, 10)}` });
              result.made += 1;
            } catch (error: any) {
              if (error?.code !== 11000) console.error(`[Invoices] ${customer.accountNumber}:`, error.message);
            }
          }
        }
        if (!settings.sendInvoices) continue;
        const waiting = await Invoice.find({
          tenantId: tenant._id,
          seller: { $exists: true },
          createdAt: { $gte: new Date(now.getTime() - 3 * DAY) },
          sendTries: { $lt: 20 },
          $or: [{ status: 'ISSUED', sentAt: null }, { status: 'PAID', receiptSentAt: null }],
        }).limit(100);
        for (const invoice of waiting) await send(invoice);

        if (!settings.remindUnpaid) continue;
        const steps = [-1, 2, 7];
        const unpaid = await Invoice.find({
          tenantId: tenant._id,
          status: 'ISSUED',
          sentAt: { $lt: new Date(now.getTime() - 20 * 3600_000) },
          remindersSent: { $lt: steps.length },
          dueDate: { $gt: new Date(now.getTime() - 14 * DAY), $lte: new Date(now.getTime() + DAY) },
          // The plan reminders already speak about these
          ...(tenant.planReminders?.enabled ? { renewsPlan: false } : {}),
        }).limit(200);
        for (const invoice of unpaid) {
          const late = (now.getTime() - new Date(invoice.dueDate).getTime()) / DAY;
          const step = steps.filter((d) => late >= d).length;
          if (step <= (invoice.remindersSent || 0)) continue;
          const sent = await this.send(invoice, true).catch(() => ({ success: false }));
          // Steps that were missed are not sent one after the other
          if (sent.success) {
            await Invoice.updateOne({ _id: invoice._id }, { $set: { remindersSent: step } });
            result.sent += 1;
          }
          await new Promise((resolve) => setTimeout(resolve, this.gap));
        }
      }
    } finally {
      this.working = false;
    }
    return result;
  }
}
