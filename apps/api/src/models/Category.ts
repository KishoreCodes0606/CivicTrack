import { PRIORITIES } from '@civictrack/shared';
import { Schema, model } from 'mongoose';

const schema = new Schema({
  categoryName: { type: String, required: true, unique: true },
  departmentId: { type: Schema.Types.ObjectId, ref: 'Department', required: true },
  defaultPriority: { type: String, enum: PRIORITIES, required: true },
  slaOverrides: { type: Schema.Types.Mixed, default: {} },
  status: { type: String, enum: ['active', 'inactive'], default: 'active' },
}, { minimize: false });

export const Category = model('Category', schema);
