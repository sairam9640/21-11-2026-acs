import ExcelJS from 'exceljs';
import { Types } from 'mongoose';
import { Customer } from '../models/Customer.js';
import { Device } from '../models/Device.js';
import { Invoice } from '../models/Invoice.js';
import { OfflineDay } from '../models/OfflineDay.js';
import { TechnicianJob } from '../models/TechnicianJob.js';
import { Tenant } from '../models/Tenant.js';
import { Ticket } from '../models/Ticket.js';
import { pictureWords } from '../utils/indianText.js';
import { SimplePdf } from '../utils/simplePdf.js';

export const indianDay = (at = new Date()) => new Date(at.getTime() + 5.5 * 3_600_000).toISOString().slice(0, 10);

export const countOffline = (tenantId: unknown, count: number, now = new Date()) =>
  OfflineDay.updateOne({ tenantId, day: indianDay(now) } as any, { $inc: { count } }, { upsert: true });

const LINES: Array<[string, string, boolean?]> = [
  ['customers', 'Customers now'],
  ['newCustomers', 'New customers'],
  ['routers', 'Routers now'],
  ['online', 'Online now'],
  ['offline', 'Offline now'],
  ['wentOffline', 'Times a router went offline'],
  ['complaints', 'New complaints'],
  ['solved', 'Complaints solved'],
  ['jobsDone', 'Technician jobs done'],
  ['bills', 'Bills paid'],
  ['collected', 'Collected (Rs.)', true],
  ['unpaid', 'Not paid yet (Rs.)', true],
];
const show = (value: number, money?: boolean) => value.toLocaleString('en-IN', money ? { minimumFractionDigits: 2, maximumFractionDigits: 2 } : {});

export class MonthlyReport {
  /** One row per operator for a month of the Indian calendar, e.g. "2026-12" */
  static async figures(tenantIds: Types.ObjectId[], month: unknown) {
    const wanted = String(month || indianDay().slice(0, 7));
    if (!/^20\d\d-(0[1-9]|1[0-2])$/.test(wanted)) throw new Error('Choose a month.');
    const [year, m] = wanted.split('-').map(Number);
    const from = new Date(Date.UTC(year, m - 1, 1) - 5.5 * 3_600_000);
    const to = new Date(Date.UTC(year, m, 1) - 5.5 * 3_600_000);
    const within = { $gte: from, $lt: to };
    const tenants = await Tenant.find({ _id: { $in: tenantIds } }).select('name displayName').sort({ displayName: 1 }).lean();
    const rows = await Promise.all(tenants.map(async (t: any) => {
      const tenantId = t._id;
      const sum = async (match: any) => (await Invoice.aggregate([{ $match: { tenantId, ...match } }, { $group: { _id: null, total: { $sum: '$totalPayable' }, n: { $sum: 1 } } }]))[0] || { total: 0, n: 0 };
      const [customers, newCustomers, routers, online, off, complaints, solved, jobsDone, paid, unpaid] = await Promise.all([
        Customer.countDocuments({ tenantId, status: { $ne: 'churned' } }),
        Customer.countDocuments({ tenantId, createdAt: within }),
        Device.countDocuments({ tenantId }),
        Device.countDocuments({ tenantId, status: 'online' }),
        OfflineDay.find({ tenantId, day: { $gte: `${wanted}-01`, $lte: `${wanted}-31` } }).lean(),
        Ticket.countDocuments({ tenantId, createdAt: within }),
        Ticket.countDocuments({ tenantId, closedAt: within, status: { $in: ['resolved', 'closed'] } }),
        TechnicianJob.countDocuments({ tenantId, completedAt: within, status: 'completed' }),
        sum({ status: 'PAID', paidAt: within }),
        sum({ status: { $in: ['ISSUED', 'PENDING'] } }),
      ]);
      return {
        id: String(tenantId), name: t.displayName || t.name, customers, newCustomers, routers, online, offline: Math.max(0, routers - online),
        wentOffline: off.reduce((n, d) => n + d.count, 0), complaints, solved, jobsDone, bills: paid.n, collected: paid.total, unpaid: unpaid.total,
      };
    }));
    const total: any = Object.fromEntries(LINES.map(([key]) => [key, rows.reduce((n, r: any) => n + r[key], 0)]));
    return { month: wanted, title: from.toLocaleDateString('en-IN', { month: 'long', year: 'numeric', timeZone: 'Asia/Kolkata' }), rows, total };
  }

  static async excel(tenantIds: Types.ObjectId[], month: unknown): Promise<Buffer> {
    const { rows, total, title } = await this.figures(tenantIds, month);
    const book = new ExcelJS.Workbook();
    const sheet = book.addWorksheet('Monthly report');
    sheet.addRow([`Monthly report - ${title}`]).font = { bold: true, size: 14 };
    sheet.addRow([]);
    sheet.addRow(['Operator', ...LINES.map(([, label]) => label)]).font = { bold: true };
    // A name typed as "=1+1" must stay text; plain strings are never formulas in this library
    for (const r of rows as any[]) sheet.addRow([r.name, ...LINES.map(([key]) => r[key])]);
    if (rows.length > 1) sheet.addRow(['Total', ...LINES.map(([key]) => total[key])]).font = { bold: true };
    sheet.columns.forEach((c, i) => (c.width = i ? 18 : 32));
    LINES.forEach(([, , money], i) => money && (sheet.getColumn(i + 2).numFmt = '#,##0.00'));
    sheet.views = [{ state: 'frozen', ySplit: 3, xSplit: 1 }];
    return Buffer.from(await book.xlsx.writeBuffer());
  }

  static async pdf(tenantIds: Types.ObjectId[], month: unknown, owner: string): Promise<Buffer> {
    const { rows, total, title } = await this.figures(tenantIds, month);
    const pdf = new SimplePdf(await pictureWords([owner, ...rows.map((r) => r.name)]));
    const [L, R] = [42, SimplePdf.WIDTH - 42];
    let y = 56;
    pdf.rect(0, 0, SimplePdf.WIDTH, 8, '#0f766e');
    pdf.text(owner, L, y, { size: 17, bold: true });
    pdf.text(`Monthly report - ${title}`, L, y + 22, { size: 12, color: '#475569' });
    y += 48;
    const block = (name: string, r: any) => {
      if (y + 40 + LINES.length * 20 > SimplePdf.HEIGHT - 40) {
        pdf.newPage();
        y = 50;
      }
      pdf.rect(L, y, R - L, 24, '#f1f5f9');
      pdf.text(name, L + 10, y + 16, { size: 11, bold: true });
      y += 24;
      for (const [key, label, money] of LINES) {
        pdf.text(label, L + 10, y + 14, { size: 10, color: '#475569' });
        pdf.text(show(r[key], money), R - 10, y + 14, { size: 10, bold: true, align: 'right' });
        y += 20;
        pdf.line(L, y, R, y);
      }
      y += 18;
    };
    if (rows.length !== 1) block('All operators', total);
    for (const r of rows) block(r.name, r);
    return pdf.build(`Monthly report ${title}`);
  }

  static async send(res: any, tenantIds: Types.ObjectId[], query: any, owner: string) {
    const kind = query.format;
    if (kind !== 'pdf' && kind !== 'xlsx') return res.json({ success: true, report: await this.figures(tenantIds, query.month) });
    const file = kind === 'pdf' ? await this.pdf(tenantIds, query.month, owner) : await this.excel(tenantIds, query.month);
    res.setHeader('Content-Type', kind === 'pdf' ? 'application/pdf' : 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', `attachment; filename="monthly-report-${String(query.month || indianDay().slice(0, 7)).replace(/[^\d-]/g, '')}.${kind}"`);
    return res.send(file);
  }
}
