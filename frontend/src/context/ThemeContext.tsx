import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { Moon, Sun } from 'lucide-react';
import { useLanguage } from './LanguageContext.js';

type Theme = 'light' | 'dark';
const KEY = 'acs_theme';
const ThemeContext = createContext<{ theme: Theme; toggle: () => void }>({ theme: 'light', toggle: () => undefined });
export const useTheme = () => useContext(ThemeContext);

/** Light or dark look; public/theme.js puts the remembered one on before the page is drawn */
export const ThemeProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [theme, setTheme] = useState<Theme>(() => (document.documentElement.classList.contains('dark') ? 'dark' : 'light'));
  useEffect(() => { document.documentElement.classList.toggle('dark', theme === 'dark'); }, [theme]);
  // The same choice in every open tab
  useEffect(() => {
    const changed = (e: StorageEvent) => { if (e.key === KEY) setTheme(e.newValue === 'dark' ? 'dark' : 'light'); };
    window.addEventListener('storage', changed);
    return () => window.removeEventListener('storage', changed);
  }, []);
  const toggle = useCallback(() => {
    const next: Theme = theme === 'dark' ? 'light' : 'dark';
    document.documentElement.classList.toggle('dark', next === 'dark');
    try { localStorage.setItem(KEY, next); } catch { /* private window: only until the page is closed */ }
    setTheme(next);
  }, [theme]);
  return <ThemeContext.Provider value={{ theme, toggle }}>{children}</ThemeContext.Provider>;
};

export const ThemeButton: React.FC<{ className?: string }> = ({ className = 'text-slate-600 hover:bg-slate-100 hover:text-slate-900' }) => {
  const { theme, toggle } = useTheme();
  const te = useLanguage().lang === 'te';
  const label = theme === 'dark' ? (te ? 'లైట్ రంగుకి మార్చండి' : 'Switch to light') : te ? 'డార్క్ రంగుకి మార్చండి' : 'Switch to dark';
  const Icon = theme === 'dark' ? Sun : Moon;
  return (
    <button type="button" onClick={toggle} title={label} aria-label={label} className={`rounded-lg p-2 transition-colors ${className}`}>
      <Icon className="h-[18px] w-[18px]" />
    </button>
  );
};
