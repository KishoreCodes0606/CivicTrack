import { Bell, LogOut, Menu, Route as RouteIcon, X, type LucideIcon } from 'lucide-react';
import { motion } from 'motion/react';
import { useState } from 'react';
import { Link, Navigate, NavLink, Outlet, useLocation, useNavigate } from 'react-router';
import type { Role } from '@civictrack/shared';
import { signIn, useAppDispatch, useDb, useUser } from '../app/store';
import { CommandPalette } from '../components/shared/CommandPalette';
import { ThemeToggle } from '../components/shared/Theme';
import { cn } from '../lib/cn';
import { home, roleName } from '../lib/format';

export type NavItem = { label: string; to: string; icon: LucideIcon; end?: boolean };

/** Signed-in frame. Guards the portal: each role only reaches its own. */
export const AppShell = ({ role, nav }: { role: Role; nav: NavItem[] }) => {
  const [open, setOpen] = useState(false);
  const user = useUser();
  const db = useDb();
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const dispatch = useAppDispatch();

  if (!user) return <Navigate to="/login" replace state={{ from: pathname }} />;
  if (user.role !== role) return <Navigate to={home[user.role]} replace />;

  const base = home[role];
  const unread = db.notices.filter((n) => n.userId === user.id && !n.read).length;
  const tabs = nav.slice(0, 4);

  return (
    <div className="min-h-dvh lg:grid lg:grid-cols-[16rem_minmax(0,1fr)]">
      <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:z-50 focus:bg-surface focus:p-3">Skip to content</a>
      <aside className="bg-civic-900 text-white lg:sticky lg:top-0 lg:flex lg:h-dvh lg:flex-col lg:overflow-y-auto">
        <div className="flex h-16 shrink-0 items-center justify-between px-4">
          <Link to="/" className="flex items-center gap-2 font-display text-lg font-bold"><RouteIcon aria-hidden className="size-5 text-signal" />CivicTrack</Link>
          <button type="button" className="grid size-11 cursor-pointer place-items-center lg:hidden" aria-label="Menu" aria-expanded={open} aria-controls="main-nav" onClick={() => setOpen(!open)}>
            {open ? <X aria-hidden /> : <Menu aria-hidden />}
          </button>
        </div>
        <nav id="main-nav" aria-label="Main" className={cn('px-3 pb-3 lg:block lg:flex-1', !open && 'hidden')}>
          {nav.map(({ label, to, icon: Icon, end }) => (
            <NavLink key={to} to={to} end={end} onClick={() => setOpen(false)}
              className={({ isActive }) => cn('relative flex min-h-11 items-center gap-3 rounded-control px-3 text-sm', isActive ? 'font-semibold' : 'text-civic-100 hover:bg-white/10')}>
              {({ isActive }) => (<>
                {isActive && <motion.span layoutId="nav-active" className="absolute inset-0 rounded-control bg-white/15" />}
                <Icon aria-hidden className={cn('relative size-4', isActive && 'text-signal')} /><span className="relative">{label}</span>
              </>)}
            </NavLink>
          ))}
        </nav>
        <div className={cn('border-t border-white/15 p-3 lg:block', !open && 'hidden')}>
          <p className="px-3 text-sm font-semibold">{user.name}</p>
          <p className="px-3 text-xs text-civic-100">{roleName[role]}</p>
          <button type="button" onClick={() => { dispatch(signIn(null)); navigate('/'); }} className="mt-2 flex min-h-11 w-full cursor-pointer items-center gap-3 rounded-control px-3 text-sm hover:bg-white/10"><LogOut aria-hidden className="size-4" />Log out</button>
        </div>
      </aside>
      <div className="min-w-0">
        <header className="sticky top-0 z-30 flex h-16 items-center justify-between gap-2 border-b border-line bg-surface/90 px-4 backdrop-blur sm:px-8">
          <CommandPalette nav={nav} base={base} />
          <div className="flex items-center gap-1">
            <span className="rounded-full bg-warn-50 px-2.5 py-1 text-xs font-medium text-warn-700">Demo data</span>
            <ThemeToggle />
            <Link to={`${base}/notifications`} aria-label={`Notifications, ${unread} unread`} className="relative grid size-11 place-items-center rounded-control hover:bg-tint">
              <Bell aria-hidden className="size-5" />
              {unread > 0 && <span aria-hidden className="absolute right-1 top-1 min-w-4 rounded-full bg-danger-700 px-1 text-center text-[10px] font-bold text-surface">{unread > 9 ? '9+' : unread}</span>}
            </Link>
          </div>
        </header>
        <main id="main" className="mx-auto w-full max-w-6xl px-4 pb-24 pt-6 sm:px-8 lg:pb-10">
          <motion.div key={pathname} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.25 }}><Outlet /></motion.div>
        </main>
      </div>
      {(role === 'citizen' || role === 'field_staff') && (
        <nav aria-label="Quick" className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-4 border-t border-line bg-surface lg:hidden">
          {tabs.map(({ label, to, icon: Icon, end }) => (
            <NavLink key={to} to={to} end={end} className={({ isActive }) => cn('flex min-h-14 flex-col items-center justify-center gap-1 text-[11px]', isActive ? 'font-semibold text-accent' : 'text-muted')}>
              <Icon aria-hidden className="size-5" />{label}
            </NavLink>
          ))}
        </nav>
      )}
    </div>
  );
};
