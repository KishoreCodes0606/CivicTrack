import type { Request, Response } from 'express';
import mongoose, { type ClientSession } from 'mongoose';
import { AuditLog } from '../../models/AuditLog.js';
import { SystemSettings } from '../../models/SystemSettings.js';
import type { UserDoc } from '../auth/present.js';

type Change<T> = { result: T; action: string; entityType: string; entityId: string; before: unknown; after: unknown };

/**
 * Runs an administrative change and writes its audit entry in one transaction.
 * The revision bump comes first, so two changes cannot each pass a check the other is about to break.
 */
export const audited = <T>(req: Request, res: Response, change: (session: ClientSession) => Promise<Change<T>>): Promise<T> =>
  mongoose.connection.transaction(async (session) => {
    await SystemSettings.updateOne({ key: 'main' }, { $inc: { revision: 1 } }, { upsert: true, session });
    const { result, ...entry } = await change(session);
    await AuditLog.create([{ ...entry, actorId: (res.locals.user as UserDoc)._id, ip: req.ip ?? '' }], { session });
    return result;
  });
