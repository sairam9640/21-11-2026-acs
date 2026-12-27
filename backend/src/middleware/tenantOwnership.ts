import { Response, NextFunction } from 'express';
import { Model, Types } from 'mongoose';
import { AuthenticatedRequest } from './tenantIsolation.js';
import { Device } from '../models/Device.js';
import { Customer } from '../models/Customer.js';
import { Incident } from '../models/Incident.js';
import { ApprovalRequest } from '../models/ApprovalPolicy.js';
import { AutomationRule } from '../models/AutomationRule.js';
import { AIInteraction } from '../models/AIInteraction.js';
import { CustomerLead } from '../models/CustomerLead.js';

const OWNED: { path: RegExp; model: Model<any>; label: string }[] = [
  { path: /^\/devices\/([^/]+)/, model: Device, label: 'Device' },
  { path: /^\/customers\/([^/]+)/, model: Customer, label: 'Customer' },
  { path: /^\/ai\/troubleshoot\/customer\/([^/]+)/, model: Customer, label: 'Customer' },
  { path: /^\/incidents\/([^/]+)/, model: Incident, label: 'Incident' },
  { path: /^\/approvals\/([^/]+)/, model: ApprovalRequest, label: 'Approval request' },
  { path: /^\/automation-rules\/([^/]+)/, model: AutomationRule, label: 'Rule' },
  { path: /^\/ai\/approve\/([^/]+)/, model: AIInteraction, label: 'AI recommendation' },
  { path: /^\/leads\/([^/]+)/, model: CustomerLead, label: 'Lead' },
];

/**
 * Second line of defence behind each route's own tenant filter: a record named in the URL that belongs
 * to another ISP is reported as not found before any route code runs.
 */
export const enforceTenantOwnership = async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    if (!req.tenantId) return next();
    const path = req.path.toLowerCase();
    // This route answers 403 itself and tells the operator why.
    if (path.endsWith('/assign-subscriber')) return next();

    const match = OWNED.map((o) => ({ ...o, id: req.path.match(new RegExp(o.path.source, 'i'))?.[1] })).find((o) => o.id);
    if (!match) return next();

    const id = decodeURIComponent(match.id!);
    const key = Types.ObjectId.isValid(id) && id.length === 24 ? { _id: id } : match.model === Device ? { serialNumber: id } : null;
    if (!key) return next();

    const owners = await match.model.find(key).select('tenantId').lean();
    const foreign = owners.length > 0 && !owners.some((d: any) => String(d.tenantId) === String(req.tenantId));
    if (foreign) return res.status(404).json({ success: false, error: `${match.label} not found` });
    return next();
  } catch (error) {
    return next(error);
  }
};
