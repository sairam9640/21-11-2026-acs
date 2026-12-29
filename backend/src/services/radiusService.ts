import { UsageHistory } from './usageHistory.js';
import crypto from 'crypto';
import dgram from 'dgram';
import { Types } from 'mongoose';
import { Customer } from '../models/Customer.js';
import { RadiusNas, RadiusRefusal, RadiusSession, type IRadiusNas, type RadiusMode } from '../models/Radius.js';
import { Tenant } from '../models/Tenant.js';
import {
  ATTR, CODE, VENDOR, answerCheckOk, attribute, buildAnswer, buildCheckedRequest, chapResponse, checkSignature, msChapV2, numberOf, papCipher, parsePacket, requestCheckOk, sameBytes, textOf,
  vendorAttribute, vendorOut, type Out, type RadiusPacket,
} from '../utils/radiusPacket.js';

const DAY = 24 * 3600_000;
const INTERIM_SECONDS = 300;
/** A session that is silent for this long is over, even if nobody said so */
const LOST_AFTER_MS = 20 * 60_000;
const ADDRESS_LIST = 'acs-expired';

export interface RadiusSettings {
  /** Off until the ISP turns it on: only then an ended plan touches somebody's internet */
  cutExpired: boolean;
  whenExpired: 'stop' | 'limit';
  graceDays: number;
  limitKbps: number;
}
export const radiusSettings = (tenant: any): RadiusSettings => ({
  cutExpired: Boolean(tenant?.radius?.cutExpired),
  whenExpired: tenant?.radius?.whenExpired === 'stop' ? 'stop' : 'limit',
  graceDays: tenant?.radius?.graceDays ?? 1,
  limitKbps: tenant?.radius?.limitKbps ?? 256,
});

type Verdict = { mode: RadiusMode | 'refused'; reason?: string; until?: number };

/** What a customer may have at this moment. The only place where this is decided. */
export const verdictFor = (customer: any, settings: RadiusSettings, now = Date.now()): Verdict => {
  if (['suspended', 'churned'].includes(customer.status)) return { mode: 'refused', reason: 'BLOCKED' };
  if (!settings.cutExpired) return { mode: 'full' };
  const end = customer.servicePlan?.endDate || customer.servicePlan?.renewalDate;
  if (!end) return { mode: 'full' };
  const until = new Date(end).getTime() + settings.graceDays * DAY;
  if (until > now) return { mode: 'full', until };
  return settings.whenExpired === 'stop' ? { mode: 'refused', reason: 'PLAN_ENDED' } : { mode: 'limited' };
};

/** The same rule as a database filter: customers who may not have the full speed. */
const notFull = (settings: RadiusSettings): any => {
  const blocked = { status: { $in: ['suspended', 'churned'] } };
  if (!settings.cutExpired) return blocked;
  const cut = new Date(Date.now() - settings.graceDays * DAY);
  return { $or: [blocked, { 'servicePlan.endDate': { $lte: cut } }, { 'servicePlan.endDate': null, 'servicePlan.renewalDate': { $ne: null, $lte: cut } }] };
};

/** Older records hold the password as base64; both readings of the stored text are tried. */
const passwordsOf = (customer: any): string[] => {
  const stored = String(customer.wanConfig?.pppoePasswordEncrypted || customer.wanConfig?.pppoePassword || '').trim();
  if (!stored || /^[*•]+$/.test(stored)) return [];
  const decoded = Buffer.from(stored, 'base64').toString('utf8');
  const wasBase64 = /^[\x20-\x7e]+$/.test(decoded) && Buffer.from(decoded).toString('base64').replace(/=+$/, '') === stored.replace(/=+$/, '');
  return wasBase64 ? [stored, decoded] : [stored];
};

/** "down x up" in Mbps */
const speedOf = (customer: any): string => {
  const down = Number(customer.servicePlan?.downloadSpeedMbps) || 0;
  return `${down}x${Number(customer.servicePlan?.uploadSpeedMbps) || down}`;
};

const ipText = (value?: Buffer) => (value?.length === 4 ? Array.from(value).join('.') : undefined);
const ipBytes = (ip: string) => Buffer.from(ip.split('.').map(Number));

export class RadiusService {
  private static sockets: dgram.Socket[] = [];
  static running: { auth?: number; accounting?: number; problem?: string } = {};
  private static answers = new Map<string, { at: number; answer: Promise<Buffer | null> }>();
  private static nasSeen = new Map<string, number>();

  static start(authPort = Number(process.env.RADIUS_PORT || 1812), accountingPort = Number(process.env.RADIUS_ACCT_PORT || 1813)): Promise<void> {
    this.stop();
    const listen = (port: number, kind: 'auth' | 'accounting') =>
      new Promise<void>((resolve) => {
        const socket = dgram.createSocket('udp4');
        socket.on('message', (data, from) => {
          void this.receive(kind, data, from.address, from.port)
            .then((answer) => answer && socket.send(answer, from.port, from.address))
            // No answer on a fault of ours: the router then keeps people online or asks again
            .catch((err) => console.error('[RADIUS]', err?.message || err));
        });
        socket.on('error', (err) => {
          this.running.problem = `Port ${port}: ${err.message}`;
          console.error('[RADIUS]', this.running.problem);
          resolve();
        });
        socket.bind(port, '0.0.0.0', () => {
          this.running[kind] = socket.address().port;
          resolve();
        });
        this.sockets.push(socket);
      });
    return Promise.all([listen(authPort, 'auth'), listen(accountingPort, 'accounting')]).then(() => undefined);
  }

  static stop() {
    for (const socket of this.sockets) try { socket.close(); } catch { /* already closed */ }
    this.sockets = [];
    this.running = {};
  }

  /** A router that heard no answer sends the same packet again; it gets the same answer, not a second decision. */
  static receive(kind: 'auth' | 'accounting', data: Buffer, ip: string, port: number): Promise<Buffer | null> {
    const packet = parsePacket(data);
    if (!packet || packet.code !== (kind === 'auth' ? CODE.ACCESS_REQUEST : CODE.ACCOUNTING_REQUEST)) return Promise.resolve(null);
    const now = Date.now();
    for (const [key, value] of this.answers) {
      if (now - value.at < 10_000) break;
      this.answers.delete(key);
    }
    const key = `${kind}|${ip}|${port}|${packet.id}|${crypto.createHash('sha1').update(packet.raw).digest('base64')}`;
    const known = this.answers.get(key);
    if (known) return known.answer;
    const answer = this.handle(kind, packet, ip);
    if (this.answers.size < 20_000) this.answers.set(key, { at: now, answer });
    answer.catch(() => this.answers.delete(key));
    return answer;
  }

  private static async handle(kind: 'auth' | 'accounting', packet: RadiusPacket, ip: string): Promise<Buffer | null> {
    const nas = await RadiusNas.findOne({ ip, active: true });
    if (!nas) return null;
    const signature = checkSignature(packet, nas.sharedPassword);
    const wrong = signature === 'wrong' || (kind === 'accounting' && !requestCheckOk(packet, nas.sharedPassword));
    if (wrong) return this.problem(nas, 'WRONG_SECRET');
    if (kind === 'auth' && signature === 'missing' && !nas.allowUnsigned) return this.problem(nas, 'NOT_SIGNED');

    const tenant: any = await Tenant.findById(nas.tenantId).select('radius status').lean();
    if (!tenant) return null;
    if (Date.now() - (this.nasSeen.get(String(nas._id)) || 0) > 30_000) {
      this.nasSeen.set(String(nas._id), Date.now());
      await RadiusNas.updateOne({ _id: nas._id }, { $set: { lastSeenAt: new Date() }, $unset: { lastProblem: 1, lastProblemAt: 1 } });
    }
    return kind === 'auth' ? this.signIn(nas, radiusSettings(tenant), packet) : this.account(nas, packet);
  }

  private static async problem(nas: IRadiusNas, lastProblem: string): Promise<null> {
    if (nas.lastProblem !== lastProblem || Date.now() - (nas.lastProblemAt?.getTime() || 0) > 60_000) {
      await RadiusNas.updateOne({ _id: nas._id }, { $set: { lastProblem, lastProblemAt: new Date() } });
    }
    return null;
  }

  private static async signIn(nas: IRadiusNas, settings: RadiusSettings, packet: RadiusPacket): Promise<Buffer> {
    const username = textOf(packet, ATTR.USER_NAME).trim();
    const secret = nas.sharedPassword;
    const msResponse = vendorAttribute(packet, VENDOR.MICROSOFT, 25);
    const refuse = async (reason: string, customerId?: Types.ObjectId) => {
      await RadiusRefusal.updateOne(
        { tenantId: nas.tenantId, username: username.slice(0, 128) || '-', reason },
        { $set: { lastAt: new Date(), mac: textOf(packet, ATTR.CALLING_STATION).slice(0, 40), ...(customerId ? { customerId } : {}) }, $inc: { count: 1 } },
        { upsert: true }
      ).catch(() => undefined);
      const out: Out[] = [[ATTR.REPLY_MESSAGE, reason === 'PLAN_ENDED' ? 'Your plan has ended. Please pay to continue.' : 'Sign-in refused']];
      if (msResponse) out.push(vendorOut(VENDOR.MICROSOFT, 2, Buffer.concat([msResponse.subarray(0, 1), Buffer.from('E=691 R=0 V=3')])));
      return buildAnswer(CODE.ACCESS_REJECT, packet, secret, out);
    };
    if (!username) return refuse('UNKNOWN_NAME');

    const found = await Customer.find({ tenantId: nas.tenantId, 'wanConfig.pppoeUsername': username }).select('status servicePlan wanConfig').limit(2).lean();
    if (found.length === 0) return refuse('UNKNOWN_NAME');
    if (found.length > 1) return refuse('NAME_USED_TWICE');
    const customer: any = found[0];
    const passwords = passwordsOf(customer);
    if (!passwords.length) return refuse('NO_PASSWORD_SAVED', customer._id);

    const proof: Out[] = [];
    let right = false;
    const pap = attribute(packet, ATTR.USER_PASSWORD);
    const chap = attribute(packet, ATTR.CHAP_PASSWORD);
    if (msResponse?.length === 50) {
      const challenge = vendorAttribute(packet, VENDOR.MICROSOFT, 11);
      for (const password of challenge?.length === 16 ? passwords : []) {
        const expected = msChapV2(username, password, challenge!, msResponse.subarray(2, 18));
        if (!sameBytes(expected.response, msResponse.subarray(26, 50))) continue;
        right = true;
        proof.push(vendorOut(VENDOR.MICROSOFT, 26, Buffer.concat([msResponse.subarray(0, 1), Buffer.from(expected.success)])));
        break;
      }
    } else if (chap?.length === 17) {
      const challenge = attribute(packet, ATTR.CHAP_CHALLENGE) || packet.authenticator;
      right = passwords.some((password) => sameBytes(chapResponse(chap[0], password, challenge), chap.subarray(1)));
    } else if (pap && pap.length % 16 === 0 && pap.length > 0 && pap.length <= 128) {
      const sent = papCipher(pap, secret, packet.authenticator).toString('utf8').replace(/\0+$/, '');
      right = passwords.some((password) => sameBytes(Buffer.from(sent), Buffer.from(password)));
    } else return refuse('METHOD_NOT_SUPPORTED', customer._id);
    if (!right) return refuse('WRONG_PASSWORD', customer._id);

    const verdict = verdictFor(customer, settings);
    if (verdict.mode === 'refused') return refuse(verdict.reason!, customer._id);

    const out: Out[] = [...proof, [ATTR.CLASS, verdict.mode === 'full' ? `full:${speedOf(customer)}` : verdict.mode], [ATTR.ACCT_INTERIM_INTERVAL, INTERIM_SECONDS]];
    if (verdict.mode === 'limited') {
      out.push(vendorOut(VENDOR.MIKROTIK, 8, `${settings.limitKbps}k/${settings.limitKbps}k`), vendorOut(VENDOR.MIKROTIK, 19, ADDRESS_LIST));
    } else {
      const [down, up] = speedOf(customer).split('x').map(Number);
      // MikroTik counts from its own side: what it receives is the customer's upload
      if (down > 0) out.push(vendorOut(VENDOR.MIKROTIK, 8, `${Math.round(up * 1000)}k/${Math.round(down * 1000)}k`));
      // The line drops by itself when the plan ends, also if this server cannot reach the MikroTik then
      if (verdict.until && verdict.until - Date.now() < 30 * DAY) out.push([ATTR.SESSION_TIMEOUT, Math.max(60, Math.ceil((verdict.until - Date.now()) / 1000))]);
    }
    await RadiusRefusal.deleteMany({ tenantId: nas.tenantId, username }).catch(() => undefined);
    return buildAnswer(CODE.ACCESS_ACCEPT, packet, secret, out);
  }

  private static async account(nas: IRadiusNas, packet: RadiusPacket): Promise<Buffer> {
    const done = () => buildAnswer(CODE.ACCOUNTING_RESPONSE, packet, nas.sharedPassword, [], false);
    const status = numberOf(packet, ATTR.ACCT_STATUS);
    const now = new Date();
    // The router restarted: everything it had is gone
    if (status === 7 || status === 8) {
      await RadiusSession.updateMany({ nasId: nas._id, endedAt: null }, { $set: { endedAt: now, endCause: 'ROUTER_RESTART' } });
      return done();
    }
    const username = textOf(packet, ATTR.USER_NAME).trim().slice(0, 128);
    const sessionId = textOf(packet, ATTR.ACCT_SESSION_ID).slice(0, 128);
    if (![1, 2, 3].includes(status) || !username || !sessionId) return done();

    const customer = await Customer.findOne({ tenantId: nas.tenantId, 'wanConfig.pppoeUsername': username }).select('_id').lean();
    const bytes = (low: number, high: number) => numberOf(packet, high) * 2 ** 32 + numberOf(packet, low);
    const upload = bytes(ATTR.ACCT_INPUT_OCTETS, ATTR.ACCT_INPUT_GIGAWORDS);
    const download = bytes(ATTR.ACCT_OUTPUT_OCTETS, ATTR.ACCT_OUTPUT_GIGAWORDS);
    const ip = ipText(attribute(packet, ATTR.FRAMED_IP));
    const given = textOf(packet, ATTR.CLASS);
    const mode: RadiusMode = given === 'limited' ? 'limited' : 'full';
    const speed = given.match(/^full:([\d.]+x[\d.]+)$/)?.[1];
    const write = () =>
      RadiusSession.findOneAndUpdate(
        { nasId: nas._id, sessionId, username },
        {
          $set: { lastSeenAt: now, mode, ...(speed ? { speed } : {}), ...(ip ? { ip } : {}), ...(status === 2 ? { endedAt: now, endCause: String(numberOf(packet, ATTR.ACCT_TERMINATE_CAUSE) || '') } : {}) },
          $max: { uploadBytes: upload, downloadBytes: download },
          $setOnInsert: {
            tenantId: nas.tenantId, mac: textOf(packet, ATTR.CALLING_STATION).slice(0, 40), startedAt: new Date(now.getTime() - numberOf(packet, ATTR.ACCT_SESSION_TIME) * 1000),
            ...(customer ? { customerId: customer._id } : {}), ...(status === 2 ? {} : { endedAt: null }),
          },
        },
        { upsert: true, new: false }
      );
    // Two first messages of one session can arrive together
    const before = await write().catch((err: any) => (err.code === 11000 ? write() : Promise.reject(err)));
    // Late news of a session that was given up as lost
    if (status !== 2 && before?.endedAt && before.endCause === 'LOST') await RadiusSession.updateOne({ _id: before._id }, { $set: { endedAt: null }, $unset: { endCause: 1 } });
    const fresh = Math.max(0, upload - (before?.uploadBytes || 0)) + Math.max(0, download - (before?.downloadBytes || 0));
    if (customer && fresh > 0) {
      await UsageHistory.add(nas.tenantId, 'line', customer._id, {
        down: Math.max(0, download - (before?.downloadBytes || 0)),
        up: Math.max(0, upload - (before?.uploadBytes || 0)),
      }).catch((error) => console.error('[Data use]', error.message));
    }
    if (customer && fresh > 0) await Customer.updateOne({ _id: customer._id }, { $inc: { 'servicePlan.currentCycleUsageGb': fresh / 1e9 } });
    return done();
  }

  /** Ends one session on the MikroTik; the customer's router signs in again at once and gets what is right now. */
  static async disconnect(session: any, nas?: IRadiusNas | null): Promise<{ success: boolean; error?: string }> {
    nas = nas || (await RadiusNas.findById(session.nasId));
    if (!nas) return { success: false, error: 'This MikroTik was removed.' };
    const secret = nas.sharedPassword;
    const request = buildCheckedRequest(CODE.DISCONNECT_REQUEST, crypto.randomInt(256), secret, [
      [ATTR.USER_NAME, session.username],
      [ATTR.ACCT_SESSION_ID, session.sessionId],
      ...(session.ip ? ([[ATTR.FRAMED_IP, ipBytes(session.ip)]] as Out[]) : []),
    ]);
    const answer = await new Promise<number | null>((resolve) => {
      const socket = dgram.createSocket('udp4');
      let tries = 0;
      const finish = (code: number | null) => {
        clearInterval(timer);
        socket.close();
        resolve(code);
      };
      const send = () => (tries++ < 3 ? socket.send(request, nas!.coaPort, nas!.ip, () => undefined) : finish(null));
      const timer = setInterval(send, 1500);
      socket.on('error', () => finish(null));
      socket.on('message', (data) => {
        const packet = parsePacket(data);
        if (packet && packet.id === request[1] && answerCheckOk(packet, request.subarray(4, 20), secret)) finish(packet.code);
      });
      send();
    });
    if (answer === CODE.DISCONNECT_ACK) {
      await RadiusSession.updateOne({ _id: session._id, endedAt: null }, { $set: { endedAt: new Date(), endCause: 'ACS' }, $unset: { cutProblem: 1 } });
      return { success: true };
    }
    const error = answer === null ? 'The MikroTik did not answer. Check "/radius incoming" and that UDP port 3799 is open from this server.' : 'The MikroTik does not know this session any more.';
    // It is gone there already
    if (answer !== null) await RadiusSession.updateOne({ _id: session._id, endedAt: null }, { $set: { endedAt: new Date(), endCause: 'NOT_FOUND' } });
    else await RadiusSession.updateOne({ _id: session._id }, { $set: { cutTriedAt: new Date(), cutProblem: error } });
    return { success: answer !== null, error };
  }

  /** Makes the lines that are up match what each customer may have now: after a payment, a plan end or a block. */
  static async matchSessions(): Promise<number> {
    await RadiusSession.updateMany({ endedAt: null, lastSeenAt: { $lt: new Date(Date.now() - LOST_AFTER_MS) } }, [{ $set: { endedAt: '$lastSeenAt', endCause: 'LOST' } }]);
    let ended = 0;
    for (const tenantId of await RadiusNas.distinct('tenantId', { active: true })) {
      const tenant: any = await Tenant.findById(tenantId).select('radius').lean();
      const settings = radiusSettings(tenant);
      const [full, limited] = await Promise.all(
        (['full', 'limited'] as const).map((mode) => RadiusSession.find({ tenantId, endedAt: null, mode, customerId: { $exists: true } }).distinct('customerId'))
      );
      const [tooMuch, tooLittle] = await Promise.all([
        Customer.find({ _id: { $in: full }, ...notFull(settings) }).distinct('_id'),
        Customer.find({ _id: { $in: limited }, $nor: [notFull(settings)] }).distinct('_id'),
      ]);
      // Slowed down, but by now blocked or to be stopped completely
      const stop = await Customer.find({ _id: { $in: limited }, ...(settings.cutExpired && settings.whenExpired === 'stop' ? notFull(settings) : { status: { $in: ['suspended', 'churned'] } }) }).distinct('_id');
      // The plan has another speed now: the line starts again and gets it
      const open: any[] = await RadiusSession.find({ tenantId, endedAt: null, mode: 'full', speed: { $exists: true }, customerId: { $exists: true } }).select('customerId speed').lean();
      const plans = new Map((await Customer.find({ _id: { $in: open.map((s) => s.customerId) } }).select('servicePlan').lean()).map((c: any) => [String(c._id), speedOf(c)]));
      const otherSpeed = open.filter((s) => (plans.get(String(s.customerId)) ?? s.speed) !== s.speed).map((s) => s._id);
      const wrong = await RadiusSession.find({
        tenantId, endedAt: null,
        $and: [
          { $or: [{ mode: 'full', customerId: { $in: tooMuch } }, { mode: 'limited', customerId: { $in: [...tooLittle, ...stop] } }, { _id: { $in: otherSpeed } }] },
          { $or: [{ cutTriedAt: null }, { cutTriedAt: { $lt: new Date(Date.now() - 10 * 60_000) } }] },
        ],
      }).limit(500);
      const routers = new Map((await RadiusNas.find({ tenantId })).map((nas) => [String(nas._id), nas]));
      for (let i = 0; i < wrong.length; i += 20) {
        const results = await Promise.all(wrong.slice(i, i + 20).map((session) => this.disconnect(session, routers.get(String(session.nasId)))));
        ended += results.filter((r) => r.success).length;
      }
    }
    return ended;
  }

  /** Who would lose full internet if cutting were on with these settings */
  static wouldBeCut(tenantId: Types.ObjectId | string, settings: RadiusSettings) {
    const [, ...ended] = (notFull({ ...settings, cutExpired: true }) as any).$or;
    return Customer.countDocuments({ tenantId, status: { $nin: ['suspended', 'churned'] }, $or: ended });
  }
}
