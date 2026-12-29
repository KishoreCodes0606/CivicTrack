import type { AccountUser } from '@civictrack/shared';
import type { HydratedDocument, InferSchemaType } from 'mongoose';
import type { User } from '../../models/User.js';

export type UserDoc = HydratedDocument<InferSchemaType<typeof User.schema>>;

export const presentUser = (user: UserDoc): AccountUser => ({
  id: String(user._id),
  fullName: user.fullName,
  email: user.email,
  phone: user.phone ?? '',
  role: user.role,
  areaId: user.administrativeAreaId ? String(user.administrativeAreaId) : null,
  departmentId: user.departmentId ? String(user.departmentId) : null,
  emailVerified: user.emailVerified,
  emailUpdates: user.emailUpdates !== false,
});
