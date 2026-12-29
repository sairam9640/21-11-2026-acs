import crypto from 'crypto';

/** RADIUS on the wire: RFC 2865, 2866, 2869 (Message-Authenticator), 5176 (disconnect), 2759 (MS-CHAPv2). */
export const CODE = { ACCESS_REQUEST: 1, ACCESS_ACCEPT: 2, ACCESS_REJECT: 3, ACCOUNTING_REQUEST: 4, ACCOUNTING_RESPONSE: 5, DISCONNECT_REQUEST: 40, DISCONNECT_ACK: 41, DISCONNECT_NAK: 42 } as const;
export const ATTR = {
  USER_NAME: 1, USER_PASSWORD: 2, CHAP_PASSWORD: 3, NAS_IP: 4, FRAMED_IP: 8, REPLY_MESSAGE: 18, CLASS: 25, VENDOR: 26, SESSION_TIMEOUT: 27, CALLING_STATION: 31, ACCT_STATUS: 40,
  ACCT_INPUT_OCTETS: 42, ACCT_OUTPUT_OCTETS: 43, ACCT_SESSION_ID: 44, ACCT_TERMINATE_CAUSE: 49, ACCT_INPUT_GIGAWORDS: 52, ACCT_OUTPUT_GIGAWORDS: 53, CHAP_CHALLENGE: 60, ACCT_SESSION_TIME: 46,
  MESSAGE_AUTHENTICATOR: 80, ACCT_INTERIM_INTERVAL: 85,
} as const;
export const VENDOR = { MICROSOFT: 311, MIKROTIK: 14988 } as const;

export interface RadiusAttribute { type: number; value: Buffer; at: number }
export interface RadiusPacket { code: number; id: number; authenticator: Buffer; attributes: RadiusAttribute[]; raw: Buffer }

const md5 = (...parts: Buffer[]) => crypto.createHash('md5').update(Buffer.concat(parts)).digest();
const same = (a: Buffer, b: Buffer) => a.length === b.length && crypto.timingSafeEqual(a, b);

/** Null for anything that is not a complete, well-formed packet. */
export const parsePacket = (data: Buffer): RadiusPacket | null => {
  if (data.length < 20) return null;
  const length = data.readUInt16BE(2);
  if (length < 20 || length > 4096 || length > data.length) return null;
  const raw = data.subarray(0, length);
  const attributes: RadiusAttribute[] = [];
  for (let at = 20; at < length; ) {
    if (at + 2 > length) return null;
    const size = raw[at + 1];
    if (size < 2 || at + size > length) return null;
    attributes.push({ type: raw[at], value: raw.subarray(at + 2, at + size), at });
    at += size;
  }
  return { code: raw[0], id: raw[1], authenticator: raw.subarray(4, 20), attributes, raw };
};

export const attribute = (packet: RadiusPacket, type: number): Buffer | undefined => packet.attributes.find((a) => a.type === type)?.value;
export const textOf = (packet: RadiusPacket, type: number): string => attribute(packet, type)?.toString('utf8').replace(/\0+$/, '') || '';
export const numberOf = (packet: RadiusPacket, type: number): number => {
  const value = attribute(packet, type);
  return value?.length === 4 ? value.readUInt32BE(0) : 0;
};
export const vendorAttribute = (packet: RadiusPacket, vendor: number, type: number): Buffer | undefined => {
  for (const { type: t, value } of packet.attributes) {
    if (t !== ATTR.VENDOR || value.length < 6 || value.readUInt32BE(0) !== vendor) continue;
    for (let at = 4; at + 2 <= value.length; ) {
      const size = value[at + 1];
      if (size < 2 || at + size > value.length) break;
      if (value[at] === type) return value.subarray(at + 2, at + size);
      at += size;
    }
  }
  return undefined;
};

export type Out = [number, Buffer | string | number];
export const vendorOut = (vendor: number, type: number, value: Buffer | string | number): Out => {
  const body = toBuffer(value);
  const head = Buffer.alloc(6);
  head.writeUInt32BE(vendor, 0);
  head[4] = type;
  head[5] = body.length + 2;
  return [ATTR.VENDOR, Buffer.concat([head, body])];
};
const toBuffer = (value: Buffer | string | number): Buffer => {
  if (Buffer.isBuffer(value)) return value;
  if (typeof value === 'string') return Buffer.from(value, 'utf8');
  const out = Buffer.alloc(4);
  out.writeUInt32BE(value >>> 0, 0);
  return out;
};
const encode = (code: number, id: number, authenticator: Buffer, attributes: Out[]): Buffer => {
  const body = Buffer.concat(attributes.map(([type, value]) => {
    const data = toBuffer(value).subarray(0, 253);
    return Buffer.concat([Buffer.from([type, data.length + 2]), data]);
  }));
  const head = Buffer.alloc(4);
  head[0] = code;
  head[1] = id;
  head.writeUInt16BE(20 + body.length, 2);
  return Buffer.concat([head, authenticator, body]);
};

/** 'missing' and 'wrong' are different problems for the person who has to fix them. */
export const checkSignature = (packet: RadiusPacket, secret: string): 'ok' | 'missing' | 'wrong' => {
  const sign = packet.attributes.find((a) => a.type === ATTR.MESSAGE_AUTHENTICATOR);
  if (!sign) return 'missing';
  if (sign.value.length !== 16) return 'wrong';
  const copy = Buffer.from(packet.raw);
  copy.fill(0, sign.at + 2, sign.at + 18);
  return same(crypto.createHmac('md5', secret).update(copy).digest(), sign.value) ? 'ok' : 'wrong';
};

/** An answer, signed; the signature is the first attribute as advised against forged answers. */
export const buildAnswer = (code: number, request: RadiusPacket, secret: string, attributes: Out[], signed = true): Buffer => {
  const out = encode(code, request.id, request.authenticator, signed ? [[ATTR.MESSAGE_AUTHENTICATOR, Buffer.alloc(16)], ...attributes] : attributes);
  if (signed) crypto.createHmac('md5', secret).update(out).digest().copy(out, 22);
  md5(out, Buffer.from(secret)).copy(out, 4);
  return out;
};

/** Accounting and disconnect requests carry their own check over the whole packet. */
export const requestCheckOk = (packet: RadiusPacket, secret: string): boolean => {
  const copy = Buffer.from(packet.raw);
  copy.fill(0, 4, 20);
  return same(md5(copy, Buffer.from(secret)), packet.authenticator);
};
export const buildCheckedRequest = (code: number, id: number, secret: string, attributes: Out[]): Buffer => {
  const out = encode(code, id, Buffer.alloc(16), attributes);
  md5(out, Buffer.from(secret)).copy(out, 4);
  return out;
};
export const answerCheckOk = (answer: RadiusPacket, requestAuthenticator: Buffer, secret: string): boolean => {
  const copy = Buffer.from(answer.raw);
  requestAuthenticator.copy(copy, 4);
  return same(md5(copy, Buffer.from(secret)), answer.authenticator);
};
/** For tests and tools that act as the PPPoE server */
export const buildAccessRequest = (id: number, authenticator: Buffer, secret: string, attributes: Out[], signed = true): Buffer => {
  const out = encode(CODE.ACCESS_REQUEST, id, authenticator, signed ? [[ATTR.MESSAGE_AUTHENTICATOR, Buffer.alloc(16)], ...attributes] : attributes);
  if (signed) crypto.createHmac('md5', secret).update(out).digest().copy(out, 22);
  return out;
};

/** PAP: the same steps hide and show the password. */
export const papCipher = (data: Buffer, secret: string, authenticator: Buffer, hide = false): Buffer => {
  const input = hide ? Buffer.concat([data, Buffer.alloc((16 - (data.length % 16)) % 16 || (data.length ? 0 : 16))]) : data;
  const out = Buffer.alloc(input.length);
  let previous = authenticator;
  for (let at = 0; at < input.length; at += 16) {
    const key = md5(Buffer.from(secret), previous);
    for (let i = 0; i < 16; i++) out[at + i] = input[at + i] ^ key[i];
    previous = (hide ? out : input).subarray(at, at + 16);
  }
  return out;
};

/** MD4, needed only for MS-CHAPv2; current OpenSSL no longer offers it. */
export const md4 = (message: Buffer): Buffer => {
  const padded = Buffer.alloc(((message.length + 8) >> 6) * 64 + 64);
  message.copy(padded);
  padded[message.length] = 0x80;
  padded.writeUInt32LE((message.length * 8) >>> 0, padded.length - 8);
  const rol = (x: number, n: number) => (x << n) | (x >>> (32 - n));
  let [a, b, c, d] = [0x67452301, 0xefcdab89, 0x98badcfe, 0x10325476];
  const rounds: Array<{ f: (x: number, y: number, z: number) => number; add: number; order: number[]; shift: number[] }> = [
    { f: (x, y, z) => (x & y) | (~x & z), add: 0, order: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15], shift: [3, 7, 11, 19] },
    { f: (x, y, z) => (x & y) | (x & z) | (y & z), add: 0x5a827999, order: [0, 4, 8, 12, 1, 5, 9, 13, 2, 6, 10, 14, 3, 7, 11, 15], shift: [3, 5, 9, 13] },
    { f: (x, y, z) => x ^ y ^ z, add: 0x6ed9eba1, order: [0, 8, 4, 12, 2, 10, 6, 14, 1, 9, 5, 13, 3, 11, 7, 15], shift: [3, 9, 11, 15] },
  ];
  for (let at = 0; at < padded.length; at += 64) {
    const before = [a, b, c, d];
    for (const { f, add, order, shift } of rounds) {
      for (let i = 0; i < 16; i++) {
        const next = rol((a + f(b, c, d) + padded.readUInt32LE(at + order[i] * 4) + add) | 0, shift[i % 4]);
        [a, b, c, d] = [d, next, b, c];
      }
    }
    a = (a + before[0]) | 0;
    b = (b + before[1]) | 0;
    c = (c + before[2]) | 0;
    d = (d + before[3]) | 0;
  }
  const out = Buffer.alloc(16);
  [a, b, c, d].forEach((x, i) => out.writeInt32LE(x | 0, i * 4));
  return out;
};

const des = (key7: Buffer, data: Buffer): Buffer => {
  const bits = BigInt(`0x${key7.toString('hex')}`);
  const key = Buffer.alloc(8);
  for (let i = 0; i < 8; i++) key[i] = Number((bits >> BigInt(49 - i * 7)) & 0x7fn) << 1;
  // Three equal keys make triple DES the same as DES, which OpenSSL 3 does not offer on its own
  const cipher = crypto.createCipheriv('des-ede3-ecb', Buffer.concat([key, key, key]), null).setAutoPadding(false);
  return Buffer.concat([cipher.update(data), cipher.final()]);
};
const sha1 = (...parts: Buffer[]) => crypto.createHash('sha1').update(Buffer.concat(parts)).digest();

/** RFC 2759: what the client must have sent, and what the server answers to prove it knows the password too. */
export const msChapV2 = (username: string, password: string, serverChallenge: Buffer, peerChallenge: Buffer) => {
  const name = Buffer.from(username.split('\\').pop() || '', 'utf8');
  const challenge = sha1(peerChallenge, serverChallenge, name).subarray(0, 8);
  const hash = md4(Buffer.from(password, 'utf16le'));
  const key = Buffer.concat([hash, Buffer.alloc(5)]);
  const response = Buffer.concat([0, 7, 14].map((at) => des(key.subarray(at, at + 7), challenge)));
  const digest = sha1(md4(hash), response, Buffer.from('Magic server to client signing constant'));
  const success = sha1(digest, challenge, Buffer.from('Pad to make it do more than one iteration'));
  return { response, success: `S=${success.toString('hex').toUpperCase()}` };
};

export const chapResponse = (id: number, password: string, challenge: Buffer) => md5(Buffer.from([id]), Buffer.from(password, 'utf8'), challenge);
export { same as sameBytes };
