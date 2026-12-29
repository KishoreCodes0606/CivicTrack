import { Unread } from '../live/Live';
import { PRIORITIES, settingsSchema, type SystemSettingsValues } from '@civictrack/shared';
import { Building2, ClipboardList, Map, Tags, Users } from 'lucide-react';
import { useState } from 'react';
import { Navigate, NavLink, Outlet } from 'react-router';
import { Button } from '../../components/ui/Button';
import { Card } from '../../components/ui/Card';
import { Input } from '../../components/ui/Field';
import { PageHeader, Pagination, Stats } from '../../components/ui/Parts';
import { Spinner } from '../../components/ui/Spinner';
import { cn } from '../../lib/cn';
import { dateTime } from '../../lib/format';
import { useAccount } from '../account/api';
import { FormError } from '../account/Frame';
import { useGetAuditQuery, useGetOverviewQuery, useGetSettingsQuery, useSaveSettingsMutation } from './api';
import { words } from './fields';

const tabs = [['', 'Overview'], ['/complaints', 'Complaints'], ['/map', 'Map'], ['/analytics', 'Analytics'], ['/escalations', 'Escalations'], ['/users', 'Users'], ['/departments', 'Departments'], ['/categories', 'Categories'], ['/areas', 'Areas'], ['/settings', 'Settings'], ['/audit', 'Audit log'], ['/notifications', 'Notifications']] as const;

/** Real Super Admin accounts only. The server checks the same on every request. */
export const ManageLayout = () => {
  const { user, loading } = useAccount();
  if (loading) return <div className="grid place-items-center py-16"><Spinner /></div>;
  if (!user) return <Navigate to="/login" replace />;
  if (user.role !== 'super_admin') return <Navigate to="/account" replace />;
  return (
    <div className="mx-auto max-w-6xl px-4 py-6">
      <nav aria-label="Administration" className="mb-6 relative flex gap-1 overflow-x-auto border-b border-line">
        {tabs.map(([path, label]) => (
          <NavLink key={path} to={`/manage${path}`} end={!path} className={({ isActive }) => cn('flex min-h-11 items-center whitespace-nowrap border-b-2 px-3 text-sm', isActive ? 'border-teal-600 font-semibold' : 'border-transparent text-muted')}>{label}{label === 'Notifications' && <Unread />}</NavLink>
        ))}
      </nav>
      <Outlet />
    </div>
  );
};

export const ManageOverview = () => {
  const { data, error } = useGetOverviewQuery();
  return (
    <>
      <PageHeader title="Administration" />
      <FormError error={error} />
      {!data ? !error && <Spinner /> : <Stats items={[
        { label: 'Users', value: data.users, icon: Users, to: '/manage/users' },
        { label: 'Departments', value: data.departments, icon: Building2, to: '/manage/departments' },
        { label: 'Categories', value: data.categories, icon: Tags, to: '/manage/categories' },
        { label: 'Wards', value: data.wards, icon: Map, to: '/manage/areas' },
        { label: 'Complaints', value: data.complaints, icon: ClipboardList, to: '/manage/complaints' },
      ]} />}
    </>
  );
};

const SettingsForm = ({ initial }: { initial: SystemSettingsValues }) => {
  const [form, setForm] = useState(initial);
  const [save, saving] = useSaveSettingsMutation();
  const [problem, setProblem] = useState('');
  const number = (label: string, value: number, change: (n: number) => void) =>
    <Input label={label} type="number" min={0} value={value} onChange={(e) => change(Number(e.target.value))} />;
  return (
    <Card className="max-w-xl">
      <form noValidate className="grid gap-4 sm:grid-cols-2" onSubmit={(e) => {
        e.preventDefault();
        const checked = settingsSchema.safeParse(form);
        setProblem(checked.success ? '' : checked.error.issues[0]!.message);
        if (checked.success) void save(checked.data);
      }}>
        {PRIORITIES.map((p) => <div key={p}>{number(`${words(p)} priority (hours)`, form.slaHours[p], (n) => setForm({ ...form, slaHours: { ...form.slaHours, [p]: n } }))}</div>)}
        {number('Second escalation after (hours)', form.level2AfterHours, (n) => setForm({ ...form, level2AfterHours: n }))}
        {number('Close automatically after (days)', form.autoCloseDays, (n) => setForm({ ...form, autoCloseDays: n }))}
        {number('Reopening window (days)', form.reopenWindowDays, (n) => setForm({ ...form, reopenWindowDays: n }))}
        {number('Maximum reopens', form.maxReopens, (n) => setForm({ ...form, maxReopens: n }))}
        <div className="flex flex-col gap-2 sm:col-span-2">
          {problem && <p role="alert" className="text-sm text-danger-700">{problem}</p>}
          <FormError error={saving.error} />
          <Button type="submit" loading={saving.isLoading}>Save settings</Button>
          {saving.isSuccess && <p role="status" className="text-sm">Settings saved.</p>}
        </div>
      </form>
    </Card>
  );
};

export const ManageSettings = () => {
  const { data, error } = useGetSettingsQuery();
  return (
    <>
      <PageHeader title="Settings" description="Deadline hours apply to new complaints. Closing, reopening and escalation rules start working in a later release." />
      <FormError error={error} />
      {data ? <SettingsForm initial={data} /> : !error && <Spinner />}
    </>
  );
};

export const AuditLog = () => {
  const [page, setPage] = useState(1);
  const { data, error } = useGetAuditQuery(page);
  return (
    <>
      <PageHeader title="Audit log" description="Every change made here, newest first." />
      <FormError error={error} />
      {!data ? !error && <Spinner /> : data.items.length === 0 ? <p className="text-muted">No changes yet.</p> : (
        <ul className="flex flex-col gap-2">{data.items.map((e) => (
          <li key={e.id}><Card>
            <p className="text-sm"><strong>{e.actor}</strong>: {e.action}</p>
            <p className="text-xs text-muted">{dateTime(e.at)}</p>
            <details className="text-xs"><summary className="cursor-pointer py-1">Before and after</summary>
              <pre className="overflow-x-auto">{JSON.stringify({ before: e.before, after: e.after }, null, 2)}</pre>
            </details>
          </Card></li>
        ))}</ul>
      )}
      {data && <Pagination page={page} pages={Math.ceil(data.meta.total / data.meta.limit)} onChange={setPage} />}
    </>
  );
};
