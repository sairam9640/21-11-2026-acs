import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import mongoose from 'mongoose';
import { Tenant } from '../src/models/Tenant.js';
import { Customer } from '../src/models/Customer.js';
import { Device } from '../src/models/Device.js';
import { OLT, FiberNode, FiberSegment } from '../src/models/FiberTopology.js';
import { OpticalBudgetService } from '../src/services/opticalBudgetService.js';
import { OtdrLocalizationService } from '../src/services/otdrLocalizationService.js';
import { TopologyValidationService } from '../src/services/topologyValidationService.js';

describe('AI ISP OS Part 2.4 — Fiber GIS Engineering, Optical Budget & OTDR Tests', () => {
  let tenant: any;
  let olt: any;
  let centralOfficeNode: any;
  let splitterNode: any;
  let fatNode: any;
  let customer: any;
  let device: any;

  beforeAll(async () => {
    if (mongoose.connection.readyState === 0) {
      await mongoose.connect(process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/ai_isp_os_test_db');
    }

    tenant = await Tenant.create({
      name: 'Fiber Eng Test ISP',
      slug: 'fibereng',
      subdomain: 'fibereng.ai-ispos.com',
      operatorKey: 'opk_fiber_eng',
      owner: { name: 'Fiber Lead', email: 'fiber@test.com', phone: '123' },
    });

    olt = await OLT.create({
      tenantId: tenant._id,
      name: 'Eng OLT 01',
      code: 'OLT-ENG-01',
      vendor: 'Huawei',
      modelName: 'MA5800',
      ipAddress: '10.200.0.1',
      totalPonPorts: 16,
      location: { lat: 12.9352, lng: 77.6245, address: 'Eng Central Office' },
    });

    centralOfficeNode = await FiberNode.create({
      tenantId: tenant._id,
      nodeCode: 'CO-ENG-01',
      name: 'Eng Central Office',
      type: 'CENTRAL_OFFICE',
      oltId: olt._id,
      location: { lat: 12.9352, lng: 77.6245, address: 'Eng Central Office' },
    });

    splitterNode = await FiberNode.create({
      tenantId: tenant._id,
      nodeCode: 'SPL-ENG-01',
      name: 'Primary 1:8 Splitter',
      type: 'PRIMARY_SPLITTER',
      upstreamNodeId: centralOfficeNode._id,
      location: { lat: 12.9360, lng: 77.6255, address: 'Splitter 1:8 Pole' },
    });

    fatNode = await FiberNode.create({
      tenantId: tenant._id,
      nodeCode: 'FAT-ENG-01',
      name: 'Pole FAT NAP-01',
      type: 'FAT_NAP_BOX',
      upstreamNodeId: splitterNode._id,
      location: { lat: 12.9370, lng: 77.6265, address: 'Pole FAT NAP-01' },
    });

    for (const [cableCode, from, to, lengthMeters] of [
      ['CAB-ENG-01', centralOfficeNode, splitterNode, 300],
      ['CAB-ENG-02', splitterNode, fatNode, 400],
    ] as const) {
      const ends = [from.location, to.location].map((l: any) => ({ lat: l.lat, lng: l.lng }));
      // The second cable is drawn from the far end, as people do
      await FiberSegment.create({
        tenantId: tenant._id, cableCode, name: cableCode, category: 'DISTRIBUTION', fromNodeId: from._id, toNodeId: to._id, lengthMeters,
        coordinates: cableCode === 'CAB-ENG-02' ? ends.reverse() : ends,
      });
    }

    device = await Device.create({
      tenantId: tenant._id,
      deviceIdStr: 'ONT-ENG-01',
      serialNumber: 'HWTC-ENG-01',
      macAddress: 'AA:11:22:99:88:77',
      status: 'online',
      currentRxPowerDbm: -20.8,
    });

    customer = await Customer.create({
      tenantId: tenant._id,
      accountNumber: 'ACC-FIBER-001',
      serviceId: 'SRV-FIBER-001',
      fullName: 'Fiber Budget Subscriber',
      phone: '+919988001122',
      address: { street: '1st Cross', area: 'Koramangala', city: 'Bengaluru', pincode: '560034' },
      fiberDropInfo: { fatBoxNodeId: fatNode._id, portNumber: 1, dropCableLengthMeters: 50 },
      assignedDeviceId: device._id,
      status: 'active',
    });
  });

  afterAll(async () => {
    await mongoose.disconnect();
  });

  it('Should calculate theoretical optical budget and compare against observed ONT RX power', async () => {
    const budget = await OpticalBudgetService.calculateCustomerOpticalBudget(tenant._id, customer._id);

    expect(budget.complete).toBe(true);
    expect(budget.fiberDistanceKm).toBe(0.75); // 300 + 400 m of cable and 50 m of drop
    expect(budget.splitterLossDb).toBe(10.5); // 1:8 splitter
    expect(budget.connectorSpliceLossDb).toBe(0.9); // three boxes and two connectors
    expect(budget.totalLossDb).toBeCloseTo(11.66, 1);
    expect(budget.observedRxPowerDbm).toBe(-20.8);
    // -20.8 dBm is far below the -8.7 dBm such a short path gives
    expect(budget.verdict).toBe('EXTRA_LOSS');
  });

  it('Should project OTDR fault distance along route with uncertainty radius', async () => {
    const projection = await OtdrLocalizationService.localizeFiberBreak({
      tenantId: tenant._id,
      startNodeId: centralOfficeNode._id,
      measuredDistanceMeters: 450,
    });

    expect(projection.measuredDistanceMeters).toBe(450);
    // 450 m = the first cable (300) and 150 of the 400 m of the second
    expect(projection.cable.code).toBe('CAB-ENG-02');
    expect(projection.projectedCoordinates.lat).toBeCloseTo(12.936 + 0.001 * (150 / 400), 5);
    expect(projection.projectedCoordinates.lng).toBeCloseTo(77.6255 + 0.001 * (150 / 400), 5);
    expect(projection.uncertaintyRadiusMeters).toBeGreaterThan(10);
    expect(projection.nearestAccessPoint.nodeCode).toBe('SPL-ENG-01');
  });

  it('Never invents a place when the cable is not on the map or the distance is too long', async () => {
    const at = { tenantId: tenant._id, startNodeId: centralOfficeNode._id };
    await expect(OtdrLocalizationService.localizeFiberBreak({ ...at, measuredDistanceMeters: 5000 })).rejects.toThrow(/recorded cables end/);
    await FiberSegment.updateOne({ cableCode: 'CAB-ENG-01', tenantId: tenant._id }, { $unset: { toNodeId: 1 } });
    await expect(OtdrLocalizationService.localizeFiberBreak({ ...at, measuredDistanceMeters: 100 })).rejects.toThrow(/Draw the cable/);
    await FiberSegment.updateOne({ cableCode: 'CAB-ENG-01', tenantId: tenant._id }, { $set: { toNodeId: splitterNode._id } });
  });

  it('TopologyValidationService should compute quality score and identify complete network integrity', async () => {
    const quality = await TopologyValidationService.evaluateTopologyQuality(tenant._id);

    expect(quality.totalNodes).toBeGreaterThanOrEqual(3);
    expect(quality.dataQualityScore).toBeGreaterThanOrEqual(90);
    expect(quality.grade).toBe('EXCELLENT');
  });
});
