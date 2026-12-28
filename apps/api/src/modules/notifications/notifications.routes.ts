import type { ApiResponse, AppNotification } from '@civictrack/shared';
import { Router } from 'express';
import { isValidObjectId } from 'mongoose';
import { Notification } from '../../models/Notification.js';
import { AppError } from '../../utils/AppError.js';
import type { UserDoc } from '../auth/present.js';

export const notificationsRouter = Router();
const done: ApiResponse<null> = { success: true, data: null };
const mine = (res: { locals: Record<string, unknown> }) => ({ recipientId: (res.locals.user as UserDoc)._id });

notificationsRouter.get('/', async (_req, res) => {
  const found = await Notification.find(mine(res)).sort({ createdAt: -1 }).limit(50);
  const body: ApiResponse<AppNotification[]> = {
    success: true,
    data: found.map((n) => ({
      id: String(n._id), title: n.title, message: n.message, complaintId: n.relatedComplaintCode ?? null,
      read: n.isRead, at: n.createdAt.toISOString(),
    })),
  };
  res.json(body);
});

notificationsRouter.patch('/:id/read', async (req, res) => {
  const id = String(req.params.id);
  const updated = isValidObjectId(id) && (await Notification.findOneAndUpdate({ ...mine(res), _id: id }, { isRead: true }));
  if (!updated) throw new AppError(404, 'NOT_FOUND', 'The requested resource does not exist.');
  res.json(done);
});

notificationsRouter.post('/read-all', async (_req, res) => {
  await Notification.updateMany({ ...mine(res), isRead: false }, { isRead: true });
  res.json(done);
});
