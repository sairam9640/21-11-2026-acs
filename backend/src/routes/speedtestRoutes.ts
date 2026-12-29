import crypto from 'crypto';
import { Router, Request, Response, NextFunction } from 'express';

export const speedtestRouter = Router();

// Random data, so nothing on the way can compress it and show a speed that is too high
const POOL = crypto.randomBytes(1024 * 1024);
const CHUNK = 64 * 1024;
const MAX_BYTES = 64 * 1024 * 1024;

// These addresses are open to everyone, so one visitor must not be able to use up the whole server line.
// Customers behind the ISP's shared address are counted together, which is why the limit is not lower.
const MAX_STREAMS_PER_IP = 48;
const MAX_STREAMS = 400;
const streams = new Map<string, number>();
let totalStreams = 0;

function takeStream(req: Request, res: Response): boolean {
  const ip = req.ip || 'unknown';
  const mine = streams.get(ip) || 0;
  if (mine >= MAX_STREAMS_PER_IP || totalStreams >= MAX_STREAMS) {
    res.setHeader('Retry-After', '20');
    res.status(429).json({ success: false, error: 'Many speed tests are running right now. Please try again in a moment.' });
    return false;
  }
  streams.set(ip, mine + 1);
  totalStreams++;
  res.once('close', () => {
    totalStreams--;
    const left = (streams.get(ip) || 1) - 1;
    if (left > 0) streams.set(ip, left);
    else streams.delete(ip);
  });
  return true;
}

/**
 * More places to measure to, nearer to the customers than the ACS server: "Hyderabad=https://speed.example.in, Office=https://..."
 * Each one runs this same code (npm run speedtest:server). The browser picks the one that answers fastest.
 */
export const extraSpeedServers = (text = process.env.SPEEDTEST_SERVERS || ''): Array<{ name: string; url: string }> =>
  text.split(',').map((part) => part.trim()).flatMap((part) => {
    const at = part.indexOf('=');
    if (at < 1) return [];
    try {
      const url = new URL(part.slice(at + 1).trim());
      return ['https:', 'http:'].includes(url.protocol) ? [{ name: part.slice(0, at).trim(), url: url.origin }] : [];
    } catch {
      return [];
    }
  });

speedtestRouter.use((req: Request, res: Response, next: NextFunction) => {
  // Used by the website and by the mobile app, which runs on another origin. No cookies or accounts are involved.
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Cache-Control, Pragma');
  res.setHeader('Access-Control-Max-Age', '600');
  res.setHeader('Timing-Allow-Origin', '*');
  res.setHeader('Cache-Control', 'no-store, no-transform');
  res.setHeader('X-Accel-Buffering', 'no');
  if (req.method === 'OPTIONS') return res.status(204).end();
  res.socket?.setNoDelay?.(true);
  return next();
});

speedtestRouter.get('/config', (req: Request, res: Response) => {
  res.json({
    success: true,
    server: { host: req.get('host') || req.hostname },
    servers: extraSpeedServers(),
    client: { ip: String(req.ip || '').replace(/^::ffff:/i, '') },
  });
});

/** Smallest possible answer, for measuring delay */
speedtestRouter.get('/ping', (_req: Request, res: Response) => {
  res.json({ pong: true });
});

speedtestRouter.get('/download', (req: Request, res: Response) => {
  if (!takeStream(req, res)) return;
  const total = Math.min(Math.max(Math.floor(Number(req.query.bytes)) || 24 * 1024 * 1024, 64 * 1024), MAX_BYTES);
  res.setHeader('Content-Type', 'application/octet-stream');
  res.setHeader('Content-Encoding', 'identity');
  res.setHeader('Content-Length', String(total));

  let sent = 0;
  let offset = Math.floor(Math.random() * 16) * CHUNK;
  let closed = false;
  res.once('close', () => {
    closed = true;
  });

  const send = () => {
    while (!closed && sent < total) {
      const size = Math.min(total - sent, CHUNK, POOL.length - offset);
      const more = res.write(POOL.subarray(offset, offset + size));
      sent += size;
      offset = (offset + size) % POOL.length;
      if (!more) {
        res.once('drain', send);
        return;
      }
    }
    if (!closed) res.end();
  };
  send();
});

speedtestRouter.post('/upload', (req: Request, res: Response) => {
  if (!takeStream(req, res)) return;
  const started = process.hrtime.bigint();
  let received = 0;
  req.on('data', (chunk: Buffer) => {
    received += chunk.length;
    if (received > MAX_BYTES + CHUNK) req.destroy();
  });
  req.on('end', () => {
    const durationMs = Math.max(Number(process.hrtime.bigint() - started) / 1e6, 0.001);
    res.json({ success: true, receivedBytes: received, durationMs, speedMbps: Number(((received * 8) / (durationMs * 1000)).toFixed(2)) });
  });
  req.on('error', () => {
    // the visitor stopped the test
  });
});
