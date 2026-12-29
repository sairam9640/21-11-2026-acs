import { opticalLevels } from './opticalLevels.js';
import { Types } from 'mongoose';
import { Customer } from '../models/Customer.js';
import { Device } from '../models/Device.js';
import { Incident } from '../models/Incident.js';
import { Ticket } from '../models/Ticket.js';
import { TechnicianJob } from '../models/TechnicianJob.js';
import { FiberSegment } from '../models/FiberTopology.js';
import { SnmpTarget } from '../models/SnmpTarget.js';
import { summarizeTargetPorts } from './snmpService.js';

export class ReportService {
  /**
   * Generates comprehensive network, fiber, operations, and commercial reports
   */
  static async getReports(tenantId?: string) {
    const filter = tenantId ? { tenantId: new Types.ObjectId(tenantId) } : {};

    const limits = await opticalLevels(tenantId);
    const [
      totalCustomers,
      activeCustomers,
      totalDevices,
      onlineDevices,
      degradedDevices,
      totalIncidents,
      resolvedIncidents,
      totalTickets,
      openTickets,
      totalJobs,
      completedJobs,
      fiberSegments,
      customersWithPlans,
      snmpTargets,
      weakSignal,
      goodSignal,
    ] = await Promise.all([
      Customer.countDocuments(filter),
      Customer.countDocuments({ ...filter, status: 'active' }),
      Device.countDocuments(filter),
      Device.countDocuments({ ...filter, status: 'online' }),
      Device.countDocuments({ ...filter, currentRxPowerDbm: { $lt: limits.criticalDbm } }),
      Incident.countDocuments(filter),
      Incident.countDocuments({ ...filter, status: 'resolved' }),
      Ticket.countDocuments(filter),
      Ticket.countDocuments({ ...filter, status: { $in: ['open', 'assigned', 'in_progress'] } }),
      TechnicianJob.countDocuments(filter),
      TechnicianJob.countDocuments({ ...filter, status: 'completed' }),
      FiberSegment.find(filter),
      Customer.find(filter).select('servicePlan status'),
      SnmpTarget.find({ ...filter, enabled: true }).lean(),
      Device.countDocuments({ ...filter, currentRxPowerDbm: { $gte: limits.criticalDbm, $lt: limits.warningDbm } }),
      Device.countDocuments({ ...filter, currentRxPowerDbm: { $gte: limits.warningDbm } }),
    ]);

    const solved = await Ticket.aggregate([
      { $match: { ...filter, closedAt: { $gte: new Date(Date.now() - 90 * 24 * 3_600_000) } } },
      { $group: { _id: null, ms: { $avg: { $subtract: ['$closedAt', '$createdAt'] } } } },
    ]);
    const oltTelemetry = {
      totalOlts: snmpTargets.length,
      onlineOlts: snmpTargets.filter((t: any) => t.status === 'online').length,
      uplinks: [] as any[],
      downlinks: [] as any[],
      ponPorts: [] as any[],
      totals: {
        uplinksTotal: 0,
        uplinksUp: 0,
        uplinkRxMbps: 0,
        uplinkTxMbps: 0,
        downlinksTotal: 0,
        downlinksUp: 0,
        ethernetActiveWithData: 0,
        downlinkRxMbps: 0,
        downlinkTxMbps: 0,
        ponPortsTotal: 0,
        ponPortsUp: 0,
        totalOnus: 0,
        onlineOnus: 0,
      },
    };
    for (const t of snmpTargets as any[]) {
      const pb = summarizeTargetPorts(t);
      const oltLabel = t.name || t.ipAddress;
      for (const p of pb.uplinks) oltTelemetry.uplinks.push({ ...p, oltName: oltLabel });
      for (const p of pb.downlinks) oltTelemetry.downlinks.push({ ...p, oltName: oltLabel });
      for (const p of pb.ponPorts) oltTelemetry.ponPorts.push({ ...p, oltName: oltLabel });
      oltTelemetry.totals.uplinksTotal += pb.totals.uplink.total;
      oltTelemetry.totals.uplinksUp += pb.totals.uplink.up;
      oltTelemetry.totals.uplinkRxMbps = Number((oltTelemetry.totals.uplinkRxMbps + pb.totals.uplink.rxMbps).toFixed(2));
      oltTelemetry.totals.uplinkTxMbps = Number((oltTelemetry.totals.uplinkTxMbps + pb.totals.uplink.txMbps).toFixed(2));
      oltTelemetry.totals.downlinksTotal += pb.totals.downlink.total;
      oltTelemetry.totals.downlinksUp += pb.totals.downlink.up;
      oltTelemetry.totals.ethernetActiveWithData += pb.totals.downlink.activeWithData;
      oltTelemetry.totals.downlinkRxMbps = Number((oltTelemetry.totals.downlinkRxMbps + pb.totals.downlink.rxMbps).toFixed(2));
      oltTelemetry.totals.downlinkTxMbps = Number((oltTelemetry.totals.downlinkTxMbps + pb.totals.downlink.txMbps).toFixed(2));
      oltTelemetry.totals.ponPortsTotal += pb.totals.pon.total;
      oltTelemetry.totals.ponPortsUp += pb.totals.pon.up;
      const onus = t.onuOpticalSnapshot || [];
      oltTelemetry.totals.totalOnus += onus.length;
      oltTelemetry.totals.onlineOnus += onus.filter((o: any) => o.status === 'online').length;
    }

    // Calculate revenue from active customers
    const totalMonthlyRevenue = customersWithPlans
      .filter((c) => c.status === 'active')
      .reduce((sum, c) => sum + (c.servicePlan?.monthlyFee || 0), 0);

    const onlineRatio = totalDevices > 0 ? (onlineDevices / totalDevices) * 100 : 100;
    const techSlaCompliance = totalJobs > 0 ? (completedJobs / totalJobs) * 100 : 100;

    return {
      overview: {
        totalCustomers,
        activeCustomers,
        totalDevices,
        onlineDevices,
        onlineRatio: Number(onlineRatio.toFixed(1)),
        degradedOpticalCount: degradedDevices,
        monthlyRecurringRevenue: totalMonthlyRevenue,
        currency: 'INR',
      },
      networkHealth: {
        uptimePercent: totalDevices > 0 ? Number(onlineRatio.toFixed(2)) : null,
        opticalPowerDistribution: {
          optimal: goodSignal,
          warning: weakSignal,
          critical: degradedDevices,
        },
      },
      operations: {
        totalJobs,
        completedJobs,
        slaComplianceRate: Number(techSlaCompliance.toFixed(1)),
        averageResolutionHours: solved[0] ? Number((solved[0].ms / 3_600_000).toFixed(1)) : null,
      },
      fiberInfrastructure: {
        totalSegments: fiberSegments.length,
        totalFiberDistanceKm: fiberSegments.reduce((sum, s) => sum + (s.lengthMeters || 0), 0) / 1000,
        healthySegments: fiberSegments.filter((s) => s.status === 'healthy').length,
        attenuatedSegments: fiberSegments.filter((s) => s.status === 'attenuated').length,
      },
      support: {
        totalTickets,
        openTickets,
        resolvedIncidents,
        activeIncidents: totalIncidents - resolvedIncidents,
      },
      oltTelemetry,
    };
  }
}
