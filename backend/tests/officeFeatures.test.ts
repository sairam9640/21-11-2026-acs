import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import mongoose from 'mongoose';
import request from 'supertest';
import bcrypt from 'bcryptjs';
import ExcelJS from 'exceljs';
import { app } from '../src/index.js';
import { generateToken } from '../src/middleware/auth.js';
import { Customer } from '../src/models/Customer.js';
import { CustomerPlan } from '../src/models/CustomerPlan.js';
import { Company } from '../src/models/Company.js';
import { Device } from '../src/models/Device.js';
import { Invoice } from '../src/models/Invoice.js';
import { OfflineDay } from '../src/models/OfflineDay.js';
import { PaymentTransaction } from '../src/models/PaymentTransaction.js';
import { TechnicianJob } from '../src/models/TechnicianJob.js';
import { Tenant } from '../src/models/Tenant.js';
import { Ticket } from '../src/models/Ticket.js';
import { User } from '../src/models/User.js';
import { placeFrom } from '../src/services/customerPlace.js';
import { countOffline, MonthlyReport } from '../src/services/monthlyReport.js';
import { PaymentGatewayService } from '../src/services/paymentGatewayService.js';
import { PlanChange } from '../src/services/planChange.js';
import { codeAt, matchingStep, stepOf } from '../src/utils/totp.js';
import { madeUp } from './helpers/madeUp.js';

const goodPassword = madeUp();

const DAY = 86_400_000;
const JPEG = `data:image/jpeg;base64,${Buffer.from('a small picture').toString('base64')}`;

describe('Office features', () => {
  let tenant: any, customer: any, device: any, tech: any, admin: any;
  let token = '', techToken = '', customerToken = '';
  const call = (method: 'get' | 'post' | 'put', path: string, as = token) => request(app)[method](`/api/v1${path}`).set('Authorization', `Bearer ${as}`);
  const tokenOf = (u: any) => generateToken({ userId: String(u._id), email: u.email, role: u.role, tenantId: String(tenant._id), permissions: [] });

  beforeAll(async () => { await mongoose.connection.asPromise(); });
  afterEach(() => vi.restoreAllMocks());
  beforeEach(async () => {
    await Promise.all([Tenant, User, Customer, CustomerPlan, Company, Device, Invoice, OfflineDay, PaymentTransaction, TechnicianJob, Ticket].map((m: any) => m.deleteMany({})));
    tenant = await Tenant.create({ name: 'off', slug: 'offisp', subdomain: 'off.t.test', operatorKey: 'k-off', status: 'active', upiId: 'isp@upi', owner: { name: 'O', email: 'o@off.test', phone: '+919811111112' }, billing: { sendInvoices: false } } as any);
    const passwordHash = await bcrypt.hash(goodPassword, 4);
    admin = await User.create({ tenantId: tenant._id, email: 'a@off.test', phone: '+919800000011', fullName: 'A', role: 'operator_admin', status: 'active', passwordHash } as any);
    tech = await User.create({ tenantId: tenant._id, email: 't@off.test', phone: '+919800000012', fullName: 'T', role: 'technician', status: 'active', passwordHash } as any);
    device = await Device.create({ tenantId: tenant._id, deviceIdStr: 'd-off', serialNumber: 'OFF000000001', status: 'offline' } as any);
    customer = await Customer.create({
      tenantId: tenant._id, accountNumber: 'C-1', serviceId: 'CS-1', fullName: 'C One', phone: '+919800000019', email: 'c@off.test', status: 'active', address: { street: '1', area: 'Nagar', city: 'Hyd', state: 'TS', pincode: '500001' },
      servicePlan: { name: 'Basic', price: 300, monthlyFee: 300, downloadSpeedMbps: 50, uploadSpeedMbps: 50, billingStatus: 'paid', startDate: new Date(Date.now() - 15 * DAY), endDate: new Date(Date.now() + 15 * DAY + 60_000) }, assignedDeviceId: device._id,
    } as any);
    const cu = await User.create({ tenantId: tenant._id, email: 'c@off.test', phone: '+919800000019', fullName: 'C One', role: 'customer', status: 'active', customerId: customer._id, accountNumber: 'C-1' } as any);
    [token, techToken, customerToken] = [admin, tech, cu].map(tokenOf);
  });

  it('shows the operator the numbers of the day, and money only to the roles that work with it', async () => {
    await Ticket.collection.insertOne({ tenantId: tenant._id, status: 'open', ticketNumber: 'T-1' } as any);
    const mine = (await call('get', '/operator/dashboard/numbers')).body.numbers;
    expect(mine).toMatchObject({ customers: 1, activeCustomers: 1, complaints: 1, collected: 0, unpaid: 0 });
    const field = await call('get', '/operator/dashboard/numbers', techToken);
    expect(field.body.numbers?.collected).toBeUndefined();
    expect((await call('get', '/operator/reports/monthly?format=pdf', techToken)).status).toBe(403);
  });

  it('asks for the second step at sign-in, takes each code once, and lets an admin clear it', async () => {
    // Known answers from RFC 6238
    const rfc = 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ';
    expect([codeAt(rfc, 1), codeAt(rfc, 37037036)]).toEqual(['287082', '081804']);
    expect([matchingStep(rfc, '287082', 59_000), matchingStep(rfc, '287082', 150_000)]).toEqual([1, null]);

    const { key, qr } = (await call('post', '/auth/two-step/start', techToken)).body;
    expect(qr).toMatch(/^data:image\/png/);
    const secret = key.replace(/ /g, '');
    expect((await mongoose.connection.getClient().db(mongoose.connection.name).collection('users').findOne({ _id: tech._id }))!.twoStepAuthKey).not.toContain(secret);
    expect((await call('post', '/auth/two-step/confirm', techToken).send({ code: '000000' })).status).toBe(400);
    const now = stepOf();
    const on = await call('post', '/auth/two-step/confirm', techToken).send({ code: codeAt(secret, now) });
    expect(on.body.recoveryCodes).toHaveLength(8);

    const signIn = (twoStepCode?: string, password = goodPassword) => request(app).post('/api/v1/auth/technician/login').send({ phone: '9800000012', tenantSlug: 'offisp', password, twoStepCode });
    // A wrong password never says that a second step exists
    expect((await signIn(undefined, 'wrong')).body.code).not.toBe('TWO_STEP_NEEDED');
    const asked = await signIn();
    expect([asked.status, asked.body.code, asked.body.token]).toEqual([401, 'TWO_STEP_NEEDED', undefined]);
    expect((await signIn(codeAt(secret, now))).body.code).toBe('TWO_STEP_WRONG');
    expect((await signIn(codeAt(secret, now + 1))).body.token).toBeTruthy();
    expect((await signIn(on.body.recoveryCodes[0])).body.token).toBeTruthy();
    expect((await signIn(on.body.recoveryCodes[0])).body.code).toBe('TWO_STEP_WRONG');

    const cleared = await call('put', `/operator/staff/${tech._id}`).send({ twoStepOff: true });
    expect(cleared.body.success, JSON.stringify(cleared.body)).toBe(true);
    expect((await signIn()).body.token).toBeTruthy();
    // No list of people gives the secret away
    await call('post', '/auth/two-step/start', techToken);
    expect(JSON.stringify((await call('get', '/operator/staff')).body)).not.toMatch(/twoStepAuthKey|twoStepRecovery/);
  });

  it('reads places from Google Maps links and never follows a link elsewhere', async () => {
    const at = (text: string) => placeFrom(text, (async () => { throw new Error('no network'); }) as any);
    expect(await at('17.385, 78.4867')).toEqual({ lat: 17.385, lng: 78.4867 });
    expect(await at('https://www.google.com/maps/place/X/@17.1,78.1,15z/data=!3m1!4b1!4m5!3m4!1s0x0:0x0!8m2!3d17.2!4d78.2')).toEqual({ lat: 17.2, lng: 78.2 });
    expect(await at('https://maps.google.com/?q=17.3%2C78.3')).toEqual({ lat: 17.3, lng: 78.3 });
    expect(await at('hello')).toBeNull();
    expect(await at('95.1, 78.2')).toBeNull();
    const asked: string[] = [];
    const web = (to: string) => (async (url: URL) => { asked.push(url.hostname); return { headers: new Headers({ location: to }) }; }) as any;
    expect(await placeFrom('Home https://maps.app.goo.gl/abc', web('https://www.google.com/maps/search/17.4,+78.4'))).toEqual({ lat: 17.4, lng: 78.4 });
    expect(await placeFrom('https://maps.app.goo.gl/abc', web('http://169.254.169.254/17.4,78.4'))).toBeNull();
    expect(await placeFrom('https://evil.example/17.4,78.4', web('x'))).toBeNull();
    expect(asked).toEqual(['maps.app.goo.gl', 'maps.app.goo.gl']);
  });

  it('keeps one place for the customer and the router on the map', async () => {
    const saved = await call('put', `/operator/customers/${customer._id}/place`).send({ text: '17.385, 78.4867' });
    expect(saved.body.place).toEqual({ lat: 17.385, lng: 78.4867 });
    expect((await Device.findById(device._id))!.gpsLocation).toMatchObject({ lat: 17.385, lng: 78.4867 });
    expect((await Customer.findById(customer._id))!.address.coordinates).toMatchObject({ lat: 17.385, lng: 78.4867 });
    expect((await call('put', `/operator/customers/${customer._id}/place`).send({ lat: 'x', lng: 1 })).status).toBe(400);
    expect((await call('put', `/operator/customers/${customer._id}/place`).send({ lat: null, lng: null })).status).toBe(400);
    expect((await call('put', `/operator/customers/${new mongoose.Types.ObjectId()}/place`).send({ lat: 17, lng: 78 })).status).toBe(404);
    expect((await call('put', `/operator/customers/${customer._id}/place`, customerToken).send({ lat: 17, lng: 78 })).status).toBe(403);
  });

  it('lets the customer change the plan only as the ISP chose, and changes it when paid', async () => {
    const plan: any = await CustomerPlan.create({ tenantId: tenant._id, name: 'Fast', code: 'FAST', price: 600, billingCycleDays: 30, downloadSpeedMbps: 200, uploadSpeedMbps: 100, dataLimitGb: 0 } as any);
    const options = async () => (await call('get', '/customer/plan-options', customerToken)).body;
    const pay = (id: any = plan._id) => call('post', '/customer/pay/initiate', customerToken).send({ gateway: 'UPI_DIRECT', changePlanId: String(id) });
    expect(await options()).toMatchObject({ mode: 'off', plans: [] });
    expect((await pay()).status).toBe(400);

    await call('put', '/operator/settings/operations').send({ planChange: 'ask' });
    expect((await call('post', '/customer/plan-request', customerToken).send({ planId: String(plan._id) })).status).toBe(201);
    expect((await call('post', '/customer/plan-request', customerToken).send({ planId: String(plan._id) })).status).toBe(409);
    expect((await Ticket.findOne({ customerId: customer._id }))!.subject).toContain('Fast');
    expect((await pay()).status).toBe(400);

    await call('put', '/operator/settings/operations').send({ planChange: 'pay' });
    expect((await call('get', '/operator/settings/operations')).body.planChange).toBe('pay');
    // 15 paid days of a 300 plan are worth 7 days of a 600 plan
    expect((await options()).plans).toMatchObject([{ name: 'Fast', price: 600, extraDays: 7 }]);
    const other: any = await CustomerPlan.create({ tenantId: new mongoose.Types.ObjectId(), name: 'Theirs', code: 'T', price: 1, billingCycleDays: 30 } as any);
    expect((await pay(other._id)).status).toBe(400);

    const order = await pay();
    expect(order.body.amount).toBe(600);
    expect((await Customer.findById(customer._id))!.servicePlan.name).toBe('Basic');
    const transaction = (await PaymentTransaction.findOne({ transactionId: order.body.transactionId }))!;
    const settle = () => PaymentGatewayService.settleTransaction(transaction, { gatewayTransactionId: 'g1', paymentMode: 'UPI' }, { id: 'x', email: 'x', role: 'x' });
    expect([await settle(), await settle()]).toEqual([true, false]);
    const now = (await Customer.findById(customer._id))!.servicePlan as any;
    expect(now).toMatchObject({ name: 'Fast', planId: String(plan._id), downloadSpeedMbps: 200, uploadSpeedMbps: 100, billingStatus: 'paid' });
    expect(Math.round((now.endDate.getTime() - Date.now()) / DAY)).toBe(37);
    const bills = await Invoice.find({ customerId: customer._id });
    expect(bills.map((b) => [b.status, b.totalPayable, b.paymentDetails?.transactionReference])).toEqual([['PAID', 600, transaction.transactionId]]);
    expect((await PaymentTransaction.findById(transaction._id))!.metadata?.problem).toBeUndefined();
  });

  it('gives no free days for a plan that is unpaid, over or free', () => {
    const plan = { price: 600, billingCycleDays: 30 };
    const has = (over: any) => PlanChange.extraDays({ servicePlan: { price: 300, billingStatus: 'paid', startDate: new Date(Date.now() - 15 * DAY), endDate: new Date(Date.now() + 15 * DAY), ...over } }, plan);
    expect([has({ billingStatus: 'pending' }), has({ endDate: new Date(Date.now() - DAY) }), has({ price: 0 })]).toEqual([0, 0, 0]);
  });

  it('needs a photo to close a job only when the ISP wants one', async () => {
    const job: any = await TechnicianJob.create({ tenantId: tenant._id, jobNumber: 'J-1', customerId: customer._id, technicianUserId: tech._id, title: 'Cut', status: 'in_progress', guidedChecklist: [], evidence: {}, location: { address: 'x', lat: 17.3, lng: 78.4 } } as any);
    const close = (body: any = {}) => call('post', `/technician/jobs/${job._id}/complete`, techToken).send({ technicianNotes: 'Joined the fibre', ...body });
    await call('put', '/operator/settings/operations').send({ photoToClose: true });
    expect((await close()).body.code).toBe('PHOTO_NEEDED');
    expect((await close({ photoUrls: ['https://x.test/a.jpg'] })).status).toBe(400);
    expect((await close({ photoUrls: ['data:text/html;base64,PGI+'] })).status).toBe(400);
    expect((await close({ photoUrls: [JPEG] })).body.success).toBe(true);
    // Lists stay small; the pictures are asked for one job at a time
    const listed = (await call('get', '/operator/technician-jobs')).body.jobs[0];
    expect([listed.photos, JSON.stringify(listed).includes('base64')]).toEqual([1, false]);
    expect((await call('get', `/operator/technician-jobs/${job._id}/photos`)).body.photos).toEqual([JPEG]);
    expect(JSON.stringify((await call('get', '/technician/jobs', techToken)).body)).not.toContain('base64');
    expect((await TechnicianJob.findById(job._id))!.evidence.photoUrls).toEqual([JPEG]);
    await call('put', '/operator/settings/operations').send({ photoToClose: false });
    await TechnicianJob.updateOne({ _id: job._id }, { $set: { status: 'in_progress', 'evidence.photoUrls': [] } });
    expect((await close()).body.success).toBe(true);
  });

  it('makes the monthly report for an operator and for a company', async () => {
    const mid = new Date('2026-11-15T06:00:00Z');
    await countOffline(tenant._id, 3, mid);
    await countOffline(tenant._id, 2, mid);
    // 31 October 20:00 UTC is already November in India
    await countOffline(tenant._id, 1, new Date('2026-10-31T20:00:00Z'));
    const bill = (n: number, paidAt: Date | null, total: number) => Invoice.create({ tenantId: tenant._id, customerId: customer._id, accountNumber: 'C-1', invoiceId: `i${n}`, invoiceNumber: `N${n}`, billingPeriod: { start: mid, end: mid }, dueDate: mid, subtotal: total, taxAmount: 0, discountAmount: 0, totalPayable: total, status: paidAt ? 'PAID' : 'ISSUED', ...(paidAt ? { paidAt } : {}), lineItems: [] } as any);
    await bill(1, mid, 500);
    await bill(2, new Date('2026-12-05T06:00:00Z'), 900);
    await bill(3, null, 250);
    const report = (await call('get', '/operator/reports/monthly?month=2026-11')).body.report;
    expect(report.rows).toMatchObject([{ customers: 1, routers: 1, offline: 1, wentOffline: 6, bills: 1, collected: 500, unpaid: 250 }]);
    expect((await call('get', '/operator/reports/monthly?month=2026-13')).status).toBe(400);
    const pdf = await call('get', '/operator/reports/monthly?month=2026-11&format=pdf').buffer().parse((r, cb) => { const b: Buffer[] = []; r.on('data', (d) => b.push(d)); r.on('end', () => cb(null, Buffer.concat(b))); });
    expect([pdf.headers['content-type'], pdf.body.subarray(0, 5).toString()]).toEqual(['application/pdf', '%PDF-']);
    await Tenant.updateOne({ _id: tenant._id }, { $set: { name: '=1+1', displayName: '=1+1' } });
    const book = new ExcelJS.Workbook();
    await book.xlsx.load((await MonthlyReport.excel([tenant._id], '2026-11')) as any);
    expect(book.worksheets[0].getRow(4).getCell(1).value).toBe('=1+1');

    const company: any = await Company.create({ name: 'Co', limits: {} } as any);
    const boss: any = await User.create({ companyId: company._id, email: 'b@co.test', phone: '+919800000099', fullName: 'B', role: 'company_admin', status: 'active' } as any);
    const bossToken = generateToken({ userId: String(boss._id), email: boss.email, role: 'company_admin', companyId: String(company._id), permissions: [] } as any);
    expect((await call('get', '/company/reports/monthly?month=2026-11', bossToken)).body.report.rows).toEqual([]);
    await Tenant.updateOne({ _id: tenant._id }, { $set: { companyId: company._id } });
    expect((await call('get', '/company/reports/monthly?month=2026-11', bossToken)).body.report.total).toMatchObject({ collected: 500, wentOffline: 6 });
    expect((await call('get', '/company/reports/monthly?month=2026-11')).status).toBe(403);
    const overview = (await call('get', '/company/overview', bossToken)).body;
    expect(overview.operators[0]).toMatchObject({ offline: 1 });
  });
});
