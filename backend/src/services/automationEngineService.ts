import { Types } from 'mongoose';
import { AutomationRule, AutomationLog, AutomationAction, AutomationTrigger, IAutomationRule } from '../models/AutomationRule.js';
import { Alert } from '../models/Incident.js';
import { Customer } from '../models/Customer.js';
import { Device } from '../models/Device.js';
import { DeviceCommand } from '../models/DeviceCommand.js';
import { SnmpTrapLog } from '../models/SnmpTarget.js';
import { TechnicianJob } from '../models/TechnicianJob.js';
import { Tenant } from '../models/Tenant.js';
import { Ticket } from '../models/Ticket.js';
import { User } from '../models/User.js';
import { ApprovalPolicyService } from './approvalPolicyService.js';
import { DeviceManagementService } from './deviceManagementService.js';
import { MessagingService } from './messagingService.js';
import { RouterDiagnostics } from './routerDiagnostics.js';
import { nextNumber } from '../utils/sequence.js';

/** Something that happened, and who it touches. */
interface Occurrence {
  key: string;
  text: string;
  deviceId?: Types.ObjectId;
  customerIds: Types.ObjectId[];
  ticketId?: Types.ObjectId;
  at: Date;
}

const TRIGGERS: AutomationTrigger[] = [
  'OPTICAL_DROP_DETECTED', 'OFFLINE_CLUSTER_DETECTED', 'ALARM_TRIGGERED', 'TICKET_CREATED', 'COMMAND_FAILED',
];
const ACTIONS: AutomationAction[] = [
  'SEND_WHATSAPP_NOTIFICATION', 'CREATE_TECHNICIAN_JOB', 'RUN_REMOTE_DIAGNOSTIC', 'REQUEST_APPROVAL', 'AUTO_REBOOT_ONT',
];
/** These act on one router, so they need an event about one router. */
const ONE_ROUTER: AutomationAction[] = ['RUN_REMOTE_DIAGNOSTIC', 'REQUEST_APPROVAL', 'AUTO_REBOOT_ONT'];
const MANY_ROUTERS: AutomationTrigger[] = ['OFFLINE_CLUSTER_DETECTED', 'ALARM_TRIGGERED'];

/** A rule that goes wrong must not reboot or message a whole network. */
const MAX_PER_RUN = 25;
const CATCH_UP_MS = 60 * 60_000;
const SYSTEM_USER = { id: '', role: 'system', email: 'automatic-rule@system.local' };

/** Checks what someone typed for a rule. Returns only the fields a rule may have. */
export const cleanRule = (body: any): { values: Partial<IAutomationRule>; error?: string } => {
  const values: any = {};
  values.name = String(body?.name || '').trim();
  if (!values.name) return { values, error: 'Give the rule a name.' };
  if (!TRIGGERS.includes(body.trigger)) return { values, error: 'Choose what starts the rule.' };
  if (!ACTIONS.includes(body.action)) return { values, error: 'Choose what the rule does.' };
  if (MANY_ROUTERS.includes(body.trigger) && ONE_ROUTER.includes(body.action)) {
    return { values, error: 'This event is about many routers. Choose a message or a technician job for it.' };
  }
  const number = (value: unknown, min: number, max: number, fallback: number) => {
    const n = Number(value);
    return value !== undefined && value !== '' && Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback;
  };
  values.trigger = body.trigger;
  values.action = body.action;
  values.description = String(body.description || '').trim();
  values.cooldownMinutes = number(body.cooldownMinutes, 5, 7 * 1440, 60);
  values.conditions = {
    minOpticalDropDb: number(body.conditions?.minOpticalDropDb, 0.5, 30, 3),
    minOfflineCount: Math.round(number(body.conditions?.minOfflineCount, 2, 1000, 5)),
  };
  values.actionPayload = {
    sendTo: body.actionPayload?.sendTo === 'customer' ? 'customer' : 'office',
    message: String(body.actionPayload?.message || '').trim().slice(0, 1000),
  };
  return { values };
};

const customersOf = async (tenantId: Types.ObjectId, devices: any[]): Promise<Types.ObjectId[]> => {
  const linked = devices.map((d) => d.customerId).filter(Boolean);
  const byRouter = await Customer.find({ tenantId, assignedDeviceId: { $in: devices.map((d) => d._id) } }).select('_id').lean();
  return [...new Map([...linked, ...byRouter.map((c) => c._id)].map((id: any) => [String(id), id])).values()];
};

export class AutomationEngineService {
  private static running = false;

  /** Called every minute. Looks at what happened since each rule was last checked. */
  static async runDue(): Promise<void> {
    if (this.running) return;
    this.running = true;
    try {
      // Rules from before this worked were never started by anyone who could see their effect
      const rules = await AutomationRule.find({ isActive: true, startedAt: { $ne: null } });
      const open = new Set(
        (await Tenant.find({ _id: { $in: rules.map((r) => r.tenantId) }, status: { $in: ['active', 'trial'] } }).select('_id').lean()).map((t) => String(t._id))
      );
      for (const rule of rules) {
        if (!open.has(String(rule.tenantId))) continue;
        try {
          await this.runRule(rule);
        } catch (error: any) {
          console.error(`[Automation] Rule ${rule._id} failed:`, error.message);
        }
      }
    } finally {
      this.running = false;
    }
  }

  private static async runRule(rule: IAutomationRule): Promise<void> {
    const until = new Date();
    const since = new Date(Math.max(Number(rule.lastCheckedAt || rule.startedAt), until.getTime() - CATCH_UP_MS));
    const found = await this.find(rule, since, until);
    await AutomationRule.updateOne({ _id: rule._id }, { $set: { lastCheckedAt: until } });

    let done = 0;
    for (const event of found) {
      const recent = await AutomationLog.exists({
        ruleId: rule._id,
        targetKey: event.key,
        result: 'SUCCESS',
        timestamp: { $gte: new Date(until.getTime() - rule.cooldownMinutes * 60_000) },
      });
      if (recent) continue;
      if (done >= MAX_PER_RUN) {
        await this.log(rule, event, 'FAILED', `Stopped after ${MAX_PER_RUN} in one minute. ${found.length - done} more events were not handled.`);
        break;
      }
      done += 1;
      try {
        const message = await this.act(rule, event);
        await AutomationRule.updateOne({ _id: rule._id }, { $set: { lastTriggeredAt: new Date() }, $inc: { executionCount: 1 } });
        await this.log(rule, event, 'SUCCESS', message);
      } catch (error: any) {
        await this.log(rule, event, 'FAILED', error.message);
      }
    }
  }

  private static log(rule: IAutomationRule, event: Occurrence, result: 'SUCCESS' | 'FAILED', message: string) {
    return AutomationLog.create({
      tenantId: rule.tenantId,
      ruleId: rule._id,
      ruleName: rule.name,
      trigger: rule.trigger,
      targetKey: event.key,
      contextData: { text: event.text, deviceId: event.deviceId, customers: event.customerIds.length },
      actionExecuted: rule.action,
      result,
      message,
    });
  }

  private static async find(rule: IAutomationRule, since: Date, until: Date): Promise<Occurrence[]> {
    const tenantId = rule.tenantId;
    const window = { $gt: since, $lte: until };
    switch (rule.trigger) {
      case 'TICKET_CREATED': {
        const tickets = await Ticket.find({ tenantId, createdAt: window }).lean();
        return Promise.all(
          tickets.map(async (t: any) => {
            const device: any = await Device.findOne({ tenantId, customerId: t.customerId }).select('_id').lean();
            return { key: `ticket:${t._id}`, text: `New complaint ${t.ticketNumber}: ${t.subject}`, deviceId: device?._id, customerIds: [t.customerId], ticketId: t._id, at: t.createdAt };
          })
        );
      }
      case 'COMMAND_FAILED': {
        // A command this engine sent must not start the engine again
        const failed = await DeviceCommand.find({ tenantId, status: 'failed', completedAt: window, correlationId: { $not: /^auto_/ } }).lean();
        const devices: any[] = await Device.find({ tenantId, _id: { $in: failed.map((c) => c.deviceId) } }).select('serialNumber customerId').lean();
        return Promise.all(
          failed.flatMap((c: any) => {
            const device = devices.find((d) => String(d._id) === String(c.deviceId));
            return device
              ? [customersOf(tenantId, [device]).then((customerIds) => ({ key: `device:${device._id}`, text: `Router ${device.serialNumber} did not accept a change: ${c.errorMessage || c.action}`, deviceId: device._id, customerIds, at: c.completedAt }))]
              : [];
          })
        );
      }
      case 'ALARM_TRIGGERED': {
        const alarms: any[] = await SnmpTrapLog.find({ tenantId, severity: { $in: ['critical', 'major'] }, createdAt: window }).lean();
        return alarms.map((a) => ({
          key: `alarm:${a.sourceIp}:${a.eventType}:${a.interfaceName || a.splitterOrFatName || ''}`,
          text: `${a.targetName}: ${a.message}`,
          customerIds: [],
          at: a.createdAt,
        }));
      }
      case 'OPTICAL_DROP_DETECTED': {
        const alerts: any[] = await Alert.find({ tenantId, sourceType: 'ONT_OPTICAL', firstSeenAt: window }).lean();
        const out: Occurrence[] = [];
        for (const alert of alerts) {
          const source = String(alert.sourceId);
          const device: any = await Device.findOne({
            tenantId,
            $or: [{ serialNumber: source }, ...(Types.ObjectId.isValid(source) ? [{ _id: source }] : [])],
          }).select('serialNumber customerId currentRxPowerDbm rxPowerHistory').lean();
          if (!device || out.some((o) => String(o.deviceId) === String(device._id))) continue;
          const before = (device.rxPowerHistory || []).map((h: any) => h.valueDbm).filter((v: any) => Number.isFinite(v));
          const drop = before.length ? Math.max(...before) - device.currentRxPowerDbm : 0;
          if (!(drop >= (rule.conditions?.minOpticalDropDb || 3))) continue;
          out.push({
            key: `device:${device._id}`,
            text: `The fibre signal of router ${device.serialNumber} fell by ${drop.toFixed(1)} dB to ${device.currentRxPowerDbm} dBm`,
            deviceId: device._id,
            customerIds: await customersOf(tenantId, [device]),
            at: alert.firstSeenAt,
          });
        }
        return out;
      }
      case 'OFFLINE_CLUSTER_DETECTED': {
        // Routers of one cut go offline over several check-ins, so look a little further back
        const devices: any[] = await Device.find({
          tenantId,
          status: 'offline',
          lastStatusChangeAt: { $gt: new Date(until.getTime() - 15 * 60_000), $lte: until },
        }).select('customerId ponPortId').lean();
        if (!devices.length) return [];
        const customers: any[] = await Customer.find({
          tenantId,
          $or: [{ assignedDeviceId: { $in: devices.map((d) => d._id) } }, { _id: { $in: devices.map((d) => d.customerId).filter(Boolean) } }],
        }).select('assignedDeviceId address.area').lean();
        const groups = new Map<string, { label: string; devices: any[]; customers: Types.ObjectId[] }>();
        for (const device of devices) {
          const customer = customers.find((c) => String(c._id) === String(device.customerId) || String(c.assignedDeviceId) === String(device._id));
          const area = customer?.address?.area?.trim();
          const key = device.ponPortId ? `pon:${device.ponPortId}` : area ? `area:${area.toLowerCase()}` : null;
          if (!key) continue;
          const group = groups.get(key) || { label: area ? `in ${area}` : 'on one PON port', devices: [], customers: [] };
          group.devices.push(device);
          if (customer) group.customers.push(customer._id);
          groups.set(key, group);
        }
        return [...groups]
          .filter(([, g]) => g.devices.length >= (rule.conditions?.minOfflineCount || 5))
          .map(([key, g]) => ({ key, text: `${g.devices.length} routers ${g.label} went offline together`, customerIds: g.customers, at: until }));
      }
      default:
        return [];
    }
  }

  private static async act(rule: IAutomationRule, event: Occurrence): Promise<string> {
    const tenantId = String(rule.tenantId);
    const device: any = event.deviceId ? await Device.findOne({ _id: event.deviceId, tenantId: rule.tenantId }) : null;
    if (ONE_ROUTER.includes(rule.action) && !device) throw new Error('No router is linked to this event.');
    const correlationId = `auto_${rule._id}_${Date.now()}`;

    switch (rule.action) {
      case 'SEND_WHATSAPP_NOTIFICATION': {
        const people: Array<{ name: string; phone: string; type: 'CUSTOMER' | 'OPERATOR' }> = [];
        if (rule.actionPayload?.sendTo === 'customer') {
          const customers: any[] = await Customer.find({ _id: { $in: event.customerIds }, tenantId: rule.tenantId }).select('fullName phone').lean();
          people.push(...customers.filter((c) => c.phone).map((c) => ({ name: c.fullName, phone: c.phone, type: 'CUSTOMER' as const })));
          if (!people.length) throw new Error('No customer is linked to this event.');
        } else {
          const owner = (await Tenant.findById(rule.tenantId).select('owner').lean())?.owner;
          if (!owner?.phone) throw new Error('The company has no owner phone number.');
          people.push({ name: owner.name, phone: owner.phone, type: 'OPERATOR' });
        }
        const standard =
          rule.actionPayload?.sendTo === 'customer'
            ? 'Dear {name}, we found a problem with your internet line and are working on it.'
            : '{problem}';
        let sent = 0;
        let lastError = '';
        for (const person of people.slice(0, 200)) {
          const message = (rule.actionPayload?.message || standard).replace(/{name}/g, person.name).replace(/{problem}/g, event.text);
          const log = await MessagingService.dispatchNotification({
            tenantId,
            recipient: { identifier: person.phone, name: person.name, type: person.type },
            channel: 'WHATSAPP',
            templateCode: 'CUSTOM',
            variables: { message },
          });
          if (log.status === 'sent') sent += 1;
          else lastError = log.errorMessage || 'WhatsApp did not accept it';
        }
        if (!sent) throw new Error(`Message not sent: ${lastError}`);
        return `Message sent to ${sent} of ${people.length}`;
      }

      case 'CREATE_TECHNICIAN_JOB': {
        const customer: any = await Customer.findOne({ _id: { $in: event.customerIds }, tenantId: rule.tenantId }).lean();
        if (!customer) throw new Error('No customer is linked to this event, so there is no address to send a technician to.');
        const busy = { $in: ['assigned', 'in_progress', 'escalated'] };
        const running = await TechnicianJob.findOne({ tenantId: rule.tenantId, customerId: customer._id, status: busy }).select('jobNumber').lean();
        if (running) return `${running.jobNumber} is already open for this customer`;
        const technicians: any[] = await User.find({ tenantId: rule.tenantId, role: 'technician', status: 'active' }).select('fullName').lean();
        if (!technicians.length) throw new Error('There is no active technician.');
        const load = await Promise.all(
          technicians.map((t) => TechnicianJob.countDocuments({ tenantId: rule.tenantId, technicianUserId: t._id, status: busy }))
        );
        const technician = technicians[load.indexOf(Math.min(...load))];
        const a = customer.address || {};
        const job = await TechnicianJob.create({
          tenantId: rule.tenantId,
          jobNumber: await nextNumber(tenantId, 'JOB', (jobNumber) => TechnicianJob.exists({ tenantId: rule.tenantId, jobNumber })),
          technicianUserId: technician._id,
          customerId: customer._id,
          ticketId: event.ticketId,
          title: event.text,
          type: 'FIBER_FAULT_REPAIR',
          priority: 'high',
          location: {
            lat: Number(a.coordinates?.lat) || 0,
            lng: Number(a.coordinates?.lng) || 0,
            address: [a.door, a.street, a.area, a.city].filter(Boolean).join(', '),
            area: a.area || '',
          },
        } as any);
        if (event.ticketId) {
          await Ticket.updateOne({ _id: event.ticketId }, { $set: { status: 'assigned', assignedToUserId: technician._id, technicianJobId: job._id } });
        }
        return `${job.jobNumber} given to ${technician.fullName}`;
      }

      case 'RUN_REMOTE_DIAGNOSTIC':
        if (device.status !== 'online') throw new Error('The router is offline, so it cannot run a test.');
        await RouterDiagnostics.start(device, 'PING', { host: '8.8.8.8' }, { ...SYSTEM_USER, id: rule._id }, correlationId);
        return 'Ping test sent to the router';

      case 'REQUEST_APPROVAL': {
        const request = await ApprovalPolicyService.createApprovalRequest({
          tenantId,
          actionType: 'REBOOT_DEVICE',
          targetResource: 'Device',
          targetId: device._id,
          targetIdentifier: device.serialNumber,
          requestedBy: { userId: String(rule._id), fullName: `Automatic rule: ${rule.name}`, email: SYSTEM_USER.email, role: 'system' },
          reason: event.text,
          parameters: {},
        });
        return `${request.requestNumber} is waiting for approval`;
      }

      case 'AUTO_REBOOT_ONT':
        if (device.status !== 'online') throw new Error('The router is offline, so it cannot be restarted from here.');
        await DeviceManagementService.queueAndExecuteCommand({
          tenantId,
          deviceId: device._id,
          action: 'REBOOT_DEVICE',
          parameters: { reason: event.text },
          user: { ...SYSTEM_USER, id: String(rule._id) },
          correlationId,
        });
        return 'Restart sent to the router';
    }
  }
}
