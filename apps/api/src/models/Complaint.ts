import { COMPLAINT_STATUSES, PRIORITIES } from '@civictrack/shared';
import { Schema, model } from 'mongoose';

export const attachmentSchema = new Schema({
  publicId: { type: String, required: true },
  type: { type: String, enum: ['photo', 'document'], required: true },
  name: { type: String, required: true },
  mimeType: { type: String, required: true },
  size: { type: Number, required: true },
});

const schema = new Schema({
  complaintId: { type: String, required: true, unique: true },
  submissionId: { type: String, required: true },
  citizenId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  categoryId: { type: Schema.Types.ObjectId, ref: 'Category', required: true },
  departmentId: { type: Schema.Types.ObjectId, ref: 'Department', required: true },
  administrativeAreaId: { type: Schema.Types.ObjectId, ref: 'AdministrativeArea', required: true },
  title: { type: String, required: true },
  description: { type: String, required: true },
  address: { type: String, required: true },
  location: {
    type: { type: String, enum: ['Point'], required: true },
    coordinates: { type: [Number], required: true }, // [longitude, latitude]
  },
  attachments: [attachmentSchema],
  priority: { type: String, enum: PRIORITIES, required: true },
  status: { type: String, enum: COMPLAINT_STATUSES, default: 'submitted' },
  version: { type: Number, default: 0 },
  acceptedAt: { type: Date, default: null },
  rejectionReason: { type: String, default: null },
  duplicateOf: { type: String, default: null },
  assignedEmployeeId: { type: Schema.Types.ObjectId, ref: 'User', default: null },
  transferRequest: {
    type: new Schema({
      departmentId: { type: Schema.Types.ObjectId, ref: 'Department' },
      reason: String,
      requestedBy: { type: Schema.Types.ObjectId, ref: 'User' },
    }, { _id: false }),
    default: null,
  },
  isOverdue: { type: Boolean, default: false },
  escalationLevel: { type: Number, default: 0 },
  // Raised when a new deadline starts the escalation steps again.
  slaCycle: { type: Number, default: 0 },
  closedAt: { type: Date, default: null },
  reopenCount: { type: Number, default: 0 },
  reopenReason: { type: String, default: null },
  // Officials can keep a title off the public and nearby views.
  titleHidden: { type: Boolean, default: false },
  resolvedAt: { type: Date, default: null },
  slaStartedAt: { type: Date, required: true },
  dueDate: { type: Date, required: true },
}, { timestamps: true });

schema.index({ citizenId: 1, createdAt: -1 });
schema.index({ citizenId: 1, submissionId: 1 }, { unique: true });
schema.index({ departmentId: 1, status: 1, dueDate: 1 });
schema.index({ location: '2dsphere' });

export const Complaint = model('Complaint', schema);
