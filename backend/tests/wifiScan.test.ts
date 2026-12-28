import { beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import mongoose from 'mongoose';
import { app } from '../src/index.js';
import { generateToken } from '../src/middleware/auth.js';
import { Tenant } from '../src/models/Tenant.js';
import { User } from '../src/models/User.js';
import { Device } from '../src/models/Device.js';
import { DeviceCommand } from '../src/models/DeviceCommand.js';
import { addPass, adviseChannel, readNearby, type NearbyNetwork } from '../src/services/wifiScan.js';
import { FakeRouter, tr098 } from './helpers/fakeRouter.js';

const WLAN = 'InternetGatewayDevice.LANDevice.1.WLANConfiguration.1.';
const net = (over: Partial<NearbyNetwork>): NearbyNetwork => ({ ssid: 'n', bssid: null, band: '2.4GHz', channel: 1, widthMhz: 20, signalDbm: -60, signalPercent: null, security: null, own: false, ...over });

describe('Reading a scan and advising a channel', () => {
  it('shows what the router reported and nothing it did not', () => {
    const root = 'Device.WiFi.NeighboringWiFiDiagnostic.';
    const list = readNearby(
      Object.entries({
        [`${root}Result.1.SSID`]: 'Shop', [`${root}Result.1.BSSID`]: 'aa-bb-cc-00-11-22', [`${root}Result.1.Channel`]: '44', [`${root}Result.1.SignalStrength`]: '-71',
        [`${root}Result.2.SSID`]: '', [`${root}Result.2.BSSID`]: 'AA:BB:CC:00:11:33', [`${root}Result.2.Channel`]: '6', [`${root}Result.2.SignalStrength`]: '40',
        [`${root}Result.3.SSID`]: '', [`${root}Result.3.BSSID`]: '',
      }),
      root,
      new Set(['AA:BB:CC:00:11:33'])
    );
    expect(list).toHaveLength(2);
    expect(list[0]).toEqual({ ssid: 'Shop', bssid: 'AA:BB:CC:00:11:22', band: '5GHz', channel: 44, widthMhz: null, signalDbm: -71, signalPercent: null, security: null, own: false });
    expect(list[1]).toMatchObject({ ssid: null, signalDbm: null, signalPercent: 40, own: true });
  });

  it('adds up passes and keeps the strongest reading', () => {
    const all = addPass([net({ bssid: 'A', signalDbm: -80 })], [net({ bssid: 'A', signalDbm: -60 }), net({ bssid: 'B', signalDbm: -90 })]);
    expect(all.map((n) => [n.bssid, n.signalDbm])).toEqual([['A', -60], ['B', -90]]);
  });

  it('moves only when another channel is clearly quieter', () => {
    const crowded = [net({ channel: 1 }), net({ channel: 1 }), net({ channel: 6, signalDbm: -50 })];
    expect(adviseChannel(crowded, '2.4GHz', 1)).toMatchObject({ best: 11, change: true, networks: 3 });
    expect(adviseChannel(crowded, '2.4GHz', 11)).toMatchObject({ best: 11, change: false });
    expect(adviseChannel(crowded, '2.4GHz', null)!.change).toBe(false);
    expect(adviseChannel([net({ channel: 1, signalDbm: -98 })], '2.4GHz', 1)!.change).toBe(false);
    expect(adviseChannel([net({ own: true })], '2.4GHz', 1)).toBeNull();
    expect(adviseChannel([net({ band: '5GHz', channel: 36, widthMhz: 80, signalDbm: -50 })], '5GHz', 36)).toMatchObject({ best: 149, change: true });
  });
});

describe('Scan on a simulated router', () => {
  let router: FakeRouter;
  let token = '';
  let otherToken = '';
  let id = '';
  const call = (method: 'get' | 'post' | 'put', path: string, as = token) => request(app)[method](`/api/v1/operator${path}`).set('Authorization', `Bearer ${as}`);
  const setUp = async (scanRoot: string, extra: Record<string, string> = {}) => {
    router = new FakeRouter(app, 'scanisp', 'SCAN00000001', tr098({ ...(scanRoot ? { [`${scanRoot}DiagnosticsState`]: 'None' } : {}), ...extra }));
    for (let i = 0; i < 3; i++) await router.connect();
  };

  beforeEach(async () => {
    await mongoose.connection.asPromise();
    await Promise.all([Tenant, User, Device, DeviceCommand].map((m: any) => m.deleteMany({})));
    const make = async (slug: string) => {
      const tenant: any = await Tenant.create({ name: slug, slug, subdomain: `${slug}.t.test`, operatorKey: `k-${slug}`, status: 'active', owner: { name: 'O', email: `o@${slug}.test`, phone: '+919811111111' } } as any);
      const user = await User.create({ tenantId: tenant._id, email: `a@${slug}.test`, phone: '+919800000001', fullName: 'A', role: 'operator_admin', status: 'active' } as any);
      return { tenant, token: generateToken({ userId: String(user._id), email: user.email, role: 'operator_admin', tenantId: String(tenant._id), permissions: [] }) };
    };
    const one = await make('scanisp');
    token = one.token;
    otherToken = (await make('otherisp')).token;
    const device = await Device.create({ tenantId: one.tenant._id, deviceIdStr: 'd-scan', serialNumber: 'SCAN00000001', manufacturer: 'SYROTECH', modelName: 'SY-GPON-2010', status: 'online' } as any);
    id = String(device._id);
  });

  const runScan = async () => {
    const start = await call('post', `/devices/${id}/diagnostics/run`).send({ type: 'wifi_survey' });
    expect(start.body.test).toMatchObject({ state: 'waiting' });
    const look = async () => (await call('get', `/devices/${id}/diagnostics/${start.body.test.id}`)).body.test;
    for (let i = 0; i < 12 && ['waiting', 'running'].includes((await look()).state); i++) await router.connect('6 CONNECTION REQUEST');
    return look();
  };

  it('listens three times, saves the report and changes to the quiet channel', async () => {
    const root = 'InternetGatewayDevice.LANDevice.1.WiFi.NeighboringWiFiDiagnostic.';
    await setUp(root, { [`${WLAN}AutoChannelEnable`]: '1', [`${WLAN}BSSID`]: '02:00:00:00:00:01' });
    let pass = 0;
    router.onDiagnostic = (at) => {
      pass++;
      const row = (n: number, ssid: string, bssid: string, channel: string, dbm: string) =>
        Object.assign(router.values, { [`${at}Result.${n}.SSID`]: ssid, [`${at}Result.${n}.BSSID`]: bssid, [`${at}Result.${n}.Channel`]: channel, [`${at}Result.${n}.SignalStrength`]: dbm });
      row(1, 'Neighbour A', '02:00:00:00:00:0A', '6', '-45');
      row(2, 'HomeNet', '02:00:00:00:00:01', '6', '-10');
      if (pass === 2) row(3, 'Far shop', '02:00:00:00:00:0B', '1', '-88');
    };
    await Device.updateOne({ _id: id }, { lastParameterSyncAt: new Date(Date.now() - 300_000) });
    await router.connect();
    const done = await runScan();
    expect(done).toMatchObject({ state: 'done', passes: 3, result: { success: true, rawOutput: 'Wi-Fi networks found nearby: 2' } });
    expect(pass).toBe(3);

    const saved = (await call('get', `/devices/${id}/wifi-scan`)).body.scan;
    expect(saved.networks.map((n: any) => [n.ssid, n.own])).toEqual([['HomeNet', true], ['Neighbour A', false], ['Far shop', false]]);
    expect(saved.advice[0]).toMatchObject({ band: '2.4GHz', current: 6, best: 11, change: true });
    expect((await call('get', `/devices/${id}/wifi-scan`, otherToken)).status).toBe(404);

    // The router was choosing channels by itself: that must be off, or the new channel does not stay
    expect((await call('put', `/devices/${id}/configuration`).send({ wifi24: { channel: 11 } })).body.success).toBe(true);
    for (let i = 0; i < 2; i++) await router.connect();
    expect([router.values[`${WLAN}Channel`], router.values[`${WLAN}AutoChannelEnable`]]).toEqual(['11', 'false']);
  });

  it('finds the scan where the router keeps it, and says so plainly when it has none', async () => {
    await setUp('InternetGatewayDevice.WiFi.NeighboringWiFiDiagnostic.');
    // Not in the list the router gave at first
    await Device.updateOne({ _id: id }, { $set: { rawParameters: { 'InternetGatewayDevice.DeviceInfo.UpTime': '1' } } });
    router.onDiagnostic = (at) => Object.assign(router.values, { [`${at}Result.1.SSID`]: 'X', [`${at}Result.1.BSSID`]: '02:00:00:00:00:0C', [`${at}Result.1.Channel`]: '1' });
    expect(await runScan()).toMatchObject({ state: 'done', result: { success: true } });

    await Device.deleteMany({ _id: { $ne: id } });
    for (const key of Object.keys(router.values)) if (/Neighboring/.test(key)) delete router.values[key];
    await Device.updateOne({ _id: id }, { $set: { rawParameters: { 'InternetGatewayDevice.DeviceInfo.UpTime': '1' } } });
    const none = await runScan();
    expect(none.state).toBe('failed');
    expect(none.message).toMatch(/cannot scan for nearby Wi-Fi/);
  });

  it('does not claim a width or security change the router has no setting for', async () => {
    await setUp('');
    const width = await call('put', `/devices/${id}/configuration`).send({ wifi24: { bandwidthMhz: 40 } });
    expect(width.status).toBe(422);
    expect(width.body.error).toMatch(/channel width/);
    expect((await call('put', `/devices/${id}/configuration`).send({ wifi24: { securityMode: 'WPA/WPA2 Mixed' } })).body.success).toBe(true);
    for (let i = 0; i < 2; i++) await router.connect();
    expect(router.values[`${WLAN}BeaconType`]).toBe('WPAand11i');
  });
});
