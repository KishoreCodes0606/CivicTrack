import { emailSchema, loginSchema, registerSchema, resetPasswordSchema, tokenSchema, type ApiResponse, type SessionPayload } from '@civictrack/shared';
import { Router, type Response } from 'express';
import { isValidObjectId } from 'mongoose';
import { rateLimit } from '../../middleware/rate-limit.js';
import { AdministrativeArea } from '../../models/AdministrativeArea.js';
import { Session } from '../../models/Session.js';
import { User } from '../../models/User.js';
import type { Mailer } from '../../services/mailer.js';
import { AppError } from '../../utils/AppError.js';
import { hashPassword, hashToken, verifyPassword } from '../../utils/crypto.js';
import { sendLink, useLink } from './links.js';
import { presentUser, type UserDoc } from './present.js';
import { clearRefreshCookie, issueSession, readRefreshCookie, revoke, type SessionConfig } from './sessions.js';

type Deps = { mailer: Mailer; clientOrigin: string; sessions: SessionConfig };

const QUARTER_HOUR = 15 * 60_000;
const badLogin = () => new AppError(401, 'INVALID_CREDENTIALS', 'The email or password is incorrect.');
const badLink = () => new AppError(400, 'LINK_INVALID', 'This link has expired or was already used. Please ask for a new one.');
const emailTaken = () => new AppError(409, 'EMAIL_TAKEN', 'This email already has an account.');
const done: ApiResponse<null> = { success: true, data: null };

export const assertWard = async (areaId: string) => {
  const found = isValidObjectId(areaId) && (await AdministrativeArea.exists({ _id: areaId, areaType: 'ward', status: 'active' }));
  if (!found) throw new AppError(400, 'VALIDATION_ERROR', 'Some fields are invalid.', [{ field: 'areaId', message: 'Choose your ward.' }]);
};

export const authRouter = ({ mailer, clientOrigin, sessions }: Deps): Router => {
  const router = Router();
  // Compared against when no account matches, so both cases take about as long.
  const decoy = hashPassword('no-such-account');

  const signedIn = async (res: Response, user: UserDoc, status = 200, familyId?: string) => {
    const accessToken = await issueSession(res, sessions, user._id, familyId);
    const body: ApiResponse<SessionPayload> = { success: true, data: { accessToken, user: presentUser(user) } };
    res.status(status).json(body);
  };

  router.post('/register', rateLimit(5, 60 * 60_000), async (req, res) => {
    const { password, areaId, ...fields } = registerSchema.parse(req.body);
    await assertWard(areaId);
    if (await User.exists({ email: fields.email })) throw emailTaken();
    const user = await User.create({ ...fields, administrativeAreaId: areaId, passwordHash: await hashPassword(password) })
      .catch((error: { code?: number }) => { throw error.code === 11000 ? emailTaken() : error; });
    await sendLink(mailer, clientOrigin, user, 'verify_email');
    await signedIn(res, user, 201);
  });

  router.post('/login', rateLimit(5, QUARTER_HOUR), async (req, res) => {
    const { email, password } = loginSchema.parse(req.body);
    const user = await User.findOne({ email }).select('+passwordHash');
    const matches = await verifyPassword(password, user?.passwordHash ?? (await decoy));
    if (!user || !matches || user.accountStatus !== 'active') throw badLogin();
    await signedIn(res, user);
  });

  router.post('/refresh', async (req, res) => {
    const token = readRefreshCookie(req);
    const expired = () => {
      clearRefreshCookie(res, sessions);
      return new AppError(401, 'UNAUTHENTICATED', 'Please log in to continue.');
    };
    if (!token) throw expired();
    const tokenHash = hashToken(token);
    const current = await Session.findOneAndUpdate(
      { tokenHash, replacedAt: null, revokedAt: null, expiresAt: { $gt: new Date() } },
      { replacedAt: new Date() },
    );
    if (!current) {
      const reused = await Session.findOne({ tokenHash, replacedAt: { $ne: null } });
      if (reused) await revoke({ familyId: reused.familyId });
      throw expired();
    }
    const user = await User.findOne({ _id: current.userId, accountStatus: 'active' });
    if (!user) {
      await revoke({ familyId: current.familyId });
      throw expired();
    }
    await signedIn(res, user, 200, current.familyId);
  });

  router.post('/logout', async (req, res) => {
    const token = readRefreshCookie(req);
    const session = token ? await Session.findOne({ tokenHash: hashToken(token) }) : null;
    if (session) await revoke({ familyId: session.familyId });
    clearRefreshCookie(res, sessions);
    res.json(done);
  });

  router.post('/verify-email', async (req, res) => {
    const link = await useLink(tokenSchema.parse(req.body).token, 'verify_email');
    if (!link) throw badLink();
    await User.updateOne({ _id: link.userId }, { emailVerified: true });
    res.json(done);
  });

  // The next two answer identically whether or not the account exists.
  router.post('/resend-verification', rateLimit(5, QUARTER_HOUR), async (req, res) => {
    const { email } = emailSchema.parse(req.body);
    const user = await User.findOne({ email, emailVerified: false, accountStatus: 'active' });
    if (user) await sendLink(mailer, clientOrigin, user, 'verify_email');
    res.json(done);
  });

  router.post('/forgot-password', rateLimit(5, QUARTER_HOUR), async (req, res) => {
    const { email } = emailSchema.parse(req.body);
    const user = await User.findOne({ email, accountStatus: 'active', invitePending: { $ne: true } });
    if (user) await sendLink(mailer, clientOrigin, user, 'reset_password');
    res.json(done);
  });

  router.post('/reset-password', rateLimit(5, QUARTER_HOUR), async (req, res) => {
    const { token, password } = resetPasswordSchema.parse(req.body);
    const link = await useLink(token, 'reset_password');
    if (!link) throw badLink();
    await User.updateOne({ _id: link.userId }, { passwordHash: await hashPassword(password) });
    await revoke({ userId: link.userId });
    res.json(done);
  });

  router.post('/accept-invite', rateLimit(5, QUARTER_HOUR), async (req, res) => {
    const { token, password } = resetPasswordSchema.parse(req.body);
    const link = await useLink(token, 'invite');
    if (!link) throw badLink();
    const accepted = await User.updateOne(
      { _id: link.userId, invitePending: true, accountStatus: 'active' },
      { passwordHash: await hashPassword(password), invitePending: false, emailVerified: true },
    );
    if (!accepted.modifiedCount) throw badLink();
    res.json(done);
  });

  return router;
};
