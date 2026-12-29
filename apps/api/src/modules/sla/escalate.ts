import type { ClientSession, Types } from 'mongoose';
import { Complaint } from '../../models/Complaint.js';
import { Escalation } from '../../models/Escalation.js';
import { admins, notify, officersFor } from '../complaints/notify.js';

type Subject = {
  _id: Types.ObjectId; complaintId: string; title: string; departmentId: Types.ObjectId; administrativeAreaId: Types.ObjectId;
  slaCycle: number; escalationLevel: number;
};

/** Records one level for the current cycle and tells whoever handles that level. Does nothing if already there. */
export const raise = async (complaint: Subject, level: 1 | 2, reason: string, session: ClientSession, raisedBy: Types.ObjectId | null = null) => {
  const key = { complaintId: complaint._id, cycle: complaint.slaCycle, escalationLevel: level };
  if (await Escalation.exists(key).session(session)) return;
  await Escalation.create([{ ...key, reason, raisedBy }], { session });
  await Complaint.updateOne({ _id: complaint._id }, { escalationLevel: Math.max(complaint.escalationLevel, level) }, { session, timestamps: false });
  const to = level === 1 ? await officersFor(complaint.departmentId, complaint.administrativeAreaId, session) : await admins(session);
  await notify(to, {
    type: 'escalation', title: level === 1 ? 'Complaint overdue' : 'Complaint escalated', code: complaint.complaintId,
    message: `${complaint.complaintId}: ${complaint.title}`, key: `escalation:${complaint.complaintId}:${complaint.slaCycle}:${level}`,
  }, session);
};

export const closeEscalations = (complaintId: Types.ObjectId, session: ClientSession) =>
  Escalation.updateMany({ complaintId, escalationStatus: 'open' }, { escalationStatus: 'resolved', resolvedAt: new Date() }, { session });
