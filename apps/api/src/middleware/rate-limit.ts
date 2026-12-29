import type { Request, RequestHandler, Response } from 'express';
import { AppError } from '../utils/AppError.js';

const byAddress = (req: Request, _res: Response) => req.ip ?? 'unknown';

/** Fixed window per client address (or the given key), held in memory: counts reset when the server restarts. */
export const rateLimit = (max: number, windowMs: number, keyOf = byAddress): RequestHandler => {
  const hits = new Map<string, { count: number; resetAt: number }>();
  return (req, res, next) => {
    const now = Date.now();
    for (const [key, hit] of hits) if (hit.resetAt <= now) hits.delete(key);
    const key = keyOf(req, res);
    const hit = hits.get(key) ?? { count: 0, resetAt: now + windowMs };
    hits.set(key, { ...hit, count: hit.count + 1 });
    if (hit.count >= max) throw new AppError(429, 'RATE_LIMITED', 'Too many attempts. Please wait and try again.');
    next();
  };
};
