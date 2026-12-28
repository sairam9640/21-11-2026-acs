import { Router, Response } from 'express';
import { Types } from 'mongoose';
import { AuthenticatedRequest, requireTenant } from '../middleware/tenantIsolation.js';
import { authenticateToken } from '../middleware/auth.js';
import { requireRole } from '../middleware/rbac.js';
import { TechnicianJob } from '../models/TechnicianJob.js';
import { Tenant } from '../models/Tenant.js';
import { Device } from '../models/Device.js';
import { Ticket } from '../models/Ticket.js';
import { Incident } from '../models/Incident.js';
import { recordAuditLog } from '../middleware/audit.js';

export const technicianRouter = Router();

/** A technician sees only jobs assigned to them; the operator admin sees every job of their own ISP. */
const jobFilter = (req: AuthenticatedRequest) => ({
  _id: Types.ObjectId.isValid(req.params.id) ? req.params.id : null,
  tenantId: new Types.ObjectId(req.tenantId),
  ...(req.user!.role === 'technician' ? { technicianUserId: new Types.ObjectId(req.user!.id) } : {}),
});

technicianRouter.use(authenticateToken);
technicianRouter.use(requireTenant);
technicianRouter.use(requireRole(['technician', 'operator_admin']));

/**
 * 11.1 Technician Job Queue
 */
technicianRouter.get('/jobs', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const technicianUserId = new Types.ObjectId(req.user!.id);
    const { status } = req.query;

    const query: any = {
      tenantId: new Types.ObjectId(req.tenantId),
      technicianUserId,
    };

    if (status && status !== 'all') {
      query.status = status;
    }

    const jobs = await TechnicianJob.find(query)
      .select('-evidence.photoUrls')
      .populate('customerId', 'fullName phone address servicePlan')
      .sort({ priority: -1, scheduledDate: 1 });

    return res.json({ success: true, jobs });
  } catch (error: any) {
    return res.status(500).json({ success: false, error: error.message });
  }
});

/**
 * 11.2 Technician Job Detail
 */
technicianRouter.get('/jobs/:id', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const job = await TechnicianJob.findOne(jobFilter(req))
      .populate('customerId')
      .populate('incidentId');

    if (!job) return res.status(404).json({ success: false, error: 'Job not found' });

    const customer = job.customerId as any;
    let device = null;
    if (customer?.assignedDeviceId) {
      device = await Device.findOne({ _id: customer.assignedDeviceId, tenantId: job.tenantId });
    }

    return res.json({
      success: true,
      job,
      customer,
      device,
      fiberDrop: customer?.fiberDropInfo,
    });
  } catch (error: any) {
    return res.status(500).json({ success: false, error: error.message });
  }
});

/**
 * Update Checklist Progress
 */
technicianRouter.patch('/jobs/:id/checklist', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { stepId, completed } = req.body;
    const job = await TechnicianJob.findOne(jobFilter(req));
    if (!job) return res.status(404).json({ success: false, error: 'Job not found' });

    const item = job.guidedChecklist.find((c) => c.id === stepId);
    if (item) {
      item.completed = completed === true;
      item.completedAt = completed ? new Date() : undefined;
    }

    if (job.status === 'assigned') {
      job.status = 'in_progress';
      job.startedAt = new Date();
    }

    await job.save();
    return res.json({ success: true, job });
  } catch (error: any) {
    return res.status(500).json({ success: false, error: error.message });
  }
});

/**
 * 11.3 Technician Field Diagnostics & Live Optical Power Measurement
 */
technicianRouter.post('/jobs/:id/measure-optical', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const reading = Number(req.body?.postRxPowerDbm);
    if (req.body?.postRxPowerDbm === '' || req.body?.postRxPowerDbm == null || !Number.isFinite(reading) || reading > 10 || reading < -60) {
      return res.status(400).json({ success: false, error: 'Enter the power meter reading in dBm, between -60 and 10.' });
    }
    const job = await TechnicianJob.findOne(jobFilter(req));
    if (!job) return res.status(404).json({ success: false, error: 'Job not found' });

    // Kept as job evidence only: the device record holds what the ONT itself reports.
    const before = job.evidence.preRxPowerDbm;
    job.evidence.postRxPowerDbm = reading;
    await job.save();

    const { warningDbm = -24.5, criticalDbm = -27 } = (await Tenant.findById(job.tenantId).select('opticalThresholds').lean())?.opticalThresholds || {};
    return res.json({
      success: true,
      measuredPowerDbm: reading,
      comparison: {
        beforeDbm: before ?? null,
        afterDbm: reading,
        deltaImprovementDb: before != null ? Number((reading - before).toFixed(2)) : null,
        status: reading <= criticalDbm ? 'CRITICAL' : reading <= warningDbm ? 'WARNING' : 'OPTIMAL',
      },
    });
  } catch (error: any) {
    return res.status(500).json({ success: false, error: error.message });
  }
});

/**
 * Submit Job Closure Evidence
 */
technicianRouter.post('/jobs/:id/complete', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { photoUrls, customerSignatureUrl } = req.body;
    const technicianNotes = String(req.body?.technicianNotes || '').trim();
    if (technicianNotes.length < 5) {
      return res.status(400).json({ success: false, error: 'Write what was done before closing the job.' });
    }
    const job = await TechnicianJob.findOne(jobFilter(req));
    if (!job) return res.status(404).json({ success: false, error: 'Job not found' });

    if (job.status === 'completed' || job.status === 'cancelled') {
      return res.status(409).json({ success: false, error: `This job is already ${job.status}.` });
    }
    const photos = (Array.isArray(photoUrls) ? photoUrls.map(String) : []).slice(0, 6);
    if (photos.some((p) => !/^data:image\/(?:jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(p) || p.length > 700_000)) {
      return res.status(400).json({ success: false, error: 'These photos cannot be used. Take them again.' });
    }
    const rules: any = await Tenant.findById(job.tenantId).select('technicianRules').lean();
    if (rules?.technicianRules?.photoToClose && !photos.length && !job.evidence.photoUrls?.length) {
      return res.status(422).json({ success: false, code: 'PHOTO_NEEDED', error: 'Add a photo of the finished work before closing the job.' });
    }
    job.evidence.technicianNotes = technicianNotes;
    if (photos.length) job.evidence.photoUrls = photos;
    if (customerSignatureUrl) job.evidence.customerSignatureUrl = String(customerSignatureUrl);
    job.status = 'completed';
    job.completedAt = new Date();
    await job.save();

    if (job.incidentId) {
      await Incident.updateOne({ _id: job.incidentId, tenantId: job.tenantId }, {
        status: 'resolved',
        resolvedAt: new Date(),
        resolutionSummary: `Resolved by Technician ${req.user!.email}: ${technicianNotes}`,
      });
    }

    if (job.ticketId) {
      await Ticket.updateOne({ _id: job.ticketId, tenantId: job.tenantId }, {
        status: 'resolved',
        closedAt: new Date(),
        resolutionNotes: technicianNotes,
      });
    }

    await recordAuditLog({
      tenantId: req.tenantId!,
      actorId: req.user!.id,
      actorEmail: req.user!.email,
      actorRole: req.user!.role,
      action: 'TECHNICIAN_JOB_COMPLETED',
      targetResource: 'TechnicianJob',
      targetId: job._id.toString(),
      targetIdentifier: job.jobNumber,
      afterState: job.toObject(),
      correlationId: req.correlationId || `tech_comp_${Date.now()}`,
    });

    return res.json({ success: true, message: 'Job closed.', job });
  } catch (error: any) {
    return res.status(500).json({ success: false, error: error.message });
  }
});
