import { CircleCheck, ClipboardList, Hammer, Inbox, ShieldAlert } from 'lucide-react';
import { motion } from 'motion/react';
import { Link } from 'react-router';
import { useDb, useUser } from '../../app/store';
import { Badge, PriorityBadge, StatusBadge } from '../../components/ui/Badge';
import { Card } from '../../components/ui/Card';
import { EmptyState } from '../../components/ui/EmptyState';
import { PageHeader, Stats } from '../../components/ui/Parts';
import { activeAssignment, isOpen, isOverdue, visibleTo } from '../../domain/rules';
import { date, dateTime } from '../../lib/format';

export const StaffDashboard = () => {
  const db = useDb();
  const user = useUser()!;
  const all = visibleTo(db, user);
  const current = all.filter((c) => isOpen(c) && activeAssignment(c)?.employeeId === user.id).sort((a, b) => a.dueAt.localeCompare(b.dueAt));
  const completed = all.filter((c) => c.assignments.some((a) => a.employeeId === user.id && a.state === 'completed'));
  return (
    <>
      <PageHeader title="Today’s work" description="Most urgent first." />
      <Stats items={[
        { label: 'Total assigned', value: all.length, icon: ClipboardList, to: '/staff/tasks' },
        { label: 'New assignments', value: current.filter((c) => activeAssignment(c)?.state === 'pending').length, icon: Inbox },
        { label: 'Active', value: current.filter((c) => c.status === 'in_progress').length, icon: Hammer },
        { label: 'Completed', value: completed.length, icon: CircleCheck, to: '/staff/history' },
        { label: 'Overdue', value: current.filter((c) => isOverdue(c)).length, icon: ShieldAlert, alert: true },
      ]} />
      {current.length === 0 ? <EmptyState icon={CircleCheck} title="All clear" description="New assignments will appear here." /> : (
        <ul className="grid gap-3 md:grid-cols-2">{current.map((c, i) => (
          <motion.li key={c.id} initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.05 }}>
            <Link to={`/staff/tasks/${c.id}`} className="block rounded-panel">
              <Card className="lift">
                <div className="mb-2 flex flex-wrap gap-2"><PriorityBadge priority={c.priority} /><StatusBadge status={c.status} />{isOverdue(c) && <Badge tone="danger">Overdue</Badge>}</div>
                <h3>{c.title}</h3><p className="text-sm text-muted">{c.address}</p><p className="text-sm text-muted">Due {date(c.dueAt)}</p>
              </Card>
            </Link>
          </motion.li>
        ))}</ul>
      )}
    </>
  );
};

export const WorkHistory = () => {
  const db = useDb();
  const user = useUser()!;
  const items = visibleTo(db, user).flatMap((c) => c.assignments.filter((a) => a.employeeId === user.id && a.endedAt && a.state !== 'declined').map((a) => ({ c, a }))).sort((x, y) => y.a.endedAt!.localeCompare(x.a.endedAt!));
  return (
    <>
      <PageHeader title="Work history" description="Completed and reassigned tasks." />
      {items.length === 0 ? <EmptyState icon={ClipboardList} title="No finished work yet" description="Completed tasks are listed here." /> : (
        <ul className="flex flex-col gap-3">{items.map(({ c, a }) => (
          <li key={a.id}><Card className="flex flex-wrap items-center gap-3">
            <div className="flex-1"><Link className="link" to={`/staff/tasks/${c.id}`}>{c.title}</Link><p className="text-xs text-muted">{c.id}, {dateTime(a.endedAt!)}</p></div>
            <Badge tone={a.state === 'completed' ? 'success' : 'neutral'}>{a.state === 'completed' ? 'Completed' : 'Reassigned'}</Badge>
          </Card></li>
        ))}</ul>
      )}
    </>
  );
};
