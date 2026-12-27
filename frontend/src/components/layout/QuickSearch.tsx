import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { FileText, Router, Search, User } from 'lucide-react';
import { api } from '../../services/api.js';
import type { Lang, NavPage } from '../../config/navigation.js';

interface Hit {
  key: string;
  title: string;
  detail?: string;
  path: string;
  icon: React.ComponentType<{ className?: string }>;
}

const TEXT = {
  en: { hint: 'Find a customer, router or page', none: 'Nothing found', customers: 'Customers', routers: 'Routers', pages: 'Pages' },
  te: { hint: 'కస్టమర్, రూటర్ లేదా పేజీ వెతకండి', none: 'ఏమీ దొరకలేదు', customers: 'కస్టమర్లు', routers: 'రూటర్లు', pages: 'పేజీలు' },
};

/** One box that finds a customer (name, phone, PPPoE, account), a router (serial, MAC) or a page. */
export const QuickSearch: React.FC<{ open: boolean; onClose: () => void; pages: NavPage[]; lang: Lang; canCustomers: boolean; canRouters: boolean }> = ({
  open,
  onClose,
  pages,
  lang,
  canCustomers,
  canRouters,
}) => {
  const t = TEXT[lang];
  const navigate = useNavigate();
  const [query, setQuery] = useState('');
  const [found, setFound] = useState<{ customers: Hit[]; routers: Hit[] }>({ customers: [], routers: [] });
  const [active, setActive] = useState(0);
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    setQuery('');
    setFound({ customers: [], routers: [] });
    setActive(0);
    window.setTimeout(() => input.current?.focus(), 0);
  }, [open]);

  useEffect(() => {
    const q = query.trim();
    if (!open || q.length < 2) {
      setFound({ customers: [], routers: [] });
      return;
    }
    let old = false;
    const timer = window.setTimeout(async () => {
      const [c, d]: any[] = await Promise.all([
        canCustomers ? api.getCustomers({ search: q }).catch(() => null) : null,
        canRouters ? api.getDevices({ search: q }).catch(() => null) : null,
      ]);
      if (old) return;
      setFound({
        customers: (c?.customers || []).slice(0, 5).map((x: any) => ({
          key: `c${x._id}`, title: x.fullName, detail: [x.phone, x.accountNumber].filter(Boolean).join(' · '), path: `/operator/customers/${x._id}`, icon: User,
        })),
        routers: (d?.devices || []).slice(0, 5).map((x: any) => ({
          key: `d${x._id}`, title: x.serialNumber, detail: [x.modelName, x.customerId?.fullName].filter(Boolean).join(' · '), path: `/operator/devices/${x._id}`, icon: Router,
        })),
      });
      setActive(0);
    }, 250);
    return () => {
      old = true;
      window.clearTimeout(timer);
    };
  }, [query, open, canCustomers, canRouters]);

  const pageHits = useMemo<Hit[]>(() => {
    const q = query.trim().toLowerCase();
    return pages
      .filter((p) => !q || p.label.en.toLowerCase().includes(q) || p.label.te.includes(q))
      .slice(0, q ? 6 : 8)
      .map((p) => ({ key: p.path, title: p.label[lang], path: p.path, icon: FileText }));
  }, [pages, query, lang]);

  if (!open) return null;
  const sections: Array<[string, Hit[]]> = [[t.customers, found.customers], [t.routers, found.routers], [t.pages, pageHits]];
  const all = sections.flatMap(([, hits]) => hits);
  const go = (hit?: Hit) => {
    if (!hit) return;
    onClose();
    navigate(hit.path);
  };

  return (
    <div className="fixed inset-0 z-[60] flex justify-center bg-ink-950/40 p-4 pt-[12vh]" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div role="dialog" aria-label={t.hint} className="h-fit w-full max-w-xl overflow-hidden rounded-2xl bg-white shadow-elevated">
        <div className="flex items-center gap-3 border-b border-slate-200 px-4">
          <Search className="h-4 w-4 shrink-0 text-slate-400" />
          <input
            ref={input}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Escape') onClose();
              if (e.key === 'Enter') go(all[active]);
              if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
                e.preventDefault();
                setActive((i) => Math.max(0, Math.min(all.length - 1, i + (e.key === 'ArrowDown' ? 1 : -1))));
              }
            }}
            placeholder={t.hint}
            aria-label={t.hint}
            className="w-full bg-transparent py-4 text-base text-slate-900 outline-none placeholder:text-slate-400 focus-visible:outline-none"
          />
        </div>
        <div className="max-h-[52vh] overflow-y-auto p-2">
          {all.length === 0 && <p className="px-3 py-6 text-center text-sm text-slate-500">{t.none}</p>}
          {sections.map(([title, hits]) =>
            hits.length === 0 ? null : (
              <div key={title} className="mb-1">
                <p className="px-3 pb-1 pt-2 text-xs text-slate-500">{title}</p>
                {hits.map((hit) => {
                  const index = all.indexOf(hit);
                  return (
                    <button
                      key={hit.key}
                      type="button"
                      onClick={() => go(hit)}
                      onMouseEnter={() => setActive(index)}
                      className={`flex w-full items-center gap-3 rounded-lg px-3 py-2 text-left ${index === active ? 'bg-brand-50' : ''}`}
                    >
                      <hit.icon className="h-4 w-4 shrink-0 text-slate-400" />
                      <span className="min-w-0 flex-1 truncate text-sm font-medium text-slate-900">{hit.title}</span>
                      {hit.detail && <span className="truncate text-xs text-slate-500">{hit.detail}</span>}
                    </button>
                  );
                })}
              </div>
            )
          )}
        </div>
      </div>
    </div>
  );
};
