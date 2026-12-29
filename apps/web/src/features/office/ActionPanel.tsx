import { assignSchema, deadlineSchema, declineSchema, moveSchema, PRIORITIES, rejectSchema, transferSchema, type ComplaintAction, type ComplaintRecord, type Priority } from '@civictrack/shared';
import { useState } from 'react';
import { Button } from '../../components/ui/Button';
import { Card } from '../../components/ui/Card';
import { Input, Select, Textarea } from '../../components/ui/Field';
import { Modal } from '../../components/ui/Modal';
import { FormError } from '../account/Frame';
import { words } from '../manage/fields';
import { useActOnComplaintMutation, useGetDepartmentOptionsQuery, useGetWorkloadQuery } from './api';

type Values = Record<string, string>;
type Step = { label: string; path: string; method?: 'PATCH'; fields: ('reason' | 'duplicateOf' | 'employeeId' | 'priority' | 'dueDate' | 'departmentId')[] };

const steps: Record<ComplaintAction, Step> = {
  review: { label: 'Start review', path: 'review', fields: [] },
  accept: { label: 'Accept', path: 'accept', fields: [] },
  reject: { label: 'Reject', path: 'reject', fields: ['reason', 'duplicateOf'] },
  assign: { label: 'Assign', path: 'assignments', fields: ['employeeId', 'reason'] },
  priority: { label: 'Change priority', path: 'priority', method: 'PATCH', fields: ['priority'] },
  deadline: { label: 'Set deadline', path: 'deadline', method: 'PATCH', fields: ['dueDate'] },
  requestTransfer: { label: 'Ask for transfer', path: 'transfer-request', fields: ['departmentId', 'reason'] },
  transfer: { label: 'Transfer', path: 'department', method: 'PATCH', fields: ['departmentId'] },
  declineTransfer: { label: 'Decline transfer', path: 'transfer-request/decline', fields: ['reason'] },
  escalate: { label: 'Escalate', path: 'escalate', fields: ['reason'] },
  close: { label: 'Close', path: 'close', fields: [] },
};
const schemas = { reject: rejectSchema, assign: assignSchema, requestTransfer: transferSchema, transfer: moveSchema, declineTransfer: declineSchema, deadline: deadlineSchema, escalate: declineSchema };

/** Shows exactly the steps the server says are allowed now, and sends back the version that was on screen. */
export const ActionPanel = ({ complaint }: { complaint: ComplaintRecord }) => {
  const official = complaint.official!;
  const [open, setOpen] = useState<ComplaintAction | null>(null);
  const [values, setValues] = useState<Values>({});
  const [problem, setProblem] = useState('');
  const [act, acting] = useActOnComplaintMutation();
  const departments = useGetDepartmentOptionsQuery().data ?? [];
  const staff = useGetWorkloadQuery(official.departmentId).data ?? [];
  const set = (key: string, value: string) => setValues({ ...values, [key]: value });

  const send = async (action: ComplaintAction, input: Values) => {
    const step = steps[action];
    const body: Record<string, unknown> = { version: official.version };
    for (const field of step.fields) if (input[field]) body[field] = field === 'dueDate' ? new Date(input[field]).toISOString() : input[field];
    const checked = action in schemas ? schemas[action as keyof typeof schemas].safeParse(body) : null;
    if (checked && !checked.success) return setProblem(checked.error.issues[0]!.message);
    setProblem('');
    const result = await act({ id: complaint.id, path: step.path, method: step.method, body });
    if (!result.error) setOpen(null);
  };
  const press = (action: ComplaintAction) => {
    acting.reset();
    setProblem('');
    if (!steps[action].fields.length) return void send(action, {});
    const start: Record<string, Values> = { priority: { priority: complaint.priority }, transfer: { departmentId: official.transferRequest?.departmentId ?? '' } };
    setValues(start[action] ?? {});
    setOpen(action);
  };

  const label = (action: ComplaintAction) => (action === 'assign' && official.assignee ? 'Reassign' : steps[action].label);
  if (official.allowed.length === 0) return <Card><p className="text-sm text-muted">There is nothing to do on this complaint.</p></Card>;

  return (
    <Card className="flex flex-col gap-3">
      <h2>Actions</h2>
      <div className="flex flex-wrap gap-2">
        {official.allowed.map((a) => <Button key={a} size="sm" variant={a === 'review' || a === 'accept' || a === 'assign' ? 'primary' : 'secondary'} disabled={acting.isLoading} onClick={() => press(a)}>{label(a)}</Button>)}
      </div>
      {!open && <FormError error={acting.error} />}
      <Modal open={!!open} title={open ? label(open) : ''} onClose={() => setOpen(null)}>
        {open && (
          <form noValidate className="flex flex-col gap-3" onSubmit={(e) => { e.preventDefault(); void send(open, values); }}>
            {steps[open].fields.map((field) => {
              if (field === 'employeeId') return (
                <Select key={field} label="Field staff" value={values[field] ?? ''} onChange={(e) => set(field, e.target.value)}>
                  <option value="">Choose a person</option>
                  {staff.filter((s) => s.id !== official.assignee?.id).map((s) => <option key={s.id} value={s.id}>{s.name} ({s.openTasks} open)</option>)}
                </Select>
              );
              if (field === 'departmentId') return (
                <Select key={field} label="Department" value={values[field] ?? ''} onChange={(e) => set(field, e.target.value)}>
                  <option value="">Choose a department</option>
                  {departments.filter((d) => d.id !== official.departmentId).map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
                </Select>
              );
              if (field === 'priority') return (
                <Select key={field} label="Priority" value={values[field]} onChange={(e) => set(field, e.target.value)}>
                  {PRIORITIES.map((p: Priority) => <option key={p} value={p}>{words(p)}</option>)}
                </Select>
              );
              if (field === 'dueDate') return <Input key={field} label="Deadline" type="datetime-local" value={values[field] ?? ''} onChange={(e) => set(field, e.target.value)} />;
              if (field === 'duplicateOf') return <Input key={field} label="Duplicate of (tracking ID, optional)" value={values[field] ?? ''} onChange={(e) => set(field, e.target.value)} />;
              // A reason for assigning is only needed when someone already has the task.
              if (open === 'assign' && !official.assignee) return null;
              return <Textarea key={field} label="Reason" hint={open === 'reject' ? 'The citizen will see this.' : undefined} value={values[field] ?? ''} onChange={(e) => set(field, e.target.value)} />;
            })}
            {open === 'transfer' && <p className="text-sm text-muted">The complaint goes back to Submitted and any assignment ends.</p>}
            {problem && <p role="alert" className="text-sm text-danger-700">{problem}</p>}
            <FormError error={acting.error} />
            <Button type="submit" loading={acting.isLoading}>{label(open)}</Button>
          </form>
        )}
      </Modal>
    </Card>
  );
};
