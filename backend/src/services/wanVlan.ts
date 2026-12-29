/**
 * One place that decides which VLAN a router WAN connection uses.
 *
 * Every vendor puts the VLAN somewhere else, and the same question used to be answered by five
 * slightly different lists, so a VLAN could show on one screen and be missing on another.
 */
export type VlanMode = 'TAG' | 'UNTAG' | 'UNKNOWN';

export interface RouterVlan {
  /** 1-4094, or undefined when the router reports untagged or reports nothing. */
  vlanId?: number;
  mode: VlanMode;
  /** True only when the router itself gave a VLAN value or a VLAN mode for this connection. */
  reported: boolean;
  /** The parameter the answer came from. */
  sourcePath?: string;
}

type ValueSource = Map<string, any> | Record<string, any>;

const VLAN_ID_LEAF = /^(?:X_.+_)?(?:VLAN_?ID(?:_?Mark)?|VlanMuxID|VLAN|VID)$/i;
const VLAN_SWITCH_LEAF = /^(?:X_.+_)?VLAN_?(?:Enabled?|MuxEnabled?|Mode)$/i;
const LINK_CONFIG = /^X_[^.]*LinkConfig\.([^.]+)$/i;

/** Parameter names that carry a VLAN number or a tag/untag switch. */
export function isVlanParameter(path: string): boolean {
  if (/multicast|802_1p/i.test(path)) return false;
  const leaf = path.split('.').pop() || '';
  return (
    VLAN_ID_LEAF.test(leaf) ||
    VLAN_SWITCH_LEAF.test(leaf) ||
    /LinkConfig\.Mode$/i.test(path) ||
    /^Device\.Ethernet\.VLANTermination\.\d+\./i.test(path)
  );
}

export function isValidVlanId(value: unknown): boolean {
  const n = Number(value);
  return Number.isInteger(n) && n >= 1 && n <= 4094;
}

/** WANConnectionDevice.7.WANPPPConnection.1.X and WANConnectionDevice.2.WANPPPConnection.1.X have the same shape. */
export function parameterShape(path: string): string {
  return path.replace(/\.\d+(?=\.)/g, '.N').toLowerCase();
}

/** Whether the router has shown this parameter on this connection or on any sibling connection. */
export function isShapeKnown(knownKeys: Iterable<string>, path: string): boolean {
  const wanted = parameterShape(path);
  for (const k of knownKeys) if (parameterShape(k) === wanted) return true;
  return false;
}

function toLookup(sources: ValueSource[]): Map<string, any> {
  const merged = new Map<string, any>();
  // Earlier sources win (live answer first, stored copy second).
  for (let i = sources.length - 1; i >= 0; i--) {
    const s = sources[i];
    if (!s) continue;
    const entries = s instanceof Map ? s.entries() : Object.entries(s);
    for (const [k, v] of entries) {
      if (v !== undefined && v !== null && String(v).trim() !== '') merged.set(k, v);
    }
  }
  return merged;
}

/**
 * Vendors disagree on LinkConfig.Mode: on some routers 1 means tagged, on others 2 does. The router's own tagged
 * connections settle it, because their name carries the VLAN ("2_INTERNET_R_VID_200").
 */
export function linkModeCodes(source: ValueSource): { tag?: string; untag?: string } {
  const values = toLookup([source]);
  const found: { tag?: string; untag?: string } = {};
  for (const [key, value] of values) {
    const m = key.match(/^(.*\.WANConnectionDevice\.\d+)\.(X_[^.]*LinkConfig)\.Mode$/i);
    if (!m) continue;
    const id = Number(values.get(`${m[1]}.${m[2]}.VLANIDMark`));
    const names = [...values].filter(([k]) => k.startsWith(`${m[1]}.WAN`) && k.endsWith('.Name')).map(([, v]) => String(v));
    if (isValidVlanId(id) && names.some((n) => new RegExp(`VID_${id}(?!\\d)`, 'i').test(n))) found.tag = String(value).trim();
    else if (!isValidVlanId(id)) found.untag = String(value).trim();
  }
  if (found.tag === found.untag) delete found.untag;
  return found;
}

function readSwitch(value: any): 'on' | 'off' | undefined {
  const v = String(value).trim().toLowerCase();
  if (/^(?:1|true|tag|tagged|enabled?)$/.test(v)) return 'on';
  if (/^(?:0|2|false|untag|untagged|transparent|disabled?)$/.test(v)) return 'off';
  return undefined;
}

/**
 * @param prefix e.g. InternetGatewayDevice.WANDevice.1.WANConnectionDevice.2.WANPPPConnection.1 or Device.PPP.Interface.1
 */
export function readRouterVlan(prefix: string, ...sources: ValueSource[]): RouterVlan {
  const conn = prefix.replace(/\.$/, '');
  const values = toLookup(sources);
  const ids: Array<{ path: string; id: number; rank: number }> = [];
  let sawId: string | undefined;
  let sw: { path: string; state: 'on' | 'off' } | undefined;

  const addId = (path: string, value: any, rank: number) => {
    sawId = sawId || path;
    const n = parseInt(String(value), 10);
    if (isValidVlanId(n)) ids.push({ path, id: n, rank });
  };

  if (/^Device\./i.test(conn)) {
    // TR-181: follow LowerLayers down to the VLANTermination this connection really sits on.
    const terminations = new Set<string>();
    const seen = new Set<string>();
    let layer = [conn];
    for (let hop = 0; hop < 5 && layer.length > 0; hop++) {
      const next: string[] = [];
      for (const obj of layer) {
        if (seen.has(obj)) continue;
        seen.add(obj);
        if (/^Device\.Ethernet\.VLANTermination\.\d+$/i.test(obj)) {
          terminations.add(obj);
          continue;
        }
        const lower = values.get(`${obj}.LowerLayers`);
        if (lower) next.push(...String(lower).split(',').map((s) => s.trim().replace(/\.$/, '')).filter(Boolean));
      }
      layer = next;
    }
    if (terminations.size === 0 && !values.has(`${conn}.LowerLayers`)) {
      // Router did not say how the layers are linked: only safe when there is exactly one of each.
      const all = new Set<string>();
      const conns = new Set<string>();
      for (const k of values.keys()) {
        const t = k.match(/^(Device\.Ethernet\.VLANTermination\.\d+)\./i);
        if (t) all.add(t[1]);
        const c = k.match(/^(Device\.PPP\.Interface\.\d+)\./i);
        if (c) conns.add(c[1]);
      }
      if (all.size === 1 && conns.size <= 1) terminations.add([...all][0]);
    }
    for (const t of terminations) {
      const id = values.get(`${t}.VLANID`);
      if (id !== undefined) addId(`${t}.VLANID`, id, 0);
      const en = values.get(`${t}.Enable`);
      if (en !== undefined && readSwitch(en) === 'off') sw = { path: `${t}.Enable`, state: 'off' };
    }
  } else {
    const tagCode = linkModeCodes(Object.fromEntries(values)).tag;
    // Without proof of what the number means, a VLAN number on the connection counts as tagged.
    const linkState = (v: any) => (tagCode === undefined ? undefined : String(v).trim() === tagCode ? 'on' : 'off');
    const slot = (conn.match(/^(.*\.WANConnectionDevice\.\d+)\./i) || [])[1];
    const links = new Map<string, { id?: [string, any]; state?: 'on' | 'off'; modePath?: string }>();
    for (const [k, v] of values) {
      if (/multicast|802_1p/i.test(k)) continue;
      if (k.startsWith(`${conn}.`)) {
        const leaf = k.slice(conn.length + 1);
        if (leaf.includes('.')) continue;
        if (VLAN_ID_LEAF.test(leaf)) addId(k, v, 0);
        else if (VLAN_SWITCH_LEAF.test(leaf)) {
          const state = readSwitch(v);
          if (state) sw = { path: k, state };
        }
      } else if (slot && k.startsWith(`${slot}.`)) {
        const rest = k.slice(slot.length + 1);
        const link = rest.match(LINK_CONFIG);
        if (link) {
          const obj = rest.split('.')[0];
          const entry = links.get(obj) || {};
          if (VLAN_ID_LEAF.test(link[1])) entry.id = [k, v];
          else if (/^Mode$/i.test(link[1])) {
            entry.state = linkState(v);
            entry.modePath = k;
          }
          links.set(obj, entry);
        } else if (!rest.includes('.') && VLAN_ID_LEAF.test(rest)) {
          addId(k, v, 2);
        }
      }
    }
    for (const link of links.values()) {
      if (link.id) addId(link.id[0], link.id[1], link.state === 'on' ? 1 : link.state === 'off' ? 9 : 1.5);
      if (link.state && link.modePath && (!sw || (sw.state === 'off' && link.state === 'on'))) {
        sw = { path: link.modePath, state: link.state };
      }
    }
  }

  ids.sort((a, b) => a.rank - b.rank);
  if (sw?.state === 'off') {
    return { mode: 'UNTAG', reported: true, sourcePath: sw.path };
  }
  if (ids.length > 0) return { vlanId: ids[0].id, mode: 'TAG', reported: true, sourcePath: ids[0].path };
  // 0, -1, 4095 and 4096 are how routers say "no VLAN".
  if (sawId) return { mode: 'UNTAG', reported: true, sourcePath: sawId };
  const fromName = String(values.get(`${conn}.Name`) || '').match(/VID_(\d+)/i);
  if (fromName && isValidVlanId(fromName[1])) {
    return { vlanId: Number(fromName[1]), mode: 'TAG', reported: true, sourcePath: `${conn}.Name` };
  }
  return { mode: 'UNKNOWN', reported: false };
}

/** The stored connection that is the same one the router just described. A different router path is never a match. */
export function findSameWanConnection(profiles: any[], incoming: any): any | undefined {
  const list = Array.isArray(profiles) ? profiles : [];
  const clean = (p: any) => String(p || '').replace(/\.$/, '');
  const path = clean(incoming?.cpeObjectPath);
  if (path) {
    const exact = list.find((p) => clean(p?.cpeObjectPath) === path);
    if (exact) return exact;
  }
  const unplaced = path ? list.filter((p) => !clean(p?.cpeObjectPath)) : list;
  const user = String(incoming?.pppoeUsername || '').trim();
  return (
    (user && unplaced.find((p) => String(p?.pppoeUsername || '').trim() === user)) ||
    (incoming?.name && unplaced.find((p) => p?.name === incoming.name)) ||
    (/PPP/i.test(String(incoming?.connectionType || ''))
      ? unplaced.find((p) => /PPP/i.test(String(p?.connectionType || '')) && !String(p?.pppoeUsername || '').trim())
      : undefined) ||
    undefined
  );
}

/** Copies the router's own VLAN answer. If the router said nothing, what we already know is left alone. */
export function applyRouterVlan(profile: any, vlan: RouterVlan): void {
  if (!vlan.reported) return;
  profile.vlanId = vlan.vlanId;
  profile.vlanMode = vlan.mode;
  profile.vlanEnabled = vlan.mode === 'TAG';
}
