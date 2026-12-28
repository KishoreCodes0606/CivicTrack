import { inviteUserSchema, ROLES, updateUserSchema, type AdminUser, type ApiResponse } from '@civictrack/shared';
import { Router } from 'express';
import { isValidObjectId, type ClientSession, type HydratedDocument, type InferSchemaType } from 'mongoose';
import { z } from 'zod';
import { AdministrativeArea } from '../../models/AdministrativeArea.js';
import { AuthToken } from '../../models/AuthToken.js';
import { Department } from '../../models/Department.js';
import { User } from '../../models/User.js';
import type { Mailer } from '../../services/mailer.js';
import { AppError } from '../../utils/AppError.js';
import { sendLink } from '../auth/links.js';
import type { UserDoc } from '../auth/present.js';
import { revoke } from '../auth/sessions.js';
import { audited } from './audit.js';
import { assertId, invalid, missing } from './common.js';

const present = (u: HydratedDocument<InferSchemaType<typeof User.schema>>): AdminUser => ({
  id: String(u._id), fullName: u.fullName, email: u.email, phone: u.phone ?? '', role: u.role,
  departmentId: u.departmentId ? String(u.departmentId) : null, areaIds: (u.areaScopeIds ?? []).map(String),
  active: u.accountStatus === 'active', invitePending: u.invitePending,
});

const query = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(20),
  role: z.enum(ROLES).optional(),
  search: z.string().trim().max(100).optional(),
});

const emailTaken = () => new AppError(409, 'EMAIL_TAKEN', 'This email already has an account.');

const assertPlace = async (departmentId: unknown, areaIds: string[], session: ClientSession) => {
  const department = isValidObjectId(departmentId) && (await Department.exists({ _id: departmentId as string, status: 'active' }).session(session));
  if (!department) throw invalid('departmentId', 'Choose an active department.');
  if (areaIds.length && (!areaIds.every((a) => isValidObjectId(a)) || (await AdministrativeArea.countDocuments({ _id: { $in: areaIds } }).session(session)) !== areaIds.length)) {
    throw invalid('areaIds', 'Choose areas from the list.');
  }
};

export const usersRouter = (mailer: Mailer, clientOrigin: string): Router => {
  const router = Router();

  router.get('/', async (req, res) => {
    const { page, limit, role, search } = query.parse(req.query);
    // Escaped, so what is typed is matched as text and never run as a pattern.
    const text = search && new RegExp(search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
    const filter = { ...(role && { role }), ...(text && { $or: [{ fullName: text }, { email: text }] }) };
    const [found, total] = await Promise.all([
      User.find(filter).sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit),
      User.countDocuments(filter),
    ]);
    const body: ApiResponse<AdminUser[]> = { success: true, data: found.map(present), meta: { page, limit, total } };
    res.json(body);
  });

  router.post('/', async (req, res) => {
    const { departmentId, areaIds = [], ...fields } = inviteUserSchema.parse(req.body);
    const user = await audited(req, res, async (session) => {
      await assertPlace(departmentId, areaIds, session);
      if (await User.exists({ email: fields.email }).session(session)) throw emailTaken();
      // "!" is not a password hash, so no password matches until the invite is accepted.
      const [made] = await User.create([{ ...fields, departmentId, areaScopeIds: areaIds, passwordHash: '!', invitePending: true }], { session });
      return { result: made!, action: 'user.invite', entityType: 'user', entityId: String(made!._id), before: null, after: present(made!) };
    });
    await sendLink(mailer, clientOrigin, user, 'invite');
    res.status(201).json({ success: true, data: present(user) } satisfies ApiResponse<AdminUser>);
  });

  router.patch('/:id', async (req, res) => {
    const id = assertId(req.params.id);
    const { active, departmentId, areaIds, email, ...fields } = updateUserSchema.parse(req.body);
    const edits = { ...fields, departmentId, areaIds, email };
    const { user, reinvite } = await audited(req, res, async (session) => {
      const found = await User.findById(id).session(session);
      if (!found) throw missing();
      const before = present(found);
      const staff = found.role === 'dept_admin' || found.role === 'field_staff';
      if (!staff && Object.values(edits).some((v) => v !== undefined)) throw invalid('role', 'This account can only be activated or deactivated.');
      if (active === false && String((res.locals.user as UserDoc)._id) === id) throw invalid('active', 'You cannot deactivate yourself.');
      const emailChanged = email !== undefined && email !== found.email;
      if (emailChanged) {
        if (!found.invitePending) throw invalid('email', 'The email cannot change after the invite is accepted.');
        if (await User.exists({ email }).session(session)) throw emailTaken();
        found.email = email;
      }
      found.set(fields);
      if (departmentId !== undefined) found.set('departmentId', departmentId);
      if (areaIds !== undefined) found.set('areaScopeIds', areaIds);
      if (active !== undefined) found.accountStatus = active ? 'active' : 'deactivated';
      // Also covers reactivating someone whose department has since been closed.
      if (staff && found.accountStatus === 'active') await assertPlace(String(found.departmentId), areaIds ?? [], session);
      await found.save({ session });
      if (active === false || emailChanged) await AuthToken.deleteMany({ userId: found._id }).session(session);
      if (active === false) await revoke({ userId: found._id }).session(session);
      // A head who leaves the department, or is switched off, stops being its head.
      if (before.departmentId && (active === false || String(found.departmentId) !== before.departmentId || found.role !== 'dept_admin')) {
        await Department.updateMany({ departmentAdminId: found._id }, { departmentAdminId: null }, { session });
      }
      const action = active === undefined ? 'user.update' : active ? 'user.activate' : 'user.deactivate';
      return {
        result: { user: found, reinvite: emailChanged && found.accountStatus === 'active' },
        action, entityType: 'user', entityId: id, before, after: present(found),
      };
    });
    if (reinvite) await sendLink(mailer, clientOrigin, user, 'invite');
    res.json({ success: true, data: present(user) } satisfies ApiResponse<AdminUser>);
  });

  router.post('/:id/invite', async (req, res) => {
    const id = assertId(req.params.id);
    const user = await audited(req, res, async (session) => {
      const found = await User.findOne({ _id: id, invitePending: true, accountStatus: 'active' }).session(session);
      if (!found) throw invalid('id', 'There is no pending invite for this account.');
      return { result: found, action: 'user.reinvite', entityType: 'user', entityId: id, before: null, after: null };
    });
    await sendLink(mailer, clientOrigin, user, 'invite');
    res.json({ success: true, data: null } satisfies ApiResponse<null>);
  });

  return router;
};
