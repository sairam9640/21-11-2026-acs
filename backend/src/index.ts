import { OffsiteBackup } from './services/offsiteBackup.js';
import { publicRouter } from './routes/publicRoutes.js';
import { payRouter } from './routes/payRoutes.js';
import { InvoiceService } from './services/invoiceService.js';
import { PaymentGatewayService } from './services/paymentGatewayService.js';
import dns from 'dns';
try {
  dns.setDefaultResultOrder('ipv4first');
} catch (_) {}

import express, { Request, Response, NextFunction } from 'express';
import http from 'http';
import { Server as SocketIOServer } from 'socket.io';
import cors from 'cors';
import mongoose from 'mongoose';
import dotenv from 'dotenv';
import jwt from 'jsonwebtoken';
import { resolveTenantContext } from './middleware/tenantIsolation.js';
import { securityHeaders, stripMongoOperators } from './middleware/requestHardening.js';
import { authRouter } from './routes/authRoutes.js';
import { companyRouter } from './routes/companyRoutes.js';
import { RadiusService } from './services/radiusService.js';
import { superAdminRouter } from './routes/superAdminRoutes.js';
import { NetworkAlarms } from './services/networkAlarms.js';
import { RouterOff } from './services/routerOff.js';
import { RouterTimers } from './services/routerTimers.js';
import { operatorRouter, reconcileFleetLiveness } from './routes/operatorRoutes.js';
import { technicianRouter } from './routes/technicianRoutes.js';
import { customerRouter } from './routes/customerRoutes.js';
import { serverSecret } from './utils/serverSecret.js';
import { speedtestRouter } from './routes/speedtestRoutes.js';
import { MetricsService } from './services/metricsService.js';
import { WebhookService } from './services/webhookService.js';
import { ErrorEnvelopeService } from './services/errorEnvelope.js';
import { WhatsAppService } from './services/whatsAppService.js';
import { TokenPayload } from './middleware/auth.js';

import { cwmpRouter } from './routes/cwmpRoutes.js';
import { firmwareRouter } from './routes/firmwareRoutes.js';
import { CwmpService } from './services/cwmpService.js';
import { StunServerService } from './services/stunServerService.js';
import { snmpRouter } from './routes/snmpRoutes.js';
import { SnmpService } from './services/snmpService.js';
import { nocRouter } from './routes/nocRoutes.js';
import { mobileUpdateRouter } from './routes/mobileUpdateRoutes.js';

import fs from 'fs';
import path from 'path';

dotenv.config();

const app = express();
const server = http.createServer(app);

// Enable trust proxy for Nginx reverse proxy so req.hostname and IPs are accurate
app.set('trust proxy', 1);

const PORT = process.env.PORT || 4000;
const CWMP_PORT = process.env.CWMP_PORT ? parseInt(process.env.CWMP_PORT, 10) : 7547;
const CWMP_ALT_PORT = process.env.CWMP_ALT_PORT ? parseInt(process.env.CWMP_ALT_PORT, 10) : 9090;
const MONGODB_URI = process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/ai_isp_os_db';
const JWT_SECRET = serverSecret();
const METRICS_BEARER_TOKEN = (process.env.METRICS_BEARER_TOKEN || '').trim();

// 1. Production CORS Configuration (Strict Origin / Host Verification — Never Reflect Untrusted Origins)
const parseAllowedOriginEntry = (rawEntry: string): { exactOrigin?: string; hostname: string } | null => {
  const trimmed = rawEntry.trim();
  if (!trimmed || trimmed === '*') return null;
  try {
    const parsed = new URL(trimmed.includes('://') ? trimmed : `https://${trimmed}`);
    return {
      exactOrigin: trimmed.includes('://') ? parsed.origin.toLowerCase() : undefined,
      hostname: parsed.hostname.toLowerCase(),
    };
  } catch {
    return null;
  }
};

const configuredOriginEntries = [
  ...(process.env.CORS_ORIGIN || '').split(','),
  process.env.APP_URL || '',
  process.env.ACS_HOST || '',
]
  .map(parseAllowedOriginEntry)
  .filter((entry): entry is NonNullable<typeof entry> => Boolean(entry));

const configuredBaseDomain = (process.env.BASE_DOMAIN || '').trim().replace(/^https?:\/\//, '').split('/')[0].split(':')[0].toLowerCase();

const corsOptionsDelegate: cors.CorsOptionsDelegate<Request> = (req, callback) => {
  const origin = req.headers.origin;
  const baseConfig: cors.CorsOptions = {
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: [
      'Content-Type',
      'Authorization',
      'x-tenant-slug',
      'x-correlation-id',
      'x-hub-signature-256',
      'x-signature',
      'x-event-id',
    ],
  };

  if (!origin) {
    return callback(null, { ...baseConfig, origin: true });
  }

  let originUrl: URL;
  try {
    originUrl = new URL(origin);
  } catch {
    return callback(null, { ...baseConfig, origin: false });
  }

  if (originUrl.protocol !== 'http:' && originUrl.protocol !== 'https:') {
    return callback(null, { ...baseConfig, origin: false });
  }

  const normalizedOrigin = originUrl.origin.toLowerCase();
  const originHost = originUrl.hostname.toLowerCase();

  const isLocalDevOrigin =
    process.env.NODE_ENV !== 'production' &&
    (originHost === 'localhost' || originHost === '127.0.0.1');

  const isConfiguredOrigin = configuredOriginEntries.some((entry) =>
    entry.exactOrigin ? entry.exactOrigin === normalizedOrigin : entry.hostname === originHost
  );

  const isAllowedBaseDomain =
    Boolean(configuredBaseDomain) &&
    (originHost === configuredBaseDomain || originHost.endsWith(`.${configuredBaseDomain}`));

  const reqHostHeader = String(req.headers['x-forwarded-host'] || req.headers.host || '')
    .split(',')[0]
    .trim();
  const reqHostname = reqHostHeader.replace(/:\d+$/, '').toLowerCase();
  const isSameDeploymentHost = Boolean(reqHostname) && originHost === reqHostname;

  const isAllowed = isLocalDevOrigin || isConfiguredOrigin || isAllowedBaseDomain || isSameDeploymentHost;
  return callback(null, { ...baseConfig, origin: isAllowed });
};

app.disable('x-powered-by');
app.use(securityHeaders);
// Before body parsing, tenant lookup and logging: that work would be counted as network delay.
app.use(['/api/speedtest', '/api/v1/speedtest'], speedtestRouter);
app.use(cors(corsOptionsDelegate));
// Support XML / SOAP TR-069 CPE Informs across all standard content types
app.use(express.text({ type: ['text/xml', 'application/xml', 'application/soap+xml', 'text/*', '*/xml'], limit: '25mb' }));
app.use(
  express.json({
    limit: '25mb',
    verify: (req: any, _res, buf) => {
      req.rawBody = buf;
    },
  })
);
app.use(express.urlencoded({ extended: true, limit: '25mb' }));
app.use(stripMongoOperators);
app.use(resolveTenantContext as any);

// Dedicated TR-069 CWMP Application Engine (Isolated for CPE traffic on CWMP_PORT)
const cwmpApp = express();
cwmpApp.set('trust proxy', 1);
cwmpApp.disable('x-powered-by');
// Routers download the speed test file from the address they already use for the ACS
cwmpApp.use('/api/speedtest', speedtestRouter);
cwmpApp.use(cors(corsOptionsDelegate));
// Support all vendor SOAP/XML content types, including missing content-type or raw payloads
cwmpApp.use((req, _res, next) => {
  if (!req.headers['content-type']) {
    req.headers['content-type'] = 'text/xml';
  }
  next();
});
cwmpApp.use(express.text({ type: ['text/xml', 'application/xml', 'application/soap+xml', 'text/*', '*/xml', 'application/octet-stream', '*/*'], limit: '25mb' }));
cwmpApp.use(express.json({ limit: '25mb' }));
cwmpApp.use(express.urlencoded({ extended: true, limit: '25mb' }));
cwmpApp.use(stripMongoOperators);
cwmpApp.use(resolveTenantContext as any);
cwmpApp.use(cwmpRouter);
cwmpApp.use(firmwareRouter);

const cwmpServer = http.createServer(cwmpApp);

// Align Node HTTP keep-alive (> Nginx 65s keepalive_timeout) to prevent socket resets during frequent 60s Inform bursts
server.keepAliveTimeout = 70_000;
server.headersTimeout = 75_000;
cwmpServer.keepAliveTimeout = 70_000;
cwmpServer.headersTimeout = 75_000;
cwmpServer.requestTimeout = 120_000;

// 2. Socket.IO Realtime Engine with Authenticated Handshake
const io = new SocketIOServer(server, {
  cors: {
    origin: (origin, callback) => {
      if (!origin) return callback(null, true);
      const parsed = parseAllowedOriginEntry(origin);
      if (!parsed) return callback(null, false);
      const isLocal =
        process.env.NODE_ENV !== 'production' &&
        (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1');
      const isConfigured = configuredOriginEntries.some((entry) =>
        entry.exactOrigin ? entry.exactOrigin === parsed.exactOrigin : entry.hostname === parsed.hostname
      );
      const isBaseDomain =
        Boolean(configuredBaseDomain) &&
        (parsed.hostname === configuredBaseDomain || parsed.hostname.endsWith(`.${configuredBaseDomain}`));
      return callback(null, isLocal || isConfigured || isBaseDomain);
    },
    methods: ['GET', 'POST'],
    credentials: true,
  },
});

// Socket.io JWT Authentication Middleware
io.use((socket, next) => {
  const token =
    (socket.handshake.auth?.token as string) ||
    (socket.handshake.headers?.authorization?.replace('Bearer ', '') as string) ||
    (socket.handshake.query?.token as string);

  if (token) {
    try {
      const decoded = jwt.verify(token, JWT_SECRET) as TokenPayload;
      socket.data.user = decoded;
      return next();
    } catch {
      // Invalid token
      if (process.env.NODE_ENV === 'production') {
        return next(new Error('Authentication error: Invalid WebSocket session token'));
      }
    }
  }

  // Allow unauthenticated socket in test/dev with guest flag, but disallow tenant room join without verification
  if (process.env.NODE_ENV === 'test' || process.env.NODE_ENV !== 'production') {
    socket.data.user = null;
    return next();
  }

  return next(new Error('Authentication required for WebSocket connection'));
});

// Request Logger & Metrics with Correlation ID
app.use((req: Request, res: Response, next: NextFunction) => {
  const start = Date.now();
  res.on('finish', () => {
    const duration = Date.now() - start;
    MetricsService.recordHttpRequest(res.statusCode);
    console.log(`[${new Date().toISOString()}] ${req.method} ${req.originalUrl} - ${res.statusCode} (${duration}ms)`);
  });
  next();
});

// Database readiness guard for all /api routes (except health/metrics) so transient MongoDB reconnects return 503 instead of 500
app.use('/api', (req: Request, res: Response, next: NextFunction) => {
  if (req.path === '/health' || req.path === '/v1/health' || req.path === '/v1/metrics') {
    return next();
  }
  if (mongoose.connection.readyState !== 1) {
    return res.status(503).json({
      success: false,
      error: 'Database connection is initializing. Please retry in a few seconds.',
      correlationId: (req as any).correlationId,
    });
  }
  return next();
});

// API Routes
app.use('/api/v1/auth', authRouter);
app.use('/api/v1/superadmin', superAdminRouter);
app.use('/api/superadmin', superAdminRouter); // Direct & backward compatibility alias
app.use('/api/v1/company', companyRouter);
app.use('/api/v1/operator', operatorRouter);
app.use('/api/v1/snmp', snmpRouter);
app.use('/api/v1/operator/snmp', snmpRouter);
app.use('/api/v1/noc', nocRouter);
app.use('/api/v1/operator/noc', nocRouter);
app.use('/api/v1/mobile', mobileUpdateRouter);
app.use('/api/v1/technician', technicianRouter);
app.use('/api/v1/customer', customerRouter);
app.use('/api/v1/pay', payRouter);
app.use('/api/v1/public', publicRouter);

// Inbound TR-069 CWMP and Firmware routes (Port 4000 fallback)
app.use(cwmpRouter);
app.use(firmwareRouter);

// 3. Global Public Health & Dependency Readiness Endpoints
app.get('/health/live', (req: Request, res: Response) => {
  res.json({ status: 'alive', uptimeSeconds: process.uptime(), timestamp: new Date() });
});

app.get('/health/ready', (req: Request, res: Response) => {
  const isDbConnected = mongoose.connection.readyState === 1;
  if (!isDbConnected) {
    return res.status(503).json({ status: 'not_ready', database: 'disconnected' });
  }
  return res.json({ status: 'ready', database: 'connected', timestamp: new Date() });
});

app.get('/health/version', (req: Request, res: Response) => {
  res.json({
    version: '1.0.0-prod',
    environment: process.env.NODE_ENV || 'production',
    commit: 'master-part-3-1',
    timestamp: new Date(),
  });
});

// 4. Protected Observability & Metrics Endpoints (Protected by Bearer Token or Super Admin JWT)
const authenticateMetrics = (req: Request, res: Response, next: NextFunction) => {
  const authHeader = req.headers['authorization'];
  const token = authHeader && authHeader.startsWith('Bearer ') ? authHeader.split(' ')[1] : null;

  if (!token) {
    return res.status(401).json({
      success: false,
      error: 'Authentication required to access observability metrics endpoint.',
    });
  }

  // Check static scraper token (only when configured) or valid JWT
  if (METRICS_BEARER_TOKEN && token === METRICS_BEARER_TOKEN) {
    return next();
  }

  try {
    const decoded = jwt.verify(token, JWT_SECRET) as TokenPayload;
    if (decoded && (decoded.role === 'super_admin' || decoded.role === 'operator_admin')) {
      return next();
    }
  } catch {
    // fall through
  }

  return res.status(403).json({
    success: false,
    error: 'Forbidden: Insufficient privileges for metrics telemetry.',
  });
};

app.get('/metrics', authenticateMetrics, (req: Request, res: Response) => {
  res.setHeader('Content-Type', 'text/plain');
  res.send(MetricsService.getPrometheusText());
});

app.get('/api/v1/metrics', authenticateMetrics, (req: Request, res: Response) => {
  res.setHeader('Content-Type', 'text/plain');
  res.send(MetricsService.getPrometheusText());
});

app.get('/api/v1/health', authenticateMetrics, (req: Request, res: Response) => {
  res.json(MetricsService.getMetricsSnapshot());
});

app.get('/api/health', authenticateMetrics, (req: Request, res: Response) => {
  res.json(MetricsService.getMetricsSnapshot());
});

// 5. Inbound Webhooks with Mandatory HMAC-SHA256 Signature Verification
app.post('/api/v1/webhooks/whatsapp', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const signature = (req.headers['x-hub-signature-256'] as string) || '';
    const rawBodyBuf = (req as any).rawBody as Buffer | undefined;
    const rawBody = rawBodyBuf ? rawBodyBuf.toString('utf8') : JSON.stringify(req.body);

    if (!signature || !WebhookService.validateSignature('WHATSAPP', rawBody, signature)) {
      return ErrorEnvelopeService.formatError(
        res,
        'UNAUTHORIZED',
        'Missing or invalid HMAC-SHA256 webhook signature in x-hub-signature-256',
        401
      );
    }

    const eventId = (req.headers['x-event-id'] as string) || `wh_evt_${Date.now()}`;
    const result = await WebhookService.processWebhook({
      eventId,
      provider: 'WHATSAPP',
      eventType: req.body?.eventType || 'message.received',
      timestamp: new Date().toISOString(),
      data: req.body,
    });

    return res.json({ success: true, ...result });
  } catch (err) {
    return next(err);
  }
});

app.post('/api/v1/webhooks/billing', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const signature = (req.headers['x-signature'] as string) || '';
    const rawBodyBuf = (req as any).rawBody as Buffer | undefined;
    const rawBody = rawBodyBuf ? rawBodyBuf.toString('utf8') : JSON.stringify(req.body);

    if (!signature || !WebhookService.validateSignature('STRIPE', rawBody, signature)) {
      return ErrorEnvelopeService.formatError(
        res,
        'UNAUTHORIZED',
        'Missing or invalid cryptographic payment signature in x-signature',
        401
      );
    }

    const eventId = (req.headers['x-event-id'] as string) || `bill_evt_${Date.now()}`;
    const result = await WebhookService.processWebhook({
      eventId,
      provider: 'STRIPE',
      eventType: req.body?.eventType || 'invoice.paid',
      timestamp: new Date().toISOString(),
      data: req.body,
    });

    return res.json({ success: true, ...result });
  } catch (err) {
    return next(err);
  }
});

// 6. Enterprise Plugin-Based Multi-Gateway Payment Webhooks
app.post('/api/v1/webhooks/payments/:gateway/:tenantSlug', async (req: Request, res: Response) => {
  try {
    const { gateway, tenantSlug } = req.params;
    const rawBodyBuf = (req as any).rawBody as Buffer | undefined;
    const result = await (await import('./services/paymentGatewayService.js')).PaymentGatewayService.handleWebhook({
      gateway: gateway.toUpperCase() as any,
      tenantSlug,
      rawBody: req.body,
      rawBodyString: rawBodyBuf ? rawBodyBuf.toString('utf8') : undefined,
      headers: req.headers,
    });
    return res.status(result.success ? 200 : 400).json(result);
  } catch (err: any) {
    const status = err?.statusCode === 401 || err?.name === 'WebhookSignatureError' ? 401 : 400;
    return res.status(status).json({ success: false, error: err.message });
  }
});

// Frontend SPA Single-Page Application Serving & Fallback
const frontendDist = process.env.FRONTEND_DIST || '/var/www/ai-isp-os/frontend/dist';
if (fs.existsSync(frontendDist)) {
  app.use(express.static(frontendDist));
  app.get('*', (req: Request, res: Response, next: NextFunction) => {
    if (req.path.startsWith('/api') || req.path.startsWith('/cwmp') || req.path.startsWith('/usp') || req.path.startsWith('/socket.io')) {
      return next();
    }
    return res.sendFile(path.join(frontendDist, 'index.html'));
  });
}

// 6. Authorized WebSocket Connection & Room Scoping
const companyOwns = async (userId: string, tenant: Record<string, unknown>): Promise<boolean> => {
  const { User } = await import('./models/User.js');
  const { Tenant } = await import('./models/Tenant.js');
  const admin = await User.findOne({ _id: userId, role: 'company_admin', status: 'active' }).select('companyId').lean();
  return Boolean(admin?.companyId && (await Tenant.exists({ ...tenant, companyId: admin.companyId })));
};

io.on('connection', (socket) => {
  const user = socket.data.user;

  // Allow joining tenant room only if the authenticated token matches the tenant
  socket.on('join:tenant', async (requestedSlug: string) => {
    if (!user) {
      return socket.emit('error', { message: 'Authentication required to join tenant events' });
    }
    const cleanSlug = String(requestedSlug || '').trim().toLowerCase();
    if (!cleanSlug) {
      return socket.emit('error', { message: 'Tenant slug is required' });
    }
    if (user.role === 'super_admin') {
      socket.join(`tenant:${cleanSlug}`);
      return socket.emit('joined:tenant', { tenantSlug: cleanSlug });
    }
    if (user.role === 'company_admin') {
      if (await companyOwns(user.userId, { slug: cleanSlug })) {
        socket.join(`tenant:${cleanSlug}`);
        return socket.emit('joined:tenant', { tenantSlug: cleanSlug });
      }
      return socket.emit('error', { message: 'Forbidden: this operator does not belong to your company' });
    }
    if (!user.tenantId) {
      return socket.emit('error', { message: 'Forbidden: Unauthorized tenant event subscription' });
    }
    try {
      const { Tenant } = await import('./models/Tenant.js');
      const userTenant = await Tenant.findById(user.tenantId).select('slug');
      if (userTenant && userTenant.slug.toLowerCase() === cleanSlug) {
        socket.join(`tenant:${cleanSlug}`);
        return socket.emit('joined:tenant', { tenantSlug: cleanSlug });
      }
    } catch {
      // fall through to forbidden error
    }
    return socket.emit('error', { message: 'Forbidden: Cross-tenant WebSocket room subscription denied' });
  });

  socket.on('subscribe:device', async (deviceId: string) => {
    if (!user) {
      return socket.emit('error', { message: 'Authentication required to subscribe to device telemetry' });
    }
    const cleanDeviceId = String(deviceId || '').trim();
    if (!cleanDeviceId) return;
    if (user.role === 'super_admin') {
      socket.join(`device:${cleanDeviceId}`);
      return;
    }
    if (user.role === 'company_admin') {
      const { Device } = await import('./models/Device.js');
      const device = await Device.findById(cleanDeviceId).select('tenantId').lean().catch(() => null);
      if (device?.tenantId && (await companyOwns(user.userId, { _id: device.tenantId }))) socket.join(`device:${cleanDeviceId}`);
      return;
    }
    if (!user.tenantId) {
      return socket.emit('error', { message: 'Forbidden: Tenant scope missing for device subscription' });
    }
    try {
      const { Device } = await import('./models/Device.js');
      const ownsDevice = await Device.exists({ _id: cleanDeviceId, tenantId: user.tenantId });
      if (ownsDevice) {
        socket.join(`device:${cleanDeviceId}`);
        return;
      }
    } catch {
      // Invalid ObjectId or lookup failure -> deny
    }
    return socket.emit('error', { message: 'Forbidden: Cannot subscribe to device outside your tenant' });
  });

  socket.on('disconnect', () => {
    // Clean up connection
  });
});

// Export realtime event dispatcher
export const realtimeEvents = {
  emitToTenant: (tenantSlug: string, event: string, data: any) => {
    io.to(`tenant:${tenantSlug}`).emit(event, data);
  },
  emitToDevice: (deviceId: string, event: string, data: any) => {
    io.to(`device:${deviceId}`).emit(event, data);
  },
};

// Global Error Handler to guarantee JSON responses with accurate HTTP status codes
app.use((err: any, req: express.Request, res: express.Response, next: express.NextFunction) => {
  console.error('[API Global Error Handler]:', err);
  if (res.headersSent) {
    return next(err);
  }
  let statusCode = err?.status || err?.statusCode || 500;
  if (statusCode === 500) {
    if (err?.type === 'entity.parse.failed' || err instanceof SyntaxError) {
      statusCode = 400;
    } else if (err?.name === 'CastError' || err?.name === 'ValidationError' || err?.name === 'BSONError') {
      statusCode = 400;
    } else if (err?.code === 11000) {
      statusCode = 409;
    } else if (
      err?.name === 'MongoNetworkError' ||
      err?.name === 'MongoServerSelectionError' ||
      err?.name === 'MongooseServerSelectionError'
    ) {
      statusCode = 503;
    }
  }
  return res.status(statusCode).json({
    success: false,
    error:
      statusCode >= 500 && process.env.NODE_ENV === 'production'
        ? 'Something went wrong on the server. Please try again.'
        : err?.message || 'Internal server error occurred.',
    correlationId: (req as any).correlationId,
  });
});

// Database Connection & Server Initialization
const connectMongoWithRetry = async (maxAttempts = 60, delayMs = 3000): Promise<void> => {
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    if (mongoose.connection.readyState === 1) return;
    try {
      await mongoose.connect(MONGODB_URI, { serverSelectionTimeoutMS: 5000 });
      console.log('Connected to MongoDB database successfully.');
      return;
    } catch (err: any) {
      console.error(`[MongoDB] Connection attempt ${attempt}/${maxAttempts} failed: ${err?.message || err}`);
      if (attempt === maxAttempts) throw err;
      await new Promise((resolve) => setTimeout(resolve, delayMs));
    }
  }
};

export const startServer = async () => {
  try {
    if (process.env.NODE_ENV === 'production') {
      const requiredProductionVars = ['JWT_SECRET'];
      const missing = requiredProductionVars.filter((v) => !process.env[v]);
      if (missing.length > 0) {
        throw new Error(`FATAL: Mandatory production security environment variables are missing: ${missing.join(', ')}`);
      }

      // .env.example is public, so a key copied from it unchanged is known to everyone.
      const copied = Object.keys(process.env).filter((name) => /(SECRET|KEY|TOKEN|PASSWORD|SALT|PASS)$/.test(name) && /^generate_/.test(process.env[name] || ''));
      if (copied.length > 0) {
        console.error(`[SECURITY WARNING] Still set to the public example text: ${copied.join(', ')}. Put your own random values in .env.`);
      }

      const recommendedVars = [
        'METRICS_BEARER_TOKEN',
        'PAYMENT_SECRET_MASTER_KEY',
        'PAYMENT_SECRET_SALT',
        'WHATSAPP_WEBHOOK_SECRET',
        'STRIPE_WEBHOOK_SECRET',
        'RAZORPAY_WEBHOOK_SECRET',
      ];
      const missingRecommended = recommendedVars.filter((v) => !process.env[v]);
      if (missingRecommended.length > 0) {
        console.warn(`[SECURITY WARNING] Optional production security variables are unset: ${missingRecommended.join(', ')}. Automatic fallback mechanisms and fail-closed protections are active.`);
      }
    }

    if (process.env.NODE_ENV !== 'test') {
      process.on('unhandledRejection', (reason: any) => {
        console.error('[Process Guard] Unhandled Promise Rejection:', reason?.stack || reason?.message || reason);
      });
      process.on('uncaughtException', (err: any) => {
        console.error('[Process Guard] Uncaught Exception:', err?.stack || err?.message || err);
        if (err?.code === 'EADDRINUSE' || String(err?.message || '').includes('FATAL:')) {
          process.exit(1);
        }
      });
    }

    await connectMongoWithRetry(process.env.NODE_ENV === 'test' ? 1 : 60, 3000);

    if (process.env.NODE_ENV !== 'test') {
      const { encryptStoredSecrets } = await import('./services/secretStorage.js');
      encryptStoredSecrets()
        .then(({ changed }) => changed && console.log(`[Secrets] Encrypted the passwords in ${changed} older records.`))
        .catch((err: any) => console.error('[Secrets] Could not encrypt older records, will try at the next start:', err?.message || err));

      server.listen(PORT, () => {
        console.log(`AI ISP OS Backend Engine running on http://localhost:${PORT}`);
        // Initialize background WhatsApp Web Baileys multi-device engine
        WhatsAppService.initBaileysSocket().catch((err: any) => {
          console.warn('[WhatsAppService] Background Baileys socket spin-up:', err.message);
        });

        // Initialize Strictly Read-Only SNMP & OLT/Switch NMS Module
        SnmpService.registerRealtimeEmitter((slug, evt, data) => {
          realtimeEvents.emitToTenant(slug, evt, data);
        });
        CwmpService.registerRealtimeEmitter((slug, evt, data) => {
          realtimeEvents.emitToTenant(slug, evt, data);
        });
        SnmpService.startBackgroundPoller(15_000);
        SnmpService.startTrapReceiver();
        StunServerService.start();

        // Background TR-069 Fleet Liveness Reconciliation (every 2 minutes)
        setInterval(async () => {
          try {
            const { Tenant } = await import('./models/Tenant.js');
            const activeTenants = await Tenant.find({ status: 'active' }).select('_id slug').lean();
            for (const t of activeTenants) {
              const changed = await reconcileFleetLiveness(t._id as any);
              if (changed > 0 && (t as any).slug) {
                realtimeEvents.emitToTenant((t as any).slug, 'fleet:liveness', {
                  updatedCount: changed,
                  timestamp: new Date().toISOString(),
                });
              }
            }
          } catch (err: any) {
            console.warn('[Liveness Worker] Background reconciliation error:', err?.message || err);
          }
        }, 120_000);
        // PPPoE sign-in for the operators' MikroTiks, and lines that no longer match the plan
        if (process.env.RADIUS_ENABLED !== 'false') {
          void RadiusService.start();
          let matching = false;
          setInterval(() => {
            if (matching) return;
            matching = true;
            void RadiusService.matchSessions().catch((err: any) => console.error('[RADIUS]', err?.message || err)).finally(() => (matching = false));
          }, 20_000);
        }
        // OLT not reachable, fibre cut and power cut alarms
        NetworkAlarms.onEvent((slug, data) => realtimeEvents.emitToTenant(slug, 'network:alarm', data));
        setInterval(() => void OffsiteBackup.run().catch((err: any) => console.error('[Backup copy]', err?.message || err)), 30 * 60_000);
        setInterval(() => void OffsiteBackup.clean().catch((err: any) => console.error('[Old data]', err?.message || err)), 6 * 3_600_000);
        setInterval(() => void NetworkAlarms.run().catch((err: any) => console.error('[Alarms]', err?.message || err)), 60_000);
        // One router that stays off, and the times set on single routers
        setInterval(() => {
          void RouterOff.run().catch((err: any) => console.error('[Router off]', err?.message || err));
          void RouterTimers.run().catch((err: any) => console.error('[Timers]', err?.message || err));
        }, 60_000);
        // Automatic rules every minute; plan reminders decide themselves whether today is done
        setInterval(async () => {
          const { AutomationEngineService } = await import('./services/automationEngineService.js');
          await AutomationEngineService.runDue().catch((err: any) => console.error('[Automation]', err?.message || err));
        }, 60_000);
        setInterval(async () => {
          const { CustomerPlanService } = await import('./services/customerPlanService.js');
          await CustomerPlanService.runDailyReminders().catch((err: any) => console.error('[Plan reminders]', err?.message || err));
        }, 10 * 60_000);
        // One signal reading an hour per router, for the graph of the last half year
        setInterval(async () => {
          const { SignalHistory } = await import('./services/signalHistory.js');
          await SignalHistory.sample().catch((err: any) => console.error('[Signal history]', err?.message || err));
        }, 60 * 60_000);
        setInterval(async () => {
          const { DailySummary } = await import('./services/dailySummary.js');
          await DailySummary.run().catch((err: any) => console.error('[Daily summary]', err?.message || err));
        }, 5 * 60_000);
        // Bills that are due, invoices that did not go out yet, unpaid reminders, payments without a gateway message
        setInterval(() => {
          void InvoiceService.runDue().catch((err: any) => console.error('[Invoices]', err?.message || err));
          void PaymentGatewayService.checkWaiting().catch((err: any) => console.error('[Payments]', err?.message || err));
        }, 5 * 60_000);
        // Auto-restore saved operator tenant WhatsApp sessions
        WhatsAppService.initAllTenantSockets().catch((err: any) => {
          console.warn('[WhatsAppService] Background tenant sockets spin-up:', err.message);
        });
      });

      // Dedicated TR-069 CWMP Server (Port 7547 standard)
      if (CWMP_PORT !== Number(PORT)) {
        cwmpServer.listen(CWMP_PORT, '0.0.0.0', () => {
          CwmpService.registerListeningPort(CWMP_PORT);
          console.log(`[CWMP Server] Dedicated TR-069 CWMP Engine running on port ${CWMP_PORT}`);
        });
        cwmpServer.on('error', (err: any) => {
          if (err.code === 'EADDRINUSE') {
            console.warn(`[CWMP Server] Port ${CWMP_PORT} is in use; TR-069 routes remain active on main port ${PORT}`);
          } else {
            console.warn(`[CWMP Server] Dedicated port ${CWMP_PORT} warning:`, err.message);
          }
        });
      }

      // Alternate TR-069 CWMP Server (Port 9090 - Unblocked ISP Port)
      if (CWMP_ALT_PORT !== CWMP_PORT && CWMP_ALT_PORT !== Number(PORT)) {
        const altCwmpServer = http.createServer(cwmpApp);
        altCwmpServer.keepAliveTimeout = 70_000;
        altCwmpServer.headersTimeout = 75_000;
        altCwmpServer.requestTimeout = 120_000;
        altCwmpServer.listen(CWMP_ALT_PORT, '0.0.0.0', () => {
          CwmpService.registerListeningPort(CWMP_ALT_PORT);
          console.log(`[CWMP Alt Server] Alternate TR-069 CWMP Engine running on port ${CWMP_ALT_PORT} (Unblocked ISP Port)`);
        });
        altCwmpServer.on('error', (err: any) => {
          if (err.code === 'EADDRINUSE') {
            console.warn(`[CWMP Alt Server] Port ${CWMP_ALT_PORT} is already in use.`);
          } else {
            console.warn(`[CWMP Alt Server] Port ${CWMP_ALT_PORT} notice:`, err.message);
          }
        });
      }
    }
  } catch (error) {
    console.error('Failed to connect to database or start server:', error);
    if (process.env.NODE_ENV !== 'test') {
      process.exit(1);
    }
  }
};

startServer();

export { app, server, cwmpApp, cwmpServer };
