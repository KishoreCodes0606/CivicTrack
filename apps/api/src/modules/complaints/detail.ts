import type { ComplaintRecord } from '@civictrack/shared';
import type { Types } from 'mongoose';
import { Complaint } from '../../models/Complaint.js';
import { Department } from '../../models/Department.js';
import { User } from '../../models/User.js';
import type { UserDoc } from '../auth/present.js';
import { present, withNames } from './present.js';
import { followUpFor, ratingsOf } from '../feedback/follow-up.js';
import { getSettings } from '../settings/settings.js';
import { allowedActions } from './rules.js';
import { fieldWork } from './work.js';

/** The record as this viewer may see it. Citizens never receive the official block. */
export const detail = async (id: Types.ObjectId, viewer: UserDoc): Promise<ComplaintRecord> => {
  const doc: any = await withNames(Complaint.findById(id));
  const record = present(doc, viewer.role !== 'citizen');
  if (viewer.role === 'citizen') return { ...record, followUp: await followUpFor(doc, await getSettings()) };
  const request = doc.transferRequest?.departmentId ? doc.transferRequest : null;
  const [citizen, assignee, target, asker] = await Promise.all([
    User.findById(doc.citizenId), doc.assignedEmployeeId ? User.findById(doc.assignedEmployeeId) : null,
    request ? Department.findById(request.departmentId) : null, request ? User.findById(request.requestedBy) : null,
  ]);
  return {
    ...record,
    official: {
      version: doc.version,
      titleHidden: Boolean(doc.titleHidden),
      ratings: await ratingsOf(doc._id),
      citizenName: citizen?.fullName ?? 'Removed account',
      departmentId: String(doc.departmentId?._id ?? doc.departmentId),
      acceptedAt: doc.acceptedAt?.toISOString() ?? null,
      duplicateOf: doc.duplicateOf ?? null,
      assignee: assignee ? { id: String(assignee._id), name: assignee.fullName, active: assignee.accountStatus === 'active' } : null,
      transferRequest: request ? {
        departmentId: String(request.departmentId), department: target?.departmentName ?? '', reason: request.reason, requestedBy: asker?.fullName ?? '',
      } : null,
      work: await fieldWork({ complaintId: doc._id }),
      allowed: allowedActions({ status: doc.status, acceptedAt: doc.acceptedAt, transferRequest: request, escalationLevel: doc.escalationLevel }, viewer.role),
    },
  };
};
