import { describe, it, expect, beforeAll, afterAll, beforeEach, afterEach, vi } from 'vitest';
import mongoose, { Types } from 'mongoose';
import request from 'supertest';
import crypto from 'crypto';
import { app, cwmpApp } from '../src/index.js';
import { generateToken } from '../src/middleware/auth.js';
import { ApprovalPolicy, ApprovalRequest } from '../src/models/ApprovalPolicy.js';
import { AutomationLog, AutomationRule } from '../src/models/AutomationRule.js';
import { Customer } from '../src/models/Customer.js';
import { Device } from '../src/models/Device.js';
import { DeviceCommand } from '../src/models/DeviceCommand.js';
import { Alert } from '../src/models/Incident.js';
import { PendingDeviceMapping } from '../src/models/PendingDeviceMapping.js';
import { SnmpTrapLog } from '../src/models/SnmpTarget.js';
import { TechnicianJob } from '../src/models/TechnicianJob.js';
import { Tenant } from '../src/models/Tenant.js';
import { Ticket } from '../src/models/Ticket.js';
import { User } from '../src/models/User.js';
import { AICommandService } from '../src/services/aiCommandService.js';
import { AutomationEngineService } from '../src/services/automationEngineService.js';
import { CustomerPlanService } from '../src/services/customerPlanService.js';
import { WhatsAppService } from '../src/services/whatsAppService.js';
import { nextNumber } from '../src/utils/sequence.js';
import { FakeRouter, tr098 } from './helpers/fakeRouter.js';

let tenant: any;
let customer: any;
let device: any;
let sending: any;
const tokens: Record<string, string> = {};
const MIN = 60_000;

const makeUser = async (role: string, tenantId?: any) => {
  const user = await User.create({ tenantId, role, fullName: role, email: `${role}.${new Types.ObjectId()}@t.test`, phone: `+91${crypto.randomInt(1e9, 9e9)}`, permissions: [], status: 'active' });
  tokens[role] = generateToken({ userId: String(user._id), email: user.email, role, tenantId: tenantId && String(tenantId), permissions: [] });
  return user;
};
const as = (role: string, method: 'get' | 'post' | 'put' | 'patch' | 'delete', url: string) =>
  (request(app) as any)[method](`/api/v1${url}`).set('Authorization', `Bearer ${tokens[role]}`);
const makeTenant = (slug: string) =>
  Tenant.create({ name: slug, slug, subdomain: `${slug}.test`, operatorKey: `k-${slug}`, cwmpPassword: 'pw', status: 'active', owner: { name: 'Owner', email: `${slug}@o.test`, phone: '+919000000001' } });
const rule = (over: any = {}) =>
  AutomationRule.create({ tenantId: tenant._id, name: 'R', trigger: 'TICKET_CREATED', action: 'SEND_WHATSAPP_NOTIFICATION', cooldownMinutes: 60, isActive: true, startedAt: new Date(Date.now() - 10 * MIN), ...over });

beforeAll(async () => {
  await mongoose.connection.asPromise();
});
afterAll(async () => { await mongoose.disconnect(); });
beforeEach(async () => {
  for (const m of [Tenant, User, Customer, Device, DeviceCommand, Ticket, Alert, SnmpTrapLog, TechnicianJob, AutomationRule, AutomationLog, ApprovalPolicy, ApprovalRequest, PendingDeviceMapping]) await (m as any).deleteMany({});
  tenant = await makeTenant('auto');
  for (const role of ['operator_admin', 'noc_operator', 'support_agent', 'technician']) await makeUser(role, tenant._id);
  await makeUser('super_admin');
  device = await Device.create({ tenantId: tenant._id, serialNumber: 'AUTO0001', status: 'online', lastInform: new Date(), currentRxPowerDbm: -26, rxPowerHistory: [{ valueDbm: -20, timestamp: new Date() }] } as any);
  customer = await Customer.create({ tenantId: tenant._id, accountNumber: 'A1', serviceId: 'S1', fullName: 'Ravi', phone: '+919811111111', assignedDeviceId: device._id, address: { area: 'Market' }, servicePlan: { name: 'P', price: 500 } } as any);
  await Device.updateOne({ _id: device._id }, { customerId: customer._id });
  sending = vi.spyOn(WhatsAppService, 'sendFromOperator').mockResolvedValue({ success: true, messageId: 'm' } as any);
});
afterEach(() => { vi.restoreAllMocks(); });

describe('Approvals', () => {
  it('nothing is held until the admin switches it on, and only the admin may', async () => {
    expect((await as('noc_operator', 'post', `/operator/devices/${device._id}/reboot`)).body.success).toBe(true);
    expect((await as('support_agent', 'put', '/operator/approval-policy').send({ requireApprovalForReboot: true })).status).toBe(403);
    expect((await as('operator_admin', 'put', '/operator/approval-policy').send({ requireApprovalForReboot: true })).body.success).toBe(true);
    expect((await as('operator_admin', 'get', '/operator/approval-policy')).body.policy).toMatchObject({ requireApprovalForReboot: true, requireApprovalForReset: false });
  });

  it('holds the restart, runs it once after approval, and never twice', async () => {
    await as('operator_admin', 'put', '/operator/approval-policy').send({ requireApprovalForReboot: true });
    const held = await as('noc_operator', 'post', `/operator/devices/${device._id}/reboot`);
    expect(held.status).toBe(202);
    expect(held.body.code).toBe('APPROVAL_REQUIRED');
    expect(await DeviceCommand.countDocuments()).toBe(0);

    const [waiting] = (await as('operator_admin', 'get', '/operator/approvals')).body.requests;
    expect((await as('noc_operator', 'post', `/operator/approvals/${waiting._id}/decide`).send({ decision: 'approved' })).body.success).not.toBe(true);
    expect(await DeviceCommand.countDocuments()).toBe(0);
    const done = await as('operator_admin', 'post', `/operator/approvals/${waiting._id}/decide`).send({ decision: 'approved' });
    expect(done.body).toMatchObject({ success: true });
    expect(await DeviceCommand.countDocuments({ action: 'REBOOT_DEVICE' })).toBe(1);
    expect((await as('operator_admin', 'post', `/operator/approvals/${waiting._id}/decide`).send({ decision: 'approved' })).status).toBe(400);
    expect(await DeviceCommand.countDocuments()).toBe(1);
    // The admin does not need to ask anyone
    expect((await as('operator_admin', 'post', `/operator/devices/${device._id}/reboot`)).body.success).toBe(true);
  });

  it('rejected and forgotten requests do nothing', async () => {
    await as('operator_admin', 'put', '/operator/approval-policy').send({ requireApprovalForReboot: true, autoExpireHours: 1 });
    await as('noc_operator', 'post', `/operator/devices/${device._id}/reboot`);
    await as('noc_operator', 'post', `/operator/devices/${device._id}/reboot`);
    const [a, b] = (await as('operator_admin', 'get', '/operator/approvals')).body.requests;
    expect((await as('operator_admin', 'post', `/operator/approvals/${a._id}/decide`).send({ decision: 'rejected' })).body.success).toBe(true);
    await ApprovalRequest.collection.updateOne({ _id: new Types.ObjectId(b._id) }, { $set: { createdAt: new Date(Date.now() - 2 * 3600_000) } });
    expect((await as('operator_admin', 'post', `/operator/approvals/${b._id}/decide`).send({ decision: 'approved' })).body.success).toBe(false);
    expect(await DeviceCommand.countDocuments()).toBe(0);
  });

  it('says so when the approved action cannot be done any more', async () => {
    await as('operator_admin', 'put', '/operator/approval-policy').send({ requireApprovalForReboot: true });
    await as('noc_operator', 'post', `/operator/devices/${device._id}/reboot`);
    const [waiting] = (await as('operator_admin', 'get', '/operator/approvals')).body.requests;
    await Device.deleteMany({});
    const res = await as('operator_admin', 'post', `/operator/approvals/${waiting._id}/decide`).send({ decision: 'approved' });
    expect(res.status).toBe(409);
    expect(res.body.error).toContain('could not be done');
  });
});

describe('Automatic rules', () => {
  const ticket = () => Ticket.create({ tenantId: tenant._id, customerId: customer._id, subject: 'No internet', slaDueDate: new Date() } as any);

  it('refuses a rule that cannot work, and only the admin may make one', async () => {
    const send = (role: string, body: any) => as(role, 'post', '/operator/automation-rules').send(body);
    expect((await send('operator_admin', { name: 'x', trigger: 'OFFLINE_CLUSTER_DETECTED', action: 'AUTO_REBOOT_ONT' })).status).toBe(400);
    expect((await send('operator_admin', { name: '', trigger: 'TICKET_CREATED', action: 'AUTO_REBOOT_ONT' })).status).toBe(400);
    const good = { name: 'x', trigger: 'TICKET_CREATED', action: 'AUTO_REBOOT_ONT' };
    expect((await send('support_agent', good)).status).toBe(403);
    expect((await send('operator_admin', good)).status).toBe(201);
  });

  it('a rule from before it worked stays off until someone starts it', async () => {
    const old = await rule({ startedAt: undefined });
    await ticket();
    await AutomationEngineService.runDue();
    expect(sending).not.toHaveBeenCalled();
    expect((await as('operator_admin', 'patch', `/operator/automation-rules/${old._id}/toggle`)).body.rule.isActive).toBe(true);
    await ticket();
    await AutomationEngineService.runDue();
    expect(sending).toHaveBeenCalledTimes(1);
  });

  it('messages the office or the customer, once, and records a message that did not go out as failed', async () => {
    await rule();
    await rule({ name: 'C', actionPayload: { sendTo: 'customer', message: 'Hello {name}' } });
    await ticket();
    await AutomationEngineService.runDue();
    await AutomationEngineService.runDue();
    const calls = sending.mock.calls.map((c: any[]) => c.join('|'));
    expect(calls).toHaveLength(2);
    expect(calls.some((c: string) => c.includes('9000000001') && c.includes('No internet'))).toBe(true);
    expect(calls.some((c: string) => c.includes('9811111111') && c.includes('Hello Ravi'))).toBe(true);

    sending.mockResolvedValue({ success: false, error: 'WhatsApp is not connected' });
    await ticket();
    await AutomationEngineService.runDue();
    expect(await AutomationLog.countDocuments({ result: 'FAILED', message: /not connected/ })).toBe(2);
  });

  it('gives a complaint to the least busy technician and opens no second job', async () => {
    const other = await makeUser('technician', tenant._id);
    const first = await User.findOne({ role: 'technician', _id: { $ne: other._id } });
    await TechnicianJob.create({ tenantId: tenant._id, jobNumber: 'JOB-X', technicianUserId: first!._id, customerId: new Types.ObjectId(), title: 't', type: 'FIBER_FAULT_REPAIR', status: 'assigned', location: { lat: 0, lng: 0, address: '', area: '' } } as any);
    await rule({ action: 'CREATE_TECHNICIAN_JOB' });
    const t = await ticket();
    await ticket();
    await AutomationEngineService.runDue();
    const jobs = await TechnicianJob.find({ customerId: customer._id });
    expect(jobs).toHaveLength(1);
    expect(String(jobs[0].technicianUserId)).toBe(String(other._id));
    expect([t.status, (await Ticket.countDocuments({ status: 'assigned' }))]).toEqual(['open', 1]);
  });

  it('weak signal: restarts once within the waiting time, only for a big enough drop', async () => {
    await rule({ trigger: 'OPTICAL_DROP_DETECTED', action: 'AUTO_REBOOT_ONT', conditions: { minOpticalDropDb: 3 } });
    await rule({ name: 'big', trigger: 'OPTICAL_DROP_DETECTED', action: 'AUTO_REBOOT_ONT', conditions: { minOpticalDropDb: 10 } });
    const alert = () => Alert.create({ tenantId: tenant._id, sourceType: 'ONT_OPTICAL', sourceId: String(device._id), sourceName: 'AUTO0001', severity: 'major', title: 'Weak', description: 'd', message: 'm', firstSeenAt: new Date() } as any);
    await alert();
    await AutomationEngineService.runDue();
    await alert();
    await AutomationEngineService.runDue();
    expect(await DeviceCommand.countDocuments({ action: 'REBOOT_DEVICE' })).toBe(1);
  });

  it('many offline together, a network alarm and a refused change', async () => {
    await rule({ trigger: 'OFFLINE_CLUSTER_DETECTED', conditions: { minOfflineCount: 3 } });
    await rule({ trigger: 'ALARM_TRIGGERED' });
    await rule({ trigger: 'COMMAND_FAILED', action: 'REQUEST_APPROVAL' });
    for (let i = 0; i < 3; i++) {
      const d = await Device.create({ tenantId: tenant._id, serialNumber: `OFF${i}`, status: 'offline', lastStatusChangeAt: new Date() } as any);
      await Customer.create({ tenantId: tenant._id, accountNumber: `B${i}`, serviceId: `T${i}`, fullName: 'X', phone: `+91982222222${i}`, assignedDeviceId: d._id, address: { area: 'Station Road' } } as any);
    }
    await SnmpTrapLog.create({ tenantId: tenant._id, targetId: new Types.ObjectId(), targetName: 'OLT-1', sourceIp: '10.0.0.1', severity: 'critical', eventType: 'LINK_DOWN', message: 'PON 3 down' } as any);
    await DeviceCommand.create({ tenantId: tenant._id, deviceId: device._id, action: 'SET_WIFI_CONFIG', parameters: {}, status: 'failed', completedAt: new Date(), requestedBy: { userId: new Types.ObjectId(), role: 'x', email: 'x@x' }, correlationId: 'c1' } as any);
    await AutomationEngineService.runDue();
    const texts = sending.mock.calls.map((c: any[]) => c.join('|')).join('\n');
    expect(texts).toContain('3 routers in Station Road');
    expect(texts).toContain('PON 3 down');
    expect(await ApprovalRequest.countDocuments({ status: 'pending' })).toBe(1);
  });

  it('never touches another ISP and does not run for a suspended one', async () => {
    const other = await makeTenant('second');
    await rule();
    await Ticket.create({ tenantId: other._id, customerId: customer._id, subject: 'Other', slaDueDate: new Date() } as any);
    await AutomationEngineService.runDue();
    expect(sending).not.toHaveBeenCalled();
    await Tenant.updateOne({ _id: tenant._id }, { status: 'suspended' });
    await ticket();
    await AutomationEngineService.runDue();
    expect(sending).not.toHaveBeenCalled();
  });
});

describe('Plan reminders', () => {
  const nineIndia = new Date(`${new Date().toISOString().slice(0, 10)}T05:00:00Z`);

  it('off until switched on, once a day, and not at night', async () => {
    await Customer.updateOne({ _id: customer._id }, { 'servicePlan.endDate': new Date(Date.now() + 2.5 * 86400_000), 'servicePlan.renewalDate': new Date(Date.now() + 2.5 * 86400_000) });
    await CustomerPlanService.runDailyReminders(nineIndia);
    expect(sending).not.toHaveBeenCalled();
    expect((await as('operator_admin', 'put', '/operator/settings/operations').send({ planReminders: true })).body.success).toBe(true);
    await CustomerPlanService.runDailyReminders(new Date(nineIndia.getTime() - 5 * 3600_000));
    expect(sending).not.toHaveBeenCalled();
    await CustomerPlanService.runDailyReminders(nineIndia);
    await CustomerPlanService.runDailyReminders(nineIndia);
    expect(sending).toHaveBeenCalledTimes(1);
  });
});

describe('Numbers and limits', () => {
  it('two people at the same moment never get the same number', async () => {
    const numbers = await Promise.all(Array.from({ length: 30 }, () => nextNumber(tenant._id, 'T')));
    expect(new Set(numbers).size).toBe(30);
  });

  it('the signal limits an operator chooses are used', async () => {
    const put = (body: any) => as('operator_admin', 'put', '/operator/settings/operations').send({ opticalLevels: body });
    expect((await put({ warningDbm: -27, criticalDbm: -24 })).status).toBe(400);
    expect((await put({ warningDbm: -20, criticalDbm: -25 })).status).toBe(200);
    const answer = await AICommandService.analyzeQuery({ tenantId: String(tenant._id), userId: String(new Types.ObjectId()), userRole: 'operator_admin', prompt: 'who is down?' });
    expect(answer.evidence.affectedScope).toBe('0 offline, 1 weak signal');
    expect(answer.evidence.opticalTrendSummary).toContain('-26.0 dBm over 1');
  });
});

describe('Raw router commands', () => {
  const PATH = 'InternetGatewayDevice.LANDevice.1.WLANConfiguration.1.';
  const send = (body: any, role = 'operator_admin') => as(role, 'post', `/operator/devices/${device._id}/rpc`).send(body);
  const read = async (id: string) => (await as('operator_admin', 'get', `/operator/devices/${device._id}/commands/${id}`)).body.command;

  it('refuses what is wrong or would lose the router', async () => {
    expect((await send({ rpcName: 'Anything', params: { path: PATH } })).status).toBe(400);
    expect((await send({ rpcName: 'GetParameterValues', params: { path: 'x"; <a>' } })).status).toBe(400);
    expect((await send({ rpcName: 'SetParameterValues', params: { path: 'InternetGatewayDevice.ManagementServer.URL', value: 'http://bad' } })).status).toBe(400);
    expect(await DeviceCommand.countDocuments()).toBe(0);
  });

  it('really asks the router, shows its answer and hides passwords', async () => {
    const router = new FakeRouter(cwmpApp, 'auto', 'AUTO0001', tr098());
    await router.connect();
    await DeviceCommand.deleteMany({});
    const get = await send({ rpcName: 'GetParameterValues', params: { path: `${PATH}SSID` } });
    expect(get.status).toBe(202);
    expect((await read(get.body.commandId)).answer).toBeUndefined();
    for (let i = 0; i < 4; i++) await router.connect();
    expect((await read(get.body.commandId)).answer).toEqual({ [`${PATH}SSID`]: 'HomeNet' });

    const set = await send({ rpcName: 'SetParameterValues', params: { path: `${PATH}SSID`, value: 'NewName' } });
    for (let i = 0; i < 4; i++) await router.connect();
    expect(router.values[`${PATH}SSID`]).toBe('NewName');
    expect((await read(set.body.commandId)).answer).toEqual({ [`${PATH}SSID`]: 'NewName' });

    const wrong = await send({ rpcName: 'GetParameterValues', params: { path: `${PATH}NoSuchThing` } });
    for (let i = 0; i < 4; i++) await router.connect();
    const refused = await read(wrong.body.commandId);
    expect([refused.status, refused.answer]).toEqual(['failed', undefined]);

    const secret = await send({ rpcName: 'GetParameterValues', params: { path: PATH } });
    for (let i = 0; i < 4; i++) await router.connect();
    const all = (await read(secret.body.commandId)).answer;
    expect(all[`${PATH}SSID`]).toBe('NewName');
    expect(JSON.stringify(all)).not.toContain('secret-1');

    const names = await send({ rpcName: 'GetParameterNames', params: { path: PATH } });
    for (let i = 0; i < 4; i++) await router.connect();
    expect((await read(names.body.commandId)).answer).toContain(`${PATH}Channel`);
  });
});

describe('Giving a router to an ISP', () => {
  it('saves only what the router said, and a move leaves nothing of the old ISP', async () => {
    const pending = await PendingDeviceMapping.create({ serialNumber: 'NEW1', reason: 'MISSING_SLUG_AND_SUBDOMAIN', clientIp: '1.2.3.4', manufacturer: 'ZTE' } as any);
    expect((await as('super_admin', 'post', `/superadmin/pending-mappings/${pending._id}/assign`).send({ tenantId: String(tenant._id) })).body.success).toBe(true);
    const saved: any = await Device.findOne({ serialNumber: 'NEW1' }).lean();
    expect(saved.macAddress).toBeUndefined();
    expect(saved.opticalStatus).toBeUndefined();
    expect(saved.wifi24?.channel).toBeUndefined();

    const other = await makeTenant('second');
    await DeviceCommand.create({ tenantId: tenant._id, deviceId: device._id, action: 'SET_WIFI_CONFIG', parameters: {}, status: 'pending', requestedBy: { userId: new Types.ObjectId(), role: 'x', email: 'x@x' }, correlationId: 'c' } as any);
    const moved = await PendingDeviceMapping.create({ serialNumber: 'AUTO0001', reason: 'MISSING_SLUG_AND_SUBDOMAIN' } as any);
    await as('super_admin', 'post', '/superadmin/pending-mappings/bulk-assign').send({ ids: [String(moved._id)], tenantId: String(other._id) });
    const after: any = await Device.findById(device._id).lean();
    expect([String(after.tenantId), after.customerId, after.assigned]).toEqual([String(other._id), undefined, false]);
    expect((await Customer.findById(customer._id))!.assignedDeviceId).toBeUndefined();
    expect(await DeviceCommand.countDocuments({ status: 'cancelled' })).toBe(1);
  });
});
