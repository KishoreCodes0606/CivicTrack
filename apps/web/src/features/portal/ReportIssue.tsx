import { zodResolver } from '@hookform/resolvers/zod';
import { complaintSchema, FILE_LIMITS } from '@civictrack/shared';
import { LocateFixed, MailWarning, X } from 'lucide-react';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { Link, useNavigate } from 'react-router';
import { LocationPicker } from '../../components/shared/MapView';
import { Button } from '../../components/ui/Button';
import { Card } from '../../components/ui/Card';
import { EmptyState } from '../../components/ui/EmptyState';
import { Input, Select, Textarea } from '../../components/ui/Field';
import { PageHeader } from '../../components/ui/Parts';
import { useAccount, useGetWardsQuery } from '../account/api';
import { FormError } from '../account/Frame';
import { AddressTools } from '../maps/AddressTools';
import { useCreateComplaintMutation, useGetCategoriesQuery } from './api';

const fields = complaintSchema.omit({ lat: true, lng: true, submissionId: true });
const newId = () => Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, '0')).join('');

type Kind = keyof typeof FILE_LIMITS;

export const Files = ({ kind, label, hint, files, onChange }: { kind: Kind; label: string; hint: string; files: File[]; onChange: (f: File[]) => void }) => {
  const [error, setError] = useState('');
  const limit = FILE_LIMITS[kind];
  const add = (picked: File[]) => {
    const good = picked.filter((f) => (limit.types as readonly string[]).includes(f.type) && f.size <= limit.bytes);
    const next = [...files, ...good].slice(0, limit.count);
    setError(next.length < files.length + picked.length ? `Some files were left out: up to ${limit.count}, each at most ${limit.bytes / 1024 / 1024} MB.` : '');
    onChange(next);
  };
  return (
    <div className="flex flex-col gap-2">
      <Input label={label} hint={hint} error={error || undefined} type="file" multiple accept={limit.types.join(',')}
        onChange={(e) => { add(Array.from(e.target.files ?? [])); e.target.value = ''; }} />
      <ul className="flex flex-col gap-1">{files.map((f, i) => (
        <li key={`${f.name}-${i}`} className="flex items-center justify-between gap-2 text-sm">
          <span className="truncate">{f.name}</span>
          <button type="button" aria-label={`Remove ${f.name}`} className="grid size-9 cursor-pointer place-items-center" onClick={() => onChange(files.filter((_, x) => x !== i))}><X aria-hidden className="size-4" /></button>
        </li>
      ))}</ul>
    </div>
  );
};

export const ReportIssue = () => {
  const user = useAccount().user!;
  const categories = useGetCategoriesQuery();
  const wards = useGetWardsQuery();
  const [create, { error, isLoading }] = useCreateComplaintMutation();
  const navigate = useNavigate();
  // One ID per form, so a double click or a retry cannot file the same report twice.
  const [submissionId] = useState(newId);
  const [point, setPoint] = useState<{ lat: number; lng: number } | null>(null);
  const [photos, setPhotos] = useState<File[]>([]);
  const [documents, setDocuments] = useState<File[]>([]);
  const [locationError, setLocationError] = useState('');
  const { register, handleSubmit, setValue, formState: { errors } } = useForm({
    resolver: zodResolver(fields),
    defaultValues: { title: '', categoryId: '', description: '', areaId: user.areaId ?? '', address: '' },
  });

  if (!user.emailVerified) return <EmptyState icon={MailWarning} title="Verify your email first" description="Reports are accepted from verified accounts only." action={<Link className="link" to="/account">Send the link again</Link>} />;

  const locate = () => navigator.geolocation.getCurrentPosition(
    (p) => { setPoint({ lat: p.coords.latitude, lng: p.coords.longitude }); setLocationError(''); },
    () => setLocationError('Your location is not available. Select it on the map instead.'),
  );

  const submit = handleSubmit(async (values) => {
    if (!point) return setLocationError('Select the location on the map.');
    const body = new FormData();
    for (const [key, value] of Object.entries({ ...values, ...point, submissionId })) body.append(key, String(value));
    for (const f of photos) body.append('photos', f);
    for (const f of documents) body.append('documents', f);
    const result = await create(body);
    if (result.data) navigate(`/my/complaints/${result.data.id}`);
  });

  return (
    <>
      <PageHeader title="Report an issue" description="Tell us what is wrong and where." />
      <form noValidate onSubmit={submit} className="grid items-start gap-4 lg:grid-cols-2">
        <Card className="flex flex-col gap-4">
          <h2>The problem</h2>
          <Input label="Title" hint="Others nearby can see the title, so leave out names and house numbers." error={errors.title?.message} {...register('title')} />
          <Select key={`c${categories.data?.length}`} label="Category" error={errors.categoryId?.message} {...register('categoryId')}>
            <option value="">Choose a category</option>{categories.data?.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </Select>
          <Textarea label="Description" hint="What is wrong, and since when?" error={errors.description?.message} {...register('description')} />
          <Files kind="photo" label="Photos (up to 5)" hint="JPEG, PNG or WebP. Location data inside photos is removed." files={photos} onChange={setPhotos} />
          <Files kind="document" label="Documents (optional, up to 2)" hint="PDF. Stored exactly as sent, including any details inside." files={documents} onChange={setDocuments} />
        </Card>
        <Card className="flex flex-col gap-4">
          <h2>The place</h2>
          <Select key={`w${wards.data?.length}`} label="Ward" error={errors.areaId?.message} {...register('areaId')}>
            <option value="">Choose a ward</option>{wards.data?.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}
          </Select>
          <Input label="Address or landmark" error={errors.address?.message} {...register('address')} />
          <Button variant="secondary" onClick={locate}><LocateFixed aria-hidden className="size-4" />Use my location</Button>
          <AddressTools point={point} onPick={(p) => { setPoint(p); setLocationError(''); }} onAddress={(a) => setValue('address', a, { shouldValidate: true })} />
          <LocationPicker value={point} onChange={(p) => { setPoint(p); setLocationError(''); }} />
          <p role="status" className={locationError ? 'text-sm text-danger-700' : 'text-sm text-muted'}>{locationError || (point ? `Selected ${point.lat.toFixed(5)}, ${point.lng.toFixed(5)}` : 'Select the spot on the map.')}</p>
          <FormError error={error ?? categories.error ?? wards.error} />
          <Button type="submit" size="lg" loading={isLoading}>Submit complaint</Button>
        </Card>
      </form>
    </>
  );
};
