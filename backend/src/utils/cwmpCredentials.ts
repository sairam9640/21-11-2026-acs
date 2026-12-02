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

/**
 * Resolves consistent ACS & CPE Connection Request credentials for a tenant.
 * Uses the tenant slug as both ACS Username & ACS Password per operator convention,
 * and derives alphanumeric tenant-scoped Connection Request credentials pushed by ACS.
 */
export function resolveTenantCwmpCredentials(tenantSlug?: string, tenantCwmpPassword?: string): TenantCwmpCredentials {
  const cleanSlug = normalizeTenantSlug(tenantSlug);
  const acsUsername = cleanSlug || 'acs';
  const acsPassword = (tenantCwmpPassword && tenantCwmpPassword.trim()) || cleanSlug || process.env.CWMP_DEFAULT_PASSWORD || 'cpe_cwmp_pass_2026';
  const connectionRequestUsername = process.env.CWMP_CONN_REQ_USER || (cleanSlug ? `cpe_${cleanSlug}` : 'cpe');
  const connectionRequestPassword = process.env.CWMP_CONN_REQ_PASS || (cleanSlug ? `${cleanSlug}_cpe` : 'cpe_password');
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
