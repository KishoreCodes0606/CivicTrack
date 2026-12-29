import { AuthToken } from '../../models/AuthToken.js';
import type { Mailer } from '../../services/mailer.js';
import { hashToken, newToken } from '../../utils/crypto.js';
import type { UserDoc } from './present.js';

const kinds = {
  verify_email: { path: '/verify-email', hours: 24, subject: 'Verify your CivicTrack email', lifetime: '24 hours' },
  reset_password: { path: '/reset-password', hours: 0.5, subject: 'Reset your CivicTrack password', lifetime: '30 minutes' },
  invite: { path: '/accept-invite', hours: 72, subject: 'You are invited to CivicTrack', lifetime: '72 hours' },
} as const;

type Purpose = keyof typeof kinds;

/** Replaces any earlier link of the same kind. A mail failure is logged, not thrown: the person can ask again. */
export const sendLink = async (mailer: Mailer, clientOrigin: string, user: UserDoc, purpose: Purpose) => {
  const { path, hours, subject, lifetime } = kinds[purpose];
  const token = newToken();
  await AuthToken.deleteMany({ userId: user._id, purpose });
  await AuthToken.create({ userId: user._id, purpose, tokenHash: hashToken(token), expiresAt: new Date(Date.now() + hours * 3_600_000) });
  const link = new URL(path, clientOrigin);
  link.searchParams.set('token', token);
  // Not awaited: a slow mail server must not hold up the request, or reveal by timing which addresses exist.
  void mailer
    .send({ to: user.email, subject, text: `Open this link within ${lifetime}: ${link.href}` })
    .catch((error: Error) => console.error(`Mail could not be sent: ${error.message}`));
};

/** Marks the link used in the same step that reads it, so it works only once. */
export const useLink = (token: string, purpose: Purpose) =>
  AuthToken.findOneAndUpdate(
    { tokenHash: hashToken(token), purpose, usedAt: null, expiresAt: { $gt: new Date() } },
    { usedAt: new Date() },
  );
