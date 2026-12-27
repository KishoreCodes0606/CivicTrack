import { useState } from 'react';
import { Bar, BarChart, CartesianGrid, LabelList, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Button } from '../ui/Button';
import { Card } from '../ui/Card';

const tick = { fill: 'var(--color-muted)', fontSize: 12 };
const tooltip = { background: 'var(--color-surface)', border: '1px solid var(--color-line)', borderRadius: 8, color: 'var(--color-ink)' };

type Row = Record<string, string | number>;
type Props = { title: string; rows: Row[]; series: { key: string; label: string }[]; kind: 'bar' | 'line' };

// Validated pair for light and dark surfaces (dataviz palette check).
const colors = ['#2a6fb8', '#c96a12'];

export const ChartCard = ({ title, rows, series, kind }: Props) => {
  const [table, setTable] = useState(false);
  return (
    <Card>
      <div className="mb-3 flex items-center justify-between gap-2">
        <h2>{title}</h2>
        <Button variant="ghost" size="sm" className="no-print" onClick={() => setTable(!table)}>{table ? 'Show chart' : 'Show table'}</Button>
      </div>
      {series.length > 1 && !table && (
        <ul className="mb-2 flex gap-4 text-sm text-muted">
          {series.map((s, i) => <li key={s.key} className="flex items-center gap-2"><span aria-hidden className="size-3 rounded-full" style={{ background: colors[i] }} />{s.label}</li>)}
        </ul>
      )}
      {table ? (
        <table className="w-full text-sm">
          <thead className="text-left text-muted"><tr><th scope="col">Group</th>{series.map((s) => <th scope="col" key={s.key}>{s.label}</th>)}</tr></thead>
          <tbody>{rows.map((r) => <tr key={r.name} className="border-t border-line"><th scope="row" className="py-1.5 text-left font-normal">{r.name}</th>{series.map((s) => <td key={s.key} className="tabular-nums">{r[s.key]}</td>)}</tr>)}</tbody>
        </table>
      ) : (
        <ResponsiveContainer width="100%" height={kind === 'bar' ? Math.max(180, rows.length * 40) : 240}>
          {kind === 'bar' ? (
            <BarChart data={rows} layout="vertical" margin={{ right: 32 }}>
              <XAxis type="number" hide /><YAxis type="category" dataKey="name" width={130} tick={tick} axisLine={false} tickLine={false} />
              <Tooltip contentStyle={tooltip} cursor={{ fill: 'var(--color-tint)' }} />
              {series.map((s, i) => <Bar key={s.key} dataKey={s.key} name={s.label} fill={colors[i]} radius={[0, 4, 4, 0]} barSize={18}><LabelList dataKey={s.key} position="right" fill="var(--color-ink)" fontSize={12} /></Bar>)}
            </BarChart>
          ) : (
            <LineChart data={rows} margin={{ right: 12, left: -24 }}>
              <CartesianGrid stroke="var(--color-line)" vertical={false} />
              <XAxis dataKey="name" tick={tick} axisLine={false} tickLine={false} /><YAxis allowDecimals={false} tick={tick} axisLine={false} tickLine={false} />
              <Tooltip contentStyle={tooltip} />
              {series.map((s, i) => <Line key={s.key} type="monotone" dataKey={s.key} name={s.label} stroke={colors[i]} strokeWidth={2} dot={{ r: 4 }} />)}
            </LineChart>
          )}
        </ResponsiveContainer>
      )}
    </Card>
  );
};
