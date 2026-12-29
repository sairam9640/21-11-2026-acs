import { real } from './invoiceService.js';
import { Types } from 'mongoose';
import { Customer } from '../models/Customer.js';
import { Device, IConnectedClient } from '../models/Device.js';
import { Tenant } from '../models/Tenant.js';
import { CommandActionType } from '../models/DeviceCommand.js';
import { CustomerLead } from '../models/CustomerLead.js';
import { WhatsAppChatMessage } from '../models/WhatsAppChatMessage.js';
import { WhatsAppBotSession, BotStep } from '../models/WhatsAppBotSession.js';
import { AuditLog } from '../models/AuditLog.js';
import { WhatsAppService } from './whatsAppService.js';
import { DeviceManagementService } from './deviceManagementService.js';
import { nextNumber } from '../utils/sequence.js';

export interface InboundMessagePayload {
  tenantId: string;
  fromPhone: string;
  messageText: string;
  messageId?: string;
  senderName?: string;
}

/** Matches the same number with or without +91, but never a number that only contains these digits. */
const phoneEnding = (digits: string) => (digits.length >= 10 ? new RegExp(`${digits.slice(-10)}$`) : digits);

export class WhatsAppBotService {
  /**
   * Normalizes phone number into standard 10-digit format for lookups
   */
  static normalizePhone(phone: string): string {
    let clean = phone.replace(/[^0-9]/g, '');
    if (clean.startsWith('91') && clean.length === 12) {
      clean = clean.substring(2);
    }
    return clean;
  }

  /**
   * Main entry point to process an inbound WhatsApp message
   */
  static async handleInboundMessage(payload: InboundMessagePayload): Promise<{
    handled: boolean;
    replyText: string;
    sessionState: string;
    isRegisteredCustomer: boolean;
    leadCreated?: boolean;
  }> {
    const { tenantId, fromPhone, messageText, messageId } = payload;
    const cleanPhone = this.normalizePhone(fromPhone);
    const text = (messageText || '').trim();

    const tenant = await Tenant.findById(tenantId);
    if (!tenant) throw new Error('Tenant not found');

    const tenantName = tenant.displayName || tenant.name || 'Broadband ISP';
    const supportPhone = real(tenant.branding?.supportPhone) || tenant.owner?.phone || 'Customer Care';

    // 1. Look up existing Customer by phone
    const customer = await Customer.findOne({
      tenantId: tenant._id,
      phone: phoneEnding(cleanPhone),
    }).populate('assignedDeviceId');

    // 2. Get or create Bot Session
    let session = await WhatsAppBotSession.findOne({
      tenantId: tenant._id,
      phone: cleanPhone,
    });

    if (!session) {
      session = await WhatsAppBotSession.create({
        tenantId: tenant._id,
        phone: cleanPhone,
        customerId: customer?._id,
        currentStep: 'IDLE',
        tempData: {},
        lastInteractionAt: new Date(),
      });
    } else {
      session.lastInteractionAt = new Date();
      if (customer && !session.customerId) {
        session.customerId = customer._id;
      }
    }

    // 3. Log Inbound Chat Message to Database
    await WhatsAppChatMessage.create({
      tenantId: tenant._id,
      phone: cleanPhone,
      senderName: customer?.fullName || payload.senderName || 'Prospective Customer',
      customerId: customer?._id,
      direction: 'INBOUND',
      senderType: 'CUSTOMER',
      // The chat list is read by the office; a Wi-Fi password does not belong there
      messageText: session.currentStep === 'AWAITING_NEW_PASSWORD' && text.length >= 8 ? '•••••••• (new Wi-Fi password)' : text,
      status: 'DELIVERED',
      sessionState: session.currentStep,
      rawPayload: { messageId, rawPhone: fromPhone },
      timestamp: new Date(),
    });

    let replyText = '';
    let nextStep: BotStep = session.currentStep;
    let leadCreated = false;

    // =========================================================================
    // A. UNREGISTERED CUSTOMER FLOW: NEW CONNECTION LEAD CAPTURE
    // =========================================================================
    if (!customer) {
      const lower = text.toLowerCase();

      if (session.currentStep === 'IDLE' || lower === 'hi' || lower === 'hello' || lower === 'start' || lower === 'menu') {
        replyText =
          `👋 *Namaste & Welcome to ${tenantName}!* 🚀\n\n` +
          `We noticed mobile number *${cleanPhone}* is not yet registered for an active Fiber Broadband connection.\n\n` +
          `Would you like to apply for a blazing-fast *New FTTH Gigabit Connection*?\n\n` +
          `👉 Please reply with your *Full Name* to begin:`;

        nextStep = 'LEAD_CAPTURE_NAME';
        session.tempData = {};
      } else if (session.currentStep === 'LEAD_CAPTURE_NAME') {
        const leadName = text;
        session.tempData.fullName = leadName;

        replyText =
          `Thank you, *${leadName}*! 📍\n\n` +
          `Please share your *Complete Installation Address* (Building / House #, Street, Area, City):`;

        nextStep = 'LEAD_CAPTURE_ADDRESS';
      } else if (session.currentStep === 'LEAD_CAPTURE_ADDRESS') {
        const address = text;
        session.tempData.address = address;

        replyText =
          `Great! Almost done. 📮\n\n` +
          `Please provide your *6-digit Area Pincode* so we can check whether fiber reaches you:`;

        nextStep = 'LEAD_CAPTURE_PINCODE';
      } else if (session.currentStep === 'LEAD_CAPTURE_PINCODE') {
        const pinMatch = text.match(/\d{6}/);
        if (!pinMatch) {
          replyText =
            `⚠️ Please enter a valid *6-digit Pincode* (e.g. 560038) to check feasibility:`;
          nextStep = 'LEAD_CAPTURE_PINCODE';
        } else {
          const pincode = pinMatch[0];
          session.tempData.pincode = pincode;

          const leadNumber = await nextNumber(tenant._id, 'LEAD', (value) => CustomerLead.exists({ leadNumber: value }));
          const lead = await CustomerLead.create({
            tenantId: tenant._id,
            leadNumber,
            fullName: session.tempData.fullName || 'Prospective Customer',
            phone: cleanPhone,
            address: session.tempData.address || 'Address not provided',
            pincode,
            status: 'NEW_LEAD',
            source: 'WHATSAPP_BOT',
            notes: `Captured via WhatsApp Self-Service Bot on ${new Date().toLocaleString()}`,
          });

          await AuditLog.create({
            tenantId: tenant._id,
            actorId: new Types.ObjectId(),
            actorEmail: 'whatsapp_bot@system.local',
            actorRole: 'system',
            action: 'NEW_LEAD_CAPTURED_WHATSAPP',
            targetResource: 'CustomerLead',
            targetId: lead._id.toString(),
            targetIdentifier: lead.leadNumber,
            correlationId: `lead_${Date.now()}`,
            result: 'SUCCESS',
            timestamp: new Date(),
          }).catch(() => {});

          replyText =
            `🎉 *Congratulations, ${session.tempData.fullName}!* 🌟\n\n` +
            `Your New FTTH Fiber Connection Request has been registered successfully!\n\n` +
            `📋 *Lead Reference:* \`${lead.leadNumber}\`\n` +
            `📍 *Address:* ${lead.address} (${lead.pincode})\n` +
            `📞 *Contact Phone:* ${cleanPhone}\n\n` +
            `Our team will check whether fiber reaches your address and contact you.\n` +
            `📞 Support: ${supportPhone}\n\n` +
            `_Reply 'Hi' anytime if you have questions._`;

          nextStep = 'IDLE';
          session.tempData = {};
          leadCreated = true;
        }
      } else {
        // Fallback for unregistered
        replyText =
          `👋 Welcome to *${tenantName}*!\n\n` +
          `To apply for a New High-Speed Fiber Connection, reply *'Hi'* to get started.\n` +
          `📞 Need immediate help? Call ${supportPhone}`;
        nextStep = 'IDLE';
      }

      // Save session state
      session.currentStep = nextStep;
      session.markModified('tempData');
      await session.save();

      // Log & send outbound response
      await this.sendAndLogBotReply(tenant._id, cleanPhone, replyText, undefined, session.currentStep);

      return {
        handled: true,
        replyText,
        sessionState: nextStep,
        isRegisteredCustomer: false,
        leadCreated,
      };
    }

    // =========================================================================
    // B. REGISTERED CUSTOMER FLOW: TR-069 ACS SELF-SERVICE ACTIONS
    // =========================================================================
    const device: any = customer.assignedDeviceId || (await Device.findOne({ customerId: customer._id }));
    const lower = text.toLowerCase();

    // Reset to Main Menu if requested
    if (
      session.currentStep === 'IDLE' ||
      lower === 'hi' ||
      lower === 'hello' ||
      lower === 'menu' ||
      lower === 'start' ||
      lower === 'help' ||
      lower === '0'
    ) {
      const rxPower = device?.currentRxPowerDbm != null ? `${device.currentRxPowerDbm} dBm` : 'Not Reported';
      const devStatus = device?.status === 'online' ? '🟢 Online' : '🔴 Offline';

      replyText =
        `👋 *Welcome back, ${customer.fullName}!* 🌐\n` +
        `*${tenantName} Self-Service Bot*\n\n` +
        `📱 *Account #:* \`${customer.accountNumber}\`\n` +
        `📦 *Active Plan:* ${customer.servicePlan?.name || 'Not set'}${customer.servicePlan?.price ? ` (₹${customer.servicePlan.price}/mo)` : ''}\n` +
        `📡 *ONT Device:* ${device?.vendor || device?.manufacturer || 'ONT'} (${devStatus}, ${rxPower})\n\n` +
        `Please choose an option by replying with the number:\n\n` +
        `1️⃣ *View Wi-Fi Name (SSID) & Password*\n` +
        `2️⃣ *Change Wi-Fi Name (SSID)*\n` +
        `3️⃣ *Change Wi-Fi Password*\n` +
        `4️⃣ *View Connected Devices*\n` +
        `5️⃣ *Remove a Device from Wi-Fi*\n` +
        `6️⃣ *Reboot ONT Terminal*\n\n` +
        `_Reply with 1, 2, 3, 4, 5, or 6._`;

      nextStep = 'MAIN_MENU';
      session.tempData = {};
    } else if (session.currentStep === 'MAIN_MENU') {
      if (text === '1') {
        // 1. View Wi-Fi Details
        const wifi24 = device?.wifi24 || device?.wifi24g || {};
        const wifi5g = device?.wifi5g || {};
        const pass = (wifi24.password && !/^\*+$/.test(wifi24.password.trim()))
          ? wifi24.password
          : (wifi5g.password && !/^\*+$/.test(wifi5g.password.trim()))
          ? wifi5g.password
          : 'The router does not show it';

        replyText =
          `📶 *Your Current Wi-Fi Configuration:*\n\n` +
          `• *2.4GHz SSID:* \`${wifi24.ssid || 'Not Configured'}\`\n` +
          `• *5GHz SSID:* \`${wifi5g.ssid || 'Not Configured'}\`\n` +
          `• *Wi-Fi Password:* \`${pass}\`\n` +
          (wifi24.securityMode ? `• *Security:* ${wifi24.securityMode}\n` : '') +
          `• *Optical Signal:* ${device?.currentRxPowerDbm != null ? `${device.currentRxPowerDbm} dBm` : 'Not Reported'}\n\n` +
          `👉 _Reply *2* to change Wi-Fi Name, *3* to change Password, or *Menu* for options._`;

        nextStep = 'MAIN_MENU';
      } else if (text === '2') {
        // 2. Change Wi-Fi Name (Prompt)
        replyText =
          `✏️ *Change Wi-Fi Name (SSID)*\n\n` +
          `Please reply with your *New Wi-Fi Name* (3 to 32 characters):\n\n` +
          `_Example: MyHome_SuperFast_`;

        nextStep = 'AWAITING_NEW_SSID';
      } else if (text === '3') {
        // 3. Change Wi-Fi Password (Prompt)
        replyText =
          `🔑 *Change Wi-Fi Password*\n\n` +
          `Please reply with your *New Wi-Fi Password* (8 to 63 characters):\n\n` +
          `_Example: SecretPass@2026_`;

        nextStep = 'AWAITING_NEW_PASSWORD';
      } else if (text === '4') {
        // 4. View Connected Devices
        const clients: IConnectedClient[] = device?.connectedClients || [];

        if (clients.length === 0) {
          replyText =
            `📱 *Connected Devices:*\n\n` +
            `No active client devices currently detected on this ONT.\n\n` +
            `👉 _Reply *Menu* for main options._`;
        } else {
          let clientListStr = '';
          clients.forEach((c, idx) => {
            const statusIcon = c.connected === false ? '⚪ (Not connected now)' : '🟢 (Connected)';
            clientListStr += `${idx + 1}. *${c.hostname}* (${c.ip || 'DHCP'})\n   └ Band: ${c.interfaceType} • MAC: \`${c.mac}\` ${statusIcon}\n`;
          });

          replyText =
            `📱 *Connected Devices (${clients.length} Devices Found):*\n\n` +
            `${clientListStr}\n` +
            `👉 _Reply *5* to remove a device, or *Menu* for options._`;
        }

        nextStep = 'MAIN_MENU';
      } else if (text === '5') {
        // 5. A router cannot shut out one device from here; a new password removes everyone who should not have it
        replyText =
          `🔑 *Remove a Device from Your Wi-Fi*\n\n` +
          `To remove a device, change your Wi-Fi password. Every device then needs the new password, so give it only to people you trust.\n\n` +
          `Please reply with your *New Wi-Fi Password* (8 to 63 characters), or *Menu* to go back.`;

        nextStep = 'AWAITING_NEW_PASSWORD';
      } else if (text === '6') {
        // 6. Reboot ONT Terminal
        if (!device) {
          replyText = `⚠️ No ONT hardware bound to your account. Please contact ${supportPhone}.`;
          nextStep = 'MAIN_MENU';
        } else {
          const problem = await this.sendToRouter(tenant, customer, device, cleanPhone, 'REBOOT_DEVICE', { reason: 'Asked by the customer on WhatsApp' });
          replyText = problem
            ? `⚠️ The restart could not be sent: ${problem}\n\nPlease call ${supportPhone}.`
            : `🔄 *Restart sent to your router* ⚡\n\n` +
              `Router: \`${device.serialNumber}\`\n\n` +
              (device.status === 'online'
                ? `Your internet will stop for about two minutes while it restarts.\n\n`
                : `Your router is not connected to us right now. It will restart when it connects again.\n\n`) +
              `_Reply *Menu* anytime for options._`;

          nextStep = 'MAIN_MENU';
        }
      } else {
        replyText =
          `⚠️ Invalid choice. Please select from the menu:\n\n` +
          `1️⃣ *View Wi-Fi Details*\n` +
          `2️⃣ *Change Wi-Fi Name*\n` +
          `3️⃣ *Change Wi-Fi Password*\n` +
          `4️⃣ *View Connected Devices*\n` +
          `5️⃣ *Remove a Device from Wi-Fi*\n` +
          `6️⃣ *Reboot ONT*\n\n` +
          `_Reply with 1, 2, 3, 4, 5, or 6._`;
        nextStep = 'MAIN_MENU';
      }
    } else if (session.currentStep === 'AWAITING_NEW_SSID') {
      const newSsid = text;
      if (newSsid.length < 3 || newSsid.length > 32) {
        replyText = `⚠️ Wi-Fi Name must be between 3 and 32 characters. Please enter a valid name:`;
        nextStep = 'AWAITING_NEW_SSID';
      } else {
        // Keep the customer's own habit: the same name on both, or 5G with an ending. No 5G, no 5G name.
        const old24 = String(device?.wifi24?.ssid || '');
        const old5 = String(device?.wifi5g?.ssid || '');
        const new5 = !old5 ? '' : old5 === old24 ? newSsid : `${newSsid.slice(0, 29)}_5G`;
        const problem = await this.sendToRouter(tenant, customer, device, cleanPhone, 'SET_WIFI_CONFIG', {
          wifi24: { ssid: newSsid },
          ...(new5 ? { wifi5g: { ssid: new5 } } : {}),
        });
        replyText = problem
          ? `⚠️ The Wi-Fi name was not changed: ${problem}\n\nPlease call ${supportPhone}.`
          : `📤 *New Wi-Fi name sent to your router*\n\n` +
            `• *2.4GHz:* \`${newSsid}\`\n` +
            (new5 ? `• *5GHz:* \`${new5}\`\n` : '') +
            `\nIt usually changes within a few minutes. Your devices will then need to connect to the new name.\n\n` +
            `_Reply *Menu* for other options._`;
        nextStep = 'MAIN_MENU';
      }
    } else if (session.currentStep === 'AWAITING_NEW_PASSWORD') {
      const newPass = text;
      if (newPass.length < 8 || newPass.length > 63) {
        replyText = `⚠️ Wi-Fi Password must be 8 to 63 characters long. Please enter another password:`;
        nextStep = 'AWAITING_NEW_PASSWORD';
      } else {
        const problem = await this.sendToRouter(tenant, customer, device, cleanPhone, 'SET_WIFI_CONFIG', {
          wifi24: { password: newPass },
          ...(device?.wifi5g?.ssid ? { wifi5g: { password: newPass } } : {}),
        });
        replyText = problem
          ? `⚠️ The Wi-Fi password was not changed: ${problem}\n\nPlease call ${supportPhone}.`
          : `📤 *New Wi-Fi password sent to your router* 🔐\n\n` +
            `It usually changes within a few minutes. Then connect your devices again with the new password.\n\n` +
            `_Reply *Menu* for other options._`;
        nextStep = 'MAIN_MENU';
      }
    } else {
      replyText = `_Reply *Menu* anytime to see all self-service options._`;
      nextStep = 'MAIN_MENU';
    }

    // Update session state
    session.currentStep = nextStep;
    session.markModified('tempData');
    await session.save();

    // Log & send outbound response
    await this.sendAndLogBotReply(tenant._id, cleanPhone, replyText, customer._id, session.currentStep);

    return {
      handled: true,
      replyText,
      sessionState: nextStep,
      isRegisteredCustomer: true,
      leadCreated: false,
    };
  }

  /** Sends one change to the customer's router. Returns why it was not possible, or null. */
  private static async sendToRouter(
    tenant: any,
    customer: any,
    device: any,
    phone: string,
    action: CommandActionType,
    parameters: Record<string, any>
  ): Promise<string | null> {
    if (!device) return 'no router is linked to your account.';
    try {
      await DeviceManagementService.queueAndExecuteCommand({
        tenantId: tenant._id.toString(),
        deviceId: device._id,
        action,
        parameters,
        user: { id: customer._id.toString(), role: 'customer_self_service', email: `${phone}@whatsapp.customer` },
        correlationId: `wa_${Date.now()}`,
      });
      return null;
    } catch (err: any) {
      return err.message;
    }
  }

  /**
   * Helper to send & log outbound message
   */
  private static async sendAndLogBotReply(
    tenantId: Types.ObjectId,
    phone: string,
    messageText: string,
    customerId?: Types.ObjectId,
    sessionState?: string
  ) {
    try {
      const sent = await WhatsAppService.sendTenantCustomerNotification(tenantId.toString(), phone, messageText).catch(() => null);
      await WhatsAppChatMessage.create({
        tenantId,
        phone,
        senderName: 'AI Self-Service Bot',
        customerId,
        direction: 'OUTBOUND',
        senderType: 'BOT',
        messageText: messageText.replace(/(Password:\* `)[^`]+/g, '$1••••••••'),
        status: sent?.success ? 'SENT' : 'FAILED',
        sessionState,
        timestamp: new Date(),
      });
    } catch (err: any) {
      console.error('[WhatsAppBotService] Error logging bot reply:', err.message);
    }
  }

  /**
   * Operator sends a direct manual reply from Dashboard
   */
  static async sendOperatorReply(
    tenantId: string,
    phone: string,
    messageText: string,
    operator: { id: string; email: string; name: string }
  ) {
    const cleanPhone = this.normalizePhone(phone);
    const tenant = await Tenant.findById(tenantId);
    if (!tenant) throw new Error('Tenant not found');

    const customer = await Customer.findOne({
      tenantId: tenant._id,
      phone: phoneEnding(cleanPhone),
    });

    const lead = !customer ? await CustomerLead.findOne({ tenantId: tenant._id, phone: cleanPhone }) : null;

    const chatMsg = await WhatsAppChatMessage.create({
      tenantId: tenant._id,
      phone: cleanPhone,
      senderName: operator.name || 'Support Desk',
      customerId: customer?._id,
      leadId: lead?._id,
      direction: 'OUTBOUND',
      senderType: 'OPERATOR',
      messageText,
      status: 'FAILED',
      timestamp: new Date(),
    });

    const sendRes = await WhatsAppService.sendTenantCustomerNotification(tenantId, cleanPhone, messageText).catch((err) => {
      console.warn(`[WhatsAppBotService] Failed to dispatch operator reply to [${cleanPhone}]: ${err.message}`);
      return { success: false, messageId: '' };
    });

    if (sendRes?.success) {
      chatMsg.status = 'SENT';
      await chatMsg.save().catch(() => {});
    }

    await AuditLog.create({
      tenantId: tenant._id,
      actorId: Types.ObjectId.isValid(operator.id) ? new Types.ObjectId(operator.id) : new Types.ObjectId(),
      actorEmail: operator.email,
      actorRole: 'operator',
      action: 'OPERATOR_WHATSAPP_MESSAGE_SENT',
      targetResource: customer ? 'Customer' : 'CustomerLead',
      targetId: (customer?._id || lead?._id || '').toString(),
      targetIdentifier: customer?.accountNumber || lead?.leadNumber || cleanPhone,
      correlationId: `op_wa_${Date.now()}`,
      result: 'SUCCESS',
      timestamp: new Date(),
    }).catch(() => {});

    return chatMsg;
  }

  /**
   * Returns list of all conversation threads for operator inbox
   */
  static async getConversations(tenantId: string) {
    const tId = new Types.ObjectId(tenantId);

    // Group messages by phone and get latest message
    const threads = await WhatsAppChatMessage.aggregate([
      { $match: { tenantId: tId } },
      { $sort: { timestamp: -1 } },
      {
        $group: {
          _id: '$phone',
          lastMessage: { $first: '$messageText' },
          lastTimestamp: { $first: '$timestamp' },
          lastSenderType: { $first: '$senderType' },
          senderName: { $first: '$senderName' },
          customerId: { $first: '$customerId' },
          leadId: { $first: '$leadId' },
          totalMessages: { $sum: 1 },
        },
      },
      { $sort: { lastTimestamp: -1 } },
    ]);

    // Enrich with Customer / Lead info
    const enriched = await Promise.all(
      threads.map(async (th) => {
        const phone = th._id;
        const customer = await Customer.findOne({ tenantId: tId, phone: phoneEnding(phone) }).populate('assignedDeviceId');
        const lead = !customer ? await CustomerLead.findOne({ tenantId: tId, phone }) : null;

        return {
          phone,
          senderName: customer?.fullName || lead?.fullName || th.senderName || 'Inquiry',
          accountNumber: customer?.accountNumber,
          isCustomer: !!customer,
          isLead: !!lead,
          customer: customer
            ? {
                _id: customer._id,
                fullName: customer.fullName,
                accountNumber: customer.accountNumber,
                plan: customer.servicePlan?.name,
                deviceStatus: (customer.assignedDeviceId as any)?.status || 'offline',
                opticalPower: (customer.assignedDeviceId as any)?.currentRxPowerDbm,
              }
            : null,
          lead: lead
            ? {
                _id: lead._id,
                leadNumber: lead.leadNumber,
                fullName: lead.fullName,
                address: lead.address,
                pincode: lead.pincode,
                status: lead.status,
              }
            : null,
          lastMessage: th.lastMessage,
          lastTimestamp: th.lastTimestamp,
          lastSenderType: th.lastSenderType,
          totalMessages: th.totalMessages,
        };
      })
    );

    return enriched;
  }

  /**
   * Returns full message history for a specific phone number
   */
  static async getChatHistory(tenantId: string, phone: string) {
    const cleanPhone = this.normalizePhone(phone);
    const messages = await WhatsAppChatMessage.find({
      tenantId: new Types.ObjectId(tenantId),
      phone: cleanPhone,
    }).sort({ timestamp: 1 });

    const customer = await Customer.findOne({
      tenantId: new Types.ObjectId(tenantId),
      phone: phoneEnding(cleanPhone),
    }).populate('assignedDeviceId');

    const lead = !customer ? await CustomerLead.findOne({ tenantId: new Types.ObjectId(tenantId), phone: cleanPhone }) : null;

    return {
      phone: cleanPhone,
      customer,
      lead,
      messages,
    };
  }

  /**
   * List all leads for operator dashboard
   */
  static async getLeads(tenantId: string, status?: string) {
    const query: any = { tenantId: new Types.ObjectId(tenantId) };
    if (status) query.status = status;
    return CustomerLead.find(query).sort({ createdAt: -1 });
  }

  /**
   * Converts a prospective lead into an active customer account
   */
  static async convertLeadToCustomer(
    tenantId: string,
    leadId: string,
    payload: { planName: string; planPrice: number; plan?: any; actor: { id: string; email: string } }
  ) {
    const lead = await CustomerLead.findOne({ _id: leadId, tenantId: new Types.ObjectId(tenantId) });
    if (!lead) throw new Error('Lead not found');
    if (lead.status === 'CONVERTED') throw new Error('This lead is already a customer');

    const accountNumber = await nextNumber(lead.tenantId, 'CUST', (value) => Customer.exists({ tenantId: lead.tenantId, accountNumber: value }));
    const { plan } = payload;
    const speed = Number(plan?.downloadSpeedMbps) || 0;
    const endDate = new Date(Date.now() + (Number(plan?.billingCycleDays) || 30) * 86400000);
    const newCustomer = await Customer.create({
      tenantId: lead.tenantId,
      accountNumber,
      serviceId: accountNumber.replace('CUST', 'SRV'),
      fullName: lead.fullName,
      phone: lead.phone,
      email: lead.email || undefined,
      address: {
        street: lead.address,
        pincode: lead.pincode,
      },
      servicePlan: {
        name: payload.planName,
        ...(plan?._id ? { planId: String(plan._id) } : {}),
        price: payload.planPrice,
        monthlyFee: payload.planPrice,
        downloadSpeedMbps: speed,
        uploadSpeedMbps: Number(plan?.uploadSpeedMbps) || speed,
        dataLimitGb: Number(plan?.dataLimitGb) || 0,
        startDate: new Date(),
        endDate,
        renewalDate: endDate,
        status: 'active',
        billingStatus: 'pending',
      },
      status: 'active',
      kyc: {
        status: 'pending',
      },
    });

    lead.status = 'CONVERTED';
    lead.convertedCustomerId = newCustomer._id;
    await lead.save();

    await AuditLog.create({
      tenantId: lead.tenantId,
      actorId: Types.ObjectId.isValid(payload.actor.id) ? new Types.ObjectId(payload.actor.id) : new Types.ObjectId(),
      actorEmail: payload.actor.email,
      actorRole: 'operator',
      action: 'LEAD_CONVERTED_TO_CUSTOMER',
      targetResource: 'Customer',
      targetId: newCustomer._id.toString(),
      targetIdentifier: newCustomer.accountNumber,
      correlationId: `lead_conv_${Date.now()}`,
      result: 'SUCCESS',
      timestamp: new Date(),
    }).catch(() => {});

    return newCustomer;
  }
}
