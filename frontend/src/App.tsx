import React, { Suspense, lazy } from 'react';
import { BrowserRouter, Routes, Route, Link, Navigate, useLocation } from 'react-router-dom';
import { AuthProvider, useAuth } from './context/AuthContext.js';
import { LanguageProvider } from './context/LanguageContext.js';
import { ThemeProvider } from './context/ThemeContext.js';
import { BrandProvider, useBrand } from './context/BrandContext.js';
import { FeedbackHost } from './components/ui/Feedback.js';
import { TwoStepQuestion } from './components/settings/TwoStep.js';
import { canOpenOperatorPage } from './config/access.js';

const LandingPage = lazy(() => import('./pages/LandingPage.js').then((m) => ({ default: m.LandingPage })));

// Super Admin Pages
const SuperAdminLogin = lazy(() => import('./pages/superadmin/SuperAdminLogin.js').then((m) => ({ default: m.SuperAdminLogin })));
const SuperAdminDashboard = lazy(() => import('./pages/superadmin/SuperAdminDashboard.js').then((m) => ({ default: m.SuperAdminDashboard })));
const TenantList = lazy(() => import('./pages/superadmin/TenantList.js').then((m) => ({ default: m.TenantList })));
const TenantDetail = lazy(() => import('./pages/superadmin/TenantDetail.js').then((m) => ({ default: m.TenantDetail })));
const UsersAndRoles = lazy(() => import('./pages/superadmin/UsersAndRoles.js').then((m) => ({ default: m.UsersAndRoles })));
const PlansAndRevenue = lazy(() => import('./pages/superadmin/PlansAndRevenue.js').then((m) => ({ default: m.PlansAndRevenue })));
const SystemHealth = lazy(() => import('./pages/superadmin/SystemHealth.js').then((m) => ({ default: m.SystemHealth })));
const GlobalAudit = lazy(() => import('./pages/superadmin/GlobalAudit.js').then((m) => ({ default: m.GlobalAudit })));
const SuperAdminSettings = lazy(() => import('./pages/superadmin/SuperAdminSettings.js').then((m) => ({ default: m.SuperAdminSettings })));
const PendingOperatorMapping = lazy(() => import('./pages/superadmin/PendingOperatorMapping.js').then((m) => ({ default: m.PendingOperatorMapping })));

// Operator Pages
const OperatorLogin = lazy(() => import('./pages/operator/OperatorLogin.js').then((m) => ({ default: m.OperatorLogin })));
const OperatorDashboard = lazy(() => import('./pages/operator/OperatorDashboard.js').then((m) => ({ default: m.OperatorDashboard })));
const CustomerList = lazy(() => import('./pages/operator/CustomerList.js').then((m) => ({ default: m.CustomerList })));
const CustomerCreateEdit = lazy(() => import('./pages/operator/CustomerCreateEdit.js').then((m) => ({ default: m.CustomerCreateEdit })));
const Customer360 = lazy(() => import('./pages/operator/Customer360.js').then((m) => ({ default: m.Customer360 })));
const ONTList = lazy(() => import('./pages/operator/ONTList.js').then((m) => ({ default: m.ONTList })));
const DeviceDetail = lazy(() => import('./pages/operator/DeviceDetail.js').then((m) => ({ default: m.DeviceDetail })));
const WanConfigurationPage = lazy(() => import('./pages/operator/WanConfigurationPage.js').then((m) => ({ default: m.WanConfigurationPage })));
const FiberGIS = lazy(() => import('./pages/operator/FiberGIS.js').then((m) => ({ default: m.FiberGIS })));
const Complaints = lazy(() => import('./pages/operator/Complaints.js').then((m) => ({ default: m.Complaints })));
const Technicians = lazy(() => import('./pages/operator/Technicians.js').then((m) => ({ default: m.Technicians })));
const TechnicianTest = lazy(() => import('./pages/technician/TechnicianTest.js').then((m) => ({ default: m.TechnicianTest })));
const FindProblems = lazy(() => import('./pages/operator/FindProblems.js').then((m) => ({ default: m.FindProblems })));
const AlertsAndIncidents = lazy(() => import('./pages/operator/AlertsAndIncidents.js').then((m) => ({ default: m.AlertsAndIncidents })));
const SnmpMonitoringPage = lazy(() => import('./pages/operator/SnmpMonitoringPage.js').then((m) => ({ default: m.SnmpMonitoringPage })));
const OnuFleetPage = lazy(() => import('./pages/operator/OnuFleetPage.js').then((m) => ({ default: m.OnuFleetPage })));
const NocCenterPage = lazy(() => import('./pages/operator/NocCenterPage.js').then((m) => ({ default: m.NocCenterPage })));
const NocOntProfilePage = lazy(() => import('./pages/operator/NocOntProfilePage.js').then((m) => ({ default: m.NocOntProfilePage })));
const AICommandCenter = lazy(() => import('./pages/operator/AICommandCenter.js').then((m) => ({ default: m.AICommandCenter })));
const ApprovalsWorkbench = lazy(() => import('./pages/operator/ApprovalsWorkbench.js').then((m) => ({ default: m.ApprovalsWorkbench })));
const InventoryManagement = lazy(() => import('./pages/operator/InventoryManagement.js').then((m) => ({ default: m.InventoryManagement })));
const AutomationRules = lazy(() => import('./pages/operator/AutomationRules.js').then((m) => ({ default: m.AutomationRules })));
const OperatorReports = lazy(() => import('./pages/operator/OperatorReports.js').then((m) => ({ default: m.OperatorReports })));
const OperatorSettings = lazy(() => import('./pages/operator/OperatorSettings.js').then((m) => ({ default: m.OperatorSettings })));
const PlanManagement = lazy(() => import('./pages/operator/PlanManagement.js').then((m) => ({ default: m.PlanManagement })));
const PaymentGatewaySettings = lazy(() => import('./pages/operator/PaymentGatewaySettings.js').then((m) => ({ default: m.PaymentGatewaySettings })));
const PaymentReconciliation = lazy(() => import('./pages/operator/PaymentReconciliation.js').then((m) => ({ default: m.PaymentReconciliation })));
const WarehouseInventory = lazy(() => import('./pages/operator/WarehouseInventory.js').then((m) => ({ default: m.WarehouseInventory })));
const EnterpriseAnalytics = lazy(() => import('./pages/operator/EnterpriseAnalytics.js').then((m) => ({ default: m.EnterpriseAnalytics })));
const WhatsAppChatCenter = lazy(() => import('./pages/operator/WhatsAppChatCenter.js').then((m) => ({ default: m.WhatsAppChatCenter })));
const Tr069Overview = lazy(() => import('./pages/operator/Tr069Pages.js').then((m) => ({ default: m.Tr069Overview })));
const Tr069RemoteActions = lazy(() => import('./pages/operator/Tr069Pages.js').then((m) => ({ default: m.Tr069RemoteActions })));
const Tr069ParameterExplorer = lazy(() => import('./pages/operator/Tr069Pages.js').then((m) => ({ default: m.Tr069ParameterExplorer })));
const Tr069TaskHistory = lazy(() => import('./pages/operator/Tr069Pages.js').then((m) => ({ default: m.Tr069TaskHistory })));
const Tr069UnmatchedDevices = lazy(() => import('./pages/operator/Tr069Pages.js').then((m) => ({ default: m.Tr069UnmatchedDevices })));
const Tr069CrossCheck = lazy(() => import('./pages/operator/Tr069Pages.js').then((m) => ({ default: m.Tr069CrossCheck })));
const Tr069InformLogs = lazy(() => import('./pages/operator/Tr069Pages.js').then((m) => ({ default: m.Tr069InformLogs })));
const FirmwareManagement = lazy(() => import('./pages/operator/FirmwareManagement.js').then((m) => ({ default: m.FirmwareManagement })));
const IptvManagement = lazy(() => import('./pages/operator/IptvManagement.js').then((m) => ({ default: m.IptvManagement })));
const HelpSupport = lazy(() => import('./pages/operator/HelpSupport.js').then((m) => ({ default: m.HelpSupport })));

// Technician Pages
const TechnicianLogin = lazy(() => import('./pages/technician/TechnicianLogin.js').then((m) => ({ default: m.TechnicianLogin })));
const TechnicianJobs = lazy(() => import('./pages/technician/TechnicianJobs.js').then((m) => ({ default: m.TechnicianJobs })));
const TechnicianJobDetail = lazy(() => import('./pages/technician/TechnicianJobDetail.js').then((m) => ({ default: m.TechnicianJobDetail })));

// Customer Pages
const CustomerLogin = lazy(() => import('./pages/customer/CustomerLogin.js').then((m) => ({ default: m.CustomerLogin })));
const CustomerHome = lazy(() => import('./pages/customer/CustomerHome.js').then((m) => ({ default: m.CustomerHome })));
const CustomerWiFi = lazy(() => import('./pages/customer/CustomerWiFi.js').then((m) => ({ default: m.CustomerWiFi })));
const CustomerDevices = lazy(() => import('./pages/customer/CustomerDevices.js').then((m) => ({ default: m.CustomerDevices })));
const CustomerSupport = lazy(() => import('./pages/customer/CustomerSupport.js').then((m) => ({ default: m.CustomerSupport })));
const CustomerBilling = lazy(() => import('./pages/customer/CustomerBilling.js').then((m) => ({ default: m.CustomerBilling })));

const Radius = lazy(() => import('./pages/operator/Radius.js').then((m) => ({ default: m.Radius })));
const PayPage = lazy(() => import('./pages/PayPage.js').then((m) => ({ default: m.PayPage })));
const Invoices = lazy(() => import('./pages/operator/Invoices.js').then((m) => ({ default: m.Invoices })));

const CompanyPages = lazy(() => import('./pages/company/CompanyPages.js').then((m) => ({ default: m.CompanyPages })));
const Companies = lazy(() => import('./pages/superadmin/Companies.js').then((m) => ({ default: m.Companies })));

const PageLoader: React.FC = () => (
  <div className="min-h-screen bg-page flex items-center justify-center" role="status" aria-label="Loading">
    <div className="w-8 h-8 border-2 border-brand-600 border-t-transparent rounded-full animate-spin" />
  </div>
);

const NoAccess: React.FC = () => (
  <div className="min-h-screen bg-page flex items-center justify-center p-6">
    <div className="max-w-sm text-center">
      <h1 className="text-lg font-semibold text-slate-900">You don't have access to this page</h1>
      <p className="mt-2 text-sm text-slate-500">Ask your operator admin if you need it for your work.</p>
      <Link to="/operator/dashboard" className="mt-5 inline-block text-sm font-medium text-brand-600 hover:text-brand-700">
        Go to dashboard
      </Link>
    </div>
  </div>
);

/**
 * Strict RBAC Route Guard Component
 */
interface ProtectedRouteProps {
  children: React.ReactNode;
  /** Not used for operator pages: those follow config/access.ts. */
  allowedRoles?: string[];
  portalType: 'superadmin' | 'company' | 'operator' | 'technician' | 'customer';
}

const ProtectedRoute: React.FC<ProtectedRouteProps> = ({ children, allowedRoles = [], portalType }) => {
  const { user, isAuthenticated, isLoading, isImpersonating } = useAuth();
  const location = useLocation();

  if (isLoading) return <PageLoader />;

  if (!isAuthenticated) {
    const loginPaths: Record<string, string> = {
      superadmin: '/superadmin/login',
      company: '/company/login',
      operator: '/operator/login',
      technician: '/tech/login',
      customer: '/customer/login',
    };
    return <Navigate to={loginPaths[portalType] || '/operator/login'} state={{ from: location }} replace />;
  }

  // The platform owner, or a company inside one of its own operators; the server checks which
  if (isImpersonating && ['super_admin', 'company_admin'].includes(user?.role || '') && portalType === 'operator') {
    return <>{children}</>;
  }

  // Check user role against allowed roles
  const userRole = user?.role || '';
  const allowed =
    portalType === 'operator' ? canOpenOperatorPage(userRole, location.pathname) : allowedRoles.includes(userRole);
  if (allowed) {
    return <>{children}</>;
  }

  if (portalType === 'operator' && canOpenOperatorPage(userRole, '/operator/dashboard')) {
    return <NoAccess />;
  }

  // If role does not match, route to the user's authoritative home portal
  if (userRole === 'super_admin') {
    return <Navigate to="/superadmin/dashboard" replace />;
  } else if (userRole === 'company_admin') {
    return <Navigate to="/company/dashboard" replace />;
  } else if (userRole === 'technician') {
    return <Navigate to="/tech/jobs" replace />;
  } else if (userRole === 'customer') {
    return <Navigate to="/customer/home" replace />;
  } else {
    return <Navigate to="/operator/dashboard" replace />;
  }
};

/**
 * Smart Root Redirector based on authenticated session
 */
const RootRedirect: React.FC = () => {
  const { user, isAuthenticated, isLoading } = useAuth();
  const { ownSite, ready } = useBrand();

  if (isLoading || !ready) return <PageLoader />;

  if (!isAuthenticated) {
    if (ownSite) return <Navigate to={ownSite === 'company' ? '/company/login' : '/customer/login'} replace />;
    return <LandingPage />;
  }

  const role = user?.role;
  if (role === 'super_admin') {
    return <Navigate to="/superadmin/dashboard" replace />;
  } else if (role === 'company_admin') {
    return <Navigate to="/company/dashboard" replace />;
  } else if (role === 'technician') {
    return <Navigate to="/tech/jobs" replace />;
  } else if (role === 'customer') {
    return <Navigate to="/customer/home" replace />;
  } else {
    return <Navigate to="/operator/dashboard" replace />;
  }
};

export function App() {
  return (
    <AuthProvider>
      <LanguageProvider>
      <ThemeProvider>
      <BrandProvider>
        <BrowserRouter>
        <FeedbackHost />
        <TwoStepQuestion />
        <Suspense fallback={<PageLoader />}>
        <Routes>
          {/* Smart Root Route */}
          <Route path="/" element={<RootRedirect />} />

          {/* Super Admin Console Logins & Protected Routes */}
          <Route path="/superadmin/login" element={<SuperAdminLogin />} />
          <Route path="/company/login" element={<SuperAdminLogin key="company" company />} />
          <Route
            path="/company/:page"
            element={
              <ProtectedRoute allowedRoles={['company_admin']} portalType="company">
                <CompanyPages />
              </ProtectedRoute>
            }
          />
          <Route
            path="/superadmin/companies"
            element={
              <ProtectedRoute allowedRoles={['super_admin']} portalType="superadmin">
                <Companies />
              </ProtectedRoute>
            }
          />
          <Route
            path="/superadmin/dashboard"
            element={
              <ProtectedRoute allowedRoles={['super_admin']} portalType="superadmin">
                <SuperAdminDashboard />
              </ProtectedRoute>
            }
          />
          <Route
            path="/superadmin/pending-mappings"
            element={
              <ProtectedRoute allowedRoles={['super_admin']} portalType="superadmin">
                <PendingOperatorMapping />
              </ProtectedRoute>
            }
          />
          <Route
            path="/superadmin/tenants"
            element={
              <ProtectedRoute allowedRoles={['super_admin']} portalType="superadmin">
                <TenantList />
              </ProtectedRoute>
            }
          />
          <Route
            path="/superadmin/tenants/:id"
            element={
              <ProtectedRoute allowedRoles={['super_admin']} portalType="superadmin">
                <TenantDetail />
              </ProtectedRoute>
            }
          />
          <Route
            path="/superadmin/users"
            element={
              <ProtectedRoute allowedRoles={['super_admin']} portalType="superadmin">
                <UsersAndRoles />
              </ProtectedRoute>
            }
          />
          <Route
            path="/superadmin/plans"
            element={
              <ProtectedRoute allowedRoles={['super_admin']} portalType="superadmin">
                <PlansAndRevenue />
              </ProtectedRoute>
            }
          />
          <Route
            path="/superadmin/health"
            element={
              <ProtectedRoute allowedRoles={['super_admin']} portalType="superadmin">
                <SystemHealth />
              </ProtectedRoute>
            }
          />
          <Route
            path="/superadmin/audit"
            element={
              <ProtectedRoute allowedRoles={['super_admin']} portalType="superadmin">
                <GlobalAudit />
              </ProtectedRoute>
            }
          />
          <Route
            path="/superadmin/incidents"
            element={
              <ProtectedRoute allowedRoles={['super_admin']} portalType="superadmin">
                <AlertsAndIncidents />
              </ProtectedRoute>
            }
          />
          <Route
            path="/superadmin/settings"
            element={
              <ProtectedRoute allowedRoles={['super_admin']} portalType="superadmin">
                <SuperAdminSettings />
              </ProtectedRoute>
            }
          />

          {/* Operator NOC Portal Logins & Protected Routes */}
          <Route path="/operator/login" element={<OperatorLogin />} />
          <Route path="/login" element={<OperatorLogin />} />
          <Route
            path="/operator/dashboard"
            element={
              <ProtectedRoute portalType="operator">
                <OperatorDashboard />
              </ProtectedRoute>
            }
          />
          <Route
            path="/operator/customers"
            element={
              <ProtectedRoute portalType="operator">
                <CustomerList />
              </ProtectedRoute>
            }
          />
          <Route
            path="/operator/customers/new"
            element={
              <ProtectedRoute portalType="operator">
                <CustomerCreateEdit />
              </ProtectedRoute>
            }
          />
          <Route
            path="/operator/customers/:id"
            element={
              <ProtectedRoute portalType="operator">
                <Customer360 />
              </ProtectedRoute>
            }
          />
          <Route
            path="/operator/devices"
            element={
              <ProtectedRoute portalType="operator">
                <ONTList />
              </ProtectedRoute>
            }
          />
          <Route
            path="/operator/fleet"
            element={
              <ProtectedRoute portalType="operator">
                <ONTList />
              </ProtectedRoute>
            }
          />
          <Route
            path="/operator/pending-mappings"
            element={<Navigate to="/operator/devices" replace />}
          />
          <Route
            path="/operator/devices/:id"
            element={
              <ProtectedRoute portalType="operator">
                <DeviceDetail />
              </ProtectedRoute>
            }
          />
          <Route
            path="/operator/wan"
            element={
              <ProtectedRoute portalType="operator">
                <WanConfigurationPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/operator/tr069/wan"
            element={
              <ProtectedRoute portalType="operator">
                <WanConfigurationPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/operator/tr069/overview"
            element={
              <ProtectedRoute portalType="operator">
                <Tr069Overview />
              </ProtectedRoute>
            }
          />
          <Route
            path="/operator/tr069/actions"
            element={
              <ProtectedRoute portalType="operator">
                <Tr069RemoteActions />
              </ProtectedRoute>
            }
          />
          <Route
            path="/operator/tr069/parameters"
            element={
              <ProtectedRoute portalType="operator">
                <Tr069ParameterExplorer />
              </ProtectedRoute>
            }
          />
          <Route
            path="/operator/tr069/tasks"
            element={
              <ProtectedRoute portalType="operator">
                <Tr069TaskHistory />
              </ProtectedRoute>
            }
          />
          <Route
            path="/operator/tr069/unmatched"
            element={
              <ProtectedRoute portalType="operator">
                <Tr069UnmatchedDevices />
              </ProtectedRoute>
            }
          />
          <Route
            path="/operator/tr069/cross-check"
            element={
              <ProtectedRoute portalType="operator">
                <Tr069CrossCheck />
              </ProtectedRoute>
            }
          />
          <Route
            path="/operator/tr069/informs"
            element={
              <ProtectedRoute portalType="operator">
                <Tr069InformLogs />
              </ProtectedRoute>
            }
          />
          <Route
            path="/operator/firmware"
            element={
              <ProtectedRoute portalType="operator">
                <FirmwareManagement />
              </ProtectedRoute>
            }
          />
          <Route
            path="/operator/iptv"
            element={
              <ProtectedRoute portalType="operator">
                <IptvManagement />
              </ProtectedRoute>
            }
          />
          <Route
            path="/operator/help"
            element={
              <ProtectedRoute portalType="operator">
                <HelpSupport />
              </ProtectedRoute>
            }
          />
          <Route
            path="/operator/gis"
            element={
              <ProtectedRoute portalType="operator">
                <FiberGIS />
              </ProtectedRoute>
            }
          />
          <Route
            path="/operator/snmp"
            element={
              <ProtectedRoute portalType="operator">
                <SnmpMonitoringPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/operator/onu-fleet"
            element={
              <ProtectedRoute portalType="operator">
                <OnuFleetPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/operator/noc"
            element={
              <ProtectedRoute portalType="operator">
                <NocCenterPage section="dashboard" />
              </ProtectedRoute>
            }
          />
          <Route
            path="/operator/noc/olts"
            element={
              <ProtectedRoute portalType="operator">
                <NocCenterPage section="olts" />
              </ProtectedRoute>
            }
          />
          <Route
            path="/operator/noc/pon"
            element={
              <ProtectedRoute portalType="operator">
                <NocCenterPage section="pon" />
              </ProtectedRoute>
            }
          />
          <Route
            path="/operator/noc/onts"
            element={
              <ProtectedRoute portalType="operator">
                <NocCenterPage section="onts" />
              </ProtectedRoute>
            }
          />
          <Route
            path="/operator/noc/ont/:targetId/:ponPort/:onuIndex"
            element={
              <ProtectedRoute portalType="operator">
                <NocOntProfilePage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/operator/noc/optical"
            element={
              <ProtectedRoute portalType="operator">
                <NocCenterPage section="optical" />
              </ProtectedRoute>
            }
          />
          <Route
            path="/operator/noc/alerts"
            element={
              <ProtectedRoute portalType="operator">
                <NocCenterPage section="alerts" />
              </ProtectedRoute>
            }
          />
          <Route
            path="/operator/noc/history"
            element={
              <ProtectedRoute portalType="operator">
                <NocCenterPage section="history" />
              </ProtectedRoute>
            }
          />
          <Route
            path="/operator/noc/reports"
            element={
              <ProtectedRoute portalType="operator">
                <NocCenterPage section="reports" />
              </ProtectedRoute>
            }
          />
          <Route
            path="/operator/noc/snmp-config"
            element={
              <ProtectedRoute portalType="operator">
                <NocCenterPage section="snmp-config" />
              </ProtectedRoute>
            }
          />
          <Route
            path="/operator/noc/vendors"
            element={
              <ProtectedRoute portalType="operator">
                <NocCenterPage section="vendors" />
              </ProtectedRoute>
            }
          />
          <Route
            path="/operator/noc/logs"
            element={
              <ProtectedRoute portalType="operator">
                <NocCenterPage section="logs" />
              </ProtectedRoute>
            }
          />
          <Route
            path="/operator/plans"
            element={
              <ProtectedRoute portalType="operator">
                <PlanManagement />
              </ProtectedRoute>
            }
          />
          <Route
            path="/operator/approvals"
            element={
              <ProtectedRoute portalType="operator">
                <ApprovalsWorkbench />
              </ProtectedRoute>
            }
          />
          <Route
            path="/operator/inventory"
            element={
              <ProtectedRoute portalType="operator">
                <InventoryManagement />
              </ProtectedRoute>
            }
          />
          <Route
            path="/operator/automation"
            element={
              <ProtectedRoute portalType="operator">
                <AutomationRules />
              </ProtectedRoute>
            }
          />
          <Route
            path="/operator/problems"
            element={
              <ProtectedRoute portalType="operator">
                <FindProblems />
              </ProtectedRoute>
            }
          />
          <Route
            path="/operator/incidents"
            element={
              <ProtectedRoute portalType="operator">
                <AlertsAndIncidents />
              </ProtectedRoute>
            }
          />
          <Route
            path="/operator/tickets"
            element={
              <ProtectedRoute portalType="operator">
                <Complaints />
              </ProtectedRoute>
            }
          />
          <Route
            path="/operator/technicians"
            element={
              <ProtectedRoute portalType="operator">
                <Technicians />
              </ProtectedRoute>
            }
          />
          <Route
            path="/operator/ai"
            element={
              <ProtectedRoute portalType="operator">
                <AICommandCenter />
              </ProtectedRoute>
            }
          />
          <Route
            path="/operator/reports"
            element={
              <ProtectedRoute portalType="operator">
                <OperatorReports />
              </ProtectedRoute>
            }
          />
          <Route
            path="/operator/settings"
            element={
              <ProtectedRoute portalType="operator">
                <OperatorSettings />
              </ProtectedRoute>
            }
          />
          <Route path="/pay/:token" element={<PayPage />} />
          <Route
            path="/operator/radius"
            element={
              <ProtectedRoute portalType="operator">
                <Radius />
              </ProtectedRoute>
            }
          />
          <Route
            path="/operator/billing/invoices"
            element={
              <ProtectedRoute portalType="operator">
                <Invoices />
              </ProtectedRoute>
            }
          />
          <Route
            path="/operator/payments/gateways"
            element={
              <ProtectedRoute portalType="operator">
                <PaymentGatewaySettings />
              </ProtectedRoute>
            }
          />
          <Route
            path="/operator/payments/reconciliation"
            element={
              <ProtectedRoute portalType="operator">
                <PaymentReconciliation />
              </ProtectedRoute>
            }
          />
          <Route
            path="/operator/inventory/warehouse"
            element={
              <ProtectedRoute portalType="operator">
                <WarehouseInventory />
              </ProtectedRoute>
            }
          />
          <Route
            path="/operator/analytics"
            element={
              <ProtectedRoute portalType="operator">
                <EnterpriseAnalytics />
              </ProtectedRoute>
            }
          />
          <Route
            path="/operator/whatsapp"
            element={
              <ProtectedRoute portalType="operator">
                <WhatsAppChatCenter />
              </ProtectedRoute>
            }
          />
          <Route
            path="/operator/whatsapp-chat"
            element={
              <ProtectedRoute portalType="operator">
                <WhatsAppChatCenter />
              </ProtectedRoute>
            }
          />
          <Route
            path="/operator/leads"
            element={
              <ProtectedRoute portalType="operator">
                <WhatsAppChatCenter />
              </ProtectedRoute>
            }
          />

          {/* Field Technician Portal Logins & Protected Routes */}
          <Route path="/tech/login" element={<TechnicianLogin />} />
          <Route path="/technician/login" element={<TechnicianLogin />} />
          <Route
            path="/tech/jobs"
            element={
              <ProtectedRoute allowedRoles={['technician', 'operator_admin']} portalType="technician">
                <TechnicianJobs />
              </ProtectedRoute>
            }
          />
          <Route
            path="/tech/jobs/:id"
            element={
              <ProtectedRoute allowedRoles={['technician', 'operator_admin']} portalType="technician">
                <TechnicianJobDetail />
              </ProtectedRoute>
            }
          />
          <Route
            path="/tech/diagnostics"
            element={
              <ProtectedRoute allowedRoles={['technician', 'operator_admin']} portalType="technician">
                <TechnicianTest />
              </ProtectedRoute>
            }
          />

          {/* Customer Portal Logins & Protected Routes */}
          <Route path="/customer/login" element={<CustomerLogin />} />
          <Route
            path="/customer/home"
            element={
              <ProtectedRoute allowedRoles={['customer', 'operator_admin']} portalType="customer">
                <CustomerHome />
              </ProtectedRoute>
            }
          />
          <Route
            path="/customer/billing"
            element={
              <ProtectedRoute allowedRoles={['customer', 'operator_admin']} portalType="customer">
                <CustomerBilling />
              </ProtectedRoute>
            }
          />
          <Route
            path="/customer/wifi"
            element={
              <ProtectedRoute allowedRoles={['customer', 'operator_admin']} portalType="customer">
                <CustomerWiFi />
              </ProtectedRoute>
            }
          />
          <Route
            path="/customer/devices"
            element={
              <ProtectedRoute allowedRoles={['customer', 'operator_admin']} portalType="customer">
                <CustomerDevices />
              </ProtectedRoute>
            }
          />
          <Route
            path="/customer/test"
            element={
              <ProtectedRoute allowedRoles={['customer', 'operator_admin']} portalType="customer">
                <CustomerHome />
              </ProtectedRoute>
            }
          />
          <Route
            path="/customer/support"
            element={
              <ProtectedRoute allowedRoles={['customer', 'operator_admin']} portalType="customer">
                <CustomerSupport />
              </ProtectedRoute>
            }
          />

          {/* Catch-all fallback */}
          <Route path="*" element={<RootRedirect />} />
        </Routes>
        </Suspense>
      </BrowserRouter>
      </BrandProvider>
      </ThemeProvider>
      </LanguageProvider>
    </AuthProvider>
  );
}

export default App;
