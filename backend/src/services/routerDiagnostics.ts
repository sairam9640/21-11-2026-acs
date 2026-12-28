import { Types } from 'mongoose';
import { DeviceCommand } from '../models/DeviceCommand.js';
import { addPass, ownAddresses, readNearby, scanReport, type NearbyNetwork } from './wifiScan.js';
import { triggerGenieAcsConnectionRequest } from './connectionRequestService.js';

/**
 * Tests that the router itself runs: ping, traceroute, download speed and Wi-Fi scan.
 *
 * A router accepts the request first and runs the test afterwards, so there are three steps: ask, wait, read the
 * result. Nothing here ever fills in a number the router did not report.
 */
export type RouterTest = 'PING' | 'TRACEROUTE' | 'SPEEDTEST' | 'WIFI_SURVEY';

export const RESULT_TIMEOUT_MS = 5 * 60_000;
const FIRST_LOOK_MS = 10_000;
const NEXT_LOOK_MS = 8_000;
/** A Wi-Fi scan is repeated for up to two minutes: one pass misses weak networks. */
const SCAN_FOR_MS = 2 * 60_000;
const SCAN_PASSES = 3;
const SPEED_TEST_BYTES = 25 * 1024 * 1024;

type Read = (path: string) => any;

export function normalizeRouterTest(value: unknown): RouterTest | null {
  const type = String(value || 'PING').trim().toUpperCase();
  if (type === 'NEIGHBOR_WIFI') return 'WIFI_SURVEY';
  return ['PING', 'TRACEROUTE', 'SPEEDTEST', 'WIFI_SURVEY'].includes(type) ? (type as RouterTest) : null;
}

export function cleanHost(value: unknown): string {
  return String(value || '')
    .trim()
    .replace(/[^a-zA-Z0-9.:-]/g, '')
    .replace(/^[-.:]+/, '')
    .slice(0, 253);
}

/** Where routers that do not list the scan in advance may still have it */
const SCAN_ROOTS = [
  'Device.WiFi.NeighboringWiFiDiagnostic.',
  'InternetGatewayDevice.WiFi.NeighboringWiFiDiagnostic.',
  'InternetGatewayDevice.LANDevice.1.WiFi.NeighboringWiFiDiagnostic.',
];

/** The object in the router's own tree that holds this test. */
export function diagnosticRoot(type: RouterTest, keys: string[]): string {
  // Some TR-098 routers also list a few "Device." names, so only a tree without "InternetGatewayDevice." is TR-181.
  const tr181 = !keys.some((k) => k.startsWith('InternetGatewayDevice.')) && keys.some((k) => k.startsWith('Device.'));
  switch (type) {
    case 'TRACEROUTE':
      return tr181 ? 'Device.IP.Diagnostics.TraceRoute.' : 'InternetGatewayDevice.TraceRouteDiagnostics.';
    case 'SPEEDTEST':
      return tr181 ? 'Device.IP.Diagnostics.DownloadDiagnostics.' : 'InternetGatewayDevice.DownloadDiagnostics.';
    case 'WIFI_SURVEY': {
      const known = keys.map((k) => k.match(/^(.*\.NeighboringWiFiDiagnostic\.)/)?.[1]).find(Boolean);
      return known || SCAN_ROOTS[tr181 ? 0 : 1];
    }
    default:
      return tr181 ? 'Device.IP.Diagnostics.IPPing.' : 'InternetGatewayDevice.IPPingDiagnostics.';
  }
}

/** Address the router downloads the speed test from. The address it already uses for the ACS is known to work. */
export function speedTestUrl(raw: Record<string, any>): string | null {
  const candidates = [
    raw['InternetGatewayDevice.ManagementServer.URL'],
    raw['Device.ManagementServer.URL'],
    process.env.ACS_FIRMWARE_BASE_URL,
    process.env.APP_URL,
  ];
  for (const candidate of candidates) {
    try {
      const url = new URL(String(candidate || ''));
      if (!/^https?:$/.test(url.protocol)) continue;
      if (/^(localhost|127\.|0\.0\.0\.0|\[::1\])/.test(url.hostname) || /your-isp/.test(url.hostname)) continue;
      return `${url.origin}/api/speedtest/download?bytes=${SPEED_TEST_BYTES}`;
    } catch {
      // not an address, try the next one
    }
  }
  return null;
}

export function buildDiagnosticRequest(
  type: RouterTest,
  root: string,
  params: Record<string, any>,
  raw: Record<string, any>
): Array<{ name: string; value: any; type: string }> | { error: string } {
  const host = cleanHost(params.host || params.targetHost) || '8.8.8.8';
  const count = Math.min(Math.max(Number(params.count) || 4, 1), 20);
  const timeout = Math.min(Math.max(Number(params.timeout) || 2000, 200), 10_000);
  const start = { name: `${root}DiagnosticsState`, value: 'Requested', type: 'xsd:string' };
  if (type === 'WIFI_SURVEY') return [start];
  if (type === 'SPEEDTEST') {
    const url = speedTestUrl(raw);
    if (!url) return { error: 'The server has no public address set (ACS_FIRMWARE_BASE_URL), so the router cannot download the test file.' };
    return [{ name: `${root}DownloadURL`, value: url, type: 'xsd:string' }, start];
  }
  if (type === 'TRACEROUTE') {
    return [
      { name: `${root}Host`, value: host, type: 'xsd:string' },
      { name: `${root}Timeout`, value: timeout, type: 'xsd:unsignedInt' },
      start,
    ];
  }
  return [
    { name: `${root}Host`, value: host, type: 'xsd:string' },
    { name: `${root}NumberOfRepetitions`, value: count, type: 'xsd:unsignedInt' },
    { name: `${root}Timeout`, value: timeout, type: 'xsd:unsignedInt' },
    start,
  ];
}

const num = (v: any): number | null => {
  if (v === undefined || v === null || String(v).trim() === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};

/**
 * Download speed from the times the router noted. Many routers note whole seconds only, and then a short test
 * cannot be measured at all: saying so is better than showing a speed that is ten or a thousand times wrong.
 */
export function downloadSpeed(bytes: number | null, begin: any, end: any): { mbps: number | null; seconds: number | null; reason?: string } {
  const from = Date.parse(String(begin || ''));
  const to = Date.parse(String(end || ''));
  if (!bytes || bytes <= 0) return { mbps: null, seconds: null, reason: 'The router received no data.' };
  if (!Number.isFinite(from) || !Number.isFinite(to)) return { mbps: null, seconds: null, reason: 'The router did not report the test times.' };
  const seconds = (to - from) / 1000;
  const fine = /[.,]\d*[1-9]/.test(`${begin}`) || /[.,]\d*[1-9]/.test(`${end}`);
  if (seconds < (fine ? 0.1 : 3)) {
    return { mbps: null, seconds, reason: 'The test ended too quickly for this router to measure the speed.' };
  }
  return { mbps: Number(((bytes * 8) / (seconds * 1_000_000)).toFixed(1)), seconds };
}

function readHops(root: string, entries: Iterable<[string, any]>) {
  const hops = new Map<number, { hop: number; host: string; ms: number | null }>();
  for (const [key, value] of entries) {
    if (!key.startsWith(`${root}RouteHops.`)) continue;
    const m = key.slice(root.length).match(/^RouteHops\.(\d+)\.(\w+)$/);
    if (!m) continue;
    const hop = hops.get(Number(m[1])) || { hop: Number(m[1]), host: '', ms: null };
    if (/HostAddress$/.test(m[2]) && value) hop.host = String(value);
    else if (/Host$/.test(m[2]) && !hop.host) hop.host = String(value || '');
    else if (/RTTimes$/.test(m[2])) {
      const times = String(value || '').split(',').filter((t) => t.trim()).map(Number).filter(Number.isFinite);
      hop.ms = times.length ? Number((times.reduce((a, b) => a + b, 0) / times.length).toFixed(1)) : null;
    }
    hops.set(hop.hop, hop);
  }
  return [...hops.values()].sort((a, b) => a.hop - b.hop);
}

const STATE_MESSAGES: Array<[RegExp, string]> = [
  [/CannotResolveHostName/i, 'The router could not find this address (DNS problem).'],
  [/MaxHopCountExceeded/i, 'The address was not reached within the allowed number of steps.'],
  [/InitConnectionFailed|NoResponse|NoRouteToHost/i, 'The router could not connect to the test server.'],
  [/PasswordRequestFailed|LoginFailed/i, 'The test server refused the router.'],
  [/IncorrectSize|Timeout/i, 'The download did not finish.'],
];

/** null while the router is still busy or said nothing about this test. */
export function readDiagnosticResult(type: RouterTest, root: string, values: Map<string, any>, host: string): Record<string, any> | null {
  const read: Read = (leaf) => values.get(`${root}${leaf}`);
  const state = String(read('DiagnosticsState') ?? '').trim();
  if (!state || /^(none|requested|canceled)$/i.test(state)) return null;

  const base = { type: type.toLowerCase(), source: 'router', targetHost: host, executedAt: new Date() };
  if (!/^complete/i.test(state)) {
    const text = STATE_MESSAGES.find(([p]) => p.test(state))?.[1] || 'The router could not finish this test.';
    return { ...base, success: false, rawOutput: `${text} (${state})` };
  }

  if (type === 'PING') {
    const received = num(read('SuccessCount'));
    const lost = num(read('FailureCount'));
    if (received === null) return { ...base, success: false, rawOutput: 'The router finished the ping but did not report the result.' };
    const sent = received + (lost ?? 0);
    const avg = received > 0 ? num(read('AverageResponseTime')) : null;
    const min = received > 0 ? num(read('MinimumResponseTime')) : null;
    const max = received > 0 ? num(read('MaximumResponseTime')) : null;
    return {
      ...base,
      success: received > 0,
      packetsSent: sent,
      packetsReceived: received,
      ...(avg !== null ? { latencyAvgMs: avg } : {}),
      ...(min !== null ? { latencyMinMs: min } : {}),
      ...(max !== null ? { latencyMaxMs: max } : {}),
      rawOutput:
        received > 0
          ? `Sent ${sent}, received ${received}, lost ${sent - received}. Time: ${min ?? '?'} / ${avg ?? '?'} / ${max ?? '?'} ms (min / average / max)`
          : `Sent ${sent}, received 0. No answer from ${host}.`,
    };
  }
  if (type === 'TRACEROUTE') {
    const hops = readHops(root, values.entries());
    return {
      ...base,
      success: hops.length > 0,
      hops: hops.map((h) => `${h.hop}  ${h.host || '*'}  ${h.ms === null ? '*' : `${h.ms} ms`}`),
      rawOutput: hops.length
        ? hops.map((h) => `${h.hop}  ${h.host || '*'}  ${h.ms === null ? '*' : `${h.ms} ms`}`).join('\n')
        : 'The router finished but listed no steps.',
    };
  }
  if (type === 'SPEEDTEST') {
    const bytes = num(read('TestBytesReceived')) ?? num(read('TotalBytesReceived'));
    const speed = downloadSpeed(bytes, read('BOMTime'), read('EOMTime'));
    return {
      ...base,
      targetHost: 'ACS server',
      success: speed.mbps !== null,
      ...(speed.mbps !== null ? { downloadMbps: speed.mbps } : {}),
      rawOutput:
        speed.mbps !== null
          ? `Download ${speed.mbps} Mbps (${((bytes || 0) / 1048576).toFixed(1)} MB in ${speed.seconds!.toFixed(2)} s)`
          : speed.reason,
    };
  }
  return scanResult(readNearby(values, root));
}

const scanResult = (networks: NearbyNetwork[]) => ({
  type: 'wifi_survey', source: 'router', targetHost: 'Wi-Fi', executedAt: new Date(), success: true,
  rawOutput: `Wi-Fi networks found nearby: ${networks.filter((n) => !n.own).length}`,
});

export class RouterDiagnostics {
  /** Queues a test for the router and wakes it up. */
  static async start(
    device: any,
    type: RouterTest,
    params: Record<string, any>,
    user: { id: any; role: string; email: string },
    correlationId?: string
  ): Promise<any> {
    // A second press replaces a test that has not been sent yet.
    await DeviceCommand.updateMany(
      { deviceId: device._id, action: 'RUN_DIAGNOSTICS', status: { $in: ['pending', 'queued'] }, 'parameters.diagnosticType': type },
      { $set: { status: 'canceled', errorMessage: 'A newer test was started.', completedAt: new Date() } }
    );
    const cmd = await DeviceCommand.create({
      tenantId: device.tenantId,
      deviceId: device._id,
      customerId: device.customerId,
      action: 'RUN_DIAGNOSTICS',
      status: 'pending',
      queuedAt: new Date(),
      parameters: { ...params, diagnosticType: type, host: cleanHost(params.host || params.targetHost) || '8.8.8.8' },
      requestedBy: { userId: user.id, role: user.role, email: user.email },
      correlationId: correlationId || `diag_${Date.now()}`,
      rollbackOnFailure: false,
    });
    this.wake(device.serialNumber);
    return cmd;
  }

  private static wake(serialNumber: string, delayMs = 0): void {
    if (process.env.NODE_ENV === 'test') return;
    setTimeout(() => {
      triggerGenieAcsConnectionRequest(serialNumber).catch(() => {});
    }, delayMs).unref();
  }

  /** The router accepted the request; the test is running now. */
  static async accepted(cmd: any, serialNumber: string): Promise<void> {
    cmd.status = 'waiting_for_result';
    cmd.acknowledgedAt = new Date();
    await cmd.save();
    // Not every router comes back by itself when the test ends.
    this.wake(serialNumber, FIRST_LOOK_MS + 2_000);
  }

  /** The router said "diagnostics complete". */
  static async announced(deviceId: Types.ObjectId): Promise<void> {
    await DeviceCommand.updateMany(
      { deviceId, action: 'RUN_DIAGNOSTICS', status: { $in: ['sending', 'sent', 'waiting_for_result'] } },
      { $set: { status: 'waiting_for_result', 'parameters.routerFinished': true } }
    );
  }

  /** What to read from the router now, or null when no test result is due. */
  static async nextRead(deviceId: Types.ObjectId): Promise<string | null> {
    const waiting = await DeviceCommand.find({ deviceId, action: 'RUN_DIAGNOSTICS', status: 'waiting_for_result' }).sort({ sentAt: 1 });
    for (const cmd of waiting) {
      if (await this.expireIfOld(cmd)) continue;
      const p = (cmd.parameters || {}) as any;
      const sinceSent = Date.now() - new Date(cmd.sentAt || cmd.queuedAt).getTime();
      const sinceLook = p.lastLookAt ? Date.now() - new Date(p.lastLookAt).getTime() : Infinity;
      if (!p.diagnosticRoot || sinceLook < NEXT_LOOK_MS || (!p.routerFinished && sinceSent < FIRST_LOOK_MS)) continue;
      cmd.parameters = { ...p, lastLookAt: new Date() };
      cmd.markModified('parameters');
      await cmd.save();
      return p.diagnosticRoot;
    }
    return null;
  }

  static async expireIfOld(cmd: any): Promise<boolean> {
    if (cmd.status !== 'waiting_for_result') return false;
    if (Date.now() - new Date(cmd.sentAt || cmd.queuedAt).getTime() < RESULT_TIMEOUT_MS) return false;
    if (cmd.parameters?.networks) {
      // An earlier pass of this scan did bring networks
      cmd.status = 'success';
      cmd.diagnosticResult = scanResult(cmd.parameters.networks);
      cmd.completedAt = new Date();
      await cmd.save();
      return true;
    }
    cmd.status = 'timed_out';
    cmd.completedAt = new Date();
    cmd.errorMessage = 'The router accepted the test but did not report a result within 5 minutes.';
    await cmd.save();
    return true;
  }

  /** Takes results out of an answer from the router. The caller saves the device. */
  static async collect(device: any, values: Map<string, any>): Promise<void> {
    if (![...values.keys()].some((k) => k.endsWith('.DiagnosticsState'))) return;
    const waiting = await DeviceCommand.find({ deviceId: device._id, action: 'RUN_DIAGNOSTICS', status: 'waiting_for_result' }).sort({ sentAt: 1 });
    for (const cmd of waiting) {
      const p = (cmd.parameters || {}) as any;
      const type = normalizeRouterTest(p.diagnosticType);
      if (!type || !p.diagnosticRoot) continue;
      const result = readDiagnosticResult(type, p.diagnosticRoot, values, p.host || '');
      if (!result) continue;
      if (type === 'WIFI_SURVEY' && result.success && (await this.scanPass(device, cmd, values))) continue;
      cmd.diagnosticResult = type === 'WIFI_SURVEY' && cmd.parameters.networks ? scanResult(cmd.parameters.networks) : result;
      cmd.status = 'success';
      cmd.completedAt = new Date();
      await cmd.save();
      if (!Array.isArray(device.diagnosticHistory)) device.diagnosticHistory = [];
      device.diagnosticHistory.unshift(result);
      if (device.diagnosticHistory.length > 20) device.diagnosticHistory.pop();
    }
  }

  /** Adds one pass to the report. True when the router should listen once more. */
  private static async scanPass(device: any, cmd: any, values: Map<string, any>): Promise<boolean> {
    const p = cmd.parameters as any;
    const networks = addPass(p.networks || [], readNearby(values, p.diagnosticRoot, ownAddresses(device.rawParameters || {})));
    const passes = (p.passes || 0) + 1;
    const startedAt = p.startedAt || cmd.sentAt || cmd.queuedAt;
    device.wifiScan = scanReport(device, networks, passes);
    device.markModified?.('wifiScan');
    cmd.parameters = { ...p, networks, passes, startedAt, routerFinished: false, lastLookAt: undefined };
    cmd.markModified('parameters');
    if (passes >= SCAN_PASSES || Date.now() - new Date(startedAt).getTime() > SCAN_FOR_MS) return false;
    cmd.status = 'pending';
    await cmd.save();
    this.wake(device.serialNumber, 2_000);
    return true;
  }

  /** The router refused to run the test. A Wi-Fi scan is tried at the other places routers keep it. */
  static async refused(device: any, faultCode: any, reason: string): Promise<void> {
    const cmd = await DeviceCommand.findOne({ deviceId: device._id, action: 'RUN_DIAGNOSTICS', status: { $in: ['sending', 'sent'] } }).sort({ sentAt: -1 });
    if (!cmd) return;
    const p = (cmd.parameters || {}) as any;
    const scan = normalizeRouterTest(p.diagnosticType) === 'WIFI_SURVEY';
    if (scan && p.networks) {
      cmd.status = 'success';
      cmd.diagnosticResult = scanResult(p.networks);
    } else {
      const tried = [...(p.triedRoots || []), p.diagnosticRoot];
      const family = String(p.diagnosticRoot || '').split('.')[0];
      const next = scan && SCAN_ROOTS.find((r) => r.startsWith(`${family}.`) && !tried.includes(r));
      if (next) {
        cmd.parameters = { ...p, triedRoots: tried, useRoot: next };
        cmd.markModified('parameters');
        cmd.status = 'pending';
        await cmd.save();
        this.wake(device.serialNumber, 2_000);
        return;
      }
      cmd.status = 'failed';
      cmd.faultCode = Number(faultCode) || undefined;
      cmd.errorMessage = scan
        ? 'This router’s software cannot scan for nearby Wi-Fi from here. A newer firmware may add it.'
        : `The router refused this test: ${reason}`;
    }
    cmd.completedAt = new Date();
    await cmd.save();
  }

  /** The router refused to give the result. */
  static async resultRefused(deviceId: Types.ObjectId, reason: string): Promise<void> {
    await DeviceCommand.updateMany(
      { deviceId, action: 'RUN_DIAGNOSTICS', status: 'waiting_for_result', 'parameters.lastLookAt': { $exists: true } },
      { $set: { status: 'failed', completedAt: new Date(), errorMessage: `The router did not give the test result: ${reason}` } }
    );
  }

  static view(cmd: any) {
    const waiting = ['pending', 'queued', 'sending', 'sent', 'waiting_for_result'].includes(cmd.status);
    return {
      id: String(cmd._id),
      type: String(cmd.parameters?.diagnosticType || 'PING').toLowerCase(),
      targetHost: cmd.parameters?.host,
      state: waiting ? (cmd.status === 'waiting_for_result' ? 'running' : 'waiting') : cmd.diagnosticResult ? 'done' : 'failed',
      message: cmd.errorMessage,
      ...(cmd.parameters?.passes ? { passes: cmd.parameters.passes } : {}),
      result: cmd.diagnosticResult || null,
    };
  }
}
