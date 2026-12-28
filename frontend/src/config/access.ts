/**
 * Which staff roles see which operator pages. The server enforces its own rules
 * (backend/src/middleware/operatorAccess.ts); this keeps the menu and routes in line with them.
 * The longest matching path wins.
 */
const EVERYONE = ['operator_admin', 'noc_operator', 'support_agent', 'fiber_planner', 'accountant'];
const DESK = ['operator_admin', 'noc_operator', 'support_agent'];
const NOC = ['operator_admin', 'noc_operator'];
const PLANT = [...DESK, 'fiber_planner'];
const MONEY = ['operator_admin', 'accountant'];

const PAGE_ROLES: Record<string, string[]> = {
  '/operator': NOC,
  '/operator/dashboard': EVERYONE,
  '/operator/help': EVERYONE,
  '/operator/customers': [...DESK, 'accountant'],
  '/operator/customers/new': DESK,
  '/operator/devices': PLANT,
  '/operator/fleet': PLANT,
  '/operator/wan': DESK,
  '/operator/tr069': DESK,
  '/operator/tr069/actions': NOC,
  '/operator/tr069/unmatched': NOC,
  '/operator/iptv': DESK,
  '/operator/gis': [...PLANT, 'technician'],
  '/operator/snmp': PLANT,
  '/operator/onu-fleet': PLANT,
  '/operator/noc': PLANT,
  '/operator/plans': [...NOC, 'accountant'],
  '/operator/incidents': DESK,
  '/operator/tickets': DESK,
  '/operator/settings': ['operator_admin'],
  '/operator/payments/gateways': ['operator_admin'],
  '/operator/payments/reconciliation': MONEY,
  '/operator/billing/invoices': [...DESK, 'accountant'],
  '/operator/radius': DESK,
  '/operator/inventory/warehouse': [...NOC, 'accountant'],
  '/operator/analytics': [...NOC, 'accountant'],
  '/operator/whatsapp': DESK,
  '/operator/whatsapp-chat': DESK,
  '/operator/leads': DESK,
};

export const operatorPageRoles = (pathname: string): string[] => {
  const match = Object.keys(PAGE_ROLES)
    .filter((path) => pathname === path || pathname.startsWith(`${path}/`))
    .sort((a, b) => b.length - a.length)[0];
  return match ? PAGE_ROLES[match] : NOC;
};

export const canOpenOperatorPage = (role: string | undefined, pathname: string) =>
  role === 'super_admin' || operatorPageRoles(pathname).includes(role || '');
