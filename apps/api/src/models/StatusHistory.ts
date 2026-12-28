import { COMPLAINT_STATUSES } from '@civictrack/shared';
import { Schema, model } from 'mongoose';

const schema = new Schema({
  complaintId: { type: Schema.Types.ObjectId, ref: 'Complaint', required: true, index: true },
  previousStatus: { type: String, enum: [...COMPLAINT_STATUSES, null], default: null },
  newStatus: { type: String, enum: COMPLAINT_STATUSES, required: true },
  changedBy: { type: Schema.Types.ObjectId, ref: 'User', default: null },
  remarks: { type: String, default: '' },
  internalRemarks: { type: String, default: '' },
  visibility: { type: String, enum: ['public', 'internal'], default: 'public' },
  timestamp: { type: Date, default: Date.now },
});

export const StatusHistory = model('StatusHistory', schema);
