import { Response } from 'express';
import QRCode from 'qrcode';
import { recordAuditLog } from '../middleware/audit.js';
import { User } from '../models/User.js';
import { hashRecovery, matchingStep, newKey, newRecoveryCodes } from '../utils/totp.js';

export class TwoStepError extends Error {}

/** Second step of staff sign-in: a code from an authenticator app, or a recovery code that works once. */
export class TwoStep {
  /** True when the code is right. Each code is used up, so one that was watched cannot be used again. */
  static async check(user: any, code: unknown): Promise<boolean> {
    const text = String(code || '').trim();
    const step = matchingStep(user.twoStepAuthKey || '', text);
    if (step !== null) {
      const used = await User.updateOne({ _id: user._id, $or: [{ twoStepLast: null }, { twoStepLast: { $lt: step } }] }, { $set: { twoStepLast: step } });
      return used.modifiedCount === 1;
    }
    if (text.replace(/[^0-9a-f]/gi, '').length !== 10) return false;
    const used = await User.updateOne({ _id: user._id, twoStepRecovery: hashRecovery(text) }, { $pull: { twoStepRecovery: hashRecovery(text) } });
    return used.modifiedCount === 1;
  }

  /** Called when the password or OTP was right. Answers the request itself and returns true when the sign-in may not go on. */
  static async stops(user: any, body: any, res: Response): Promise<boolean> {
    if (!user.twoFactorEnabled) return false;
    if (!body?.twoStepCode) {
      res.status(401).json({ success: false, code: 'TWO_STEP_NEEDED', error: 'Enter the code from your authenticator app.' });
      return true;
    }
    if (await this.check(user, body.twoStepCode)) return false;
    res.status(401).json({ success: false, code: 'TWO_STEP_WRONG', error: 'That code is not right, or it was used already. Wait for the next code and try again.' });
    return true;
  }

  static async start(userId: string) {
    const user: any = await User.findById(userId);
    if (!user || user.role === 'customer') throw new TwoStepError('This account cannot use it.');
    if (user.twoFactorEnabled) throw new TwoStepError('It is already on.');
    const key = newKey();
    await User.updateOne({ _id: user._id }, { $set: { twoStepAuthKey: key }, $unset: { twoStepLast: 1, twoStepRecovery: 1 } });
    const label = encodeURIComponent(`ISP Portal:${user.email}`);
    return { key: key.match(/.{4}/g)!.join(' '), qr: await QRCode.toDataURL(`otpauth://totp/${label}?secret=${key}&issuer=${encodeURIComponent('ISP Portal')}`, { width: 220, margin: 1 }) };
  }

  static async confirm(userId: string, code: unknown): Promise<string[]> {
    const user: any = await User.findById(userId);
    if (!user?.twoStepAuthKey || user.twoFactorEnabled) throw new TwoStepError('Start again.');
    if (!(await this.check(user, code))) throw new TwoStepError('That code is not right. Check that the time on your phone is set automatically.');
    const codes = newRecoveryCodes();
    await User.updateOne({ _id: user._id }, { $set: { twoFactorEnabled: true, twoStepRecovery: codes.map(hashRecovery) } });
    await this.note(user, user, 'TWO_STEP_LOGIN_ON');
    return codes;
  }

  static async off(userId: string, code: unknown): Promise<void> {
    const user: any = await User.findById(userId);
    if (!user?.twoFactorEnabled) return;
    if (!(await this.check(user, code))) throw new TwoStepError('That code is not right.');
    await this.clear(user, user);
  }

  /** Also used by an admin for someone who lost the phone */
  static async clear(user: any, by: any): Promise<void> {
    await User.updateOne({ _id: user._id }, { $set: { twoFactorEnabled: false }, $unset: { twoStepAuthKey: 1, twoStepLast: 1, twoStepRecovery: 1 } });
    await this.note(user, by, 'TWO_STEP_LOGIN_OFF');
  }

  private static note(user: any, by: any, action: string) {
    return recordAuditLog({
      tenantId: user.tenantId, actorId: String(by._id || by.id), actorEmail: by.email, actorRole: by.role, action, targetResource: 'User', targetId: String(user._id),
      targetIdentifier: user.email, correlationId: `two_step_${Date.now()}`,
    });
  }
}
