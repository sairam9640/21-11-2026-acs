import { describe, expect, it } from 'vitest';
import { extraSpeedServers } from '../src/routes/speedtestRoutes.js';

describe('Speed test servers', () => {
  it('reads names and addresses, and leaves out what is not one', () => {
    expect(extraSpeedServers('Hyderabad=https://speed.example.in/x, Office = http://10.0.0.5:8080')).toEqual([
      { name: 'Hyderabad', url: 'https://speed.example.in' },
      { name: 'Office', url: 'http://10.0.0.5:8080' },
    ]);
    expect(extraSpeedServers('')).toEqual([]);
    expect(extraSpeedServers('nothing, =https://a.in, Bad=not a link, Script=javascript:alert(1)')).toEqual([]);
  });
});
