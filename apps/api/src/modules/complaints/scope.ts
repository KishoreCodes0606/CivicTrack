import { AdministrativeArea } from '../../models/AdministrativeArea.js';
import type { UserDoc } from '../auth/present.js';

/** The condition every complaint query includes. Officers also cover the areas under the ones given to them. */
export const scopeOf = async (user: UserDoc): Promise<Record<string, unknown>> => {
  if (user.role === 'super_admin') return {};
  if (user.role === 'citizen') return { citizenId: user._id };
  if (user.role !== 'dept_admin' || !user.departmentId) return { _id: null };
  const own = user.areaScopeIds ?? [];
  if (!own.length) return { departmentId: user.departmentId };
  const areas = await AdministrativeArea.find({ $or: [{ _id: { $in: own } }, { ancestorIds: { $in: own } }] }).distinct('_id');
  return { departmentId: user.departmentId, administrativeAreaId: { $in: areas } };
};
