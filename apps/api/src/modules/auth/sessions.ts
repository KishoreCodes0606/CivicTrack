import { randomUUID } from 'node:crypto';
import type { Request, Response } from 'express';
import { jwtVerify, SignJWT } from 'jose';
import type { Types } from 'mongoose';
import { Session } from '../../models/Session.js';
import { hashToken, newToken } from '../../utils/crypto.js';

const COOKIE = 'ct_refresh';
const COOKIE_PATH = '/api/v1/auth';
const REFRESH_MS = 30 * 24 * 3_600_000;

export type SessionConfig = { jwtSecret: Uint8Array; secureCookies: boolean };

const cookieOptions = ({ secureCookies }: SessionConfig) =>
  ({ httpOnly: true, sameSite: 'lax', secure: secureCookies, path: COOKIE_PATH }) as const;

export const readRefreshCookie = (req: Request): string | undefined =>
  req.headers.cookie?.split(';').map((part) => part.trim()).find((part) => part.startsWith(`${COOKIE}=`))?.slice(COOKIE.length + 1);

export const clearRefreshCookie = (res: Response, config: SessionConfig) => res.clearCookie(COOKIE, cookieOptions(config));

/** Sets a fresh refresh cookie and returns a short-lived access token. */
export const issueSession = async (res: Response, config: SessionConfig, userId: Types.ObjectId, familyId: string = randomUUID()) => {
  const refreshToken = newToken();
  await Session.create({ userId, familyId, tokenHash: hashToken(refreshToken), expiresAt: new Date(Date.now() + REFRESH_MS) });
  res.cookie(COOKIE, refreshToken, { ...cookieOptions(config), maxAge: REFRESH_MS });
  return new SignJWT({ sid: familyId })
    .setProtectedHeader({ alg: 'HS256' }).setSubject(String(userId)).setIssuedAt().setExpirationTime('15m')
    .sign(config.jwtSecret);
};

export const readAccessToken = async (token: string, { jwtSecret }: SessionConfig) => {
  const { payload } = await jwtVerify(token, jwtSecret, { algorithms: ['HS256'] });
  return { userId: String(payload.sub), familyId: String(payload.sid), expiresAt: Number(payload.exp) * 1000 };
};

export const isLive = async (familyId: string): Promise<boolean> =>
  Boolean(await Session.exists({ familyId, revokedAt: null, expiresAt: { $gt: new Date() } }));

export const revoke = (filter: { userId?: Types.ObjectId; familyId?: string | { $ne: string } }) =>
  Session.updateMany({ ...filter, revokedAt: null }, { revokedAt: new Date() });
