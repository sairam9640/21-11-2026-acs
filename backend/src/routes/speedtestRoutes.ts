import crypto from 'crypto';
import { Router, Request, Response, NextFunction } from 'express';

export const speedtestRouter = Router();

// Pre-generated 1 MB incompressible cryptographically-random pool so proxies/gzip cannot fake higher throughput
const RANDOM_POOL_SIZE = 1024 * 1024;
const CHUNK_SIZE = 64 * 1024; // 64 KB
const randomPool = crypto.randomBytes(RANDOM_POOL_SIZE);

interface OoklaServerRef {
  id: string;
  name: string;
  sponsor: string;
  country: string;
  host: string;
  distanceKm?: number;
  url?: string;
}

let cachedOoklaServers: OoklaServerRef[] = [];
let cachedOoklaAt = 0;

async function fetchNearestOoklaReferenceServers(): Promise<OoklaServerRef[]> {
  if (cachedOoklaServers.length > 0 && Date.now() - cachedOoklaAt < 10 * 60 * 1000) {
    return cachedOoklaServers;
  }
  try {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 2500);
    const resp = await fetch('https://www.speedtest.net/api/js/servers?engine=js&https_functional=true&limit=6', {
      signal: ctrl.signal,
      headers: { 'User-Agent': 'AI-ISP-OS-Speedtest/2.5' },
    });
    clearTimeout(timer);
    if (resp.ok) {
      const list = (await resp.json()) as any[];
      if (Array.isArray(list) && list.length > 0) {
        cachedOoklaServers = list.slice(0, 6).map((s) => ({
          id: String(s.id || s.host),
          name: String(s.name || 'Ookla Edge'),
          sponsor: String(s.sponsor || 'Ookla Speedtest Network'),
          country: String(s.country || ''),
          host: String(s.host || ''),
          distanceKm: s.distance ? Number(s.distance) : undefined,
          url: s.url ? String(s.url) : undefined,
        }));
        cachedOoklaAt = Date.now();
        return cachedOoklaServers;
      }
    }
  } catch {
    // Non-fatal: fallback gracefully to built-in ACS NOC server
  }
  return cachedOoklaServers;
}

function getClientIp(req: Request): string {
  const xff = req.headers['x-forwarded-for'];
  const rawIp = Array.isArray(xff) ? xff[0] : (xff ? String(xff).split(',')[0].trim() : req.socket.remoteAddress || '127.0.0.1');
  return rawIp.replace(/^::ffff:/i, '');
}

// Permissive CORS + zero-buffering headers for speedtest endpoints across web & mobile app builds
speedtestRouter.use((req: Request, res: Response, next: NextFunction) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Cache-Control, Pragma');
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
  res.setHeader('Pragma', 'no-cache');
  res.setHeader('Expires', '0');
  res.setHeader('X-Accel-Buffering', 'no');
  if (req.method === 'OPTIONS') {
    return res.status(204).end();
  }
  return next();
});

/**
 * GET /api/speedtest/config
 * Returns primary ACS edge server metadata, client IP, and nearest Ookla reference PoPs
 */
speedtestRouter.get('/config', async (req: Request, res: Response) => {
  const clientIp = getClientIp(req);
  const ooklaServers = await fetchNearestOoklaReferenceServers();
  const hostHeader = req.get('host') || req.hostname || 'localhost';

  return res.json({
    success: true,
    engine: 'Ookla-Compatible Multi-Stream HTTP Engine v2.5',
    server: {
      id: 'acs-core-noc',
      name: 'ACS High-Speed Core NOC',
      sponsor: 'Local ISP Fiber Core',
      host: hostHeader,
      location: 'Primary ISP NOC Edge',
      protocol: 'HTTP/1.1 & HTTP/2 Multi-Stream',
      maxDownloadMb: 64,
      maxUploadMb: 32,
      streams: 4,
    },
    ooklaReferenceServers: ooklaServers,
    client: {
      ip: clientIp,
      isp: process.env.ISP_NAME || 'Fiber Broadband Subscriber',
    },
    timestamp: Date.now(),
  });
});

/**
 * GET /api/speedtest/servers
 * Lists primary ACS Core NOC + live Ookla reference PoPs
 */
speedtestRouter.get('/servers', async (req: Request, res: Response) => {
  const hostHeader = req.get('host') || req.hostname || 'localhost';
  const ooklaServers = await fetchNearestOoklaReferenceServers();
  return res.json({
    success: true,
    primary: {
      id: 'acs-core-noc',
      name: 'ACS High-Speed Core NOC',
      sponsor: 'ISP Core Gateway (CORS Direct)',
      host: hostHeader,
      directSupported: true,
    },
    ooklaReferenceServers: ooklaServers,
  });
});

/**
 * GET /api/speedtest/ping
 * Zero-overhead endpoint for latency, jitter & packet loss probes
 */
speedtestRouter.get('/ping', (req: Request, res: Response) => {
  res.socket?.setNoDelay?.(true);
  const clientTime = req.query.t ? Number(req.query.t) : Date.now();
  const serverTime = Date.now();
  return res.json({
    pong: true,
    clientTime,
    serverTime,
    diffMs: serverTime - clientTime,
  });
});

/**
 * GET /api/speedtest/download
 * Streams incompressible random bytes across multi-stream Ookla-style download workers
 */
speedtestRouter.get('/download', (req: Request, res: Response) => {
  res.socket?.setNoDelay?.(true);
  const requestedBytes = Math.min(
    Math.max(Number(req.query.bytes) || 24 * 1024 * 1024, 256 * 1024),
    64 * 1024 * 1024
  );

  res.setHeader('Content-Type', 'application/octet-stream');
  res.setHeader('Content-Encoding', 'identity');
  res.setHeader('Content-Length', String(requestedBytes));

  let sentBytes = 0;
  let offset = Math.floor(Math.random() * 16) * CHUNK_SIZE;
  let aborted = false;

  req.on('close', () => {
    aborted = true;
  });

  function sendNextChunk() {
    while (!aborted && sentBytes < requestedBytes) {
      const remaining = requestedBytes - sentBytes;
      const poolRemaining = RANDOM_POOL_SIZE - offset;
      const chunkSize = Math.min(remaining, CHUNK_SIZE, poolRemaining);
      const chunk = randomPool.subarray(offset, offset + chunkSize);

      sentBytes += chunkSize;
      offset = (offset + chunkSize) % RANDOM_POOL_SIZE;

      const canContinue = res.write(chunk);
      if (!canContinue) {
        res.once('drain', sendNextChunk);
        return;
      }
    }
    if (!aborted) {
      res.end();
    }
  }

  sendNextChunk();
});

/**
 * POST /api/speedtest/upload
 * Zero-copy consumer for parallel Ookla-style upload streams
 */
speedtestRouter.post('/upload', (req: Request, res: Response) => {
  res.socket?.setNoDelay?.(true);
  const startTime = process.hrtime.bigint();
  let receivedBytes = 0;

  req.on('data', (chunk: Buffer) => {
    receivedBytes += chunk.length;
  });

  req.on('end', () => {
    const elapsedNs = Number(process.hrtime.bigint() - startTime);
    const durationMs = Math.max(elapsedNs / 1_000_000, 1);
    const speedBps = (receivedBytes * 8) / (durationMs / 1000);
    const speedMbps = Number((speedBps / 1_000_000).toFixed(2));

    return res.json({
      success: true,
      receivedBytes,
      durationMs: Number(durationMs.toFixed(2)),
      speedMbps,
    });
  });

  req.on('error', (err) => {
    if (!res.headersSent) {
      res.status(500).json({ success: false, error: err.message });
    }
  });
});
