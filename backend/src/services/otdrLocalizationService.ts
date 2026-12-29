import { Types } from 'mongoose';
import { Customer } from '../models/Customer.js';
import { boxOfCustomer, FiberNetwork, metersBetween, Place, placeOf } from './fiberNetwork.js';

export interface OtdrBreakProjection {
  measuredDistanceMeters: number;
  projectedCoordinates: Place;
  /** The break is somewhere within this distance along the cable */
  uncertaintyRadiusMeters: number;
  cable: { id: string; code: string; name: string };
  between: { from: string; to: string };
  nearestAccessPoint: { nodeId: string; nodeCode: string; name: string; nodeType: string; distanceFromBreakMeters?: number };
  notes: string[];
}

/** An OTDR reads to about 1–2 %, and cable is never pulled perfectly straight along the drawn line. */
const RELATIVE_ERROR = 0.02;

const pointAlong = (line: Place[], share: number): Place => {
  const lengths = line.slice(1).map((p, i) => metersBetween(line[i], p));
  let left = lengths.reduce((a, b) => a + b, 0) * Math.min(1, Math.max(0, share));
  for (let i = 0; i < lengths.length; i++) {
    if (left <= lengths[i] || i === lengths.length - 1) {
      const r = lengths[i] ? Math.min(1, left / lengths[i]) : 0;
      return { lat: line[i].lat + (line[i + 1].lat - line[i].lat) * r, lng: line[i].lng + (line[i + 1].lng - line[i].lng) * r };
    }
    left -= lengths[i];
  }
  return line[line.length - 1];
};

export class OtdrLocalizationService {
  /**
   * Puts the distance an OTDR shows on the map. It walks along the cables from the start towards the end
   * box, because fibre length, coils and bends make the straight distance on a map useless.
   */
  static async localizeFiberBreak({
    tenantId,
    startNodeId,
    endNodeId,
    customerId,
    measuredDistanceMeters,
  }: {
    tenantId: Types.ObjectId | string;
    /** A box, or the OLT when the test is made at the office */
    startNodeId: Types.ObjectId | string;
    endNodeId?: Types.ObjectId | string;
    customerId?: Types.ObjectId | string;
    measuredDistanceMeters: number;
  }): Promise<OtdrBreakProjection> {
    const tId = new Types.ObjectId(String(tenantId));
    const measured = Number(measuredDistanceMeters);
    if (!(measured > 0)) throw new Error('Enter the distance shown by the OTDR, in metres.');
    const network = await FiberNetwork.load(tId);
    const start = String(startNodeId);
    if (!network.nodes.has(start) && !network.olts.has(start)) throw new Error('Choose where the OTDR was connected.');

    let end = endNodeId ? String(endNodeId) : '';
    if (!end && customerId) {
      const customer = await Customer.findOne({ _id: customerId, tenantId: tId }).lean();
      end = boxOfCustomer(customer);
      if (!end) throw new Error('This customer is not linked to a FAT box yet.');
    }
    if (!end) {
      // Without an end point there must be only one way to go
      let at = start;
      const first = [...network.nodes.values()].filter((n) => !n.upstreamNodeId && [String(n.oltId), String(network.pons.get(String(n.ponPortId))?.oltId)].includes(start));
      let next = network.olts.has(start) ? first.map((n) => String(n._id)) : network.children.get(start) || [];
      while (next.length === 1) {
        at = next[0];
        next = network.children.get(at) || [];
      }
      if (next.length > 1) throw new Error('The fibre divides here. Also choose the box the line goes to.');
      end = at;
    }

    const steps = network.pathUp(end).steps;
    const from = steps.findIndex((s) => String(s.node._id) === start);
    if (from < 0 && !network.olts.has(start)) throw new Error('That box is not on the line below the starting point.');
    const line = steps.slice(0, from < 0 ? undefined : from).reverse();
    if (!line.length) throw new Error('No cable is recorded below this point.');

    const notes: string[] = [];
    let left = measured;
    let above: any = network.nodes.get(start) || network.olts.get(start);
    for (let i = 0; i < line.length; i++) {
      const { node, cable } = line[i];
      if (!cable) throw new Error(`Draw the cable between ${above.name} and ${node.name} first.`);
      const ends = [placeOf(above), placeOf(node)];
      let shape: Place[] = (cable.coordinates || []).map((p: any) => ({ lat: Number(p.lat), lng: Number(p.lng) }));
      if (shape.length < 2) {
        if (!ends[0] || !ends[1]) throw new Error(`Draw cable ${cable.cableCode} on the map first.`);
        shape = [ends[0], ends[1]];
        notes.push(`Cable ${cable.cableCode} is not drawn, so a straight line is used.`);
      } else if (ends[0] && metersBetween(shape[0], ends[0]) > metersBetween(shape[shape.length - 1], ends[0])) {
        shape = [...shape].reverse();
      }
      const drawn = shape.slice(1).reduce((sum, p, k) => sum + metersBetween(shape[k], p), 0);
      const length = Number(cable.lengthMeters) || drawn;
      const slack = Number(node.slackMeters) || 0;
      if (left <= length + slack || i === line.length - 1) {
        const beyond = left - length - slack;
        if (beyond > Math.max(50, measured * 0.05)) {
          throw new Error(`The recorded cables end ${Math.round(beyond)} m before this distance. Check the cable lengths.`);
        }
        const at = pointAlong(shape, length ? left / length : 0);
        const near = left < length / 2 && placeOf(above) ? above : node;
        const nearPlace = placeOf(near);
        return {
          measuredDistanceMeters: measured,
          projectedCoordinates: { lat: Number(at.lat.toFixed(6)), lng: Number(at.lng.toFixed(6)) },
          uncertaintyRadiusMeters: Math.round(Math.max(10, measured * RELATIVE_ERROR + Math.abs(length - drawn) / 2)),
          cable: { id: String(cable._id), code: cable.cableCode, name: cable.name },
          between: { from: above.name, to: node.name },
          nearestAccessPoint: {
            nodeId: String(near._id),
            nodeCode: near.nodeCode || near.code,
            name: near.name,
            nodeType: near.type || 'OLT',
            distanceFromBreakMeters: nearPlace ? Math.round(metersBetween(nearPlace, at)) : undefined,
          },
          notes,
        };
      }
      left -= length + slack;
      above = node;
    }
    throw new Error('The break could not be placed.');
  }
}
