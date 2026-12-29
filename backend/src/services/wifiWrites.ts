type Write = [string, any, string];

/** A fixed channel only holds when the router's own channel choice is off; 0 hands the choice back to the router. */
export function channelWrites(raw: Record<string, any>, channelPath: string, channel: number): Write[] {
  const autoPath = channelPath.replace(/Channel$/, 'AutoChannelEnable');
  const hasAuto = Object.prototype.hasOwnProperty.call(raw || {}, autoPath);
  if (channel > 0) return [...(hasAuto ? ([[autoPath, false, 'xsd:boolean']] as Write[]) : []), [channelPath, channel, 'xsd:unsignedInt']];
  return hasAuto ? [[autoPath, true, 'xsd:boolean']] : [[channelPath, 0, 'xsd:unsignedInt']];
}

/** null when the router lists no setting for the channel width */
export function widthWrites(raw: Record<string, any>, channelPath: string, mhz: number): Write[] | null {
  const path = channelPath.replace(/Channel$/, 'OperatingChannelBandwidth');
  if (!Object.prototype.hasOwnProperty.call(raw || {}, path) || ![20, 40, 80, 160].includes(mhz)) return null;
  return [[path, `${mhz}MHz`, 'xsd:string']];
}

/** null when the router lists no setting for the security type */
export function securityWrites(raw: Record<string, any>, ssidPath: string, accessPoint: number | null, mode: string): Write[] | null {
  const kind = /open|none/i.test(mode) ? 'open' : /wpa3/i.test(mode) ? (/wpa2/i.test(mode) ? 'wpa2wpa3' : 'wpa3') : /mixed|wpa\s*\/\s*wpa2|wpa-wpa2|wpaand/i.test(mode) ? 'mixed' : /wpa2|11i/i.test(mode) ? 'wpa2' : null;
  if (!kind) return null;
  const has = (path: string) => Object.prototype.hasOwnProperty.call(raw || {}, path);
  if (accessPoint !== null) {
    const path = `Device.WiFi.AccessPoint.${accessPoint}.Security.ModeEnabled`;
    const value = { open: 'None', wpa2: 'WPA2-Personal', mixed: 'WPA-WPA2-Personal', wpa3: 'WPA3-Personal', wpa2wpa3: 'WPA3-Personal-Transition' }[kind];
    return has(path) ? [[path, value, 'xsd:string']] : null;
  }
  const path = ssidPath.replace(/SSID$/, 'BeaconType');
  const value = ({ open: 'None', wpa2: '11i', mixed: 'WPAand11i' } as Record<string, string>)[kind];
  return has(path) && value ? [[path, value, 'xsd:string']] : null;
}
