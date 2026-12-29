import { PaymentGatewayService } from './paymentGatewayService.js';
import { Types } from 'mongoose';
import { PaymentTransaction, IPaymentTransaction, PaymentStatus } from '../models/PaymentTransaction.js';
import { recordAuditLog } from '../middleware/audit.js';
import { escapeRegex } from '../utils/regex.js';

export interface IDailyCollectionsSummary {
  date: string;
  totalCollected: number;
  successfulCount: number;
  pendingCount: number;
  failedCount: number;
  totalFees: number;
  netSettled: number;
  gatewayBreakdown: {
    gateway: string;
    amount: number;
    count: number;
  }[];
  paymentModeBreakdown: {
    mode: string;
    amount: number;
    count: number;
  }[];
}

export class ReconciliationService {
  /**
   * Aggregate daily collections, fees, and gateway breakdown for reconciliation
   */
  static async getDailyCollectionsSummary(
    tenantId: string | Types.ObjectId,
    dateStr?: string
  ): Promise<IDailyCollectionsSummary> {
    const tId = new Types.ObjectId(tenantId);
    const targetDate = dateStr ? new Date(dateStr) : new Date();
    
    const startOfDay = new Date(targetDate);
    startOfDay.setHours(0, 0, 0, 0);

    const endOfDay = new Date(targetDate);
    endOfDay.setHours(23, 59, 59, 999);

    const transactions = await PaymentTransaction.find({
      tenantId: tId,
      createdAt: { $gte: startOfDay, $lte: endOfDay },
    });

    let totalCollected = 0;
    let successfulCount = 0;
    let pendingCount = 0;
    let failedCount = 0;
    let totalFees = 0;
    let netSettled = 0;

    const gwMap = new Map<string, { amount: number; count: number }>();
    const modeMap = new Map<string, { amount: number; count: number }>();

    for (const txn of transactions) {
      if (txn.status === 'SUCCESS' || txn.status === 'SETTLED') {
        totalCollected += txn.amount;
        totalFees += txn.fee || 0;
        netSettled += txn.netAmount || (txn.amount - (txn.fee || 0));
        successfulCount++;

        // Gateway aggregation
        const gwKey = txn.gateway;
        const gwStat = gwMap.get(gwKey) || { amount: 0, count: 0 };
        gwStat.amount += txn.amount;
        gwStat.count++;
        gwMap.set(gwKey, gwStat);

        // Mode aggregation
        const modeKey = txn.paymentMode || 'UPI';
        const modeStat = modeMap.get(modeKey) || { amount: 0, count: 0 };
        modeStat.amount += txn.amount;
        modeStat.count++;
        modeMap.set(modeKey, modeStat);
      } else if (txn.status === 'PENDING' || txn.status === 'INITIATED') {
        pendingCount++;
      } else if (txn.status === 'FAILED') {
        failedCount++;
      }
    }

    const gatewayBreakdown = Array.from(gwMap.entries()).map(([gateway, stat]) => ({
      gateway,
      amount: Math.round(stat.amount),
      count: stat.count,
    }));

    const paymentModeBreakdown = Array.from(modeMap.entries()).map(([mode, stat]) => ({
      mode,
      amount: Math.round(stat.amount),
      count: stat.count,
    }));

    return {
      date: startOfDay.toISOString().split('T')[0],
      totalCollected: Math.round(totalCollected),
      successfulCount,
      pendingCount,
      failedCount,
      totalFees: Math.round(totalFees),
      netSettled: Math.round(netSettled),
      gatewayBreakdown,
      paymentModeBreakdown,
    };
  }

  /**
   * Filterable transaction list for reconciliation triage
   */
  static async getTransactions(params: {
    tenantId: string | Types.ObjectId;
    status?: string;
    gateway?: string;
    settlementStatus?: string;
    search?: string;
    startDate?: string;
    endDate?: string;
    page?: number;
    limit?: number;
  }): Promise<{ items: IPaymentTransaction[]; total: number; page: number; totalPages: number }> {
    const tId = new Types.ObjectId(params.tenantId);
    const query: any = { tenantId: tId };

    if (params.status && params.status !== 'ALL') query.status = params.status;
    if (params.gateway && params.gateway !== 'ALL') query.gateway = params.gateway;
    if (params.settlementStatus && params.settlementStatus !== 'ALL') query.settlementStatus = params.settlementStatus;

    if (params.startDate || params.endDate) {
      query.createdAt = {};
      if (params.startDate) query.createdAt.$gte = new Date(params.startDate);
      if (params.endDate) query.createdAt.$lte = new Date(params.endDate);
    }

    if (params.search) {
      const s = String(params.search).trim();
      query.$or = [
        { transactionId: new RegExp(escapeRegex(s), 'i') },
        { orderId: new RegExp(escapeRegex(s), 'i') },
        { gatewayTransactionId: new RegExp(escapeRegex(s), 'i') },
        { accountNumber: new RegExp(escapeRegex(s), 'i') },
        { customerName: new RegExp(escapeRegex(s), 'i') },
        { customerPhone: new RegExp(escapeRegex(s), 'i') },
      ];
    }

    const page = Math.max(1, Number(params.page || 1));
    const limit = Math.min(100, Math.max(1, Number(params.limit || 20)));

    const [items, total] = await Promise.all([
      PaymentTransaction.find(query)
        .sort({ createdAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit),
      PaymentTransaction.countDocuments(query),
    ]);

    return {
      items,
      total,
      page,
      totalPages: Math.ceil(total / limit) || 1,
    };
  }

  /**
   * Sync and force resolve pending transaction status
   */
  static async syncTransactionStatus(
    tenantId: string | Types.ObjectId,
    transactionId: string,
    actor: { id: string; email: string; role: string },
    manual?: { received: boolean; reference?: string }
  ): Promise<IPaymentTransaction> {
    const query = { tenantId: new Types.ObjectId(tenantId), transactionId };
    const txn = await PaymentTransaction.findOne(query);
    if (!txn) throw new Error('Transaction not found');
    if (txn.status !== 'INITIATED' && txn.status !== 'PENDING' && txn.status !== 'FAILED') return txn;

    if (txn.gateway === 'UPI_DIRECT') {
      // Money goes straight to the operator's bank, so only a person who has seen it arrive can confirm it.
      if (!manual) throw new Error('Check your bank or UPI app for this payment, then mark it as received or not received.');
      if (manual.received) {
        const reference = String(manual.reference || txn.gatewayTransactionId || '').trim();
        if (!reference) throw new Error('Enter the UPI reference (UTR) number shown in your bank or UPI app.');
        await PaymentGatewayService.settleTransaction(txn, { gatewayTransactionId: reference, paymentMode: 'UPI' }, actor);
      } else {
        await PaymentTransaction.updateOne(
          { ...query, status: { $in: ['INITIATED', 'PENDING'] } },
          { $set: { status: 'FAILED', failureReason: 'Payment not received by the operator' } }
        );
      }
    } else {
      await PaymentGatewayService.refreshFromGateway(txn, actor);
    }
    return (await PaymentTransaction.findOne(query))!;
  }

  /**
   * Branch / Operator Revenue breakdown
   */
  static async getBranchRevenueReport(tenantId: string | Types.ObjectId): Promise<any[]> {
    const tId = new Types.ObjectId(tenantId);
    const txns = await PaymentTransaction.find({ tenantId: tId, status: { $in: ['SUCCESS', 'SETTLED'] } });

    const branchMap = new Map<string, { totalRevenue: number; transactionCount: number }>();

    for (const t of txns) {
      const branch = t.metadata?.operatorBranch || 'Main Branch';
      const stat = branchMap.get(branch) || { totalRevenue: 0, transactionCount: 0 };
      stat.totalRevenue += t.amount;
      stat.transactionCount++;
      branchMap.set(branch, stat);
    }

    return Array.from(branchMap.entries()).map(([branch, stat]) => ({
      branch,
      totalRevenue: Math.round(stat.totalRevenue),
      transactionCount: stat.transactionCount,
      averageTicketSize: stat.transactionCount > 0 ? Math.round(stat.totalRevenue / stat.transactionCount) : 0,
    }));
  }
}
