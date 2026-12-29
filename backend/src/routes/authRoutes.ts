import { TwoStep, TwoStepError } from '../services/twoStep.js';
import { Router, Response } from 'express';
import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';
import { User } from '../models/User.js';
import { Customer } from '../models/Customer.js';
import { Company } from '../models/Company.js';
import { Tenant } from '../models/Tenant.js';
import { generateToken, authenticateToken } from '../middleware/auth.js';
import { AuthenticatedRequest } from '../middleware/tenantIsolation.js';
import { recordAuditLog } from '../middleware/audit.js';
import { EmailService } from '../services/emailService.js';
import { WhatsAppService } from '../services/whatsAppService.js';
import { SystemSetting } from '../models/SystemSetting.js';
import {
  authIpLimiter,
  clearLoginAttempts,
  consumeLoginAttempt,
  consumeOtpRequest,
  generateOtp,
  isOtpValid,
  secretsMatch,
  TOO_MANY_ATTEMPTS,
} from '../utils/authSecurity.js';

export const authRouter = Router();

/** Both sign in on the same page; what they may open is decided on every request. */
const PLATFORM_ROLES = ['super_admin', 'company_admin'];

authRouter.use(authIpLimiter);

// Guard all auth routes when MongoDB is temporarily reconnecting so clients receive 503 instead of 500
authRouter.use((_req, res, next) => {
  if (mongoose.connection.readyState !== 1) {
    return res.status(503).json({
      success: false,
      error: 'Database connection is initializing. Please retry in a few seconds.',
    });
  }
  return next();
});

// Every sign-in field is a plain value. An object or list here is never a real sign-in.
authRouter.use((req, res, next) => {
  const isPlain = (v: unknown) => v === null || typeof v !== 'object';
  if (req.body && !Object.values(req.body).every(isPlain)) {
    return res.status(400).json({ success: false, error: 'Invalid sign-in details.' });
  }
  return next();
});

/**
 * Super Admin Setup Status Check:
 * Informs frontend whether the first Super Administrator needs to be initialized.
 */
authRouter.get('/superadmin/setup-status', async (_req, res: Response) => {
  try {
    const totalSuperAdmins = await User.countDocuments({ role: 'super_admin' });
    return res.json({
      success: true,
      setupRequired: totalSuperAdmins === 0,
      hasSuperAdmin: totalSuperAdmins > 0,
    });
  } catch (error: any) {
    return res.status(500).json({ success: false, error: error.message });
  }
});

/**
 * Super Admin First-Time Setup Wizard:
 * ONLY allows creating the first Super Admin when totalSuperAdmins === 0.
 * Once created, this endpoint is permanently locked.
 */
let initialSetupInProgress = false;

authRouter.post('/superadmin/register-initial', async (req: AuthenticatedRequest, res: Response) => {
  if (initialSetupInProgress) {
    return res.status(409).json({
      success: false,
      error: 'Initial Super Administrator registration is already in progress. Please retry shortly.',
    });
  }
  initialSetupInProgress = true;

  try {
    const requiredSetupToken = (process.env.INITIAL_SETUP_TOKEN || '').trim();
    if (!requiredSetupToken && process.env.NODE_ENV === 'production') {
      return res.status(403).json({
        success: false,
        code: 'SETUP_TOKEN_NOT_CONFIGURED',
        error: 'Set INITIAL_SETUP_TOKEN in the server .env file, restart the backend, then complete setup with that token.',
      });
    }
    if (requiredSetupToken) {
      const providedToken = String(req.body?.setupToken || req.headers['x-setup-token'] || '').trim();
      if (!secretsMatch(providedToken, requiredSetupToken)) {
        return res.status(403).json({
          success: false,
          error: 'Forbidden: Valid initial setup token is required.',
        });
      }
    }

    const totalSuperAdmins = await User.countDocuments({ role: 'super_admin' });
    if (totalSuperAdmins > 0) {
      return res.status(403).json({
        success: false,
        error: 'Initial setup is locked. A Super Administrator has already been created. Please sign in.',
      });
    }

    const { fullName, email, phone, password } = req.body;
    if (!password || String(password).length < 8) {
      return res.status(400).json({
        success: false,
        error: 'A strong password (minimum 8 characters) is required for initial Super Admin setup.',
      });
    }
    if (!fullName || !email || !password) {
      return res.status(400).json({ success: false, error: 'Full name, email, and password are required.' });
    }

    if (password.length < 8) {
      return res.status(400).json({ success: false, error: 'Password must be at least 8 characters long.' });
    }

    const passwordHash = await bcrypt.hash(password, 10);
    const cleanPhone = phone ? String(phone).trim() : '';

    const newSuperAdmin = await User.create({
      fullName: fullName.trim(),
      email: email.trim().toLowerCase(),
      phone: cleanPhone,
      passwordHash,
      role: 'super_admin',
      permissions: ['SUPERADMIN_ALL'],
      status: 'active',
      lastLoginAt: new Date(),
    });

    const token = generateToken({
      userId: newSuperAdmin._id.toString(),
      email: newSuperAdmin.email,
      role: 'super_admin',
      permissions: ['SUPERADMIN_ALL'],
    });

    await recordAuditLog({
      actorId: newSuperAdmin._id.toString(),
      actorEmail: newSuperAdmin.email,
      actorRole: 'super_admin',
      action: 'INITIAL_SUPERADMIN_SETUP',
      targetResource: 'User',
      targetId: newSuperAdmin._id.toString(),
      correlationId: `initial_setup_${Date.now()}`,
    });

    return res.status(201).json({
      success: true,
      message: 'Super Administrator initialized successfully!',
      token,
      user: {
        id: newSuperAdmin._id,
        email: newSuperAdmin.email,
        fullName: newSuperAdmin.fullName,
        role: newSuperAdmin.role,
        permissions: newSuperAdmin.permissions,
      },
    });
  } catch (error: any) {
    return res.status(500).json({ success: false, error: error.message });
  } finally {
    initialSetupInProgress = false;
  }
});

/**
 * Super Admin Login: Step 1 (Request Dynamic Email & WhatsApp OTP)
 */
authRouter.post('/superadmin/request-otp', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const rawInput = (req.body.email || req.body.phone || req.body.identifier || '').trim();
    if (!rawInput) return res.status(400).json({ success: false, error: 'Registered Email address or Mobile phone number is required.' });

    const isEmail = rawInput.includes('@');
    const cleanDigits = rawInput.replace(/[^0-9]/g, '').slice(-10);

    let user: any = null;
    if (isEmail) {
      user = await User.findOne({ email: rawInput.toLowerCase(), role: { $in: PLATFORM_ROLES } });
    } else if (cleanDigits.length === 10) {
      user = await User.findOne({ phone: { $regex: new RegExp(cleanDigits + '$') }, role: { $in: PLATFORM_ROLES } });
    }

    if (!user) {
      // Fallback search across all super admins
      user = await User.findOne({
        role: { $in: PLATFORM_ROLES },
        $or: [
          { email: rawInput.toLowerCase() },
          { phone: { $regex: new RegExp(cleanDigits + '$') } },
        ]
      });
    }

    if (!user && (await User.countDocuments({ role: 'super_admin' })) === 0) {
      return res.status(403).json({
        success: false,
        code: 'SETUP_REQUIRED',
        error: 'No Super Administrator exists yet. Complete the initial setup first.',
      });
    }

    if (!user || user.status !== 'active') {
      return res.status(403).json({
        success: false,
        error: `Access Denied: '${rawInput}' has no platform or company admin login.`,
      });
    }

    if (!(await consumeOtpRequest(user._id.toString()))) {
      return res.status(429).json(TOO_MANY_ATTEMPTS);
    }

    // Generate secure dynamic 6-digit OTP
    const dynamicOtp = generateOtp();
    const otpExpiresAt = new Date(Date.now() + 10 * 60 * 1000); // 10 mins
    await User.updateOne(
      { _id: user._id },
      { $set: { otpCode: dynamicOtp, otpExpiresAt } }
    );

    // 1. Send dynamic OTP email via Gmail SMTP App Password service
    let emailSuccess = false;
    let emailErrorMsg: string | undefined;
    if (user.email) {
      try {
        const emailResult = await EmailService.sendOtpEmail(user.email, dynamicOtp, user.fullName);
        emailSuccess = emailResult.success;
        emailErrorMsg = emailResult.error;
      } catch (err: any) {
        emailErrorMsg = err.message;
      }
    }

    // 2. Send dynamic OTP via WhatsApp Web Multi-Device
    let waSuccess = false;
    const dispatchPhone = user.phone || process.env.SUPERADMIN_PHONE || '';
    try {
      // Without a saved number the code goes by email only, never to a made-up number.
      if (dispatchPhone) {
        const waResult = await WhatsAppService.sendOtpMessage(dispatchPhone, dynamicOtp, user.fullName, user.role === 'company_admin' ? 'Company admin' : 'Super admin');
        waSuccess = waResult.success;
      }
    } catch (err: any) {
      console.warn('[SuperAdmin Auth] WhatsApp OTP dispatch warning:', err.message);
    }

    const maskedEmail = user.email ? user.email.replace(/(.{2})(.*)(@.*)/, '$1***$3') : '';
    const maskedPhone = user.phone ? user.phone.replace(/(\+?\d{2,4})\d+(\d{4})/, '$1******$2') : '';

    return res.json({
      success: true,
      message: waSuccess || emailSuccess 
        ? `Dynamic OTP dispatched to ${maskedEmail || maskedPhone} (Email & WhatsApp).`
        : `Dynamic OTP generated and sent to ${maskedEmail || maskedPhone}.`,
      destinationMasked: maskedEmail || maskedPhone,
      emailDelivered: emailSuccess,
      emailError: emailErrorMsg,
      whatsappDelivered: waSuccess,
    });
  } catch (error: any) {
    return res.status(500).json({ success: false, error: error.message });
  }
});

/**
 * Super Admin Login: Step 2 (Verify Email / WhatsApp OTP)
 * Strictly verifies dynamic 6-digit OTP code against database.
 */
authRouter.post('/superadmin/verify-otp', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const rawInput = (req.body.email || req.body.phone || req.body.identifier || '').trim();
    const { otp } = req.body;
    if (!rawInput || !otp) return res.status(400).json({ success: false, error: 'Email/Phone and OTP are required' });

    const isEmail = rawInput.includes('@');
    const cleanDigits = rawInput.replace(/[^0-9]/g, '').slice(-10);

    let user: any = null;
    if (isEmail) {
      user = await User.findOne({ email: rawInput.toLowerCase(), role: { $in: PLATFORM_ROLES } });
    } else if (cleanDigits.length === 10) {
      user = await User.findOne({ phone: { $regex: new RegExp(cleanDigits + '$') }, role: { $in: PLATFORM_ROLES } });
    }

    if (!user) {
      user = await User.findOne({
        role: { $in: PLATFORM_ROLES },
        $or: [
          { email: rawInput.toLowerCase() },
          { phone: { $regex: new RegExp(cleanDigits + '$') } },
        ]
      });
    }

    if (!user || user.status !== 'active') {
      return res.status(401).json({ success: false, error: 'Invalid credentials' });
    }
    if (!(await consumeLoginAttempt(user._id.toString()))) {
      return res.status(429).json(TOO_MANY_ATTEMPTS);
    }

    // Strictly verify against user.otpCode in database or password fallback
    const cleanOtp = String(otp || '').trim();
    let authenticated = isOtpValid(user, cleanOtp);

    // Password fallback if user enters their configured password
    if (!authenticated && user.passwordHash) {
      const isPasswordMatch = await bcrypt.compare(cleanOtp, user.passwordHash);
      if (isPasswordMatch) {
        authenticated = true;
      }
    }

    if (!authenticated) {
      return res.status(401).json({ success: false, error: 'Invalid OTP code or password. Please enter the 6-digit code received or your password.' });
    }
    if (await TwoStep.stops(user, req.body, res)) return;
    await clearLoginAttempts(user._id.toString());

    const clientIp = (req.headers['x-forwarded-for'] as string)?.split(',')[0].trim() || req.socket?.remoteAddress || req.ip || '127.0.0.1';
    const userAgent = (req.headers['user-agent'] as string) || '';

    await User.updateOne(
      { _id: user._id },
      {
        $unset: { otpCode: 1, otpExpiresAt: 1 },
        $set: { lastLoginAt: new Date(), lastLoginIp: clientIp },
      }
    );

    const token = generateToken({
      userId: user._id.toString(),
      email: user.email,
      role: user.role,
      permissions: user.permissions || [],
    });

    await recordAuditLog({
      actorId: user._id.toString(),
      actorEmail: user.email,
      actorRole: user.role,
      action: user.role === 'company_admin' ? 'COMPANY_ADMIN_LOGIN' : 'SUPER_ADMIN_LOGIN',
      targetResource: 'ControlPlane',
      targetId: user._id.toString(),
      correlationId: req.correlationId || `sa_login_${Date.now()}`,
      ipAddress: clientIp,
      userAgent,
    });

    return res.json({
      success: true,
      token,
      user: {
        id: user._id,
        email: user.email,
        phone: user.phone,
        fullName: user.fullName,
        role: user.role,
        permissions: user.permissions,
        companyId: user.companyId,
        companyName: user.companyId ? (await Company.findById(user.companyId).select('name').lean())?.name : undefined,
      },
    });
  } catch (error: any) {
    return res.status(500).json({ success: false, error: error.message });
  }
});

/**
 * Public Endpoint: Get active Operator Authentication Policy (OTP vs Password)
 */
authRouter.get('/operator/policy', async (_req, res: Response) => {
  try {
    const setting = await SystemSetting.findOne({ key: 'global_config' });
    const policy = setting?.operatorAuth || {
      allowOtp: true,
      allowPassword: true,
      primaryMethod: 'OTP',
    };
    return res.json({ success: true, policy });
  } catch (error: any) {
    return res.status(500).json({ success: false, error: error.message });
  }
});

/**
 * Shared Operator OTP Lookup + Multi-Channel Dispatch Helper (WhatsApp + Email)
 */
async function dispatchOperatorOtp(inputVal: string, slug?: string) {
  const isEmail = inputVal.includes('@');
  const cleanPhoneDigits = inputVal.replace(/[^0-9]/g, '');
  const last10Digits = cleanPhoneDigits.slice(-10);

  let matchingUsers: any[] = [];
  let matchingTenants: any[] = [];

  if (isEmail) {
    matchingUsers = await User.find({
      email: inputVal.toLowerCase(),
      status: { $ne: 'suspended' },
    }).populate('tenantId');

    matchingTenants = await Tenant.find({
      'owner.email': inputVal.toLowerCase(),
      status: { $ne: 'suspended' },
    });
  } else {
    if (last10Digits.length < 10) {
      return { statusCode: 400, payload: { success: false, error: 'Please enter a valid 10-digit mobile number or email.' } };
    }

    matchingUsers = await User.find({
      phone: { $regex: new RegExp(last10Digits + '$') },
      status: { $ne: 'suspended' },
    }).populate('tenantId');

    matchingTenants = await Tenant.find({
      'owner.phone': { $regex: new RegExp(last10Digits + '$') },
      status: { $ne: 'suspended' },
    });
  }

  const isSuperAdmin = matchingUsers.some((u) => u.role === 'super_admin');
  if (isSuperAdmin) {
    matchingTenants = await Tenant.find({ status: { $ne: 'suspended' } });
  }

  for (const t of matchingTenants) {
    const existingUser = matchingUsers.find((u) => u.tenantId && ((u.tenantId as any)._id || u.tenantId).toString() === t._id.toString());
    if (!existingUser) {
      let opUser = await User.findOne({ tenantId: t._id });
      if (!opUser) {
        try {
          opUser = await User.create({
            tenantId: t._id,
            email: t.owner?.email || `admin@${t.slug}.local`,
            phone: t.owner?.phone || (last10Digits ? `+91${last10Digits}` : ''),
            fullName: t.owner?.name || t.displayName || 'Operator Admin',
            role: 'operator_admin',
            permissions: ['CUSTOMER_ALL', 'DEVICE_ALL', 'GIS_ALL', 'AI_ALL', 'TECH_ALL'],
            status: 'active',
          });
        } catch {
          opUser = await User.findOne({ tenantId: t._id });
        }
      }
      if (opUser) matchingUsers.push(opUser);
    }
  }

  if (slug && slug !== 'default') {
    matchingUsers = matchingUsers.filter((u) => {
      const t = u.tenantId as any;
      return t && t.slug && t.slug.toLowerCase() === slug.toLowerCase();
    });
  }

  if (matchingUsers.length === 0 && matchingTenants.length === 0) {
    return {
      statusCode: 404,
      payload: {
        success: false,
        error: `Identifier '${inputVal}' is not registered as an authorized operator in the database. Please verify the mobile/email or register in Super Admin > Tenants.`,
      },
    };
  }

  const tenantMap = new Map<string, any>();
  for (const u of matchingUsers) {
    if (u.tenantId && typeof u.tenantId === 'object' && (u.tenantId as any).slug) {
      tenantMap.set((u.tenantId as any)._id.toString(), u.tenantId);
    }
  }
  for (const t of matchingTenants) {
    tenantMap.set(t._id.toString(), t);
  }
  const uniqueTenants = Array.from(tenantMap.values());

  if (uniqueTenants.length > 1 && !slug) {
    return {
      statusCode: 200,
      payload: {
        success: true,
        requireTenantSelection: true,
        tenants: uniqueTenants.map((t: any) => ({
          id: t._id,
          name: t.name,
          displayName: t.displayName || t.name,
          slug: t.slug,
        })),
      },
    };
  }

  let targetTenant: any = uniqueTenants.length === 1 ? uniqueTenants[0] : null;
  if (!targetTenant) {
    if (slug && slug !== 'default') {
      targetTenant = await Tenant.findOne({ slug: slug.toLowerCase() });
    }
    if (!targetTenant) {
      targetTenant = await Tenant.findOne({ status: { $ne: 'suspended' } });
    }
  }

  if (targetTenant && targetTenant.status === 'suspended') {
    return { statusCode: 403, payload: { success: false, error: `ISP Tenant '${targetTenant.displayName}' account is suspended.` } };
  }

  let operatorUser: any = null;
  if (targetTenant) {
    const orFilters: any[] = [];
    if (last10Digits.length >= 6) {
      orFilters.push({ phone: { $regex: new RegExp(last10Digits + '$') } });
    }
    if (isEmail) {
      orFilters.push({ email: inputVal.toLowerCase() });
    }
    if (orFilters.length > 0) {
      operatorUser = await User.findOne({
        tenantId: targetTenant._id,
        $or: orFilters,
      });
    }
    if (!operatorUser) operatorUser = await User.findOne({ tenantId: targetTenant._id, role: 'operator_admin' });
    if (!operatorUser) operatorUser = await User.findOne({ tenantId: targetTenant._id });
  }
  if (!operatorUser && matchingUsers.length > 0) operatorUser = matchingUsers[0];

  if (!operatorUser) {
    return {
      statusCode: 404,
      payload: { success: false, error: `Could not locate an operator user account for '${inputVal}'.` },
    };
  }

  if (operatorUser.status !== 'active') {
    return {
      statusCode: 403,
      payload: { success: false, error: 'Operator account is suspended or inactive. Please contact your administrator.' },
    };
  }
  if (!(await consumeOtpRequest(operatorUser._id.toString()))) {
    return { statusCode: 429, payload: TOO_MANY_ATTEMPTS };
  }

  const dynamicOtp = generateOtp();
  await User.updateOne(
    { _id: operatorUser._id },
    {
      $set: {
        otpCode: dynamicOtp,
        otpExpiresAt: new Date(Date.now() + 10 * 60 * 1000),
      },
    }
  );

  const dispatchPhone = operatorUser.phone || (last10Digits ? `+91${last10Digits}` : '');
  let waDelivered = false;
  let waMessageId: string | undefined;
  try {
    if (dispatchPhone) {
      const waResult = await WhatsAppService.sendOtpMessage(
        dispatchPhone,
        dynamicOtp,
        operatorUser.fullName,
        targetTenant?.displayName || 'Primary ISP'
      );
      waDelivered = waResult.success;
      waMessageId = waResult.messageId;
    }
  } catch (waErr: any) {
    console.warn('[Operator Auth] WhatsApp dispatch warning:', waErr.message);
  }

  let emailDelivered = false;
  if (operatorUser.email) {
    try {
      const emailResult = await EmailService.sendOtpEmail(operatorUser.email, dynamicOtp, operatorUser.fullName);
      emailDelivered = emailResult.success;
    } catch (emErr: any) {
      console.warn('[Operator Auth] Email OTP dispatch warning:', emErr.message);
    }
  }

  const maskedPhone = dispatchPhone.replace(/(\+\d{2})(\d{2})(\d+)(\d{2})/, '$1 $2******$4');
  return {
    statusCode: 200,
    payload: {
      success: true,
      message: `OTP sent successfully to ${[maskedPhone, operatorUser.email].filter(Boolean).join(' and ')}`,
      destinationMasked: maskedPhone,
      emailDelivered,
      whatsappDelivered: waDelivered,
      operatorName: operatorUser.fullName,
      tenantName: targetTenant?.displayName || 'Primary ISP',
      tenantSlug: targetTenant?.slug || 'default',
      messageId: waMessageId,
    },
  };
}

/**
 * Operator WhatsApp OTP Login: Step 1 (Request WhatsApp OTP)
 */
authRouter.post('/operator/request-otp', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const setting = await SystemSetting.findOne({ key: 'global_config' });
    if (setting?.operatorAuth?.allowOtp === false) {
      return res.status(403).json({
        success: false,
        error: 'WhatsApp OTP verification has been disabled by Super Administrator. Please sign in using your password.',
      });
    }

    const { phone, email, slug } = req.body;
    const inputVal = (phone || email || '').trim();
    if (!inputVal) {
      return res.status(400).json({ success: false, error: 'Mobile phone number or email is required.' });
    }

    const result = await dispatchOperatorOtp(inputVal, slug);
    return res.status(result.statusCode).json(result.payload);
  } catch (error: any) {
    return res.status(500).json({ success: false, error: error.message });
  }
});

/**
 * Operator Forgot / Reset Password via OTP: Step 1 (Send Reset OTP)
 */
authRouter.post('/operator/forgot-password', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { phone, email, slug } = req.body;
    const inputVal = (phone || email || '').trim();
    if (!inputVal) {
      return res.status(400).json({ success: false, error: 'Mobile phone number or email is required.' });
    }
    const result = await dispatchOperatorOtp(inputVal, slug);
    return res.status(result.statusCode).json(result.payload);
  } catch (error: any) {
    return res.status(500).json({ success: false, error: error.message });
  }
});

/**
 * Operator Reset Password via OTP: Step 2 (Verify OTP & Update Password)
 */
authRouter.post('/operator/reset-password', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { phone, email, slug, otp, newPassword } = req.body || {};
    const inputVal = String(phone || email || '').trim();
    if (!inputVal || !otp || !newPassword) {
      return res.status(400).json({ success: false, error: 'Phone/email, 6-digit OTP, and new password are required.' });
    }
    if (String(newPassword).length < 8) {
      return res.status(400).json({ success: false, error: 'New password must be at least 8 characters long.' });
    }

    const isEmail = inputVal.includes('@');
    const last10Digits = inputVal.replace(/[^0-9]/g, '').slice(-10);
    const users = isEmail
      ? await User.find({ email: inputVal.toLowerCase() }).populate('tenantId')
      : await User.find({ phone: { $regex: new RegExp(last10Digits + '$') } }).populate('tenantId');

    let operatorUser: any = null;
    if (slug && slug !== 'default') {
      operatorUser = users.find((u: any) => u.tenantId?.slug?.toLowerCase() === String(slug).toLowerCase());
    }
    if (!operatorUser) operatorUser = users[0];

    if (!operatorUser) {
      return res.status(404).json({ success: false, error: 'Operator account not found.' });
    }

    const cleanOtp = String(otp).trim();
    if (operatorUser.status !== 'active') {
      return res.status(403).json({ success: false, error: 'Operator account is suspended or inactive.' });
    }
    if (!(await consumeLoginAttempt(operatorUser._id.toString()))) {
      return res.status(429).json(TOO_MANY_ATTEMPTS);
    }
    if (!isOtpValid(operatorUser, cleanOtp)) {
      return res.status(401).json({ success: false, error: 'Invalid or expired OTP code. Please check WhatsApp/Email and try again.' });
    }
    await clearLoginAttempts(operatorUser._id.toString());

    operatorUser.passwordHash = await bcrypt.hash(String(newPassword), 10);
    operatorUser.otpCode = undefined;
    operatorUser.otpExpiresAt = undefined;
    operatorUser.updatedAt = new Date();
    await operatorUser.save();

    await recordAuditLog({
      tenantId: (operatorUser.tenantId as any)?._id || operatorUser.tenantId,
      actorId: operatorUser._id.toString(),
      actorEmail: operatorUser.email,
      actorRole: operatorUser.role,
      action: 'OPERATOR_PASSWORD_RESET',
      targetResource: 'User',
      targetId: operatorUser._id.toString(),
      correlationId: req.correlationId || `op_pwd_reset_${Date.now()}`,
    });

    return res.json({
      success: true,
      message: 'Password reset successfully. You can now sign in with your new password.',
    });
  } catch (error: any) {
    return res.status(500).json({ success: false, error: error.message });
  }
});

/**
 * Operator WhatsApp OTP Login: Step 2 (Verify WhatsApp OTP)
 */
authRouter.post('/operator/verify-otp', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { phone, slug, otp } = req.body;

    if (!phone || !otp) {
      return res.status(400).json({ success: false, error: 'Mobile number/email and OTP are required' });
    }

    const inputVal = phone.trim();
    const isEmail = inputVal.includes('@');
    const cleanPhoneDigits = inputVal.replace(/[^0-9]/g, '');
    const last10Digits = cleanPhoneDigits.slice(-10);

    let users: any[] = [];
    if (isEmail) {
      users = await User.find({
        email: inputVal.toLowerCase(),
      }).populate('tenantId');
    } else {
      users = await User.find({
        phone: { $regex: new RegExp(last10Digits + '$') },
      }).populate('tenantId');
    }

    let operatorUser: any = null;

    if (slug && slug !== 'default') {
      operatorUser = users.find((u: any) => u.tenantId && u.tenantId.slug && u.tenantId.slug.toLowerCase() === slug.toLowerCase());
    } else {
      operatorUser = users[0];
    }

    if (!operatorUser) {
      operatorUser = users[0];
    }

    if (!operatorUser) {
      return res.status(404).json({ success: false, error: 'No operator user found matching this account' });
    }

    const cleanOtp = String(otp).trim();
    if (operatorUser.status !== 'active') {
      return res.status(403).json({ success: false, error: 'Operator account is suspended or inactive.' });
    }
    if (!(await consumeLoginAttempt(operatorUser._id.toString()))) {
      return res.status(429).json(TOO_MANY_ATTEMPTS);
    }
    let authenticated = isOtpValid(operatorUser, cleanOtp);

    // The same box also accepts the account password, unless the super admin turned passwords off
    const policy = await SystemSetting.findOne({ key: 'global_config' }).select('operatorAuth').lean();
    if (!authenticated && operatorUser.passwordHash && policy?.operatorAuth?.allowPassword !== false) {
      try {
        const isPassMatch = await bcrypt.compare(cleanOtp, operatorUser.passwordHash);
        if (isPassMatch) {
          authenticated = true;
        }
      } catch {}
    }

    if (!authenticated) {
      return res.status(401).json({ success: false, error: 'Invalid WhatsApp OTP or login password. Please enter the dynamic 6-digit code or your account password.' });
    }
    if (await TwoStep.stops(operatorUser, req.body, res)) return;

    await clearLoginAttempts(operatorUser._id.toString());

    const clientIp = (req.headers['x-forwarded-for'] as string)?.split(',')[0].trim() || req.socket?.remoteAddress || req.ip || '127.0.0.1';
    const userAgent = (req.headers['user-agent'] as string) || '';

    // Clear OTP and record login atomically (avoids VersionError / schema hook 500s)
    await User.updateOne(
      { _id: operatorUser._id },
      {
        $unset: { otpCode: 1, otpExpiresAt: 1 },
        $set: { lastLoginAt: new Date(), lastLoginIp: clientIp },
      }
    );

    // Resolve active tenant strictly from user profile or verified tenant slug
    let activeTenant: any = operatorUser.tenantId;
    if (!activeTenant || typeof activeTenant !== 'object' || !activeTenant._id) {
      if (slug && slug !== 'default') {
        activeTenant = await Tenant.findOne({ slug: slug.toLowerCase() });
      } else if (operatorUser.tenantId) {
        activeTenant = await Tenant.findById(operatorUser.tenantId);
      }
    }

    if (!activeTenant || !activeTenant._id) {
      return res.status(403).json({
        success: false,
        error: 'Forbidden: Operator user account has no valid tenant assigned.',
      });
    }

    const token = generateToken({
      userId: operatorUser._id.toString(),
      email: operatorUser.email,
      role: operatorUser.role || 'operator_admin',
      tenantId: activeTenant._id.toString(),
      permissions: operatorUser.permissions || ['CUSTOMER_ALL', 'DEVICE_ALL', 'GIS_ALL', 'AI_ALL', 'TECH_ALL'],
    });

    await recordAuditLog({
      tenantId: activeTenant?._id,
      actorId: operatorUser._id.toString(),
      actorEmail: operatorUser.email,
      actorRole: operatorUser.role,
      action: 'OPERATOR_WHATSAPP_LOGIN',
      targetResource: 'Tenant',
      targetId: activeTenant ? activeTenant._id.toString() : 'primary',
      correlationId: req.correlationId || `op_wa_login_${Date.now()}`,
      ipAddress: clientIp,
      userAgent,
    });

    return res.json({
      success: true,
      token,
      tenant: activeTenant
        ? {
            id: activeTenant._id,
            name: activeTenant.name,
            displayName: activeTenant.displayName,
            slug: activeTenant.slug,
            branding: activeTenant.branding,
            plan: activeTenant.plan,
          }
        : {
            id: 'primary',
            name: 'Primary ISP',
            displayName: 'Primary ISP NOC',
            slug: 'default',
          },
      user: {
        id: operatorUser._id,
        email: operatorUser.email,
        phone: operatorUser.phone,
        fullName: operatorUser.fullName,
        role: operatorUser.role,
        permissions: operatorUser.permissions,
      },
    });
  } catch (error: any) {
    return res.status(500).json({ success: false, error: error.message });
  }
});

/**
 * Operator Login (Password Entry)
 */
authRouter.post('/operator/login', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const setting = await SystemSetting.findOne({ key: 'global_config' });
    if (setting?.operatorAuth?.allowPassword === false) {
      return res.status(403).json({
        success: false,
        error: 'Password login has been disabled by Super Administrator. Please sign in using WhatsApp OTP verification.',
      });
    }

    const { email, password, slug, phone } = req.body;
    const identifier = (email || phone || '').trim();
    if (!identifier || !password) {
      return res.status(400).json({ success: false, error: 'Email or phone and password are required for operator login.' });
    }

    const isEmail = identifier.includes('@');
    const last10 = identifier.replace(/[^0-9]/g, '').slice(-10);
    const staffQuery: any = { role: { $nin: ['customer', 'super_admin'] } };
    if (!isEmail && last10.length === 10) {
      staffQuery.$or = [{ phone: { $regex: new RegExp(last10 + '$') } }, { email: identifier.toLowerCase() }];
    } else {
      staffQuery.email = identifier.toLowerCase();
    }

    const tenantSlug = String(slug || req.headers['x-tenant-slug'] || '').trim().toLowerCase();
    let tenant: any = null;
    if (tenantSlug) {
      tenant = await Tenant.findOne({ slug: tenantSlug });
      if (!tenant) {
        return res.status(404).json({ success: false, error: `ISP '${tenantSlug}' was not found. Check the ISP code.` });
      }
    } else {
      // No ISP code given: work it out from the account, unless the person belongs to several ISPs.
      const tenantIds = await User.distinct('tenantId', staffQuery);
      if (tenantIds.length > 1) {
        return res.status(400).json({
          success: false,
          code: 'ISP_CODE_REQUIRED',
          error: 'This account is linked to more than one ISP. Enter the ISP code and try again.',
        });
      }
      tenant = tenantIds.length === 1 ? await Tenant.findById(tenantIds[0]) : null;
      if (!tenant) return res.status(401).json({ success: false, error: 'Invalid operator credentials.' });
    }

    if (tenant.status === 'suspended') {
      return res.status(403).json({ success: false, error: 'Tenant account is suspended.' });
    }

    const user = await User.findOne({ ...staffQuery, tenantId: tenant._id });

    if (!user) {
      return res.status(401).json({ success: false, error: 'Invalid operator credentials.' });
    }

    if (user.status !== 'active') {
      return res.status(403).json({ success: false, error: 'Operator account is suspended or inactive.' });
    }

    if (!(await consumeLoginAttempt(user._id.toString()))) {
      return res.status(429).json(TOO_MANY_ATTEMPTS);
    }
    if (!user.passwordHash) {
      return res.status(401).json({
        success: false,
        code: 'PASSWORD_NOT_SET',
        error: 'No password is set for this account. Sign in with OTP, or use "Forgot password" to set one.',
      });
    }
    if (!(await bcrypt.compare(String(password), user.passwordHash))) {
      return res.status(401).json({ success: false, error: 'Invalid operator credentials.' });
    }
    if (await TwoStep.stops(user, req.body, res)) return;
    await clearLoginAttempts(user._id.toString());

    const token = generateToken({
      userId: user._id.toString(),
      email: user.email,
      role: user.role,
      tenantId: tenant._id.toString(),
      permissions: user.permissions,
    });

    await User.updateOne(
      { _id: user._id },
      {
        $set: {
          lastLoginAt: new Date(),
          ...(user.passwordHash ? { passwordHash: user.passwordHash } : {}),
        },
      }
    );

    await recordAuditLog({
      tenantId: tenant._id,
      actorId: user._id.toString(),
      actorEmail: user.email,
      actorRole: user.role,
      action: 'OPERATOR_LOGIN',
      targetResource: 'Tenant',
      targetId: tenant._id.toString(),
      correlationId: req.correlationId || `op_login_${Date.now()}`,
    });

    return res.json({
      success: true,
      token,
      tenant: {
        id: tenant._id,
        name: tenant.name,
        displayName: tenant.displayName,
        slug: tenant.slug,
        branding: tenant.branding,
        plan: tenant.plan,
      },
      user: {
        id: user._id,
        email: user.email,
        phone: user.phone,
        fullName: user.fullName,
        role: user.role,
        permissions: user.permissions,
      },
    });
  } catch (error: any) {
    return res.status(500).json({ success: false, error: error.message });
  }
});

/**
 * Technician WhatsApp OTP Login Request
 */
authRouter.post('/technician/request-otp', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { phone, tenantSlug, slug } = req.body;
    const requestedSlug = String(tenantSlug || slug || req.headers['x-tenant-slug'] || '').trim().toLowerCase();
    if (!phone || !requestedSlug) {
      return res.status(400).json({
        success: false,
        error: 'ISP tenant slug and registered technician mobile number are required.',
      });
    }

    const tenant = await Tenant.findOne({ slug: requestedSlug });
    if (!tenant || tenant.status === 'suspended') {
      return res.status(404).json({ success: false, error: 'Active ISP tenant not found.' });
    }

    const cleanDigits = String(phone).replace(/[^0-9]/g, '').slice(-10);
    if (cleanDigits.length < 10) {
      return res.status(400).json({ success: false, error: 'Please enter a valid 10-digit mobile number.' });
    }

    const techUser = await User.findOne({
      tenantId: tenant._id,
      role: 'technician',
      phone: { $regex: new RegExp(`${cleanDigits}$`) },
    });

    if (!techUser || techUser.status !== 'active') {
      return res.status(401).json({ success: false, error: 'No active technician account matches this phone number.' });
    }

    if (!(await consumeOtpRequest(techUser._id.toString()))) {
      return res.status(429).json(TOO_MANY_ATTEMPTS);
    }
    const otpCode = generateOtp();
    techUser.otpCode = otpCode;
    techUser.otpExpiresAt = new Date(Date.now() + 10 * 60 * 1000);
    await techUser.save();

    const waResult = await WhatsAppService.sendOtpMessage(
      techUser.phone || `+91${cleanDigits}`,
      otpCode,
      techUser.fullName || 'Technician',
      tenant.displayName || 'ISP'
    );
    return res.json({
      success: waResult.success,
      deliveredVia: 'whatsapp',
      messageId: waResult.messageId,
      message: waResult.success
        ? 'Verification OTP sent to your registered technician WhatsApp number.'
        : 'WhatsApp session unavailable to deliver OTP.',
    });
  } catch (error: any) {
    return res.status(500).json({ success: false, error: error.message });
  }
});

/**
 * Technician Mobile Web Login
 */
authRouter.post('/technician/login', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { phone, password, otp, tenantSlug, slug } = req.body;
    const requestedSlug = String(tenantSlug || slug || req.headers['x-tenant-slug'] || '').trim().toLowerCase();
    if (!phone || !requestedSlug) {
      return res.status(400).json({
        success: false,
        error: 'ISP tenant slug and registered technician mobile number are required.',
      });
    }

    if (!password && !otp) {
      return res.status(400).json({
        success: false,
        error: 'Technician password or WhatsApp OTP is required for login.',
      });
    }

    const tenant = await Tenant.findOne({ slug: requestedSlug });
    if (!tenant) return res.status(404).json({ success: false, error: 'Tenant not found.' });
    if (tenant.status === 'suspended') {
      return res.status(403).json({ success: false, error: 'Tenant account is suspended.' });
    }

    const cleanDigits = String(phone).replace(/[^0-9]/g, '').slice(-10);
    if (cleanDigits.length < 10) {
      return res.status(400).json({ success: false, error: 'Please enter a valid 10-digit mobile number.' });
    }

    const techUser = await User.findOne({
      tenantId: tenant._id,
      role: 'technician',
      phone: { $regex: new RegExp(`${cleanDigits}$`) },
    });

    if (!techUser) {
      return res.status(401).json({ success: false, error: 'No authorized technician found matching this phone number.' });
    }

    if (techUser.status !== 'active') {
      return res.status(403).json({ success: false, error: 'Technician account is inactive or suspended.' });
    }
    if (!(await consumeLoginAttempt(techUser._id.toString()))) {
      return res.status(429).json(TOO_MANY_ATTEMPTS);
    }

    if (otp) {
      if (!isOtpValid(techUser, otp)) {
        return res.status(401).json({ success: false, error: 'Invalid or expired technician verification OTP.' });
      }
      techUser.otpCode = undefined;
      techUser.otpExpiresAt = undefined;
    } else {
      if (!techUser.passwordHash) {
        return res.status(401).json({
          success: false,
          error: 'Technician password is not configured. Please sign in using WhatsApp OTP or ask your operator administrator to set a password.',
        });
      }
      const isMatch = await bcrypt.compare(String(password), techUser.passwordHash);
      if (!isMatch) {
        return res.status(401).json({ success: false, error: 'Invalid technician credentials.' });
      }
    }
    if (await TwoStep.stops(techUser, req.body, res)) return;

    const token = generateToken({
      userId: techUser._id.toString(),
      email: techUser.email,
      role: techUser.role,
      tenantId: tenant._id.toString(),
      permissions: techUser.permissions,
    });

    await clearLoginAttempts(techUser._id.toString());
    await User.updateOne(
      { _id: techUser._id },
      {
        $set: { lastLoginAt: new Date() },
        ...(otp ? { $unset: { otpCode: 1, otpExpiresAt: 1 } } : {}),
      }
    );

    return res.json({
      success: true,
      token,
      tenant: {
        id: tenant._id,
        displayName: tenant.displayName,
        branding: tenant.branding,
      },
      user: {
        id: techUser._id,
        fullName: techUser.fullName,
        phone: techUser.phone,
        role: techUser.role,
      },
    });
  } catch (error: any) {
    return res.status(500).json({ success: false, error: error.message });
  }
});

async function resolveCustomerAndTenant(identifier: string, explicitTenantSlug?: string) {
  const escaped = identifier.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  // Only a full mobile number may match by phone, so an account number never matches someone's last digits.
  const cleanDigits = /^\+?[\d\s-]+$/.test(identifier) ? identifier.replace(/[^0-9]/g, '').slice(-10) : '';
  const custQuery = {
    $or: [
      { accountNumber: new RegExp(`^${escaped}$`, 'i') },
      { serviceId: new RegExp(`^${escaped}$`, 'i') },
      ...(cleanDigits.length === 10 ? [{ phone: new RegExp(cleanDigits + '$') }] : []),
      { email: identifier.toLowerCase() },
      { 'wanConfig.pppoeUsername': new RegExp(`^${escaped}$`, 'i') },
    ],
  };

  let tenant: any = null;
  let customer: any = null;

  const cleanSlug = explicitTenantSlug && !['default', 'auto'].includes(explicitTenantSlug.toLowerCase())
    ? explicitTenantSlug.trim().toLowerCase()
    : '';

  if (cleanSlug) {
    tenant = await Tenant.findOne({ slug: cleanSlug });
    if (tenant) {
      customer = await Customer.findOne({ tenantId: tenant._id, ...custQuery });
    }
  }

  // Fallback across tenants if tenantSlug was omitted or defaulted to 'apex'
  if (!customer && (!cleanSlug || cleanSlug === 'apex')) {
    customer = await Customer.findOne(custQuery).sort({ createdAt: -1 });
    if (customer?.tenantId) {
      tenant = await Tenant.findById(customer.tenantId);
    }
  }

  if (!tenant) {
    tenant = (cleanSlug ? await Tenant.findOne({ slug: cleanSlug }) : null) || (await Tenant.findOne());
  }

  return { tenant, customer };
}

/**
 * Portal login for a subscriber. Only ever matches role "customer": a subscriber record that shares
 * an email or phone with a staff member must not sign in as that staff member.
 */
async function findOrCreateCustomerUser(tenant: any, customer: any) {
  const existing = await User.findOne({
    tenantId: tenant._id,
    role: 'customer',
    $or: [{ customerId: customer._id }, { accountNumber: customer.accountNumber }],
  });
  if (existing) return existing;

  const email = String(customer.email || '').trim().toLowerCase();
  const emailTaken = !email || Boolean(await User.exists({ tenantId: tenant._id, email }));
  return User.create({
    tenantId: tenant._id,
    email: emailTaken ? `${customer._id}@customer.isp.local` : email,
    phone: customer.phone,
    fullName: customer.fullName,
    role: 'customer',
    accountNumber: customer.accountNumber,
    customerId: customer._id,
    permissions: ['read:own_profile', 'update:own_wifi', 'read:own_invoices'],
    status: customer.status === 'suspended' ? 'suspended' : 'active',
  });
}

/**
 * Customer Self-Service OTP Dispatch (WhatsApp & Email)
 */
authRouter.post('/customer/request-otp', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { customerNumber, phone, username, tenantSlug } = req.body;
    const identifier = String(customerNumber || username || phone || '').trim();
    if (!identifier) {
      return res.status(400).json({ success: false, error: 'Customer number, email, or registered phone is required.' });
    }

    const { tenant, customer } = await resolveCustomerAndTenant(identifier, tenantSlug);
    if (!tenant) return res.status(404).json({ success: false, error: 'ISP tenant not found.' });
    if (!customer) {
      return res.status(404).json({ success: false, error: `No subscriber account found matching "${identifier}". Please check your Customer Number or phone.` });
    }

    // Generate 6-digit numeric OTP
    const otp = generateOtp();
    const expiresAt = new Date(Date.now() + 10 * 60 * 1000); // 10 minutes

    const custUser = await findOrCreateCustomerUser(tenant, customer);
    if (!(await consumeOtpRequest(custUser._id.toString()))) {
      return res.status(429).json(TOO_MANY_ATTEMPTS);
    }

    custUser.otpCode = otp;
    custUser.otpExpiresAt = expiresAt;
    custUser.accountNumber = customer.accountNumber;
    custUser.customerId = customer._id;
    await custUser.save();

    // 1. Dispatch OTP via WhatsApp if connected
    let whatsappDelivered = false;
    try {
      const waResult = await WhatsAppService.sendOtpMessage(
        customer.phone,
        otp,
        customer.fullName,
        tenant.displayName || tenant.name || 'AI ISP OS'
      );
      whatsappDelivered = Boolean(waResult?.success);
    } catch (e: any) {
      console.warn(`[CUSTOMER AUTH] WhatsApp dispatch notice: ${e.message}`);
    }

    // 2. Dispatch OTP via Email if customer has a real email address
    let emailDelivered = false;
    if (customer.email && !/@customer\.(isp\.local|ai-ispos\.com)$/i.test(customer.email)) {
      try {
        const emailResult = await EmailService.sendOtpEmail(customer.email, otp, customer.fullName);
        emailDelivered = Boolean(emailResult?.success);
      } catch (e: any) {
        console.warn(`[CUSTOMER AUTH] Email OTP dispatch notice: ${e.message}`);
      }
    }

    const maskedPhone = customer.phone.length >= 7
      ? `${customer.phone.slice(0, 3)}••••${customer.phone.slice(-4)}`
      : customer.phone;

    const channels: string[] = [];
    if (whatsappDelivered) channels.push(`WhatsApp (${maskedPhone})`);
    if (emailDelivered) channels.push(customer.email);

    const deliveryMessage = channels.length > 0
      ? `OTP sent successfully to ${channels.join(' and ')}.`
      : `OTP generated for ${maskedPhone}. (WhatsApp/SMTP gateway unavailable — check server or ask ISP support if not received.)`;

    return res.json({
      success: true,
      message: deliveryMessage,
      accountNumber: customer.accountNumber,
      destinationMasked: maskedPhone,
      whatsappDelivered,
      emailDelivered,
    });
  } catch (error: any) {
    return res.status(500).json({ success: false, error: error.message });
  }
});

/**
 * Customer Self-Service Login (Customer Number / Phone with Strict OTP or Verified Password)
 */
authRouter.post('/customer/login', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { customerNumber, phone, username, password, otp, tenantSlug } = req.body;
    const identifier = String(customerNumber || username || phone || '').trim();
    if (!identifier) {
      return res.status(400).json({ success: false, error: 'Customer Number, email, or registered phone is required.' });
    }

    if (!otp && !password) {
      return res.status(400).json({ success: false, error: 'Please enter either your 6-digit OTP or account password to sign in.' });
    }

    const { tenant, customer } = await resolveCustomerAndTenant(identifier, tenantSlug);
    if (!tenant) return res.status(404).json({ success: false, error: 'ISP tenant not found.' });

    if (!customer) {
      return res.status(401).json({ success: false, error: `No subscriber account found matching "${identifier}".` });
    }

    if (customer.status === 'churned' || (customer.status as string) === 'cancelled') {
      return res.status(403).json({ success: false, error: 'Subscriber account has been deactivated.' });
    }

    const custUser = await findOrCreateCustomerUser(tenant, customer);
    if (!(await consumeLoginAttempt(custUser._id.toString()))) {
      return res.status(429).json(TOO_MANY_ATTEMPTS);
    }

    // A. Strict OTP Verification Path (no hardcoded demo bypass)
    if (otp) {
      if (!isOtpValid(custUser, otp)) {
        return res.status(401).json({ success: false, error: 'Invalid or expired OTP. Please request a valid 6-digit OTP.' });
      }
    }
    // B. Strict Password Verification Path
    else if (password) {
      if (!custUser.passwordHash) {
        return res.status(401).json({
          success: false,
          code: 'PASSWORD_NOT_SET',
          error: 'No password has been configured for this account yet. Please sign in with OTP or click "Set / Reset Password via OTP".',
        });
      }
      const isMatch = await bcrypt.compare(password, custUser.passwordHash);
      if (!isMatch) {
        return res.status(401).json({ success: false, error: 'Incorrect password. Please check your password or sign in via OTP.' });
      }
    }

    await clearLoginAttempts(custUser._id.toString());
    await User.updateOne(
      { _id: custUser._id },
      {
        ...(otp ? { $unset: { otpCode: 1, otpExpiresAt: 1 } } : {}),
        $set: {
          lastLoginAt: new Date(),
          accountNumber: customer.accountNumber,
          customerId: customer._id,
        },
      }
    );

    const token = generateToken({
      userId: custUser._id.toString(),
      email: custUser.email,
      role: custUser.role,
      tenantId: tenant._id.toString(),
      permissions: custUser.permissions,
    });

    return res.json({
      success: true,
      token,
      tenant: {
        id: tenant._id,
        displayName: tenant.displayName,
        slug: tenant.slug,
        branding: tenant.branding,
      },
      user: {
        id: custUser._id,
        fullName: customer.fullName,
        accountNumber: customer.accountNumber,
        phone: customer.phone,
        role: custUser.role,
      },
      customer: {
        id: customer._id,
        accountNumber: customer.accountNumber,
        fullName: customer.fullName,
        phone: customer.phone,
        servicePlan: customer.servicePlan,
      },
    });
  } catch (error: any) {
    return res.status(500).json({ success: false, error: error.message });
  }
});

/**
 * Customer OTP-Verified Password Setup / Reset & Login
 */
authRouter.post('/customer/set-password', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { customerNumber, phone, username, otp, newPassword, tenantSlug } = req.body;
    const identifier = String(customerNumber || username || phone || '').trim();
    const cleanOtp = String(otp || '').trim();
    const cleanPass = String(newPassword || '');

    if (!identifier || !cleanOtp || !cleanPass) {
      return res.status(400).json({ success: false, error: 'Customer ID/phone, 6-digit OTP, and new password are required.' });
    }
    if (cleanPass.length < 8) {
      return res.status(400).json({ success: false, error: 'New password must be at least 8 characters.' });
    }

    const { tenant, customer } = await resolveCustomerAndTenant(identifier, tenantSlug);
    if (!tenant || !customer) {
      return res.status(404).json({ success: false, error: `No subscriber account found matching "${identifier}".` });
    }

    const custUser = await findOrCreateCustomerUser(tenant, customer);
    if (!(await consumeLoginAttempt(custUser._id.toString()))) {
      return res.status(429).json(TOO_MANY_ATTEMPTS);
    }
    if (!isOtpValid(custUser, cleanOtp)) {
      return res.status(401).json({ success: false, error: 'Invalid or expired OTP. Please request a fresh OTP first.' });
    }

    await User.updateOne(
      { _id: custUser._id },
      {
        $unset: { otpCode: 1, otpExpiresAt: 1 },
        $set: {
          passwordHash: await bcrypt.hash(cleanPass, 10),
          lastLoginAt: new Date(),
          accountNumber: customer.accountNumber,
          customerId: customer._id,
        },
      }
    );
    await clearLoginAttempts(custUser._id.toString());

    const token = generateToken({
      userId: custUser._id.toString(),
      email: custUser.email,
      role: custUser.role,
      tenantId: tenant._id.toString(),
      permissions: custUser.permissions,
    });

    return res.json({
      success: true,
      message: 'Account password set successfully!',
      token,
      tenant: {
        id: tenant._id,
        displayName: tenant.displayName,
        slug: tenant.slug,
        branding: tenant.branding,
      },
      user: {
        id: custUser._id,
        fullName: customer.fullName,
        accountNumber: customer.accountNumber,
        phone: customer.phone,
        role: custUser.role,
      },
      customer: {
        id: customer._id,
        accountNumber: customer.accountNumber,
        fullName: customer.fullName,
        phone: customer.phone,
        servicePlan: customer.servicePlan,
      },
    });
  } catch (error: any) {
    return res.status(500).json({ success: false, error: error.message });
  }
});

/** Second step of sign-in: a code from an authenticator app. Each person switches it on for themself. */
const twoStep = (work: (req: AuthenticatedRequest) => Promise<object>) => async (req: AuthenticatedRequest, res: Response) => {
  try {
    if (!(await consumeLoginAttempt(`two-step:${req.user!.id}`))) return res.status(429).json(TOO_MANY_ATTEMPTS);
    const result = await work(req);
    await clearLoginAttempts(`two-step:${req.user!.id}`);
    return res.json({ success: true, ...result });
  } catch (error: any) {
    return res.status(error instanceof TwoStepError ? 400 : 500).json({ success: false, error: error.message });
  }
};
authRouter.get('/two-step', authenticateToken, async (req: AuthenticatedRequest, res: Response) => {
  const user: any = await User.findById(req.user!.id).select('twoFactorEnabled twoStepRecovery').lean();
  return res.json({ success: true, on: Boolean(user?.twoFactorEnabled), recoveryLeft: user?.twoStepRecovery?.length || 0 });
});
authRouter.post('/two-step/start', authenticateToken, twoStep((req) => TwoStep.start(req.user!.id)));
authRouter.post('/two-step/confirm', authenticateToken, twoStep(async (req) => ({ recoveryCodes: await TwoStep.confirm(req.user!.id, req.body?.code) })));
authRouter.post('/two-step/off', authenticateToken, twoStep(async (req) => {
  await TwoStep.off(req.user!.id, req.body?.code);
  return {};
}));

/**
 * Get Current User Profile & Tenant Info
 */
authRouter.get('/me', authenticateToken, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const user = await User.findById(req.user?.id);
    if (!user) return res.status(404).json({ success: false, error: 'User not found' });

    let tenant = null;
    if (user.tenantId) {
      tenant = await Tenant.findById(user.tenantId);
    }

    const company = user.companyId ? await Company.findById(user.companyId).select('name status').lean() : null;

    return res.json({
      success: true,
      company: company ? { id: company._id, name: company.name } : null,
      user: {
        id: user._id,
        email: user.email,
        fullName: user.fullName,
        phone: user.phone,
        role: user.role,
        permissions: user.permissions,
        tenantId: user.tenantId,
        companyId: user.companyId,
      },
      tenant: tenant
        ? {
            id: tenant._id,
            name: tenant.name,
            displayName: tenant.displayName,
            slug: tenant.slug,
            branding: tenant.branding,
            plan: tenant.plan,
            featureEntitlements: tenant.featureEntitlements,
          }
        : null,
    });
  } catch (error: any) {
    return res.status(500).json({ success: false, error: error.message });
  }
});
