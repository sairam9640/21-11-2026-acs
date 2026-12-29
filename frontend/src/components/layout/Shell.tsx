import React, { useEffect, useMemo, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { ArrowLeft, Bell, ChevronRight, Eye, LogOut, Menu, Search, X } from 'lucide-react';
import { BrandMark, useBrand } from '../../context/BrandContext.js';
import { useAuth } from '../../context/AuthContext.js';
import { useLanguage } from '../../context/LanguageContext.js';
import { ThemeButton } from '../../context/ThemeContext.js';
import { api } from '../../services/api.js';
import { canOpenOperatorPage } from '../../config/access.js';
import { COMPANY_AREAS, CUSTOMER_AREAS, OPERATOR_AREAS, SUPERADMIN_AREAS, pageMatch, type NavArea } from '../../config/navigation.js';
import { TwoStepButton } from '../settings/TwoStep.js';
import { AlarmBanner } from './AlarmBanner.js';
import { QuickSearch } from './QuickSearch.js';

export interface ShellProps {
  children: React.ReactNode;
  portalType: 'superadmin' | 'company' | 'operator' | 'customer' | 'technician';
  title: string;
  subtitle?: string;
  breadcrumbs?: Array<{ label: string; href?: string }>;
  primaryAction?: React.ReactNode;
  lastUpdated?: Date | string | null;
  cwmpOnline?: boolean | null;
}

const HOME = { company: '/company/dashboard', superadmin: '/superadmin/dashboard', operator: '/operator/dashboard', customer: '/customer/home', technician: '/tech/jobs' };
const LOGIN = { company: '/company/login', superadmin: '/superadmin/login', operator: '/operator/login', customer: '/customer/login', technician: '/tech/login' };
const ROLE_TE: Record<string, string> = {
  super_admin: 'సూపర్ అడ్మిన్', company_admin: 'కంపెనీ అడ్మిన్', operator_admin: 'ఆపరేటర్ అడ్మిన్', noc_operator: 'నెట్‌వర్క్ సిబ్బంది', support_agent: 'సపోర్ట్ సిబ్బంది',
  fiber_planner: 'ఫైబర్ ప్లానర్', accountant: 'అకౌంటెంట్', technician: 'టెక్నీషియన్', customer: 'కస్టమర్',
};

export const Shell: React.FC<ShellProps> = ({ children, portalType, title, subtitle, breadcrumbs = [], primaryAction, lastUpdated, cwmpOnline }) => {
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const { user, tenant, isImpersonating, exitImpersonation, logout } = useAuth();
  const { lang, setLang, t } = useLanguage();
  const { brand } = useBrand();
  const te = lang === 'te';
  const [menuOpen, setMenuOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [acsOn, setAcsOn] = useState<boolean | null>(typeof cwmpOnline === 'boolean' ? cwmpOnline : null);

  useEffect(() => {
    if (typeof cwmpOnline === 'boolean') {
      setAcsOn(cwmpOnline);
      return;
    }
    if (portalType !== 'operator') return;
    let gone = false;
    api
      .getCwmpStatus()
      .then((res) => !gone && res?.success && setAcsOn(res.status !== 'offline'))
      .catch(() => !gone && setAcsOn(null));
    return () => {
      gone = true;
    };
  }, [portalType, cwmpOnline]);

  useEffect(() => {
    if (portalType !== 'operator') return;
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setSearchOpen(true);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [portalType]);

  useEffect(() => setMenuOpen(false), [pathname]);

  // Only what this person's role may open
  const areas = useMemo<NavArea[]>(() => {
    if (portalType === 'superadmin') return SUPERADMIN_AREAS;
    if (portalType === 'company') return COMPANY_AREAS;
    if (portalType === 'customer') return CUSTOMER_AREAS;
    const may = (path: string) => isImpersonating || canOpenOperatorPage(user?.role, path);
    return OPERATOR_AREAS.map((area) => ({
      ...area,
      groups: area.groups.map((g) => ({ ...g, pages: g.pages.filter((p) => may(p.path)) })).filter((g) => g.pages.length > 0),
    })).filter((area) => area.groups.length > 0);
  }, [portalType, user?.role, isImpersonating]);

  const pages = useMemo(() => areas.flatMap((a) => a.groups.flatMap((g) => g.pages)), [areas]);
  const openPage = useMemo(() => {
    const best = pages.map((p) => [pageMatch(p, pathname), p] as const).sort((a, b) => b[0] - a[0])[0];
    return best && best[0] > 0 ? best[1] : undefined;
  }, [pages, pathname]);
  const openArea = areas.find((a) => a.groups.some((g) => g.pages.includes(openPage!)));
  const areaPages = openArea ? openArea.groups.reduce((n, g) => n + g.pages.length, 0) : 0;

  const signOut = () => {
    logout();
    navigate(LOGIN[portalType]);
  };
  const company = portalType === 'superadmin' ? 'AI ISP OS' : portalType === 'company' ? user?.companyName || brand?.name || 'AI ISP OS' : tenant?.displayName || tenant?.name || brand?.name || 'AI ISP OS';
  const initials = (user?.fullName || '?').split(/\s+/).map((w) => w[0]).join('').slice(0, 2).toUpperCase();
  const roleKey = user?.role || '';
  const roleName = te && ROLE_TE[roleKey] ? ROLE_TE[roleKey] : roleKey.replace(/_/g, ' ');
  const updated = lastUpdated
    ? new Date(lastUpdated).toLocaleString('en-GB', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })
    : null;
  const mayOpen = (path: string) => portalType === 'operator' && (isImpersonating || canOpenOperatorPage(user?.role, path));
  const alertsPath = portalType === 'superadmin' ? '/superadmin/incidents' : pathname.startsWith('/operator/noc') ? '/operator/noc/alerts' : '/operator/incidents';

  const pageLink = (p: (typeof pages)[number], tall = false) => (
    <Link
      key={p.path}
      to={p.path}
      aria-current={p === openPage ? 'page' : undefined}
      className={`block rounded-lg px-3 ${tall ? 'py-2.5' : 'py-[7px]'} text-sm transition-colors ${
        p === openPage ? 'bg-brand-50 font-medium text-brand-700' : 'text-slate-700 hover:bg-slate-100 hover:text-slate-900'
      }`}
    >
      {p.label[lang]}
    </Link>
  );

  const languages = (
    <div className="flex rounded-lg border border-slate-200 p-0.5" role="group" aria-label="Language">
      {(['en', 'te'] as const).map((code) => (
        <button
          key={code}
          type="button"
          onClick={() => setLang(code)}
          aria-pressed={lang === code}
          className={`rounded-md px-2 py-1 text-xs font-medium ${lang === code ? 'bg-brand-600 text-white' : 'text-slate-500 hover:text-slate-900'}`}
        >
          {code === 'en' ? 'EN' : 'తెలుగు'}
        </button>
      ))}
    </div>
  );

  return (
    <div className="flex h-[100dvh] flex-col overflow-hidden bg-page font-sans text-slate-900">
      {isImpersonating && (
        <div className="z-50 flex shrink-0 items-center justify-between gap-3 bg-amber-400 px-4 py-1.5 text-xs text-[#071026]">
          <span className="flex min-w-0 items-center gap-2">
            <Eye className="h-4 w-4 shrink-0" />
            <span className="truncate">
              {te ? 'మీరు ఇప్పుడు చూస్తున్న ఆపరేటర్: ' : 'You are working inside this operator: '}
              <strong>{tenant?.displayName || tenant?.slug}</strong>
            </span>
          </span>
          <button
            type="button"
            onClick={() => {
              exitImpersonation();
              navigate(user?.role === 'company_admin' ? '/company/operators' : '/superadmin/tenants');
            }}
            className="flex shrink-0 items-center gap-1.5 rounded-md bg-slate-950 px-2.5 py-1 font-medium text-white"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            {te ? 'తిరిగి వెళ్ళండి' : 'Go back'}
          </button>
        </div>
      )}

      <div className="flex min-h-0 flex-1">
        {/* Areas */}
        <nav aria-label={te ? 'విభాగాలు' : 'Areas'} className="hidden w-[84px] shrink-0 flex-col bg-rail lg:flex">
          <Link to={HOME[portalType]} className="flex h-14 shrink-0 items-center justify-center" title={company}>
            <Logo />
          </Link>
          <div className="flex-1 space-y-0.5 overflow-y-auto px-1.5 py-1 [scrollbar-width:none]">
            {areas.map((area) => {
              const on = area === openArea;
              return (
                <Link
                  key={area.id}
                  to={area.groups[0].pages[0].path}
                  aria-current={on ? 'true' : undefined}
                  className={`flex flex-col items-center gap-1 rounded-lg px-0 py-2 text-center text-2xs leading-tight transition-colors ${
                    on ? 'bg-[#fff]/[0.13] font-medium text-white' : 'text-slate-300 hover:bg-[#fff]/[0.07] hover:text-white'
                  }`}
                >
                  <area.icon className="h-5 w-5" />
                  <span className="max-w-full break-words">{area.label[lang]}</span>
                </Link>
              );
            })}
          </div>
        </nav>

        {/* Pages of the open area */}
        {openArea && areaPages > 1 && (
          <aside className="hidden w-[216px] shrink-0 flex-col border-r border-slate-200 bg-white lg:flex">
            <p className="flex h-14 shrink-0 items-center border-b border-slate-200 px-5 text-base font-semibold">{openArea.label[lang]}</p>
            <div className="flex-1 overflow-y-auto px-2 py-3">
              {openArea.groups.map((g, i) => (
                <div key={i} className={i > 0 ? 'mt-4' : ''}>
                  {g.title && <p className="px-3 pb-1 text-xs text-slate-500">{g.title[lang]}</p>}
                  <div className="space-y-0.5">{g.pages.map((p) => pageLink(p))}</div>
                </div>
              ))}
            </div>
          </aside>
        )}

        {/* Phone and tablet menu: everything in one list */}
        {menuOpen && (
          <div className="fixed inset-0 z-50 flex lg:hidden">
            <aside className="flex h-full w-[86%] max-w-sm flex-col bg-white shadow-elevated">
              <div className="flex h-14 shrink-0 items-center justify-between bg-rail px-4 text-white">
                <span className="flex min-w-0 items-center gap-2.5">
                  <Logo />
                  <span className="truncate text-sm font-semibold">{company}</span>
                </span>
                <button type="button" onClick={() => setMenuOpen(false)} aria-label={te ? 'మెనూ మూసేయండి' : 'Close menu'} className="rounded-md p-1.5 hover:bg-[#fff]/10">
                  <X className="h-5 w-5" />
                </button>
              </div>
              <div className="flex-1 overflow-y-auto p-3">
                {areas.map((area) => (
                  <div key={area.id} className="mb-3">
                    <p className="flex items-center gap-2 px-3 py-1.5 text-xs font-medium text-slate-500">
                      <area.icon className="h-4 w-4" />
                      {area.label[lang]}
                    </p>
                    {area.groups.flatMap((g) => g.pages).map((p) => pageLink(p, true))}
                  </div>
                ))}
              </div>
              <div className="flex shrink-0 items-center justify-between border-t border-slate-200 p-3">
                {languages}
                <button type="button" onClick={signOut} className="flex items-center gap-2 rounded-lg px-3 py-2 text-sm text-slate-700 hover:bg-slate-100">
                  <LogOut className="h-4 w-4" />
                  {t('signOut')}
                </button>
              </div>
            </aside>
            <button type="button" aria-label={te ? 'మెనూ మూసేయండి' : 'Close menu'} onClick={() => setMenuOpen(false)} className="flex-1 bg-ink-950/45" />
          </div>
        )}

        <div className="flex min-w-0 flex-1 flex-col">
          <header className="flex h-14 shrink-0 items-center gap-2.5 border-b border-slate-200 bg-white px-3 sm:px-5">
            <button
              type="button"
              onClick={() => setMenuOpen(true)}
              aria-label={te ? 'మెనూ' : 'Menu'}
              className="rounded-lg p-2 text-slate-700 hover:bg-slate-100 lg:hidden"
            >
              <Menu className="h-5 w-5" />
            </button>
            {portalType === 'operator' ? (
              <button
                type="button"
                onClick={() => setSearchOpen(true)}
                className="flex min-w-0 max-w-md flex-1 items-center gap-2.5 rounded-lg border border-slate-200 bg-slate-50 px-3 py-[7px] text-left text-sm text-slate-500 hover:border-slate-300"
              >
                <Search className="h-4 w-4 shrink-0" />
                <span className="truncate">{te ? 'కస్టమర్, రూటర్ లేదా పేజీ వెతకండి' : 'Find a customer, router or page'}</span>
                <kbd className="ml-auto hidden shrink-0 rounded border border-slate-200 bg-white px-1.5 text-2xs text-slate-500 md:block">Ctrl K</kbd>
              </button>
            ) : (
              <p className="min-w-0 flex-1 truncate text-sm font-semibold">{company}</p>
            )}

            <div className="ml-auto flex shrink-0 items-center gap-2.5">
              {portalType === 'operator' && mayOpen('/operator/tr069/overview') && (
                <Link
                  to="/operator/tr069/overview"
                  title={acsOn === false ? 'ACS off' : 'ACS on'}
                  className="hidden items-center gap-2 rounded-lg px-2 py-1.5 text-xs text-slate-600 hover:bg-slate-100 md:flex"
                >
                  <span className={`h-2 w-2 rounded-full ${acsOn === null ? 'bg-slate-300' : acsOn ? 'bg-emerald-500' : 'bg-rose-500'}`} />
                  {te ? (acsOn === false ? 'ACS ఆగింది' : 'ACS పనిచేస్తోంది') : acsOn === false ? 'ACS off' : 'ACS on'}
                </Link>
              )}
              <div className="hidden sm:block">{languages}</div>
              <ThemeButton />
              {(portalType === 'superadmin' || mayOpen(alertsPath)) && (
                <Link to={alertsPath} title={te ? 'హెచ్చరికలు' : 'Alerts'} aria-label={te ? 'హెచ్చరికలు' : 'Alerts'} className="rounded-lg p-2 text-slate-600 hover:bg-slate-100">
                  <Bell className="h-[18px] w-[18px]" />
                </Link>
              )}
              <Account
                name={user?.fullName || ''}
                initials={initials}
                role={roleName}
                company={company}
                settings={
                  portalType === 'superadmin'
                    ? { path: '/superadmin/settings', label: te ? 'సెట్టింగ్స్' : 'Settings' }
                    : mayOpen('/operator/settings')
                    ? { path: '/operator/settings', label: te ? 'సెట్టింగ్స్' : 'Settings' }
                    : undefined
                }
                signOutLabel={t('signOut')}
                onSignOut={signOut}
              />
            </div>
          </header>

          <main className="flex-1 overflow-y-auto">
            <div className="mx-auto max-w-[1480px] px-4 pb-10 pt-4 sm:px-6 sm:pt-5">
              <div className="mb-5 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
                <div className="min-w-0">
                  {breadcrumbs.length > 1 && (
                    <div className="mb-1 flex flex-wrap items-center gap-1 text-xs text-slate-500">
                      {breadcrumbs.slice(0, -1).map((b, i) => (
                        <React.Fragment key={i}>
                          {i > 0 && <ChevronRight className="h-3.5 w-3.5 text-slate-400" />}
                          {b.href ? (
                            <Link to={b.href} className="hover:text-brand-600">
                              {b.label}
                            </Link>
                          ) : (
                            <span>{b.label}</span>
                          )}
                        </React.Fragment>
                      ))}
                    </div>
                  )}
                  <h1 className="text-xl font-semibold leading-snug">{title}</h1>
                  {(subtitle || updated) && (
                    <p className="mt-0.5 text-sm text-slate-500">
                      {[subtitle, updated && (te ? `తాజా సమాచారం: ${updated}` : `Updated ${updated}`)].filter(Boolean).join(' · ')}
                    </p>
                  )}
                </div>
                {primaryAction && <div className="flex flex-wrap items-center gap-2">{primaryAction}</div>}
              </div>
              {portalType === 'operator' && <AlarmBanner />}
              <div className="space-y-5">{children}</div>
            </div>
          </main>
        </div>
      </div>
      <QuickSearch
        open={searchOpen}
        onClose={() => setSearchOpen(false)}
        pages={pages}
        lang={lang}
        canCustomers={mayOpen('/operator/customers')}
        canRouters={mayOpen('/operator/devices')}
      />
    </div>
  );
};

/** The operator's or company's logo; without one, a light pulse on a fibre strand */
export const Logo: React.FC<{ className?: string }> = ({ className = 'h-8 w-8' }) => <BrandMark className={className} fallback={<Pulse className={className} />} />;

const Pulse: React.FC<{ className: string }> = ({ className }) => (
  <svg viewBox="0 0 32 32" className={className} aria-hidden="true">
    <rect width="32" height="32" rx="8" fill="#2f68ee" />
    <path d="M6 20c4.5 0 5-8.5 10-8.5S21.500 20 26 20" fill="none" stroke="#fff" strokeWidth="2.6" strokeLinecap="round" />
    <circle cx="16" cy="11.500" r="3" fill="#fff" />
  </svg>
);

const Account: React.FC<{
  name: string;
  initials: string;
  role: string;
  company: string;
  settings?: { path: string; label: string };
  signOutLabel: string;
  onSignOut: () => void;
}> = ({ name, initials, role, company, settings, signOutLabel, onSignOut }) => {
  const [open, setOpen] = useState(false);
  return (
    <div className="relative" onBlur={(e) => !e.currentTarget.contains(e.relatedTarget as Node) && setOpen(false)}>
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        aria-label={name || 'Account'}
        className="flex h-8 w-8 items-center justify-center rounded-full bg-ink-800 text-2xs font-semibold text-white"
      >
        {initials}
      </button>
      {open && (
        <div className="absolute right-0 top-11 z-40 w-60 rounded-xl border border-slate-200 bg-white p-1.5 shadow-elevated">
          <div className="border-b border-slate-100 px-3 pb-2.5 pt-2">
            <p className="truncate text-sm font-medium">{name}</p>
            <p className="truncate text-xs capitalize text-slate-500">{role}</p>
            <p className="mt-1 truncate text-xs text-slate-500">{company}</p>
          </div>
          {settings && (
            <Link to={settings.path} className="mt-1 block rounded-lg px-3 py-2 text-sm text-slate-700 hover:bg-slate-100">
              {settings.label}
            </Link>
          )}
          <TwoStepButton className="block w-full rounded-lg px-3 py-2 text-left text-sm text-slate-700 hover:bg-slate-100" />
          <button type="button" onClick={onSignOut} className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm text-slate-700 hover:bg-slate-100">
            <LogOut className="h-4 w-4" />
            {signOutLabel}
          </button>
        </div>
      )}
    </div>
  );
};
