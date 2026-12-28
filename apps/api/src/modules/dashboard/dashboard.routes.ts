import type { ApiResponse, ComplaintStatus, DashboardSummary } from '@civictrack/shared';
import { Router } from 'express';
import { Complaint } from '../../models/Complaint.js';
import type { UserDoc } from '../auth/present.js';
import { summarise, withNames } from '../complaints/present.js';

export const dashboardRouter = Router();

dashboardRouter.get('/summary', async (_req, res) => {
  const citizenId = (res.locals.user as UserDoc)._id;
  const count = (...statuses: ComplaintStatus[]) => Complaint.countDocuments({ citizenId, status: { $in: statuses } });
  const [total, waiting, inProgress, resolved, recent] = await Promise.all([
    Complaint.countDocuments({ citizenId }),
    count('submitted', 'under_review', 'reopened'),
    count('assigned', 'in_progress'),
    count('resolved', 'closed'),
    withNames(Complaint.find({ citizenId }).sort({ createdAt: -1 }).limit(5)),
  ]);
  const body: ApiResponse<DashboardSummary> = { success: true, data: { total, waiting, inProgress, resolved, recent: (recent as unknown[]).map(summarise) } };
  res.json(body);
});
