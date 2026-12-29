import { Menu, Route as RouteIcon, X } from 'lucide-react';
import { motion } from 'motion/react';
import { useState } from 'react';
import { Link, NavLink, Outlet, useLocation } from 'react-router';
import { useUser } from '../app/store';
import { ThemeToggle } from '../components/shared/Theme';
import { useAccount } from '../features/account/api';
import { LiveUpdates } from '../features/live/Live';
import { cn } from '../lib/cn';
import { home } from '../lib/format';

const links = [['/about', 'About'], ['/how-it-works', 'How it works'], ['/explore', 'Explore issues'], ['/track', 'Track a complaint']] as const;

export const PublicLayout = () => {
  const [open, setOpen] = useState(false);
  const demo = useUser();
  const { user } = useAccount();
  const { pathname } = useLocation();
  const portal = user?.role === 'citizen' ? (['/my', 'My reports'] as const) : user?.role === 'super_admin' ? (['/manage', 'Manage'] as const) : user?.role === 'dept_admin' ? (['/office', 'Department'] as const) : user?.role === 'field_staff' ? (['/tasks', 'My tasks'] as const) : null;
  return (
    <div className="flex min-h-dvh flex-col">
      {user && <LiveUpdates key={user.id} />}
      <header className="sticky top-0 z-30 border-b border-white/10 bg-civic-900 text-white">
        <div className="mx-auto flex h-16 max-w-6xl items-center gap-4 px-4">
          <Link to="/" className="flex items-center gap-2 font-display text-lg font-bold"><RouteIcon aria-hidden className="size-5 text-signal" />CivicTrack</Link>
          <nav aria-label="Main" className={cn('absolute inset-x-0 top-16 flex-col border-b border-white/10 bg-civic-900 p-3 md:static md:ml-6 md:flex md:flex-row md:border-0 md:p-0', open ? 'flex' : 'hidden')}>
            {links.map(([to, label]) => (
              <NavLink key={to} to={to} onClick={() => setOpen(false)} className={({ isActive }) => cn('flex min-h-11 items-center rounded-control px-3 text-sm', isActive ? 'font-semibold text-signal' : 'hover:bg-white/10')}>{label}</NavLink>
            ))}
            {portal && <Link to={portal[0]} onClick={() => setOpen(false)} className="flex min-h-11 items-center rounded-control px-3 text-sm hover:bg-white/10 sm:hidden">{portal[1]}</Link>}
          </nav>
          <div className="ml-auto flex items-center gap-1">
            <ThemeToggle />
            {demo && <Link to={home[demo.role]} className="hidden min-h-11 items-center whitespace-nowrap rounded-control px-3 text-sm hover:bg-white/10 sm:flex">Demo dashboard</Link>}
            {portal && <Link to={portal[0]} className="hidden min-h-11 sm:flex items-center whitespace-nowrap rounded-control px-3 text-sm hover:bg-white/10">{portal[1]}</Link>}
            <Link to={user ? '/account' : '/login'} className="flex min-h-11 items-center whitespace-nowrap rounded-control bg-white px-4 text-sm font-semibold text-civic-900">{user ? 'My account' : 'Log in'}</Link>
            <button type="button" aria-label="Menu" aria-expanded={open} onClick={() => setOpen(!open)} className="grid size-11 cursor-pointer place-items-center md:hidden">{open ? <X aria-hidden /> : <Menu aria-hidden />}</button>
          </div>
        </div>
      </header>
      <motion.main key={pathname} initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="flex-1"><Outlet /></motion.main>
      <footer className="border-t border-line px-4 py-8 text-sm text-muted">
        <p className="mx-auto max-w-6xl">CivicTrack is an independent prototype. It is not affiliated with any government authority, and the places and people shown are invented.</p>
      </footer>
    </div>
  );
};
