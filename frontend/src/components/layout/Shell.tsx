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
      : operatorNav;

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
    <div className="flex flex-col h-screen bg-[#F4F7FB] text-[#0F172A] overflow-hidden font-sans">
      {/* Super Admin Active Impersonation Top Banner */}
      {isImpersonating && (
        <div className="bg-amber-500 text-slate-950 px-4 py-1.5 text-xs font-medium flex items-center justify-between z-50 shrink-0 border-b border-amber-600">
          <div className="flex items-center space-x-2">
            <Eye className="w-4 h-4 shrink-0" />
            <span>
              <strong>Super Admin Impersonation Active:</strong> Viewing tenant{' '}
              <span className="font-bold underline">{tenant?.displayName || 'Tenant'}</span> (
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
          className={`fixed inset-y-0 left-0 z-40 w-64 bg-white border-r border-[#E2E8F0] flex flex-col transition-transform duration-200 lg:translate-x-0 ${
            sidebarOpen ? 'translate-x-0' : '-translate-x-full'
          } ${isImpersonating ? 'top-[33px]' : ''}`}
        >
          {/* Top Brand Lockup */}
          <div className="h-16 px-4 border-b border-[#EEF2F7] flex items-center justify-between bg-white shrink-0">
            <Link
              to={portalType === 'superadmin' ? '/superadmin/dashboard' : '/operator/dashboard'}
              className="flex items-center space-x-2.5"
            >
              <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-[#2563EB] to-[#1D4ED8] flex items-center justify-center shadow-xs shrink-0">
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
                <h2 className="text-sm font-extrabold tracking-tight text-[#0F172A]">
                  AI ISP OS
                </h2>
                <p className="text-[11px] font-medium text-[#64748B]">
                  {portalType === 'superadmin' ? 'Control Plane' : 'Next Gen ISP Platform'}
                </p>
              </div>
            </Link>
            <button
              onClick={() => setSidebarOpen(false)}
              className="lg:hidden p-1 text-[#64748B] hover:text-[#0F172A] rounded-md"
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
                      className={`w-full flex items-center justify-between px-3 py-2 rounded-lg text-[13px] font-medium transition ${
                        hasActiveChild
                          ? 'bg-[#EFF6FF] text-[#2563EB] font-semibold'
                          : 'text-[#334155] hover:bg-[#F8FAFC] hover:text-[#0F172A]'
                      }`}
                    >
                      <span className="flex items-center space-x-2.5 truncate">
                        <Icon
                          className={`w-4 h-4 shrink-0 ${
                            hasActiveChild ? 'text-[#2563EB]' : 'text-[#64748B]'
                          }`}
                        />
                        <span className="truncate">{section.label}</span>
                      </span>
                      {isExpanded ? (
                        <ChevronDown className="w-3.5 h-3.5 text-[#94A3B8] shrink-0" />
                      ) : (
                        <ChevronRight className="w-3.5 h-3.5 text-[#94A3B8] shrink-0" />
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
                                  ? 'text-[#2563EB] font-semibold bg-[#F8FAFF]'
                                  : 'text-[#475569] hover:text-[#0F172A] hover:bg-[#F8FAFC]'
                              }`}
                            >
                              <span
                                className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                                  active ? 'bg-[#2563EB]' : 'bg-transparent'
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
                  className={`flex items-center space-x-2.5 px-3 py-2 rounded-lg text-[13px] font-medium transition ${
                    active
                      ? 'bg-[#2563EB] text-white font-semibold shadow-xs'
                      : 'text-[#334155] hover:bg-[#F8FAFC] hover:text-[#0F172A]'
                  }`}
                >
                  <Icon
                    className={`w-4 h-4 shrink-0 ${active ? 'text-white' : 'text-[#64748B]'}`}
                  />
                  <span className="truncate">{section.label}</span>
                </Link>
              );
            })}
          </nav>

          {/* Sidebar Footer: Tenant Card + User Card + Logout */}
          <div className="p-3 border-t border-[#EEF2F7] space-y-2.5 bg-white shrink-0">
            <div className="relative overflow-hidden rounded-xl bg-gradient-to-br from-[#0F2957] via-[#154296] to-[#1E63D6] text-white px-3.5 py-3 shadow-xs">
              <div className="relative z-10">
                <p className="text-xs font-bold truncate">
                  {portalType === 'superadmin'
                    ? 'Global SaaS Core'
                    : tenant?.displayName || tenant?.name || 'ISP Network'}
                </p>
                <p className="text-[10px] text-blue-200 mt-0.5 font-medium truncate">
                  {portalType === 'superadmin'
                    ? 'Multi-Tenant ACS Authority'
                    : tenant?.slug
                    ? `Active Tenant · ${tenant.slug}`
                    : 'Active Tenant Network'}
                </p>
              </div>
              <div className="absolute -right-4 -bottom-4 w-16 h-16 rounded-full bg-white/10 pointer-events-none" />
            </div>

            <div className="flex items-center justify-between px-2.5 py-2 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0]">
              <div className="flex items-center space-x-2.5 min-w-0">
                <div className="w-8 h-8 rounded-full bg-[#EFF6FF] border border-[#BFDBFE] flex items-center justify-center font-bold text-xs text-[#2563EB] shrink-0">
                  {user?.fullName?.charAt(0)?.toUpperCase() || 'U'}
                </div>
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-[#0F172A] truncate">
                    {user?.fullName || 'Operator'}
                  </p>
                  <p className="text-[10px] text-[#64748B] capitalize truncate">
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
                className="p-1 text-[#94A3B8] hover:text-[#2563EB] rounded-md"
                title="Settings"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>

            <button
              type="button"
              onClick={handleLogout}
              className="w-full flex items-center justify-center space-x-2 px-3 py-1.5 rounded-lg text-xs font-medium text-[#475569] hover:text-[#EF4444] hover:bg-[#FEF2F2] transition"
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
              <header className="lg:hidden bg-gradient-to-r from-[#0B4EC9] via-[#0F62DB] to-[#063280] text-white px-4 py-3 flex items-center justify-between shadow-md shrink-0">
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
                    <h1 className="text-base font-extrabold tracking-tight leading-tight truncate">
                      AI ISP OS
                    </h1>
                    <p className="text-[11px] text-blue-100/90 font-medium truncate">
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
                    <span className="absolute -top-0.5 -right-0.5 w-2.5 h-2.5 rounded-full bg-[#EF4444] border border-white" />
                  </Link>
                  <Link
                    to="/operator/noc/snmp-config"
                    className="w-9 h-9 rounded-full bg-[#1E56B3] border border-white/40 flex items-center justify-center font-bold text-xs text-white shadow-sm"
                    title="NOC Settings & Profile"
                  >
                    {(user?.fullName || 'KS')
                      .split(/\s+/)
                      .map((p) => p[0])
                      .join('')
                      .slice(0, 2)
                      .toUpperCase()}
                  </Link>
                </div>
              </header>

              {/* Desktop Enterprise Top Navbar */}
              <header className="hidden lg:flex h-16 border-b border-[#E2E8F0] bg-white px-6 items-center justify-between gap-4 shrink-0">
                <div className="min-w-0">
                  <h1 className="text-lg font-bold text-[#0F172A] truncate leading-tight">
                    {title}
                  </h1>
                  <p className="text-xs text-[#64748B] truncate">{derivedSubtitle}</p>
                </div>

                <div className="flex items-center space-x-2.5 shrink-0">
                  <Link
                    to="/operator/tr069/overview"
                    className={`hidden md:inline-flex items-center space-x-1.5 px-3 py-1 rounded-full text-xs font-semibold border transition ${
                      cwmpActive === false
                        ? 'bg-[#FFFBEB] text-[#B45309] border-[#FDE68A]'
                        : 'bg-[#ECFDF5] text-[#047857] border-[#A7F3D0]'
                    }`}
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>{cwmpActive === false ? 'CWMP Standby' : 'CWMP Online'}</span>
                  </Link>

                  <div className="hidden xl:flex items-center space-x-1.5 text-xs text-[#475569] bg-[#F8FAFC] border border-[#E2E8F0] px-2.5 py-1 rounded-lg tabular-nums">
                    <Clock className="w-3.5 h-3.5 text-[#64748B]" />
                    <span>Last Sync: {formattedSync}</span>
                  </div>

                  <div className="flex items-center space-x-0.5 bg-[#F1F5F9] p-0.5 rounded-lg border border-[#E2E8F0]">
                    <button
                      type="button"
                      onClick={() => setLang('en')}
                      className={`px-2 py-1 text-[11px] font-bold rounded-md transition ${
                        lang === 'en' ? 'bg-white text-[#2563EB] shadow-2xs' : 'text-[#64748B] hover:text-[#0F172A]'
                      }`}
                    >
                      EN
                    </button>
                    <button
                      type="button"
                      onClick={() => setLang('te')}
                      className={`px-2 py-1 text-[11px] font-bold rounded-md transition ${
                        lang === 'te' ? 'bg-[#2563EB] text-white shadow-2xs' : 'text-[#64748B] hover:text-[#0F172A]'
                      }`}
                    >
                      తెలుగు
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={() => navigate('/operator/noc/alerts')}
                    className="p-2 text-[#64748B] hover:text-[#0F172A] hover:bg-[#F8FAFC] rounded-lg transition relative border border-[#E2E8F0]"
                    title="Network Events & Alerts"
                  >
                    <Bell className="w-4 h-4" />
                    <span className="absolute top-1.5 right-1.5 w-1.5 h-1.5 rounded-full bg-[#EF4444]" />
                  </button>

                  <div className="flex items-center space-x-2 pl-2 border-l border-[#E2E8F0]">
                    <div className="w-8 h-8 rounded-full bg-[#0B4EC9] text-white flex items-center justify-center font-bold text-xs">
                      {(user?.fullName || 'KS')
                        .split(/\s+/)
                        .map((p) => p[0])
                        .join('')
                        .slice(0, 2)
                        .toUpperCase()}
                    </div>
                    <div className="leading-tight text-left">
                      <p className="text-xs font-semibold text-[#0F172A] max-w-[110px] truncate">
                        {user?.fullName || 'admin'}
                      </p>
                      <p className="text-[10px] text-[#64748B] capitalize">
                        {user?.role?.replace(/_/g, ' ') || 'Operator'}
                      </p>
                    </div>
                  </div>
                </div>
              </header>
            </>
          ) : (
            <header className="h-16 border-b border-[#E2E8F0] bg-white px-4 sm:px-6 flex items-center justify-between gap-4 shrink-0">
            <div className="flex items-center space-x-3 min-w-0">
              <button
                type="button"
                onClick={() => setSidebarOpen(true)}
                className="lg:hidden p-1.5 text-[#64748B] hover:text-[#0F172A] rounded-lg border border-[#E2E8F0]"
              >
                <Menu className="w-5 h-5" />
              </button>
              <div className="min-w-0">
                <h1 className="text-base sm:text-lg font-bold text-[#0F172A] truncate leading-tight">
                  {title}
                </h1>
                <p className="text-xs text-[#64748B] truncate">{derivedSubtitle}</p>
              </div>
            </div>

            <div className="flex items-center space-x-2.5 shrink-0">
              {portalType === 'operator' && (
                <Link
                  to="/operator/tr069/overview"
                  className={`hidden md:inline-flex items-center space-x-1.5 px-3 py-1 rounded-full text-xs font-semibold border transition ${
                    cwmpActive === false
                      ? 'bg-[#FFFBEB] text-[#B45309] border-[#FDE68A]'
                      : 'bg-[#ECFDF5] text-[#047857] border-[#A7F3D0]'
                  }`}
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>{cwmpActive === false ? 'CWMP Standby' : 'CWMP Online'}</span>
                </Link>
              )}

              <div className="hidden xl:flex items-center space-x-1.5 text-xs text-[#475569] bg-[#F8FAFC] border border-[#E2E8F0] px-2.5 py-1 rounded-lg tabular-nums">
                <Clock className="w-3.5 h-3.5 text-[#64748B]" />
                <span>Last Sync: {formattedSync}</span>
              </div>

              {/* Language Switcher Pill */}
              <div className="flex items-center space-x-0.5 bg-[#F1F5F9] p-0.5 rounded-lg border border-[#E2E8F0]">
                <button
                  type="button"
                  onClick={() => setLang('en')}
                  className={`px-2 py-1 text-[11px] font-bold rounded-md transition ${
                    lang === 'en'
                      ? 'bg-white text-[#2563EB] shadow-2xs'
                      : 'text-[#64748B] hover:text-[#0F172A]'
                  }`}
                >
                  EN
                </button>
                <button
                  type="button"
                  onClick={() => setLang('te')}
                  className={`px-2 py-1 text-[11px] font-bold rounded-md transition ${
                    lang === 'te'
                      ? 'bg-[#2563EB] text-white shadow-2xs'
                      : 'text-[#64748B] hover:text-[#0F172A]'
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
                className="p-2 text-[#64748B] hover:text-[#0F172A] hover:bg-[#F8FAFC] rounded-lg transition relative border border-[#E2E8F0]"
                title="Network Events & Alerts"
              >
                <Bell className="w-4 h-4" />
                <span className="absolute top-1.5 right-1.5 w-1.5 h-1.5 rounded-full bg-[#EF4444]" />
              </button>

              <div className="hidden sm:flex items-center space-x-2 pl-2 border-l border-[#E2E8F0]">
                <div className="w-8 h-8 rounded-full bg-[#E2E8F0] text-[#334155] flex items-center justify-center font-bold text-xs">
                  {user?.fullName?.charAt(0)?.toUpperCase() || 'A'}
                </div>
                <div className="leading-tight text-left">
                  <p className="text-xs font-semibold text-[#0F172A] max-w-[110px] truncate">
                    {user?.fullName || 'admin'}
                  </p>
                  <p className="text-[10px] text-[#64748B] capitalize">
                    {user?.role?.replace(/_/g, ' ') || 'Operator'}
                  </p>
                </div>
              </div>
            </div>
          </header>
          )}

          {/* Main Workspace Canvas */}
          <main className={`flex-1 p-3 sm:p-6 overflow-y-auto bg-[#EEF4FB] ${portalType === 'operator' && location.pathname.startsWith('/operator/noc') ? 'pb-24 lg:pb-6' : ''}`}>
            <div className="max-w-[1440px] mx-auto space-y-5">
              {(breadcrumbs.length > 0 || primaryAction) && (
                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                  <div className="flex items-center space-x-1.5 text-xs text-[#64748B]">
                    <Link
                      to={
                        portalType === 'superadmin'
                          ? '/superadmin/dashboard'
                          : '/operator/dashboard'
                      }
                      className="hover:text-[#2563EB] font-medium"
                    >
                      {portalType === 'superadmin' ? 'Control Plane' : 'Dashboard'}
                    </Link>
                    {breadcrumbs.map((b, i) => (
                      <React.Fragment key={i}>
                        <ChevronRight className="w-3.5 h-3.5 text-[#94A3B8]" />
                        {b.href ? (
                          <Link to={b.href} className="hover:text-[#2563EB] font-medium">
                            {b.label}
                          </Link>
                        ) : (
                          <span className="text-[#0F172A] font-semibold">{b.label}</span>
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
                    className={`relative flex flex-col items-center justify-center space-y-0.5 text-[11px] font-semibold transition ${
                      item.active ? 'text-[#38BDF8]' : 'text-blue-100/80 hover:text-white'
                    }`}
                  >
                    <Icon className="w-5 h-5" />
                    <span>{item.label}</span>
                    {item.active && (
                      <span className="absolute bottom-1 w-10 h-0.5 rounded-full bg-[#38BDF8]" />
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
