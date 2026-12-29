import { Types } from 'mongoose';
import { Customer } from '../models/Customer.js';
import { Device } from '../models/Device.js';
import { DeviceCommand } from '../models/DeviceCommand.js';

const plain = (value: any) => (value?.toObject ? value.toObject() : value);

/** Wi-Fi as the router reported it, or nothing when it has not told us a name yet. */
const reportedWifi = (pending: any) => {
  const source = plain(pending) || {};
  return {
    ...(source.wifi24?.ssid ? { wifi24: source.wifi24 } : {}),
    ...(source.wifi5g?.ssid ? { wifi5g: source.wifi5g } : {}),
  };
};

/**
 * Puts a router that reported to the server without an ISP into that ISP's list, or moves it from
 * another ISP. Only what the router itself said is saved; the rest fills in at its next report.
 * After a move nothing of the old ISP stays with it: no customer link and no waiting change.
 */
export const giveRouterToIsp = async (
  pending: any,
  tenant: any,
  userId: string
): Promise<{ device: any; created: boolean; movedFrom?: string }> => {
  let device: any = await Device.findOne({ serialNumber: pending.serialNumber });
  let movedFrom: string | undefined;
  const created = !device;

  if (!device) {
    device = await Device.create({
      tenantId: tenant._id,
      deviceIdStr: `dev_${Date.now()}_${pending.serialNumber.slice(-6)}`,
      serialNumber: pending.serialNumber,
      ...(pending.macAddress ? { macAddress: pending.macAddress } : {}),
      manufacturer: pending.manufacturer || 'Unknown',
      modelName: pending.productClass || 'Unknown',
      hardwareVersion: pending.hardwareVersion || '',
      softwareVersion: pending.softwareVersion || '',
      protocol: 'TR-069',
      status: 'online',
      lastInform: pending.lastSeenAt || new Date(),
      ipAddress: pending.clientIp,
      externalIpAddress: pending.clientIp,
      assigned: false,
      rawParameters: {},
      ...reportedWifi(pending),
    } as any);
  } else if (String(device.tenantId) !== String(tenant._id)) {
    movedFrom = String(device.tenantId);
    await Promise.all([
      Customer.updateMany({ assignedDeviceId: device._id }, { $unset: { assignedDeviceId: 1 } }),
      DeviceCommand.updateMany(
        { deviceId: device._id, status: { $in: ['pending', 'created', 'authorized', 'queued', 'dispatching', 'sending', 'sent'] } },
        { $set: { status: 'cancelled', completedAt: new Date(), errorMessage: 'The router was moved to another ISP' } }
      ),
    ]);
    device.tenantId = tenant._id;
    device.customerId = undefined;
    device.assigned = false;
    await device.save();
  }

  pending.status = 'MAPPED';
  pending.mappedTenantId = tenant._id;
  pending.mappedTenantSlug = tenant.slug;
  pending.mappedBy = new Types.ObjectId(userId);
  pending.mappedAt = new Date();
  await pending.save();
  return { device, created, movedFrom };
};
