import { PRIORITIES, type Priority } from '@civictrack/shared';
import { useState } from 'react';
import { runAction, useAppDispatch, useDb, useUser } from '../../app/store';
import { Button } from '../../components/ui/Button';
import { Card } from '../../components/ui/Card';
import { Input, Select, Textarea } from '../../components/ui/Field';
import { Modal } from '../../components/ui/Modal';
import { PhotoInput, Stars } from '../../components/ui/Parts';
import { useAttempt } from '../../components/ui/Toast';
import { activeAssignment, canReopen, isOpen, type Action } from '../../domain/rules';
import type { Complaint } from '../../domain/types';

/** Offers only the steps this person can take right now; the rules check again. */
export const ActionPanel = ({ complaint: c }: { complaint: Complaint }) => {
  const db = useDb();
  const user = useUser()!;
  const dispatch = useAppDispatch();
  const attempt = useAttempt();
  const [dialog, setDialog] = useState<'reject' | 'declineTask' | 'reopen' | null>(null);
  const [reason, setReason] = useState('');
  const [note, setNote] = useState('');
  const [photos, setPhotos] = useState<string[]>([]);
  const [internal, setInternal] = useState(false);
  const [rating, setRating] = useState(0);
  const [comment, setComment] = useState('');
  const [employee, setEmployee] = useState('');

  const officer = user.role === 'dept_admin' || user.role === 'super_admin';
  const task = activeAssignment(c)?.employeeId === user.id ? activeAssignment(c) : undefined;
  const run = (action: Action, message: string) => {
    const ok = attempt(() => dispatch(runAction(c.id, action)), message);
    if (ok) { setNote(''); setPhotos([]); setReason(''); setDialog(null); setEmployee(''); }
  };
  const staff = db.users.filter((u) => u.role === 'field_staff' && u.active && u.departmentId === c.departmentId);
  const load = (id: string) => db.complaints.filter((x) => isOpen(x) && activeAssignment(x)?.employeeId === id).length;

  const blocks = [];
  if (officer && c.status === 'submitted') blocks.push(<Button key="review" onClick={() => run({ type: 'review' }, 'Review started')}>Start review</Button>);
  if (officer && ['under_review', 'assigned', 'in_progress', 'reopened'].includes(c.status)) blocks.push(
    <div key="assign" className="flex flex-col gap-2">
      <Select label={activeAssignment(c) ? 'Reassign to' : 'Accept and assign to'} value={employee} onChange={(e) => setEmployee(e.target.value)}>
        <option value="">Choose field staff</option>
        {staff.map((s) => <option key={s.id} value={s.id}>{s.name} ({load(s.id)} open)</option>)}
      </Select>
      <Button disabled={!employee} onClick={() => run({ type: 'assign', employeeId: employee }, 'Assigned')}>Assign</Button>
      {c.status === 'under_review' && <Button variant="danger" onClick={() => setDialog('reject')}>Reject complaint</Button>}
    </div>);
  if (officer && isOpen(c)) blocks.push(
    <div key="manage" className="flex flex-col gap-3">
      <Select label="Priority" value={c.priority} onChange={(e) => run({ type: 'priority', priority: e.target.value as Priority }, 'Priority updated')}>
        {PRIORITIES.map((p) => <option key={p} value={p}>{p[0]!.toUpperCase() + p.slice(1)}</option>)}
      </Select>
      <Input label="Change deadline" type="date" min={new Date().toISOString().slice(0, 10)}
        onChange={(e) => e.target.value && run({ type: 'deadline', dueAt: new Date(`${e.target.value}T18:00:00`).toISOString() }, 'Deadline updated')} />
      {!c.escalated && <Button variant="secondary" onClick={() => run({ type: 'escalate' }, 'Escalated')}>Escalate</Button>}
    </div>);
  if (officer && c.status === 'resolved') blocks.push(<Button key="close" variant="success" onClick={() => run({ type: 'close' }, 'Complaint closed')}>Close complaint</Button>);

  if (task?.state === 'pending') blocks.push(
    <div key="accept" className="grid grid-cols-2 gap-2">
      <Button onClick={() => run({ type: 'acceptTask' }, 'Task accepted')}>Accept task</Button>
      <Button variant="secondary" onClick={() => setDialog('declineTask')}>Decline</Button>
    </div>);
  if (task?.state === 'accepted' && c.status === 'assigned') blocks.push(<Button key="start" size="lg" onClick={() => run({ type: 'start' }, 'Work started')}>Start work</Button>);
  if (task && c.status === 'in_progress') blocks.push(
    <div key="work" className="flex flex-col gap-3">
      <h3>Update progress or finish</h3>
      <Textarea label="Work note" value={note} onChange={(e) => setNote(e.target.value)} />
      <PhotoInput label="Photos" photos={photos} onChange={setPhotos} />
      <label className="flex min-h-11 items-center gap-2 text-sm"><input type="checkbox" checked={internal} onChange={(e) => setInternal(e.target.checked)} />Internal note, hidden from the citizen</label>
      <Button variant="secondary" onClick={() => run({ type: 'update', note, photos, internal }, 'Update saved')}>Save progress</Button>
      <Button variant="success" onClick={() => run({ type: 'resolve', description: note, photos }, 'Marked as resolved')}>Submit as resolved</Button>
    </div>);

  if (user.role === 'citizen') {
    if ((c.status === 'resolved' || c.status === 'closed') && c.feedback.length <= c.reopenCount) blocks.push(
      <div key="rate" className="flex flex-col gap-2">
        <h3>How was the work?</h3>
        <Stars value={rating} onChange={setRating} />
        <Textarea label="Comment (optional)" value={comment} onChange={(e) => setComment(e.target.value)} />
        <Button onClick={() => run({ type: 'feedback', rating, comment }, 'Thanks for your feedback')}>Send feedback</Button>
      </div>);
    if (canReopen(c, db.settings)) blocks.push(<Button key="reopen" variant="secondary" onClick={() => setDialog('reopen')}>Problem not fixed? Reopen</Button>);
  }
  if (!blocks.length) return null;

  const dialogs = { reject: ['Reject complaint', 'Reason (the citizen will see this)', 'Complaint rejected'], declineTask: ['Decline task', 'Reason', 'Task declined'], reopen: ['Reopen complaint', 'What is still wrong?', 'Complaint reopened'] } as const;
  return (
    <Card className="no-print flex flex-col gap-4">
      <h2>Next step</h2>
      {blocks}
      <Modal open={!!dialog} title={dialog ? dialogs[dialog][0] : ''} onClose={() => setDialog(null)}>
        {dialog && <>
          <Textarea label={dialogs[dialog][1]} value={reason} onChange={(e) => setReason(e.target.value)} />
          <Button className="mt-4 w-full" variant={dialog === 'reject' ? 'danger' : 'primary'} onClick={() => run({ type: dialog, reason }, dialogs[dialog][2])}>{dialogs[dialog][0]}</Button>
        </>}
      </Modal>
    </Card>
  );
};
