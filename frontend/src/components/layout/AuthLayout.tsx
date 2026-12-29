import React from 'react';
import { Link } from 'react-router-dom';
import { AlertCircle, CheckCircle2 } from 'lucide-react';
import { useBrand } from '../../context/BrandContext.js';
import { useLanguage } from '../../context/LanguageContext.js';
import { ThemeButton, useTheme } from '../../context/ThemeContext.js';
import { FibreLight, type FibrePath } from '../three/FibreLight.js';
import { Logo } from './Shell.js';

const PORTALS = [
  { to: '/login', en: 'Operator', te: 'ఆపరేటర్' },
  { to: '/customer/login', en: 'Customer', te: 'కస్టమర్' },
  { to: '/tech/login', en: 'Technician', te: 'టెక్నీషియన్' },
  { to: '/company/login', en: 'Company', te: 'కంపెనీ' },
  { to: '/superadmin/login', en: 'Super admin', te: 'సూపర్ అడ్మిన్' },
];

const BEHIND: FibrePath = { path: [[-0.08, 0.2], [0.3, 0.15], [0.35, 0.95], [1.02, 0.66]], from: 0.09, to: 0.24, twist: 2.5 };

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
  const { theme } = useTheme();
  // On an operator's own web address the pages of the platform are not offered
  const portals = PORTALS.filter((p) => p.to !== portal && !(ownSite && p.to === '/superadmin/login') && !(ownSite === 'operator' && p.to === '/company/login'));
  return (
    <div className="relative flex min-h-screen flex-col overflow-hidden bg-page font-sans text-slate-900">
      <FibreLight bundle={BEHIND} count={380} strength={theme === 'dark' ? 0.24 : 0.34} />
      <header className="relative flex h-16 items-center justify-between px-4 sm:px-8">
        <Link to="/" className="flex items-center gap-2.5 font-semibold">
          <Logo />
          {brand?.name || (ready ? 'AI ISP OS' : '')}
        </Link>
        <div className="flex items-center gap-1">
        <button
          type="button"
          onClick={() => setLang(lang === 'te' ? 'en' : 'te')}
          className="rounded-lg px-3 py-2 text-sm text-slate-600 hover:bg-slate-100"
        >
          {lang === 'te' ? 'English' : 'తెలుగు'}
        </button>
        <ThemeButton />
        </div>
      </header>

      <main className="relative flex flex-1 items-center justify-center px-4 py-8">
        <div className="w-full max-w-md">
          <div className="rounded-2xl border border-slate-200 bg-white/95 p-6 shadow-elevated backdrop-blur-md sm:p-8">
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
          <nav className="mt-6 flex flex-wrap justify-center gap-x-5 gap-y-2 rounded-xl bg-page/85 px-4 py-2.5 text-sm font-medium text-slate-600 backdrop-blur">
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
