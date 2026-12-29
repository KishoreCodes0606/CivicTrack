import { COMPLAINT_STATUSES, PRIORITIES, type ApiResponse, type ComplaintRecord, type ComplaintSummary, type TimelineEntry } from '@civictrack/shared';
import { Router, type Request } from 'express';
import { z } from 'zod';
import { Complaint } from '../../models/Complaint.js';
import { StatusHistory } from '../../models/StatusHistory.js';
import type { FileStorage } from '../../services/storage.js';
import { AppError } from '../../utils/AppError.js';
import type { UserDoc } from '../auth/present.js';
import { authorize } from '../../middleware/auth.js';
import { detail } from './detail.js';
import { findWorkPhoto } from './work.js';
import { scopeOf } from './scope.js';
import { createComplaint } from './create.js';
import { receiveFiles } from './files.js';
import { present, summarise, withNames } from './present.js';

const listQuery = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(10),
  status: z.enum(COMPLAINT_STATUSES).optional(),
  priority: z.enum(PRIORITIES).optional(),
  transfer: z.literal('pending').optional(),
  flag: z.enum(['overdue', 'escalated']).optional(),
  search: z.string().trim().max(100).optional(),
});

/** Mounted behind authentication. Every query includes the caller's scope. */
export const complaintsRouter = (storage: FileStorage): Router => {
  const router = Router();
  const userOf = (res: { locals: Record<string, unknown> }) => res.locals.user as UserDoc;

  const visible = async (req: Request, user: UserDoc) => {
    const found = await Complaint.findOne({ ...(await scopeOf(user)), complaintId: String(req.params.id) });
    if (!found) throw new AppError(404, 'NOT_FOUND', 'The requested resource does not exist.');
    return found;
  };

  router.post('/', authorize('citizen'), (_req, res, next) => {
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
    const { page, limit, status, priority, transfer, search, flag } = listQuery.parse(req.query);
    const user = userOf(res);
    // Escaped, so what is typed is matched as text and never run as a pattern.
    const text = search && new RegExp(search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
    const filter = {
      $and: [await scopeOf(user), {
        ...(status && { status }),
        ...(flag && user.role !== 'citizen' && {
          $and: [{ status: { $in: ['submitted', 'under_review', 'assigned', 'in_progress', 'reopened'] } },
            flag === 'overdue' ? { isOverdue: true } : { escalationLevel: { $gt: 0 } }],
        }), ...(priority && { priority }), ...(transfer && { transferRequest: { $ne: null } }),
        ...(text && { $or: [{ complaintId: text }, { title: text }] }),
      }],
    };
    // Citizens see their newest first; officials see what is due soonest.
    const order: Record<string, 1 | -1> = user.role === 'citizen' ? { createdAt: -1 } : { dueDate: 1 };
    const [found, total] = await Promise.all([
      withNames(Complaint.find(filter).sort(order).skip((page - 1) * limit).limit(limit)),
      Complaint.countDocuments(filter),
    ]);
    const body: ApiResponse<ComplaintSummary[]> = { success: true, data: (found as unknown[]).map((c) => summarise(c, user.role !== 'citizen')), meta: { page, limit, total } };
    res.json(body);
  });

  router.get('/:id', async (req, res) => {
    const found = await visible(req, userOf(res));
    const body: ApiResponse<ComplaintRecord> = { success: true, data: await detail(found._id, userOf(res)) };
    res.json(body);
  });

  router.get('/:id/timeline', async (req, res) => {
    const user = userOf(res);
    const found = await visible(req, user);
    const official = user.role !== 'citizen';
    const entries = await StatusHistory.find({ complaintId: found._id, ...(!official && { visibility: 'public' }) }).sort({ timestamp: 1 });
    const body: ApiResponse<TimelineEntry[]> = {
      success: true,
      data: entries.map((e) => ({
        status: e.newStatus,
        remarks: [e.remarks, official && e.internalRemarks].filter(Boolean).join('. '),
        at: e.timestamp.toISOString(),
      })),
    };
    res.json(body);
  });

  router.get('/:id/attachments/:attachmentId', async (req, res) => {
    const found = await visible(req, userOf(res));
    // Work photos are for officials only; a citizen is told they do not exist.
    const file = found.attachments.find((a) => String(a._id) === req.params.attachmentId)
      ?? (userOf(res).role === 'citizen' ? undefined : await findWorkPhoto({ complaintId: found._id }, String(req.params.attachmentId)));
    if (!file) throw new AppError(404, 'NOT_FOUND', 'The requested resource does not exist.');
    const content = await storage.read(file.publicId, file.type);
    res.set({ 'Content-Type': file.mimeType, 'Cache-Control': 'private, no-store' }).send(content);
  });

  return router;
};
