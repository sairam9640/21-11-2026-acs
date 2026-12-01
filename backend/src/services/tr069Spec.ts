import crypto from 'crypto';
import { escapeXml } from './cwmpXmlParser.js';

/**
 * TR-069 CPE WAN Management Protocol v1.1 (Issue 1 Amendment 1, Nov 2006)
 * Canonical Constants, Fault Codes, Event Codes, Namespaces, RPC Builders & Annex Utilities.
 */

export const TR069_NAMESPACES = {
  SOAP_ENV: 'http://schemas.xmlsoap.org/soap/envelope/',
  SOAP_ENC: 'http://schemas.xmlsoap.org/soap/encoding/',
  XSD: 'http://www.w3.org/2001/XMLSchema',
  XSI: 'http://www.w3.org/2001/XMLSchema-instance',
  CWMP_BBF_1_0: 'urn:broadband-forum-org:cwmp-1-0',
  CWMP_DSL_1_0: 'urn:dslforum-org:cwmp-1-0',
  CWMP_BBF_1_1: 'urn:broadband-forum-org:cwmp-1-1',
  CWMP_DSL_1_1: 'urn:dslforum-org:cwmp-1-1',
  CWMP_DSL_1_2: 'urn:dslforum-org:cwmp-1-2',
  XML_DSIG: 'http://www.w3.org/2000/09/xmldsig#',
} as const;

export const TR069_CONSTANTS = {
  IANA_PORT: 7547,
  MIN_SOAP_ENVELOPE_BYTES: 32768,
  MIN_COOKIE_STORAGE_BYTES: 512,
  MAX_CONSECUTIVE_REDIRECTS: 5,
  MIN_SESSION_TIMEOUT_SEC: 30,
  DHCP_UNREACHABLE_TIMEOUT_SEC: 300,
  DHCP_OPTION_60_VENDOR_CLASS: 'broadband-forum.org',
  DHCP_OPTION_43_ACS_URL: 1,
  DHCP_OPTION_43_PROVISIONING_CODE: 2,
  DHCP_OPTION_125_BBF_ENTERPRISE_NUM: 3561,
  STUN_ATTR_CONNECTION_REQUEST_BINDING: 0xc001,
  STUN_ATTR_CONNECTION_REQUEST_BINDING_VALUE: 'broadband-forum.org/TR-111 ',
  STUN_ATTR_BINDING_CHANGE: 0xc002,
  SIGNED_PACKAGE_PREAMBLE_HEX: '32574952455F5350', // 2WIRE_SP
  UNKNOWN_DATETIME: '0001-01-01T00:00:00Z',
} as const;

/**
 * Table 3 - Session Retry Wait Intervals (min-max seconds)
 */
export const TR069_RETRY_INTERVALS: Array<{ attempt: number; minSec: number; maxSec: number }> = [
  { attempt: 1, minSec: 5, maxSec: 10 },
  { attempt: 2, minSec: 10, maxSec: 20 },
  { attempt: 3, minSec: 20, maxSec: 40 },
  { attempt: 4, minSec: 40, maxSec: 80 },
  { attempt: 5, minSec: 80, maxSec: 160 },
  { attempt: 6, minSec: 160, maxSec: 320 },
  { attempt: 7, minSec: 320, maxSec: 640 },
  { attempt: 8, minSec: 640, maxSec: 1280 },
  { attempt: 9, minSec: 1280, maxSec: 2560 },
  { attempt: 10, minSec: 2560, maxSec: 5120 },
];

/**
 * Table 7 - Standard Inform Event Codes
 */
export const TR069_EVENT_CODES = {
  BOOTSTRAP: '0 BOOTSTRAP',
  BOOT: '1 BOOT',
  PERIODIC: '2 PERIODIC',
  SCHEDULED: '3 SCHEDULED',
  VALUE_CHANGE: '4 VALUE CHANGE',
  KICKED: '5 KICKED',
  CONNECTION_REQUEST: '6 CONNECTION REQUEST',
  TRANSFER_COMPLETE: '7 TRANSFER COMPLETE',
  DIAGNOSTICS_COMPLETE: '8 DIAGNOSTICS COMPLETE',
  REQUEST_DOWNLOAD: '9 REQUEST DOWNLOAD',
  M_REBOOT: 'M Reboot',
  M_SCHEDULE_INFORM: 'M ScheduleInform',
  M_DOWNLOAD: 'M Download',
  M_UPLOAD: 'M Upload',
} as const;

/**
 * Table 60 - CPE Fault Codes (9000-9013) & Table 61 - ACS Fault Codes (8000-8005)
 */
export const TR069_FAULT_CODES: Record<
  number,
  { description: string; soapFaultCode: 'Client' | 'Server'; source: 'CPE' | 'ACS' }
> = {
  // ACS Fault Codes (8000-8005)
  8000: { description: 'Method not supported', soapFaultCode: 'Server', source: 'ACS' },
  8001: { description: 'Request denied (no reason specified)', soapFaultCode: 'Server', source: 'ACS' },
  8002: { description: 'Internal error', soapFaultCode: 'Server', source: 'ACS' },
  8003: { description: 'Invalid arguments', soapFaultCode: 'Client', source: 'ACS' },
  8004: { description: 'Resources exceeded', soapFaultCode: 'Server', source: 'ACS' },
  8005: { description: 'Retry request', soapFaultCode: 'Server', source: 'ACS' },
  // CPE Fault Codes (9000-9013)
  9000: { description: 'Method not supported', soapFaultCode: 'Server', source: 'CPE' },
  9001: { description: 'Request denied (no reason specified)', soapFaultCode: 'Server', source: 'CPE' },
  9002: { description: 'Internal error', soapFaultCode: 'Server', source: 'CPE' },
  9003: { description: 'Invalid arguments', soapFaultCode: 'Client', source: 'CPE' },
  9004: { description: 'Resources exceeded', soapFaultCode: 'Server', source: 'CPE' },
  9005: { description: 'Invalid parameter name', soapFaultCode: 'Client', source: 'CPE' },
  9006: { description: 'Invalid parameter type', soapFaultCode: 'Client', source: 'CPE' },
  9007: { description: 'Invalid parameter value', soapFaultCode: 'Client', source: 'CPE' },
  9008: { description: 'Attempt to set a non-writable parameter', soapFaultCode: 'Client', source: 'CPE' },
  9009: { description: 'Notification request rejected', soapFaultCode: 'Server', source: 'CPE' },
  9010: { description: 'Download failure', soapFaultCode: 'Server', source: 'CPE' },
  9011: { description: 'Upload failure', soapFaultCode: 'Server', source: 'CPE' },
  9012: { description: 'File transfer server authentication failure', soapFaultCode: 'Server', source: 'CPE' },
  9013: { description: 'Unsupported protocol for file transfer', soapFaultCode: 'Server', source: 'CPE' },
};

/**
 * Table 5 - Baseline + Optional ACS Supported RPC Methods
 */
export const ACS_SUPPORTED_RPC_METHODS: string[] = [
  'Inform',
  'GetRPCMethods',
  'TransferComplete',
  'RequestDownload',
  'Kicked',
];

export const CPE_BASELINE_AND_OPTIONAL_RPC_METHODS: string[] = [
  'GetRPCMethods',
  'SetParameterValues',
  'GetParameterValues',
  'GetParameterNames',
  'SetParameterAttributes',
  'GetParameterAttributes',
  'AddObject',
  'DeleteObject',
  'Reboot',
  'Download',
  'Upload',
  'FactoryReset',
  'GetQueuedTransfers',
  'ScheduleInform',
  'SetVouchers',
  'GetOptions',
];

export class Tr069Spec {
  /**
   * Resolves the CWMP XML namespace to use when replying to a CPE
   * Defaults to urn:dslforum-org:cwmp-1-0 for broad ONT compatibility,
   * or mirrors urn:broadband-forum-org:cwmp-1-0 / cwmp-1-1 / cwmp-1-2 if sent by the CPE.
   */
  static resolveCwmpNamespace(preferred?: string): string {
    if (preferred && /^urn:(?:broadband-forum-org|dslforum-org):cwmp-\d+-\d+$/i.test(preferred.trim())) {
      return preferred.trim();
    }
    return TR069_NAMESPACES.CWMP_DSL_1_0;
  }

  /**
   * Validates whether an EventCode string conforms to Table 7 & Annex A.6 EventStruct XSD patterns
   */
  static isValidEventCode(code: string): boolean {
    if (!code || code.length > 64) return false;
    const standard = Object.values(TR069_EVENT_CODES) as string[];
    if (standard.includes(code)) return true;
    if (/^M X_\S+$/.test(code)) return true;
    if (/^X [0-9A-F]{6} .+$/.test(code)) return true;
    return false;
  }

  /**
   * Describes a numeric TR-069 fault code (supports vendor ranges 8800-8899 and 9800-9899)
   */
  static describeFault(code: number | string): {
    code: number;
    description: string;
    soapFaultCode: 'Client' | 'Server';
    source: 'CPE' | 'ACS';
  } {
    const num = typeof code === 'string' ? parseInt(code, 10) : code;
    if (!isNaN(num) && TR069_FAULT_CODES[num]) {
      return { code: num, ...TR069_FAULT_CODES[num] };
    }
    if (!isNaN(num) && num >= 8800 && num <= 8899) {
      return { code: num, description: 'ACS Vendor defined fault', soapFaultCode: 'Server', source: 'ACS' };
    }
    if (!isNaN(num) && num >= 9800 && num <= 9899) {
      return { code: num, description: 'CPE Vendor defined fault', soapFaultCode: 'Server', source: 'CPE' };
    }
    return { code: isNaN(num) ? 9002 : num, description: 'Internal error', soapFaultCode: 'Server', source: 'CPE' };
  }

  /**
   * Wraps a CWMP SOAP Body payload in a TR-069 v1.1 compliant SOAP 1.1 Envelope
   */
  static wrapSoapEnvelope(options: {
    bodyXml: string;
    cwmpId?: string;
    cwmpNamespace?: string;
    holdRequests?: boolean;
    includeXsd?: boolean;
  }): string {
    const ns = this.resolveCwmpNamespace(options.cwmpNamespace);
    const safeId = (options.cwmpId || '1').replace(/[<>&"']/g, '');
    const xsdAttrs = options.includeXsd
      ? ` xmlns:xsd="${TR069_NAMESPACES.XSD}" xmlns:xsi="${TR069_NAMESPACES.XSI}"`
      : '';
    const holdHeader = options.holdRequests !== undefined
      ? `\n    <cwmp:HoldRequests soapenv:mustUnderstand="1">${options.holdRequests ? '1' : '0'}</cwmp:HoldRequests>`
      : '';

    return `<?xml version="1.0" encoding="UTF-8"?>
<soapenv:Envelope xmlns:soapenv="${TR069_NAMESPACES.SOAP_ENV}" xmlns:soapenc="${TR069_NAMESPACES.SOAP_ENC}" xmlns:cwmp="${ns}"${xsdAttrs}>
  <soapenv:Header>
    <cwmp:ID soapenv:mustUnderstand="1">${safeId}</cwmp:ID>${holdHeader}
  </soapenv:Header>
  <soapenv:Body>
    ${options.bodyXml}
  </soapenv:Body>
</soapenv:Envelope>`;
  }

  /**
   * A.3.1.1 GetRPCMethodsResponse (ACS Responding - REQUIRED per Table 5)
   */
  static buildGetRPCMethodsResponse(cwmpId = '1', cwmpNamespace?: string, methods = ACS_SUPPORTED_RPC_METHODS): string {
    const items = methods.map((m) => `<string>${escapeXml(m)}</string>`).join('');
    return this.wrapSoapEnvelope({
      cwmpId,
      cwmpNamespace,
      includeXsd: true,
      bodyXml: `<cwmp:GetRPCMethodsResponse>
      <MethodList soapenc:arrayType="xsd:string[${methods.length}]">${items}</MethodList>
    </cwmp:GetRPCMethodsResponse>`,
    });
  }

  /**
   * A.3.1.1 GetRPCMethods (ACS Calling CPE)
   */
  static buildGetRPCMethods(cwmpId = '1', cwmpNamespace?: string): string {
    return this.wrapSoapEnvelope({
      cwmpId,
      cwmpNamespace,
      bodyXml: `<cwmp:GetRPCMethods/>`,
    });
  }

  /**
   * A.3.3.1 InformResponse (MaxEnvelopes MUST be 1 per Table 35)
   */
  static buildInformResponse(cwmpId = '1', cwmpNamespace?: string, holdRequests?: boolean): string {
    return this.wrapSoapEnvelope({
      cwmpId,
      cwmpNamespace,
      holdRequests,
      bodyXml: `<cwmp:InformResponse>
      <MaxEnvelopes>1</MaxEnvelopes>
    </cwmp:InformResponse>`,
    });
  }

  /**
   * A.3.3.2 TransferCompleteResponse
   */
  static buildTransferCompleteResponse(cwmpId = '1', cwmpNamespace?: string): string {
    return this.wrapSoapEnvelope({
      cwmpId,
      cwmpNamespace,
      bodyXml: `<cwmp:TransferCompleteResponse/>`,
    });
  }

  /**
   * A.4.2.1 KickedResponse (Annex D Web Identity Management)
   */
  static buildKickedResponse(nextUrl: string, cwmpId = '1', cwmpNamespace?: string): string {
    return this.wrapSoapEnvelope({
      cwmpId,
      cwmpNamespace,
      bodyXml: `<cwmp:KickedResponse>
      <NextURL>${escapeXml(nextUrl.slice(0, 1024))}</NextURL>
    </cwmp:KickedResponse>`,
    });
  }

  /**
   * A.4.2.2 RequestDownloadResponse
   */
  static buildRequestDownloadResponse(cwmpId = '1', cwmpNamespace?: string): string {
    return this.wrapSoapEnvelope({
      cwmpId,
      cwmpNamespace,
      bodyXml: `<cwmp:RequestDownloadResponse/>`,
    });
  }

  /**
   * A.4.1.1 GetQueuedTransfers
   */
  static buildGetQueuedTransfers(cwmpId = '1', cwmpNamespace?: string): string {
    return this.wrapSoapEnvelope({
      cwmpId,
      cwmpNamespace,
      bodyXml: `<cwmp:GetQueuedTransfers/>`,
    });
  }

  /**
   * A.4.1.2 ScheduleInform (DelaySeconds MUST be > 0)
   */
  static buildScheduleInform(delaySeconds: number, commandKey = '', cwmpId = '1', cwmpNamespace?: string): string {
    const safeDelay = Math.max(1, Math.floor(delaySeconds || 30));
    const safeKey = String(commandKey || '').slice(0, 32);
    return this.wrapSoapEnvelope({
      cwmpId,
      cwmpNamespace,
      bodyXml: `<cwmp:ScheduleInform>
      <DelaySeconds>${safeDelay}</DelaySeconds>
      <CommandKey>${escapeXml(safeKey)}</CommandKey>
    </cwmp:ScheduleInform>`,
    });
  }

  /**
   * A.4.1.3 SetVouchers (Annex C Signed Vouchers - Base64 XML-Signature array)
   */
  static buildSetVouchers(base64Vouchers: string[], cwmpId = '1', cwmpNamespace?: string): string {
    const items = base64Vouchers.map((v) => `<base64>${escapeXml(v)}</base64>`).join('');
    return this.wrapSoapEnvelope({
      cwmpId,
      cwmpNamespace,
      includeXsd: true,
      bodyXml: `<cwmp:SetVouchers>
      <VoucherList soapenc:arrayType="soapenc:base64[${base64Vouchers.length}]">${items}</VoucherList>
    </cwmp:SetVouchers>`,
    });
  }

  /**
   * A.4.1.4 GetOptions (Annex C Option query; empty string returns all)
   */
  static buildGetOptions(optionName = '', cwmpId = '1', cwmpNamespace?: string): string {
    return this.wrapSoapEnvelope({
      cwmpId,
      cwmpNamespace,
      bodyXml: `<cwmp:GetOptions>
      <OptionName>${escapeXml(optionName.slice(0, 64))}</OptionName>
    </cwmp:GetOptions>`,
    });
  }

  /**
   * A.4.1.5 Upload (1 Vendor Configuration File | 2 Vendor Log File | X <OUI> <id>)
   */
  static buildUpload(params: {
    commandKey?: string;
    fileType: string;
    url: string;
    username?: string;
    password?: string;
    delaySeconds?: number;
    cwmpId?: string;
    cwmpNamespace?: string;
  }): string {
    const delay = Math.max(0, Math.floor(params.delaySeconds || 0));
    return this.wrapSoapEnvelope({
      cwmpId: params.cwmpId || '1',
      cwmpNamespace: params.cwmpNamespace,
      bodyXml: `<cwmp:Upload>
      <CommandKey>${escapeXml((params.commandKey || '').slice(0, 32))}</CommandKey>
      <FileType>${escapeXml((params.fileType || '1 Vendor Configuration File').slice(0, 64))}</FileType>
      <URL>${escapeXml(params.url.slice(0, 256))}</URL>
      <Username>${escapeXml((params.username || '').slice(0, 256))}</Username>
      <Password>${escapeXml((params.password || '').slice(0, 256))}</Password>
      <DelaySeconds>${delay}</DelaySeconds>
    </cwmp:Upload>`,
    });
  }

  /**
   * A.3.2.4 SetParameterAttributes
   */
  static buildSetParameterAttributes(
    items: Array<{
      name: string;
      notificationChange: boolean;
      notification: 0 | 1 | 2;
      accessListChange?: boolean;
      accessList?: string[];
    }>,
    cwmpId = '1',
    cwmpNamespace?: string
  ): string {
    const structs = items
      .map((item) => {
        const acl = item.accessList || ['Subscriber'];
        const aclXml = acl.map((e) => `<string>${escapeXml(e)}</string>`).join('');
        return `<SetParameterAttributesStruct>
        <Name>${escapeXml(item.name.slice(0, 256))}</Name>
        <NotificationChange>${item.notificationChange ? '1' : '0'}</NotificationChange>
        <Notification>${item.notification}</Notification>
        <AccessListChange>${item.accessListChange ? '1' : '0'}</AccessListChange>
        <AccessList soapenc:arrayType="xsd:string[${acl.length}]">${aclXml}</AccessList>
      </SetParameterAttributesStruct>`;
      })
      .join('\n      ');

    return this.wrapSoapEnvelope({
      cwmpId,
      cwmpNamespace,
      includeXsd: true,
      bodyXml: `<cwmp:SetParameterAttributes>
      <ParameterList soapenc:arrayType="cwmp:SetParameterAttributesStruct[${items.length}]">
      ${structs}
      </ParameterList>
    </cwmp:SetParameterAttributes>`,
    });
  }

  /**
   * A.3.2.5 GetParameterAttributes
   */
  static buildGetParameterAttributes(parameterNames: string[], cwmpId = '1', cwmpNamespace?: string): string {
    const items = parameterNames.map((p) => `<string>${escapeXml(p.slice(0, 256))}</string>`).join('');
    return this.wrapSoapEnvelope({
      cwmpId,
      cwmpNamespace,
      includeXsd: true,
      bodyXml: `<cwmp:GetParameterAttributes>
      <ParameterNames soapenc:arrayType="xsd:string[${parameterNames.length}]">${items}</ParameterNames>
    </cwmp:GetParameterAttributes>`,
    });
  }

  /**
   * Section 3.5 Compliant SOAP Fault Response
   */
  static buildSoapFault(
    cwmpId = '1',
    faultCode = 8003,
    faultString?: string,
    cwmpNamespace?: string
  ): string {
    const meta = this.describeFault(faultCode);
    const msg = faultString || meta.description;
    return this.wrapSoapEnvelope({
      cwmpId,
      cwmpNamespace,
      bodyXml: `<soapenv:Fault>
      <faultcode>${meta.soapFaultCode}</faultcode>
      <faultstring>CWMP fault</faultstring>
      <detail>
        <cwmp:Fault>
          <FaultCode>${meta.code}</FaultCode>
          <FaultString>${escapeXml(msg)}</FaultString>
        </cwmp:Fault>
      </detail>
    </soapenv:Fault>`,
    });
  }

  /**
   * Annex G.2.2.3 - Build UDP Connection Request Payload (HTTP/1.1 GET with HMAC-SHA1 sig)
   */
  static buildUdpConnectionRequestPacket(params: {
    udpAddress: string; // e.g. "10.1.1.1:8080" or "203.0.113.5:7547"
    username: string;
    password: string;
    messageId?: number;
    timestampSec?: number;
    cnonce?: string;
  }): { payload: string; host: string; port: number; ts: string; id: string } {
    const [host, rawPort] = params.udpAddress.split(':');
    const port = rawPort ? parseInt(rawPort, 10) : 80;
    const authority = port === 80 ? host : `${host}:${port}`;

    const ts = String(params.timestampSec ?? Math.floor(Date.now() / 1000));
    const id = String(params.messageId ?? Math.floor(1 + Math.random() * 2_000_000_000));
    const un = params.username || '';
    const cn = params.cnonce || crypto.randomBytes(12).toString('hex').toUpperCase();

    // HMAC-SHA1(Key = ConnectionRequestPassword, Text = ts + id + un + cn)
    const text = `${ts}${id}${un}${cn}`;
    const sig = crypto
      .createHmac('sha1', params.password || '')
      .update(text)
      .digest('hex')
      .toUpperCase();

    const qs = `ts=${encodeURIComponent(ts)}&id=${encodeURIComponent(id)}&un=${encodeURIComponent(un)}&cn=${encodeURIComponent(cn)}&sig=${sig}`;
    const requestUri = `http://${authority}?${qs}`;
    const payload = `GET ${requestUri} HTTP/1.1\r\nHost: ${authority}\r\n\r\n`;

    return { payload, host, port, ts, id };
  }
}
