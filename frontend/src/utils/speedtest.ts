/**
 * Measures the line between this browser and the ACS server.
 *
 * Speed is simply "bytes moved / time", counted after a short warm-up in which the connections get up to speed.
 * No reading is dropped or improved: a line that stalls half-way shows a lower speed, as it should.
 */
export type SpeedStage = 'ping' | 'download' | 'upload';

export interface SpeedProgress {
  stage: SpeedStage;
  /** 0 to 1 within this stage */
  progress: number;
  mbps?: number;
}

export interface SpeedResult {
  pingMs: number;
  jitterMs: number;
  /** Delay while the line is busy. Much higher than pingMs means calls and games suffer during downloads. */
  busyPingMs: number | null;
  downloadMbps: number;
  uploadMbps: number;
  uploadIncomplete: boolean;
  serverName: string;
}

const WARM_UP_MS = 2000;
const STAGE_MS = 9000;
const TICK_MS = 200;
// Browsers open at most 6 connections to one server; the sixth stays free for measuring delay.
const STREAMS = 5;
const DOWNLOAD_BYTES = 64 * 1024 * 1024;
const MB = 1024 * 1024;

export class SpeedTestStopped extends Error {}

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export function median(values: number[]): number {
  const s = [...values].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
}

/** Average difference between one answer and the next. */
export function jitter(values: number[]): number {
  if (values.length < 2) return 0;
  let sum = 0;
  for (let i = 1; i < values.length; i++) sum += Math.abs(values[i] - values[i - 1]);
  return sum / (values.length - 1);
}

export function toMbps(bytes: number, ms: number): number {
  return ms > 0 ? (bytes * 8) / (ms * 1000) : 0;
}

/** Counts bytes from the end of the warm-up to the end of the stage. */
export class Meter {
  private points: Array<{ t: number; bytes: number }> = [];
  constructor(private readonly start: number) {
    this.points.push({ t: start, bytes: 0 });
  }
  add(t: number, bytes: number) {
    this.points.push({ t, bytes });
  }
  /** Speed over the last second, for the needle */
  current(): number {
    const last = this.points[this.points.length - 1];
    const from = [...this.points].reverse().find((p) => last.t - p.t >= 1000) || this.points[0];
    return toMbps(last.bytes - from.bytes, last.t - from.t);
  }
  result(): number {
    const last = this.points[this.points.length - 1];
    const from = this.points.find((p) => p.t - this.start >= WARM_UP_MS) || this.points[0];
    return from === last ? toMbps(last.bytes, last.t - this.start) : toMbps(last.bytes - from.bytes, last.t - from.t);
  }
}

async function pingOnce(origin: string, signal: AbortSignal): Promise<number | null> {
  const url = new URL(`${origin}/api/speedtest/ping?r=${Math.random()}`, window.location.href).href;
  const started = performance.now();
  try {
    const res = await fetch(url, { cache: 'no-store', signal });
    const total = performance.now() - started;
    if (!res.ok) return null;
    await res.text();
    // The browser's own network timing leaves out the time this page needed to react
    const entry = performance.getEntriesByName(url)[0] as PerformanceResourceTiming | undefined;
    const network = entry && entry.requestStart > 0 ? entry.responseStart - entry.requestStart : 0;
    return network > 0 ? network : total;
  } catch {
    return null;
  }
}

async function runStage(
  signal: AbortSignal,
  onTick: (mbps: number, progress: number) => void,
  getBytes: () => number,
  startStreams: (stop: AbortSignal) => Promise<unknown>[]
): Promise<number> {
  const stop = new AbortController();
  const cancel = () => stop.abort();
  signal.addEventListener('abort', cancel, { once: true });
  const started = performance.now();
  const meter = new Meter(started);
  const streams = startStreams(stop.signal);
  try {
    while (!signal.aborted) {
      await wait(TICK_MS);
      const now = performance.now();
      meter.add(now, getBytes());
      onTick(meter.current(), Math.min((now - started) / STAGE_MS, 1));
      if (now - started >= STAGE_MS) break;
    }
  } finally {
    stop.abort();
    signal.removeEventListener('abort', cancel);
    await Promise.allSettled(streams);
  }
  if (signal.aborted) throw new SpeedTestStopped();
  return meter.result();
}

function randomBlob(size: number): Blob {
  const part = new Uint8Array(MB);
  for (let i = 0; i < part.length; i += 65536) crypto.getRandomValues(part.subarray(i, i + 65536));
  return new Blob(Array(Math.max(1, Math.round(size / MB))).fill(part), { type: 'application/octet-stream' });
}

export interface SpeedServer {
  name: string;
  /** Empty for the server this page came from */
  url: string;
}

/** The server that answers fastest. One that does not answer is left out. */
export async function nearestServer(servers: SpeedServer[], signal: AbortSignal): Promise<SpeedServer> {
  if (servers.length < 2) return servers[0];
  const times = await Promise.all(
    servers.map(async (server) => {
      const limit = new AbortController();
      const stop = () => limit.abort();
      const timer = setTimeout(stop, 4000);
      signal.addEventListener('abort', stop, { once: true });
      const answers: number[] = [];
      // The first answer includes opening the connection
      for (let i = 0; i < 4; i++) {
        const ms = await pingOnce(server.url, limit.signal);
        if (ms !== null && i) answers.push(ms);
      }
      clearTimeout(timer);
      signal.removeEventListener('abort', stop);
      return answers.length ? Math.min(...answers) : Infinity;
    })
  );
  const best = Math.min(...times);
  return best === Infinity ? servers[0] : servers[times.indexOf(best)];
}

export async function runSpeedTest(servers: SpeedServer[], signal: AbortSignal, onProgress: (p: SpeedProgress) => void): Promise<SpeedResult> {
  performance.setResourceTimingBufferSize?.(1000);
  performance.clearResourceTimings?.();

  // Delay
  onProgress({ stage: 'ping', progress: 0 });
  const { url: origin, name: serverName } = await nearestServer(servers, signal);
  await pingOnce(origin, signal); // opens the connection
  const pings: number[] = [];
  for (let i = 0; i < 15; i++) {
    if (signal.aborted) throw new SpeedTestStopped();
    const ms = await pingOnce(origin, signal);
    if (ms !== null) pings.push(ms);
    onProgress({ stage: 'ping', progress: (i + 1) / 15 });
    await wait(60);
  }
  if (signal.aborted) throw new SpeedTestStopped();
  if (pings.length < 8) throw new Error('unreachable');

  // Download
  let downloaded = 0;
  let refused = 0;
  const busy: number[] = [];
  const downloadMbps = await runStage(
    signal,
    (mbps, progress) => onProgress({ stage: 'download', progress, mbps }),
    () => downloaded,
    (stop) => [
      ...Array.from({ length: STREAMS }, async () => {
        while (!stop.aborted) {
          try {
            const res = await fetch(`${origin}/api/speedtest/download?bytes=${DOWNLOAD_BYTES}&r=${Math.random()}`, { cache: 'no-store', signal: stop });
            if (!res.ok || !res.body) {
              if (res.status === 429) refused++;
              await wait(500);
              continue;
            }
            const reader = res.body.getReader();
            for (;;) {
              const { done, value } = await reader.read();
              if (done) break;
              downloaded += value.length;
            }
          } catch {
            if (!stop.aborted) await wait(200);
          }
        }
      }),
      (async () => {
        await wait(WARM_UP_MS);
        while (!stop.aborted) {
          const ms = await pingOnce(origin, stop);
          if (ms !== null) busy.push(ms);
          await wait(400);
        }
      })(),
    ]
  );
  if (downloaded === 0) throw new Error(refused ? 'busy' : 'unreachable');

  // Upload
  const finished = { bytes: 0 };
  const inFlight = Array(STREAMS).fill(0) as number[];
  const uploadMbps = await runStage(
    signal,
    (mbps, progress) => onProgress({ stage: 'upload', progress, mbps }),
    () => finished.bytes + inFlight.reduce((a, b) => a + b, 0),
    (stop) =>
      Array.from({ length: STREAMS }, async (_, i) => {
        // Pieces grow until one takes about a second, so that waiting for answers does not lower the result
        let size = MB;
        let body = randomBlob(size);
        while (!stop.aborted) {
          const began = performance.now();
          const ok = await new Promise<boolean>((resolve) => {
            const xhr = new XMLHttpRequest();
            const cancel = () => xhr.abort();
            stop.addEventListener('abort', cancel, { once: true });
            const end = (good: boolean) => {
              stop.removeEventListener('abort', cancel);
              resolve(good);
            };
            xhr.open('POST', `${origin}/api/speedtest/upload?r=${Math.random()}`);
            xhr.setRequestHeader('Content-Type', 'application/octet-stream');
            xhr.upload.onprogress = (e) => {
              inFlight[i] = Math.min(e.loaded, body.size);
            };
            xhr.onload = () => {
              const good = xhr.status >= 200 && xhr.status < 300;
              if (good) finished.bytes += body.size;
              inFlight[i] = 0;
              end(good);
            };
            xhr.onerror = () => {
              inFlight[i] = 0;
              end(false);
            };
            xhr.onabort = () => end(false);
            xhr.send(body);
          });
          if (!ok) {
            if (!stop.aborted) await wait(300);
          } else if (performance.now() - began < 1000 && size < 32 * MB) {
            size *= 2;
            body = randomBlob(size);
          }
        }
      })
  );

  return {
    serverName,
    pingMs: Math.round(median(pings)),
    jitterMs: Math.round(jitter(pings) * 10) / 10,
    busyPingMs: busy.length ? Math.round(median(busy)) : null,
    downloadMbps: Math.round(downloadMbps * 10) / 10,
    uploadMbps: Math.round(uploadMbps * 10) / 10,
    uploadIncomplete: finished.bytes === 0 && inFlight.every((b) => b === 0),
  };
}
