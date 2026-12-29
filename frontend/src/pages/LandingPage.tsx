import React from 'react';
import { Link } from 'react-router-dom';
import { Activity, ArrowRight, Building2, Cpu, Radio, ShieldCheck, Users, Wrench } from 'lucide-react';
import { useLanguage } from '../context/LanguageContext.js';
import { ThemeButton, useTheme } from '../context/ThemeContext.js';
import { SpeedtestWidget } from '../components/SpeedtestWidget.js';
import { ProductPreview } from '../components/landing/ProductPreview.js';
import { FibreLight, type FibrePath } from '../components/three/FibreLight.js';
import { Logo } from '../components/layout/Shell.js';

const DEVICES = [
  { name: 'Syrotech 1110WD', model: 'TR-098', notes: 'PPPoE, DHCP, bridge, GPON and EPON VLAN' },
  { name: 'Genexis Platinum-4410', model: 'TR-181', notes: 'VLAN termination, dual-band Wi-Fi, optical readings' },
  { name: 'Huawei EchoLife', model: 'TR-098, X_HW', notes: 'Huawei VLAN extensions, service list, voice' },
  { name: 'ZTE', model: 'TR-098, X_CT-COM', notes: 'China Telecom WAN extensions' },
];

const RIGHT: FibrePath = { path: [[1.06, 0.12], [0.72, 0.02], [0.8, 0.62], [0.42, 0.8]], from: 0.09, to: 0.125, twist: 2.3 };
const ACROSS: FibrePath = { path: [[-0.06, 0.28], [0.29, 1], [0.7, 0.91], [1.05, 0.13]], from: 0.055, to: 0.17, twist: 2.6 };

export const LandingPage: React.FC = () => {
  const { lang, setLang, t } = useLanguage();
  const te = lang === 'te';
  const dark = useTheme().theme === 'dark';

  const portals = [
    { icon: Radio, title: t('portalOperator'), text: t('portalOperatorDesc'), to: '/login', look: 'bg-brand-50 text-brand-700' },
    { icon: Users, title: t('portalSubscriber'), text: t('portalSubscriberDesc'), to: '/customer/login', look: 'bg-emerald-50 text-emerald-700' },
    { icon: Wrench, title: t('portalTech'), text: t('portalTechDesc'), to: '/tech/login', look: 'bg-amber-50 text-amber-700' },
    { icon: Building2, title: t('portalSuperadmin'), text: t('portalSuperadminDesc'), to: '/superadmin/login', look: 'bg-violet-50 text-violet-700' },
  ];
  const features = [
    { icon: Radio, title: t('feat1Title'), text: t('feat1Desc'), look: 'bg-amber-50 text-amber-700' },
    { icon: ShieldCheck, title: t('feat2Title'), text: t('feat2Desc'), look: 'bg-violet-50 text-violet-700' },
    { icon: Activity, title: t('feat3Title'), text: t('feat3Desc'), look: 'bg-brand-50 text-brand-700' },
    { icon: Cpu, title: t('feat4Title'), text: t('feat4Desc'), look: 'bg-emerald-50 text-emerald-700' },
  ];

  return (
    <div className="min-h-screen overflow-x-clip bg-page font-sans text-slate-900 antialiased">
      <header className="sticky top-0 z-40 border-b border-slate-200/70 bg-page/85 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-4 px-4 sm:px-6">
          <Link to="/" className="flex items-center gap-2.5">
            <Logo />
            <span className="whitespace-nowrap font-semibold">AI ISP OS</span>
          </Link>
          <nav className="hidden items-center gap-7 text-sm text-slate-600 md:flex">
            <a href="#portals" className="hover:text-slate-900">{t('navPortals')}</a>
            <a href="#features" className="hover:text-slate-900">{t('navFeatures')}</a>
            <a href="#devices" className="hover:text-slate-900">{te ? 'రూటర్లు' : 'Devices'}</a>
            <a href="#speedtest" className="hover:text-slate-900">{t('navSpeedtest')}</a>
          </nav>
          <div className="flex items-center gap-2 sm:gap-3">
            <button
              type="button"
              onClick={() => setLang(te ? 'en' : 'te')}
              className="rounded-lg px-2.5 py-2 text-sm text-slate-600 hover:bg-slate-100 hover:text-slate-900"
            >
              {te ? 'English' : 'తెలుగు'}
            </button>
            <ThemeButton />
            <Link to="/login" className="whitespace-nowrap rounded-lg bg-brand-600 px-4 py-2 text-sm font-medium text-white hover:bg-brand-700">
              {te ? 'లాగిన్' : 'Sign in'}
            </Link>
          </div>
        </div>
      </header>

      <main>
        <section className={`relative overflow-hidden ${dark ? 'lg:h-[960px]' : 'lg:h-[780px]'}`}>
          <FibreLight bundle={dark ? ACROSS : RIGHT} count={dark ? 480 : 420} strength={dark ? 0.17 : undefined} className="max-lg:opacity-25" />
          <div className={`relative z-10 mx-auto max-w-7xl px-4 pt-14 sm:px-6 lg:pt-20 ${dark ? 'text-center' : ''}`}>
            <h1 className={`text-4xl font-bold sm:text-5xl lg:text-[3.5rem] ${dark ? 'mx-auto max-w-4xl' : 'max-w-xl'} ${te ? 'leading-[1.35] sm:leading-[1.35] lg:leading-[1.35]' : 'leading-tight sm:leading-tight lg:leading-[1.12]'}`}>
              {te ? 'మీ ISP మొత్తాన్ని ఒకే చోట నుంచి నడపండి' : 'Run your whole ISP from one place'}
            </h1>
            <p className={`mt-6 max-w-lg text-lg leading-relaxed text-slate-700 ${dark ? 'mx-auto max-w-2xl' : ''}`}>
              {te
                ? 'కస్టమర్ల రూటర్లు, OLTలు, ఫైబర్ మ్యాప్, బిల్లింగ్, టెక్నీషియన్ల పనులు అన్నీ ఒకే సిస్టమ్‌లో. TR-069, USP, SNMP తో పనిచేస్తుంది.'
                : 'Customer routers, OLTs, fibre maps, billing and field jobs in a single system. Works over TR-069, USP and SNMP.'}
            </p>
            <div className={`mt-8 flex flex-wrap gap-3 ${dark ? 'justify-center' : ''}`}>
              <Link to="/login" className="inline-flex items-center gap-2 rounded-lg bg-brand-600 px-5 py-3 font-medium text-white shadow-card transition hover:bg-brand-700 active:translate-y-px">
                {t('heroCtaOperator')}
                <ArrowRight className="h-4 w-4" />
              </Link>
              <Link to="/customer/login" className="rounded-lg border border-slate-300 bg-white px-5 py-3 font-medium text-slate-800 shadow-card transition hover:bg-slate-50 active:translate-y-px">
                {te ? 'కస్టమర్ లాగిన్' : 'Customer sign in'}
              </Link>
            </div>
          </div>
          <ProductPreview
            className={`relative z-[5] mx-auto mb-12 mt-12 w-[92%] max-w-[1120px] lg:mb-0 ${dark ? '' : 'lg:absolute lg:left-[45%] lg:top-[130px] lg:mt-0 lg:w-[56vw] lg:max-w-[1000px]'}`}
            tilt={dark
              ? 'perspective(1900px) rotateX(calc(16deg - var(--my, 0) * 6deg)) rotateY(calc(var(--mx, 0) * 6deg))'
              : 'perspective(2300px) rotateY(calc(-17deg + var(--mx, 0) * 7deg)) rotateX(calc(6deg - var(--my, 0) * 5deg)) rotateZ(1.2deg)'}
          />
        </section>

        <section id="portals" className="relative z-10 border-y border-slate-200 bg-white">
          <div className="mx-auto max-w-7xl px-4 py-12 sm:px-6">
            <h2 className="text-2xl font-semibold">{t('portalHeading')}</h2>
            <div className="mt-7 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {portals.map(({ icon: Icon, title, text, to, look }) => (
                <Link key={to} to={to} className="group flex flex-col rounded-xl p-5 transition duration-200 hover:-translate-y-1 hover:bg-slate-50 hover:shadow-elevated">
                  <span className={`flex h-11 w-11 items-center justify-center rounded-xl ${look}`}><Icon className="h-5 w-5" /></span>
                  <h3 className="mt-4 text-lg font-semibold">{title}</h3>
                  <p className="mt-1.5 flex-1 text-sm leading-relaxed text-slate-600">{text}</p>
                  <span className="mt-4 inline-flex items-center gap-1.5 text-sm font-medium text-brand-600">
                    {te ? 'తెరవండి' : 'Open'} <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1" />
                  </span>
                </Link>
              ))}
            </div>
          </div>
        </section>

        <section id="features" className="mx-auto grid max-w-7xl gap-10 px-4 py-20 sm:px-6 lg:grid-cols-[1fr_2fr]">
          <h2 className={`text-3xl font-semibold ${te ? 'leading-normal' : 'leading-tight'}`}>{t('featuresHeading')}</h2>
          <div className="grid gap-x-12 gap-y-10 sm:grid-cols-2">
            {features.map(({ icon: Icon, title, text, look }) => (
              <div key={title}>
                <span className={`flex h-11 w-11 items-center justify-center rounded-xl ${look}`}><Icon className="h-5 w-5" /></span>
                <h3 className="mt-4 text-lg font-semibold">{title}</h3>
                <p className="mt-1.5 leading-relaxed text-slate-600">{text}</p>
              </div>
            ))}
          </div>
        </section>

        <section id="devices" className="mx-auto max-w-7xl px-4 pb-20 sm:px-6">
          <h2 className="text-2xl font-semibold">{te ? 'సపోర్ట్ చేసే రూటర్లు' : 'Supported routers'}</h2>
          <div className="mt-6 overflow-x-auto rounded-xl border border-slate-200 bg-white px-6 shadow-card">
            <table className="w-full min-w-[560px] text-left text-sm">
              <thead className="border-b border-slate-200 text-slate-500">
                <tr>
                  <th className="py-3 pr-6 font-medium">{te ? 'రూటర్' : 'Router'}</th>
                  <th className="py-3 pr-6 font-medium">{te ? 'డేటా మోడల్' : 'Data model'}</th>
                  <th className="py-3 font-medium">{te ? 'వివరాలు' : 'What works'}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {DEVICES.map((d) => (
                  <tr key={d.name}>
                    <td className="py-4 pr-6 font-medium">{d.name}</td>
                    <td className="py-4 pr-6 text-slate-600">{d.model}</td>
                    <td className="py-4 text-slate-600">{d.notes}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <section id="speedtest" className="border-t border-slate-200 bg-white">
          <div className="mx-auto max-w-4xl px-4 py-16 sm:px-6">
            <h2 className="text-2xl font-semibold">{t('speedtestHeading')}</h2>
            <p className="mb-8 mt-2 text-slate-600">{t('speedtestSubheading')}</p>
            <SpeedtestWidget />
          </div>
        </section>
      </main>

      <footer className="border-t border-slate-200">
        <div className="mx-auto flex max-w-7xl flex-wrap justify-between gap-3 px-4 py-8 text-sm text-slate-500 sm:px-6">
          <span>AI ISP OS</span>
          <span>© {new Date().getFullYear()}</span>
        </div>
      </footer>
    </div>
  );
};
