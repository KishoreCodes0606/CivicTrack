import { PRIORITIES, ROLES } from '@civictrack/shared';
import { Building2, CircleCheck, ClipboardList, Clock, Hammer, Plus, ShieldAlert, Timer, UserRound, Users } from 'lucide-react';
import { useState } from 'react';
import { mutate, useAppDispatch, useDb, useUser } from '../../app/store';
import { ChartCard } from '../../components/shared/Charts';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { Card } from '../../components/ui/Card';
import { EmptyState } from '../../components/ui/EmptyState';
import { Input, Select } from '../../components/ui/Field';
import { Modal } from '../../components/ui/Modal';
import { PageHeader, Stats } from '../../components/ui/Parts';
import { Table, type Column } from '../../components/ui/Table';
import { useAttempt } from '../../components/ui/Toast';
import { isOpen } from '../../domain/rules';
import type { Db } from '../../domain/types';
import { roleName } from '../../lib/format';
import { averageDays, byGroup, weekly } from '../shared/metrics';

export const AdminOverview = () => {
  const db = useDb();
  const all = db.complaints;
  const to = '/admin/complaints';
  return (
    <>
      <PageHeader title="Overview" description="The whole demo city at a glance." />
      <Stats items={[
        { label: 'Citizens', value: db.users.filter((u) => u.role === 'citizen').length, icon: UserRound, to: '/admin/users' },
        { label: 'Departments', value: db.departments.length, icon: Building2, to: '/admin/departments' },
        { label: 'Employees', value: db.users.filter((u) => u.role === 'field_staff' || u.role === 'dept_admin').length, icon: Users, to: '/admin/users' },
        { label: 'Total complaints', value: all.length, icon: ClipboardList, to },
        { label: 'Pending', value: all.filter((c) => ['submitted', 'under_review', 'reopened'].includes(c.status)).length, icon: Clock },
        { label: 'In progress', value: all.filter((c) => c.status === 'assigned' || c.status === 'in_progress').length, icon: Hammer },
        { label: 'Resolved', value: all.filter((c) => c.status === 'resolved' || c.status === 'closed').length, icon: CircleCheck },
        { label: 'Escalated', value: all.filter((c) => c.escalated && isOpen(c)).length, icon: ShieldAlert, alert: true, to: '/admin/escalations' },
        { label: 'Average resolution', value: averageDays(all), icon: Timer },
      ]} />
      <div className="grid gap-4 lg:grid-cols-2">
        <ChartCard title="Last 8 weeks" kind="line" rows={weekly(all)} series={[{ key: 'submitted', label: 'Submitted' }, { key: 'resolved', label: 'Resolved' }]} />
        <ChartCard title="Open by department" kind="bar" rows={byGroup(all, db.departments, (c) => c.departmentId).map((g) => ({ name: g.name.split(" and ")[0]!, count: g.open }))} series={[{ key: 'count', label: 'Open' }]} />
      </div>
    </>
  );
};

type Kind = 'users' | 'departments' | 'categories' | 'areas';
type Item = Db[Kind][number];
type Field = { key: string; label: string; options?: (db: Db) => [string, string][]; optional?: boolean };

const pairs = (list: { id: string; name: string }[]): [string, string][] => list.map((x) => [x.id, x.name]);
const words = (v: string) => (v[0]!.toUpperCase() + v.slice(1)).replace('_', ' ');

const config: Record<Kind, { title: string; noun: string; fields: Field[] }> = {
  users: { title: 'User management', noun: 'user', fields: [
    { key: 'name', label: 'Full name' }, { key: 'email', label: 'Email' }, { key: 'phone', label: 'Phone' },
    { key: 'role', label: 'Role', options: () => ROLES.map((r) => [r, roleName[r]]) },
    { key: 'departmentId', label: 'Department', options: (db) => pairs(db.departments), optional: true },
  ] },
  departments: { title: 'Departments', noun: 'department', fields: [{ key: 'name', label: 'Name' }, { key: 'description', label: 'Responsibilities' }] },
  categories: { title: 'Categories', noun: 'category', fields: [
    { key: 'name', label: 'Name' }, { key: 'description', label: 'Description' },
    { key: 'departmentId', label: 'Department', options: (db) => pairs(db.departments) },
    { key: 'defaultPriority', label: 'Default priority', options: () => PRIORITIES.map((p) => [p, words(p)]) },
  ] },
  areas: { title: 'Administrative areas', noun: 'area', fields: [
    { key: 'name', label: 'Name' },
    { key: 'type', label: 'Type', options: () => ['region', 'zone', 'ward', 'locality'].map((t) => [t, words(t)]) },
    { key: 'parentId', label: 'Parent area', options: (db) => pairs(db.areas), optional: true },
  ] },
};

/** One list and form for the four kinds of configuration record. */
export const Manage = ({ kind }: { kind: Kind }) => {
  const db = useDb();
  const me = useUser()!;
  const dispatch = useAppDispatch();
  const attempt = useAttempt();
  const [form, setForm] = useState<Record<string, unknown> | null>(null);
  const [query, setQuery] = useState('');
  const { title, noun, fields } = config[kind];
  const rows = (db[kind] as Item[]).filter((r) => JSON.stringify(Object.values(r)).toLowerCase().includes(query.toLowerCase()));
  const value = (key: string) => String(form?.[key] ?? '');

  const save = () => {
    const ok = attempt(() => {
      const record = { ...form! };
      for (const f of fields) {
        record[f.key] = String(record[f.key] ?? '').trim() || undefined;
        if (!f.optional && !record[f.key]) throw new Error(`Enter ${f.label.toLowerCase()}.`);
      }
      if (kind === 'users') {
        record.email = String(record.email).toLowerCase();
        if (!/^\S+@\S+\.\S+$/.test(String(record.email))) throw new Error('Enter a valid email address.');
        if (db.users.some((u) => u.email === record.email && u.id !== record.id)) throw new Error('This email is already in use.');
        if ((record.role === 'dept_admin' || record.role === 'field_staff') && !record.departmentId) throw new Error('Choose a department for this role.');
        if (record.id === me.id && record.role !== me.role) throw new Error('You cannot change your own role.');
      }
      if (kind === 'areas' && record.parentId && record.parentId === record.id) throw new Error('An area cannot be its own parent.');
      dispatch(mutate((d) => {
        const list = d[kind] as unknown as Record<string, unknown>[];
        const existing = list.find((x) => x.id === record.id);
        if (existing) Object.assign(existing, record);
        else list.push({ ...record, id: `${noun}-${Date.now().toString(36)}`, active: true,
          ...(kind === 'users' && { verified: true, createdAt: new Date().toISOString() }),
          ...(kind === 'departments' && { areaIds: d.areas.filter((a) => a.type === 'ward').map((a) => a.id) }) });
      }));
    }, `Saved ${noun}`);
    if (ok) setForm(null);
  };
  const toggle = (row: Item) => attempt(() => {
    if (row.id === me.id) throw new Error('You cannot deactivate yourself.');
    dispatch(mutate((d) => { const x = (d[kind] as Item[]).find((i) => i.id === row.id)!; x.active = !x.active; }));
  }, row.active ? 'Deactivated' : 'Activated');

  const columns: Column<Item>[] = [
    ...fields.filter((f) => f.key !== 'description' && f.key !== 'phone').map((f) => ({ header: f.label, cell: (r: Item) => {
      const raw = String((r as unknown as Record<string, unknown>)[f.key] ?? '');
      return f.options?.(db).find(([id]) => id === raw)?.[1] ?? (raw || <span className="text-muted">None</span>);
    } })),
    { header: 'Status', cell: (r) => <Badge tone={r.active ? 'success' : 'neutral'}>{r.active ? 'Active' : 'Inactive'}</Badge> },
    { header: 'Actions', cell: (r) => <span className="flex flex-wrap gap-1"><Button variant="ghost" size="sm" onClick={() => setForm({ ...r })}>Edit</Button><Button variant="ghost" size="sm" onClick={() => toggle(r)}>{r.active ? 'Deactivate' : 'Activate'}</Button></span> },
  ];

  return (
    <>
      <PageHeader title={title} action={<Button size="sm" onClick={() => setForm({})}><Plus aria-hidden className="size-4" />Add {noun}</Button>} />
      <div className="mb-4 max-w-sm"><Input label="Search" value={query} onChange={(e) => setQuery(e.target.value)} /></div>
      <Table caption={title} rows={rows} rowKey={(r) => r.id} columns={columns} empty={<EmptyState icon={ClipboardList} title="No matches" description="Change the search or add a record." />} />
      <Modal open={!!form} title={`${value('id') ? 'Edit' : 'Add'} ${noun}`} onClose={() => setForm(null)}>
        <form className="flex flex-col gap-3" onSubmit={(e) => { e.preventDefault(); save(); }}>
          {fields.map((f) => f.options
            ? <Select key={f.key} label={f.label} value={value(f.key)} onChange={(e) => setForm({ ...form, [f.key]: e.target.value })}><option value="">{f.optional ? 'None' : 'Choose'}</option>{f.options(db).map(([id, name]) => <option key={id} value={id}>{name}</option>)}</Select>
            : <Input key={f.key} label={f.label} value={value(f.key)} onChange={(e) => setForm({ ...form, [f.key]: e.target.value })} />)}
          <Button type="submit">Save {noun}</Button>
        </form>
      </Modal>
    </>
  );
};

export const SettingsPage = () => {
  const db = useDb();
  const dispatch = useAppDispatch();
  const attempt = useAttempt();
  const [form, setForm] = useState(db.settings);
  return (
    <>
      <PageHeader title="System settings" description="Resolution deadlines and closing rules. New values apply to new deadlines." />
      <Card className="max-w-xl"><form className="grid gap-4 sm:grid-cols-2" onSubmit={(e) => {
        e.preventDefault();
        attempt(() => {
          if (Object.values(form.slaHours).some((h) => !(h > 0)) || !(form.reopenWindowDays > 0) || !(form.maxReopens >= 0)) throw new Error('Enter positive numbers.');
          dispatch(mutate((d) => { d.settings = form; }));
        }, 'Settings saved');
      }}>
        {PRIORITIES.map((p) => <Input key={p} label={`${words(p)} priority (hours)`} type="number" min={1} value={form.slaHours[p]} onChange={(e) => setForm({ ...form, slaHours: { ...form.slaHours, [p]: Number(e.target.value) } })} />)}
        <Input label="Reopening window (days)" type="number" min={1} value={form.reopenWindowDays} onChange={(e) => setForm({ ...form, reopenWindowDays: Number(e.target.value) })} />
        <Input label="Maximum reopens" type="number" min={0} value={form.maxReopens} onChange={(e) => setForm({ ...form, maxReopens: Number(e.target.value) })} />
        <Button type="submit" className="sm:col-span-2">Save settings</Button>
      </form></Card>
    </>
  );
};
