import { Types } from 'mongoose';
import { Customer } from '../models/Customer.js';
import { Device } from '../models/Device.js';
import { boxOfCustomer, FiberNetwork, lineLength, PathUp } from './fiberNetwork.js';

export interface OpticalLossBreakdown {
  /** False when something needed for the sum is missing; then there is no expected value */
  complete: boolean;
  missing: string[];
  assumed: string[];
  launchPowerDbm: number;
  fiberDistanceKm: number;
  fiberAttenuationDb: number;
  splitterLossDb: number;
  connectorSpliceLossDb: number;
  totalLossDb: number;
  expectedRxPowerDbm?: number;
  observedRxPowerDbm?: number;
  deltaDb?: number;
  verdict: 'GOOD' | 'EXTRA_LOSS' | 'UNKNOWN';
  advice: string;
}

/** Loss of a real splitter, which is a little more than the light being divided. */
export const SPLITTER_LOSS_DB: Record<number, number> = { 2: 3.7, 4: 7.3, 8: 10.5, 16: 13.8, 32: 17.2, 64: 20.5 };
const FIBRE_DB_PER_KM = 0.35;
const SPLICE_DB = 0.1;
const CONNECTOR_DB = 0.3;
/** Middle of the range of a normal GPON module; used only when the OLT does not tell its own power */
const USUAL_LAUNCH_DBM = 3;
/** A real line may differ this much from the sum without anything being wrong */
const TOLERANCE_DB = 3;

const round = (n: number) => Number(n.toFixed(2));

export class OpticalBudgetService {
  /** Light that is left at the end of a path from the OLT. Without `dropMeters` it is the light at the box itself. */
  static along(network: FiberNetwork, path: PathUp, dropMeters?: number) {
    const missing: string[] = [];
    const assumed: string[] = [];
    if (path.steps.length && !path.complete) missing.push(`Link ${path.steps[path.steps.length - 1].node.name} to the OLT`);
    let meters = dropMeters || 0;
    if (path.steps.length && dropMeters === 0) assumed.push('Length of the drop cable is not entered');
    let splitterLossDb = 0;
    let splitters = 0;
    for (const { node, cable } of path.steps) {
      const isRoot = node.type === 'CENTRAL_OFFICE';
      const length = Number(cable?.lengthMeters) || lineLength(cable?.coordinates || []);
      if (length) meters += length + (Number(node.slackMeters) || 0);
      else if (!isRoot) assumed.push(`Length of the cable to ${node.name} is not entered`);
      const ratio = network.splitterRatio(node);
      if (ratio) {
        splitters += 1;
        splitterLossDb += SPLITTER_LOSS_DB[ratio] ?? 3.5 * Math.log2(ratio);
      } else if (String(node.type).includes('SPLITTER')) missing.push(`Enter the split (1:8, 1:16…) of ${node.name}`);
    }
    if (path.complete && !splitters && !missing.length) assumed.push('No splitter is recorded on this path');

    // Ports saved earlier carry 4.5 from an old default that nobody measured
    const told = path.pon?.txPowerDbm === 4.5 ? undefined : path.pon?.txPowerDbm;
    const launchPowerDbm = Number.isFinite(told) ? Number(told) : USUAL_LAUNCH_DBM;
    if (!Number.isFinite(told)) assumed.push(`OLT power is not known, ${USUAL_LAUNCH_DBM} dBm is used`);
    const fiberAttenuationDb = round((meters / 1000) * FIBRE_DB_PER_KM);
    const connectorSpliceLossDb = round(path.steps.length * SPLICE_DB + (dropMeters === undefined ? 1 : 2) * CONNECTOR_DB);
    const totalLossDb = round(fiberAttenuationDb + splitterLossDb + connectorSpliceLossDb);
    const complete = path.steps.length > 0 && missing.length === 0;
    return {
      complete,
      missing,
      assumed,
      launchPowerDbm,
      fiberDistanceKm: Number((meters / 1000).toFixed(3)),
      fiberAttenuationDb,
      splitterLossDb: round(splitterLossDb),
      connectorSpliceLossDb,
      totalLossDb,
      expectedRxPowerDbm: complete ? round(launchPowerDbm - totalLossDb) : undefined,
    };
  }

  /** What a router measures against what its path should give. */
  static compare(expected?: number, observed?: number | null) {
    const deltaDb = expected !== undefined && observed != null ? round(observed - expected) : undefined;
    const verdict = deltaDb === undefined ? 'UNKNOWN' : deltaDb < -TOLERANCE_DB ? 'EXTRA_LOSS' : 'GOOD';
    return { deltaDb, verdict: verdict as OpticalLossBreakdown['verdict'] };
  }

  /** How much light should reach a customer along the recorded path, compared with what the router measures. */
  static async calculateCustomerOpticalBudget(
    tenantId: Types.ObjectId | string,
    customerId: Types.ObjectId | string
  ): Promise<OpticalLossBreakdown> {
    const tId = new Types.ObjectId(String(tenantId));
    const customer: any = await Customer.findOne({ _id: customerId, tenantId: tId }).lean();
    if (!customer) throw new Error('Customer not found');

    const network = await FiberNetwork.load(tId);
    const path = network.pathUp(boxOfCustomer(customer));
    const sum = OpticalBudgetService.along(network, path, Number(customer.fiberDropInfo?.dropCableLengthMeters) || 0);
    const { missing, complete, expectedRxPowerDbm } = sum;
    if (!path.steps.length) missing.unshift('Link the customer to a FAT box');
    const device: any = await Device.findOne({
      tenantId: tId,
      $or: [{ _id: customer.assignedDeviceId }, { customerId: customer._id }],
    }).select('currentRxPowerDbm').lean();
    const observed = Number.isFinite(device?.currentRxPowerDbm) && device.currentRxPowerDbm !== 0 ? device.currentRxPowerDbm : undefined;
    const { deltaDb, verdict } = OpticalBudgetService.compare(expectedRxPowerDbm, observed);

    return {
      ...sum,
      observedRxPowerDbm: observed,
      deltaDb,
      verdict,
      advice:
        verdict === 'EXTRA_LOSS'
          ? `${Math.abs(deltaDb!)} dB more is lost than this path explains. Look for a bent cable, a dirty connector or a bad joint.`
          : verdict === 'GOOD'
            ? 'The signal is what this path should give.'
            : complete
              ? 'The router has not reported its signal yet.'
              : 'Complete the fibre path first.',
    };
  }
}
