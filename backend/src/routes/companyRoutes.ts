import { Company } from '../models/Company.js';
import { Tenant } from '../models/Tenant.js';
import { Brand, BrandError } from '../services/brand.js';
import { MonthlyReport } from '../services/monthlyReport.js';
import { NextFunction, Response, Router } from 'express';
import { authenticateToken } from '../middleware/auth.js';
import { recordAuditLog } from '../middleware/audit.js';
import { AuthenticatedRequest } from '../middleware/tenantIsolation.js';
import { CompanyError, CompanyService } from '../services/companyService.js';
import { TenantSetupError, createOperator } from '../services/tenantSetup.js';
import { buildPrimaryCwmpUrls, resolveTenantCwmpCredentials } from '../utils/cwmpCredentials.js';

/** What a company may do with its own operators. The company always comes from the login, never from the request. */
export const companyRouter = Router();

companyRouter.use(authenticateToken);
companyRouter.use((req: AuthenticatedRequest, res: Response, next: NextFunction) =>
  req.user?.companyId ? next() : res.status(403).json({ success: false, error: 'Only a company admin can open this.' })
);

const run = (work: (req: AuthenticatedRequest, companyId: string) => Promise<Record<string, unknown>>) => async (req: AuthenticatedRequest, res: Response) => {
  try {
    return res.json({ success: true, ...(await work(req, req.user!.companyId!)) });
  } catch (error: any) {
    const known = error instanceof CompanyError || error instanceof TenantSetupError || error instanceof BrandError;
    if (!known) console.error('[Company]', error);
    return res.status(known ? error.status : 500).json({ success: false, error: known ? error.message : 'Something went wrong on the server. Please try again.' });
  }
};
const hostOf = (req: AuthenticatedRequest) =>
  String(req.headers['x-forwarded-host'] || req.headers.host || process.env.ACS_HOST || 'localhost');
const limit = (value: unknown, fallback: number) => {
  if (value === undefined || value === '') return fallback;
  const n = Number(value);
  if (!Number.isFinite(n) || n < 0) throw new CompanyError(400, 'Limits and fees must be numbers, 0 or more.');
  return n;
};
const percent = (value: unknown) => {
  const n = limit(value, 0);
  if (n > 100) throw new CompanyError(400, 'The company share must be between 0 and 100 percent.');
  return n;
};

companyRouter.get('/reports/monthly', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const companyId = req.user!.companyId!;
    const company = await Company.findById(companyId).select('name').lean();
    if (!company) return res.status(404).json({ success: false, error: 'Company not found.' });
    const tenants = await Tenant.find({ companyId }).select('_id').lean();
    return await MonthlyReport.send(res, tenants.map((t) => t._id), req.query, company.name);
  } catch (error: any) {
    return res.status(400).json({ success: false, error: error.message });
  }
});
companyRouter.get('/brand', run(async (_req, companyId) => ({ brand: await Brand.settings('company', companyId) })));
companyRouter.put('/brand', run(async (req, companyId) => {
  await Brand.save('company', companyId, await Brand.check(req.body, companyId));
  return { brand: await Brand.settings('company', companyId) };
}));
companyRouter.get('/operators/:id/brand', run(async (req, companyId) => ({ brand: await Brand.settings('operator', (await CompanyService.operator(companyId, req.params.id))._id) })));
companyRouter.put('/operators/:id/brand', run(async (req, companyId) => {
  const { _id } = await CompanyService.operator(companyId, req.params.id);
  await Brand.save('operator', _id, await Brand.check(req.body, _id));
  return { brand: await Brand.settings('operator', _id) };
}));
companyRouter.get('/overview', run((_req, companyId) => CompanyService.overview(companyId)));

companyRouter.post('/operators', run(async (req, companyId) => {
  await CompanyService.checkRoom(companyId);
  const b = req.body || {};
  if (b.ownerPassword && String(b.ownerPassword).length < 8) throw new CompanyError(400, 'The password must have at least 8 characters.');
  const look = await Brand.check(b.brand);
  const tenant = await createOperator(
    {
      name: b.name, slug: b.slug, owner: b.owner, address: b.address, gstin: b.gstin, ownerPassword: b.ownerPassword,
      companyId, companySharePercent: percent(b.sharePercent),
      plan: { name: 'Company plan', maxCustomers: limit(b.maxCustomers, 1000), maxDevices: limit(b.maxDevices, 1000), maxTechnicians: 20, monthlyFee: limit(b.monthlyFee, 0), billingCycle: 'monthly' },
    },
    req.user!,
    hostOf(req).split(':')[0]
  );
  await Brand.save('operator', tenant._id, look);
  return { operator: { _id: tenant._id, slug: tenant.slug, displayName: tenant.displayName } };
}));

/** What to type into the routers of this operator */
companyRouter.get('/operators/:id/router-setup', run(async (req, companyId) => {
  const tenant = await CompanyService.operator(companyId, req.params.id);
  return { cwmpUrl: buildPrimaryCwmpUrls(hostOf(req), tenant.slug).primaryUrl, ...resolveTenantCwmpCredentials(tenant.slug, tenant.cwmpPassword) };
}));

companyRouter.put('/operators/:id', run(async (req, companyId) => {
  const tenant = await CompanyService.operator(companyId, req.params.id);
  const b = req.body || {};
  const before = { status: tenant.status, plan: { ...tenant.plan }, share: tenant.companySharePercent };
  if (b.name) tenant.name = tenant.displayName = String(b.name).trim().slice(0, 120);
  tenant.plan.maxCustomers = limit(b.maxCustomers, tenant.plan.maxCustomers);
  tenant.plan.maxDevices = limit(b.maxDevices, tenant.plan.maxDevices);
  tenant.plan.monthlyFee = limit(b.monthlyFee, tenant.plan.monthlyFee);
  if (b.sharePercent !== undefined) tenant.companySharePercent = percent(b.sharePercent);
  if (b.status !== undefined && b.status !== tenant.status) {
    if (!['active', 'suspended'].includes(b.status)) throw new CompanyError(400, 'Status must be active or suspended.');
    if (b.status === 'active' && (tenant.status === 'archived' || tenant.suspendedBy === 'platform')) {
      throw new CompanyError(403, 'The platform administrator stopped this operator. Only they can start it again.');
    }
    tenant.status = b.status;
    tenant.suspendedBy = b.status === 'suspended' ? 'company' : undefined;
  }
  await tenant.save();
  await recordAuditLog({
    tenantId: tenant._id, actorId: req.user!.id, actorEmail: req.user!.email, actorRole: 'company_admin', action: 'COMPANY_UPDATED_OPERATOR',
    targetResource: 'Tenant', targetId: tenant._id.toString(), targetIdentifier: tenant.slug, beforeState: before,
    afterState: { status: tenant.status, plan: tenant.plan, share: tenant.companySharePercent }, correlationId: req.correlationId || `co_${Date.now()}`,
  });
  return {};
}));

companyRouter.get('/admins', run(async (_req, companyId) => ({ admins: await CompanyService.admins(companyId) })));
companyRouter.post('/admins', run(async (req, companyId) => ({ admin: await CompanyService.saveAdmin(companyId, req.body || {}, req.user!) })));
