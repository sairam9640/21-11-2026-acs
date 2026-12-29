import React, { createContext, useContext, useEffect, useState } from 'react';
import { Zap } from 'lucide-react';
import { api } from '../services/api.js';
import { useAuth } from './AuthContext.js';
import { useTheme } from './ThemeContext.js';

interface BrandInfo { kind: 'operator' | 'company'; slug?: string; name: string; logoUrl: string; color: string }
interface BrandState {
  brand: BrandInfo | null;
  /** This page is open on the own web address of an operator or a company */
  ownSite: 'operator' | 'company' | null;
  /** The operator that owns this web address */
  siteSlug: string;
  ready: boolean;
}

const BrandContext = createContext<BrandState>({ brand: null, ownSite: null, siteSlug: '', ready: true });
export const useBrand = () => useContext(BrandContext);

const LIGHTER: Array<[number, number]> = [[50, 0.94], [100, 0.86], [200, 0.72], [300, 0.52], [400, 0.3], [500, 0.12]];
const DARKER: Array<[number, number]> = [[600, 0], [700, 0.18], [800, 0.34], [900, 0.48], [950, 0.64]];
const mix = (from: number[], to: number, part: number) => from.map((v) => Math.round(v + (to - v) * part));
const light = (rgb: number[]) => {
  const [r, g, b] = rgb.map((v) => ((v /= 255) <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};

/** The dark look: pale surfaces become deep ones, dark letters become light ones. The defaults are in theme.cjs. */
const CARD = [13, 31, 43];
const toward = (from: number[], to: number[], part: number) => from.map((v, i) => Math.round(v + (to[i] - v) * part));
const NIGHT: Array<[string, (c: number[]) => number[]]> = [
  ...([[50, 0.13], [100, 0.2], [200, 0.32], [300, 0.45]] as const).map(([n, p]) => [`--bg-brand-${n}`, (c: number[]) => toward(CARD, c, p)] as [string, (c: number[]) => number[]]),
  ...([[50, 0.24], [100, 0.28], [200, 0.38], [300, 0.52]] as const).map(([n, p]) => [`--bd-brand-${n}`, (c: number[]) => toward(CARD, c, p)] as [string, (c: number[]) => number[]]),
  ...([[500, 0.3], [600, 0.42], [700, 0.56], [800, 0.72], [900, 0.84], [950, 0.92]] as const).map(([n, p]) => [`--tx-brand-${n}`, (c: number[]) => mix(c, 255, p)] as [string, (c: number[]) => number[]]),
];

/** All shades from one colour. A light colour is made darker until white letters on it can be read. */
function paint(color: string, dark: boolean) {
  const style = document.documentElement.style;
  NIGHT.forEach(([key]) => style.removeProperty(key));
  document.documentElement.toggleAttribute('data-own-colour', /^#[0-9a-f]{6}$/i.test(color));
  if (!/^#[0-9a-f]{6}$/i.test(color)) {
    [...LIGHTER, ...DARKER].forEach(([n]) => style.removeProperty(`--brand-${n}`));
    return;
  }
  let main = [1, 3, 5].map((i) => parseInt(color.slice(i, i + 2), 16));
  while (1.05 / (light(main) + 0.05) < 4.5) main = mix(main, 0, 0.06);
  LIGHTER.forEach(([n, part]) => style.setProperty(`--brand-${n}`, mix(main, 255, part).join(' ')));
  DARKER.forEach(([n, part]) => style.setProperty(`--brand-${n}`, mix(main, 0, part).join(' ')));
  if (!dark) return;
  // Letters in the operator's colour stay readable on the dark card
  let bright = main;
  while ((light(mix(bright, 255, 0.42)) + 0.05) / (light(CARD) + 0.05) < 4.5) bright = mix(bright, 255, 0.08);
  NIGHT.forEach(([key, shade]) => style.setProperty(key, shade(key.startsWith('--tx') ? bright : main).join(' ')));
}

/** Kept so that the next page opens in the right colour at once, not blue first */
const KEY = 'acs_brand';
const remembered = (): BrandInfo | null => {
  try {
    return localStorage.getItem('ai_isp_os_token') ? JSON.parse(localStorage.getItem(KEY) || 'null') : null;
  } catch {
    return null;
  }
};

export const BrandProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user, tenant, isLoading } = useAuth();
  const [site, setSite] = useState<BrandInfo | null>(null);
  const [inside, setInside] = useState<BrandInfo | null>(remembered);
  const [ready, setReady] = useState(false);
  const [version, setVersion] = useState(0);
  const slug = user ? tenant?.slug || '' : '';
  const companyId = user && !slug ? (user as any).companyId || '' : '';

  useEffect(() => {
    const changed = () => setVersion((v) => v + 1);
    window.addEventListener('brand:changed', changed);
    return () => window.removeEventListener('brand:changed', changed);
  }, []);
  useEffect(() => {
    void api.get('/public/brand').then((res: any) => setSite(res.brand || null)).finally(() => setReady(true));
  }, [version]);
  useEffect(() => {
    if (isLoading) return;
    if (!slug && !companyId) {
      localStorage.removeItem(KEY);
      return setInside(null);
    }
    let current = true;
    void api.get(`/public/brand?${slug ? `isp=${encodeURIComponent(slug)}` : `company=${encodeURIComponent(companyId)}`}`).then((res: any) => {
      if (!current || !res.success) return;
      setInside(res.brand || null);
      localStorage.setItem(KEY, JSON.stringify(res.brand || null));
    });
    return () => { current = false; };
  }, [slug, companyId, isLoading, version]);

  const brand = inside || site;
  const { theme } = useTheme();
  useEffect(() => paint(brand?.color || '', theme === 'dark'), [brand?.color, theme]);
  useEffect(() => {
    document.title = brand?.name || 'AI ISP OS';
    let icon = document.querySelector<HTMLLinkElement>('link[rel="icon"]');
    if (brand?.logoUrl) {
      if (!icon) document.head.append((icon = Object.assign(document.createElement('link'), { rel: 'icon' })));
      icon.href = brand.logoUrl;
    } else icon?.remove();
  }, [brand?.name, brand?.logoUrl]);

  return <BrandContext.Provider value={{ brand, ownSite: site?.kind || null, siteSlug: site?.slug || '', ready }}>{children}</BrandContext.Provider>;
};

export const BrandMark: React.FC<{ className?: string; fallback?: React.ReactNode }> = ({ className = 'h-8 w-8', fallback }) => {
  const { brand } = useBrand();
  const [broken, setBroken] = useState('');
  if (brand?.logoUrl && broken !== brand.logoUrl) return <img src={brand.logoUrl} alt="" onError={() => setBroken(brand.logoUrl)} className={`${className} rounded-md bg-[#fff] object-contain`} />;
  if (fallback !== undefined) return <>{fallback}</>;
  return <span className={`${className} flex items-center justify-center rounded-lg bg-brand-600 text-white`}><Zap className="h-4 w-4" /></span>;
};
