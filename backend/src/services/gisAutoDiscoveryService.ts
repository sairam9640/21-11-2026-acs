import { Types } from 'mongoose';
import { SnmpTarget } from '../models/SnmpTarget.js';
import { Device } from '../models/Device.js';
import { Customer } from '../models/Customer.js';
import { OLT, PONPort, FiberNode, FiberSegment } from '../models/FiberTopology.js';
import { CwmpXmlParser } from './cwmpXmlParser.js';

export interface DiscoveredOntNode {
  id: string;
  serialNumber: string;
  macAddress?: string | null;
  customerName?: string | null;
  customerId?: string | null;
  accountNumber?: string | null;
  status: 'online' | 'offline' | 'unknown';
  rawStatus: string;
  offlineReason?: string | null;
  rxPowerDbm: number | null;
  txPowerDbm: number | null;
  distanceMeters: number | null;
  ponPort: string | null;
  oltName: string | null;
  lat: number | null;
  lng: number | null;
  hasGps: boolean;
  source: 'BOTH' | 'ACS_ONLY' | 'OLT_ONLY';
  lastInform?: Date | null;
}

/**
 * Read-Only Automatic Network Discovery & Topology Builder for Fiber GIS.
 * Discovers authorized OLTs, PON ports, and ONTs from existing ACS & OLT SNMP records
 * without modifying any OLT/ONT configuration and without fabricating GPS coordinates.
 */
export class GisAutoDiscoveryService {
  static async syncAndBuildTopology(tenantId: string, performSync = true) {
    const tId = new Types.ObjectId(tenantId);

    const [snmpTargets, devices, customers, existingOlts, existingPons, nodes, segments] = await Promise.all([
      SnmpTarget.find({ tenantId: tId, enabled: { $ne: false } }).lean(),
      Device.find({ tenantId: tId })
        .select('_id serialNumber macAddress modelName manufacturer status opticalStatus offlineReason lastInform currentRxPowerDbm currentTxPowerDbm ipAddress customerId gpsLocation')
        .lean(),
      Customer.find({ tenantId: tId })
        .select('_id fullName accountNumber phone status address assignedDeviceId fiberDropInfo')
        .lean(),
      OLT.find({ tenantId: tId }).lean(),
      PONPort.find({ tenantId: tId }).lean(),
      FiberNode.find({ tenantId: tId }).lean(),
      FiberSegment.find({ tenantId: tId }).populate('fromNodeId toNodeId').lean(),
    ]);

    // 1. Read-only idempotent sync of SnmpTarget -> OLT & PONPort inventory (prevents duplicates, preserves existing GPS)
    if (performSync) {
      const existingOltByIp = new Map<string, any>();
      for (const o of existingOlts as any[]) {
        if (o.ipAddress) existingOltByIp.set(String(o.ipAddress).trim(), o);
      }

      for (const target of snmpTargets as any[]) {
        const ip = String(target.ipAddress || '').trim();
        if (!ip) continue;

        let oltDoc = existingOltByIp.get(ip);
        const onus = Array.isArray(target.onus) ? target.onus : [];
        const uniquePons = new Set<string>(onus.map((u: any) => String(u.ponPort || '').trim()).filter(Boolean));
        const oltStatus = target.status === 'online' ? 'online' : target.status === 'offline' ? 'offline' : 'warning';

        if (!oltDoc) {
          const codeBase = String(target.name || ip).replace(/[^a-zA-Z0-9]/g, '').toUpperCase().slice(0, 8) || 'OLT';
          const code = `OLT-${codeBase}-${String(target._id).slice(-4).toUpperCase()}`;
          try {
            oltDoc = await OLT.findOneAndUpdate(
              { tenantId: tId, ipAddress: ip },
              {
                $setOnInsert: {
                  tenantId: tId,
                  code,
                  name: target.name || `OLT ${ip}`,
                  ipAddress: ip,
                  vendor: target.vendor || 'Generic OLT',
                  modelName: target.modelName || 'OLT',
                  totalPonPorts: Math.max(uniquePons.size, 8),
                  location: { name: target.locationName || 'POP', lat: 0, lng: 0, address: target.locationName || 'Not Configured' },
                },
                $set: { status: oltStatus },
              },
              { upsert: true, new: true }
            ).lean();
          } catch {
            oltDoc = await OLT.findOne({ tenantId: tId, ipAddress: ip }).lean();
          }
        } else {
          await OLT.updateOne({ _id: oltDoc._id }, { $set: { status: oltStatus } }).catch(() => {});
        }

        if (oltDoc) {
          for (const ponIdStr of uniquePons) {
            const ponOnus = onus.filter((u: any) => String(u.ponPort || '').trim() === ponIdStr);
            const onlineCount = ponOnus.filter((u: any) => u.status === 'online').length;
            const losCount = ponOnus.filter((u: any) => u.status === 'los').length;
            const ponStatus = losCount > 0 && onlineCount === 0 ? 'los' : onlineCount < ponOnus.length ? 'degraded' : 'active';
            await PONPort.findOneAndUpdate(
              { tenantId: tId, oltId: oltDoc._id, portIdentifier: ponIdStr },
              {
                $setOnInsert: { tenantId: tId, oltId: oltDoc._id, portIdentifier: ponIdStr },
                $set: {
                  connectedOntsCount: ponOnus.length,
                  onlineOntsCount: onlineCount,
                  status: ponStatus,
                },
              },
              { upsert: true }
            ).catch(() => {});
          }
        }
      }
    }

    // Re-read OLT/PON after sync if synced
    const [oltsLatest, ponsLatest] = performSync
      ? await Promise.all([OLT.find({ tenantId: tId }).lean(), PONPort.find({ tenantId: tId }).lean()])
      : [existingOlts, existingPons];

    // 2. Build customer lookup by deviceId
    const customerByDeviceId = new Map<string, any>();
    for (const c of customers as any[]) {
      if (c.assignedDeviceId) customerByDeviceId.set(String(c.assignedDeviceId), c);
    }

    // 3. Index OLT SNMP ONUs by normalized serial/aliases & MAC (deduplicated)
    const oltOnuByKey = new Map<string, any>();
    const allOltOnus: any[] = [];
    for (const target of snmpTargets as any[]) {
      for (const onu of target.onus || []) {
        const entry = {
          oltId: String(target._id),
          oltName: target.name || target.ipAddress,
          oltIp: target.ipAddress,
          ponPort: String(onu.ponPort || 'PON-1'),
          onuIndex: String(onu.onuIndex || ''),
          serialNumber: String(onu.serialNumber || '').trim(),
          macAddress: String(onu.macAddress || '').trim(),
          status: onu.status || 'offline',
          rxPowerDbm: onu.rxPowerDbm ?? null,
          txPowerDbm: onu.txPowerDbm ?? null,
          distanceMeters: onu.distanceMeters ?? null,
        };
        allOltOnus.push(entry);
        if (entry.serialNumber) {
          for (const alias of CwmpXmlParser.getSerialNumberAliases(entry.serialNumber)) {
            oltOnuByKey.set(alias.toUpperCase(), entry);
          }
          oltOnuByKey.set(entry.serialNumber.toUpperCase(), entry);
        }
        if (entry.macAddress) {
          oltOnuByKey.set(entry.macAddress.toLowerCase(), entry);
        }
      }
    }

    const matchedOltKeys = new Set<string>();
    const discoveredOnts: DiscoveredOntNode[] = [];

    for (const dev of devices as any[]) {
      const aliases = dev.serialNumber ? CwmpXmlParser.getSerialNumberAliases(dev.serialNumber) : [];
      let oltMatch: any = null;
      for (const a of aliases) {
        if (oltOnuByKey.has(a.toUpperCase())) {
          oltMatch = oltOnuByKey.get(a.toUpperCase());
          break;
        }
      }
      if (!oltMatch && dev.macAddress) {
        oltMatch = oltOnuByKey.get(String(dev.macAddress).toLowerCase());
      }
      if (oltMatch) {
        matchedOltKeys.add(`${oltMatch.oltId}#${oltMatch.ponPort}#${oltMatch.onuIndex}`);
      }

      const cust = customerByDeviceId.get(String(dev._id)) || null;
      const custLat = cust?.address?.coordinates?.lat ? Number(cust.address.coordinates.lat) : null;
      const custLng = cust?.address?.coordinates?.lng ? Number(cust.address.coordinates.lng) : null;
      const devLat = dev?.gpsLocation?.lat ? Number(dev.gpsLocation.lat) : null;
      const devLng = dev?.gpsLocation?.lng ? Number(dev.gpsLocation.lng) : null;
      const lat = custLat && custLat !== 0 ? custLat : devLat && devLat !== 0 ? devLat : null;
      const lng = custLng && custLng !== 0 ? custLng : devLng && devLng !== 0 ? devLng : null;

      const isLos = dev.opticalStatus === 'loss_of_signal' || dev.offlineReason === 'OPTICAL_LOS' || oltMatch?.status === 'los';
      const isOnline = (dev.status === 'online' || oltMatch?.status === 'online') && !isLos;
      const isOffline = dev.status === 'offline' || oltMatch?.status === 'offline' || isLos;

      discoveredOnts.push({
        id: String(dev._id),
        serialNumber: dev.serialNumber,
        macAddress: dev.macAddress || oltMatch?.macAddress || null,
        customerName: cust?.fullName || null,
        customerId: cust ? String(cust._id) : null,
        accountNumber: cust?.accountNumber || null,
        status: isOnline ? 'online' : isOffline ? 'offline' : 'unknown',
        rawStatus: isLos ? 'loss_of_signal' : dev.status || oltMatch?.status || 'unknown',
        offlineReason: dev.offlineReason || null,
        rxPowerDbm: dev.currentRxPowerDbm ?? oltMatch?.rxPowerDbm ?? null,
        txPowerDbm: dev.currentTxPowerDbm ?? oltMatch?.txPowerDbm ?? null,
        distanceMeters: oltMatch?.distanceMeters ?? null,
        ponPort: oltMatch?.ponPort || null,
        oltName: oltMatch?.oltName || null,
        lat: lat && lat !== 0 ? lat : null,
        lng: lng && lng !== 0 ? lng : null,
        hasGps: Boolean(lat && lng && lat !== 0 && lng !== 0),
        source: oltMatch ? 'BOTH' : 'ACS_ONLY',
        lastInform: dev.lastInform || null,
      });
    }

    // Add OLT-only ONUs not yet in ACS (no duplicates)
    for (const onu of allOltOnus) {
      const key = `${onu.oltId}#${onu.ponPort}#${onu.onuIndex}`;
      if (matchedOltKeys.has(key)) continue;
      discoveredOnts.push({
        id: `olt_${key}`,
        serialNumber: onu.serialNumber || `${onu.ponPort}:${onu.onuIndex}`,
        macAddress: onu.macAddress || null,
        customerName: null,
        customerId: null,
        accountNumber: null,
        status: onu.status === 'online' ? 'online' : onu.status === 'offline' || onu.status === 'los' ? 'offline' : 'unknown',
        rawStatus: onu.status,
        offlineReason: onu.status === 'los' ? 'OPTICAL_LOS' : null,
        rxPowerDbm: onu.rxPowerDbm,
        txPowerDbm: onu.txPowerDbm,
        distanceMeters: onu.distanceMeters,
        ponPort: onu.ponPort,
        oltName: onu.oltName,
        lat: null,
        lng: null,
        hasGps: false,
        source: 'OLT_ONLY',
        lastInform: null,
      });
    }

    // 4. Automatically arrange OLT -> PON -> ONT Logical Topology Tree + Correlated Probable Faults
    const topologyTree: any[] = [];
    const faultAlerts: any[] = [];
    const oltGroups = new Map<string, DiscoveredOntNode[]>();

    for (const ont of discoveredOnts) {
      const oltKey = ont.oltName || 'Unassigned / Direct TR-069';
      const arr = oltGroups.get(oltKey) || [];
      arr.push(ont);
      oltGroups.set(oltKey, arr);
    }

    for (const [oltName, onts] of oltGroups.entries()) {
      const ponMap = new Map<string, DiscoveredOntNode[]>();
      for (const ont of onts) {
        const pKey = ont.ponPort || 'TR-069 Direct';
        const pArr = ponMap.get(pKey) || [];
        pArr.push(ont);
        ponMap.set(pKey, pArr);
      }

      const pons = Array.from(ponMap.entries()).map(([ponPort, ponOnts]) => {
        const onlineCount = ponOnts.filter((o) => o.status === 'online').length;
        const offlineCount = ponOnts.filter((o) => o.status === 'offline').length;
        const probableFault = offlineCount >= 2 && onlineCount === 0
          ? 'PROBABLE_PON_FIBER_CUT'
          : offlineCount >= 3
          ? 'CORRELATED_OUTAGE'
          : null;

        if (probableFault) {
          faultAlerts.push({
            oltName,
            ponPort,
            type: probableFault,
            affectedCount: offlineCount,
            message: `${offlineCount} ONTs offline on ${oltName} (${ponPort})`,
          });
        }

        return {
          ponPort,
          totalOnts: ponOnts.length,
          onlineOnts: onlineCount,
          offlineOnts: offlineCount,
          probableFault,
          onts: ponOnts,
        };
      });

      const matchingOltDoc = (oltsLatest as any[]).find((o) => o.name === oltName || o.ipAddress === oltName);
      topologyTree.push({
        oltId: matchingOltDoc ? String(matchingOltDoc._id) : oltName,
        oltName,
        ipAddress: matchingOltDoc?.ipAddress || null,
        status: matchingOltDoc?.status || (onts.some((o) => o.status === 'online') ? 'online' : 'offline'),
        lat: matchingOltDoc?.location?.lat || 0,
        lng: matchingOltDoc?.location?.lng || 0,
        hasGps: Boolean(matchingOltDoc?.location?.lat && matchingOltDoc?.location?.lng),
        totalOnts: onts.length,
        onlineOnts: onts.filter((o) => o.status === 'online').length,
        offlineOnts: onts.filter((o) => o.status === 'offline').length,
        pons,
      });
    }

    return {
      summary: {
        totalOlts: oltsLatest.length,
        totalPonPorts: ponsLatest.length,
        totalOnts: discoveredOnts.length,
        onlineOnts: discoveredOnts.filter((o) => o.status === 'online').length,
        offlineOnts: discoveredOnts.filter((o) => o.status === 'offline').length,
        unknownOnts: discoveredOnts.filter((o) => o.status === 'unknown').length,
        totalNodes: nodes.length,
        totalSegments: segments.length,
        faultAlertsCount: faultAlerts.length,
      },
      topologyTree,
      faultAlerts,
      olts: (oltsLatest as any[]).map((o) => ({
        id: String(o._id),
        code: o.code,
        name: o.name,
        ipAddress: o.ipAddress,
        vendor: o.vendor,
        modelName: o.modelName,
        totalPonPorts: o.totalPonPorts,
        status: o.status,
        lat: o.location?.lat || 0,
        lng: o.location?.lng || 0,
        address: o.location?.address || 'Not Configured',
        hasGps: Boolean(o.location?.lat && o.location?.lng),
      })),
      nodes: (nodes as any[]).map((n) => ({
        id: String(n._id),
        code: n.nodeCode,
        name: n.name,
        type: n.type,
        status: n.status,
        totalCapacity: n.totalCapacity,
        usedCapacity: n.usedCapacity,
        lat: n.location?.lat || 0,
        lng: n.location?.lng || 0,
        address: n.location?.address || 'Not Configured',
        hasGps: Boolean(n.location?.lat && n.location?.lng),
      })),
      segments: (segments as any[]).map((s) => ({
        id: String(s._id),
        code: s.cableCode,
        name: s.name,
        category: s.category,
        totalCores: s.totalCores,
        liveCores: s.liveCores,
        lengthMeters: s.lengthMeters,
        status: s.status,
        fromNodeId: s.fromNodeId,
        toNodeId: s.toNodeId,
        coordinates: s.coordinates || [],
      })),
      onts: discoveredOnts,
    };
  }
}
