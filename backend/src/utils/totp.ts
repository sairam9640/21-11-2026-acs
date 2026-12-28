import { createHash, createHmac, randomBytes } from 'crypto';

/** Codes of authenticator apps (RFC 6238): 6 digits, a new one every 30 seconds. */
const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
const STEP_SECONDS = 30;

export const newKey = (): string => [...randomBytes(32)].map((b) => LETTERS[b % 32]).join('');

const fromBase32 = (text: string): Buffer => {
  let bits = '';
  for (const c of text.toUpperCase().replace(/[^A-Z2-7]/g, '')) bits += LETTERS.indexOf(c).toString(2).padStart(5, '0');
  return Buffer.from((bits.match(/.{8}/g) || []).map((b) => parseInt(b, 2)));
};

export const codeAt = (key: string, step: number): string => {
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(step));
  const hash = createHmac('sha1', fromBase32(key)).update(counter).digest();
  const at = hash[19] & 15;
  return String((hash.readUInt32BE(at) & 0x7fffffff) % 1_000_000).padStart(6, '0');
};
export const stepOf = (now = Date.now()): number => Math.floor(now / 1000 / STEP_SECONDS);

/** The time step the code belongs to, or null. One step either way allows for a clock that is a little off. */
export const matchingStep = (key: string, code: string, now = Date.now()): number | null => {
  const clean = String(code || '').replace(/\D/g, '');
  if (clean.length !== 6) return null;
  const step = stepOf(now);
  return [step, step - 1, step + 1].find((s) => codeAt(key, s) === clean) ?? null;
};

export const newRecoveryCodes = (): string[] => Array.from({ length: 8 }, () => randomBytes(5).toString('hex').replace(/(.{5})/, '$1-'));
export const hashRecovery = (code: string): string => createHash('sha256').update(String(code).toLowerCase().replace(/[^0-9a-f]/g, '')).digest('hex');
