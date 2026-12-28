import { Schema, model } from 'mongoose';

const schema = new Schema({
  recipientId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  title: { type: String, required: true },
  message: { type: String, required: true },
  notificationType: { type: String, required: true },
  relatedComplaintCode: { type: String, default: null },
  isRead: { type: Boolean, default: false },
  eventKey: { type: String, required: true },
}, { timestamps: true });

schema.index({ recipientId: 1, createdAt: -1 });
schema.index({ recipientId: 1, eventKey: 1 }, { unique: true });

export const Notification = model('Notification', schema);
