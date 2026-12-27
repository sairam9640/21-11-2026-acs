import React, { useState } from 'react';
import { Check, Copy, Eye, EyeOff } from 'lucide-react';

/** The router's own names for Wi-Fi security, in the words shown on every phone. */
export function wifiSecurityName(raw: any): string {
  const v = String(raw || '').trim();
  if (!v) return '';
  if (/wpa3/i.test(v)) return 'WPA3-SAE';
  if (/^(wpaand11i|wpa\/?wpa2.*|wpa-wpa2.*)$/i.test(v)) return 'WPA/WPA2-PSK';
  if (/^11i$|wpa2/i.test(v)) return 'WPA2-PSK';
  if (/^(none|basic|open)$/i.test(v)) return 'Open';
  return v;
}

/** Shows the Wi-Fi password when we know it, and says plainly when the router keeps it hidden. */
export const WifiPassword: React.FC<{ password?: string | null; source?: string | null; open?: boolean; onSet: () => void }> = ({
  password,
  source,
  open,
  onSet,
}) => {
  const [visible, setVisible] = useState(false);
  const [copied, setCopied] = useState(false);
  const button = 'p-2 rounded-lg border border-slate-300 bg-white text-slate-600 hover:text-slate-900 hover:bg-slate-100 transition';

  return (
    <div className="p-3 bg-slate-50 rounded-xl border border-slate-200 flex items-center justify-between gap-3">
      <div className="min-w-0">
        <span className="text-[11px] text-slate-500 block font-medium">Wi-Fi password</span>
        {password ? (
          <>
            <span className="font-mono text-sm font-semibold text-slate-900 break-all">{visible ? password : '••••••••••'}</span>
            <span className="block text-[11px] text-slate-500 mt-0.5">
              {source === 'router' ? 'Read from the router' : 'Last password set from here. If the customer changed it on the router, it may be different.'}
            </span>
          </>
        ) : open ? (
          <span className="text-sm font-semibold text-slate-900">No password (open network)</span>
        ) : (
          <>
            <span className="text-sm font-semibold text-slate-900">Hidden by the router</span>
            <span className="block text-[11px] text-slate-500 mt-0.5">Set a new password once and it will be shown here.</span>
          </>
        )}
      </div>
      {password ? (
        <div className="flex items-center gap-1.5 shrink-0">
          <button type="button" className={button} onClick={() => setVisible(!visible)} aria-label={visible ? 'Hide password' : 'Show password'}>
            {visible ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
          </button>
          <button
            type="button"
            className={button}
            aria-label="Copy password"
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(password);
                setCopied(true);
                setTimeout(() => setCopied(false), 2000);
              } catch {
                setVisible(true);
              }
            }}
          >
            {copied ? <Check className="w-4 h-4 text-emerald-600" /> : <Copy className="w-4 h-4" />}
          </button>
        </div>
      ) : (
        !open && (
          <button type="button" className={`${button} text-xs font-semibold shrink-0`} onClick={onSet}>
            Set password
          </button>
        )
      )}
    </div>
  );
};
