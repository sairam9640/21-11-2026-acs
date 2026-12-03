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
    ringBg: 'bg-[#EFF6FF] border-[#93C5FD] text-[#2563EB]',
    waveFill: '#DBEAFE',
    waveStroke: '#93C5FD',
    trendUp: 'text-[#10B981]',
  },
  emerald: {
    ringBg: 'bg-[#ECFDF5] border-[#6EE7B7] text-[#10B981]',
    waveFill: '#D1FAE5',
    waveStroke: '#6EE7B7',
    trendUp: 'text-[#10B981]',
  },
  rose: {
    ringBg: 'bg-[#FEF2F2] border-[#FCA5A5] text-[#EF4444]',
    waveFill: '#FEE2E2',
    waveStroke: '#FCA5A5',
    trendUp: 'text-[#10B981]',
  },
  amber: {
    ringBg: 'bg-[#FFFBEB] border-[#FCD34D] text-[#F59E0B]',
    waveFill: '#FEF3C7',
    waveStroke: '#FCD34D',
    trendUp: 'text-[#10B981]',
  },
  purple: {
    ringBg: 'bg-[#F5F3FF] border-[#C4B5FD] text-[#8B5CF6]',
    waveFill: '#EDE9FE',
    waveStroke: '#C4B5FD',
    trendUp: 'text-[#10B981]',
  },
  teal: {
    ringBg: 'bg-[#ECFEFF] border-[#67E8F9] text-[#0891B2]',
    waveFill: '#CFFAFE',
    waveStroke: '#67E8F9',
    trendUp: 'text-[#10B981]',
  },
  slate: {
    ringBg: 'bg-[#F8FAFC] border-[#CBD5E1] text-[#475569]',
    waveFill: '#F1F5F9',
    waveStroke: '#CBD5E1',
    trendUp: 'text-[#10B981]',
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
      className={`relative overflow-hidden bg-white border border-[#E2E8F0] rounded-xl px-4 py-4 shadow-[0_1px_3px_rgba(15,23,42,0.05)] transition-all duration-150 ${
        onClick ? 'cursor-pointer hover:border-[#BFDBFE] hover:shadow-[0_4px_12px_rgba(37,99,235,0.08)]' : ''
      } ${className}`}
    >
      <div className="relative z-10 flex items-center space-x-3.5">
        <div
          className={`w-11 h-11 rounded-full border-2 flex items-center justify-center shrink-0 ${style.ringBg}`}
        >
          <Icon className="w-5 h-5" />
        </div>

        <div className="min-w-0 flex-1">
          <p className="text-xs font-medium text-[#64748B] truncate">{title}</p>
          <div className="mt-0.5 flex items-baseline flex-wrap gap-x-1.5">
            <span className="text-2xl font-bold text-[#0F172A] tracking-tight tabular-nums leading-tight">
              {value}
            </span>
            {percentage && (
              <span className="text-xs font-medium text-[#64748B] tabular-nums">
                ({percentage})
              </span>
            )}
            {trend && (
              <span
                className={`text-xs font-semibold tabular-nums ${
                  trend.isPositive ? 'text-[#10B981]' : 'text-[#EF4444]'
                }`}
              >
                {trend.isPositive ? '↑' : '↓'} {trend.value}
              </span>
            )}
          </div>
          {subtitle && (
            <p className="mt-0.5 text-[11px] text-[#64748B] truncate">{subtitle}</p>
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
