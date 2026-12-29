import type { ApiResponse, ComplaintStatus, DashboardSummary } from '@civictrack/shared';
import { Router } from 'express';
import { Complaint } from '../../models/Complaint.js';
import type { UserDoc } from '../auth/present.js';
import { summarise, withNames } from '../complaints/present.js';
import { scopeOf } from '../complaints/scope.js';

export const dashboardRouter = Router();

dashboardRouter.get('/summary', async (_req, res) => {
  const user = res.locals.user as UserDoc;
  const scope = await scopeOf(user);
  const count = (...statuses: ComplaintStatus[]) => Complaint.countDocuments({ ...scope, status: { $in: statuses } });
  // Citizens see their latest reports; officials see the ones that have waited longest.
  const recentQuery = user.role === 'citizen'
    ? Complaint.find(scope).sort({ createdAt: -1 })
    : Complaint.find({ ...scope, status: { $in: ['submitted', 'under_review', 'reopened'] } }).sort({ createdAt: 1 });
  const [total, waiting, inProgress, resolved, recent] = await Promise.all([
    Complaint.countDocuments(scope),
    count('submitted', 'under_review', 'reopened'),
    count('assigned', 'in_progress'),
    count('resolved', 'closed'),
    withNames(recentQuery.limit(5)),
  ]);
  const body: ApiResponse<DashboardSummary> = { success: true, data: { total, waiting, inProgress, resolved, recent: (recent as unknown[]).map((c) => summarise(c)) } };
  res.json(body);
});
