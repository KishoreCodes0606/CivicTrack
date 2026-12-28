import { Schema, model } from 'mongoose';

const schema = new Schema({
  areaName: { type: String, required: true, unique: true },
  areaType: { type: String, enum: ['region', 'zone', 'ward', 'locality'], required: true },
  parentAreaId: { type: Schema.Types.ObjectId, ref: 'AdministrativeArea', default: null },
  ancestorIds: [{ type: Schema.Types.ObjectId, ref: 'AdministrativeArea' }],
  status: { type: String, enum: ['active', 'inactive'], default: 'active' },
});

export const AdministrativeArea = model('AdministrativeArea', schema);
