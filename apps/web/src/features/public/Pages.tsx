import { SearchX } from 'lucide-react';
import type { PublicComplaint } from '@civictrack/shared';
import { useState, type ReactNode } from 'react';
import { Link, useSearchParams } from 'react-router';
import { LifecycleRail } from '../../components/shared/LifecycleRail';
import { MapView } from '../../components/shared/MapView';
import { StatusBadge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { Card } from '../../components/ui/Card';
import { EmptyState } from '../../components/ui/EmptyState';
import { Input, Select } from '../../components/ui/Field';
import { PageHeader, Pagination } from '../../components/ui/Parts';
import { Spinner } from '../../components/ui/Spinner';
import { date } from '../../lib/format';
import { FormError } from '../account/Frame';
import { stageOf } from '../complaints/stage';
import { toPins, useGetPublicListQuery, useGetPublicMapQuery, useGetPublicOneQuery, useGetPublicOptionsQuery } from './api';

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

const Item = ({ item }: { item: PublicComplaint }) => (
  <Card className="lift h-full">
    <StatusBadge status={item.status} />
    <h3 className="mt-3"><Link className="link" to={`/track?id=${item.id}`}>{item.title}</Link></h3>
    <p className="text-sm text-muted">{item.category}</p><p className="text-sm text-muted">{item.ward}, {date(item.reported)}</p>
  </Card>
);

export const Explore = () => {
  const options = useGetPublicOptionsQuery().data;
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('');
  const [area, setArea] = useState('');
  const [status, setStatus] = useState<'' | 'open' | 'resolved'>('');
  const [page, setPage] = useState(1);
  const list = useGetPublicListQuery({ page, ...(search && { search }), ...(category && { category }), ...(area && { area }), ...(status && { status }) });
  const map = useGetPublicMapQuery();
  const set = <T,>(fn: (v: T) => void) => (e: { target: { value: string } }) => { fn(e.target.value as T); setPage(1); };
  return (
    <Page>
      <PageHeader title="Explore issues" description="Locations are approximate. Titles are written by the people who report the issues." />
      <div className="mb-4 grid gap-3 sm:grid-cols-4">
        <Input label="Search titles" value={search} onChange={set(setSearch)} />
        <Select label="Category" value={category} onChange={set(setCategory)}><option value="">All categories</option>{options?.categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</Select>
        <Select label="Ward" value={area} onChange={set(setArea)}><option value="">All wards</option>{options?.wards.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</Select>
        <Select label="Progress" value={status} onChange={set(setStatus)}><option value="">Any</option><option value="open">Not yet resolved</option><option value="resolved">Resolved</option></Select>
      </div>
      <MapView pins={toPins(map.data ?? [])} />
      <FormError error={list.error} />
      {!list.data ? !list.error && <Spinner /> : (
        <>
          <p className="my-4 text-sm text-muted">{list.data.meta.total} issues</p>
          {list.data.items.length === 0 ? <EmptyState icon={SearchX} title="No issues match" description="Try a different search or clear a filter." />
            : <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{list.data.items.map((c) => <li key={c.id}><Item item={c} /></li>)}</ul>}
          <Pagination page={page} pages={Math.ceil(list.data.meta.total / list.data.meta.limit)} onChange={setPage} />
        </>
      )}
    </Page>
  );
};

export const Track = () => {
  const [params, setParams] = useSearchParams();
  const id = (params.get('id') ?? '').trim();
  const [value, setValue] = useState(id);
  const { currentData: found, error, isFetching } = useGetPublicOneQuery(id, { skip: !id });
  const missing = (error as { status?: number } | undefined)?.status === 404;
  return (
    <Page>
      <PageHeader title="Track a complaint" description="Enter the ID you received when you reported it." />
      <form className="mb-6 flex max-w-md items-end gap-3" onSubmit={(e) => { e.preventDefault(); setParams({ id: value.trim() }); }}>
        <div className="flex-1"><Input label="Complaint ID" value={value} onChange={(e) => setValue(e.target.value)} hint="It looks like CT-2026-ABC123." required /></div>
        <Button type="submit" className="mb-6">Track</Button>
      </form>
      {id && missing && <EmptyState icon={SearchX} title="No complaint with that ID" description="Check the ID and try again." />}
      {!missing && <FormError error={error} />}
      {isFetching && !found && <Spinner />}
      {found && (
        <Card>
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2"><div><h2>{found.title}</h2><p className="text-sm text-muted">{found.id}, {found.category}, {found.ward}</p></div><StatusBadge status={found.status} /></div>
          {found.status !== 'rejected' && <LifecycleRail current={stageOf(found.status)} />}
          <p className="mt-4 text-sm text-muted">Reported {date(found.reported)}{found.resolved && `, resolved ${date(found.resolved)}`}</p>
        </Card>
      )}
    </Page>
  );
};
