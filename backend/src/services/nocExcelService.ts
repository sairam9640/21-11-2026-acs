import ExcelJS from 'exceljs';
import { Types } from 'mongoose';
import { NocService } from './nocService.js';
import { NocOntEventLog, NocOpticalReading } from '../models/NocModels.js';

export type NocExcelReportType =
  | 'complete'
  | 'pon'
  | 'ont'
  | 'optical'
  | 'offline'
  | 'low_rx'
  | 'los'
  | 'dying_gasp'
  | 'historical'
  | 'customer_mapping';

function styleHeaderRow(ws: ExcelJS.Worksheet, headers: string[]) {
  const row = ws.addRow(headers);
  row.height = 24;
  row.eachCell((cell) => {
    cell.font = { bold: true, color: { argb: 'FFFFFFFF' }, size: 11 };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0F172A' } };
    cell.alignment = { vertical: 'middle', horizontal: 'left', wrapText: false };
    cell.border = {
      bottom: { style: 'thin', color: { argb: 'FF334155' } },
    };
  });
  ws.views = [{ state: 'frozen', ySplit: 1 }];
  ws.autoFilter = {
    from: { row: 1, column: 1 },
    to: { row: 1, column: Math.max(1, headers.length) },
  };
}

function autoFitColumns(ws: ExcelJS.Worksheet, min = 12, max = 38) {
  ws.columns.forEach((col) => {
    let best = min;
    col.eachCell?.({ includeEmpty: false }, (cell) => {
      const len = String(cell.value ?? '').length + 3;
      if (len > best) best = len;
    });
    col.width = Math.min(max, best);
  });
}

function applyStatusFill(cell: ExcelJS.Cell, status: string) {
  const s = String(status || '').toLowerCase();
  if (s === 'online' || s === 'normal' || s === 'up') {
    cell.font = { bold: true, color: { argb: 'FF047857' } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFECFDF5' } };
  } else if (s === 'warning') {
    cell.font = { bold: true, color: { argb: 'FFB45309' } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFFFBEB' } };
  } else if (s === 'los' || s === 'critical' || s === 'offline' || s === 'down') {
    cell.font = { bold: true, color: { argb: 'FFB91C1C' } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFEF2F2' } };
  }
}

export class NocExcelService {
  static async generateWorkbook(
    tenantId: Types.ObjectId | string,
    filters: {
      reportType?: NocExcelReportType;
      targetId?: string;
      ponPort?: string;
      status?: string;
      vendor?: string;
      search?: string;
    } = {}
  ): Promise<{ buffer: Buffer; filename: string }> {
    const tId = typeof tenantId === 'string' ? new Types.ObjectId(tenantId) : tenantId;
    const { targets, rows: allRows } = await NocService.buildCompleteOntInventory(tId, filters.targetId);

    const q = (filters.search || '').trim().toLowerCase();
    let rows = allRows.filter((r) => {
      if (filters.ponPort && filters.ponPort !== 'ALL' && r.ponPort.toUpperCase() !== filters.ponPort.toUpperCase()) {
        return false;
      }
      if (filters.status && filters.status !== 'all' && r.status !== filters.status) return false;
      if (filters.vendor && filters.vendor !== 'all' && String(r.vendor).toUpperCase() !== filters.vendor.toUpperCase()) {
        return false;
      }
      if (q) {
        const hay = [
          r.serialNumber,
          r.macAddress,
          r.customerName,
          r.customerAccountNumber,
          r.pppoeUsername,
          r.oltName,
          r.ponPort,
          r.ontId,
        ]
          .filter(Boolean)
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    const rt = filters.reportType || 'complete';
    if (rt === 'offline') rows = rows.filter((r) => r.status === 'offline');
    else if (rt === 'low_rx') rows = rows.filter((r) => r.healthBucket === 'warning' || r.healthBucket === 'critical');
    else if (rt === 'los') rows = rows.filter((r) => r.status === 'los');
    else if (rt === 'dying_gasp') rows = rows.filter((r) => r.status === 'dying_gasp');
    else if (rt === 'customer_mapping') rows = rows.filter((r) => r.matchedCustomer);

    const since24h = new Date(Date.now() - 24 * 3600 * 1000);
    const [events, histReadings] = await Promise.all([
      NocOntEventLog.find({
        tenantId: tId,
        ...(filters.targetId && Types.ObjectId.isValid(filters.targetId) ? { targetId: new Types.ObjectId(filters.targetId) } : {}),
        timestamp: { $gte: since24h },
      })
        .sort({ timestamp: -1 })
        .limit(500)
        .lean(),
      rt === 'historical'
        ? NocOpticalReading.find({
            tenantId: tId,
            ...(filters.targetId && Types.ObjectId.isValid(filters.targetId) ? { targetId: new Types.ObjectId(filters.targetId) } : {}),
            timestamp: { $gte: new Date(Date.now() - 7 * 24 * 3600 * 1000) },
          })
            .sort({ timestamp: -1 })
            .limit(1000)
            .lean()
        : Promise.resolve([]),
    ]);

    const wb = new ExcelJS.Workbook();
    wb.creator = 'AI ISP OS TEEVRA NOC';
    wb.created = new Date();

    // Sheet 1: OLT Summary
    const sOlt = wb.addWorksheet('OLT Summary');
    styleHeaderRow(sOlt, [
      'OLT Name',
      'IP Address',
      'Vendor',
      'Model',
      'OLT Type',
      'Location',
      'Management Status',
      'Total ONTs',
      'Online ONTs',
      'Offline/LOS ONTs',
      'CPU (%)',
      'Memory (%)',
      'Temp (C)',
      'Last Successful Poll',
    ]);
    for (const t of targets) {
      const tRows = rows.filter((r) => r.targetId === String(t._id));
      const row = sOlt.addRow([
        t.name,
        t.ipAddress,
        t.vendor,
        t.systemSummary?.modelName || t.systemSummary?.sysDescr || 'Unavailable',
        t.oltType || 'EPON',
        t.locationName || 'Unavailable',
        String(t.status).toUpperCase(),
        tRows.length,
        tRows.filter((r) => r.status === 'online').length,
        tRows.filter((r) => r.status !== 'online').length,
        t.systemSummary?.cpuPercent ?? 'Not Supported',
        t.systemSummary?.memoryPercent ?? 'Not Supported',
        t.systemSummary?.temperatureC ?? 'Not Supported',
        t.lastSuccessfulPollAt ? new Date(t.lastSuccessfulPollAt).toISOString() : 'Never',
      ]);
      applyStatusFill(row.getCell(7), t.status);
    }
    sOlt.addRow(['TOTAL OLTs', targets.length, '', '', '', '', '', rows.length, rows.filter((r) => r.status === 'online').length]).font = { bold: true };
    autoFitColumns(sOlt);

    // Sheet 2: PON Summary
    const sPon = wb.addWorksheet('PON Summary');
    styleHeaderRow(sPon, [
      'OLT Name',
      'PON Port',
      'Total Registered ONTs',
      'Online ONTs',
      'Offline ONTs',
      'LOS ONTs',
      'Dying Gasp ONTs',
      'Avg ONT RX (dBm)',
      'Min ONT RX (dBm)',
      'Max ONT RX (dBm)',
      'Last Poll Time',
    ]);
    const ponMap = new Map<string, any[]>();
    for (const r of rows) {
      const pk = `${r.oltName}||${r.ponPort}`;
      if (!ponMap.has(pk)) ponMap.set(pk, []);
      ponMap.get(pk)!.push(r);
    }
    for (const [pk, list] of ponMap.entries()) {
      const [oltName, ponPort] = pk.split('||');
      const rxNums = list.map((x) => x.ontRxPowerDbm).filter((v): v is number => v !== null && v !== undefined);
      sPon.addRow([
        oltName,
        ponPort,
        list.length,
        list.filter((x) => x.status === 'online').length,
        list.filter((x) => x.status === 'offline').length,
        list.filter((x) => x.status === 'los').length,
        list.filter((x) => x.status === 'dying_gasp').length,
        rxNums.length > 0 ? Number((rxNums.reduce((a, b) => a + b, 0) / rxNums.length).toFixed(2)) : 'Unavailable',
        rxNums.length > 0 ? Math.min(...rxNums) : 'Unavailable',
        rxNums.length > 0 ? Math.max(...rxNums) : 'Unavailable',
        list[0]?.lastPollTime ? new Date(list[0].lastPollTime).toISOString() : 'Unavailable',
      ]);
    }
    autoFitColumns(sPon);

    // Sheet 3: Complete ONT Data
    const sOnt = wb.addWorksheet('Complete ONT Data');
    styleHeaderRow(sOnt, [
      'Serial Number',
      'ONT MAC Address',
      'ONT ID',
      'ONT Name',
      'OLT Name',
      'PON Port',
      'Customer Name',
      'Customer ID',
      'PPPoE Username',
      'ONT Model',
      'Vendor',
      'ONT Status',
      'ONT RX Power (dBm)',
      'ONT TX Power (dBm)',
      'OLT RX Power (dBm)',
      'OLT TX Power (dBm)',
      'Distance (m)',
      'Temp (C)',
      'Voltage (V)',
      'Bias (mA)',
      'Last Online Time',
      'Last Offline Time',
      'Last Poll Time',
    ]);
    for (const r of rows) {
      const row = sOnt.addRow([
        r.serialNumber || 'Unavailable',
        r.macAddress || 'Unavailable',
        r.ontId,
        r.ontName,
        r.oltName,
        r.ponPort,
        r.customerName || 'Unmatched',
        r.customerAccountNumber || 'Unmatched',
        r.pppoeUsername || 'Unavailable',
        r.ontModel || 'Unavailable',
        r.vendor,
        String(r.status).toUpperCase(),
        r.ontRxPowerDbm ?? 'Unavailable',
        r.ontTxPowerDbm ?? 'Unavailable',
        r.oltRxPowerDbm ?? 'Unavailable',
        r.oltTxPowerDbm ?? 'Unavailable',
        r.distanceMeters ?? 'Unavailable',
        r.opticalTempC ?? 'Unavailable',
        r.opticalVoltageV ?? 'Unavailable',
        r.laserBiasMa ?? 'Unavailable',
        r.lastOnlineAt ? new Date(r.lastOnlineAt).toISOString() : 'Unavailable',
        r.lastOfflineAt ? new Date(r.lastOfflineAt).toISOString() : 'Unavailable',
        r.lastPollTime ? new Date(r.lastPollTime).toISOString() : 'Unavailable',
      ]);
      applyStatusFill(row.getCell(12), r.status);
    }
    sOnt.addRow(['SUMMARY TOTALS', `${rows.length} ONTs`, '', '', '', '', '', '', '', '', '', `${rows.filter((r) => r.status === 'online').length} Online`]).font = { bold: true };
    autoFitColumns(sOnt);

    // Sheet 4: Optical Power (or Historical Readings when requested)
    const sOpt = wb.addWorksheet('Optical Power');
    if (rt === 'historical' && histReadings.length > 0) {
      styleHeaderRow(sOpt, ['Timestamp', 'PON Port', 'ONT ID', 'MAC', 'ONT RX (dBm)', 'ONT TX (dBm)', 'OLT RX (dBm)', 'OLT TX (dBm)', 'Distance (m)', 'Status']);
      for (const h of histReadings as any[]) {
        sOpt.addRow([
          new Date(h.timestamp).toISOString(),
          h.ponPort,
          h.onuIndex,
          h.macAddress || 'Unavailable',
          h.ontRxPowerDbm ?? 'Unavailable',
          h.ontTxPowerDbm ?? 'Unavailable',
          h.oltRxPowerDbm ?? 'Unavailable',
          h.oltTxPowerDbm ?? 'Unavailable',
          h.distanceMeters ?? 'Unavailable',
          String(h.status).toUpperCase(),
        ]);
      }
    } else {
      styleHeaderRow(sOpt, ['OLT', 'PON Port', 'ONT ID', 'MAC', 'Customer', 'Status', 'Optical Health', 'ONT RX (dBm)', 'ONT TX (dBm)', 'OLT RX (dBm)', 'OLT TX (dBm)', 'Distance (m)']);
      for (const r of rows) {
        const row = sOpt.addRow([
          r.oltName,
          r.ponPort,
          r.ontId,
          r.macAddress || 'Unavailable',
          r.customerName || 'Unmatched',
          String(r.status).toUpperCase(),
          String(r.healthBucket).toUpperCase(),
          r.ontRxPowerDbm ?? 'Unavailable',
          r.ontTxPowerDbm ?? 'Unavailable',
          r.oltRxPowerDbm ?? 'Unavailable',
          r.oltTxPowerDbm ?? 'Unavailable',
          r.distanceMeters ?? 'Unavailable',
        ]);
        applyStatusFill(row.getCell(7), r.healthBucket);
      }
    }
    autoFitColumns(sOpt);

    // Sheet 5: Offline ONTs
    const sOff = wb.addWorksheet('Offline ONTs');
    styleHeaderRow(sOff, ['OLT', 'PON Port', 'ONT ID', 'MAC', 'Serial', 'Customer', 'Status', 'Last Online Time', 'Last Offline Time']);
    const offList = rows.filter((r) => r.status !== 'online');
    for (const r of offList) {
      const row = sOff.addRow([
        r.oltName,
        r.ponPort,
        r.ontId,
        r.macAddress || 'Unavailable',
        r.serialNumber || 'Unavailable',
        r.customerName || 'Unmatched',
        String(r.status).toUpperCase(),
        r.lastOnlineAt ? new Date(r.lastOnlineAt).toISOString() : 'Unavailable',
        r.lastOfflineAt ? new Date(r.lastOfflineAt).toISOString() : 'Unavailable',
      ]);
      applyStatusFill(row.getCell(7), r.status);
    }
    autoFitColumns(sOff);

    // Sheet 6: Critical ONTs
    const sCrit = wb.addWorksheet('Critical ONTs');
    styleHeaderRow(sCrit, ['OLT', 'PON Port', 'ONT ID', 'MAC', 'Customer', 'Health', 'ONT RX (dBm)', 'Distance (m)']);
    const critList = rows.filter((r) => r.healthBucket === 'critical' || r.healthBucket === 'warning' || r.healthBucket === 'los');
    for (const r of critList) {
      const row = sCrit.addRow([
        r.oltName,
        r.ponPort,
        r.ontId,
        r.macAddress || 'Unavailable',
        r.customerName || 'Unmatched',
        String(r.healthBucket).toUpperCase(),
        r.ontRxPowerDbm ?? 'Unavailable',
        r.distanceMeters ?? 'Unavailable',
      ]);
      applyStatusFill(row.getCell(6), r.healthBucket);
    }
    autoFitColumns(sCrit);

    // Sheet 7: Event History
    const sEvt = wb.addWorksheet('Event History');
    styleHeaderRow(sEvt, ['Timestamp', 'PON Port', 'ONT ID', 'MAC', 'Event Type', 'Previous', 'Current', 'Details']);
    for (const ev of events as any[]) {
      sEvt.addRow([
        new Date(ev.timestamp).toISOString(),
        ev.ponPort,
        ev.onuIndex,
        ev.macAddress || 'Unavailable',
        ev.eventType,
        ev.previousValue || '',
        ev.currentValue || '',
        ev.details,
      ]);
    }
    autoFitColumns(sEvt);

    const arrBuf = await wb.xlsx.writeBuffer();
    const buffer = Buffer.from(arrBuf);
    const filename = `teevra_noc_${rt}_${new Date().toISOString().slice(0, 10)}.xlsx`;
    return { buffer, filename };
  }
}
