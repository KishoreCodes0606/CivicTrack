import { inviteUserSchema, ROLES, STAFF_ROLES, updateUserSchema, type AdminArea, type AdminDepartment, type AdminUser, type Role } from '@civictrack/shared';
import { Plus, Users as UsersIcon } from 'lucide-react';
import { useState } from 'react';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { EmptyState } from '../../components/ui/EmptyState';
import { Input, Select } from '../../components/ui/Field';
import { Modal } from '../../components/ui/Modal';
import { PageHeader, Pagination } from '../../components/ui/Parts';
import { Spinner } from '../../components/ui/Spinner';
import { Table, type Column } from '../../components/ui/Table';
import { roleName } from '../../lib/format';
import { useAccount } from '../account/api';
import { FormError } from '../account/Frame';
import { useGetRecordsQuery, useGetUsersQuery, useInviteUserMutation, useResendInviteMutation, useUpdateUserMutation } from './api';
import { ActiveBadge, Checks, type Draft } from './fields';

const isStaff = (role: Role) => (STAFF_ROLES as readonly string[]).includes(role);
const blank: Draft = { fullName: '', email: '', role: 'field_staff', departmentId: '', areaIds: [] };

export const Users = () => {
  const me = useAccount().user;
  const [page, setPage] = useState(1);
  const [role, setRole] = useState<Role | ''>('');
  const [search, setSearch] = useState('');
  const [draft, setDraft] = useState<Draft | null>(null);
  const [problem, setProblem] = useState('');
  const { data, error } = useGetUsersQuery({ page, ...(role && { role }), ...(search && { search }) });
  const departments = (useGetRecordsQuery('departments').data ?? []) as AdminDepartment[];
  const areas = (useGetRecordsQuery('areas').data ?? []) as AdminArea[];
  const [invite, inviting] = useInviteUserMutation();
  const [update, updating] = useUpdateUserMutation();
  const [resend, resent] = useResendInviteMutation();

  const open = (value: Draft) => { inviting.reset(); updating.reset(); setProblem(''); setDraft(value); };
  const set = (change: Draft) => setDraft({ ...draft!, ...change });

  const send = async () => {
    const { id, invitePending, fullName, email, role: newRole, departmentId, areaIds, phone } = draft!;
    const fields = { fullName, role: newRole, departmentId, areaIds, ...(invitePending !== false && { email }) };
    const checked = id ? updateUserSchema.safeParse({ ...fields, phone }) : inviteUserSchema.safeParse(fields);
    if (!checked.success) return setProblem(checked.error.issues[0]!.message);
    setProblem('');
    const result = id ? await update({ id, body: checked.data }) : await invite(checked.data as never);
    if (!result.error) setDraft(null);
  };

  const columns: Column<AdminUser>[] = [
    { header: 'Name', cell: (u) => u.fullName },
    { header: 'Email', cell: (u) => u.email },
    { header: 'Role', cell: (u) => roleName[u.role] },
    { header: 'Department', cell: (u) => departments.find((d) => d.id === u.departmentId)?.name ?? 'None' },
    { header: 'Status', cell: (u) => (u.invitePending && u.active ? <Badge tone="warn">Invited</Badge> : <ActiveBadge active={u.active} />) },
    { header: 'Actions', cell: (u) => u.id === me?.id ? <span className="text-muted">None</span> : <span className="flex flex-wrap gap-1">
      {isStaff(u.role) && <Button variant="ghost" size="sm" aria-label={`Edit ${u.fullName}`} onClick={() => open({ ...u, departmentId: u.departmentId ?? '' })}>Edit</Button>}
      {u.invitePending && u.active && <Button variant="ghost" size="sm" aria-label={`Resend invite to ${u.fullName}`} onClick={() => resend(u.id)}>Resend invite</Button>}
      <Button variant="ghost" size="sm" aria-label={`${u.active ? 'Deactivate' : 'Activate'} ${u.fullName}`} onClick={() => update({ id: u.id, body: { active: !u.active } })}>{u.active ? 'Deactivate' : 'Activate'}</Button>
    </span> },
  ];

  return (
    <>
      <PageHeader title="Users" action={<Button size="sm" onClick={() => open(blank)}><Plus aria-hidden className="size-4" />Invite staff</Button>} />
      <div className="mb-4 grid max-w-xl gap-3 sm:grid-cols-2">
        <Input label="Search name or email" value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} />
        <Select label="Role" value={role} onChange={(e) => { setRole(e.target.value as Role | ''); setPage(1); }}>
          <option value="">All</option>{ROLES.map((r) => <option key={r} value={r}>{roleName[r]}</option>)}
        </Select>
      </div>
      <FormError error={error ?? resent.error ?? (draft ? undefined : updating.error)} />
      {resent.isSuccess && <p role="status" className="mb-3 text-sm">A new invite was sent.</p>}
      {!data ? !error && <Spinner /> : (
        <Table caption="Users" rows={data.items} rowKey={(u) => u.id} columns={columns} empty={<EmptyState icon={UsersIcon} title="No matches" description="Change the search or invite someone." />} />
      )}
      {data && <Pagination page={page} pages={Math.ceil(data.meta.total / data.meta.limit)} onChange={setPage} />}
      <Modal open={!!draft} title={draft?.id ? 'Edit user' : 'Invite staff'} onClose={() => setDraft(null)}>
        {draft && (
          <form noValidate className="flex flex-col gap-3" onSubmit={(e) => { e.preventDefault(); void send(); }}>
            <Input label="Full name" value={draft.fullName} onChange={(e) => set({ fullName: e.target.value })} />
            <Input label="Email" type="email" value={draft.email} readOnly={draft.invitePending === false} onChange={(e) => set({ email: e.target.value })} />
            {draft.id && <Input label="Phone" value={draft.phone} onChange={(e) => set({ phone: e.target.value })} />}
            <Select label="Role" value={draft.role} onChange={(e) => set({ role: e.target.value })}>{STAFF_ROLES.map((r) => <option key={r} value={r}>{roleName[r]}</option>)}</Select>
            <Select label="Department" value={draft.departmentId} onChange={(e) => set({ departmentId: e.target.value })}>
              <option value="">Choose a department</option>
              {departments.filter((d) => d.active || d.id === draft.departmentId).map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
            </Select>
            {draft.role === 'dept_admin' && <Checks label="Limit to areas (none means all)" options={areas.map((a) => [a.id, a.name])} value={draft.areaIds} onChange={(areaIds) => set({ areaIds })} />}
            {problem && <p role="alert" className="text-sm text-danger-700">{problem}</p>}
            <FormError error={draft.id ? updating.error : inviting.error} />
            <Button type="submit" loading={inviting.isLoading || updating.isLoading}>{draft.id ? 'Save user' : 'Send invite'}</Button>
          </form>
        )}
      </Modal>
    </>
  );
};
