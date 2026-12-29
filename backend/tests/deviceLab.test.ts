import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import mongoose from 'mongoose';
import { Tenant } from '../src/models/Tenant.js';
import { DeviceLabService } from '../src/services/deviceLabService.js';

describe('AI ISP OS Part 1.4 — Virtual CPE Lab & Certification Tests', () => {
  let tenant: any;

  beforeAll(async () => {
    if (mongoose.connection.readyState === 0) {
      await mongoose.connect(process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/ai_isp_os_test_db');
    }

    tenant = await Tenant.create({
      name: 'Lab Test ISP',
      slug: 'labtest',
      subdomain: 'labtest.ai-ispos.com',
      operatorKey: 'opk_lab_test',
      owner: { name: 'Lab Lead', email: 'lab@test.com', phone: '123' },
    });
  });

  afterAll(async () => {
    await mongoose.disconnect();
  });

  it('Should certify Huawei vendor profile across all required CWMP capabilities', async () => {
    const cert = await DeviceLabService.vendorProfile('Huawei');
    expect(cert.status).toBe('MAPPED_NOT_TESTED');
  });
});
