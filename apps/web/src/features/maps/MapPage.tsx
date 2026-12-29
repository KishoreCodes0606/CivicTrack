import { COMPLAINT_STATUSES, type ComplaintStatus } from '@civictrack/shared';
import { useState } from 'react';
import { Link } from 'react-router';
import { MapView, type Bounds, type Pin } from '../../components/shared/MapView';
import { StatusBadge } from '../../components/ui/Badge';
import { Card } from '../../components/ui/Card';
import { Select } from '../../components/ui/Field';
import { PageHeader } from '../../components/ui/Parts';
import { useAccount } from '../account/api';
import { FormError } from '../account/Frame';
import { words } from '../manage/fields';
import { useGetDepartmentOptionsQuery } from '../office/api';
import { useGetCategoriesQuery } from '../portal/api';
import { useGetMapQuery } from './api';

/** One map for every role. The server decides what each may see; "base" is where a pin's record opens. */
export const MapPage = ({ base }: { base: string }) => {
  const { user } = useAccount();
  const [bounds, setBounds] = useState<Bounds | null>(null);
  const [status, setStatus] = useState<ComplaintStatus | ''>('');
  const [category, setCategory] = useState('');
  const [department, setDepartment] = useState('');
  const admin = user?.role === 'super_admin';
  const categories = useGetCategoriesQuery().data ?? [];
  const departments = useGetDepartmentOptionsQuery(undefined, { skip: !admin }).data ?? [];
  const { data, currentData, error } = useGetMapQuery(
    { ...bounds!, ...(status && { status }), ...(category && { category }), ...(department && { department }) },
    { skip: !bounds },
  );
  // The last result stays on screen while the next area loads.
  const pins = (currentData ?? data)?.pins ?? [];
  const onMap: Pin[] = pins.map((p, i) => ({
    id: p.ref ?? `other-${i}`, title: p.title, status: p.status, lat: p.lat, lng: p.lng, other: p.ref === null,
    ...(p.ref && { to: `${base}/${p.ref}` }),
    // A task's reference is an internal ID, so it is not shown.
    ...(base === '/tasks' && { note: 'Your task' }),
  }));
  const citizen = user?.role === 'citizen';

  return (
    <>
      <PageHeader title="Map" description={citizen ? 'Your reports, and others nearby at an approximate place (dashed circles).' : 'Complaints in the area shown.'} />
      <div className="mb-3 grid max-w-3xl gap-3 sm:grid-cols-3">
        <Select label="Status" value={status} onChange={(e) => setStatus(e.target.value as ComplaintStatus | '')}>
          <option value="">All</option>{COMPLAINT_STATUSES.map((s) => <option key={s} value={s}>{words(s)}</option>)}
        </Select>
        <Select label="Category" value={category} onChange={(e) => setCategory(e.target.value)}>
          <option value="">All</option>{categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </Select>
        {admin && (
          <Select label="Department" value={department} onChange={(e) => setDepartment(e.target.value)}>
            <option value="">All</option>{departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
          </Select>
        )}
      </div>
      <FormError error={error} />
      <MapView pins={onMap} onBounds={setBounds} className="h-[60dvh]" />
      <p role="status" className="mt-2 text-sm text-muted">{data?.more ? 'Showing the first 500. Zoom in to see the rest.' : `${pins.length} in this area.`}</p>
      {/* The same pins as a list, for keyboard and screen reader users. */}
      <ul className="mt-3 flex flex-col gap-2">{pins.slice(0, 20).map((p, i) => (
        <li key={p.ref ?? i}>
          <Card className="flex items-center justify-between gap-3">
            <span className="min-w-0 text-sm">{p.ref ? <Link className="link" to={`${base}/${p.ref}`}>{p.title}</Link> : <span className="font-medium">{p.title}</span>}
              <span className="block text-xs text-muted">{p.category}, {p.ward}{p.ref ? '' : ', reported by someone else'}</span></span>
            <StatusBadge status={p.status} />
          </Card>
        </li>
      ))}</ul>
    </>
  );
};
