import { SearchX } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { useSearchParams } from 'react-router';
import { useDb } from '../../app/store';
import { LifecycleRail } from '../../components/shared/LifecycleRail';
import { MapView } from '../../components/shared/MapView';
import { StatusBadge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { Card } from '../../components/ui/Card';
import { EmptyState } from '../../components/ui/EmptyState';
import { Input, Select } from '../../components/ui/Field';
import { PageHeader, Pagination } from '../../components/ui/Parts';
import { publicView } from '../../domain/rules';
import { date } from '../../lib/format';
import { stageOf } from '../complaints/stage';

const Page = ({ children }: { children: ReactNode }) => <div className="mx-auto max-w-6xl px-4 py-10">{children}</div>;

export const About = () => (
  <Page>
    <PageHeader title="About CivicTrack" />
    <div className="flex max-w-prose flex-col gap-4">
      <p>Reporting a broken road or a leaking pipe often means visiting an office, and then not knowing who is dealing with it. CivicTrack puts the report, the responsible department and the progress in one place.</p>
      <p>Citizens report problems. Department officers review and assign them. Field staff fix them and record evidence. A super admin configures departments, areas and deadlines.</p>
      <p>CivicTrack is an independent prototype. It is not connected to any government authority.</p>
    </div>
  </Page>
);

const stages = [
  ['Report', 'You describe the problem, pin it on the map and add photos.'], ['Register', 'It gets a unique ID and goes to the department for its category.'],
  ['Review', 'An officer accepts it, or rejects it with a reason.'], ['Assign', 'A field worker receives it with a priority and deadline.'],
  ['Resolve', 'The worker fixes it and uploads an after photo.'], ['Verify', 'You rate the work, or reopen it within 7 days.'], ['Close', 'The record is closed and its history is kept.'],
];

export const HowItWorks = () => (
  <Page>
    <PageHeader title="How it works" description="Seven stages from a report to a closed record." />
    <Card className="mb-6"><LifecycleRail current={7} /></Card>
    <ol className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      {stages.map(([name, text], i) => <li key={name}><Card className="h-full"><h2>{i + 1}. {name}</h2><p className="mt-1 text-muted">{text}</p></Card></li>)}
    </ol>
  </Page>
);

export const Explore = () => {
  const db = useDb();
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState('');
  const [ward, setWard] = useState('');
  const [status, setStatus] = useState('');
  const [page, setPage] = useState(1);
  const items = db.complaints.filter((c) => c.status !== 'rejected' && (!category || c.categoryId === category) && (!ward || c.areaId === ward)
    && (!status || (status === 'done') === (c.status === 'resolved' || c.status === 'closed'))
    && `${c.id} ${c.title}`.toLowerCase().includes(query.toLowerCase())).map((c) => publicView(db, c));
  const pages = Math.max(1, Math.ceil(items.length / 12));
  const current = Math.min(page, pages);
  const set = (fn: (v: string) => void) => (e: { target: { value: string } }) => { fn(e.target.value); setPage(1); };
  return (
    <Page>
      <PageHeader title="Explore issues" description="Locations are approximate, and no personal details are shown." />
      <div className="mb-4 grid gap-3 sm:grid-cols-4">
        <Input label="Search" value={query} onChange={set(setQuery)} placeholder="Title or ID" />
        <Select label="Category" value={category} onChange={set(setCategory)}><option value="">All categories</option>{db.categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</Select>
        <Select label="Ward" value={ward} onChange={set(setWard)}><option value="">All wards</option>{db.areas.filter((a) => a.type === 'ward').map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</Select>
        <Select label="Progress" value={status} onChange={set(setStatus)}><option value="">Any</option><option value="open">Not yet resolved</option><option value="done">Resolved</option></Select>
      </div>
      <MapView pins={items} />
      <p className="my-4 text-sm text-muted">{items.length} issues</p>
      {items.length === 0 ? <EmptyState icon={SearchX} title="No issues match" description="Try a different search or clear a filter." /> : (
        <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {items.slice((current - 1) * 12, current * 12).map((c) => (
            <li key={c.id}><Card className="lift h-full"><StatusBadge status={c.status} /><h3 className="mt-3">{c.title}</h3><p className="text-sm text-muted">{c.category}</p><p className="text-sm text-muted">{c.ward}, {date(c.createdAt)}</p></Card></li>
          ))}
        </ul>
      )}
      <Pagination page={current} pages={pages} onChange={setPage} />
    </Page>
  );
};

export const Track = () => {
  const db = useDb();
  const [params, setParams] = useSearchParams();
  const id = params.get('id') ?? '';
  const [value, setValue] = useState(id);
  const found = db.complaints.find((c) => c.id === id.trim().toUpperCase() && c.status !== 'rejected');
  const view = found && publicView(db, found);
  const example = db.complaints[0]?.id;
  return (
    <Page>
      <PageHeader title="Track a complaint" description="Enter the ID you received when you reported it." />
      <form className="mb-6 flex max-w-md items-end gap-3" onSubmit={(e) => { e.preventDefault(); setParams({ id: value.trim() }); }}>
        <div className="flex-1"><Input label="Complaint ID" value={value} onChange={(e) => setValue(e.target.value)} hint={example && `For example ${example}`} required /></div>
        <Button type="submit" className="mb-6">Track</Button>
      </form>
      {id && !view && <EmptyState icon={SearchX} title="No complaint with that ID" description="Check the ID. It looks like CT-2026-ABC123." />}
      {view && (
        <Card>
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2"><div><h2>{view.title}</h2><p className="text-sm text-muted">{view.id}, {view.category}, {view.ward}</p></div><StatusBadge status={view.status} /></div>
          <LifecycleRail current={stageOf(view.status)} />
          <p className="mt-4 text-sm text-muted">Reported {date(view.createdAt)}{view.resolvedAt && `, resolved ${date(view.resolvedAt)}`}</p>
        </Card>
      )}
    </Page>
  );
};
