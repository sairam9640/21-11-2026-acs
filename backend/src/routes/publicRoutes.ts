import { Request, Response, Router } from 'express';
import { Types } from 'mongoose';
import { BrandLogo } from '../models/BrandLogo.js';
import { Brand } from '../services/brand.js';

/** What a sign-in page needs before anyone has signed in. No personal data here. */
export const publicRouter = Router();

const host = (req: Request) => String(req.headers['x-forwarded-host'] || req.headers.host || '');

publicRouter.get('/brand', async (req: Request, res: Response) => {
  try {
    const slug = typeof req.query.isp === 'string' ? req.query.isp : undefined;
    const companyId = typeof req.query.company === 'string' ? req.query.company : undefined;
    const secure = req.headers['x-forwarded-proto'] === 'https' || req.secure;
    return res.json({ success: true, brand: await Brand.of({ slug, companyId, host: host(req), secure }) });
  } catch (error: any) {
    return res.status(500).json({ success: false, error: 'The brand could not be read.' });
  }
});

publicRouter.get('/logo/:id', async (req: Request, res: Response) => {
  const logo = Types.ObjectId.isValid(req.params.id) ? await BrandLogo.findOne({ owner: req.params.id }).catch(() => null) : null;
  if (!logo) return res.status(404).end();
  res.set({ 'Content-Type': logo.type, 'Cache-Control': 'public, max-age=604800', 'X-Content-Type-Options': 'nosniff', 'Content-Security-Policy': "default-src 'none'", 'Cross-Origin-Resource-Policy': 'cross-origin' });
  return res.send(logo.data);
});

/** The web server asks this before it gets a certificate for an address */
publicRouter.get('/domain-ok', async (req: Request, res: Response) => {
  const ok = await Brand.knows(req.query.domain).catch(() => false);
  return res.status(ok ? 200 : 404).end();
});
