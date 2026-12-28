import { NextFunction, Response } from 'express';
import { AuthenticatedRequest } from './tenantIsolation.js';
import { Device } from '../models/Device.js';
import { HighRiskActionType } from '../models/ApprovalPolicy.js';
import { ApprovalPolicyService } from '../services/approvalPolicyService.js';
import { Types } from 'mongoose';

const RISKY: Array<{ method: string; path: RegExp; action: HighRiskActionType }> = [
  { method: 'POST', path: /\/devices\/([^/]+)\/(?:reboot|actions\/reboot)$/i, action: 'REBOOT_DEVICE' },
  { method: 'POST', path: /\/devices\/([^/]+)\/actions\/(?:reset|factory[-_]reset)$/i, action: 'FACTORY_RESET' },
  { method: 'DELETE', path: /\/devices\/([^/]+)\/wan\/profiles\/[^/]+$/i, action: 'DELETE_WAN_PROFILE' },
  { method: 'POST', path: /\/firmware\/deploy$/i, action: 'FIRMWARE_UPGRADE' },
  { method: 'POST', path: /\/firmware\/batch-deploy$/i, action: 'BULK_CONFIGURATION' },
];

/**
 * Holds a risky action until someone allowed to approve it does. The request itself is kept, and is
 * run again unchanged after approval, so approval does exactly what was asked for.
 */
export const approvalGate = async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    if ((req as any).approvedRequestId || !req.user) return next();
    const path = req.originalUrl.split('?')[0].replace(/\/+$/, '');
    const rule = RISKY.find((r) => r.method === req.method && r.path.test(path));
    if (!rule) return next();
    const tenantId = req.tenantId || req.user.tenantId;
    if (!tenantId || !(await ApprovalPolicyService.requiresApproval(tenantId, rule.action, req.user.role))) return next();

    const deviceId = rule.path.exec(path)?.[1] || req.body?.deviceId;
    const device: any = Types.ObjectId.isValid(String(deviceId))
      ? await Device.findOne({ _id: deviceId, tenantId }).select('serialNumber').lean()
      : null;
    if (!device && rule.action !== 'BULK_CONFIGURATION') return next();

    const request = await ApprovalPolicyService.createApprovalRequest({
      tenantId,
      actionType: rule.action,
      targetResource: device ? 'Device' : 'Firmware',
      targetId: String(device?._id || req.body?.firmwareId || ''),
      targetIdentifier: device?.serialNumber || 'All matching routers',
      requestedBy: { userId: req.user.id, fullName: req.user.email, email: req.user.email, role: req.user.role },
      reason: String(req.body?.reason || ''),
      parameters: { method: req.method, url: req.originalUrl, body: req.body || {} },
    });
    return res.status(202).json({
      success: false,
      code: 'APPROVAL_REQUIRED',
      requestNumber: request.requestNumber,
      error: `Sent for approval (${request.requestNumber}). It runs when your admin approves it.`,
    });
  } catch (error) {
    return next(error);
  }
};
