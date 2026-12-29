import { Schema, model } from 'mongoose';
import { attachmentSchema } from './Complaint.js';

const schema = new Schema({
  complaintId: { type: Schema.Types.ObjectId, ref: 'Complaint', required: true, index: true },
  assignmentId: { type: Schema.Types.ObjectId, ref: 'Assignment', required: true, index: true },
  authorId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  note: { type: String, required: true },
  photos: [attachmentSchema],
  visibility: { type: String, enum: ['public', 'internal'], default: 'internal' },
}, { timestamps: true });

export const WorkUpdate = model('WorkUpdate', schema);
