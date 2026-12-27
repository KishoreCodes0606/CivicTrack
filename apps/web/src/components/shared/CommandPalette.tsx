import { FileText, Search } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router';
import { useDb, useUser } from '../../app/store';
import { visibleTo } from '../../domain/rules';
import type { NavItem } from '../../layouts/AppShell';
import { Modal } from '../ui/Modal';

/** Ctrl or Cmd + K: jump to any page or complaint you are allowed to see. */
export const CommandPalette = ({ nav, base }: { nav: NavItem[]; base: string }) => {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const db = useDb();
  const user = useUser();
  const navigate = useNavigate();

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); setQuery(''); setOpen((o) => !o); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const q = query.trim().toLowerCase();
  const detail = base === '/staff' ? `${base}/tasks` : `${base}/complaints`;
  const results = [
    ...nav.filter((n) => n.label.toLowerCase().includes(q)).map((n) => ({ to: n.to, label: n.label, Icon: n.icon })),
    ...(q && user ? visibleTo(db, user).filter((c) => `${c.id} ${c.title}`.toLowerCase().includes(q)).slice(0, 6).map((c) => ({ to: `${detail}/${c.id}`, label: `${c.id}  ${c.title}`, Icon: FileText })) : []),
  ];
  const go = (to: string) => { setOpen(false); navigate(to); };

  return (
    <>
      <button type="button" onClick={() => { setQuery(''); setOpen(true); }}
        className="flex min-h-11 cursor-pointer items-center gap-2 rounded-control border border-line px-3 text-sm text-muted sm:w-72">
        <Search aria-hidden className="size-4" /><span className="hidden flex-1 truncate text-left sm:block">Search pages and complaints</span>
        <kbd className="hidden text-xs sm:block">Ctrl K</kbd><span className="sr-only sm:hidden">Search</span>
      </button>
      <Modal open={open} title="Search" onClose={() => setOpen(false)}>
        <form onSubmit={(e) => { e.preventDefault(); if (results[0]) go(results[0].to); }}>
          <input autoFocus aria-label="Search pages and complaints" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Page, complaint ID or title"
            className="min-h-11 w-full rounded-control border border-line bg-surface px-3" />
        </form>
        <ul className="mt-3 max-h-72 overflow-y-auto">
          {results.map(({ to, label, Icon }) => (
            <li key={to}><button type="button" onClick={() => go(to)} className="flex min-h-11 w-full cursor-pointer items-center gap-3 rounded-control px-3 text-left text-sm hover:bg-tint"><Icon aria-hidden className="size-4 shrink-0 text-teal-600" />{label}</button></li>
          ))}
          {results.length === 0 && <li className="p-3 text-sm text-muted">Nothing matches “{query}”.</li>}
        </ul>
      </Modal>
    </>
  );
};
