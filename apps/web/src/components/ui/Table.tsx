import type { ReactNode } from 'react';

export type Column<Row> = { header: string; cell: (row: Row) => ReactNode };

type Props<Row> = { caption: string; columns: Column<Row>[]; rows: Row[]; rowKey: (row: Row) => string; empty: ReactNode };

/** Table from the sm breakpoint up; stacked label and value pairs on phones. */
export const Table = <Row,>({ caption, columns, rows, rowKey, empty }: Props<Row>) => {
  if (rows.length === 0) return <>{empty}</>;
  return (
    <>
      <div className="hidden overflow-x-auto rounded-panel border border-line bg-surface sm:block">
        <table className="w-full text-left text-sm">
          <caption className="sr-only">{caption}</caption>
          <thead className="border-b border-line text-muted">
            <tr>{columns.map((c) => <th key={c.header} scope="col" className="px-4 py-3 font-medium">{c.header}</th>)}</tr>
          </thead>
          <tbody className="divide-y divide-line">
            {rows.map((row) => (
              <tr key={rowKey(row)}>{columns.map((c) => <td key={c.header} className="px-4 py-3">{c.cell(row)}</td>)}</tr>
            ))}
          </tbody>
        </table>
      </div>
      <ul aria-label={caption} className="divide-y divide-line rounded-panel border border-line bg-surface sm:hidden">
        {rows.map((row) => (
          <li key={rowKey(row)}>
            <dl className="grid grid-cols-[auto_1fr] items-center gap-x-4 gap-y-2 p-4 text-sm">
              {columns.map((c) => (
                <div key={c.header} className="contents">
                  <dt className="text-muted">{c.header}</dt>
                  <dd className="min-w-0 break-words">{c.cell(row)}</dd>
                </div>
              ))}
            </dl>
          </li>
        ))}
      </ul>
    </>
  );
};
