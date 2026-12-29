/** Optical power as staff read it: one decimal, or a dash when the device has not reported it. */
export const formatDbm = (value: unknown, empty = '—'): string => {
  const n = Number(value);
  return value === null || value === undefined || value === '' || !Number.isFinite(n) || n === 0 ? empty : `${n.toFixed(1)} dBm`;
};
