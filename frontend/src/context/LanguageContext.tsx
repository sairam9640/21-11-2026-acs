import React, { createContext, useContext, useState, useEffect } from 'react';

export type Language = 'en' | 'te';

export interface Translations {
  [key: string]: {
    en: string;
    te: string;
  };
}

export const translations: Translations = {
  // Brand & Header
  brandTitle: { en: 'AI ISP OS & ACS Core', te: 'ఏఐ ఐఎస్పీ ఓఎస్ & ఏసీఎస్ కోర్' },
  brandSubtitle: { en: 'Carrier-Grade CWMP Engine & Broadband Automation', te: 'టెలికాం గ్రేడ్ CWMP ఇంజిన్ & బ్రాడ్‌బ్యాండ్ ఆటోమేషన్' },
  language: { en: 'English', te: 'తెలుగు' },
  selectLanguage: { en: 'Language', te: 'భాష' },

  // Nav Items
  navPortals: { en: 'Portals', te: 'పోర్టల్స్' },
  navSpeedtest: { en: 'Speedtest', te: 'స్పీడ్‌టెస్ట్' },
  navFeatures: { en: 'Features', te: 'ఫీచర్లు' },
  navSecurity: { en: 'Security', te: 'సెక్యూరిటీ' },
  navLogin: { en: 'Operator Login', te: 'ఆపరేటర్ లాగిన్' },

  // Hero Section
  heroBadge: { en: 'Next-Gen TR-069 / TR-181 ACS Cloud', te: 'నెక్స్ట్-జెన్ TR-069 / TR-181 ఏసీఎస్ క్లౌడ్' },
  heroTitle1: { en: 'Autonomous ACS & ISP Operating System', te: 'ఆటోమేటెడ్ ఏసీఎస్ & ఐఎస్పీ ఆపరేటింగ్ సిస్టమ్' },
  heroTitle2: { en: 'Zero-Touch ONT Configuration & Live Diagnostics', te: 'జీరో-టచ్ రూటర్ కాన్ఫిగరేషన్ & లైవ్ డయాగ్నోస్టిక్స్' },
  heroDesc: {
    en: 'Real-time TR-069 CWMP stack, dynamic WAN & VLAN slot provisioning, multi-vendor ONT support (Syrotech, Genexis, Huawei, ZTE, TP-Link, Realtek, Netlink), and built-in bandwidth speedtest.',
    te: 'రియల్-టైమ్ TR-069 CWMP స్టాక్, డైనమిక్ వ్యాన్ & వీలాన్ స్లాట్ ప్రొవిజనింగ్, మల్టీ-వెండర్ ONT మద్దతు (సైరోటెక్, జెనెసిస్, హువాయి, ZTE, టిపి-లింక్, రియల్టెక్), మరియు అంతర్నిర్మిత స్పీడ్‌టెస్ట్.'
  },
  heroCtaOperator: { en: 'Operator sign in', te: 'ఆపరేటర్ లాగిన్' },
  heroCtaSpeedtest: { en: 'Run Live Speedtest', te: 'లైవ్ స్పీడ్‌టెస్ట్ ప్రారంభించు' },

  // Quick Portal Access Cards
  portalHeading: { en: 'Choose your portal', te: 'మీ పోర్టల్ ఎంచుకోండి' },
  portalSubheading: { en: 'Select your operational dashboard to access ACS controls', te: 'మీ బాధ్యతకు అనుగుణంగా తగిన పోర్టల్‌ను ఎంచుకోండి' },
  portalOperator: { en: 'Operator', te: 'ఆపరేటర్' },
  portalOperatorDesc: { en: 'Routers, OLTs, customers, billing and staff for one ISP.', te: 'ఒక ISP కి సంబంధించిన రూటర్లు, OLTలు, కస్టమర్లు, బిల్లింగ్, సిబ్బంది.' },
  portalSuperadmin: { en: 'Super admin', te: 'సూపర్ అడ్మిన్' },
  portalSuperadminDesc: { en: 'Create ISPs, set their plans and watch the whole platform.', te: 'కొత్త ISPలను సృష్టించండి, వారి ప్లాన్లు సెట్ చేయండి, సిస్టమ్ మొత్తాన్ని చూడండి.' },
  portalSubscriber: { en: 'Customer', te: 'కస్టమర్' },
  portalSubscriberDesc: { en: 'Pay bills, change the Wi-Fi password and raise a complaint.', te: 'బిల్లు కట్టండి, వైఫై పాస్‌వర్డ్ మార్చండి, ఫిర్యాదు ఇవ్వండి.' },
  portalTech: { en: 'Technician', te: 'టెక్నీషియన్' },
  portalTechDesc: { en: 'Assigned jobs, checklists and signal readings on a phone.', te: 'కేటాయించిన పనులు, చెక్‌లిస్ట్, సిగ్నల్ రీడింగ్‌లు ఫోన్‌లోనే.' },

  // Speedtest Section
  speedtestHeading: { en: 'Speed test', te: 'స్పీడ్ టెస్ట్' },
  speedtestSubheading: { en: 'Measures the speed between your device and this server.', te: 'మీ పరికరం నుంచి ఈ సర్వర్ వరకు ఉన్న స్పీడ్‌ను కొలుస్తుంది.' },
  startSpeedtest: { en: 'Start Speed Test', te: 'స్పీడ్ టెస్ట్ ప్రారంభించు' },
  testingPing: { en: 'Testing Ping & Jitter...', te: 'పింగ్ & జిట్టర్ తనిఖీ చేస్తోంది...' },
  testingDownload: { en: 'Testing Download Throughput...', te: 'డౌన్‌లోడ్ స్పీడ్ పరీక్షిస్తోంది...' },
  testingUpload: { en: 'Testing Upload Throughput...', te: 'అప్‌లోడ్ స్పీడ్ పరీక్షిస్తోంది...' },
  testCompleted: { en: 'Speedtest Completed', te: 'స్పీడ్‌టెస్ట్ విజయవంతంగా పూర్తయింది' },
  pingLabel: { en: 'Latency / Ping', te: 'లేటెన్సీ / పింగ్' },
  jitterLabel: { en: 'Jitter', te: 'జిట్టర్' },
  downloadLabel: { en: 'Download Speed', te: 'డౌన్‌లోడ్ స్పీడ్' },
  uploadLabel: { en: 'Upload Speed', te: 'అప్‌లోడ్ స్పీడ్' },
  serverLabel: { en: 'Speedtest Node', te: 'స్పీడ్‌టెస్ట్ సర్వర్' },

  // Live ACS Capabilities
  featuresHeading: { en: 'What you can do', te: 'ఏమేమి చేయవచ్చు' },
  feat1Title: { en: 'Configure routers remotely', te: 'రూటర్లను దూరం నుంచే సెట్ చేయండి' },
  feat1Desc: { en: 'Set WAN, VLAN and Wi-Fi over TR-069, on both TR-098 and TR-181 routers.', te: 'TR-069 ద్వారా WAN, VLAN, వైఫై సెట్ చేయండి. TR-098, TR-181 రెండు రకాల రూటర్లకూ పనిచేస్తుంది.' },
  feat2Title: { en: 'Mix router brands', te: 'వేర్వేరు కంపెనీల రూటర్లు' },
  feat2Desc: { en: 'The system detects the model and skips settings that router does not support.', te: 'మోడల్‌ను గుర్తించి, ఆ రూటర్ సపోర్ట్ చేయని సెట్టింగ్‌లను పంపకుండా వదిలేస్తుంది.' },
  feat3Title: { en: 'Find faults quickly', te: 'సమస్యను త్వరగా గుర్తించండి' },
  feat3Desc: { en: 'Run ping and traceroute, and check optical power for each customer.', te: 'పింగ్, ట్రేస్‌రూట్ నడపండి. ప్రతి కస్టమర్ ఆప్టికల్ పవర్ చూడండి.' },
  feat4Title: { en: 'See router sessions live', te: 'రూటర్ సెషన్లను లైవ్‌గా చూడండి' },
  feat4Desc: { en: 'See when each router last reported, and ask it to connect now.', te: 'ప్రతి రూటర్ చివరిగా ఎప్పుడు రిపోర్ట్ చేసిందో చూడండి, వెంటనే కనెక్ట్ అవ్వమని అడగండి.' },

  // Footer
  footerRights: { en: 'All Rights Reserved. Carrier-Grade Broadband Management.', te: 'సర్వ హక్కులు ప్రత్యేకించబడ్డాయి. టెలికాం బ్రాడ్‌బ్యాండ్ మేనేజ్‌మెంట్.' },
  footerTagline: { en: 'Engineered for ISP Operators, LCOs, and High-Speed Fiber Networks.', te: 'ఐఎస్పీ ఆపరేటర్లు, LCOలు మరియు హై-స్పీడ్ ఫైబర్ నెట్‌వర్క్‌ల కోసం రూపొందించబడింది.' },

  // Portal Navigation Items
  navNoc: { en: 'Dashboard', te: 'డ్యాష్‌బోర్డ్' },
  navTr069: { en: 'TR-069', te: 'TR-069' },
  navNetwork: { en: 'Network', te: 'నెట్‌వర్క్' },
  navBilling: { en: 'Billing', te: 'బిల్లింగ్' },
  navIptv: { en: 'IPTV', te: 'IPTV' },
  navReports: { en: 'Reports', te: 'నివేదికలు' },
  navFirmware: { en: 'Firmware', te: 'ఫర్మ్‌వేర్' },
  navTasks: { en: 'Tasks', te: 'టాస్క్‌లు' },
  navAdmin: { en: 'Administration', te: 'అడ్మినిస్ట్రేషన్' },
  navHelp: { en: 'Help & Support', te: 'సహాయం & మద్దతు' },
  navCustomers: { en: 'Customers', te: 'కస్టమర్లు' },
  navDevices: { en: 'Device Inventory', te: 'రూటర్ జాబితా (ONT)' },
  navWan: { en: 'WAN Configuration', te: 'WAN కాన్ఫిగరేషన్' },
  navOlt: { en: 'OLT & Topology', te: 'OLT & టోపాలజీ' },
  navGis: { en: 'Fiber GIS', te: 'ఫైబర్ మ్యాప్ (GIS)' },
  navPlans: { en: 'Plans & Subscriptions', te: 'ప్లాన్లు & గడువు' },
  navGateways: { en: 'Payment Gateways', te: 'పేమెంట్ గేట్‌వేలు' },
  navReconciliation: { en: 'Reconciliation', te: 'రీకాన్సిలియేషన్' },
  navWhatsapp: { en: 'WhatsApp Center', te: 'వాట్సాప్ సెంటర్' },
  navWarehouse: { en: 'Warehouse', te: 'వేర్‌హౌస్' },
  navApprovals: { en: 'Approvals', te: 'ఆమోదాలు' },
  navAutomation: { en: 'Automation Rules', te: 'ఆటోమేషన్' },
  navIncidents: { en: 'Network Events & Alerts', te: 'నెట్‌వర్క్ హెచ్చరికలు' },
  navTickets: { en: 'Support Tickets', te: 'సపోర్ట్ టిక్కెట్లు' },
  navTechs: { en: 'Field Technicians', te: 'ఫీల్డ్ టెక్నీషియన్లు' },
  navAi: { en: 'AI Command Center', te: 'AI కమాండ్ సెంటర్' },
  navAnalytics: { en: 'Enterprise Analytics', te: 'అనలిటిక్స్' },
  navSettings: { en: 'Settings', te: 'సెట్టింగులు' },

  // Common UI Actions & Status
  actionSave: { en: 'Save Changes', te: 'మార్పులను భద్రపరుచు' },
  actionCancel: { en: 'Cancel', te: 'రద్దు చేయి' },
  actionDelete: { en: 'Delete', te: 'తొలగించు' },
  actionEdit: { en: 'Edit', te: 'సవరించు' },
  actionRefresh: { en: 'Refresh Live State', te: 'లైవ్ స్టేటస్ రిఫ్రెష్ చేయి' },
  statusOnline: { en: 'Online', te: 'ఆన్‌లైన్' },
  statusOffline: { en: 'Offline', te: 'ఆఫ్‌లైన్' },
  statusConnected: { en: 'Connected', te: 'కనెక్ట్ అయింది' },
  statusDisconnected: { en: 'Disconnected', te: 'డిస్‌కనెక్ట్ అయింది' },
  statusProvisioning: { en: 'Provisioning', te: 'కాన్ఫిగర్ అవుతోంది' },
  statusStandby: { en: 'Standby', te: 'సిద్ధంగా ఉంది' },
  signOut: { en: 'Logout', te: 'లాగౌట్' },
};

interface LanguageContextType {
  lang: Language;
  setLang: (lang: Language) => void;
  t: (key: keyof typeof translations) => string;
}

const LanguageContext = createContext<LanguageContextType>({
  lang: 'en',
  setLang: () => {},
  t: (key) => translations[key]?.en || String(key),
});

export const LanguageProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [lang, setLangState] = useState<Language>(() => {
    const saved = localStorage.getItem('acs_lang');
    return saved === 'te' ? 'te' : 'en';
  });

  const setLang = (newLang: Language) => {
    if (newLang === lang) return;
    localStorage.setItem('acs_lang', newLang);
    setLangState(newLang);
    // The fixed texts of the screens (i18n/telugu.cjs) read the language when the page loads
    window.location.reload();
  };

  const t = (key: keyof typeof translations): string => {
    const entry = translations[key];
    if (!entry) return String(key);
    return entry[lang] || entry.en || String(key);
  };

  return (
    <LanguageContext.Provider value={{ lang, setLang, t }}>
      {children}
    </LanguageContext.Provider>
  );
};

export const useLanguage = () => useContext(LanguageContext);
