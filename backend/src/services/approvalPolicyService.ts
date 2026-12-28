import { Types } from 'mongoose';
import { ApprovalPolicy, ApprovalRequest, HighRiskActionType, IApprovalRequest } from '../models/ApprovalPolicy.js';
import { DeviceManagementService } from './deviceManagementService.js';
import { recordAuditLog } from '../middleware/audit.js';
import { nextNumber } from '../utils/sequence.js';

export const DEFAULT_APPROVERS = ['operator_admin'];

const POLICY_FIELD: Partial<Record<HighRiskActionType, string>> = {
  REBOOT_DEVICE: 'requireApprovalForReboot',
  DELETE_WAN_PROFILE: 'requireApprovalForWanDelete',
  FIRMWARE_UPGRADE: 'requireApprovalForFirmware',
  FACTORY_RESET: 'requireApprovalForReset',
  BULK_CONFIGURATION: 'requireApprovalForBulk',
};

interface Approver {
  userId: string;
  fullName: string;
  email: string;
  role: string;
}

export class ApprovalPolicyService {
  /** Who may approve. The ISP admin always can, so nobody is locked out by a wrong choice. */
  static async approverRoles(tenantId: Types.ObjectId | string): Promise<string[]> {
    const policy = await ApprovalPolicy.findOne({ tenantId: new Types.ObjectId(tenantId) }).lean();
    return [...new Set(['super_admin', 'operator_admin', ...(policy?.approverRoles || [])])];
  }

  /** No policy saved means nothing is held back. People who may approve do not need approval. */
  static async requiresApproval(
    tenantId: Types.ObjectId | string,
    action: HighRiskActionType,
    userRole: string
  ): Promise<boolean> {
    const policy: any = await ApprovalPolicy.findOne({ tenantId: new Types.ObjectId(tenantId) }).lean();
    const field = POLICY_FIELD[action];
    if (!policy || !field || !policy[field]) return false;
    return !(await this.approverRoles(tenantId)).includes(userRole);
  }

  static async createApprovalRequest(input: {
    tenantId: Types.ObjectId | string;
    actionType: HighRiskActionType;
    targetResource: string;
    targetId: Types.ObjectId | string;
    targetIdentifier: string;
    requestedBy: { userId: string; fullName: string; email: string; role: string };
    reason?: string;
    parameters: Record<string, any>;
    previousState?: Record<string, any>;
  }): Promise<IApprovalRequest> {
    const tenantId = new Types.ObjectId(input.tenantId);
    const id = (value: unknown) => (Types.ObjectId.isValid(String(value)) ? new Types.ObjectId(String(value)) : undefined);
    return ApprovalRequest.create({
      ...input,
      tenantId,
      requestNumber: await nextNumber(tenantId, 'APR', (requestNumber) => ApprovalRequest.exists({ tenantId, requestNumber })),
      targetId: id(input.targetId),
      requestedBy: { ...input.requestedBy, userId: id(input.requestedBy.userId) },
      reason: input.reason || 'No reason given',
      status: 'pending',
    } as any);
  }

  /** Marks requests nobody answered in time, so an old one is not run by surprise. */
  static async expireOld(tenantId: Types.ObjectId | string): Promise<void> {
    const tId = new Types.ObjectId(tenantId);
    const policy = await ApprovalPolicy.findOne({ tenantId: tId }).lean();
    const hours = Number(policy?.autoExpireHours) > 0 ? Number(policy!.autoExpireHours) : 24;
    await ApprovalRequest.updateMany(
      { tenantId: tId, status: { $in: ['pending', 'PENDING'] }, createdAt: { $lt: new Date(Date.now() - hours * 3600_000) } },
      { $set: { status: 'expired' } }
    );
  }

  /**
   * Records the decision once. `run` repeats the original request; without it, the router command
   * described by the request is queued.
   */
  static async decideRequest({
    tenantId,
    requestId,
    decision,
    approver,
    decisionNotes,
    run,
  }: {
    tenantId: Types.ObjectId | string;
    requestId: string;
    decision: 'approved' | 'rejected';
    approver: Approver;
    decisionNotes?: string;
    run?: (request: IApprovalRequest) => Promise<{ ok: boolean; error?: string; commandId?: string }>;
  }) {
    if (decision !== 'approved' && decision !== 'rejected') throw new Error('Choose approve or reject.');
    if (!Types.ObjectId.isValid(requestId)) throw new Error('Approval request not found');
    const tId = new Types.ObjectId(tenantId);
    if (!(await this.approverRoles(tId)).includes(approver.role)) throw new Error('You are not allowed to approve requests.');
    await this.expireOld(tId);

    // Only one of two people pressing the button at the same time gets through
    const request = await ApprovalRequest.findOneAndUpdate(
      { _id: requestId, tenantId: tId, status: { $in: ['pending', 'PENDING'] } },
      {
        $set: {
          status: decision,
          decisionBy: { ...approver, userId: Types.ObjectId.isValid(approver.userId) ? new Types.ObjectId(approver.userId) : undefined },
          decisionNotes,
          decisionAt: new Date(),
        },
      },
      { new: true }
    );
    if (!request) {
      const existing = await ApprovalRequest.findOne({ _id: requestId, tenantId: tId }).select('status').lean();
      throw new Error(existing ? `Request is already ${existing.status}` : 'Approval request not found');
    }

    if (decision === 'approved') {
      let result: { ok: boolean; error?: string; commandId?: string };
      try {
        if (run && request.parameters?.method && request.parameters?.url) result = await run(request);
        else {
          const queued = await DeviceManagementService.queueAndExecuteCommand({
            tenantId: request.tenantId,
            deviceId: request.targetId,
            action: request.actionType as any,
            parameters: request.parameters,
            user: { id: approver.userId, role: approver.role, email: approver.email },
            correlationId: `apr_exec_${request.requestNumber}`,
          });
          result = { ok: true, commandId: queued?.commandId };
        }
      } catch (error: any) {
        result = { ok: false, error: error.message };
      }
      request.executionError = result.ok ? undefined : result.error || 'It could not be run';
      if (result.commandId && Types.ObjectId.isValid(result.commandId)) request.executedCommandId = new Types.ObjectId(result.commandId);
      await request.save();
    }

    await recordAuditLog({
      tenantId: request.tenantId,
      actorId: approver.userId,
      actorEmail: approver.email,
      actorRole: approver.role,
      action: `APPROVAL_${decision.toUpperCase()}`,
      targetResource: request.targetResource,
      targetId: String(request.targetId || request._id),
      targetIdentifier: request.targetIdentifier,
      afterState: { decision, notes: decisionNotes, executionError: request.executionError },
      correlationId: `apr_audit_${request.requestNumber}`,
    });

    return request;
  }
}
