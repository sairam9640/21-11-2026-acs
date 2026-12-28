import { Types } from 'mongoose';
import { Customer } from '../models/Customer.js';
import { Device } from '../models/Device.js';
import { Incident } from '../models/Incident.js';
import { INetworkAlarm, NetworkAlarm } from '../models/NetworkAlarm.js';
import { SnmpTarget } from '../models/SnmpTarget.js';
import { Tenant } from '../models/Tenant.js';
import { nextNumber } from '../utils/sequence.js';
import { CwmpXmlParser } from './cwmpXmlParser.js';
import { FiberNetwork, Place } from './fiberNetwork.js';
import { MessagingService } from './messagingService.js';

const MINUTE = 60_000;
/** An OLT must be silent this long; one lost answer is normal */
const OLT_SILENT = 3 * MINUTE;
/** Working again only counts when it stays so */
const STEADY = 2 * MINUTE;
/** Routers that went off within this time belong together */
const TOGETHER = 15 * MINUTE;
/** After a restart of this server all routers look silent for a while */
const WARM_UP = 20 * MINUTE;
const BOX_MINIMUM = 3;
const AREA_MINIMUM = 5;

interface Router {
  id: string;
  customerId: string;
  off: boolean;
  reason?: string | null;
  since: number;
  port: string; // OLT and PON port, when an OLT told us
  portName: string;
  area: string;
}

interface Found {
  kind: INetworkAlarm['kind'];
  key: string;
  name: string;
  text: string;
  textTe: string;
  cause: INetworkAlarm['cause'];
  place?: Place | null;
  routers: Router[];
  since: Date;
}

const clock = (date: Date) => date.toLocaleTimeString('en-IN', { timeZone: 'Asia/Kolkata', hour: 'numeric', minute: '2-digit' });
const lasted = (from: Date, to: Date) => {
  const minutes = Math.max(1, Math.round((to.getTime() - from.getTime()) / MINUTE));
  return minutes < 60 ? `${minutes} min` : `${Math.floor(minutes / 60)} h ${minutes % 60} min`;
};
const share = (part: Iterable<string>, whole: Set<string>) => {
  const list = [...part];
  return list.length ? list.filter((x) => whole.has(x)).length / list.length : 0;
};

const causeOf = (routers: Router[]): INetworkAlarm['cause'] => {
  const count = (reason: string) => routers.filter((r) => r.reason === reason).length;
  if (count('DYING_GASP') * 2 > routers.length) return 'power';
  return count('OPTICAL_LOS') * 2 > routers.length ? 'fibre' : 'unknown';
};

const describe = (where: string, count: number, cause: INetworkAlarm['cause'], check: string): Pick<Found, 'text' | 'textTe'> => {
  if (cause === 'power') {
    return { text: `Power cut at ${where}: ${count} routers lost power.`, textTe: `${where} దగ్గర కరెంట్ పోయింది: ${count} రూటర్లు ఆగిపోయాయి.` };
  }
  const en = cause === 'fibre' ? 'Fibre cut' : 'Possible fibre cut';
  const te = cause === 'fibre' ? 'ఫైబర్ కట్' : 'ఫైబర్ కట్ అయి ఉండొచ్చు';
  return { text: `${en} at ${where}: ${count} routers went off together. ${check}`.trim(), textTe: `${te} - ${where}: ${count} రూటర్లు ఒకేసారి ఆగిపోయాయి.` };
};

/** Tells the office when an OLT stops answering, and when many customers lose internet at the same time. */
export class NetworkAlarms {
  private static running = false;
  private static readonly serverStarted = Date.now();
  private static emit: (slug: string, data: any) => void = () => undefined;
  /** When each ONU was first seen in its present state, per OLT */
  private static onus = new Map<string, Map<string, { status: string; since: number }>>();

  static onEvent(emit: (slug: string, data: any) => void) {
    this.emit = emit;
  }

  static async run(now = new Date(), serverStarted = this.serverStarted): Promise<void> {
    if (this.running) return;
    this.running = true;
    try {
      const tenants = await Tenant.find({ status: { $in: ['active', 'trial'] } }).select('slug name owner.phone alarms branding.companyName').lean();
      for (const tenant of tenants) {
        await this.check(tenant, now, serverStarted).catch((error) => console.error(`[Alarms] ${tenant.slug}:`, error.message));
      }
    } finally {
      this.running = false;
    }
  }

  private static async check(tenant: any, now: Date, serverStarted: number) {
    const tenantId = tenant._id as Types.ObjectId;
    const targets: any[] = await SnmpTarget.find({ tenantId, enabled: true })
      .select('name ipAddress status collectionMode pollIntervalSeconds lastSuccessfulPollAt createdAt oltId lat lng onuOpticalSnapshot.serialNumber onuOpticalSnapshot.status onuOpticalSnapshot.ponPort')
      .lean();
    const down = new Map<string, any>();
    for (const target of targets) {
      const last = new Date(target.lastSuccessfulPollAt || target.createdAt).getTime();
      const patience = Math.max(OLT_SILENT, 3 * (target.pollIntervalSeconds || 60) * 1000);
      // Nobody could ask while this server itself was off
      const waited = now.getTime() - Math.max(last, serverStarted);
      const silent = target.status === 'offline' || target.status === 'pending' || target.collectionMode === 'LOCAL_AGENT';
      if (silent && waited >= patience) down.set(String(target._id), { ...target, last });
    }
    const routers = await this.routers(tenantId, targets, down, now);
    const open: INetworkAlarm[] = await NetworkAlarm.find({ tenantId, status: 'open' });

    const found: Found[] = [];
    if (tenant.alarms?.oltDown !== false) {
      for (const [id, target] of down) {
        const behind = routers.filter((r) => r.port.startsWith(`${id}#`));
        const never = !target.lastSuccessfulPollAt;
        const where = `${target.name} (${target.ipAddress})`;
        found.push({
          kind: 'OLT_DOWN',
          key: `olt:${id}`,
          name: target.name,
          text: never
            ? `OLT ${where} was added but has never answered. Check its IP address, SNMP community and the route to it.`
            : `OLT ${where} does not answer since ${clock(new Date(target.last))}.${behind.length ? ` ${behind.length} routers are on it.` : ''}`,
          textTe: never
            ? `OLT ${where} యాడ్ చేశారు కానీ ఒక్కసారి కూడా అందలేదు. IP, SNMP కమ్యూనిటీ, నెట్‌వర్క్ దారి చూడండి.`
            : `OLT ${where} ${clock(new Date(target.last))} నుంచి అందడం లేదు.${behind.length ? ` దీనిపై ${behind.length} రూటర్లు ఉన్నాయి.` : ''}`,
          cause: 'unknown',
          place: target.lat && target.lng ? { lat: target.lat, lng: target.lng } : null,
          routers: behind,
          since: new Date(target.last),
        });
      }
    }
    if (tenant.alarms?.areaDown !== false) found.push(...(await this.areas(tenantId, routers, down, now, serverStarted)));

    for (const item of found) {
      const ids = item.routers.map((r) => r.id);
      const same = open.find((a) => a.key === item.key);
      if (same) {
        if (item.kind !== 'OLT_DOWN' && ids.length > same.affected) {
          Object.assign(same, { text: item.text, textTe: item.textTe, deviceIds: ids, customerIds: ids.length ? this.customers(item.routers) : [], affected: ids.length, cause: item.cause });
          await same.save();
        }
        continue;
      }
      // Part of a trouble that is already known
      if (item.kind === 'AREA_DOWN' && open.some((a) => a.kind !== 'OLT_DOWN' && share(ids, new Set(a.deviceIds)) >= 0.8)) continue;
      const alarm = await this.start(tenant, item);
      if (!alarm) continue;
      if (item.kind !== 'OLT_DOWN') {
        for (const old of open.filter((a) => a.kind === 'AREA_DOWN' && share(a.deviceIds, new Set(ids)) >= 0.8)) await this.finish(tenant, old, now, false);
      }
      open.push(alarm);
    }

    const state = new Map(routers.map((r) => [r.id, r]));
    for (const alarm of open) {
      if (alarm.status !== 'open') continue;
      let working: boolean;
      if (alarm.kind === 'OLT_DOWN') {
        const target = targets.find((t) => `olt:${t._id}` === alarm.key);
        if (!target || tenant.alarms?.oltDown === false) {
          await this.finish(tenant, alarm, now, false);
          continue;
        }
        working = !down.has(String(target._id)) && !['offline', 'pending'].includes(target.status);
      } else {
        const known = alarm.deviceIds.map((id) => state.get(id)).filter(Boolean) as Router[];
        if (!known.length || tenant.alarms?.areaDown === false) {
          await this.finish(tenant, alarm, now, false);
          continue;
        }
        working = known.filter((r) => !r.off).length >= known.length * 0.7;
      }
      if (!working) {
        if (alarm.workingSince) await NetworkAlarm.updateOne({ _id: alarm._id }, { $set: { workingSince: null } });
      } else if (!alarm.workingSince) {
        await NetworkAlarm.updateOne({ _id: alarm._id }, { $set: { workingSince: now } });
      } else if (now.getTime() - alarm.workingSince.getTime() >= STEADY) {
        await this.finish(tenant, alarm, now, true);
      }
    }
    await this.tellOffice(tenant, now);
    if (tenant.alarms?.tellCustomers) await this.tellCustomers(tenant, state, now);
  }

  /** Every router with its newest known state. The OLT sees a cut within a minute, the router itself much later. */
  private static async routers(tenantId: Types.ObjectId, targets: any[], down: Map<string, any>, now: Date): Promise<Router[]> {
    const [devices, customers] = await Promise.all([
      Device.find({ tenantId }).select('serialNumber status offlineReason opticalStatus lastStatusChangeAt customerId').lean(),
      Customer.find({ tenantId, status: { $ne: 'churned' } }).select('assignedDeviceId address.area').lean(),
    ]);
    const owner = new Map<string, any>();
    const byId = new Map((customers as any[]).map((c) => [String(c._id), c]));
    for (const c of customers as any[]) if (c.assignedDeviceId) owner.set(String(c.assignedDeviceId), c);

    const list: Router[] = [];
    const bySerial = new Map<string, Router>();
    for (const d of devices as any[]) {
      const customer = owner.get(String(d._id)) || byId.get(String(d.customerId || ''));
      const router: Router = {
        id: String(d._id),
        customerId: customer ? String(customer._id) : '',
        off: d.status === 'offline' || d.opticalStatus === 'loss_of_signal',
        reason: d.opticalStatus === 'loss_of_signal' ? 'OPTICAL_LOS' : d.offlineReason,
        since: d.lastStatusChangeAt ? new Date(d.lastStatusChangeAt).getTime() : 0,
        port: '',
        portName: '',
        area: String(customer?.address?.area || '').trim(),
      };
      // Never heard of: it cannot have "gone" off
      if (d.status === 'pending' || d.offlineReason === 'NEVER_REPORTED') router.since = 0;
      list.push(router);
      for (const alias of CwmpXmlParser.getSerialNumberAliases(d.serialNumber)) bySerial.set(alias.toUpperCase(), router);
    }

    for (const target of targets) {
      const id = String(target._id);
      const before = this.onus.get(id) || new Map();
      const after = new Map<string, { status: string; since: number }>();
      for (const onu of target.onuOpticalSnapshot || []) {
        const serial = String(onu.serialNumber || '').toUpperCase();
        if (!serial) continue;
        const old = before.get(serial);
        const now_ = old?.status === onu.status ? old : { status: onu.status, since: old ? now.getTime() : 0 };
        after.set(serial, now_);
        const known = bySerial.get(serial) || CwmpXmlParser.getSerialNumberAliases(serial).map((a) => bySerial.get(a.toUpperCase())).find(Boolean);
        const router: Router = known || { id: `onu:${id}:${serial}`, customerId: '', off: false, since: 0, port: '', portName: '', area: '' };
        router.port = `${id}#${onu.ponPort || ''}`;
        router.portName = `${target.name}, PON ${onu.ponPort || '?'}`;
        if (!down.has(id)) {
          const off = onu.status !== 'online';
          // Lit fibre does not mean the router works, so only "off" and fresh "on" news is taken from the OLT
          if (off || now_.since > router.since) {
            router.off = off;
            router.reason = onu.status === 'los' ? 'OPTICAL_LOS' : onu.status === 'dying_gasp' ? 'DYING_GASP' : router.reason;
            router.since = now_.since || router.since;
          }
        }
        if (!known) list.push(router);
      }
      this.onus.set(id, down.has(id) ? before : after);
    }
    return list;
  }

  private static async areas(tenantId: Types.ObjectId, all: Router[], down: Map<string, any>, now: Date, serverStarted: number): Promise<Found[]> {
    // Off because their OLT is off: that alarm says it already
    const routers = all.filter((r) => !down.has(r.port.split('#')[0]));
    const warm = now.getTime() - serverStarted >= WARM_UP;
    const fresh = (r: Router) => r.off && r.since > 0 && now.getTime() - r.since <= TOGETHER && (warm || r.reason === 'OPTICAL_LOS' || r.reason === 'DYING_GASP');
    const gone = routers.filter(fresh);
    if (gone.length < BOX_MINIMUM) return [];
    const since = (list: Router[]) => new Date(Math.min(...list.map((r) => r.since)));

    // Almost everybody at once is the main line or this server, not a cut in one street
    const before = routers.filter((r) => !r.off || fresh(r));
    if (before.length >= 10 && gone.length >= before.length * 0.9) {
      return [{
        kind: 'ALL_DOWN', key: 'all', name: 'All customers', cause: 'unknown', routers: gone, since: since(gone),
        text: `${gone.length} of ${before.length} routers went off together. Check the main internet line, the power at the office and this server.`,
        textTe: `${before.length} రూటర్లలో ${gone.length} ఒకేసారి ఆగిపోయాయి. మెయిన్ ఇంటర్నెట్ లైన్, ఆఫీస్ కరెంట్, ఈ సర్వర్ చూడండి.`,
      }];
    }

    const found: Found[] = [];
    const covered = new Set<string>();
    const add = (item: Omit<Found, 'since' | 'cause' | 'kind'>) => {
      found.push({ ...item, kind: 'AREA_DOWN', cause: causeOf(item.routers), since: since(item.routers) });
      item.routers.forEach((r) => covered.add(r.id));
    };
    // 1. The map knows the exact cable
    const goneById = new Map(gone.map((r) => [r.id, r]));
    const network = await FiberNetwork.load(tenantId);
    const seen = new Map(routers.map((r) => [r.id, { off: r.off, reason: r.reason }]));
    for (const fault of network.nodes.size ? await network.suspectedFaults(BOX_MINIMUM, seen) : []) {
      const list = fault.deviceIds.map((id) => goneById.get(id)).filter(Boolean) as Router[];
      if (list.length < BOX_MINIMUM) continue;
      const check = fault.cableCode ? `Check cable ${fault.cableCode}${fault.fromName ? ` from ${fault.fromName}` : ''}.` : fault.fromName ? `Check the fibre from ${fault.fromName}.` : '';
      add({ key: `box:${fault.nodeId}`, name: fault.nodeName, place: fault.place, routers: list, ...describe(fault.nodeName, list.length, causeOf(list), check) });
    }
    // 2. The OLT port, 3. the area written in the address
    for (const [prefix, keyOf, nameOf] of [
      ['port', (r: Router) => r.port, (r: Router) => r.portName],
      ['area', (r: Router) => r.area.toLowerCase(), (r: Router) => r.area],
    ] as const) {
      const groups = new Map<string, Router[]>();
      for (const r of gone) if (keyOf(r)) groups.set(keyOf(r), [...(groups.get(keyOf(r)) || []), r]);
      for (const [key, list] of [...groups].sort((a, b) => b[1].length - a[1].length)) {
        const alive = before.filter((r) => keyOf(r) === key).length;
        if (list.length < AREA_MINIMUM || list.length < alive * 0.5 || share(list.map((r) => r.id), covered) >= 0.8) continue;
        add({ key: `${prefix}:${key}`, name: nameOf(list[0]), routers: list, ...describe(nameOf(list[0]), list.length, causeOf(list), '') });
      }
    }
    return found;
  }

  private static customers(routers: Router[]): Types.ObjectId[] {
    return [...new Set(routers.map((r) => r.customerId).filter(Boolean))].map((id) => new Types.ObjectId(id));
  }

  private static async start(tenant: any, item: Found): Promise<INetworkAlarm | null> {
    const customerIds = this.customers(item.routers);
    let alarm: INetworkAlarm;
    try {
      alarm = await NetworkAlarm.create({
        tenantId: tenant._id, kind: item.kind, key: item.key, name: item.name, text: item.text, textTe: item.textTe, cause: item.cause,
        place: item.place || undefined, deviceIds: item.routers.map((r) => r.id), customerIds, affected: item.routers.length, startedAt: item.since,
      });
    } catch (error: any) {
      if (error?.code === 11000) return null;
      throw error;
    }
    const incident = await Incident.create({
      tenantId: tenant._id,
      incidentNumber: await nextNumber(tenant._id, 'INC', (value) => Incident.exists({ tenantId: tenant._id, incidentNumber: value })),
      title: item.kind === 'OLT_DOWN' ? `OLT not answering: ${item.name}` : item.kind === 'ALL_DOWN' ? 'Almost all customers are off' : `${item.cause === 'power' ? 'Power cut' : 'Fibre cut'}: ${item.name}`,
      description: item.text,
      severity: item.cause === 'power' ? 'major' : 'critical',
      status: 'open',
      category: item.kind !== 'AREA_DOWN' ? 'HARDWARE_FAILURE' : item.cause === 'power' ? 'POWER_OUTAGE' : 'FIBER_CUT',
      affectedCustomersCount: customerIds.length,
      affectedCustomerIds: customerIds,
    });
    alarm.incidentId = incident._id;
    await alarm.save();
    this.emit(tenant.slug, { id: String(alarm._id), status: 'open', kind: alarm.kind, text: alarm.text, textTe: alarm.textTe });
    return alarm;
  }

  /** `tell` is false when the alarm ended because it no longer applies, not because it works again. */
  private static async finish(tenant: any, alarm: INetworkAlarm, now: Date, tell: boolean) {
    alarm.set({ status: 'closed', endedAt: alarm.workingSince || now, tries: 0, nextTryAt: undefined, finished: !tell });
    await alarm.save();
    await Incident.updateOne(
      { _id: alarm.incidentId, status: { $nin: ['resolved', 'closed'] } },
      { $set: { status: 'resolved', resolvedAt: now, resolutionSummary: tell ? `Working again after ${lasted(alarm.startedAt, alarm.endedAt!)}.` : 'Closed: no longer applies.' } }
    );
    this.emit(tenant.slug, { id: String(alarm._id), status: 'closed', kind: alarm.kind, text: `${alarm.name} works again.`, textTe: `${alarm.name} మళ్లీ పనిచేస్తోంది.` });
  }

  static phones(tenant: any): string[] {
    const chosen = (tenant.alarms?.phones || []).filter(Boolean);
    return chosen.length ? chosen : [tenant.owner?.phone].filter((p) => String(p || '').replace(/\D/g, '').length >= 10);
  }

  /** One message for everything that happened, sent again later to numbers it did not reach. */
  private static async tellOffice(tenant: any, now: Date) {
    const waiting: INetworkAlarm[] = await NetworkAlarm.find({
      tenantId: tenant._id,
      finished: false,
      $or: [{ nextTryAt: null }, { nextTryAt: { $lte: now } }],
    }).sort({ startedAt: 1 });
    const phones = this.phones(tenant);
    for (const phone of phones) {
      const starts = waiting.filter((a) => a.status === 'open' && !a.toldStart.includes(phone));
      // Nobody needs to hear the end of something they were never told about
      const ends = waiting.filter((a) => a.status === 'closed' && a.toldStart.includes(phone) && !a.toldEnd.includes(phone));
      if (!starts.length && !ends.length) continue;
      const lines = [
        ...starts.slice(0, 8).map((a) => `🔴 ${a.textTe}\n${a.text}${a.place ? `\nhttps://maps.google.com/?q=${a.place.lat},${a.place.lng}` : ''}`),
        ...(starts.length > 8 ? [`+ ${starts.length - 8}`] : []),
        ...ends.slice(0, 8).map((a) => `🟢 ${a.name} మళ్లీ పనిచేస్తోంది. / works again (${lasted(a.startedAt, a.endedAt!)}).`),
      ];
      const problem = await this.send(tenant, phone, lines.join('\n\n'));
      for (const alarm of [...starts, ...ends]) {
        if (problem) alarm.sendProblem = problem;
        else {
          (alarm.status === 'open' ? alarm.toldStart : alarm.toldEnd).push(phone);
          alarm.sendProblem = undefined;
        }
      }
    }
    for (const alarm of waiting) {
      const due = phones.filter((p) => (alarm.status === 'open' ? !alarm.toldStart.includes(p) : alarm.toldStart.includes(p) && !alarm.toldEnd.includes(p)));
      if (due.length) {
        alarm.tries += 1;
        // Every minute at first, then every ten minutes for some hours
        alarm.nextTryAt = new Date(now.getTime() + (alarm.tries < 5 ? 1 : 10) * MINUTE - 5000);
        if (alarm.tries >= 30) alarm.finished = alarm.status === 'closed';
        if (alarm.tries >= 30) alarm.nextTryAt = new Date(now.getTime() + 60 * MINUTE);
      } else if (alarm.status === 'closed') alarm.finished = true;
      if (alarm.isModified()) {
        // The alarm itself may have changed meanwhile, so only the message fields are written
        await NetworkAlarm.updateOne(
          { _id: alarm._id },
          { $set: { toldStart: alarm.toldStart, toldEnd: alarm.toldEnd, tries: alarm.tries, nextTryAt: alarm.nextTryAt ?? null, sendProblem: alarm.sendProblem ?? null, finished: alarm.finished } }
        );
      }
    }
  }

  static async send(tenant: any, phone: string, message: string, type: 'OPERATOR' | 'CUSTOMER' = 'OPERATOR', name = 'Office'): Promise<string | undefined> {
    try {
      const log = await MessagingService.dispatchNotification({
        tenantId: String(tenant._id), recipient: { identifier: phone, name, type }, channel: 'WHATSAPP', templateCode: 'CUSTOM', variables: { message },
      });
      return log.status === 'sent' ? undefined : log.errorMessage || 'Not sent';
    } catch (error: any) {
      return error.message;
    }
  }

  static async sendTest(tenantId: string): Promise<Array<{ phone: string; error?: string }>> {
    const tenant = await Tenant.findById(tenantId).select('owner.phone alarms').lean();
    const phones = this.phones(tenant || {});
    if (!phones.length) throw new Error('Enter a mobile number for alarms first.');
    const sent = [];
    for (const phone of phones) {
      sent.push({ phone, error: await this.send({ _id: tenantId }, phone, '✅ నెట్‌వర్క్ అలారం టెస్ట్. OLT ఆగినా, ఫైబర్ కట్ అయినా ఈ నంబర్‌కు మెసేజ్ వస్తుంది.\nAlarm test: this number gets a message when an OLT stops or a fibre is cut.') });
    }
    return sent;
  }

  /** Only when the ISP switched it on, only after ten minutes, and a few at a time so WhatsApp does not block the number. */
  private static async tellCustomers(tenant: any, state: Map<string, Router>, now: Date) {
    const company = tenant.branding?.companyName || tenant.name;
    const alarms: INetworkAlarm[] = await NetworkAlarm.find({
      tenantId: tenant._id,
      kind: { $ne: 'ALL_DOWN' },
      $or: [{ status: 'open', startedAt: { $lte: new Date(now.getTime() - 10 * MINUTE), $gte: new Date(now.getTime() - 6 * 60 * MINUTE) } }, { status: 'closed', endedAt: { $gte: new Date(now.getTime() - 60 * MINUTE) }, 'customersTold.0': { $exists: true } }],
    });
    let left = 15;
    for (const alarm of alarms) {
      const told = new Set(alarm.customersTold);
      const isOpen = alarm.status === 'open';
      const offNow = new Set(alarm.deviceIds.map((id) => state.get(id)).filter((r) => r?.off).map((r) => r!.customerId));
      const pick = isOpen
        ? alarm.customerIds.map(String).filter((id) => offNow.has(id) && !told.has(id))
        : [...told].filter((id) => !id.startsWith('end:') && !told.has(`end:${id}`));
      for (const customer of await Customer.find({ _id: { $in: pick.slice(0, left) }, tenantId: tenant._id, status: 'active' }).select('fullName phone').lean()) {
        left -= 1;
        // Written first: a message lost now and then is better than the same one twice
        await NetworkAlarm.updateOne({ _id: alarm._id }, { $addToSet: { customersTold: isOpen ? String(customer._id) : `end:${customer._id}` } });
        await this.send(
          tenant, customer.phone,
          isOpen
            ? `${customer.fullName} గారు, మీ ఏరియాలో ${alarm.cause === 'power' ? 'కరెంట్ పోవడం వల్ల' : 'లైన్ సమస్య వల్ల'} ఇంటర్నెట్ ఆగింది. మా టీమ్ చూస్తోంది.\nInternet is down in your area. Our team is working on it.\n- ${company}`
            : `${customer.fullName} గారు, మీ ఇంటర్నెట్ లైన్ సరిచేశాం. ఇంకా రాకపోతే రూటర్ ఆఫ్ చేసి ఆన్ చేయండి.\nThe line is repaired. If it still does not work, switch the router off and on.\n- ${company}`,
          'CUSTOMER', customer.fullName
        );
      }
      if (left <= 0) return;
    }
  }
}
