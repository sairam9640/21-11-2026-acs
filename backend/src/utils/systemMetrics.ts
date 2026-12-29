import fs from 'fs/promises';
import os from 'os';

const GB = 1024 ** 3;

export type NetworkSample = { at: number; rxMbps: number; txMbps: number };
export type NetworkInterface = { name: string; samples: NetworkSample[] };

const KEEP_SAMPLES = 60;
const counters = new Map<string, { at: number; rx: number; tx: number }>();
const history = new Map<string, NetworkSample[]>();

/** Byte counters per network card, from the text of Linux's /proc/net/dev. */
export const parseNetDev = (text: string): { name: string; rx: number; tx: number }[] =>
  text.split('\n').flatMap((line) => {
    const m = line.match(/^\s*([^\s:]+):\s*(.+)$/);
    if (!m || m[1] === 'lo') return [];
    const n = m[2].trim().split(/\s+/).map(Number);
    return n.length >= 9 && Number.isFinite(n[0]) && Number.isFinite(n[8]) ? [{ name: m[1], rx: n[0], tx: n[8] }] : [];
  });

/** Adds one reading to the history. The speed is the difference from the reading before it. */
export const recordNetwork = (rows: { name: string; rx: number; tx: number }[], at: number): NetworkInterface[] => {
  for (const row of rows) {
    const last = counters.get(row.name);
    if (last && at - last.at < 1000) continue;
    counters.set(row.name, { at, rx: row.rx, tx: row.tx });
    // No speed on the first reading, or when the counter started again from zero.
    if (!last || row.rx < last.rx || row.tx < last.tx) continue;
    const mbps = (bytes: number) => Number(((bytes * 8) / 1e3 / (at - last.at)).toFixed(3));
    const list = history.get(row.name) || [];
    list.push({ at, rxMbps: mbps(row.rx - last.rx), txMbps: mbps(row.tx - last.tx) });
    history.set(row.name, list.slice(-KEEP_SAMPLES));
  }
  return rows.map((r) => ({ name: r.name, samples: history.get(r.name) || [] }));
};

/** Traffic of this server's network cards, or null where the operating system does not offer it. */
export const readNetworkTraffic = async (): Promise<NetworkInterface[] | null> => {
  const text = await fs.readFile('/proc/net/dev', 'utf8').catch(() => null);
  return text === null ? null : recordNetwork(parseNetDev(text), Date.now());
};

/** Real measurements of the machine this server runs on. Disk values are null where the OS cannot report them. */
export const readSystemMetrics = async () => {
  const cpus = os.cpus();
  const totalMem = os.totalmem();
  const usedMem = totalMem - os.freemem();
  const load = os.loadavg();
  const uptimeSec = os.uptime();
  const disk = await fs.statfs(process.cwd()).catch(() => null);
  const diskTotal = disk ? disk.blocks * disk.bsize : 0;
  const diskFree = disk ? disk.bavail * disk.bsize : 0;
  const diskUsed = diskTotal - diskFree;

  return {
    network: await readNetworkTraffic(),
    cpuModel: cpus[0]?.model || 'Unknown',
    cpuCores: cpus.length,
    cpuPercent: Math.min(100, Math.round((load[0] / Math.max(1, cpus.length)) * 100)),
    loadAvg: load.map((l) => l.toFixed(2)).join(' '),
    memoryUsedGb: (usedMem / GB).toFixed(2),
    memoryTotalGb: (totalMem / GB).toFixed(2),
    memoryFreeGb: ((totalMem - usedMem) / GB).toFixed(2),
    memoryPercent: Math.min(100, Math.round((usedMem / totalMem) * 100)),
    diskUsedGb: disk ? (diskUsed / GB).toFixed(2) : null,
    diskTotalGb: disk ? (diskTotal / GB).toFixed(2) : null,
    diskFreeGb: disk ? (diskFree / GB).toFixed(2) : null,
    diskPercent: diskTotal > 0 ? Math.round((diskUsed / diskTotal) * 100) : null,
    uptimeFormatted: `${Math.floor(uptimeSec / 86400)} days, ${Math.floor((uptimeSec % 86400) / 3600)} hours, ${Math.floor((uptimeSec % 3600) / 60)} minutes`,
    bootDate: new Date(Date.now() - uptimeSec * 1000).toLocaleString('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    }),
  };
};
