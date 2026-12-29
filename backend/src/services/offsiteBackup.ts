import { createHash, createHmac } from 'crypto';
import { createReadStream, promises as fs } from 'fs';
import http from 'http';
import https from 'https';
import path from 'path';
import { pipeline } from 'stream/promises';
import { CwmpSessionLog } from '../models/CwmpSessionLog.js';
import { DeviceCommand } from '../models/DeviceCommand.js';
import { NocCollectionLog, NocHealthHistory, NocOntEventLog, NocOpticalReading } from '../models/NocModels.js';
import { NotificationLog } from '../models/NotificationLog.js';
import { SignalDay } from '../models/SignalDay.js';
import { SystemSetting } from '../models/SystemSetting.js';
import { UsageDay } from '../models/UsageDay.js';

export class StorageError extends Error {}

export interface RemoteStore { on: boolean; endpoint: string; region: string; bucket: string; folder: string; keyId: string; password: string; keepDays: number }

const DAY = 86_400_000;
const FILE = /^acs-\d{8}-\d{6}\.archive\.gz$/;
/** The largest file that S3 stores accept in one piece */
const LARGEST = 5 * 1024 ** 3;
const KEEP_HERE = [0, 45, 90, 180];
const KEEP_THERE = [30, 90, 365, 1095];
const EMPTY = createHash('sha256').update('').digest('hex');
const hmac = (key: string | Buffer, text: string) => createHmac('sha256', key).update(text).digest();
const part = (text: string) => encodeURIComponent(text).replace(/[!'()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);

/** Signs one request the way every S3 store expects it (AWS signature version 4). */
export function signS3(o: { method: string; url: URL; region: string; keyId: string; password: string; bodyHash: string; now: Date; headers?: Record<string, string> }): Record<string, string> {
  const stamp = o.now.toISOString().replace(/[-:]|\.\d{3}/g, '');
  const headers: Record<string, string> = { ...o.headers, host: o.url.host, 'x-amz-content-sha256': o.bodyHash, 'x-amz-date': stamp };
  const names = Object.keys(headers).sort();
  const scope = `${stamp.slice(0, 8)}/${o.region}/s3/aws4_request`;
  const request = [o.method, o.url.pathname, o.url.search.slice(1), ...names.map((n) => `${n}:${headers[n].trim()}`), '', names.join(';'), o.bodyHash].join('\n');
  const text = ['AWS4-HMAC-SHA256', stamp, scope, createHash('sha256').update(request).digest('hex')].join('\n');
  const key = [o.region, 's3', 'aws4_request'].reduce<Buffer>((k, x) => hmac(k, x), hmac(`AWS4${o.password}`, stamp.slice(0, 8)));
  const signature = createHmac('sha256', key).update(text).digest('hex');
  return { ...headers, authorization: `AWS4-HMAC-SHA256 Credential=${o.keyId}/${scope},SignedHeaders=${names.join(';')},Signature=${signature}` };
}

async function send(store: RemoteStore, method: 'PUT' | 'HEAD' | 'DELETE', name: string, body?: { file: string; bytes: number } | string) {
  const url = new URL(`${store.endpoint}/${[store.bucket, ...store.folder.split('/').filter(Boolean), name].map(part).join('/')}`);
  let bodyHash = EMPTY;
  if (typeof body === 'string') bodyHash = createHash('sha256').update(body).digest('hex');
  else if (body) {
    const hash = createHash('sha256');
    await pipeline(createReadStream(body.file), hash);
    bodyHash = hash.digest('hex');
  }
  const headers = signS3({ method, url, region: store.region, keyId: store.keyId, password: store.password, bodyHash, now: new Date() });
  const bytes = typeof body === 'string' ? Buffer.byteLength(body) : body?.bytes || 0;
  return new Promise<{ status: number; bytes: number }>((resolve, reject) => {
    const request = (url.protocol === 'https:' ? https : http).request(url, { method, headers: { ...headers, ...(method === 'PUT' ? { 'content-length': String(bytes) } : {}) }, timeout: 60_000 }, (reply) => {
      let text = '';
      reply.on('data', (chunk) => { if (text.length < 4000) text += chunk; });
      reply.on('error', reject);
      reply.on('end', () => {
        const status = reply.statusCode || 0;
        if (status >= 200 && status < 300) return resolve({ status, bytes: Number(reply.headers['content-length'] || 0) });
        const code = text.match(/<Code>([\w.]{1,60})<\/Code>/)?.[1] || '';
        const plain =
          code === 'NoSuchBucket' ? 'There is no bucket with this name.'
          : ['InvalidAccessKeyId', 'SignatureDoesNotMatch'].includes(code) ? 'The key ID or the secret key is not right.'
          : status === 403 ? 'This key may not write into this bucket.'
          : `The store answered ${status} ${code}. Check the address and the region.`;
        reject(new StorageError(plain));
      });
    });
    request.on('timeout', () => request.destroy(new StorageError('The store did not answer in time.')));
    request.on('error', (error: any) => reject(error instanceof StorageError ? error : new StorageError(`The store could not be reached (${error.code || error.message}).`)));
    if (body && typeof body !== 'string') pipeline(createReadStream(body.file), request).catch((error) => request.destroy(error));
    else request.end(body);
  });
}

const read = async (): Promise<any> => (await SystemSetting.findOneAndUpdate({ key: 'global_config' }, { $setOnInsert: { key: 'global_config' } }, { upsert: true, new: true }))!.toObject();
const note = (set: Record<string, unknown>) => SystemSetting.updateOne({ key: 'global_config' }, { $set: set });

/** Copies of the database on another server or in a cloud, and how much old data stays on this one. */
export class OffsiteBackup {
  private static running = false;

  static async settings() {
    const s = (await read()).storage || {};
    const r = s.remote || {};
    return {
      keepDays: s.keepDays || 0,
      remote: { on: Boolean(r.on), endpoint: r.endpoint || '', region: r.region || '', bucket: r.bucket || '', folder: r.folder || '', keyId: r.keyId || '', hasSecret: Boolean(r.password), keepDays: r.keepDays || 365 },
      copies: (s.sent || []).length,
      last: s.sent?.length ? s.sent[s.sent.length - 1] : null,
      error: s.error || '',
      cleanedAt: s.cleanedAt || null,
      choices: { here: KEEP_HERE, there: KEEP_THERE },
    };
  }

  private static async from(input: any): Promise<RemoteStore> {
    const old = (await read()).storage?.remote || {};
    const text = (key: string, most = 200) => String(input?.[key] ?? old[key] ?? '').trim().slice(0, most);
    let endpoint = text('endpoint').replace(/\/+$/, '');
    if (endpoint && !/^https?:\/\//i.test(endpoint)) endpoint = `https://${endpoint}`;
    const store: RemoteStore = {
      on: Boolean(input?.on ?? old.on), endpoint, region: text('region', 60) || 'us-east-1', bucket: text('bucket', 63), folder: text('folder', 100).replace(/^\/+|\/+$/g, ''),
      keyId: text('keyId'), password: String(input?.password || old.password || '').trim(), keepDays: KEEP_THERE.includes(Number(input?.keepDays ?? old.keepDays)) ? Number(input?.keepDays ?? old.keepDays) : 365,
    };
    if (!store.on && !store.endpoint) return store;
    let url: URL;
    try {
      url = new URL(store.endpoint);
    } catch {
      throw new StorageError('Enter the address of the store, for example s3.ap-south-1.wasabisys.com');
    }
    if (url.pathname !== '/' || url.search || url.username) throw new StorageError('Enter only the address of the store, without the bucket name.');
    // The copy holds customer data: without https only inside the own network
    if (url.protocol === 'http:' && !/^(localhost|127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(url.hostname)) throw new StorageError('This address must start with https://');
    // A saved secret is never sent to another address
    if (!input?.password && old.password && endpoint !== old.endpoint) throw new StorageError('The address changed. Enter the secret key again.');
    if (!/^[a-z0-9][a-z0-9.-]{1,61}[a-z0-9]$/.test(store.bucket)) throw new StorageError('Enter the bucket name as the store shows it.');
    if (!/^[\w./-]*$/.test(store.folder) || store.folder.includes('..')) throw new StorageError('Use only letters, numbers, - and / in the folder name.');
    if (!store.keyId || !store.password) throw new StorageError('Enter the key ID and the secret key.');
    return store;
  }

  static async save(input: any) {
    const set: Record<string, unknown> = {};
    if (input?.keepDays !== undefined) {
      if (!KEEP_HERE.includes(Number(input.keepDays))) throw new StorageError('Choose one of the listed times.');
      set['storage.keepDays'] = Number(input.keepDays);
    }
    if (input?.remote) {
      const store = await this.from(input.remote);
      if (store.on) await this.probe(store);
      for (const [key, value] of Object.entries(store)) set[`storage.remote.${key}`] = value;
      set['storage.error'] = '';
    }
    if (Object.keys(set).length) await note(set);
    return this.settings();
  }

  /** Writes and removes a small file, so that a wrong key is seen now and not on the day a copy is needed */
  static async probe(store: RemoteStore) {
    const name = `acs-test-${Date.now()}.txt`;
    await send(store, 'PUT', name, 'test');
    await send(store, 'DELETE', name);
  }

  /** Sends the newest copy if it is not there yet, and removes the ones that are too old. */
  static async run(folder = process.env.BACKUP_DIR || '/backups', now = new Date()): Promise<string | null> {
    if (this.running) return null;
    this.running = true;
    try {
      const { storage } = await read();
      const store: RemoteStore | undefined = storage?.remote;
      if (!store?.on) return null;
      try {
        const names = (await fs.readdir(folder).catch(() => [] as string[])).filter((n) => FILE.test(n)).sort();
        const newest = names[names.length - 1];
        if (!newest) throw new StorageError('No copy of the database was made on this server yet.');
        const sent: Array<{ name: string; bytes: number; at: Date }> = storage.sent || [];
        if (sent.some((s) => s.name === newest)) return null;
        const file = path.join(folder, newest);
        const { size } = await fs.stat(file);
        if (size > LARGEST) throw new StorageError('The copy is larger than 5 GB. Use a second disk for it.');
        await send(store, 'PUT', newest, { file, bytes: size });
        const there = await send(store, 'HEAD', newest);
        if (there.bytes !== size) throw new StorageError('The copy did not arrive complete. It is sent again later.');
        const old = sent.filter((s) => now.getTime() - new Date(s.at).getTime() > store.keepDays * DAY);
        const gone = new Set<string>();
        for (const s of old) if (await send(store, 'DELETE', s.name).then(() => true, () => false)) gone.add(s.name);
        await note({ 'storage.sent': [...sent.filter((s) => !gone.has(s.name)), { name: newest, bytes: size, at: now }], 'storage.error': '' });
        return newest;
      } catch (error: any) {
        await note({ 'storage.error': error.message });
        throw error;
      }
    } finally {
      this.running = false;
    }
  }

  /**
   * Removes old router logs and readings from this server. Customers, bills, payments, complaints, audit logs and
   * sign-in records are never touched. With a cloud copy switched on, nothing goes before a fresh copy is there.
   */
  static async clean(now = new Date()): Promise<number> {
    const { storage } = await read();
    const days = storage?.keepDays;
    if (!days) return 0;
    if (storage.remote?.on) {
      const last = storage.sent?.[storage.sent.length - 1];
      if (!last || now.getTime() - new Date(last.at).getTime() > 3 * DAY) return 0;
    }
    const before = new Date(now.getTime() - days * DAY);
    const jobs: Array<[any, Record<string, unknown>]> = [
      [CwmpSessionLog, { createdAt: { $lt: before } }],
      [NocOpticalReading, { timestamp: { $lt: before } }],
      [NocOntEventLog, { timestamp: { $lt: before } }],
      [NocHealthHistory, { timestamp: { $lt: before } }],
      [NocCollectionLog, { timestamp: { $lt: before } }],
      [SignalDay, { at: { $lt: before } }],
      [UsageDay, { at: { $lt: before } }],
      [NotificationLog, { createdAt: { $lt: before } }],
      [DeviceCommand, { createdAt: { $lt: before }, status: { $in: ['success', 'verified', 'failed', 'verification_failed', 'rejected', 'expired', 'timed_out', 'canceled', 'cancelled', 'rolled_back'] } }],
    ];
    let removed = 0;
    for (const [model, filter] of jobs) removed += (await model.deleteMany(filter)).deletedCount || 0;
    await note({ 'storage.cleanedAt': now });
    return removed;
  }
}
