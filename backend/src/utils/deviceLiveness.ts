export type DeviceOfflineReason =
  | 'MISSED_PERIODIC_INFORM'
  | 'OPTICAL_LOS'
  | 'DYING_GASP'
  | 'NEVER_REPORTED'
  | 'CONNECTION_TIMEOUT';

export interface DeviceLivenessEvaluation {
  isOnline: boolean;
  status: 'online' | 'offline';
  intervalSeconds: number;
  thresholdMs: number;
  lastInformAt: Date | null;
  expectedNextInformAt: Date | null;
  secondsUntilNextInform: number | null;
  lastInformAgoSeconds: number | null;
  missedInformCount: number;
  offlineReason: DeviceOfflineReason | null;
}

export interface DeviceLivenessInfo {
  isOnline: boolean;
  status: 'online' | 'offline';
  periodicIntervalSeconds: number;
  livenessThresholdSeconds: number;
  lastInformAt: Date | null;
  expectedNextInformAt: Date | null;
  secondsUntilNextInform: number | null;
  lastInformAgoSeconds: number | null;
  missedInformCount: number;
  offlineReason: DeviceOfflineReason | null;
  lastStatusChangeAt: Date | null;
}

export function getDeviceIntervalSeconds(device: any): number {
  const raw = device?.rawParameters || {};
  const intervalSec = Number(
    device?.periodicInformInterval ||
    raw['InternetGatewayDevice.ManagementServer.PeriodicInformInterval'] ||
    raw['Device.ManagementServer.PeriodicInformInterval'] ||
    300
  );
  return !Number.isFinite(intervalSec) || intervalSec <= 0 ? 300 : intervalSec;
}

/**
 * Computes liveness grace window respecting PeriodicInformInterval:
 * max(180s, periodicInformInterval * 3 + 120s) so transient jitter/single missed informs
 * do not cause false offline flapping, while genuinely dead ONTs still transition promptly.
 */
export function getDeviceLivenessThresholdMs(device: any): number {
  const safeIntervalSec = getDeviceIntervalSeconds(device);
  return Math.max(180 * 1000, (safeIntervalSec * 3 + 120) * 1000);
}

export function evaluateDeviceLiveness(device: any, nowMs: number = Date.now()): DeviceLivenessEvaluation {
  const intervalSeconds = getDeviceIntervalSeconds(device);
  const thresholdMs = getDeviceLivenessThresholdMs(device);

  const isDyingGasp = device?.offlineReason === 'DYING_GASP';
  const isOpticalLos =
    device?.opticalStatus === 'loss_of_signal' ||
    device?.offlineReason === 'OPTICAL_LOS';

  if (!device?.lastInform) {
    return {
      isOnline: false,
      status: 'offline',
      intervalSeconds,
      thresholdMs,
      lastInformAt: null,
      expectedNextInformAt: null,
      secondsUntilNextInform: null,
      lastInformAgoSeconds: null,
      missedInformCount: Number(device?.missedInformCount || 0),
      offlineReason: isDyingGasp ? 'DYING_GASP' : isOpticalLos ? 'OPTICAL_LOS' : 'NEVER_REPORTED',
    };
  }

  const lastInformAt = new Date(device.lastInform);
  const lastInformMs = lastInformAt.getTime();
  if (!Number.isFinite(lastInformMs)) {
    return {
      isOnline: false,
      status: 'offline',
      intervalSeconds,
      thresholdMs,
      lastInformAt: null,
      expectedNextInformAt: null,
      secondsUntilNextInform: null,
      lastInformAgoSeconds: null,
      missedInformCount: Number(device?.missedInformCount || 0),
      offlineReason: 'NEVER_REPORTED',
    };
  }

  const elapsedMs = Math.max(0, nowMs - lastInformMs);
  const lastInformAgoSeconds = Math.round(elapsedMs / 1000);
  const expectedNextInformAt = new Date(lastInformMs + intervalSeconds * 1000);
  const secondsUntilNextInform = Math.max(0, Math.round((expectedNextInformAt.getTime() - nowMs) / 1000));
  const missedInformCount = elapsedMs > intervalSeconds * 1000 + 30_000
    ? Math.floor(elapsedMs / (intervalSeconds * 1000))
    : 0;

  if (isDyingGasp) {
    return {
      isOnline: false,
      status: 'offline',
      intervalSeconds,
      thresholdMs,
      lastInformAt,
      expectedNextInformAt,
      secondsUntilNextInform: 0,
      lastInformAgoSeconds,
      missedInformCount,
      offlineReason: 'DYING_GASP',
    };
  }

  if (isOpticalLos) {
    return {
      isOnline: false,
      status: 'offline',
      intervalSeconds,
      thresholdMs,
      lastInformAt,
      expectedNextInformAt,
      secondsUntilNextInform: 0,
      lastInformAgoSeconds,
      missedInformCount,
      offlineReason: 'OPTICAL_LOS',
    };
  }

  if (elapsedMs > thresholdMs) {
    return {
      isOnline: false,
      status: 'offline',
      intervalSeconds,
      thresholdMs,
      lastInformAt,
      expectedNextInformAt,
      secondsUntilNextInform: 0,
      lastInformAgoSeconds,
      missedInformCount: Math.max(1, missedInformCount),
      offlineReason: 'MISSED_PERIODIC_INFORM',
    };
  }

  return {
    isOnline: true,
    status: 'online',
    intervalSeconds,
    thresholdMs,
    lastInformAt,
    expectedNextInformAt,
    secondsUntilNextInform,
    lastInformAgoSeconds,
    missedInformCount,
    offlineReason: null,
  };
}

export function buildLivenessInfo(device: any, nowMs: number = Date.now()): DeviceLivenessInfo {
  const evalResult = evaluateDeviceLiveness(device, nowMs);
  return {
    isOnline: evalResult.isOnline,
    status: evalResult.status,
    periodicIntervalSeconds: evalResult.intervalSeconds,
    livenessThresholdSeconds: Math.round(evalResult.thresholdMs / 1000),
    lastInformAt: evalResult.lastInformAt,
    expectedNextInformAt: evalResult.expectedNextInformAt,
    secondsUntilNextInform: evalResult.secondsUntilNextInform,
    lastInformAgoSeconds: evalResult.lastInformAgoSeconds,
    missedInformCount: evalResult.missedInformCount,
    offlineReason: evalResult.offlineReason,
    lastStatusChangeAt: device?.lastStatusChangeAt ? new Date(device.lastStatusChangeAt) : null,
  };
}
