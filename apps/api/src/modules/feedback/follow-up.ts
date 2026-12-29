import type { FollowUp, Rating, SystemSettingsValues } from '@civictrack/shared';
import { Feedback } from '../../models/Feedback.js';

type State = { _id: unknown; status: string; resolvedAt?: Date | null; reopenCount: number };

const done = (status: string) => status === 'resolved' || status === 'closed';

export const reopenDeadline = (c: State, settings: SystemSettingsValues): Date | null =>
  done(c.status) && c.resolvedAt && c.reopenCount < settings.maxReopens
    ? new Date(c.resolvedAt.getTime() + settings.reopenWindowDays * 86_400_000)
    : null;

export const ratingsOf = async (complaintId: unknown): Promise<Rating[]> =>
  (await Feedback.find({ complaintId: complaintId as string }).sort({ createdAt: 1 }))
    .map((f) => ({ rating: f.rating, comment: f.comment, at: f.createdAt.toISOString() }));

export const followUpFor = async (c: State, settings: SystemSettingsValues): Promise<FollowUp> => {
  const until = reopenDeadline(c, settings);
  const canReopen = Boolean(until && until.getTime() >= Date.now());
  return {
    canRate: done(c.status) && !(await Feedback.exists({ complaintId: c._id as string, cycle: c.reopenCount })),
    canReopen,
    reopenUntil: canReopen ? until!.toISOString() : null,
    ratings: await ratingsOf(c._id),
  };
};
