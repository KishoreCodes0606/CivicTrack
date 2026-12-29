import { ROLES } from '@civictrack/shared';
import { Schema, model } from 'mongoose';

const schema = new Schema({
  fullName: { type: String, required: true, trim: true },
  email: { type: String, required: true, unique: true, lowercase: true, trim: true },
  passwordHash: { type: String, required: true, select: false },
  phone: { type: String, default: '' },
  role: { type: String, enum: ROLES, required: true, default: 'citizen' },
  administrativeAreaId: { type: Schema.Types.ObjectId, ref: 'AdministrativeArea' },
  accountStatus: { type: String, enum: ['active', 'deactivated'], default: 'active' },
  emailVerified: { type: Boolean, default: false },
  departmentId: { type: Schema.Types.ObjectId, ref: 'Department' },
  areaScopeIds: [{ type: Schema.Types.ObjectId, ref: 'AdministrativeArea' }],
  emailUpdates: { type: Boolean, default: true },
  invitePending: { type: Boolean, default: false },
}, { timestamps: true });

export const User = model('User', schema);
