import type { RequestHandler } from 'express';
import { AppError } from '../utils/AppError.js';

/** Fixed window per client address, held in memory: counts reset when the server restarts. */
export const rateLimit = (max: number, windowMs: number): RequestHandler => {
  const hits = new Map<string, { count: number; resetAt: number }>();
  return (req, _res, next) => {
    const now = Date.now();
    for (const [key, hit] of hits) if (hit.resetAt <= now) hits.delete(key);
    const key = req.ip ?? 'unknown';
    const hit = hits.get(key) ?? { count: 0, resetAt: now + windowMs };
    hits.set(key, { ...hit, count: hit.count + 1 });
    if (hit.count >= max) throw new AppError(429, 'RATE_LIMITED', 'Too many attempts. Please wait and try again.');
    next();
  };
};
