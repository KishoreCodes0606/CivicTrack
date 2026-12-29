import type { AnalyticsOverview, ComplaintStatus, EmployeeFigures, GroupFigures, Period } from '@civictrack/shared';
import { COMPLAINT_STATUSES } from '@civictrack/shared';
import { Assignment } from '../../models/Assignment.js';
import { Category } from '../../models/Category.js';
import { Complaint } from '../../models/Complaint.js';
import { Department } from '../../models/Department.js';
import { Feedback } from '../../models/Feedback.js';
import { User } from '../../models/User.js';
import { OPEN_STATUSES } from '../../services/sweep.js';
import type { UserDoc } from '../auth/present.js';
import { scopeOf } from '../complaints/scope.js';

const DAY = 86_400_000;

/** Every figure starts from this list, so it can never reach outside the caller's scope. Filtered by date reported. */
export const complaintsFor = async (user: UserDoc, days: Period) => {
  const since = days === 'all' ? {} : { createdAt: { $gte: new Date(Date.now() - Number(days) * DAY) } };
  return Complaint.find({ $and: [await scopeOf(user), since] })
    .select('complaintId title status priority categoryId departmentId administrativeAreaId createdAt slaStartedAt dueDate resolvedAt reopenCount')
    .sort({ createdAt: -1 }).lean();
};
type Row = Awaited<ReturnType<typeof complaintsFor>>[number];

const isOpen = (c: Row) => (OPEN_STATUSES as readonly string[]).includes(c.status);
export const isOverdue = (c: Row) => isOpen(c) && c.dueDate.getTime() < Date.now();
const isResolved = (c: Row) => c.status === 'resolved' || c.status === 'closed';

const average = (values: number[]) => (values.length ? Math.round((values.reduce((a, b) => a + b, 0) / values.length) * 10) / 10 : null);
const hoursTaken = (list: Row[]) => average(list.filter((c) => c.resolvedAt).map((c) => (c.resolvedAt!.getTime() - c.slaStartedAt.getTime()) / 3_600_000));

const figures = (name: string, list: Row[]): GroupFigures => ({
  name, total: list.length, open: list.filter(isOpen).length, overdue: list.filter(isOverdue).length,
  resolved: list.filter(isResolved).length, avgResolutionHours: hoursTaken(list),
});

export const overview = async (list: Row[]): Promise<AnalyticsOverview> => {
  const ratings = await Feedback.find({ complaintId: { $in: list.map((c) => c._id) } }).select('rating').lean();
  const finished = list.filter((c) => c.resolvedAt);
  const weekly = Array.from({ length: 8 }, (_, i) => {
    const end = Date.now() - (7 - i) * 7 * DAY;
    const inWeek = (d?: Date | null) => Boolean(d) && d!.getTime() > end - 7 * DAY && d!.getTime() <= end;
    return {
      name: new Date(end).toISOString().slice(5, 10),
      submitted: list.filter((c) => inWeek(c.createdAt)).length,
      resolved: list.filter((c) => inWeek(c.resolvedAt)).length,
    };
  });
  const { total, open, overdue, resolved, avgResolutionHours } = figures('', list);
  return {
    total, open, overdue, resolved, avgResolutionHours, weekly,
    avgRating: average(ratings.map((r) => r.rating)),
    reopened: list.reduce((sum, c) => sum + (c.reopenCount ?? 0), 0),
    onTimePercent: finished.length ? Math.round((finished.filter((c) => c.resolvedAt! <= c.dueDate).length / finished.length) * 100) : null,
    byStatus: COMPLAINT_STATUSES.map((name: ComplaintStatus) => ({ name, count: list.filter((c) => c.status === name).length })),
  };
};

/** Admins compare departments; an officer compares the categories within theirs. */
export const groups = async (user: UserDoc, list: Row[]): Promise<GroupFigures[]> => {
  const admin = user.role === 'super_admin';
  const named = admin
    ? (await Department.find().sort({ departmentName: 1 })).map((d) => ({ id: String(d._id), name: d.departmentName }))
    : (await Category.find({ departmentId: user.departmentId }).sort({ categoryName: 1 })).map((c) => ({ id: String(c._id), name: c.categoryName }));
  return named.map(({ id, name }) => figures(name, list.filter((c) => String(admin ? c.departmentId : c.categoryId) === id)));
};

export const employees = async (user: UserDoc, list: Row[]): Promise<EmployeeFigures[]> => {
  const staff = await User.find({ role: 'field_staff', ...(user.role !== 'super_admin' && { departmentId: user.departmentId }) }).sort({ fullName: 1 });
  const byId = new Map(list.map((c) => [String(c._id), c]));
  const assignments = await Assignment.find({ complaintId: { $in: list.map((c) => c._id) }, employeeId: { $in: staff.map((s) => s._id) } }).lean();
  return staff.map((person) => {
    const own = assignments.filter((a) => String(a.employeeId) === String(person._id));
    const current = own.filter((a) => a.assignmentStatus === 'pending' || a.assignmentStatus === 'accepted').map((a) => byId.get(String(a.complaintId))!);
    const done = own.filter((a) => a.assignmentStatus === 'completed').map((a) => byId.get(String(a.complaintId))!);
    return {
      name: person.fullName, open: current.length, overdue: current.filter(isOverdue).length,
      completed: done.length, avgResolutionHours: hoursTaken(done),
    };
  });
};
