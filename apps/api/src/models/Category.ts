import { PRIORITIES } from '@civictrack/shared';
import { Schema, model } from 'mongoose';

const schema = new Schema({
  categoryName: { type: String, required: true, unique: true },
  departmentId: { type: Schema.Types.ObjectId, ref: 'Department', required: true },
  defaultPriority: { type: String, enum: PRIORITIES, required: true },
  status: { type: String, enum: ['active', 'inactive'], default: 'active' },
});

export const Category = model('Category', schema);
