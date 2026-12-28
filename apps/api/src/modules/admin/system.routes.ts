import { settingsSchema, type AdminOverview, type ApiResponse, type AuditEntry, type SystemSettingsValues } from '@civictrack/shared';
import { Router } from 'express';
import { z } from 'zod';
import { AdministrativeArea } from '../../models/AdministrativeArea.js';
import { AuditLog } from '../../models/AuditLog.js';
import { Category } from '../../models/Category.js';
import { Complaint } from '../../models/Complaint.js';
import { Department } from '../../models/Department.js';
import { SystemSettings } from '../../models/SystemSettings.js';
import { User } from '../../models/User.js';
import { getSettings } from '../settings/settings.js';
import { audited } from './audit.js';

export const settingsRouter = Router();

settingsRouter.get('/', async (_req, res) => {
  res.json({ success: true, data: await getSettings() } satisfies ApiResponse<SystemSettingsValues>);
});

settingsRouter.patch('/', async (req, res) => {
  const values = settingsSchema.parse(req.body);
  await audited(req, res, async (session) => {
    const before = await getSettings();
    await SystemSettings.updateOne({ key: 'main' }, { values }, { session });
    return { result: null, action: 'settings.update', entityType: 'settings', entityId: 'main', before, after: values };
  });
  res.json({ success: true, data: values } satisfies ApiResponse<SystemSettingsValues>);
});

export const auditRouter = Router();
const pageQuery = z.object({ page: z.coerce.number().int().min(1).default(1), limit: z.coerce.number().int().min(1).max(50).default(20) });

auditRouter.get('/', async (req, res) => {
  const { page, limit } = pageQuery.parse(req.query);
  const [found, total] = await Promise.all([
    AuditLog.find().sort({ createdAt: -1, _id: -1 }).skip((page - 1) * limit).limit(limit).populate<{ actorId: { fullName: string } | null }>('actorId', 'fullName'),
    AuditLog.countDocuments(),
  ]);
  const data: AuditEntry[] = found.map((e) => ({
    id: String(e._id), actor: e.actorId?.fullName ?? 'Removed account', action: e.action, entityType: e.entityType,
    entityId: e.entityId, before: e.before, after: e.after, at: e.createdAt.toISOString(),
  }));
  res.json({ success: true, data, meta: { page, limit, total } } satisfies ApiResponse<AuditEntry[]>);
});

export const overviewRouter = Router();

overviewRouter.get('/', async (_req, res) => {
  const [users, departments, categories, wards, complaints] = await Promise.all([
    User.countDocuments(), Department.countDocuments({ status: 'active' }), Category.countDocuments({ status: 'active' }),
    AdministrativeArea.countDocuments({ areaType: 'ward', status: 'active' }), Complaint.countDocuments(),
  ]);
  res.json({ success: true, data: { users, departments, categories, wards, complaints } } satisfies ApiResponse<AdminOverview>);
});
