import { api } from '../services/api.js';

export interface RouterTestView {
  id: string | null;
  type: string;
  targetHost?: string;
  state: 'waiting' | 'running' | 'done' | 'failed';
  message?: string;
  result: any | null;
}

const LOOK_EVERY_MS = 3000;
const GIVE_UP_AFTER_MS = 6 * 60_000;

/** Starts a test and follows it until the router reports the result. */
export async function runRouterTest(
  deviceId: string,
  body: { type: string; targetHost?: string; from?: 'router' | 'server' },
  onUpdate: (test: RouterTestView) => void,
  signal: AbortSignal
): Promise<RouterTestView> {
  const started = await api.post(`/operator/devices/${deviceId}/diagnostics/run`, body);
  if (!started.success) throw new Error(started.error || 'The test could not be started.');
  let test: RouterTestView = started.test;
  onUpdate(test);
  const began = Date.now();
  while (test.id && (test.state === 'waiting' || test.state === 'running') && !signal.aborted && Date.now() - began < GIVE_UP_AFTER_MS) {
    await new Promise((resolve) => setTimeout(resolve, LOOK_EVERY_MS));
    if (signal.aborted) break;
    const res = await api.get(`/operator/devices/${deviceId}/diagnostics/${test.id}`).catch(() => null);
    if (res?.success) {
      test = res.test;
      onUpdate(test);
    }
  }
  return test;
}
