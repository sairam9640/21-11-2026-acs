import React, { useRef, useState, useEffect } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import {
  Radio,
  RefreshCw,
  Signal,
  Shield,
  Power,
  Wifi,
  Globe,
  Zap,
  Cpu,
  CheckCircle2,
  AlertCircle,
  Clock,
  Server,
  UserCheck,
  Edit3,
  Sliders,
  Activity,
  Layers,
  Monitor,
  History,
  Lock,
  ArrowRight,
  Info,
  Play,
  Pause,
  RotateCcw,
  Search,
  Filter,
  FileText,
  MapPin,
  ListOrdered,
  Terminal,
  Compass,
  HardDrive,
  Network,
  ChevronRight,
  User,
  ArrowLeft,
  Check,
  X,
  AlertTriangle,
  Eye,
  EyeOff,
  Copy,
  Plus,
  Trash2,
  Send,
  CheckSquare,
  Square,
  Home,
  BarChart2,
  Settings,
  ChevronDown,
  Smartphone,
  Laptop,
  Tv,
  MoreHorizontal,
  Download,
  UploadCloud,
} from 'lucide-react';
import { Shell } from '../../components/layout/Shell.js';
import { StateWrapper } from '../../components/ui/StateWrapper.js';
import { Badge } from '../../components/ui/Badge.js';
import { Button, Input } from '../../components/ui/Button.js';
import { Modal } from '../../components/ui/Modal.js';
import { api } from '../../services/api.js';
import { isVlanInputValid, vlanFields, vlanInput, vlanLabel } from '../../utils/vlan.js';
import { WanManagementSuite } from '../../components/device/WanManagementSuite.js';
import { WlanSignalMap3D } from '../../components/device/WlanSignalMap3D.js';
import { GponOpticalChartPanel } from '../../components/device/GponOpticalChartPanel.js';
import { WifiPassword, wifiSecurityName } from '../../components/device/WifiPassword.js';
import { WanSlideOverDrawer } from '../../components/device/WanSlideOverDrawer.js';
import { RouterTests } from '../../components/device/RouterTests.js';
import { runRouterTest } from '../../utils/routerTest.js';

type TabType =
  | 'analysis'
  | 'wifi'
  | 'wan'
  | 'connected'
  | 'signal_map'
  | 'survey'
  | 'diagnostics'
  | 'actions'
  | 'ports'
  | 'logs'
  | 'location'
  | 'history'
  | 'discovery'
  | 'rpc'
  | 'audit'
  | 'queue';

interface ModelSpecificOntGraphicProps {
  model?: string;
  vendor?: string;
  oui?: string;
  productClass?: string;
  hardwareVersion?: string;
  softwareVersion?: string;
  serialNumber?: string;
  isOnline?: boolean;
  rxPower?: number | null;
  className?: string;
}

// In-Memory & LocalStorage Caching Layer for ONT Hardware Visual Profiles
const ontGraphicMemoryCache = new Map<string, any>();

const getCachedHardwareProfile = (vendor: string, model: string, oui: string, hwVer: string, pClass: string) => {
  const cacheKey = `ont_vis_spec_${vendor}_${model}_${oui}_${hwVer}_${pClass}`.toLowerCase().replace(/[^a-z0-9_-]/g, '_');
  
  // 1. Check in-memory cache
  if (ontGraphicMemoryCache.has(cacheKey)) {
    return ontGraphicMemoryCache.get(cacheKey);
  }

  // 2. Check localStorage cache
  try {
    const localCached = localStorage.getItem(cacheKey);
    if (localCached) {
      const parsed = JSON.parse(localCached);
      ontGraphicMemoryCache.set(cacheKey, parsed);
      return parsed;
    }
  } catch (_) {}

  // 3. Resolve profile from TR-069 metadata
  const vendorUpper = String(vendor || '').toUpperCase();
  const modelUpper = String(model || '').toUpperCase();
  const ouiUpper = String(oui || '').toUpperCase();
  const hwUpper = String(hwVer || '').toUpperCase();
  const classUpper = String(pClass || '').toUpperCase();

  let profileType = 'GENERIC_NEUTRAL';
  let displayName = `${vendor || 'ONT'} ${model || 'Optical Terminal'}`;
  let subTitle = `${pClass || 'FTTH ONT'} | HW: ${hwVer || 'V1.0'}`;
  let antennaCount = 2;
  let bandType = 'Dual-Band AC1200';
  let chassisColor = 'slate';

  // Match GENEXIS
  if (vendorUpper.includes('GENEXIS') || ouiUpper.includes('00259E') || modelUpper.includes('EARTH') || modelUpper.includes('2022') || modelUpper.includes('GX4410') || modelUpper.includes('PLATINUM-4410')) {
    if (modelUpper.includes('PLATINUM') || modelUpper.includes('4410')) {
      profileType = 'GENEXIS_PLATINUM_4410';
      displayName = 'GENEXIS Platinum-4410';
      subTitle = 'AC1200 Gigabit Dual-Band GPON ONT';
      antennaCount = 4;
      bandType = 'Dual-Band 2.4G & 5G';
      chassisColor = 'black';
    } else if (modelUpper.includes('TITANIUM') || modelUpper.includes('2122')) {
      profileType = 'GENEXIS_TITANIUM_2122A';
      displayName = 'GENEXIS Titanium-2122A';
      subTitle = 'Gigabit XPON Dual-Band Router';
      antennaCount = 2;
      bandType = 'Dual-Band 2.4G & 5G';
      chassisColor = 'charcoal';
    } else if (modelUpper.includes('EARTH') || modelUpper.includes('2022')) {
      profileType = 'GENEXIS_EARTH_2022';
      displayName = 'GENEXIS EARTH-2022';
      subTitle = 'Eco GPON Wi-Fi Terminal';
      antennaCount = 2;
      bandType = 'Single-Band 2.4G';
      chassisColor = 'pearl';
    } else if (modelUpper.includes('PURE') || modelUpper.includes('ED500')) {
      profileType = 'GENEXIS_PURE_ED500';
      displayName = 'GENEXIS Pure-ED500';
      subTitle = 'Optical Bridge Media Converter';
      antennaCount = 0;
      bandType = 'Gigabit Ethernet SFU';
      chassisColor = 'white';
    } else {
      profileType = 'GENEXIS_GENERIC';
      displayName = `GENEXIS ${model || 'GPON ONT'}`;
      subTitle = `${pClass || 'XPON Terminal'} | HW: ${hwVer || 'V1.0'}`;
    }
  }
  // Match HUAWEI
  else if (vendorUpper.includes('HUAWEI') || ouiUpper.includes('001018') || ouiUpper.includes('001FCE') || modelUpper.startsWith('HG8') || modelUpper.startsWith('EG8')) {
    if (modelUpper.includes('8145') || modelUpper.includes('HG8145V5') || modelUpper.includes('EG8145V5')) {
      profileType = 'HUAWEI_HG8145V5';
      displayName = `Huawei EchoLife ${model || 'HG8145V5'}`;
      subTitle = 'Dual-Band GPON Routing ONT';
      antennaCount = 2;
      bandType = 'Dual-Band 2.4G & 5G';
      chassisColor = 'white';
    } else if (modelUpper.includes('8546') || modelUpper.includes('HG8546M')) {
      profileType = 'HUAWEI_HG8546M';
      displayName = `Huawei EchoLife ${model || 'HG8546M'}`;
      subTitle = 'Single-Band 2.4G FTTH ONT';
      antennaCount = 2;
      bandType = 'Single-Band 2.4G';
      chassisColor = 'white';
    } else if (modelUpper.includes('8010') || modelUpper.includes('8310') || antennaCount === 0) {
      profileType = 'HUAWEI_HG8010H';
      displayName = `Huawei EchoLife ${model || 'HG8010H'}`;
      subTitle = '1GE Bridge GPON SFU Terminal';
      antennaCount = 0;
      bandType = '1x Gigabit Bridge';
      chassisColor = 'white';
    } else {
      profileType = 'HUAWEI_GENERIC';
      displayName = `Huawei ${model || 'EchoLife ONT'}`;
      subTitle = `${pClass || 'Optical Terminal'} | HW: ${hwVer || 'V1.0'}`;
    }
  }
  // Match ZTE
  else if (vendorUpper.includes('ZTE') || ouiUpper.includes('001E73') || ouiUpper.includes('286ED4') || modelUpper.startsWith('F6') || modelUpper.startsWith('ZXHN')) {
    if (modelUpper.includes('670') || modelUpper.includes('F670L')) {
      profileType = 'ZTE_ZXHN_F670L';
      displayName = `ZTE ${model || 'ZXHN F670L'}`;
      subTitle = 'AC1200 Dual-Band GPON Gateway';
      antennaCount = 4;
      bandType = 'Dual-Band 2.4G & 5G';
      chassisColor = 'white';
    } else if (modelUpper.includes('660') || modelUpper.includes('F660')) {
      profileType = 'ZTE_ZXHN_F660';
      displayName = `ZTE ${model || 'ZXHN F660'}`;
      subTitle = 'XPON Home Gateway Terminal';
      antennaCount = 2;
      bandType = 'Single-Band 2.4G';
      chassisColor = 'white';
    } else {
      profileType = 'ZTE_GENERIC';
      displayName = `ZTE ${model || 'XPON ONT'}`;
      subTitle = `${pClass || 'Optical Terminal'} | HW: ${hwVer || 'V1.0'}`;
    }
  }
  // Match SYROTECH / REALTEK
  else if (vendorUpper.includes('SYROTECH') || vendorUpper.includes('REALTEK') || modelUpper.includes('SY-GPON') || modelUpper.includes('1110') || modelUpper.includes('2010')) {
    profileType = 'SYROTECH_GPON_1110';
    displayName = `SYROTECH ${model || 'SY-GPON-1110'}`;
    subTitle = 'High-Gain Dual-Band XPON Terminal';
    antennaCount = 2;
    bandType = 'High-Gain Dual-Band';
    chassisColor = 'white';
  }
  // Match HGU RH821
  else if (modelUpper.includes('RH821') || modelUpper.includes('HGU')) {
    profileType = 'HGU_RH821';
    displayName = `HGU ${model || 'RH821GWV-DG'}`;
    subTitle = 'Dual-Band Realtek HGU Gateway';
    antennaCount = 4;
    bandType = 'Dual-Band 2.4G & 5G';
    chassisColor = 'black';
  }
  // Match TP-LINK
  else if (vendorUpper.includes('TP-LINK') || modelUpper.includes('XC220') || modelUpper.includes('XR500')) {
    profileType = 'TPLINK_XC220';
    displayName = `TP-Link ${model || 'XC220-G3v'}`;
    subTitle = 'AC1200 Wireless VoIP GPON Router';
    antennaCount = 2;
    bandType = 'Dual-Band 2.4G & 5G';
    chassisColor = 'black';
  }
  // Match NOKIA / ALCATEL
  else if (vendorUpper.includes('NOKIA') || vendorUpper.includes('ALCATEL') || modelUpper.startsWith('G-140') || modelUpper.startsWith('G-240')) {
    profileType = 'NOKIA_G140W';
    displayName = `Nokia ${model || 'G-140W-ME'}`;
    subTitle = 'Gigabit Dual-Band Optical Terminal';
    antennaCount = 2;
    bandType = 'Dual-Band 2.4G & 5G';
    chassisColor = 'white';
  }
  // Match NETLINK / DIGISOL / D-LINK
  else if (vendorUpper.includes('NETLINK') || vendorUpper.includes('DIGISOL') || vendorUpper.includes('D-LINK') || modelUpper.includes('V2801') || modelUpper.includes('HG323')) {
    profileType = 'NETLINK_XPON';
    displayName = `${vendor} ${model || 'Gigabit XPON'}`;
    subTitle = 'FTTH Dual-Band Optical Router';
    antennaCount = 2;
    bandType = 'Dual-Band 2.4G & 5G';
    chassisColor = 'black';
  }

  const result = {
    profileType,
    displayName,
    subTitle,
    antennaCount,
    bandType,
    chassisColor,
    vendor: vendor || 'GENERIC',
    model: model || 'ONT',
    productClass: pClass || 'ONT',
    hardwareVersion: hwVer || 'V1.0',
    oui: oui || '00259E',
  };

  // Cache result
  ontGraphicMemoryCache.set(cacheKey, result);
  try {
    localStorage.setItem(cacheKey, JSON.stringify(result));
  } catch (_) {}

  return result;
};

const ModelSpecificOntGraphic: React.FC<ModelSpecificOntGraphicProps> = ({
  model = '',
  vendor = '',
  oui = '',
  productClass = 'ONT',
  hardwareVersion = 'V1.0',
  softwareVersion = '',
  serialNumber = '',
  isOnline = true,
  rxPower = null,
  className = '',
}) => {
  const profile = getCachedHardwareProfile(vendor, model, oui, hardwareVersion, productClass);
  const pwrColor = isOnline ? '#10B981' : '#64748B';
  const ponColor = isOnline && (rxPower == null || rxPower > -29.0) ? '#10B981' : isOnline ? '#F59E0B' : '#64748B';
  const losColor = isOnline && (rxPower == null || rxPower > -29.0) ? '#10B981' : isOnline && rxPower != null && rxPower <= -29.0 ? '#EF4444' : '#EF4444';
  const wifiColor = isOnline ? '#38BDF8' : '#64748B';
  const lanColor = isOnline ? '#10B981' : '#64748B';

  // 1. GENEXIS PLATINUM-4410 (4 External Antennas, Crisp Enterprise Light Framing)
  if (profile.profileType === 'GENEXIS_PLATINUM_4410') {
    return (
      <div className={`flex flex-col items-center justify-center p-3 bg-slate-50 rounded-xl border border-slate-200 shadow-2xs text-center ${className}`}>
        <svg viewBox="0 0 280 185" className="w-full max-w-[210px] h-auto drop-shadow-2xl" fill="none" xmlns="http://www.w3.org/2000/svg">
          <path d="M25 15 L35 15 L45 90 L35 90 Z" fill="#334155" stroke="#475569" strokeWidth="1.5" />
          <line x1="30" y1="25" x2="38" y2="85" stroke="#0EA5E9" strokeWidth="1.5" strokeOpacity="0.7" />
          <rect x="75" y="10" width="10" height="95" rx="5" fill="#1E293B" stroke="#475569" strokeWidth="1.5" />
          <rect x="195" y="10" width="10" height="95" rx="5" fill="#1E293B" stroke="#475569" strokeWidth="1.5" />
          <path d="M255 15 L245 15 L235 90 L245 90 Z" fill="#334155" stroke="#475569" strokeWidth="1.5" />
          <line x1="250" y1="25" x2="242" y2="85" stroke="#0EA5E9" strokeWidth="1.5" strokeOpacity="0.7" />
          <rect x="42" y="82" width="196" height="85" rx="10" fill="#0F172A" stroke="#334155" strokeWidth="2.5" />
          <rect x="52" y="90" width="176" height="69" rx="8" fill="#1E293B" />
          <line x1="58" y1="120" x2="222" y2="120" stroke="#334155" strokeWidth="1" strokeDasharray="3 3" />
          <rect x="105" y="96" width="70" height="16" rx="4" fill="#0284C7" />
          <text x="140" y="108" fill="#FFFFFF" fontSize="9" fontWeight="bold" fontFamily="monospace" textAnchor="middle">GENEXIS</text>
          {/* Status LEDs */}
          <circle cx="70" cy="144" r="3" fill={pwrColor} />
          <circle cx="88" cy="144" r="3" fill={ponColor} />
          <circle cx="106" cy="144" r="3" fill={losColor} />
          <circle cx="124" cy="144" r="3" fill={lanColor} />
          <circle cx="142" cy="144" r="3" fill={wifiColor} />
          <circle cx="160" cy="144" r="3" fill={wifiColor} />
          <circle cx="178" cy="144" r="3" fill={pwrColor} />
          <rect x="62" y="167" width="22" height="6" rx="3" fill="#334155" />
          <rect x="196" y="167" width="22" height="6" rx="3" fill="#334155" />
        </svg>
        <div className="mt-2 space-y-0.5">
          <span className="text-xs font-semibold text-slate-900 font-mono block">{profile.displayName}</span>
          <span className="text-[11px] text-slate-500 font-medium block">{profile.subTitle}</span>
        </div>
      </div>
    );
  }

  // 2. GENEXIS TITANIUM-2122A (Dual External Antennas, Crisp Enterprise Light Framing)
  if (profile.profileType === 'GENEXIS_TITANIUM_2122A') {
    return (
      <div className={`flex flex-col items-center justify-center p-3 bg-slate-50 rounded-xl border border-slate-200 shadow-2xs text-center ${className}`}>
        <svg viewBox="0 0 260 185" className="w-full max-w-[195px] h-auto drop-shadow-2xl" fill="none" xmlns="http://www.w3.org/2000/svg">
          <rect x="30" y="12" width="10" height="115" rx="5" fill="#1E293B" stroke="#475569" strokeWidth="1.8" />
          <rect x="33" y="22" width="4" height="95" rx="2" fill="#0284C7" />
          <rect x="220" y="12" width="10" height="115" rx="5" fill="#1E293B" stroke="#475569" strokeWidth="1.8" />
          <rect x="223" y="22" width="4" height="95" rx="2" fill="#0284C7" />
          <rect x="42" y="78" width="176" height="82" rx="10" fill="#0F172A" stroke="#334155" strokeWidth="2.5" />
          <rect x="50" y="85" width="160" height="68" rx="8" fill="#1E293B" />
          <path d="M50 85 L130 92 L210 85 L210 102 L130 110 L50 102 Z" fill="#0F172A" opacity="0.6" />
          <text x="130" y="104" fill="#38BDF8" fontSize="10" fontWeight="bold" fontFamily="monospace" textAnchor="middle">Titanium-2122A</text>
          {/* Status LEDs */}
          <circle cx="68" cy="138" r="3" fill={pwrColor} />
          <circle cx="86" cy="138" r="3" fill={ponColor} />
          <circle cx="104" cy="138" r="3" fill={losColor} />
          <circle cx="122" cy="138" r="3" fill={wifiColor} />
          <circle cx="140" cy="138" r="3" fill={wifiColor} />
          <rect x="60" y="160" width="20" height="6" rx="3" fill="#475569" />
          <rect x="180" y="160" width="20" height="6" rx="3" fill="#475569" />
        </svg>
        <div className="mt-2 space-y-0.5">
          <span className="text-xs font-semibold text-slate-900 font-mono block">{profile.displayName}</span>
          <span className="text-[11px] text-slate-500 font-medium block">{profile.subTitle}</span>
        </div>
      </div>
    );
  }

  // 3. HUAWEI ECHOLIFE HG8145V5 / EG8145V5 (Glossy White Dual-Antenna Gateway)
  if (profile.profileType === 'HUAWEI_HG8145V5' || profile.profileType === 'HUAWEI_HG8546M') {
    return (
      <div className={`flex flex-col items-center justify-center p-3 rounded-xl border border-slate-300 shadow-card text-center bg-slate-50 ${className}`}>
        <svg viewBox="0 0 260 185" className="w-full max-w-[195px] h-auto drop-shadow-md" fill="none" xmlns="http://www.w3.org/2000/svg">
          <rect x="32" y="12" width="10" height="115" rx="5" fill="#FFFFFF" stroke="#CBD5E1" strokeWidth="2" />
          <line x1="37" y1="20" x2="37" y2="105" stroke="#E2E8F0" strokeWidth="1.5" />
          <rect x="218" y="12" width="10" height="115" rx="5" fill="#FFFFFF" stroke="#CBD5E1" strokeWidth="2" />
          <line x1="223" y1="20" x2="223" y2="105" stroke="#E2E8F0" strokeWidth="1.5" />
          <rect x="44" y="76" width="172" height="84" rx="10" fill="#FFFFFF" stroke="#CBD5E1" strokeWidth="2" />
          <rect x="52" y="84" width="156" height="68" rx="8" fill="#F8FAFC" />
          <rect x="95" y="90" width="70" height="14" rx="3" fill="#DC2626" />
          <text x="130" y="100" fill="#FFFFFF" fontSize="8" fontWeight="bold" fontFamily="monospace" textAnchor="middle">HUAWEI</text>
          {/* Status LEDs */}
          <circle cx="70" cy="132" r="3" fill={pwrColor} />
          <circle cx="88" cy="132" r="3" fill={ponColor} />
          <circle cx="106" cy="132" r="3" fill={losColor} />
          <circle cx="124" cy="132" r="3" fill={lanColor} />
          <circle cx="142" cy="132" r="3" fill={wifiColor} />
          <circle cx="160" cy="132" r="3" fill={wifiColor} />
          <rect x="62" y="160" width="18" height="6" rx="2" fill="#CBD5E1" />
          <rect x="180" y="160" width="18" height="6" rx="2" fill="#CBD5E1" />
        </svg>
        <div className="mt-2 space-y-0.5">
          <span className="text-xs font-semibold text-slate-800 font-mono block">{profile.displayName}</span>
          <span className="text-[11px] text-slate-500 font-medium block">{profile.subTitle}</span>
        </div>
      </div>
    );
  }

  // 4. ZTE ZXHN F670L (4-Antenna Chassis, Crisp Enterprise Light Framing)
  if (profile.profileType === 'ZTE_ZXHN_F670L' || profile.profileType === 'HGU_RH821') {
    return (
      <div className={`flex flex-col items-center justify-center p-3 bg-slate-50 rounded-xl border border-slate-200 shadow-2xs text-center ${className}`}>
        <svg viewBox="0 0 280 185" className="w-full max-w-[200px] h-auto drop-shadow-2xl" fill="none" xmlns="http://www.w3.org/2000/svg">
          <rect x="35" y="12" width="8" height="100" rx="4" fill="#334155" stroke="#475569" strokeWidth="1.5" />
          <rect x="75" y="10" width="8" height="100" rx="4" fill="#334155" stroke="#475569" strokeWidth="1.5" />
          <rect x="197" y="10" width="8" height="100" rx="4" fill="#334155" stroke="#475569" strokeWidth="1.5" />
          <rect x="237" y="12" width="8" height="100" rx="4" fill="#334155" stroke="#475569" strokeWidth="1.5" />
          <rect x="45" y="78" width="190" height="84" rx="10" fill="#0F172A" stroke="#334155" strokeWidth="2.5" />
          <text x="140" y="105" fill="#E2E8F0" fontSize="9" fontWeight="bold" fontFamily="monospace" textAnchor="middle">{profile.displayName}</text>
          {/* Status LEDs */}
          <circle cx="75" cy="140" r="3" fill={pwrColor} />
          <circle cx="95" cy="140" r="3" fill={ponColor} />
          <circle cx="115" cy="140" r="3" fill={losColor} />
          <circle cx="135" cy="140" r="3" fill={lanColor} />
          <circle cx="155" cy="140" r="3" fill={wifiColor} />
          <circle cx="175" cy="140" r="3" fill={wifiColor} />
          <rect x="65" y="162" width="20" height="6" rx="3" fill="#334155" />
          <rect x="195" y="162" width="20" height="6" rx="3" fill="#334155" />
        </svg>
        <div className="mt-2 space-y-0.5">
          <span className="text-xs font-semibold text-slate-900 font-mono block">{profile.displayName}</span>
          <span className="text-[11px] text-slate-500 font-medium block">{profile.subTitle}</span>
        </div>
      </div>
    );
  }

  // 5. SYROTECH / REALTEK (High-Gain Pure White ONT)
  if (profile.profileType === 'SYROTECH_GPON_1110' || profile.profileType === 'GENEXIS_EARTH_2022') {
    return (
      <div className={`flex flex-col items-center justify-center p-3 rounded-xl border border-slate-300 shadow-card text-center bg-slate-50 ${className}`}>
        <svg viewBox="0 0 250 180" className="w-full max-w-[190px] h-auto drop-shadow-md" fill="none" xmlns="http://www.w3.org/2000/svg">
          <rect x="32" y="14" width="9" height="110" rx="4.5" fill="#FFFFFF" stroke="#CBD5E1" strokeWidth="2" />
          <line x1="36" y1="26" x2="36" y2="105" stroke="#38BDF8" strokeWidth="1.5" />
          <rect x="209" y="14" width="9" height="110" rx="4.5" fill="#FFFFFF" stroke="#CBD5E1" strokeWidth="2" />
          <line x1="213" y1="26" x2="213" y2="105" stroke="#38BDF8" strokeWidth="1.5" />
          <rect x="42" y="74" width="166" height="78" rx="8" fill="#FFFFFF" stroke="#CBD5E1" strokeWidth="2" />
          <rect x="50" y="82" width="150" height="62" rx="6" fill="#F8FAFC" />
          <rect x="95" y="88" width="60" height="14" rx="3" fill="#0284C7" />
          <text x="125" y="98" fill="#FFFFFF" fontSize="8" fontWeight="bold" fontFamily="monospace" textAnchor="middle">{profile.vendor}</text>
          {/* Status LEDs */}
          <circle cx="68" cy="126" r="3" fill={pwrColor} />
          <circle cx="84" cy="126" r="3" fill={ponColor} />
          <circle cx="100" cy="126" r="3" fill={losColor} />
          <circle cx="116" cy="126" r="3" fill={lanColor} />
          <circle cx="132" cy="126" r="3" fill={wifiColor} />
          <rect x="58" y="152" width="18" height="6" rx="2" fill="#CBD5E1" />
          <rect x="174" y="152" width="18" height="6" rx="2" fill="#CBD5E1" />
        </svg>
        <div className="mt-2 space-y-0.5">
          <span className="text-xs font-semibold text-brand-800 font-mono block">{profile.displayName}</span>
          <span className="text-[11px] text-slate-500 font-medium block">{profile.subTitle}</span>
        </div>
      </div>
    );
  }

  // 6. DEFAULT / NEUTRAL PROFESSIONAL HARDWARE PLACEHOLDER
  // Unrecognized models display a clean, neutral hardware chassis with real TR-069 LED telemetry
  return (
    <div className={`flex flex-col items-center justify-center p-3 rounded-xl border border-slate-300 shadow-xs text-center bg-slate-50 ${className}`}>
      <svg viewBox="0 0 240 180" className="w-full max-w-[185px] h-auto drop-shadow-sm" fill="none" xmlns="http://www.w3.org/2000/svg">
        <rect x="28" y="10" width="10" height="120" rx="5" fill="#E2E8F0" stroke="#CBD5E1" strokeWidth="2" />
        <rect x="31" y="20" width="4" height="100" rx="2" fill="#94A3B8" />
        <rect x="202" y="10" width="10" height="120" rx="5" fill="#E2E8F0" stroke="#CBD5E1" strokeWidth="2" />
        <rect x="205" y="20" width="4" height="100" rx="2" fill="#94A3B8" />
        <rect x="38" y="80" width="164" height="75" rx="8" fill="#FFFFFF" stroke="#CBD5E1" strokeWidth="2" />
        <rect x="44" y="86" width="152" height="63" rx="6" fill="#F8FAFC" />
        <text x="120" y="112" fill="#0F172A" fontSize="9" fontWeight="bold" fontFamily="monospace" textAnchor="middle">{profile.displayName}</text>
        {/* Status LEDs */}
        <circle cx="60" cy="132" r="3" fill={pwrColor} />
        <circle cx="72" cy="132" r="3" fill={ponColor} />
        <circle cx="84" cy="132" r="3" fill={losColor} />
        <circle cx="96" cy="132" r="3" fill={lanColor} />
        <circle cx="108" cy="132" r="3" fill={wifiColor} />
        <rect x="52" y="153" width="18" height="6" rx="2" fill="#CBD5E1" />
        <rect x="170" y="153" width="18" height="6" rx="2" fill="#CBD5E1" />
      </svg>
      <div className="mt-2 space-y-0.5">
        <span className="text-xs font-semibold text-slate-900 font-mono block">{profile.displayName}</span>
        <span className="text-[11px] text-slate-500 font-medium block">{profile.subTitle}</span>
      </div>
    </div>
  );
};

const CircularGauge: React.FC<{ score: number | null; quality: string }> = ({ score, quality }) => {
  const radius = 40;
  const circumference = 2 * Math.PI * radius;
  const clamped = score != null ? Math.max(0, Math.min(100, score)) : 0;
  const strokeDashoffset = score != null ? circumference - (clamped / 100) * circumference : circumference;
  const arcColor = clamped >= 80 ? '#10B981' : clamped >= 60 ? '#F59E0B' : '#EF4444';

  return (
    <div className="flex flex-col items-center justify-center">
      <span className="text-xs font-semibold text-slate-500 mb-2">SLA Health Index</span>
      <div className="relative w-28 h-28 flex items-center justify-center">
        <svg className="w-full h-full -rotate-90" viewBox="0 0 100 100">
          <circle cx="50" cy="50" r={radius} stroke="#E2E8F0" strokeWidth="8" fill="transparent" />
          <circle
            cx="50"
            cy="50"
            r={radius}
            stroke={arcColor}
            strokeWidth="8"
            fill="transparent"
            strokeDasharray={circumference}
            strokeDashoffset={strokeDashoffset}
            strokeLinecap="round"
            className="transition-all duration-700 ease-out"
          />
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center tabular-nums">
          <span className="text-xl font-semibold tabular-nums text-slate-900">
            {score != null ? score.toFixed(1) : 'N/A'}
          </span>
          <span className="text-[11px] font-mono text-slate-500">/ 100</span>
          <span className={`text-[11px] font-semibold mt-0.5 ${clamped >= 80 ? 'text-emerald-700' : clamped >= 60 ? 'text-amber-700' : 'text-rose-700'}`}>
            {quality}
          </span>
        </div>
      </div>
    </div>
  );
};

export const DeviceDetail: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();

  const [activeTab, setActiveTab] = useState<TabType>('analysis');
  const [workspace, setWorkspace] = useState<any | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [isRefreshing, setIsRefreshing] = useState(false);

  // Wi-Fi Password Visibility Toggles

  // Time filter for optical history
  const [historyFilter, setHistoryFilter] = useState<'1h' | '6h' | '24h' | '7d' | '30d'>('24h');

  // Wi-Fi & Parameter Edit Modal State
  const [isConfigOpen, setIsConfigOpen] = useState(false);
  const [configSubmitting, setConfigSubmitting] = useState(false);
  const [configError, setConfigError] = useState<string | null>(null);
  const [configSuccess, setConfigSuccess] = useState<string | null>(null);
  const [configForm, setConfigForm] = useState({
    wifi24Ssid: '',
    wifi24Password: '',
    wifi24Channel: 6,
    wifi24Enabled: true,
    wifi24BandwidthMhz: 20,
    wifi24SecurityMode: 'WPA2-PSK',
    wifi5gSsid: '',
    wifi5gPassword: '',
    wifi5gChannel: 44,
    wifi5gEnabled: true,
    wifi5gBandwidthMhz: 80,
    wifi5gSecurityMode: 'WPA2-PSK',
    pppoeUsername: '',
    pppoePassword: '',
    vlanId: '',
  });

  // Diagnostics Workbench State

  // Discovery Search & Category Filter
  const [discoverySearch, setDiscoverySearch] = useState('');
  const [discoveryCategory, setDiscoveryCategory] = useState<string>('ALL');
  const [cwmpStats, setCwmpStats] = useState<any | null>(null);
  const [copiedCwmpUrl, setCopiedCwmpUrl] = useState<string | null>(null);
  const [blockingClientMac, setBlockingClientMac] = useState<string | null>(null);

  // Enterprise NOC Header, Overflow, Drawer & Sub-Tab State
  const [serialCopied, setSerialCopied] = useState(false);
  const [overflowMenuOpen, setOverflowMenuOpen] = useState(false);
  const [wanDrawerOpen, setWanDrawerOpen] = useState(false);
  const [wanDrawerProfile, setWanDrawerProfile] = useState<any | null>(null);
  const [liveCountdownSec, setLiveCountdownSec] = useState<number | null>(null);
  const [quickPingRunning, setQuickPingRunning] = useState(false);
  const [logsSubView, setLogsSubView] = useState<'logs' | 'discovery' | 'rpc' | 'history' | 'location'>('logs');
  const [tasksSubView, setTasksSubView] = useState<'queue' | 'firmware' | 'audit' | 'actions'>('queue');
  const [firmwaresList, setFirmwaresList] = useState<any[]>([]);
  const [selectedFirmwareId, setSelectedFirmwareId] = useState<string>('');
  const [isDeployingFirmware, setIsDeployingFirmware] = useState(false);
  const [firmwareDeployMsg, setFirmwareDeployMsg] = useState<string | null>(null);

  // Actions Confirmation Modal
  const [actionConfirm, setActionConfirm] = useState<{ action: string; label: string; danger: boolean } | null>(null);
  const [actionExecuting, setActionExecuting] = useState(false);
  const [actionMessage, setActionMessage] = useState<string | null>(null);

  // Custom RPC runner
  const [rpcSelected, setRpcSelected] = useState('GetParameterValues');
  const [rpcParam, setRpcParam] = useState('Device.DeviceInfo.Manufacturer');
  const [rpcRunning, setRpcRunning] = useState(false);
  const [rpcOutput, setRpcOutput] = useState<string | null>(null);

  // Connected Clients Inventory state
  const [isRefreshingClients, setIsRefreshingClients] = useState(false);
  const [clientSearchTerm, setClientSearchTerm] = useState('');
  const [clientFilterBand, setClientFilterBand] = useState('ALL');
  const [clientCopiedIp, setClientCopiedIp] = useState<string | null>(null);
  const [showAllRadioSlots, setShowAllRadioSlots] = useState(false);

  const handleToggleClientBlock = async (mac: string, currentlyBlocked: boolean) => {
    if (!id || !mac) return;
    setBlockingClientMac(mac);
    try {
      const res: any = await api.blockDeviceClient(id, mac, !currentlyBlocked);
      if (res?.success) {
        setPendingToast({
          type: 'success',
          message: !currentlyBlocked ? `Paused internet access for client ${mac}` : `Resumed internet access for client ${mac}`,
        });
        await fetchWorkspace(id, true);
      } else {
        setPendingToast({ type: 'warning', message: res?.error || 'Failed to update client rule' });
      }
    } catch (err: any) {
      setPendingToast({ type: 'warning', message: err?.message || 'Error updating client access' });
    } finally {
      setBlockingClientMac(null);
    }
  };

  const handleRefreshClients = async () => {
    if (!id) return;
    setIsRefreshingClients(true);
    try {
      await api.post(`/operator/devices/${id}/connected-clients/refresh`);
      // Allow 2.5 seconds for CPE connection request roundtrip & live GPV parameter response
      await new Promise((r) => setTimeout(r, 2500));
      await fetchWorkspace(id);
    } catch (_) {}
    setIsRefreshingClients(false);
  };

  const fetchWorkspace = async (targetId?: string | any, silent = false) => {
    let resolvedId: string | null = null;
    if (typeof targetId === 'string' && targetId && targetId !== '[object Object]' && !targetId.includes('[object')) {
      resolvedId = targetId.trim();
    } else if (typeof id === 'string' && id && id !== '[object Object]' && !id.includes('[object')) {
      resolvedId = id.trim();
    }

    if (!resolvedId) return;
    if (!silent) {
      setIsLoading(true);
      setError(null);
    }
    try {
      const res = await api.get(`/operator/devices/${encodeURIComponent(resolvedId)}/workspace`);
      if (res.success && res.workspace) {
        setWorkspace(res.workspace);
      } else if (!silent) {
        setError(res.error || 'Failed to load device workspace');
      }
    } catch (err: any) {
      if (!silent) {
        setError(err.message || 'Error fetching device workspace');
      }
    } finally {
      if (!silent) {
        setIsLoading(false);
      }
    }
  };

  useEffect(() => {
    // Reset all device-specific state immediately when route id changes to prevent cross-device leakage
    setWorkspace(null);
    setRpcOutput(null);
    if (id) {
      fetchWorkspace(id);
      api.getCwmpStatus().then((res) => {
        if (res?.success) setCwmpStats(res);
      }).catch(() => {});
    }
  }, [id]);

  const handleRefreshTelemetry = async () => {
    if (!id) return;
    setIsRefreshing(true);
    try {
      const res = await api.post(`/operator/devices/${id}/refresh-telemetry`, { force: true });
      if (res.success && res.commandId) {
        start30sCommandTracking(res.commandId, 'Refreshing WAN, Wi-Fi & optical telemetry (30s live window)...');
      } else {
        await fetchWorkspace(id);
      }
    } catch (_) {}
    setIsRefreshing(false);
  };

  // Async Command Execution & 30-Second Progress Overlay State
  const [activeCommandId, setActiveCommandId] = useState<string | null>(null);
  const [isOverlayActive, setIsOverlayActive] = useState(false);
  const [overlaySecondsLeft, setOverlaySecondsLeft] = useState(30);
  const [overlayTitle, setOverlayTitle] = useState('Updating device... please wait (up to 30 seconds)');
  const [pendingToast, setPendingToast] = useState<{ message: string; type: 'info' | 'success' | 'warning' } | null>(null);
  const [retryingCmdId, setRetryingCmdId] = useState<string | null>(null);
  const [refreshingRegenCmdId, setRefreshingRegenCmdId] = useState<string | null>(null);
  const [cancelingCmdId, setCancelingCmdId] = useState<string | null>(null);

  const start30sCommandTracking = (cmdId: string, initialTitle = 'Updating device... please wait (up to 30 seconds)') => {
    setActiveCommandId(cmdId);
    setIsOverlayActive(true);
    setOverlaySecondsLeft(30);
    setOverlayTitle(initialTitle);

    let secondsRemaining = 30;
    const countdownTimer = setInterval(() => {
      secondsRemaining -= 1;
      setOverlaySecondsLeft(secondsRemaining);
      if (secondsRemaining <= 0) {
        clearInterval(countdownTimer);
        clearInterval(pollTimer);
        setIsOverlayActive(false);
        setPendingToast({
          type: 'info',
          message: 'ONT is communicating in the background. Your request is queued in "Pending Updates" and will automatically refresh as soon as the ONT confirms.',
        });
        fetchWorkspace(id);
      }
    }, 1000);

    const pollTimer = setInterval(async () => {
      try {
        const res = await api.get(`/operator/devices/${id}/commands/${cmdId}`);
        if (res.success && res.command) {
          const status = res.command.status;
          if (status === 'success') {
            clearInterval(countdownTimer);
            clearInterval(pollTimer);
            setIsOverlayActive(false);
            setPendingToast({
              type: 'success',
              message: 'Configuration Updated Successfully! Live parameters refreshed from device.',
            });
            setTimeout(() => setPendingToast(null), 6000);
            await fetchWorkspace(id);
          } else if (status === 'failed' || status === 'expired' || status === 'canceled') {
            clearInterval(countdownTimer);
            clearInterval(pollTimer);
            setIsOverlayActive(false);
            setPendingToast({
              type: 'warning',
              message: `Configuration update ${status}: ${res.command.errorMessage || 'Operation failed.'}`,
            });
            await fetchWorkspace(id);
          }
        }
      } catch (_) {}
    }, 1500);
  };

  // Background Sync for Pending Updates
  useEffect(() => {
    if (!id || !workspace?.queue) return;
    const hasPending = workspace.queue.some((cmd: any) => cmd.status === 'pending' || cmd.status === 'sending');
    if (hasPending) {
      const bgInterval = setInterval(async () => {
        try {
          const res = await api.get(`/operator/devices/${id}/workspace`);
          if (res.success && res.workspace) {
            const newlyCompleted = res.workspace.queue?.some(
              (newCmd: any) => newCmd.status === 'success' && workspace.queue?.some((oldCmd: any) => oldCmd.id === newCmd.id && (oldCmd.status === 'pending' || oldCmd.status === 'sending'))
            );
            if (newlyCompleted) {
              setPendingToast({
                type: 'success',
                message: 'Pending configuration update successfully acknowledged by ONT! Parameters refreshed.',
              });
              setTimeout(() => setPendingToast(null), 6000);
            }
            setWorkspace(res.workspace);
          }
        } catch (_) {}
      }, 5000);
      return () => clearInterval(bgInterval);
    }
  }, [id, workspace?.queue]);

  const handleRetryCommand = async (cmdId: string) => {
    const isOnline = workspace?.header?.status === 'online';
    if (!id || !isOnline) return;
    setRetryingCmdId(cmdId);
    try {
      const res = await api.post(`/operator/devices/${id}/commands/${cmdId}/retry`);
      if (res.success && res.commandId) {
        start30sCommandTracking(res.commandId, 'Retrying device configuration update (up to 30s)...');
        await fetchWorkspace(id);
      } else {
        setPendingToast({ type: 'warning', message: res.error || 'Failed to retry command.' });
      }
    } catch (err: any) {
      setPendingToast({ type: 'warning', message: `Retry failed: ${err.message}` });
    } finally {
      setRetryingCmdId(null);
    }
  };

  const handleCancelCommand = async (cmdId: string) => {
    if (!id) return;
    setCancelingCmdId(cmdId);
    try {
      const res = await api.post(`/operator/devices/${id}/commands/${cmdId}/cancel`);
      if (res.success) {
        setPendingToast({ type: 'info', message: 'Command successfully canceled.' });
        await fetchWorkspace(id);
      } else {
        setPendingToast({ type: 'warning', message: res.error || 'Failed to cancel command.' });
      }
    } catch (err: any) {
      setPendingToast({ type: 'warning', message: `Cancel failed: ${err.message}` });
    } finally {
      setCancelingCmdId(null);
    }
  };

  const handleRefreshAndRegenerate = async (cmdId: string) => {
    if (!id) return;
    setRefreshingRegenCmdId(cmdId);
    try {
      const res = await api.post(`/operator/devices/${id}/commands/${cmdId}/refresh-and-regenerate`);
      if (res.success) {
        setPendingToast({ type: 'info', message: 'Parameter tree discovery initiated. Refreshing device view...' });
        await fetchWorkspace(id);
      } else {
        setPendingToast({ type: 'warning', message: res.error || 'Failed to refresh parameter tree.' });
      }
    } catch (err: any) {
      setPendingToast({ type: 'warning', message: `Refresh failed: ${err.message}` });
    } finally {
      setRefreshingRegenCmdId(null);
    }
  };

  const handleOpenEditConfig = () => {
    if (!workspace) return;
    if (workspace.header?.status !== 'online') {
      setPendingToast({ type: 'warning', message: 'Device Offline - configuration changes unavailable' });
      return;
    }
    setConfigError(null);
    setConfigSuccess(null);
    setConfigForm({
      wifi24Ssid: workspace.wifi?.band24?.ssid && workspace.wifi?.band24?.ssid !== 'Not configured' ? workspace.wifi.band24.ssid : '',
      wifi24Password: '',
      wifi24Channel: workspace.wifi?.band24?.channel ?? 6,
      wifi24Enabled: workspace.wifi?.band24?.status === 'Active',
      wifi24BandwidthMhz: workspace.wifi?.band24?.bandwidthMhz || 20,
      wifi24SecurityMode: wifiSecurityName(workspace.wifi?.band24?.security),
      wifi5gSsid: workspace.wifi?.band5g?.ssid && workspace.wifi?.band5g?.ssid !== 'Not configured' ? workspace.wifi.band5g.ssid : '',
      wifi5gPassword: '',
      wifi5gChannel: workspace.wifi?.band5g?.channel ?? 44,
      wifi5gEnabled: workspace.wifi?.band5g?.status === 'Active',
      wifi5gBandwidthMhz: workspace.wifi?.band5g?.bandwidthMhz || 80,
      wifi5gSecurityMode: wifiSecurityName(workspace.wifi?.band5g?.security),
      pppoeUsername: workspace.wan?.pppoeUsername && workspace.wan?.pppoeUsername !== 'N/A' ? workspace.wan.pppoeUsername : '',
      pppoePassword: '',
      vlanId: vlanInput(workspace.wan),
    });
    setIsConfigOpen(true);
  };

  const handleSaveConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!id) return;
    const isOnline = workspace?.header?.status === 'online';
    if (!isOnline) {
      setConfigError('Device Offline - configuration changes unavailable');
      return;
    }
    setConfigSubmitting(true);
    setConfigError(null);
    setConfigSuccess(null);

    try {
      const supports5g = workspace?.wifi?.band5g?.supported !== false;
      const payload: any = {
        wifi24: {
          ssid: configForm.wifi24Ssid,
          channel: Number(configForm.wifi24Channel),
          enabled: Boolean(configForm.wifi24Enabled),
          bandwidthMhz: Number(configForm.wifi24BandwidthMhz) || 20,
          ...(configForm.wifi24SecurityMode && configForm.wifi24SecurityMode !== wifiSecurityName(workspace?.wifi?.band24?.security)
            ? { securityMode: configForm.wifi24SecurityMode }
            : {}),
        },
        ...(supports5g ? {
          wifi5g: {
            ssid: configForm.wifi5gSsid,
            channel: Number(configForm.wifi5gChannel),
            enabled: Boolean(configForm.wifi5gEnabled),
            bandwidthMhz: Number(configForm.wifi5gBandwidthMhz) || 80,
            ...(configForm.wifi5gSecurityMode && configForm.wifi5gSecurityMode !== wifiSecurityName(workspace?.wifi?.band5g?.security)
            ? { securityMode: configForm.wifi5gSecurityMode }
            : {}),
          },
        } : {}),
        wan: {
          pppoeUsername: configForm.pppoeUsername,
          ...vlanFields(configForm.vlanId),
        },
      };

      if (configForm.wifi24Password) payload.wifi24.password = configForm.wifi24Password;
      if (supports5g && configForm.wifi5gPassword && payload.wifi5g) payload.wifi5g.password = configForm.wifi5gPassword;
      if (configForm.pppoePassword) payload.wan.pppoePassword = configForm.pppoePassword;

      const res = await api.put(`/operator/devices/${id}/configuration`, payload);

      if (res.success) {
        setIsConfigOpen(false);
        if (res.commandId) {
          start30sCommandTracking(res.commandId, 'Updating device configuration... please wait (up to 30 seconds)');
        } else {
          setPendingToast({ type: 'success', message: 'Configuration Updated Successfully' });
          fetchWorkspace(id);
        }
      } else {
        setConfigError(res.error || 'Failed to apply configuration change.');
      }
    } catch (err: any) {
      setConfigError(err.message || 'Network error saving configuration.');
    } finally {
      setConfigSubmitting(false);
    }
  };

  const handleExecuteAction = async () => {
    if (!id || !actionConfirm) return;
    const isOnline = workspace?.header?.status === 'online';
    if (!isOnline) {
      setActionMessage('Device Offline - configuration changes unavailable');
      return;
    }
    setActionExecuting(true);
    setActionMessage(null);
    try {
      const res = await api.post(`/operator/devices/${id}/actions/${actionConfirm.action}`);
      if (res.success) {
        const actionLabel = actionConfirm.label;
        setActionConfirm(null);
        if (res.commandId) {
          start30sCommandTracking(res.commandId, `Dispatching ${actionLabel}... please wait (up to 30 seconds)`);
        } else {
          setPendingToast({ type: 'success', message: res.message || `${actionLabel} dispatched successfully.` });
          fetchWorkspace(id);
        }
      } else {
        setActionMessage(res.error || 'Failed to execute action.');
      }
    } catch (err: any) {
      setActionMessage(`Error: ${err.message}`);
    } finally {
      setActionExecuting(false);
    }
  };

  const handleRunRpc = async () => {
    if (!id) return;
    setRpcRunning(true);
    setRpcOutput(null);
    try {
      const res = await api.post(`/operator/devices/${id}/rpc`, {
        rpcName: rpcSelected,
        params: { path: rpcParam },
      });
      if (res.success) {
        setRpcOutput(JSON.stringify(res.result, null, 2));
      }
    } catch (err: any) {
      setRpcOutput(`RPC Error: ${err.message}`);
    } finally {
      setRpcRunning(false);
    }
  };

  // Site Survey Scan State
  const [surveyScanning, setSurveyScanning] = useState(false);
  const [surveyMessage, setSurveyMessage] = useState<string | null>(null);

  // Summon & Periodic Inform State
  const [isSummoning, setIsSummoning] = useState(false);
  const [summonSuccess, setSummonSuccess] = useState<string | null>(null);
  const [selectedInformInterval, setSelectedInformInterval] = useState<number>(300);
  const [isUpdatingInterval, setIsUpdatingInterval] = useState(false);

  // Delete Device Modal State
  const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);

  // Wi-Fi Management System State
  const [wifiCopied, setWifiCopied] = useState<'24' | '5g' | null>(null);
  const [isWlanModalOpen, setIsWlanModalOpen] = useState(false);
  const [wlanModalMode, setWlanModalMode] = useState<'create' | 'edit'>('create');
  const [wlanInstance, setWlanInstance] = useState<number | null>(null);
  const [wlanSsid, setWlanSsid] = useState('');
  const [wlanBand, setWlanBand] = useState<'2.4GHz' | '5GHz'>('2.4GHz');
  const [wlanSecurity, setWlanSecurity] = useState('WPA2-PSK');
  const [wlanPassword, setWlanPassword] = useState('');
  const [showWlanModalPassword, setShowWlanModalPassword] = useState(false);
  const [wlanChannel, setWlanChannel] = useState('0');
  const [wlanWidth, setWlanWidth] = useState('20');
  const [wlanEnabled, setWlanEnabled] = useState(true);
  const [isSavingWlan, setIsSavingWlan] = useState(false);
  const [wlanModalError, setWlanModalError] = useState<string | null>(null);
  const [wlanModalSuccess, setWlanModalSuccess] = useState<string | null>(null);
  const [deleteSsidConfirm, setDeleteSsidConfirm] = useState<{ instance: number; ssid: string } | null>(null);
  const [isDeletingSsid, setIsDeletingSsid] = useState(false);

  const handleOpenAddSsid = () => {
    setWlanModalMode('create');
    setWlanInstance(null);
    setWlanSsid('');
    setWlanBand('2.4GHz');
    setWlanSecurity('WPA2-PSK');
    setWlanPassword('');
    setShowWlanModalPassword(false);
    setWlanChannel('0');
    setWlanWidth('20');
    setWlanEnabled(true);
    setWlanModalError(null);
    setWlanModalSuccess(null);
    setIsWlanModalOpen(true);
  };

  const handleOpenEditSsid = (iface: any) => {
    setWlanModalMode('edit');
    setWlanInstance(iface.instance);
    setWlanSsid(iface.ssid || '');
    setWlanBand(iface.band === '5GHz' ? '5GHz' : '2.4GHz');
    setWlanSecurity(wifiSecurityName(iface.security) || 'WPA2-PSK');
    setWlanPassword('');
    setShowWlanModalPassword(false);
    setWlanChannel(String(iface.channel != null ? iface.channel : '0'));
    setWlanWidth(iface.band === '5GHz' ? '80' : '20');
    setWlanEnabled(iface.status !== 'Disabled');
    setWlanModalError(null);
    setWlanModalSuccess(null);
    setIsWlanModalOpen(true);
  };

  const handleDuplicateSsid = (iface: any) => {
    setWlanModalMode('create');
    setWlanInstance(null);
    setWlanSsid(`${iface.ssid}_Guest`);
    setWlanBand(iface.band === '5GHz' ? '5GHz' : '2.4GHz');
    setWlanSecurity(wifiSecurityName(iface.security) || 'WPA2-PSK');
    setWlanPassword('');
    setShowWlanModalPassword(false);
    setWlanChannel(String(iface.channel != null ? iface.channel : '0'));
    setWlanWidth(iface.band === '5GHz' ? '80' : '20');
    setWlanEnabled(true);
    setWlanModalError(null);
    setWlanModalSuccess(null);
    setIsWlanModalOpen(true);
  };

  const handleSaveWlanModal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!id) return;
    setIsSavingWlan(true);
    setWlanModalError(null);
    setWlanModalSuccess(null);

    try {
      let res: any;
      if (wlanModalMode === 'create') {
        // Create a new separate SSID without overwriting existing SSIDs
        res = await api.post(`/operator/devices/${id}/wifi/ssid`, {
          ssid: wlanSsid,
          band: wlanBand,
          password: wlanPassword || undefined,
          channel: Number(wlanChannel) || (wlanBand === '5GHz' ? 44 : 6),
          enabled: wlanEnabled,
          bandwidthMhz: Number(wlanWidth) || (wlanBand === '5GHz' ? 80 : 20),
          securityMode: wlanSecurity,
        });
      } else {
        // Editing an existing SSID
        const payload: any = {};
        if (wlanInstance === 1) {
          payload.ssidInstance = wlanInstance;
          payload.wifi24 = {
            ssid: wlanSsid,
            channel: Number(wlanChannel) || 6,
            enabled: wlanEnabled,
            bandwidthMhz: Number(wlanWidth) || 20,
            securityMode: wlanSecurity,
          };
          if (wlanPassword) payload.wifi24.password = wlanPassword;
        } else if (wlanBand === '5GHz' && !wlanSsid.toLowerCase().includes('guest_') && (!/guest|iot/i.test(wlanSsid) || Number(wlanInstance) === 5 || Number(wlanInstance) === 2)) {
          payload.ssidInstance = wlanInstance;
          payload.wifi5g = {
            ssid: wlanSsid,
            channel: Number(wlanChannel) || 44,
            enabled: wlanEnabled,
            bandwidthMhz: Number(wlanWidth) || 80,
            securityMode: wlanSecurity,
          };
          if (wlanPassword) payload.wifi5g.password = wlanPassword;
        } else {
          payload.ssidInstance = wlanInstance;
          payload.customSsid = {
            ssid: wlanSsid,
            channel: Number(wlanChannel) || (wlanBand === '5GHz' ? 44 : 6),
            enabled: wlanEnabled,
            bandwidthMhz: Number(wlanWidth) || (wlanBand === '5GHz' ? 80 : 20),
            securityMode: wlanSecurity,
          };
          if (wlanPassword) payload.customSsid.password = wlanPassword;
        }
        res = await api.put(`/operator/devices/${id}/configuration`, payload);
      }

      if (res.success) {
        setWlanModalSuccess(`SSID [${wlanSsid}] successfully saved and committed to ONT.`);
        setTimeout(async () => {
          setIsWlanModalOpen(false);
          await fetchWorkspace();
        }, 1000);
      } else {
        setWlanModalError(res.error || 'Failed to save SSID configuration.');
      }
    } catch (err: any) {
      setWlanModalError(err.message || 'Error occurred while saving SSID.');
    } finally {
      setIsSavingWlan(false);
    }
  };

  const handleDeleteSsid = async () => {
    if (!id || !deleteSsidConfirm) return;
    setIsDeletingSsid(true);
    try {
      const inst = deleteSsidConfirm.instance;
      if (inst === 1 || inst === 2 || inst === 5) {
        const payload: any = (inst === 2 || inst === 5)
          ? { wifi5g: { enabled: false } }
          : { wifi24: { enabled: false } };
        await api.put(`/operator/devices/${id}/configuration`, payload);
      } else {
        await api.delete(`/operator/devices/${id}/wifi/ssid/${inst}`);
      }
      setDeleteSsidConfirm(null);
      await fetchWorkspace();
    } catch (_) {}
    setIsDeletingSsid(false);
  };

  // WAN Profile Management System State
  const [wanModalMode, setWanModalMode] = useState<'create' | 'edit'>('edit');
  const [selectedProfileId, setSelectedProfileId] = useState<string | null>(null);
  const [isSavingWanProfile, setIsSavingWanProfile] = useState(false);
  const [wanProfileSuccessMsg, setWanProfileSuccessMsg] = useState<string | null>(null);
  const [wanProfileErrorMsg, setWanProfileErrorMsg] = useState<string | null>(null);
  const [deleteProfileConfirm, setDeleteProfileConfirm] = useState<{ id: string; name: string } | null>(null);
  const [isDeletingProfile, setIsDeletingProfile] = useState(false);
  const [isCommittingProfile, setIsCommittingProfile] = useState<string | null>(null);
  const [showWanPassword, setShowWanPassword] = useState(false);
  const [showTelemetryPassword, setShowTelemetryPassword] = useState(false);

  // Form Fields State (Accurately Preserving every field)
  const [pName, setPName] = useState('');
  const [pConnectionType, setPConnectionType] = useState<'PPPoE' | 'IPoE_DHCP' | 'Static' | 'Bridge'>('PPPoE');
  const [pPppoeUser, setPPppoeUser] = useState('');
  const [pPppoePass, setPPppoePass] = useState('');
  const [pMtu, setPMtu] = useState('1492');
  const [pVlanEnabled, setPVlanEnabled] = useState(true);
  const [pVlanId, setPVlanId] = useState('');
  const [pVlanPriority, setPVlanPriority] = useState('0');
  const [pNatEnabled, setPNatEnabled] = useState(true);
  const [pFirewallEnabled, setPFirewallEnabled] = useState(true);
  
  // Service Usage State
  const [pServiceUsage, setPServiceUsage] = useState({
    internet: true,
    voip: false,
    tr069: false,
    iptvDhcp: false,
    iptvBridge: false,
    other: false,
  });

  // Port & SSID Bindings State
  const [pWanPorts, setPWanPorts] = useState<string[]>(['WAN1']);
  const [pLanPorts, setPLanPorts] = useState<string[]>(['LAN1', 'LAN2', 'LAN3', 'LAN4']);
  const [pSsidBindings, setPSsidBindings] = useState<string[]>(['2.4GHz SSID-1', '5GHz SSID-1']);

  const getServiceUsageSummary = (prof: any): string => {
    const su = prof.serviceUsage;
    if (!su) return prof.serviceType || 'Internet';
    const list: string[] = [];
    if (su.internet) list.push('Internet');
    if (su.voip) list.push('VoIP');
    if (su.tr069) list.push('TR-069 (ACS)');
    if (su.iptvDhcp) list.push('IPTV (DHCP)');
    if (su.iptvBridge) list.push('IPTV (Bridge)');
    if (su.other) list.push('Other');
    return list.length > 0 ? list.join(', ') : (prof.serviceType || 'Internet');
  };

  const handleOpenAddProfile = () => {
    setWanModalMode('create');
    setSelectedProfileId(null);
    setPName(`INTERNET_WAN_${(workspace?.wan?.profiles?.length || 0) + 1}`);
    setPConnectionType('PPPoE');
    setPPppoeUser('');
    setPPppoePass('');
    setPMtu('1492');
    setPVlanEnabled(true);
    setPVlanId('');
    setPVlanPriority('0');
    setPNatEnabled(true);
    setPFirewallEnabled(true);
    setPServiceUsage({
      internet: true,
      voip: false,
      tr069: false,
      iptvDhcp: false,
      iptvBridge: false,
      other: false,
    });
    setPWanPorts(['WAN1']);
    setPLanPorts(['LAN1', 'LAN2', 'LAN3', 'LAN4']);
    setPSsidBindings(['2.4GHz SSID-1', '5GHz SSID-1']);
    setShowWanPassword(false);
    setWanProfileErrorMsg(null);
    const formEl = document.getElementById('wan-profile-editor-card');
    if (formEl) formEl.scrollIntoView({ behavior: 'smooth' });
  };

  const handleOpenEditProfile = async (profile: any) => {
    setWanModalMode('edit');
    setSelectedProfileId(profile._id || String(profile.index));
    setWanProfileErrorMsg(null);
    
    // Fetch latest fresh profile from backend to ensure 100% saved accuracy
    try {
      if (id && profile._id) {
        const res = await api.getWanProfile(id, profile._id);
        if (res.success && res.profile) {
          profile = res.profile;
        }
      }
    } catch (_) {}

    // Populate every field from saved state without default overrides
    setPName(profile.name || 'WAN_Profile');
    setPConnectionType(profile.connectionType || 'PPPoE');
    setPPppoeUser(profile.pppoeUsername || '');
    setPPppoePass(''); // Blank preserves existing secret
    setPMtu(String(profile.mtu || 1492));
    setPVlanEnabled(profile.vlanEnabled !== undefined ? profile.vlanEnabled : true);
    setPVlanId(vlanInput(profile));
    setPVlanPriority(String(profile.vlanPriority8021p !== undefined ? profile.vlanPriority8021p : 0));
    setPNatEnabled(profile.natEnabled !== undefined ? profile.natEnabled : true);
    setPFirewallEnabled(profile.firewallEnabled !== undefined ? profile.firewallEnabled : true);
    
    // Restore exact Service Usage checkboxes
    setPServiceUsage({
      internet: profile.serviceUsage?.internet ?? (profile.serviceType === 'INTERNET' || !profile.serviceType),
      voip: profile.serviceUsage?.voip ?? (profile.serviceType === 'VOIP'),
      tr069: profile.serviceUsage?.tr069 ?? (profile.serviceType === 'TR069'),
      iptvDhcp: profile.serviceUsage?.iptvDhcp ?? (profile.serviceType === 'IPTV'),
      iptvBridge: profile.serviceUsage?.iptvBridge ?? false,
      other: profile.serviceUsage?.other ?? false,
    });

    // Restore exact Port & SSID Bindings
    setPWanPorts(Array.isArray(profile.wanPortBindings) && profile.wanPortBindings.length > 0 ? profile.wanPortBindings : ['WAN1']);
    const hwLanDefault = Array.isArray(workspace?.wan?.availableLanPorts) && workspace.wan.availableLanPorts.length > 0
      ? workspace.wan.availableLanPorts.map((p: any) => p.id)
      : ['LAN1', 'LAN2'];
    setPLanPorts(Array.isArray(profile.lanPortBindings) && profile.lanPortBindings.length > 0 ? profile.lanPortBindings : hwLanDefault);
    setPSsidBindings(Array.isArray(profile.ssidBindings) && profile.ssidBindings.length > 0 ? profile.ssidBindings : ['2.4GHz SSID-1', '5GHz SSID-1']);
    setShowWanPassword(false);
    const formEl = document.getElementById('wan-profile-editor-card');
    if (formEl) formEl.scrollIntoView({ behavior: 'smooth' });
  };

  useEffect(() => {
    if (workspace?.wan?.profiles?.length > 0 && !selectedProfileId && wanModalMode !== 'create') {
      handleOpenEditProfile(workspace.wan.profiles[0]);
    }
  }, [workspace]);

  const handleDuplicateProfile = async (profile: any) => {
    if (!id) return;
    try {
      const pId = profile._id || String(profile.index);
      const res = await api.duplicateWanProfile(id, pId);
      if (res.success && res.profile) {
        setWanProfileSuccessMsg(`✅ Succeeded: Profile duplicated as [${res.profile.name}]. Opening in edit mode.`);
        await fetchWorkspace();
        handleOpenEditProfile(res.profile);
      } else {
        setWanProfileErrorMsg(`❌ Duplicate failed: ${res.error || res.message}`);
      }
    } catch (err: any) {
      setWanProfileErrorMsg(`❌ Duplicate error: ${err.message}`);
    }
  };

  const handleDeleteProfile = async () => {
    if (!id || !deleteProfileConfirm) return;
    setIsDeletingProfile(true);
    try {
      const res = await api.deleteWanProfile(id, deleteProfileConfirm.id);
      if (res.success) {
        setWanProfileSuccessMsg(`⏳ Succeeded: Profile [${deleteProfileConfirm.name}] deleted from DB and disable command queued for ONT.`);
        setDeleteProfileConfirm(null);
        if (res.commandId) {
          start30sCommandTracking(res.commandId, `Disabling WAN Profile [${deleteProfileConfirm.name}] on physical ONT...`);
        }
        await fetchWorkspace();
        setTimeout(() => setWanProfileSuccessMsg(null), 5000);
      } else {
        setWanProfileErrorMsg(`❌ Delete failed: ${res.error || res.message}`);
      }
    } catch (err: any) {
      setWanProfileErrorMsg(`❌ Delete error: ${err.message}`);
    } finally {
      setIsDeletingProfile(false);
    }
  };

  const handleCommitProfile = async (profile: any) => {
    if (!id) return;
    const pId = profile._id || String(profile.index);
    setIsCommittingProfile(pId);
    try {
      const res = await api.commitWanProfile(id, pId);
      if (res.success) {
        setWanProfileSuccessMsg(`⏳ Queued: Profile [${profile.name}] queued for physical ONT delivery via TR-069. Awaiting verification...`);
        if (res.commandId) {
          start30sCommandTracking(res.commandId, `Pushing WAN Profile [${profile.name}] to ONT via TR-069...`);
        }
        await fetchWorkspace();
        setTimeout(() => setWanProfileSuccessMsg(null), 6000);
      } else {
        setWanProfileErrorMsg(`❌ Commit failed: ${res.error || res.message}`);
      }
    } catch (err: any) {
      setWanProfileErrorMsg(`❌ Commit error: ${err.message}`);
    } finally {
      setIsCommittingProfile(null);
    }
  };

  const handleSaveProfileForm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!id) return;

    if (!pName.trim()) {
      setWanProfileErrorMsg('Profile name is required.');
      return;
    }
    if (pVlanEnabled) {
      if (!isVlanInputValid(pVlanId)) {
        setWanProfileErrorMsg('Enter a VLAN between 1 and 4094, or leave it blank to keep what the router has.');
        return;
      }
    }
    if (pWanPorts.length === 0) {
      setWanProfileErrorMsg('Please select at least one WAN port binding (e.g. WAN1).');
      return;
    }

    setIsSavingWanProfile(true);
    setWanProfileErrorMsg(null);

    const payload: any = {
      name: pName.trim(),
      connectionType: pConnectionType,
      serviceUsage: pServiceUsage,
      ...vlanFields(pVlanId, pVlanEnabled ? 'TAG' : 'UNTAG'),
      vlanPriority8021p: pVlanEnabled ? parseInt(pVlanPriority, 10) : 0,
      mtu: parseInt(pMtu, 10) || 1492,
      natEnabled: pNatEnabled,
      firewallEnabled: pFirewallEnabled,
      wanPortBindings: pWanPorts,
      lanPortBindings: pLanPorts,
      ssidBindings: pSsidBindings,
      pppoeUsername: pPppoeUser.trim(),
    };

    if (pPppoePass) {
      payload.pppoePassword = pPppoePass;
    }

    try {
      let res: any;
      if (wanModalMode === 'create') {
        res = await api.createWanProfile(id, payload);
      } else if (selectedProfileId) {
        res = await api.updateWanProfile(id, selectedProfileId, payload);
      }

      if (res && res.success) {
        const isQueued = res.status === 'SAVED_AND_QUEUED' || res.commandId;
        setWanProfileSuccessMsg(
          isQueued
            ? `⏳ Succeeded: Profile [${pName}] saved and queued for TR-069 delivery to physical ONT. Awaiting verification.`
            : `✅ Succeeded: Profile [${pName}] ${wanModalMode === 'create' ? 'created' : 'updated'}.`
        );
        if (res.commandId) {
          start30sCommandTracking(res.commandId, `Applying WAN Profile [${pName}] on ONT...`);
        }
        await fetchWorkspace();
        if (res.profile) {
          handleOpenEditProfile(res.profile);
        }
        setTimeout(() => setWanProfileSuccessMsg(null), 6000);
      } else {
        setWanProfileErrorMsg(`❌ Error: ${res?.error || res?.message || 'Failed to save WAN profile'}`);
      }
    } catch (err: any) {
      setWanProfileErrorMsg(`❌ Error: ${err.message}`);
    } finally {
      setIsSavingWanProfile(false);
    }
  };

  const handleSummonDevice = async () => {
    if (!id) return;
    setIsSummoning(true);
    setSummonSuccess(null);
    const startTimestamp = performance.now();
    try {
      const res = await api.summonDevice(id);
      const elapsedMs = Math.round(performance.now() - startTimestamp);
      const elapsedSec = (elapsedMs / 1000).toFixed(2);
      if (res.success) {
        setSummonSuccess(`✅ Succeeded: ONT Summoned & Live Poll Queued in ${elapsedSec}s (${elapsedMs} ms) at ${new Date().toLocaleTimeString()}.`);
        if (res.commandId) {
          start30sCommandTracking(res.commandId, 'Summoning ONT & synchronizing live parameters...');
        }
        await fetchWorkspace();
        setTimeout(() => setSummonSuccess(null), 6000);
      } else {
        setSummonSuccess(`❌ Failed: ${res.error || res.message || 'CPE Connection Request unreachable / timed out'}`);
        setTimeout(() => setSummonSuccess(null), 8000);
      }
    } catch (err: any) {
      setSummonSuccess(`❌ Failed: ${err.message}`);
      setTimeout(() => setSummonSuccess(null), 8000);
    } finally {
      setIsSummoning(false);
    }
  };

  const handleUpdatePeriodicInform = async (targetIntervalSec: number) => {
    if (!id) return;
    setIsUpdatingInterval(true);
    setSummonSuccess(null);
    try {
      const res = await api.setPeriodicInformInterval(id, targetIntervalSec, true);
      if (res.success) {
        setSelectedInformInterval(targetIntervalSec);
        setSummonSuccess(`✅ ${res.message}`);
        if (res.commandId) {
          start30sCommandTracking(res.commandId, `Setting Periodic Inform to ${targetIntervalSec}s & opening live session...`);
        }
        await fetchWorkspace();
        setTimeout(() => setSummonSuccess(null), 6000);
      } else {
        setSummonSuccess(`❌ Failed: ${res.error || 'Could not update Periodic Inform interval'}`);
        setTimeout(() => setSummonSuccess(null), 7000);
      }
    } catch (err: any) {
      setSummonSuccess(`❌ Failed: ${err.message}`);
      setTimeout(() => setSummonSuccess(null), 7000);
    } finally {
      setIsUpdatingInterval(false);
    }
  };

  // Fetch Parameters State
  const [isFetchingParams, setIsFetchingParams] = useState(false);
  const [fetchParamsMsg, setFetchParamsMsg] = useState<string | null>(null);

  const handleFetchParameters = async () => {
    if (!id) return;
    setIsFetchingParams(true);
    setFetchParamsMsg(null);
    const start = performance.now();
    try {
      const summonRes = await api.summonDevice(id);
      const refreshRes = await api.post(`/operator/devices/${id}/refresh-telemetry`, { force: true });
      const elapsedMs = Math.round(performance.now() - start);
      const elapsedSec = (elapsedMs / 1000).toFixed(2);
      if (refreshRes?.commandId) {
        start30sCommandTracking(refreshRes.commandId, 'Syncing WAN, Wi-Fi & device parameters within 30s window...');
      }
      if (summonRes.success || refreshRes.success) {
        setFetchParamsMsg(`✅ 30s Live Refresh Started (${elapsedSec}s). Polling ONT response via TR-069...`);
        await fetchWorkspace();
        setTimeout(() => setFetchParamsMsg(null), 6000);
      } else {
        setFetchParamsMsg(`❌ Failed: ${summonRes.error || refreshRes.error || 'Failed to fetch parameters'}`);
      }
    } catch (err: any) {
      setFetchParamsMsg(`❌ Failed: ${err.message}`);
    } finally {
      setIsFetchingParams(false);
    }
  };

  const handleScanNeighborWiFi = async () => {
    if (!id) return;
    setSurveyScanning(true);
    setSurveyMessage(null);
    try {
      const res = await api.scanNeighborWiFi(id);
      if (res.success) {
        setSurveyMessage(res.message || 'RF Neighbor Wi-Fi survey completed and updated.');
        await fetchWorkspace(id, true);
        if (res.supported !== false) {
          setTimeout(() => setSurveyMessage(null), 5000);
        }
      } else {
        setSurveyMessage(res.error || 'Unable to run RF Neighbor Wi-Fi survey.');
      }
    } catch (err: any) {
      setSurveyMessage(`Scan error: ${err.message}`);
    } finally {
      setSurveyScanning(false);
    }
  };

  const handleDeleteDevice = async () => {
    if (!id) return;
    setIsDeleting(true);
    try {
      const res = await api.deleteDevice(id);
      if (res.success) {
        navigate('/operator/devices');
      }
    } catch (_) {}
    setIsDeleting(false);
  };

  useEffect(() => {
    const initialSec = workspace?.sessionTracker?.secondsUntilNextInform;
    if (initialSec == null || Number.isNaN(Number(initialSec))) {
      setLiveCountdownSec(null);
      return;
    }
    setLiveCountdownSec(Math.max(0, Number(initialSec)));
    const timer = setInterval(() => {
      setLiveCountdownSec((prev) => {
        if (prev === null) return null;
        if (prev <= 0) return Number(workspace?.sessionTracker?.periodicIntervalSeconds || 300);
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(timer);
  }, [workspace?.sessionTracker?.secondsUntilNextInform, workspace?.sessionTracker?.periodicIntervalSeconds]);

  const formatCountdownMMSS = (sec: number | null): string => {
    if (sec === null || !Number.isFinite(sec)) return '00:00s';
    const clamped = Math.max(0, Math.floor(sec));
    const mins = Math.floor(clamped / 60);
    const rem = clamped % 60;
    return `${String(mins).padStart(2, '0')}:${String(rem).padStart(2, '0')}s`;
  };

  const handleExportAudit = () => {
    if (!workspace) return;
    const exportPayload = {
      exportedAt: new Date().toISOString(),
      serialNumber: workspace.header?.serialNumber,
      header: workspace.header,
      optical: workspace.optical,
      hardware: workspace.hardware,
      wan: workspace.wan,
      wifi: workspace.wifi,
      connectedDevices: workspace.connectedDevices,
      diagnostics: workspace.diagnostics,
      auditLogs: workspace.auditLogs,
      logs: workspace.logs,
      queue: workspace.queue,
    };
    const blob = new Blob([JSON.stringify(exportPayload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${workspace.header?.serialNumber || 'ont'}-noc-audit.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const quickPingAbort = useRef<AbortController | null>(null);
  useEffect(() => () => quickPingAbort.current?.abort(), []);
  const lastPing = (Array.isArray(workspace?.diagnostics) ? workspace.diagnostics : []).find((d: any) => d.type === 'ping' && d.source === 'router');
  const handleQuickPingOverview = async () => {
    if (!id) return;
    const ctrl = new AbortController();
    quickPingAbort.current = ctrl;
    setQuickPingRunning(true);
    try {
      const test = await runRouterTest(id, { type: 'ping', targetHost: '8.8.8.8' }, () => {}, ctrl.signal);
      if (ctrl.signal.aborted) return;
      const r = test.result;
      setPendingToast({
        type: r?.success ? 'success' : 'warning',
        message: r?.success
          ? `The router reached 8.8.8.8 in ${r.latencyAvgMs ?? '?'} ms`
          : r?.rawOutput || test.message || 'The router has not answered yet. The result will appear under Diagnostics.',
      });
      await fetchWorkspace(id, true);
    } catch (err: any) {
      if (!ctrl.signal.aborted) setPendingToast({ type: 'warning', message: err.message || 'The test could not be started.' });
    } finally {
      if (!ctrl.signal.aborted) setQuickPingRunning(false);
    }
  };

  useEffect(() => {
    if (activeTab === 'queue' && tasksSubView === 'firmware' && firmwaresList.length === 0) {
      api.get('/operator/firmware').then((res: any) => {
        if (res?.success && Array.isArray(res.firmwares)) {
          setFirmwaresList(res.firmwares);
          if (res.firmwares[0]?._id) setSelectedFirmwareId(res.firmwares[0]._id);
        }
      }).catch(() => {});
    }
  }, [activeTab, tasksSubView]);

  const handleDeployFirmware = async () => {
    if (!id || !selectedFirmwareId) return;
    setIsDeployingFirmware(true);
    setFirmwareDeployMsg(null);
    try {
      const res: any = await api.post('/operator/firmware/deploy', {
        deviceId: id,
        firmwareId: selectedFirmwareId,
      });
      if (res?.success) {
        setFirmwareDeployMsg(`Firmware upgrade dispatched (${res.message || 'Queued via TR-069 Download'})`);
        if (res.command?._id) {
          start30sCommandTracking(res.command._id, 'Deploying TR-069 <cwmp:Download> firmware image...');
        }
        await fetchWorkspace(id, true);
      } else {
        setFirmwareDeployMsg(res?.error || res?.message || 'Firmware safety check prevented deployment.');
      }
    } catch (err: any) {
      setFirmwareDeployMsg(err?.message || 'Error deploying firmware.');
    } finally {
      setIsDeployingFirmware(false);
    }
  };

  const isOnline = workspace?.header?.status === 'online';
  const pendingCmdCount = workspace?.queue?.filter((q: any) => q.status === 'pending' || q.status === 'sending').length || 0;
  const activeClientsCount = (workspace?.connectedDevices || []).filter(
    (c: any) => c.connected !== false && c.active !== false && c.status !== 'Offline'
  ).length;

  const tabs: { key: TabType; label: string; icon: any }[] = [
    { key: 'analysis', label: 'Overview', icon: Home },
    { key: 'wifi', label: 'Wi-Fi & Radio', icon: Wifi },
    { key: 'wan', label: 'WAN & PPPoE', icon: Globe },
    { key: 'connected', label: `Connected Clients (${activeClientsCount})`, icon: Monitor },
    { key: 'diagnostics', label: 'Diagnostics', icon: Zap },
    { key: 'logs', label: 'TR-069 RPC Logs', icon: FileText },
    { key: 'queue', label: pendingCmdCount > 0 ? `Firmware & Tasks (${pendingCmdCount})` : 'Firmware & Tasks', icon: ListOrdered },
  ];

  return (
    <Shell
      portalType="operator"
      title="Device details"
      breadcrumbs={[
        { label: 'ONT Fleet', href: '/operator/devices' },
        { label: workspace?.header?.serialNumber || 'Device Workspace' },
      ]}
    >
      <StateWrapper isLoading={isLoading && !workspace} hasData={Boolean(workspace)} error={error} onRetry={() => fetchWorkspace(id, false)}>
        {workspace && (
          <div className="space-y-5">
            {/* Enterprise NOC Region / Broker Strip + Breadcrumb & Action Bar */}
            <div className="bg-white border border-slate-200 rounded-xl shadow-card overflow-visible">
              <div className="px-4 py-2 bg-slate-50 border-b border-slate-200 rounded-t-2xl flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex items-center space-x-2 text-slate-500">
                  <span className="inline-flex items-center space-x-1.5 font-mono font-semibold text-slate-900">
                    <span className={`w-2 h-2 rounded-full ${isOnline ? 'bg-emerald-500 animate-pulse' : 'bg-rose-500'}`} />
                    <span>NOC Broker: TR-069 / TR-369 ACS</span>
                  </span>
                  <span>•</span>
                  <nav className="flex items-center space-x-1.5 font-medium">
                    <button type="button" onClick={() => navigate('/operator/devices')} className="hover:text-brand-600 transition">
                      Network Inventory
                    </button>
                    <span>/</span>
                    <span className="font-mono text-slate-700">
                      {workspace.location?.oltName && workspace.location?.oltName !== 'Unmapped'
                        ? `${workspace.location.oltName}${workspace.location?.ponPort ? `-${workspace.location.ponPort}` : ''}`
                        : workspace.header?.vendor || 'ONT'}
                    </span>
                    <span>/</span>
                    <span className="font-mono font-semibold text-slate-900 tabular-nums">{workspace.header.serialNumber}</span>
                  </nav>
                </div>
                <div className="flex items-center space-x-2">
                  <span className="font-mono text-slate-500">
                    Model: <strong className="text-slate-900">{workspace.header.model}</strong>
                  </span>
                  <span>•</span>
                  <span className="font-mono text-slate-500">
                    FW: <strong className="text-slate-900">{workspace.header.firmwareVersion}</strong>
                  </span>
                </div>
              </div>

              <div className="p-4 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3.5">
                <div className="flex items-center space-x-3.5">
                  <button
                    onClick={() => navigate('/operator/devices')}
                    className="p-2 rounded-xl bg-slate-50 hover:bg-slate-100 border border-slate-200 text-slate-900 transition"
                    title="Back to Network Inventory"
                  >
                    <ArrowLeft className="w-4 h-4" />
                  </button>
                  <div>
                    <div className="flex items-center space-x-2 flex-wrap gap-y-1.5">
                      <h2 className="text-lg font-semibold text-slate-900 tabular-nums tracking-tight">
                        {workspace.header.serialNumber}
                      </h2>
                      <button
                        type="button"
                        onClick={() => {
                          navigator.clipboard.writeText(workspace.header.serialNumber || '');
                          setSerialCopied(true);
                          setTimeout(() => setSerialCopied(false), 1800);
                        }}
                        className="p-1.5 rounded-lg bg-slate-50 hover:bg-brand-50 border border-slate-200 text-slate-600 hover:text-brand-600 transition"
                        title="Copy Serial Number"
                      >
                        {serialCopied ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                      </button>

                      <span
                        className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold tracking-wide border ${
                          isOnline
                            ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                            : 'bg-rose-50 text-rose-800 border-rose-200'
                        }`}
                      >
                        <span className={`w-1.5 h-1.5 rounded-full mr-1.5 ${isOnline ? 'bg-emerald-500 animate-pulse' : 'bg-rose-500'}`} />
                        {isOnline ? 'ONLINE • CWMP READY' : 'OFFLINE'}
                      </span>

                      {!isOnline && (workspace.livenessInfo?.offlineReason || workspace.header?.offlineReason) && (
                        <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold bg-rose-50 text-rose-800 border border-rose-200">
                          <AlertTriangle className="w-3 h-3 mr-1 text-rose-600" />
                          {(() => {
                            const r = workspace.livenessInfo?.offlineReason || workspace.header?.offlineReason;
                            const missed = workspace.livenessInfo?.missedInformCount || workspace.header?.missedInformCount || 0;
                            if (r === 'OPTICAL_LOS') return 'Optical LOS';
                            if (r === 'DYING_GASP') return 'Dying Gasp';
                            if (r === 'NEVER_REPORTED') return 'Never Reported';
                            if (r === 'MISSED_PERIODIC_INFORM') return `Missed Inform${missed > 0 ? ` (${missed}x)` : ''}`;
                            return String(r);
                          })()}
                        </span>
                      )}

                      {(isSummoning || isUpdatingInterval) ? (
                        <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold bg-amber-50 text-amber-800 border border-amber-300 animate-pulse">
                          ● OPENING SESSION...
                        </span>
                      ) : (workspace.sessionTracker?.isSessionActive || workspace.sessionTracker?.isSessionOpened) ? (
                        <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold bg-emerald-100 text-emerald-800 border border-emerald-300 animate-pulse">
                          SESSION LIVE
                        </span>
                      ) : null}

                      <Badge variant={workspace.header.protocol.includes('TR-369') ? 'purple' : 'info'}>
                        {workspace.header.protocol}
                      </Badge>
                    </div>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Subscriber: <span className="font-semibold text-slate-900">{workspace.location?.subscriberName || 'Unassigned'}</span>
                      {workspace.header?.wanIp && (
                        <span className="ml-2 font-mono text-brand-600 tabular-nums">• WAN {workspace.header.wanIp}</span>
                      )}
                    </p>
                  </div>
                </div>

                {/* Cohesive NOC Toolbar + Overflow Menu */}
                <div className="flex items-center space-x-2 flex-wrap gap-y-2 relative">
                  {workspace.activeCommand?.exists && (
                    <div className="flex items-center space-x-1.5 px-2.5 py-1.5 bg-amber-50 border border-amber-200 rounded-xl text-amber-900 text-xs font-semibold">
                      <RefreshCw className="w-3.5 h-3.5 animate-spin text-amber-700" />
                      <span>{workspace.activeCommand.action}</span>
                    </div>
                  )}

                  <Button
                    size="sm"
                    variant="outline"
                    onClick={handleRefreshTelemetry}
                    isLoading={isRefreshing || isFetchingParams}
                    disabled={!isOnline || workspace.activeCommand?.exists || isSummoning || isFetchingParams || isRefreshing || isOverlayActive}
                    title="Trigger 30s live WAN, Wi-Fi & optical telemetry sync"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 mr-1.5 ${(isRefreshing || isFetchingParams) ? 'animate-spin' : ''}`} />
                    <span>Refresh Telemetry</span>
                  </Button>

                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      const primaryProfile = (workspace.wan?.profiles || [])[0] || null;
                      setWanDrawerProfile(primaryProfile);
                      setWanDrawerOpen(true);
                    }}
                  >
                    <Globe className="w-3.5 h-3.5 mr-1.5 text-brand-600" />
                    <span>WAN Profiles</span>
                  </Button>

                  <Button size="sm" variant="outline" onClick={handleExportAudit} title="Download full NOC JSON snapshot & audit">
                    <Download className="w-3.5 h-3.5 mr-1.5" />
                    <span>Export Audit</span>
                  </Button>

                  <Button
                    size="sm"
                    variant="primary"
                    onClick={handleSummonDevice}
                    isLoading={isSummoning}
                    disabled={!isOnline || workspace.activeCommand?.exists || isSummoning || isFetchingParams || isRefreshing || isOverlayActive}
                    className="bg-brand-600 hover:bg-brand-700 text-white font-semibold"
                  >
                    <Zap className="w-3.5 h-3.5 mr-1.5" />
                    <span>{isSummoning ? 'Connecting...' : 'Connection Request'}</span>
                  </Button>

                  {/* ... Overflow Menu */}
                  <div className="relative">
                    <button
                      type="button"
                      onClick={() => setOverflowMenuOpen((v) => !v)}
                      className="p-2 rounded-xl bg-slate-50 hover:bg-slate-100 border border-slate-200 text-slate-700 transition"
                      aria-label="More device actions"
                    >
                      <MoreHorizontal className="w-4 h-4" />
                    </button>
                    {overflowMenuOpen && (
                      <div className="absolute right-0 mt-1.5 w-48 bg-white border border-slate-200 rounded-xl shadow-elevated z-40 py-1 text-xs">
                        <button
                          type="button"
                          onClick={() => {
                            setOverflowMenuOpen(false);
                            handleFetchParameters();
                          }}
                          disabled={!isOnline}
                          className="w-full px-3.5 py-2 text-left text-slate-900 hover:bg-slate-50 flex items-center space-x-2 disabled:opacity-40"
                        >
                          <Cpu className="w-3.5 h-3.5 text-brand-600" />
                          <span>Full Tree Sync (GPN/GPV)</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setOverflowMenuOpen(false);
                            handleOpenEditConfig();
                          }}
                          disabled={!isOnline}
                          className="w-full px-3.5 py-2 text-left text-slate-900 hover:bg-slate-50 flex items-center space-x-2 disabled:opacity-40"
                        >
                          <Edit3 className="w-3.5 h-3.5 text-slate-600" />
                          <span>Quick Wi-Fi &amp; WAN Modal</span>
                        </button>
                        <div className="my-1 border-t border-slate-100" />
                        <button
                          type="button"
                          onClick={() => {
                            setOverflowMenuOpen(false);
                            setActionConfirm({ action: 'reboot', label: 'Reboot ONT', danger: false });
                          }}
                          disabled={!isOnline}
                          className="w-full px-3.5 py-2 text-left text-slate-900 hover:bg-slate-50 flex items-center space-x-2 disabled:opacity-40"
                        >
                          <RotateCcw className="w-3.5 h-3.5 text-amber-600" />
                          <span>Reboot ONT</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setOverflowMenuOpen(false);
                            setActionConfirm({ action: 'reset', label: 'Factory Reset', danger: true });
                          }}
                          disabled={!isOnline}
                          className="w-full px-3.5 py-2 text-left text-rose-700 hover:bg-rose-50 flex items-center space-x-2 disabled:opacity-40"
                        >
                          <AlertTriangle className="w-3.5 h-3.5" />
                          <span>Factory Reset</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setOverflowMenuOpen(false);
                            setDeleteConfirmOpen(true);
                          }}
                          className="w-full px-3.5 py-2 text-left text-rose-700 hover:bg-rose-50 flex items-center space-x-2 font-semibold"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          <span>Delete ONT</span>
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            </div>

            {/* UNIFIED CWMP SESSION & ENDPOINT BAR */}
            <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-card space-y-3">
              <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
                <div className="flex items-center space-x-3">
                  <div
                    className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 border ${
                      workspace.sessionTracker?.isSessionActive
                        ? 'bg-emerald-50 text-emerald-600 border-emerald-200 animate-pulse'
                        : isOnline
                        ? 'bg-brand-50 text-brand-600 border-brand-200'
                        : 'bg-rose-50 text-rose-500 border-rose-200'
                    }`}
                  >
                    <Radio className="w-5 h-5" />
                  </div>
                  <div>
                    <div className="flex items-center space-x-2 flex-wrap gap-y-1">
                      <span className="text-xs font-semibold text-slate-900">
                        Unified CWMP Session &amp; Endpoints
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded-full text-[11px] font-semibold font-mono tabular-nums border ${
                          (isSummoning || isUpdatingInterval || isOverlayActive)
                            ? 'bg-amber-50 text-amber-800 border-amber-300 animate-pulse'
                            : (workspace.sessionTracker?.isSessionActive || workspace.sessionTracker?.isSessionOpened)
                            ? 'bg-emerald-50 text-emerald-800 border-emerald-300'
                            : isOnline
                            ? 'bg-brand-50 text-brand-700 border-brand-200'
                            : 'bg-rose-50 text-rose-700 border-rose-200'
                        }`}
                      >
                        {(isSummoning || isUpdatingInterval || isOverlayActive)
                          ? `LIVE CONNECTION • ${overlaySecondsLeft}s`
                          : isOnline
                          ? `NEXT INFORM ${formatCountdownMMSS(liveCountdownSec ?? workspace.sessionTracker?.secondsUntilNextInform ?? null)}`
                          : `OFFLINE • ${workspace.livenessInfo?.offlineReason || 'UNREACHABLE'}`}
                      </span>
                    </div>
                    <p className="text-xs text-slate-500 font-mono tabular-nums mt-0.5">
                      Last Inform: <strong className="text-slate-900">{workspace.sessionTracker?.lastInformAt ? new Date(workspace.sessionTracker.lastInformAt).toLocaleTimeString('en-IN') : 'Never'}</strong>
                      {' • '}Interval: <strong className="text-slate-900">{workspace.sessionTracker?.periodicIntervalSeconds || 300}s</strong>
                      {workspace.header?.cwmpNamespace && ` • ${workspace.header.cwmpNamespace.split(':').pop()}`}
                    </p>
                  </div>
                </div>

                {/* Live Countdown + Inline Interval Selector + Copyable Endpoints */}
                <div className="flex flex-wrap items-center gap-2">
                  <div className="px-3 py-1.5 bg-brand-50 border border-brand-200 rounded-xl flex items-center space-x-2 tabular-nums">
                    <Clock className="w-3.5 h-3.5 text-brand-600" />
                    <span className="text-xs font-mono font-semibold text-brand-900">
                      {formatCountdownMMSS(liveCountdownSec ?? workspace.sessionTracker?.secondsUntilNextInform ?? null)}
                    </span>
                  </div>

                  <div className="flex items-center space-x-1.5 px-2.5 py-1 bg-slate-50 border border-slate-200 rounded-xl">
                    <select
                      value={selectedInformInterval}
                      onChange={(e) => setSelectedInformInterval(Number(e.target.value))}
                      className="text-xs font-mono font-semibold text-slate-900 bg-transparent focus:outline-none"
                      aria-label="Select Periodic Inform Interval"
                    >
                      <option value={30}>30s</option>
                      <option value={60}>60s</option>
                      <option value={300}>300s</option>
                      <option value={900}>900s</option>
                    </select>
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() => handleUpdatePeriodicInform(selectedInformInterval)}
                      isLoading={isUpdatingInterval}
                      disabled={!isOnline || isUpdatingInterval}
                      className="text-xs px-2 py-1"
                    >
                      Apply
                    </Button>
                  </div>

                  {cwmpStats && [
                    { k: 'primary', label: 'Primary :9090', url: cwmpStats.port9090CwmpUrl, cls: 'bg-emerald-50 border-emerald-200 text-emerald-800' },
                    { k: 'legacy', label: 'Legacy :7547', url: cwmpStats.port7547CwmpUrl, cls: 'bg-slate-50 border-slate-200 text-slate-700' },
                  ].filter((ep) => Boolean(ep.url)).map((ep) => (
                    <button
                      key={ep.k}
                      type="button"
                      onClick={() => {
                        navigator.clipboard.writeText(ep.url);
                        setCopiedCwmpUrl(ep.k);
                        setTimeout(() => setCopiedCwmpUrl(null), 1800);
                      }}
                      title={`Copy ${ep.url}`}
                      className={`inline-flex items-center space-x-1.5 px-2.5 py-1.5 rounded-xl border text-xs font-mono hover:opacity-85 transition ${ep.cls}`}
                    >
                      <span className="font-semibold">{ep.label}</span>
                      {copiedCwmpUrl === ep.k ? <Check className="w-3 h-3 text-emerald-600" /> : <Copy className="w-3 h-3 opacity-70" />}
                    </button>
                  ))}
                </div>
              </div>

              {/* Live Connection Request Progress Bar */}
              {(isOverlayActive || isSummoning || isUpdatingInterval || workspace.activeCommand?.exists) && (
                <div className="pt-1 space-y-1">
                  <div className="flex justify-between text-[11px] font-mono text-brand-600 tabular-nums">
                    <span>{overlayTitle || 'Executing TR-069 Connection Request session...'}</span>
                    <span>{isOverlayActive ? `${overlaySecondsLeft}s window` : 'Active'}</span>
                  </div>
                  <div className="w-full h-1.5 bg-slate-100 rounded-full overflow-hidden">
                    <div
                      className="h-full bg-brand-600 rounded-full transition-all duration-500"
                      style={{
                        width: isOverlayActive ? `${Math.max(8, Math.round(((30 - overlaySecondsLeft) / 30) * 100))}%` : '65%',
                      }}
                    />
                  </div>
                </div>
              )}
            </div>

            {/* Auto-Sync & Router Telemetry Report Banner */}
            {workspace.cachedReport && (
              <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-700">
                <div className="flex items-center space-x-2.5">
                  <span
                    className={`inline-flex items-center px-2 py-0.5 rounded-md text-xs font-semibold ${
                      workspace.cachedReport.dataSource === 'CACHED_TR069_GPV'
                        ? 'bg-emerald-100 text-emerald-800'
                        : workspace.cachedReport.dataSource === 'INFORM_SYNCED' || workspace.header?.lastInform
                        ? 'bg-brand-100 text-brand-800'
                        : 'bg-slate-200 text-slate-700'
                    }`}
                  >
                    {workspace.cachedReport.dataSource === 'CACHED_TR069_GPV'
                      ? 'AUTO-SYNCED (LIVE CPE)'
                      : workspace.cachedReport.dataSource === 'INFORM_SYNCED' || workspace.header?.lastInform
                      ? 'AUTO-SYNCED (INFORM)'
                      : 'AWAITING ROUTER INFORM'}
                  </span>
                  <span>
                    Last Auto-Sync:{' '}
                    <strong className="text-slate-900 font-mono">
                      {workspace.cachedReport.lastSyncAt
                        ? new Date(workspace.cachedReport.lastSyncAt).toLocaleString()
                        : workspace.header?.lastInform
                        ? new Date(workspace.header.lastInform).toLocaleString()
                        : 'Pending first Inform'}
                    </strong>
                  </span>
                  {workspace.cachedReport.stale && (
                    <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold bg-amber-100 text-amber-800 border border-amber-300">
                      REFRESH DUE
                    </span>
                  )}
                </div>
                <div className="flex items-center space-x-3 text-slate-500 text-xs">
                  <span>Raw Parameters: <strong className="font-mono text-slate-700">{workspace.cachedReport.rawParametersCount || 0}</strong></span>
                  <span>Sync Mode: <strong className="text-slate-700">Auto on Every Inform + Connection Request</strong></span>
                </div>
              </div>
            )}

            {/* Offline Guard Banner */}
            {!isOnline && (
              <div className="p-4 bg-amber-50 border border-amber-200 rounded-xl flex items-center justify-between text-amber-900 text-xs font-semibold shadow-xs animate-fadeIn">
                <div className="flex items-center space-x-3">
                  <AlertTriangle className="w-5 h-5 text-amber-600 shrink-0" />
                  <div>
                    <p className="font-semibold text-amber-950">Device Offline - configuration changes unavailable</p>
                    <p className="text-xs text-amber-700 font-normal mt-0.5">
                      ONT must be online to execute real-time TR-069 parameter writes, Wi-Fi changes, or reboot commands.
                    </p>
                  </div>
                </div>
                <Badge variant="warning">ACTIONS DISABLED</Badge>
              </div>
            )}

            {/* Pending Notifications & Toasts */}
            {pendingToast && (
              <div className={`p-4 rounded-xl border flex items-center justify-between text-xs font-semibold animate-fadeIn ${
                pendingToast.type === 'success'
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                  : pendingToast.type === 'warning'
                  ? 'bg-amber-50 border-amber-200 text-amber-900'
                  : 'bg-brand-50 border-brand-200 text-brand-900'
              }`}>
                <div className="flex items-center space-x-2.5">
                  {pendingToast.type === 'success' ? (
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                  ) : (
                    <Info className="w-4 h-4 text-brand-600 shrink-0" />
                  )}
                  <span>{pendingToast.message}</span>
                </div>
                <button onClick={() => setPendingToast(null)} className="text-slate-400 hover:text-slate-600 p-1">
                  <X className="w-4 h-4" />
                </button>
              </div>
            )}

            {summonSuccess && (
              <div className="p-3.5 bg-emerald-50 border border-emerald-200 rounded-xl text-xs font-semibold text-emerald-800 flex items-center space-x-2 animate-fadeIn">
                <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
                <span>{summonSuccess}</span>
              </div>
            )}

            {fetchParamsMsg && (
              <div className="p-3.5 bg-[#EEF2FF] border border-[#C7D2FE] rounded-xl text-xs font-semibold text-[#3730A3] flex items-center space-x-2 animate-fadeIn">
                <CheckCircle2 className="w-4 h-4 text-[#4F46E5] shrink-0" />
                <span>{fetchParamsMsg}</span>
              </div>
            )}

            {/* 7-Tab Engineering Console Navigation */}
            <div className="bg-white border border-slate-200 rounded-xl px-2 pt-1.5 shadow-subtle flex space-x-2 overflow-x-auto scrollbar-thin">
              {tabs.map(({ key, label, icon: Icon }) => (
                <button
                  key={key}
                  onClick={() => setActiveTab(key)}
                  className={`flex items-center space-x-1.5 px-3 pb-2.5 pt-2 text-xs font-semibold whitespace-nowrap border-b-2 transition ${
                    activeTab === key
                      ? 'border-brand-600 text-brand-600 font-semibold'
                      : 'border-transparent text-slate-500 hover:text-slate-900'
                  }`}
                >
                  <Icon className={`w-3.5 h-3.5 ${activeTab === key ? 'text-brand-600' : 'text-slate-500'}`} />
                  <span>{label}</span>
                </button>
              ))}
            </div>

            {/* TAB CONTENT 1: ANALYSIS */}
            {activeTab === 'analysis' && (
              <div className="space-y-5">
                {/* 1. Hardware Identity Card (Front-Panel LED Illustration + SLA Gauge + Identity) */}
                <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
                  <div className="xl:col-span-8 bg-white border border-slate-200 rounded-xl p-6 shadow-card space-y-5">
                    <div className="flex items-center justify-between border-b border-slate-200 pb-3">
                      <h3 className="text-xs font-semibold text-slate-900">
                        Hardware Identity &amp; Front-Panel LEDs
                      </h3>
                      <span className="text-xs font-mono text-slate-500">{workspace.header.dataModel}</span>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-5 gap-6 items-center">
                      <div className="md:col-span-2 flex flex-col items-center space-y-3">
                        <ModelSpecificOntGraphic
                          model={workspace.header.model}
                          vendor={workspace.header.vendor}
                          oui={workspace.header.oui}
                          productClass={workspace.device?.productClass || (workspace.header as any)?.productClass || 'ONT'}
                          hardwareVersion={workspace.header.hardwareVersion}
                          softwareVersion={workspace.header.softwareVersion}
                          serialNumber={workspace.header.serialNumber}
                          isOnline={isOnline}
                          rxPower={workspace.optical?.rxPowerDbm}
                          className="w-full"
                        />

                        {/* Front-Panel Labeled LED Strip */}
                        <div className="w-full px-3 py-2 bg-slate-900 rounded-xl border border-slate-800 grid grid-cols-6 gap-1 text-center">
                          {[
                            { name: 'PWR', ok: isOnline },
                            { name: 'PON', ok: isOnline && (workspace.optical?.rxPowerDbm == null || workspace.optical.rxPowerDbm > -29) },
                            { name: 'LOS', ok: false, warn: !isOnline || (workspace.optical?.rxPowerDbm != null && workspace.optical.rxPowerDbm <= -29) },
                            { name: 'NET', ok: isOnline && Boolean(workspace.header?.wanIp && workspace.header.wanIp !== 'Unassigned') },
                            { name: 'WLAN', ok: isOnline && (workspace.wifi?.band24?.status === 'Active' || workspace.wifi?.band5g?.status === 'Active') },
                            { name: 'LAN', ok: isOnline && activeClientsCount > 0 },
                          ].map((led) => (
                            <div key={led.name} className="flex flex-col items-center space-y-1">
                              <span
                                className={`w-2 h-2 rounded-full ${
                                  led.warn
                                    ? 'bg-rose-500 animate-pulse shadow-[0_0_6px_#F43F5E]'
                                    : led.ok
                                    ? 'bg-emerald-400 shadow-[0_0_6px_#34D399]'
                                    : 'bg-slate-600'
                                }`}
                              />
                              <span className="text-[11px] font-mono text-slate-300 font-semibold">{led.name}</span>
                            </div>
                          ))}
                        </div>
                      </div>

                      <div className="md:col-span-3 grid grid-cols-2 gap-y-4 gap-x-5 text-xs tabular-nums">
                        <div>
                          <span className="text-slate-500 block mb-0.5">Serial Number</span>
                          <span className="font-mono font-semibold text-slate-900">{workspace.header.serialNumber}</span>
                        </div>
                        <div>
                          <span className="text-slate-500 block mb-0.5">Hardware Vendor / Model</span>
                          <span className="font-semibold text-slate-900">{workspace.header.vendor} {workspace.header.model}</span>
                        </div>
                        <div>
                          <span className="text-slate-500 block mb-0.5">Firmware Version</span>
                          <span className="font-mono text-slate-900">{workspace.header.firmwareVersion}</span>
                        </div>
                        <div>
                          <span className="text-slate-500 block mb-0.5">System Uptime</span>
                          <span className="font-mono text-slate-900">{workspace.header.uptime}</span>
                        </div>
                        <div>
                          <span className="text-slate-500 block mb-0.5">Primary WAN IP</span>
                          <span className="font-mono font-semibold text-brand-600">{workspace.header.wanIp}</span>
                        </div>
                        <div>
                          <span className="text-slate-500 block mb-0.5">WAN MAC Address</span>
                          <span className="font-mono text-slate-700">{workspace.header.wanMac}</span>
                        </div>
                        <div className="col-span-2">
                          <span className="text-slate-500 block mb-0.5">Last CPE Heartbeat</span>
                          <span className="font-mono text-slate-700">
                            {workspace.header?.lastSeen ? new Date(workspace.header.lastSeen).toLocaleString() : 'Just now'}
                          </span>
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Right Device health Card */}
                  <div className="xl:col-span-4 bg-white border border-slate-200 rounded-xl p-6 shadow-card flex flex-col justify-between space-y-4">
                    <div className="flex items-center justify-between border-b border-slate-200 pb-3">
                      <h3 className="text-xs font-semibold text-slate-900">Device health</h3>
                      <Badge variant={isOnline ? 'success' : 'danger'}>{workspace.header?.quality || (isOnline ? 'Good' : 'Critical')}</Badge>
                    </div>

                    <CircularGauge score={workspace.ratings?.overallScore ?? null} quality={workspace.header?.quality ?? 'No data'} />

                    <div className="space-y-2.5 text-xs tabular-nums">
                      {[
                        { label: 'Ping Health', val: workspace.ratings?.pingHealth || 'No data' },
                        { label: 'Optical Signal Health', val: workspace.ratings?.signalHealth || 'No data' },
                        { label: 'Hardware Stability', val: workspace.ratings?.hardwareHealth || 'No data' },
                      ].map((row) => (
                        <div key={row.label} className="space-y-1">
                          <div className="flex justify-between">
                            <span className="text-slate-600 font-medium">{row.label}</span>
                            <span className="font-mono font-semibold text-slate-900">{row.val}</span>
                          </div>
                          <div className="w-full bg-slate-100 h-1.5 rounded-full overflow-hidden">
                            <div className="h-full bg-emerald-500 rounded-full" style={{ width: row.val.includes('%') ? row.val : '0%' }} />
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>

                {/* 2. System & Thermal Telemetry + Active Diagnostics w/ Run Quick Ping */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-5 tabular-nums">
                  <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-card space-y-3">
                    <h4 className="text-xs font-semibold text-slate-900 flex items-center space-x-2">
                      <Cpu className="w-4 h-4 text-brand-600" />
                      <span>System &amp; Thermal Telemetry</span>
                    </h4>
                    <div className="grid grid-cols-3 gap-3">
                      <div className="p-3 bg-slate-50 rounded-xl border border-slate-200">
                        <span className="text-xs text-slate-500 block">CPU Load</span>
                        <span className="text-base tabular-nums font-semibold text-brand-600 mt-0.5 block">
                          {workspace.hardware?.cpuUsagePercent != null ? `${workspace.hardware.cpuUsagePercent}%` : 'N/A'}
                        </span>
                      </div>
                      <div className="p-3 bg-slate-50 rounded-xl border border-slate-200">
                        <span className="text-xs text-slate-500 block">Memory</span>
                        <span className="text-base tabular-nums font-semibold text-violet-800 mt-0.5 block">
                          {workspace.hardware?.memoryUsagePercent != null ? `${workspace.hardware.memoryUsagePercent}%` : 'N/A'}
                        </span>
                      </div>
                      <div className="p-3 bg-slate-50 rounded-xl border border-slate-200">
                        <span className="text-xs text-slate-500 block">Board Temp</span>
                        <span className="text-base tabular-nums font-semibold text-slate-900 mt-0.5 block">
                          {workspace.hardware?.temperatureC != null ? `${workspace.hardware.temperatureC} °C` : 'N/A'}
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-card space-y-3">
                    <div className="flex items-center justify-between">
                      <h4 className="text-xs font-semibold text-slate-900 flex items-center space-x-2">
                        <Activity className="w-4 h-4 text-emerald-600" />
                        <span>Active Diagnostics</span>
                      </h4>
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={handleQuickPingOverview}
                        isLoading={quickPingRunning}
                        className="text-xs px-2.5 py-1"
                      >
                        <Play className="w-3 h-3 mr-1 text-brand-600" />
                        <span>Run Quick Ping</span>
                      </Button>
                    </div>
                    <div className="grid grid-cols-3 gap-3">
                      <div className="p-3 bg-slate-50 rounded-xl border border-slate-200">
                        <span className="text-xs text-slate-500 block">Ping from router</span>
                        <span className="text-base tabular-nums font-semibold text-emerald-700 mt-0.5 block">
                          {lastPing?.latencyAvgMs != null ? `${lastPing.latencyAvgMs} ms` : 'Not tested'}
                        </span>
                      </div>
                      <div className="p-3 bg-slate-50 rounded-xl border border-slate-200">
                        <span className="text-xs text-slate-500 block">Result</span>
                        <span className="text-base tabular-nums font-semibold text-brand-600 mt-0.5 block">
                          {lastPing?.success != null ? (lastPing.success ? 'Reached' : 'Not reached') : 'Not tested'}
                        </span>
                      </div>
                      <div className="p-3 bg-slate-50 rounded-xl border border-slate-200">
                        <span className="text-xs text-slate-500 block">Target</span>
                        <span className="text-xs font-mono font-semibold text-slate-900 mt-1 block truncate">
                          {lastPing?.targetHost || '—'}
                        </span>
                      </div>
                    </div>
                  </div>
                </div>

                {/* 3. GPON Optical Transceiver w/ ITU-T G.984 Range Tracks & Dual-Axis Timeline */}
                <GponOpticalChartPanel
                  rxPowerDbm={workspace.optical?.rxPowerDbm}
                  txPowerDbm={workspace.optical?.txPowerDbm}
                  biasCurrentMa={workspace.optical?.biasCurrentMa}
                  opticalVoltageV={workspace.optical?.opticalVoltageV}
                  temperatureC={workspace.hardware?.temperatureC}
                  deltaDbm={workspace.optical?.deltaDbm}
                  source={workspace.optical?.source}
                  lastUpdated={workspace.optical?.lastUpdated}
                  history={workspace.optical?.history}
                  historyFilter={historyFilter}
                  onChangeFilter={setHistoryFilter}
                />

                {/* 4. WAN Logical Interfaces (Slide-Over Edit Drawer Enabled) */}
                <div className="bg-white border border-slate-200 rounded-xl p-6 shadow-card space-y-4">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-2 border-b border-slate-200">
                    <div>
                      <h3 className="text-sm font-semibold text-slate-900 flex items-center space-x-2">
                        <Globe className="w-4 h-4 text-brand-600" />
                        <span>WAN Logical Interfaces ({(workspace.wan?.profiles || []).length})</span>
                      </h3>
                      <p className="text-xs text-slate-500 mt-0.5">
                        TR-069 synchronized logical interfaces — click Edit to open the Slide-Over Configuration Drawer
                      </p>
                    </div>
                    <div className="flex items-center space-x-2">
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => {
                          setWanDrawerProfile(null);
                          setWanDrawerOpen(true);
                        }}
                      >
                        <Plus className="w-3.5 h-3.5 mr-1" />
                        <span>New Interface</span>
                      </Button>
                      <Button size="sm" variant="primary" onClick={() => setActiveTab('wan')}>
                        <Edit3 className="w-3.5 h-3.5 mr-1.5" />
                        <span>Full WAN Suite</span>
                      </Button>
                    </div>
                  </div>

                  {(workspace.wan?.profiles || []).length > 0 ? (
                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-xs font-sans tabular-nums">
                        <thead className="bg-slate-50 text-slate-500 border-b border-slate-200 font-semibold text-xs">
                          <tr>
                            <th className="py-2.5 px-3">Interface</th>
                            <th className="py-2.5 px-3">Type / Mode</th>
                            <th className="py-2.5 px-3">Service</th>
                            <th className="py-2.5 px-3">VLAN / NAT</th>
                            <th className="py-2.5 px-3">IP / Gateway</th>
                            <th className="py-2.5 px-3">DNS Servers</th>
                            <th className="py-2.5 px-3 text-right">Edit</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {(workspace.wan?.profiles || []).map((prof: any, pIdx: number) => (
                            <tr key={prof._id || pIdx} className="hover:bg-slate-50">
                              <td className="py-2.5 px-3">
                                <div className="font-semibold text-slate-900">{prof.name}</div>
                                <div className="text-[11px] font-mono text-slate-500 flex flex-wrap items-center gap-1.5">
                                  <span>{prof.pppoeUsername || prof.cpeObjectPath || '—'}</span>
                                  {prof.connectionType === 'PPPoE' && (prof.pppoePassword || prof.passwordConfigured) && (
                                    <span className="px-1 rounded bg-brand-50 text-brand-600 font-semibold">
                                      {prof.pppoePassword ? 'Pass Stored' : 'Pass On ONT'}
                                    </span>
                                  )}
                                </div>
                              </td>
                              <td className="py-2.5 px-3 font-mono font-semibold text-slate-700">
                                <div>{prof.connectionType || 'PPPoE'} ({prof.mode || 'Route'})</div>
                                {!prof.isProtected && Array.isArray(prof.lanPortBindings) && prof.lanPortBindings.length > 0 && (
                                  <div className="text-[11px] font-normal text-slate-500">
                                    Ports: {prof.lanPortBindings.join(', ')}
                                  </div>
                                )}
                              </td>
                              <td className="py-2.5 px-3">
                                <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold border ${
                                  prof.isProtected || prof.serviceType === 'TR069'
                                    ? 'bg-amber-50 text-amber-800 border-amber-200'
                                    : 'bg-emerald-50 text-emerald-800 border-emerald-200'
                                }`}>
                                  {prof.isProtected || prof.serviceType === 'TR069' ? 'TR069 PROTECTED' : (prof.serviceType || 'INTERNET')}
                                </span>
                              </td>
                              <td className="py-2.5 px-3 font-mono text-slate-700">
                                <span className="font-semibold">{vlanLabel(prof)}</span> • {prof.natEnabled !== false ? 'NAT' : 'No NAT'}
                              </td>
                              <td className="py-2.5 px-3 font-mono text-xs">
                                <div className="text-brand-600 font-semibold">{prof.ipAddress || 'Unassigned'}</div>
                                <div className="text-slate-500">GW: {prof.gateway || '—'}</div>
                              </td>
                              <td className="py-2.5 px-3 font-mono text-xs text-slate-700">
                                {prof.dnsServers || prof.dns || 'Auto'}
                              </td>
                              <td className="py-2.5 px-3 text-right">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setWanDrawerProfile(prof);
                                    setWanDrawerOpen(true);
                                  }}
                                  className="px-2.5 py-1 rounded-lg bg-brand-50 text-brand-600 hover:bg-brand-100 text-xs font-semibold transition"
                                >
                                  Edit Drawer
                                </button>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  ) : (
                    <div className="p-4 bg-slate-50 rounded-xl text-xs text-slate-500 flex items-center justify-between">
                      <span>Primary WAN IP: <strong className="font-mono text-slate-900">{workspace.wan?.ip || 'Unassigned'}</strong> • VLAN: <strong className="font-mono">{vlanLabel(workspace.wan)}</strong></span>
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => {
                          setWanDrawerProfile(null);
                          setWanDrawerOpen(true);
                        }}
                      >
                        Add WAN Interface
                      </Button>
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* TAB CONTENT 2: WI-FI */}
            {activeTab === 'wifi' && (
              <div className="space-y-6">
                {/* Header Row */}
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1">
                  <div>
                    <h2 className="text-xl font-semibold text-slate-900">Dual-Band Wireless Radio Management</h2>
                    <p className="text-xs text-slate-500 mt-0.5">TR-069 Annex G STUN Enabled • Real-time CPE Configuration</p>
                  </div>
                  <div className="flex items-center space-x-2.5">
                    <button
                      type="button"
                      onClick={handleOpenAddSsid}
                      className="inline-flex items-center px-4 py-2 bg-white border border-brand-600 text-brand-600 hover:bg-brand-50 rounded-xl text-xs font-semibold transition shadow-xs"
                    >
                      <Plus className="w-3.5 h-3.5 mr-1.5" />
                      <span>Add SSID</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleOpenEditConfig}
                      className="inline-flex items-center px-4 py-2 bg-brand-600 hover:bg-brand-700 text-white rounded-xl text-xs font-semibold transition shadow-xs"
                    >
                      <Settings className="w-3.5 h-3.5 mr-1.5" />
                      <span>Change SSIDs & Passwords</span>
                    </button>
                  </div>
                </div>

                {workspace?.pendingConfig?.status === 'PENDING_PUSH' && (
                  <div className="p-3.5 bg-amber-50 border border-amber-200 rounded-xl text-amber-900 text-xs font-semibold flex items-center justify-between shadow-xs">
                    <div className="flex items-center space-x-2">
                      <Clock className="w-4 h-4 text-amber-600 animate-spin" />
                      <span>Configuration Queued in ACS — Applying immediately via UDP STUN or on next Inform check-in (~30s).</span>
                    </div>
                    <Badge variant="warning">PENDING PUSH</Badge>
                  </div>
                )}

                {workspace?.pendingConfig?.status === 'APPLIED' && (
                  <div className="p-3.5 bg-emerald-50 border border-emerald-200 rounded-xl text-emerald-900 text-xs font-semibold flex items-center justify-between shadow-xs">
                    <div className="flex items-center space-x-2">
                      <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                      <span>Configuration Verified & Synchronized on Physical ONT.</span>
                    </div>
                    <Badge variant="success">APPLIED</Badge>
                  </div>
                )}

                {/* Two Dual-Band Radio Cards */}
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
                  {/* 2.4 GHz Primary Radio Card */}
                  <div className="bg-white border border-slate-300 rounded-xl p-5 space-y-4 shadow-xs">
                    {/* Card Header */}
                    <div className="flex justify-between items-center pb-1">
                      <div className="flex items-center space-x-2">
                        <Wifi className="w-4 h-4 text-emerald-600" />
                        <h3 className="text-xs font-semibold text-slate-900">2.4 GHz PRIMARY RADIO</h3>
                      </div>
                      <span className={`inline-flex items-center px-2 py-0.5 rounded text-[11px] font-semibold ${
                        workspace.wifi?.band24?.status === 'Active'
                          ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                          : 'bg-slate-100 text-slate-500 border border-slate-200'
                      }`}>
                        {workspace.wifi?.band24?.status || 'Active'}
                      </span>
                    </div>

                    {/* Wi-Fi name */}
                    <div className="p-3.5 bg-slate-50 rounded-xl border border-slate-200 flex justify-between items-center">
                      <div>
                        <span className="text-[11px] text-slate-500 block font-semibold">Wi-Fi name</span>
                        <span className="font-semibold text-slate-900 text-sm">
                          {workspace.wifi?.band24?.ssid || 'Not Configured'}
                        </span>
                      </div>
                      <div className="flex items-center space-x-1 px-2.5 py-1 rounded-full text-xs font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
                        <span>{workspace.wifi?.band24?.connectedClients ?? workspace.connectedDevices?.filter((c: any) => String(c.connectionType || c.interface || '').includes('2.4') || (!String(c.connectionType || c.interface || '').includes('5') && !String(c.connectionType || c.interface || '').toLowerCase().includes('eth'))).length ?? 0} Connected Device{((workspace.wifi?.band24?.connectedClients ?? workspace.connectedDevices?.filter((c: any) => String(c.connectionType || c.interface || '').includes('2.4')).length ?? 0) === 1 ? '' : 's')}</span>
                        <ChevronDown className="w-3 h-3 ml-0.5 opacity-70" />
                      </div>
                    </div>

                    {/* 2x2 Telemetry Info Grid */}
                    <div className="grid grid-cols-2 gap-3">
                      {/* Security */}
                      <div className="p-3 bg-slate-50 rounded-xl border border-slate-200 flex items-center space-x-3">
                        <Shield className="w-4 h-4 text-brand-600 shrink-0" />
                        <div>
                          <span className="text-[11px] text-slate-500 block font-medium">Security</span>
                          <span className="text-xs font-semibold text-slate-900">{wifiSecurityName(workspace.wifi?.band24?.security) || 'Not reported'}</span>
                        </div>
                      </div>

                      {/* Width */}
                      <div className="p-3 bg-slate-50 rounded-xl border border-slate-200 flex items-center space-x-3">
                        <BarChart2 className="w-4 h-4 text-brand-600 shrink-0" />
                        <div>
                          <span className="text-[11px] text-slate-500 block font-medium">Width</span>
                          <span className="text-xs font-semibold text-slate-900">{workspace.wifi?.band24?.bandwidthMhz ? `${workspace.wifi.band24.bandwidthMhz} MHz` : '20 MHz'}</span>
                        </div>
                      </div>


                    </div>

                    <WifiPassword
                      password={workspace.wifi?.band24?.password}
                      source={workspace.wifi?.band24?.passwordSource}
                      open={wifiSecurityName(workspace.wifi?.band24?.security) === 'Open'}
                      onSet={handleOpenEditConfig}
                    />
                  </div>

                  {/* 5.0 GHz High-Speed Radio Card */}
                  <div className="bg-white border border-slate-300 rounded-xl p-5 space-y-4 shadow-xs">
                    {/* Card Header */}
                    <div className="flex justify-between items-center pb-1">
                      <div className="flex items-center space-x-2">
                        <Wifi className={`w-4 h-4 ${workspace.wifi?.band5g?.supported === false ? 'text-slate-400' : 'text-violet-500'}`} />
                        <h3 className="text-xs font-semibold text-slate-900">5.0 GHz HIGH-SPEED RADIO</h3>
                      </div>
                      <span className={`inline-flex items-center px-2 py-0.5 rounded text-[11px] font-semibold ${
                        workspace.wifi?.band5g?.supported === false
                          ? 'bg-slate-100 text-slate-500 border border-slate-300'
                          : workspace.wifi?.band5g?.status === 'Active'
                          ? 'bg-violet-50 text-violet-700 border border-violet-200'
                          : 'bg-slate-100 text-slate-500 border border-slate-200'
                      }`}>
                        {workspace.wifi?.band5g?.supported === false ? 'Hardware Not Supported' : workspace.wifi?.band5g?.status || 'Active'}
                      </span>
                    </div>

                    {workspace.wifi?.band5g?.supported === false ? (
                      <div className="p-6 bg-slate-50 border border-dashed border-slate-300 rounded-xl text-center space-y-2">
                        <Wifi className="w-7 h-7 text-slate-400 mx-auto" />
                        <p className="text-xs font-semibold text-slate-700">Single-Band 2.4 GHz CPE Hardware</p>
                        <p className="text-xs text-slate-500">
                          Verified TR-069 radio telemetry indicates this device has no 5.0 GHz RF frontend ({workspace.header?.vendor} {workspace.header?.model}). Secondary SSIDs run on 2.4 GHz.
                        </p>
                      </div>
                    ) : (
                      <>
                        {/* Wi-Fi name */}
                        <div className="p-3.5 bg-slate-50 rounded-xl border border-slate-200 flex justify-between items-center">
                          <div>
                            <span className="text-[11px] text-slate-500 block font-semibold">Wi-Fi name</span>
                            <span className="font-semibold text-slate-900 text-sm">
                              {workspace.wifi?.band5g?.ssid || 'Not Configured'}
                            </span>
                          </div>
                          <div className="flex items-center space-x-1 px-2.5 py-1 rounded-full text-xs font-semibold bg-violet-50 text-violet-700 border border-violet-200">
                            <span>{workspace.wifi?.band5g?.connectedClients ?? 0} Connected Device{(workspace.wifi?.band5g?.connectedClients ?? 0) === 1 ? '' : 's'}</span>
                            <ChevronDown className="w-3 h-3 ml-0.5 opacity-70" />
                          </div>
                        </div>

                        {/* 2x2 Telemetry Info Grid */}
                        <div className="grid grid-cols-2 gap-3">
                          <div className="p-3 bg-slate-50 rounded-xl border border-slate-200 flex items-center space-x-3">
                            <Shield className="w-4 h-4 text-brand-600 shrink-0" />
                            <div>
                              <span className="text-[11px] text-slate-500 block font-medium">Security</span>
                              <span className="text-xs font-semibold text-slate-900">{wifiSecurityName(workspace.wifi?.band5g?.security) || 'Not reported'}</span>
                            </div>
                          </div>

                          <div className="p-3 bg-slate-50 rounded-xl border border-slate-200 flex items-center space-x-3">
                            <BarChart2 className="w-4 h-4 text-brand-600 shrink-0" />
                            <div>
                              <span className="text-[11px] text-slate-500 block font-medium">Width / Ch</span>
                              <span className="text-xs font-semibold text-slate-900">
                                {workspace.wifi?.band5g?.bandwidthMhz ? `${workspace.wifi.band5g.bandwidthMhz} MHz` : '80 MHz'}
                                {workspace.wifi?.band5g?.channel != null ? ` · Ch ${workspace.wifi.band5g.channel === 0 ? 'Auto' : workspace.wifi.band5g.channel}` : ''}
                              </span>
                            </div>
                          </div>


                        </div>

                        <WifiPassword
                          password={workspace.wifi?.band5g?.password}
                          source={workspace.wifi?.band5g?.passwordSource}
                          open={wifiSecurityName(workspace.wifi?.band5g?.security) === 'Open'}
                          onSet={handleOpenEditConfig}
                        />
                      </>
                    )}
                  </div>
                </div>

                {/* Discovered WLAN Radio Interfaces Table Card */}
                {workspace.wifi?.discoveredInterfaces && workspace.wifi.discoveredInterfaces.length > 0 && (() => {
                  const allRadios: any[] = workspace.wifi.discoveredInterfaces;
                  const activeRadios = allRadios.filter((r: any) => r.status === 'Active');
                  const displayedRadios = showAllRadioSlots || activeRadios.length === 0 ? allRadios : activeRadios;
                  return (
                  <div className="bg-white border border-slate-300 rounded-xl p-5 space-y-4 shadow-xs">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-1 border-b border-slate-200">
                      <div className="flex items-center space-x-2">
                        <h3 className="text-xs font-semibold text-slate-900">
                          DISCOVERED WLAN RADIO INTERFACES ({displayedRadios.length}{activeRadios.length !== allRadios.length ? ` of ${allRadios.length}` : ''})
                        </h3>
                        {activeRadios.length !== allRadios.length && (
                          <button
                            type="button"
                            onClick={() => setShowAllRadioSlots(!showAllRadioSlots)}
                            className="px-2 py-0.5 rounded-md border border-slate-300 bg-slate-50 hover:bg-slate-100 text-[11px] font-semibold text-slate-700 transition"
                          >
                            {showAllRadioSlots ? 'Show Active Only' : `Show Disabled (${allRadios.length - activeRadios.length})`}
                          </button>
                        )}
                      </div>
                      <div className="flex items-center space-x-2.5">
                        <span className="px-2.5 py-1 rounded-lg border border-slate-200 bg-slate-50 text-xs font-semibold text-slate-500">
                          TR-098 / TR-181 Model
                        </span>
                        <button
                          type="button"
                          onClick={handleOpenAddSsid}
                          className="inline-flex items-center px-3 py-1.5 bg-brand-600 hover:bg-brand-700 text-white rounded-xl text-xs font-semibold shadow-xs transition"
                        >
                          <Plus className="w-3.5 h-3.5 mr-1" />
                          <span>Add SSID</span>
                        </button>
                      </div>
                    </div>

                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-xs font-sans">
                        <thead className="bg-slate-50 text-slate-500 border-b border-slate-200 font-semibold text-xs">
                          <tr>
                            <th className="py-2.5 px-3">Instance</th>
                            <th className="py-2.5 px-3">SSID</th>
                            <th className="py-2.5 px-3">RF Band</th>
                            <th className="py-2.5 px-3">Channel</th>
                            <th className="py-2.5 px-3">Security</th>
                            <th className="py-2.5 px-3">Status</th>
                            <th className="py-2.5 px-3 text-right">Actions</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 text-xs">
                          {displayedRadios.map((iface: any, idx: number) => {
                            const bandColor = iface.band === '2.4GHz'
                              ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                              : iface.band === '5GHz'
                              ? 'bg-violet-50 text-violet-700 border-violet-200'
                              : 'bg-slate-100 text-slate-500 border-slate-300';
                            return (
                              <tr key={iface.instance || idx} className="hover:bg-slate-50 transition">
                                <td className="py-3 px-3 text-slate-500 font-medium">WLAN {iface.instance}</td>
                                <td className="py-3 px-3 font-semibold text-slate-900">{iface.ssid}</td>
                                <td className="py-3 px-3">
                                  <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-semibold border ${bandColor}`}>
                                    {iface.band || 'UNKNOWN'}
                                  </span>
                                </td>
                                <td className="py-3 px-3 text-slate-700">
                                  {iface.channel != null && iface.channel !== 0 ? iface.channel : '0 (Auto)'}
                                </td>
                                <td className="py-3 px-3 text-slate-700">{wifiSecurityName(iface.security) || 'Not reported'}</td>
                                <td className="py-3 px-3">
                                  <span className={`inline-flex items-center px-2 py-0.5 rounded text-[11px] font-semibold ${
                                    iface.status === 'Active'
                                      ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                      : 'bg-slate-100 text-slate-500 border border-slate-200'
                                  }`}>
                                    {iface.status || 'Active'}
                                  </span>
                                </td>
                                <td className="py-3 px-3 text-right">
                                  <div className="flex items-center justify-end space-x-1.5">
                                    <button
                                      type="button"
                                      onClick={() => handleOpenEditSsid(iface)}
                                      className="p-1.5 rounded-lg border border-slate-300 bg-white text-brand-600 hover:bg-brand-50 transition"
                                      title="Edit SSID"
                                    >
                                      <Edit3 className="w-3.5 h-3.5" />
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => handleDuplicateSsid(iface)}
                                      className="p-1.5 rounded-lg border border-slate-300 bg-white text-slate-500 hover:bg-slate-50 transition"
                                      title="Duplicate SSID"
                                    >
                                      <Copy className="w-3.5 h-3.5" />
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => setDeleteSsidConfirm({ instance: iface.instance, ssid: iface.ssid })}
                                      className="p-1.5 rounded-lg border border-slate-300 bg-white text-rose-700 hover:bg-rose-50 transition"
                                      title="Delete SSID"
                                    >
                                      <Trash2 className="w-3.5 h-3.5" />
                                    </button>
                                  </div>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  </div>
                  );
                })()}

                {/* Bottom Information Bar */}
                <div className="p-3.5 bg-brand-50 border border-brand-200 rounded-xl text-xs text-brand-700 flex items-center space-x-2.5">
                  <Info className="w-4 h-4 shrink-0 text-brand-600" />
                  <span>Click on “Add SSID” to create a new wireless network. You can also edit, clone or delete existing SSIDs.</span>
                </div>

                {/* Add / Edit SSID Modal */}
                {isWlanModalOpen && (
                  <Modal
                    isOpen={isWlanModalOpen}
                    onClose={() => setIsWlanModalOpen(false)}
                    title={wlanModalMode === 'create' ? 'Add New Wireless Network (SSID)' : `Edit SSID: ${wlanSsid}`}
                    subtitle="Configure TR-069 Wireless Parameters"
                    maxWidth="md"
                  >
                    <form onSubmit={handleSaveWlanModal} className="space-y-4">
                      {wlanModalError && (
                        <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-800 text-xs flex items-center space-x-2">
                          <AlertCircle className="w-4 h-4 shrink-0" />
                          <span>{wlanModalError}</span>
                        </div>
                      )}
                      {wlanModalSuccess && (
                        <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs flex items-center space-x-2">
                          <CheckCircle2 className="w-4 h-4 shrink-0" />
                          <span>{wlanModalSuccess}</span>
                        </div>
                      )}

                      <div className="space-y-3">
                        <div>
                          <label className="text-xs font-semibold text-slate-900 block mb-1">SSID Network Name *</label>
                          <input
                            type="text"
                            value={wlanSsid}
                            onChange={(e) => setWlanSsid(e.target.value)}
                            className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3 py-2 text-xs font-semibold text-slate-900 outline-none focus:border-brand-600 focus:bg-white transition"
                            placeholder="MyHome_WiFi"
                            required
                          />
                        </div>

                        <div className="grid grid-cols-2 gap-3">
                          <div>
                            <label className="text-xs font-semibold text-slate-900 block mb-1">RF Frequency Band</label>
                            <select
                              value={wlanBand}
                              onChange={(e: any) => setWlanBand(e.target.value)}
                              className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3 py-2 text-xs font-semibold text-slate-900 outline-none focus:border-brand-600 focus:bg-white transition"
                            >
                              <option value="2.4GHz">2.4 GHz (Primary)</option>
                              <option value="5GHz">5.0 GHz (High-Speed)</option>
                            </select>
                          </div>

                          <div>
                            <label className="text-xs font-semibold text-slate-900 block mb-1">Security Mode</label>
                            <select
                              value={wlanSecurity}
                              onChange={(e) => setWlanSecurity(e.target.value)}
                              className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3 py-2 text-xs font-semibold text-slate-900 outline-none focus:border-brand-600 focus:bg-white transition"
                            >
                              <option value="WPA2-PSK">WPA2-PSK (AES)</option>
                              <option value="WPA/WPA2-PSK">WPA/WPA2 Mixed</option>
                              <option value="Open">Open / None</option>
                            </select>
                          </div>
                        </div>

                        {wlanSecurity !== 'Open' && (
                          <div>
                            <label className="text-xs font-semibold text-slate-900 block mb-1">
                              Wi-Fi Password {wlanModalMode === 'edit' ? '(Leave blank to keep unchanged)' : '*'}
                            </label>
                            <div className="relative">
                              <input
                                type={showWlanModalPassword ? 'text' : 'password'}
                                value={wlanPassword}
                                onChange={(e) => setWlanPassword(e.target.value)}
                                className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3 py-2 pr-9 text-xs font-semibold text-slate-900 outline-none focus:border-brand-600 focus:bg-white transition"
                                placeholder={wlanModalMode === 'edit' ? '••••••••••••' : 'Min. 8 characters'}
                                required={wlanModalMode === 'create'}
                              />
                              <button
                                type="button"
                                onClick={() => setShowWlanModalPassword(!showWlanModalPassword)}
                                className="absolute right-2.5 top-2.5 text-slate-400 hover:text-slate-900 transition"
                              >
                                {showWlanModalPassword ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                              </button>
                            </div>
                          </div>
                        )}

                        <div className="grid grid-cols-2 gap-3">
                          <div>
                            <label className="text-xs font-semibold text-slate-900 block mb-1">Radio Channel</label>
                            <select
                              value={wlanChannel}
                              onChange={(e) => setWlanChannel(e.target.value)}
                              className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3 py-2 text-xs font-semibold text-slate-900 outline-none focus:border-brand-600 focus:bg-white transition"
                            >
                              <option value="0">0 (Auto Channel)</option>
                              {wlanBand === '2.4GHz' ? (
                                [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11].map((c) => (
                                  <option key={c} value={c}>Channel {c}</option>
                                ))
                              ) : (
                                [36, 40, 44, 48, 149, 153, 157, 161].map((c) => (
                                  <option key={c} value={c}>Channel {c}</option>
                                ))
                              )}
                            </select>
                          </div>

                          <div>
                            <label className="text-xs font-semibold text-slate-900 block mb-1">Channel Width</label>
                            <select
                              value={wlanWidth}
                              onChange={(e) => setWlanWidth(e.target.value)}
                              className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3 py-2 text-xs font-semibold text-slate-900 outline-none focus:border-brand-600 focus:bg-white transition"
                            >
                              <option value="20">20 MHz (Standard)</option>
                              <option value="40">40 MHz (Wide)</option>
                              {wlanBand === '5GHz' && <option value="80">80 MHz (High Throughput)</option>}
                            </select>
                          </div>
                        </div>

                        <div className="pt-2">
                          <label className="flex items-center space-x-2 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={wlanEnabled}
                              onChange={(e) => setWlanEnabled(e.target.checked)}
                              className="w-4 h-4 rounded text-brand-600"
                            />
                            <span className="text-xs font-semibold text-slate-900">Enable SSID Broadcast</span>
                          </label>
                        </div>
                      </div>

                      <div className="flex justify-end space-x-3 pt-3 border-t border-slate-200">
                        <Button type="button" variant="outline" size="md" onClick={() => setIsWlanModalOpen(false)}>
                          Cancel
                        </Button>
                        <Button type="submit" variant="primary" size="md" isLoading={isSavingWlan} className="font-semibold">
                          <Check className="w-4 h-4 mr-1.5" />
                          <span>{wlanModalMode === 'create' ? 'Create SSID' : 'Save Changes'}</span>
                        </Button>
                      </div>
                    </form>
                  </Modal>
                )}

                {/* Delete SSID Confirmation Modal */}
                {deleteSsidConfirm && (
                  <Modal
                    isOpen={Boolean(deleteSsidConfirm)}
                    onClose={() => setDeleteSsidConfirm(null)}
                    title={`Delete WLAN ${deleteSsidConfirm.instance} (${deleteSsidConfirm.ssid})`}
                    maxWidth="md"
                  >
                    <div className="space-y-4">
                      <div className="p-4 bg-rose-50 border border-rose-200 rounded-xl flex items-start space-x-3 text-rose-800">
                        <AlertTriangle className="w-5 h-5 shrink-0 mt-0.5" />
                        <div className="text-xs space-y-1">
                          <p className="font-semibold">Are you sure you want to disable and delete this SSID?</p>
                          <p className="text-[#7F1D1D]">
                            This action will remove WLAN instance <strong>WLAN {deleteSsidConfirm.instance}</strong> ({deleteSsidConfirm.ssid}) without affecting other Wi-Fi bands or the ONT device.
                          </p>
                        </div>
                      </div>

                      <div className="flex justify-end space-x-3 pt-3 border-t border-slate-200">
                        <Button variant="outline" size="md" onClick={() => setDeleteSsidConfirm(null)}>
                          Cancel
                        </Button>
                        <Button variant="danger" size="md" onClick={handleDeleteSsid} isLoading={isDeletingSsid} className="font-semibold">
                          <Trash2 className="w-4 h-4 mr-1.5" />
                          <span>Delete SSID</span>
                        </Button>
                      </div>
                    </div>
                  </Modal>
                )}
              </div>
            )}

            {/* TAB CONTENT 2.5: WAN & PPPOE PROFILE MANAGEMENT */}
            {activeTab === 'wan' && (
              <WanManagementSuite
                deviceId={id || ''}
                device={{
                  ...(workspace?.device || {
                    modelName: workspace?.header?.model || workspace?.device?.modelName,
                    serialNumber: workspace?.header?.serialNumber || workspace?.device?.serialNumber,
                    manufacturer: workspace?.device?.manufacturer || workspace?.header?.vendor,
                  }),
                  lanPortCount: workspace?.wan?.lanPortCount,
                }}
                onRefreshTelemetry={handleRefreshTelemetry}
                onCommandQueued={(cmdId, title) => {
                  start30sCommandTracking(cmdId, title);
                  if (id) fetchWorkspace(id);
                }}
              />
            )}

            {/* TAB CONTENT 3: CONNECTED DEVICES */}
            {activeTab === 'connected' && (() => {
              const allClients = workspace.connectedDevices || [];
              const activeAll = allClients.filter((c: any) => c.connected !== false && c.active !== false && c.status !== 'Offline');
              const inactiveAll = allClients.filter((c: any) => c.connected === false || c.active === false || c.status === 'Offline');
              const clients24 = activeAll.filter((c: any) => {
                const bl = String(c.band || c.interfaceType || c.connectionType || c.interface || '').toLowerCase();
                return bl.includes('2.4') || (!bl.includes('5') && !bl.includes('eth') && !bl.includes('lan'));
              });
              const clients5g = activeAll.filter((c: any) => {
                const bl = String(c.band || c.interfaceType || c.connectionType || c.interface || '').toLowerCase();
                return bl.includes('5g') || bl.includes('5.0') || bl.includes('5 ghz');
              });
              const clientsEth = activeAll.filter((c: any) => {
                const bl = String(c.band || c.interfaceType || c.connectionType || c.interface || '').toLowerCase();
                return bl.includes('eth') || bl.includes('lan');
              });

              const matchesClientFilter = (c: any) => {
                const matchesSearch = !clientSearchTerm ||
                  (c.name && c.name.toLowerCase().includes(clientSearchTerm.toLowerCase())) ||
                  (c.hostname && c.hostname.toLowerCase().includes(clientSearchTerm.toLowerCase())) ||
                  (c.ip && c.ip.toLowerCase().includes(clientSearchTerm.toLowerCase())) ||
                  (c.mac && c.mac.toLowerCase().includes(clientSearchTerm.toLowerCase()));

                if (!matchesSearch) return false;
                const bandLabel = String(c.band || c.interfaceType || c.connectionType || c.interface || '').toLowerCase();
                if (clientFilterBand === '2.4G') return bandLabel.includes('2.4') || (!bandLabel.includes('5') && !bandLabel.includes('eth') && !bandLabel.includes('lan'));
                if (clientFilterBand === '5G') return bandLabel.includes('5g') || bandLabel.includes('5.0') || bandLabel.includes('5 ghz');
                if (clientFilterBand === 'ETH') return bandLabel.includes('eth') || bandLabel.includes('lan');
                return true;
              };

              const filteredActiveClients = activeAll.filter(matchesClientFilter);
              const filteredInactiveClients = inactiveAll.filter(matchesClientFilter);
              const blockedClientsAll = allClients.filter((c: any) => Boolean(c.isBlocked));
              const filteredBlockedClients = blockedClientsAll.filter(matchesClientFilter);

              return (
                <div className="space-y-6">
                  {/* Header Row */}
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1">
                    <div>
                      <h2 className="text-xl font-semibold text-slate-900">Associated LAN / Wi-Fi Client Inventory</h2>
                      <p className="text-xs text-slate-500 mt-0.5">Real-time active DHCP leases and Wi-Fi associated clients • TR-069 & TR-181 Model</p>
                    </div>
                    <div className="flex items-center space-x-2.5">
                      <button
                        type="button"
                        onClick={handleRefreshClients}
                        disabled={isRefreshingClients}
                        className="inline-flex items-center px-4 py-2 bg-white border border-brand-600 text-brand-600 hover:bg-brand-50 rounded-xl text-xs font-semibold transition shadow-xs disabled:opacity-50"
                      >
                        <RefreshCw className={`w-3.5 h-3.5 mr-1.5 ${isRefreshingClients ? 'animate-spin' : ''}`} />
                        <span>{isRefreshingClients ? 'Refreshing Leases...' : 'Refresh Client Inventory'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={handleFetchParameters}
                        disabled={isFetchingParams}
                        className="inline-flex items-center px-4 py-2 bg-brand-600 hover:bg-brand-700 text-white rounded-xl text-xs font-semibold transition shadow-xs disabled:opacity-50"
                      >
                        <Zap className={`w-3.5 h-3.5 mr-1.5 ${isFetchingParams ? 'animate-spin' : ''}`} />
                        <span>{isFetchingParams ? 'Polling CPE...' : 'Live Poll Parameters'}</span>
                      </button>
                    </div>
                  </div>

                  {/* 4 Summary Stat Cards */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                    {/* Card 1: Total Active Connected */}
                    <div className="p-4 bg-white border border-slate-300 rounded-xl shadow-xs flex items-center space-x-3.5">
                      <div className="p-3 bg-brand-50 rounded-xl text-brand-600">
                        <Monitor className="w-5 h-5" />
                      </div>
                      <div>
                        <span className="text-xs font-semibold text-slate-500 block">Active Connected Devices</span>
                        <div className="flex items-baseline space-x-2">
                          <span className="text-xl font-semibold text-slate-900">{activeAll.length}</span>
                          <span className="text-[11px] font-semibold text-emerald-700 bg-emerald-50 px-1.5 py-0.5 rounded border border-emerald-200">
                            {activeAll.length} ONLINE
                          </span>
                          <span className="text-[11px] font-semibold text-slate-500 bg-slate-100 px-1.5 py-0.5 rounded border border-slate-200">
                            {inactiveAll.length} INACTIVE
                          </span>
                        </div>
                      </div>
                    </div>

                    {/* Card 2: 2.4 GHz Clients */}
                    <div className="p-4 bg-white border border-slate-300 rounded-xl shadow-xs flex items-center space-x-3.5">
                      <div className="p-3 bg-emerald-50 rounded-xl text-emerald-700">
                        <Wifi className="w-5 h-5" />
                      </div>
                      <div>
                        <span className="text-xs font-semibold text-slate-500 block">2.4 GHz Primary Clients</span>
                        <div className="flex items-baseline space-x-2">
                          <span className="text-xl font-semibold text-slate-900">{clients24.length}</span>
                          <span className="text-[11px] text-slate-500">Active BSSID</span>
                        </div>
                      </div>
                    </div>

                    {/* Card 3: 5.0 GHz Clients */}
                    <div className="p-4 bg-white border border-slate-300 rounded-xl shadow-xs flex items-center space-x-3.5">
                      <div className="p-3 bg-violet-50 rounded-xl text-violet-700">
                        <Wifi className="w-5 h-5" />
                      </div>
                      <div>
                        <span className="text-xs font-semibold text-slate-500 block">5.0 GHz High-Speed Clients</span>
                        <div className="flex items-baseline space-x-2">
                          <span className="text-xl font-semibold text-slate-900">{clients5g.length}</span>
                          <span className="text-[11px] text-slate-500">Dual-Band</span>
                        </div>
                      </div>
                    </div>

                    {/* Card 4: Wired Ethernet Clients */}
                    <div className="p-4 bg-white border border-slate-300 rounded-xl shadow-xs flex items-center space-x-3.5">
                      <div className="p-3 bg-slate-50 rounded-xl text-slate-700 border border-slate-200">
                        <Network className="w-5 h-5" />
                      </div>
                      <div>
                        <span className="text-xs font-semibold text-slate-500 block">LAN Ethernet Wired</span>
                        <div className="flex items-baseline space-x-2">
                          <span className="text-xl font-semibold text-slate-900">{clientsEth.length}</span>
                          <span className="text-[11px] text-slate-500">GE Ports</span>
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Interactive 3D WLAN Signal Map */}
                  <WlanSignalMap3D
                    clients={allClients}
                    routerLabel={workspace.header?.serialNumber || 'ONT Gateway'}
                  />

                  {/* Section 1: Active Connected Devices (Currently Connected) */}
                  <div className="bg-white border border-emerald-200 rounded-xl p-5 space-y-4 shadow-xs">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-emerald-100">
                      <div className="flex items-center space-x-2">
                        <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 animate-pulse" />
                        <h3 className="text-xs font-semibold text-slate-900">
                          1. Active Connected Devices ({filteredActiveClients.length})
                        </h3>
                        <span className="px-2 py-0.5 rounded text-[11px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
                          Currently Online
                        </span>
                      </div>

                      <div className="flex flex-wrap items-center gap-2.5">
                        <div className="inline-flex rounded-xl p-0.5 bg-slate-100 border border-slate-200 text-xs font-semibold text-slate-500">
                          <button
                            type="button"
                            onClick={() => setClientFilterBand('ALL')}
                            className={`px-2.5 py-1 rounded-lg transition ${clientFilterBand === 'ALL' ? 'bg-white text-slate-900 shadow-xs font-semibold' : 'hover:text-slate-900'}`}
                          >
                            All ({activeAll.length})
                          </button>
                          <button
                            type="button"
                            onClick={() => setClientFilterBand('2.4G')}
                            className={`px-2.5 py-1 rounded-lg transition ${clientFilterBand === '2.4G' ? 'bg-white text-emerald-700 shadow-xs font-semibold' : 'hover:text-slate-900'}`}
                          >
                            2.4 GHz ({clients24.length})
                          </button>
                          <button
                            type="button"
                            onClick={() => setClientFilterBand('5G')}
                            className={`px-2.5 py-1 rounded-lg transition ${clientFilterBand === '5G' ? 'bg-white text-violet-700 shadow-xs font-semibold' : 'hover:text-slate-900'}`}
                          >
                            5 GHz ({clients5g.length})
                          </button>
                          <button
                            type="button"
                            onClick={() => setClientFilterBand('ETH')}
                            className={`px-2.5 py-1 rounded-lg transition ${clientFilterBand === 'ETH' ? 'bg-white text-brand-600 shadow-xs font-semibold' : 'hover:text-slate-900'}`}
                          >
                            Ethernet ({clientsEth.length})
                          </button>
                        </div>

                        <div className="relative">
                          <Search className="w-3.5 h-3.5 absolute left-3 top-2.5 text-slate-400" />
                          <input
                            type="text"
                            value={clientSearchTerm}
                            onChange={(e) => setClientSearchTerm(e.target.value)}
                            placeholder="Search host, IP, MAC..."
                            className="bg-slate-50 border border-slate-300 rounded-xl pl-8 pr-3 py-1.5 text-xs font-semibold text-slate-900 outline-none focus:border-brand-600 focus:bg-white transition w-44 sm:w-56"
                          />
                        </div>
                      </div>
                    </div>

                    {(workspace.lanHostCount || 0) > activeAll.length && (
                      <div className="p-3 bg-amber-50 border border-amber-200 rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-amber-900">
                        <div>
                          <span className="font-semibold">Host Table Sync Pending:</span> Router reports{' '}
                          <span className="font-mono font-semibold">{workspace.lanHostCount}</span> host entries (`HostNumberOfEntries`), while{' '}
                          <span className="font-mono font-semibold">{activeAll.length}</span> active lease details are cached.
                        </div>
                        <button
                          type="button"
                          onClick={handleRefreshClients}
                          disabled={isRefreshingClients}
                          className="px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white font-semibold text-xs shrink-0 transition disabled:opacity-50"
                        >
                          {isRefreshingClients ? 'Syncing Host Table...' : 'Pull LAN Host Details'}
                        </button>
                      </div>
                    )}

                    {filteredActiveClients.length > 0 ? (
                      <div className="overflow-x-auto">
                        <table className="w-full text-left text-xs font-sans">
                          <thead className="bg-slate-50 text-slate-500 border-b border-slate-200 font-semibold text-xs">
                            <tr>
                              <th className="py-3 px-3">Device / Hostname</th>
                              <th className="py-3 px-3">IP Address</th>
                              <th className="py-3 px-3">MAC Address</th>
                              <th className="py-3 px-3">Band / Interface</th>
                              <th className="py-3 px-3">Signal Range (RSSI)</th>
                              <th className="py-3 px-3">Link Speed</th>
                              <th className="py-3 px-3 text-right">Status &amp; Control</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100 font-mono text-xs">
                            {filteredActiveClients.map((client: any, idx: number) => {
                              const bandVal = client.band || client.interfaceType || '2.4GHz';
                              const is5G = bandVal === '5GHz' || String(client.connectionType || client.interface || '').includes('5G') || String(client.connectionType || client.interface || '').includes('5.0');
                              const isEth = bandVal === 'Ethernet' || String(client.connectionType || client.interface || '').toLowerCase().includes('eth') || String(client.connectionType || client.interface || '').toLowerCase().includes('lan');

                              const bandBadge = is5G
                                ? 'bg-violet-50 text-violet-700 border-violet-200'
                                : isEth
                                ? 'bg-brand-50 text-brand-700 border-brand-200'
                                : 'bg-emerald-50 text-emerald-700 border-emerald-200';

                              const rssiVal = client.signalDbm !== undefined && client.signalDbm !== null
                                ? Number(client.signalDbm)
                                : (client.rssiSupported && client.signal ? parseInt(String(client.signal).replace(/[^0-9-]/g, ''), 10) : NaN);
                              const hasRealRssi = !isEth && !isNaN(rssiVal) && (client.rssiSupported !== false);
                              const derivedQuality = client.signalRange || (
                                !hasRealRssi ? null :
                                rssiVal >= -55 ? 'Excellent' :
                                rssiVal >= -67 ? 'Good' :
                                rssiVal >= -77 ? 'Fair' : 'Weak'
                              );
                              const signalPct = hasRealRssi ? Math.min(100, Math.max(10, Math.round(((rssiVal + 95) / 60) * 100))) : 0;
                              const barColor = !hasRealRssi ? 'bg-slate-200' :
                                derivedQuality === 'Excellent' ? 'bg-emerald-500' :
                                derivedQuality === 'Good' ? 'bg-brand-500' :
                                derivedQuality === 'Fair' ? 'bg-amber-500' : 'bg-rose-500';
                              const signalTextColor = !hasRealRssi ? 'text-slate-400' :
                                derivedQuality === 'Excellent' ? 'text-emerald-700 font-bold' :
                                derivedQuality === 'Good' ? 'text-brand-700 font-bold' :
                                derivedQuality === 'Fair' ? 'text-amber-700 font-bold' : 'text-rose-700 font-bold';

                              const DeviceIcon = String(client.name + ' ' + (client.hostname || '')).match(/iphone|android|phone|galaxy|redmi|poco|pixel|mobile|vivo|oppo|realme|watch/i)
                                ? Smartphone
                                : String(client.name + ' ' + (client.hostname || '')).match(/desktop|pc|laptop|macbook|dell|lenovo|hp|thinkpad|intel/i)
                                ? Laptop
                                : String(client.name + ' ' + (client.hostname || '')).match(/tv|smart|roku|firestick|cast|bravia|webos/i)
                                ? Tv
                                : String(client.name + ' ' + (client.hostname || '')).match(/iot|plug|bulb|sensor|switch|espressif|tapo|kasa|camera/i)
                                ? HardDrive
                                : Monitor;

                              return (
                                <tr key={client.mac || idx} className="hover:bg-slate-50 transition">
                                  <td className="py-3 px-3 font-sans">
                                    <div className="font-semibold text-slate-900 flex items-center space-x-1.5">
                                      <DeviceIcon className="w-3.5 h-3.5 text-brand-600" />
                                      <span>{client.name || client.hostname || 'Connected Host'}</span>
                                    </div>
                                    <div className="text-[11px] text-slate-400 font-mono pl-5">
                                      {client.hostname || 'dhcp-client.lan'}{client.leaseTimeRemaining ? ` • Lease ${client.leaseTimeRemaining}` : ''}
                                    </div>
                                  </td>
                                  <td className="py-3 px-3">
                                    <div className="flex items-center space-x-1.5">
                                      <span className="font-semibold text-brand-600">{client.ip || 'DHCP'}</span>
                                      {client.ip && (
                                        <button
                                          type="button"
                                          onClick={() => {
                                            navigator.clipboard.writeText(client.ip);
                                            setClientCopiedIp(client.ip);
                                            setTimeout(() => setClientCopiedIp(null), 2000);
                                          }}
                                          className="text-slate-400 hover:text-slate-900 transition"
                                          title="Copy IP"
                                        >
                                          {clientCopiedIp === client.ip ? <Check className="w-3 h-3 text-emerald-600" /> : <Copy className="w-3 h-3" />}
                                        </button>
                                      )}
                                    </div>
                                  </td>
                                  <td className="py-3 px-3 text-slate-700">
                                    <div className="font-semibold">{client.mac}</div>
                                  </td>
                                  <td className="py-3 px-3 font-sans">
                                    <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-semibold border ${bandBadge}`}>
                                      {is5G ? '5 GHz Wi-Fi' : isEth ? 'LAN Ethernet' : '2.4 GHz Wi-Fi'}
                                    </span>
                                  </td>
                                  <td className="py-3 px-3 font-sans min-w-[140px]">
                                    {isEth ? (
                                      <span className="text-xs text-slate-500 font-medium">Wired Gigabit/FE</span>
                                    ) : hasRealRssi ? (
                                      <div className="space-y-1">
                                        <div className="flex items-center justify-between text-xs">
                                          <span className={`font-mono ${signalTextColor}`}>{rssiVal} dBm</span>
                                          <span className={`text-[11px] font-semibold ${signalTextColor}`}>{derivedQuality}</span>
                                        </div>
                                        <div className="w-full h-1.5 bg-slate-100 rounded-full overflow-hidden">
                                          <div className={`h-full rounded-full ${barColor}`} style={{ width: `${signalPct}%` }} />
                                        </div>
                                      </div>
                                    ) : (
                                      <span className="text-xs text-slate-400 italic" title="CPE did not return RSSI for this client">N/A (CPE omitted)</span>
                                    )}
                                  </td>
                                  <td className="py-3 px-3 text-slate-700 font-semibold">
                                    {client.linkSpeedMbps != null && client.linkSpeedMbps > 0 ? `${client.linkSpeedMbps} Mbps` : '—'}
                                  </td>
                                  <td className="py-3 px-3 text-right font-sans">
                                    <div className="inline-flex items-center space-x-2">
                                      <span className={`inline-flex items-center px-2 py-0.5 rounded text-[11px] font-semibold ${
                                        client.isBlocked
                                          ? 'bg-rose-50 text-rose-700 border border-rose-200'
                                          : 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                      }`}>
                                        <span className={`w-1.5 h-1.5 rounded-full mr-1 ${client.isBlocked ? 'bg-rose-500' : 'bg-emerald-600'}`} />
                                        {client.isBlocked ? 'Paused' : 'Active'}
                                      </span>
                                      <button
                                        type="button"
                                        disabled={!client.mac || blockingClientMac === client.mac}
                                        onClick={() => handleToggleClientBlock(client.mac, Boolean(client.isBlocked))}
                                        className={`inline-flex items-center px-2 py-0.5 rounded text-[11px] font-semibold border transition disabled:opacity-50 ${
                                          client.isBlocked
                                            ? 'bg-emerald-50 text-emerald-700 border-emerald-200 hover:bg-emerald-100'
                                            : 'bg-amber-50 text-amber-800 border-amber-200 hover:bg-amber-100'
                                        }`}
                                      >
                                        {client.isBlocked ? (
                                          <>
                                            <Play className="w-2.5 h-2.5 mr-1" />
                                            Resume
                                          </>
                                        ) : (
                                          <>
                                            <Pause className="w-2.5 h-2.5 mr-1" />
                                            Pause
                                          </>
                                        )}
                                      </button>
                                    </div>
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                    ) : (
                      <div className="py-10 bg-slate-50 rounded-xl border border-dashed border-slate-300 text-center space-y-2">
                        <Monitor className="w-8 h-8 text-slate-400 mx-auto opacity-70" />
                        <p className="text-sm font-semibold text-slate-900">No Active Connected Devices</p>
                        <p className="text-xs text-slate-500">No devices are currently online matching your search/band filter.</p>
                      </div>
                    )}
                  </div>

                  {/* Section 2: Previously Connected / Inactive Devices */}
                  <div className="bg-white border border-slate-300 rounded-xl p-5 space-y-4 shadow-xs">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-200">
                      <div className="flex items-center space-x-2">
                        <span className="w-2.5 h-2.5 rounded-full bg-slate-400" />
                        <h3 className="text-xs font-semibold text-slate-900">
                          2. Previously Connected / Inactive Devices ({filteredInactiveClients.length})
                        </h3>
                        <span className="px-2 py-0.5 rounded text-[11px] font-semibold bg-slate-100 text-slate-600 border border-slate-300">
                          Offline History
                        </span>
                      </div>
                      <span className="text-xs text-slate-500">
                        Devices seen in previous router reports that are currently disconnected
                      </span>
                    </div>

                    {filteredInactiveClients.length > 0 ? (
                      <div className="overflow-x-auto">
                        <table className="w-full text-left text-xs font-sans">
                          <thead className="bg-slate-50 text-slate-500 border-b border-slate-200 font-semibold text-xs">
                            <tr>
                              <th className="py-3 px-3">Device / Hostname</th>
                              <th className="py-3 px-3">Last IP</th>
                              <th className="py-3 px-3">MAC Address</th>
                              <th className="py-3 px-3">Band / Interface</th>
                              <th className="py-3 px-3">Last Seen</th>
                              <th className="py-3 px-3 text-right">Status &amp; Control</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100 font-mono text-xs">
                            {filteredInactiveClients.map((client: any, idx: number) => {
                              const bandVal = client.band || client.interfaceType || '2.4GHz';
                              const is5G = bandVal === '5GHz' || String(client.connectionType || client.interface || '').includes('5G');
                              const isEth = bandVal === 'Ethernet' || String(client.connectionType || client.interface || '').toLowerCase().includes('eth') || String(client.connectionType || client.interface || '').toLowerCase().includes('lan');
                              return (
                                <tr key={`inactive-${client.mac || idx}`} className="hover:bg-slate-50 text-slate-600 transition">
                                  <td className="py-3 px-3 font-sans">
                                    <div className="font-semibold text-slate-800">{client.name || client.hostname || 'Previous Host'}</div>
                                    <div className="text-[11px] text-slate-400 font-mono">{client.hostname || 'offline-client'}</div>
                                  </td>
                                  <td className="py-3 px-3">{client.ip || client.ipAddress || 'DHCP Expired'}</td>
                                  <td className="py-3 px-3 font-semibold">{client.mac}</td>
                                  <td className="py-3 px-3 font-sans">
                                    <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold bg-slate-100 text-slate-600 border border-slate-200">
                                      {is5G ? '5 GHz Wi-Fi' : isEth ? 'LAN Ethernet' : '2.4 GHz Wi-Fi'}
                                    </span>
                                  </td>
                                  <td className="py-3 px-3 font-sans text-xs text-slate-500">
                                    {client.lastSeen ? new Date(client.lastSeen).toLocaleString('en-IN', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }) : 'Earlier Report'}
                                  </td>
                                  <td className="py-3 px-3 text-right font-sans">
                                    <span className={`inline-flex items-center px-2 py-0.5 rounded text-[11px] font-semibold ${
                                      client.isBlocked
                                        ? 'bg-rose-50 text-rose-700 border border-rose-200'
                                        : 'bg-slate-100 text-slate-500 border border-slate-300'
                                    }`}>
                                      <span className={`w-1.5 h-1.5 rounded-full mr-1 ${client.isBlocked ? 'bg-rose-500' : 'bg-slate-400'}`} />
                                      {client.isBlocked ? 'Paused (Offline)' : 'Inactive / Offline'}
                                    </span>
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                    ) : (
                      <div className="py-8 bg-slate-50 rounded-xl border border-dashed border-slate-300 text-center">
                        <p className="text-xs font-semibold text-slate-500">No previously connected / inactive devices recorded yet.</p>
                      </div>
                    )}
                  </div>

                  {/* Section 3: Blocked / Paused Devices List (With Instant Unblock) */}
                  <div className="bg-white border border-rose-200 rounded-xl p-5 space-y-4 shadow-xs">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-rose-100">
                      <div className="flex items-center space-x-2">
                        <Lock className="w-4 h-4 text-rose-600" />
                        <h3 className="text-xs font-semibold text-slate-900">
                          3. Blocked / Paused Wi-Fi &amp; LAN Clients ({filteredBlockedClients.length})
                        </h3>
                        <span className="px-2 py-0.5 rounded text-[11px] font-semibold bg-rose-50 text-rose-700 border border-rose-200">
                          ACCESS RESTRICTED
                        </span>
                      </div>
                      <span className="text-xs text-slate-500">
                        Devices paused by operator or customer self-service — click Unblock to restore access
                      </span>
                    </div>

                    {filteredBlockedClients.length > 0 ? (
                      <div className="overflow-x-auto">
                        <table className="w-full text-left text-xs font-sans">
                          <thead className="bg-rose-50/50 text-slate-500 border-b border-rose-100 font-semibold text-xs">
                            <tr>
                              <th className="py-2.5 px-3">Device / Hostname</th>
                              <th className="py-2.5 px-3">IP Address</th>
                              <th className="py-2.5 px-3">MAC Address</th>
                              <th className="py-2.5 px-3">Band</th>
                              <th className="py-2.5 px-3 text-right">Unblock Control</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-rose-100/70 font-mono text-xs">
                            {filteredBlockedClients.map((client: any, idx: number) => (
                              <tr key={`blocked-${client.mac || idx}`} className="hover:bg-rose-50/30 transition">
                                <td className="py-2.5 px-3 font-sans">
                                  <div className="font-semibold text-slate-900">{client.name || client.hostname || 'Blocked Host'}</div>
                                  <div className="text-[11px] text-rose-600 font-mono">PAUSED</div>
                                </td>
                                <td className="py-2.5 px-3 text-slate-700">{client.ip || client.ipAddress || '—'}</td>
                                <td className="py-2.5 px-3 font-semibold text-slate-900">{client.mac}</td>
                                <td className="py-2.5 px-3 font-sans">
                                  <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-slate-100 text-slate-700 border border-slate-200">
                                    {client.band || client.interfaceType || 'Wi-Fi'}
                                  </span>
                                </td>
                                <td className="py-2.5 px-3 text-right font-sans">
                                  <button
                                    type="button"
                                    disabled={!client.mac || blockingClientMac === client.mac}
                                    onClick={() => handleToggleClientBlock(client.mac, true)}
                                    className="inline-flex items-center px-3 py-1 rounded-lg text-xs font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200 hover:bg-emerald-100 transition disabled:opacity-50"
                                  >
                                    <Play className="w-3 h-3 mr-1" />
                                    <span>{blockingClientMac === client.mac ? 'Restoring...' : 'Unblock Access'}</span>
                                  </button>
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    ) : (
                      <div className="py-6 bg-slate-50 rounded-xl border border-dashed border-slate-300 text-center">
                        <p className="text-xs font-semibold text-slate-500">No devices are currently blocked or paused.</p>
                      </div>
                    )}
                  </div>

                  {/* Bottom Information Bar */}
                  <div className="p-3.5 bg-brand-50 border border-brand-200 rounded-xl text-xs text-brand-700 flex items-center space-x-2.5">
                    <Info className="w-4 h-4 shrink-0 text-brand-600" />
                    <span>Connected client telemetry is dynamically synchronized via TR-069 LANDevice.Hosts and WLANConfiguration.AssociatedDevice parameter trees.</span>
                  </div>
                </div>
              );
            })()}

            {/* TAB CONTENT 3B: DEDICATED 3D WLAN SIGNAL MAP */}
            {activeTab === 'signal_map' && (
              <div className="space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <h2 className="text-xl font-semibold text-slate-900">3D WLAN RF Signal Map</h2>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Interactive 3D visualization of connected Wi-Fi &amp; LAN clients by RSSI (dBm) proximity and frequency band (5 GHz / 2.4 GHz)
                    </p>
                  </div>
                  <div className="flex items-center space-x-2">
                    <Button
                      size="sm"
                      variant="primary"
                      onClick={handleFetchParameters}
                      isLoading={isFetchingParams}
                      disabled={!isOnline || isFetchingParams}
                    >
                      <RefreshCw className={`w-3.5 h-3.5 mr-1.5 ${isFetchingParams ? 'animate-spin' : ''}`} />
                      <span>30s Live Refresh (Wi-Fi &amp; Clients)</span>
                    </Button>
                  </div>
                </div>

                <WlanSignalMap3D
                  clients={workspace.connectedDevices || []}
                  routerLabel={workspace.header?.serialNumber || 'ONT Gateway'}
                />
              </div>
            )}

            {/* TAB CONTENT 4: SITE SURVEY */}
            {activeTab === 'survey' && (
              <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4 shadow-xs">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div>
                    <h3 className="text-base font-semibold text-slate-900">Neighboring Wi-Fi RF Environment & Channel Survey</h3>
                    <p className="text-xs text-slate-500">Real-time TR-181 Radio Diagnostics Neighbor BSSID scan</p>
                  </div>
                  <div className="flex items-center space-x-2">
                    <Button size="sm" variant="primary" onClick={handleScanNeighborWiFi} isLoading={surveyScanning}>
                      <Compass className="w-3.5 h-3.5 mr-1.5" />
                      <span>Run RF Neighbor Scan</span>
                    </Button>
                    <Badge variant="purple">TR-181 Radio Diagnostics</Badge>
                  </div>
                </div>

                {surveyMessage && (
                  <div className="p-3 bg-brand-50 border border-brand-200 text-brand-700 rounded-xl text-xs font-semibold flex items-center space-x-2">
                    <Info className="w-4 h-4 shrink-0" />
                    <span>{surveyMessage}</span>
                  </div>
                )}

                {workspace.siteSurvey && workspace.siteSurvey.length > 0 ? (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs font-mono">
                      <thead className="bg-slate-50 text-slate-700 border-b border-slate-300 font-semibold uppercase text-xs">
                        <tr>
                          <th className="p-3.5">Channel</th>
                          <th className="p-3.5">SSID</th>
                          <th className="p-3.5">BSSID / MAC</th>
                          <th className="p-3.5">Frequency Band</th>
                          <th className="p-3.5">Bandwidth</th>
                          <th className="p-3.5">Signal (RSSI)</th>
                          <th className="p-3.5">Security</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {workspace.siteSurvey.map((sv: any, idx: number) => (
                          <tr key={idx} className="hover:bg-slate-50">
                            <td className="p-3.5 font-semibold text-brand-600">Ch {sv.channel}</td>
                            <td className="p-3.5 text-slate-900 font-semibold">{sv.ssid}</td>
                            <td className="p-3.5 text-slate-500">{sv.bssid || 'N/A'}</td>
                            <td className="p-3.5 text-violet-700 font-medium">{sv.band}</td>
                            <td className="p-3.5 text-slate-700">{sv.widthMhz} MHz</td>
                            <td className="p-3.5 font-semibold text-emerald-700">{sv.rssiDbm} dBm</td>
                            <td className="p-3.5 text-slate-500">{sv.security || 'WPA2-PSK'}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <div className="py-12 bg-slate-50 rounded-xl border border-dashed border-slate-300 text-center space-y-2">
                    <Compass className="w-8 h-8 text-slate-400 mx-auto" />
                    <p className="text-sm font-semibold text-slate-900">No RF Survey Data Recorded</p>
                    <p className="text-xs text-slate-500">Click "Run RF Neighbor Scan" above to trigger an active diagnostic scan on the live ONT.</p>
                  </div>
                )}
              </div>
            )}

            {/* TAB CONTENT 5: DIAGNOSTICS */}
            {activeTab === 'diagnostics' && (
              <RouterTests
                deviceId={id!}
                online={workspace.header?.status === 'online'}
                history={Array.isArray(workspace.diagnostics) ? workspace.diagnostics : []}
                onFinished={() => fetchWorkspace(id!, true)}
              />
            )}

            {/* TAB CONTENT 6: ACTIONS */}
            {(activeTab === 'actions' || (activeTab === 'queue' && tasksSubView === 'actions')) && (
              <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
                <div>
                  <h3 className="text-sm font-semibold text-slate-900">ACS / USP Remote Operations & Commands</h3>
                  <p className="text-xs text-slate-500">Authenticated actions dispatched directly to device parameter tree</p>
                </div>

                {actionMessage && (
                  <div className="p-3 bg-emerald-50 border border-emerald-500/40 text-emerald-800 rounded-xl text-xs flex items-center space-x-2">
                    <CheckCircle2 className="w-4 h-4 shrink-0" />
                    <span>{actionMessage}</span>
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3.5">
                  {[
                    { action: 'reboot', label: 'Reboot Device', desc: 'Dispatches graceful reboot RPC', icon: RotateCcw, danger: false },
                    { action: 'sync', label: 'Sync Parameter Tree', desc: 'Forces full GetParameterValues sync', icon: RefreshCw, danger: false },
                    { action: 'discover', label: 'Parameter Discovery', desc: 'Discovers vendor-specific namespaces', icon: Search, danger: false },
                    { action: 'refresh', label: 'Poll Telemetry', desc: 'Requests immediate Inform upload', icon: Activity, danger: false },
                    { action: 'reset', label: 'Factory Reset', desc: 'Wipes parameters to factory firmware default', icon: AlertTriangle, danger: true },
                  ].map(({ action, label, desc, icon: Icon, danger }) => (
                    <div key={action} className="p-4 bg-slate-50 rounded-xl border border-slate-200 flex flex-col justify-between space-y-3">
                      <div>
                        <div className="flex items-center space-x-2 mb-1">
                          <Icon className={`w-4 h-4 ${danger ? 'text-rose-700' : 'text-brand-600'}`} />
                          <h4 className="text-xs font-semibold text-slate-900">{label}</h4>
                        </div>
                        <p className="text-xs text-slate-500">{desc}</p>
                      </div>
                      <Button
                        size="sm"
                        variant={danger ? 'danger' : 'outline'}
                        disabled={!isOnline}
                        title={!isOnline ? "Device Offline - configuration changes unavailable" : undefined}
                        onClick={() => setActionConfirm({ action, label, danger })}
                      >
                        <span>Dispatch {label}</span>
                      </Button>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* TAB CONTENT 7: PORTS (Rendered directly inside WAN & PPPoE or via Ports shortcut) */}
            {(activeTab === 'ports' || activeTab === 'wan') && (
              <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
                <div className="flex justify-between items-center">
                  <div>
                    <h3 className="text-sm font-semibold text-slate-900">Physical Ethernet Port Matrix</h3>
                    <p className="text-xs text-slate-500">TR-098 / TR-181 Ethernet.Interface</p>
                  </div>
                  <Badge variant={workspace.ports && workspace.ports.length > 0 ? 'success' : 'neutral'}>
                    {workspace.portsStatus || (workspace.ports?.length > 0 ? 'LIVE' : 'NOT_RETURNED_BY_CPE')}
                  </Badge>
                </div>

                {workspace.ports && workspace.ports.length > 0 ? (
                  <div className={`grid grid-cols-1 sm:grid-cols-2 ${workspace.ports.length <= 2 ? 'md:grid-cols-2' : 'md:grid-cols-4'} gap-3.5`}>
                    {workspace.ports.map((pt: any, idx: number) => (
                      <div key={idx} className="p-4 bg-slate-50 rounded-xl border border-slate-200 space-y-2.5 shadow-xs">
                        <div className="flex justify-between items-center">
                          <span className="font-semibold text-xs text-slate-900">{pt.port}</span>
                          <div className="flex items-center space-x-1.5">
                            <span className={`px-2 py-0.5 rounded text-[11px] font-semibold border ${
                              pt.isTagged
                                ? 'bg-violet-50 text-violet-700 border-violet-200'
                                : 'bg-slate-100 text-slate-700 border-slate-200'
                            }`}>
                              {pt.mode || (pt.isTagged ? 'Tagged (Trunk)' : 'Untagged (Access)')}
                            </span>
                            <Badge variant={pt.status === 'UP' ? 'success' : 'neutral'} dot>
                              {pt.status}
                            </Badge>
                          </div>
                        </div>
                        <div className="text-xs font-mono space-y-1 text-slate-700">
                          <p>Tagging: <span className={pt.isTagged ? "text-violet-700 font-bold" : "text-slate-600 font-medium"}>{pt.vlanTag || 'Untagged / Access'}</span></p>
                          <p>Speed: <span className="text-brand-600 font-semibold">{pt.speed}</span></p>
                          <p>Duplex: {pt.duplex}</p>
                          <p>RX: {pt.rxBytes}</p>
                          <p>TX: {pt.txBytes}</p>
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="py-12 bg-slate-50 rounded-xl border border-dashed border-slate-300 text-center space-y-2">
                    <Network className="w-8 h-8 text-slate-400 mx-auto" />
                    <p className="text-sm font-semibold text-slate-900">Ethernet Port Telemetry Not Exposed by Firmware</p>
                    <p className="text-xs text-slate-500">This ONT's TR-069 firmware does not export physical port telemetry parameters under LANEthernetInterfaceConfig.</p>
                    <Badge variant="neutral">Status: NOT_RETURNED_BY_CPE</Badge>
                  </div>
                )}
              </div>
            )}

            {/* TAB 6: TR-069 RPC LOGS (Logs, Parameter Discovery, Custom RPCs, History & Topology) */}
            {activeTab === 'logs' && (
              <div className="bg-white border border-slate-200 rounded-xl p-2 shadow-card flex flex-wrap gap-1.5">
                {[
                  { k: 'logs', label: 'Live CWMP & Event Logs' },
                  { k: 'discovery', label: 'Parameter Tree Discovery' },
                  { k: 'rpc', label: 'Custom RPCs' },
                  { k: 'history', label: 'Optical & State History' },
                  { k: 'location', label: 'Fiber Topology & Location' },
                ].map((sub) => (
                  <button
                    key={sub.k}
                    type="button"
                    onClick={() => setLogsSubView(sub.k as any)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition ${
                      logsSubView === sub.k
                        ? 'bg-slate-900 text-white'
                        : 'text-slate-500 hover:bg-slate-100 hover:text-slate-900'
                    }`}
                  >
                    {sub.label}
                  </button>
                ))}
              </div>
            )}

            {activeTab === 'logs' && logsSubView === 'logs' && (
              <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-card space-y-4">
                <h3 className="text-sm font-semibold text-slate-900">Device Event &amp; CWMP Protocol Logs</h3>
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs font-mono">
                    <thead className="bg-slate-50 text-slate-500 border-b border-slate-200">
                      <tr>
                        <th className="p-3">Timestamp</th>
                        <th className="p-3">Severity</th>
                        <th className="p-3">Source</th>
                        <th className="p-3">Message</th>
                        <th className="p-3">Correlation ID</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {workspace.logs.map((lg: any, idx: number) => (
                        <tr key={idx} className="hover:bg-slate-50">
                          <td className="p-3 text-slate-500">{new Date(lg.timestamp).toLocaleTimeString()}</td>
                          <td className="p-3">
                            <Badge variant={lg.severity === 'WARN' ? 'warning' : 'info'}>{lg.severity}</Badge>
                          </td>
                          <td className="p-3 text-violet-800">{lg.source}</td>
                          <td className="p-3 text-slate-800">{lg.message}</td>
                          <td className="p-3 text-slate-400">{lg.correlationId}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {/* TAB CONTENT 9: LOCATION */}
            {(activeTab === 'location' || (activeTab === 'logs' && logsSubView === 'location')) && (
              <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
                <div className="flex justify-between items-center">
                  <h3 className="text-sm font-semibold text-slate-900">Subscriber Physical & Fiber Topology Location</h3>
                  <Badge variant={workspace.location?.status === 'LIVE' ? 'success' : 'neutral'}>
                    {workspace.location?.status || 'NO_DATA'}
                  </Badge>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="p-4 bg-slate-50 rounded-xl border border-slate-200 space-y-2">
                    <span className="text-xs font-semibold text-slate-500 uppercase">Assigned Subscriber & Address</span>
                    <p className="text-sm font-semibold text-slate-900">{workspace.location.subscriberName}</p>
                    <p className="text-xs text-brand-600 font-mono">Account: {workspace.location.accountNumber}</p>
                    <p className="text-xs text-slate-700">{workspace.location.address}</p>
                  </div>
                  <div className="p-4 bg-slate-50 rounded-xl border border-slate-200 space-y-2">
                    <span className="text-xs font-semibold text-slate-500 uppercase">Fiber Network Topology</span>
                    <p className="text-xs font-mono text-slate-700">OLT Core: <span className="text-violet-800 font-semibold">{workspace.location.oltName}</span></p>
                    <p className="text-xs font-mono text-slate-700">PON Port: <span className="text-brand-700 font-semibold">{workspace.location.ponPort}</span></p>
                    <p className="text-xs font-mono text-slate-700">Fiber Route: <span className="text-emerald-800 font-semibold">{workspace.location.fiberRoute}</span></p>
                  </div>
                </div>
              </div>
            )}

            {/* TAB CONTENT 10: HISTORY */}
            {(activeTab === 'history' || (activeTab === 'logs' && logsSubView === 'history')) && (
              <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
                <h3 className="text-sm font-semibold text-slate-900">Telemetry & State Mutation Timeline</h3>
                {workspace.optical?.history && workspace.optical.history.length > 0 ? (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs font-mono">
                      <thead className="bg-slate-50 text-slate-500 border-b border-slate-200">
                        <tr>
                          <th className="p-3">Timestamp</th>
                          <th className="p-3">RX Power</th>
                          <th className="p-3">TX Power</th>
                          <th className="p-3">Temperature</th>
                          <th className="p-3">Source</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {workspace.optical.history.map((h: any, idx: number) => (
                          <tr key={idx} className="hover:bg-slate-50">
                            <td className="p-3 text-slate-500">{new Date(h.timestamp).toLocaleString()}</td>
                            <td className="p-3 text-brand-600 font-semibold">{h.rxPowerDbm != null ? `${h.rxPowerDbm} dBm` : 'N/A'}</td>
                            <td className="p-3 text-emerald-700">{h.txPowerDbm != null ? `${h.txPowerDbm} dBm` : 'N/A'}</td>
                            <td className="p-3 text-slate-700">{h.temperatureC != null ? `${h.temperatureC} °C` : 'N/A'}</td>
                            <td className="p-3 text-violet-800">{h.source || 'TR-069'}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <div className="py-8 bg-slate-50 rounded-xl text-center text-xs text-slate-400 italic">
                    No historical telemetry mutations recorded for this device session.
                  </div>
                )}
              </div>
            )}

            {/* TAB CONTENT 11: DISCOVERY */}
            {(activeTab === 'discovery' || (activeTab === 'logs' && logsSubView === 'discovery')) && (
              <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                  <div>
                    <h3 className="text-sm font-semibold text-slate-900">TR-098 / TR-181 Parameter Tree Explorer</h3>
                    <p className="text-xs text-slate-500">Real parameters returned by CPE ({workspace.rawParametersCount || workspace.discoveryTree?.length || 0} paths discovered)</p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <Button
                      size="sm"
                      variant="primary"
                      onClick={handleFetchParameters}
                      isLoading={isFetchingParams}
                      disabled={!isOnline || isFetchingParams}
                      className="text-xs"
                    >
                      <RefreshCw className={`w-3.5 h-3.5 mr-1.5 ${isFetchingParams ? 'animate-spin' : ''}`} />
                      <span>{isFetchingParams ? 'Syncing GPN -> GPV...' : 'Summon & Resync Tree'}</span>
                    </Button>
                    <div className="w-full sm:w-64">
                      <Input
                        placeholder="Search parameter path..."
                        value={discoverySearch}
                        onChange={(e) => setDiscoverySearch(e.target.value)}
                        icon={Search}
                      />
                    </div>
                  </div>
                </div>

                {/* Category Filter Pills */}
                <div className="flex flex-wrap items-center gap-1.5 pb-1">
                  {(['ALL', 'IDENTITY', 'WIFI', 'WAN', 'OPTICAL', 'HOSTS', 'PORTS', 'SYSTEM'] as const).map((cat) => (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => setDiscoveryCategory(cat)}
                      className={`px-2.5 py-1 rounded-lg text-xs font-semibold border transition ${
                        discoveryCategory === cat
                          ? 'bg-brand-600 text-white border-brand-600'
                          : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'
                      }`}
                    >
                      {cat}
                    </button>
                  ))}
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs font-mono">
                    <thead className="bg-slate-50 text-slate-500 border-b border-slate-200">
                      <tr>
                        <th className="p-3">Data Model Path</th>
                        <th className="p-3">Category</th>
                        <th className="p-3">Value</th>
                        <th className="p-3">Type</th>
                        <th className="p-3">Access</th>
                        <th className="p-3">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {workspace.discoveryTree && workspace.discoveryTree.length > 0 ? (
                        workspace.discoveryTree
                          .filter((p: any) => {
                            const matchesSearch = !discoverySearch || p.path.toLowerCase().includes(discoverySearch.toLowerCase()) || (p.category && p.category.toLowerCase().includes(discoverySearch.toLowerCase()));
                            if (!matchesSearch) return false;
                            if (discoveryCategory === 'ALL') return true;
                            const catUp = String(p.category || '').toUpperCase();
                            const pathLow = String(p.path || '').toLowerCase();
                            if (discoveryCategory === 'HOSTS') return catUp.includes('HOST') || catUp.includes('LAN') || pathLow.includes('hosts.host') || pathLow.includes('associateddevice');
                            if (discoveryCategory === 'WIFI') return catUp.includes('WI') || pathLow.includes('wlanconfiguration') || pathLow.includes('wifi.');
                            if (discoveryCategory === 'WAN') return catUp.includes('WAN') || catUp.includes('PPP') || catUp.includes('VLAN') || pathLow.includes('wanconnectiondevice') || pathLow.includes('device.ppp') || pathLow.includes('device.ip');
                            if (discoveryCategory === 'OPTICAL') return catUp.includes('OPTIC') || pathLow.includes('rxpower') || pathLow.includes('txpower') || pathLow.includes('optical');
                            if (discoveryCategory === 'IDENTITY') return catUp.includes('IDENT') || catUp.includes('DEVICE') || pathLow.includes('deviceinfo.');
                            if (discoveryCategory === 'PORTS') return catUp.includes('PORT') || catUp.includes('ETH') || pathLow.includes('ethernet');
                            return catUp.includes(discoveryCategory);
                          })
                          .map((param: any, idx: number) => (
                            <tr key={idx} className="hover:bg-slate-50">
                              <td className="p-3 text-brand-700 font-semibold">{param.path}</td>
                              <td className="p-3">
                                <Badge variant="info">{param.category || 'OTHER'}</Badge>
                              </td>
                              <td className="p-3 text-slate-900 font-semibold break-all">{String(param.value)}</td>
                              <td className="p-3 text-slate-500">{param.type}</td>
                              <td className="p-3">
                                <Badge variant={param.writable ? 'warning' : 'neutral'}>
                                  {param.writable ? 'Read/Write' : 'Read-Only'}
                                </Badge>
                              </td>
                              <td className="p-3">
                                <Badge variant={param.status === 'LIVE' ? 'success' : 'neutral'}>
                                  {param.status || 'SUPPORTED'}
                                </Badge>
                              </td>
                            </tr>
                          ))
                      ) : (
                        <tr>
                          <td colSpan={6} className="p-8 text-center text-slate-400 italic">
                            No parameter tree paths discovered yet for this ONT.
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {/* TAB CONTENT 12: CUSTOM RPCS */}
            {(activeTab === 'rpc' || (activeTab === 'logs' && logsSubView === 'rpc')) && (
              <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
                <h3 className="text-sm font-semibold text-slate-900">Custom ACS / USP Remote Procedure Calls (RPCs)</h3>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="text-xs text-slate-500 block mb-1">Select RPC Method</label>
                    <select
                      value={rpcSelected}
                      onChange={(e) => setRpcSelected(e.target.value)}
                      className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-xs text-slate-900 font-mono"
                    >
                      {workspace.rpcMethods.map((r: any) => (
                        <option key={r.name} value={r.name}>{r.name} ({r.protocol})</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="text-xs text-slate-500 block mb-1">Parameter Path / Argument</label>
                    <input
                      type="text"
                      value={rpcParam}
                      onChange={(e) => setRpcParam(e.target.value)}
                      className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-xs text-slate-900 font-mono"
                    />
                  </div>
                  <div className="flex items-end">
                    <Button
                      variant="primary"
                      className="w-full"
                      onClick={handleRunRpc}
                      isLoading={rpcRunning}
                    >
                      <Play className="w-3.5 h-3.5 mr-1.5" />
                      <span>Execute RPC</span>
                    </Button>
                  </div>
                </div>

                {rpcOutput && (
                  <div className="p-4 bg-slate-50 rounded-xl border border-slate-200 space-y-1.5">
                    <span className="text-xs font-semibold text-brand-600 uppercase">RPC Execution Response:</span>
                    <pre className="text-xs font-mono text-emerald-700 bg-white p-3 rounded-lg overflow-x-auto whitespace-pre-wrap">
                      {rpcOutput}
                    </pre>
                  </div>
                )}
              </div>
            )}

            {/* TAB CONTENT 13: AUDIT TRAILS */}
            {/* TAB 7: FIRMWARE & TASKS */}
            {activeTab === 'queue' && (
              <div className="bg-white border border-slate-200 rounded-xl p-2 shadow-card flex flex-wrap gap-1.5">
                {[
                  { k: 'queue', label: pendingCmdCount > 0 ? `Task Queue (${pendingCmdCount})` : 'Task Queue' },
                  { k: 'firmware', label: 'Firmware Upgrade' },
                  { k: 'audit', label: 'Security Audit Trails' },
                  { k: 'actions', label: 'Remote Operations' },
                ].map((sub) => (
                  <button
                    key={sub.k}
                    type="button"
                    onClick={() => setTasksSubView(sub.k as any)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition ${
                      tasksSubView === sub.k
                        ? 'bg-slate-900 text-white'
                        : 'text-slate-500 hover:bg-slate-100 hover:text-slate-900'
                    }`}
                  >
                    {sub.label}
                  </button>
                ))}
              </div>
            )}

            {activeTab === 'queue' && tasksSubView === 'firmware' && (
              <div className="bg-white border border-slate-200 rounded-xl p-6 shadow-card space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-200 pb-4">
                  <div className="flex items-center space-x-2.5">
                    <div className="p-2 rounded-xl bg-brand-50 text-brand-600 border border-brand-200">
                      <UploadCloud className="w-4 h-4" />
                    </div>
                    <div>
                      <h3 className="text-sm font-semibold text-slate-900">TR-069 Firmware Image Deployment</h3>
                      <p className="text-xs text-slate-500">
                        Current ONT Software: <strong className="font-mono text-slate-900">{workspace.header.firmwareVersion}</strong> • Optical Brick-Protection Active (-27.0 dBm guard)
                      </p>
                    </div>
                  </div>
                  <Badge variant={isOnline ? 'success' : 'warning'}>{isOnline ? 'CPE Ready' : 'CPE Offline'}</Badge>
                </div>

                {firmwareDeployMsg && (
                  <div className="p-3 rounded-xl bg-brand-50 border border-brand-200 text-xs font-semibold text-brand-900">
                    {firmwareDeployMsg}
                  </div>
                )}

                {firmwaresList.length > 0 ? (
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-3 items-end">
                    <div className="md:col-span-2">
                      <label className="text-xs font-semibold text-slate-700 block mb-1">Select Published Firmware Package</label>
                      <select
                        value={selectedFirmwareId}
                        onChange={(e) => setSelectedFirmwareId(e.target.value)}
                        className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs font-mono text-slate-900"
                      >
                        {firmwaresList.map((fw: any) => (
                          <option key={fw._id} value={fw._id}>
                            {fw.vendor} {fw.modelName} — {fw.targetVersion} ({fw.fileName})
                          </option>
                        ))}
                      </select>
                    </div>
                    <Button
                      variant="primary"
                      onClick={handleDeployFirmware}
                      isLoading={isDeployingFirmware}
                      disabled={!isOnline || !selectedFirmwareId}
                    >
                      <UploadCloud className="w-4 h-4 mr-1.5" />
                      <span>Deploy &lt;cwmp:Download&gt;</span>
                    </Button>
                  </div>
                ) : (
                  <div className="p-6 bg-slate-50 rounded-xl border border-dashed border-slate-300 text-center space-y-1.5">
                    <p className="text-xs font-semibold text-slate-900">No Firmware Packages Registered for This Tenant Yet</p>
                    <p className="text-xs text-slate-500">
                      Register firmware binaries under Operator Firmware Repository to push signed TR-069 upgrades.
                    </p>
                  </div>
                )}
              </div>
            )}

            {(activeTab === 'audit' || (activeTab === 'queue' && tasksSubView === 'audit')) && (
              <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-200 pb-3">
                  <div>
                    <h3 className="text-sm font-semibold text-slate-900">Immutable Device Security Audit Trail</h3>
                    <p className="text-xs text-slate-500 mt-0.5">Real-time governance records of configuration dispatches, RPC invocations, and operator actions</p>
                  </div>
                  <Badge variant="purple">TR-069 Security Governance</Badge>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs font-mono">
                    <thead className="bg-slate-50 text-slate-500 border-b border-slate-200">
                      <tr>
                        <th className="p-3">Timestamp</th>
                        <th className="p-3">User</th>
                        <th className="p-3">Action</th>
                        <th className="p-3">Correlation ID</th>
                        <th className="p-3">Result</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {workspace.auditLogs && workspace.auditLogs.length > 0 ? (
                        workspace.auditLogs.map((log: any, idx: number) => (
                          <tr key={idx} className="hover:bg-slate-50">
                            <td className="p-3 text-slate-500 whitespace-nowrap">
                              {log.timestamp ? new Date(log.timestamp).toLocaleString() : '—'}
                            </td>
                            <td className="p-3 text-slate-900 font-semibold">{log.user || 'system'}</td>
                            <td className="p-3">
                              <span className="text-brand-600 font-semibold">{log.action}</span>
                            </td>
                            <td className="p-3 text-slate-400 font-mono text-xs">{log.correlationId || '—'}</td>
                            <td className="p-3">
                              <Badge variant={log.result === 'FAILED' || log.result === 'ERROR' ? 'danger' : 'success'}>
                                {log.result || 'SUCCESS'}
                              </Badge>
                            </td>
                          </tr>
                        ))
                      ) : (
                        <tr>
                          <td colSpan={5} className="p-8 text-center text-slate-500">
                            <p className="font-sans font-medium text-sm">No device audit logs recorded yet.</p>
                            <p className="font-sans text-xs mt-1 text-slate-400">Any parameter writes, reboots, or diagnostics will be immutably recorded here.</p>
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {/* TAB CONTENT 14: PENDING UPDATES & COMMAND QUEUE */}
            {activeTab === 'queue' && tasksSubView === 'queue' && (
              <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4 shadow-sm">
                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 border-b border-slate-200 pb-4">
                  <div>
                    <div className="flex items-center space-x-2">
                      <ListOrdered className="w-5 h-5 text-[#E05638]" />
                      <h3 className="text-sm font-semibold text-slate-900">Asynchronous TR-069 Configuration Updates & Queue</h3>
                    </div>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Live dispatch tracking, pending acknowledgments, error diagnostics, and audit logs
                    </p>
                  </div>
                  <div className="flex items-center space-x-2">
                    <Badge variant={pendingCmdCount > 0 ? 'warning' : 'success'}>
                      {pendingCmdCount > 0 ? `${pendingCmdCount} Pending / In-Flight` : 'All Synced'}
                    </Badge>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => fetchWorkspace(id)}
                      isLoading={isLoading}
                      title="Check for live CPE acknowledgment"
                    >
                      <RefreshCw className="w-3.5 h-3.5 mr-1.5" />
                      <span>Refresh Status</span>
                    </Button>
                  </div>
                </div>

                {workspace.queue && workspace.queue.length > 0 ? (
                  <div className="space-y-3.5">
                    {workspace.queue.map((cmd: any) => {
                      const isPending = cmd.status === 'pending' || cmd.status === 'queued';
                      const isSending = cmd.status === 'sending' || cmd.status === 'dispatching';
                      const isApplied = cmd.status === 'applied';
                      const isAppliedPending = cmd.status === 'applied_pending_verification';
                      const isVerifying = cmd.status === 'verifying';
                      const isVerified = cmd.status === 'verified';
                      const isVerificationFailed = cmd.status === 'verification_failed';
                      const isSuccess = cmd.status === 'success';
                      const isFailed = cmd.status === 'failed';
                      const isTimedOut = cmd.status === 'timed_out' || cmd.status === 'expired';
                      const isCanceled = cmd.status === 'canceled' || cmd.status === 'cancelled';

                      let badgeClass = 'bg-slate-100 text-slate-700 border-slate-300';
                      let badgeLabel = cmd.status ? cmd.status.toUpperCase() : 'UNKNOWN';
                      let badgeHelp = '';

                      if (isPending) {
                        badgeClass = 'bg-amber-50 text-amber-800 border-amber-300 animate-pulse';
                        badgeLabel = 'QUEUED / PENDING';
                        badgeHelp = 'Waiting for a CPE CWMP session.';
                      } else if (isSending) {
                        badgeClass = 'bg-brand-50 text-brand-800 border-brand-300 animate-pulse';
                        badgeLabel = 'SENDING / DISPATCHED';
                        badgeHelp = 'Configuration request is being sent or is awaiting a CPE response.';
                      } else if (isAppliedPending) {
                        badgeClass = 'bg-violet-50 text-violet-800 border-violet-300 animate-pulse';
                        badgeLabel = 'APPLIED_PENDING_VERIFICATION';
                        badgeHelp = 'CPE may have applied the change, but verification is pending.';
                      } else if (isVerifying) {
                        badgeClass = 'bg-brand-50 text-brand-800 border-brand-300 animate-pulse';
                        badgeLabel = 'VERIFYING';
                        badgeHelp = 'Querying CPE parameters via GetParameterValues.';
                      } else if (isVerified) {
                        badgeClass = 'bg-emerald-50 text-emerald-800 border-emerald-300';
                        badgeLabel = 'VERIFIED';
                        badgeHelp = 'Follow-up GetParameterValues confirmed the expected values.';
                      } else if (isVerificationFailed) {
                        badgeClass = 'bg-amber-50 text-amber-800 border-amber-300';
                        badgeLabel = 'VERIFICATION_FAILED';
                        badgeHelp = 'CPE reconnected but the expected values were not confirmed.';
                      } else if (isApplied || isSuccess) {
                        badgeClass = 'bg-brand-50 text-brand-800 border-brand-300';
                        badgeLabel = 'APPLIED / SUCCESS';
                        badgeHelp = 'CPE returned a successful SetParameterValuesResponse.';
                      } else if (isFailed) {
                        badgeClass = 'bg-rose-50 text-rose-800 border-rose-300';
                        badgeLabel = 'FAILED / REJECTED';
                        badgeHelp = 'CPE returned a CWMP fault or a definite transport failure.';
                      } else if (isTimedOut) {
                        badgeClass = 'bg-slate-100 text-slate-800 border-slate-300';
                        badgeLabel = 'TIMED_OUT';
                        badgeHelp = 'ACS-configured timeout expired without a response or verification result.';
                      } else if (isCanceled) {
                        badgeClass = 'bg-slate-100 text-slate-600 border-slate-300';
                        badgeLabel = 'CANCELED';
                        badgeHelp = 'Command was cancelled.';
                      }

                      return (
                        <div
                          key={cmd._id || cmd.id}
                          className="p-4 rounded-xl border border-slate-200 bg-slate-50 space-y-3 transition hover:border-slate-300"
                        >
                          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                            <div className="flex flex-col space-y-1">
                              <div className="flex items-center space-x-2.5">
                                <span className={`px-2.5 py-1 rounded-full text-xs font-semibold border ${badgeClass} flex items-center space-x-1.5`}>
                                  {isPending && <Clock className="w-3 h-3 animate-spin" />}
                                  {isSending && <Zap className="w-3 h-3 text-brand-600" />}
                                  {isAppliedPending && <RefreshCw className="w-3 h-3 text-violet-600 animate-spin" />}
                                  {isVerifying && <RefreshCw className="w-3 h-3 text-brand-600 animate-spin" />}
                                  {isVerified && <CheckCircle2 className="w-3 h-3 text-emerald-600" />}
                                  {isVerificationFailed && <AlertTriangle className="w-3 h-3 text-amber-600" />}
                                  {(isApplied || isSuccess) && <CheckCircle2 className="w-3 h-3 text-brand-600" />}
                                  {isFailed && <AlertCircle className="w-3 h-3 text-rose-600" />}
                                  {isTimedOut && <Clock className="w-3 h-3 text-slate-600" />}
                                  <span>{badgeLabel}</span>
                                </span>
                                <span className="text-xs font-semibold font-mono text-slate-900">{cmd.action}</span>
                                {cmd.dataModel && (
                                  <span className="text-[11px] px-1.5 py-0.5 rounded bg-slate-200 text-slate-700 font-mono font-semibold">
                                    {cmd.dataModel}
                                  </span>
                                )}
                                {cmd.retryCount !== undefined && cmd.retryCount > 0 && (
                                  <span className="text-[11px] px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 font-semibold">
                                    Retry #{cmd.retryCount}
                                  </span>
                                )}
                              </div>
                              {badgeHelp && (
                                <p className="text-xs text-slate-500 italic pl-1">{badgeHelp}</p>
                              )}
                            </div>

                            <div className="flex items-center space-x-2">
                              {/* Check if Fault 9005 or parameter rejected */}
                              {(() => {
                                const isFault9005 = cmd.faultCode === 9005 || cmd.retryable === false || (cmd.errorMessage && /Fault 9005/i.test(cmd.errorMessage));
                                if (isFault9005) {
                                  return (
                                    <Button
                                      size="sm"
                                      variant="outline"
                                      disabled={!isOnline || refreshingRegenCmdId === (cmd._id || cmd.id)}
                                      isLoading={refreshingRegenCmdId === (cmd._id || cmd.id)}
                                      title={!isOnline ? 'Device Offline' : 'Refresh parameter tree and regenerate configuration'}
                                      onClick={() => handleRefreshAndRegenerate(cmd._id || cmd.id)}
                                      className="text-xs font-semibold text-amber-900 border-amber-300 bg-amber-50 hover:bg-amber-100"
                                    >
                                      <RefreshCw className="w-3.5 h-3.5 mr-1 text-amber-700" />
                                      <span>Refresh parameter tree and regenerate configuration</span>
                                    </Button>
                                  );
                                }
                                if (isFailed || isVerificationFailed || isTimedOut || isCanceled) {
                                  return (
                                    <Button
                                      size="sm"
                                      variant="outline"
                                      disabled={!isOnline || retryingCmdId === (cmd._id || cmd.id)}
                                      isLoading={retryingCmdId === (cmd._id || cmd.id)}
                                      title={!isOnline ? 'Device Offline - configuration changes unavailable' : 'Re-queue this command'}
                                      onClick={() => handleRetryCommand(cmd._id || cmd.id)}
                                      className="text-xs font-semibold text-slate-700"
                                    >
                                      <RotateCcw className="w-3.5 h-3.5 mr-1" />
                                      <span>Retry</span>
                                    </Button>
                                  );
                                }
                                return null;
                              })()}

                              {/* Cancel button for pending/sending */}
                              {(isPending || isSending) && (
                                <Button
                                  size="sm"
                                  variant="danger"
                                  disabled={cancelingCmdId === (cmd._id || cmd.id)}
                                  isLoading={cancelingCmdId === (cmd._id || cmd.id)}
                                  onClick={() => handleCancelCommand(cmd._id || cmd.id)}
                                  className="text-xs"
                                >
                                  <X className="w-3.5 h-3.5 mr-1" />
                                  <span>Cancel Job</span>
                                </Button>
                              )}
                            </div>
                          </div>

                          {/* Error / Rejection Callout */}
                          {(() => {
                            const isFault9005 = cmd.faultCode === 9005 || cmd.retryable === false || (cmd.errorMessage && /Fault 9005/i.test(cmd.errorMessage));
                            const rejectedParam = cmd.faultParameter || (cmd.errorMessage && cmd.errorMessage.match(/Parameter:\s*([^)]+)/i)?.[1]?.trim());

                            if (isFault9005) {
                              return (
                                <div className="p-3.5 bg-rose-50 border border-rose-300 rounded-xl text-xs space-y-2">
                                  <div className="flex items-center space-x-2 text-rose-800 font-semibold">
                                    <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
                                    <span>Fault 9005: Invalid parameter name</span>
                                  </div>
                                  <div className="pl-6 space-y-1.5">
                                    <p className="text-slate-600 font-semibold">Parameter:</p>
                                    <code className="px-2.5 py-1 bg-white border border-rose-200 rounded-md font-mono text-xs text-rose-950 font-semibold break-all block shadow-xs">
                                      {rejectedParam || 'Parameter not accepted by CPE'}
                                    </code>
                                    <p className="text-rose-700 font-medium text-xs pt-0.5">
                                      CPE rejected parameter path {rejectedParam || 'specified'}. Refresh the device parameter tree before retrying.
                                    </p>
                                  </div>
                                </div>
                              );
                            }

                            if (cmd.errorMessage) {
                              return (
                                <div className="p-3 bg-rose-50 border border-rose-200 rounded-lg text-xs text-rose-900 font-medium flex items-start space-x-2">
                                  <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                                  <div>
                                    <span className="font-semibold">Error Reason: </span>
                                    <span>{cmd.errorMessage}</span>
                                  </div>
                                </div>
                              );
                            }

                            return null;
                          })()}

                          {/* Verification Parameter Mismatches Callout */}
                          {cmd.verificationResult && !cmd.verificationResult.verified && cmd.verificationResult.mismatches && cmd.verificationResult.mismatches.length > 0 && (
                            <div className="p-3 bg-amber-50 border border-amber-200 rounded-lg text-xs text-amber-900 font-medium space-y-1">
                              <div className="flex items-center space-x-1.5 font-semibold text-amber-800">
                                <AlertTriangle className="w-3.5 h-3.5 text-amber-600" />
                                <span>Verification Parameter Mismatches:</span>
                              </div>
                              <ul className="list-disc list-inside space-y-0.5 font-mono text-xs">
                                {cmd.verificationResult.mismatches.map((m: string, idx: number) => (
                                  <li key={idx}>{m}</li>
                                ))}
                              </ul>
                            </div>
                          )}

                          {/* Confirmed Verified Parameters Callout */}
                          {cmd.verificationResult && cmd.verificationResult.verified && (
                            <div className="p-2.5 bg-emerald-50 border border-emerald-200 rounded-lg text-xs text-emerald-900 font-medium flex items-center space-x-2">
                              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                              <span>CPE parameters read back and verified successfully via GetParameterValues.</span>
                            </div>
                          )}

                          {/* Command Payload Summary */}
                          {cmd.parameters && (
                            <div className="p-3 bg-white border border-slate-200 rounded-lg text-xs font-mono text-slate-700 space-y-1">
                              <span className="text-[11px] uppercase font-semibold text-slate-500 block font-sans">Parameters Dispatched:</span>
                              {cmd.parameters.wifi24?.ssid && <p>• 2.4G SSID: <span className="font-semibold text-slate-900">{cmd.parameters.wifi24.ssid}</span></p>}
                              {cmd.parameters.wifi5g?.ssid && <p>• 5G SSID: <span className="font-semibold text-slate-900">{cmd.parameters.wifi5g.ssid}</span></p>}
                              {cmd.parameters.wan?.pppoeUsername && <p>• PPPoE Username: <span className="font-semibold text-brand-600">{cmd.parameters.wan.pppoeUsername}</span></p>}
                              {cmd.parameters.wan?.vlanId && <p>• VLAN ID: <span className="font-semibold text-emerald-700">{cmd.parameters.wan.vlanId}</span></p>}
                              {cmd.parameters.action && <p>• Action: <span className="font-semibold text-violet-700">{cmd.parameters.action}</span></p>}
                              {cmd.parameters.tr069ParamValues && cmd.parameters.tr069ParamValues.length > 0 && (
                                <div className="mt-2 pt-2 border-t border-slate-100 space-y-1">
                                  <p className="text-[11px] uppercase font-semibold text-slate-500 font-sans">
                                    TR-069 SetParameterValues Dispatched ({cmd.parameters.tr069ParamValues.length}):
                                  </p>
                                  {cmd.parameters.tr069ParamValues.map((p: any, idx: number) => {
                                    const pName = Array.isArray(p) ? p[0] : (p.name || p.path);
                                    let pVal = Array.isArray(p) ? p[1] : p.value;
                                    const pType = Array.isArray(p) ? p[2] : p.type;
                                    if (typeof pName === 'string' && pName.toLowerCase().includes('password')) {
                                      pVal = '••••••••';
                                    }
                                    return (
                                      <div key={idx} className="flex flex-wrap items-center justify-between text-xs bg-slate-50 p-1.5 rounded border border-slate-200">
                                        <span className="text-brand-700 font-semibold break-all">{pName}</span>
                                        <div className="flex items-center space-x-2">
                                          <span className="text-slate-900 font-semibold">{String(pVal)}</span>
                                          <span className="text-[11px] text-slate-500 bg-slate-200 px-1 py-0.2 rounded font-sans">{pType || 'string'}</span>
                                        </div>
                                      </div>
                                    );
                                  })}
                                </div>
                              )}
                            </div>
                          )}

                          {/* Audit & Execution Timing */}
                          <div className="flex flex-wrap items-center justify-between text-xs text-slate-500 font-mono pt-1">
                            <div className="flex items-center space-x-3">
                              <span>Queued: {cmd.queuedAt ? new Date(cmd.queuedAt).toLocaleString() : 'N/A'}</span>
                              {cmd.completedAt && <span>Completed: {new Date(cmd.completedAt).toLocaleString()}</span>}
                            </div>
                            <div className="text-right">
                              <span>Operator: {cmd.requestedBy?.email || 'admin'}</span>
                              {cmd.correlationId && <span className="ml-2 text-slate-400">({cmd.correlationId})</span>}
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <div className="py-12 bg-slate-50 rounded-xl border border-dashed border-slate-300 text-center space-y-2">
                    <CheckCircle2 className="w-8 h-8 text-emerald-500 mx-auto" />
                    <p className="text-sm font-semibold text-slate-900">Command Queue is Idle</p>
                    <p className="text-xs text-slate-500">All dispatched TR-069 configuration changes and RPCs have completed successfully.</p>
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </StateWrapper>

      {/* Edit Configuration Modal */}
      <Modal
        isOpen={isConfigOpen}
        onClose={() => setIsConfigOpen(false)}
        title={`Edit ONT Configuration — ${workspace?.header?.serialNumber || ''}`}
        subtitle="Live CPE TR-069 / TR-369 Parameter Write"
        maxWidth="lg"
      >
        <form onSubmit={handleSaveConfig} className="space-y-4">
          {configError && (
            <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-800 text-xs flex items-center space-x-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{configError}</span>
            </div>
          )}

          {configSuccess && (
            <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs flex items-center space-x-2">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>{configSuccess}</span>
            </div>
          )}

          {/* Wi-Fi 2.4 GHz Section */}
          <div className="p-3.5 bg-slate-50 rounded-xl border border-slate-200 space-y-3">
            <h4 className="text-xs font-semibold text-emerald-700">Wi-Fi 2.4 GHz Configuration</h4>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <Input
                label="2.4 GHz SSID"
                value={configForm.wifi24Ssid}
                onChange={(e) => setConfigForm({ ...configForm, wifi24Ssid: e.target.value })}
                required
              />
              <Input
                label="New Wi-Fi Password (leave empty to keep)"
                type="password"
                placeholder="••••••••"
                value={configForm.wifi24Password}
                onChange={(e) => setConfigForm({ ...configForm, wifi24Password: e.target.value })}
              />
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div>
                <label className="text-xs font-medium text-slate-700 block mb-1">Channel</label>
                <select
                  value={configForm.wifi24Channel}
                  onChange={(e) => setConfigForm({ ...configForm, wifi24Channel: Number(e.target.value) })}
                  className="w-full bg-white border border-slate-200 rounded-lg px-3 py-2 text-xs text-slate-900"
                >
                  <option value={0}>Auto (0)</option>
                  {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11].map((ch) => (
                    <option key={ch} value={ch}>Channel {ch}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="text-xs font-medium text-slate-700 block mb-1">Bandwidth</label>
                <select
                  value={configForm.wifi24BandwidthMhz}
                  onChange={(e) => setConfigForm({ ...configForm, wifi24BandwidthMhz: Number(e.target.value) })}
                  className="w-full bg-white border border-slate-200 rounded-lg px-3 py-2 text-xs text-slate-900"
                >
                  <option value={20}>20 MHz</option>
                  <option value={40}>40 MHz</option>
                </select>
              </div>
              <div>
                <label className="text-xs font-medium text-slate-700 block mb-1">Security</label>
                <select
                  value={configForm.wifi24SecurityMode}
                  onChange={(e) => setConfigForm({ ...configForm, wifi24SecurityMode: e.target.value })}
                  className="w-full bg-white border border-slate-200 rounded-lg px-3 py-2 text-xs text-slate-900"
                >
                  <option value="WPA2-PSK">WPA2-PSK</option>
                  <option value="WPA/WPA2-PSK">WPA/WPA2-PSK</option>
                  <option value="WPA3-PSK">WPA3-PSK</option>
                </select>
              </div>
              <div>
                <label className="text-xs font-medium text-slate-700 block mb-1">State</label>
                <select
                  value={configForm.wifi24Enabled ? 'true' : 'false'}
                  onChange={(e) => setConfigForm({ ...configForm, wifi24Enabled: e.target.value === 'true' })}
                  className="w-full bg-white border border-slate-200 rounded-lg px-3 py-2 text-xs text-slate-900"
                >
                  <option value="true">Enabled</option>
                  <option value="false">Disabled</option>
                </select>
              </div>
            </div>
          </div>

          {/* Wi-Fi 5.0 GHz Section (Only when hardware supports Dual-Band) */}
          {workspace?.wifi?.band5g?.supported !== false && (
            <div className="p-3.5 bg-slate-50 rounded-xl border border-slate-200 space-y-3">
              <h4 className="text-xs font-semibold text-violet-700">Wi-Fi 5.0 GHz Configuration</h4>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <Input
                  label="5.0 GHz SSID"
                  value={configForm.wifi5gSsid}
                  onChange={(e) => setConfigForm({ ...configForm, wifi5gSsid: e.target.value })}
                />
                <Input
                  label="New 5G Password (leave empty to keep)"
                  type="password"
                  placeholder="••••••••"
                  value={configForm.wifi5gPassword}
                  onChange={(e) => setConfigForm({ ...configForm, wifi5gPassword: e.target.value })}
                />
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div>
                  <label className="text-xs font-medium text-slate-700 block mb-1">Channel</label>
                  <select
                    value={configForm.wifi5gChannel}
                    onChange={(e) => setConfigForm({ ...configForm, wifi5gChannel: Number(e.target.value) })}
                    className="w-full bg-white border border-slate-200 rounded-lg px-3 py-2 text-xs text-slate-900"
                  >
                    <option value={0}>Auto (0)</option>
                    {[36, 40, 44, 48, 149, 153, 157, 161].map((ch) => (
                      <option key={ch} value={ch}>Channel {ch}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="text-xs font-medium text-slate-700 block mb-1">Bandwidth</label>
                  <select
                    value={configForm.wifi5gBandwidthMhz}
                    onChange={(e) => setConfigForm({ ...configForm, wifi5gBandwidthMhz: Number(e.target.value) })}
                    className="w-full bg-white border border-slate-200 rounded-lg px-3 py-2 text-xs text-slate-900"
                  >
                    <option value={20}>20 MHz</option>
                    <option value={40}>40 MHz</option>
                    <option value={80}>80 MHz</option>
                  </select>
                </div>
                <div>
                  <label className="text-xs font-medium text-slate-700 block mb-1">Security</label>
                  <select
                    value={configForm.wifi5gSecurityMode}
                    onChange={(e) => setConfigForm({ ...configForm, wifi5gSecurityMode: e.target.value })}
                    className="w-full bg-white border border-slate-200 rounded-lg px-3 py-2 text-xs text-slate-900"
                  >
                    <option value="WPA2-PSK">WPA2-PSK</option>
                    <option value="WPA/WPA2-PSK">WPA/WPA2-PSK</option>
                    <option value="WPA3-PSK">WPA3-PSK</option>
                  </select>
                </div>
                <div>
                  <label className="text-xs font-medium text-slate-700 block mb-1">State</label>
                  <select
                    value={configForm.wifi5gEnabled ? 'true' : 'false'}
                    onChange={(e) => setConfigForm({ ...configForm, wifi5gEnabled: e.target.value === 'true' })}
                    className="w-full bg-white border border-slate-200 rounded-lg px-3 py-2 text-xs text-slate-900"
                  >
                    <option value="true">Enabled</option>
                    <option value="false">Disabled</option>
                  </select>
                </div>
              </div>
            </div>
          )}

          {/* WAN PPPoE & VLAN */}
          <div className="p-3.5 bg-slate-50 rounded-xl border border-slate-200 space-y-3">
            <h4 className="text-xs font-semibold text-brand-600">WAN & PPPoE Settings</h4>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <Input
                label="PPPoE Username"
                value={configForm.pppoeUsername}
                onChange={(e) => setConfigForm({ ...configForm, pppoeUsername: e.target.value })}
                required
              />
              <Input
                label="New PPPoE Password (leave empty to keep)"
                type="password"
                placeholder="••••••••"
                value={configForm.pppoePassword}
                onChange={(e) => setConfigForm({ ...configForm, pppoePassword: e.target.value })}
              />
            </div>
            <div>
              <Input
                label="VLAN ID"
                type="number"
                min={1}
                max={4094}
                value={configForm.vlanId}
                placeholder="Not reported"
                helperText="Leave blank to keep the VLAN the router has."
                onChange={(e) => setConfigForm({ ...configForm, vlanId: e.target.value })}
              />
            </div>
          </div>

          <div className="flex justify-end space-x-3 pt-3 border-t border-slate-200">
            <Button type="button" variant="outline" onClick={() => setIsConfigOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" isLoading={configSubmitting}>
              <CheckCircle2 className="w-4 h-4 mr-2" />
              <span>Apply & Save Configuration</span>
            </Button>
          </div>
        </form>
      </Modal>

      {/* Action Confirmation Modal */}
      <Modal
        isOpen={!!actionConfirm}
        onClose={() => setActionConfirm(null)}
        title={`Confirm Action: ${actionConfirm?.label}`}
        subtitle="This action will be dispatched directly to the live CPE."
        maxWidth="md"
      >
        <div className="space-y-4">
          <p className="text-xs text-slate-700">
            Are you sure you want to execute <span className="font-semibold text-slate-900">{actionConfirm?.label}</span> on ONT{' '}
            <span className="font-mono text-brand-600">{workspace?.header?.serialNumber}</span>?
          </p>
          {actionConfirm?.danger && (
            <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-800 text-xs">
              Warning: This is a high-risk operation that will restore the device to factory defaults and terminate customer connectivity.
            </div>
          )}
          <div className="flex justify-end space-x-3 pt-2">
            <Button variant="outline" onClick={() => setActionConfirm(null)}>
              Cancel
            </Button>
            <Button
              variant={actionConfirm?.danger ? 'danger' : 'primary'}
              onClick={handleExecuteAction}
              isLoading={actionExecuting}
            >
              <span>Confirm & Dispatch</span>
            </Button>
          </div>
        </div>
      </Modal>

      {/* Delete Device Modal */}
      <Modal
        isOpen={deleteConfirmOpen}
        onClose={() => setDeleteConfirmOpen(false)}
        title="Delete ONT Device"
        subtitle={`Serial: ${workspace?.header?.serialNumber || ''}`}
        maxWidth="md"
      >
        <div className="space-y-4">
          <div className="p-4 bg-rose-50 border border-rose-200 rounded-xl flex items-start space-x-3">
            <AlertTriangle className="w-5 h-5 text-rose-700 shrink-0 mt-0.5" />
            <div>
              <p className="text-sm font-semibold text-slate-900">Permanently Delete ONT?</p>
              <p className="text-xs text-slate-500 mt-1">
                Are you sure you want to permanently delete ONT <code className="font-mono font-semibold text-rose-700">{workspace?.header?.serialNumber}</code> from your fleet? Any subscriber bindings and telemetry will be unlinked.
              </p>
            </div>
          </div>

          <div className="flex justify-end space-x-3 pt-3 border-t border-slate-200">
            <Button variant="outline" onClick={() => setDeleteConfirmOpen(false)}>
              Cancel
            </Button>
            <Button variant="danger" isLoading={isDeleting} onClick={handleDeleteDevice}>
              <Power className="w-4 h-4 mr-1.5" />
              <span>Confirm & Delete ONT</span>
            </Button>
          </div>
        </div>
      </Modal>

      {/* Full-Screen 30-Second Progress Overlay */}
      {isOverlayActive && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/35 backdrop-blur-xs p-4 animate-fadeIn">
          <div className="bg-white rounded-xl p-8 max-w-md w-full shadow-card border border-slate-200 text-center space-y-6">
            <div className="relative w-24 h-24 mx-auto flex items-center justify-center">
              <div className="absolute inset-0 rounded-full border-4 border-slate-100 border-t-[#E05638] animate-spin" />
              <span className="text-2xl font-semibold tabular-nums text-slate-800">{overlaySecondsLeft}s</span>
            </div>
            <div className="space-y-2">
              <h3 className="text-base font-semibold text-slate-900">{overlayTitle}</h3>
              <p className="text-xs text-slate-500">
                Dispatched TR-069 SetParameterValues to physical ONT. Waiting for hardware acknowledgment.
              </p>
            </div>
            <div className="p-3.5 bg-amber-50 rounded-xl border border-amber-200 text-xs text-amber-800 font-medium text-left space-y-1">
              <div className="flex items-center space-x-1.5 font-semibold text-amber-950">
                <Clock className="w-3.5 h-3.5" />
                <span>Non-Blocking Flow Guarantee</span>
              </div>
              <p>
                If ONT does not ack within {overlaySecondsLeft}s, this overlay will automatically dismiss and move to <span className="font-semibold text-amber-900">Pending Updates</span> without blocking your UI.
              </p>
            </div>
            <div className="flex justify-center">
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  setIsOverlayActive(false);
                  setPendingToast({
                    type: 'info',
                    message: 'Request moved to "Pending Updates". You can continue other work while ONT synchronizes.',
                  });
                }}
              >
                <span>Continue in Background</span>
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* Slide-Over WAN Interface Edit Drawer */}
      <WanSlideOverDrawer
        isOpen={wanDrawerOpen}
        deviceId={id || ''}
        profile={wanDrawerProfile}
        availableLanPorts={workspace?.wan?.availableLanPorts}
        lanPortCount={workspace?.wan?.lanPortCount}
        onClose={() => setWanDrawerOpen(false)}
        onSaved={(cmdId) => {
          if (cmdId) {
            start30sCommandTracking(cmdId, 'Applying WAN interface configuration on ONT (up to 30s)...');
          }
          if (id) fetchWorkspace(id, true);
        }}
      />
    </Shell>
  );
};
