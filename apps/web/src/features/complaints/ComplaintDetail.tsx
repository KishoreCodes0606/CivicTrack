import { Navigation, Printer, SearchX } from 'lucide-react';
import { motion } from 'motion/react';
import { useParams } from 'react-router';
import { useDb, useUser } from '../../app/store';
import { LifecycleRail } from '../../components/shared/LifecycleRail';
import { MapView } from '../../components/shared/MapView';
import { Badge, PriorityBadge, StatusBadge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { Card } from '../../components/ui/Card';
import { EmptyState } from '../../components/ui/EmptyState';
import { Gallery, PageHeader, Stars } from '../../components/ui/Parts';
import { isOverdue, visibleTo } from '../../domain/rules';
import { date, dateTime } from '../../lib/format';
import { ActionPanel } from './ActionPanel';
import { stageOf } from './stage';

export const ComplaintDetail = () => {
  const { id } = useParams();
  const db = useDb();
  const user = useUser()!;
  const c = visibleTo(db, user).find((x) => x.id === id);
  if (!c) return <EmptyState icon={SearchX} title="Complaint not found" description="It does not exist, or you do not have access to it." />;

  const internal = user.role !== 'citizen';
  const name = (userId: string) => {
    const who = db.users.find((u) => u.id === userId);
    // Citizens see the role, not staff names.
    return !who ? 'System' : internal ? who.name : who.id === user.id ? 'You' : who.role === 'field_staff' ? 'Field staff' : 'Department';
  };
  const timeline = [
    ...c.history.filter((h) => internal || !h.internal).map((h) => ({ at: h.at, by: h.by, status: h.status, text: h.remarks, photos: [] as string[], hidden: h.internal })),
    ...c.updates.filter((u) => internal || !u.internal).map((u) => ({ at: u.at, by: u.by, status: undefined, text: u.note, photos: u.photos, hidden: u.internal })),
  ].sort((a, b) => b.at.localeCompare(a.at));
  const facts = [
    ['Category', db.categories.find((x) => x.id === c.categoryId)?.name], ['Department', db.departments.find((x) => x.id === c.departmentId)?.name],
    ['Ward', db.areas.find((x) => x.id === c.areaId)?.name], ['Address', c.address], ['Reported', dateTime(c.createdAt)], ['Deadline', date(c.dueAt)],
    ...(internal ? [['Citizen', db.users.find((u) => u.id === c.citizenId)?.name]] : []),
  ];

  return (
    <>
      <PageHeader title={c.title} description={c.id} action={<Button variant="secondary" size="sm" onClick={() => window.print()}><Printer aria-hidden className="size-4" />Print or save PDF</Button>} />
      <div className="mb-4 flex flex-wrap gap-2">
        <StatusBadge status={c.status} /><PriorityBadge priority={c.priority} />
        {isOverdue(c) && <Badge tone="danger">Overdue</Badge>}
        {c.escalated && <Badge tone="warn">Escalated</Badge>}
        {c.reopenCount > 0 && <Badge>Reopened {c.reopenCount}×</Badge>}
      </div>
      {c.status !== 'rejected' && <Card className="mb-4"><LifecycleRail current={stageOf(c.status)} /></Card>}
      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <div className="flex min-w-0 flex-col gap-4">
          <Card className="flex flex-col gap-3">
            <p>{c.description}</p>
            <dl className="grid gap-x-6 gap-y-2 text-sm sm:grid-cols-2">
              {facts.map(([k, v]) => <div key={k}><dt className="text-muted">{k}</dt><dd className="font-medium">{v}</dd></div>)}
            </dl>
            <Gallery photos={c.photos} label="Reported photo" />
            {c.documents.length > 0 && <p className="text-sm text-muted">Documents: {c.documents.join(', ')}</p>}
          </Card>
          {c.resolution && (
            <Card className="flex flex-col gap-3 border-teal-600/40">
              <h2>Resolution</h2><p>{c.resolution.description}</p><Gallery photos={c.resolution.photos} label="After repair" />
            </Card>
          )}
          {c.feedback.map((f) => <Card key={f.at}><h3 className="mb-1">Citizen feedback</h3><Stars value={f.rating} />{f.comment && <p className="mt-1 text-sm">{f.comment}</p>}</Card>)}
          <MapView pins={[c]} className="h-64" />
          <a className="link inline-flex min-h-11 items-center gap-2" target="_blank" rel="noreferrer" href={`https://www.openstreetmap.org/directions?to=${c.lat}%2C${c.lng}`}><Navigation aria-hidden className="size-4" />Get directions</a>
        </div>
        <div className="flex flex-col gap-4">
          <ActionPanel key={c.id} complaint={c} />
          <Card>
            <h2 className="mb-3">Timeline</h2>
            <ol className="border-l-2 border-line">
              {timeline.map((t, i) => (
                <motion.li key={`${t.at}-${i}`} initial={{ opacity: 0, x: -8 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: Math.min(i, 8) * 0.04 }} className="relative pb-4 pl-4 last:pb-0">
                  <span aria-hidden className="absolute -left-[7px] top-1 size-3 rounded-full border-2 border-surface bg-teal-600" />
                  {t.status ? <StatusBadge status={t.status} /> : <Badge tone="info">Update</Badge>}
                  {t.hidden && <span className="ml-2 text-xs text-muted">Internal</span>}
                  {t.text && <p className="mt-1 text-sm">{t.text}</p>}
                  <Gallery photos={t.photos} label="Progress photo" />
                  <p className="text-xs text-muted">{name(t.by)}, {dateTime(t.at)}</p>
                </motion.li>
              ))}
            </ol>
          </Card>
        </div>
      </div>
    </>
  );
};
