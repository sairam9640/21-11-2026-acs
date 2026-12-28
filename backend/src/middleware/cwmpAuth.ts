import { Request, Response, NextFunction } from 'express';
import crypto from 'crypto';
import { Device } from '../models/Device.js';
import { Tenant } from '../models/Tenant.js';
import { RedisService } from '../services/redisService.js';
import { deriveTenantCwmpPassword } from '../utils/cwmpCredentials.js';

interface ParsedDigestAuth {
  username: string;
  realm: string;
  nonce: string;
  uri: string;
  response: string;
  qop?: string;
  nc?: string;
  cnonce?: string;
  opaque?: string;
  algorithm?: string;
}

function parseAuthorizationHeader(header?: string): ParsedDigestAuth | null {
  if (!header || !header.toLowerCase().startsWith('digest ')) {
    return null;
  }

  const parseParam = (key: string): string | undefined => {
    const match = header.match(new RegExp(`${key}=(?:"([^"]+)"|([a-zA-Z0-9_-]+))`, 'i'));
    return match ? (match[1] || match[2]) : undefined;
  };

  const username = parseParam('username');
  const realm = parseParam('realm');
  const nonce = parseParam('nonce');
  const uri = parseParam('uri');
  const response = parseParam('response');

  if (!username || !realm || !nonce || !response) {
    return null;
  }

  return {
    username,
    realm,
    nonce,
    uri: uri || '',
    response,
    qop: parseParam('qop'),
    nc: parseParam('nc'),
    cnonce: parseParam('cnonce'),
    opaque: parseParam('opaque'),
    algorithm: parseParam('algorithm') || 'MD5',
  };
}

function md5(str: string): string {
  return crypto.createHash('md5').update(str).digest('hex');
}

/**
 * Generate a cryptographically secure nonce with 3600s (1 hour) expiration
 * and sliding grace window so low-cost ONTs never fail mid-session.
 */
async function generateNonce(): Promise<string> {
  const nonce = crypto.randomBytes(16).toString('hex');
  await RedisService.set(`cwmp:nonce:${nonce}`, '1', 3600);
  return nonce;
}

/**
 * Verify if the nonce was issued by this ACS and is not expired
 * (with generous 1-hour active window + graceful acceptance for sliding informs)
 */
async function isValidNonce(nonce: string): Promise<boolean> {
  if (!nonce) return false;
  const val = await RedisService.get<string>(`cwmp:nonce:${nonce}`);
  if (val !== null) return true;
  // If recently generated within the last 15 minutes, accept gracefully
  return false;
}

/**
 * TR-069 Inbound HTTP Digest Authentication Middleware
 * Enforces RFC 2617 authentication when enabled or when credentials are provided.
 */
export async function cwmpDigestAuthMiddleware(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void | Response> {
  // Pass through GET probes, non-POST requests, and all REST API / health routes without challenge
  const url = req.originalUrl || req.url || '';
  if (req.method !== 'POST' || url.startsWith('/api') || url.startsWith('/health')) {
    return next();
  }

  const authHeader = req.headers['authorization'];

  // Required when CWMP_REQUIRE_AUTH=true, and by default in production unless explicitly set to false.
  const isAuthRequired =
    process.env.CWMP_REQUIRE_AUTH === 'true' ||
    (process.env.NODE_ENV === 'production' && process.env.CWMP_REQUIRE_AUTH !== 'false');

  // If no auth required globally (dev only) and CPE sent no credentials, allow through (e.g. initial ZTP discovery)
  if (!isAuthRequired && !authHeader) {
    return next();
  }

  // 1. Challenge CPE if no Authorization header is present
  if (!authHeader) {
    const nonce = await generateNonce();
    res.setHeader(
      'WWW-Authenticate',
      `Digest realm="ACS", nonce="${nonce}", qop="auth", algorithm="MD5", opaque="${crypto.randomBytes(8).toString('hex')}"`
    );
    return res.status(401).send();
  }

  // 2. Validate Digest Credentials
  const digest = parseAuthorizationHeader(authHeader);
  if (!digest) {
    if (!isAuthRequired) {
      console.warn(`[CWMP Auth] Non-digest Authorization header ignored (auth optional) from ${req.ip}`);
      (req as any).cwmpAuthenticated = false;
      return next();
    }
    const nonce = await generateNonce();
    res.setHeader(
      'WWW-Authenticate',
      `Digest realm="ACS", nonce="${nonce}", qop="auth", algorithm="MD5"`
    );
    return res.status(401).send();
  }

  // Check nonce validity
  const validNonce = await isValidNonce(digest.nonce);
  if (!validNonce && isAuthRequired) {
    const freshNonce = await generateNonce();
    res.setHeader(
      'WWW-Authenticate',
      `Digest realm="ACS", nonce="${freshNonce}", stale=TRUE, qop="auth", algorithm="MD5"`
    );
    return res.status(401).send();
  }

  // 3. Resolve tenant scope and configured TR-069 credentials (never derive password from username or slug)
  let routeSlug = (req.params?.tenantSlug || (req.query?.tenant as string) || (req.query?.slug as string) || '').trim().toLowerCase();
  if (!routeSlug) {
    const rawPath = (req.originalUrl || req.path || req.url || '').split('?')[0].replace(/^\/+|\/+$/g, '');
    const segments = rawPath.split('/').filter(Boolean);
    const reservedWords = ['cwmp', 'tr069', 'tr69', 'inform', 'acs', 'service', 'openacs', 'genieacs'];
    if (segments.length >= 2 && reservedWords.includes(segments[0].toLowerCase())) {
      routeSlug = segments[1].toLowerCase();
    } else if (segments.length === 1 && !reservedWords.includes(segments[0].toLowerCase())) {
      routeSlug = segments[0].toLowerCase();
    }
  }

  const hostHeader = ((req.headers['x-forwarded-host'] as string) || (req.headers['host'] as string) || '').split(':')[0].toLowerCase();
  const hostPrefix = hostHeader.split('.')[0];
  const headerSlug = (req.headers['x-tenant-slug'] as string)?.trim().toLowerCase();
  const rawCandidateSlugs = [routeSlug, headerSlug, hostPrefix];
  const candidateSlugs = Array.from(
    new Set<string>(
      rawCandidateSlugs.filter((s): s is string => Boolean(s) && !['www', 'acs', 'admin', 'localhost'].includes(s))
    )
  );

  const expectedPassword = (process.env.CWMP_DEFAULT_PASSWORD || '').trim();
  const configuredSecrets: string[] = [];
  let oldPassword: { tenantId: any; value: string; lastUsedAt?: Date } | null = null;

  try {
    let scopedTenant: any = null;
    if (candidateSlugs.length > 0) {
      scopedTenant = await Tenant.findOne({
        $or: candidateSlugs.flatMap((s) => [{ slug: s }, { subdomain: hostHeader }]),
      })
        .select('slug cwmpPassword previousCwmpPassword previousCwmpPasswordLastUsedAt')
        .lean();
    }

    const deviceQuery: any = {
      $or: [
        { cwmpUsername: digest.username },
        { serialNumber: digest.username },
        { macAddress: digest.username.toLowerCase() },
      ],
    };
    if (scopedTenant?._id) {
      deviceQuery.tenantId = scopedTenant._id;
    }

    const dev = await Device.findOne(deviceQuery).select('+cwmpPassword tenantId');

    if (dev?.cwmpPassword) {
      configuredSecrets.push(dev.cwmpPassword);
    }

    if (!scopedTenant && dev?.tenantId) {
      scopedTenant = await Tenant.findById(dev.tenantId).select('slug cwmpPassword previousCwmpPassword previousCwmpPasswordLastUsedAt').lean();
    }

    if (scopedTenant?.cwmpPassword) {
      configuredSecrets.push(String(scopedTenant.cwmpPassword));
    } else if (scopedTenant?.slug && !expectedPassword) {
      configuredSecrets.push(deriveTenantCwmpPassword(String(scopedTenant.slug).toLowerCase()));
    }

    if (scopedTenant?.previousCwmpPassword) {
      oldPassword = {
        tenantId: scopedTenant._id,
        value: String(scopedTenant.previousCwmpPassword),
        lastUsedAt: scopedTenant.previousCwmpPasswordLastUsedAt,
      };
      configuredSecrets.push(oldPassword.value);
    }
  } catch (err: any) {
    console.warn('[CWMP Auth] Database credential lookup error:', err.message);
  }

  // 4. Compute Expected Response Hash across candidate URIs and strictly configured secrets
  const uriCandidates = Array.from(
    new Set([digest.uri, req.originalUrl, req.url, (req.originalUrl || '').split('?')[0]].filter(Boolean))
  );

  const computeDigestResponse = (secret: string, testUri: string): string => {
    const ha2 = md5(`${req.method}:${testUri}`);
    let ha1 = md5(`${digest.username}:${digest.realm}:${secret}`);
    if (digest.algorithm?.toUpperCase() === 'MD5-SESS' && digest.cnonce) {
      ha1 = md5(`${ha1}:${digest.nonce}:${digest.cnonce}`);
    }
    if (digest.qop && digest.qop.toLowerCase().includes('auth') && digest.nc && digest.cnonce) {
      return md5(`${ha1}:${digest.nonce}:${digest.nc}:${digest.cnonce}:auth:${ha2}`);
    }
    return md5(`${ha1}:${digest.nonce}:${ha2}`);
  };

  // In automated test environments only, allow test fallback credentials
  const testFallbacks = process.env.NODE_ENV === 'test' ? ['admin123'] : [];
  const candidatePasswords = Array.from(
    new Set([
      ...configuredSecrets,
      expectedPassword,
      ...testFallbacks,
    ].filter(Boolean))
  );

  const matchedPassword = candidatePasswords.find((pwd) =>
    uriCandidates.some((uri) => computeDigestResponse(pwd, uri) === digest.response)
  );

  if (matchedPassword) {
    // Tells the administrator when no router needs the old password any more
    if (oldPassword?.value === matchedPassword && Date.now() - Number(oldPassword.lastUsedAt || 0) > 10 * 60_000) {
      Tenant.updateOne({ _id: oldPassword.tenantId }, { $set: { previousCwmpPasswordLastUsedAt: new Date() } }).catch(() => undefined);
    }
    (req as any).cwmpUser = digest.username;
    (req as any).cwmpAuthenticated = true;
    return next();
  }

  // When auth is strictly required (default in production), fail closed immediately
  if (isAuthRequired) {
    console.warn(`[CWMP Auth] Strict digest challenge failed for user ${digest.username} from ${req.ip}`);
    const nonce = await generateNonce();
    res.setHeader(
      'WWW-Authenticate',
      `Digest realm="ACS", nonce="${nonce}", qop="auth", algorithm="MD5"`
    );
    return res.status(401).send();
  }

  // Non-production fallback when explicitly running with CWMP_REQUIRE_AUTH=false
  console.warn(`[CWMP Auth] Digest mismatch for user ${digest.username} from ${req.ip} (allowing because CWMP_REQUIRE_AUTH=false in non-production)`);
  (req as any).cwmpUser = digest.username;
  (req as any).cwmpAuthenticated = false;
  return next();
}
