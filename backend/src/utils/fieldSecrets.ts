import { serverSecret } from './serverSecret.js';
import crypto from 'crypto';

/**
 * Passwords that the server must be able to send again (router, OLT, PPPoE, Wi-Fi) cannot be hashed, so
 * they are encrypted before they reach the database and decrypted when they are read back. It is done at
 * the collection, not in each route, so that no query style (save, updateOne, lean, aggregate) can miss it.
 */
const PREFIX = 'enc:v1:';

/** Last part of a field or TR-069 parameter name that holds a secret, e.g. `wifi24.password`, `...KeyPassphrase`. */
const SECRET_NAME = /((?:^|\.)pass|password|passwordencrypted|passphrase|presharedkey|authkey|privkey|community|otpcode|agenttoken)$/i;

/** Looked up by value, so equal values must encrypt to equal text. Safe only for long random tokens. */
const LOOKUP_NAME = /agenttoken$/i;

type Key = { id: string; key: Buffer };
const derived = new Map<string, Key>();

const deriveKey = (source: string): Key => {
  let key = derived.get(source);
  if (!key) {
    key = {
      id: crypto.createHash('sha256').update(`acs-field-key:${source}`).digest('hex').slice(0, 8),
      key: crypto.scryptSync(source, 'acs-field-secrets-v1', 32),
    };
    derived.set(source, key);
  }
  return key;
};

/** First key encrypts. The others only read what was encrypted before a dedicated key was set. */
const keySources = (): string[] => {
  const sources = [process.env.DATA_ENCRYPTION_KEY, process.env.PAYMENT_SECRET_MASTER_KEY, process.env.JWT_SECRET]
    .map((value) => (value || '').trim())
    .filter(Boolean);
  return sources.length ? sources : [serverSecret()];
};

export const isSecretName = (name: string): boolean => SECRET_NAME.test(name);

export const isEncryptedSecret = (value: unknown): value is string => typeof value === 'string' && value.startsWith(PREFIX);

const open = (value: string): string | null => {
  const [keyId, body] = value.slice(PREFIX.length).split(':');
  const source = keySources().find((candidate) => deriveKey(candidate).id === keyId);
  if (!source || !body) return null;
  try {
    const raw = Buffer.from(body, 'base64url');
    const decipher = crypto.createDecipheriv('aes-256-gcm', deriveKey(source).key, raw.subarray(0, 12));
    decipher.setAuthTag(raw.subarray(12, 28));
    return Buffer.concat([decipher.update(raw.subarray(28)), decipher.final()]).toString('utf8');
  } catch {
    return null;
  }
};

export const encryptSecret = (plain: string, name = ''): string => {
  if (!plain || (isEncryptedSecret(plain) && open(plain) !== null)) return plain;
  const { id, key } = deriveKey(keySources()[0]);
  const iv = LOOKUP_NAME.test(name)
    ? crypto.createHmac('sha256', key).update(plain).digest().subarray(0, 12)
    : crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const body = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);
  return `${PREFIX}${id}:${Buffer.concat([iv, cipher.getAuthTag(), body]).toString('base64url')}`;
};

let warned = false;

/** Text that cannot be opened comes back empty: encrypted text must never be sent to a router as a password. */
export const decryptSecret = (value: string): string => {
  if (!isEncryptedSecret(value)) return value;
  const plain = open(value);
  if (plain === null && !warned) {
    warned = true;
    console.error('[Secrets] A stored password cannot be read. Put back the previous DATA_ENCRYPTION_KEY or JWT_SECRET.');
  }
  return plain ?? '';
};

const isPlainObject = (value: any): boolean => {
  if (!value || typeof value !== 'object') return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
};

/** Copies only what changes, so the caller's object is never altered. */
const walk = (value: any, name: string, change: (text: string, name: string) => string): any => {
  if (typeof value === 'string') return change(value, name);
  if (!value || typeof value !== 'object' || value._bsontype || Buffer.isBuffer(value) || value instanceof Date) return value;
  if (!Array.isArray(value) && !isPlainObject(value)) {
    return typeof value.toBSON === 'function' ? walk(value.toBSON(), name, change) : value;
  }
  if (Array.isArray(value)) {
    const items: any[] = typeof (value as any).toBSON === 'function' ? (value as any).toBSON() : value;
    // [parameter name, value, type], as commands for routers are stored
    const pairName = typeof items[0] === 'string' && items.length >= 2 && items.length <= 3 && items[0].includes('.') ? items[0] : '';
    let copy: any[] | null = null;
    items.forEach((item, index) => {
      const next = walk(item, pairName ? (index === 1 ? pairName : '') : name, change);
      if (next !== item) (copy ||= items.slice())[index] = next;
    });
    return copy || items;
  }
  const named = typeof value.name === 'string' && typeof value.value === 'string' ? value.name : '';
  let copy: Record<string, any> | null = null;
  for (const key of Object.keys(value)) {
    const next = walk(value[key], named && key === 'value' ? named : key, change);
    if (next !== value[key]) (copy ||= { ...value })[key] = next;
  }
  return copy || value;
};

export const encryptFields = <T>(value: T): T =>
  walk(value, '', (text, name) => (isSecretName(name) && !/^\*+$/.test(text) ? encryptSecret(text, name) : text));

export const decryptFields = <T>(value: T): T => walk(value, '', (text) => decryptSecret(text));

/** Values are found by their encrypted form, or as plain text while old rows are still being converted. */
const encryptFilter = (filter: any): any => {
  if (!isPlainObject(filter)) return filter;
  let copy: any = null;
  for (const key of Object.keys(filter)) {
    const value = filter[key];
    let next = value;
    if (LOOKUP_NAME.test(key) && typeof value === 'string') next = { $in: [encryptSecret(value, key), value] };
    else if ((key === '$or' || key === '$and') && Array.isArray(value)) next = value.map(encryptFilter);
    if (next !== value) (copy ||= { ...filter })[key] = next;
  }
  return copy || filter;
};

const wrapCursor = (cursor: any): any => {
  if (!cursor || typeof cursor.toArray !== 'function') return cursor;
  const { toArray, next, tryNext } = cursor;
  cursor.toArray = async () => (await toArray.call(cursor)).map(decryptFields);
  if (next) cursor.next = async () => decryptFields(await next.call(cursor));
  if (tryNext) cursor.tryNext = async () => decryptFields(await tryNext.call(cursor));
  return cursor;
};

const BULK_KEYS = ['document', 'update', 'replacement'];
const protectedCollections = new WeakSet<object>();

/** Makes every read and write of this model's secrets go through encryption. */
export const protectSecrets = (model: { collection: any }): void => {
  const collection = model.collection;
  if (protectedCollections.has(collection)) return;
  protectedCollections.add(collection);

  const wrap = (method: string, prepare: (args: any[]) => any[], read?: (result: any) => any) => {
    const original = collection[method];
    if (typeof original !== 'function') return;
    collection[method] = function (...args: any[]) {
      const result = original.apply(this, prepare(args));
      if (!read) return result;
      return typeof result?.then === 'function' ? result.then(read) : read(result);
    };
  };

  const filterOnly = (args: any[]) => [encryptFilter(args[0]), ...args.slice(1)];
  const filterAndBody = (args: any[]) => [encryptFilter(args[0]), encryptFields(args[1]), ...args.slice(2)];
  // Depending on the options the driver answers with the document or with { value: document }
  wrap('insertOne', (args) => [encryptFields(args[0]), ...args.slice(1)]);
  wrap('insertMany', (args) => [args[0].map(encryptFields), ...args.slice(1)]);
  wrap('updateOne', filterAndBody);
  wrap('updateMany', filterAndBody);
  wrap('replaceOne', filterAndBody);
  wrap('findOneAndUpdate', filterAndBody, decryptFields);
  wrap('findOneAndReplace', filterAndBody, decryptFields);
  wrap('findOneAndDelete', filterOnly, decryptFields);
  wrap('findOne', filterOnly, decryptFields);
  wrap('find', filterOnly, wrapCursor);
  wrap('aggregate', (args) => args, wrapCursor);
  wrap('bulkWrite', (args) => [
    args[0].map((operation: any) => {
      const kind = Object.keys(operation)[0];
      const body = { ...operation[kind] };
      if (body.filter) body.filter = encryptFilter(body.filter);
      for (const key of BULK_KEYS) if (body[key]) body[key] = encryptFields(body[key]);
      return { [kind]: body };
    }),
    ...args.slice(1),
  ]);
};
