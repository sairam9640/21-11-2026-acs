import { Request, Response, NextFunction } from 'express';

const MAX_DEPTH = 30;

const stripOperators = (value: any, depth = 0): void => {
  if (!value || typeof value !== 'object' || Buffer.isBuffer(value) || depth > MAX_DEPTH) return;
  for (const key of Object.keys(value)) {
    if (key.startsWith('$') || key === '__proto__') delete value[key];
    else stripOperators(value[key], depth + 1);
  }
};

/** Removes MongoDB operators ($ne, $gt, $where...) from client input, so a value can never become a query. */
export const stripMongoOperators = (req: Request, _res: Response, next: NextFunction) => {
  stripOperators(req.query);
  stripOperators(req.body);
  next();
};

/** Browser protections for every response served by the API. */
export const securityHeaders = (req: Request, res: Response, next: NextFunction) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(self), geolocation=(self), microphone=()');
  if (req.secure) res.setHeader('Strict-Transport-Security', 'max-age=15552000');
  if (req.path.startsWith('/api/')) res.setHeader('Cache-Control', 'no-store');
  next();
};
