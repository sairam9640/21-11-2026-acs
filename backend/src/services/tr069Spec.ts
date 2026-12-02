import crypto from 'crypto';
import { escapeXml } from './cwmpXmlParser.js';

/**
 * TR-069 CPE WAN Management Protocol v1.3 (Issue 1 Amendment 4, July 2011)
 * Backward-compatible with v1.0, v1.1, and v1.2.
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
  CWMP_BBF_1_2: 'urn:broadband-forum-org:cwmp-1-2',
  CWMP_DSL_1_2: 'urn:dslforum-org:cwmp-1-2', // Shared by CWMP v1.2 and v1.3 (cwmp-1-2.xsd / cwmp-1-3.xsd)
  XML_DSIG: 'http://www.w3.org/2000/09/xmldsig#',
} as const;

export const TR069_CONSTANTS = {
  PROTOCOL_VERSION: '1.3',
  SUPPORTED_XSD_SCHEMAS: ['cwmp-1-0.xsd', 'cwmp-1-1.xsd', 'cwmp-1-2.xsd', 'cwmp-1-3.xsd'] as readonly string[],
  IANA_PORT: 7547,
  MIN_SOAP_ENVELOPE_BYTES: 32768,
  MIN_COOKIE_STORAGE_BYTES: 512,
  MAX_CONSECUTIVE_REDIRECTS: 5,
  MIN_SESSION_TIMEOUT_SEC: 30,
  DHCP_UNREACHABLE_TIMEOUT_SEC: 300,
  DHCP_OPTION_60_VENDOR_CLASS: 'dslforum.org',
  DHCP_OPTION_60_ALT_VENDOR_CLASS: 'broadband-forum.org',
  DHCP_OPTION_43_ACS_URL: 1,
  DHCP_OPTION_43_PROVISIONING_CODE: 2,
  DHCP_OPTION_43_RETRY_MIN_WAIT_INTERVAL: 3, // ManagementServer.CWMPRetryMinimumWaitInterval (default 5s)
  DHCP_OPTION_43_RETRY_INTERVAL_MULTIPLIER: 4, // ManagementServer.CWMPRetryIntervalMultiplier (default 2000)
  DEFAULT_CWMP_RETRY_MIN_WAIT_SEC: 5,
  DEFAULT_CWMP_RETRY_INTERVAL_MULTIPLIER: 2000,
  DHCP_OPTION_125_BBF_ENTERPRISE_NUM: 3561,
  STUN_ATTR_CONNECTION_REQUEST_BINDING: 0xc001,
  STUN_ATTR_CONNECTION_REQUEST_BINDING_VALUE: 'broadband-forum.org/TR-111 ',
  STUN_ATTR_BINDING_CHANGE: 0xc002,
  SIGNED_PACKAGE_PREAMBLE_HEX: '32574952455F5350', // 2WIRE_SP
  UNKNOWN_DATETIME: '0001-01-01T00:00:00Z',
} as const;

export const TR069_WINDOW_MODES = {
  AT_ANY_TIME: '1 At Any Time',
  IMMEDIATELY: '2 Immediately',
  WHEN_IDLE: '3 When Idle',
  CONFIRMATION_NEEDED: '4 Confirmation Needed',
} as const;

export const TR069_UPLOAD_FILE_TYPES = {
  VENDOR_CONFIG: '1 Vendor Configuration File',
  VENDOR_LOG: '2 Vendor Log File',
  VENDOR_CONFIG_INSTANCE: '3 Vendor Configuration File', // Append " <i>" per v1.3
  VENDOR_LOG_INSTANCE: '4 Vendor Log File', // Append " <i>" per v1.3
} as const;

export const TR069_AUTONOMOUS_FILE_TYPES = {
  FIRMWARE_IMAGE: '1 Firmware Upgrade Image',
  WEB_CONTENT: '2 Web Content',
  VENDOR_CONFIG: '3 Vendor Configuration File',
  TONE_FILE: '4 Tone File',
  RINGER_FILE: '5 Ringer File',
  VENDOR_CONFIG_INSTANCE: '6 Vendor Configuration File', // "6 Vendor Configuration File <i>"
  VENDOR_LOG_INSTANCE: '7 Vendor Log File', // "7 Vendor Log File <i>"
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
 * Table 7 - Standard Inform Event Codes (TR-069 v1.0–v1.3 Amendment 4)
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
  AUTONOMOUS_TRANSFER_COMPLETE: '10 AUTONOMOUS TRANSFER COMPLETE',
  DU_STATE_CHANGE_COMPLETE: '11 DU STATE CHANGE COMPLETE',
  AUTONOMOUS_DU_STATE_CHANGE_COMPLETE: '12 AUTONOMOUS DU STATE CHANGE COMPLETE',
  M_REBOOT: 'M Reboot',
  M_SCHEDULE_INFORM: 'M ScheduleInform',
  M_DOWNLOAD: 'M Download',
  M_SCHEDULE_DOWNLOAD: 'M ScheduleDownload',
  M_UPLOAD: 'M Upload',
  M_CHANGE_DU_STATE: 'M ChangeDUState',
} as const;

/**
 * Table 84 (Amendment 4) - CPE Fault Codes (9000-9032) & ACS Fault Codes (8000-8005)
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
  // CPE Fault Codes (9000-9032)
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
  9014: { description: 'File transfer failure: unable to join multicast group', soapFaultCode: 'Server', source: 'CPE' },
  9015: { description: 'File transfer failure: unable to contact file server', soapFaultCode: 'Server', source: 'CPE' },
  9016: { description: 'File transfer failure: unable to access file', soapFaultCode: 'Server', source: 'CPE' },
  9017: { description: 'File transfer failure: unable to complete download', soapFaultCode: 'Server', source: 'CPE' },
  9018: { description: 'File transfer failure: file corrupted', soapFaultCode: 'Server', source: 'CPE' },
  9019: { description: 'File transfer failure: file authentication failure', soapFaultCode: 'Server', source: 'CPE' },
  9020: { description: 'File transfer failure: unable to complete download within specified time windows', soapFaultCode: 'Server', source: 'CPE' },
  9021: { description: 'Cancelation of file transfer not permitted in current transfer state', soapFaultCode: 'Server', source: 'CPE' },
  9022: { description: 'Invalid UUID format', soapFaultCode: 'Client', source: 'CPE' },
  9023: { description: 'Unknown Execution Environment', soapFaultCode: 'Client', source: 'CPE' },
  9024: { description: 'Disabled Execution Environment', soapFaultCode: 'Server', source: 'CPE' },
  9025: { description: 'Deployment Unit to Execution Environment mismatch', soapFaultCode: 'Client', source: 'CPE' },
  9026: { description: 'Duplicate Deployment Unit', soapFaultCode: 'Client', source: 'CPE' },
  9027: { description: 'System resources exceeded', soapFaultCode: 'Server', source: 'CPE' },
  9028: { description: 'Unknown Deployment Unit', soapFaultCode: 'Client', source: 'CPE' },
  9029: { description: 'Invalid Deployment Unit State', soapFaultCode: 'Server', source: 'CPE' },
  9030: { description: 'Invalid Deployment Unit Update - Downgrade not permitted', soapFaultCode: 'Server', source: 'CPE' },
  9031: { description: 'Invalid Deployment Unit Update - Version not specified', soapFaultCode: 'Client', source: 'CPE' },
  9032: { description: 'Invalid Deployment Unit Update - Version already exists', soapFaultCode: 'Client', source: 'CPE' },
};

/**
 * Table 5 - Baseline + Optional ACS Supported RPC Methods (TR-069 v1.3)
 */
export const ACS_SUPPORTED_RPC_METHODS: string[] = [
  'Inform',
  'GetRPCMethods',
  'TransferComplete',
  'AutonomousTransferComplete',
  'DUStateChangeComplete',
  'AutonomousDUStateChangeComplete',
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
  'ScheduleDownload',
  'CancelTransfer',
  'Upload',
  'FactoryReset',
  'GetQueuedTransfers',
  'GetAllQueuedTransfers',
  'ScheduleInform',
  'ChangeDUState',
  'SetVouchers',
  'GetOptions',
];

export class Tr069Spec {
  /**
   * Resolves the CWMP XML namespace to use when replying to a CPE (Sec 3.5 / 3.7.2.1):
   * - Maintains strict v1.0 fallback: if an Inform / session began in cwmp-1-0, reply in cwmp-1-0
   *   and never upgrade namespaces mid-session.
   * - Otherwise mirrors urn:broadband-forum-org or urn:dslforum-org cwmp-1-0 / cwmp-1-1 / cwmp-1-2.
   */
  static resolveCwmpNamespace(preferred?: string, lockedSessionNamespace?: string): string {
    const isValid = (val?: string): val is string =>
      Boolean(val && /^urn:(?:broadband-forum-org|dslforum-org):cwmp-\d+-\d+$/i.test(val.trim()));

    if (isValid(lockedSessionNamespace)) {
      return lockedSessionNamespace.trim();
    }
    if (isValid(preferred)) {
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
   * Wraps a CWMP SOAP Body payload in a TR-069 v1.0–v1.3 compliant SOAP 1.1 Envelope
   */
  static wrapSoapEnvelope(options: {
    bodyXml: string;
    cwmpId?: string;
    cwmpNamespace?: string;
    lockedSessionNamespace?: string;
    holdRequests?: boolean;
    sessionTimeout?: number;
    includeXsd?: boolean;
  }): string {
    const ns = this.resolveCwmpNamespace(options.cwmpNamespace, options.lockedSessionNamespace);
    const safeId = (options.cwmpId || '1').replace(/[<>&"']/g, '');
    const xsdAttrs = options.includeXsd
      ? ` xmlns:xsd="${TR069_NAMESPACES.XSD}" xmlns:xsi="${TR069_NAMESPACES.XSI}"`
      : '';
    const holdHeader = options.holdRequests !== undefined
      ? `\n    <cwmp:HoldRequests soapenv:mustUnderstand="1">${options.holdRequests ? '1' : '0'}</cwmp:HoldRequests>`
      : '';
    const timeoutVal = options.sessionTimeout !== undefined ? Math.floor(Number(options.sessionTimeout)) : NaN;
    const timeoutHeader = !isNaN(timeoutVal) && timeoutVal >= TR069_CONSTANTS.MIN_SESSION_TIMEOUT_SEC
      ? `\n    <cwmp:SessionTimeout soapenv:mustUnderstand="0">${timeoutVal}</cwmp:SessionTimeout>`
      : '';

    return `<?xml version="1.0" encoding="UTF-8"?>
<soapenv:Envelope xmlns:soapenv="${TR069_NAMESPACES.SOAP_ENV}" xmlns:soapenc="${TR069_NAMESPACES.SOAP_ENC}" xmlns:cwmp="${ns}"${xsdAttrs}>
  <soapenv:Header>
    <cwmp:ID soapenv:mustUnderstand="1">${safeId}</cwmp:ID>${holdHeader}${timeoutHeader}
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
   * TR-069 v1.3 REQUIRED ACS RPC: AutonomousTransferCompleteResponse
   */
  static buildAutonomousTransferCompleteResponse(cwmpId = '1', cwmpNamespace?: string): string {
    return this.wrapSoapEnvelope({
      cwmpId,
      cwmpNamespace,
      bodyXml: `<cwmp:AutonomousTransferCompleteResponse/>`,
    });
  }

  /**
   * TR-069 v1.3 Software Module Management: DUStateChangeCompleteResponse
   */
  static buildDUStateChangeCompleteResponse(cwmpId = '1', cwmpNamespace?: string): string {
    return this.wrapSoapEnvelope({
      cwmpId,
      cwmpNamespace,
      bodyXml: `<cwmp:DUStateChangeCompleteResponse/>`,
    });
  }

  /**
   * TR-069 v1.3 Software Module Management: AutonomousDUStateChangeCompleteResponse
   */
  static buildAutonomousDUStateChangeCompleteResponse(cwmpId = '1', cwmpNamespace?: string): string {
    return this.wrapSoapEnvelope({
      cwmpId,
      cwmpNamespace,
      bodyXml: `<cwmp:AutonomousDUStateChangeCompleteResponse/>`,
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
   * TR-069 v1.3 Optional CPE RPC: GetAllQueuedTransfers
   */
  static buildGetAllQueuedTransfers(cwmpId = '1', cwmpNamespace?: string): string {
    return this.wrapSoapEnvelope({
      cwmpId,
      cwmpNamespace,
      bodyXml: `<cwmp:GetAllQueuedTransfers/>`,
    });
  }

  /**
   * TR-069 v1.3 Optional CPE RPC: CancelTransfer
   */
  static buildCancelTransfer(commandKey: string, cwmpId = '1', cwmpNamespace?: string): string {
    const safeKey = String(commandKey || '').slice(0, 32);
    return this.wrapSoapEnvelope({
      cwmpId,
      cwmpNamespace,
      bodyXml: `<cwmp:CancelTransfer>
      <CommandKey>${escapeXml(safeKey)}</CommandKey>
    </cwmp:CancelTransfer>`,
    });
  }

  /**
   * TR-069 v1.3 Optional CPE RPC: ScheduleDownload (TimeWindowStruct[1:2])
   */
  static buildScheduleDownload(params: {
    commandKey?: string;
    fileType?: string;
    url: string;
    username?: string;
    password?: string;
    fileSize?: number;
    targetFileName?: string;
    timeWindowList: Array<{
      windowStart: number;
      windowEnd: number;
      windowMode: '1 At Any Time' | '2 Immediately' | '3 When Idle' | '4 Confirmation Needed' | string;
      userMessage?: string;
      maxRetries?: number;
    }>;
    cwmpId?: string;
    cwmpNamespace?: string;
  }): string {
    const windows = (params.timeWindowList && params.timeWindowList.length > 0
      ? params.timeWindowList.slice(0, 2)
      : [{ windowStart: 0, windowEnd: 3600, windowMode: TR069_WINDOW_MODES.AT_ANY_TIME, userMessage: '', maxRetries: -1 }]
    );
    const windowStructs = windows
      .map((w) => `<TimeWindowStruct>
        <WindowStart>${Math.max(0, Math.floor(Number(w.windowStart || 0)))}</WindowStart>
        <WindowEnd>${Math.max(0, Math.floor(Number(w.windowEnd || 3600)))}</WindowEnd>
        <WindowMode>${escapeXml((w.windowMode || TR069_WINDOW_MODES.AT_ANY_TIME).slice(0, 64))}</WindowMode>
        <UserMessage>${escapeXml((w.userMessage || '').slice(0, 256))}</UserMessage>
        <MaxRetries>${w.maxRetries !== undefined ? Math.floor(Number(w.maxRetries)) : -1}</MaxRetries>
      </TimeWindowStruct>`)
      .join('\n      ');

    return this.wrapSoapEnvelope({
      cwmpId: params.cwmpId || '1',
      cwmpNamespace: params.cwmpNamespace,
      includeXsd: true,
      bodyXml: `<cwmp:ScheduleDownload>
      <CommandKey>${escapeXml((params.commandKey || '').slice(0, 32))}</CommandKey>
      <FileType>${escapeXml((params.fileType || '1 Firmware Upgrade Image').slice(0, 64))}</FileType>
      <URL>${escapeXml(params.url.slice(0, 256))}</URL>
      <Username>${escapeXml((params.username || '').slice(0, 256))}</Username>
      <Password>${escapeXml((params.password || '').slice(0, 256))}</Password>
      <FileSize>${Math.max(0, Math.floor(Number(params.fileSize || 0)))}</FileSize>
      <TargetFileName>${escapeXml((params.targetFileName || '').slice(0, 256))}</TargetFileName>
      <TimeWindowList soapenc:arrayType="cwmp:TimeWindowStruct[${windows.length}]">
      ${windowStructs}
      </TimeWindowList>
    </cwmp:ScheduleDownload>`,
    });
  }

  /**
   * TR-069 v1.3 Software Module Management: ChangeDUState (InstallOpStruct | UpdateOpStruct | UninstallOpStruct)
   */
  static buildChangeDUState(params: {
    commandKey?: string;
    operations: Array<
      | { type: 'Install'; url: string; uuid?: string; username?: string; password?: string; executionEnvRef?: string }
      | { type: 'Update'; uuid?: string; version?: string; url?: string; username?: string; password?: string }
      | { type: 'Uninstall'; uuid: string; version?: string; executionEnvRef?: string }
    >;
    cwmpId?: string;
    cwmpNamespace?: string;
  }): string {
    const opsXml = (params.operations || []).map((op) => {
      if (op.type === 'Install') {
        const uuid = op.uuid || this.buildUuidV3FromName(op.url);
        return `<Operations xsi:type="cwmp:InstallOpStruct">
        <URL>${escapeXml(op.url.slice(0, 1024))}</URL>
        <UUID>${escapeXml(uuid)}</UUID>
        <Username>${escapeXml((op.username || '').slice(0, 256))}</Username>
        <Password>${escapeXml((op.password || '').slice(0, 256))}</Password>
        <ExecutionEnvRef>${escapeXml((op.executionEnvRef || '').slice(0, 256))}</ExecutionEnvRef>
      </Operations>`;
      }
      if (op.type === 'Update') {
        const uuid = op.uuid || (op.url ? this.buildUuidV3FromName(op.url) : '');
        return `<Operations xsi:type="cwmp:UpdateOpStruct">
        <UUID>${escapeXml(uuid)}</UUID>
        <Version>${escapeXml((op.version || '').slice(0, 32))}</Version>
        <URL>${escapeXml((op.url || '').slice(0, 1024))}</URL>
        <Username>${escapeXml((op.username || '').slice(0, 256))}</Username>
        <Password>${escapeXml((op.password || '').slice(0, 256))}</Password>
      </Operations>`;
      }
      return `<Operations xsi:type="cwmp:UninstallOpStruct">
        <UUID>${escapeXml(op.uuid)}</UUID>
        <Version>${escapeXml((op.version || '').slice(0, 32))}</Version>
        <ExecutionEnvRef>${escapeXml((op.executionEnvRef || '').slice(0, 256))}</ExecutionEnvRef>
      </Operations>`;
    }).join('\n      ');

    return this.wrapSoapEnvelope({
      cwmpId: params.cwmpId || '1',
      cwmpNamespace: params.cwmpNamespace,
      includeXsd: true,
      bodyXml: `<cwmp:ChangeDUState>
      ${opsXml}
      <CommandKey>${escapeXml((params.commandKey || '').slice(0, 32))}</CommandKey>
    </cwmp:ChangeDUState>`,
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
   * A.4.1.5 Upload (1 Vendor Config | 2 Vendor Log | 3 Vendor Config <i> | 4 Vendor Log <i> | X <OUI> <id>)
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

  /**
   * TR-069 v1.3 Software Module Management: RFC 4122 Version 3 UUID generator (MD5 namespace-based)
   */
  static buildUuidV3FromName(
    name: string,
    namespaceUuid = '6ba7b810-9dad-11d1-80b4-00c04fd430c8' // RFC 4122 DNS namespace
  ): string {
    const cleanNs = namespaceUuid.replace(/[^0-9a-f]/gi, '');
    const nsBytes = Buffer.from(cleanNs.padEnd(32, '0').slice(0, 32), 'hex');
    const hash = crypto.createHash('md5').update(Buffer.concat([nsBytes, Buffer.from(name || '', 'utf8')])).digest();
    hash[6] = (hash[6] & 0x0f) | 0x30; // Version 3
    hash[8] = (hash[8] & 0x3f) | 0x80; // RFC 4122 variant
    const hex = hash.toString('hex');
    return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20, 32)}`;
  }

  /**
   * Sec 3.2.1.1 / Table 3 Dynamic Retry Formula:
   * min = m * (k / 1000)^(n - 1), max = m * (k / 1000)^n (n clamped to 1..10)
   * Defaults: CWMPRetryMinimumWaitInterval m=5s (DHCP Opt 3), CWMPRetryIntervalMultiplier k=2000 (DHCP Opt 4).
   */
  static computeRetryIntervalRange(
    attempt: number,
    minWaitIntervalSec: number = TR069_CONSTANTS.DEFAULT_CWMP_RETRY_MIN_WAIT_SEC,
    multiplier: number = TR069_CONSTANTS.DEFAULT_CWMP_RETRY_INTERVAL_MULTIPLIER
  ): { attempt: number; minSec: number; maxSec: number } {
    const n = Math.min(10, Math.max(1, Math.floor(attempt || 1)));
    const m = minWaitIntervalSec > 0 ? minWaitIntervalSec : TR069_CONSTANTS.DEFAULT_CWMP_RETRY_MIN_WAIT_SEC;
    const factor = (multiplier >= 1000 ? multiplier : TR069_CONSTANTS.DEFAULT_CWMP_RETRY_INTERVAL_MULTIPLIER) / 1000;
    const minSec = Math.round(m * Math.pow(factor, n - 1));
    const maxSec = Math.round(m * Math.pow(factor, n));
    return { attempt: n, minSec, maxSec };
  }

  /**
   * Sec 3.6.1 / App II: Ensures ACS never emits `[alias]` instance addressing in TR-069 RPCs
   * unless `ManagementServer.AliasBasedAddressing === true` was reported by the CPE.
   */
  static sanitizeAliasPathForAddressing(path: string, aliasBasedAddressing?: boolean): string {
    if (!path || aliasBasedAddressing === true) return path;
    // Strip bracketed `[alias]` instance segments if CPE has not enabled AliasBasedAddressing
    return path.replace(/\.\[[^\]]+\]\./g, '.').replace(/\.\[[^\]]+\]$/g, '');
  }

  static hasAliasAddressingToken(path: string): boolean {
    return /\.\[[^\]]+\](?:\.|$)/.test(path || '');
  }
}
