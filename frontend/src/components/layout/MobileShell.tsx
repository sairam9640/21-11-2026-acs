import React from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { Wrench, MapPin, Activity, Home, Wifi, Smartphone, HelpCircle, CreditCard, LogOut } from 'lucide-react';
import { useAuth } from '../../context/AuthContext.js';

export interface MobileShellProps {
  children: React.ReactNode;
  portalType: 'technician' | 'customer';
  title: string;
}

export const MobileShell: React.FC<MobileShellProps> = ({
  children,
  portalType,
  title,
}) => {
  const location = useLocation();
  const navigate = useNavigate();
  const { user, tenant, logout } = useAuth();

  const handleLogout = () => {
    logout();
    navigate(portalType === 'technician' ? '/tech/login' : '/customer/login');
  };

  const techTabs = [
    { label: 'Work Orders', path: '/tech/jobs', icon: Wrench },
    { label: 'Diagnostics', path: '/tech/diagnostics', icon: Activity },
    { label: 'Map / Route', path: '/operator/gis', icon: MapPin },
  ];

  const customerTabs = [
    { label: 'Home', path: '/customer/home', icon: Home },
    { label: 'Wi-Fi', path: '/customer/wifi', icon: Wifi },
    { label: 'Devices', path: '/customer/devices', icon: Smartphone },
    { label: 'Billing', path: '/customer/billing', icon: CreditCard },
    { label: 'Support', path: '/customer/support', icon: HelpCircle },
  ];

  const tabs = portalType === 'technician' ? techTabs : customerTabs;

  return (
    <div className="flex flex-col min-h-screen bg-slate-50 text-slate-900 max-w-md mx-auto border-x border-slate-200 shadow-sm font-sans">
      {/* Mobile Top App Bar */}
      <header className="sticky top-0 z-30 bg-white border-b border-slate-200 px-4 py-3 flex items-center justify-between">
        <div className="flex items-center space-x-2">
          <div
            className={`w-7 h-7 rounded-lg flex items-center justify-center font-semibold text-xs text-white shadow-xs ${
              portalType === 'technician' ? 'bg-amber-500' : 'bg-brand-600'
            }`}
          >
            {portalType === 'technician' ? 'TECH' : 'ISP'}
          </div>
          <div>
            <h1 className="text-sm font-semibold text-slate-900">{title}</h1>
            <p className="text-[11px] text-slate-500">
              {portalType === 'technician'
                ? `Technician: ${user?.fullName || 'Field Tech'} (${tenant?.displayName || 'ISP'})`
                : `Subscriber: ${user?.fullName || 'Customer'} (${tenant?.displayName || 'ISP'})`}
            </p>
          </div>
        </div>
        <div className="flex items-center space-x-2">
          <button
            onClick={handleLogout}
            className="p-1.5 text-slate-500 hover:text-rose-600 hover:bg-slate-100 rounded-lg transition"
            title="Sign Out"
          >
            <LogOut className="w-4 h-4" />
          </button>
        </div>
      </header>

      {/* Main Screen Content */}
      <main className="flex-1 p-4 pb-20 overflow-y-auto space-y-4 bg-slate-50">{children}</main>

      {/* Bottom Navigation Bar */}
      <nav className="fixed bottom-0 left-0 right-0 max-w-md mx-auto bg-white/95 backdrop-blur-md border-t border-slate-200 flex items-center justify-around py-2 z-40">
        {tabs.map((tab) => {
          const Icon = tab.icon;
          const isActive = location.pathname === tab.path;
          return (
            <Link
              key={tab.path}
              to={tab.path}
              className={`flex flex-col items-center justify-center py-1 px-3 rounded-lg transition ${
                isActive
                  ? portalType === 'technician'
                    ? 'text-amber-600 font-semibold'
                    : 'text-brand-600 font-semibold'
                  : 'text-slate-500 hover:text-slate-900'
              }`}
            >
              <Icon
                className={`w-5 h-5 ${
                  isActive
                    ? portalType === 'technician'
                      ? 'text-amber-600 stroke-[2.5]'
                      : 'text-brand-600 stroke-[2.5]'
                    : 'text-slate-500'
                }`}
              />
              <span className="text-[11px] mt-1">{tab.label}</span>
            </Link>
          );
        })}
      </nav>
    </div>
  );
};
