import { XMLParser } from 'fast-xml-parser';
import { CwmpVendorProfiles, CpeVendor } from './cwmpVendorProfiles.js';

/**
 * Robust TR-069 / SOAP Universal XML Parser & Telemetry Normalizer
 * Strips SOAP/CWMP namespace prefixes and parses ParameterValueStruct arrays.
 */

const fastParser = new XMLParser({
  ignoreAttributes: true,
  removeNSPrefix: true,
  parseTagValue: false,
  trimValues: true,
});

export interface SetParameterValuesFaultItem {
  parameterName: string;
  faultCode: string;
  faultString: string;
}

export interface ParsedSoapFault {
  isFault: boolean;
  soapFaultCode?: string;
  faultCode?: string;
  faultString?: string;
  detail?: string;
  setParameterValuesFaults?: SetParameterValuesFaultItem[];
}

export interface ExtractedParameterMap {
  parameters: Map<string, string>;
  rawMap: Record<string, string>;
  fault?: ParsedSoapFault;
}

/**
 * Decodes XML / HTML entities and cleans escaped whitespace/newlines
 */
export function decodeXmlEntities(val: string): string {
  if (!val) return '';
  return val
    .replace(/&#xA;/g, '')
    .replace(/&#xD;/g, '')
    .replace(/&#10;/g, '')
    .replace(/&#13;/g, '')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .trim();
}

/**
 * Escapes XML / HTML entities to generate compliant and secure SOAP XML
 */
export function escapeXml(val: any): string {
  if (val === undefined || val === null) return '';
  return String(val)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

export class CwmpXmlParser {
  /**
   * Decodes XML / HTML entities and cleans escaped whitespace/newlines
   */
  static decodeXmlEntities(val: string): string {
    return decodeXmlEntities(val);
  }

  /**
   * Escapes XML / HTML entities
   */
  static escapeXml(val: any): string {
    return escapeXml(val);
  }

  /**
   * Strips all XML namespaces from tag names to allow resilient matching
   */
  static cleanTag(tag: string): string {
    return tag.replace(/^[a-zA-Z0-9_-]+:/, '');
  }

  /**
   * Extracts single tag value regardless of namespace prefix
   */
  static extractTag(xml: string, tag: string): string | undefined {
    if (!xml) return undefined;
    const match = xml.match(
      new RegExp('<(?:[a-zA-Z0-9_-]+:)?' + tag + '(?:\\s+[^>]*)?>([\\s\\S]*?)<\\/(?:[a-zA-Z0-9_-]+:)?' + tag + '>', 'i')
    );
    return match ? decodeXmlEntities(match[1]) : undefined;
  }

  /**
   * Detects and extracts SOAP / CWMP Faults (e.g. Fault 9005 - Invalid Parameter Name)
   */
  static extractFault(xml: string): ParsedSoapFault {
    if (!xml || (!xml.includes('Fault') && !xml.includes('fault'))) {
      return { isFault: false };
    }

    // Prioritize specific CWMP numeric FaultCode (e.g. 9005, 9002, 9003) from detail/cwmp:Fault block
    const cwmpFaultCodeMatch = xml.match(/<(?:[a-zA-Z0-9_-]+:)?FaultCode[^>]*>(\d+)<\/(?:[a-zA-Z0-9_-]+:)?FaultCode>/i);
    const faultCode = cwmpFaultCodeMatch ? cwmpFaultCodeMatch[1] : (
      this.extractTag(xml, 'FaultCode') ||
      this.extractTag(xml, 'faultcode') ||
      this.extractTag(xml, 'Code')
    );

    // Prioritize specific CWMP FaultString from detail/cwmp:Fault over outer SOAP faultstring
    const detailFaultMatch = xml.match(/<detail[\s\S]*?<(?:[a-zA-Z0-9_-]+:)?FaultString[^>]*>([^<]+)<\/(?:[a-zA-Z0-9_-]+:)?FaultString>[\s\S]*?<\/detail>/i);
    const cwmpFaultStringMatch = detailFaultMatch || xml.match(/<(?:[a-zA-Z0-9_-]+:)?FaultString[^>]*>([^<]+)<\/(?:[a-zA-Z0-9_-]+:)?FaultString>/);
    const faultString = cwmpFaultStringMatch ? decodeXmlEntities(cwmpFaultStringMatch[1]) : (
      this.extractTag(xml, 'FaultString') ||
      this.extractTag(xml, 'faultstring') ||
      this.extractTag(xml, 'String')
    );

    const detail = this.extractTag(xml, 'Detail') || this.extractTag(xml, 'detail');
    const soapFaultCode = this.extractTag(xml, 'faultcode');

    // Parse all SetParameterValuesFault entries (Annex A.3.2.1 / Section 3.5)
    const setParameterValuesFaults: SetParameterValuesFaultItem[] = [];
    const spvRegex = /<(?:[a-zA-Z0-9_-]+:)?SetParameterValuesFault(?:\s+[^>]*)?>([\s\S]*?)<\/(?:[a-zA-Z0-9_-]+:)?SetParameterValuesFault>/gi;
    let spvMatch: RegExpExecArray | null;
    while ((spvMatch = spvRegex.exec(xml)) !== null) {
      const block = spvMatch[1];
      const pName = this.extractTag(block, 'ParameterName') || '';
      const fCode = this.extractTag(block, 'FaultCode') || '9003';
      const fStr = this.extractTag(block, 'FaultString') || 'Invalid parameter';
      if (pName) {
        setParameterValuesFaults.push({
          parameterName: pName.trim(),
          faultCode: fCode.trim(),
          faultString: fStr.trim(),
        });
      }
    }

    if (faultCode || faultString) {
      return {
        isFault: true,
        soapFaultCode,
        faultCode: faultCode || 'SOAP_FAULT',
        faultString: faultString || 'Unknown CPE SOAP Fault',
        detail,
        ...(setParameterValuesFaults.length > 0 ? { setParameterValuesFaults } : {}),
      };
    }

    return { isFault: false };
  }

  /**
   * Detects incoming CWMP XML namespace URI (e.g. urn:dslforum-org:cwmp-1-0, cwmp-1-1, cwmp-1-2)
   */
  static detectCwmpNamespace(xml: string): string | undefined {
    if (!xml || typeof xml !== 'string') return undefined;
    const match = xml.match(/xmlns(?::[a-zA-Z0-9_-]+)?=["'](urn:(?:broadband-forum-org|dslforum-org):cwmp-\d+-\d+)["']/i);
    return match ? match[1].trim() : undefined;
  }

  /**
   * Extracts Table 4 SOAP Header SessionTimeout (integer seconds >= 30)
   */
  static extractSessionTimeout(xml: string): number | undefined {
    if (!xml || typeof xml !== 'string') return undefined;
    const raw = this.extractTag(xml, 'SessionTimeout');
    if (raw === undefined) return undefined;
    const parsed = parseInt(String(raw).trim(), 10);
    if (isNaN(parsed) || parsed < 30) return undefined;
    return parsed;
  }

  /**
   * Basic XML/SOAP structure sanity check per Section 3.7.2.4
   */
  static isValidSoapEnvelope(xml: string): boolean {
    if (!xml || typeof xml !== 'string') return false;
    const trimmed = xml.trim();
    if (!trimmed.startsWith('<')) return false;
    const hasEnvelope = /<(?:[a-zA-Z0-9_-]+:)?Envelope\b/i.test(trimmed) && /<\/(?:[a-zA-Z0-9_-]+:)?Envelope>/i.test(trimmed);
    const hasBody = /<(?:[a-zA-Z0-9_-]+:)?Body\b/i.test(trimmed);
    return hasEnvelope && hasBody;
  }

  /**
   * Extracts EventStruct array (EventCode + CommandKey) from Inform XML (Table 37)
   */
  static extractEventsDetailed(xml: string): Array<{ eventCode: string; commandKey: string }> {
    const events: Array<{ eventCode: string; commandKey: string }> = [];
    if (!xml) return events;

    const structRegex = /<(?:[a-zA-Z0-9_-]+:)?EventStruct(?:\s+[^>]*)?>([\s\S]*?)<\/(?:[a-zA-Z0-9_-]+:)?EventStruct>/gi;
    let match: RegExpExecArray | null;
    while ((match = structRegex.exec(xml)) !== null) {
      const block = match[1];
      const eventCode = (this.extractTag(block, 'EventCode') || '').trim();
      const commandKey = (this.extractTag(block, 'CommandKey') || '').trim();
      if (eventCode) {
        events.push({ eventCode, commandKey });
      }
    }

    if (events.length === 0) {
      const codeMatches = xml.matchAll(/<(?:[a-zA-Z0-9_-]+:)?EventCode[^>]*>([^<]+)<\/(?:[a-zA-Z0-9_-]+:)?EventCode>/gi);
      for (const m of codeMatches) {
        if (m[1]) events.push({ eventCode: m[1].trim(), commandKey: '' });
      }
    }
    return events;
  }

  /**
   * Extracts all ParameterValueStruct (Name/Value) entries into a Key-Value Map
   */
  static extractParameterMap(xml: string): ExtractedParameterMap {
    const params = new Map<string, string>();
    const rawMap: Record<string, string> = {};

    if (!xml) return { parameters: params, rawMap };

    const fault = this.extractFault(xml);
    if (fault.isFault) {
      console.warn(`[CWMP SOAP FAULT] CPE returned Fault Code: ${fault.faultCode} | Message: ${fault.faultString}`);
    }

    // 1. High-speed, ReDoS-safe XML streaming parser
    try {
      const parsedObj = fastParser.parse(xml);
      const findStructs = (node: any) => {
        if (!node || typeof node !== 'object') return;
        if (Array.isArray(node)) {
          for (const item of node) findStructs(item);
          return;
        }
        if (node.ParameterValueStruct) {
          const structs = Array.isArray(node.ParameterValueStruct) ? node.ParameterValueStruct : [node.ParameterValueStruct];
          for (const s of structs) {
            if (s && s.Name !== undefined) {
              const cleanName = decodeXmlEntities(String(s.Name));
              const cleanVal = s.Value !== undefined && s.Value !== null ? decodeXmlEntities(String(s.Value)) : '';
              params.set(cleanName, cleanVal);
              rawMap[cleanName] = cleanVal;
            }
          }
        }
        for (const key of Object.keys(node)) {
          if (typeof node[key] === 'object') {
            findStructs(node[key]);
          }
        }
      };
      findStructs(parsedObj);
    } catch {
      // Gracefully fall through to regex parsing
    }

    // 2. Resilient Regex Fallback if fast-xml-parser found zero parameters
    if (params.size === 0) {
      const structRegex = /<(?:[a-zA-Z0-9_-]+:)?ParameterValueStruct(?:\s+[^>]*)?>([\s\S]*?)<\/(?:[a-zA-Z0-9_-]+:)?ParameterValueStruct>/gi;
      let match: RegExpExecArray | null;

      while ((match = structRegex.exec(xml)) !== null) {
        const block = match[1];
        const name = this.extractTag(block, 'Name');
        const val = this.extractTag(block, 'Value');

        if (name && val !== undefined) {
          const cleanName = decodeXmlEntities(name);
          const cleanVal = decodeXmlEntities(val);
          params.set(cleanName, cleanVal);
          rawMap[cleanName] = cleanVal;
        }
      }

      // Fallback regex matching directly for non-standard vendor XML formatting
      if (params.size === 0) {
        const directRegex = /<(?:[a-zA-Z0-9_-]+:)?Name[^>]*>([^<]+)<\/(?:[a-zA-Z0-9_-]+:)?Name>[\s\S]*?<(?:[a-zA-Z0-9_-]+:)?Value[^>]*>([^<]*)<\/(?:[a-zA-Z0-9_-]+:)?Value>/gi;
        let directMatch: RegExpExecArray | null;
        while ((directMatch = directRegex.exec(xml)) !== null) {
          const name = decodeXmlEntities(directMatch[1]);
          const val = decodeXmlEntities(directMatch[2]);
          if (name) {
            params.set(name, val);
            rawMap[name] = val;
          }
        }
      }
    }

    return { parameters: params, rawMap, fault };
  }

  /**
   * Extracts parameter names from GetParameterNamesResponse
   */
  static extractParameterInfoList(xml: string): string[] {
    return this.extractParameterInfoListDetailed(xml).map((p) => p.name);
  }

  /**
   * Extracts parameter details (name and writable flag) from GetParameterNamesResponse
   */
  static extractParameterInfoListDetailed(xml: string): Array<{ name: string; writable: boolean }> {
    const list: Array<{ name: string; writable: boolean }> = [];
    if (!xml) return list;

    const structRegex = /<(?:[a-zA-Z0-9_-]+:)?ParameterInfoStruct(?:\s+[^>]*)?>([\s\S]*?)<\/(?:[a-zA-Z0-9_-]+:)?ParameterInfoStruct>/gi;
    let match: RegExpExecArray | null;

    while ((match = structRegex.exec(xml)) !== null) {
      const block = match[1];
      const name = this.extractTag(block, 'Name');
      const writableTag = this.extractTag(block, 'Writable');
      if (name) {
        list.push({
          name: name.trim(),
          writable: writableTag === '1' || writableTag === 'true',
        });
      }
    }

    if (list.length === 0) {
      const directRegex = /<(?:[a-zA-Z0-9_-]+:)?Name[^>]*>([^<]+)<\/(?:[a-zA-Z0-9_-]+:)?Name>/gi;
      while ((match = directRegex.exec(xml)) !== null) {
        const name = match[1].trim();
        if (name && !list.some((l) => l.name === name)) {
          list.push({ name, writable: false });
        }
      }
    }

    return list;
  }

  /**
   * Normalizes Optical RX power to standard float dBm (e.g. -21.45 dBm)
   * Delegates to unified CwmpVendorProfiles scaling logic (0.1 µW, 0.01 dBm, direct float).
   */
  static normalizeOpticalRxPower(
    raw: string | number | undefined,
    paramPath = '',
    vendor: CpeVendor = 'GENERIC_TR098'
  ): number | undefined {
    return CwmpVendorProfiles.normalizeOpticalRx(vendor, paramPath, raw)?.normalizedValue;
  }

  /**
   * Normalizes Optical TX power to standard float dBm (typically +1.0 to +4.0 dBm)
   */
  static normalizeOpticalTxPower(
    raw: string | number | undefined,
    paramPath = '',
    vendor: CpeVendor = 'GENERIC_TR098'
  ): number | undefined {
    return CwmpVendorProfiles.normalizeOpticalTx(vendor, paramPath, raw)?.normalizedValue;
  }

  /**
   * Normalizes Bias Current (uA to mA)
   */
  static normalizeBiasCurrent(raw: string | number | undefined): number | undefined {
    if (raw === undefined || raw === null || raw === '') return undefined;
    const num = parseFloat(String(raw).replace(/mA|uA|\s+/g, ''));
    if (isNaN(num)) return undefined;
    if (num > 1000) return Number((num / 1000).toFixed(2)); // uA -> mA
    return Number(num.toFixed(2));
  }

  /**
   * Normalizes Optical Voltage (mV to V)
   */
  static normalizeVoltage(raw: string | number | undefined): number | undefined {
    if (raw === undefined || raw === null || raw === '') return undefined;
    const num = parseFloat(String(raw).replace(/mV|V|\s+/g, ''));
    if (isNaN(num)) return undefined;
    if (num > 100) return Number((num / 1000).toFixed(2)); // mV -> V
    return Number(num.toFixed(2));
  }

  /**
   * Normalizes Board Temperature (mC to C)
   */
  static normalizeTemperature(raw: string | number | undefined): number | undefined {
    if (raw === undefined || raw === null || raw === '') return undefined;
    const num = parseFloat(String(raw).replace(/C|\s+/g, ''));
    if (isNaN(num)) return undefined;
    if (num > 200) return Number((num / 1000).toFixed(1)); // millidegrees -> C
    return Number(num.toFixed(1));
  }

  /**
   * Extracts cookie value from Cookie header
   */
  static extractCookie(cookieHeader: string | undefined, cookieName: string): string | undefined {
    if (!cookieHeader) return undefined;
    const match = cookieHeader.match(new RegExp('(?:^|;\\s*)' + cookieName + '=([^;]+)'));
    return match ? decodeURIComponent(match[1].trim()) : undefined;
  }

  /**
   * Generates all vendor serial number aliases (ASCII / Hex-Prefix / Case variants)
   * Prevents MongoDB query mismatches on live ONT Inform/Response exchanges.
   */
  static getSerialNumberAliases(rawSerial?: string): string[] {
    if (!rawSerial) return [];
    const clean = rawSerial.trim();
    const aliases = new Set<string>([clean, clean.toUpperCase(), clean.toLowerCase()]);

    // Check if starts with 8-character hex vendor ID (e.g. 48575443 -> HWTC)
    if (/^[0-9a-fA-F]{8}/.test(clean)) {
      try {
        const hexPrefix = clean.slice(0, 8);
        const rest = clean.slice(8);
        let ascii = '';
        for (let i = 0; i < 8; i += 2) {
          ascii += String.fromCharCode(parseInt(hexPrefix.substr(i, 2), 16));
        }
        if (/^[a-zA-Z0-9_-]+$/.test(ascii)) {
          const decoded = ascii + rest;
          aliases.add(decoded);
          aliases.add(decoded.toUpperCase());
          aliases.add(decoded.toLowerCase());
        }
      } catch (_) {}
    }

    // Check if starts with 4-letter ASCII vendor ID (e.g. HWTC -> 48575443)
    if (/^[a-zA-Z]{4}/.test(clean)) {
      try {
        const asciiPrefix = clean.slice(0, 4);
        const rest = clean.slice(4);
        let hex = '';
        for (let i = 0; i < 4; i++) {
          hex += asciiPrefix.charCodeAt(i).toString(16).padStart(2, '0');
        }
        const encoded = hex + rest;
        aliases.add(encoded);
        aliases.add(encoded.toUpperCase());
        aliases.add(encoded.toLowerCase());
      } catch (_) {}
    }

    return Array.from(aliases);
  }

  /**
   * Masks sensitive credentials (passwords, encryption keys, tokens) in raw XML
   */
  static maskSensitiveData(xml: string): string {
    if (!xml || typeof xml !== 'string') return '';
    return xml
      .replace(/(<(?:\w+:)?(?:KeyPassphrase|Password|PreSharedKey|WPAKey|Secret|Token|AuthPassword)[^>]*>)([\s\S]*?)(<\/(?:\w+:)?(?:KeyPassphrase|Password|PreSharedKey|WPAKey|Secret|Token|AuthPassword)>)/gi, '$1********$3')
      .replace(/(<Name>[^<]*(?:KeyPassphrase|Password|PreSharedKey|Secret)[^<]*<\/Name>\s*<Value[^>]*>)([\s\S]*?)(<\/Value>)/gi, '$1********$3');
  }

  /**
   * Extracts DownloadResponse details from CPE SOAP XML
   */
  static extractDownloadResponse(xml: string): { status: number; startTime?: string; completeTime?: string } {
    const statusStr = this.extractTag(xml, 'Status');
    const status = statusStr !== undefined ? parseInt(statusStr, 10) : 1;
    return {
      status: isNaN(status) ? 1 : status,
      startTime: this.extractTag(xml, 'StartTime'),
      completeTime: this.extractTag(xml, 'CompleteTime'),
    };
  }

  /**
   * Extracts TransferComplete details from CPE SOAP XML
   */
  static extractTransferComplete(xml: string): {
    commandKey?: string;
    faultCode: number;
    faultString?: string;
    startTime?: string;
    completeTime?: string;
  } {
    const commandKey = this.extractTag(xml, 'CommandKey');
    const faultCodeStr = this.extractTag(xml, 'FaultCode');
    const faultString = this.extractTag(xml, 'FaultString');
    const startTime = this.extractTag(xml, 'StartTime');
    const completeTime = this.extractTag(xml, 'CompleteTime');

    const faultCode = faultCodeStr !== undefined ? parseInt(faultCodeStr, 10) : 0;
    return {
      commandKey,
      faultCode: isNaN(faultCode) ? 0 : faultCode,
      faultString,
      startTime,
      completeTime,
    };
  }

  /**
   * Extracts Status (0 = applied, 1 = committed/pending reboot) from SetParameterValuesResponse / DeleteObjectResponse
   */
  static extractRpcStatus(xml: string): number {
    const s = this.extractTag(xml, 'Status');
    const num = s !== undefined ? parseInt(s, 10) : 0;
    return isNaN(num) ? 0 : num;
  }

  /**
   * Extracts InstanceNumber & Status from AddObjectResponse (Table 27)
   */
  static extractAddObjectResponse(xml: string): { instanceNumber?: number; status: number } {
    const instStr = this.extractTag(xml, 'InstanceNumber');
    const instNum = instStr !== undefined ? parseInt(instStr, 10) : NaN;
    return {
      instanceNumber: !isNaN(instNum) ? instNum : undefined,
      status: this.extractRpcStatus(xml),
    };
  }

  /**
   * Extracts MethodList array from GetRPCMethodsResponse (Table 11)
   */
  static extractGetRPCMethodsResponse(xml: string): string[] {
    const methods: string[] = [];
    if (!xml) return methods;
    const regex = /<(?:[a-zA-Z0-9_-]+:)?string[^>]*>([^<]+)<\/(?:[a-zA-Z0-9_-]+:)?string>/gi;
    let match: RegExpExecArray | null;
    while ((match = regex.exec(xml)) !== null) {
      const val = decodeXmlEntities(match[1]);
      if (val && !methods.includes(val)) methods.push(val);
    }
    return methods;
  }

  /**
   * Extracts QueuedTransferStruct array from GetQueuedTransfersResponse (Table 43)
   */
  static extractGetQueuedTransfersResponse(xml: string): Array<{ commandKey: string; state: number }> {
    const list: Array<{ commandKey: string; state: number }> = [];
    if (!xml) return list;
    const regex = /<(?:[a-zA-Z0-9_-]+:)?QueuedTransferStruct(?:\s+[^>]*)?>([\s\S]*?)<\/(?:[a-zA-Z0-9_-]+:)?QueuedTransferStruct>/gi;
    let match: RegExpExecArray | null;
    while ((match = regex.exec(xml)) !== null) {
      const block = match[1];
      const commandKey = (this.extractTag(block, 'CommandKey') || '').trim();
      const stateStr = this.extractTag(block, 'State');
      const state = stateStr !== undefined ? parseInt(stateStr, 10) : 1;
      list.push({ commandKey, state: isNaN(state) ? 1 : state });
    }
    return list;
  }

  /**
   * Extracts ParameterAttributeStruct array from GetParameterAttributesResponse (Table 25)
   */
  static extractParameterAttributesResponse(xml: string): Array<{
    name: string;
    notification: number;
    accessList: string[];
  }> {
    const list: Array<{ name: string; notification: number; accessList: string[] }> = [];
    if (!xml) return list;
    const regex = /<(?:[a-zA-Z0-9_-]+:)?ParameterAttributeStruct(?:\s+[^>]*)?>([\s\S]*?)<\/(?:[a-zA-Z0-9_-]+:)?ParameterAttributeStruct>/gi;
    let match: RegExpExecArray | null;
    while ((match = regex.exec(xml)) !== null) {
      const block = match[1];
      const name = (this.extractTag(block, 'Name') || '').trim();
      const notifStr = this.extractTag(block, 'Notification');
      const notification = notifStr !== undefined ? parseInt(notifStr, 10) : 0;
      const accessList: string[] = [];
      const aclRegex = /<(?:[a-zA-Z0-9_-]+:)?string[^>]*>([^<]+)<\/(?:[a-zA-Z0-9_-]+:)?string>/gi;
      let am: RegExpExecArray | null;
      while ((am = aclRegex.exec(block)) !== null) {
        if (am[1]) accessList.push(decodeXmlEntities(am[1]));
      }
      if (name) {
        list.push({ name, notification: isNaN(notification) ? 0 : notification, accessList });
      }
    }
    return list;
  }

  /**
   * Extracts RequestDownload arguments from CPE (Table 57)
   */
  static extractRequestDownload(xml: string): {
    fileType: string;
    fileTypeArgs: Record<string, string>;
  } {
    const fileType = (this.extractTag(xml, 'FileType') || '1 Firmware Upgrade Image').trim();
    const fileTypeArgs: Record<string, string> = {};
    const argRegex = /<(?:[a-zA-Z0-9_-]+:)?ArgStruct(?:\s+[^>]*)?>([\s\S]*?)<\/(?:[a-zA-Z0-9_-]+:)?ArgStruct>/gi;
    let match: RegExpExecArray | null;
    while ((match = argRegex.exec(xml)) !== null) {
      const name = (this.extractTag(match[1], 'Name') || '').trim();
      const val = (this.extractTag(match[1], 'Value') || '').trim();
      if (name) fileTypeArgs[name] = val;
    }
    return { fileType, fileTypeArgs };
  }

  /**
   * Extracts Kicked RPC arguments from CPE (Table 55 / Annex D)
   */
  static extractKicked(xml: string): {
    command: string;
    referer: string;
    arg: string;
    next: string;
  } {
    return {
      command: (this.extractTag(xml, 'Command') || '').trim(),
      referer: (this.extractTag(xml, 'Referer') || '').trim(),
      arg: (this.extractTag(xml, 'Arg') || '').trim(),
      next: (this.extractTag(xml, 'Next') || '').trim(),
    };
  }

  /**
   * Extracts AutonomousTransferComplete details (TR-069 v1.3 REQUIRED ACS RPC)
   */
  static extractAutonomousTransferComplete(xml: string): {
    announceURL?: string;
    transferURL?: string;
    isDownload: boolean;
    fileType: string;
    fileSize: number;
    targetFileName: string;
    faultCode: number;
    faultString?: string;
    startTime?: string;
    completeTime?: string;
  } {
    const isDlRaw = (this.extractTag(xml, 'IsDownload') || '1').trim().toLowerCase();
    const sizeStr = this.extractTag(xml, 'FileSize');
    const fileSize = sizeStr !== undefined ? parseInt(sizeStr, 10) : 0;
    const faultCodeStr = this.extractTag(xml, 'FaultCode');
    const faultCode = faultCodeStr !== undefined ? parseInt(faultCodeStr, 10) : 0;
    return {
      announceURL: this.extractTag(xml, 'AnnounceURL'),
      transferURL: this.extractTag(xml, 'TransferURL'),
      isDownload: isDlRaw === '1' || isDlRaw === 'true',
      fileType: (this.extractTag(xml, 'FileType') || '').trim(),
      fileSize: isNaN(fileSize) ? 0 : fileSize,
      targetFileName: (this.extractTag(xml, 'TargetFileName') || '').trim(),
      faultCode: isNaN(faultCode) ? 0 : faultCode,
      faultString: this.extractTag(xml, 'FaultString'),
      startTime: this.extractTag(xml, 'StartTime'),
      completeTime: this.extractTag(xml, 'CompleteTime'),
    };
  }

  /**
   * Extracts AllQueuedTransferStruct array from GetAllQueuedTransfersResponse (TR-069 v1.3)
   */
  static extractGetAllQueuedTransfersResponse(xml: string): Array<{
    commandKey: string;
    state: number;
    isDownload: boolean;
    fileType: string;
    fileSize: number;
    targetFileName: string;
  }> {
    const list: Array<{
      commandKey: string;
      state: number;
      isDownload: boolean;
      fileType: string;
      fileSize: number;
      targetFileName: string;
    }> = [];
    if (!xml) return list;
    const regex = /<(?:[a-zA-Z0-9_-]+:)?AllQueuedTransferStruct(?:\s+[^>]*)?>([\s\S]*?)<\/(?:[a-zA-Z0-9_-]+:)?AllQueuedTransferStruct>/gi;
    let match: RegExpExecArray | null;
    while ((match = regex.exec(xml)) !== null) {
      const block = match[1];
      const commandKey = (this.extractTag(block, 'CommandKey') || '').trim();
      const stateStr = this.extractTag(block, 'State');
      const state = stateStr !== undefined ? parseInt(stateStr, 10) : 1;
      const isDlRaw = (this.extractTag(block, 'IsDownload') || '1').trim().toLowerCase();
      const sizeStr = this.extractTag(block, 'FileSize');
      const fileSize = sizeStr !== undefined ? parseInt(sizeStr, 10) : 0;
      list.push({
        commandKey,
        state: isNaN(state) ? 1 : state,
        isDownload: isDlRaw === '1' || isDlRaw === 'true',
        fileType: (this.extractTag(block, 'FileType') || '').trim(),
        fileSize: isNaN(fileSize) ? 0 : fileSize,
        targetFileName: (this.extractTag(block, 'TargetFileName') || '').trim(),
      });
    }
    return list;
  }

  /**
   * Extracts OpResultStruct array from DUStateChangeComplete / AutonomousDUStateChangeComplete (TR-069 v1.3)
   */
  static extractDUStateChangeComplete(xml: string): {
    commandKey?: string;
    results: Array<{
      uuid: string;
      deploymentUnitRef: string;
      version: string;
      currentState: string;
      resolved: boolean;
      executionUnitRefList: string;
      startTime?: string;
      completeTime?: string;
      faultCode: number;
      faultString?: string;
    }>;
  } {
    const commandKey = this.extractTag(xml, 'CommandKey');
    const results: Array<{
      uuid: string;
      deploymentUnitRef: string;
      version: string;
      currentState: string;
      resolved: boolean;
      executionUnitRefList: string;
      startTime?: string;
      completeTime?: string;
      faultCode: number;
      faultString?: string;
    }> = [];
    const regex = /<(?:[a-zA-Z0-9_-]+:)?OpResultStruct(?:\s+[^>]*)?>([\s\S]*?)<\/(?:[a-zA-Z0-9_-]+:)?OpResultStruct>/gi;
    let match: RegExpExecArray | null;
    while ((match = regex.exec(xml)) !== null) {
      const block = match[1];
      const fCodeStr = this.extractTag(block, 'FaultCode');
      const faultCode = fCodeStr !== undefined ? parseInt(fCodeStr, 10) : 0;
      const resRaw = (this.extractTag(block, 'Resolved') || '1').trim().toLowerCase();
      results.push({
        uuid: (this.extractTag(block, 'UUID') || '').trim(),
        deploymentUnitRef: (this.extractTag(block, 'DeploymentUnitRef') || '').trim(),
        version: (this.extractTag(block, 'Version') || '').trim(),
        currentState: (this.extractTag(block, 'CurrentState') || '').trim(),
        resolved: resRaw === '1' || resRaw === 'true',
        executionUnitRefList: (this.extractTag(block, 'ExecutionUnitRefList') || '').trim(),
        startTime: this.extractTag(block, 'StartTime'),
        completeTime: this.extractTag(block, 'CompleteTime'),
        faultCode: isNaN(faultCode) ? 0 : faultCode,
        faultString: this.extractTag(block, 'FaultString'),
      });
    }
    return { commandKey, results };
  }
}
