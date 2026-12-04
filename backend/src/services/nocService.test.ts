import { describe, it, expect } from 'vitest';
import { isCommandSafe } from './oltCollectorService.js';
import {
  BUILTIN_VENDOR_PROFILES,
  DEFAULT_EPON_THRESHOLDS,
  DEFAULT_GPON_THRESHOLDS,
} from './nocService.js';
import { SnmpTarget } from '../models/SnmpTarget.js';

describe('TEEVRA NOC Service Safety & Thresholds', () => {
  it('enforces strictly read-only SSH CLI allowlist', () => {
    expect(isCommandSafe('show onu info epon 0/1')).toBe(true);
    expect(isCommandSafe('display ont optical-info 0 all')).toBe(true);
    expect(isCommandSafe('configure terminal')).toBe(false);
    expect(isCommandSafe('reboot')).toBe(false);
    expect(isCommandSafe('show running-config && shutdown')).toBe(false);
    expect(isCommandSafe('delete ont 1')).toBe(false);
  });

  it('defines calibrated non-simulated EPON and GPON threshold defaults', () => {
    expect(DEFAULT_EPON_THRESHOLDS.normalMinDbm).toBeLessThan(DEFAULT_EPON_THRESHOLDS.overpowerMaxDbm);
    expect(DEFAULT_GPON_THRESHOLDS.criticalMaxDbm).toBeLessThan(DEFAULT_GPON_THRESHOLDS.normalMinDbm);
    expect(BUILTIN_VENDOR_PROFILES.length).toBeGreaterThanOrEqual(6);
  });

  it('masks SNMP communities, v3 secrets, and SSH passwords from JSON serialization', () => {
    const doc = new SnmpTarget({
      tenantId: '507f1f77bcf86cd799439011',
      name: 'VSOL-CORE-01',
      vendor: 'VSOL',
      oltType: 'EPON',
      ipAddress: '10.10.10.2',
      readOnlyCommunity: 'secret-comm',
      v3AuthKey: 'secret-auth',
      v3PrivKey: 'secret-priv',
      sshEnabled: true,
      sshUsername: 'noc_ro',
      sshPassword: 'ssh-secret-password',
      sshEnablePassword: 'enable-secret',
    });

    const serialized = doc.toJSON() as Record<string, any>;
    expect(serialized.readOnlyCommunity).toBeUndefined();
    expect(serialized.v3AuthKey).toBeUndefined();
    expect(serialized.v3PrivKey).toBeUndefined();
    expect(serialized.sshPassword).toBeUndefined();
    expect(serialized.sshEnablePassword).toBeUndefined();
    expect(serialized.sshPasswordConfigured).toBe(true);
  });
});
