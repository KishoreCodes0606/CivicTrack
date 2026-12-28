import type { Role } from '@civictrack/shared';
import type { RequestHandler } from 'express';
import { User } from '../models/User.js';
import { isLive, readAccessToken, type SessionConfig } from '../modules/auth/sessions.js';
import { AppError } from '../utils/AppError.js';

const unauthenticated = () => new AppError(401, 'UNAUTHENTICATED', 'Please log in to continue.');

/** Valid token, live session and active account, read from the database on each request. */
export const authenticate = (config: SessionConfig): RequestHandler => async (req, res, next) => {
  const token = req.headers.authorization?.match(/^Bearer (.+)$/)?.[1];
  if (!token) throw unauthenticated();
  const claims = await readAccessToken(token, config).catch(() => { throw unauthenticated(); });
  const user = await User.findOne({ _id: claims.userId, accountStatus: 'active' });
  if (!user || !(await isLive(claims.familyId))) throw unauthenticated();
  res.locals.user = user;
  res.locals.familyId = claims.familyId;
  next();
};

/** Use after authenticate. */
export const authorize = (...roles: Role[]): RequestHandler => (_req, res, next) => {
  if (!roles.includes((res.locals.user as { role: Role }).role)) throw new AppError(403, 'FORBIDDEN', 'Your account cannot do that.');
  next();
};
