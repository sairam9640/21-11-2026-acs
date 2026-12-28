import { Response, NextFunction } from 'express';
import { AuthenticatedRequest } from './tenantIsolation.js';
import { UserRole } from '../models/User.js';

type Rule = { methods: string[]; path: RegExp; roles: UserRole[] };

const WRITE = ['POST', 'PUT', 'PATCH', 'DELETE'];
const ALL = ['GET', ...WRITE];

const ADMIN: UserRole[] = ['operator_admin'];
const NOC: UserRole[] = ['operator_admin', 'noc_operator'];
const PLANT: UserRole[] = ['operator_admin', 'noc_operator', 'fiber_planner'];
const DESK: UserRole[] = ['operator_admin', 'noc_operator', 'support_agent'];
const FIELD: UserRole[] = ['operator_admin', 'noc_operator', 'support_agent', 'technician'];
const MONEY: UserRole[] = ['operator_admin', 'accountant'];

/**
 * Which staff roles may use which operator endpoints. First match wins, so specific rules come first.
 * Reads with no rule stay open to every staff role. Writes with no rule are limited to the operator
 * admin, so a new endpoint is closed until someone decides who should have it.
 */
const RULES: Rule[] = [
  // Money
  { methods: ['PUT'], path: /^\/payments\/gateways/, roles: ADMIN },
  { methods: ALL, path: /^\/payments(\/|$)/, roles: MONEY },
  { methods: ['GET'], path: /^\/billing\/invoices/, roles: [...DESK, 'accountant'] },
  { methods: ['POST'], path: /^\/billing\/invoices\/[^/]+\/send$/, roles: [...DESK, 'accountant'] },
  { methods: ['POST'], path: /^\/billing\/customers\/[^/]+\/pay-link$/, roles: [...DESK, 'accountant'] },
  { methods: WRITE, path: /^\/billing(\/|$)/, roles: MONEY },
  { methods: ['GET'], path: /^\/analytics\/revenue/, roles: MONEY },
  { methods: ['GET'], path: /^\/reports\/monthly/, roles: MONEY },
  { methods: WRITE, path: /^\/customers\/[^/]+\/plan(\/|$)/, roles: [...DESK, 'accountant'] },
  { methods: WRITE, path: /^\/plans(\/|$)/, roles: MONEY },

  // PPPoE sign-in and cutting
  { methods: ['GET'], path: /^\/radius(\/|$)/, roles: DESK },
  { methods: ['POST'], path: /^\/radius\/sessions\/[^/]+\/disconnect$/, roles: DESK },
  { methods: WRITE, path: /^\/radius(\/|$)/, roles: ADMIN },

  // Subscribers
  { methods: ['DELETE'], path: /^\/customers\/[^/]+$/, roles: ADMIN },
  { methods: ['POST'], path: /^\/customers\/[^/]+\/unmask-audit$/, roles: DESK },
  { methods: WRITE, path: /^\/customers\/[^/]+\/(tickets|documents|assets|bind-device|unbind-device)/, roles: FIELD },
  { methods: WRITE, path: /^\/customers(\/|$)/, roles: DESK },
  { methods: WRITE, path: /^\/leads(\/|$)/, roles: DESK },
  { methods: WRITE, path: /^\/(messaging|whatsapp)(\/|$)/, roles: DESK },

  // Devices
  { methods: WRITE, path: /^\/devices\/[^/]+\/(transfer-tenant)$/, roles: ADMIN },
  { methods: ['DELETE'], path: /^\/devices\/[^/]+$/, roles: NOC },
  { methods: ['POST'], path: /^\/devices\/[^/]+\/rpc$/, roles: NOC },
  { methods: WRITE, path: /^\/devices(\/|$)/, roles: FIELD },
  { methods: WRITE, path: /^\/pending-mappings(\/|$)/, roles: NOC },
  { methods: WRITE, path: /^\/device-lab(\/|$)/, roles: NOC },

  // Network plant and maps
  { methods: WRITE, path: /^\/gis\/onts\/[^/]+\/location$/, roles: [...PLANT, 'technician'] },
  { methods: WRITE, path: /^\/(network|gis|fiber)(\/|$)/, roles: PLANT },

  // Day-to-day operations
  { methods: ['POST'], path: /^\/network-alarms\/test$/, roles: ADMIN },
  { methods: WRITE, path: /^\/network-alarms(\/|$)/, roles: [...PLANT, 'support_agent'] },
  { methods: WRITE, path: /^\/(alerts|incidents)(\/|$)/, roles: DESK },
  { methods: WRITE, path: /^\/work-orders(\/|$)/, roles: FIELD },
  { methods: WRITE, path: /^\/inventory(\/|$)/, roles: [...NOC, 'accountant'] },
  { methods: WRITE, path: /^\/approvals(\/|$)/, roles: NOC },
  { methods: WRITE, path: /^\/ai\/approve(\/|$)/, roles: NOC },
  { methods: WRITE, path: /^\/ai(\/|$)/, roles: DESK },
];

export const rolesFor = (method: string, path: string): UserRole[] | null => {
  const cleanPath = path.toLowerCase().replace(/\/+$/, '') || '/';
  const rule = RULES.find((r) => r.methods.includes(method) && r.path.test(cleanPath));
  if (rule) return rule.roles;
  return WRITE.includes(method) ? ADMIN : null;
};

export const enforceOperatorAccess = (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  const role = req.user?.role as UserRole | undefined;
  if (role === 'super_admin') return next();
  const allowed = rolesFor(req.method === 'HEAD' ? 'GET' : req.method, req.path);
  if (!allowed || (role && allowed.includes(role))) return next();
  return res.status(403).json({
    success: false,
    code: 'ROLE_NOT_ALLOWED',
    error: 'Your staff role does not allow this action. Ask your operator admin if you need access.',
  });
};
