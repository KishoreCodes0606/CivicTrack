import { Unread } from '../live/Live';
import { declineSchema, resolveSchema, updateSchema, type TaskAction, type TaskRecord, type TaskSummary } from '@civictrack/shared';
import { ClipboardList } from 'lucide-react';
import { useState } from 'react';
import { Link, Navigate, NavLink, Outlet, useParams } from 'react-router';
import { MapView } from '../../components/shared/MapView';
import { PriorityBadge, StatusBadge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { Card } from '../../components/ui/Card';
import { EmptyState } from '../../components/ui/EmptyState';
import { Textarea } from '../../components/ui/Field';
import { PageHeader } from '../../components/ui/Parts';
import { Spinner } from '../../components/ui/Spinner';
import { cn } from '../../lib/cn';
import { dateTime } from '../../lib/format';
import { useAccount } from '../account/api';
import { FormError } from '../account/Frame';
import { words } from '../manage/fields';
import { AttachmentView } from '../portal/Portal';
import { Files } from '../portal/ReportIssue';
import { useActOnTaskMutation, useGetTaskQuery, useGetTasksQuery } from './api';
import { WorkList } from './WorkList';

const tabs = [['', 'My tasks'], ['/map', 'Map'], ['/history', 'History'], ['/notifications', 'Notifications']] as const;
const Loading = () => <div className="grid place-items-center py-16"><Spinner /></div>;

/** Real field staff accounts only. The server checks the same, and the assignee, on every request. */
export const TaskLayout = () => {
  const { user, loading } = useAccount();
  if (loading) return <Loading />;
  if (!user) return <Navigate to="/login" replace />;
  if (user.role !== 'field_staff') return <Navigate to="/account" replace />;
  return (
    <div className="mx-auto max-w-2xl px-4 py-4">
      <nav aria-label="Tasks" className="relative mb-5 flex gap-1 overflow-x-auto border-b border-line">
        {tabs.map(([path, label]) => (
          <NavLink key={path} to={`/tasks${path}`} end={!path} className={({ isActive }) => cn('flex min-h-11 items-center whitespace-nowrap border-b-2 px-3 text-sm', isActive ? 'border-teal-600 font-semibold' : 'border-transparent text-muted')}>{label}{label === 'Notifications' && <Unread />}</NavLink>
        ))}
      </nav>
      <Outlet />
    </div>
  );
};

const Item = ({ task }: { task: TaskSummary }) => (
  <li>
    <Link to={`/tasks/${task.id}`} className="block">
      <Card className="flex flex-col gap-1">
        <span className="font-medium">{task.complaint.title}</span>
        <span className="text-xs text-muted">{task.complaint.id}, {task.complaint.ward}, due {dateTime(task.complaint.dueDate)}</span>
        <span className="flex flex-wrap gap-2 pt-1">
          {task.state === 'declined' || task.state === 'reassigned' ? <span className="text-xs text-muted">{words(task.state)}</span> : <StatusBadge status={task.complaint.status} />}
          <PriorityBadge priority={task.complaint.priority} />
        </span>
      </Card>
    </Link>
  </li>
);

export const TaskList = ({ state }: { state: 'active' | 'past' }) => {
  const { data, error } = useGetTasksQuery(state);
  return (
    <>
      <PageHeader title={state === 'active' ? 'My tasks' : 'Past tasks'} description={state === 'active' ? 'Due soonest first.' : undefined} />
      <FormError error={error} />
      {!data ? !error && <Loading /> : data.length === 0
        ? <EmptyState icon={ClipboardList} title="Nothing here" description={state === 'active' ? 'New assignments appear here.' : 'Finished and handed-over tasks appear here.'} />
        : <ul className="flex flex-col gap-3">{data.map((t) => <Item key={t.id} task={t} />)}</ul>}
    </>
  );
};

/** Exactly the steps the server allows now. Each sends the version that was on screen. */
const Actions = ({ task }: { task: TaskRecord }) => {
  const [open, setOpen] = useState<'decline' | 'update' | 'resolve' | null>(null);
  const [text, setText] = useState('');
  const [photos, setPhotos] = useState<File[]>([]);
  const [problem, setProblem] = useState('');
  const [act, acting] = useActOnTaskMutation();
  const can = (a: TaskAction) => task.allowed.includes(a);
  const choose = (next: typeof open) => { acting.reset(); setProblem(''); setText(''); setPhotos([]); setOpen(next); };
  const step = (path: string) => act({ id: task.id, path, body: { version: task.version } });

  const submit = async () => {
    const version = task.version;
    const checked = open === 'decline' ? declineSchema.safeParse({ version, reason: text })
      : open === 'update' ? updateSchema.safeParse({ version, note: text })
        : resolveSchema.safeParse({ version, description: text });
    if (!checked.success) return setProblem(checked.error.issues[0]!.message);
    if (open === 'resolve' && photos.length === 0) return setProblem('Add at least one "after" photo.');
    setProblem('');
    let body: object | FormData = checked.data;
    if (open !== 'decline') {
      const form = new FormData();
      for (const [key, value] of Object.entries(checked.data)) form.append(key, String(value));
      for (const photo of photos) form.append('photos', photo);
      body = form;
    }
    const result = await act({ id: task.id, path: open === 'update' ? 'updates' : open!, body });
    if (!result.error) choose(null);
  };

  if (task.allowed.length === 0) return null;
  return (
    <Card className="flex flex-col gap-3">
      {!open && (
        <>
          {can('accept') && <Button size="lg" loading={acting.isLoading} onClick={() => step('accept')}>Accept task</Button>}
          {can('start') && <Button size="lg" loading={acting.isLoading} onClick={() => step('start')}>Start work</Button>}
          {can('resolve') && <Button size="lg" onClick={() => choose('resolve')}>Mark resolved</Button>}
          {can('update') && <Button size="lg" variant="secondary" onClick={() => choose('update')}>Add progress</Button>}
          {can('decline') && <Button variant="secondary" onClick={() => choose('decline')}>Decline task</Button>}
          <FormError error={acting.error} />
        </>
      )}
      {open && (
        <form noValidate className="flex flex-col gap-3" onSubmit={(e) => { e.preventDefault(); void submit(); }}>
          <Textarea label={open === 'decline' ? 'Why can’t you take this?' : open === 'update' ? 'Progress note' : 'What did you fix?'} value={text} onChange={(e) => setText(e.target.value)} />
          {open !== 'decline' && <Files kind="photo" label={open === 'resolve' ? '"After" photos (1 to 5)' : 'Photos (optional, up to 5)'} hint="JPEG, PNG or WebP." files={photos} onChange={setPhotos} />}
          {problem && <p role="alert" className="text-sm text-danger-700">{problem}</p>}
          <FormError error={acting.error} />
          <Button type="submit" size="lg" loading={acting.isLoading}>{open === 'decline' ? 'Send and decline' : open === 'update' ? 'Save progress' : 'Resolve complaint'}</Button>
          <Button variant="secondary" onClick={() => choose(null)}>Cancel</Button>
        </form>
      )}
    </Card>
  );
};

export const TaskPage = () => {
  const id = useParams().id!;
  const { data: task, error } = useGetTaskQuery(id);
  if (error) return <EmptyState icon={ClipboardList} title="Task not found" description="It may have been given to someone else." action={<Link className="link" to="/tasks">Back to my tasks</Link>} />;
  if (!task) return <Loading />;
  const c = task.complaint;
  const base = `/assignments/${task.id}`;
  return (
    <div className="flex flex-col gap-4">
      <PageHeader title={c.title} description={`${c.id}, due ${dateTime(c.dueDate)}`} />
      <div className="flex flex-wrap items-center gap-2"><StatusBadge status={c.status} /><PriorityBadge priority={c.priority} /><span className="text-sm text-muted">Your task: {words(task.state)}</span></div>
      {task.reopenReason && <p className="rounded-control bg-warn-50 p-3 text-sm text-warn-700">Reopened by the citizen: {task.reopenReason}</p>}
      <Actions key={task.version} task={task} />
      <Card className="flex flex-col gap-3">
        <h2>The problem</h2>
        <p className="text-sm">{c.description}</p>
        <p className="text-sm text-muted">{c.category}<br />{c.address}, {c.ward}</p>
        {c.attachments.length > 0 && <div className="flex flex-wrap items-center gap-3">{c.attachments.map((f) => <AttachmentView key={f.id} base={base} file={f} />)}</div>}
      </Card>
      <MapView className="h-64" pins={[{ id: c.id, title: c.title, status: c.status, lat: c.lat, lng: c.lng }]} />
      <Card className="flex flex-col gap-3"><h2>Your work</h2><WorkList work={task.work} base={base} /></Card>
    </div>
  );
};
