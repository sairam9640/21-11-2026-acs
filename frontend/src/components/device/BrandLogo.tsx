import React from 'react';
import { Router } from 'lucide-react';

interface Brand { key: string; name: string; match: RegExp; color: string; bg?: string; text?: string; weight?: number; spacing?: string }

/** First match wins. Models are included because many routers report only a factory name. */
const BRANDS: Brand[] = [
  { key: 'huawei', name: 'Huawei', match: /huawei|\b(?:hg8|eg8|hs8|hwtc)/i, color: '#cf0a2c', text: 'HUAWEI', weight: 600, spacing: '0.02em' },
  { key: 'zte', name: 'ZTE', match: /\bzte|zxhn|\bztegc/i, color: '#008ed3', text: 'ZTE', weight: 800 },
  { key: 'nokia', name: 'Nokia', match: /nokia|alcatel|alcl|\bg-\d{3}/i, color: '#005aff', text: 'NOKIA', weight: 700, spacing: '0.06em' },
  { key: 'genexis', name: 'Genexis', match: /genexis|gnxs|platinum/i, color: '#e4002b', text: 'genexis', weight: 700 },
  { key: 'syrotech', name: 'Syrotech', match: /syrotech|\bsy-g|\bsyro/i, color: '#e2231a', text: 'Syrotech', weight: 700 },
  { key: 'netlink', name: 'Netlink', match: /netlink|\bntlk|hg323/i, color: '#0b4ea2', text: 'NETLINK', weight: 700 },
  { key: 'digisol', name: 'Digisol', match: /digisol|\bdg-gr/i, color: '#e87722', text: 'DIGISOL', weight: 700 },
  { key: 'dlink', name: 'D-Link', match: /d-?link|\bdpn-/i, color: '#00778b', text: 'D-Link', weight: 700 },
  { key: 'tplink', name: 'TP-Link', match: /tp-?link|\bxc\d{3}|\bxr500|\bxz000/i, color: '#0f9da4', text: 'tp-link', weight: 700 },
  { key: 'tenda', name: 'Tenda', match: /tenda/i, color: '#f07800', text: 'Tenda', weight: 700 },
  { key: 'mikrotik', name: 'MikroTik', match: /mikro\s?tik|routerboard/i, color: '#293239', text: 'MikroTik', weight: 700 },
  { key: 'fiberhome', name: 'FiberHome', match: /fiber\s?home|\bfhtt|\ban55/i, color: '#d7000f', text: 'FiberHome', weight: 700 },
  { key: 'vsol', name: 'V-SOL', match: /v-?sol|\bv28\d\d/i, color: '#0067b1', text: 'V·SOL', weight: 700 },
  { key: 'bdcom', name: 'BDCOM', match: /bdcom/i, color: '#d71920', text: 'BDCOM', weight: 700 },
  { key: 'cdata', name: 'C-Data', match: /c-?data/i, color: '#005bac', text: 'C-DATA', weight: 700 },
  { key: 'optilink', name: 'Optilink', match: /opti-?link/i, color: '#1b75bb', text: 'Optilink', weight: 700 },
  { key: 'richerlink', name: 'RicherLink', match: /richerlink/i, color: '#1766b0', text: 'RicherLink', weight: 700 },
  { key: 'skyworth', name: 'Skyworth', match: /skyworth/i, color: '#005bac', text: 'Skyworth', weight: 700 },
  { key: 'technicolor', name: 'Technicolor', match: /technicolor/i, color: '#1d1d1b', text: 'technicolor', weight: 600 },
  { key: 'cisco', name: 'Cisco', match: /cisco/i, color: '#049fd9', text: 'cisco', weight: 700 },
  { key: 'ubiquiti', name: 'Ubiquiti', match: /ubiquiti|\bubnt/i, color: '#0559c9', text: 'Ubiquiti', weight: 700 },
  { key: 'realtek', name: 'Realtek', match: /realtek|\brtk/i, color: '#0068b7', text: 'REALTEK', weight: 700 },
];

const FILES = import.meta.glob('../../assets/brands/*.{svg,png,webp}', { eager: true, query: '?url', import: 'default' }) as Record<string, string>;
const fileFor = (key: string) => Object.entries(FILES).find(([path]) => path.split('/').pop()!.split('.')[0] === key)?.[1];

export function brandOf(...hints: Array<string | null | undefined>): Brand | null {
  // The maker's name says more than the model, so look at the hints in the order given
  for (const hint of hints) {
    const hit = hint && BRANDS.find((b) => b.match.test(hint));
    if (hit) return hit;
  }
  return null;
}

const SIZE = {
  sm: { box: 'h-7 w-[72px] rounded-md', font: 12 },
  md: { box: 'h-10 w-24 rounded-lg', font: 16 },
  lg: { box: 'h-16 w-40 rounded-xl', font: 24 },
  xl: { box: 'h-24 w-full max-w-[240px] rounded-xl', font: 32 },
};

/** The router maker's logo: the official file when one is in `assets/brands`, else the name in the maker's colour. */
export const BrandLogo: React.FC<{ vendor?: string | null; model?: string | null; serial?: string | null; size?: keyof typeof SIZE; className?: string }> = ({
  vendor, model, serial, size = 'md', className = '',
}) => {
  const brand = brandOf(vendor, model, serial);
  const { box, font } = SIZE[size];
  const file = brand && fileFor(brand.key);
  const plain = String(vendor || '').trim();
  const text = brand?.text || (/^(?:unknown|generic|n\/a)?$/i.test(plain) ? '' : plain.slice(0, 12));
  return (
    <span
      className={`inline-flex shrink-0 items-center justify-center overflow-hidden border border-slate-200 bg-[#fff] px-1.5 ${box} ${className}`}
      title={brand?.name || plain || 'Router'}
    >
      {file ? (
        <img src={file} alt={brand!.name} className="max-h-[70%] max-w-full object-contain" />
      ) : text ? (
        <svg viewBox={`0 0 100 ${size === 'lg' ? 30 : 32}`} className="h-full w-full" role="img" aria-label={brand?.name || plain}>
          <text x="50" y="50%" dominantBaseline="central" textAnchor="middle" fill={brand?.color || '#334155'}
            fontFamily="Inter, Arial, sans-serif" fontWeight={brand?.weight || 700} fontSize={Math.min(26, 150 / Math.max(text.length, 5))} style={{ letterSpacing: brand?.spacing }}>
            {text}
          </text>
        </svg>
      ) : (
        <Router style={{ width: font + 4, height: font + 4 }} className="text-slate-500" />
      )}
    </span>
  );
};
