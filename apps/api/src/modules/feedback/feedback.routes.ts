import { feedbackSchema, reopenSchema, type ApiResponse, type ComplaintRecord, type MyFeedback } from '@civictrack/shared';
import { Router, type Request, type Response } from 'express';
import mongoose, { type ClientSession, type HydratedDocument, type InferSchemaType } from 'mongoose';
import { authorize } from '../../middleware/auth.js';
import { Complaint } from '../../models/Complaint.js';
import { Feedback } from '../../models/Feedback.js';
import { StatusHistory } from '../../models/StatusHistory.js';
import { AppError } from '../../utils/AppError.js';
import type { UserDoc } from '../auth/present.js';
import { detail } from '../complaints/detail.js';
import { notify, officersFor } from '../complaints/notify.js';
import { closeEscalations } from '../sla/escalate.js';
import { getSettings, slaHoursFor } from '../settings/settings.js';
import { reopenDeadline } from './follow-up.js';

type Doc = HydratedDocument<InferSchemaType<typeof Complaint.schema>>;

const userOf = (res: Response) => res.locals.user as UserDoc;
const notNow = (message: string) => new AppError(409, 'INVALID_TRANSITION', message);

/** The owner's change to their own complaint, re-read inside the transaction. */
const mine = async (req: Request, res: Response, change: (complaint: Doc, session: ClientSession) => Promise<void>) => {
  const owner = userOf(res);
  const id = await mongoose.connection.transaction(async (session) => {
    const complaint = await Complaint.findOne({ complaintId: String(req.params.id), citizenId: owner._id }).session(session);
    if (!complaint) throw new AppError(404, 'NOT_FOUND', 'The requested resource does not exist.');
    complaint.version += 1;
    await change(complaint, session);
    await complaint.save({ session });
    return complaint._id;
  });
  res.json({ success: true, data: await detail(id, owner) } satisfies ApiResponse<ComplaintRecord>);
};

/** Mounted on /complaints: only the citizen's own follow-up. */
export const followUpRouter = Router();

followUpRouter.post('/:id/feedback', authorize('citizen'), async (req, res) => {
  const { rating, comment = '' } = feedbackSchema.parse(req.body);
  await mine(req, res, async (complaint, session) => {
    if (complaint.status !== 'resolved' && complaint.status !== 'closed') throw notNow('You can rate a complaint once it is resolved.');
    const key = { complaintId: complaint._id, cycle: complaint.reopenCount };
    if (await Feedback.exists(key).session(session)) throw notNow('You have already rated this resolution.');
    await Feedback.create([{ ...key, citizenId: userOf(res)._id, rating, comment }], { session });
    if (complaint.status === 'resolved') {
      complaint.status = 'closed';
      complaint.closedAt = new Date();
      await StatusHistory.create([{ complaintId: complaint._id, newStatus: 'closed', previousStatus: 'resolved', changedBy: userOf(res)._id, remarks: 'Closed with your rating' }], { session });
    }
  });
});

followUpRouter.post('/:id/reopen', authorize('citizen'), async (req, res) => {
  const { reason } = reopenSchema.parse(req.body);
  const settings = await getSettings();
  await mine(req, res, async (complaint, session) => {
    const until = reopenDeadline(complaint, settings);
    if (!until || until.getTime() < Date.now()) throw notNow('This complaint can no longer be reopened. Please report it again.');
    const now = new Date();
    complaint.set({
      status: 'reopened', reopenCount: complaint.reopenCount + 1, reopenReason: reason, resolvedAt: null, closedAt: null,
      assignedEmployeeId: null, isOverdue: false, escalationLevel: 0, slaCycle: complaint.slaCycle + 1, slaStartedAt: now,
      dueDate: new Date(now.getTime() + (await slaHoursFor(complaint.categoryId, complaint.priority)) * 3_600_000),
    });
    await closeEscalations(complaint._id, session);
    await StatusHistory.create([{ complaintId: complaint._id, newStatus: 'reopened', changedBy: userOf(res)._id, remarks: reason }], { session });
    await notify(await officersFor(complaint.departmentId, complaint.administrativeAreaId, session), {
      type: 'reopened', title: 'Complaint reopened', code: complaint.complaintId,
      message: `${complaint.complaintId}: ${complaint.title}`, key: `reopened:${complaint.complaintId}:${complaint.reopenCount}`,
    }, session);
  });
});

export const myFeedbackRouter = Router();

myFeedbackRouter.get('/mine', async (_req, res) => {
  const found = await Feedback.find({ citizenId: userOf(res)._id }).sort({ createdAt: -1 }).limit(100);
  const complaints = await Complaint.find({ _id: { $in: found.map((f) => f.complaintId) } }).select('complaintId title');
  const byId = new Map(complaints.map((c) => [String(c._id), c]));
  const data: MyFeedback[] = found.map((f) => ({
    complaintId: byId.get(String(f.complaintId))?.complaintId ?? '', title: byId.get(String(f.complaintId))?.title ?? '',
    rating: f.rating, comment: f.comment, at: f.createdAt.toISOString(),
  }));
  res.json({ success: true, data } satisfies ApiResponse<MyFeedback[]>);
});
