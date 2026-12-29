import { promises as dns } from 'dns';
import { isIPv4 } from 'net';
import { domainToASCII } from 'url';
import { Types } from 'mongoose';
import { BrandLogo } from '../models/BrandLogo.js';
import { Company } from '../models/Company.js';
import { Tenant } from '../models/Tenant.js';

export class BrandError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

type Kind = 'operator' | 'company';
interface Changes { domain?: string; color?: string; logo?: { type: string; data: Buffer } | null }

/** Colours every operator starts with: nobody chose them */
const UNCHOSEN = ['#2563eb', '#0284c7'];
const LOGO_BYTES = 200_000;
const bare = (host: unknown) => String(host || '').split(',')[0].trim().toLowerCase().replace(/:\d+$/, '').replace(/\.$/, '');
const hostOf = (address: string | undefined) => bare(String(address || '').trim().replace(/^[a-z]+:\/\//i, '').split('/')[0]);
const within = (promise: Promise<string[]>) => Promise.race([promise, new Promise<string[]>((r) => setTimeout(() => r([]), 4000).unref())]).catch(() => []);
const isPrivate = (ip: string) => /^(10\.|127\.|192\.168\.|169\.254\.|172\.(1[6-9]|2\d|3[01])\.|100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\.)/.test(ip);

/** Own name, logo, colour and web address of an operator or a company. */
export class Brand {
  static host = bare;

  /** Addresses of the platform itself; no operator or company may take these. */
  static platformHosts(): string[] {
    return [process.env.APP_URL, process.env.ACS_HOST, process.env.BASE_DOMAIN, process.env.EVOLUTION_PUBLIC_URL, ...(process.env.CORS_ORIGIN || '').split(',')].map(hostOf).filter(Boolean);
  }

  /** Looks at everything before anything is saved */
  static async check(input: any, owner?: unknown): Promise<Changes> {
    const out: Changes = {};
    if (input?.domain !== undefined) out.domain = await this.freeDomain(input.domain, owner);
    if (input?.color !== undefined) {
      if (input.color && !/^#[0-9a-f]{6}$/i.test(input.color)) throw new BrandError(400, 'Choose a colour from the list.');
      out.color = String(input.color || '').toLowerCase();
    }
    if (input?.logo !== undefined) out.logo = input.logo ? this.picture(String(input.logo)) : null;
    return out;
  }

  private static async freeDomain(value: unknown, owner?: unknown): Promise<string> {
    const typed = String(value || '').trim().toLowerCase().replace(/^https?:\/\//, '').split('/')[0];
    if (!typed) return '';
    const domain = domainToASCII(typed);
    if (domain.length > 253 || !/^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z][a-z0-9-]{0,61}[a-z0-9]$/.test(domain)) {
      throw new BrandError(400, 'Enter only the web address, for example portal.mybroadband.com');
    }
    if (this.platformHosts().some((h) => h === domain || domain.endsWith(`.${h}`))) throw new BrandError(409, 'This address belongs to the platform. Enter your own.');
    const other = owner ? { _id: { $ne: owner } } : {};
    if ((await Tenant.exists({ ...other, $or: [{ customDomain: domain }, { subdomain: domain }] } as any)) || (await Company.exists({ ...other, domain } as any))) {
      throw new BrandError(409, 'Another operator or company already uses this web address.');
    }
    return domain;
  }

  private static picture(text: string) {
    const found = text.length < LOGO_BYTES * 1.4 && text.match(/^data:(image\/(?:png|jpeg|webp));base64,([A-Za-z0-9+/]+=*)$/);
    const data = found ? Buffer.from(found[2], 'base64') : Buffer.alloc(0);
    const real = ({
      'image/png': data.subarray(0, 4).toString('hex') === '89504e47',
      'image/jpeg': data.subarray(0, 3).toString('hex') === 'ffd8ff',
      'image/webp': data.subarray(8, 12).toString('latin1') === 'WEBP',
    } as Record<string, boolean>)[found ? found[1] : ''];
    if (!found || !real || data.length > LOGO_BYTES) throw new BrandError(400, 'This logo cannot be used. Choose a PNG or JPG picture.');
    return { type: found[1], data };
  }

  static async save(kind: Kind, id: Types.ObjectId | string, changes: Changes): Promise<void> {
    const at = kind === 'operator' ? { domain: 'customDomain', color: 'branding.primaryColor', logo: 'branding.logoUrl' } : { domain: 'domain', color: 'brand.color', logo: 'brand.logoUrl' };
    const $set: Record<string, unknown> = {};
    const $unset: Record<string, 1> = {};
    const put = (key: string, value: unknown) => { if (value) $set[key] = value; else $unset[key] = 1; };
    const Model: any = kind === 'operator' ? Tenant : Company;
    if (changes.domain !== undefined) {
      const now: any = await Model.findById(id).select(at.domain).lean();
      if ((now?.[at.domain] || '') !== changes.domain) {
        put(at.domain, changes.domain);
        // Links are sent with this address only after it was seen working
        $unset.domainReady = 1;
      }
    }
    if (changes.color !== undefined) put(at.color, changes.color);
    if (changes.logo) {
      await BrandLogo.updateOne({ owner: id }, { $set: changes.logo }, { upsert: true });
      put(at.logo, `/api/v1/public/logo/${id}?v=${Date.now()}`);
    } else if (changes.logo === null) {
      await BrandLogo.deleteOne({ owner: id });
      put(at.logo, '');
    }
    if (!Object.keys($set).length && !Object.keys($unset).length) return;
    try {
      await Model.updateOne({ _id: id }, { ...(Object.keys($set).length ? { $set } : {}), ...(Object.keys($unset).length ? { $unset } : {}) });
    } catch (error: any) {
      if (error.code === 11000) throw new BrandError(409, 'Another operator or company already uses this web address.');
      throw error;
    }
  }

  /** What the owner sees: the brand, and what to enter where the domain was bought */
  static async settings(kind: Kind, id: Types.ObjectId | string) {
    const doc: any = kind === 'operator' ? await Tenant.findById(id).select('customDomain domainReady branding').lean() : await Company.findById(id).select('domain domainReady brand').lean();
    if (!doc) throw new BrandError(404, 'Not found.');
    const domain = (kind === 'operator' ? doc.customDomain : doc.domain) || '';
    const own = this.look(kind === 'operator' ? { logoUrl: doc.branding?.logoUrl, color: doc.branding?.primaryColor } : doc.brand);
    const [address, pointsTo] = await Promise.all([this.serverAddress(), domain ? within(dns.resolve4(domain)) : Promise.resolve<string[]>([])]);
    return {
      domain,
      ...own,
      dns: { type: 'A', name: domain, value: address },
      pointsTo,
      pointsHere: Boolean(address && pointsTo.includes(address)),
      working: Boolean(domain && doc.domainReady),
    };
  }

  /** The address of this server on the internet; empty when it is not known */
  static async serverAddress(): Promise<string> {
    const set = String(process.env.PUBLIC_IP || '').trim();
    if (isIPv4(set)) return set;
    const host = hostOf(process.env.ACS_HOST) || hostOf(process.env.APP_URL);
    const found = isIPv4(host) ? [host] : host.includes('.') ? await within(dns.resolve4(host)) : [];
    return found.find((ip) => !isPrivate(ip)) || '';
  }

  private static look(b: { logoUrl?: string; color?: string } | undefined) {
    return {
      logoUrl: b?.logoUrl?.startsWith('/api/v1/public/logo/') ? b.logoUrl : '',
      color: b?.color && !UNCHOSEN.includes(b.color.toLowerCase()) ? b.color : '',
    };
  }

  /** What anyone may see on the sign-in page. An operator without its own logo shows the one of its company. */
  static async of(who: { slug?: string; companyId?: string; host?: string; secure?: boolean }) {
    const fields = 'name displayName slug status companyId customDomain domainReady branding';
    let tenant: any = null;
    let company: any = null;
    const host = bare(who.host);
    const byHost = Boolean(!who.slug && !who.companyId && host);
    if (who.slug) tenant = await Tenant.findOne({ slug: String(who.slug).toLowerCase() }).select(fields).lean();
    else if (who.companyId) company = Types.ObjectId.isValid(who.companyId) ? await Company.findById(who.companyId).lean() : null;
    else if (host) {
      tenant = await Tenant.findOne({ customDomain: host }).select(fields).lean();
      company = tenant ? null : await Company.findOne({ domain: host }).lean();
    }
    const found = tenant || company;
    if (!found) return null;
    if (byHost && who.secure && !found.domainReady) await ((tenant ? Tenant : Company) as any).updateOne({ _id: found._id }, { $set: { domainReady: true } } as any);
    const above = tenant?.companyId ? await Company.findById(tenant.companyId).lean() : null;
    const own = tenant ? this.look({ logoUrl: tenant.branding?.logoUrl, color: tenant.branding?.primaryColor }) : this.look(company.brand);
    const over = this.look((above as any)?.brand);
    return {
      kind: tenant ? 'operator' : 'company',
      ...(tenant ? { slug: tenant.slug } : {}),
      name: tenant ? tenant.displayName || tenant.name : company.name,
      logoUrl: own.logoUrl || over.logoUrl,
      color: own.color || over.color,
    };
  }

  /** Certificates are only asked for addresses that someone here registered */
  static async knows(domain: unknown): Promise<boolean> {
    const host = bare(domain);
    if (!host) return false;
    if (this.platformHosts().includes(host)) return true;
    return Boolean((await Tenant.exists({ customDomain: host, status: { $ne: 'archived' } })) || (await Company.exists({ domain: host })));
  }

  /** Start of the links sent to customers of this operator */
  static async linkBase(tenant: any): Promise<string> {
    if (tenant?.customDomain && tenant.domainReady) return `https://${tenant.customDomain}`;
    if (tenant?.companyId) {
      const company: any = await Company.findById(tenant.companyId).select('domain domainReady').lean();
      if (company?.domain && company.domainReady) return `https://${company.domain}`;
    }
    return String(process.env.APP_URL || '').trim().replace(/\/+$/, '');
  }

  static async forget(id: unknown): Promise<void> {
    await BrandLogo.deleteOne({ owner: id });
  }
}
