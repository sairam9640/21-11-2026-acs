import React from 'react';
import { ExternalLink } from 'lucide-react';
import { useLanguage } from '../context/LanguageContext.js';

/** Ookla does not allow its page inside another website, so the test opens in its own tab. */
export const SpeedtestWidget: React.FC<{ compact?: boolean }> = ({ compact = false }) => {
  const { lang } = useLanguage();
  const te = lang === 'te';
  return (
    <div className={compact ? '' : 'max-w-xl rounded-xl border border-slate-200 bg-white p-6 shadow-card'}>
      <p className="text-sm text-slate-600">
        {te
          ? 'రూటర్‌కి దగ్గరగా ఉండి, Wi-Fi కి కనెక్ట్ అయి, మొబైల్ డేటా ఆఫ్ చేసి టెస్ట్ చేయండి.'
          : 'Stand near the router, connect to its Wi-Fi and switch mobile data off before you test.'}
      </p>
      <a
        href="https://www.speedtest.net/"
        target="_blank"
        rel="noopener noreferrer"
        className="mt-4 inline-flex items-center gap-2 rounded-lg bg-brand-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-brand-700"
      >
        {te ? 'Ookla Speedtest తెరవండి' : 'Open Speedtest by Ookla'}
        <ExternalLink className="h-4 w-4" aria-hidden="true" />
      </a>
      <p className="mt-3 text-xs text-slate-500">{te ? 'speedtest.net కొత్త ట్యాబ్‌లో తెరుచుకుంటుంది.' : 'speedtest.net opens in a new tab.'}</p>
    </div>
  );
};
