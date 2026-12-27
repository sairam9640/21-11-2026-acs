import React from 'react';

export interface BadgeProps {
  variant?: 'success' | 'warning' | 'danger' | 'info' | 'neutral' | 'purple';
  children: React.ReactNode;
  className?: string;
  dot?: boolean;
}

const STYLE = {
  success: 'bg-emerald-50 text-emerald-800',
  warning: 'bg-amber-50 text-amber-800',
  danger: 'bg-rose-50 text-rose-800',
  info: 'bg-brand-50 text-brand-700',
  purple: 'bg-violet-50 text-violet-800',
  neutral: 'bg-slate-100 text-slate-700',
};
const DOT = {
  success: 'bg-emerald-500',
  warning: 'bg-amber-500',
  danger: 'bg-rose-500',
  info: 'bg-brand-500',
  purple: 'bg-violet-500',
  neutral: 'bg-slate-400',
};

export const Badge: React.FC<BadgeProps> = ({ variant = 'neutral', children, className = '', dot = false }) => (
  <span className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-md px-2 py-0.5 text-xs font-medium ${STYLE[variant]} ${className}`}>
    {dot && <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${DOT[variant]}`} />}
    <span>{children}</span>
  </span>
);
