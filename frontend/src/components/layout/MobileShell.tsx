import React from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { Wrench, MapPin, Activity, Home, Wifi, Smartphone, HelpCircle, CreditCard, LogOut } from 'lucide-react';
import { TwoStepButton } from '../settings/TwoStep.js';
import { BrandMark } from '../../context/BrandContext.js';
import { useAuth } from '../../context/AuthContext.js';
import { useLanguage } from '../../context/LanguageContext.js';
import { ThemeButton } from '../../context/ThemeContext.js';

export interface MobileShellProps {
  children: React.ReactNode;
  portalType: 'technician' | 'customer';
  title: string;
}

const TABS = {
  technician: [
    { en: 'My work', te: 'నా పని', path: '/tech/jobs', icon: Wrench },
    { en: 'Test', te: 'టెస్ట్', path: '/tech/diagnostics', icon: Activity },
    { en: 'Map', te: 'మ్యాప్', path: '/operator/gis', icon: MapPin },
  ],
  customer: [
    { en: 'Home', te: 'హోమ్', path: '/customer/home', icon: Home },
    { en: 'Wi-Fi', te: 'వైఫై', path: '/customer/wifi', icon: Wifi },
    { en: 'Devices', te: 'డివైజ్‌లు', path: '/customer/devices', icon: Smartphone },
    { en: 'Bills', te: 'బిల్లులు', path: '/customer/billing', icon: CreditCard },
    { en: 'Help', te: 'సహాయం', path: '/customer/support', icon: HelpCircle },
  ],
};

/** Frame of the customer and technician pages: made for a phone, and comfortable on a computer. */
export const MobileShell: React.FC<MobileShellProps> = ({ children, portalType, title }) => {
  const location = useLocation();
  const navigate = useNavigate();
  const { user, tenant, logout } = useAuth();
  const { lang, setLang } = useLanguage();
  const te = lang === 'te';
  const tabs = TABS[portalType];
  const active = (path: string) => location.pathname === path || location.pathname.startsWith(`${path}/`);

  return (
    <div className="min-h-screen bg-page text-slate-900">
      <header className="sticky top-0 z-30 bg-rail text-white">
        <div className="mx-auto flex max-w-3xl items-center justify-between gap-3 px-4 py-3">
          <BrandMark className="h-9 w-9 shrink-0" fallback={null} />
          <div className="min-w-0 flex-1">
            <p className="truncate text-xs text-slate-300">{tenant?.displayName || 'Internet'}</p>
            <h1 className="truncate text-base font-semibold">{title}</h1>
          </div>
          <div className="flex shrink-0 items-center gap-1">
            <button type="button" onClick={() => setLang(te ? 'en' : 'te')} className="rounded-lg px-2.5 py-2 text-sm text-slate-200 hover:bg-[#fff]/10">{te ? 'English' : 'తెలుగు'}</button>
            <ThemeButton className="text-slate-200 hover:bg-[#fff]/10" />
            {portalType === 'technician' && <TwoStepButton icon className="rounded-lg p-2.5 text-slate-200 hover:bg-[#fff]/10" />}
            <button
              type="button"
              onClick={() => {
                logout();
                navigate(portalType === 'technician' ? '/tech/login' : '/customer/login');
              }}
              className="rounded-lg p-2.5 text-slate-200 hover:bg-[#fff]/10"
              title={`${te ? 'లాగౌట్' : 'Sign out'} (${user?.fullName || ''})`}
              aria-label={te ? 'లాగౌట్' : 'Sign out'}
            >
              <LogOut className="h-4 w-4" />
            </button>
          </div>
        </div>
        <nav className="mx-auto hidden max-w-3xl gap-1 px-4 md:flex">
          {tabs.map((t) => (
            <Link key={t.path} to={t.path} className={`flex items-center gap-2 border-b-2 px-3 py-2.5 text-sm ${active(t.path) ? 'border-white font-medium text-white' : 'border-transparent text-slate-300 hover:text-white'}`}>
              <t.icon className="h-4 w-4" />{t[lang]}
            </Link>
          ))}
        </nav>
      </header>

      <main className="mx-auto max-w-3xl space-y-4 p-4 pb-24 md:pb-10">{children}</main>

      <nav className="fixed inset-x-0 bottom-0 z-40 flex border-t border-slate-200 bg-white pb-[env(safe-area-inset-bottom)] md:hidden">
        {tabs.map((t) => (
          <Link key={t.path} to={t.path} aria-current={active(t.path) ? 'page' : undefined} className={`flex flex-1 flex-col items-center gap-1 py-2 ${active(t.path) ? 'font-medium text-brand-700' : 'text-slate-600'}`}>
            <t.icon className="h-5 w-5" />
            <span className="text-2xs">{t[lang]}</span>
          </Link>
        ))}
      </nav>
    </div>
  );
};
