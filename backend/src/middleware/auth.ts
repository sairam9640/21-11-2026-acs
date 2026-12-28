import { Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import { AuthenticatedRequest } from './tenantIsolation.js';
import { User } from '../models/User.js';
import { companyStopped } from '../models/Company.js';
import { Tenant } from '../models/Tenant.js';

const JWT_SECRET = process.env.JWT_SECRET || (
  process.env.NODE_ENV === 'production'
    ? (() => { throw new Error('FATAL: JWT_SECRET environment variable must be set in production!'); })()
    : 'ai-isp-os-dev-only-secret-key-2026'
);

export interface TokenPayload {
  userId: string;
  email: string;
  role: string;
  tenantId?: string;
  permissions: string[];
  sessionId?: string;
}

export const generateToken = (payload: TokenPayload, expiresIn: any = '8h'): string => {
  return jwt.sign(payload, JWT_SECRET, { expiresIn } as any);
};

export const authenticateToken = async (
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
) => {
  try {
    const authHeader = req.headers['authorization'];
    let token = authHeader && authHeader.startsWith('Bearer ') ? authHeader.split(' ')[1] : null;
    if (!token && req.query?.token) {
      token = String(req.query.token);
    }

    if (!token) {
      return res.status(401).json({
        success: false,
        error: 'Authentication token required. Please sign in.',
      });
    }

    const decoded = jwt.verify(token, JWT_SECRET) as TokenPayload;
    
    // Verify user exists in database and is active
    const user = await User.findById(decoded.userId);
    if (!user || user.status !== 'active') {
      return res.status(401).json({
        success: false,
        error: 'Session expired or user account is deactivated.',
      });
    }

    if (user.role !== 'super_admin' && user.tenantId) {
      const tenant = await Tenant.findById(user.tenantId).select('status companyId').lean();
      if (!tenant || tenant.status === 'suspended' || tenant.status === 'archived' || (await companyStopped(tenant.companyId))) {
        return res.status(403).json({
          success: false,
          code: 'TENANT_SUSPENDED',
          error: 'This ISP account is suspended. Please contact the platform administrator.',
        });
      }
    }

    req.user = {
      id: user._id.toString(),
      email: user.email,
      role: user.role,
      tenantId: user.tenantId?.toString(),
      permissions: user.permissions || [],
    };

    if (user.role === 'company_admin') {
      if (!user.companyId || (await companyStopped(user.companyId))) {
        return res.status(403).json({ success: false, code: 'COMPANY_SUSPENDED', error: 'This company account is suspended. Please contact the platform administrator.' });
      }
      req.user.companyId = user.companyId.toString();
      const ownPages = /\/(company|auth)$/.test(req.baseUrl);
      if (req.tenant && !ownPages) {
        // Inside one of the company's own operators this person is its admin; in any other they are nobody.
        if (req.tenant.companyId?.toString() !== req.user.companyId) {
          return res.status(403).json({ success: false, error: 'Forbidden: this operator does not belong to your company.' });
        }
        req.user.role = 'operator_admin';
        req.user.tenantId = req.tenant._id.toString();
      }
    }

    // If request did not have explicit tenantId but user belongs to a tenant, set it
    if (!req.tenantId && user.tenantId) {
      req.tenantId = user.tenantId.toString();
    }

    next();
  } catch (error) {
    return res.status(401).json({
      success: false,
      error: 'Invalid or expired authentication token.',
    });
  }
};
