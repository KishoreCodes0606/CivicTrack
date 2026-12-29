import {
  actionSchema, assignSchema, deadlineSchema, declineSchema, moveSchema, prioritySchema, rejectSchema, titleVisibilitySchema, transferSchema,
  type ApiResponse, type ComplaintAction, type ComplaintRecord,
} from '@civictrack/shared';
import { Router, type Request, type Response } from 'express';
import mongoose, { isValidObjectId, type ClientSession, type HydratedDocument, type InferSchemaType } from 'mongoose';
import { authorize } from '../../middleware/auth.js';
import { Assignment } from '../../models/Assignment.js';
import { AuditLog } from '../../models/AuditLog.js';
import { Complaint } from '../../models/Complaint.js';
import { Department } from '../../models/Department.js';
import { StatusHistory } from '../../models/StatusHistory.js';
import { User } from '../../models/User.js';
import { AppError } from '../../utils/AppError.js';
import type { UserDoc } from '../auth/present.js';
import { slaHoursFor } from '../settings/settings.js';
import { closeEscalations, raise } from '../sla/escalate.js';
import { detail } from './detail.js';
import { admins, notify, officersFor } from './notify.js';
import { allowedActions } from './rules.js';
import { scopeOf } from './scope.js';

type ComplaintDoc = HydratedDocument<InferSchemaType<typeof Complaint.schema>>;
type Context = {
  complaint: ComplaintDoc; actor: UserDoc; session: ClientSession;
  history: (remarks?: string, internalRemarks?: string) => Promise<unknown>;
  tell: (recipients: Parameters<typeof notify>[0], type: string, title: string) => Promise<unknown>;
};

const invalid = (field: string, message: string) => new AppError(400, 'VALIDATION_ERROR', message, [{ field, message }]);
const endAssignment = (complaint: ComplaintDoc, reason: string, session: ClientSession) =>
  Assignment.updateMany(
    { complaintId: complaint._id, assignmentStatus: { $in: ['pending', 'accepted'] } },
    { assignmentStatus: 'reassigned', reassignmentReason: reason }, { session },
  );

/**
 * Loads the complaint within the caller's scope, checks the version and the rules, applies the change and
 * records it, all in one transaction. A concurrent writer makes this retry and then see the new version.
 */
const run = async (req: Request, res: Response, action: ComplaintAction, version: number, change: (ctx: Context) => Promise<void>) => {
  const actor = res.locals.user as UserDoc;
  const scope = await scopeOf(actor);
  const id = await mongoose.connection.transaction(async (session) => {
    const complaint = await Complaint.findOne({ ...scope, complaintId: String(req.params.id) }).session(session);
    if (!complaint) throw new AppError(404, 'NOT_FOUND', 'The requested resource does not exist.');
    if (complaint.version !== version) throw new AppError(409, 'STALE', 'This complaint changed while you were looking at it. Reload and try again.');
    if (!allowedActions(complaint, actor.role).includes(action)) throw new AppError(409, 'INVALID_TRANSITION', 'This step is not allowed right now.');
    const state = () => ({
      status: complaint.status, priority: complaint.priority, dueDate: complaint.dueDate.toISOString(),
      department: String(complaint.departmentId), assignee: complaint.assignedEmployeeId ? String(complaint.assignedEmployeeId) : null,
    });
    const before = state();
    complaint.version += 1;
    const code = complaint.complaintId;
    await change({
      complaint, actor, session,
      history: (remarks = '', internalRemarks = '') => StatusHistory.create(
        [{ complaintId: complaint._id, newStatus: complaint.status, changedBy: actor._id, remarks, internalRemarks }], { session },
      ),
      tell: (recipients, type, title) =>
        notify(recipients, { type, title, code, message: `${code}: ${complaint.title}`, key: `${type}:${code}:${complaint.version}` }, session),
    });
    await complaint.save({ session });
    await AuditLog.create(
      [{ actorId: actor._id, action: `complaint.${action}`, entityType: 'complaint', entityId: code, before, after: state(), ip: req.ip ?? '' }],
      { session },
    );
    return complaint._id;
  });
  // Read without the scope: a transfer can move the complaint out of the caller's own.
  const body: ApiResponse<ComplaintRecord> = { success: true, data: await detail(id, actor) };
  res.json(body);
};

/** A deadline that is ahead again clears the flag and starts the escalation steps afresh. */
const restartIfAhead = async (complaint: ComplaintDoc, session: ClientSession) => {
  if (complaint.dueDate.getTime() <= Date.now() || (!complaint.isOverdue && !complaint.escalationLevel)) return;
  complaint.set({ isOverdue: false, escalationLevel: 0, slaCycle: complaint.slaCycle + 1 });
  await closeEscalations(complaint._id, session);
};

const activeDepartment = async (departmentId: string, current: unknown, session: ClientSession) => {
  const found = isValidObjectId(departmentId) ? await Department.findOne({ _id: departmentId, status: 'active' }).session(session) : null;
  if (!found || String(found._id) === String(current)) throw invalid('departmentId', 'Choose another active department.');
  return found;
};

export const actionsRouter = Router();

actionsRouter.post('/:id/review', async (req, res) => {
  const { version } = actionSchema.parse(req.body);
  await run(req, res, 'review', version, async ({ complaint, history }) => {
    complaint.status = 'under_review';
    await history();
  });
});

actionsRouter.post('/:id/accept', async (req, res) => {
  const { version } = actionSchema.parse(req.body);
  await run(req, res, 'accept', version, async ({ complaint, history, tell }) => {
    complaint.acceptedAt = new Date();
    await history('Accepted by the department');
    await tell([complaint.citizenId], 'accepted', 'Complaint accepted');
  });
});

actionsRouter.post('/:id/reject', async (req, res) => {
  const { version, reason, duplicateOf } = rejectSchema.parse(req.body);
  await run(req, res, 'reject', version, async ({ complaint, history, tell, session }) => {
    if (duplicateOf) {
      const original = duplicateOf !== complaint.complaintId
        && (await Complaint.exists({ complaintId: duplicateOf, departmentId: complaint.departmentId }).session(session));
      if (!original) throw invalid('duplicateOf', 'Enter the tracking ID of another complaint in this department.');
      complaint.duplicateOf = duplicateOf;
    }
    complaint.status = 'rejected';
    complaint.rejectionReason = reason;
    complaint.set({ transferRequest: null, isOverdue: false, escalationLevel: 0 });
    await closeEscalations(complaint._id, session);
    await history(reason);
    await tell([complaint.citizenId], 'rejected', 'Complaint rejected');
  });
});

actionsRouter.post('/:id/assignments', async (req, res) => {
  const { version, employeeId, reason } = assignSchema.parse(req.body);
  await run(req, res, 'assign', version, async ({ complaint, actor, history, tell, session }) => {
    const staff = isValidObjectId(employeeId) ? await User.findOne({
      _id: employeeId, role: 'field_staff', departmentId: complaint.departmentId, accountStatus: 'active', invitePending: { $ne: true },
    }).session(session) : null;
    if (!staff) throw invalid('employeeId', 'Choose active field staff from this department.');
    if (String(complaint.assignedEmployeeId) === employeeId) throw invalid('employeeId', 'This person already has the task.');
    if (complaint.assignedEmployeeId && !reason) throw invalid('reason', 'Give a reason for reassigning.');
    await endAssignment(complaint, reason ?? '', session);
    await Assignment.create([{ complaintId: complaint._id, employeeId: staff._id, assignedBy: actor._id }], { session });
    complaint.assignedEmployeeId = staff._id;
    complaint.status = 'assigned';
    await history('', `Assigned to ${staff.fullName}${reason ? `: ${reason}` : ''}`);
    await tell([staff._id], 'assignment', 'New assignment');
    await tell([complaint.citizenId], 'assigned', 'Department assigned');
  });
});

actionsRouter.patch('/:id/priority', async (req, res) => {
  const { version, priority } = prioritySchema.parse(req.body);
  await run(req, res, 'priority', version, async ({ complaint, session }) => {
    complaint.priority = priority;
    complaint.dueDate = new Date(complaint.slaStartedAt.getTime() + (await slaHoursFor(complaint.categoryId, priority)) * 3_600_000);
    await restartIfAhead(complaint, session);
  });
});

actionsRouter.patch('/:id/deadline', async (req, res) => {
  const { version, dueDate } = deadlineSchema.parse(req.body);
  await run(req, res, 'deadline', version, async ({ complaint, session }) => {
    if (Date.parse(dueDate) <= Date.now()) throw invalid('dueDate', 'Choose a deadline in the future.');
    complaint.dueDate = new Date(dueDate);
    await restartIfAhead(complaint, session);
  });
});

actionsRouter.post('/:id/transfer-request', async (req, res) => {
  const { version, departmentId, reason } = transferSchema.parse(req.body);
  await run(req, res, 'requestTransfer', version, async ({ complaint, actor, tell, session }) => {
    await activeDepartment(departmentId, complaint.departmentId, session);
    complaint.set('transferRequest', { departmentId, reason, requestedBy: actor._id });
    await tell(await admins(session), 'transfer_requested', 'Transfer requested');
  });
});

actionsRouter.post('/:id/transfer-request/decline', authorize('super_admin'), async (req, res) => {
  const { version, reason } = declineSchema.parse(req.body);
  await run(req, res, 'declineTransfer', version, async ({ complaint, actor, tell, session }) => {
    const asker = complaint.transferRequest?.requestedBy;
    complaint.set('transferRequest', null);
    await StatusHistory.create([{
      complaintId: complaint._id, newStatus: complaint.status, changedBy: actor._id, visibility: 'internal', internalRemarks: `Transfer declined: ${reason}`,
    }], { session });
    await tell([asker], 'transfer_declined', 'Transfer declined');
  });
});

actionsRouter.patch('/:id/department', authorize('super_admin'), async (req, res) => {
  const { version, departmentId } = moveSchema.parse(req.body);
  await run(req, res, 'transfer', version, async ({ complaint, history, tell, session }) => {
    const department = await activeDepartment(departmentId, complaint.departmentId, session);
    const asker = complaint.transferRequest?.requestedBy;
    await endAssignment(complaint, 'Transferred', session);
    complaint.set({ departmentId: department._id, status: 'submitted', acceptedAt: null, assignedEmployeeId: null, transferRequest: null });
    await history(`Moved to ${department.departmentName}`);
    await tell(await officersFor(department._id, complaint.administrativeAreaId, session), 'complaint_new', 'Complaint transferred to you');
    await tell([asker], 'transfer_done', 'Transfer completed');
  });
});

actionsRouter.post('/:id/escalate', async (req, res) => {
  const { version, reason } = declineSchema.parse(req.body);
  await run(req, res, 'escalate', version, async ({ complaint, actor, session }) => {
    await StatusHistory.create([{
      complaintId: complaint._id, newStatus: complaint.status, changedBy: actor._id, visibility: 'internal', internalRemarks: `Escalated: ${reason}`,
    }], { session });
    await raise(complaint, 2, reason, session, actor._id);
    complaint.escalationLevel = 2;
  });
});

actionsRouter.post('/:id/close', async (req, res) => {
  const { version } = actionSchema.parse(req.body);
  await run(req, res, 'close', version, async ({ complaint, history, tell }) => {
    complaint.status = 'closed';
    complaint.closedAt = new Date();
    await history('Closed by the department');
    await tell([complaint.citizenId], 'closed', 'Complaint closed');
  });
});

/** Does not change the version: it affects only what others see, not what can be done. */
actionsRouter.patch('/:id/title-visibility', async (req, res) => {
  const { hidden } = titleVisibilitySchema.parse(req.body);
  const actor = res.locals.user as UserDoc;
  const found = await Complaint.findOneAndUpdate({ ...(await scopeOf(actor)), complaintId: String(req.params.id) }, { titleHidden: hidden });
  if (!found) throw new AppError(404, 'NOT_FOUND', 'The requested resource does not exist.');
  await AuditLog.create({
    actorId: actor._id, action: hidden ? 'complaint.hideTitle' : 'complaint.showTitle', entityType: 'complaint', entityId: found.complaintId,
    before: { titleHidden: found.titleHidden }, after: { titleHidden: hidden }, ip: req.ip ?? '',
  });
  res.json({ success: true, data: await detail(found._id, actor) } satisfies ApiResponse<ComplaintRecord>);
});
