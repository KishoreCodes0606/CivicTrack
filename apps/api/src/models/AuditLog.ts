import { Schema, model } from 'mongoose';

/** Append-only: nothing in the application updates or deletes these. */
const schema = new Schema({
  actorId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  action: { type: String, required: true },
  entityType: { type: String, required: true },
  entityId: { type: String, required: true },
  before: { type: Schema.Types.Mixed, default: null },
  after: { type: Schema.Types.Mixed, default: null },
  ip: { type: String, default: '' },
}, { timestamps: { createdAt: true, updatedAt: false }, minimize: false });

schema.index({ createdAt: -1 });

export const AuditLog = model('AuditLog', schema);
