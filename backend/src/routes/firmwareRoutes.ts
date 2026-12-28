import { approvalGate } from '../middleware/approvalGate.js';
import { Router, Request, Response } from 'express';
import { authenticateToken } from '../middleware/auth.js';
import { requireRole } from '../middleware/rbac.js';
import { Firmware } from '../models/Firmware.js';
import { Device } from '../models/Device.js';
import { DeviceCommand } from '../models/DeviceCommand.js';
import { FirmwareService } from '../services/firmwareService.js';
import { escapeRegex } from '../utils/regex.js';

export const firmwareRouter = Router();

// Firmware binary streaming download endpoint for CPEs (Unauthenticated or Basic/Digest authed)
firmwareRouter.get('/firmware/download/:firmwareId', async (req: Request, res: Response) => {
  try {
    const { firmwareId } = req.params;
    const firmware = await Firmware.findById(firmwareId);
    if (!firmware) {
      return res.status(404).send('Firmware image not found');
    }

    const signedToken = req.query.token ? String(req.query.token) : '';
    const signedExp = req.query.exp ? String(req.query.exp) : '';
    const hasValidSignedUrl = FirmwareService.verifySignedDownloadParams(
      firmware._id,
      firmware.tenantId,
      signedToken,
      signedExp
    );

    if (!hasValidSignedUrl) {
      const authHeader = req.headers.authorization;
      const bearerToken = authHeader && authHeader.startsWith('Bearer ') ? authHeader.split(' ')[1] : null;
      if (!bearerToken) {
        return res.status(401).json({
          success: false,
          error: 'Authentication or valid signed CPE firmware token required.',
        });
      }

      try {
        const jwtSecret =
          process.env.JWT_SECRET ||
          (process.env.NODE_ENV === 'production' ? '' : 'ai-isp-os-dev-only-secret-key-2026');
        const jwtMod = await import('jsonwebtoken');
        const decoded: any = jwtMod.default.verify(bearerToken, jwtSecret);
        if (
          decoded.role !== 'super_admin' &&
          (!decoded.tenantId || decoded.tenantId !== firmware.tenantId.toString())
        ) {
          return res.status(403).json({
            success: false,
            error: 'Forbidden: Firmware image belongs to a different tenant.',
          });
        }
      } catch {
        return res.status(401).json({
          success: false,
          error: 'Invalid or expired firmware access token.',
        });
      }
    }

    FirmwareService.streamFirmwareBinary(req.headers.range, firmware, res);
  } catch (err: any) {
    console.error('[Firmware Download Error]:', err.message);
    res.status(500).send('Internal error downloading firmware binary');
  }
});

/**
 * GET /api/v1/operator/firmware
 * List firmware images for tenant
 */
firmwareRouter.get(
  '/api/v1/operator/firmware',
  authenticateToken as any,
  requireRole(['operator_admin', 'noc_operator']) as any,
  async (req: Request, res: Response) => {
    try {
      const user = (req as any).user;
      const tenantId = user.tenantId;

      const query: any = {};
      if (user.role !== 'super_admin' && tenantId) {
        query.tenantId = tenantId;
      }

      if (req.query.vendor) {
        query.vendor = new RegExp(`^${escapeRegex(String(req.query.vendor).trim())}$`, 'i');
      }
      if (req.query.modelName) {
        query.modelName = new RegExp(`^${escapeRegex(String(req.query.modelName).trim())}$`, 'i');
      }

      const firmwares = await Firmware.find(query).select('-filePath').sort({ createdAt: -1 });
      return res.json({
        success: true,
        count: firmwares.length,
        firmwares,
      });
    } catch (err: any) {
      return res.status(500).json({ success: false, error: err.message });
    }
  }
);

/**
 * POST /api/v1/operator/firmware/upload
 * Receives the firmware file itself (application/octet-stream) and returns an uploadId for registration
 */
firmwareRouter.post(
  '/api/v1/operator/firmware/upload',
  authenticateToken as any,
  requireRole(['operator_admin', 'noc_operator']) as any,
  async (req: Request, res: Response) => {
    try {
      const tenantId = (req as any).user.tenantId;
      if (!tenantId) return res.status(400).json({ success: false, error: 'Open an operator account first.' });
      const upload = await FirmwareService.receiveUpload(tenantId, req);
      return res.status(201).json({ success: true, ...upload });
    } catch (err: any) {
      return res.status(err.statusCode || 500).json({ success: false, error: err.statusCode ? err.message : 'Upload failed' });
    }
  }
);

/**
 * POST /api/v1/operator/firmware/register
 * Register firmware image package with file checksums
 */
firmwareRouter.post(
  '/api/v1/operator/firmware/register',
  authenticateToken as any,
  requireRole(['operator_admin', 'noc_operator']) as any,
  async (req: Request, res: Response) => {
    try {
      const user = (req as any).user;
      const tenantId = user.tenantId;
      const {
        vendor,
        modelName,
        hardwareVersion,
        targetVersion,
        minVersion,
        fileName,
        uploadId,
        description,
      } = req.body;

      if (!vendor || !modelName || !targetVersion || !fileName || !uploadId) {
        return res.status(400).json({
          success: false,
          error: 'Vendor, model, version and an uploaded firmware file are required',
        });
      }

      if (!tenantId) return res.status(400).json({ success: false, error: 'Open an operator account first.' });
      const filePath = FirmwareService.uploadedFilePath(tenantId, String(uploadId));
      if (!filePath) return res.status(400).json({ success: false, error: 'Upload the firmware file first.' });
      const { md5: fileMd5, sha256: fileSha256, size: fileSize } = await FirmwareService.computeFileChecksums(filePath);

      const firmware = await Firmware.create({
        tenantId,
        vendor,
        modelName,
        hardwareVersion,
        targetVersion,
        minVersion,
        fileName,
        fileSize,
        filePath,
        fileMd5,
        fileSha256,
        description,
        isPublished: true,
        uploadedBy: user.id,
      });

      return res.status(201).json({
        success: true,
        message: `Firmware ${targetVersion} for ${vendor} ${modelName} was added.`,
        firmware: { ...firmware.toObject(), filePath: undefined },
      });
    } catch (err: any) {
      return res.status(500).json({ success: false, error: err.message });
    }
  }
);

/**
 * POST /api/v1/operator/firmware/deploy
 * Deploy firmware upgrade to a specific device with pre-flight safety checks
 */
firmwareRouter.post(
  '/api/v1/operator/firmware/deploy',
  authenticateToken as any,
  requireRole(['operator_admin', 'noc_operator']) as any,
  approvalGate as any,
  async (req: Request, res: Response) => {
    try {
      const user = (req as any).user;
      const { deviceId, firmwareId } = req.body;
      const tenantId = user.tenantId;

      if (!deviceId || !firmwareId) {
        return res.status(400).json({
          success: false,
          error: 'Both deviceId and firmwareId are required for deployment',
        });
      }

      // Base URL from request or environment
      const host = req.get('host');
      const protocol = req.protocol;
      const baseUrl = process.env.ACS_FIRMWARE_BASE_URL || `${protocol}://${host}`;

      const result = await FirmwareService.queueFirmwareUpgrade(
        deviceId,
        firmwareId,
        user.id,
        baseUrl,
        tenantId
      );

      if (!result.success) {
        return res.status(422).json({
          success: false,
          error: result.message,
        });
      }

      return res.json({
        success: true,
        message: result.message,
        command: result.command,
      });
    } catch (err: any) {
      return res.status(500).json({ success: false, error: err.message });
    }
  }
);

/**
 * POST /api/v1/operator/firmware/batch-deploy
 * Deploy firmware upgrade to all eligible devices matching vendor and model
 */
firmwareRouter.post(
  '/api/v1/operator/firmware/batch-deploy',
  authenticateToken as any,
  requireRole(['operator_admin', 'noc_operator']) as any,
  approvalGate as any,
  async (req: Request, res: Response) => {
    try {
      const user = (req as any).user;
      const tenantId = user.tenantId;
      const { firmwareId } = req.body;

      if (!firmwareId) {
        return res.status(400).json({ success: false, error: 'firmwareId is required' });
      }

      const firmware = await Firmware.findOne({ _id: firmwareId, tenantId });
      if (!firmware) {
        return res.status(404).json({ success: false, error: 'Firmware not found' });
      }

      // Query online devices for this tenant and model that are not yet on target version
      const escapedModel = String(firmware.modelName || '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const devices = await Device.find({
        tenantId,
        modelName: new RegExp(escapedModel, 'i'),
        status: 'online',
        softwareVersion: { $ne: firmware.targetVersion },
        opticalStatus: { $ne: 'loss_of_signal' },
      });

      const host = req.get('host');
      const protocol = req.protocol;
      const baseUrl = process.env.ACS_FIRMWARE_BASE_URL || `${protocol}://${host}`;

      const deployed: string[] = [];
      const skipped: { serialNumber: string; reason: string }[] = [];

      for (const dev of devices) {
        const queueRes = await FirmwareService.queueFirmwareUpgrade(
          dev._id,
          firmware._id,
          user.id,
          baseUrl,
          tenantId
        );

        if (queueRes.success) {
          deployed.push(dev.serialNumber);
        } else {
          skipped.push({ serialNumber: dev.serialNumber, reason: queueRes.message });
        }
      }

      return res.json({
        success: true,
        message: `Batch deployment processed for ${firmware.vendor} ${firmware.modelName}`,
        deployedCount: deployed.length,
        skippedCount: skipped.length,
        deployed,
        skipped,
      });
    } catch (err: any) {
      return res.status(500).json({ success: false, error: err.message });
    }
  }
);

/**
 * GET /api/v1/operator/firmware/device/:deviceId/status
 * Check firmware upgrade status for a specific device
 */
firmwareRouter.get(
  '/api/v1/operator/firmware/device/:deviceId/status',
  authenticateToken as any,
  requireRole(['operator_admin', 'noc_operator']) as any,
  async (req: Request, res: Response) => {
    try {
      const { deviceId } = req.params;
      const device = await Device.findOne({ _id: deviceId, tenantId: (req as any).user.tenantId });
      if (!device) {
        return res.status(404).json({ success: false, error: 'Device not found' });
      }

      const recentCommands = await DeviceCommand.find({
        deviceId: device._id,
        action: 'FIRMWARE_UPGRADE',
      })
        .sort({ queuedAt: -1, createdAt: -1 })
        .limit(5);

      return res.json({
        success: true,
        currentVersion: device.softwareVersion,
        hardwareVersion: device.hardwareVersion,
        lastSyncStatus: device.lastParameterSyncStatus,
        recentUpgradeCommands: recentCommands,
      });
    } catch (err: any) {
      return res.status(500).json({ success: false, error: err.message });
    }
  }
);
