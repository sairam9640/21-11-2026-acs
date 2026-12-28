import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import mongoose from 'mongoose';
import { Customer } from '../src/models/Customer.js';
import { Invoice } from '../src/models/Invoice.js';
import { Tenant } from '../src/models/Tenant.js';
import { DailySummary } from '../src/services/dailySummary.js';
import { InvoiceService } from '../src/services/invoiceService.js';
import { WhatsAppService } from '../src/services/whatsAppService.js';

describe('Evening summary', () => {
  const messages: Array<{ phone: string; text: string }> = [];
  let connected = false;
  let tenant: any;
  // Half past eight in the evening in India, today
  const day = new Date(Date.now() + 5.5 * 3_600_000).toISOString().slice(0, 10);
  const evening = new Date(`${day}T15:00:00.000Z`);

  beforeAll(async () => {
    await mongoose.connect(process.env.MONGODB_URI!);
    vi.spyOn(WhatsAppService, 'sendFromOperator').mockImplementation(async (_t, phone, text) => {
      if (!connected) return { success: false, messageId: '', error: 'WhatsApp is not connected.' };
      messages.push({ phone, text });
      return { success: true, messageId: 'm' };
    });
    await Tenant.updateMany({}, { $set: { 'dailySummary.enabled': false } });
    const n = Date.now();
    tenant = await Tenant.create({ name: 'Summary ISP', slug: `sum${n}`, subdomain: `sum${n}.x`, operatorKey: `s${n}`, status: 'active', owner: { name: 'O', email: 'o@x.in', phone: '9000000002' }, dailySummary: { enabled: true }, billing: { sendInvoices: false } } as any);
    const customer: any = await Customer.create({ tenantId: tenant._id, accountNumber: 'S1', serviceId: 'S1', fullName: 'S', phone: '9876543210', status: 'active', address: { street: 's', area: 'a', city: 'c', pincode: '5' }, servicePlan: { name: 'P', monthlyFee: 500, downloadSpeedMbps: 1, uploadSpeedMbps: 1, endDate: new Date(evening.getTime() + 2 * 86_400_000) } });
    const paid: any = await InvoiceService.create({ tenantId: tenant._id, customerId: customer._id, received: 500, payment: { paymentMethod: 'CASH', transactionReference: 'T1' }, periodStart: evening, periodEnd: evening, validityDays: 30, renewsPlan: false } as any);
    await Invoice.updateOne({ _id: paid._id }, { $set: { paidAt: new Date(evening.getTime() - 60_000) } });
  });
  afterAll(async () => {
    vi.restoreAllMocks();
    await mongoose.disconnect();
  });

  it('waits for the evening, and tries again when WhatsApp was down', async () => {
    await DailySummary.run(new Date(evening.getTime() - 5 * 3_600_000));
    await DailySummary.run(evening);
    expect(messages).toHaveLength(0);
    expect((await Tenant.findById(tenant._id).lean() as any).dailySummary.lastDay).toBeUndefined();
  });

  it('sends the real figures once a day', async () => {
    connected = true;
    await DailySummary.run(evening);
    await DailySummary.run(new Date(evening.getTime() + 5 * 60_000));
    expect(messages).toHaveLength(1);
    expect(messages[0].text).toContain('₹500 (1)');
    expect(messages[0].text).toMatch(/Plans ending in 3 days: 1/);
  });
});
