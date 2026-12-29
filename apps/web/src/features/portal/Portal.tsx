import { Unread } from '../live/Live';
import { COMPLAINT_STATUSES, type Attachment, type ComplaintStatus, type ComplaintSummary } from '@civictrack/shared';
import { BellOff, CircleCheck, Clock, FileText, Plus, Wrench } from 'lucide-react';
import { useState } from 'react';
import { Link, Navigate, NavLink, Outlet, useParams } from 'react-router';
import { MapView } from '../../components/shared/MapView';
import { PriorityBadge, StatusBadge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { Card } from '../../components/ui/Card';
import { EmptyState } from '../../components/ui/EmptyState';
import { Select } from '../../components/ui/Field';
import { PageHeader, Pagination, Stats } from '../../components/ui/Parts';
import { Spinner } from '../../components/ui/Spinner';
import { cn } from '../../lib/cn';
import { date, dateTime } from '../../lib/format';
import { useAccount } from '../account/api';
import { FollowUpPanel } from '../feedback/Feedback';
import { FormError } from '../account/Frame';
import { useGetAttachmentQuery, useGetComplaintQuery, useGetComplaintsQuery, useGetNotificationsQuery, useGetSummaryQuery, useGetTimelineQuery, useReadAllNotificationsMutation, useReadNotificationMutation } from './api';

const tabs = [['/my', 'Overview'], ['/my/report', 'Report'], ['/my/complaints', 'Complaints'], ['/my/map', 'Map'], ['/my/feedback', 'Feedback'], ['/my/notifications', 'Notifications']] as const;
const statusName = (s: ComplaintStatus) => s.replace('_', ' ').replace(/^./, (c) => c.toUpperCase());
const Loading = () => <div className="grid place-items-center py-16"><Spinner /></div>;

/** Real citizen accounts only. The server checks the same on every request. */
export const PortalLayout = () => {
  const { user, loading } = useAccount();
  if (loading) return <Loading />;
  if (!user) return <Navigate to="/login" replace />;
  if (user.role !== 'citizen') return <Navigate to="/account" replace />;
  return (
    <div className="mx-auto max-w-5xl px-4 py-6">
      <nav aria-label="My reports" className="mb-6 relative flex gap-1 overflow-x-auto border-b border-line">
        {tabs.map(([to, label]) => (
          <NavLink key={to} to={to} end={to === '/my'} className={({ isActive }) => cn('flex min-h-11 items-center whitespace-nowrap border-b-2 px-3 text-sm', isActive ? 'border-teal-600 font-semibold' : 'border-transparent text-muted')}>{label}{label === 'Notifications' && <Unread />}</NavLink>
        ))}
      </nav>
      <p className="mb-5 rounded-control bg-tint p-3 text-sm">The department reviews each report and assigns it. You can follow its status here.</p>
      <Outlet />
    </div>
  );
};

const reportLink = <Link to="/my/report" className="flex min-h-11 items-center gap-2 rounded-control bg-civic-900 px-4 text-sm font-medium text-white"><Plus aria-hidden className="size-4" />Report an issue</Link>;

const Row = ({ item }: { item: ComplaintSummary }) => (
  <li>
    <Link to={`/my/complaints/${item.id}`} className="flex min-h-14 items-center justify-between gap-3 py-2">
      <span><span className="block text-sm font-medium">{item.title}</span><span className="text-xs text-muted">{item.id}, {date(item.createdAt)}, {item.ward}</span></span>
      <StatusBadge status={item.status} />
    </Link>
  </li>
);

export const MyOverview = () => {
  const { data, error } = useGetSummaryQuery();
  const { data: notes } = useGetNotificationsQuery();
  return (
    <>
      <PageHeader title="My reports" action={reportLink} />
      <FormError error={error} />
      {!data ? !error && <Loading /> : (
        <>
          <Stats items={[
            { label: 'Submitted by you', value: data.total, icon: FileText, to: '/my/complaints' },
            { label: 'Waiting', value: data.waiting, icon: Clock },
            { label: 'In progress', value: data.inProgress, icon: Wrench },
            { label: 'Resolved', value: data.resolved, icon: CircleCheck },
          ]} />
          <div className="grid items-start gap-4 lg:grid-cols-2">
            <Card>
              <h2 className="mb-2">Recent complaints</h2>
              {data.recent.length === 0 ? <p className="text-sm text-muted">You have not reported anything yet.</p>
                : <ul className="divide-y divide-line">{data.recent.map((c) => <Row key={c.id} item={c} />)}</ul>}
            </Card>
            <Card>
              <h2 className="mb-2">Recent notifications</h2>
              {!notes?.length ? <p className="text-sm text-muted">Nothing yet.</p>
                : <ul className="divide-y divide-line">{notes.slice(0, 5).map((n) => <li key={n.id} className="py-2"><p className="text-sm font-medium">{n.title}</p><p className="text-xs text-muted">{n.message}, {dateTime(n.at)}</p></li>)}</ul>}
            </Card>
          </div>
        </>
      )}
    </>
  );
};

export const MyComplaints = () => {
  const [page, setPage] = useState(1);
  const [status, setStatus] = useState<ComplaintStatus | ''>('');
  const { data, error } = useGetComplaintsQuery({ page, ...(status && { status }) });
  return (
    <>
      <PageHeader title="My complaints" action={reportLink} />
      <div className="mb-4 max-w-xs">
        <Select label="Status" value={status} onChange={(e) => { setStatus(e.target.value as ComplaintStatus | ''); setPage(1); }}>
          <option value="">All</option>
          {COMPLAINT_STATUSES.map((s) => <option key={s} value={s}>{statusName(s)}</option>)}
        </Select>
      </div>
      <FormError error={error} />
      {!data ? !error && <Loading /> : data.items.length === 0 ? <EmptyState icon={FileText} title="Nothing to show" description="Reports you submit appear here." /> : (
        <Card><ul className="divide-y divide-line">{data.items.map((c) => <Row key={c.id} item={c} />)}</ul></Card>
      )}
      {data && <Pagination page={page} pages={Math.ceil(data.meta.total / data.meta.limit)} onChange={setPage} />}
    </>
  );
};

/** "base" is the record the file belongs to, such as /complaints/CT-… or /assignments/…, so the server can check access. */
export const AttachmentView = ({ base, file }: { base: string; file: Attachment }) => {
  const { data: url, error } = useGetAttachmentQuery({ base, attachmentId: file.id });
  if (error) return <p className="text-sm text-danger-700">{file.name} could not be loaded.</p>;
  if (!url) return <Spinner />;
  return file.kind === 'photo'
    ? <a href={url} download={file.name}><img src={url} alt={file.name} className="size-32 rounded-control border border-line object-cover" /></a>
    : <a href={url} download={file.name} className="link text-sm">{file.name}</a>;
};

export const MyComplaint = () => {
  const id = useParams().id!;
  const { data: c, error } = useGetComplaintQuery(id);
  const { data: timeline } = useGetTimelineQuery(id);
  if (error) return <EmptyState icon={FileText} title="Complaint not found" description="It may belong to another account." action={<Link className="link" to="/my/complaints">Back to my complaints</Link>} />;
  if (!c) return <Loading />;
  return (
    <>
      <PageHeader title={c.title} description={`Tracking ID ${c.id}`} />
      <div className="mb-4 flex flex-wrap gap-2"><StatusBadge status={c.status} /><PriorityBadge priority={c.priority} /></div>
      <FollowUpPanel key={`${c.id}-${c.followUp?.ratings.length}-${c.status}`} complaint={c} />
      {c.rejectionReason && <p className="mb-4 rounded-control bg-warn-50 p-3 text-sm text-warn-700">Rejected: {c.rejectionReason}</p>}
      <div className="grid items-start gap-4 lg:grid-cols-2">
        <Card className="flex flex-col gap-3">
          <h2>Details</h2>
          <p className="text-sm">{c.description}</p>
          <p className="text-sm text-muted">{c.category}, {c.department}<br />{c.address}, {c.ward}<br />Reported {dateTime(c.createdAt)}, due {date(c.dueDate)}</p>
          {c.attachments.length > 0 && <div className="flex flex-wrap items-center gap-3">{c.attachments.map((f) => <AttachmentView key={f.id} base={`/complaints/${c.id}`} file={f} />)}</div>}
        </Card>
        <div className="flex flex-col gap-4">
          <Card>
            <h2 className="mb-2">Timeline</h2>
            <ol className="flex flex-col gap-2">{timeline?.map((t) => <li key={t.at}><p className="text-sm font-medium">{statusName(t.status)}</p><p className="text-xs text-muted">{dateTime(t.at)}{t.remarks && `, ${t.remarks}`}</p></li>)}</ol>
          </Card>
          <MapView className="h-64" pins={[{ id: c.id, title: c.title, status: c.status, lat: c.lat, lng: c.lng }]} />
        </div>
      </div>
    </>
  );
};

export const MyNotifications = ({ base = '/my/complaints' }: { base?: string }) => {
  const { data, error } = useGetNotificationsQuery();
  const [read] = useReadNotificationMutation();
  const [readAll] = useReadAllNotificationsMutation();
  return (
    <>
      <PageHeader title="Notifications" description={data && `${data.filter((n) => !n.read).length} unread`} action={<Button variant="secondary" size="sm" onClick={() => readAll()}>Mark all read</Button>} />
      <FormError error={error} />
      {!data ? !error && <Loading /> : data.length === 0 ? <EmptyState icon={BellOff} title="You are up to date" description="Updates on complaints appear here." /> : (
        <ul className="flex flex-col gap-2">{data.map((n) => (
          <li key={n.id}>
            <Card className={cn('flex flex-wrap items-center gap-3', !n.read && 'border-l-4 border-l-teal-600')}>
              <div className="min-w-0 flex-1"><h3>{n.title}{!n.read && <span className="sr-only"> (unread)</span>}</h3><p className="text-sm">{n.message}</p><p className="text-xs text-muted">{dateTime(n.at)}</p></div>
              {n.complaintId && <Link className="link text-sm" to={`${base}/${n.complaintId}`} onClick={() => { if (!n.read) void read(n.id); }}>Open</Link>}
              {!n.read && <Button variant="ghost" size="sm" onClick={() => read(n.id)}>Mark read</Button>}
            </Card>
          </li>
        ))}</ul>
      )}
    </>
  );
};
