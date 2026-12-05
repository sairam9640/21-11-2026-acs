import { Router, Request, Response } from 'express';
import express from 'express';
import fs from 'fs';
import path from 'path';
import { authenticateToken } from '../middleware/auth.js';
import { requireRole } from '../middleware/rbac.js';

export const mobileUpdateRouter = Router();

const MOBILE_DIR = process.env.MOBILE_RELEASE_DIR || path.resolve(process.cwd(), 'uploads', 'mobile');
const APK_PATH = path.join(MOBILE_DIR, 'app-release.apk');
const META_PATH = path.join(MOBILE_DIR, 'release.json');

interface MobileReleaseMeta {
  versionName: string;
  versionCode: number;
  releaseNotes: string;
  downloadUrl?: string;
  sizeBytes?: number;
  updatedAt: string;
}

function readReleaseMeta(): MobileReleaseMeta {
  try {
    if (fs.existsSync(META_PATH)) {
      const parsed = JSON.parse(fs.readFileSync(META_PATH, 'utf8'));
      if (parsed && Number(parsed.versionCode) > 0) {
        return {
          versionName: String(parsed.versionName || '1.0.2'),
          versionCode: Number(parsed.versionCode),
          releaseNotes: String(parsed.releaseNotes || ''),
          downloadUrl: parsed.downloadUrl ? String(parsed.downloadUrl) : undefined,
          sizeBytes: parsed.sizeBytes ? Number(parsed.sizeBytes) : undefined,
          updatedAt: String(parsed.updatedAt || new Date().toISOString()),
        };
      }
    }
  } catch {
    // Fallback to defaults if metadata file is unreadable
  }
  return {
    versionName: process.env.MOBILE_APP_VERSION_NAME || '1.0.2',
    versionCode: Number(process.env.MOBILE_APP_VERSION_CODE || 3),
    releaseNotes: process.env.MOBILE_APP_RELEASE_NOTES || 'Quick Actions Broadband Details, Multi-Slot/TR-181 PPPoE, Wi-Fi & Offline fixes, and In-App OTA Updater.',
    downloadUrl: process.env.MOBILE_APP_DOWNLOAD_URL || undefined,
    updatedAt: new Date().toISOString(),
  };
}

/**
 * Public check for latest Android / mobile build version & OTA download link
 */
mobileUpdateRouter.get('/version', (_req: Request, res: Response) => {
  const meta = readReleaseMeta();
  const hasLocalApk = fs.existsSync(APK_PATH);
  const localStats = hasLocalApk ? fs.statSync(APK_PATH) : null;
  const downloadUrl = meta.downloadUrl || (hasLocalApk ? '/api/v1/mobile/download' : null);

  return res.json({
    success: true,
    versionName: meta.versionName,
    versionCode: meta.versionCode,
    apkAvailable: Boolean(hasLocalApk || meta.downloadUrl),
    downloadUrl,
    sizeBytes: localStats?.size ?? meta.sizeBytes ?? null,
    releaseNotes: meta.releaseNotes,
    updatedAt: meta.updatedAt,
  });
});

/**
 * Direct APK stream download for in-app Android PackageInstaller
 */
mobileUpdateRouter.get('/download', (_req: Request, res: Response) => {
  if (!fs.existsSync(APK_PATH)) {
    return res.status(404).json({
      success: false,
      error: 'No APK release binary has been uploaded to this server yet.',
    });
  }
  const meta = readReleaseMeta();
  const stat = fs.statSync(APK_PATH);
  const safeName = `ai-isp-os-v${meta.versionName.replace(/[^a-zA-Z0-9._-]/g, '_')}.apk`;

  res.setHeader('Content-Type', 'application/vnd.android.package-archive');
  res.setHeader('Content-Disposition', `attachment; filename="${safeName}"`);
  res.setHeader('Content-Length', String(stat.size));
  res.setHeader('Cache-Control', 'no-store');
  const stream = fs.createReadStream(APK_PATH);
  return stream.pipe(res);
});

/**
 * Upload new Android APK binary (application/vnd.android.package-archive or application/octet-stream)
 * or JSON release metadata override. Protected to super_admin / operator_admin.
 */
mobileUpdateRouter.post(
  '/release',
  authenticateToken,
  requireRole(['super_admin', 'operator_admin']),
  express.raw({
    type: ['application/vnd.android.package-archive', 'application/octet-stream'],
    limit: '150mb',
  }),
  (req: Request, res: Response) => {
    try {
      fs.mkdirSync(MOBILE_DIR, { recursive: true });
      const prev = readReleaseMeta();

      const versionName = String(
        req.headers['x-version-name'] || req.query.versionName || (req.body as any)?.versionName || prev.versionName
      ).trim();
      const rawCode = Number(
        req.headers['x-version-code'] || req.query.versionCode || (req.body as any)?.versionCode || prev.versionCode
      );
      const versionCode = Number.isFinite(rawCode) && rawCode > 0 ? rawCode : prev.versionCode;
      const releaseNotes = String(
        req.headers['x-release-notes'] || req.query.releaseNotes || (req.body as any)?.releaseNotes || prev.releaseNotes
      ).trim();

      let sizeBytes = prev.sizeBytes;
      let downloadUrl = (req.body as any)?.downloadUrl ? String((req.body as any).downloadUrl).trim() : undefined;

      if (Buffer.isBuffer(req.body) && req.body.length > 0) {
        fs.writeFileSync(APK_PATH, req.body);
        sizeBytes = req.body.length;
        downloadUrl = '/api/v1/mobile/download';
      }

      const nextMeta: MobileReleaseMeta = {
        versionName,
        versionCode,
        releaseNotes,
        ...(downloadUrl ? { downloadUrl } : {}),
        ...(sizeBytes ? { sizeBytes } : {}),
        updatedAt: new Date().toISOString(),
      };
      fs.writeFileSync(META_PATH, JSON.stringify(nextMeta, null, 2));

      return res.json({
        success: true,
        ...nextMeta,
        apkAvailable: fs.existsSync(APK_PATH) || Boolean(downloadUrl),
      });
    } catch (err: any) {
      return res.status(500).json({
        success: false,
        error: err?.message || 'Failed to publish mobile release',
      });
    }
  }
);
