import { Brand } from './brand.js';
import bcrypt from 'bcryptjs';
import { Types } from 'mongoose';
import { recordAuditLog } from '../middleware/audit.js';
import { Company, type ICompany } from '../models/Company.js';
import { Customer } from '../models/Customer.js';
import { Device } from '../models/Device.js';
import { Invoice } from '../models/Invoice.js';
import { opticalLevels } from './opticalLevels.js';
import { NetworkAlarm } from '../models/NetworkAlarm.js';
import { Tenant } from '../models/Tenant.js';
import { Ticket } from '../models/Ticket.js';
import { User } from '../models/User.js';

export class CompanyError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}
type Actor = { id: string; email: string; role: string };

const text = (value: unknown, max = 120) => String(value ?? '').trim().slice(0, max);
const amount = (value: unknown, label: string): number => {
  const n = Number(value || 0);
  if (!Number.isFinite(n) || n < 0) throw new CompanyError(400, `${label} must be a number, 0 or more.`);
  return n;
};
const audit = (actor: Actor, action: string, id: string, name: string, afterState?: any) =>
  recordAuditLog({
    actorId: actor.id, actorEmail: actor.email, actorRole: actor.role, action, targetResource: 'Company', targetId: id, targetIdentifier: name, afterState,
    correlationId: `company_${Date.now()}`,
  });

/** First moment of this month in India */
const monthStart = (): Date => {
  const india = new Date(Date.now() + 5.5 * 3600_000);
  return new Date(Date.UTC(india.getUTCFullYear(), india.getUTCMonth(), 1) - 5.5 * 3600_000);
};

const countBy = async (model: any, match: any, sum: any = 1): Promise<Map<string, number>> => {
  const rows = await model.aggregate([{ $match: match }, { $group: { _id: '$tenantId', n: { $sum: sum } } }]);
  return new Map(rows.map((r: any) => [String(r._id), r.n]));
};

/** Online routers whose signal is under the operator's own "weak" limit */
const weakRouters = async (ids: Types.ObjectId[]): Promise<Map<string, number>> => {
  const counts = await Promise.all(ids.map(async (id) => {
    const { warningDbm } = await opticalLevels(id);
    return [String(id), await Device.countDocuments({ tenantId: id, status: 'online', currentRxPowerDbm: { $lt: warningDbm, $gt: -50 } })] as [string, number];
  }));
  return new Map(counts);
};

const find = async (id: string): Promise<ICompany> => {
  const company = Types.ObjectId.isValid(id) ? await Company.findById(id) : null;
  if (!company) throw new CompanyError(404, 'Company not found.');
  return company;
};

/** Open complaints, routers with weak signal and open network alarms per operator */
export const issuesOf = async (ids: Types.ObjectId[]) => {
  const mine = { tenantId: { $in: ids } };
  const [complaints, alarms, weak] = await Promise.all([
    countBy(Ticket, { ...mine, status: { $in: ['open', 'assigned', 'in_progress', 'pending_customer'] } }),
    countBy(NetworkAlarm, { ...mine, status: 'open' }),
    weakRouters(ids),
  ]);
  return (id: unknown) => {
    const n = (map: Map<string, number>) => map.get(String(id)) || 0;
    return { complaints: n(complaints), alarms: n(alarms), weakSignal: n(weak), issues: n(complaints) + n(alarms) + n(weak) };
  };
};

export class CompanyService {
  /** Figures of each operator, read together so many operators do not mean many queries. */
  static async operators(filter: Record<string, unknown>) {
    const tenants = await Tenant.find(filter).sort({ displayName: 1 }).lean();
    const mine = { tenantId: { $in: tenants.map((t) => t._id) } };
    const [customers, active, routers, online, collected, unpaid, alarms, complaints, weakSignal] = await Promise.all([
      countBy(Customer, mine),
      countBy(Customer, { ...mine, status: 'active' }),
      countBy(Device, mine),
      countBy(Device, { ...mine, status: 'online' }),
      countBy(Invoice, { ...mine, status: 'PAID', paidAt: { $gte: monthStart() } }, '$totalPayable'),
      countBy(Invoice, { ...mine, status: { $in: ['ISSUED', 'PENDING'] } }, '$totalPayable'),
      countBy(NetworkAlarm, { ...mine, status: 'open' }),
      countBy(Ticket, { ...mine, status: { $in: ['open', 'assigned', 'in_progress', 'pending_customer'] } }),
      weakRouters(tenants.map((t) => t._id)),
    ]);
    return tenants.map((t: any) => {
      const n = (map: Map<string, number>) => map.get(String(t._id)) || 0;
      return {
        _id: t._id,
        name: t.name,
        displayName: t.displayName || t.name,
        slug: t.slug,
        companyId: t.companyId,
        branding: t.branding,
        status: t.status,
        suspendedBy: t.suspendedBy,
        owner: t.owner,
        city: t.address?.city,
        limits: { customers: t.plan?.maxCustomers || 0, devices: t.plan?.maxDevices || 0 },
        monthlyFee: t.plan?.monthlyFee || 0,
        sharePercent: t.companySharePercent || 0,
        customers: n(customers),
        activeCustomers: n(active),
        routers: n(routers),
        online: n(online),
        offline: Math.max(0, n(routers) - n(online)),
        complaints: n(complaints),
        weakSignal: n(weakSignal),
        issues: n(complaints) + n(weakSignal) + n(alarms),
        collected: n(collected),
        companyShare: Math.round(n(collected) * (t.companySharePercent || 0)) / 100,
        unpaid: n(unpaid),
        alarms: n(alarms),
      };
    });
  }

  static async overview(companyId: string) {
    const company = await find(companyId);
    const operators = await this.operators({ companyId: company._id });
    const total = (key: 'customers' | 'activeCustomers' | 'routers' | 'online' | 'collected' | 'companyShare' | 'unpaid' | 'alarms' | 'offline' | 'complaints' | 'weakSignal' | 'issues') =>
      operators.reduce((sum, o) => sum + o[key], 0);
    return {
      company,
      operators,
      totals: {
        operators: operators.length, customers: total('customers'), activeCustomers: total('activeCustomers'), routers: total('routers'), online: total('online'), offline: total('offline'),
        complaints: total('complaints'), weakSignal: total('weakSignal'), issues: total('issues'),
        collected: total('collected'), companyShare: total('companyShare'), unpaid: total('unpaid'), alarms: total('alarms'),
      },
    };
  }

  static async list() {
    const [companies, operators] = await Promise.all([Company.find().sort({ name: 1 }).lean(), this.operators({ companyId: { $ne: null } })]);
    return companies.map((c) => {
      const mine = operators.filter((o) => String(o.companyId) === String(c._id));
      const sum = (key: 'customers' | 'routers' | 'online' | 'collected') => mine.reduce((n, o) => n + o[key], 0);
      return { ...c, stats: { operators: mine.length, customers: sum('customers'), routers: sum('routers'), online: sum('online'), collected: sum('collected') } };
    });
  }

  static async save(id: string | undefined, input: any, actor: Actor) {
    const company = id ? await find(id) : new Company();
    if (!id || input.name !== undefined) company.name = text(input.name);
    if (!company.name) throw new CompanyError(400, 'Enter the company name.');
    if (input.contact) company.contact = { name: text(input.contact.name), phone: text(input.contact.phone, 20), email: text(input.contact.email).toLowerCase() };
    for (const key of ['city', 'gstin'] as const) if (input[key] !== undefined) company[key] = text(input[key], 60);
    if (input.note !== undefined) company.note = text(input.note, 500);
    if (input.limits) {
      company.limits = {
        operators: amount(input.limits.operators, 'The operator limit'),
        customers: amount(input.limits.customers, 'The customer limit'),
        devices: amount(input.limits.devices, 'The router limit'),
      };
    }
    if (input.monthlyFee !== undefined) company.monthlyFee = amount(input.monthlyFee, 'The monthly fee');
    if (input.status !== undefined) {
      if (!['active', 'suspended'].includes(input.status)) throw new CompanyError(400, 'Status must be active or suspended.');
      company.status = input.status;
    }
    const look = await Brand.check(input.brand, company._id);
    try {
      await company.save();
    } catch (err: any) {
      if (err.code === 11000) throw new CompanyError(409, 'There is already a company with this name.');
      throw err;
    }
    if (!id && input.admin) {
      try {
        await this.saveAdmin(String(company._id), input.admin, actor);
      } catch (err) {
        // A company nobody can open would only block its name
        await Company.deleteOne({ _id: company._id });
        throw err;
      }
    }
    await Brand.save('company', company._id, look);
    await audit(actor, id ? 'COMPANY_UPDATED' : 'COMPANY_CREATED', String(company._id), company.name, company.toObject());
    return company;
  }

  static async remove(id: string, actor: Actor) {
    const company = await find(id);
    const operators = await Tenant.countDocuments({ companyId: company._id });
    if (operators) throw new CompanyError(409, `${operators} operators belong to this company. Move them first.`);
    await User.deleteMany({ role: 'company_admin', companyId: company._id });
    await company.deleteOne();
    await Brand.forget(company._id);
    await audit(actor, 'COMPANY_DELETED', id, company.name);
  }

  static async moveOperator(tenantId: string, companyId: string | null, actor: Actor) {
    const tenant = Types.ObjectId.isValid(tenantId) ? await Tenant.findById(tenantId) : null;
    if (!tenant) throw new CompanyError(404, 'Operator not found.');
    if (companyId && String(tenant.companyId) !== companyId) await this.checkRoom(companyId);
    tenant.companyId = companyId ? new Types.ObjectId(companyId) : undefined;
    // The share was agreed with the old company
    tenant.companySharePercent = 0;
    await tenant.save();
    await audit(actor, 'OPERATOR_MOVED_TO_COMPANY', companyId || 'platform', tenant.slug, { tenantId, companyId });
  }

  static async checkRoom(companyId: string) {
    const company = await find(companyId);
    const max = company.limits?.operators || 0;
    if (max && (await Tenant.countDocuments({ companyId: company._id })) >= max) {
      throw new CompanyError(409, `This company may have ${max} operators. Ask the platform administrator to raise the limit.`);
    }
  }

  /** An operator of this company; anything else is "not found" */
  static async operator(companyId: string, tenantId: string) {
    const tenant = Types.ObjectId.isValid(tenantId) ? await Tenant.findOne({ _id: tenantId, companyId }) : null;
    if (!tenant) throw new CompanyError(404, 'Operator not found.');
    return tenant;
  }

  static admins(companyId: string) {
    return User.find({ role: 'company_admin', companyId }).select('fullName email phone status lastLoginAt').sort({ fullName: 1 }).lean();
  }

  static async saveAdmin(companyId: string, input: any, actor: Actor) {
    const company = await find(companyId);
    const user = input._id
      ? await User.findOne({ _id: String(input._id), role: 'company_admin', companyId: company._id })
      : new User({ role: 'company_admin', companyId: company._id, permissions: [], status: 'active' });
    if (!user) throw new CompanyError(404, 'Login not found.');
    user.fullName = text(input.fullName) || user.fullName;
    user.email = text(input.email).toLowerCase() || user.email;
    user.phone = text(input.phone, 20) || user.phone;
    if (!user.fullName || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(user.email || '') || String(user.phone || '').replace(/\D/g, '').length < 10) {
      throw new CompanyError(400, 'Enter the name, a correct e-mail address and a 10-digit mobile number of the company admin.');
    }
    // These people sign in by e-mail or mobile alone, so neither may belong to two of them
    const digits = user.phone.replace(/\D/g, '').slice(-10);
    if (await User.exists({ _id: { $ne: user._id }, role: { $in: ['super_admin', 'company_admin'] }, $or: [{ email: user.email }, { phone: new RegExp(`${digits}$`) }] })) {
      throw new CompanyError(409, 'Another platform or company admin already uses this e-mail address or mobile number.');
    }
    if (input.password) {
      if (String(input.password).length < 8) throw new CompanyError(400, 'The password must have at least 8 characters.');
      user.passwordHash = await bcrypt.hash(String(input.password), 10);
    }
    if (input.status && input.status !== user.status) {
      if (!['active', 'inactive'].includes(input.status)) throw new CompanyError(400, 'Unknown status.');
      if (input.status === 'inactive' && String(user._id) === actor.id) throw new CompanyError(409, 'You cannot block your own login.');
      user.status = input.status;
    }
    await user.save();
    await audit(actor, 'COMPANY_ADMIN_SAVED', companyId, user.email, { status: user.status });
    return { _id: user._id, fullName: user.fullName, email: user.email, phone: user.phone, status: user.status };
  }
}
