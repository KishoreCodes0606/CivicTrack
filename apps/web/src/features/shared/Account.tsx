import { BellOff, CheckCheck } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useState } from 'react';
import { Link } from 'react-router';
import { mutate, reset, useAppDispatch, useDb, useUser } from '../../app/store';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { Card } from '../../components/ui/Card';
import { EmptyState } from '../../components/ui/EmptyState';
import { Input, Select } from '../../components/ui/Field';
import { PageHeader } from '../../components/ui/Parts';
import { useAttempt } from '../../components/ui/Toast';
import { cn } from '../../lib/cn';
import { dateTime, home, roleName } from '../../lib/format';

export const Notifications = () => {
  const db = useDb();
  const user = useUser()!;
  const dispatch = useAppDispatch();
  const [unreadOnly, setUnreadOnly] = useState(false);
  const mine = db.notices.filter((n) => n.userId === user.id);
  const shown = mine.filter((n) => !unreadOnly || !n.read).slice(0, 50);
  const read = (id?: string) => dispatch(mutate((d) => { for (const n of d.notices) if (n.userId === user.id && (!id || n.id === id)) n.read = true; }));
  const detail = user.role === 'field_staff' ? '/staff/tasks' : `${home[user.role]}/complaints`;
  return (
    <>
      <PageHeader title="Notifications" description={`${mine.filter((n) => !n.read).length} unread`} action={<>
        <Button variant="secondary" size="sm" aria-pressed={unreadOnly} onClick={() => setUnreadOnly(!unreadOnly)}>{unreadOnly ? 'Show all' : 'Show unread'}</Button>
        <Button variant="secondary" size="sm" onClick={() => read()}><CheckCheck aria-hidden className="size-4" />Mark all read</Button>
      </>} />
      {shown.length === 0 ? <EmptyState icon={BellOff} title="You are up to date" description="New updates on your complaints and tasks appear here." /> : (
        <ul className="flex flex-col gap-2">
          <AnimatePresence initial={false}>
            {shown.map((n) => (
              <motion.li key={n.id} layout exit={{ opacity: 0, x: 40 }}>
                <Card className={cn('flex flex-wrap items-center gap-3', !n.read && 'border-l-4 border-l-teal-600')}>
                  <div className="min-w-0 flex-1">
                    <h3>{n.title}{!n.read && <span className="sr-only"> (unread)</span>}</h3>
                    <p className="text-sm">{n.message}</p><p className="text-xs text-muted">{dateTime(n.at)}</p>
                  </div>
                  {n.complaintId && <Link className="link text-sm" to={`${detail}/${n.complaintId}`} onClick={() => read(n.id)}>Open</Link>}
                  {!n.read && <Button variant="ghost" size="sm" onClick={() => read(n.id)}>Mark read</Button>}
                </Card>
              </motion.li>
            ))}
          </AnimatePresence>
        </ul>
      )}
    </>
  );
};

export const Profile = () => {
  const db = useDb();
  const user = useUser()!;
  const dispatch = useAppDispatch();
  const attempt = useAttempt();
  const [form, setForm] = useState({ name: user.name, phone: user.phone, areaId: user.areaId ?? '' });
  const save = (change: Partial<typeof user>, message: string) => attempt(() => {
    const next = { ...form, ...change };
    if (next.name.trim().length < 2) throw new Error('Enter your full name.');
    if (!/^\d{10}$/.test(next.phone)) throw new Error('Enter a 10-digit phone number.');
    dispatch(mutate((d) => { Object.assign(d.users.find((u) => u.id === user.id)!, form, change); }));
  }, message);
  return (
    <>
      <PageHeader title="My profile" />
      <div className="grid gap-4 lg:grid-cols-2">
        <Card><form className="flex flex-col gap-3" onSubmit={(e) => { e.preventDefault(); save({}, 'Profile saved'); }}>
          <Input label="Full name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
          <Input label="Email" value={user.email} readOnly />
          <Input label="Phone" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
          {user.role === 'citizen' && <Select label="Ward" value={form.areaId} onChange={(e) => setForm({ ...form, areaId: e.target.value })}>{db.areas.filter((a) => a.type === 'ward').map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</Select>}
          <Button type="submit">Save profile</Button>
        </form></Card>
        <Card className="flex flex-col items-start gap-3">
          <h2>Account</h2>
          <p className="text-sm">{roleName[user.role]}</p>
          <Badge tone={user.verified ? 'success' : 'warn'}>{user.verified ? 'Email verified' : 'Email not verified'}</Badge>
          {!user.verified && <Button size="sm" onClick={() => save({ verified: true }, 'Email marked as verified (demo)')}>Verify email (demo)</Button>}
          <p className="text-sm text-muted">Demo users have no password. Real accounts change theirs under My account.</p>
          <Button variant="secondary" size="sm" onClick={() => window.confirm('Reset all demo data? Your changes in this browser will be lost.') && dispatch(reset())}>Reset demo data</Button>
        </Card>
      </div>
    </>
  );
};
