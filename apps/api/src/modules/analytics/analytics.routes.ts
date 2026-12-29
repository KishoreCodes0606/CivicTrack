import { periodSchema, REPORTS, type ApiResponse, type ReportType } from '@civictrack/shared';
import { Router, type Response } from 'express';
import { AdministrativeArea } from '../../models/AdministrativeArea.js';
import { Category } from '../../models/Category.js';
import { Department } from '../../models/Department.js';
import { AppError } from '../../utils/AppError.js';
import type { UserDoc } from '../auth/present.js';
import { complaintsFor, employees, groups, isOverdue, overview } from './figures.js';

const userOf = (res: Response) => res.locals.user as UserDoc;
const send = <T>(res: Response, data: T) => res.json({ success: true, data } satisfies ApiResponse<T>);

export const analyticsRouter = Router();

analyticsRouter.get('/overview', async (req, res) => {
  send(res, await overview(await complaintsFor(userOf(res), periodSchema.parse(req.query).days)));
});
analyticsRouter.get('/departments', async (req, res) => {
  send(res, await groups(userOf(res), await complaintsFor(userOf(res), periodSchema.parse(req.query).days)));
});
analyticsRouter.get('/employees', async (req, res) => {
  send(res, await employees(userOf(res), await complaintsFor(userOf(res), periodSchema.parse(req.query).days)));
});

/** Quoted, and anything a spreadsheet would read as a formula is prefixed so it stays text. */
const cell = (value: unknown) => {
  const text = String(value ?? '');
  return `"${(/^[=+\-@\t\r]/.test(text) ? `'${text}` : text).replace(/"/g, '""')}"`;
};
const csv = (rows: unknown[][]) => rows.map((row) => row.map(cell).join(',')).join('\r\n') + '\r\n';

const names = async (model: typeof Category | typeof Department | typeof AdministrativeArea, field: string) =>
  new Map((await (model as typeof Category).find().lean()).map((d) => [String(d._id), String((d as unknown as Record<string, unknown>)[field])]));

const reports: Record<ReportType, (user: UserDoc, list: Awaited<ReturnType<typeof complaintsFor>>) => Promise<unknown[][]>> = {
  complaints: async (_user, list) => {
    const [category, department, ward] = await Promise.all([
      names(Category, 'categoryName'), names(Department, 'departmentName'), names(AdministrativeArea, 'areaName'),
    ]);
    return [
      ['ID', 'Title', 'Category', 'Department', 'Ward', 'Priority', 'Status', 'Reported', 'Due', 'Resolved', 'Overdue'],
      ...list.map((c) => [
        c.complaintId, c.title, category.get(String(c.categoryId)), department.get(String(c.departmentId)), ward.get(String(c.administrativeAreaId)),
        c.priority, c.status, c.createdAt.toISOString(), c.dueDate.toISOString(), c.resolvedAt?.toISOString() ?? '', isOverdue(c) ? 'yes' : 'no',
      ]),
    ];
  },
  departments: async (user, list) => [
    [user.role === 'super_admin' ? 'Department' : 'Category', 'Total', 'Open', 'Overdue', 'Resolved', 'Average hours to resolve'],
    ...(await groups(user, list)).map((g) => [g.name, g.total, g.open, g.overdue, g.resolved, g.avgResolutionHours]),
  ],
  employees: async (user, list) => [
    ['Field staff', 'Open', 'Overdue', 'Completed', 'Average hours to resolve'],
    ...(await employees(user, list)).map((e) => [e.name, e.open, e.overdue, e.completed, e.avgResolutionHours]),
  ],
};

export const reportsRouter = Router();

reportsRouter.get('/:type', async (req, res) => {
  const type = REPORTS.find((r) => r === req.params.type);
  if (!type) throw new AppError(404, 'NOT_FOUND', 'The requested resource does not exist.');
  const user = userOf(res);
  const rows = await reports[type](user, await complaintsFor(user, periodSchema.parse(req.query).days));
  // The byte order mark lets spreadsheet programs read non-English letters correctly.
  res.set({ 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': `attachment; filename="${type}.csv"` }).send(`\uFEFF${csv(rows)}`);
});
