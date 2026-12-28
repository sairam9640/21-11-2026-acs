import { CustomerPlan } from '../models/CustomerPlan.js';
import crypto from 'crypto';
import { Types } from 'mongoose';
import { PaymentGatewayConfig, IPaymentGatewayConfig, PaymentGatewayType } from '../models/PaymentGatewayConfig.js';
import { PaymentTransaction, IPaymentTransaction, PaymentStatus } from '../models/PaymentTransaction.js';
import { Customer } from '../models/Customer.js';
import { Tenant } from '../models/Tenant.js';
import { Invoice } from '../models/Invoice.js';
import { CustomerPlanService } from './customerPlanService.js';
import { PlanNotificationService } from './planNotificationService.js';
import { recordAuditLog } from '../middleware/audit.js';

/** Gateways with a real order API behind them. The rest can store credentials but cannot take payments yet. */
export const ONLINE_CHECKOUT_GATEWAYS: PaymentGatewayType[] = ['RAZORPAY'];

const RAZORPAY_API = 'https://api.razorpay.com/v1';

export class WebhookSignatureError extends Error {
  statusCode: number;
  constructor(message: string, statusCode = 401) {
    super(message);
    this.name = 'WebhookSignatureError';
    this.statusCode = statusCode;
  }
}

// 1. AES-256-GCM Encryption / Decryption Utilities
export class GatewayCrypto {
  private static serverSecret(): string {
    const secret = (process.env.JWT_SECRET || '').trim();
    if (!secret) throw new Error('FATAL: PAYMENT_SECRET_MASTER_KEY or JWT_SECRET must be set in production.');
    return process.env.JWT_SECRET!;
  }

  private static getMasterKey(): string {
    const key = (process.env.PAYMENT_SECRET_MASTER_KEY || '').trim();
    if (!key || key === 'ai-acs-os-master-aes-256-secret-key-32b!') {
      if (process.env.NODE_ENV === 'production') {
        const seed = this.serverSecret();
        return crypto.createHmac('sha256', seed).update('payment-gateway-master-key-seed').digest('hex');
      }
      return 'ai-acs-os-dev-only-aes-256-key-32b!';
    }
    return key;
  }

  private static getSalt(): string {
    const salt = (process.env.PAYMENT_SECRET_SALT || '').trim();
    if (!salt || salt === 'ai-acs-salt-2026') {
      if (process.env.NODE_ENV === 'production') {
        const seed = this.serverSecret();
        return crypto.createHmac('sha256', seed).update('payment-gateway-salt-seed').digest('hex').slice(0, 32);
      }
      return 'ai-acs-dev-salt-isolated-2026';
    }
    return salt;
  }

  private static getKey(): Buffer {
    return crypto.scryptSync(this.getMasterKey(), this.getSalt(), 32);
  }

  static encrypt(data: Record<string, any>): { iv: string; authTag: string; ciphertext: string } {
    const iv = crypto.randomBytes(16);
    const key = this.getKey();
    const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
    
    const jsonStr = JSON.stringify(data);
    let ciphertext = cipher.update(jsonStr, 'utf8', 'hex');
    ciphertext += cipher.final('hex');
    const authTag = cipher.getAuthTag().toString('hex');

    return {
      iv: iv.toString('hex'),
      authTag,
      ciphertext,
    };
  }

  static decrypt(encrypted: { iv: string; authTag: string; ciphertext: string }): Record<string, any> {
    try {
      const iv = Buffer.from(encrypted.iv, 'hex');
      const authTag = Buffer.from(encrypted.authTag, 'hex');
      const key = this.getKey();
      const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
      decipher.setAuthTag(authTag);

      let decrypted = decipher.update(encrypted.ciphertext, 'hex', 'utf8');
      decrypted += decipher.final('utf8');
      return JSON.parse(decrypted);
    } catch (err: any) {
      throw new Error(`Failed to decrypt payment credentials: ${err.message}`);
    }
  }
}

// 2. Gateway Plugin Interface
export interface IPaymentOrderResult {
  success: boolean;
  orderId: string;
  transactionId: string;
  gateway: PaymentGatewayType;
  amount: number;
  currency: string;
  checkoutUrl?: string;
  gatewayData: Record<string, any>;
}

// 3. Main Payment Gateway Service
export class PaymentGatewayService {
  /**
   * Configure or update tenant gateway credentials (encrypted at rest)
   */
  static async saveGatewayConfig(params: {
    tenantId: string | Types.ObjectId;
    gateway: PaymentGatewayType;
    displayName?: string;
    isEnabled: boolean;
    isTestMode: boolean;
    credentials: Record<string, any>;
    webhookSecret?: string;
    actor: { id: string; email: string; role: string };
  }): Promise<IPaymentGatewayConfig> {
    const tenantId = new Types.ObjectId(params.tenantId);
    const tenant = await Tenant.findById(tenantId);
    if (!tenant) throw new Error('Tenant not found');

    const encryptedCredentials = GatewayCrypto.encrypt(params.credentials);

    const publicMetadata = {
      keyId: params.credentials.keyId || params.credentials.publishableKey || params.credentials.merchantId,
      merchantId: params.credentials.merchantId,
      appId: params.credentials.appId,
      currency: params.credentials.currency || 'INR',
    };

    const webhookEndpointUrl = `/api/v1/webhooks/payments/${params.gateway.toLowerCase()}/${tenant.slug}`;

    const config = await PaymentGatewayConfig.findOneAndUpdate(
      { tenantId, gateway: params.gateway },
      {
        $set: {
          displayName: params.displayName || `${params.gateway} Gateway`,
          isEnabled: params.isEnabled,
          isTestMode: params.isTestMode,
          encryptedCredentials,
          publicMetadata,
          webhookEndpointUrl,
          webhookSecretEncrypted: params.webhookSecret
            ? JSON.stringify(GatewayCrypto.encrypt({ secret: params.webhookSecret }))
            : undefined,
        },
      },
      { upsert: true, new: true }
    );

    await recordAuditLog({
      tenantId,
      actorId: params.actor.id,
      actorEmail: params.actor.email,
      actorRole: params.actor.role,
      action: 'PAYMENT_GATEWAY_CONFIG_UPDATED',
      targetResource: 'PaymentGatewayConfig',
      targetId: config._id.toString(),
      targetIdentifier: `${params.gateway} (${params.isEnabled ? 'ENABLED' : 'DISABLED'})`,
      correlationId: `pg_cfg_${Date.now()}`,
    });

    return config;
  }

  /**
   * Get all configured gateways for a tenant (with decrypted public metadata only)
   */
  static async getTenantGateways(tenantId: string | Types.ObjectId): Promise<any[]> {
    const configs = await PaymentGatewayConfig.find({ tenantId: new Types.ObjectId(tenantId) });
    return configs.map((c) => ({
      _id: c._id,
      gateway: c.gateway,
      displayName: c.displayName,
      isEnabled: c.isEnabled,
      isTestMode: c.isTestMode,
      publicMetadata: c.publicMetadata,
      webhookEndpointUrl: c.webhookEndpointUrl,
      updatedAt: c.updatedAt,
    }));
  }

  /**
   * Create Checkout / Payment Order for subscriber
   */
  static async createPaymentOrder(params: {
    tenantId: string | Types.ObjectId;
    customerId: string | Types.ObjectId;
    gateway: PaymentGatewayType;
    amount: number;
    planId?: string;
    planName?: string;
    invoiceId?: string;
    validityDays?: number;
    description?: string;
    /** The plan the customer changes to with this payment */
    changePlanId?: string;
  }): Promise<IPaymentOrderResult> {
    const tenantId = new Types.ObjectId(params.tenantId);
    const customer = await Customer.findOne({ _id: params.customerId, tenantId });
    if (!customer) throw new Error('Customer not found');

    const config = await PaymentGatewayConfig.findOne({ tenantId, gateway: params.gateway, isEnabled: true });
    if (!config) {
      throw new Error(`Payment Gateway "${params.gateway}" is not configured or enabled for this operator.`);
    }

    if (!ONLINE_CHECKOUT_GATEWAYS.includes(params.gateway)) {
      throw new Error(`Online checkout through ${config.displayName || params.gateway} is not available yet. Please choose another payment method.`);
    }

    const credentials = GatewayCrypto.decrypt(config.encryptedCredentials);
    const transactionId = `TXN-${Date.now()}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
    const orderId = await this.createRazorpayOrder(credentials, params.amount, transactionId);
    const idempotencyKey = `${customer._id}_${transactionId}_${params.amount}`;

    // Create Initial Payment Transaction Record
    await PaymentTransaction.create({
      tenantId,
      customerId: customer._id,
      accountNumber: customer.accountNumber,
      customerName: customer.fullName,
      customerPhone: customer.phone,
      transactionId,
      orderId,
      gateway: params.gateway,
      amount: params.amount,
      currency: 'INR',
      netAmount: params.amount,
      status: 'INITIATED',
      settlementStatus: 'PENDING',
      paymentMode: 'UPI',
      description: params.description || `Broadband Subscription: ${params.planName || 'Plan Renewal'}`,
      metadata: {
        planId: params.planId,
        changePlanId: params.changePlanId,
        planName: params.planName,
        invoiceId: params.invoiceId,
        validityDays: params.validityDays || 30,
        operatorBranch: 'Main Office',
      },
      idempotencyKey,
    });

    // Gateway-Specific Order Payload Preparation
    const gatewayData: Record<string, any> = {
      orderId,
      transactionId,
      amountPaise: Math.round(params.amount * 100),
      currency: 'INR',
      keyId: credentials.keyId || credentials.merchantId || credentials.publishableKey,
      customer: {
        name: customer.fullName,
        email: customer.email || 'customer@isp.local',
        phone: customer.phone,
      },
    };

    if (params.gateway === 'RAZORPAY') {
      gatewayData.razorpayKey = credentials.keyId;
    }

    return {
      success: true,
      orderId,
      transactionId,
      gateway: params.gateway,
      amount: params.amount,
      currency: 'INR',
      checkoutUrl: gatewayData.checkoutUrl,
      gatewayData,
    };
  }

  private static async razorpayRequest(credentials: Record<string, any>, path: string, body?: unknown): Promise<any> {
    if (!credentials.keyId || !credentials.keySecret) throw new Error('Razorpay Key ID and Key Secret are not configured.');
    const response = await fetch(`${RAZORPAY_API}${path}`, {
      method: body ? 'POST' : 'GET',
      headers: {
        Authorization: `Basic ${Buffer.from(`${credentials.keyId}:${credentials.keySecret}`).toString('base64')}`,
        'Content-Type': 'application/json',
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
      signal: AbortSignal.timeout(15_000),
    });
    const data: any = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(`Razorpay: ${data?.error?.description || `request failed (${response.status})`}`);
    return data;
  }

  private static async createRazorpayOrder(credentials: Record<string, any>, amount: number, receipt: string): Promise<string> {
    const order = await this.razorpayRequest(credentials, '/orders', {
      amount: Math.round(amount * 100),
      currency: 'INR',
      receipt,
    });
    if (!order?.id) throw new Error('Razorpay did not return an order.');
    return order.id;
  }

  /**
   * Marks a payment successful and renews the plan. The status change is a single conditional update,
   * so a repeated webhook or a second click can never renew the same payment twice.
   */
  static async settleTransaction(
    transaction: IPaymentTransaction,
    details: { gatewayTransactionId: string; rawGatewayResponse?: any; paymentMode: string },
    actor: { id: string; email: string; role: string }
  ): Promise<boolean> {
    const claimed = await PaymentTransaction.findOneAndUpdate(
      { _id: transaction._id, status: { $in: ['INITIATED', 'PENDING', 'FAILED'] } },
      {
        $set: {
          status: 'SUCCESS',
          gatewayTransactionId: details.gatewayTransactionId,
          ...(details.rawGatewayResponse ? { rawGatewayResponse: details.rawGatewayResponse } : {}),
        },
        $unset: { failureReason: 1 },
      },
      { new: true }
    );
    if (!claimed) return false;

    const bill = claimed.metadata?.invoiceId
      ? await Invoice.findOne({ tenantId: claimed.tenantId, customerId: claimed.customerId, invoiceId: claimed.metadata.invoiceId })
      : null;
    const failed = async (e: any) => {
      console.error(`[Payments] ${claimed.transactionId} is paid but could not be applied:`, e.message);
      await PaymentTransaction.updateOne({ _id: claimed._id }, { $set: { 'metadata.problem': `Paid, but not applied: ${e.message}` } });
    };
    if (claimed.metadata?.changePlanId) {
      const { PlanChange } = await import('./planChange.js');
      const [customer, plan] = await Promise.all([
        Customer.findOne({ _id: claimed.customerId, tenantId: claimed.tenantId }).lean(),
        CustomerPlan.findOne({ _id: claimed.metadata.changePlanId, tenantId: claimed.tenantId }).lean(),
      ]);
      // The price that was paid counts, also when the plan got dearer meanwhile
      await (plan
        ? CustomerPlanService.activateCustomerPlan({
            tenantId: claimed.tenantId,
            customerId: claimed.customerId,
            planName: plan.name,
            price: claimed.amount,
            billingCycleDays: claimed.metadata.validityDays || plan.billingCycleDays,
            downloadSpeedMbps: plan.downloadSpeedMbps,
            uploadSpeedMbps: plan.uploadSpeedMbps,
            dataLimitGb: plan.dataLimitGb,
            extraDays: PlanChange.extraDays(customer, { price: claimed.amount, billingCycleDays: claimed.metadata.validityDays || plan.billingCycleDays }),
            payment: { paymentMethod: details.paymentMode, transactionReference: claimed.transactionId },
            actor,
          }).then(() => Customer.updateOne({ _id: claimed.customerId }, { $set: { 'servicePlan.planId': String(plan._id) } }))
        : Promise.reject(new Error('the plan was deleted'))
      ).catch(failed);
    } else if (bill && ['ISSUED', 'PENDING'].includes(bill.status)) {
      const { BillingEngineService } = await import('./billingEngineService.js');
      await BillingEngineService.settleInvoicePayment({
        tenantId: claimed.tenantId,
        invoiceId: bill.invoiceId,
        paymentMethod: details.paymentMode,
        transactionReference: claimed.transactionId,
        amountPaid: claimed.amount,
        actor,
      }).catch(failed);
    } else if (bill && !bill.renewsPlan) {
      await failed(new Error(`bill ${bill.invoiceNumber} was already ${bill.status.toLowerCase()}. Give the money back or use it for the next bill.`));
    } else await CustomerPlanService.renewCustomerPlan({
      tenantId: claimed.tenantId,
      customerId: claimed.customerId,
      billingCycleDays: claimed.metadata?.validityDays || 30,
      paymentAmount: claimed.amount,
      paymentReference: claimed.transactionId,
      paymentMode: details.paymentMode,
      actor,
    }).catch(failed);

    await recordAuditLog({
      tenantId: claimed.tenantId,
      actorId: actor.id,
      actorEmail: actor.email,
      actorRole: actor.role,
      action: 'PAYMENT_SETTLED',
      targetResource: 'PaymentTransaction',
      targetId: claimed._id.toString(),
      targetIdentifier: `${claimed.transactionId} - ₹${claimed.amount} (SUCCESS)`,
      correlationId: `pay_settle_${Date.now()}`,
    });
    return true;
  }

  /** Asks the gateway whether an order was really paid. */
  static async refreshFromGateway(
    transaction: IPaymentTransaction,
    actor: { id: string; email: string; role: string }
  ): Promise<void> {
    const config = await PaymentGatewayConfig.findOne({ tenantId: transaction.tenantId, gateway: transaction.gateway });
    if (transaction.gateway !== 'RAZORPAY' || !config || !transaction.orderId) {
      throw new Error('This payment cannot be checked automatically. Confirm it in your gateway dashboard.');
    }
    const credentials = GatewayCrypto.decrypt(config.encryptedCredentials);
    const result = await this.razorpayRequest(credentials, `/orders/${encodeURIComponent(transaction.orderId)}/payments`);
    const paid = (result.items || []).find(
      (p: any) => p.status === 'captured' && Math.round(transaction.amount * 100) === Number(p.amount)
    );
    if (paid) {
      await this.settleTransaction(
        transaction,
        { gatewayTransactionId: paid.id, rawGatewayResponse: paid, paymentMode: 'RAZORPAY Gateway' },
        actor
      );
    }
  }

  /** Money can arrive without a message from the gateway, for example when its webhook was never set up. */
  static async checkWaiting(now = Date.now()): Promise<void> {
    const waiting = await PaymentTransaction.find({
      gateway: 'RAZORPAY',
      status: 'INITIATED',
      createdAt: { $gte: new Date(now - 2 * 3600_000), $lte: new Date(now - 3 * 60_000) },
    }).limit(50);
    for (const transaction of waiting) {
      await this.refreshFromGateway(transaction, { id: 'system', email: 'system', role: 'SYSTEM' }).catch((e) =>
        console.warn(`[Payments] ${transaction.transactionId}:`, e.message)
      );
    }
  }

  private static safeTimingEqual(provided: string, expected: string): boolean {
    if (!provided || !expected) return false;
    const providedBuf = Buffer.from(provided.trim(), 'utf8');
    const expectedBuf = Buffer.from(expected.trim(), 'utf8');
    if (providedBuf.length !== expectedBuf.length) return false;
    return crypto.timingSafeEqual(providedBuf, expectedBuf);
  }

  private static resolveWebhookSecret(
    gateway: PaymentGatewayType,
    config: IPaymentGatewayConfig,
    credentials: Record<string, any>
  ): string {
    if (config.webhookSecretEncrypted) {
      try {
        const parsed = JSON.parse(config.webhookSecretEncrypted);
        if (parsed?.iv && parsed?.authTag && parsed?.ciphertext) {
          const decrypted = GatewayCrypto.decrypt(parsed);
          if (decrypted?.secret) return String(decrypted.secret).trim();
        }
      } catch {
        // Fallback below if legacy plain ciphertext string cannot be decrypted directly
      }
    }

    const envKeyMap: Record<PaymentGatewayType, string> = {
      RAZORPAY: 'RAZORPAY_WEBHOOK_SECRET',
      STRIPE: 'STRIPE_WEBHOOK_SECRET',
      CASHFREE: 'CASHFREE_WEBHOOK_SECRET',
      PHONEPE: 'PHONEPE_SALT_KEY',
      PAYTM: 'PAYTM_MERCHANT_KEY',
    };

    const candidate =
      credentials.webhookSecret ||
      (gateway === 'RAZORPAY' ? credentials.keySecret : undefined) ||
      (gateway === 'CASHFREE' ? credentials.secretKey || credentials.clientSecret : undefined) ||
      (gateway === 'PHONEPE' ? credentials.saltKey : undefined) ||
      (gateway === 'PAYTM' ? credentials.merchantKey : undefined) ||
      process.env[envKeyMap[gateway]] ||
      '';

    return String(candidate).trim();
  }

  static verifyWebhookSignature(params: {
    gateway: PaymentGatewayType;
    rawPayloadStr: string;
    parsedPayload: any;
    headers: Record<string, any>;
    secret: string;
  }): boolean {
    if (!params.secret) {
      throw new WebhookSignatureError(`Webhook signing secret is not configured for ${params.gateway}`, 401);
    }

    const normalizedHeaders: Record<string, string> = {};
    for (const [k, v] of Object.entries(params.headers || {})) {
      if (v !== undefined) {
        normalizedHeaders[k.toLowerCase()] = Array.isArray(v) ? String(v[0]) : String(v);
      }
    }

    if (params.gateway === 'RAZORPAY') {
      const signature = normalizedHeaders['x-razorpay-signature'] || normalizedHeaders['x-signature'] || '';
      if (!signature) throw new WebhookSignatureError('Missing Razorpay webhook signature header', 401);
      const expected = crypto.createHmac('sha256', params.secret).update(params.rawPayloadStr).digest('hex');
      if (!this.safeTimingEqual(signature, expected)) {
        throw new WebhookSignatureError('Invalid Razorpay webhook signature', 401);
      }
      return true;
    }

    if (params.gateway === 'STRIPE') {
      const header = normalizedHeaders['stripe-signature'] || '';
      if (!header) throw new WebhookSignatureError('Missing Stripe-Signature header', 401);
      const parts = header.split(',').map((p) => p.trim());
      const timestamp = parts.find((p) => p.startsWith('t='))?.slice(2);
      const v1Signatures = parts.filter((p) => p.startsWith('v1=')).map((p) => p.slice(3));
      if (!timestamp || v1Signatures.length === 0) {
        throw new WebhookSignatureError('Malformed Stripe-Signature header', 401);
      }
      const tsNum = Number(timestamp);
      if (!Number.isFinite(tsNum) || Math.abs(Math.floor(Date.now() / 1000) - tsNum) > 300) {
        throw new WebhookSignatureError('Expired Stripe webhook timestamp', 401);
      }
      const expected = crypto.createHmac('sha256', params.secret).update(`${timestamp}.${params.rawPayloadStr}`).digest('hex');
      if (!v1Signatures.some((sig) => this.safeTimingEqual(sig, expected))) {
        throw new WebhookSignatureError('Invalid Stripe webhook signature', 401);
      }
      return true;
    }

    if (params.gateway === 'CASHFREE') {
      const signature = normalizedHeaders['x-webhook-signature'] || '';
      const timestamp = normalizedHeaders['x-webhook-timestamp'] || '';
      if (!signature || !timestamp) {
        throw new WebhookSignatureError('Missing Cashfree webhook signature or timestamp header', 401);
      }
      const expected = crypto.createHmac('sha256', params.secret).update(`${timestamp}${params.rawPayloadStr}`).digest('base64');
      if (!this.safeTimingEqual(signature, expected)) {
        throw new WebhookSignatureError('Invalid Cashfree webhook signature', 401);
      }
      return true;
    }

    if (params.gateway === 'PHONEPE') {
      const xVerify = normalizedHeaders['x-verify'] || '';
      const xSig = normalizedHeaders['x-signature'] || '';
      if (xVerify && typeof params.parsedPayload?.response === 'string') {
        const providedHash = xVerify.split('###')[0];
        const expected = crypto.createHash('sha256').update(`${params.parsedPayload.response}${params.secret}`).digest('hex');
        if (!this.safeTimingEqual(providedHash, expected)) {
          throw new WebhookSignatureError('Invalid PhonePe X-VERIFY signature', 401);
        }
        return true;
      }
      if (xSig) {
        const expected = crypto.createHmac('sha256', params.secret).update(params.rawPayloadStr).digest('hex');
        if (!this.safeTimingEqual(xSig, expected)) {
          throw new WebhookSignatureError('Invalid PhonePe HMAC signature', 401);
        }
        return true;
      }
      throw new WebhookSignatureError('Missing PhonePe webhook signature header', 401);
    }

    if (params.gateway === 'PAYTM') {
      const signature = normalizedHeaders['x-paytm-signature'] || normalizedHeaders['x-signature'] || '';
      if (!signature) throw new WebhookSignatureError('Missing Paytm webhook signature header', 401);
      const expected = crypto.createHmac('sha256', params.secret).update(params.rawPayloadStr).digest('hex');
      if (!this.safeTimingEqual(signature, expected)) {
        throw new WebhookSignatureError('Invalid Paytm webhook signature', 401);
      }
      return true;
    }

    throw new WebhookSignatureError(`Unsupported payment gateway "${params.gateway}"`, 400);
  }

  /**
   * Process and Verify Inbound Payment Webhooks
   */
  static async handleWebhook(params: {
    gateway: PaymentGatewayType;
    tenantSlug: string;
    rawBody: any;
    rawBodyString?: string;
    headers: Record<string, any>;
  }): Promise<{ success: boolean; message: string; transactionId?: string }> {
    const tenant = await Tenant.findOne({ slug: params.tenantSlug });
    if (!tenant) throw new Error(`Tenant slug "${params.tenantSlug}" not recognized`);

    const config = await PaymentGatewayConfig.findOne({ tenantId: tenant._id, gateway: params.gateway, isEnabled: true });
    if (!config) throw new Error(`Gateway ${params.gateway} is disabled for ${tenant.name}`);

    const credentials = GatewayCrypto.decrypt(config.encryptedCredentials);
    const rawPayloadStr =
      params.rawBodyString !== undefined
        ? params.rawBodyString
        : typeof params.rawBody === 'string'
        ? params.rawBody
        : Buffer.isBuffer(params.rawBody)
        ? params.rawBody.toString('utf8')
        : JSON.stringify(params.rawBody ?? {});

    const payload =
      typeof params.rawBody === 'string'
        ? JSON.parse(params.rawBody)
        : Buffer.isBuffer(params.rawBody)
        ? JSON.parse(params.rawBody.toString('utf8'))
        : params.rawBody;

    const webhookSecret = this.resolveWebhookSecret(params.gateway, config, credentials);
    this.verifyWebhookSignature({
      gateway: params.gateway,
      rawPayloadStr,
      parsedPayload: payload,
      headers: params.headers,
      secret: webhookSecret,
    });

    // Extract Order/Transaction Reference and Status from Gateway Payload
    let orderId = '';
    let gatewayTxnId = '';
    let isSuccess = false;
    let paymentAmount = 0;

    if (params.gateway === 'RAZORPAY') {
      orderId = payload.payload?.payment?.entity?.order_id || payload.order_id || '';
      gatewayTxnId = payload.payload?.payment?.entity?.id || payload.payment_id || '';
      isSuccess = payload.event === 'payment.captured' || payload.event === 'order.paid' || payload.status === 'captured';
      paymentAmount = (payload.payload?.payment?.entity?.amount || payload.amount || 0) / 100;
    } else if (params.gateway === 'CASHFREE') {
      orderId = payload.data?.order?.order_id || payload.order_id || '';
      gatewayTxnId = payload.data?.payment?.cf_payment_id || '';
      isSuccess = payload.type === 'PAYMENT_SUCCESS_WEBHOOK' || payload.order_status === 'PAID';
      paymentAmount = payload.data?.order?.order_amount || payload.order_amount || 0;
    } else if (params.gateway === 'PHONEPE') {
      // X-VERIFY signs only the encoded `response`, so nothing outside it can be trusted.
      const signed =
        typeof payload.response === 'string'
          ? JSON.parse(Buffer.from(payload.response, 'base64').toString('utf8'))
          : payload;
      orderId = signed.data?.merchantTransactionId || '';
      gatewayTxnId = signed.data?.transactionId || '';
      isSuccess = signed.code === 'PAYMENT_SUCCESS';
      paymentAmount = (signed.data?.amount || 0) / 100;
    } else if (params.gateway === 'PAYTM') {
      orderId = payload.ORDERID || payload.orderId || '';
      gatewayTxnId = payload.TXNID || '';
      isSuccess = payload.STATUS === 'TXN_SUCCESS';
      paymentAmount = Number(payload.TXNAMOUNT || 0);
    } else if (params.gateway === 'STRIPE') {
      orderId = payload.data?.object?.client_reference_id || payload.data?.object?.id || '';
      gatewayTxnId = payload.data?.object?.payment_intent || '';
      isSuccess = payload.type === 'checkout.session.completed';
      paymentAmount = (payload.data?.object?.amount_total || 0) / 100;
    }

    if (!orderId) {
      return { success: false, message: 'Missing order reference in webhook payload' };
    }

    // Find and update transaction record (Idempotent update)
    const transaction = await PaymentTransaction.findOne({
      tenantId: tenant._id,
      $or: [{ orderId }, { transactionId: orderId }],
    });

    if (!transaction) {
      return { success: false, message: `Transaction with Order ID ${orderId} not found` };
    }

    if (transaction.status === 'SUCCESS' || transaction.status === 'SETTLED') {
      return { success: true, message: 'Transaction already processed previously (Idempotent OK)', transactionId: transaction.transactionId };
    }

    if (isSuccess) {
      if (Math.abs(paymentAmount - transaction.amount) > 0.01) {
        return {
          success: false,
          message: `Webhook payment amount mismatch: expected ${transaction.amount}, received ${paymentAmount}`,
          transactionId: transaction.transactionId,
        };
      }
      await this.settleTransaction(
        transaction,
        {
          gatewayTransactionId: gatewayTxnId || `gw_txn_${Date.now()}`,
          rawGatewayResponse: payload,
          paymentMode: `${params.gateway} Gateway`,
        },
        { id: 'system_webhook', email: `${params.gateway.toLowerCase()}@webhook.auto`, role: 'system' }
      );

      return { success: true, message: `Payment verified & plan renewed for ${transaction.accountNumber}`, transactionId: transaction.transactionId };
    } else {
      transaction.status = 'FAILED';
      transaction.failureReason = payload.error_description || payload.message || 'Payment rejected by gateway';
      transaction.rawGatewayResponse = payload;
      await transaction.save();
      return { success: false, message: `Payment marked as failed: ${transaction.failureReason}`, transactionId: transaction.transactionId };
    }
  }
}
