import mongoose from 'mongoose';
import { Complaint } from '../models/Complaint.js';
import { Escalation } from '../models/Escalation.js';
import { StatusHistory } from '../models/StatusHistory.js';
import { notify } from '../modules/complaints/notify.js';
import { raise } from '../modules/sla/escalate.js';
import { getSettings } from '../modules/settings/settings.js';

export const OPEN_STATUSES = ['submitted', 'under_review', 'assigned', 'in_progress', 'reopened'] as const;
const open = { $in: [...OPEN_STATUSES] };

/**
 * Flags complaints past their due date and escalates those left too long. Safe to run at any time and any
 * number of times: each change re-reads the complaint inside its own transaction.
 */
export const runSweep = async (now = new Date()) => {
  for (const id of await Complaint.find({ status: open, isOverdue: false, dueDate: { $lt: now } }).distinct('_id')) {
    await mongoose.connection.transaction(async (session) => {
      const complaint = await Complaint.findOneAndUpdate(
        { _id: id, status: open, isOverdue: false, dueDate: { $lt: now } }, { isOverdue: true }, { session, returnDocument: 'after', timestamps: false },
      );
      if (complaint) await raise(complaint, 1, 'The due date passed.', session);
    });
  }

  const settings = await getSettings();
  const stale = new Date(now.getTime() - settings.autoCloseDays * 86_400_000);
  for (const id of await Complaint.find({ status: 'resolved', resolvedAt: { $lt: stale } }).distinct('_id')) {
    await mongoose.connection.transaction(async (session) => {
      const complaint = await Complaint.findOneAndUpdate(
        { _id: id, status: 'resolved', resolvedAt: { $lt: stale } }, { status: 'closed', closedAt: now, $inc: { version: 1 } },
        { session, returnDocument: 'after' },
      );
      if (!complaint) return;
      await StatusHistory.create([{ complaintId: id, previousStatus: 'resolved', newStatus: 'closed', remarks: 'Closed automatically' }], { session });
      await notify([complaint.citizenId], {
        type: 'closed', title: 'Complaint closed', code: complaint.complaintId,
        message: `${complaint.complaintId}: ${complaint.title}`, key: `closed:${complaint.complaintId}:${complaint.reopenCount}`,
      }, session);
    });
  }

  const cutoff = new Date(now.getTime() - settings.level2AfterHours * 3_600_000);
  for (const first of await Escalation.find({ escalationLevel: 1, escalationStatus: 'open', createdAt: { $lte: cutoff } })) {
    await mongoose.connection.transaction(async (session) => {
      const complaint = await Complaint.findOne({ _id: first.complaintId, status: open, slaCycle: first.cycle }).session(session);
      if (complaint) await raise(complaint, 2, 'Still open after the first escalation.', session);
    });
  }
};
