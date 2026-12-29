import crypto from 'crypto';

let madeUp = '';

/** The key that signs logins. A live server must have its own; elsewhere a new one is made at each start. */
export const serverSecret = (): string => {
  const own = (process.env.JWT_SECRET || '').trim();
  if (own) return own;
  if (process.env.NODE_ENV === 'production') throw new Error('FATAL: JWT_SECRET environment variable must be set in production!');
  if (!madeUp) {
    madeUp = crypto.randomBytes(32).toString('hex');
    if (process.env.NODE_ENV !== 'test') console.warn('[Config] JWT_SECRET is not set. Logins and saved router passwords will not survive a restart.');
  }
  return madeUp;
};
