import { Schema, model } from 'mongoose';

const schema = new Schema({
  recipientId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  title: { type: String, required: true },
  message: { type: String, required: true },
  notificationType: { type: String, required: true },
  relatedComplaintCode: { type: String, default: null },
  isRead: { type: Boolean, default: false },
  // Older records have no state, so they are never emailed.
  emailState: { type: String, enum: ['pending', 'sending', 'sent', 'failed', 'none'], default: 'pending' },
  emailAttempts: { type: Number, default: 0 },
  nextEmailAt: { type: Date, default: Date.now },
  eventKey: { type: String, required: true },
}, { timestamps: true });

schema.index({ recipientId: 1, createdAt: -1 });
schema.index({ emailState: 1, nextEmailAt: 1 });
schema.index({ recipientId: 1, eventKey: 1 }, { unique: true });

export const Notification = model('Notification', schema);
