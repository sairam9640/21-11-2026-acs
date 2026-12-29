import { Types } from 'mongoose';
import { Device } from '../models/Device.js';
import { DeviceCommand } from '../models/DeviceCommand.js';
import { recordAuditLog } from '../middleware/audit.js';
import { triggerGenieAcsConnectionRequest } from './connectionRequestService.js';
import { cleanMac as clean, denyRows as rows } from '../utils/denyList.js';
import { BLOCK_NOT_POSSIBLE, DeviceManagementService } from './deviceManagementService.js';

/** The standard list of devices a router keeps off the internet (TR-181). Each row is about one device only. */
const LIST = 'Device.Hosts.AccessControl.';
type User = { id: string; role: string; email: string };

const rowWrites = (path: string, mac: string, block: boolean): [string, any, string][] =>
  block
    ? [[`${path}PhysAddress`, mac, 'xsd:string'], [`${path}AccessPolicy`, 'Deny', 'xsd:string'], [`${path}Enable`, true, 'xsd:boolean']]
    : [[`${path}Enable`, false, 'xsd:boolean']];

export class ClientBlock {
  /** false when it certainly cannot; true means the router's model has such a list and it will be tried */
  static possible(device: any): boolean {
    const keys = Object.keys(device?.rawParameters || {});
    return !device?.clientBlockRefused && keys.some((k) => k.startsWith('Device.')) && !keys.some((k) => k.startsWith('InternetGatewayDevice.'));
  }

  static async set(device: any, macAddress: string, block: boolean, user: User, correlationId = `block_${Date.now()}`): Promise<{ commandId: string; status: string }> {
    const mac = clean(macAddress);
    if (!mac) throw new Error('Choose a device first.');
    const row = rows(device.rawParameters || {}).find((r) => r.mac === mac);
    if (!block && !row) {
      return DeviceManagementService.queueAndExecuteCommand({ tenantId: device.tenantId, deviceId: device._id, action: 'UNBLOCK_CLIENT', parameters: { mac }, user, correlationId });
    }
    if (!this.possible(device)) throw new Error(BLOCK_NOT_POSSIBLE);
    // Only the newest wish for this device counts
    await DeviceCommand.updateMany(
      { deviceId: device._id, action: { $in: ['BLOCK_CLIENT', 'UNBLOCK_CLIENT'] }, 'parameters.mac': mac, status: { $in: ['pending', 'queued'] } },
      { $set: { status: 'canceled', completedAt: new Date(), errorMessage: 'Replaced by a newer change.' } }
    );
    const command = await DeviceCommand.create({
      tenantId: device.tenantId,
      deviceId: device._id,
      customerId: device.customerId,
      action: block ? 'BLOCK_CLIENT' : 'UNBLOCK_CLIENT',
      parameters: row ? { mac, tr069ParamValues: rowWrites(row.path, mac, block) } : { mac, addRow: LIST },
      status: 'pending',
      requestedBy: { userId: Types.ObjectId.isValid(user.id) ? new Types.ObjectId(user.id) : new Types.ObjectId(), role: user.role, email: user.email },
      queuedAt: new Date(),
      correlationId,
    } as any);
    triggerGenieAcsConnectionRequest(device.serialNumber).catch(() => {});
    await recordAuditLog({
      tenantId: device.tenantId, actorId: user.id, actorEmail: user.email, actorRole: user.role, action: `DEVICE_COMMAND_${block ? 'BLOCK' : 'UNBLOCK'}_CLIENT`,
      targetResource: 'Device', targetId: String(device._id), targetIdentifier: device.serialNumber, afterState: { mac }, correlationId, result: 'SUCCESS',
    });
    return { commandId: String(command._id), status: 'queued' };
  }

  /** The router made an empty row: fill it on the next contact. */
  static async rowAdded(device: any, instance: string): Promise<void> {
    const cmd: any = await DeviceCommand.findOne({ deviceId: device._id, action: 'BLOCK_CLIENT', status: 'sending' }).sort({ sentAt: -1 });
    if (!cmd) return;
    cmd.parameters = { mac: cmd.parameters.mac, tr069ParamValues: rowWrites(`${LIST}${instance}.`, cmd.parameters.mac, true) };
    cmd.markModified('parameters');
    cmd.status = 'pending';
    await cmd.save();
    triggerGenieAcsConnectionRequest(device.serialNumber).catch(() => {});
  }

  static async rowRefused(device: any, faultCode: any): Promise<void> {
    await DeviceCommand.updateMany(
      { deviceId: device._id, action: 'BLOCK_CLIENT', status: { $in: ['sending', 'pending'] } },
      { $set: { status: 'failed', completedAt: new Date(), faultCode: Number(faultCode) || undefined, errorMessage: BLOCK_NOT_POSSIBLE } }
    );
    await Device.updateOne({ _id: device._id }, { $set: { clientBlockRefused: true } });
    device.clientBlockRefused = true;
  }
}
