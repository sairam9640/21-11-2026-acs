import { randomBytes } from 'crypto';

/** A password made up for one test run, so that the repository never holds anything that looks like a real one. */
export const madeUp = (start = 'pw'): string => `${start}-${randomBytes(5).toString('hex')}`;
