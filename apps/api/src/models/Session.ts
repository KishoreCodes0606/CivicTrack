import { Schema, model } from 'mongoose';

/** One row per refresh token. Rows that share a familyId are one signed-in session. */
const schema = new Schema({
  userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  tokenHash: { type: String, required: true, unique: true },
  familyId: { type: String, required: true, index: true },
  expiresAt: { type: Date, required: true, expires: 0 },
  replacedAt: { type: Date, default: null },
  revokedAt: { type: Date, default: null },
});

export const Session = model('Session', schema);
