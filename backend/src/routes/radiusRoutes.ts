import crypto from 'crypto';
import net from 'net';
import { NextFunction, Response, Router } from 'express';
import { Types } from 'mongoose';
import { recordAuditLog } from '../middleware/audit.js';
import { AuthenticatedRequest } from '../middleware/tenantIsolation.js';
import { Customer } from '../models/Customer.js';
import { RadiusNas, RadiusRefusal, RadiusSession } from '../models/Radius.js';
import { Tenant } from '../models/Tenant.js';
import { RadiusService, radiusSettings } from '../services/radiusService.js';
import { escapeRegex } from '../utils/regex.js';

/** Mounted under /operator, behind its sign-in, tenant and role checks. */
export const radiusRouter = Router();

class Bad extends Error {
  constructor(public status: number, message: string, public more: Record<string, unknown> = {}) {
    super(message);
  }
}
const run = (work: (req: AuthenticatedRequest, tenantId: Types.ObjectId) => Promise<Record<string, unknown>>) => async (req: AuthenticatedRequest, res: Response, _next: NextFunction) => {
  try {
    if (!req.tenantId) throw new Bad(400, 'Choose an operator first.');
    return res.json({ success: true, ...(await work(req, new Types.ObjectId(req.tenantId))) });
  } catch (error: any) {
    if (!(error instanceof Bad)) console.error('[RADIUS]', error);
    return error instanceof Bad
      ? res.status(error.status).json({ success: false, error: error.message, ...error.more })
      : res.status(500).json({ success: false, error: 'Something went wrong on the server. Please try again.' });
  }
};
const audit = (req: AuthenticatedRequest, action: string, target: string, afterState?: any) =>
  recordAuditLog({
    tenantId: req.tenantId, actorId: req.user!.id, actorEmail: req.user!.email, actorRole: req.user!.role, action, targetResource: 'Radius', targetId: target, targetIdentifier: target, afterState,
    correlationId: req.correlationId || `radius_${Date.now()}`,
  });
const one = async (req: AuthenticatedRequest, tenantId: Types.ObjectId) => {
  const nas = Types.ObjectId.isValid(req.params.id) ? await RadiusNas.findOne({ _id: req.params.id, tenantId }) : null;
  if (!nas) throw new Bad(404, 'MikroTik not found.');
  return nas;
};
const readNas = (body: any) => {
  const name = String(body?.name || '').trim();
  const ip = String(body?.ip || '').trim();
  const coaPort = Number(body?.coaPort || 3799);
  if (!name) throw new Bad(400, 'Enter a name for this MikroTik.');
  if (net.isIP(ip) !== 4 || /^(0|127|22[4-9]|2[3-5]\d)\./.test(ip)) throw new Bad(400, 'Enter the IP address from which this MikroTik reaches this server, for example 103.21.4.10.');
  if (!(Number.isInteger(coaPort) && coaPort > 0 && coaPort < 65536)) throw new Bad(400, 'The port must be between 1 and 65535.');
  return { name, ip, coaPort, allowUnsigned: Boolean(body?.allowUnsigned), active: body?.active !== false };
};
const taken = (error: any) => {
  throw error?.code === 11000 ? new Bad(409, 'This IP address is already used by another MikroTik on this server.') : error;
};

radiusRouter.get('/', run(async (_req, tenantId) => {
  const settings = radiusSettings(await Tenant.findById(tenantId).select('radius').lean());
  const live = { status: { $nin: ['suspended', 'churned'] } };
  const named = { 'wanConfig.pppoeUsername': { $nin: ['', null] } };
  const [nas, online, limited, customers, ready, noPassword, wouldCut, refusals, cutProblems] = await Promise.all([
    RadiusNas.find({ tenantId }).sort({ name: 1 }),
    RadiusSession.countDocuments({ tenantId, endedAt: null }),
    RadiusSession.countDocuments({ tenantId, endedAt: null, mode: 'limited' }),
    Customer.countDocuments({ tenantId, ...live }),
    Customer.countDocuments({ tenantId, ...live, ...named }),
    Customer.countDocuments({ tenantId, ...live, ...named, 'wanConfig.pppoePasswordEncrypted': { $in: ['', null] } }),
    RadiusService.wouldBeCut(tenantId, settings),
    RadiusRefusal.find({ tenantId }).sort({ lastAt: -1 }).limit(50).populate('customerId', 'fullName').lean(),
    RadiusSession.countDocuments({ tenantId, endedAt: null, cutProblem: { $exists: true } }),
  ]);
  return { settings, server: RadiusService.running, nas, counts: { online, limited, customers, ready: ready - noPassword, noName: customers - ready, noPassword, cutProblems }, wouldCut, refusals };
}));

radiusRouter.get('/sessions', run(async (req, tenantId) => {
  const query: any = { tenantId, ...(req.query.all === '1' ? {} : { endedAt: null }) };
  if (req.query.customerId && Types.ObjectId.isValid(String(req.query.customerId))) query.customerId = new Types.ObjectId(String(req.query.customerId));
  const search = String(req.query.search || '').trim();
  if (search) query.$or = [{ username: new RegExp(escapeRegex(search), 'i') }, { ip: search }, { mac: new RegExp(escapeRegex(search), 'i') }];
  const page = Math.max(1, Number(req.query.page) || 1);
  const [sessions, total] = await Promise.all([
    RadiusSession.find(query).sort({ startedAt: -1 }).skip((page - 1) * 50).limit(50).populate('customerId', 'fullName phone').lean(),
    RadiusSession.countDocuments(query),
  ]);
  return { sessions, total, page, pages: Math.ceil(total / 50) };
}));

radiusRouter.post('/sessions/:id/disconnect', run(async (req, tenantId) => {
  const session = Types.ObjectId.isValid(req.params.id) ? await RadiusSession.findOne({ _id: req.params.id, tenantId, endedAt: null }) : null;
  if (!session) throw new Bad(404, 'This session is already over.');
  const result = await RadiusService.disconnect(session);
  await audit(req, 'RADIUS_DISCONNECT', session.username, result);
  if (!result.success) throw new Bad(502, result.error!);
  return {};
}));

radiusRouter.post('/nas', run(async (req, tenantId) => {
  const nas = await RadiusNas.create({ ...readNas(req.body), tenantId, sharedPassword: crypto.randomBytes(18).toString('base64url') }).catch(taken);
  await audit(req, 'RADIUS_NAS_ADDED', String((nas as any)._id), { name: (nas as any).name, ip: (nas as any).ip });
  return { nas };
}));
radiusRouter.put('/nas/:id', run(async (req, tenantId) => {
  const nas = await one(req, tenantId);
  Object.assign(nas, readNas(req.body));
  if (req.body?.newSecret === true) nas.sharedPassword = crypto.randomBytes(18).toString('base64url');
  await nas.save().catch(taken);
  await audit(req, 'RADIUS_NAS_CHANGED', String(nas._id), { name: nas.name, ip: nas.ip, active: nas.active, allowUnsigned: nas.allowUnsigned, newSecret: req.body?.newSecret === true });
  return { nas };
}));
radiusRouter.delete('/nas/:id', run(async (req, tenantId) => {
  const nas = await one(req, tenantId);
  await RadiusSession.updateMany({ nasId: nas._id, endedAt: null }, { $set: { endedAt: new Date(), endCause: 'NAS_REMOVED' } });
  await nas.deleteOne();
  await audit(req, 'RADIUS_NAS_REMOVED', String(nas._id), { name: nas.name, ip: nas.ip });
  return {};
}));

/** A write, because it shows the shared secret: only the operator admin, and it is written down */
radiusRouter.post('/nas/:id/setup', run(async (req, tenantId) => {
  const nas = await one(req, tenantId);
  await audit(req, 'RADIUS_SECRET_SHOWN', String(nas._id));
  const host = String(process.env.RADIUS_PUBLIC_HOST || req.headers['x-forwarded-host'] || req.headers.host || '').split(':')[0];
  return {
    serverIsName: net.isIP(host) === 0,
    commands: [
      `/radius add service=ppp address=${host} secret="${nas.sharedPassword}" authentication-port=${Number(process.env.RADIUS_PORT || 1812)} accounting-port=${Number(process.env.RADIUS_ACCT_PORT || 1813)} timeout=3s comment="ACS"`,
      `/radius incoming set accept=yes port=${nas.coaPort}`,
      '/ppp aaa set use-radius=yes accounting=yes interim-update=5m',
      `/ip firewall filter add chain=input protocol=udp src-address=${net.isIP(host) ? host : '<server IP>'} dst-port=${nas.coaPort} action=accept place-before=0 comment="ACS disconnect"`,
    ],
  };
}));

radiusRouter.put('/settings', run(async (req, tenantId) => {
  const b = req.body || {};
  const now = radiusSettings(await Tenant.findById(tenantId).select('radius').lean());
  const next = {
    cutExpired: typeof b.cutExpired === 'boolean' ? b.cutExpired : now.cutExpired,
    whenExpired: ['stop', 'limit'].includes(b.whenExpired) ? b.whenExpired : now.whenExpired,
    graceDays: b.graceDays === undefined ? now.graceDays : Number(b.graceDays),
    limitKbps: b.limitKbps === undefined ? now.limitKbps : Number(b.limitKbps),
  };
  if (!(Number.isInteger(next.graceDays) && next.graceDays >= 0 && next.graceDays <= 15)) throw new Bad(400, 'Extra days must be between 0 and 15.');
  if (!(next.limitKbps >= 64 && next.limitKbps <= 10_000)) throw new Bad(400, 'The slow speed must be between 64 and 10000 kbps.');
  if (next.cutExpired) {
    const count = await RadiusService.wouldBeCut(tenantId, next);
    const before = now.cutExpired ? await RadiusService.wouldBeCut(tenantId, now) : 0;
    // Somebody's internet changes: say how many before it happens, and again if the number grew meanwhile
    const stricter = count > before || (next.whenExpired === 'stop' && now.whenExpired !== 'stop' && count > 0) || !now.cutExpired;
    if (stricter && Number(b.confirmCount) !== count) throw new Bad(409, `${count} customers have an ended plan and are affected now.`, { code: 'CONFIRM_CUT', count });
  }
  await Tenant.updateOne({ _id: tenantId }, { $set: { radius: next } });
  await audit(req, 'RADIUS_SETTINGS_CHANGED', String(tenantId), next);
  return { settings: next };
}));
