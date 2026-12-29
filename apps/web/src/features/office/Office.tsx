import { Unread } from '../live/Live';
import { COMPLAINT_STATUSES, PRIORITIES, type ComplaintStatus, type ComplaintSummary, type Priority } from '@civictrack/shared';
import { CircleCheck, Clock, FileText, Users, Wrench } from 'lucide-react';
import { useState } from 'react';
import { Link, Navigate, NavLink, Outlet, useParams } from 'react-router';
import { MapView } from '../../components/shared/MapView';
import { Badge, PriorityBadge, StatusBadge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { Card } from '../../components/ui/Card';
import { EmptyState } from '../../components/ui/EmptyState';
import { Input, Select } from '../../components/ui/Field';
import { PageHeader, Pagination, Stats } from '../../components/ui/Parts';
import { Spinner } from '../../components/ui/Spinner';
import { Table, type Column } from '../../components/ui/Table';
import { cn } from '../../lib/cn';
import { date, dateTime } from '../../lib/format';
import { useAccount } from '../account/api';
import { FormError } from '../account/Frame';
import { words } from '../manage/fields';
import { useGetComplaintQuery, useGetComplaintsQuery, useGetSummaryQuery, useGetTimelineQuery } from '../portal/api';
import { AttachmentView } from '../portal/Portal';
import { WorkList } from '../tasks/WorkList';
import { Ratings } from '../feedback/Feedback';
import { ActionPanel } from './ActionPanel';
import { useActOnComplaintMutation, useGetWorkloadQuery } from './api';

const tabs = [['', 'Overview'], ['/complaints', 'Queue'], ['/map', 'Map'], ['/analytics', 'Analytics'], ['/escalations', 'Escalations'], ['/staff', 'Staff'], ['/notifications', 'Notifications']] as const;
const PublicTitle = ({ id, hidden }: { id: string; hidden: boolean }) => {
  const [act, acting] = useActOnComplaintMutation();
  return (
    <Card className="flex flex-col items-start gap-2">
      <p className="text-sm">{hidden ? 'The public sees the category instead of this title.' : 'This title is shown to the public.'}</p>
      <Button variant="secondary" size="sm" loading={acting.isLoading} onClick={() => act({ id, path: 'title-visibility', method: 'PATCH', body: { hidden: !hidden } })}>
        {hidden ? 'Show title' : 'Hide title'}
      </Button>
      <FormError error={acting.error} />
    </Card>
  );
};
const Flags = ({ item }: { item: ComplaintSummary }) => (
  <>{item.overdue && <Badge tone="danger">Overdue</Badge>}{item.escalated && <Badge tone="warn">Escalated</Badge>}</>
);
const Loading = () => <div className="grid place-items-center py-16"><Spinner /></div>;

/** Real officer accounts only. The server checks the same, and the department, on every request. */
export const OfficeLayout = () => {
  const { user, loading } = useAccount();
  if (loading) return <Loading />;
  if (!user) return <Navigate to="/login" replace />;
  if (user.role !== 'dept_admin') return <Navigate to="/account" replace />;
  return (
    <div className="mx-auto max-w-6xl px-4 py-6">
      <nav aria-label="Department" className="mb-6 relative flex gap-1 overflow-x-auto border-b border-line">
        {tabs.map(([path, label]) => (
          <NavLink key={path} to={`/office${path}`} end={!path} className={({ isActive }) => cn('flex min-h-11 items-center whitespace-nowrap border-b-2 px-3 text-sm', isActive ? 'border-teal-600 font-semibold' : 'border-transparent text-muted')}>{label}{label === 'Notifications' && <Unread />}</NavLink>
        ))}
      </nav>
      <Outlet />
    </div>
  );
};

export const OfficeOverview = () => {
  const { data, error } = useGetSummaryQuery();
  return (
    <>
      <PageHeader title="Department" description="Complaints in your department and areas." />
      <FormError error={error} />
      {!data ? !error && <Loading /> : (
        <>
          <Stats items={[
            { label: 'All complaints', value: data.total, icon: FileText, to: '/office/complaints' },
            { label: 'Waiting for you', value: data.waiting, icon: Clock },
            { label: 'Assigned or in progress', value: data.inProgress, icon: Wrench },
            { label: 'Resolved', value: data.resolved, icon: CircleCheck },
          ]} />
          <Card>
            <h2 className="mb-2">Waiting longest</h2>
            {data.recent.length === 0 ? <p className="text-sm text-muted">Nothing is waiting.</p> : (
              <ul className="divide-y divide-line">{data.recent.map((c) => (
                <li key={c.id}><Link to={`/office/complaints/${c.id}`} className="flex min-h-14 items-center justify-between gap-3 py-2"><span><span className="block text-sm font-medium">{c.title}</span><span className="text-xs text-muted">{c.id}, {date(c.createdAt)}, {c.ward}</span></span><StatusBadge status={c.status} /></Link></li>
              ))}</ul>
            )}
          </Card>
        </>
      )}
    </>
  );
};

export const OfficialQueue = ({ base }: { base: string }) => {
  const admin = base.startsWith('/manage');
  const [page, setPage] = useState(1);
  const [status, setStatus] = useState<ComplaintStatus | ''>('');
  const [priority, setPriority] = useState<Priority | ''>('');
  const [transfer, setTransfer] = useState(false);
  const [flag, setFlag] = useState<'' | 'overdue' | 'escalated'>('');
  const [search, setSearch] = useState('');
  const { data, error } = useGetComplaintsQuery({ page, ...(status && { status }), ...(priority && { priority }), ...(search && { search }), ...(transfer && { transfer: 'pending' as const }), ...(flag && { flag }) });
  const filter = <T,>(set: (v: T) => void) => (v: T) => { set(v); setPage(1); };
  const columns: Column<ComplaintSummary>[] = [
    { header: 'Complaint', cell: (c) => <Link className="link" to={`${base}/${c.id}`}>{c.title}</Link> },
    { header: 'ID', cell: (c) => <span className="whitespace-nowrap text-xs">{c.id}</span> },
    { header: 'Ward', cell: (c) => c.ward },
    { header: 'Priority', cell: (c) => <PriorityBadge priority={c.priority} /> },
    { header: 'Status', cell: (c) => <span className="flex flex-wrap gap-1"><StatusBadge status={c.status} /><Flags item={c} /></span> },
    { header: 'Due', cell: (c) => date(c.dueDate) },
  ];
  return (
    <>
      <PageHeader title={admin ? 'All complaints' : 'Complaint queue'} description="Due soonest first." />
      <div className="mb-4 grid max-w-4xl gap-3 sm:grid-cols-4">
        <Input label="Search ID or title" value={search} onChange={(e) => filter(setSearch)(e.target.value)} />
        <Select label="Status" value={status} onChange={(e) => filter(setStatus)(e.target.value as ComplaintStatus | '')}>
          <option value="">All</option>{COMPLAINT_STATUSES.map((s) => <option key={s} value={s}>{words(s)}</option>)}
        </Select>
        <Select label="Priority" value={priority} onChange={(e) => filter(setPriority)(e.target.value as Priority | '')}>
          <option value="">All</option>{PRIORITIES.map((p) => <option key={p} value={p}>{words(p)}</option>)}
        </Select>
        <Select label="Deadline" value={flag} onChange={(e) => filter(setFlag)(e.target.value as '' | 'overdue' | 'escalated')}>
          <option value="">All</option><option value="overdue">Overdue</option><option value="escalated">Escalated</option>
        </Select>
      </div>
      {admin && <label className="mb-4 flex min-h-9 items-center gap-2 text-sm"><input type="checkbox" checked={transfer} onChange={(e) => filter(setTransfer)(e.target.checked)} />Only transfer requests</label>}
      <FormError error={error} />
      {!data ? !error && <Loading /> : <Table caption="Complaints" rows={data.items} rowKey={(c) => c.id} columns={columns} empty={<EmptyState icon={FileText} title="Nothing to show" description="Change the search or filters." />} />}
      {data && <Pagination page={page} pages={Math.ceil(data.meta.total / data.meta.limit)} onChange={setPage} />}
    </>
  );
};

export const OfficialComplaint = ({ base }: { base: string }) => {
  const id = useParams().id!;
  const { data: c, error } = useGetComplaintQuery(id);
  const { data: timeline } = useGetTimelineQuery(id);
  // Checked first: after a transfer the refetch is refused, though the old copy is still cached.
  if (error) return <EmptyState icon={FileText} title="Complaint not found" description="It may have moved to another department." action={<Link className="link" to={base}>Back to the list</Link>} />;
  if (!c?.official) return <Loading />;
  const { official } = c;
  return (
    <>
      <PageHeader title={c.title} description={`Tracking ID ${c.id}`} />
      <div className="mb-4 flex flex-wrap gap-2"><StatusBadge status={c.status} /><PriorityBadge priority={c.priority} /><Flags item={c} /></div>
      {official.transferRequest && (
        <p className="mb-4 rounded-control bg-warn-50 p-3 text-sm text-warn-700">{official.transferRequest.requestedBy} asked to move this to {official.transferRequest.department}: {official.transferRequest.reason}</p>
      )}
      <div className="grid items-start gap-4 lg:grid-cols-2">
        <div className="flex flex-col gap-4">
          <ActionPanel complaint={c} />
          {official.ratings.length > 0 && <Card className="flex flex-col gap-2"><h2>Citizen rating</h2><Ratings ratings={official.ratings} /></Card>}
          <PublicTitle id={c.id} hidden={official.titleHidden} />
          <Card className="flex flex-col gap-3">
            <h2>Details</h2>
            <p className="text-sm">{c.description}</p>
            <p className="text-sm text-muted">{c.category}, {c.department}<br />{c.address}, {c.ward}<br />Reported by {official.citizenName} on {dateTime(c.createdAt)}<br />Due {dateTime(c.dueDate)}</p>
            <p className="text-sm">Assigned to: {official.assignee ? `${official.assignee.name}${official.assignee.active ? '' : ' (inactive)'}` : 'Nobody'}</p>
            {c.rejectionReason && <p className="text-sm">Rejected: {c.rejectionReason}{official.duplicateOf && ` (duplicate of ${official.duplicateOf})`}</p>}
            {c.attachments.length > 0 && <div className="flex flex-wrap items-center gap-3">{c.attachments.map((f) => <AttachmentView key={f.id} base={`/complaints/${c.id}`} file={f} />)}</div>}
          </Card>
        </div>
        <div className="flex flex-col gap-4">
          <Card className="flex flex-col gap-3"><h2>Field work</h2><WorkList work={official.work} base={`/complaints/${c.id}`} /></Card>
          <Card>
            <h2 className="mb-2">Timeline</h2>
            <ol className="flex flex-col gap-2">{timeline?.map((t) => <li key={t.at}><p className="text-sm font-medium">{words(t.status)}</p><p className="text-xs text-muted">{dateTime(t.at)}{t.remarks && `, ${t.remarks}`}</p></li>)}</ol>
          </Card>
          <MapView className="h-64" pins={[{ id: c.id, title: c.title, status: c.status, lat: c.lat, lng: c.lng }]} />
        </div>
      </div>
    </>
  );
};

export const OfficeStaff = () => {
  const user = useAccount().user!;
  const { data, error } = useGetWorkloadQuery(user.departmentId ?? '', { skip: !user.departmentId });
  return (
    <>
      <PageHeader title="Field staff" description="Open tasks per person." />
      <FormError error={error} />
      {!data ? !error && <Loading /> : (
        <Table caption="Field staff" rows={data} rowKey={(s) => s.id} columns={[{ header: 'Name', cell: (s) => s.name }, { header: 'Open tasks', cell: (s) => s.openTasks }]}
          empty={<EmptyState icon={Users} title="No field staff yet" description="Ask the Super Admin to invite them." />} />
      )}
    </>
  );
};
