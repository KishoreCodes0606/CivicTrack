import { activeAssignment, isOpen, isOverdue } from '../../domain/rules';
import type { Complaint, Db } from '../../domain/types';

export const averageDays = (list: Complaint[]) => {
  const done = list.filter((c) => c.resolvedAt);
  if (!done.length) return 'n/a';
  return `${(done.reduce((s, c) => s + Date.parse(c.resolvedAt!) - Date.parse(c.createdAt), 0) / done.length / 86_400_000).toFixed(1)} d`;
};

export const byGroup = (list: Complaint[], groups: { id: string; name: string }[], idOf: (c: Complaint) => string | undefined) =>
  groups.map((g) => {
    const mine = list.filter((c) => idOf(c) === g.id);
    return { name: g.name, total: mine.length, open: mine.filter(isOpen).length, overdue: mine.filter((c) => isOpen(c) && isOverdue(c)).length, resolved: mine.filter((c) => c.resolvedAt).length, average: averageDays(mine) };
  });

export const workload = (db: Db, departmentId?: string) =>
  db.users.filter((u) => u.role === 'field_staff' && (!departmentId || u.departmentId === departmentId)).map((u) => {
    const tasks = db.complaints.filter((c) => c.assignments.some((a) => a.employeeId === u.id && a.state !== 'declined'));
    const open = tasks.filter((c) => isOpen(c) && activeAssignment(c)?.employeeId === u.id);
    return { user: u, open: open.length, overdue: open.filter((c) => isOverdue(c)).length, completed: tasks.filter((c) => c.assignments.some((a) => a.employeeId === u.id && a.state === 'completed')).length };
  });

/** Submitted and resolved counts for the last eight weeks. */
export const weekly = (list: Complaint[]) => Array.from({ length: 8 }, (_, i) => {
  const end = Date.now() - (7 - i) * 7 * 86_400_000;
  const within = (iso?: string) => !!iso && Date.parse(iso) > end - 7 * 86_400_000 && Date.parse(iso) <= end;
  return { name: new Date(end).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' }), submitted: list.filter((c) => within(c.createdAt)).length, resolved: list.filter((c) => within(c.resolvedAt)).length };
});
