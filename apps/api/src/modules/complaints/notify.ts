import type { ClientSession, Types } from 'mongoose';
import { AdministrativeArea } from '../../models/AdministrativeArea.js';
import { Notification } from '../../models/Notification.js';
import { User } from '../../models/User.js';

type Note = { type: string; title: string; code: string; message: string; key: string };

export const notify = async (recipients: (Types.ObjectId | null | undefined)[], note: Note, session: ClientSession) => {
  const to = recipients.filter((r): r is Types.ObjectId => Boolean(r));
  if (!to.length) return;
  await Notification.create(to.map((recipientId) => ({
    recipientId, title: note.title, message: note.message, notificationType: note.type,
    relatedComplaintCode: note.code, eventKey: note.key,
  })), { session, ordered: true });
};

/** Active officers of the department whose areas cover this ward, or who have no limit. */
export const officersFor = async (departmentId: Types.ObjectId, areaId: Types.ObjectId | string, session: ClientSession) => {
  const ward = await AdministrativeArea.findById(areaId).session(session);
  const chain = ward ? [ward._id, ...(ward.ancestorIds ?? [])] : [];
  return User.find({
    role: 'dept_admin', departmentId, accountStatus: 'active', invitePending: { $ne: true },
    $or: [{ areaScopeIds: { $size: 0 } }, { areaScopeIds: { $in: chain } }],
  }).session(session).distinct('_id');
};

export const admins = (session: ClientSession) => User.find({ role: 'super_admin', accountStatus: 'active' }).session(session).distinct('_id');
