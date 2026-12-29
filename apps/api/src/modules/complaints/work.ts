import type { Attachment, FieldWork, WorkEntry } from '@civictrack/shared';
import { Assignment } from '../../models/Assignment.js';
import { WorkUpdate } from '../../models/WorkUpdate.js';

const photos = (list: any[] = []): Attachment[] => list.map((p) => ({ id: String(p._id), kind: p.type, name: p.name, size: p.size }));
const nameOf = (user: any): string => user?.fullName ?? 'Removed account';

/** Updates and resolutions matching the filter. Never call this for a citizen. */
export const fieldWork = async (filter: { complaintId?: unknown; assignmentId?: unknown }): Promise<FieldWork> => {
  const [updates, finished] = await Promise.all([
    WorkUpdate.find(filter as object).sort({ createdAt: 1 }).populate('authorId', 'fullName'),
    Assignment.find({
      ...(filter.assignmentId ? { _id: filter.assignmentId } : { complaintId: filter.complaintId }),
      'resolution.submittedAt': { $ne: null },
    } as object).sort({ completedAt: 1 }).populate('employeeId', 'fullName'),
  ]);
  const entry = (id: unknown, user: unknown, note: string, at: Date, list: unknown[]): WorkEntry =>
    ({ id: String(id), author: nameOf(user), note, at: at.toISOString(), photos: photos(list) });
  return {
    updates: updates.map((u: any) => entry(u._id, u.authorId, u.note, u.createdAt, u.photos)),
    resolutions: finished.map((a: any) => entry(a._id, a.employeeId, a.resolution.description, a.resolution.submittedAt, a.resolution.photos)),
  };
};

/** Finds a work photo by ID among everything matching the filter. */
export const findWorkPhoto = async (filter: { complaintId?: unknown; assignmentId?: unknown }, photoId: string) => {
  const assignments = filter.assignmentId ? { _id: filter.assignmentId } : { complaintId: filter.complaintId };
  const [updates, finished] = await Promise.all([WorkUpdate.find(filter as object), Assignment.find(assignments as object)]);
  return [...updates.flatMap((u) => u.photos), ...finished.flatMap((a) => a.resolution?.photos ?? [])].find((p) => String(p._id) === photoId);
};
