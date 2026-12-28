import { CwmpVendorProfiles } from './cwmpVendorProfiles.js';

/** A second Wi-Fi name (guest Wi-Fi). Only a name the router already has and does not use can be taken. */
export type Slot = { instance: number; band: '2.4GHz' | '5GHz'; ssid: string; enabled: boolean; base: string };

const on = (v: unknown) => /^(1|true)$/i.test(String(v));
const isSlot = /^(InternetGatewayDevice\.LANDevice\.1\.WLANConfiguration|Device\.WiFi\.SSID)\.(\d+)\.SSID$/;

export function wifiSlots(raw: Record<string, any>): Slot[] {
  return Object.keys(raw || {})
    .flatMap((key) => {
      const m = key.match(isSlot);
      if (!m || !(`${m[1]}.${m[2]}.Enable` in raw)) return [];
      const instance = Number(m[2]);
      const ssid = String(raw[key] || '');
      return [{ instance, ssid, band: CwmpVendorProfiles.determineWifiBand(raw, instance, ssid) === '5GHz' ? '5GHz' : '2.4GHz', enabled: on(raw[`${m[1]}.${m[2]}.Enable`]), base: `${m[1]}.${m[2]}.` } as Slot];
    })
    .sort((a, b) => a.instance - b.instance);
}

/** A name that is switched off, never the first one of a band: that is the customer's own Wi-Fi */
export const freeSlot = (raw: Record<string, any>, band: string): Slot | undefined =>
  wifiSlots(raw).filter((s) => s.band === band).slice(1).find((s) => !s.enabled);

export function slotWrites(raw: Record<string, any>, slot: Slot, ssid: string, password: string): [string, any, string][] {
  const writes: [string, any, string][] = [[`${slot.base}SSID`, ssid, 'xsd:string']];
  if (slot.base.startsWith('Device.')) {
    const ap = `Device.WiFi.AccessPoint.${CwmpVendorProfiles.resolveTr181AccessPointIndex(raw, slot.instance)}.`;
    writes.push([`${ap}Security.ModeEnabled`, 'WPA2-Personal', 'xsd:string'], [`${ap}Security.KeyPassphrase`, password, 'xsd:string']);
    if (`${ap}Enable` in raw) writes.push([`${ap}Enable`, true, 'xsd:boolean']);
  } else {
    const key = Object.keys(raw).find((k) => k.startsWith(slot.base) && /(?:PreSharedKey\.1\.KeyPassphrase|\.KeyPassphrase|PreSharedKey\.1\.PreSharedKey)$/.test(k)) || `${slot.base}PreSharedKey.1.KeyPassphrase`;
    writes.push([`${slot.base}BeaconType`, '11i', 'xsd:string'], [key, password, 'xsd:string']);
  }
  writes.push([`${slot.base}Enable`, true, 'xsd:boolean']);
  return writes;
}
