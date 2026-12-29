import {
  publicQuerySchema, type ApiResponse, type PublicComplaint, type PublicOptions, type PublicStats,
} from '@civictrack/shared';
import { Router } from 'express';
import { isValidObjectId } from 'mongoose';
import { rateLimit } from '../../middleware/rate-limit.js';
import { AdministrativeArea } from '../../models/AdministrativeArea.js';
import { Category } from '../../models/Category.js';
import { Complaint } from '../../models/Complaint.js';
import { OPEN_STATUSES } from '../../services/sweep.js';
import { AppError } from '../../utils/AppError.js';

const PAGE = 12;
const MAP_MAX = 500;
const KEEP_DAYS = 90;
const resolved = { $in: ['resolved', 'closed'] };

/** Only these fields are read from the database, so nothing else can slip into a response. */
const FIELDS = 'complaintId title titleHidden categoryId administrativeAreaId status createdAt resolvedAt location';
const load = <Q extends { select: (f: string) => any }>(query: Q) =>
  query.select(FIELDS).populate([{ path: 'categoryId', select: 'categoryName' }, { path: 'administrativeAreaId', select: 'areaName' }]) as Promise<any>;

const round = (v: number) => Math.round(v * 1000) / 1000;

const present = (c: any): PublicComplaint => ({
  id: c.complaintId,
  title: c.titleHidden ? (c.categoryId?.categoryName ?? '') : c.title,
  category: c.categoryId?.categoryName ?? '',
  status: c.status,
  ward: c.administrativeAreaId?.areaName ?? '',
  reported: c.createdAt.toISOString().slice(0, 10),
  resolved: c.resolvedAt?.toISOString().slice(0, 10) ?? null,
  lat: round(c.location.coordinates[1]),
  lng: round(c.location.coordinates[0]),
});

/** What the list and map include: nothing rejected, and nothing resolved long ago. */
const listed = (): Record<string, unknown> => ({
  status: { $ne: 'rejected' },
  $or: [{ resolvedAt: null }, { resolvedAt: { $gte: new Date(Date.now() - KEEP_DAYS * 86_400_000) } }],
});

export const publicRouter = (): Router => {
  const router = Router();
  router.use(rateLimit(60, 60_000));

  router.get('/complaints', async (req, res) => {
    const { page, status, category, area, search } = publicQuerySchema.parse(req.query);
    const text = search && new RegExp(search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
    const filter: Record<string, unknown> = {
      $and: [listed(), {
        ...(status && { status: status === 'open' ? { $in: [...OPEN_STATUSES] } : resolved }),
        ...(category && isValidObjectId(category) && { categoryId: category }),
        ...(area && isValidObjectId(area) && { administrativeAreaId: area }),
        // A hidden title must not be findable by guessing its words.
        ...(text && { title: text, titleHidden: { $ne: true } }),
      }],
    };
    const [found, total] = await Promise.all([
      load(Complaint.find(filter).sort({ createdAt: -1 }).skip((page - 1) * PAGE).limit(PAGE)),
      Complaint.countDocuments(filter),
    ]);
    res.json({ success: true, data: found.map(present), meta: { page, limit: PAGE, total } } satisfies ApiResponse<PublicComplaint[]>);
  });

  router.get('/complaints/:id', async (req, res) => {
    const found = await load(Complaint.findOne({ complaintId: String(req.params.id).toUpperCase() }));
    if (!found) throw new AppError(404, 'NOT_FOUND', 'No complaint with that ID.');
    res.json({ success: true, data: present(found) } satisfies ApiResponse<PublicComplaint>);
  });

  router.get('/map', async (_req, res) => {
    const found = await load(Complaint.find(listed()).sort({ createdAt: -1 }).limit(MAP_MAX));
    res.json({ success: true, data: found.map(present) } satisfies ApiResponse<PublicComplaint[]>);
  });

  router.get('/stats', async (_req, res) => {
    const count = (filter: Record<string, unknown>) => Complaint.countDocuments(filter);
    const [total, open, done] = await Promise.all([
      count({ status: { $ne: 'rejected' } }),
      count({ status: { $in: [...OPEN_STATUSES] } }),
      count({ status: resolved }),
    ]);
    res.json({ success: true, data: { total, open, resolved: done } } satisfies ApiResponse<PublicStats>);
  });

  router.get('/options', async (_req, res) => {
    const [categories, wards] = await Promise.all([
      Category.find({ status: 'active' }).sort({ categoryName: 1 }),
      AdministrativeArea.find({ areaType: 'ward', status: 'active' }).sort({ areaName: 1 }),
    ]);
    const data: PublicOptions = {
      categories: categories.map((c) => ({ id: String(c._id), name: c.categoryName })),
      wards: wards.map((w) => ({ id: String(w._id), name: w.areaName })),
    };
    res.json({ success: true, data } satisfies ApiResponse<PublicOptions>);
  });

  return router;
};
