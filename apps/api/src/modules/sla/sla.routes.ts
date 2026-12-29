import { timingSafeEqual } from 'node:crypto';
import type { ApiResponse, EscalationRecord } from '@civictrack/shared';
import { Router } from 'express';
import { z } from 'zod';
import { Complaint } from '../../models/Complaint.js';
import { Escalation } from '../../models/Escalation.js';
import { runSweep } from '../../services/sweep.js';
import { AppError } from '../../utils/AppError.js';
import type { UserDoc } from '../auth/present.js';
import { scopeOf } from '../complaints/scope.js';

const query = z.object({ state: z.enum(['open', 'all']).default('open'), page: z.coerce.number().int().min(1).default(1) });
const LIMIT = 20;

export const escalationsRouter = Router();

escalationsRouter.get('/', async (req, res) => {
  const { state, page } = query.parse(req.query);
  const scope = await scopeOf(res.locals.user as UserDoc);
  const visible = Object.keys(scope).length ? { complaintId: { $in: await Complaint.find(scope).distinct('_id') } } : {};
  const filter: Record<string, unknown> = { ...visible, ...(state === 'open' && { escalationStatus: 'open' }) };
  const [found, total] = await Promise.all([
    Escalation.find(filter).sort({ createdAt: -1 }).skip((page - 1) * LIMIT).limit(LIMIT),
    Escalation.countDocuments(filter),
  ]);
  const complaints = await Complaint.find({ _id: { $in: found.map((e) => e.complaintId) } }).select('complaintId title');
  const byId = new Map(complaints.map((c) => [String(c._id), c]));
  const data: EscalationRecord[] = found.map((e) => ({
    id: String(e._id), complaintId: byId.get(String(e.complaintId))?.complaintId ?? '', title: byId.get(String(e.complaintId))?.title ?? '',
    level: e.escalationLevel, reason: e.reason, open: e.escalationStatus === 'open', at: e.createdAt.toISOString(),
    resolvedAt: e.resolvedAt?.toISOString() ?? null,
  }));
  res.json({ success: true, data, meta: { page, limit: LIMIT, total } } satisfies ApiResponse<EscalationRecord[]>);
});

/** For an outside scheduler, since free hosts sleep. Without a configured secret it does not exist. */
export const internalRouter = (secret?: string): Router => {
  const router = Router();
  router.post('/sweep', async (req, res) => {
    const given = Buffer.from(String(req.headers['x-sweep-secret'] ?? ''));
    const expected = Buffer.from(secret ?? '');
    if (!secret || given.length !== expected.length || !timingSafeEqual(given, expected)) {
      throw new AppError(404, 'NOT_FOUND', 'The requested resource does not exist.');
    }
    await runSweep();
    res.json({ success: true, data: null } satisfies ApiResponse<null>);
  });
  return router;
};
