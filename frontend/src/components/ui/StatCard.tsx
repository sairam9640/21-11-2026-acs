import React from 'react';
import { LucideIcon } from 'lucide-react';

export interface StatCardProps {
  title: string;
  value: string | number | React.ReactNode;
  subtitle?: string;
  percentage?: string;
  icon: LucideIcon;
  trend?: {
    value: string;
    isPositive: boolean;
  };
  variant?: 'sky' | 'emerald' | 'amber' | 'rose' | 'purple' | 'slate' | 'teal';
  onClick?: () => void;
  gradient?: boolean;
  accentWave?: boolean;
  className?: string;
}

const VARIANT_STYLES = {
  sky: {
    ringBg: 'bg-brand-50 border-brand-300 text-brand-600',
    waveFill: '#DBEAFE',
    waveStroke: '#93C5FD',
    trendUp: 'text-emerald-600',
  },
  emerald: {
    ringBg: 'bg-emerald-50 border-emerald-300 text-emerald-600',
    waveFill: '#D1FAE5',
    waveStroke: '#6EE7B7',
    trendUp: 'text-emerald-600',
  },
  rose: {
    ringBg: 'bg-rose-50 border-rose-300 text-rose-600',
    waveFill: '#FEE2E2',
    waveStroke: '#FCA5A5',
    trendUp: 'text-emerald-600',
  },
  amber: {
    ringBg: 'bg-amber-50 border-[#FCD34D] text-amber-500',
    waveFill: '#FEF3C7',
    waveStroke: '#FCD34D',
    trendUp: 'text-emerald-600',
  },
  purple: {
    ringBg: 'bg-violet-50 border-[#C4B5FD] text-violet-500',
    waveFill: '#EDE9FE',
    waveStroke: '#C4B5FD',
    trendUp: 'text-emerald-600',
  },
  teal: {
    ringBg: 'bg-[#ECFEFF] border-[#67E8F9] text-brand-700',
    waveFill: '#CFFAFE',
    waveStroke: '#67E8F9',
    trendUp: 'text-emerald-600',
  },
  slate: {
    ringBg: 'bg-slate-50 border-slate-300 text-slate-600',
    waveFill: '#F1F5F9',
    waveStroke: '#CBD5E1',
    trendUp: 'text-emerald-600',
  },
};

export const StatCard: React.FC<StatCardProps> = ({
  title,
  value,
  subtitle,
  percentage,
  icon: Icon,
  trend,
  variant = 'sky',
  onClick,
  accentWave = true,
  className = '',
}) => {
  const style = VARIANT_STYLES[variant] || VARIANT_STYLES.sky;

  return (
    <div
      onClick={onClick}
      className={`relative overflow-hidden bg-white border border-slate-200 rounded-xl px-4 py-4 shadow-[0_1px_3px_rgba(15,23,42,0.05)] transition-all duration-150 ${
        onClick ? 'cursor-pointer hover:border-brand-200 hover:shadow-[0_4px_12px_rgba(37,99,235,0.08)]' : ''
      } ${className}`}
    >
      <div className="relative z-10 flex items-center space-x-3.5">
        <div
          className={`w-11 h-11 rounded-full border-2 flex items-center justify-center shrink-0 ${style.ringBg}`}
        >
          <Icon className="w-5 h-5" />
        </div>

        <div className="min-w-0 flex-1">
          <p className="text-xs font-medium text-slate-500 truncate">{title}</p>
          <div className="mt-0.5 flex items-baseline flex-wrap gap-x-1.5">
            <span className="text-2xl font-semibold text-slate-900 tracking-tight tabular-nums leading-tight">
              {value}
            </span>
            {percentage && (
              <span className="text-xs font-medium text-slate-500 tabular-nums">
                ({percentage})
              </span>
            )}
            {trend && (
              <span
                className={`text-xs font-semibold tabular-nums ${
                  trend.isPositive ? 'text-emerald-600' : 'text-rose-600'
                }`}
              >
                {trend.isPositive ? '↑' : '↓'} {trend.value}
              </span>
            )}
          </div>
          {subtitle && (
            <p className="mt-0.5 text-xs text-slate-500 truncate">{subtitle}</p>
          )}
        </div>
      </div>

      {accentWave && (
        <svg
          className="absolute bottom-0 left-0 right-0 w-full h-5 pointer-events-none opacity-45"
          viewBox="0 0 240 24"
          preserveAspectRatio="none"
          aria-hidden="true"
        >
          <path
            d="M0,18 C45,8 85,22 130,13 C175,4 205,19 240,10 L240,24 L0,24 Z"
            fill={style.waveFill}
          />
          <path
            d="M0,18 C45,8 85,22 130,13 C175,4 205,19 240,10"
            fill="none"
            stroke={style.waveStroke}
            strokeWidth="1"
            strokeOpacity="0.45"
          />
        </svg>
      )}
    </div>
  );
};
