import React from 'react';

export interface CardProps {
  children: React.ReactNode;
  className?: string;
  onClick?: () => void;
}

export const Card: React.FC<CardProps> = ({ children, className = '', onClick }) => (
  <div onClick={onClick} className={`rounded-xl border border-slate-200 bg-white shadow-card ${className}`}>
    {children}
  </div>
);
