import { Types } from 'mongoose';
import { AIInteraction, IAIInteraction } from '../models/AIInteraction.js';
import { Alert } from '../models/Incident.js';
import { Device } from '../models/Device.js';
import { FiberNode } from '../models/FiberTopology.js';
import { opticalLevels } from './opticalLevels.js';

export interface AICommandAnalysisResult {
  interactionId: string;
  query: string;
  confidenceScore: number;
  evidence: {
    affectedScope: string;
    offlineOntCount: number;
    opticalTrendSummary: string;
    recentAlarmsCount: number;
    identifiedComponent?: string;
  };
  reasoningSteps: string[];
  recommendedActions: Array<{
    actionType: string;
    description: string;
    isPrivileged: boolean;
    parameters?: Record<string, any>;
  }>;
  requiresHumanApproval: boolean;
  approvalStatus: string;
}

export class AICommandService {
  /**
   * Processes a natural language inquiry from NOC operator and synthesizes diagnostics
   */
  static async analyzeQuery({
    tenantId,
    userId,
    userRole,
    prompt,
  }: {
    tenantId: string;
    userId: string;
    userRole: string;
    prompt: string;
  }): Promise<AICommandAnalysisResult> {
    const tId = new Types.ObjectId(tenantId);
    
    const levels = await opticalLevels(tId);
    const weak = { tenantId: tId, currentRxPowerDbm: { $lt: levels.criticalDbm } };
    const [recentAlerts, total, fresh, offlineCount, losCount, weakCount, weakSample, offlineSample, signal, faultyNode] = await Promise.all([
      Alert.countDocuments({ tenantId: tId, acknowledged: false }),
      Device.countDocuments({ tenantId: tId }),
      Device.countDocuments({ tenantId: tId, lastInform: { $gte: new Date(Date.now() - 24 * 3600 * 1000) } }),
      Device.countDocuments({ tenantId: tId, status: 'offline' }),
      Device.countDocuments({
        tenantId: tId,
        status: 'offline',
        $or: [{ opticalStatus: 'loss_of_signal' }, { offlineReason: 'OPTICAL_LOS' }],
      }),
      Device.countDocuments(weak),
      Device.find(weak).sort({ currentRxPowerDbm: 1 }).limit(3).select('serialNumber currentRxPowerDbm').lean(),
      Device.find({ tenantId: tId, status: 'offline' }).sort({ lastInform: -1 }).limit(3).select('serialNumber').lean(),
      Device.aggregate([
        { $match: { tenantId: tId, status: 'online', currentRxPowerDbm: { $type: 'number' } } },
        { $group: { _id: null, average: { $avg: '$currentRxPowerDbm' }, count: { $sum: 1 } } },
      ]),
      FiberNode.findOne({ tenantId: tId, status: { $exists: true, $nin: ['ACTIVE', 'active', null] } }).sort({ updatedAt: -1 }).lean(),
    ]);

    const reasoningSteps: string[] = [];
    const recommendedActions: any[] = [];
    // How much of the network this answer is based on; not a guess about being right
    const confidence = total ? Math.round((fresh / total) * 100) / 100 : 0;
    const node: any = faultyNode;
    const identifiedComponent = node ? `${node.nodeCode || ''} ${node.name || ''}`.trim() : undefined;
    const list = (rows: any[]) => rows.map((d) => d.serialNumber).join(', ');
    const signalSummary = signal[0]
      ? `Average ${signal[0].average.toFixed(1)} dBm over ${signal[0].count} online router(s)`
      : 'No online router has reported its signal';

    reasoningSteps.push(`${total} router(s); ${fresh} reported in the last 24 hours.`);
    const asksWifi = /slow|speed|wi-?fi/i.test(prompt);

    if (asksWifi) {
      const only24 = await Device.countDocuments({ tenantId: tId, status: 'online', isDualBand: true, 'wifi5g.enabled': false });
      reasoningSteps.push(`${weakCount} router(s) have a weak signal (below ${levels.criticalDbm} dBm), which slows everything behind them.`);
      reasoningSteps.push(`${only24} online dual-band router(s) have 5 GHz switched off.`);
      reasoningSteps.push('Speed and Wi-Fi interference are not measured all the time. Run a speed test on the router page of the customer who complains.');
      recommendedActions.push({ actionType: 'RUN_SPEED_TEST', description: 'Open the router of the customer and run a speed test and a Wi-Fi scan.', isPrivileged: false });
      if (only24) recommendedActions.push({ actionType: 'ENABLE_5GHZ_WIFI', description: `Switch on 5 GHz on the ${only24} router(s) where it is off.`, isPrivileged: false });
    } else {
      reasoningSteps.push(`${offlineCount} offline${offlineCount ? ` (for example ${list(offlineSample)})` : ''}; ${losCount} of them lost the fiber signal.`);
      reasoningSteps.push(`${recentAlerts} alert(s) nobody has looked at.`);
    }
    if (weakCount) {
      if (!asksWifi) reasoningSteps.push(`${weakCount} router(s) below ${levels.criticalDbm} dBm.`);
      recommendedActions.push({ actionType: 'CHECK_WEAK_SIGNAL', description: `Check the fiber connection of ${list(weakSample)}${weakCount > weakSample.length ? ` and ${weakCount - weakSample.length} more` : ''}.`, isPrivileged: false });
    }
    if (losCount) {
      recommendedActions.push({
        actionType: 'DISPATCH_TECHNICIAN',
        description: `Send a technician: ${losCount} router(s) lost the fiber signal${identifiedComponent ? `. ${identifiedComponent} is marked as faulty` : ''}.`,
        isPrivileged: false,
      });
    } else if (offlineCount && !asksWifi) {
      recommendedActions.push({ actionType: 'CALL_CUSTOMERS', description: 'Ask the offline customers whether the router has power. No loss of fiber signal was reported.', isPrivileged: false });
    }
    if (!recommendedActions.length) recommendedActions.push({ actionType: 'NONE', description: 'Nothing needs attention in the data received so far.', isPrivileged: false });

    const requiresApproval = false;
    const evidence = {
      affectedScope: `${offlineCount} offline, ${weakCount} weak signal`,
      opticalTrendSummary: signalSummary,
      recentAlarmsCount: recentAlerts,
      offlineOntCount: offlineCount,
    };
    const interaction = await AIInteraction.create({
      tenantId: tId,
      userId: new Types.ObjectId(userId),
      userRole,
      contextType: 'INCIDENT_DIAGNOSIS',
      prompt,
      evidence,
      reasoningSteps,
      confidenceScore: confidence,
      recommendedActions,
      requiresHumanApproval: requiresApproval,
      approvalStatus: 'pending',
    });

    return {
      interactionId: interaction._id.toString(),
      query: prompt,
      confidenceScore: confidence,
      evidence: { ...evidence, identifiedComponent },
      reasoningSteps,
      recommendedActions,
      requiresHumanApproval: requiresApproval,
      approvalStatus: interaction.approvalStatus,
    };
  }

  /**
   * Approves and executes a privileged AI recommendation
   */
  static async approveAction(tenantId: string, interactionId: string, userId: string): Promise<{ success: boolean; message: string }> {
    const interaction = await AIInteraction.findOne({ _id: interactionId, tenantId: new Types.ObjectId(tenantId) });
    if (!interaction) throw new Error('AI Interaction record not found');

    interaction.approvalStatus = 'approved';
    interaction.approvedByUserId = new Types.ObjectId(userId);
    interaction.approvedAt = new Date();
    interaction.executionResult = 'Approved by operator. No command is sent automatically.';
    await interaction.save();

    return {
      success: true,
      message: 'Recommendation approved and recorded. Run the suggested step from the device page.',
    };
  }
}
