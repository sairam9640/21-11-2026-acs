/** The order and length of the speed test, and how long the rest of it will take. */
export type Sample = { bytes: number; duration: number };
type Round = { bytes: number; count: number };

/** Cloudflare's test ends a direction after the first round in which every transfer took longer than this. */
const LONG_ENOUGH = 1000;
export const LONGEST_TEST = 75_000;

// The 250 kB round keeps slow lines short: at 1 Mbps the next size up would need 8 seconds a transfer.
const DOWN: Round[] = [
  { bytes: 1e5, count: 5 },
  { bytes: 2.5e5, count: 4 },
  { bytes: 1e6, count: 5 },
  { bytes: 1e7, count: 5 },
  { bytes: 2.5e7, count: 4 },
  { bytes: 1e8, count: 3 },
  { bytes: 2.5e8, count: 2 },
];
const UP: Round[] = [
  { bytes: 1e5, count: 5 },
  { bytes: 2.5e5, count: 4 },
  { bytes: 1e6, count: 5 },
  { bytes: 1e7, count: 4 },
  { bytes: 2.5e7, count: 4 },
  { bytes: 5e7, count: 3 },
];

/** Ping first, then the whole download, then the whole upload, so neither slows the other down. */
export const MEASUREMENTS = [
  { type: 'latency' as const, numPackets: 20 },
  ...DOWN.map((round) => ({ type: 'download' as const, ...round })),
  ...UP.map((round) => ({ type: 'upload' as const, ...round })),
];

const directionLeft = (rounds: Round[], samples: Sample[], bps: number) => {
  const done = rounds.map((round) => samples.filter((s) => s.bytes === round.bytes));
  const at = Math.max(0, done.map((list) => list.length > 0).lastIndexOf(true));
  if (done[at].length >= rounds[at].count && Math.min(...done[at].map((s) => s.duration)) > LONG_ENOUGH) return 0;
  let left = 0;
  for (let i = at; i < rounds.length; i += 1) {
    const each = (rounds[i].bytes * 8 * 1000) / bps;
    left += Math.max(0, rounds[i].count - done[i].length) * (each + 50);
    // A round that has begun shows whether it is the last one. For later rounds small transfers make the line
    // look slower than it is, so one more round is expected: finishing early beats a bar stuck near the end.
    if (done[i].length ? Math.min(...done[i].map((d) => d.duration)) > LONG_ENOUGH : each > LONG_ENOUGH * 2.5) break;
  }
  return left;
};

/** Milliseconds still to go, judged from the speed measured so far. */
export const timeLeft = (down: Sample[], up: Sample[], downBps?: number, upBps?: number) => {
  if (!downBps) return 25_000;
  return (up.length ? 0 : directionLeft(DOWN, down, downBps)) + directionLeft(UP, up, upBps || downBps);
};
