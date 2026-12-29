import { afterEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import { cwmpApp } from '../src/index.js';
import { classifyTrap } from '../src/services/snmpService.js';

const LINK_DOWN = '1.3.6.1.6.3.1.1.5.3';
const LINK_UP = '1.3.6.1.6.3.1.1.5.4';

describe('CWMP authentication', () => {
  const previous = process.env.CWMP_REQUIRE_AUTH;
  afterEach(() => {
    if (previous === undefined) delete process.env.CWMP_REQUIRE_AUTH;
    else process.env.CWMP_REQUIRE_AUTH = previous;
  });

  it('does not let a Bearer header skip the digest challenge', async () => {
    process.env.CWMP_REQUIRE_AUTH = 'true';
    const res = await request(cwmpApp)
      .post('/tr069/any')
      .set('Content-Type', 'text/xml')
      .set('Authorization', 'Bearer anything')
      .send('');
    expect(res.status).toBe(401);
    expect(res.headers['www-authenticate']).toMatch(/^Digest /);
  });
});

describe('SNMP trap classification', () => {
  it('uses the trap identity before the text', () => {
    expect(classifyTrap(LINK_UP, { a: 'port was down' })).toBe('LINK_UP');
    expect(classifyTrap(LINK_DOWN, {})).toBe('LINK_DOWN');
    expect(classifyTrap('', {}, 2)).toBe('LINK_DOWN');
  });

  it('recognises vendor messages', () => {
    expect(classifyTrap('1.3.6.1.4.1.1', { a: 'ONU 3 Dying Gasp' })).toBe('DYING_GASP');
    expect(classifyTrap('1.3.6.1.4.1.1', { a: 'PON 0/1 LOS' })).toBe('PON_LOS');
  });

  it('does not raise a fibre alarm for unrelated traps', () => {
    expect(classifyTrap('1.3.6.1.6.3.1.1.5.1', { a: 'cold start' })).toBeNull();
    expect(classifyTrap('1.3.6.1.6.3.1.1.5.5', { a: 'authentication failure' })).toBeNull();
  });
});
