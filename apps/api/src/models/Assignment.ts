import { Schema, model } from 'mongoose';
import { attachmentSchema } from './Complaint.js';

const schema = new Schema({
  complaintId: { type: Schema.Types.ObjectId, ref: 'Complaint', required: true, index: true },
  employeeId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  assignedBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  assignedAt: { type: Date, default: Date.now },
  assignmentStatus: { type: String, enum: ['pending', 'accepted', 'declined', 'reassigned', 'completed'], default: 'pending' },
  reassignmentReason: { type: String, default: '' },
  acceptedAt: { type: Date, default: null },
  startedAt: { type: Date, default: null },
  completedAt: { type: Date, default: null },
  resolution: {
    type: new Schema({ description: String, photos: [attachmentSchema], submittedAt: Date }, { _id: false }),
    default: null,
  },
});

schema.index({ employeeId: 1, assignmentStatus: 1 });

export const Assignment = model('Assignment', schema);
