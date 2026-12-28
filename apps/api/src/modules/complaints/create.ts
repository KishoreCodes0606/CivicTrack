import { randomInt } from 'node:crypto';
import { complaintSchema, type Priority } from '@civictrack/shared';
import mongoose, { isValidObjectId, type Types } from 'mongoose';
import { Category } from '../../models/Category.js';
import { Complaint } from '../../models/Complaint.js';
import { Notification } from '../../models/Notification.js';
import { StatusHistory } from '../../models/StatusHistory.js';
import type { FileStorage } from '../../services/storage.js';
import { AppError } from '../../utils/AppError.js';
import { assertWard } from '../auth/auth.routes.js';
import { slaHoursFor } from '../settings/settings.js';
import { notify, officersFor } from './notify.js';
import { checkFiles, discard, storeFiles } from './files.js';

const PER_DAY = 10;
const ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';

/** Random, so tracking IDs cannot be guessed in sequence. The unique index catches the rare repeat. */
const trackingId = (year: number) => `CT-${year}-${Array.from({ length: 6 }, () => ALPHABET[randomInt(ALPHABET.length)]).join('')}`;

export const createComplaint = async (storage: FileStorage, citizenId: Types.ObjectId, body: unknown, files: Parameters<typeof checkFiles>[0]) => {
  const input = complaintSchema.parse(body);
  const repeat = () => Complaint.findOne({ citizenId, submissionId: input.submissionId });
  const earlier = await repeat();
  if (earlier) return { complaint: earlier, created: false };

  const dayAgo = new Date(Date.now() - 24 * 3_600_000);
  if ((await Complaint.countDocuments({ citizenId, createdAt: { $gt: dayAgo } })) >= PER_DAY) {
    throw new AppError(429, 'RATE_LIMITED', `You can report up to ${PER_DAY} issues a day. Please try again tomorrow.`);
  }
  await assertWard(input.areaId);
  const category = isValidObjectId(input.categoryId) ? await Category.findOne({ _id: input.categoryId, status: 'active' }) : null;
  if (!category) throw new AppError(400, 'VALIDATION_ERROR', 'Some fields are invalid.', [{ field: 'categoryId', message: 'Choose a category.' }]);

  const attachments = await storeFiles(storage, await checkFiles(files));
  const now = new Date();
  const priority: Priority = category.defaultPriority;
  const slaHours = await slaHoursFor(category._id, priority);
  const complaintId = trackingId(now.getFullYear());
  try {
    // The complaint, its first history entry and the notification are written together or not at all.
    const complaint = await mongoose.connection.transaction(async (session) => {
      const [made] = await Complaint.create([{
        complaintId, citizenId, submissionId: input.submissionId, categoryId: category._id, departmentId: category.departmentId,
        administrativeAreaId: input.areaId, title: input.title, description: input.description, address: input.address,
        location: { type: 'Point', coordinates: [input.lng, input.lat] }, attachments, priority: category.defaultPriority,
        slaStartedAt: now, createdAt: now, dueDate: new Date(now.getTime() + slaHours * 3_600_000),
      }], { session });
      await StatusHistory.create([{ complaintId: made!._id, newStatus: 'submitted', changedBy: citizenId, timestamp: now }], { session });
      await Notification.create([{
        recipientId: citizenId, title: 'Report received', message: `${complaintId}: ${input.title}`,
        notificationType: 'complaint_submitted', relatedComplaintCode: complaintId, eventKey: `submitted:${complaintId}`,
      }], { session });
      await notify(await officersFor(category.departmentId, input.areaId, session), {
        type: 'complaint_new', title: 'New complaint', code: complaintId, message: `${complaintId}: ${input.title}`, key: `new:${complaintId}`,
      }, session);
      return made!;
    });
    return { complaint, created: true };
  } catch (error) {
    await discard(storage, attachments);
    // Two identical submissions at once: the other one won, so answer with it.
    const winner = (error as { code?: number }).code === 11000 ? await repeat() : null;
    if (winner) return { complaint: winner, created: false };
    throw error;
  }
};
