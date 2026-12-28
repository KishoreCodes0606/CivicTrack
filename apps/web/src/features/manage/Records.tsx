import { areaSchema, categorySchema, departmentSchema, type AdminArea, type AdminDepartment } from '@civictrack/shared';
import { ClipboardList, Plus } from 'lucide-react';
import { useState } from 'react';
import { Button } from '../../components/ui/Button';
import { EmptyState } from '../../components/ui/EmptyState';
import { Input } from '../../components/ui/Field';
import { Modal } from '../../components/ui/Modal';
import { PageHeader } from '../../components/ui/Parts';
import { Spinner } from '../../components/ui/Spinner';
import { Table, type Column } from '../../components/ui/Table';
import { FormError } from '../account/Frame';
import { useGetRecordsQuery, useGetUsersQuery, useSaveRecordMutation, type Kind } from './api';
import { ActiveBadge, blank, RecordFields, words, type Draft, type Row } from './fields';

const config = {
  departments: { title: 'Departments', noun: 'department', schema: departmentSchema },
  categories: { title: 'Categories', noun: 'category', schema: categorySchema },
  areas: { title: 'Areas', noun: 'area', schema: areaSchema },
} as const;

/** One list and form for departments, categories and areas. */
export const Records = ({ kind }: { kind: Kind }) => {
  const { title, noun, schema } = config[kind];
  const { data, error } = useGetRecordsQuery(kind);
  const departments = (useGetRecordsQuery('departments').data ?? []) as AdminDepartment[];
  const areas = (useGetRecordsQuery('areas').data ?? []) as AdminArea[];
  const [draft, setDraft] = useState<Draft | null>(null);
  const officers = useGetUsersQuery({ page: 1, limit: 50, role: 'dept_admin' }, { skip: kind !== 'departments' }).data?.items ?? [];
  const [search, setSearch] = useState('');
  const [save, saving] = useSaveRecordMutation();
  const [problem, setProblem] = useState('');

  const open = (row: Draft) => { saving.reset(); setProblem(''); setDraft({ ...row }); };
  const send = async (value: Draft) => {
    const { id, ...body } = value;
    const checked = schema.safeParse(body);
    if (!checked.success) return setProblem(checked.error.issues[0]!.message);
    setProblem('');
    const result = await save({ kind, id, body: checked.data });
    if (!result.error) setDraft(null);
  };

  const nameOf = (list: { id: string; name: string }[], id: string | null) => list.find((x) => x.id === id)?.name ?? 'None';
  const extra: Column<Row>[] = {
    departments: [{ header: 'Responsibilities', cell: (r: Row) => r.description || 'None' }],
    categories: [{ header: 'Department', cell: (r: Row) => nameOf(departments, r.departmentId) }, { header: 'Priority', cell: (r: Row) => words(r.defaultPriority) }],
    areas: [{ header: 'Type', cell: (r: Row) => words(r.type) }, { header: 'Parent', cell: (r: Row) => nameOf(areas, r.parentId) }],
  }[kind];
  const columns: Column<Row>[] = [
    { header: 'Name', cell: (r) => r.name },
    ...extra,
    { header: 'Status', cell: (r) => <ActiveBadge active={r.active} /> },
    { header: 'Actions', cell: (r) => <span className="flex flex-wrap gap-1">
      <Button variant="ghost" size="sm" aria-label={`Edit ${r.name}`} onClick={() => open(r)}>Edit</Button>
      <Button variant="ghost" size="sm" aria-label={`${r.active ? 'Deactivate' : 'Activate'} ${r.name}`} onClick={() => save({ kind, id: r.id, body: { active: !r.active } })}>{r.active ? 'Deactivate' : 'Activate'}</Button>
    </span> },
  ];
  const rows = (data as Row[] | undefined)?.filter((r) => r.name.toLowerCase().includes(search.toLowerCase()));

  return (
    <>
      <PageHeader title={title} action={<Button size="sm" onClick={() => open(blank[kind])}><Plus aria-hidden className="size-4" />Add {noun}</Button>} />
      <div className="mb-4 max-w-sm"><Input label="Search" value={search} onChange={(e) => setSearch(e.target.value)} /></div>
      <FormError error={error ?? (draft ? undefined : saving.error)} />
      {!rows ? !error && <Spinner /> : (
        <Table caption={title} rows={rows} rowKey={(r) => r.id} columns={columns} empty={<EmptyState icon={ClipboardList} title="No matches" description="Change the search or add a record." />} />
      )}
      <Modal open={!!draft} title={`${draft?.id ? 'Edit' : 'Add'} ${noun}`} onClose={() => setDraft(null)}>
        {draft && (
          <form noValidate className="flex flex-col gap-3" onSubmit={(e) => { e.preventDefault(); void send(draft); }}>
            <RecordFields kind={kind} draft={draft} set={(change) => setDraft({ ...draft, ...change })} lists={{
              departments: departments.filter((d) => d.active || d.id === draft.departmentId).map((d) => [d.id, d.name]),
              areas: areas.map((a) => [a.id, a.name]),
              officers: officers.filter((u) => u.departmentId === draft.id && u.active).map((u) => [u.id, u.fullName]),
            }} />
            {problem && <p role="alert" className="text-sm text-danger-700">{problem}</p>}
            <FormError error={saving.error} />
            <Button type="submit" loading={saving.isLoading}>Save {noun}</Button>
          </form>
        )}
      </Modal>
    </>
  );
};
