import { changePasswordSchema, profileSchema, type AccountUser, type ApiResponse } from '@civictrack/shared';
import { Router, type Response } from 'express';
import { authenticate } from '../../middleware/auth.js';
import { User } from '../../models/User.js';
import { AppError } from '../../utils/AppError.js';
import { hashPassword, verifyPassword } from '../../utils/crypto.js';
import { assertWard } from '../auth/auth.routes.js';
import { presentUser, type UserDoc } from '../auth/present.js';
import { revoke, type SessionConfig } from '../auth/sessions.js';

const send = (res: Response, user: UserDoc) => {
  const body: ApiResponse<AccountUser> = { success: true, data: presentUser(user) };
  res.json(body);
};

export const meRouter = (sessions: SessionConfig): Router => {
  const router = Router();
  router.use(authenticate(sessions));

  router.get('/', (_req, res) => send(res, res.locals.user as UserDoc));

  router.patch('/', async (req, res) => {
    const user = res.locals.user as UserDoc;
    const { fullName, phone, areaId, emailUpdates } = profileSchema.parse(req.body);
    // Keeping a ward that has since been switched off is allowed; choosing one is not.
    if (areaId && areaId !== String(user.administrativeAreaId ?? '')) {
      await assertWard(areaId);
      user.set('administrativeAreaId', areaId);
    }
    user.set({ fullName, phone, ...(emailUpdates !== undefined && { emailUpdates }) });
    send(res, await user.save());
  });

  router.post('/change-password', async (req, res) => {
    const user = res.locals.user as UserDoc;
    const { currentPassword, newPassword } = changePasswordSchema.parse(req.body);
    const stored = await User.findById(user._id).select('+passwordHash');
    if (!stored || !(await verifyPassword(currentPassword, stored.passwordHash))) {
      throw new AppError(400, 'WRONG_PASSWORD', 'The current password is incorrect.');
    }
    stored.passwordHash = await hashPassword(newPassword);
    await stored.save();
    await revoke({ userId: user._id, familyId: { $ne: res.locals.familyId as string } });
    res.json({ success: true, data: null } satisfies ApiResponse<null>);
  });

  return router;
};
