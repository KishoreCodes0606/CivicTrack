import { COMPLAINT_STATUSES } from '@civictrack/shared';
import { CircleCheck, Download, Printer, ShieldAlert, Timer } from 'lucide-react';
import { Link } from 'react-router';
import { useDb, useUser } from '../../app/store';
import { ChartCard } from '../../components/shared/Charts';
import { Badge, StatusBadge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { Card } from '../../components/ui/Card';
import { EmptyState } from '../../components/ui/EmptyState';
import { PageHeader, Stats } from '../../components/ui/Parts';
import { Table } from '../../components/ui/Table';
import { activeAssignment, isOpen, isOverdue, visibleTo } from '../../domain/rules';
import { date, downloadCsv, home } from '../../lib/format';
import { averageDays, byGroup, weekly, workload } from './metrics';

export const Analytics = () => {
  const db = useDb();
  const user = useUser()!;
  const list = visibleTo(db, user);
  const admin = user.role === 'super_admin';
  const groups = admin ? byGroup(list, db.departments, (c) => c.departmentId) : byGroup(list, db.categories.filter((c) => c.departmentId === user.departmentId), (c) => c.categoryId);
  const staff = workload(db, admin ? undefined : user.departmentId);
  const rated = list.flatMap((c) => c.feedback);
  const exportReport = () => downloadCsv('performance-report', [[admin ? 'Department' : 'Category', 'Total', 'Open', 'Overdue', 'Resolved', 'Average resolution'],
    ...groups.map((g) => [g.name, g.total, g.open, g.overdue, g.resolved, g.average]), [], ['Field staff', 'Open', 'Overdue', 'Completed'], ...staff.map((s) => [s.user.name, s.open, s.overdue, s.completed])]);
  return (
    <>
      <PageHeader title="Analytics and reports" description="Calculated from the demo complaints." action={<>
        <Button variant="secondary" size="sm" onClick={exportReport}><Download aria-hidden className="size-4" />Export CSV</Button>
        <Button variant="secondary" size="sm" onClick={() => window.print()}><Printer aria-hidden className="size-4" />Print or save PDF</Button>
      </>} />
      <Stats items={[
        { label: 'Average resolution time', value: averageDays(list), icon: Timer },
        { label: 'Open and overdue', value: list.filter((c) => isOpen(c) && isOverdue(c)).length, icon: ShieldAlert, alert: true },
        { label: 'Average rating out of 5', value: rated.length ? (rated.reduce((s, f) => s + f.rating, 0) / rated.length).toFixed(1) : 'n/a', icon: CircleCheck },
      ]} />
      <div className="grid gap-4 lg:grid-cols-2">
        <ChartCard title="Last 8 weeks" kind="line" rows={weekly(list)} series={[{ key: 'submitted', label: 'Submitted' }, { key: 'resolved', label: 'Resolved' }]} />
        <ChartCard title="By status" kind="bar" rows={COMPLAINT_STATUSES.map((s) => ({ name: s.replace('_', ' '), count: list.filter((c) => c.status === s).length }))} series={[{ key: 'count', label: 'Complaints' }]} />
        <ChartCard title={admin ? 'By department' : 'By category'} kind="bar" rows={groups.map((g) => ({ name: g.name.split(" and ")[0]!, count: g.total }))} series={[{ key: 'count', label: 'Complaints' }]} />
        <ChartCard title="Open tasks per employee" kind="bar" rows={staff.map((s) => ({ name: s.user.name, count: s.open }))} series={[{ key: 'count', label: 'Open tasks' }]} />
      </div>
      <h2 className="mb-3 mt-6">{admin ? 'Department performance' : 'Category performance'}</h2>
      <Table caption="Performance" rows={groups} rowKey={(g) => g.name} empty={null} columns={[
        { header: 'Name', cell: (g) => g.name }, { header: 'Total', cell: (g) => g.total }, { header: 'Open', cell: (g) => g.open },
        { header: 'Overdue', cell: (g) => g.overdue }, { header: 'Resolved', cell: (g) => g.resolved }, { header: 'Average time', cell: (g) => g.average },
      ]} />
    </>
  );
};

export const Escalations = () => {
  const db = useDb();
  const user = useUser()!;
  const items = visibleTo(db, user).filter((c) => isOpen(c) && (c.escalated || isOverdue(c))).sort((a, b) => a.dueAt.localeCompare(b.dueAt));
  return (
    <>
      <PageHeader title="Escalations" description="Open complaints that are overdue or were escalated." />
      {items.length === 0 ? <EmptyState icon={CircleCheck} title="Nothing is overdue" description="Overdue and escalated complaints appear here." /> : (
        <ul className="flex flex-col gap-3">{items.map((c) => (
          <li key={c.id}><Card className="flex flex-wrap items-center gap-3">
            <div className="min-w-0 flex-1">
              <Link className="link" to={`${home[user.role]}/complaints/${c.id}`}>{c.title}</Link>
              <p className="text-xs text-muted">{c.id}, due {date(c.dueAt)}, {db.users.find((u) => u.id === activeAssignment(c)?.employeeId)?.name ?? 'unassigned'}</p>
            </div>
            <StatusBadge status={c.status} />
            {isOverdue(c) && <Badge tone="danger">{Math.max(1, Math.floor((Date.now() - Date.parse(c.dueAt)) / 86_400_000))} days overdue</Badge>}
            {c.escalated && <Badge tone="warn">Escalated</Badge>}
          </Card></li>
        ))}</ul>
      )}
    </>
  );
};
