import { Schema, model } from 'mongoose';

const schema = new Schema({
  departmentName: { type: String, required: true, unique: true },
  description: { type: String, default: '' },
  assignedAreas: [{ type: Schema.Types.ObjectId, ref: 'AdministrativeArea' }],
  departmentAdminId: { type: Schema.Types.ObjectId, ref: 'User', default: null },
  status: { type: String, enum: ['active', 'inactive'], default: 'active' },
});

export const Department = model('Department', schema);
