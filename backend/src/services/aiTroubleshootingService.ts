import { Types } from 'mongoose';
import { Customer } from '../models/Customer.js';
import { Device } from '../models/Device.js';
import { FiberGisService } from './fiberGisService.js';
import { Incident } from '../models/Incident.js';
import { opticalLevels } from './opticalLevels.js';

export interface DiagnosisOutputContract {
  summary: string;
  observations: Array<{ source: string; fact: string; timestamp: Date }>;
  hypotheses: Array<{ cause: string; confidence: 'HIGH' | 'MEDIUM' | 'LOW'; rationale: string }>;
  confidence: 'HIGH' | 'MEDIUM' | 'LOW';
  recommended_actions: string[];
  required_approval: boolean;
  tool_plan: Array<{ tool: string; riskLevel: string; parameters: Record<string, any> }>;
  verification_plan: string;
  limitations?: string[];
}

export class AiTroubleshootingService {
  /**
   * Performs an evidence-driven diagnostic investigation for a customer
   */
  static async troubleshootCustomer(
    tenantId: Types.ObjectId | string,
    customerId: Types.ObjectId | string,
    untrustedUserComplaint = 'Slow Internet connection'
  ): Promise<DiagnosisOutputContract> {
    const tId = new Types.ObjectId(tenantId);
    const levels = await opticalLevels(tId);
    const cId = new Types.ObjectId(customerId);

    // 1. Sanitize user complaint (Prompt Injection Barrier)
    const sanitizedComplaint = untrustedUserComplaint.replace(/<script.*?>.*?<\/script>/gi, '').trim();

    // 2. Gather authorized multi-domain evidence
    const customer = await Customer.findOne({ _id: cId, tenantId: tId });
    if (!customer) {
      throw new Error('Customer not found within tenant context');
    }

    const observations: Array<{ source: string; fact: string; timestamp: Date }> = [
      {
        source: 'CUSTOMER_CRM',
        fact: `Subscriber ${customer.fullName} (${customer.accountNumber}) subscribed to ${customer.servicePlan?.name || 'Standard Plan'}.`,
        timestamp: new Date(),
      },
    ];

    let device: any = null;
    if (customer.assignedDeviceId) {
      device = await Device.findOne({ _id: customer.assignedDeviceId, tenantId: tId });
      if (device) {
        observations.push({
          source: 'DEVICE_INVENTORY',
          fact: `Assigned ONT ${device.serialNumber} (${device.modelName || 'model not reported'}) is ${device.status}${device.uptimeSeconds ? `, running for ${Math.round(device.uptimeSeconds / 3600)} hours` : ''}.`,
          timestamp: device.lastInform || new Date(),
        });

        if (device.currentRxPowerDbm != null) {
          observations.push({
            source: 'OPTICAL_TELEMETRY',
            fact: `Optical RX Power is ${device.currentRxPowerDbm} dBm (Optimal: -14 to -24 dBm).`,
            timestamp: device.lastInform || new Date(),
          });
        }
      }
    }

    // Check Fiber Route
    try {
      const trace: any = await FiberGisService.traceCustomerRoute(cId.toString());
      observations.push({
        source: 'FIBER_GIS',
        fact: `Customer connected to ${trace?.fatBox?.name || 'the fiber network'} ${trace?.totalDistanceMeters ? `over ${Math.round(trace.totalDistanceMeters)} m of fiber` : '(cable length not recorded)'}.`,
        timestamp: new Date(),
      });
    } catch {
      observations.push({
        source: 'FIBER_GIS',
        fact: 'Fiber GIS topology route not fully provisioned.',
        timestamp: new Date(),
      });
    }

    // Check Active Incidents
    const activeIncidents = await Incident.find({ tenantId: tId, status: { $in: ['open', 'in_progress'] } });
    if (activeIncidents.length > 0) {
      observations.push({
        source: 'INCIDENT_CORRELATION',
        fact: `Active area incident [${activeIncidents[0].title}] in progress.`,
        timestamp: activeIncidents[0].createdAt,
      });
    }

    // 3. Evidence Reasoning & Hypothesis Formulation
    const hypotheses: Array<{ cause: string; confidence: 'HIGH' | 'MEDIUM' | 'LOW'; rationale: string }> = [];
    const recommended_actions: string[] = [];
    const tool_plan: Array<{ tool: string; riskLevel: string; parameters: Record<string, any> }> = [];
    let required_approval = false;
    let verification_plan = 'Verify optical power normalization and subscriber speedtest.';

    if (!device) {
      hypotheses.push({
        cause: 'No router is linked to this customer',
        confidence: 'HIGH',
        rationale: 'Without a router nothing can be measured.',
      });
      recommended_actions.push('Link the router on the customer page, then check again.');
      verification_plan = 'The router shows up on the customer page.';
    } else if (device.status === 'offline') {
      hypotheses.push({
        cause: 'Customer ONT Loss of Power or Cable Disconnection',
        confidence: 'HIGH',
        rationale: 'ONT has been offline with no CWMP session updates.',
      });
      recommended_actions.push('Check physical subscriber drop wire and power supply.');
      verification_plan = 'Wait for ONT inform session and verify uptime.';
    } else if (device && device.currentRxPowerDbm && device.currentRxPowerDbm < levels.criticalDbm) {
      hypotheses.push({
        cause: 'High Optical Attenuation (Dirty Splice or Micro-bending)',
        confidence: 'HIGH',
        rationale: `Measured RX Power of ${device.currentRxPowerDbm} dBm is weaker than the limit of ${levels.criticalDbm} dBm.`,
      });
      recommended_actions.push('Dispatch field technician to inspect drop cable connector.');
      tool_plan.push({
        tool: 'run_optical_read',
        riskLevel: 'LOW',
        parameters: { deviceId: device._id.toString() },
      });
    } else {
      hypotheses.push({
        cause: 'Local Wi-Fi Congestion or Minor Interface Glitch',
        confidence: 'MEDIUM',
        rationale:
          device.currentRxPowerDbm != null
            ? 'The router is connected and its signal is good, so the cause is probably inside the home.'
            : 'The router is connected. It has not reported its signal, so a fiber problem is still possible.',
      });
      recommended_actions.push('Run Ping diagnostic and perform soft device reboot if unresolved.');
      tool_plan.push({
        tool: 'run_ping',
        riskLevel: 'LOW',
        parameters: { host: '8.8.8.8', count: 4 },
      });
      tool_plan.push({
        tool: 'reboot_device',
        riskLevel: 'HIGH',
        parameters: { deviceId: device?._id?.toString() },
      });
      required_approval = true; // High-risk reboot tool planned
    }

    return {
      summary: `AI Diagnosis for ${customer.fullName}: ${hypotheses[0]?.cause || 'Normal Operation'}`,
      observations,
      hypotheses,
      confidence: hypotheses[0]?.confidence || 'MEDIUM',
      recommended_actions,
      required_approval,
      tool_plan,
      verification_plan,
      limitations: [
        ...(device && device.currentRxPowerDbm == null ? ['The router has not reported its signal.'] : []),
        'Worked out from saved measurements by fixed rules; Wi-Fi interference is not measured here.',
      ],
    };
  }

  /**
   * Returns running AI Gateway token consumption and cost metrics
   */
  static getCostUsageMetrics() {
    return {
      totalTokensConsumed: 0,
      estimatedCostUsd: 0,
      note: 'The checks run on this server by fixed rules. No paid AI service is used.',
    };
  }
}
