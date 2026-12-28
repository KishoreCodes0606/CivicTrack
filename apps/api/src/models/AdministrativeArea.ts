import { Schema, model } from 'mongoose';

const schema = new Schema({
  areaName: { type: String, required: true, unique: true },
  areaType: { type: String, enum: ['region', 'zone', 'ward', 'locality'], required: true },
  status: { type: String, enum: ['active', 'inactive'], default: 'active' },
});

export const AdministrativeArea = model('AdministrativeArea', schema);
