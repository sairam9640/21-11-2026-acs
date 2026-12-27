/**
 * Decides what really happened to a change after the router answered.
 *
 *   verified             read back from the router and it matches
 *   success              the router accepted it, but it cannot be read back (passwords are hidden by most routers)
 *   verification_failed  read back and the router has a different value
 */
import { isVlanParameter } from './wanVlan.js';

export function isSecretParameter(path: string): boolean {
  return /(?:password|passphrase|presharedkey|wpakey|wpapsk|sharedkey|wepkey)/i.test(path);
}

/** Extras a router may keep its own value for without the internet or Wi-Fi change having failed. */
export function isOptionalParameter(path: string): boolean {
  if (isVlanParameter(path) || isSecretParameter(path)) return false;
  return /\.(?:NATEnabled|MaxMTUSize|DNSServers|AddressingType|IdleDisconnectTime|LowerLayers|ACName|ServiceName|VLANPriority|802_1pMark|(?:X_.+_)?ServiceList|(?:X_.+_)?LanInterface(?:-DHCPEnable)?|(?:X_.+_)?MulticastVlan)$/i.test(
    path
  ) || /NAT\.InterfaceSetting\.\d+\.Enable$/i.test(path);
}

export function sameValue(expected: any, actual: any): boolean {
  const e = String(expected).trim();
  const a = String(actual).trim();
  if (e === a) return true;
  const bool = (s: string) => (/^(?:true|1)$/i.test(s) ? '1' : /^(?:false|0)$/i.test(s) ? '0' : s);
  if (/^(?:true|false)$/i.test(e) || /^(?:true|false)$/i.test(a)) return bool(e) === bool(a);
  if (e !== '' && a !== '' && /^-?\d+$/.test(e) && /^-?\d+$/.test(a)) return Number(e) === Number(a);
  if (e.includes(',') || a.includes(',')) {
    const list = (s: string) => s.split(',').map((x) => x.trim().replace(/\.$/, '')).filter(Boolean).sort().join(',');
    return list(e) === list(a);
  }
  return false;
}

export interface VerificationOutcome {
  status: 'verified' | 'success' | 'verification_failed';
  readBackValues: Record<string, any>;
  mismatches: string[];
  message?: string;
}

/** Returns null when this answer does not contain the parameters of the change at all. */
export function evaluateChange(
  targets: Record<string, any>,
  read: (path: string) => any,
  opts: { askedDirectly: boolean; vlanNotSent?: string }
): VerificationOutcome | null {
  const paths = Object.keys(targets || {});
  const readable = paths.filter((p) => !isSecretParameter(p));
  const readBackValues: Record<string, any> = {};
  const wrong: string[] = [];
  const extras: string[] = [];
  const missing: string[] = [];

  for (const p of readable) {
    const actual = read(p);
    if (actual === undefined || actual === null) {
      missing.push(p);
      continue;
    }
    readBackValues[p] = actual;
    if (!sameValue(targets[p], actual)) {
      const line = `${p} (expected: '${targets[p]}', received: '${actual}')`;
      (isOptionalParameter(p) ? extras : wrong).push(line);
    }
  }
  // An ordinary poll that only covers part of the change proves nothing about the rest.
  if (!opts.askedDirectly && (readable.length === 0 || missing.length > 0)) return null;

  if (opts.vlanNotSent) wrong.push(opts.vlanNotSent);
  if (wrong.length > 0) {
    return {
      status: 'verification_failed',
      readBackValues,
      mismatches: [...wrong, ...extras],
      message: `VERIFICATION_MISMATCH: ${wrong.join('; ')}`,
    };
  }
  const missingCore = missing.filter((p) => !isOptionalParameter(p));
  if (readable.length === 0 || missingCore.length > 0) {
    return {
      status: 'success',
      readBackValues,
      mismatches: extras,
      message:
        readable.length === 0
          ? 'The router accepted the change. Routers hide passwords, so it cannot be read back.'
          : `The router accepted the change but did not report back: ${missingCore.map((p) => p.split('.').slice(-1)[0]).join(', ')}.`,
    };
  }
  return {
    status: 'verified',
    readBackValues,
    mismatches: extras,
    message: extras.length > 0 ? `The router kept its own value for: ${extras.join('; ')}` : undefined,
  };
}
