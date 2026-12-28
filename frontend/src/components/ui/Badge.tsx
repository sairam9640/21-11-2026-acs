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

/** The state words that come from the server, for the Telugu screens */
const STATE_WORDS: Record<string, string> = {
  active: 'పనిచేస్తోంది', 'not active': 'పనిచేయట్లేదు', 'waiting for installation': 'ఇన్‌స్టాలేషన్ మిగిలి ఉంది', left: 'మానేశారు', 'not known': 'తెలియదు', suspended: 'ఆపారు', cancelled: 'రద్దు అయింది', pending: 'మిగిలి ఉంది', 'pending installation': 'ఇన్‌స్టాలేషన్ మిగిలి ఉంది', expired: 'గడువు ముగిసింది',
  online: 'ఆన్‌లైన్', offline: 'ఆఫ్‌లైన్', open: 'ఇంకా ఉంది', new: 'కొత్తది', assigned: 'ఇచ్చారు', accepted: 'ఒప్పుకున్నారు', 'on the way': 'దారిలో ఉన్నారు', 'in progress': 'జరుగుతోంది', working: 'జరుగుతోంది', 'not started': 'మొదలవలేదు',
  resolved: 'బాగైంది', fixed: 'బాగైంది', closed: 'ముగిసింది', completed: 'అయిపోయింది', done: 'అయిపోయింది',
  paid: 'కట్టారు', due: 'కట్టాలి', unpaid: 'కట్టలేదు', overdue: 'గడువు దాటింది', success: 'అయింది', failed: 'కాలేదు', connected: 'కనెక్ట్ అయింది', disconnected: 'కనెక్ట్ కాలేదు',
};
const say = (children: React.ReactNode): React.ReactNode =>
  typeof children === 'string' && localStorage.getItem('acs_lang') === 'te' ? STATE_WORDS[children.toLowerCase().replace(/_/g, ' ')] ?? children : children;

export const Badge: React.FC<BadgeProps> = ({ variant = 'neutral', children, className = '', dot = false }) => (
  <span className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-md px-2 py-0.5 text-xs font-medium ${STYLE[variant]} ${className}`}>
    {dot && <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${DOT[variant]}`} />}
    <span>{say(children)}</span>
  </span>
);
