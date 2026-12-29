import { Router, Request, Response } from 'express';
import { CwmpService } from '../services/cwmpService.js';
import { CwmpXmlParser } from '../services/cwmpXmlParser.js';
import { UspService } from '../services/uspService.js';
import { cwmpDigestAuthMiddleware } from '../middleware/cwmpAuth.js';
import { authenticateToken } from '../middleware/auth.js';
import { Tenant } from '../models/Tenant.js';

export const cwmpRouter = Router();

// Apply TR-069 RFC 2617 HTTP Digest Authentication on CPE POST requests
cwmpRouter.use(cwmpDigestAuthMiddleware as any);

/**
 * 100% Native TR-069 CWMP Inbound Inform & RPC Handler
 * Handles SOAP HTTP POST requests from CPEs (routers/ONTs) directly
 */
async function handleCwmpPost(req: Request, res: Response) {
  try {
    let rawBody = '';
    if (typeof req.body === 'string') {
      rawBody = req.body;
    } else if (Buffer.isBuffer(req.body)) {
      rawBody = req.body.toString('utf-8');
    } else if (req.body && typeof req.body === 'object') {
      if (Object.keys(req.body).length === 0) {
        rawBody = '';
      } else {
        try {
          rawBody = JSON.stringify(req.body);
        } catch {
          rawBody = '';
        }
      }
    }

    const clientIp = (req.headers['x-forwarded-for'] as string)?.split(',')[0].trim() || req.socket.remoteAddress || '127.0.0.1';
    const hostHeader = (req.headers['x-forwarded-host'] as string) || (req.headers['host'] as string);
    const pathOrQuerySlug = req.params?.tenantSlug || (req.query?.tenant as string) || (req.query?.slug as string);

    // Unique connection key combining IP and remote port to prevent cross-device CGNAT collisions
    const remotePort = req.socket.remotePort || 0;
    const connectionKey = `${clientIp}:${remotePort}`;

    // Extract TR-069 Session ID from HTTP Cookie (cwmpSession or sessionID)
    const cookieHeader = req.headers.cookie;
    const incomingSessionId =
      CwmpService.extractSessionCookie(cookieHeader) ||
      (req.headers['x-cwmp-session'] as string) ||
      undefined;

    const isEmptyPost =
      !rawBody ||
      rawBody.trim().length === 0 ||
      rawBody === '{}' ||
      rawBody === '[]' ||
      rawBody === '[object Object]' ||
      rawBody.includes('<soapenv:Body/>') ||
      rawBody.includes('<soapenv:Body></soapenv:Body>') ||
      rawBody.includes('<Body/>') ||
      rawBody.includes('<Body></Body>');

    const endCwmpSession = () => {
      res.setHeader('Content-Length', '0');
      res.setHeader('Connection', 'close'); // Clean TCP socket closure prevents embedded ONT CWMP daemons from hanging
      return res.status(204).end();
    };

    // Section 3.7.2.4: Non-empty invalid XML / non-SOAP body MUST receive HTTP 400 Bad Request (with NO SOAP content)
    if (!isEmptyPost && !CwmpXmlParser.isValidSoapEnvelope(rawBody)) {
      console.warn(`[Native CWMP REJECT] Invalid XML or SOAP structure from ${connectionKey} -> HTTP 400 Bad Request`);
      res.setHeader('Content-Type', 'text/plain; charset=utf-8');
      return res.status(400).send('Malformed XML or invalid TR-069 SOAP Envelope');
    }

    // 0. If GetRPCMethods from CPE (REQUIRED by TR-069 v1.1 Table 5)
    if (/(?:<\s*|:\s*)GetRPCMethods[\s/>]/i.test(rawBody) && !rawBody.includes('GetRPCMethodsResponse')) {
      const rpcRespXml = await CwmpService.handleGetRpcMethods(rawBody, clientIp, incomingSessionId, connectionKey);
      if (incomingSessionId) {
        res.setHeader('Set-Cookie', `cwmpSession=${incomingSessionId}; Path=/; HttpOnly`);
      }
      console.log(`[Native CWMP OUT] GetRPCMethodsResponse to ${connectionKey} | Status: 200`);
      res.setHeader('Content-Type', 'text/xml; charset=utf-8');
      return res.status(200).send(rpcRespXml);
    }

    // 0b. If RequestDownload from CPE (Annex A.4.2.2)
    if (/(?:<\s*|:\s*)RequestDownload[\s>]/i.test(rawBody) && !rawBody.includes('RequestDownloadResponse')) {
      const reqDlResp = await CwmpService.handleRequestDownload(rawBody, clientIp, incomingSessionId, connectionKey);
      if (incomingSessionId) {
        res.setHeader('Set-Cookie', `cwmpSession=${incomingSessionId}; Path=/; HttpOnly`);
      }
      console.log(`[Native CWMP OUT] RequestDownloadResponse to ${connectionKey} | Status: 200`);
      res.setHeader('Content-Type', 'text/xml; charset=utf-8');
      return res.status(200).send(reqDlResp);
    }

    // 0c. If Kicked from CPE (Annex A.4.2.1 / Annex D Web Identity Management)
    if (/(?:<\s*|:\s*)Kicked[\s>]/i.test(rawBody) && !rawBody.includes('KickedResponse')) {
      const kickedResp = await CwmpService.handleKicked(rawBody, clientIp, incomingSessionId, connectionKey);
      if (incomingSessionId) {
        res.setHeader('Set-Cookie', `cwmpSession=${incomingSessionId}; Path=/; HttpOnly`);
      }
      console.log(`[Native CWMP OUT] KickedResponse to ${connectionKey} | Status: 200`);
      res.setHeader('Content-Type', 'text/xml; charset=utf-8');
      return res.status(200).send(kickedResp);
    }

    // 1. If GetParameterNamesResponse from CPE
    if (rawBody.includes('GetParameterNamesResponse')) {
      const gpnNextRpc = await CwmpService.handleParameterNamesResponse(rawBody, clientIp, incomingSessionId, hostHeader, pathOrQuerySlug, connectionKey);
      if (gpnNextRpc) {
        console.log(`[Native CWMP OUT] GPN Next RPC to ${connectionKey} | Status: 200 | Length: ${gpnNextRpc.length}`);
        res.setHeader('Content-Type', 'text/xml; charset=utf-8');
        return res.status(200).send(gpnNextRpc);
      }
      return endCwmpSession();
    }

    // 1b-auto. If AutonomousTransferComplete from CPE (TR-069 v1.3 Table 5 REQUIRED - must precede TransferComplete check)
    if (rawBody.includes('AutonomousTransferComplete') && !rawBody.includes('AutonomousTransferCompleteResponse')) {
      const atcResponseXml = await CwmpService.handleAutonomousTransferComplete(rawBody, clientIp, incomingSessionId, connectionKey);
      console.log(`[Native CWMP OUT] AutonomousTransferCompleteResponse to ${connectionKey} | Status: 200`);
      res.setHeader('Content-Type', 'text/xml; charset=utf-8');
      return res.status(200).send(atcResponseXml);
    }

    // 1b. If TransferComplete from CPE (firmware/upload transfer completion)
    if (rawBody.includes('TransferComplete') && !rawBody.includes('TransferCompleteResponse')) {
      const tcResponseXml = await CwmpService.handleTransferComplete(rawBody, clientIp, incomingSessionId, connectionKey);
      console.log(`[Native CWMP OUT] TransferCompleteResponse to ${connectionKey} | Status: 200`);
      res.setHeader('Content-Type', 'text/xml; charset=utf-8');
      return res.status(200).send(tcResponseXml);
    }

    // 1b-du. If AutonomousDUStateChangeComplete or DUStateChangeComplete from CPE (TR-069 v1.3 Software Module Mgmt)
    if (
      (rawBody.includes('AutonomousDUStateChangeComplete') && !rawBody.includes('AutonomousDUStateChangeCompleteResponse')) ||
      (rawBody.includes('DUStateChangeComplete') && !rawBody.includes('DUStateChangeCompleteResponse'))
    ) {
      const isAutonomous = rawBody.includes('AutonomousDUStateChangeComplete');
      const duRespXml = await CwmpService.handleDUStateChangeComplete(rawBody, clientIp, incomingSessionId, connectionKey, isAutonomous);
      console.log(`[Native CWMP OUT] ${isAutonomous ? 'AutonomousDUStateChangeCompleteResponse' : 'DUStateChangeCompleteResponse'} to ${connectionKey} | Status: 200`);
      res.setHeader('Content-Type', 'text/xml; charset=utf-8');
      return res.status(200).send(duRespXml);
    }

    // 1c. If DownloadResponse, ScheduleDownloadResponse, or UploadResponse from CPE
    if (rawBody.includes('DownloadResponse') || rawBody.includes('ScheduleDownloadResponse') || rawBody.includes('UploadResponse')) {
      await CwmpService.handleDownloadResponse(rawBody, clientIp, incomingSessionId, connectionKey);
      const nextAfterTransfer = await CwmpService.checkPendingRpcOrPoll(clientIp, incomingSessionId, hostHeader, pathOrQuerySlug, connectionKey);
      if (nextAfterTransfer) {
        res.setHeader('Content-Type', 'text/xml; charset=utf-8');
        return res.status(200).send(nextAfterTransfer);
      }
      return endCwmpSession();
    }

    // 1d. If RebootResponse / FactoryResetResponse / ScheduleInformResponse / SetVouchersResponse from CPE
    if (
      rawBody.includes('RebootResponse') ||
      rawBody.includes('FactoryResetResponse') ||
      rawBody.includes('ScheduleInformResponse') ||
      rawBody.includes('SetVouchersResponse')
    ) {
      console.log(`[Native CWMP IN] CPE returned Reboot/FactoryReset/ScheduleInform/SetVouchers Response from ${connectionKey}`);
      if (incomingSessionId) {
        res.setHeader('Set-Cookie', `cwmpSession=${incomingSessionId}; Path=/; HttpOnly`);
      }
      await CwmpService.handleParameterValuesResponse(rawBody, clientIp, incomingSessionId, hostHeader, pathOrQuerySlug, connectionKey);
      return endCwmpSession();
    }

    // 2. If GetParameterValuesResponse / SetParameterValuesResponse / AddObjectResponse / DeleteObjectResponse / ParameterAttributes / GetRPCMethodsResponse / GetQueuedTransfersResponse / GetAllQueuedTransfersResponse / CancelTransferResponse / ChangeDUStateResponse / GetOptionsResponse / Fault
    if (
      rawBody.includes('GetParameterValuesResponse') ||
      rawBody.includes('SetParameterValuesResponse') ||
      rawBody.includes('AddObjectResponse') ||
      rawBody.includes('DeleteObjectResponse') ||
      rawBody.includes('SetParameterAttributesResponse') ||
      rawBody.includes('GetParameterAttributesResponse') ||
      rawBody.includes('GetRPCMethodsResponse') ||
      rawBody.includes('GetAllQueuedTransfersResponse') ||
      rawBody.includes('GetQueuedTransfersResponse') ||
      rawBody.includes('CancelTransferResponse') ||
      rawBody.includes('ChangeDUStateResponse') ||
      rawBody.includes('GetOptionsResponse') ||
      (rawBody.includes('Fault') && !/(?:<\s*|:\s*)Inform[\s>]/i.test(rawBody))
    ) {
      if (incomingSessionId) {
        res.setHeader('Set-Cookie', `cwmpSession=${incomingSessionId}; Path=/; HttpOnly`);
      }
      const nextRpc = await CwmpService.handleParameterValuesResponse(rawBody, clientIp, incomingSessionId, hostHeader, pathOrQuerySlug, connectionKey);
      if (nextRpc) {
        console.log(`[Native CWMP OUT] Chained Next RPC to ${connectionKey} | Status: 200 | Length: ${nextRpc.length}`);
        res.setHeader('Content-Type', 'text/xml; charset=utf-8');
        return res.status(200).send(nextRpc);
      }
      return endCwmpSession();
    }

    // 3. If genuine Inform XML from CPE (handles all prefixes like cwmp:Inform, soap:Inform, or unprefixed <Inform)
    const isInform = /(?:<\s*|:\s*)Inform[\s>]/i.test(rawBody);
    if (isInform) {
      const informResult = await CwmpService.handleInform(rawBody, clientIp, hostHeader, pathOrQuerySlug, connectionKey);
      res.setHeader('Set-Cookie', `cwmpSession=${informResult.sessionId}; Path=/; HttpOnly`);
      res.setHeader('Content-Type', 'text/xml; charset=utf-8');
      console.log(`[Native CWMP OUT] InformResponse to ${connectionKey} | Session: ${informResult.sessionId} | Status: 200`);
      return res.status(200).send(informResult.responseXml);
    }

    // 4. If empty POST (CPE asks if ACS has pending RPCs)
    if (isEmptyPost) {
      const pendingRpcXml = await CwmpService.checkPendingRpcOrPoll(clientIp, incomingSessionId, hostHeader, pathOrQuerySlug, connectionKey);
      if (pendingRpcXml) {
        console.log(`[Native CWMP OUT] Outbound RPC to ${connectionKey} on empty POST | Status: 200 | Length: ${pendingRpcXml.length}`);
        res.setHeader('Content-Type', 'text/xml; charset=utf-8');
        return res.status(200).send(pendingRpcXml);
      }
      return endCwmpSession();
    }

    // Section 3.5 (fn 4) & Table 61: Unrecognized CWMP SOAP method MUST receive ACS Fault 8000 (Method not supported) with HTTP 200
    const fallbackId = CwmpXmlParser.extractTag(rawBody, 'ID') || '1';
    const incomingNs = CwmpXmlParser.detectCwmpNamespace(rawBody);
    res.setHeader('Content-Type', 'text/xml; charset=utf-8');
    return res.status(200).send(CwmpService.buildSoapFault(fallbackId, 8000, 'Method not supported', incomingNs));
  } catch (error: any) {
    console.error('[Native CWMP Error]:', error);
    res.setHeader('Content-Type', 'text/xml; charset=utf-8');
    return res.status(200).send(CwmpService.buildSoapFault('1', 8002, 'Internal error'));
  }
}

const handleCwmpProbe = (req: Request, res: Response) => {
  res.setHeader('Content-Type', 'text/plain; charset=utf-8');
  res.status(200).send('Native Enterprise TR-069 CWMP ACS Engine Active & Online');
};

// Inbound Native CWMP standard routes
cwmpRouter.post('/', handleCwmpPost);
cwmpRouter.post('/cwmp', handleCwmpPost);
cwmpRouter.post('/inform', handleCwmpPost);
cwmpRouter.post('/tr069', handleCwmpPost);
cwmpRouter.post('/tr69', handleCwmpPost);
cwmpRouter.post('/acs', handleCwmpPost);
cwmpRouter.post('/service/tr069', handleCwmpPost);
cwmpRouter.post('/service/tr69', handleCwmpPost);
cwmpRouter.post('/openacs/service/tr069', handleCwmpPost);
cwmpRouter.post('/genieacs', handleCwmpPost);

// Inbound Native CWMP tenant-specific routes
cwmpRouter.post('/cwmp/:tenantSlug', handleCwmpPost);
cwmpRouter.post('/inform/:tenantSlug', handleCwmpPost);
cwmpRouter.post('/tr069/:tenantSlug', handleCwmpPost);
cwmpRouter.post('/tr69/:tenantSlug', handleCwmpPost);
cwmpRouter.post('/acs/:tenantSlug', handleCwmpPost);
cwmpRouter.post('/service/tr069/:tenantSlug', handleCwmpPost);
cwmpRouter.post('/service/tr69/:tenantSlug', handleCwmpPost);
cwmpRouter.post('/genieacs/:tenantSlug', handleCwmpPost);
cwmpRouter.post('/:tenantSlug', handleCwmpPost);

// Probe endpoints (for ONT connectivity check / HTTP GET probe)
cwmpRouter.get('/', handleCwmpProbe);
cwmpRouter.get('/cwmp', handleCwmpProbe);
cwmpRouter.get('/inform', handleCwmpProbe);
cwmpRouter.get('/tr069', handleCwmpProbe);
cwmpRouter.get('/tr69', handleCwmpProbe);
cwmpRouter.get('/acs', handleCwmpProbe);
cwmpRouter.get('/service/tr069', handleCwmpProbe);
cwmpRouter.get('/service/tr69', handleCwmpProbe);
cwmpRouter.get('/cwmp/:tenantSlug', handleCwmpProbe);
cwmpRouter.get('/inform/:tenantSlug', handleCwmpProbe);
cwmpRouter.get('/tr069/:tenantSlug', handleCwmpProbe);
cwmpRouter.get('/tr69/:tenantSlug', handleCwmpProbe);
cwmpRouter.get('/acs/:tenantSlug', handleCwmpProbe);
cwmpRouter.get('/service/tr069/:tenantSlug', handleCwmpProbe);
cwmpRouter.get('/service/tr69/:tenantSlug', handleCwmpProbe);
cwmpRouter.get('/genieacs/:tenantSlug', handleCwmpProbe);
cwmpRouter.get('/:tenantSlug', handleCwmpProbe);

/**
 * TR-369 / USP Inbound Endpoint
 */
cwmpRouter.post('/usp', async (req: Request, res: Response) => {
  try {
    const clientIp = (req.headers['x-forwarded-for'] as string)?.split(',')[0].trim() || req.socket.remoteAddress || '127.0.0.1';
    const hostHeader = req.headers['host'];
    const body = req.body;
    if (body && body.endpointId) {
      const result = await UspService.handleUspMessage(body, clientIp, hostHeader);
      return res.json(result);
    }
    return res.status(400).json({ success: false, error: 'Invalid USP payload' });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: err.message });
  }
});

/**
 * Operator / Superadmin API to get CWMP ACS Status & Recent Router Hits (Strictly Tenant-Isolated)
 */
cwmpRouter.get('/api/v1/operator/cwmp/status', authenticateToken as any, async (req: Request, res: Response) => {
  try {
    const user = (req as any).user;
    const isSuperAdmin = user?.role === 'super_admin';
    if (!isSuperAdmin && (!user?.tenantId || ['customer', 'technician'].includes(user.role))) {
      return res.status(403).json({ success: false, error: 'You do not have access to the ACS settings.' });
    }

    // Staff always see their own ISP. Only the super admin may choose one.
    const requestedSlug = String(req.headers['x-tenant-slug'] || '').trim().toLowerCase();
    const tenant: any = isSuperAdmin
      ? requestedSlug && (await Tenant.findOne({ slug: requestedSlug }).select('slug cwmpPassword').lean())
      : await Tenant.findById(user.tenantId).select('slug cwmpPassword').lean();
    const tenantSlug = tenant?.slug || '';
    const hostHeader = (req.headers['x-forwarded-host'] as string) || (req.headers['host'] as string) || process.env.ACS_HOST || 'localhost';
    const stats = CwmpService.getStats(tenantSlug, hostHeader, isSuperAdmin && !tenantSlug, tenant?.cwmpPassword);
    if (!isSuperAdmin && !['operator_admin', 'noc_operator'].includes(user.role)) {
      delete (stats as any).authCredentials;
    }
    return res.json(stats);
  } catch (error: any) {
    return res.status(500).json({ success: false, error: error.message });
  }
});
