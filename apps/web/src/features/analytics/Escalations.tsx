import { ShieldAlert } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router';
import { Badge } from '../../components/ui/Badge';
import { Card } from '../../components/ui/Card';
import { EmptyState } from '../../components/ui/EmptyState';
import { Select } from '../../components/ui/Field';
import { PageHeader, Pagination } from '../../components/ui/Parts';
import { Spinner } from '../../components/ui/Spinner';
import { dateTime } from '../../lib/format';
import { FormError } from '../account/Frame';
import { useGetEscalationsQuery } from './api';

export const Escalations = ({ base }: { base: string }) => {
  const [state, setState] = useState<'open' | 'all'>('open');
  const [page, setPage] = useState(1);
  const { data, error } = useGetEscalationsQuery({ state, page });
  return (
    <>
      <PageHeader title="Escalations" description="Overdue complaints, and those escalated by hand." />
      <div className="mb-4 max-w-xs">
        <Select label="Show" value={state} onChange={(e) => { setState(e.target.value as 'open' | 'all'); setPage(1); }}>
          <option value="open">Open</option><option value="all">Open and past</option>
        </Select>
      </div>
      <FormError error={error} />
      {!data ? !error && <Spinner /> : data.items.length === 0 ? <EmptyState icon={ShieldAlert} title="Nothing escalated" description="Overdue complaints appear here." /> : (
        <ul className="flex flex-col gap-2">{data.items.map((e) => (
          <li key={e.id}><Card className="flex flex-col gap-1">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <Link className="link text-sm font-medium" to={`${base}/${e.complaintId}`}>{e.title}</Link>
              <span className="flex gap-2"><Badge tone={e.level === 2 ? 'danger' : 'warn'}>{e.level === 2 ? 'With Super Admin' : 'With officer'}</Badge>{!e.open && <Badge>Closed</Badge>}</span>
            </div>
            <p className="text-sm">{e.reason}</p>
            <p className="text-xs text-muted">{e.complaintId}, {dateTime(e.at)}{e.resolvedAt && `, closed ${dateTime(e.resolvedAt)}`}</p>
          </Card></li>
        ))}</ul>
      )}
      {data && <Pagination page={page} pages={Math.ceil(data.meta.total / data.meta.limit)} onChange={setPage} />}
    </>
  );
};
