import { Schema, model } from 'mongoose';

const schema = new Schema({
  complaintId: { type: Schema.Types.ObjectId, ref: 'Complaint', required: true },
  citizenId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  rating: { type: Number, required: true, min: 1, max: 5 },
  comment: { type: String, default: '' },
  cycle: { type: Number, required: true },
}, { timestamps: true });

// One rating for each resolution.
schema.index({ complaintId: 1, cycle: 1 }, { unique: true });

export const Feedback = model('Feedback', schema);
