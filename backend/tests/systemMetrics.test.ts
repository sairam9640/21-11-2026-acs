import { describe, expect, it } from 'vitest';
import { parseNetDev, recordNetwork } from '../src/utils/systemMetrics.js';

const dev = (rx: number, tx: number) => `Inter-|   Receive                                                |  Transmit
 face |bytes    packets errs drop fifo frame compressed multicast|bytes    packets errs drop fifo colls carrier compressed
    lo: 999 1 0 0 0 0 0 0 999 1 0 0 0 0 0 0
  eth0: ${rx} 10 0 0 0 0 0 0 ${tx} 20 0 0 0 0 0 0
`;

describe('server traffic', () => {
  it('turns byte counters into real speeds and invents nothing', () => {
    expect(parseNetDev(dev(1000, 500))).toEqual([{ name: 'eth0', rx: 1000, tx: 500 }]);
    expect(recordNetwork(parseNetDev(dev(0, 0)), 10_000)[0].samples).toEqual([]);
    expect(recordNetwork(parseNetDev(dev(2_500_000, 1_250_000)), 12_000)[0].samples).toEqual([{ at: 12_000, rxMbps: 10, txMbps: 5 }]);
    // Server restarted: counters begin again, so there is no speed for this step.
    expect(recordNetwork(parseNetDev(dev(10, 10)), 14_000)[0].samples).toHaveLength(1);
  });
});
