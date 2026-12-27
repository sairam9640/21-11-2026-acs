import React, { useEffect, useMemo, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import {
  LayoutDashboard,
  Users,
  Radio,
  Server,
  AlertTriangle,
  Ticket,
  Settings,
  Bell,
  LogOut,
  Building2,
  Shield,
  Activity,
  ChevronRight,
  ChevronDown,
  Menu,
  X,
  Eye,
  ArrowLeft,
  CreditCard,
  TrendingUp,
  BarChart3,
  Cpu,
  Tv,
  HelpCircle,
  CheckSquare,
  DownloadCloud,
  CheckCircle2,
  Clock,
  Sliders,
  Home,
  Network,
  MapPin,
  User as UserIcon,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext.js';
import { useLanguage } from '../../context/LanguageContext.js';
import { Button } from '../ui/Button.js';
import { api } from '../../services/api.js';
import { canOpenOperatorPage } from '../../config/access.js';

export interface ShellProps {
  children: React.ReactNode;
  portalType: 'superadmin' | 'operator' | 'customer' | 'technician';
  title: string;
  subtitle?: string;
  breadcrumbs?: Array<{ label: string; href?: string }>;
  primaryAction?: React.ReactNode;
  lastUpdated?: Date | string | null;
  cwmpOnline?: boolean | null;
}

interface NavChild {
  label: string;
  path: string;
  matchPrefixes?: string[];
  exact?: boolean;
}

interface NavSection {
  id: string;
  label: string;
  path?: string;
  icon: React.ComponentType<{ className?: string }>;
  children?: NavChild[];
}

export const Shell: React.FC<ShellProps> = ({
  children,
  portalType,
  title,
  subtitle,
  breadcrumbs = [],
  primaryAction,
  lastUpdated,
  cwmpOnline,
}) => {
  const location = useLocation();
  const navigate = useNavigate();
  const { user, tenant, isImpersonating, exitImpersonation, logout } = useAuth();
  const { lang, setLang, t } = useLanguage();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [cwmpActive, setCwmpActive] = useState<boolean | null>(
    typeof cwmpOnline === 'boolean' ? cwmpOnline : null
  );
  const [syncStamp, setSyncStamp] = useState<Date>(() =>
    lastUpdated ? new Date(lastUpdated) : new Date()
  );

  useEffect(() => {
    if (typeof cwmpOnline === 'boolean') {
      setCwmpActive(cwmpOnline);
    }
  }, [cwmpOnline]);

  useEffect(() => {
    if (lastUpdated) {
      setSyncStamp(new Date(lastUpdated));
    }
  }, [lastUpdated]);

  // Single lightweight CWMP status fetch on mount if caller didn't provide it
  useEffect(() => {
    if (portalType !== 'operator' || typeof cwmpOnline === 'boolean') return;
    let cancelled = false;
    api
      .getCwmpStatus()
      .then((res) => {
        if (!cancelled && res?.success) {
          setCwmpActive(res.status !== 'offline');
          setSyncStamp(new Date());
        }
      })
      .catch(() => {
        if (!cancelled) setCwmpActive(null);
      });
    return () => {
      cancelled = true;
    };
  }, [portalType, cwmpOnline]);

  const operatorNav: NavSection[] = useMemo(
    () => [
      {
        id: 'dashboard',
        label: t('navNoc'),
        path: '/operator/dashboard',
        icon: LayoutDashboard,
      },
      {
        id: 'tr069',
        label: t('navTr069'),
        icon: Cpu,
        children: [
          { label: 'Overview', path: '/operator/tr069/overview' },
          { label: t('navDevices'), path: '/operator/devices', matchPrefixes: ['/operator/devices', '/operator/fleet'] },
          { label: t('navWan'), path: '/operator/wan', matchPrefixes: ['/operator/wan', '/operator/tr069/wan'] },
          { label: 'Remote Actions', path: '/operator/tr069/actions' },
          { label: 'Parameter Explorer', path: '/operator/tr069/parameters' },
          { label: 'Task History', path: '/operator/tr069/tasks' },
          { label: 'Unmatched Devices', path: '/operator/tr069/unmatched' },
          { label: 'SNMP Cross-Check', path: '/operator/tr069/cross-check' },
          { label: 'Inform & Faults', path: '/operator/tr069/informs' },
        ],
      },
      {
        id: 'noc-monitoring',
        label: 'NOC Monitoring',
        icon: Activity,
        children: [
          { label: 'NOC Dashboard', path: '/operator/noc', exact: true },
          { label: 'OLT Management', path: '/operator/noc/olts' },
          { label: 'PON Monitoring', path: '/operator/noc/pon' },
          { label: 'ONT Monitoring', path: '/operator/noc/onts', matchPrefixes: ['/operator/noc/onts', '/operator/noc/ont'] },
          { label: 'Optical Power', path: '/operator/noc/optical' },
          { label: 'Network Alerts', path: '/operator/noc/alerts' },
          { label: 'Historical Reports', path: '/operator/noc/history' },
          { label: 'Excel Reports', path: '/operator/noc/reports' },
          { label: 'SNMP Configuration', path: '/operator/noc/snmp-config' },
          { label: 'Vendor Profiles', path: '/operator/noc/vendors' },
          { label: 'Collection Logs', path: '/operator/noc/logs' },
        ],
      },
      {
        id: 'fiber-gis',
        label: t('navGis'),
        path: '/operator/gis',
        icon: MapPin,
      },
      {
        id: 'network',
        label: t('navNetwork'),
        icon: Server,
        children: [
          { label: 'SNMP & OLT Monitor', path: '/operator/snmp' },
          { label: 'OLT PON & ONU Fleet', path: '/operator/onu-fleet' },
          { label: t('navGis'), path: '/operator/gis' },
          { label: t('navIncidents'), path: '/operator/incidents', matchPrefixes: ['/operator/incidents', '/operator/tickets'] },
        ],
      },
      {
        id: 'customers',
        label: t('navCustomers'),
        path: '/operator/customers',
        icon: Users,
      },
      {
        id: 'billing',
        label: t('navBilling'),
        icon: CreditCard,
        children: [
          { label: t('navPlans'), path: '/operator/plans' },
          { label: t('navGateways'), path: '/operator/payments/gateways' },
          { label: t('navReconciliation'), path: '/operator/payments/reconciliation' },
        ],
      },
      {
        id: 'iptv',
        label: t('navIptv'),
        path: '/operator/iptv',
        icon: Tv,
      },
      {
        id: 'reports',
        label: t('navReports'),
        icon: TrendingUp,
        children: [
          { label: 'Operator Reports', path: '/operator/reports' },
          { label: t('navAnalytics'), path: '/operator/analytics' },
        ],
      },
      {
        id: 'firmware',
        label: t('navFirmware'),
        path: '/operator/firmware',
        icon: DownloadCloud,
      },
      {
        id: 'tasks',
        label: t('navTasks'),
        icon: CheckSquare,
        children: [
          { label: 'CWMP Task Queue', path: '/operator/tr069/tasks' },
          { label: t('navAutomation'), path: '/operator/automation' },
          { label: t('navApprovals'), path: '/operator/approvals' },
          { label: t('navTechs'), path: '/operator/technicians' },
        ],
      },
      {
        id: 'administration',
        label: t('navAdmin'),
        icon: Sliders,
        children: [
          { label: 'Inventory', path: '/operator/inventory' },
          { label: t('navWarehouse'), path: '/operator/inventory/warehouse' },
          { label: t('navAi'), path: '/operator/ai' },
          { label: t('navWhatsapp'), path: '/operator/whatsapp-chat', matchPrefixes: ['/operator/whatsapp', '/operator/leads'] },
        ],
      },
      {
        id: 'settings',
        label: t('navSettings'),
        path: '/operator/settings',
        icon: Settings,
      },
      {
        id: 'help',
        label: t('navHelp'),
        path: '/operator/help',
        icon: HelpCircle,
      },
    ],
    [t]
  );

  const superAdminNav: NavSection[] = useMemo(
    () => [
      { id: 'sa-dash', label: lang === 'te' ? 'ఎగ్జిక్యూటివ్ డ్యాష్‌బోర్డ్' : 'Executive Dashboard', path: '/superadmin/dashboard', icon: LayoutDashboard },
      { id: 'sa-map', label: lang === 'te' ? 'పెండింగ్ ఆపరేటర్ మ్యాపింగ్' : 'Pending Operator Mapping', path: '/superadmin/pending-mappings', icon: Radio },
      { id: 'sa-tenants', label: lang === 'te' ? 'టెనెంట్ నిర్వహణ' : 'Tenant Management', path: '/superadmin/tenants', icon: Building2 },
      { id: 'sa-users', label: lang === 'te' ? 'యూజర్లు & గ్లోబల్ రోల్స్' : 'Users & Global Roles', path: '/superadmin/users', icon: Users },
      { id: 'sa-plans', label: lang === 'te' ? 'ప్లాన్లు & రాబడి' : 'Plans & Revenue', path: '/superadmin/plans', icon: BarChart3 },
      { id: 'sa-health', label: lang === 'te' ? 'సిస్టమ్ ఆరోగ్యం & క్యూలు' : 'System Health & Queues', path: '/superadmin/health', icon: Activity },
      { id: 'sa-inc', label: lang === 'te' ? 'గ్లోబల్ సమస్యలు' : 'Global Incidents', path: '/superadmin/incidents', icon: AlertTriangle },
      { id: 'sa-audit', label: lang === 'te' ? 'ఆడిట్ లాగ్ ఎక్స్‌ప్లోరర్' : 'Audit Log Explorer', path: '/superadmin/audit', icon: Shield },
      { id: 'sa-set', label: lang === 'te' ? 'ప్లాట్‌ఫారమ్ సెట్టింగులు' : 'Platform Settings', path: '/superadmin/settings', icon: Settings },
    ],
    [lang]
  );

  const customerNav: NavSection[] = useMemo(
    () => [
      { id: 'c-home', label: 'My Fiber Home', path: '/customer/home', icon: LayoutDashboard },
      { id: 'c-bill', label: 'My Billing & Invoices', path: '/customer/billing', icon: CreditCard },
      { id: 'c-wifi', label: 'Wi-Fi Settings', path: '/customer/wifi', icon: Radio },
      { id: 'c-dev', label: 'Connected Devices', path: '/customer/devices', icon: Users },
      { id: 'c-sup', label: 'Helpdesk & Tickets', path: '/customer/support', icon: Ticket },
    ],
    []
  );

  const navSections =
    portalType === 'superadmin'
      ? superAdminNav
      : portalType === 'customer'
      ? customerNav
      : operatorNav
          .map((section) => ({
            ...section,
            children: section.children?.filter((c) => isImpersonating || canOpenOperatorPage(user?.role, c.path)),
          }))
          .filter((section) =>
            section.path ? isImpersonating || canOpenOperatorPage(user?.role, section.path) : section.children?.length
          );

  const isChildActive = (child: NavChild) => {
    if (child.exact) {
      return location.pathname === child.path;
    }
    if (location.pathname === child.path || location.pathname.startsWith(`${child.path}/`)) {
      return true;
    }
    if (child.matchPrefixes) {
      return child.matchPrefixes.some(
        (prefix) => location.pathname === prefix || location.pathname.startsWith(`${prefix}/`)
      );
    }
    return false;
  };

  // Determine initially expanded accordion group based on current route
  const [expandedGroups, setExpandedGroups] = useState<Record<string, boolean>>(() => {
    const initial: Record<string, boolean> = { tr069: true };
    return initial;
  });

  useEffect(() => {
    navSections.forEach((section) => {
      if (section.children && section.children.some((c) => isChildActive(c))) {
        setExpandedGroups((prev) => ({ ...prev, [section.id]: true }));
      }
    });
  }, [location.pathname]);

  const toggleGroup = (id: string) => {
    setExpandedGroups((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const handleLogout = () => {
    logout();
    navigate(
      portalType === 'superadmin'
        ? '/superadmin/login'
        : portalType === 'customer'
        ? '/customer/login'
        : '/operator/login'
    );
  };

  const handleExitImpersonation = () => {
    exitImpersonation();
    navigate('/superadmin/tenants');
  };

  const formattedSync = syncStamp.toLocaleString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });

  const derivedSubtitle =
    subtitle ||
    (portalType === 'superadmin'
      ? 'Multi-Tenant ACS Control Plane'
      : `Tenant: ${tenant?.displayName || tenant?.slug || 'ISP Network'}`);

  return (
    <div className="flex flex-col h-screen bg-slate-50 text-slate-900 overflow-hidden font-sans">
      {/* Super Admin Active Impersonation Top Banner */}
      {isImpersonating && (
        <div className="bg-amber-500 text-slate-950 px-4 py-1.5 text-xs font-medium flex items-center justify-between z-50 shrink-0 border-b border-amber-600">
          <div className="flex items-center space-x-2">
            <Eye className="w-4 h-4 shrink-0" />
            <span>
              <strong>Super Admin Impersonation Active:</strong> Viewing tenant{' '}
              <span className="font-semibold underline">{tenant?.displayName || 'Tenant'}</span> (
              <code className="bg-black/10 px-1.5 py-0.5 rounded font-mono">{tenant?.slug}</code>).
            </span>
          </div>
          <Button
            size="sm"
            variant="secondary"
            className="bg-white text-slate-900 hover:bg-slate-50 font-semibold text-xs py-1 px-3 border-0"
            onClick={handleExitImpersonation}
          >
            <ArrowLeft className="w-3.5 h-3.5 mr-1" />
            <span>Exit Impersonation</span>
          </Button>
        </div>
      )}

      <div className="flex-1 flex overflow-hidden">
        {/* Mobile Backdrop */}
        {sidebarOpen && (
          <div
            onClick={() => setSidebarOpen(false)}
            className="fixed inset-0 z-30 bg-slate-900/25 lg:hidden"
          />
        )}

        {/* Crisp Enterprise Light Sidebar */}
        <aside
          className={`fixed inset-y-0 left-0 z-40 w-64 bg-white border-r border-slate-200 flex flex-col transition-transform duration-200 lg:translate-x-0 ${
            sidebarOpen ? 'translate-x-0' : '-translate-x-full'
          } ${isImpersonating ? 'top-[33px]' : ''}`}
        >
          {/* Top Brand Lockup */}
          <div className="h-16 px-4 border-b border-slate-100 flex items-center justify-between bg-white shrink-0">
            <Link
              to={portalType === 'superadmin' ? '/superadmin/dashboard' : '/operator/dashboard'}
              className="flex items-center space-x-2.5"
            >
              <div className="w-9 h-9 rounded-xl flex items-center justify-center shadow-xs shrink-0 bg-brand-600">
                <svg className="w-5 h-5 text-white" viewBox="0 0 24 24" fill="none">
                  <circle cx="12" cy="12" r="9" stroke="currentColor" strokeWidth="1.8" opacity="0.85" />
                  <path
                    d="M4.5 13.5C7.5 10 11 10 14 12.5C16.2 14.3 18.2 13.8 19.8 11.8"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                  />
                </svg>
              </div>
              <div className="leading-tight">
                <h2 className="text-sm font-semibold tracking-tight text-slate-900">
                  AI ISP OS
                </h2>
                <p className="text-xs font-medium text-slate-500">
                  {portalType === 'superadmin' ? 'Platform admin' : 'ISP management'}
                </p>
              </div>
            </Link>
            <button
              onClick={() => setSidebarOpen(false)}
              className="lg:hidden p-1 text-slate-500 hover:text-slate-900 rounded-md"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* Expandable Navigation Menu */}
          <nav className="flex-1 px-3 py-3 space-y-1 overflow-y-auto bg-white">
            {navSections.map((section) => {
              const Icon = section.icon;
              if (section.children && section.children.length > 0) {
                const hasActiveChild = section.children.some((c) => isChildActive(c));
                const isExpanded = Boolean(expandedGroups[section.id]);
                return (
                  <div key={section.id} className="space-y-0.5">
                    <button
                      type="button"
                      onClick={() => toggleGroup(section.id)}
                      className={`w-full flex items-center justify-between px-3 py-2 rounded-lg text-sm font-medium transition ${
                        hasActiveChild
                          ? 'bg-brand-50 text-brand-600 font-semibold'
                          : 'text-slate-700 hover:bg-slate-50 hover:text-slate-900'
                      }`}
                    >
                      <span className="flex items-center space-x-2.5 truncate">
                        <Icon
                          className={`w-4 h-4 shrink-0 ${
                            hasActiveChild ? 'text-brand-600' : 'text-slate-500'
                          }`}
                        />
                        <span className="truncate">{section.label}</span>
                      </span>
                      {isExpanded ? (
                        <ChevronDown className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                      ) : (
                        <ChevronRight className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                      )}
                    </button>

                    {isExpanded && (
                      <div className="pl-5 pr-1 py-0.5 space-y-0.5">
                        {section.children.map((child) => {
                          const active = isChildActive(child);
                          return (
                            <Link
                              key={`${section.id}-${child.path}-${child.label}`}
                              to={child.path}
                              onClick={() => setSidebarOpen(false)}
                              className={`flex items-center space-x-2.5 px-3 py-1.5 rounded-lg text-xs transition ${
                                active
                                  ? 'text-brand-600 font-semibold bg-brand-50'
                                  : 'text-slate-600 hover:text-slate-900 hover:bg-slate-50'
                              }`}
                            >
                              <span
                                className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                                  active ? 'bg-brand-600' : 'bg-transparent'
                                }`}
                              />
                              <span className="truncate">{child.label}</span>
                            </Link>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              }

              const active =
                section.path &&
                (location.pathname === section.path ||
                  location.pathname.startsWith(`${section.path}/`));

              return (
                <Link
                  key={section.id}
                  to={section.path || '/'}
                  onClick={() => setSidebarOpen(false)}
                  className={`flex items-center space-x-2.5 px-3 py-2 rounded-lg text-sm font-medium transition ${
                    active
                      ? 'bg-brand-600 text-white font-semibold shadow-xs'
                      : 'text-slate-700 hover:bg-slate-50 hover:text-slate-900'
                  }`}
                >
                  <Icon
                    className={`w-4 h-4 shrink-0 ${active ? 'text-white' : 'text-slate-500'}`}
                  />
                  <span className="truncate">{section.label}</span>
                </Link>
              );
            })}
          </nav>

          {/* Sidebar Footer: Tenant Card + User Card + Logout */}
          <div className="p-3 border-t border-slate-100 space-y-2.5 bg-white shrink-0">
            <div className="relative overflow-hidden rounded-xl text-white px-3.5 py-3 shadow-xs bg-brand-600">
              <div className="relative z-10">
                <p className="text-xs font-semibold truncate">
                  {portalType === 'superadmin'
                    ? 'Global SaaS Core'
                    : tenant?.displayName || tenant?.name || 'ISP Network'}
                </p>
                <p className="text-[11px] text-brand-200 mt-0.5 font-medium truncate">
                  {portalType === 'superadmin'
                    ? 'Multi-Tenant ACS Authority'
                    : tenant?.slug
                    ? `Active Tenant · ${tenant.slug}`
                    : 'Active Tenant Network'}
                </p>
              </div>
              <div className="absolute -right-4 -bottom-4 w-16 h-16 rounded-full bg-white/10 pointer-events-none" />
            </div>

            <div className="flex items-center justify-between px-2.5 py-2 rounded-xl bg-slate-50 border border-slate-200">
              <div className="flex items-center space-x-2.5 min-w-0">
                <div className="w-8 h-8 rounded-full bg-brand-50 border border-brand-200 flex items-center justify-center font-semibold text-xs text-brand-600 shrink-0">
                  {user?.fullName?.charAt(0)?.toUpperCase() || 'U'}
                </div>
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-slate-900 truncate">
                    {user?.fullName || 'Operator'}
                  </p>
                  <p className="text-[11px] text-slate-500 capitalize truncate">
                    {isImpersonating
                      ? 'Super Admin'
                      : user?.role?.replace(/_/g, ' ') || 'Operator'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() =>
                  navigate(
                    portalType === 'superadmin' ? '/superadmin/settings' : '/operator/settings'
                  )
                }
                className="p-1 text-slate-400 hover:text-brand-600 rounded-md"
                title="Settings"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>

            <button
              type="button"
              onClick={handleLogout}
              className="w-full flex items-center justify-center space-x-2 px-3 py-1.5 rounded-lg text-xs font-medium text-slate-600 hover:text-rose-600 hover:bg-rose-50 transition"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>{t('signOut')}</span>
            </button>
          </div>
        </aside>

        {/* Main Workspace Container */}
        <div className="flex-1 flex flex-col min-w-0 lg:pl-64">
          {/* Mobile / App Cobalt Blue Top Header for NOC App Views */}
          {portalType === 'operator' && location.pathname.startsWith('/operator/noc') ? (
            <>
              <header className="lg:hidden text-white px-4 py-3 flex items-center justify-between shadow-card shrink-0 bg-brand-600">
                <div className="flex items-center space-x-3 min-w-0">
                  <button
                    type="button"
                    onClick={() => setSidebarOpen(true)}
                    className="p-1.5 text-white/90 hover:text-white hover:bg-white/10 rounded-lg transition"
                    aria-label="Open menu"
                  >
                    <Menu className="w-6 h-6" />
                  </button>
                  <div className="min-w-0">
                    <h1 className="text-base font-semibold tracking-tight leading-tight truncate">
                      AI ISP OS
                    </h1>
                    <p className="text-xs text-brand-100/90 font-medium truncate">
                      Smart Network • Smart Care
                    </p>
                  </div>
                </div>
                <div className="flex items-center space-x-2.5 shrink-0">
                  <Link
                    to="/operator/noc/alerts"
                    className="relative p-2 rounded-full bg-white/10 hover:bg-white/20 text-white transition"
                    title="Network Alerts"
                  >
                    <Bell className="w-5 h-5" />
                  </Link>
                  <Link
                    to="/operator/noc/snmp-config"
                    className="w-9 h-9 rounded-full bg-brand-700 border border-white/40 flex items-center justify-center font-semibold text-xs text-white shadow-sm"
                    title="NOC Settings & Profile"
                  >
                    {(user?.fullName || '?')
                      .split(/\s+/)
                      .map((p) => p[0])
                      .join('')
                      .slice(0, 2)
                      .toUpperCase()}
                  </Link>
                </div>
              </header>

              {/* Desktop Enterprise Top Navbar */}
              <header className="hidden lg:flex h-16 border-b border-slate-200 bg-white px-6 items-center justify-between gap-4 shrink-0">
                <div className="min-w-0">
                  <h1 className="text-lg font-semibold text-slate-900 truncate leading-tight">
                    {title}
                  </h1>
                  <p className="text-xs text-slate-500 truncate">{derivedSubtitle}</p>
                </div>

                <div className="flex items-center space-x-2.5 shrink-0">
                  <Link
                    to="/operator/tr069/overview"
                    className={`hidden md:inline-flex items-center space-x-1.5 px-3 py-1 rounded-full text-xs font-semibold border transition ${
                      cwmpActive === false
                        ? 'bg-amber-50 text-amber-700 border-amber-200'
                        : 'bg-emerald-50 text-emerald-700 border-emerald-200'
                    }`}
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>{cwmpActive === false ? 'ACS off' : 'ACS on'}</span>
                  </Link>

                  <div className="hidden xl:flex items-center space-x-1.5 text-xs text-slate-600 bg-slate-50 border border-slate-200 px-2.5 py-1 rounded-lg tabular-nums">
                    <Clock className="w-3.5 h-3.5 text-slate-500" />
                    <span>Updated {formattedSync}</span>
                  </div>

                  <div className="flex items-center space-x-0.5 bg-slate-100 p-0.5 rounded-lg border border-slate-200">
                    <button
                      type="button"
                      onClick={() => setLang('en')}
                      className={`px-2 py-1 text-xs font-semibold rounded-md transition ${
                        lang === 'en' ? 'bg-white text-brand-600 shadow-2xs' : 'text-slate-500 hover:text-slate-900'
                      }`}
                    >
                      EN
                    </button>
                    <button
                      type="button"
                      onClick={() => setLang('te')}
                      className={`px-2 py-1 text-xs font-semibold rounded-md transition ${
                        lang === 'te' ? 'bg-brand-600 text-white shadow-2xs' : 'text-slate-500 hover:text-slate-900'
                      }`}
                    >
                      తెలుగు
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={() => navigate('/operator/noc/alerts')}
                    className="p-2 text-slate-500 hover:text-slate-900 hover:bg-slate-50 rounded-lg transition relative border border-slate-200"
                    title="Network Events & Alerts"
                  >
                    <Bell className="w-4 h-4" />
                  </button>

                  <div className="flex items-center space-x-2 pl-2 border-l border-slate-200">
                    <div className="w-8 h-8 rounded-full bg-brand-600 text-white flex items-center justify-center font-semibold text-xs">
                      {(user?.fullName || '?')
                        .split(/\s+/)
                        .map((p) => p[0])
                        .join('')
                        .slice(0, 2)
                        .toUpperCase()}
                    </div>
                    <div className="leading-tight text-left">
                      <p className="text-xs font-semibold text-slate-900 max-w-[110px] truncate">
                        {user?.fullName || 'admin'}
                      </p>
                      <p className="text-[11px] text-slate-500 capitalize">
                        {user?.role?.replace(/_/g, ' ') || 'Operator'}
                      </p>
                    </div>
                  </div>
                </div>
              </header>
            </>
          ) : (
            <header className="h-16 border-b border-slate-200 bg-white px-4 sm:px-6 flex items-center justify-between gap-4 shrink-0">
            <div className="flex items-center space-x-3 min-w-0">
              <button
                type="button"
                onClick={() => setSidebarOpen(true)}
                className="lg:hidden p-1.5 text-slate-500 hover:text-slate-900 rounded-lg border border-slate-200"
              >
                <Menu className="w-5 h-5" />
              </button>
              <div className="min-w-0">
                <h1 className="text-base sm:text-lg font-semibold text-slate-900 truncate leading-tight">
                  {title}
                </h1>
                <p className="text-xs text-slate-500 truncate">{derivedSubtitle}</p>
              </div>
            </div>

            <div className="flex items-center space-x-2.5 shrink-0">
              {portalType === 'operator' && (
                <Link
                  to="/operator/tr069/overview"
                  className={`hidden md:inline-flex items-center space-x-1.5 px-3 py-1 rounded-full text-xs font-semibold border transition ${
                    cwmpActive === false
                      ? 'bg-amber-50 text-amber-700 border-amber-200'
                      : 'bg-emerald-50 text-emerald-700 border-emerald-200'
                  }`}
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>{cwmpActive === false ? 'ACS off' : 'ACS on'}</span>
                </Link>
              )}

              <div className="hidden xl:flex items-center space-x-1.5 text-xs text-slate-600 bg-slate-50 border border-slate-200 px-2.5 py-1 rounded-lg tabular-nums">
                <Clock className="w-3.5 h-3.5 text-slate-500" />
                <span>Updated {formattedSync}</span>
              </div>

              {/* Language Switcher Pill */}
              <div className="flex items-center space-x-0.5 bg-slate-100 p-0.5 rounded-lg border border-slate-200">
                <button
                  type="button"
                  onClick={() => setLang('en')}
                  className={`px-2 py-1 text-xs font-semibold rounded-md transition ${
                    lang === 'en'
                      ? 'bg-white text-brand-600 shadow-2xs'
                      : 'text-slate-500 hover:text-slate-900'
                  }`}
                >
                  EN
                </button>
                <button
                  type="button"
                  onClick={() => setLang('te')}
                  className={`px-2 py-1 text-xs font-semibold rounded-md transition ${
                    lang === 'te'
                      ? 'bg-brand-600 text-white shadow-2xs'
                      : 'text-slate-500 hover:text-slate-900'
                  }`}
                >
                  తెలుగు
                </button>
              </div>

              <button
                type="button"
                onClick={() =>
                  navigate(
                    portalType === 'superadmin' ? '/superadmin/incidents' : '/operator/incidents'
                  )
                }
                className="p-2 text-slate-500 hover:text-slate-900 hover:bg-slate-50 rounded-lg transition relative border border-slate-200"
                title="Network Events & Alerts"
              >
                <Bell className="w-4 h-4" />
              </button>

              <div className="hidden sm:flex items-center space-x-2 pl-2 border-l border-slate-200">
                <div className="w-8 h-8 rounded-full bg-slate-200 text-slate-700 flex items-center justify-center font-semibold text-xs">
                  {user?.fullName?.charAt(0)?.toUpperCase() || 'A'}
                </div>
                <div className="leading-tight text-left">
                  <p className="text-xs font-semibold text-slate-900 max-w-[110px] truncate">
                    {user?.fullName || 'admin'}
                  </p>
                  <p className="text-[11px] text-slate-500 capitalize">
                    {user?.role?.replace(/_/g, ' ') || 'Operator'}
                  </p>
                </div>
              </div>
            </div>
          </header>
          )}

          {/* Main Workspace Canvas */}
          <main className={`flex-1 p-3 sm:p-6 overflow-y-auto bg-slate-50 ${portalType === 'operator' && location.pathname.startsWith('/operator/noc') ? 'pb-24 lg:pb-6' : ''}`}>
            <div className="max-w-[1440px] mx-auto space-y-5">
              {(breadcrumbs.length > 0 || primaryAction) && (
                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                  <div className="flex items-center space-x-1.5 text-xs text-slate-500">
                    <Link
                      to={
                        portalType === 'superadmin'
                          ? '/superadmin/dashboard'
                          : '/operator/dashboard'
                      }
                      className="hover:text-brand-600 font-medium"
                    >
                      {portalType === 'superadmin' ? 'Platform admin' : 'Dashboard'}
                    </Link>
                    {breadcrumbs.map((b, i) => (
                      <React.Fragment key={i}>
                        <ChevronRight className="w-3.5 h-3.5 text-slate-400" />
                        {b.href ? (
                          <Link to={b.href} className="hover:text-brand-600 font-medium">
                            {b.label}
                          </Link>
                        ) : (
                          <span className="text-slate-900 font-semibold">{b.label}</span>
                        )}
                      </React.Fragment>
                    ))}
                  </div>
                  {primaryAction && <div className="flex items-center gap-2">{primaryAction}</div>}
                </div>
              )}

              {children}
            </div>
          </main>

          {/* Mobile App Bottom Navigation Bar for NOC Views */}
          {portalType === 'operator' && location.pathname.startsWith('/operator/noc') && (
            <nav className="lg:hidden fixed bottom-0 inset-x-0 z-30 bg-[#06327C] text-white border-t border-[#1D54B5] grid grid-cols-4 h-16 shadow-[0_-4px_16px_rgba(6,50,124,0.28)]">
              {[
                {
                  label: 'Home',
                  path: '/operator/noc',
                  icon: Home,
                  active: location.pathname === '/operator/noc',
                },
                {
                  label: 'Network',
                  path: '/operator/noc/olts',
                  icon: Network,
                  active:
                    location.pathname.startsWith('/operator/noc/olts') ||
                    location.pathname.startsWith('/operator/noc/pon') ||
                    location.pathname.startsWith('/operator/noc/ont'),
                },
                {
                  label: 'Reports',
                  path: '/operator/noc/reports',
                  icon: BarChart3,
                  active:
                    location.pathname.startsWith('/operator/noc/reports') ||
                    location.pathname.startsWith('/operator/noc/history') ||
                    location.pathname.startsWith('/operator/noc/optical') ||
                    location.pathname.startsWith('/operator/noc/logs'),
                },
                {
                  label: 'Profile',
                  path: '/operator/noc/snmp-config',
                  icon: UserIcon,
                  active:
                    location.pathname.startsWith('/operator/noc/snmp-config') ||
                    location.pathname.startsWith('/operator/noc/vendors') ||
                    location.pathname.startsWith('/operator/noc/alerts'),
                },
              ].map((item) => {
                const Icon = item.icon;
                return (
                  <Link
                    key={item.label}
                    to={item.path}
                    className={`relative flex flex-col items-center justify-center space-y-0.5 text-xs font-semibold transition ${
                      item.active ? 'text-brand-400' : 'text-brand-100/80 hover:text-white'
                    }`}
                  >
                    <Icon className="w-5 h-5" />
                    <span>{item.label}</span>
                    {item.active && (
                      <span className="absolute bottom-1 w-10 h-0.5 rounded-full bg-brand-400" />
                    )}
                  </Link>
                );
              })}
            </nav>
          )}
        </div>
      </div>
    </div>
  );
};
