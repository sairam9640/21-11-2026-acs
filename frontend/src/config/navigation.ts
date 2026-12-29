import {
  Activity,
  BarChart3,
  Boxes,
  Building2,
  CreditCard,
  Home,
  LifeBuoy,
  Map,
  Network,
  Router,
  Settings,
  Shield,
  Siren,
  Users,
} from 'lucide-react';

export type Lang = 'en' | 'te';
export type Text = { en: string; te: string };

export interface NavPage {
  label: Text;
  path: string;
  /** Other addresses that belong to this page */
  also?: string[];
  exact?: boolean;
}
export interface NavArea {
  id: string;
  label: Text;
  icon: React.ComponentType<{ className?: string }>;
  groups: Array<{ title?: Text; pages: NavPage[] }>;
}

const p = (path: string, en: string, te: string, more: Partial<NavPage> = {}): NavPage => ({ path, label: { en, te }, ...more });

export const OPERATOR_AREAS: NavArea[] = [
  { id: 'home', label: { en: 'Home', te: 'హోమ్' }, icon: Home, groups: [{ pages: [p('/operator/dashboard', 'Dashboard', 'డ్యాష్‌బోర్డ్')] }] },
  {
    id: 'customers',
    label: { en: 'Customers', te: 'కస్టమర్లు' },
    icon: Users,
    groups: [
      { pages: [p('/operator/customers', 'All customers', 'అందరు కస్టమర్లు')] },
      {
        title: { en: 'Contact', te: 'సంప్రదింపులు' },
        pages: [p('/operator/whatsapp-chat', 'WhatsApp and leads', 'వాట్సాప్, కొత్త విచారణలు', { also: ['/operator/whatsapp', '/operator/leads'] })],
      },
      { title: { en: 'Services', te: 'సేవలు' }, pages: [p('/operator/iptv', 'IPTV', 'IPTV')] },
    ],
  },
  {
    id: 'routers',
    label: { en: 'Routers', te: 'రూటర్లు' },
    icon: Router,
    groups: [
      {
        pages: [
          p('/operator/devices', 'All routers', 'అన్ని రూటర్లు', { also: ['/operator/fleet'] }),
          p('/operator/tr069/unmatched', 'New routers to add', 'చేర్చాల్సిన కొత్త రూటర్లు', { also: ['/operator/pending-mappings'] }),
          p('/operator/wan', 'Internet settings (WAN)', 'ఇంటర్నెట్ సెట్టింగ్స్ (WAN)', { also: ['/operator/tr069/wan'] }),
          p('/operator/firmware', 'Firmware', 'ఫర్మ్‌వేర్'),
        ],
      },
      {
        title: { en: 'ACS server', te: 'ACS సర్వర్' },
        pages: [
          p('/operator/tr069/overview', 'ACS overview', 'ACS స్థితి'),
          p('/operator/tr069/actions', 'Remote actions', 'రిమోట్ చర్యలు'),
          p('/operator/tr069/parameters', 'Router parameters', 'రూటర్ పారామీటర్లు'),
          p('/operator/tr069/tasks', 'Changes sent', 'పంపిన మార్పులు'),
          p('/operator/tr069/informs', 'Check-ins and faults', 'చెక్-ఇన్‌లు, లోపాలు'),
          p('/operator/tr069/cross-check', 'Compare with OLT', 'OLT‌తో పోలిక'),
        ],
      },
    ],
  },
  {
    id: 'network',
    label: { en: 'Network', te: 'నెట్‌వర్క్' },
    icon: Network,
    groups: [
      {
        pages: [
          p('/operator/noc', 'Network overview', 'నెట్‌వర్క్ స్థితి', { exact: true }),
          p('/operator/noc/olts', 'OLTs', 'OLT లు'),
          p('/operator/noc/pon', 'PON ports', 'PON పోర్టులు'),
          p('/operator/noc/onts', 'ONTs', 'ONT లు', { also: ['/operator/noc/ont'] }),
          p('/operator/noc/optical', 'Fibre signal', 'ఫైబర్ సిగ్నల్'),
          p('/operator/radius', 'PPPoE sign-in (RADIUS)', 'PPPoE లాగిన్ (RADIUS)'),
          p('/operator/onu-fleet', 'ONUs by PON port', 'PON వారీగా ONU లు'),
        ],
      },
      {
        title: { en: 'SNMP', te: 'SNMP' },
        pages: [
          p('/operator/snmp', 'SNMP monitor', 'SNMP మానిటర్'),
          p('/operator/noc/snmp-config', 'SNMP setup', 'SNMP సెటప్'),
          p('/operator/noc/vendors', 'OLT brands', 'OLT బ్రాండ్లు'),
          p('/operator/noc/logs', 'Collection log', 'సేకరణ లాగ్'),
        ],
      },
    ],
  },
  { id: 'map', label: { en: 'Fibre map', te: 'ఫైబర్ మ్యాప్' }, icon: Map, groups: [{ pages: [p('/operator/gis', 'Fibre map', 'ఫైబర్ మ్యాప్')] }] },
  {
    id: 'problems',
    label: { en: 'Problems', te: 'సమస్యలు' },
    icon: Siren,
    groups: [
      {
        pages: [
          p('/operator/problems', 'Find the problem', 'సమస్య ఎక్కడ ఉంది'),
          p('/operator/tickets', 'Complaints', 'కంప్లైంట్లు'),
          p('/operator/incidents', 'Outages', 'నెట్‌వర్క్ అంతరాయాలు'),
          p('/operator/noc/alerts', 'Network alerts', 'నెట్‌వర్క్ హెచ్చరికలు'),
          p('/operator/technicians', 'Technicians', 'టెక్నీషియన్లు'),
          p('/operator/ai', 'AI assistant', 'AI సహాయకుడు'),
        ],
      },
    ],
  },
  {
    id: 'billing',
    label: { en: 'Billing', te: 'బిల్లింగ్' },
    icon: CreditCard,
    groups: [
      {
        pages: [
          p('/operator/plans', 'Plans and renewals', 'ప్లాన్లు, గడువులు'),
          p('/operator/billing/invoices', 'Invoices', 'ఇన్వాయిస్‌లు'),
          p('/operator/payments/reconciliation', 'Payments received', 'వచ్చిన చెల్లింపులు'),
          p('/operator/payments/gateways', 'Payment setup', 'చెల్లింపు సెటప్'),
        ],
      },
    ],
  },
  {
    id: 'reports',
    label: { en: 'Reports', te: 'రిపోర్టులు' },
    icon: BarChart3,
    groups: [
      {
        pages: [
          p('/operator/reports', 'Business reports', 'వ్యాపార రిపోర్టులు'),
          p('/operator/analytics', 'Analytics', 'విశ్లేషణ'),
          p('/operator/noc/history', 'Network history', 'నెట్‌వర్క్ చరిత్ర'),
          p('/operator/noc/reports', 'Excel downloads', 'ఎక్సెల్ డౌన్‌లోడ్లు'),
        ],
      },
    ],
  },
  {
    id: 'stock',
    label: { en: 'Stock', te: 'స్టాక్' },
    icon: Boxes,
    groups: [
      {
        pages: [
          p('/operator/inventory', 'Stock items', 'స్టాక్ వస్తువులు', { exact: true }),
          p('/operator/inventory/warehouse', 'Warehouse', 'గోదాము'),
        ],
      },
    ],
  },
  {
    id: 'settings',
    label: { en: 'Settings', te: 'సెట్టింగ్స్' },
    icon: Settings,
    groups: [
      {
        pages: [
          p('/operator/settings', 'Company and staff', 'సంస్థ, సిబ్బంది'),
          p('/operator/automation', 'Automatic rules', 'ఆటోమేటిక్ నియమాలు'),
          p('/operator/approvals', 'Approvals', 'అనుమతులు'),
          p('/operator/help', 'Help', 'సహాయం'),
        ],
      },
    ],
  },
];

const single = (id: string, icon: NavArea['icon'], page: NavPage, short: Text): NavArea => ({ id, icon, label: short, groups: [{ pages: [page] }] });

export const SUPERADMIN_AREAS: NavArea[] = [
  single('sa-dash', Home, p('/superadmin/dashboard', 'Platform dashboard', 'ప్లాట్‌ఫారమ్ డ్యాష్‌బోర్డ్'), { en: 'Home', te: 'హోమ్' }),
  {
    id: 'sa-tenants',
    label: { en: 'Companies', te: 'కంపెనీలు' },
    icon: Building2,
    groups: [{ pages: [p('/superadmin/companies', 'Companies', 'కంపెనీలు'), p('/superadmin/tenants', 'Operators', 'ఆపరేటర్లు')] }],
  },
  single('sa-map', Router, p('/superadmin/pending-mappings', 'Routers without an ISP', 'ISP లేని రూటర్లు'), { en: 'Routers', te: 'రూటర్లు' }),
  single('sa-users', Users, p('/superadmin/users', 'Users and roles', 'యూజర్లు, రోల్స్'), { en: 'Users', te: 'యూజర్లు' }),
  single('sa-plans', CreditCard, p('/superadmin/plans', 'Plans and revenue', 'ప్లాన్లు, రాబడి'), { en: 'Plans', te: 'ప్లాన్లు' }),
  {
    id: 'sa-health',
    label: { en: 'Health', te: 'స్థితి' },
    icon: Activity,
    groups: [{ pages: [p('/superadmin/health', 'System health', 'సిస్టమ్ స్థితి'), p('/superadmin/incidents', 'Problems', 'సమస్యలు')] }],
  },
  single('sa-audit', Shield, p('/superadmin/audit', 'Audit log', 'ఆడిట్ లాగ్'), { en: 'Audit', te: 'ఆడిట్' }),
  single('sa-set', Settings, p('/superadmin/settings', 'Platform settings', 'ప్లాట్‌ఫారమ్ సెట్టింగ్స్'), { en: 'Settings', te: 'సెట్టింగ్స్' }),
];

export const COMPANY_AREAS: NavArea[] = [
  single('co-home', Home, p('/company/dashboard', 'Company', 'కంపెనీ'), { en: 'Home', te: 'హోమ్' }),
  single('co-ops', Building2, p('/company/operators', 'Operators', 'ఆపరేటర్లు'), { en: 'Operators', te: 'ఆపరేటర్లు' }),
  single('co-admins', Users, p('/company/admins', 'Company admins', 'కంపెనీ అడ్మిన్లు'), { en: 'Admins', te: 'అడ్మిన్లు' }),
];

export const CUSTOMER_AREAS: NavArea[] = [
  single('c-home', Home, p('/customer/home', 'Home', 'హోమ్'), { en: 'Home', te: 'హోమ్' }),
  single('c-wifi', Router, p('/customer/wifi', 'Wi-Fi', 'Wi-Fi'), { en: 'Wi-Fi', te: 'Wi-Fi' }),
  single('c-dev', Network, p('/customer/devices', 'Connected devices', 'కనెక్ట్ అయిన పరికరాలు'), { en: 'Devices', te: 'పరికరాలు' }),
  single('c-bill', CreditCard, p('/customer/billing', 'Bills', 'బిల్లులు'), { en: 'Bills', te: 'బిల్లులు' }),
  single('c-sup', LifeBuoy, p('/customer/support', 'Help', 'సహాయం'), { en: 'Help', te: 'సహాయం' }),
];

const under = (pathname: string, path: string) => pathname === path || pathname.startsWith(`${path}/`);

/** How closely a page fits an address; the longest fit is the open page. */
export const pageMatch = (page: NavPage, pathname: string): number => {
  if (page.exact ? pathname === page.path : under(pathname, page.path)) return page.path.length + 1;
  return Math.max(0, ...(page.also || []).filter((a) => under(pathname, a)).map((a) => a.length));
};
