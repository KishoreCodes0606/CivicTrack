import type { GroupFigures, Period, ReportType } from '@civictrack/shared';
import { CircleCheck, ClipboardList, Download, Printer, ShieldAlert, Star, Target, Timer, RotateCcw } from 'lucide-react';
import { useState } from 'react';
import { ChartCard } from '../../components/shared/Charts';
import { Button } from '../../components/ui/Button';
import { Card } from '../../components/ui/Card';
import { Select } from '../../components/ui/Field';
import { PageHeader, Stats } from '../../components/ui/Parts';
import { Spinner } from '../../components/ui/Spinner';
import { Table, type Column } from '../../components/ui/Table';
import { useAccount } from '../account/api';
import { FormError } from '../account/Frame';
import { words } from '../manage/fields';
import { useGetEmployeesQuery, useGetFiguresQuery, useGetGroupsQuery, useLazyGetReportQuery } from './api';

const periods: [Period, string][] = [['30', 'Last 30 days'], ['90', 'Last 90 days'], ['365', 'Last year'], ['all', 'Everything']];
export const duration = (hours: number | null) => (hours === null ? 'n/a' : hours < 48 ? `${hours} h` : `${Math.round((hours / 24) * 10) / 10} days`);

export const Analytics = () => {
  const admin = useAccount().user?.role === 'super_admin';
  const [days, setDays] = useState<Period>('90');
  const figures = useGetFiguresQuery(days);
  const groups = useGetGroupsQuery(days).data ?? [];
  const staff = useGetEmployeesQuery(days).data ?? [];
  const [report, reporting] = useLazyGetReportQuery();
  const groupName = admin ? 'Department' : 'Category';

  const download = async (type: ReportType) => {
    const result = await report({ type, days });
    if (!result.data) return;
    const link = document.createElement('a');
    link.href = result.data;
    link.download = `${type}.csv`;
    link.click();
    // Left a moment, so the browser has started the download first.
    setTimeout(() => URL.revokeObjectURL(result.data!), 1000);
  };

  const groupColumns: Column<GroupFigures>[] = [
    { header: groupName, cell: (g) => g.name }, { header: 'Total', cell: (g) => g.total }, { header: 'Open', cell: (g) => g.open },
    { header: 'Overdue', cell: (g) => g.overdue }, { header: 'Resolved', cell: (g) => g.resolved }, { header: 'Average time', cell: (g) => duration(g.avgResolutionHours) },
  ];
  const data = figures.data;

  return (
    <>
      <PageHeader title="Analytics and reports" description="By the date each complaint was reported." action={
        <Button variant="secondary" size="sm" onClick={() => window.print()}><Printer aria-hidden className="size-4" />Print or save PDF</Button>
      } />
      <div className="mb-4 max-w-xs">
        <Select label="Period" value={days} onChange={(e) => setDays(e.target.value as Period)}>
          {periods.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </Select>
      </div>
      <div className="no-print mb-5 flex flex-wrap gap-2">
        {(['complaints', 'departments', 'employees'] as const).map((type) => (
          <Button key={type} variant="secondary" size="sm" loading={reporting.isFetching && reporting.originalArgs?.type === type} onClick={() => download(type)}>
            <Download aria-hidden className="size-4" />{type === 'complaints' ? 'Complaints' : type === 'departments' ? (admin ? 'Departments' : 'Categories') : 'Field staff'} CSV
          </Button>
        ))}
      </div>
      <FormError error={figures.error ?? reporting.error} />
      {!data ? !figures.error && <Spinner /> : (
        <>
          <Stats items={[
            { label: 'Complaints', value: data.total, icon: ClipboardList },
            { label: 'Resolved', value: data.resolved, icon: CircleCheck },
            { label: 'Overdue now', value: data.overdue, icon: ShieldAlert, alert: true },
            { label: 'Average resolution', value: duration(data.avgResolutionHours), icon: Timer },
            { label: 'Average rating out of 5', value: data.avgRating ?? 'n/a', icon: Star },
            { label: 'Times reopened', value: data.reopened, icon: RotateCcw },
            { label: 'Resolved on time', value: data.onTimePercent === null ? 'n/a' : `${data.onTimePercent}%`, icon: Target },
          ]} />
          <div className="mb-4 grid gap-4 lg:grid-cols-2">
            <ChartCard title="Last 8 weeks" kind="line" rows={data.weekly} series={[{ key: 'submitted', label: 'Submitted' }, { key: 'resolved', label: 'Resolved' }]} />
            <ChartCard title="By status" kind="bar" rows={data.byStatus.map((s) => ({ name: words(s.name), count: s.count }))} series={[{ key: 'count', label: 'Complaints' }]} />
          </div>
        </>
      )}
      <Card className="mb-4"><h2 className="mb-3">By {groupName.toLowerCase()}</h2>
        <Table caption={`By ${groupName.toLowerCase()}`} rows={groups} rowKey={(g) => g.name} columns={groupColumns} empty={<p className="text-sm text-muted">Nothing to show.</p>} />
      </Card>
      <Card><h2 className="mb-3">Field staff</h2>
        <Table caption="Field staff figures" rows={staff} rowKey={(s) => s.name} empty={<p className="text-sm text-muted">No field staff yet.</p>} columns={[
          { header: 'Name', cell: (s) => s.name }, { header: 'Open', cell: (s) => s.open }, { header: 'Overdue', cell: (s) => s.overdue },
          { header: 'Completed', cell: (s) => s.completed }, { header: 'Average time', cell: (s) => duration(s.avgResolutionHours) },
        ]} />
      </Card>
    </>
  );
};
