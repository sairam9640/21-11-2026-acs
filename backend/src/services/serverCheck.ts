import { execFile } from 'child_process';
import { promises as dns } from 'dns';
import net from 'net';

const run = (bin: string, args: string[], timeout: number) =>
  new Promise<string>((resolve, reject) => {
    execFile(bin, args, { timeout, windowsHide: true }, (err, out, stderr) => {
      // ping exits with an error when nothing answers, but its output is still the result
      if (err && !out) return reject(new Error((stderr || err.message).trim()));
      resolve(out || '');
    });
  });

const tcpTime = (host: string, port: number) =>
  new Promise<number | null>((resolve) => {
    const started = process.hrtime.bigint();
    const sock = net.createConnection({ host, port, timeout: 2500 }, () => {
      resolve(Number(process.hrtime.bigint() - started) / 1e6);
      sock.destroy();
    });
    const fail = () => {
      sock.destroy();
      resolve(null);
    };
    sock.on('error', fail);
    sock.on('timeout', fail);
  });

export function parsePing(output: string): { sent?: number; received?: number; min?: number; avg?: number; max?: number } {
  const unix = output.match(/(\d+)\s+packets transmitted,\s*(\d+)\s+(?:packets\s+)?received/i);
  // "Destination host unreachable" lines are counted as received by Windows, so count the lines with a time instead.
  const windowsSent = output.match(/Sent\s*=\s*(\d+)/i);
  const answers = [...output.matchAll(/time\s*[=<]\s*([\d.]+)\s*ms/gi)].map((m) => Number(m[1]));
  const rtt = output.match(/=\s*([\d.]+)\/([\d.]+)\/([\d.]+)(?:\/[\d.]+)?\s*ms/);
  const avg = answers.length ? answers.reduce((a, b) => a + b, 0) / answers.length : undefined;
  return {
    sent: unix ? Number(unix[1]) : windowsSent ? Number(windowsSent[1]) : undefined,
    received: unix ? Number(unix[2]) : windowsSent ? answers.length : undefined,
    min: rtt ? Number(rtt[1]) : answers.length ? Math.min(...answers) : undefined,
    avg: rtt ? Number(rtt[2]) : avg === undefined ? undefined : Number(avg.toFixed(1)),
    max: rtt ? Number(rtt[3]) : answers.length ? Math.max(...answers) : undefined,
  };
}

/** Checks from this server to an address. It says nothing about the customer's own line. */
export async function runServerCheck(type: 'ping' | 'traceroute' | 'dns', host: string): Promise<Record<string, any>> {
  const windows = process.platform === 'win32';
  const base = { type, source: 'server', targetHost: host, executedAt: new Date() };
  try {
    if (type === 'dns') {
      const started = Date.now();
      const found = await dns.lookup(host, { all: true });
      return { ...base, success: found.length > 0, latencyAvgMs: Date.now() - started, rawOutput: found.map((f) => f.address).join('\n') };
    }
    if (type === 'traceroute') {
      const out = windows
        ? await run('tracert', ['-d', '-h', '12', '-w', '700', host], 28_000)
        : await run('traceroute', ['-n', '-m', '15', '-q', '1', '-w', '1', host], 20_000);
      const reached = out.split('\n').some((l) => /^\s*\d+\s/.test(l) && l.includes('ms'));
      return { ...base, success: reached, rawOutput: out.trim() };
    }
    const out = await run('ping', windows ? ['-n', '4', '-w', '2000', host] : ['-c', '4', '-W', '2', host], 12_000);
    const p = parsePing(out);
    return {
      ...base,
      success: Boolean(p.received),
      ...(p.sent !== undefined ? { packetsSent: p.sent, packetsReceived: p.received } : {}),
      ...(p.avg !== undefined ? { latencyMinMs: p.min, latencyAvgMs: p.avg, latencyMaxMs: p.max } : {}),
      rawOutput: out.trim(),
    };
  } catch (err: any) {
    if (type === 'ping') {
      for (const port of [443, 80, 53]) {
        const ms = await tcpTime(host, port);
        if (ms !== null) {
          return { ...base, success: true, latencyAvgMs: Number(ms.toFixed(1)), rawOutput: `Ping is not available on this server. ${host} answered on port ${port} in ${ms.toFixed(1)} ms.` };
        }
      }
    }
    return { ...base, success: false, rawOutput: `No answer from ${host}: ${err.message}` };
  }
}
