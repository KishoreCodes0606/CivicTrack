import type { ComplaintStatus, Priority } from '@civictrack/shared';
import type { Complaint, Db, Settings, User } from './types';

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const OPEN: ComplaintStatus[] = ['submitted', 'under_review', 'assigned', 'in_progress', 'reopened'];

export const isOpen = (c: Complaint) => OPEN.includes(c.status);
export const isOverdue = (c: Complaint, now = new Date()) =>
  isOpen(c) ? now.getTime() > Date.parse(c.dueAt) : !!c.resolvedAt && c.resolvedAt > c.dueAt;
export const activeAssignment = (c: Complaint) => c.assignments.find((a) => a.state === 'pending' || a.state === 'accepted');
export const dueFrom = (start: string, priority: Priority, settings: Settings) =>
  new Date(Date.parse(start) + settings.slaHours[priority] * HOUR).toISOString();

export const canReopen = (c: Complaint, s: Settings, now = new Date()) =>
  (c.status === 'resolved' || c.status === 'closed') && !!c.resolvedAt &&
  now.getTime() - Date.parse(c.resolvedAt) <= s.reopenWindowDays * DAY && c.reopenCount < s.maxReopens;

export const visibleTo = (db: Db, user: User): Complaint[] => {
  switch (user.role) {
    case 'super_admin': return db.complaints;
    case 'dept_admin': return db.complaints.filter((c) => c.departmentId === user.departmentId);
    case 'field_staff': return db.complaints.filter((c) => c.assignments.some((a) => a.employeeId === user.id && a.state !== 'declined'));
    case 'citizen': return db.complaints.filter((c) => c.citizenId === user.id);
  }
};

/** Everything a visitor may see. Coordinates are rounded to roughly 100 m. */
export const publicView = (db: Db, c: Complaint) => ({
  id: c.id,
  title: c.title,
  status: c.status,
  category: db.categories.find((x) => x.id === c.categoryId)?.name ?? '',
  ward: db.areas.find((x) => x.id === c.areaId)?.name ?? '',
  createdAt: c.createdAt,
  resolvedAt: c.resolvedAt,
  lat: Math.round(c.lat * 1000) / 1000,
  lng: Math.round(c.lng * 1000) / 1000,
});

export const notify = (db: Db, userId: string, title: string, message: string, complaintId: string | undefined, now: Date) => {
  db.notices.unshift({ id: `n-${now.getTime().toString(36)}-${db.notices.length}`, userId, title, message, complaintId, at: now.toISOString(), read: false });
};

export type NewComplaint = Pick<Complaint, 'title' | 'description' | 'categoryId' | 'areaId' | 'address' | 'lat' | 'lng' | 'photos' | 'documents'>;

const newId = (db: Db, now: Date) => {
  const chars = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
  let id = '';
  do {
    id = `CT-${now.getFullYear()}-${Array.from({ length: 6 }, () => chars[Math.floor(Math.random() * chars.length)]).join('')}`;
  } while (db.complaints.some((c) => c.id === id));
  return id;
};

export const createComplaint = (db: Db, citizenId: string, input: NewComplaint, now = new Date()): string => {
  const category = db.categories.find((c) => c.id === input.categoryId && c.active);
  if (!category) throw new Error('Choose an available category.');
  const at = now.toISOString();
  const id = newId(db, now);
  db.complaints.unshift({
    ...input, id, citizenId, departmentId: category.departmentId, priority: category.defaultPriority, status: 'submitted',
    createdAt: at, slaStartedAt: at, dueAt: dueFrom(at, category.defaultPriority, db.settings), reopenCount: 0, escalated: false,
    assignments: [], updates: [], feedback: [], history: [{ at, status: 'submitted', by: citizenId }],
  });
  notify(db, citizenId, 'Complaint submitted', `${id} has been registered.`, id, now);
  for (const officer of db.users.filter((u) => u.role === 'dept_admin' && u.departmentId === category.departmentId))
    notify(db, officer.id, 'New complaint', `${id}: ${input.title}`, id, now);
  return id;
};

export type Action =
  | { type: 'review' }
  | { type: 'reject'; reason: string }
  | { type: 'assign'; employeeId: string; reason?: string }
  | { type: 'priority'; priority: Priority }
  | { type: 'deadline'; dueAt: string }
  | { type: 'escalate' }
  | { type: 'acceptTask' }
  | { type: 'declineTask'; reason: string }
  | { type: 'start' }
  | { type: 'update'; note: string; photos: string[]; internal: boolean }
  | { type: 'resolve'; description: string; photos: string[] }
  | { type: 'close' }
  | { type: 'reopen'; reason: string }
  | { type: 'feedback'; rating: number; comment: string };

const fail = (message: string): never => { throw new Error(message); };

/** The only place a complaint changes. Mutates `db`; throws if the step is not allowed. */
export const act = (db: Db, actorId: string, complaintId: string, action: Action, now = new Date()) => {
  const actor = db.users.find((u) => u.id === actorId && u.active) ?? fail('Your account is not active.');
  const c = visibleTo(db, actor).find((x) => x.id === complaintId) ?? fail('Complaint not found.');
  const at = now.toISOString();
  const officer = actor.role === 'dept_admin' || actor.role === 'super_admin';
  const mine = activeAssignment(c)?.employeeId === actor.id ? activeAssignment(c) : undefined;
  const need = (ok: boolean, message = 'This step is not allowed right now.') => { if (!ok) fail(message); };
  const text = (value: string, what: string) => { need(value.trim().length > 0, `Enter ${what}.`); return value.trim(); };
  const move = (status: ComplaintStatus, remarks?: string, internal?: boolean) => {
    c.status = status;
    c.history.push({ at, status, by: actorId, remarks, internal });
  };
  const tell = (userId: string | undefined, title: string) => {
    if (userId && userId !== actorId) notify(db, userId, title, `${c.id}: ${c.title}`, c.id, now);
  };
  const officers = () => db.users.filter((u) => u.role === 'dept_admin' && u.departmentId === c.departmentId);

  switch (action.type) {
    case 'review':
      need(officer && c.status === 'submitted');
      move('under_review');
      break;
    case 'reject':
      need(officer && c.status === 'under_review');
      move('rejected', text(action.reason, 'a reason'));
      tell(c.citizenId, 'Complaint rejected');
      break;
    case 'assign': {
      need(officer && ['under_review', 'assigned', 'in_progress', 'reopened'].includes(c.status));
      const staff = db.users.find((u) => u.id === action.employeeId && u.role === 'field_staff' && u.active && u.departmentId === c.departmentId)
        ?? fail('Choose active staff from this department.');
      const previous = activeAssignment(c);
      need(previous?.employeeId !== staff.id, 'This person already has the task.');
      if (previous) Object.assign(previous, { state: 'reassigned', endedAt: at, reason: action.reason });
      if (!c.acceptedAt) { c.acceptedAt = at; tell(c.citizenId, 'Complaint accepted'); }
      c.assignments.push({ id: `${c.id}-${c.assignments.length + 1}`, employeeId: staff.id, assignedAt: at, state: 'pending' });
      move('assigned', `Assigned to ${staff.name}`, true);
      tell(staff.id, 'New assignment');
      tell(c.citizenId, 'Department assigned');
      break;
    }
    case 'priority':
      need(officer && isOpen(c));
      c.priority = action.priority;
      c.dueAt = dueFrom(c.slaStartedAt, action.priority, db.settings);
      break;
    case 'deadline':
      need(officer && isOpen(c) && Date.parse(action.dueAt) > now.getTime(), 'Choose a deadline in the future.');
      c.dueAt = action.dueAt;
      tell(activeAssignment(c)?.employeeId, 'Deadline updated');
      break;
    case 'escalate':
      need(officer && isOpen(c) && !c.escalated);
      c.escalated = true;
      for (const admin of db.users.filter((u) => u.role === 'super_admin')) tell(admin.id, 'Complaint escalated');
      break;
    case 'acceptTask':
      need(c.status === 'assigned' && mine?.state === 'pending');
      Object.assign(mine!, { state: 'accepted', acceptedAt: at });
      break;
    case 'declineTask': {
      need(c.status === 'assigned' && !!mine);
      Object.assign(mine!, { state: 'declined', endedAt: at, reason: text(action.reason, 'a reason') });
      move('under_review', `Declined: ${action.reason}`, true);
      for (const o of officers()) tell(o.id, 'Assignment declined');
      break;
    }
    case 'start':
      need(c.status === 'assigned' && mine?.state === 'accepted', 'Accept the assignment first.');
      move('in_progress');
      tell(c.citizenId, 'Work has started');
      break;
    case 'update':
      need((officer && isOpen(c)) || (c.status === 'in_progress' && !!mine));
      c.updates.push({ at, by: actorId, note: text(action.note, 'a note'), photos: action.photos, internal: action.internal });
      if (!action.internal) tell(c.citizenId, 'Progress update');
      break;
    case 'resolve':
      need(c.status === 'in_progress' && !!mine);
      need(action.photos.length > 0, 'Add at least one photo of the finished work.');
      c.resolution = { description: text(action.description, 'a work description'), photos: action.photos, at };
      c.resolvedAt = at;
      Object.assign(mine!, { state: 'completed', endedAt: at });
      move('resolved', action.description);
      tell(c.citizenId, 'Complaint resolved');
      for (const o of officers()) tell(o.id, 'Resolution submitted');
      break;
    case 'close':
      need(officer && c.status === 'resolved');
      c.closedAt = at;
      move('closed');
      tell(c.citizenId, 'Complaint closed');
      break;
    case 'reopen':
      need(actor.role === 'citizen' && canReopen(c, db.settings, now), 'The reopening period has ended.');
      c.reopenCount += 1;
      c.slaStartedAt = at;
      c.dueAt = dueFrom(at, c.priority, db.settings);
      c.resolvedAt = c.closedAt = c.resolution = undefined;
      move('reopened', text(action.reason, 'a reason'));
      for (const o of officers()) tell(o.id, 'Complaint reopened');
      break;
    case 'feedback':
      need(actor.role === 'citizen' && (c.status === 'resolved' || c.status === 'closed'));
      need(c.feedback.length <= c.reopenCount, 'You have already rated this resolution.');
      need(action.rating >= 1 && action.rating <= 5, 'Choose a rating from 1 to 5.');
      c.feedback.push({ rating: action.rating, comment: action.comment.trim(), at });
      if (c.status === 'resolved') { c.closedAt = at; move('closed'); }
      break;
  }
};
