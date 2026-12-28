import { COMPLAINT_STATUSES, type ApiResponse, type ComplaintRecord, type ComplaintSummary, type TimelineEntry } from '@civictrack/shared';
import { Router, type Request } from 'express';
import { z } from 'zod';
import { Complaint } from '../../models/Complaint.js';
import { StatusHistory } from '../../models/StatusHistory.js';
import type { FileStorage } from '../../services/storage.js';
import { AppError } from '../../utils/AppError.js';
import type { UserDoc } from '../auth/present.js';
import { createComplaint } from './create.js';
import { receiveFiles } from './files.js';
import { present, summarise, withNames } from './present.js';

const listQuery = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(10),
  status: z.enum(COMPLAINT_STATUSES).optional(),
});

/** Mounted behind authentication and the citizen check. Every query includes the owner. */
export const complaintsRouter = (storage: FileStorage): Router => {
  const router = Router();
  const userOf = (res: { locals: Record<string, unknown> }) => res.locals.user as UserDoc;

  const own = async (req: Request, citizenId: unknown) => {
    const found = await Complaint.findOne({ complaintId: String(req.params.id), citizenId: citizenId as string });
    if (!found) throw new AppError(404, 'NOT_FOUND', 'The requested resource does not exist.');
    return found;
  };

  router.post('/', (_req, res, next) => {
    // Checked before any upload is read.
    if (!userOf(res).emailVerified) throw new AppError(403, 'EMAIL_NOT_VERIFIED', 'Verify your email before reporting an issue.');
    next();
  }, receiveFiles, async (req, res) => {
    const { complaint, created } = await createComplaint(storage, userOf(res)._id, req.body, req.files as never);
    const full = await withNames(Complaint.findById(complaint._id));
    const body: ApiResponse<ComplaintRecord> = { success: true, data: present(full) };
    res.status(created ? 201 : 200).json(body);
  });

  router.get('/', async (req, res) => {
    const { page, limit, status } = listQuery.parse(req.query);
    const filter = { citizenId: userOf(res)._id, ...(status && { status }) };
    const [found, total] = await Promise.all([
      withNames(Complaint.find(filter).sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit)),
      Complaint.countDocuments(filter),
    ]);
    const body: ApiResponse<ComplaintSummary[]> = { success: true, data: (found as unknown[]).map(summarise), meta: { page, limit, total } };
    res.json(body);
  });

  router.get('/:id', async (req, res) => {
    const found = await own(req, userOf(res)._id);
    const body: ApiResponse<ComplaintRecord> = { success: true, data: present(await withNames(Complaint.findById(found._id))) };
    res.json(body);
  });

  router.get('/:id/timeline', async (req, res) => {
    const found = await own(req, userOf(res)._id);
    const entries = await StatusHistory.find({ complaintId: found._id, visibility: 'public' }).sort({ timestamp: 1 });
    const body: ApiResponse<TimelineEntry[]> = {
      success: true,
      data: entries.map((e) => ({ status: e.newStatus, remarks: e.remarks, at: e.timestamp.toISOString() })),
    };
    res.json(body);
  });

  router.get('/:id/attachments/:attachmentId', async (req, res) => {
    const found = await own(req, userOf(res)._id);
    const file = found.attachments.find((a) => String(a._id) === req.params.attachmentId);
    if (!file) throw new AppError(404, 'NOT_FOUND', 'The requested resource does not exist.');
    const content = await storage.read(file.publicId, file.type);
    res.set({ 'Content-Type': file.mimeType, 'Cache-Control': 'private, no-store' }).send(content);
  });

  return router;
};
