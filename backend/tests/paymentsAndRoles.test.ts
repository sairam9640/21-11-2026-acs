import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import mongoose from 'mongoose';
import { app } from '../src/index.js';
import { generateToken } from '../src/middleware/auth.js';
import { rolesFor } from '../src/middleware/operatorAccess.js';
import { Tenant } from '../src/models/Tenant.js';
import { User } from '../src/models/User.js';
import { Customer } from '../src/models/Customer.js';
import { PaymentTransaction } from '../src/models/PaymentTransaction.js';
import { PaymentGatewayService } from '../src/services/paymentGatewayService.js';

describe('Payments and staff roles', () => {
  let tenant: any;
  let customer: any;
  const tokens: Record<string, string> = {};

  const as = (role: string, method: 'get' | 'post' | 'put' | 'delete', path: string) =>
    request(app)[method](`/api/v1${path}`).set('Authorization', `Bearer ${tokens[role]}`);

  beforeEach(async () => {
    await mongoose.connection.asPromise();
    await Promise.all([Tenant, User, Customer, PaymentTransaction].map((m: any) => m.deleteMany({})));
    tenant = await Tenant.create({
      name: 'Pay ISP',
      slug: 'payisp',
      subdomain: 'payisp.isp.test',
      operatorKey: 'pay-key',
      status: 'active',
      owner: { name: 'O', email: 'o@pay.test', phone: '+919811111111' },
      upiId: 'payisp@okbank',
    });
    customer = await Customer.create({
      tenantId: tenant._id,
      accountNumber: 'PAY-1',
      serviceId: 'SRV-1',
      fullName: 'Payer',
      phone: '+919800000009',
      email: 'payer@pay.test',
      address: { street: '1 Main', city: 'Hyderabad', state: 'TS', zipCode: '500001' },
      servicePlan: {
        name: 'Basic',
        downloadSpeedMbps: 100,
        uploadSpeedMbps: 100,
        monthlyFee: 500,
        price: 500,
        renewalDate: new Date(),
      },
    } as any);
    for (const role of ['operator_admin', 'accountant', 'technician', 'support_agent', 'customer']) {
      const user = await User.create({
        tenantId: tenant._id,
        email: `${role}@pay.test`,
        phone: '+919800000009',
        fullName: role,
        role: role as any,
        status: 'active',
        ...(role === 'customer' ? { customerId: customer._id, accountNumber: 'PAY-1' } : {}),
      });
      tokens[role] = generateToken({
        userId: user._id.toString(),
        email: user.email,
        role,
        tenantId: tenant._id.toString(),
        permissions: [],
      });
    }
  });

  afterEach(() => vi.unstubAllGlobals());

  const startUpi = () =>
    as('customer', 'post', '/customer/pay/initiate').send({ gateway: 'UPI_DIRECT', amount: 1, validityDays: 3650 });

  it('charges the plan price and ignores amount and validity from the request', async () => {
    const res = await startUpi();
    expect(res.status).toBe(200);
    expect(res.body.amount).toBe(500);
    expect(res.body.upiLink).toContain('pa=payisp%40okbank');
    const txn = await PaymentTransaction.findOne({ transactionId: res.body.transactionId });
    expect(txn!.status).toBe('PENDING');
    expect(txn!.metadata.validityDays).toBe(30);
  });

  it('renews only after staff confirm the money, and only once', async () => {
    const { transactionId } = (await startUpi()).body;
    const ref = await as('customer', 'post', '/customer/pay/submit-reference').send({ transactionId, reference: '412345678901' });
    expect(ref.status).toBe(200);
    expect((await PaymentTransaction.findOne({ transactionId }))!.status).toBe('PENDING');

    const sync = `/operator/payments/transactions/${transactionId}/sync`;
    expect((await as('accountant', 'post', sync).send({})).status).toBe(400);
    expect((await as('accountant', 'post', sync).send({ status: 'SUCCESS' })).status).toBe(400);
    expect((await as('accountant', 'post', sync).send({ received: true })).body.transaction.status).toBe('SUCCESS');
    const firstEnd = (await Customer.findById(customer._id))!.servicePlan.endDate!.getTime();
    await as('accountant', 'post', sync).send({ received: true });
    expect((await Customer.findById(customer._id))!.servicePlan.endDate!.getTime()).toBe(firstEnd);
  });

  it('does not mark a gateway payment successful unless the gateway says it was captured', async () => {
    await PaymentGatewayService.saveGatewayConfig({
      tenantId: tenant._id,
      gateway: 'RAZORPAY',
      isEnabled: true,
      isTestMode: true,
      credentials: { keyId: 'rzp_test_x', keySecret: 'secret' },
      actor: { id: 'a', email: 'a@pay.test', role: 'operator_admin' },
    });
    let payments: any[] = [];
    vi.stubGlobal('fetch', async (url: string) =>
      new Response(JSON.stringify(String(url).endsWith('/payments') ? { items: payments } : { id: 'order_abc' }), { status: 200 })
    );
    const order = await as('customer', 'post', '/customer/pay/initiate').send({ gateway: 'RAZORPAY' });
    expect(order.body.orderId).toBe('order_abc');
    const sync = `/operator/payments/transactions/${order.body.transactionId}/sync`;
    expect((await as('operator_admin', 'post', sync).send({})).body.transaction.status).toBe('INITIATED');
    payments = [{ id: 'pay_1', status: 'captured', amount: 50000 }];
    expect((await as('operator_admin', 'post', sync).send({})).body.transaction.status).toBe('SUCCESS');
  });

  it('limits sensitive operator actions to the right staff', async () => {
    const id = customer._id.toString();
    expect((await as('technician', 'delete', `/operator/customers/${id}`)).status).toBe(403);
    expect((await as('support_agent', 'delete', `/operator/customers/${id}`)).status).toBe(403);
    expect((await as('technician', 'put', '/operator/payments/gateways').send({})).status).toBe(403);
    expect((await as('accountant', 'put', '/operator/payments/gateways/upi').send({ upiId: 'me@bank' })).status).toBe(403);
    expect((await as('technician', 'get', '/operator/payments/transactions')).status).toBe(403);
    expect((await as('operator_admin', 'put', '/operator/payments/gateways/upi').send({ upiId: 'new@bank' })).status).toBe(200);
    expect(await Customer.exists({ _id: id })).toBeTruthy();
  });

  it('closes writes that nobody has assigned to a role', () => {
    expect(rolesFor('POST', '/something-new')).toEqual(['operator_admin']);
    expect(rolesFor('DELETE', '/Customers/1/')).toEqual(['operator_admin']);
    expect(rolesFor('GET', '/customers')).toBeNull();
  });
});
