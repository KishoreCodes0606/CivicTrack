import { COMPLAINT_STATUSES, PRIORITIES } from '@civictrack/shared';
import { Download, Map as MapIcon, SearchX, Table2 } from 'lucide-react';
import { useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { useDb, useUser } from '../../app/store';
import { MapView } from '../../components/shared/MapView';
import { PriorityBadge, StatusBadge, Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { EmptyState } from '../../components/ui/EmptyState';
import { Input, Select } from '../../components/ui/Field';
import { PageHeader, Pagination } from '../../components/ui/Parts';
import { Table } from '../../components/ui/Table';
import { activeAssignment, isOpen, isOverdue, visibleTo } from '../../domain/rules';
import type { Complaint } from '../../domain/types';
import { date, downloadCsv } from '../../lib/format';

const label = (v: string) => (v[0]!.toUpperCase() + v.slice(1)).replace('_', ' ');

type Props = { title: string; detail: string; filter?: (c: Complaint, userId: string) => boolean };

export const ComplaintList = ({ title, detail, filter }: Props) => {
  const db = useDb();
  const user = useUser()!;
  const [params, setParams] = useSearchParams();
  const [page, setPage] = useState(1);
  const [map, setMap] = useState(false);
  const get = (key: string) => params.get(key) ?? '';
  const set = (key: string) => (e: { target: { value: string } }) => {
    const next = new URLSearchParams(params);
    if (e.target.value) next.set(key, e.target.value); else next.delete(key);
    setParams(next, { replace: true });
    setPage(1);
  };
  const name = (list: { id: string; name: string }[], id?: string) => list.find((x) => x.id === id)?.name ?? '';

  const rows = visibleTo(db, user)
    .filter((c) => (!filter || filter(c, user.id))
      && `${c.id} ${c.title}`.toLowerCase().includes(get('q').toLowerCase())
      && (!get('status') || (get('status') === 'open' ? isOpen(c) : c.status === get('status')))
      && (!get('category') || c.categoryId === get('category'))
      && (!get('priority') || c.priority === get('priority'))
      && (!get('ward') || c.areaId === get('ward'))
      && (!get('from') || c.createdAt.slice(0, 10) >= get('from'))
      && (!get('overdue') || isOverdue(c)))
    .sort((a, b) => get('sort') === 'due' ? a.dueAt.localeCompare(b.dueAt)
      : (get('sort') === 'old' ? 1 : -1) * a.createdAt.localeCompare(b.createdAt));

  const pages = Math.max(1, Math.ceil(rows.length / 10));
  const current = Math.min(page, pages);
  const exportRows = () => downloadCsv('complaints', [['ID', 'Title', 'Status', 'Priority', 'Category', 'Ward', 'Created', 'Due', 'Overdue'],
    ...rows.map((c) => [c.id, c.title, label(c.status), label(c.priority), name(db.categories, c.categoryId), name(db.areas, c.areaId), date(c.createdAt), date(c.dueAt), isOverdue(c) ? 'Yes' : 'No'])]);

  return (
    <>
      <PageHeader title={title} description={`${rows.length} complaints`} action={<>
        <Button variant="secondary" size="sm" onClick={() => setMap(!map)}>{map ? <Table2 aria-hidden className="size-4" /> : <MapIcon aria-hidden className="size-4" />}{map ? 'List' : 'Map'}</Button>
        <Button variant="secondary" size="sm" onClick={exportRows} disabled={!rows.length}><Download aria-hidden className="size-4" />Export CSV</Button>
      </>} />
      <div className="no-print mb-4 grid gap-3 sm:grid-cols-3 lg:grid-cols-4">
        <Input label="Search" value={get('q')} onChange={set('q')} placeholder="ID or title" />
        <Select label="Status" value={get('status')} onChange={set('status')}><option value="">All</option><option value="open">Any open</option>{COMPLAINT_STATUSES.map((s) => <option key={s} value={s}>{label(s)}</option>)}</Select>
        <Select label="Category" value={get('category')} onChange={set('category')}><option value="">All</option>{db.categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</Select>
        <Select label="Priority" value={get('priority')} onChange={set('priority')}><option value="">All</option>{PRIORITIES.map((p) => <option key={p} value={p}>{label(p)}</option>)}</Select>
        <Select label="Ward" value={get('ward')} onChange={set('ward')}><option value="">All</option>{db.areas.filter((a) => a.type === 'ward').map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</Select>
        <Input label="Reported since" type="date" value={get('from')} onChange={set('from')} />
        <Select label="Deadline" value={get('overdue')} onChange={set('overdue')}><option value="">All</option><option value="1">Overdue only</option></Select>
        <Select label="Sort" value={get('sort')} onChange={set('sort')}><option value="">Newest first</option><option value="old">Oldest first</option><option value="due">Deadline first</option></Select>
      </div>
      {map ? <MapView pins={rows.map((c) => ({ ...c, to: `${detail}/${c.id}` }))} className="h-[32rem]" /> : (
        <>
          <Table caption={title} rows={rows.slice((current - 1) * 10, current * 10)} rowKey={(c) => c.id}
            empty={<EmptyState icon={SearchX} title="Nothing here" description="No complaints match. Clear a filter to see more." />}
            columns={[
              { header: 'Complaint', cell: (c) => <><Link to={`${detail}/${c.id}`} className="link">{c.title}</Link><span className="block text-xs text-muted">{c.id}, {date(c.createdAt)}</span></> },
              { header: 'Status', cell: (c) => <StatusBadge status={c.status} /> },
              { header: 'Priority', cell: (c) => <PriorityBadge priority={c.priority} /> },
              ...(user.role === 'dept_admin' || user.role === 'super_admin' ? [{ header: 'Assigned to', cell: (c: Complaint) => name(db.users, activeAssignment(c)?.employeeId) || <span className="text-muted">Nobody</span> }] : []),
              { header: 'Due', cell: (c) => isOverdue(c) ? <Badge tone="danger">Overdue {date(c.dueAt)}</Badge> : date(c.dueAt) },
            ]} />
          <Pagination page={current} pages={pages} onChange={setPage} />
        </>
      )}
    </>
  );
};
