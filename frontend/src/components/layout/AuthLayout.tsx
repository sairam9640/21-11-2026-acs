import React from 'react';
import { Link } from 'react-router-dom';
import { AlertCircle, CheckCircle2 } from 'lucide-react';
import { BrandMark, useBrand } from '../../context/BrandContext.js';
import { useLanguage } from '../../context/LanguageContext.js';

const PORTALS = [
  { to: '/login', en: 'Operator', te: 'ఆపరేటర్' },
  { to: '/customer/login', en: 'Customer', te: 'కస్టమర్' },
  { to: '/tech/login', en: 'Technician', te: 'టెక్నీషియన్' },
  { to: '/company/login', en: 'Company', te: 'కంపెనీ' },
  { to: '/superadmin/login', en: 'Super admin', te: 'సూపర్ అడ్మిన్' },
];

export const AuthLayout: React.FC<{
  portal: string;
  title: string;
  subtitle?: string;
  error?: string | null;
  notice?: string | null;
  children: React.ReactNode;
}> = ({ portal, title, subtitle, error, notice, children }) => {
  const { lang, setLang } = useLanguage();
  const { brand, ownSite, ready } = useBrand();
  // On an operator's own web address the pages of the platform are not offered
  const portals = PORTALS.filter((p) => p.to !== portal && !(ownSite && p.to === '/superadmin/login') && !(ownSite === 'operator' && p.to === '/company/login'));
  return (
    <div className="flex min-h-screen flex-col bg-slate-50 font-sans text-slate-900">
      <header className="flex h-16 items-center justify-between px-4 sm:px-8">
        <Link to="/" className="flex items-center gap-2.5 font-semibold">
          <BrandMark className="h-8 w-8" />
          {brand?.name || (ready ? 'AI ISP OS' : '')}
        </Link>
        <button
          type="button"
          onClick={() => setLang(lang === 'te' ? 'en' : 'te')}
          className="rounded-lg px-3 py-2 text-sm text-slate-600 hover:bg-slate-100"
        >
          {lang === 'te' ? 'English' : 'తెలుగు'}
        </button>
      </header>

      <main className="flex flex-1 items-center justify-center px-4 py-8">
        <div className="w-full max-w-md">
          <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-card sm:p-8">
            <h1 className="text-2xl font-semibold">{title}</h1>
            {subtitle && <p className="mt-1.5 text-sm text-slate-500">{subtitle}</p>}
            {error && (
              <div role="alert" className="mt-5 flex items-start gap-2.5 rounded-lg border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{error}</span>
              </div>
            )}
            {notice && (
              <div role="status" className="mt-5 flex items-start gap-2.5 rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{notice}</span>
              </div>
            )}
            <div className="mt-6">{children}</div>
          </div>
          <nav className="mt-6 flex flex-wrap justify-center gap-x-5 gap-y-2 text-sm text-slate-500">
            {portals.map((p) => (
              <Link key={p.to} to={p.to} className="hover:text-brand-600">
                {lang === 'te' ? p.te : p.en}
              </Link>
            ))}
          </nav>
        </div>
      </main>
    </div>
  );
};

/** Two or three mutually exclusive choices, such as password or one-time code. */
export const ModeSwitch: React.FC<{
  value: string;
  options: Array<{ value: string; label: string }>;
  onChange: (value: string) => void;
}> = ({ value, options, onChange }) => (
  <div className="mb-6 flex rounded-lg bg-slate-100 p-1">
    {options.map((o) => (
      <button
        key={o.value}
        type="button"
        aria-pressed={value === o.value}
        onClick={() => onChange(o.value)}
        className={`flex-1 rounded-md px-3 py-2 text-sm font-medium ${
          value === o.value ? 'bg-white text-slate-900 shadow-card' : 'text-slate-500 hover:text-slate-900'
        }`}
      >
        {o.label}
      </button>
    ))}
  </div>
);
