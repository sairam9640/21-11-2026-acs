import crypto from 'crypto';
import bcrypt from 'bcryptjs';
import { recordAuditLog } from '../middleware/audit.js';
import { Tenant, type ITenant } from '../models/Tenant.js';
import { User } from '../models/User.js';
import { newAcsPassword, slugProblem } from './tenantLifecycle.js';

export class TenantSetupError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

/** Makes an operator with its first admin login. Used by the platform owner and by companies. */
export const createOperator = async (
  input: any,
  actor: { id: string; email: string; role: string },
  cleanHost: string
): Promise<ITenant> => {
  const {
    name,
    displayName,
    slug,
    owner,
    plan,
    branding,
    address,
    featureEntitlements,
    timezone,
  } = input;

  if (!name || !slug || !owner?.email) {
    throw new TenantSetupError(400, 'Tenant name, unique slug, and owner email are required.');
  }

  const targetSlug = String(slug).toLowerCase().trim();
  const badSlug = slugProblem(targetSlug);
  if (badSlug) throw new TenantSetupError(400, badSlug);
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(owner.email).trim())) {
    throw new TenantSetupError(400, 'Enter a valid e-mail address for the owner.');
  }
  if (!owner.name || !owner.phone) {
    throw new TenantSetupError(400, "Enter the owner's name and phone number.");
  }
  const existingSlug = await Tenant.findOne({ slug: targetSlug });
  if (existingSlug) {
    throw new TenantSetupError(409, `Slug '${targetSlug}' is already in use.`);
  }

  const computedSubdomain = `${targetSlug}.${cleanHost}`;

  const tenant = await Tenant.create({
    name,
    displayName: displayName || name,
    slug: targetSlug,
    subdomain: computedSubdomain,
    operatorKey: `opk_${crypto.randomBytes(18).toString('base64url')}`,
    cwmpPassword: newAcsPassword(),
    owner,
    plan: plan || {
      name: 'Growth ISP Plan',
      maxCustomers: 5000,
      maxDevices: 5000,
      maxTechnicians: 20,
      monthlyFee: 4999,
      billingCycle: 'monthly',
    },
    branding: branding || {
      logoUrl: '/brand/default-logo.svg',
      primaryColor: '#0284c7',
      secondaryColor: '#0f172a',
      companyName: name,
      supportPhone: owner.phone,
      supportEmail: owner.email,
      portalTitle: `${name} Operations`,
    },
    address,
    gstin: input.gstin ? String(input.gstin).trim() : undefined,
    featureEntitlements: featureEntitlements || {
      tr069Acs: true,
      tr369Usp: true,
      fiberGis: true,
      aiCommandCenter: true,
      technicianDispatch: true,
      customerApp: true,
      whatsappAlerts: true,
      opticalDiagnostics: true,
    },
    timezone: timezone || 'Asia/Kolkata',
    companyId: input.companyId || undefined,
    companySharePercent: input.companySharePercent || 0,
  });

  // Create Initial Operator Admin User for Tenant
  await User.create({
    tenantId: tenant._id,
    email: owner.email.toLowerCase(),
    phone: owner.phone,
    fullName: owner.name,
    role: 'operator_admin',
    permissions: ['CUSTOMER_ALL', 'DEVICE_ALL', 'GIS_ALL', 'AI_ALL', 'TECH_ALL'],
    status: 'active',
    ...(input.ownerPassword ? { passwordHash: await bcrypt.hash(String(input.ownerPassword), 10) } : {}),
  }).catch(async (err) => {
    // An ISP nobody can sign in to would block its web name for good
    await Tenant.deleteOne({ _id: tenant._id });
    throw err;
  });

  await recordAuditLog({
    actorId: actor.id,
    actorEmail: actor.email,
    actorRole: actor.role,
    action: 'TENANT_CREATED',
    targetResource: 'Tenant',
    targetId: tenant._id.toString(),
    targetIdentifier: tenant.slug,
    afterState: tenant.toObject(),
    correlationId: `sa_ten_${Date.now()}`,
  });
  return tenant;
};
