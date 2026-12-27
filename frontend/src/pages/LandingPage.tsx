import React from 'react';
import { Link } from 'react-router-dom';
import { Activity, ArrowRight, Building2, Cpu, Radio, ShieldCheck, Users, Wrench, Zap } from 'lucide-react';
import { useLanguage } from '../context/LanguageContext.js';
import { SpeedtestWidget } from '../components/SpeedtestWidget.js';

const DEVICES = [
  { name: 'Syrotech 1110WD', model: 'TR-098', notes: 'PPPoE, DHCP, bridge, GPON and EPON VLAN' },
  { name: 'Genexis Platinum-4410', model: 'TR-181', notes: 'VLAN termination, dual-band Wi-Fi, optical readings' },
  { name: 'Huawei EchoLife', model: 'TR-098, X_HW', notes: 'Huawei VLAN extensions, service list, voice' },
  { name: 'ZTE', model: 'TR-098, X_CT-COM', notes: 'China Telecom WAN extensions' },
];

export const LandingPage: React.FC = () => {
  const { lang, setLang, t } = useLanguage();
  const te = lang === 'te';

  const portals = [
    { icon: Radio, title: t('portalOperator'), text: t('portalOperatorDesc'), to: '/login' },
    { icon: Users, title: t('portalSubscriber'), text: t('portalSubscriberDesc'), to: '/customer/login' },
    { icon: Wrench, title: t('portalTech'), text: t('portalTechDesc'), to: '/tech/login' },
    { icon: Building2, title: t('portalSuperadmin'), text: t('portalSuperadminDesc'), to: '/superadmin/login' },
  ];
  const features = [
    { icon: Radio, title: t('feat1Title'), text: t('feat1Desc') },
    { icon: ShieldCheck, title: t('feat2Title'), text: t('feat2Desc') },
    { icon: Activity, title: t('feat3Title'), text: t('feat3Desc') },
    { icon: Cpu, title: t('feat4Title'), text: t('feat4Desc') },
  ];

  return (
    <div className="min-h-screen bg-white font-sans text-slate-900 antialiased">
      <header className="sticky top-0 z-40 border-b border-slate-200 bg-white">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-4 sm:px-6">
          <Link to="/" className="flex items-center gap-2.5">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-brand-600 text-white">
              <Zap className="h-4 w-4" />
            </span>
            <span className="whitespace-nowrap font-semibold">AI ISP OS</span>
          </Link>
          <nav className="hidden items-center gap-7 text-sm text-slate-600 md:flex">
            <a href="#portals" className="hover:text-slate-900">{t('navPortals')}</a>
            <a href="#features" className="hover:text-slate-900">{t('navFeatures')}</a>
            <a href="#devices" className="hover:text-slate-900">{te ? 'రౌటర్లు' : 'Devices'}</a>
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
            <Link to="/login" className="whitespace-nowrap rounded-lg bg-brand-600 px-4 py-2 text-sm font-medium text-white hover:bg-brand-700">
              {te ? 'లాగిన్' : 'Sign in'}
            </Link>
          </div>
        </div>
      </header>

      <main>
        <section className="mx-auto max-w-6xl px-4 pb-16 pt-16 sm:px-6 sm:pb-20 sm:pt-24">
          <h1 className={`max-w-3xl text-4xl font-semibold sm:text-5xl ${te ? 'leading-[1.35]' : 'leading-tight tracking-tight'}`}>
            {te ? 'మీ ISP మొత్తాన్ని ఒకే చోట నుంచి నడపండి' : 'Run your whole ISP from one place'}
          </h1>
          <p className="mt-6 max-w-2xl text-lg leading-relaxed text-slate-600">
            {te
              ? 'కస్టమర్ల రౌటర్లు, OLTలు, ఫైబర్ మ్యాప్, బిల్లింగ్, టెక్నీషియన్ల పనులు అన్నీ ఒకే సిస్టమ్‌లో. TR-069, USP, SNMP తో పనిచేస్తుంది.'
              : 'Customer routers, OLTs, fibre maps, billing and field jobs in a single system. Works over TR-069, USP and SNMP.'}
          </p>
          <div className="mt-8 flex flex-wrap gap-3">
            <Link to="/login" className="inline-flex items-center gap-2 rounded-lg bg-brand-600 px-5 py-3 font-medium text-white hover:bg-brand-700">
              {t('heroCtaOperator')}
              <ArrowRight className="h-4 w-4" />
            </Link>
            <Link to="/customer/login" className="rounded-lg border border-slate-300 px-5 py-3 font-medium text-slate-800 hover:bg-slate-50">
              {te ? 'కస్టమర్ లాగిన్' : 'Customer sign in'}
            </Link>
          </div>
        </section>

        <section id="portals" className="border-y border-slate-200 bg-slate-50">
          <div className="mx-auto max-w-6xl px-4 py-14 sm:px-6">
            <h2 className="text-2xl font-semibold">{t('portalHeading')}</h2>
            <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {portals.map(({ icon: Icon, title, text, to }) => (
                <Link key={to} to={to} className="group flex flex-col rounded-xl border border-slate-200 bg-white p-5 hover:border-brand-600">
                  <Icon className="h-5 w-5 text-brand-600" />
                  <h3 className="mt-4 font-semibold">{title}</h3>
                  <p className="mt-2 flex-1 text-sm leading-relaxed text-slate-600">{text}</p>
                  <span className="mt-5 inline-flex items-center gap-1.5 text-sm font-medium text-brand-600">
                    {te ? 'తెరవండి' : 'Open'} <ArrowRight className="h-4 w-4" />
                  </span>
                </Link>
              ))}
            </div>
          </div>
        </section>

        <section id="features" className="mx-auto max-w-6xl px-4 py-16 sm:px-6">
          <h2 className="text-2xl font-semibold">{t('featuresHeading')}</h2>
          <div className="mt-8 grid gap-x-12 gap-y-9 sm:grid-cols-2">
            {features.map(({ icon: Icon, title, text }) => (
              <div key={title} className="flex gap-4">
                <Icon className="mt-0.5 h-5 w-5 shrink-0 text-brand-600" />
                <div>
                  <h3 className="font-semibold">{title}</h3>
                  <p className="mt-1.5 text-sm leading-relaxed text-slate-600">{text}</p>
                </div>
              </div>
            ))}
          </div>
        </section>

        <section id="devices" className="mx-auto max-w-6xl px-4 pb-16 sm:px-6">
          <h2 className="text-2xl font-semibold">{te ? 'సపోర్ట్ చేసే రౌటర్లు' : 'Supported routers'}</h2>
          <div className="mt-6 overflow-x-auto">
            <table className="w-full min-w-[560px] text-left text-sm">
              <thead className="border-b border-slate-300 text-slate-500">
                <tr>
                  <th className="py-3 pr-6 font-medium">{te ? 'రౌటర్' : 'Router'}</th>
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

        <section id="speedtest" className="border-t border-slate-200 bg-slate-50">
          <div className="mx-auto max-w-4xl px-4 py-16 sm:px-6">
            <h2 className="text-2xl font-semibold">{t('speedtestHeading')}</h2>
            <p className="mb-8 mt-2 text-slate-600">{t('speedtestSubheading')}</p>
            <SpeedtestWidget />
          </div>
        </section>
      </main>

      <footer className="border-t border-slate-200">
        <div className="mx-auto flex max-w-6xl flex-wrap justify-between gap-3 px-4 py-8 text-sm text-slate-500 sm:px-6">
          <span>AI ISP OS</span>
          <span>© {new Date().getFullYear()}</span>
        </div>
      </footer>
    </div>
  );
};
