import { beforeEach, describe, expect, it } from 'vitest';
import mongoose from 'mongoose';
import { buildTr069WanParams } from '../src/routes/operatorRoutes.js';
import { readRouterVlan } from '../src/services/wanVlan.js';
import { buildDynamicTr098WanParams } from '../src/services/tr098WanDiscoveryService.js';

const DEV = 'InternetGatewayDevice.WANDevice.1.WANConnectionDevice.';
const ppp = (slot: number) => `${DEV}${slot}.WANPPPConnection.1`;
const base = (slot: number, extra: Record<string, any>) => ({
  [`${ppp(slot)}.Enable`]: '1', [`${ppp(slot)}.Username`]: 'u@isp', [`${ppp(slot)}.Password`]: '', [`${ppp(slot)}.NATEnabled`]: '1',
  [`${ppp(slot)}.Name`]: 'INTERNET', ...extra,
});
const profile = (path: string, over: any) => ({ name: 'INTERNET', connectionType: 'PPPoE', linkMode: 'PPP', serviceType: 'INTERNET', cpeObjectPath: `${path}.`, pppoeUsername: 'u@isp', ...over });

/** Applies the change to the router's values and reads the VLAN back, as the real flow does. */
async function change(raw: Record<string, any>, path: string, over: any) {
  const device = { serialNumber: 'X', manufacturer: '', modelName: '', rawParameters: raw };
  const params = path.startsWith('Device.')
    ? await buildTr069WanParams(profile(path, over), device)
    : (await buildDynamicTr098WanParams(profile(path, over), device, raw)).params;
  const after = { ...raw, ...Object.fromEntries(params.map(([n, v]) => [n, String(v)])) };
  return { params: Object.fromEntries(params.map(([n, v]) => [n, v])), vlan: readRouterVlan(path, after) };
}

const brands: Record<string, (slot: number) => Record<string, any>> = {
  Huawei: (s) => ({ [`${ppp(s)}.X_HW_VLAN`]: '200' }),
  ZTE: (s) => ({ [`${ppp(s)}.X_ZTE-COM_VLANID`]: '200', [`${ppp(s)}.X_ZTE-COM_VLANEnable`]: '1' }),
  'ZTE without a switch': (s) => ({ [`${ppp(s)}.X_ZTE-COM_VLANID`]: '200' }),
  Broadcom: (s) => ({ [`${ppp(s)}.X_BROADCOM_COM_VlanMuxID`]: '200' }),
  'CT-COM GPON': (s) => ({ [`${DEV}${s}.X_CT-COM_WANGponLinkConfig.Mode`]: '1', [`${DEV}${s}.X_CT-COM_WANGponLinkConfig.VLANIDMark`]: '200' }),
  'CT_COM GPON': (s) => ({ [`${DEV}${s}.X_CT_COM_WANGponLinkConfig.Mode`]: '1', [`${DEV}${s}.X_CT_COM_WANGponLinkConfig.VLANIDMark`]: '200' }),
  'CT-COM EPON': (s) => ({ [`${DEV}${s}.X_CT-COM_WANEponLinkConfig.Mode`]: '1', [`${DEV}${s}.X_CT-COM_WANEponLinkConfig.VLANIDMark`]: '200' }),
};

describe('VLAN on each router family', () => {
  beforeEach(() => mongoose.connection.asPromise());

  for (const [name, vlan] of Object.entries(brands)) {
    it(`${name}: reads, changes and removes the VLAN with the router's own setting names`, async () => {
      const raw = base(2, vlan(2));
      expect(readRouterVlan(ppp(2), raw)).toMatchObject({ vlanId: 200, mode: 'TAG' });
      const tagged = await change(raw, ppp(2), { vlanMode: 'TAG', vlanEnabled: true, vlanId: 345 });
      expect(tagged.vlan).toMatchObject({ vlanId: 345, mode: 'TAG' });
      for (const n of Object.keys(tagged.params).filter((k) => /vlan|LinkConfig/i.test(k))) expect(raw).toHaveProperty([n]);
      const removed = await change(raw, ppp(2), { vlanMode: 'UNTAG', vlanEnabled: false });
      expect(removed.vlan.mode).toBe('UNTAG');
      for (const n of Object.keys(removed.params).filter((k) => /vlan|LinkConfig/i.test(k))) expect(raw).toHaveProperty([n]);
    });

    it(`${name}: a connection that was just created also gets its VLAN`, async () => {
      const made = await change(base(1, vlan(1)), ppp(3), { vlanMode: 'TAG', vlanEnabled: true, vlanId: 410 });
      expect(made.vlan).toMatchObject({ vlanId: 410, mode: 'TAG' });
    });
  }

  it('TR-181: changes and removes the VLAN without touching the management connection', async () => {
    const raw: Record<string, any> = {
      'Device.PPP.Interface.1.Username': 'u@isp', 'Device.PPP.Interface.1.LowerLayers': 'Device.Ethernet.VLANTermination.2',
      'Device.IP.Interface.1.LowerLayers': 'Device.Ethernet.VLANTermination.1', 'Device.IP.Interface.2.LowerLayers': 'Device.PPP.Interface.1',
      'Device.Ethernet.VLANTermination.1.VLANID': '50', 'Device.Ethernet.VLANTermination.1.LowerLayers': 'Device.Ethernet.Link.1',
      'Device.Ethernet.VLANTermination.2.VLANID': '200', 'Device.Ethernet.VLANTermination.2.LowerLayers': 'Device.Ethernet.Link.1',
    };
    const path = 'Device.PPP.Interface.1';
    const tagged = await change(raw, path, { vlanMode: 'TAG', vlanId: 345 });
    expect(tagged.vlan).toMatchObject({ vlanId: 345, mode: 'TAG' });
    const removed = await change(raw, path, { vlanMode: 'UNTAG' });
    expect(removed.params['Device.PPP.Interface.1.LowerLayers']).toBe('Device.Ethernet.Link.1');
    expect(removed.vlan.mode).not.toBe('TAG');
    const onlyMgmt = { ...raw, 'Device.PPP.Interface.1.LowerLayers': 'Device.Ethernet.Link.1' } as Record<string, any>;
    delete onlyMgmt['Device.Ethernet.VLANTermination.2.VLANID'];
    delete onlyMgmt['Device.Ethernet.VLANTermination.2.LowerLayers'];
    const kept = await change(onlyMgmt, path, { vlanMode: 'TAG', vlanId: 345 });
    expect(Object.keys(kept.params).some((k) => k.includes('VLANTermination.1'))).toBe(false);
  });

  it('sends no VLAN setting when the VLAN is not known', async () => {
    for (const vlan of Object.values(brands)) {
      const { params } = await change(base(2, vlan(2)), ppp(2), {});
      expect(Object.keys(params).filter((k) => /vlan|LinkConfig/i.test(k))).toEqual([]);
    }
  });
});
