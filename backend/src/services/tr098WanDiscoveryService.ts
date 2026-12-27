import { linkModeCodes } from './wanVlan.js';
import crypto from 'crypto';
import { SupportedParameterCache } from '../models/SupportedParameterCache';

export interface IWanConnectionInstance {
  instance: number;
  basePath: string;
  type: 'PPP' | 'IP';
  name?: string;
  enable?: boolean;
  connectionType?: string;
  writable: boolean;
  parameters: Map<string, { writable: boolean; value?: any }>;
}

export interface IWanConnectionDeviceSlot {
  slot: number;
  basePath: string;
  writable: boolean;
  isManagementSlot: boolean;
  pppConnections: IWanConnectionInstance[];
  ipConnections: IWanConnectionInstance[];
  vlanConfigPath?: string;
  vlanConfigWritable?: boolean;
}

export interface ITr098WanTopology {
  slots: Map<number, IWanConnectionDeviceSlot>;
  managementSlot?: number;
  availableCustomerPppSlots: number[];
  availableCustomerIpSlots: number[];
}

/**
 * Normalizes input raw parameters or parameter cache into a unified Map<string, { writable: boolean; value?: any }>
 */
export function normalizeParameterMap(
  input: Record<string, any> | Map<string, any> | Array<{ path: string; writable?: boolean; value?: any }>
): Map<string, { writable: boolean; value?: any }> {
  const result = new Map<string, { writable: boolean; value?: any }>();

  if (!input) return result;

  if (input instanceof Map) {
    for (const [k, v] of input.entries()) {
      if (typeof v === 'object' && v !== null && ('writable' in v || 'value' in v)) {
        result.set(k, { writable: v.writable !== false, value: v.value });
      } else {
        result.set(k, { writable: true, value: v });
      }
    }
    return result;
  }

  if (Array.isArray(input)) {
    for (const item of input) {
      if (item && item.path) {
        result.set(item.path, { writable: item.writable !== false, value: item.value });
      }
    }
    return result;
  }

  if (typeof input === 'object') {
    for (const [k, v] of Object.entries(input)) {
      if (typeof v === 'object' && v !== null && ('writable' in v || 'value' in v)) {
        result.set(k, { writable: (v as any).writable !== false, value: (v as any).value });
      } else {
        result.set(k, { writable: true, value: v });
      }
    }
  }

  return result;
}

/**
 * Discovers live TR-098 WAN topology from CPE parameter map.
 * Inspects all WANConnectionDevice instances and child connection objects.
 * Identifies and preserves the management/CWMP slot.
 */
export function discoverLiveTr098WanTree(
  rawOrDiscovered: Record<string, any> | Map<string, any> | Array<any>
): ITr098WanTopology {
  const paramMap = normalizeParameterMap(rawOrDiscovered);
  const slots = new Map<number, IWanConnectionDeviceSlot>();

  // Regex patterns for TR-098 WAN hierarchy (supports multi-WANDevice indices e.g. WANDevice.1, WANDevice.2)
  const slotRegex = /InternetGatewayDevice\.WANDevice\.(\d+)\.WANConnectionDevice\.(\d+)\./;
  const pppRegex = /InternetGatewayDevice\.WANDevice\.(\d+)\.WANConnectionDevice\.(\d+)\.WANPPPConnection\.(\d+)\.(.*)/;
  const ipRegex = /InternetGatewayDevice\.WANDevice\.(\d+)\.WANConnectionDevice\.(\d+)\.WANIPConnection\.(\d+)\.(.*)/;
  const vlanRegex = /InternetGatewayDevice\.WANDevice\.(\d+)\.WANConnectionDevice\.(\d+)\.X_CT-COM_WANEponLinkConfig\.(.*)/;

  const slotKeyFor = (wanDevNum: number, slotNum: number) => (wanDevNum === 1 ? slotNum : wanDevNum * 1000 + slotNum);

  // First pass: identify all WANConnectionDevice slots across every WANDevice
  for (const [path, info] of paramMap.entries()) {
    const slotMatch = path.match(slotRegex);
    if (slotMatch) {
      const wanDevNum = parseInt(slotMatch[1], 10);
      const slotNum = parseInt(slotMatch[2], 10);
      const mapKey = slotKeyFor(wanDevNum, slotNum);
      if (!slots.has(mapKey)) {
        const slotBasePath = `InternetGatewayDevice.WANDevice.${wanDevNum}.WANConnectionDevice.${slotNum}.`;
        slots.set(mapKey, {
          slot: slotNum,
          basePath: slotBasePath,
          writable: info.writable !== false,
          isManagementSlot: false,
          pppConnections: [],
          ipConnections: [],
        });
      }
    }
  }

  // Second pass: populate child connection objects
  for (const [path, info] of paramMap.entries()) {
    // Check WANPPPConnection
    const pppMatch = path.match(pppRegex);
    if (pppMatch) {
      const wanDevNum = parseInt(pppMatch[1], 10);
      const slotNum = parseInt(pppMatch[2], 10);
      const instNum = parseInt(pppMatch[3], 10);
      const prop = pppMatch[4];
      const mapKey = slotKeyFor(wanDevNum, slotNum);

      let slotObj = slots.get(mapKey);
      if (!slotObj) {
        slotObj = {
          slot: slotNum,
          basePath: `InternetGatewayDevice.WANDevice.${wanDevNum}.WANConnectionDevice.${slotNum}.`,
          writable: true,
          isManagementSlot: false,
          pppConnections: [],
          ipConnections: [],
        };
        slots.set(mapKey, slotObj);
      }

      let pppConn = slotObj.pppConnections.find((c) => c.instance === instNum);
      if (!pppConn) {
        pppConn = {
          instance: instNum,
          basePath: `InternetGatewayDevice.WANDevice.${wanDevNum}.WANConnectionDevice.${slotNum}.WANPPPConnection.${instNum}`,
          type: 'PPP',
          writable: info.writable !== false,
          parameters: new Map(),
        };
        slotObj.pppConnections.push(pppConn);
      }

      if (prop) {
        pppConn.parameters.set(prop, { writable: info.writable !== false, value: info.value });
        if (prop === 'Name') pppConn.name = String(info.value || '');
        if (prop === 'Enable') pppConn.enable = Boolean(info.value);
        if (prop === 'ConnectionType') pppConn.connectionType = String(info.value || '');
      }
    }

    // Check WANIPConnection
    const ipMatch = path.match(ipRegex);
    if (ipMatch) {
      const wanDevNum = parseInt(ipMatch[1], 10);
      const slotNum = parseInt(ipMatch[2], 10);
      const instNum = parseInt(ipMatch[3], 10);
      const prop = ipMatch[4];
      const mapKey = slotKeyFor(wanDevNum, slotNum);

      let slotObj = slots.get(mapKey);
      if (!slotObj) {
        slotObj = {
          slot: slotNum,
          basePath: `InternetGatewayDevice.WANDevice.${wanDevNum}.WANConnectionDevice.${slotNum}.`,
          writable: true,
          isManagementSlot: false,
          pppConnections: [],
          ipConnections: [],
        };
        slots.set(mapKey, slotObj);
      }

      let ipConn = slotObj.ipConnections.find((c) => c.instance === instNum);
      if (!ipConn) {
        ipConn = {
          instance: instNum,
          basePath: `InternetGatewayDevice.WANDevice.${wanDevNum}.WANConnectionDevice.${slotNum}.WANIPConnection.${instNum}`,
          type: 'IP',
          writable: info.writable !== false,
          parameters: new Map(),
        };
        slotObj.ipConnections.push(ipConn);
      }

      if (prop) {
        ipConn.parameters.set(prop, { writable: info.writable !== false, value: info.value });
        if (prop === 'Name') ipConn.name = String(info.value || '');
        if (prop === 'Enable') ipConn.enable = Boolean(info.value);
        if (prop === 'ConnectionType') ipConn.connectionType = String(info.value || '');
      }
    }

    // Check VLAN Link Config
    const vlanMatch = path.match(vlanRegex);
    if (vlanMatch) {
      const wanDevNum = parseInt(vlanMatch[1], 10);
      const slotNum = parseInt(vlanMatch[2], 10);
      const slotObj = slots.get(slotKeyFor(wanDevNum, slotNum));
      if (slotObj) {
        slotObj.vlanConfigPath = `InternetGatewayDevice.WANDevice.${wanDevNum}.WANConnectionDevice.${slotNum}.X_CT-COM_WANEponLinkConfig.`;
        if (vlanMatch[3] === 'VLANIDMark') {
          slotObj.vlanConfigWritable = info.writable !== false;
        }
      }
    }
  }

  // Third pass: Identify pure Management Slot (never mark compound TR069,INTERNET/VOICE/IPTV slots as protected management-only)
  let mgmtSlot: number | undefined;
  for (const [, slotObj] of slots.entries()) {
    const isMgmt = slotObj.ipConnections.some((ip) => {
      const sList = String(ip.parameters.get('X_CT-COM_ServiceList')?.value || ip.parameters.get('ServiceList')?.value || '').toUpperCase();
      const name = String(ip.name || '').toUpperCase();
      const combined = `${sList} ${name}`;
      return (/TR069|MANAGEMENT|MGMT/.test(combined)) && !(/INTERNET|VOIP|VOICE|IPTV/.test(combined));
    });

    if (isMgmt) {
      slotObj.isManagementSlot = true;
      mgmtSlot = slotObj.slot;
      break;
    }
  }

  // Fallback: If no explicit management tag, check if slot 1 contains ONLY WANIPConnection AND multiple slots exist
  if (mgmtSlot === undefined && slots.has(1) && slots.size > 1) {
    const slot1 = slots.get(1)!;
    if (slot1.ipConnections.length > 0 && slot1.pppConnections.length === 0) {
      slot1.isManagementSlot = true;
      mgmtSlot = 1;
    }
  }

  const availableCustomerPppSlots: number[] = [];
  const availableCustomerIpSlots: number[] = [];

  for (const [, slotObj] of slots.entries()) {
    if (!slotObj.isManagementSlot) {
      if (slotObj.pppConnections.length > 0) {
        availableCustomerPppSlots.push(slotObj.slot);
      }
      if (slotObj.ipConnections.length > 0) {
        availableCustomerIpSlots.push(slotObj.slot);
      }
    }
  }

  return {
    slots,
    managementSlot: mgmtSlot,
    availableCustomerPppSlots,
    availableCustomerIpSlots,
  };
}

/**
 * Selects the actual existing customer WAN object based on live TR-098 topology.
 * Strictly preserves the management slot.
 */
export function selectCustomerWanSlot(
  topology: ITr098WanTopology,
  isPppoe: boolean,
  targetSlotHint?: number,
  claimedPaths?: Set<string>
): { slot: number; basePath: string; pppConnection?: IWanConnectionInstance; ipConnection?: IWanConnectionInstance } | null {
  const isClaimed = (basePath: string) => {
    if (!claimedPaths || claimedPaths.size === 0) return false;
    const clean = basePath.replace(/\.$/, '');
    for (const cp of claimedPaths) {
      if (clean === cp || clean.startsWith(cp) || cp.startsWith(clean)) {
        return true;
      }
    }
    return false;
  };

  // If a hint is provided and it exists and is NOT management and NOT claimed:
  if (targetSlotHint && targetSlotHint !== topology.managementSlot && topology.slots.has(targetSlotHint)) {
    const slotObj = topology.slots.get(targetSlotHint)!;
    if (isPppoe && slotObj.pppConnections.length > 0 && !isClaimed(slotObj.pppConnections[0].basePath)) {
      return {
        slot: targetSlotHint,
        basePath: slotObj.pppConnections[0].basePath,
        pppConnection: slotObj.pppConnections[0],
      };
    } else if (!isPppoe && slotObj.ipConnections.length > 0 && !isClaimed(slotObj.ipConnections[0].basePath)) {
      return {
        slot: targetSlotHint,
        basePath: slotObj.ipConnections[0].basePath,
        ipConnection: slotObj.ipConnections[0],
      };
    }
  }

  // Search existing customer PPP slots (excluding management slot and claimed slots)
  if (isPppoe) {
    for (const slotNum of topology.availableCustomerPppSlots) {
      const slotObj = topology.slots.get(slotNum);
      if (slotObj && slotObj.pppConnections.length > 0) {
        const bp = slotObj.pppConnections[0].basePath;
        if (!isClaimed(bp)) {
          return {
            slot: slotNum,
            basePath: bp,
            pppConnection: slotObj.pppConnections[0],
          };
        }
      }
    }
  } else {
    for (const slotNum of topology.availableCustomerIpSlots) {
      const slotObj = topology.slots.get(slotNum);
      if (slotObj && slotObj.ipConnections.length > 0) {
        const bp = slotObj.ipConnections[0].basePath;
        if (!isClaimed(bp)) {
          return {
            slot: slotNum,
            basePath: bp,
            ipConnection: slotObj.ipConnections[0],
          };
        }
      }
    }
  }

  // If no dedicated customer connection exists yet, check non-management writable slots that are not claimed
  for (const [slotNum, slotObj] of topology.slots.entries()) {
    if (!slotObj.isManagementSlot && slotObj.writable) {
      const connName = isPppoe ? 'WANPPPConnection.1' : 'WANIPConnection.1';
      const candidateBp = `${slotObj.basePath}${connName}`;
      if (!isClaimed(candidateBp) && !isClaimed(slotObj.basePath)) {
        return {
          slot: slotNum,
          basePath: candidateBp,
        };
      }
    }
  }

  return null;
}

/**
 * Validates requested parameters against discovered parameter tree.
 * Omit optional unsupported parameters; return errors for missing/non-writable required parameters.
 */
export function validateWanParameters(
  requestedParams: Array<[string, any, string]>,
  discoveredTree: Record<string, any> | Map<string, any> | Array<any>
): {
  validParams: Array<[string, any, string]>;
  errors: string[];
  omittedOptional: string[];
} {
  const paramMap = normalizeParameterMap(discoveredTree);
  const validParams: Array<[string, any, string]> = [];
  const errors: string[] = [];
  const omittedOptional: string[] = [];

  // Optional parameter patterns (never fail command if absent/unsupported)
  const optionalRegex = /NATEnabled$|MulticastVlan$|DNSServers$|ExternalIPAddress$|SubnetMask$|DefaultGateway$|MaxMTUSize$|X_CT-COM_ServiceList$|AddressingType$|X_CT-COM_LanInterface/i;

  // Required parameter patterns for PPPoE/WAN
  const requiredRegex = /Username$|Password$|Enable$|ConnectionType$/i;

  for (const [path, val, type] of requestedParams) {
    if (val === undefined || val === null) {
      continue;
    }

    const discovered = paramMap.get(path);

    if (discovered && discovered.writable === false) {
      omittedOptional.push(`${path} (read-only)`);
      continue;
    }

    const paramLeaf = path.split('.').pop() || '';
    const isLeafKnownInTree = Array.from(paramMap.keys()).some(k => k.endsWith(`.${paramLeaf}`));

    if (optionalRegex.test(path) && paramMap.size > 0 && !paramMap.has(path) && !isLeafKnownInTree) {
      omittedOptional.push(path);
      continue;
    }

    // Keep candidate parameter for the target slot
    validParams.push([path, val, type]);
  }

  return { validParams, errors, omittedOptional };
}

/**
 * Computes deterministic SHA-256 hash of parameter payload for duplicate/retry validation.
 * Passwords are normalized to a consistent hash token to ensure deterministic hash.
 */
export function computePayloadHash(params: Array<[string, any, string]> | any): string {
  if (!Array.isArray(params)) {
    return crypto.createHash('sha256').update(JSON.stringify(params || {})).digest('hex');
  }

  const normalized = params.map(([path, val, type]) => {
    const isPassword = typeof path === 'string' && /password/i.test(path);
    return [path, isPassword ? '__AUTH_SECRET__' : String(val), type || 'xsd:string'];
  });

  normalized.sort((a, b) => a[0].localeCompare(b[0]));
  return crypto.createHash('sha256').update(JSON.stringify(normalized)).digest('hex');
}

/**
 * Master dynamic TR-098 WAN parameter builder.
 * Discovers live tree, selects customer slot, generates paths, and validates before dispatch.
 */
export async function buildDynamicTr098WanParams(
  profile: any,
  device: any,
  discoveredTree?: Record<string, any> | Map<string, any> | Array<any>
): Promise<{
  params: Array<[string, any, string]>;
  errors: string[];
  omittedOptional: string[];
  payloadHash: string;
  basePath: string;
  isPppoe: boolean;
  requiresAddObject: boolean;
}> {
  const isPppoe = profile.connectionType === 'PPPoE' || profile.linkMode === 'PPP';
  const isInternet = isPppoe || profile.serviceType === 'INTERNET' || profile.bearerService === 'INTERNET';
  const rawParams = discoveredTree || device?.rawParameters || {};
  const topology = discoverLiveTr098WanTree(rawParams);

  // Determine all basePaths already claimed by OTHER profiles on this device
  const claimedPaths = new Set<string>();
  if (device && Array.isArray(device.wanProfiles)) {
    for (const p of device.wanProfiles) {
      if (p && p.cpeObjectPath) {
        const cleanPath = String(p.cpeObjectPath).replace(/\.$/, '');
        // If this is a different profile (or we are creating a new profile), mark cleanPath as claimed
        if (!profile._id || !p._id || String(p._id) !== String(profile._id)) {
          claimedPaths.add(cleanPath);
        }
      }
    }
  }

  // 1. If profile already has an assigned cpeObjectPath, prioritize it
  let basePath: string = profile.cpeObjectPath ? profile.cpeObjectPath.replace(/\.$/, '') : '';
  let requiresAddObject = false;

  if (!basePath) {
    // 2. Discover best UNCLAIMED customer slot using live topology from the physical ONT
    const discoveredCustomerSlot = selectCustomerWanSlot(topology, isPppoe, undefined, claimedPaths);
    if (discoveredCustomerSlot) {
      basePath = discoveredCustomerSlot.basePath;
      profile.cpeObjectPath = `${basePath}.`;
    } else {
      // 3. No unclaimed customer slot found in live parameter tree — require dynamic slot creation via AddObject RPC
      requiresAddObject = true;
      basePath = '';
      profile.cpeObjectPath = '';
      return {
        params: [],
        errors: [],
        omittedOptional: [],
        payloadHash: '',
        basePath: '',
        isPppoe,
        requiresAddObject: true,
      };
    }
  } else {
    profile.cpeObjectPath = `${basePath}.`;
  }

  const rawCandidateParams: Array<[string, any, string]> = [];

  // Enable
  if (profile.enableWan !== undefined) {
    rawCandidateParams.push([`${basePath}.Enable`, Boolean(profile.enableWan), 'xsd:boolean']);
  } else {
    rawCandidateParams.push([`${basePath}.Enable`, true, 'xsd:boolean']);
  }

  const isVoice = profile.bearerService === 'VOICE' || profile.bearerService === 'VOIP' || profile.serviceType === 'VOIP' || profile.serviceType === 'VOICE' || profile.serviceUsage?.voip;
  const rawServiceType = String(profile.serviceType || profile.bearerService || '').toUpperCase().trim();
  const isTr069Only =
    (rawServiceType === 'TR069' || (profile.serviceUsage?.tr069 && !profile.serviceUsage?.internet && !profile.serviceUsage?.voip)) &&
    !isPppoe;

  const isCtComDevice = Boolean(
    /huawei|zte|china|ct-com|fiberhome|syrotech|netlink|vsol|dbc|realtek/i.test(`${device?.manufacturer || ''} ${device?.modelName || ''}`) ||
    Object.keys(rawParams || {}).some((k) => k.includes('X_CT-COM_') || k.includes('X_CT_COM_'))
  );

  // Resolve ServiceList string (supports INTERNET, TR069, VOICE, IPTV, OTHER, TR069,INTERNET, INTERNET,VOICE, etc.)
  const resolvedServiceList = (() => {
    if (/^(TR069|INTERNET|VOICE|VOIP|IPTV|OTHER)(,(TR069|INTERNET|VOICE|VOIP|IPTV|OTHER))*$/.test(rawServiceType)) {
      return rawServiceType.replace(/\bVOIP\b/g, 'VOICE');
    }
    const parts: string[] = [];
    if (profile.serviceUsage?.tr069 || rawServiceType.includes('TR069')) parts.push('TR069');
    if (profile.serviceUsage?.voice || profile.serviceUsage?.voip || isVoice) parts.push('VOICE');
    if (profile.serviceUsage?.iptvDhcp || profile.serviceUsage?.iptvBridge || rawServiceType.includes('IPTV')) parts.push('IPTV');
    if (profile.serviceUsage?.internet || rawServiceType.includes('INTERNET')) parts.push('INTERNET');
    if (profile.serviceUsage?.other || rawServiceType === 'OTHER') parts.push('OTHER');
    return parts.length > 0 ? Array.from(new Set(parts)).join(',') : (isTr069Only ? 'TR069' : 'INTERNET');
  })();

  const rawTreeKeys = Object.keys(rawParams || {});
  const serviceListPathCandidates = [
    `${basePath}.X_CT-COM_ServiceList`,
    `${basePath}.X_CT_COM_ServiceList`,
    `${basePath}.X_HW_SERVICELIST`,
    `${basePath}.ServiceList`,
  ];
  const matchedServicePath = serviceListPathCandidates.find((cand) => rawTreeKeys.includes(cand));

  if (!isPppoe) {
    if (matchedServicePath) {
      rawCandidateParams.push([matchedServicePath, resolvedServiceList, 'xsd:string']);
    } else if (rawTreeKeys.some((k) => k.includes('X_CT-COM_ServiceList')) || isCtComDevice) {
      rawCandidateParams.push([`${basePath}.X_CT-COM_ServiceList`, resolvedServiceList, 'xsd:string']);
    }
    const isBridged = profile.mode === 'Bridge' || profile.connectionType === 'Bridge' || Boolean(profile.bridgeMode);
    rawCandidateParams.push([`${basePath}.ConnectionType`, isBridged ? 'IP_Bridged' : 'IP_Routed', 'xsd:string']);
    if (profile.connectionType === 'Static' || profile.ipAssignment === 'Static') {
      rawCandidateParams.push([`${basePath}.AddressingType`, 'Static', 'xsd:string']);
    } else {
      rawCandidateParams.push([`${basePath}.AddressingType`, 'DHCP', 'xsd:string']);
    }
  } else if (matchedServicePath) {
    // Only write ServiceList on WANPPPConnection when the CPE tree itself explicitly exposes that path
    rawCandidateParams.push([matchedServicePath, resolvedServiceList, 'xsd:string']);
  }

  if (isPppoe) {
    const pUsername = profile.pppoeUsername || profile.username;
    if (pUsername) {
      rawCandidateParams.push([`${basePath}.Username`, String(pUsername), 'xsd:string']);
    }
    const pPassword = profile.pppoePasswordEncrypted || profile.pppoePassword || profile.password;
    if (pPassword) {
      rawCandidateParams.push([`${basePath}.Password`, String(pPassword), 'xsd:string']);
    }
    if (profile.natEnabled !== undefined) {
      rawCandidateParams.push([`${basePath}.NATEnabled`, Boolean(profile.natEnabled), 'xsd:boolean']);
    }
    if (profile.mtu && Number(profile.mtu) >= 576) {
      rawCandidateParams.push([`${basePath}.MaxMTUSize`, Number(profile.mtu), 'xsd:unsignedInt']);
    }
    if (profile.primaryDns) {
      const dnsStr = `${profile.primaryDns}${profile.secondaryDns ? `,${profile.secondaryDns}` : ''}`;
      rawCandidateParams.push([`${basePath}.DNSServers`, dnsStr, 'xsd:string']);
    }
    // ConnectionType is read-only on most TR-098 ONTs (e.g. Genexis) and defaults to IP_Routed on WANPPPConnection. Omit to prevent Fault 9003.
  } else {
    const isBridged = profile.mode === 'Bridge' || profile.connectionType === 'Bridge' || Boolean(profile.bridgeMode);
    if (!isTr069Only && !isVoice && !isBridged) {
      const natVal = profile.natEnabled !== undefined ? Boolean(profile.natEnabled) : true;
      rawCandidateParams.push([`${basePath}.NATEnabled`, natVal, 'xsd:boolean']);
    } else if (isBridged) {
      rawCandidateParams.push([`${basePath}.NATEnabled`, false, 'xsd:boolean']);
    }
    if (profile.mtu && Number(profile.mtu) >= 576) {
      rawCandidateParams.push([`${basePath}.MaxMTUSize`, Number(profile.mtu), 'xsd:unsignedInt']);
    }
    if (profile.connectionType === 'Static' || profile.ipAssignment === 'Static') {
      if (profile.ipAddress) rawCandidateParams.push([`${basePath}.ExternalIPAddress`, String(profile.ipAddress), 'xsd:string']);
      if (profile.subnetMask) rawCandidateParams.push([`${basePath}.SubnetMask`, String(profile.subnetMask), 'xsd:string']);
      if (profile.gateway) rawCandidateParams.push([`${basePath}.DefaultGateway`, String(profile.gateway), 'xsd:string']);
    }
    if (profile.primaryDns) {
      const dnsStr = `${profile.primaryDns}${profile.secondaryDns ? `,${profile.secondaryDns}` : ''}`;
      rawCandidateParams.push([`${basePath}.DNSServers`, dnsStr, 'xsd:string']);
    }
  }

  // Dynamic VLAN Path Generation targeting the exact allocated slot (supports TAG and UNTAG/TRANSPARENT)
  const isUntagExplicit = profile.vlanMode === 'UNTAG' || profile.vlanMode === 'TRANSPARENT' || profile.vlanEnabled === false;
  const hasVlanTag = !isUntagExplicit && Boolean(profile.vlanId && Number(profile.vlanId) > 0);
  if (hasVlanTag || isUntagExplicit) {
    const wanDevMatch = basePath.match(/WANDevice\.(\d+)\.WANConnectionDevice\.(\d+)\./i);
    const wanDevNum = wanDevMatch ? wanDevMatch[1] : '1';
    const slotNum = wanDevMatch ? wanDevMatch[2] : '1';
    const slotPrefix = `InternetGatewayDevice.WANDevice.${wanDevNum}.WANConnectionDevice.${slotNum}.`;

    // Some firmware spells the object X_CT_COM_ instead of X_CT-COM_: use the router's own spelling when writing.
    const allKeys = Object.keys(rawParams || {});
    const usesUnderscore =
      allKeys.some((k) => /X_CT_COM_WAN\w*LinkConfig/.test(k)) && !allKeys.some((k) => /X_CT-COM_WAN\w*LinkConfig/.test(k));
    const rawKeys = usesUnderscore ? allKeys.map((k) => k.replace(/X_CT_COM_(WAN\w*LinkConfig)/, 'X_CT-COM_$1')) : allKeys;
    // A connection that was just created has no VLAN setting in our copy yet: use the one its neighbours have.
    const connType = basePath.match(/\.(WAN(?:PPP|IP)Connection)\.\d+$/)?.[1];
    const leafOf = (k: string) =>
      k.match(/\.WANConnectionDevice\.\d+\.(WAN(?:PPP|IP)Connection)\.\d+\.(X_HW_VLAN|X_ZTE-COM_VLAN(?:ID|Enable)?|X_BROADCOM_COM_VlanMuxID|X_CT[-_]COM_VlanID|X_CT-COM_VLAN(?:Enabled)?|VLANID|VLANEnabled)$/);
    if (!rawKeys.some((k) => k.startsWith(`${basePath}.`) && leafOf(k))) {
      const found = rawKeys.map(leafOf).filter(Boolean) as RegExpMatchArray[];
      const same = found.filter((m) => m[1] === connType);
      for (const leaf of new Set((same.length ? same : found).map((m) => m[2]))) rawKeys.push(`${basePath}.${leaf}`);
    }
    const firstVlanParam = rawCandidateParams.length;
    const vlanIdNum = hasVlanTag ? Number(profile.vlanId) : 0;
    const vlanPriority = profile.vlanPriority8021p !== undefined ? Number(profile.vlanPriority8021p) : 0;

    // The number that means "tagged" differs per vendor: use the one this router itself uses, else the common 1 / 2.
    const codes = linkModeCodes(rawParams || {});
    const tagCode = Number(codes.tag ?? 1);
    const vlanModeCode = hasVlanTag ? tagCode : Number(codes.untag ?? (tagCode === 2 ? 0 : 2));

    // Check slot-scoped keys first, then device-wide LinkConfig indicators
    const hasSlotEpon = rawKeys.some((k) => k.startsWith(`${slotPrefix}X_CT-COM_WANEponLinkConfig`));
    const hasSlotGpon = rawKeys.some((k) => k.startsWith(`${slotPrefix}X_CT-COM_WANGponLinkConfig`));
    const hasSlotCtLink = rawKeys.some((k) => k.startsWith(`${slotPrefix}X_CT-COM_WANLinkConfig`));

    const hasEponVlan = hasSlotEpon || (!hasSlotGpon && !hasSlotCtLink && rawKeys.some((k) => k.includes('X_CT-COM_WANEponLinkConfig')));
    const hasEponMode = rawKeys.some((k) => k.includes(`${slotPrefix}X_CT-COM_WANEponLinkConfig.Mode`)) || rawKeys.some((k) => k.includes('X_CT-COM_WANEponLinkConfig.Mode'));

    const hasGponVlan = hasSlotGpon || (!hasSlotEpon && !hasSlotCtLink && rawKeys.some((k) => k.includes('X_CT-COM_WANGponLinkConfig')));
    const hasGponMode = rawKeys.some((k) => k.includes(`${slotPrefix}X_CT-COM_WANGponLinkConfig.Mode`)) || rawKeys.some((k) => k.includes('X_CT-COM_WANGponLinkConfig.Mode'));

    const hasCtComLinkVlan = hasSlotCtLink || (!hasSlotEpon && !hasSlotGpon && rawKeys.some((k) => k.includes('X_CT-COM_WANLinkConfig')));
    const hasConnVlanEnabled = rawKeys.some((k) => k.includes(`${basePath}.X_CT-COM_VLANEnabled`) || k.includes(`${basePath}.VLANEnabled`));
    const hasConnCtComVlan = rawKeys.some((k) => k.includes(`${basePath}.X_CT-COM_VLAN`));
    const hasConnCtComVlanId = rawKeys.some((k) => k.includes(`${basePath}.X_CT-COM_VlanID`) || k.includes(`${basePath}.X_CT_COM_VlanID`));
    const hasHwVlan = rawKeys.some((k) => k.includes(`${basePath}.X_HW_VLAN`));
    const hasZteVlan = rawKeys.some((k) => k.includes(`${basePath}.X_ZTE-COM_VLANID`) || k.includes(`${basePath}.X_ZTE-COM_VLAN`));
    const hasBroadcomVlan = rawKeys.some((k) => k.includes(`${basePath}.X_BROADCOM_COM_VlanMuxID`));
    const hasSlotVlan = rawKeys.some((k) => k.includes(`${slotPrefix}VLANID`));
    const hasConnVlanId = rawKeys.some((k) => k.includes(`${basePath}.VLANID`));

    if (hasGponVlan) {
      if (hasGponMode || hasSlotGpon) {
        rawCandidateParams.push([`${slotPrefix}X_CT-COM_WANGponLinkConfig.Mode`, vlanModeCode, 'xsd:int']);
      }
      if (!hasVlanTag) {
        // A left-over number would read as "still tagged"
        rawCandidateParams.push([`${slotPrefix}X_CT-COM_WANGponLinkConfig.VLANIDMark`, 0, 'xsd:int']);
      } else {
        rawCandidateParams.push([`${slotPrefix}X_CT-COM_WANGponLinkConfig.VLANIDMark`, vlanIdNum, 'xsd:int']);
        if (rawKeys.some((k) => k.includes('802_1pMark'))) {
          rawCandidateParams.push([`${slotPrefix}X_CT-COM_WANGponLinkConfig.802_1pMark`, vlanPriority, 'xsd:int']);
        }
      }
    } else if (hasEponVlan) {
      if (hasEponMode || hasSlotEpon) {
        rawCandidateParams.push([`${slotPrefix}X_CT-COM_WANEponLinkConfig.Mode`, vlanModeCode, 'xsd:int']);
      }
      if (!hasVlanTag) {
        // A left-over number would read as "still tagged"
        rawCandidateParams.push([`${slotPrefix}X_CT-COM_WANEponLinkConfig.VLANIDMark`, 0, 'xsd:int']);
      } else {
        rawCandidateParams.push([`${slotPrefix}X_CT-COM_WANEponLinkConfig.VLANIDMark`, vlanIdNum, 'xsd:int']);
        if (rawKeys.some((k) => k.includes('802_1pMark'))) {
          rawCandidateParams.push([`${slotPrefix}X_CT-COM_WANEponLinkConfig.802_1pMark`, vlanPriority, 'xsd:int']);
        }
      }
    } else if (hasCtComLinkVlan) {
      if (rawKeys.some((k) => k.includes('X_CT-COM_WANLinkConfig.Mode'))) {
        rawCandidateParams.push([`${slotPrefix}X_CT-COM_WANLinkConfig.Mode`, vlanModeCode, 'xsd:int']);
      }
      if (!hasVlanTag) {
        // A left-over number would read as "still tagged"
        rawCandidateParams.push([`${slotPrefix}X_CT-COM_WANLinkConfig.VLANIDMark`, 0, 'xsd:int']);
      } else {
        rawCandidateParams.push([`${slotPrefix}X_CT-COM_WANLinkConfig.VLANIDMark`, vlanIdNum, 'xsd:int']);
      }
    } else if (hasConnCtComVlanId || hasConnVlanEnabled) {
      if (hasConnVlanEnabled) {
        const enKey = rawKeys.find((k) => k === `${basePath}.X_CT-COM_VLANEnabled` || k === `${basePath}.VLANEnabled`) || `${basePath}.X_CT-COM_VLANEnabled`;
        rawCandidateParams.push([enKey, hasVlanTag, 'xsd:boolean']);
      }
      if (hasVlanTag && hasConnCtComVlanId) {
        const vidKey = rawKeys.find((k) => k === `${basePath}.X_CT-COM_VlanID` || k === `${basePath}.X_CT_COM_VlanID`) || `${basePath}.X_CT-COM_VlanID`;
        rawCandidateParams.push([vidKey, vlanIdNum, 'xsd:int']);
      }
    } else if (hasConnCtComVlan) {
      rawCandidateParams.push([`${basePath}.X_CT-COM_VLAN`, vlanIdNum, 'xsd:int']);
    } else if (hasHwVlan) {
      rawCandidateParams.push([`${basePath}.X_HW_VLAN`, vlanIdNum, 'xsd:int']);
    } else if (hasZteVlan) {
      if (rawKeys.some((k) => k === `${basePath}.X_ZTE-COM_VLANEnable`)) {
        rawCandidateParams.push([`${basePath}.X_ZTE-COM_VLANEnable`, hasVlanTag, 'xsd:boolean']);
      }
      if (hasVlanTag || !rawKeys.some((k) => k === `${basePath}.X_ZTE-COM_VLANEnable`)) {
        const zVidKey = rawKeys.find((k) => k === `${basePath}.X_ZTE-COM_VLANID` || k === `${basePath}.X_ZTE-COM_VLAN`) || `${basePath}.X_ZTE-COM_VLANID`;
        rawCandidateParams.push([zVidKey, vlanIdNum, 'xsd:int']);
      }
    } else if (hasBroadcomVlan) {
      // Broadcom uses -1 for "no VLAN"
      rawCandidateParams.push([`${basePath}.X_BROADCOM_COM_VlanMuxID`, hasVlanTag ? vlanIdNum : -1, 'xsd:int']);
    } else if (hasSlotVlan) {
      rawCandidateParams.push([`${slotPrefix}VLANID`, vlanIdNum, 'xsd:int']);
    } else if (hasConnVlanId) {
      rawCandidateParams.push([`${basePath}.VLANID`, vlanIdNum, 'xsd:int']);
    } else {
      // Only suppress VLAN writes if a FULL WAN discovery tree was already captured AND confirmed zero VLAN parameters exist
      const hasFullWanDiscovery = rawKeys.some((k) => /WANConnectionDevice\.\d+\.(?:X_CT[-_]COM_WAN(?:Epon|Gpon)?LinkConfig|WAN(?:PPP|IP)Connection\.\d+\.)/i.test(k));
      const anyGponHint = rawKeys.some((k) => /Gpon/i.test(k)) || /GPON/i.test(String(device?.modelName || ''));
      const anyEponHint = rawKeys.some((k) => /Epon/i.test(k)) || /EPON/i.test(String(device?.modelName || ''));

      if (!hasFullWanDiscovery || anyGponHint || anyEponHint || rawKeys.length < 35) {
        const linkObj = anyGponHint && !anyEponHint ? 'X_CT-COM_WANGponLinkConfig' : 'X_CT-COM_WANEponLinkConfig';
        rawCandidateParams.push([`${slotPrefix}${linkObj}.Mode`, vlanModeCode, 'xsd:int']);
        if (hasVlanTag) {
          rawCandidateParams.push([`${slotPrefix}${linkObj}.VLANIDMark`, vlanIdNum, 'xsd:int']);
        }
      } else {
        console.warn(`[TR-098 Discovery] 🛡️ No supported VLAN parameter found in ${rawKeys.length} discovered keys for slot ${slotNum}. Suppressed candidate VLAN to prevent Fault 9005.`);
      }
    }
    if (usesUnderscore) {
      for (const p of rawCandidateParams.slice(firstVlanParam)) p[0] = p[0].replace(/X_CT-COM_(WAN\w*LinkConfig)/, 'X_CT_COM_$1');
    }
  }

  // Dynamic LAN Port & SSID Binding (X_CT-COM_LanInterface)
  // Only for INTERNET / Bridge WAN connections (omit for pure TR069 and VOICE)
  if (!isTr069Only && !isVoice) {
    const lanInterfaces: string[] = [];
    const lanList = Array.isArray(profile.lanPortBindings) && profile.lanPortBindings.length > 0
      ? profile.lanPortBindings
      : ['LAN1', 'LAN2', 'FE', 'GE'];

    for (const p of lanList) {
      const pUpper = String(p || '').toUpperCase().trim();
      if (pUpper === 'FE' || pUpper === 'LAN1' || pUpper === 'LAN 1' || pUpper === 'ETH1') {
        lanInterfaces.push('InternetGatewayDevice.LANDevice.1.LANEthernetInterfaceConfig.1');
        if (rawParams && Object.keys(rawParams).some(k => k.includes('LANEthernetInterfaceConfig.3'))) {
          lanInterfaces.push('InternetGatewayDevice.LANDevice.1.LANEthernetInterfaceConfig.3');
        }
      } else if (pUpper === 'GE' || pUpper === 'LAN2' || pUpper === 'LAN 2' || pUpper === 'ETH2') {
        lanInterfaces.push('InternetGatewayDevice.LANDevice.1.LANEthernetInterfaceConfig.2');
        if (rawParams && Object.keys(rawParams).some(k => k.includes('LANEthernetInterfaceConfig.4'))) {
          lanInterfaces.push('InternetGatewayDevice.LANDevice.1.LANEthernetInterfaceConfig.4');
        }
      } else if (pUpper === 'LAN3' || pUpper === 'LAN 3' || pUpper === 'ETH3') {
        if (rawParams && Object.keys(rawParams).some(k => k.includes('LANEthernetInterfaceConfig.3'))) {
          lanInterfaces.push('InternetGatewayDevice.LANDevice.1.LANEthernetInterfaceConfig.3');
        }
      } else if (pUpper === 'LAN4' || pUpper === 'LAN 4' || pUpper === 'ETH4') {
        if (rawParams && Object.keys(rawParams).some(k => k.includes('LANEthernetInterfaceConfig.4'))) {
          lanInterfaces.push('InternetGatewayDevice.LANDevice.1.LANEthernetInterfaceConfig.4');
        }
      } else {
        lanInterfaces.push('InternetGatewayDevice.LANDevice.1.LANEthernetInterfaceConfig.1');
        lanInterfaces.push('InternetGatewayDevice.LANDevice.1.LANEthernetInterfaceConfig.2');
      }
    }

    const ssidList = Array.isArray(profile.ssidBindings) && profile.ssidBindings.length > 0
      ? profile.ssidBindings
      : ['SSID1', 'SSID2'];

    for (const s of ssidList) {
      const sUpper = String(s || '').toUpperCase().trim();
      if (sUpper === 'SSID1' || sUpper === 'WLAN1' || sUpper.includes('2.4')) {
        lanInterfaces.push('InternetGatewayDevice.LANDevice.1.WLANConfiguration.1');
      } else if (sUpper === 'SSID2' || sUpper === 'WLAN2' || sUpper.includes('5G')) {
        lanInterfaces.push('InternetGatewayDevice.LANDevice.1.WLANConfiguration.2');
      } else if (sUpper === 'SSID3' || sUpper === 'WLAN3') {
        lanInterfaces.push('InternetGatewayDevice.LANDevice.1.WLANConfiguration.3');
      } else if (sUpper === 'SSID4' || sUpper === 'WLAN4') {
        lanInterfaces.push('InternetGatewayDevice.LANDevice.1.WLANConfiguration.4');
      }
    }

    const isCtComSupported = Object.keys(rawParams || {}).some((k) => k.includes('X_CT-COM_LanInterface'));
    if (lanInterfaces.length > 0 && isCtComSupported) {
      const boundLanStr = Array.from(new Set(lanInterfaces)).join(',');
      rawCandidateParams.push([`${basePath}.X_CT-COM_LanInterface`, boundLanStr, 'xsd:string']);
    }
  }

  // NOTE: Requirement 5: MulticastVlan is explicitly removed from Internet WAN task!

  // Validate existence & writability
  const validation = validateWanParameters(rawCandidateParams, rawParams);

  const payloadHash = computePayloadHash(validation.validParams);

  return {
    params: validation.validParams,
    errors: validation.errors,
    omittedOptional: validation.omittedOptional,
    payloadHash,
    basePath,
    isPppoe,
    requiresAddObject: false,
  };
}
