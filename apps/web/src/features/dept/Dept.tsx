import { ClipboardList, Hourglass, Inbox, CircleCheck, ShieldAlert, Wrench } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router';
import { runAction, useAppDispatch, useDb, useUser } from '../../app/store';
import { PriorityBadge, StatusBadge } from '../../components/ui/Badge';
import { Card } from '../../components/ui/Card';
import { EmptyState } from '../../components/ui/EmptyState';
import { Select } from '../../components/ui/Field';
import { PageHeader, Stats } from '../../components/ui/Parts';
import { Table } from '../../components/ui/Table';
import { useAttempt } from '../../components/ui/Toast';
import { activeAssignment, isOpen, isOverdue, visibleTo } from '../../domain/rules';
import { date } from '../../lib/format';
import { workload } from '../shared/metrics';

const WorkloadTable = ({ departmentId }: { departmentId?: string }) => {
  const db = useDb();
  return (
    <Table caption="Employee workload" rows={workload(db, departmentId)} rowKey={(r) => r.user.id} empty={<EmptyState icon={ClipboardList} title="No field staff" description="Ask the super admin to add staff to this department." />} columns={[
      { header: 'Employee', cell: (r) => <><span className="font-medium">{r.user.name}</span><span className="block text-xs text-muted">{r.user.email}{r.user.active ? '' : ', deactivated'}</span></> },
      { header: 'Phone', cell: (r) => r.user.phone }, { header: 'Open tasks', cell: (r) => r.open }, { header: 'Overdue', cell: (r) => r.overdue }, { header: 'Completed', cell: (r) => r.completed },
    ]} />
  );
};

export const DeptOverview = () => {
  const db = useDb();
  const user = useUser()!;
  const all = visibleTo(db, user);
  const department = db.departments.find((d) => d.id === user.departmentId);
  const to = '/department/queue';
  return (
    <>
      <PageHeader title={department?.name ?? 'Department'} description="What needs attention in your department." />
      <Stats items={[
        { label: 'Total complaints', value: all.length, icon: ClipboardList, to },
        { label: 'New, awaiting review', value: all.filter((c) => c.status === 'submitted').length, icon: Inbox, to: `${to}?status=submitted` },
        { label: 'Awaiting assignment', value: all.filter((c) => c.status === 'under_review' || c.status === 'reopened').length, icon: Hourglass, to: '/department/assignments' },
        { label: 'Active', value: all.filter((c) => c.status === 'assigned' || c.status === 'in_progress').length, icon: Wrench },
        { label: 'Resolved', value: all.filter((c) => c.status === 'resolved' || c.status === 'closed').length, icon: CircleCheck },
        { label: 'Overdue', value: all.filter((c) => isOpen(c) && isOverdue(c)).length, icon: ShieldAlert, alert: true, to: `${to}?overdue=1` },
      ]} />
      <h2 className="mb-3">Employee workload</h2>
      <WorkloadTable departmentId={user.departmentId} />
    </>
  );
};

export const Employees = () => {
  const user = useUser()!;
  return <><PageHeader title="Employees" description="Field staff in your department. Accounts are managed by the super admin." /><WorkloadTable departmentId={user.departmentId} /></>;
};

export const Assignments = () => {
  const db = useDb();
  const user = useUser()!;
  const dispatch = useAppDispatch();
  const attempt = useAttempt();
  const [busy, setBusy] = useState('');
  const open = visibleTo(db, user).filter((c) => ['under_review', 'reopened', 'assigned', 'in_progress'].includes(c.status)).sort((a, b) => Number(!!activeAssignment(a)) - Number(!!activeAssignment(b)) || a.dueAt.localeCompare(b.dueAt));
  const staff = db.users.filter((u) => u.role === 'field_staff' && u.active && u.departmentId === user.departmentId);
  return (
    <>
      <PageHeader title="Assignment management" description="Unassigned complaints are listed first." />
      {open.length === 0 ? <EmptyState icon={CircleCheck} title="Nothing to assign" description="Reviewed complaints appear here." /> : (
        <ul className="flex flex-col gap-3">{open.map((c) => (
          <li key={c.id}><Card className="grid items-center gap-3 sm:grid-cols-[minmax(0,1fr)_14rem]">
            <div><Link className="link" to={`/department/complaints/${c.id}`}>{c.title}</Link><p className="mt-1 flex flex-wrap items-center gap-2 text-xs text-muted"><StatusBadge status={c.status} /><PriorityBadge priority={c.priority} />Due {date(c.dueAt)}</p></div>
            <Select label="Assigned to" value={activeAssignment(c)?.employeeId ?? ''} disabled={busy === c.id} onChange={(e) => {
              setBusy(c.id);
              attempt(() => dispatch(runAction(c.id, { type: 'assign', employeeId: e.target.value })), 'Assigned');
              setBusy('');
            }}>
              <option value="" disabled>Nobody yet</option>
              {staff.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </Select>
          </Card></li>
        ))}</ul>
      )}
    </>
  );
};
