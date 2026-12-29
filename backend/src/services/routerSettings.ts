import { isSecretParameter } from './cwmpVerification.js';
import { isVlanParameter, linkModeCodes } from './wanVlan.js';

/**
 * Turns the settings a router really reported into a form, and a filled-in form back into router settings.
 * Only settings this router has are ever shown or sent, so the page is as close as possible to the router's own page.
 */
export type FieldKind = 'text' | 'number' | 'switch' | 'choice' | 'secret';

export interface SettingField {
  path: string;
  label: string;
  kind: FieldKind;
  value: string;
  editable: boolean;
  options?: Array<{ value: string; label: string }>;
  help?: string;
  min?: number;
  max?: number;
  /** Not in our list of known names: shown under its own name, for experts */
  other?: boolean;
}
export interface SettingGroup {
  id: string;
  title: string;
  fields: SettingField[];
}

type Raw = Record<string, any>;
type Known = { label: string; kind?: FieldKind; options?: string[]; help?: string; min?: number; max?: number; readOnly?: boolean };

const PORT = { kind: 'number' as const, min: 0, max: 65535 };
const ON: Known['kind'] = 'switch';

const KNOWN: Record<string, Known> = {
  // Internet connection
  Enable: { label: 'Turned on', kind: ON },
  Name: { label: 'Connection name' },
  ConnectionType: { label: 'Connection type', options: ['IP_Routed', 'IP_Bridged', 'PPPoE_Bridged'] },
  Username: { label: 'PPPoE user name' },
  Password: { label: 'PPPoE password', kind: 'secret' },
  AddressingType: { label: 'IP address type', options: ['DHCP', 'Static'] },
  ExternalIPAddress: { label: 'IP address' },
  SubnetMask: { label: 'Subnet mask' },
  DefaultGateway: { label: 'Gateway' },
  DNSServers: { label: 'DNS servers', help: 'Separate two addresses with a comma' },
  DNSEnabled: { label: 'DNS', kind: ON },
  DNSOverrideAllowed: { label: 'Use the DNS servers typed here', kind: ON },
  NATEnabled: { label: 'NAT', kind: ON },
  MaxMTUSize: { label: 'MTU', kind: 'number', min: 576, max: 9000 },
  MaxMRUSize: { label: 'MRU', kind: 'number', min: 576, max: 9000 },
  ConnectionTrigger: { label: 'Connect', options: ['AlwaysOn', 'OnDemand', 'Manual'] },
  IdleDisconnectTime: { label: 'Disconnect when idle (seconds)', kind: 'number', min: 0 },
  AutoDisconnectTime: { label: 'Reconnect after (seconds)', kind: 'number', min: 0 },
  PPPoEACName: { label: 'Access concentrator name' },
  PPPoEServiceName: { label: 'PPPoE service name' },
  PPPAuthenticationProtocol: { label: 'Login method', readOnly: true },
  PPPLCPEcho: { label: 'Keep-alive every (seconds)', kind: 'number', min: 0 },
  PPPLCPEchoRetry: { label: 'Keep-alive tries', kind: 'number', min: 0 },
  RouteProtocolRx: { label: 'Route protocol' },
  VLANIDMark: { label: 'VLAN', kind: 'number', min: 0, max: 4094 },
  VLANID: { label: 'VLAN', kind: 'number', min: -1, max: 4094 },
  VLANPriority: { label: 'VLAN priority', kind: 'number', min: 0, max: 7 },
  '802-1pMark': { label: 'VLAN priority', kind: 'number', min: 0, max: 7 },
  '802_1pMark': { label: 'VLAN priority', kind: 'number', min: 0, max: 7 },
  MulticastVlan: { label: 'Multicast VLAN (IPTV)', kind: 'number', min: -1, max: 4094 },
  ServiceList: { label: 'Used for', options: ['INTERNET', 'TR069', 'VOIP', 'OTHER', 'TR069_INTERNET', 'TR069_VOIP', 'VOIP_INTERNET', 'TR069_VOIP_INTERNET'] },
  LanInterface: { label: 'LAN ports and Wi-Fi on this connection' },
  'LanInterface-DHCPEnable': { label: 'DHCP on these ports', kind: ON },
  IPMode: { label: 'IP version', options: ['1', '2', '3'] },
  // Phone (SIP)
  ProxyServer: { label: 'SIP server' },
  ProxyServerPort: { label: 'SIP server port', ...PORT },
  ProxyServerTransport: { label: 'Transport', options: ['UDP', 'TCP', 'TLS', 'SCTP'] },
  RegistrarServer: { label: 'Registration server' },
  RegistrarServerPort: { label: 'Registration server port', ...PORT },
  RegistrarServerTransport: { label: 'Registration transport', options: ['UDP', 'TCP', 'TLS', 'SCTP'] },
  OutboundProxy: { label: 'Outbound proxy' },
  OutboundProxyPort: { label: 'Outbound proxy port', ...PORT },
  UserAgentDomain: { label: 'SIP domain' },
  UserAgentPort: { label: 'Local SIP port', ...PORT },
  UserAgentTransport: { label: 'Local transport', options: ['UDP', 'TCP', 'TLS', 'SCTP'] },
  RegistrationPeriod: { label: 'Register again after (seconds)', kind: 'number', min: 1 },
  RegisterExpires: { label: 'Registration valid for (seconds)', kind: 'number', min: 1 },
  DTMFMethod: { label: 'Key tones (DTMF)', options: ['InBand', 'RFC2833', 'SIPInfo'] },
  DigitMap: { label: 'Dial plan' },
  DigitMapEnable: { label: 'Use the dial plan', kind: ON },
  Region: { label: 'Country' },
  FaxT38Enable: { label: 'Fax over T.38', kind: ON },
  SignalingProtocol: { label: 'Phone protocol', readOnly: true },
  DirectoryNumber: { label: 'Phone number' },
  AuthUserName: { label: 'SIP user name' },
  AuthPassword: { label: 'SIP password', kind: 'secret' },
  URI: { label: 'SIP address' },
  RegisterURI: { label: 'SIP address' },
  Status: { label: 'Status', readOnly: true },
  CallState: { label: 'Call', readOnly: true },
  CallerIDEnable: { label: 'Show caller number', kind: ON },
  CallerIDNameEnable: { label: 'Show caller name', kind: ON },
  CallerIDName: { label: 'Caller name' },
  CallWaitingEnable: { label: 'Call waiting', kind: ON },
  MaxSessions: { label: 'Calls at the same time', kind: 'number', min: 1, max: 8 },
  CallForwardUnconditionalEnable: { label: 'Forward all calls', kind: ON },
  CallForwardUnconditionalNumber: { label: 'Forward all calls to' },
  CallForwardOnBusyEnable: { label: 'Forward when busy', kind: ON },
  CallForwardOnBusyNumber: { label: 'Forward when busy to' },
  CallForwardOnNoAnswerEnable: { label: 'Forward when not answered', kind: ON },
  CallForwardOnNoAnswerNumber: { label: 'Forward when not answered to' },
  CallForwardOnNoAnswerRingCount: { label: 'Rings before forwarding', kind: 'number', min: 1, max: 20 },
  CallTransferEnable: { label: 'Call transfer', kind: ON },
  DoNotDisturbEnable: { label: 'Do not disturb', kind: ON },
  AnonymousCalEnable: { label: 'Hide own number', kind: ON },
  AnonymousCallBlockEnable: { label: 'Block hidden numbers', kind: ON },
  MWIEnable: { label: 'Voicemail light', kind: ON },
  RepeatDialEnable: { label: 'Repeat dialling', kind: ON },
  TransmitGain: { label: 'Microphone volume', kind: 'number' },
  ReceiveGain: { label: 'Speaker volume', kind: 'number' },
  EchoCancellationEnable: { label: 'Echo cancellation', kind: ON },
  SilenceSuppression: { label: 'Silence suppression', kind: ON },
  PacketizationPeriod: { label: 'Packet length (ms)' },
  Priority: { label: 'Order', kind: 'number', min: 1 },
};

/** Facts the router reports; it never accepts a new value for them. */
const READ_ONLY =
  /(?:Status|State|Stats|NumberOfEntries|MACAddress|Uptime|UpTime|LastConnectionError|PossibleConnectionTypes|RemoteIPAddress|CurrentMRUSize|RSIPAvailable|TransportType|EntryID|BitRate|PPPEncryptionProtocol|PPPCompressionProtocol|LastRegistrationTime|Codec|PortMappingNumberOfEntries|ShapingRate|ShapingBurstSize)$/i;
const NOISE = /\.(?:Stats|PortMapping|Capabilities|Tone|ButtonMap|NumberingPlan|EventSubscribe|ResponseMap|PhyInterface)\.|NumberOfEntries$/i;

const leafOf = (path: string) => path.split('.').pop() || '';
/** "X_CT-COM_ServiceList" -> "ServiceList" */
const plainLeaf = (path: string) => leafOf(path).replace(/^X_(?:CT[-_]COM|CMCC|CU|HW|ZTE[-_]COM|[A-Z0-9]+(?:-[A-Z]+)?)_/i, '');
const naturally = (a: string, b: string) => a.localeCompare(b, 'en', { numeric: true });
const words = (leaf: string) => leaf.replace(/_/g, ' ').replace(/([a-z\d])([A-Z])/g, '$1 $2');
const isBool = (v: string) => /^(?:0|1|true|false|enabled|disabled)$/i.test(v);

function toField(path: string, raw: Raw, modes?: { tagged: string; untagged: string }): SettingField {
  const leaf = plainLeaf(path);
  const known = KNOWN[leaf];
  const value = raw[path] === undefined || raw[path] === null ? '' : String(raw[path]).trim();
  const secret = isSecretParameter(path);
  let kind: FieldKind = secret ? 'secret' : known?.kind || (known?.options ? 'choice' : 'text');
  if (kind === 'switch' && value !== '' && !isBool(value)) kind = 'text';
  if (!known && !secret && /(?:Enable|Enabled)$/.test(leaf) && isBool(value)) kind = 'switch';
  const base = connectionBase(path);
  // The router gives a PPPoE or DHCP connection its address; only a fixed address can be typed.
  const givenByNetwork =
    /(?:ExternalIPAddress|SubnetMask|DefaultGateway)$/.test(leaf) &&
    (/WANPPPConnection/.test(path) || !/^static$/i.test(String(raw[`${base}AddressingType`] || '')));
  const editable =
    !known?.readOnly && !givenByNetwork && !(leaf === 'ConnectionType' && /WANPPPConnection/.test(path)) && !(READ_ONLY.test(leaf) && !known);
  const field: SettingField = { path, label: known?.label || words(leaf), kind, value: secret ? '' : value, editable };
  if (known?.help) field.help = known.help;
  if (known?.min !== undefined) field.min = known.min;
  if (known?.max !== undefined) field.max = known.max;
  if (!known) field.other = true;
  if (secret) field.help = 'Routers hide saved passwords. Leave empty to keep the one it has.';
  if (leaf === 'Mode' && /LinkConfig/.test(path) && modes) {
    Object.assign(field, {
      label: 'VLAN tag',
      kind: 'choice',
      other: undefined,
      options: [
        { value: modes.tagged, label: 'With VLAN' },
        { value: modes.untagged, label: 'Without VLAN' },
      ],
    });
  } else if (leaf === 'IPMode') {
    field.options = [['1', 'IPv4'], ['2', 'IPv6'], ['3', 'IPv4 and IPv6']].map(([v, label]) => ({ value: v, label }));
  } else if (known?.options && kind === 'choice') {
    field.options = known.options.map((v) => ({ value: v, label: v.replace(/_/g, ' ') }));
  }
  if (field.options && value && !field.options.some((o) => o.value === value)) field.options.unshift({ value, label: value });
  return field;
}

const known098 = /^(InternetGatewayDevice\.WANDevice\.\d+\.WANConnectionDevice\.\d+\.)(WAN(?:PPP|IP)Connection\.\d+\.)/;
const known181 = /^(Device\.(?:PPP|IP)\.Interface\.\d+\.)/;

export function connectionBase(path: string): string {
  const p = path.endsWith('.') ? path : `${path}.`;
  const m = p.match(known098);
  return m ? m[1] + m[2] : p.match(known181)?.[1] || '';
}

/** Everything the router has for one connection: the connection itself and the VLAN settings next to it. */
export function wanSettings(cpeObjectPath: string, raw: Raw): { base: string; groups: SettingGroup[]; locked: boolean } | null {
  const base = connectionBase(cpeObjectPath || '');
  if (!base) return null;
  const slot = base.match(known098)?.[1];
  const keys = Object.keys(raw).filter((k) => !NOISE.test(k));
  const own = keys.filter((k) => k.startsWith(base));
  if (own.length === 0) return null;
  // Settings beside the connection (LinkConfig and similar) belong to it, other connections in the slot do not.
  const beside = slot ? keys.filter((k) => k.startsWith(slot) && !/\.WAN(?:PPP|IP)Connection\.\d+\./.test(k)) : [];
  const vlanLinks = slot ? [] : vlanTerminations(base, raw).flatMap((v) => keys.filter((k) => k.startsWith(v) && /\.(?:VLANID|Enable)$/.test(k)));
  const learned = linkModeCodes(raw);
  const modes = { tagged: learned.tag || '1', untagged: learned.untag || (learned.tag === '2' ? '0' : '2') };
  const fields = [...own, ...beside, ...vlanLinks].sort(naturally).map((p) => toField(p, raw, modes));

  const pick = (test: (f: SettingField, leaf: string) => boolean) => {
    const hit = fields.filter((f) => !taken.has(f.path) && test(f, plainLeaf(f.path)));
    hit.forEach((f) => taken.add(f.path));
    return hit;
  };
  const taken = new Set<string>();
  const groups: SettingGroup[] = [
    { id: 'status', title: 'Now on the router', fields: pick((f) => !f.editable && !f.other) },
    { id: 'login', title: 'Login', fields: pick((_f, l) => /^(?:Username|Password)$|^PPPoE|^PPPLCP/.test(l)) },
    { id: 'vlan', title: 'VLAN', fields: pick((f, l) => isVlanParameter(f.path) || /vlan|1pMark/i.test(l) || f.label === 'VLAN tag' || vlanLinks.includes(f.path)) },
    { id: 'connection', title: 'Connection', fields: pick((f, l) => !f.other && /^(?:Enable|Name|ConnectionType|ConnectionTrigger|ServiceList|LanInterface|IPMode|IdleDisconnectTime|AutoDisconnectTime|NATEnabled|MaxM[TR]USize)/.test(l)) },
    { id: 'address', title: 'IP address and DNS', fields: pick((f) => !f.other) },
    { id: 'other', title: 'Other settings on this router', fields: pick(() => true) },
  ];
  // Facts we have no name for are of no use on a form
  groups[5].fields = groups[5].fields.filter((f) => f.editable || f.value !== '');
  const purpose = own.concat(beside).filter((k) => /ServiceList$|\.Name$/.test(k)).map((k) => String(raw[k])).join(' ');
  return { base, groups: groups.filter((g) => g.fields.length > 0), locked: /TR-?069|MGMT|MANAGEMENT/i.test(purpose) && !/INTERNET/i.test(purpose) };
}

/** TR-181: the VLANs a PPP or IP interface runs on. */
function vlanTerminations(base: string, raw: Raw): string[] {
  const found: string[] = [];
  let next = String(raw[`${base}LowerLayers`] || '').split(',')[0].trim();
  for (let i = 0; next && i < 5; i++) {
    const here = next.endsWith('.') ? next : `${next}.`;
    if (/VLANTermination\.\d+\.$/.test(here)) found.push(here);
    next = String(raw[`${here}LowerLayers`] || '').split(',')[0].trim();
  }
  return found;
}

export function voiceRoot(raw: Raw): string {
  const keys = Object.keys(raw);
  const seen = keys.map((k) => k.match(/^(.*?\.Services\.VoiceService\.)/)?.[1]).find(Boolean);
  if (seen) return seen;
  const tr181 = !keys.some((k) => k.startsWith('InternetGatewayDevice.')) && keys.some((k) => k.startsWith('Device.'));
  return tr181 ? 'Device.Services.VoiceService.' : 'InternetGatewayDevice.Services.VoiceService.';
}

export interface VoiceLine {
  index: string;
  number: string;
  status: string;
  registered: boolean | null;
  groups: SettingGroup[];
}

/** The phone settings, or null when the router has shown none. */
export function voiceSettings(raw: Raw): { root: string; protocol: string; server: SettingGroup[]; lines: VoiceLine[] } | null {
  const root = voiceRoot(raw);
  const keys = Object.keys(raw).filter((k) => k.startsWith(root) && !NOISE.test(k)).sort(naturally);
  if (keys.length === 0) return null;

  // TR-098 keeps a line in VoiceProfile.n.Line.m; TR-181 in Line.n plus SIP.Client.n
  const lineOf = (k: string) => {
    const old = k.match(/\.VoiceProfile\.(\d+)\.Line\.(\d+)\./);
    if (old) return `${old[1]}.${old[2]}`;
    const now = k.slice(root.length).match(/^\d+\.(?:CallControl\.)?(?:Line|SIP\.Client|CallControl\.CallingFeatures\.Set)\.(\d+)\./);
    return now ? now[1] : null;
  };
  const server: SettingField[] = [];
  const perLine = new Map<string, SettingField[]>();
  for (const k of keys) {
    const line = lineOf(k);
    const field = toField(k, raw);
    const codec = k.match(/^(.*\.Codec\.List\.\d+\.)(\w+)$/);
    if (codec) {
      if (codec[2] !== 'Enable' && codec[2] !== 'Priority') continue;
      const name = String(raw[`${codec[1]}Codec`] || 'Codec');
      field.label = codec[2] === 'Enable' ? name : `${name}: order`;
    }
    if (line === null) server.push(field);
    else perLine.set(line, [...(perLine.get(line) || []), field]);
  }
  const split = (fields: SettingField[], rules: Array<[string, string, (f: SettingField) => boolean]>): SettingGroup[] => {
    const left = new Set(fields);
    return rules
      .map(([id, title, test]) => {
        const hit = [...left].filter(test);
        hit.forEach((f) => left.delete(f));
        return { id, title, fields: hit };
      })
      .filter((g) => g.fields.length > 0);
  };
  const lines = [...perLine.entries()].map(([index, fields]) => {
    const get = (leaf: RegExp) => fields.find((f) => leaf.test(f.path) && f.value !== '')?.value || '';
    const status = get(/\.SIP\.Client\.\d+\.Status$/) || get(/\.Line\.\d+\.Status$/);
    return {
      index,
      number: get(/DirectoryNumber$/) || get(/AuthUserName$/),
      status,
      registered: status === '' ? null : /^(?:up|registered)$/i.test(status),
      groups: split(fields, [
        ['account', 'Phone number and SIP login', (f) => !f.other && /(?:Enable|DirectoryNumber|AuthUserName|AuthPassword|URI|Status|CallState)$/.test(f.path) && !/CallingFeatures|Codec|VoiceProcessing|(?:Caller|Call|Mwi|MWI|Anonymous|Repeat|DoNot)\w*Enable$/.test(f.path)],
        ['features', 'Call features', (f) => /CallingFeatures/.test(f.path) && !f.other],
        ['sound', 'Sound', (f) => /VoiceProcessing|Codec/.test(f.path)],
        ['other', 'Other settings on this router', () => true],
      ]),
    };
  });
  return {
    root,
    protocol: String(keys.filter((k) => /\.SignalingProtocol$/.test(k)).map((k) => raw[k]).find(Boolean) || ''),
    server: split(server, [
      ['server', 'Phone server', (f) => !f.other && /(?:Proxy|Registrar|UserAgent|Registration|RegisterExpires)/.test(leafOf(f.path))],
      ['calls', 'Calls', (f) => !f.other],
      ['other', 'Other settings on this router', () => true],
    ]),
    lines,
  };
}

/** Checks what was typed against the form and writes values the way this router writes them. */
export function toRouterValues(
  changes: Record<string, unknown>,
  groups: SettingGroup[],
  raw: Raw
): { params: Array<[string, any, string]>; errors: Array<{ path: string; message: string }> } {
  const fields = new Map(groups.flatMap((g) => g.fields).map((f) => [f.path, f]));
  const params: Array<[string, any, string]> = [];
  const errors: Array<{ path: string; message: string }> = [];
  for (const [path, given] of Object.entries(changes)) {
    const field = fields.get(path);
    if (!field) {
      errors.push({ path, message: 'This router does not have this setting.' });
      continue;
    }
    const fail = (message: string) => errors.push({ path, message: `${field.label}: ${message}` });
    if (!field.editable) {
      fail('the router does not allow changing this.');
      continue;
    }
    if (given === null || given === undefined || typeof given === 'object') {
      fail('not a valid value.');
      continue;
    }
    const text = String(given).trim();
    if (text.length > 1024 || /[\u0000-\u001f]/.test(text)) {
      fail('not a valid value.');
      continue;
    }
    if (field.kind === 'secret') {
      if (text) params.push([path, text, 'xsd:string']);
      continue;
    }
    if (field.kind === 'switch') {
      const on = /^(?:1|true|enabled|on)$/i.test(text);
      const before = String(raw[path] ?? '').trim();
      if (/^(?:enabled|disabled)$/i.test(before)) params.push([path, on ? 'Enabled' : 'Disabled', 'xsd:string']);
      else params.push([path, on ? 1 : 0, 'xsd:boolean']);
    } else if (field.kind === 'number') {
      const n = Number(text);
      if (!/^-?\d+$/.test(text)) fail('type a whole number.');
      else if ((field.min !== undefined && n < field.min) || (field.max !== undefined && n > field.max)) fail(`must be ${field.min ?? ''} to ${field.max ?? 'more'}.`);
      else params.push([path, n, n < 0 || /MulticastVlan|VLANIDMark|VLANID$|Gain$/i.test(path) ? 'xsd:int' : 'xsd:unsignedInt']);
      continue;
    } else if (field.kind === 'choice') {
      if (!field.options?.some((o) => o.value === text)) fail('choose one from the list.');
      else params.push([path, text, /^\d+$/.test(text) ? 'xsd:unsignedInt' : 'xsd:string']);
    } else {
      params.push([path, text, 'xsd:string']);
    }
  }
  // Leave out what the router already has
  return { params: params.filter(([p, v]) => isSecretParameter(p) || String(raw[p] ?? '').trim() !== String(v)), errors };
}

/** A copy of anything we send to a browser, without passwords inside. */
export function withoutSecrets<T>(value: T): T {
  const hide = (v: any, key = ''): any => {
    if (Array.isArray(v)) {
      if (typeof v[0] === 'string' && v.length >= 2 && isSecretParameter(v[0])) return [v[0], '********', ...v.slice(2)];
      return v.map((x) => hide(x));
    }
    if (v && typeof v === 'object' && (Object.getPrototypeOf(v) === Object.prototype || Object.getPrototypeOf(v) === null)) {
      const named = String(v.name || v.path || '');
      return Object.fromEntries(
        Object.entries(v).map(([k, x]) => [k, k === 'value' && isSecretParameter(named) && x ? '********' : hide(x, k)])
      );
    }
    return typeof v === 'string' && v && isSecretParameter(key) ? '********' : v;
  };
  return hide(value);
}
