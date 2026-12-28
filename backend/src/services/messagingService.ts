import { NotificationChannel, INotificationLog, NotificationLog } from '../models/NotificationLog.js';
import { WhatsAppService } from './whatsAppService.js';
import { Types } from 'mongoose';

export interface DispatchNotificationArgs {
  tenantId: string;
  recipient: {
    identifier: string;
    name: string;
    type: 'CUSTOMER' | 'TECHNICIAN' | 'OPERATOR';
  };
  channel: NotificationChannel;
  templateCode: string;
  variables: Record<string, string>;
}

const TEMPLATES: Record<string, string> = {
  OUTAGE_NOTIFICATION:
    'Dear {{customerName}}, your internet connection is affected by {{reason}}. Our team is working on it.',
  JOB_DISPATCHED: 'Hello {{techName}}, job {{jobNumber}} at {{address}} is assigned to you.',
  WIFI_CHANGED:
    'Dear {{customerName}}, your home Wi-Fi settings were changed. If you did not ask for this, please contact support.',
  OPTICAL_ALERT: 'The fibre signal of router {{ontSerial}} is now {{powerDbm}} dBm.',
  CUSTOM: '{{message}}',
};

export class MessagingService {
  /** Sends one message and records what really happened to it. */
  static async dispatchNotification({
    tenantId,
    recipient,
    channel,
    templateCode,
    variables,
  }: DispatchNotificationArgs): Promise<INotificationLog> {
    const template = TEMPLATES[templateCode];
    if (!template) throw new Error(`There is no message called ${templateCode}.`);
    const digits = String(recipient?.identifier || '').replace(/\D/g, '');
    if (digits.length < 10) throw new Error('Enter a mobile number with at least 10 digits.');

    const text = template.replace(/{{(\w+)}}/g, (_all, key) => String(variables?.[key] ?? ''));
    const entry = {
      tenantId: new Types.ObjectId(tenantId),
      recipient: { identifier: recipient.identifier, name: recipient.name || recipient.identifier, type: recipient.type || 'CUSTOMER' },
      channel,
      templateCode,
      contentRenderedSanitized: text.replace(/(password\s*[:=]\s*)(\S+)/gi, '$1********'),
      correlationId: `msg_${Date.now()}_${new Types.ObjectId()}`,
    };
    if (channel !== 'WHATSAPP') {
      return NotificationLog.create({ ...entry, status: 'failed', errorMessage: `Sending by ${channel} is not set up on this server.` });
    }
    const sent = await WhatsAppService.sendFromOperator(tenantId, recipient.identifier, text);
    return NotificationLog.create({
      ...entry,
      status: sent.success ? 'sent' : 'failed',
      errorMessage: sent.error,
      externalMessageId: sent.messageId,
    });
  }
}
