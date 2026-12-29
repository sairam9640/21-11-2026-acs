import React, { useEffect, useRef, useState } from 'react';
import { Activity, AlertTriangle, BarChart3, CreditCard, Home, Map as MapIcon, Network, Power, Receipt, Router, Search, Settings, Users } from 'lucide-react';
import { useLanguage } from '../../context/LanguageContext.js';
import { Logo } from '../layout/Shell.js';
import { NetworkLayers, type LayerData } from '../three/NetworkLayers.js';

/** Example numbers for the picture of the program on the home page; nothing here comes from an operator */
const SAMPLE: LayerData = {
  olts: ['1', '2', '3'].map((id) => ({ id, name: `OLT ${id}` })),
  ports: Array.from({ length: 12 }, (_, i) => ({ id: String(i), olt: String(Math.floor(i / 4) + 1), name: `PON ${(i % 4) + 1}`, total: i === 9 ? 17 : [48, 44, 52, 40, 46][i % 5], online: i === 9 ? 0 : [47, 44, 50, 39, 46][i % 5], powerOff: i % 5 === 2 ? 1 : 0 })),
};
const W = 1120, H = 700;

export const ProductPreview: React.FC<{ className?: string; tilt: string }> = ({ className = '', tilt }) => {
  const te = useLanguage().lang === 'te';
  const box = useRef<HTMLDivElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(1);
  useEffect(() => {
    const watch = new ResizeObserver(([e]) => setScale(e.contentRect.width / W));
    if (box.current) watch.observe(box.current);
    // The panel follows the mouse a little
    const still = window.matchMedia('(prefers-reduced-motion: reduce)');
    const move = (e: MouseEvent) => {
      if (still.matches || !panel.current) return;
      panel.current.style.setProperty('--mx', String(e.clientX / window.innerWidth - 0.5));
      panel.current.style.setProperty('--my', String(e.clientY / window.innerHeight - 0.5));
    };
    window.addEventListener('mousemove', move, { passive: true });
    return () => { watch.disconnect(); window.removeEventListener('mousemove', move); };
  }, []);
  const menu = [[Home, 'Home', 'హోమ్'], [Users, 'Customers', 'కస్టమర్లు'], [Router, 'Routers', 'రూటర్లు'], [Network, 'Network', 'నెట్‌వర్క్'], [MapIcon, 'Fibre map', 'ఫైబర్ మ్యాప్'], [AlertTriangle, 'Problems', 'సమస్యలు'], [CreditCard, 'Billing', 'బిల్లింగ్'], [BarChart3, 'Reports', 'రిపోర్టులు'], [Settings, 'Settings', 'సెట్టింగ్స్']] as const;
  const numbers = [['Online routers', 'ఆన్‌లైన్ రూటర్లు', '521', false], ['Offline routers', 'ఆఫ్‌లైన్ రూటర్లు', '27', true], ['Collected this month', 'ఈ నెల వసూలు', '₹2,84,500', false], ['Open jobs', 'మిగిలిన పనులు', '12', false]] as const;
  const issues = [[AlertTriangle, 'Fibre cut: OLT 3, PON 2', 'ఫైబర్ కట్: OLT 3, PON 2', '17 customers offline', '17 కస్టమర్లు ఆఫ్‌లైన్', 'bg-rose-50 text-rose-700'], [Power, 'No power: 2 homes', 'కరెంట్ లేదు: 2 ఇళ్లు', 'OLT 1, PON 3', 'OLT 1, PON 3', 'bg-amber-50 text-amber-700'], [Activity, 'Weak signal: 9 routers', 'తక్కువ సిగ్నల్: 9 రూటర్లు', 'below −27 dBm', '−27 dBm కంటే తక్కువ', 'bg-amber-50 text-amber-700'], [Receipt, '23 plans end soon', '23 ప్లాన్‌లు ముగుస్తున్నాయి', 'in 3 days', '3 రోజుల్లో', 'bg-brand-50 text-brand-700']] as const;
  return (
    <div ref={box} className={className} style={{ aspectRatio: `${W} / ${H}`, minHeight: 0 }}>
      <div style={{ transform: `scale(${scale})`, width: W, height: H, transformOrigin: '0 0' }}>
        <div ref={panel} className="relative flex h-full overflow-hidden rounded-2xl border border-slate-200 bg-page text-left text-sm text-slate-900 shadow-elevated transition-transform duration-500 ease-out" style={{ transform: tilt }}>
          <div className="w-[196px] shrink-0 border-r border-slate-200 bg-white p-3">
            <p className="mb-4 flex items-center gap-2.5 px-1.5 pt-1 text-base font-semibold"><Logo />AI ISP OS</p>
            {menu.map(([Icon, en, t], i) => (
              <p key={en} className={`mb-0.5 flex h-10 items-center gap-3 rounded-lg px-3 ${i ? 'text-slate-600' : 'bg-brand-50 font-medium text-brand-700'}`}><Icon className="h-[18px] w-[18px]" />{te ? t : en}</p>
            ))}
          </div>
          <div className="flex min-w-0 flex-1 flex-col gap-3 p-4">
            <div className="flex items-center gap-3">
              <span className="text-xl font-semibold">{te ? 'మీ నెట్‌వర్క్ ఇప్పుడు' : 'Your network now'}</span>
              <span className="ml-auto flex h-9 w-72 items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 text-slate-500"><Search className="h-4 w-4" />{te ? 'కస్టమర్, రూటర్ వెతకండి' : 'Find a customer or router'}</span>
            </div>
            <div className="flex rounded-xl border border-slate-200 bg-white py-3 shadow-card">
              {numbers.map(([en, t, value, bad], i) => (
                <div key={en} className={`flex-1 px-4 ${i ? 'border-l border-slate-200' : ''}`}><span className="text-xs text-slate-500">{te ? t : en}</span><b className={`block text-2xl font-semibold tabular-nums ${bad ? 'text-rose-600' : ''}`}>{value}</b></div>
              ))}
            </div>
            <div className="flex min-h-0 flex-1 gap-3">
              <div className="relative min-w-0 flex-1 rounded-xl border border-slate-200 bg-white shadow-card">
                <NetworkLayers
                  className="h-full rounded-xl"
                  data={SAMPLE}
                  label={te ? 'నమూనా నెట్‌వర్క్ 3D చిత్రం' : 'Example network in 3D'}
                  names={{ olts: te ? '3 OLTలు' : '3 OLTs', ports: te ? '12 PON పోర్టులు' : '12 PON ports', routers: te ? '548 రూటర్లు' : '548 routers' }}
                  describe={(p) => (p.online ? `OLT ${p.olt}, ${p.name}: ${p.online}/${p.total}` : te ? `ఫైబర్ కట్: ${p.total} ఆఫ్‌లైన్` : `Fibre cut: ${p.total} offline`)}
                />
              </div>
              <div className="w-[272px] shrink-0 rounded-xl border border-slate-200 bg-white p-4 shadow-card">
                <p className="text-base font-semibold">{te ? 'ముందు చూడాల్సినవి' : 'Look at these first'}</p>
                {issues.map(([Icon, en, t, small, smallTe, look]) => (
                  <div key={en} className="mt-3 flex items-center gap-3 border-t border-slate-200 pt-3"><span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg ${look}`}><Icon className="h-[18px] w-[18px]" /></span><span className="min-w-0"><b className="block font-medium">{te ? t : en}</b><span className="text-xs text-slate-500">{te ? smallTe : small}</span></span></div>
                ))}
                <p className="mt-5 text-xs text-slate-500">{te ? 'ఇది నమూనా; నిజమైన అంకెలు కావు' : 'An example, not real numbers'}</p>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
