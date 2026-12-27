import fs from 'fs/promises';
import os from 'os';

const GB = 1024 ** 3;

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
