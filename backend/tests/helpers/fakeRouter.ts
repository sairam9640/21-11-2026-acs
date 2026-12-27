import request from 'supertest';

/**
 * A router that behaves like a strict real one: it speaks TR-069 over HTTP with the server under test, refuses
 * XML with undeclared prefixes, rejects a whole change when one setting is unknown, never shows passwords, and
 * runs a test only after it has accepted the request.
 */
export class FakeRouter {
  sent: string[] = [];
  /** Names the router refuses to write */
  readOnly = new Set<string>();
  /** Accepts a write but keeps the old value, as some firmware does */
  ignores = new Set<string>();
  spvStatus = 0;
  onDiagnostic?: (root: string) => void;
  private runDiagnostic: string | null = null;
  private pendingEvents: string[] = [];

  constructor(
    private app: any,
    private slug: string,
    public serial: string,
    public values: Record<string, string>,
    private info = { manufacturer: 'SYROTECH', oui: '00E04C', model: 'SY-GPON-2010' }
  ) {}

  private envelope(body: string, id = '1') {
    return `<?xml version="1.0" encoding="UTF-8"?><soapenv:Envelope xmlns:soapenv="http://schemas.xmlsoap.org/soap/envelope/" xmlns:soapenc="http://schemas.xmlsoap.org/soap/encoding/" xmlns:xsd="http://www.w3.org/2001/XMLSchema" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xmlns:cwmp="urn:dslforum-org:cwmp-1-0"><soapenv:Header><cwmp:ID soapenv:mustUnderstand="1">${id}</cwmp:ID></soapenv:Header><soapenv:Body>${body}</soapenv:Body></soapenv:Envelope>`;
  }

  /** One complete connection to the ACS. Returns the names of the requests the ACS made. */
  async connect(event = '2 PERIODIC'): Promise<string[]> {
    const events = [event, ...this.pendingEvents.splice(0)];
    const calls: string[] = [];
    let cookie = '';
    const post = async (xml: string) => {
      const req = request(this.app).post(`/cwmp/${this.slug}`).set('Content-Type', 'text/xml');
      if (cookie) req.set('Cookie', cookie);
      const res = await req.send(xml);
      const set = res.headers['set-cookie']?.[0];
      if (set) cookie = set.split(';')[0];
      return res.status === 204 ? '' : res.text;
    };
    const root = Object.keys(this.values)[0].split('.')[0];
    const reported = [`${root}.DeviceInfo.SoftwareVersion`, `${root}.ManagementServer.ConnectionRequestURL`].filter((k) => this.values[k]);
    await post(
      this.envelope(
        `<cwmp:Inform><DeviceId><Manufacturer>${this.info.manufacturer}</Manufacturer><OUI>${this.info.oui}</OUI><ProductClass>${this.info.model}</ProductClass><SerialNumber>${this.serial}</SerialNumber></DeviceId><Event soapenc:arrayType="cwmp:EventStruct[${events.length}]">${events
          .map((e) => `<EventStruct><EventCode>${e}</EventCode><CommandKey></CommandKey></EventStruct>`)
          .join('')}</Event><MaxEnvelopes>1</MaxEnvelopes><CurrentTime>2026-12-27T10:00:00</CurrentTime><RetryCount>0</RetryCount><ParameterList>${this.structs(reported)}</ParameterList></cwmp:Inform>`
      )
    );
    let next = await post('');
    for (let i = 0; next && i < 25; i++) {
      this.sent.push(next);
      calls.push(next.match(/<cwmp:(\w+)[ >/]/g)?.map((m) => m.replace(/<cwmp:|[ >/]/g, '')).find((n) => n !== 'ID') || '?');
      next = await post(this.answer(next));
    }
    if (this.runDiagnostic) {
      const rootPath = this.runDiagnostic;
      this.runDiagnostic = null;
      this.values[`${rootPath}DiagnosticsState`] = 'Complete';
      this.onDiagnostic?.(rootPath);
      this.pendingEvents.push('8 DIAGNOSTICS COMPLETE');
    }
    return calls;
  }

  private structs(names: string[]) {
    return names
      .map((n) => `<ParameterValueStruct><Name>${n}</Name><Value xsi:type="xsd:string">${/(password|passphrase|presharedkey)$/i.test(n) ? '' : this.values[n]}</Value></ParameterValueStruct>`)
      .join('');
  }

  private fault(id: string, code: number, text: string, params: string[] = []) {
    return this.envelope(
      `<soapenv:Fault><faultcode>Client</faultcode><faultstring>CWMP fault</faultstring><detail><cwmp:Fault><FaultCode>${code}</FaultCode><FaultString>${text}</FaultString>${params
        .map((p) => `<SetParameterValuesFault><ParameterName>${p}</ParameterName><FaultCode>9005</FaultCode><FaultString>Invalid parameter name</FaultString></SetParameterValuesFault>`)
        .join('')}</cwmp:Fault></detail></soapenv:Fault>`,
      id
    );
  }

  private answer(xml: string): string {
    const id = xml.match(/<cwmp:ID[^>]*>([^<]+)</)?.[1] || '1';
    const used = new Set([...xml.matchAll(/[<\s/]([a-zA-Z]+):[a-zA-Z]/g)].map((m) => m[1]).filter((p) => p !== 'xmlns' && p !== 'http' && p !== 'https'));
    for (const p of used) if (!xml.includes(`xmlns:${p}=`)) return this.fault(id, 9003, `Undeclared XML prefix ${p}`);
    const text = (s: string) => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');

    if (xml.includes('<cwmp:SetParameterValues>')) {
      const items = [...xml.matchAll(/<Name>([^<]+)<\/Name>\s*<Value[^>]*>([^<]*)<\/Value>/g)].map((m) => [text(m[1]), text(m[2])] as const);
      const bad = items.map(([n]) => n).filter((n) => !(n in this.values) || this.readOnly.has(n));
      if (bad.length) return this.fault(id, 9003, 'Invalid arguments', bad);
      for (const [n, v] of items) {
        if (n.endsWith('.DiagnosticsState') && v === 'Requested') this.runDiagnostic = n.replace(/DiagnosticsState$/, '');
        if (!this.ignores.has(n)) this.values[n] = v;
      }
      return this.envelope(`<cwmp:SetParameterValuesResponse><Status>${this.spvStatus}</Status></cwmp:SetParameterValuesResponse>`, id);
    }
    if (xml.includes('<cwmp:GetParameterValues>')) {
      const asked = [...xml.matchAll(/<(?:string|xsd:string)>([^<]+)</g)].map((m) => m[1]);
      const names: string[] = [];
      for (const a of asked) {
        const hit = a.endsWith('.') ? Object.keys(this.values).filter((k) => k.startsWith(a)) : a in this.values ? [a] : [];
        if (hit.length === 0) return this.fault(id, 9005, 'Invalid parameter name');
        names.push(...hit);
      }
      return this.envelope(`<cwmp:GetParameterValuesResponse><ParameterList soapenc:arrayType="cwmp:ParameterValueStruct[${names.length}]">${this.structs(names)}</ParameterList></cwmp:GetParameterValuesResponse>`, id);
    }
    if (xml.includes('<cwmp:GetParameterNames>')) {
      const path = xml.match(/<ParameterPath>([^<]*)</)?.[1] || '';
      const names = Object.keys(this.values).filter((k) => k.startsWith(path));
      if (!names.length) return this.fault(id, 9005, 'Invalid parameter name');
      return this.envelope(`<cwmp:GetParameterNamesResponse><ParameterList soapenc:arrayType="cwmp:ParameterInfoStruct[${names.length}]">${names.map((n) => `<ParameterInfoStruct><Name>${n}</Name><Writable>${this.readOnly.has(n) ? 0 : 1}</Writable></ParameterInfoStruct>`).join('')}</ParameterList></cwmp:GetParameterNamesResponse>`, id);
    }
    if (xml.includes('<cwmp:SetParameterAttributes>')) return this.envelope('<cwmp:SetParameterAttributesResponse/>', id);
    return this.fault(id, 9000, 'Method not supported');
  }
}

export const tr098 = (over: Record<string, string> = {}): Record<string, string> => {
  const wan = 'InternetGatewayDevice.WANDevice.1.WANConnectionDevice.';
  return {
    'InternetGatewayDevice.DeviceInfo.SoftwareVersion': 'V1.2',
    'InternetGatewayDevice.DeviceInfo.UpTime': '1000',
    'InternetGatewayDevice.ManagementServer.URL': 'http://acs.example.net:7547/cwmp/x',
    'InternetGatewayDevice.ManagementServer.ConnectionRequestURL': 'http://10.0.0.2:7547/cr',
    'InternetGatewayDevice.ManagementServer.ConnectionRequestUsername': '',
    'InternetGatewayDevice.ManagementServer.ConnectionRequestPassword': '',
    'InternetGatewayDevice.ManagementServer.PeriodicInformEnable': '1',
    'InternetGatewayDevice.ManagementServer.PeriodicInformInterval': '300',
    'InternetGatewayDevice.LANDevice.1.WLANConfiguration.1.SSID': 'HomeNet',
    'InternetGatewayDevice.LANDevice.1.WLANConfiguration.1.Enable': '1',
    'InternetGatewayDevice.LANDevice.1.WLANConfiguration.1.Channel': '6',
    'InternetGatewayDevice.LANDevice.1.WLANConfiguration.1.BeaconType': '11i',
    'InternetGatewayDevice.LANDevice.1.WLANConfiguration.1.PreSharedKey.1.KeyPassphrase': 'secret-1',
    [`${wan}1.WANIPConnection.1.Name`]: '1_TR069_R_VID_50',
    [`${wan}1.WANIPConnection.1.Enable`]: '1',
    [`${wan}1.WANIPConnection.1.ConnectionStatus`]: 'Connected',
    [`${wan}1.WANIPConnection.1.ExternalIPAddress`]: '10.0.0.2',
    [`${wan}1.WANIPConnection.1.X_CT-COM_ServiceList`]: 'TR069',
    [`${wan}1.X_CT-COM_WANGponLinkConfig.VLANIDMark`]: '50',
    [`${wan}1.X_CT-COM_WANGponLinkConfig.Mode`]: '2',
    [`${wan}2.WANPPPConnection.1.Name`]: '2_INTERNET_R_VID_200',
    [`${wan}2.WANPPPConnection.1.Enable`]: '1',
    [`${wan}2.WANPPPConnection.1.ConnectionStatus`]: 'Connected',
    [`${wan}2.WANPPPConnection.1.ConnectionType`]: 'IP_Routed',
    [`${wan}2.WANPPPConnection.1.ExternalIPAddress`]: '100.64.0.9',
    [`${wan}2.WANPPPConnection.1.Username`]: 'old@isp',
    [`${wan}2.WANPPPConnection.1.Password`]: 'old-pass',
    [`${wan}2.WANPPPConnection.1.NATEnabled`]: '1',
    [`${wan}2.WANPPPConnection.1.X_CT-COM_ServiceList`]: 'INTERNET',
    [`${wan}2.X_CT-COM_WANGponLinkConfig.VLANIDMark`]: '200',
    [`${wan}2.X_CT-COM_WANGponLinkConfig.Mode`]: '2',
    'InternetGatewayDevice.IPPingDiagnostics.DiagnosticsState': 'None',
    'InternetGatewayDevice.IPPingDiagnostics.Host': '',
    'InternetGatewayDevice.IPPingDiagnostics.NumberOfRepetitions': '3',
    'InternetGatewayDevice.IPPingDiagnostics.Timeout': '1000',
    'InternetGatewayDevice.IPPingDiagnostics.SuccessCount': '0',
    'InternetGatewayDevice.IPPingDiagnostics.FailureCount': '0',
    'InternetGatewayDevice.IPPingDiagnostics.AverageResponseTime': '0',
    'InternetGatewayDevice.IPPingDiagnostics.MinimumResponseTime': '0',
    'InternetGatewayDevice.IPPingDiagnostics.MaximumResponseTime': '0',
    'InternetGatewayDevice.DownloadDiagnostics.DiagnosticsState': 'None',
    'InternetGatewayDevice.DownloadDiagnostics.DownloadURL': '',
    'InternetGatewayDevice.DownloadDiagnostics.BOMTime': '0001-01-01T00:00:00',
    'InternetGatewayDevice.DownloadDiagnostics.EOMTime': '0001-01-01T00:00:00',
    'InternetGatewayDevice.DownloadDiagnostics.TestBytesReceived': '0',
    ...over,
  };
};
