import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import mongoose, { Types } from 'mongoose';
import request from 'supertest';
import { writeFileSync } from 'fs';
import { app } from '../src/index.js';
import { Tenant } from '../src/models/Tenant.js';
import { Customer } from '../src/models/Customer.js';
import { Invoice } from '../src/models/Invoice.js';
import { PaymentLink } from '../src/models/PaymentLink.js';
import { PaymentTransaction } from '../src/models/PaymentTransaction.js';
import { User } from '../src/models/User.js';
import { amountInWords, billAmounts, InvoiceService } from '../src/services/invoiceService.js';
import { BillingEngineService } from '../src/services/billingEngineService.js';
import { CustomerPlanService } from '../src/services/customerPlanService.js';
import { PaymentGatewayService } from '../src/services/paymentGatewayService.js';
import { PlanNotificationService } from '../src/services/planNotificationService.js';
import { WhatsAppService } from '../src/services/whatsAppService.js';
import { generateToken } from '../src/middleware/auth.js';

const DAY = 24 * 3600_000;
const uri = process.env.TEST_MONGODB_URI || 'mongodb://127.0.0.1:27118/acs_test_5';
const actor = { id: 'op', email: 'op@inv.test', role: 'operator_admin' };

describe('Invoices, sending and payment links', () => {
  let tenant: any;
  let other: any;
  let token = '';
  const sent: Array<{ phone: string; text: string; file?: Buffer; name?: string }> = [];
  let works = true;
  let n = 0;

  const person = (extra: any = {}, plan: any = {}) =>
    Customer.create({
      tenantId: tenant._id, accountNumber: `INVC-${++n}-${Date.now()}`, serviceId: `S-${n}-${Date.now()}`, fullName: 'Ravi Kumar', phone: '9812345670', status: 'active',
      address: { door: '4-12', street: 'Main Road', area: 'Gandhi Nagar', city: 'Vijayawada', state: 'Andhra Pradesh', pincode: '520003' },
      servicePlan: { name: 'Fibre 100', price: 590, monthlyFee: 590, downloadSpeedMbps: 100, startDate: new Date(Date.now() - 27 * DAY), endDate: new Date(Date.now() + 3 * DAY), status: 'active', billingStatus: 'paid', ...plan },
      ...extra,
    });

  beforeAll(async () => {
    if (mongoose.connection.readyState !== 1) await mongoose.connect(uri);
    process.env.APP_URL = 'https://isp.example.test/';
    const make = (slug: string, extra: any = {}) =>
      Tenant.create({ name: `Sri Sai Networks (${slug})`, displayName: 'Sri Sai Networks', slug: `${slug}-${Date.now()}`, subdomain: `${slug}-${Date.now()}.x.test`, operatorKey: `k-${slug}-${Date.now()}`, owner: { name: 'O', email: `o@${slug}.test`, phone: '9000000001' }, ...extra });
    tenant = await make('inva', { gstin: '37ABCDE1234F1Z5', upiId: 'srisai@upi', address: { street: 'MG Road', city: 'Vijayawada', state: 'Andhra Pradesh', pincode: '520001', country: 'India' }, billing: { autoBill: true, note: 'Office: 9 am to 8 pm.' } });
    other = await make('invb');
    const user = await User.create({ tenantId: tenant._id, email: `op${Date.now()}@inv.test`, phone: '9000000009', fullName: 'Op', role: 'operator_admin', status: 'active' });
    token = generateToken({ userId: String(user._id), email: user.email, role: 'operator_admin', tenantId: String(tenant._id), permissions: [] });
    vi.spyOn(WhatsAppService, 'sendFromOperator').mockImplementation(async (_t: string, phone: string, text: string, doc?: any) => {
      if (!works) return { success: false, messageId: '', error: 'WhatsApp is not connected' };
      sent.push({ phone, text, file: doc?.data, name: doc?.fileName });
      return { success: true, messageId: `m${sent.length}` };
    });
  });
  afterAll(async () => {
    vi.restoreAllMocks();
    for (const m of [Invoice, PaymentLink, PaymentTransaction, Customer, User] as any[]) await m.deleteMany({ tenantId: { $in: [tenant._id, other._id] } });
    await Tenant.deleteMany({ _id: { $in: [tenant._id, other._id] } });
    await mongoose.disconnect();
  });

  it('works out GST and writes the amount in words', () => {
    expect(billAmounts(590, { gstMode: 'included', gstRate: 18 })).toEqual({ subtotal: 500, taxRatePercent: 18, taxAmount: 90, totalPayable: 590 });
    expect(billAmounts(500, { gstMode: 'extra', gstRate: 18 })).toEqual({ subtotal: 500, taxRatePercent: 18, taxAmount: 90, totalPayable: 590 });
    expect(billAmounts(499, { gstMode: 'none', gstRate: 18 }).totalPayable).toBe(499);
    expect(amountInWords(125499.5)).toBe('Rupees One Lakh Twenty Five Thousand Four Hundred Ninety Nine and Fifty Paise Only');
    expect(amountInWords(20000000)).toBe('Rupees Two Crore Only');
  });

  it('sends a real PDF on WhatsApp the moment a bill is made, and refuses a second one', async () => {
    const customer = await person();
    const before = sent.length;
    const make = () => request(app).post('/api/v1/operator/billing/invoices/generate').set('Authorization', `Bearer ${token}`).send({ customerId: String(customer._id) });
    const res = await make();
    expect(res.body).toMatchObject({ success: true, sent: true });
    expect(res.body.invoice).toMatchObject({ totalPayable: 590, taxAmount: 90, status: 'ISSUED' });
    expect(res.body.invoice.invoiceNumber).toMatch(/^INV-\d{4}-\d{6}$/);
    const message = sent[before];
    expect(message.phone).toBe('9812345670');
    expect(message.file!.subarray(0, 5).toString()).toBe('%PDF-');
    expect(message.file!.toString('latin1')).toContain('GSTIN: 37ABCDE1234F1Z5');
    expect(message.file!.toString('latin1')).not.toMatch(/1800 123 4567|example\.com/);
    expect(message.text).toMatch(/https:\/\/isp\.example\.test\/pay\/[\w-]{24}/);
    if (process.env.PDF_OUT) writeFileSync(process.env.PDF_OUT, message.file!);
    expect((await make()).status).toBe(409);
    const html = await request(app).get(`/api/v1/operator/billing/invoices/${res.body.invoice.invoiceId}/download`).set('Authorization', `Bearer ${token}`);
    expect(html.text).toContain('CGST 9%');
  });

  it('prints a Telugu name on the PDF, or falls back to the customer number where the server has no font', async () => {
    const customer = await person({ fullName: 'శ్రీ రమేష్ కుమార్ రెడ్డి' });
    const bill = await BillingEngineService.generateInvoice({ tenantId: tenant._id, customerId: customer._id });
    const file = (await InvoiceService.render(bill, 'pdf')) as Buffer;
    if (process.env.PDF_OUT) writeFileSync(`${process.env.PDF_OUT}.te.pdf`, file);
    const text = file.toString('latin1');
    // Four words of the name in one colour: four shapes
    if (text.includes('/SMask')) expect(text.match(/\/SMask/g)).toHaveLength(4);
    else expect(text).toContain(`Customer ${customer.accountNumber}`);
    const at = Number(text.match(/startxref\n(\d+)/)![1]);
    expect(text.slice(at, at + 4)).toBe('xref');
    expect((await InvoiceService.render(bill, 'html')) as string).toContain('రమేష్');
  });

  it('gives the next period when the bill is paid, keeps the plan price, sends one receipt', async () => {
    const customer = await person();
    const end = customer.servicePlan.endDate!.getTime();
    const bill = await BillingEngineService.generateInvoice({ tenantId: tenant._id, customerId: customer._id });
    const before = sent.length;
    const pay = () => BillingEngineService.settleInvoicePayment({ tenantId: tenant._id, invoiceId: bill.invoiceId, paymentMethod: 'CASH', actor });
    await Promise.all([pay(), pay(), pay()]);
    const after: any = await Customer.findById(customer._id).lean();
    expect(Math.round((after.servicePlan.endDate.getTime() - end) / DAY)).toBe(30);
    expect(after.servicePlan.price).toBe(590);
    expect(await Invoice.countDocuments({ customerId: customer._id })).toBe(1);
    expect(sent.slice(before).filter((m) => m.file)).toHaveLength(1);
  });

  it('renewing at the desk closes the open bill; without a bill it writes a paid one', async () => {
    const customer = await person();
    const bill = await BillingEngineService.generateInvoice({ tenantId: tenant._id, customerId: customer._id });
    await CustomerPlanService.renewCustomerPlan({ tenantId: tenant._id, customerId: customer._id, paymentAmount: 590, paymentMode: 'UPI', actor });
    expect((await Invoice.findOne({ invoiceId: bill.invoiceId }))!.status).toBe('PAID');
    await CustomerPlanService.renewCustomerPlan({ tenantId: tenant._id, customerId: customer._id, actor });
    const all = await Invoice.find({ customerId: customer._id });
    expect(all).toHaveLength(2);
    expect(all.every((i) => i.status === 'PAID' && i.totalPayable === 590)).toBe(true);
  });

  it('bills a new customer for the month that runs now, once, and does not add a month when it is paid', async () => {
    const customer = await person();
    customer.servicePlan.billingStatus = 'pending';
    await customer.save();
    const { startDate, endDate } = customer.servicePlan as any;
    const make = () => BillingEngineService.generateInvoice({ tenantId: tenant._id, customerId: customer._id });
    const bill = await make();
    expect(new Date(bill.billingPeriod.start).getTime()).toBe(startDate.getTime());
    await expect(make()).rejects.toThrow(/already has an unpaid bill/);
    await BillingEngineService.settleInvoicePayment({ tenantId: tenant._id, invoiceId: bill.invoiceId, paymentMethod: 'CASH', actor });
    const after = (await Customer.findById(customer._id))!;
    expect(after.servicePlan.endDate!.getTime()).toBe(endDate.getTime());
    expect(after.servicePlan.billingStatus).toBe('paid');
    // The next one is for the next month
    expect(new Date((await make()).billingPeriod.start).getTime()).toBe(endDate.getTime());
  });

  it('bills an extra charge without extending the plan', async () => {
    const customer = await person();
    const end = customer.servicePlan.endDate!.getTime();
    const bill = await BillingEngineService.generateInvoice({ tenantId: tenant._id, customerId: customer._id, description: 'Installation', amount: 1180 });
    await BillingEngineService.settleInvoicePayment({ tenantId: tenant._id, invoiceId: bill.invoiceId, actor });
    expect(new Date((await Customer.findById(customer._id))!.servicePlan.endDate!).getTime()).toBe(end);
  });

  it('makes bills by itself once per period, tries again when WhatsApp was down, and reminds', async () => {
    await Invoice.deleteMany({ tenantId: tenant._id });
    await Customer.deleteMany({ tenantId: tenant._id });
    const customer = await person();
    const noon = new Date(new Date().toISOString().slice(0, 10) + 'T06:30:00Z');
    works = false;
    expect(await InvoiceService.runDue(noon)).toEqual({ made: 1, sent: 0 });
    works = true;
    expect(await InvoiceService.runDue(noon)).toEqual({ made: 0, sent: 1 });
    expect(await InvoiceService.runDue(noon)).toEqual({ made: 0, sent: 0 });
    const bill = (await Invoice.findOne({ customerId: customer._id }))!;
    await Invoice.updateOne({ _id: bill._id }, { $set: { sentAt: new Date(noon.getTime() - 3 * DAY) } });
    const later = (days: number) => new Date(new Date(new Date(bill.dueDate).getTime() + days * DAY).toISOString().slice(0, 10) + 'T10:00:00Z');
    await InvoiceService.runDue(later(3));
    expect(sent[sent.length - 1].text).toContain('Reminder');
    const count = sent.length;
    await InvoiceService.runDue(later(3));
    expect(sent.length).toBe(count);
    await InvoiceService.cancel(tenant._id, bill.invoiceId, 'test');
    expect((await InvoiceService.runDue(noon)).made).toBe(0);
    expect(await InvoiceService.runDue(new Date(noon.getTime() + 12 * 3600_000))).toEqual({ made: 0, sent: 0 });
  });

  it('lets a customer pay from the link, and shows nothing private', async () => {
    const customer = await person({ email: 'private@home.test' });
    const bill = await BillingEngineService.generateInvoice({ tenantId: tenant._id, customerId: customer._id });
    const url = (await InvoiceService.payUrl(await Tenant.findById(tenant._id).lean(), customer._id))!;
    const base = `/api/v1/pay/${url.split('/pay/')[1]}`;
    const info = await request(app).get(base);
    expect(info.body.items).toEqual([expect.objectContaining({ invoiceId: bill.invoiceId, amount: 590 })]);
    expect(JSON.stringify(info.body)).not.toMatch(/private@home|9812345670|Kumar|Gandhi/);
    const start = await request(app).post(`${base}/start`).send({ gateway: 'UPI_DIRECT', invoiceId: bill.invoiceId, amount: 1 });
    expect(start.body).toMatchObject({ success: true, amount: 590 });
    const again = await request(app).post(`${base}/start`).send({ gateway: 'UPI_DIRECT', invoiceId: bill.invoiceId });
    expect(again.body.transactionId).toBe(start.body.transactionId);
    expect((await request(app).post(`${base}/reference`).send({ transactionId: start.body.transactionId, reference: '412345678901' })).body.success).toBe(true);
    expect((await Invoice.findOne({ invoiceId: bill.invoiceId }))!.status).toBe('ISSUED');
    const txn = (await PaymentTransaction.findOne({ transactionId: start.body.transactionId }))!;
    await PaymentGatewayService.settleTransaction(txn, { gatewayTransactionId: '412345678901', paymentMode: 'UPI' }, actor);
    const paid = (await Invoice.findOne({ invoiceId: bill.invoiceId }))!;
    expect(paid.status).toBe('PAID');
    expect((await request(app).post(`${base}/check`).send({ transactionId: txn.transactionId })).body.paid).toBe(true);
    expect((await request(app).get(`${base}/invoices/${bill.invoiceId}`)).headers['content-type']).toContain('application/pdf');

    const stranger = await person();
    const foreign = await BillingEngineService.generateInvoice({ tenantId: tenant._id, customerId: stranger._id });
    expect((await request(app).get(`${base}/invoices/${foreign.invoiceId}`)).status).toBe(404);
    expect((await request(app).post(`${base}/start`).send({ gateway: 'UPI_DIRECT', invoiceId: foreign.invoiceId })).status).toBe(409);
    expect((await request(app).get('/api/v1/pay/aaaaaaaaaaaaaaaaaaaaaaaa')).status).toBe(404);
  });

  it('Customer 360 shows when each bill was made, due and paid', async () => {
    const customer = await person({ connectedOn: new Date('2024-03-01') });
    const bill = await BillingEngineService.generateInvoice({ tenantId: tenant._id, customerId: customer._id });
    await Invoice.updateOne({ invoiceId: bill.invoiceId }, { $set: { dueDate: new Date(Date.now() - 5 * DAY - 1000) } });
    await PaymentTransaction.create({ tenantId: tenant._id, customerId: customer._id, accountNumber: customer.accountNumber, customerName: 'x', customerPhone: 'x', transactionId: `T${Date.now()}`, gateway: 'RAZORPAY', amount: 5, status: 'INITIATED', idempotencyKey: `T${Date.now()}` });
    const get = async () => (await request(app).get(`/api/v1/operator/customers/${customer._id}/360`).set('Authorization', `Bearer ${token}`)).body;
    let view = await get();
    view = view.data || view;
    expect(view.billingHistory).toHaveLength(1);
    expect(view.billingHistory[0]).toMatchObject({ status: 'overdue', daysLate: 5, invoiceNumber: bill.invoiceNumber });
    expect(view.billingSummary).toMatchObject({ unpaidTotal: 590, paidCount: 0, firstPayment: null });
    await BillingEngineService.settleInvoicePayment({ tenantId: tenant._id, invoiceId: bill.invoiceId, actor });
    view = await get();
    view = view.data || view;
    expect(view.billingHistory).toHaveLength(1);
    expect(view.billingSummary).toMatchObject({ unpaidTotal: 0, paidTotal: 590, paidLate: 1 });
    expect(new Date(view.billingSummary.connectedOn).getFullYear()).toBe(2024);
  });

  it('says every day from four days ahead that the plan is ending', async () => {
    await Invoice.deleteMany({ tenantId: tenant._id });
    await Customer.deleteMany({ tenantId: tenant._id });
    const customer = await person({}, { endDate: new Date(Date.now() + 5.5 * DAY) });
    const plan = vi.spyOn(WhatsAppService, 'sendPlanNotificationMessage').mockResolvedValue({ success: true, messageId: 'x', sentViaSocket: true } as any);
    const at = async (days: number) => {
      await Customer.updateOne({ _id: customer._id }, { $set: { 'servicePlan.endDate': new Date(Date.now() + (days - 0.5) * DAY) } });
      plan.mockClear();
      await CustomerPlanService.runAutomatedExpiryScanner(tenant._id);
      await CustomerPlanService.runAutomatedExpiryScanner(tenant._id);
      return plan.mock.calls.map((c) => c[0].renderedMessage);
    };
    expect(await at(6)).toHaveLength(0);
    for (const day of [4, 3, 2, 1]) {
      const texts = await at(day);
      expect(texts).toHaveLength(1);
      expect(texts[0]).toContain('/pay/');
      if (day > 1) expect(texts[0]).toContain(`(${day} days)`);
    }
    plan.mockRestore();
  });

  it('puts the payment link in plan reminders, also with an old template', () => {
    const data: any = { customerName: 'A', planName: 'P', price: 1, expiryDate: 'x', remainingDays: 1, eventType: 'PLAN_EXPIRED' };
    expect(PlanNotificationService.renderTemplate('Hi {customer_name}', { ...data, paymentLink: 'https://a/pay/t' })).toContain('https://a/pay/t');
    expect(PlanNotificationService.renderTemplate('Hi\nPay: {payment_link}', data)).toBe('Hi');
    expect(PlanNotificationService.renderTemplate('Hi', { ...data, eventType: 'PLAN_RENEWED', paymentLink: 'https://a' })).toBe('Hi');
  });

  it('never shows one ISP the bills of another', async () => {
    const customer = await Customer.create({ tenantId: other._id, accountNumber: `O-${Date.now()}`, serviceId: `O-${Date.now()}`, fullName: 'Other', phone: '9812300000', servicePlan: { name: 'X', price: 100, monthlyFee: 100 } });
    const bill = await BillingEngineService.generateInvoice({ tenantId: other._id, customerId: customer._id });
    for (const path of ['download', 'send', 'cancel', 'pay']) {
      const r = path === 'download' ? request(app).get(`/api/v1/operator/billing/invoices/${bill.invoiceId}/download`) : request(app).post(`/api/v1/operator/billing/invoices/${bill.invoiceId}/${path}`).send({ reason: 'x' });
      expect((await r.set('Authorization', `Bearer ${token}`)).status).toBeGreaterThanOrEqual(400);
    }
    expect((await Invoice.findOne({ invoiceId: bill.invoiceId }))!.status).toBe('ISSUED');
    const list = await request(app).get('/api/v1/operator/billing/invoices').set('Authorization', `Bearer ${token}`);
    expect(list.body.invoices.every((i: any) => String(i.tenantId) === String(tenant._id))).toBe(true);
  });
});
