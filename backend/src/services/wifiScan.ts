/**
 * Wi-Fi networks around a router, as the router itself heard them, and the channel that is least crowded there.
 * A value the router does not report stays null: nothing here is guessed.
 */
export interface NearbyNetwork {
  ssid: string | null;
  bssid: string | null;
  band: '2.4GHz' | '5GHz' | '6GHz' | null;
  channel: number | null;
  widthMhz: number | null;
  signalDbm: number | null;
  /** Some routers report 0-100 instead of dBm */
  signalPercent: number | null;
  security: string | null;
  own: boolean;
}
export interface ChannelAdvice {
  band: '2.4GHz' | '5GHz';
  networks: number;
  current: number | null;
  best: number;
  /** Only when a different channel is clearly quieter */
  change: boolean;
  /** How crowded each channel is, 0 = nobody there */
  crowding: Array<{ channel: number; load: number }>;
}

const number = (v: any): number | null => {
  if (v === undefined || v === null || String(v).trim() === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};
const mac = (v: any): string | null => {
  const hex = String(v || '').replace(/[^0-9a-f]/gi, '').toUpperCase();
  return hex.length === 12 && !/^0+$/.test(hex) ? hex.match(/../g)!.join(':') : null;
};

/** Addresses of the router's own Wi-Fi, so that it is not counted as a neighbour */
export function ownAddresses(raw: Record<string, any>): Set<string> {
  const own = new Set<string>();
  for (const [key, value] of Object.entries(raw || {})) {
    if (!/(?:WLANConfiguration\.\d+|WiFi\.(?:SSID|BSSID)\.\d+)\.(?:BSSID|MACAddress)$/i.test(key)) continue;
    const address = mac(value);
    if (address) own.add(address);
  }
  return own;
}

export function readNearby(values: Iterable<[string, any]>, root: string, own: Set<string> = new Set()): NearbyNetwork[] {
  const rows = new Map<string, Record<string, any>>();
  for (const [key, value] of values) {
    if (!key.startsWith(root)) continue;
    const m = key.slice(root.length).match(/^Result\.(\d+)\.(\w+)$/);
    if (m) rows.set(m[1], { ...rows.get(m[1]), [m[2].toLowerCase()]: value });
  }
  const found: NearbyNetwork[] = [];
  for (const row of rows.values()) {
    const ssid = String(row.ssid ?? '').trim().slice(0, 64) || null;
    const bssid = mac(row.bssid);
    if (!ssid && !bssid) continue;
    const channel = number(row.channel);
    const says = String(row.operatingfrequencyband || '');
    const band = /^6/.test(says) ? '6GHz' : /^5/.test(says) ? '5GHz' : /^2/.test(says) ? '2.4GHz' : !channel ? null : channel <= 14 ? '2.4GHz' : '5GHz';
    const signal = number(row.signalstrength ?? row.rssi);
    const width = String(row.operatingchannelbandwidth || '').match(/\d+/);
    found.push({
      ssid,
      bssid,
      band,
      channel: channel && channel > 0 ? channel : null,
      widthMhz: width ? Number(width[0]) : null,
      signalDbm: signal !== null && signal < 0 ? signal : null,
      signalPercent: signal !== null && signal > 0 && signal <= 100 ? signal : null,
      security: String(row.securitymodeenabled || '').trim().slice(0, 40) || null,
      own: Boolean(bssid && own.has(bssid)),
    });
  }
  return found;
}

const strength = (n: NearbyNetwork): number =>
  n.signalDbm !== null ? Math.max(1, Math.min(70, n.signalDbm + 100)) : n.signalPercent !== null ? Math.max(1, n.signalPercent * 0.7) : 25;

/** One pass misses weak networks, so passes are added up. The strongest reading of each network is kept. */
export function addPass(before: NearbyNetwork[], now: NearbyNetwork[]): NearbyNetwork[] {
  const all = new Map<string, NearbyNetwork>();
  for (const n of [...before, ...now]) {
    const key = n.bssid || `${n.ssid}|${n.band}|${n.channel}`;
    const old = all.get(key);
    if (!old || strength(n) >= strength(old)) all.set(key, n);
  }
  return [...all.values()].sort((a, b) => strength(b) - strength(a)).slice(0, 200);
}

/** 80 MHz groups of the 5 GHz band */
const group = (channel: number): number => (channel >= 149 ? 149 + Math.floor((channel - 149) / 16) * 16 : 36 + Math.floor((channel - 36) / 16) * 16);
/** Channels with radar rules (52-144) are left out: a router there can fall silent for a minute */
const CHOICES: Record<'2.4GHz' | '5GHz', number[]> = { '2.4GHz': [1, 6, 11], '5GHz': [36, 40, 44, 48, 149, 153, 157, 161] };

export function adviseChannel(networks: NearbyNetwork[], band: '2.4GHz' | '5GHz', current: number | null): ChannelAdvice | null {
  const others = networks.filter((n) => n.band === band && !n.own && n.channel);
  if (!others.length) return null;
  const load = (channel: number) =>
    Math.round(
      others.reduce((sum, n) => {
        const apart = Math.abs(n.channel! - channel);
        if (band === '5GHz') return sum + (apart === 0 ? strength(n) : group(n.channel!) === group(channel) ? strength(n) / 2 : 0);
        const reach = (n.widthMhz || 20) > 20 ? 7 : 5;
        return sum + (apart < reach ? (strength(n) * (reach - apart)) / reach : 0);
      }, 0)
    );
  const crowding = CHOICES[band].map((channel) => ({ channel, load: load(channel) }));
  const best = crowding.reduce((a, b) => (b.load < a.load ? b : a));
  const now = current && current > 0 ? current : null;
  // Moving disconnects every phone in the house for a moment, so a small gain is not worth it
  const change = now === null ? false : now !== best.channel && load(now) > best.load * 1.3 + 10;
  if (now && !crowding.some((c) => c.channel === now)) crowding.push({ channel: now, load: load(now) });
  return { band, networks: others.length, current: now, best: best.channel, change, crowding: crowding.sort((a, b) => a.channel - b.channel) };
}

export function scanReport(device: any, networks: NearbyNetwork[], passes: number) {
  const advice = (['2.4GHz', '5GHz'] as const)
    .filter((band) => band === '2.4GHz' || device.wifi5g?.ssid || device.wifi5g?.channel)
    .map((band) => adviseChannel(networks, band, Number(band === '5GHz' ? device.wifi5g?.channel : device.wifi24?.channel) || null))
    .filter(Boolean);
  return { at: new Date(), passes, networks, advice };
}

/** The saved report, with the router's own networks marked from what is known of it now. */
export const currentScan = (device: any) => {
  const scan = device?.wifiScan;
  if (!scan) return null;
  const own = ownAddresses(device.rawParameters);
  const networks = (scan.networks || []).map((n: any) => ({ ...n, own: n.own || (n.bssid && own.has(n.bssid)) }));
  return { ...scan, networks, advice: (scan.advice || []).map((a: any) => adviseChannel(networks, a.band, a.current)).filter(Boolean) };
};
