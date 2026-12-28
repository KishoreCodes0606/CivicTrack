import { Schema, model } from 'mongoose';

const schema = new Schema({
  complaintId: { type: Schema.Types.ObjectId, ref: 'Complaint', required: true, index: true },
  employeeId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  assignedBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  assignedAt: { type: Date, default: Date.now },
  assignmentStatus: { type: String, enum: ['pending', 'accepted', 'declined', 'reassigned', 'completed'], default: 'pending' },
  reassignmentReason: { type: String, default: '' },
});

schema.index({ employeeId: 1, assignmentStatus: 1 });

export const Assignment = model('Assignment', schema);
