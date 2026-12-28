import crypto from 'crypto';

export interface TenantCwmpCredentials {
  tenantSlug: string;
  acsUsername: string;
  acsPassword: string;
  connectionRequestUsername: string;
  connectionRequestPassword: string;
  periodicInformIntervalSeconds: number;
}

export interface CwmpUrlSet {
  primaryUrl: string;
  cwmpPathUrl: string;
  port7547Url: string;
  port80Url: string;
  port9090Url: string;
  subdomainUrl: string;
}

/**
 * Normalizes a tenant slug for deterministic TR-069 credential generation.
 */
export function normalizeTenantSlug(tenantSlug?: string): string {
  const clean = (tenantSlug || '').trim().toLowerCase().replace(/[^a-z0-9_-]/g, '');
  if (!clean || clean === 'default' || clean === 'global' || clean === 'quarantine_pending') {
    return '';
  }
  return clean;
}

function deriveTenantSecret(purpose: string, cleanSlug: string): string {
  if (!process.env.JWT_SECRET && process.env.NODE_ENV === 'production') throw new Error('FATAL: JWT_SECRET must be set in production.');
  const key = (process.env.JWT_SECRET || 'ai-isp-os-dev-only-secret-key-2026').trim();
  return crypto.createHmac('sha256', key).update(`${purpose}:${cleanSlug}`).digest('hex').slice(0, 16);
}

export function deriveTenantCwmpPassword(cleanSlug: string): string {
  return cleanSlug ? `cwmp_${deriveTenantSecret('tr069-acs', cleanSlug)}` : '';
}

/** Guessable value older releases wrote to routers. Only ever tried outbound, never handed out again. */
export function legacyConnectionRequestPassword(tenantSlug?: string): string {
  const cleanSlug = normalizeTenantSlug(tenantSlug);
  return cleanSlug ? `${cleanSlug}_cpe` : '';
}

/**
 * Resolves consistent ACS & CPE Connection Request credentials for a tenant.
 * Uses explicit tenant CWMP password, configured CWMP_DEFAULT_PASSWORD, or a cryptographic
 * per-tenant HMAC secret (never raw tenant slug or username).
 */
export function resolveTenantCwmpCredentials(tenantSlug?: string, tenantCwmpPassword?: string): TenantCwmpCredentials {
  const cleanSlug = normalizeTenantSlug(tenantSlug);
  const acsUsername = cleanSlug || 'acs';
  const envDefaultPass = (process.env.CWMP_DEFAULT_PASSWORD || '').trim();
  const acsPassword =
    (tenantCwmpPassword && tenantCwmpPassword.trim()) ||
    envDefaultPass ||
    (cleanSlug ? deriveTenantCwmpPassword(cleanSlug) : '') ||
    'cpe_cwmp_pass_2026';
  const connectionRequestUsername = process.env.CWMP_CONN_REQ_USER || (cleanSlug ? `cpe_${cleanSlug}` : 'cpe');
  const connectionRequestPassword = process.env.CWMP_CONN_REQ_PASS || `crq_${deriveTenantSecret('tr069-connreq', cleanSlug)}`;
  const envInterval = parseInt(process.env.CWMP_RECOMMENDED_INFORM_INTERVAL || '300', 10);
  const periodicInformIntervalSeconds = Number.isFinite(envInterval) ? Math.max(60, envInterval) : 300;

  return {
    tenantSlug: cleanSlug,
    acsUsername,
    acsPassword,
    connectionRequestUsername,
    connectionRequestPassword,
    periodicInformIntervalSeconds,
  };
}

/**
 * Builds unified TR-069 CWMP ACS URLs, avoiding invalid subdomain URLs on bare IP hosts.
 */
export function buildPrimaryCwmpUrls(rawHost?: string, tenantSlug?: string): CwmpUrlSet {
  const host = (rawHost || process.env.ACS_HOST || 'localhost').split(':')[0].trim() || 'localhost';
  const cleanSlug = normalizeTenantSlug(tenantSlug);
  const pathSuffix = cleanSlug ? `/tr069/${cleanSlug}` : '/tr069';

  const cwmpPort = parseInt(process.env.CWMP_PORT || '7547', 10) || 7547;
  const cwmpAltPort = parseInt(process.env.CWMP_ALT_PORT || '9090', 10) || 9090;
  const port7547Url = `http://${host}:${cwmpPort}${pathSuffix}`;
  const port80Url = `http://${host}${pathSuffix}`;
  const port9090Url = `http://${host}:${cwmpAltPort}${pathSuffix}`;
  const isIpOrLocalhost =
    /^(\d{1,3}\.){3}\d{1,3}$/.test(host) ||
    host === 'localhost' ||
    host.includes(':');

  const subdomainUrl = (!isIpOrLocalhost && cleanSlug)
    ? `http://${cleanSlug}.${host}:${cwmpPort}`
    : port7547Url;

  // Exposes port 9090 (ISP block bypass), port 7547 (TR-069 standard), and port 80 (/tr069 HTTP)
  return {
    primaryUrl: port80Url,
    cwmpPathUrl: port80Url,
    port7547Url,
    port80Url,
    port9090Url,
    subdomainUrl: isIpOrLocalhost ? port80Url : subdomainUrl,
  };
}
