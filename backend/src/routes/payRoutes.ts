import { NextFunction, Request, Response, Router } from 'express';
import { Customer } from '../models/Customer.js';
import { Invoice } from '../models/Invoice.js';
import { PaymentLink } from '../models/PaymentLink.js';
import { Tenant } from '../models/Tenant.js';
import { CheckoutService } from '../services/checkoutService.js';
import { InvoiceService, sendInvoiceFile } from '../services/invoiceService.js';

/** The page behind a payment link. Whoever has the link can see the bill and pay it, and nothing else. */
export const payRouter = Router();

const calls = new Map<string, { count: number; until: number }>();
payRouter.use((req: Request, res: Response, next: NextFunction) => {
  const now = Date.now();
  const key = req.ip || 'unknown';
  let entry = calls.get(key);
  if (!entry || entry.until < now) {
    if (calls.size > 5000) for (const [k, v] of calls) if (v.until < now) calls.delete(k);
    entry = { count: 0, until: now + 60_000 };
    calls.set(key, entry);
  }
  entry.count += 1;
  if (entry.count > 60) return res.status(429).json({ success: false, error: 'Too many tries. Please wait a minute.' });
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Referrer-Policy', 'no-referrer');
  return next();
});

const open = async (token: string) => {
  if (!/^[\w-]{24}$/.test(token)) return null;
  const link = await PaymentLink.findOne({ token, expiresAt: { $gt: new Date() } });
  if (!link) return null;
  const [tenant, customer] = await Promise.all([
    Tenant.findOne({ _id: link.tenantId, status: { $in: ['active', 'trial'] } }).lean(),
    Customer.findOne({ _id: link.customerId, tenantId: link.tenantId }),
  ]);
  return tenant && customer ? { link, tenant, customer } : null;
};
type Found = NonNullable<Awaited<ReturnType<typeof open>>>;

const route = (work: (found: Found, req: Request, res: Response) => Promise<unknown>) => async (req: Request, res: Response) => {
  try {
    const found = await open(req.params.token);
    if (!found) return res.status(404).json({ success: false, error: 'This payment link is not valid any more. Ask your internet provider for a new one.' });
    return await work(found, req, res);
  } catch (error: any) {
    return res.status(error.statusCode || 400).json({ success: false, error: error.message });
  }
};

payRouter.get('/:token', route(async ({ link, tenant, customer }, _req, res) => {
  if (!link.openedAt) await PaymentLink.updateOne({ _id: link._id }, { $set: { openedAt: new Date() } });
  const { seller } = InvoiceService.parties(tenant, customer);
  return res.json({
    success: true,
    provider: { name: seller.name, phone: seller.phone, color: tenant.branding?.primaryColor },
    customer: { firstName: String(customer.fullName || '').trim().split(/\s+/)[0], account: `•••${String(customer.accountNumber || '').slice(-4)}` },
    plan: customer.servicePlan?.name || '',
    gateways: await CheckoutService.methods(tenant._id),
    ...(await CheckoutService.toPay(customer)),
  });
}));

payRouter.post('/:token/start', route(async ({ customer }, req, res) => {
  const order: any = await CheckoutService.start(customer, req.body?.gateway, req.body?.invoiceId);
  // The link may have been passed on: no email or full name to whoever opens it
  if (order.gatewayData) delete order.gatewayData.customer;
  return res.json(order);
}));
payRouter.post('/:token/reference', route(async ({ customer }, req, res) => res.json(await CheckoutService.reference(customer, req.body?.transactionId, req.body?.reference))));
payRouter.post('/:token/check', route(async ({ customer }, req, res) => res.json(await CheckoutService.check(customer, req.body?.transactionId))));

payRouter.get('/:token/invoices/:id', route(async ({ customer, tenant }, req, res) => {
  const invoice = await Invoice.findOne({ tenantId: tenant._id, customerId: customer._id, invoiceId: req.params.id });
  if (!invoice) return res.status(404).json({ success: false, error: 'Invoice not found' });
  return sendInvoiceFile(res, invoice, 'pdf');
}));
