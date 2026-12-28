import { Schema, model } from 'mongoose';

const schema = new Schema({
  key: { type: String, required: true, unique: true },
  values: { type: Schema.Types.Mixed },
  // Bumped by every administrative change, which makes concurrent ones run one after another.
  revision: { type: Number, default: 0 },
});

export const SystemSettings = model('SystemSettings', schema);
