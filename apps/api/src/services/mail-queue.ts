import { Notification } from '../models/Notification.js';
import { User } from '../models/User.js';
import type { Mailer } from './mailer.js';

const RETRY_MINUTES = [1, 5, 15, 60];
const MAX_ATTEMPTS = 5;
const LEASE_MS = 5 * 60_000;
const BATCH = 20;

/** Which updates are worth an email, by the recipient's role. Everything else stays in the app. */
const emailed: Record<string, string[]> = {
  citizen: ['accepted', 'rejected', 'resolved'], field_staff: ['assignment'], dept_admin: ['escalation'], super_admin: ['escalation'],
};
const page: Record<string, string> = { citizen: '/my/complaints', field_staff: '/tasks', dept_admin: '/office/complaints', super_admin: '/manage/complaints' };

const claim = () => {
  const now = new Date();
  // "sending" past its lease means the server stopped mid-send, so it is tried again.
  return Notification.findOneAndUpdate(
    { emailState: { $in: ['pending', 'sending'] }, nextEmailAt: { $lte: now } },
    { emailState: 'sending', nextEmailAt: new Date(now.getTime() + LEASE_MS) },
    { sort: { createdAt: 1 }, returnDocument: 'after' },
  );
};

/** Sends what is waiting. Safe to run repeatedly and from a timer. */
export const sendQueuedMail = async (mailer: Mailer, clientOrigin: string) => {
  for (let i = 0; i < BATCH; i++) {
    const note = await claim();
    if (!note) return;
    const user = await User.findOne({ _id: note.recipientId, accountStatus: 'active', emailVerified: true, emailUpdates: { $ne: false } });
    if (!user || !emailed[user.role]?.includes(note.notificationType)) {
      await note.updateOne({ emailState: 'none' });
      continue;
    }
    const link = new URL(`${page[user.role]}/${note.relatedComplaintCode ?? ''}`, clientOrigin);
    try {
      await mailer.send({
        to: user.email,
        subject: `CivicTrack: ${note.title}`,
        text: `${note.title}\n${note.message}\n\nOpen it: ${link.href}\n\nYou can turn these emails off on your account page.`,
      });
      await note.updateOne({ emailState: 'sent' });
    } catch (error) {
      const attempts = note.emailAttempts + 1;
      console.error(`Update email failed (attempt ${attempts}): ${(error as Error).message}`);
      await note.updateOne({
        emailAttempts: attempts,
        emailState: attempts >= MAX_ATTEMPTS ? 'failed' : 'pending',
        nextEmailAt: new Date(Date.now() + (RETRY_MINUTES[attempts - 1] ?? 60) * 60_000),
      });
    }
  }
};
