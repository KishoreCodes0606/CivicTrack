import { zodResolver } from '@hookform/resolvers/zod';
import { CircleCheck, Clock, FileText, LocateFixed, MailWarning, Plus, Star, Wrench } from 'lucide-react';
import { motion } from 'motion/react';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { Link, useNavigate } from 'react-router';
import { z } from 'zod';
import { storageFull, submitComplaint, useAppDispatch, useDb, useUser } from '../../app/store';
import { LocationPicker } from '../../components/shared/MapView';
import { StatusBadge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { Card } from '../../components/ui/Card';
import { EmptyState } from '../../components/ui/EmptyState';
import { Input, Select, Textarea } from '../../components/ui/Field';
import { PageHeader, PhotoInput, Stars, Stats } from '../../components/ui/Parts';
import { useToast } from '../../components/ui/Toast';
import { isOpen, visibleTo } from '../../domain/rules';
import { date, dateTime } from '../../lib/format';

const reportButton = <Link to="/citizen/report" className="flex min-h-11 items-center gap-2 rounded-control bg-civic-900 px-4 text-sm font-medium text-white transition-transform hover:-translate-y-0.5"><Plus aria-hidden className="size-4" />Report an issue</Link>;

export const CitizenOverview = () => {
  const db = useDb();
  const user = useUser()!;
  const mine = visibleTo(db, user);
  const notices = db.notices.filter((n) => n.userId === user.id).slice(0, 5);
  return (
    <>
      <PageHeader title={`Hello, ${user.name.split(' ')[0]}`} description="Here is where your reports stand." action={reportButton} />
      <Stats items={[
        { label: 'Submitted by you', value: mine.length, icon: FileText, to: '/citizen/complaints' },
        { label: 'Waiting', value: mine.filter((c) => ['submitted', 'under_review', 'reopened'].includes(c.status)).length, icon: Clock },
        { label: 'In progress', value: mine.filter((c) => c.status === 'assigned' || c.status === 'in_progress').length, icon: Wrench },
        { label: 'Resolved', value: mine.filter((c) => c.status === 'resolved' || c.status === 'closed').length, icon: CircleCheck },
      ]} />
      <div className="grid items-start gap-4 lg:grid-cols-2">
        <Card>
          <h2 className="mb-2">Recent complaints</h2>
          {mine.length === 0 && <p className="text-sm text-muted">You have not reported anything yet.</p>}
          <ul className="divide-y divide-line">{mine.slice(0, 5).map((c) => (
            <li key={c.id}><Link to={`/citizen/complaints/${c.id}`} className="flex min-h-14 items-center justify-between gap-3 py-2"><span><span className="block text-sm font-medium">{c.title}</span><span className="text-xs text-muted">{date(c.createdAt)}{isOpen(c) ? `, due ${date(c.dueAt)}` : ''}</span></span><StatusBadge status={c.status} /></Link></li>
          ))}</ul>
        </Card>
        <Card>
          <h2 className="mb-2">Recent notifications</h2>
          {notices.length === 0 && <p className="text-sm text-muted">Nothing yet.</p>}
          <ul className="divide-y divide-line">{notices.map((n) => <li key={n.id} className="py-2"><p className="text-sm font-medium">{n.title}</p><p className="text-xs text-muted">{n.message}, {dateTime(n.at)}</p></li>)}</ul>
        </Card>
      </div>
    </>
  );
};

const schema = z.object({
  title: z.string().trim().min(8, 'Use at least 8 characters.').max(100, 'Keep the title under 100 characters.'),
  categoryId: z.string().min(1, 'Choose a category.'),
  description: z.string().trim().min(20, 'Describe the problem in at least 20 characters.').max(2000, 'Keep it under 2000 characters.'),
  areaId: z.string().min(1, 'Choose a ward.'),
  address: z.string().trim().min(5, 'Enter the street or a landmark.'),
});

export const Report = () => {
  const db = useDb();
  const user = useUser()!;
  const dispatch = useAppDispatch();
  const navigate = useNavigate();
  const toast = useToast();
  const [point, setPoint] = useState<{ lat: number; lng: number } | null>(null);
  const [photos, setPhotos] = useState<string[]>([]);
  const [documents, setDocuments] = useState<string[]>([]);
  const [locationError, setLocationError] = useState('');
  const { register, handleSubmit, formState: { errors } } = useForm({ resolver: zodResolver(schema), defaultValues: { title: '', categoryId: '', description: '', areaId: user.areaId ?? '', address: '' } });

  if (!user.verified) return <EmptyState icon={MailWarning} title="Verify your email first" description="Reports are accepted from verified accounts only." action={<Link className="link" to="/citizen/profile">Go to my profile</Link>} />;

  const locate = () => navigator.geolocation.getCurrentPosition(
    (p) => { setPoint({ lat: p.coords.latitude, lng: p.coords.longitude }); setLocationError(''); },
    () => setLocationError('Your location is not available. Select it on the map instead.'),
  );
  const submit = handleSubmit((values) => {
    if (!point) return setLocationError('Select the location on the map.');
    try {
      const id = dispatch(submitComplaint({ ...values, ...point, photos, documents }));
      toast(storageFull ? 'Submitted, but browser storage is full, so it will not survive a reload.' : `Submitted as ${id}`, storageFull);
      navigate(`/citizen/complaints/${id}`);
    } catch (error) { toast((error as Error).message, true); }
  });

  return (
    <>
      <PageHeader title="Report an issue" description="Tell us what is wrong and where." />
      <motion.form noValidate onSubmit={submit} className="grid items-start gap-4 lg:grid-cols-2">
        <Card className="flex flex-col gap-4">
          <h2>The problem</h2>
          <Input label="Title" error={errors.title?.message} {...register('title')} />
          <Select label="Category" error={errors.categoryId?.message} {...register('categoryId')}><option value="">Choose a category</option>{db.categories.filter((c) => c.active).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</Select>
          <Textarea label="Description" hint="What is wrong, and since when?" error={errors.description?.message} {...register('description')} />
          <PhotoInput label="Photos (up to 5)" photos={photos} onChange={setPhotos} />
          <Input label="Supporting documents (optional, PDF)" type="file" accept="application/pdf" multiple hint="Demo mode records file names only."
            onChange={(e) => setDocuments(Array.from(e.target.files ?? []).filter((f) => f.type === 'application/pdf').slice(0, 2).map((f) => f.name))} />
        </Card>
        <Card className="flex flex-col gap-4">
          <h2>The place</h2>
          <Select label="Ward" error={errors.areaId?.message} {...register('areaId')}><option value="">Choose a ward</option>{db.areas.filter((a) => a.type === 'ward' && a.active).map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</Select>
          <Input label="Address or landmark" error={errors.address?.message} {...register('address')} />
          <Button variant="secondary" onClick={locate}><LocateFixed aria-hidden className="size-4" />Use my location</Button>
          <LocationPicker value={point} onChange={(p) => { setPoint(p); setLocationError(''); }} />
          <p role="status" className={locationError ? 'text-sm text-danger-700' : 'text-sm text-muted'}>{locationError || (point ? `Selected ${point.lat.toFixed(5)}, ${point.lng.toFixed(5)}` : 'Select the spot on the map.')}</p>
          <Button type="submit" size="lg">Submit complaint</Button>
        </Card>
      </motion.form>
    </>
  );
};

export const FeedbackHistory = () => {
  const db = useDb();
  const user = useUser()!;
  const items = visibleTo(db, user).flatMap((c) => c.feedback.map((f) => ({ ...f, complaint: c }))).sort((a, b) => b.at.localeCompare(a.at));
  return (
    <>
      <PageHeader title="Feedback history" />
      {items.length === 0 ? <EmptyState icon={Star} title="No feedback yet" description="Rate a complaint once it is resolved." /> : (
        <ul className="flex flex-col gap-3">{items.map((f) => (
          <li key={`${f.complaint.id}-${f.at}`}><Card><Link className="link" to={`/citizen/complaints/${f.complaint.id}`}>{f.complaint.title}</Link><Stars value={f.rating} /><p className="text-sm">{f.comment}</p><p className="text-xs text-muted">{date(f.at)}</p></Card></li>
        ))}</ul>
      )}
    </>
  );
};
