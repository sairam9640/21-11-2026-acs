import React from 'react';
import { ArrowDown, ArrowUp, LucideIcon } from 'lucide-react';

export interface StatCardProps {
  title: string;
  value: string | number | React.ReactNode;
  subtitle?: string;
  percentage?: string;
  icon: LucideIcon;
  trend?: { value: string; isPositive: boolean };
  variant?: 'sky' | 'emerald' | 'amber' | 'rose' | 'purple' | 'slate' | 'teal';
  onClick?: () => void;
  gradient?: boolean;
  accentWave?: boolean;
  className?: string;
}

const ICON = {
  sky: 'bg-brand-50 text-brand-600',
  teal: 'bg-brand-50 text-brand-600',
  emerald: 'bg-emerald-50 text-emerald-600',
  rose: 'bg-rose-50 text-rose-600',
  amber: 'bg-amber-50 text-amber-600',
  purple: 'bg-violet-50 text-violet-600',
  slate: 'bg-slate-100 text-slate-500',
};

export const StatCard: React.FC<StatCardProps> = ({ title, value, subtitle, percentage, icon: Icon, trend, variant = 'sky', onClick, className = '' }) => {
  const body = (
    <>
      <span className="flex items-center gap-2 text-sm text-slate-600">
        <span className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg ${ICON[variant] || ICON.sky}`}><Icon className="h-4 w-4" /></span>
        <span className="truncate">{title}</span>
      </span>
      <span className="mt-2 flex flex-wrap items-baseline gap-x-2">
        <span className="text-2xl font-semibold tabular-nums text-slate-900">{value}</span>
        {percentage && <span className="text-sm tabular-nums text-slate-500">{percentage}</span>}
        {trend && (
          <span className={`inline-flex items-center text-xs font-medium tabular-nums ${trend.isPositive ? 'text-emerald-700' : 'text-rose-700'}`}>
            {trend.isPositive ? <ArrowUp className="h-3.5 w-3.5" /> : <ArrowDown className="h-3.5 w-3.5" />}
            {trend.value}
          </span>
        )}
      </span>
      {subtitle && <span className="mt-0.5 block text-xs text-slate-500">{subtitle}</span>}
    </>
  );
  const box = `block w-full rounded-xl border border-slate-200 bg-white px-4 py-3.5 text-left shadow-card ${className}`;
  return onClick ? (
    <button type="button" onClick={onClick} className={`${box} transition duration-200 hover:-translate-y-0.5 hover:border-brand-400 hover:shadow-elevated`}>
      {body}
    </button>
  ) : (
    <div className={box}>{body}</div>
  );
};
