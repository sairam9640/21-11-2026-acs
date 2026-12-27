import crypto from 'crypto';
import { Request, Response, NextFunction } from 'express';
import { RedisService } from '../services/redisService.js';

export const MAX_LOGIN_ATTEMPTS = 8;
export const LOGIN_WINDOW_SECONDS = 15 * 60;
export const MAX_OTP_REQUESTS = 5;
export const OTP_REQUEST_WINDOW_SECONDS = 10 * 60;
// Deliberately generous: behind a CDN or a second proxy many real users can share one address.
export const MAX_AUTH_REQUESTS_PER_IP = 300;

/** Six-digit one-time code from a cryptographically secure source. */
export const generateOtp = (): string => crypto.randomInt(100000, 1000000).toString();

/** Constant-time comparison of two short secrets. Empty values never match. */
export const secretsMatch = (provided: unknown, expected: unknown): boolean => {
  if (typeof provided !== 'string' || typeof expected !== 'string' || !provided || !expected) return false;
  const a = Buffer.from(provided, 'utf8');
  const b = Buffer.from(expected, 'utf8');
  return a.length === b.length && crypto.timingSafeEqual(a, b);
};

/** A stored code is valid only when it matches and has an expiry that is still in the future. */
export const isOtpValid = (
  user: { otpCode?: string; otpExpiresAt?: Date } | null | undefined,
  otp: unknown
): boolean =>
  Boolean(
    user?.otpCode &&
      user.otpExpiresAt &&
      new Date(user.otpExpiresAt).getTime() > Date.now() &&
      secretsMatch(String(otp ?? '').trim(), user.otpCode)
  );

/**
 * Counts an attempt before the secret is checked, so parallel guesses cannot slip past the limit.
 * Returns false once the account has used up its attempts for the window.
 */
export const consumeLoginAttempt = async (userId: string): Promise<boolean> =>
  (await RedisService.increment(`auth:login:${userId}`, LOGIN_WINDOW_SECONDS)) <= MAX_LOGIN_ATTEMPTS;

export const clearLoginAttempts = (userId: string): Promise<void> => RedisService.del(`auth:login:${userId}`);

/** Limits how many codes can be sent to one account, which also caps guesses across fresh codes. */
export const consumeOtpRequest = async (userId: string): Promise<boolean> =>
  (await RedisService.increment(`auth:otp:${userId}`, OTP_REQUEST_WINDOW_SECONDS)) <= MAX_OTP_REQUESTS;

export const TOO_MANY_ATTEMPTS = {
  success: false,
  code: 'TOO_MANY_ATTEMPTS',
  error: 'Too many attempts. Please wait 15 minutes and try again.',
};

/** Coarse per-address ceiling for every state-changing auth endpoint. */
export const authIpLimiter = async (req: Request, res: Response, next: NextFunction) => {
  if (req.method !== 'POST') return next();
  try {
    const count = await RedisService.increment(`auth:ip:${req.ip || 'unknown'}`, LOGIN_WINDOW_SECONDS);
    if (count > MAX_AUTH_REQUESTS_PER_IP) {
      res.setHeader('Retry-After', String(LOGIN_WINDOW_SECONDS));
      return res.status(429).json(TOO_MANY_ATTEMPTS);
    }
    return next();
  } catch (error) {
    return next(error);
  }
};
