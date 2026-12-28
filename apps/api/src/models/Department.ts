import { Schema, model } from 'mongoose';

const schema = new Schema({
  departmentName: { type: String, required: true, unique: true },
  description: { type: String, default: '' },
  status: { type: String, enum: ['active', 'inactive'], default: 'active' },
});

export const Department = model('Department', schema);
