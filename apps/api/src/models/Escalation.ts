import { Schema, model } from 'mongoose';

const schema = new Schema({
  complaintId: { type: Schema.Types.ObjectId, ref: 'Complaint', required: true },
  cycle: { type: Number, required: true },
  escalationLevel: { type: Number, enum: [1, 2], required: true },
  reason: { type: String, required: true },
  raisedBy: { type: Schema.Types.ObjectId, ref: 'User', default: null },
  escalationStatus: { type: String, enum: ['open', 'resolved'], default: 'open' },
  resolvedAt: { type: Date, default: null },
}, { timestamps: true });

// One per level in each cycle, so repeating the check cannot escalate twice.
schema.index({ complaintId: 1, cycle: 1, escalationLevel: 1 }, { unique: true });
schema.index({ escalationStatus: 1, createdAt: -1 });

export const Escalation = model('Escalation', schema);
