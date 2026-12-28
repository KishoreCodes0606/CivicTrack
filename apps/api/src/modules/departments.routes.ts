import type { ApiResponse, DepartmentOption, StaffLoad } from '@civictrack/shared';
import { Router } from 'express';
import { isValidObjectId, Types } from 'mongoose';
import { Assignment } from '../models/Assignment.js';
import { Department } from '../models/Department.js';
import { User } from '../models/User.js';
import { AppError } from '../utils/AppError.js';
import type { UserDoc } from './auth/present.js';

/** For officers and admins: the list to transfer to, and who is busy. */
export const departmentsRouter = Router();

departmentsRouter.get('/', async (_req, res) => {
  const found = await Department.find({ status: 'active' }).sort({ departmentName: 1 });
  const body: ApiResponse<DepartmentOption[]> = { success: true, data: found.map((d) => ({ id: String(d._id), name: d.departmentName })) };
  res.json(body);
});

departmentsRouter.get('/:id/workload', async (req, res) => {
  const user = res.locals.user as UserDoc;
  const id = String(req.params.id);
  if (!isValidObjectId(id) || (user.role !== 'super_admin' && String(user.departmentId) !== id)) {
    throw new AppError(404, 'NOT_FOUND', 'The requested resource does not exist.');
  }
  const staff = await User.find({ role: 'field_staff', departmentId: id, accountStatus: 'active', invitePending: { $ne: true } }).sort({ fullName: 1 });
  const counts = await Assignment.aggregate<{ _id: Types.ObjectId; open: number }>([
    { $match: { employeeId: { $in: staff.map((s) => s._id) }, assignmentStatus: { $in: ['pending', 'accepted'] } } },
    { $group: { _id: '$employeeId', open: { $sum: 1 } } },
  ]);
  const open = new Map(counts.map((c) => [String(c._id), c.open]));
  const body: ApiResponse<StaffLoad[]> = { success: true, data: staff.map((s) => ({ id: String(s._id), name: s.fullName, openTasks: open.get(String(s._id)) ?? 0 })) };
  res.json(body);
});
