import { z } from 'zod';

export const ROLES = ['citizen', 'super_admin', 'dept_admin', 'field_staff'] as const;
export type Role = (typeof ROLES)[number];

export const COMPLAINT_STATUSES = [
  'submitted', 'under_review', 'rejected', 'assigned',
  'in_progress', 'resolved', 'closed', 'reopened',
] as const;
export type ComplaintStatus = (typeof COMPLAINT_STATUSES)[number];

export const PRIORITIES = ['low', 'medium', 'high', 'critical'] as const;
export type Priority = (typeof PRIORITIES)[number];

export type ApiMeta = { page: number; limit: number; total: number };
export type ApiError = { code: string; message: string; details?: unknown[] };
export type ApiResponse<T> =
  | { success: true; data: T; meta?: ApiMeta }
  | { success: false; error: ApiError };

export type HealthStatus = { status: 'ok'; database: 'connected' | 'disconnected' };

// Account rules, shared so the client and server cannot drift.
const email = z.string().trim().toLowerCase().pipe(z.email('Enter a valid email address.'));
const password = z.string().min(8, 'Use at least 8 characters.').max(128, 'Use at most 128 characters.');
const fullName = z.string().trim().min(2, 'Enter your full name.').max(80, 'Use at most 80 characters.');
const phone = z.string().trim().regex(/^\d{10}$/, 'Enter a 10-digit phone number.');
const areaId = z.string().min(1, 'Choose your ward.');
const token = z.string().min(1).max(200);

export const registerSchema = z.object({ fullName, email, phone, areaId, password });
export const loginSchema = z.object({ email, password: z.string().min(1, 'Enter your password.').max(128) });
export const emailSchema = z.object({ email });
export const tokenSchema = z.object({ token });
export const resetPasswordSchema = z.object({ token, password });
export const profileSchema = z.object({ fullName, phone, areaId: areaId.optional(), emailUpdates: z.boolean().optional() });
export const changePasswordSchema = z.object({ currentPassword: z.string().min(1, 'Enter your current password.').max(128), newPassword: password });

export type RegisterInput = z.infer<typeof registerSchema>;
export type LoginInput = z.infer<typeof loginSchema>;
export type ProfileInput = z.infer<typeof profileSchema>;
export type ChangePasswordInput = z.infer<typeof changePasswordSchema>;

export type AccountUser = {
  id: string; fullName: string; email: string; phone: string; role: Role; areaId: string | null; departmentId: string | null; emailVerified: boolean; emailUpdates: boolean;
};
export type Ward = { id: string; name: string };
export type SessionPayload = { accessToken: string; user: AccountUser };

export const FILE_LIMITS = {
  photo: { count: 5, bytes: 5 * 1024 * 1024, types: ['image/jpeg', 'image/png', 'image/webp'] },
  document: { count: 2, bytes: 10 * 1024 * 1024, types: ['application/pdf'] },
} as const;

export const complaintSchema = z.object({
  title: z.string().trim().min(8, 'Use at least 8 characters.').max(100, 'Keep the title under 100 characters.'),
  categoryId: z.string().min(1, 'Choose a category.'),
  description: z.string().trim().min(20, 'Describe the problem in at least 20 characters.').max(2000, 'Keep it under 2000 characters.'),
  areaId,
  address: z.string().trim().min(5, 'Enter the street or a landmark.').max(200, 'Keep it under 200 characters.'),
  lat: z.coerce.number().min(-90).max(90),
  lng: z.coerce.number().min(-180).max(180),
  submissionId: z.string().min(8).max(64),
});
export type ComplaintInput = z.infer<typeof complaintSchema>;

export type Category = { id: string; name: string };
export type ComplaintSummary = {
  id: string; title: string; status: ComplaintStatus; priority: Priority; category: string; ward: string; createdAt: string; dueDate: string;
  /** Set for officers and admins only. */
  overdue?: boolean; escalated?: boolean;
};
export type Attachment = { id: string; kind: 'photo' | 'document'; name: string; size: number };
export type ComplaintRecord = ComplaintSummary & {
  description: string; address: string; lat: number; lng: number; department: string; attachments: Attachment[];
  rejectionReason: string | null; official?: OfficialDetails; followUp?: FollowUp;
};
export type TimelineEntry = { status: ComplaintStatus; remarks: string; at: string };
export type DashboardSummary = { total: number; waiting: number; inProgress: number; resolved: number; recent: ComplaintSummary[] };
export type AppNotification = { id: string; title: string; message: string; complaintId: string | null; read: boolean; at: string };

// Administration.
const name = z.string().trim().min(2, 'Use at least 2 characters.').max(80, 'Use at most 80 characters.');
const id = z.string().min(1, 'Choose one.');
const ids = z.array(id).max(200);
const hours = z.number().int('Use whole hours.').min(1, 'Use at least 1 hour.').max(8760, 'Use at most one year.');
const days = z.number().int('Use whole days.').min(1, 'Use at least 1 day.').max(365, 'Use at most one year.');

export const STAFF_ROLES = ['dept_admin', 'field_staff'] as const;
export const AREA_TYPES = ['region', 'zone', 'ward', 'locality'] as const;
export type AreaType = (typeof AREA_TYPES)[number];

export const inviteUserSchema = z.object({
  fullName, email, departmentId: id, areaIds: ids.optional(),
  role: z.enum(STAFF_ROLES, 'Choose officer or field staff.'),
});
export const updateUserSchema = inviteUserSchema.extend({ phone: z.union([phone, z.literal('')]), active: z.boolean() }).partial();
export const departmentSchema = z.object({
  name, description: z.string().trim().max(300, 'Use at most 300 characters.'), areaIds: ids, headId: id.nullable(), active: z.boolean(),
});
const slaOverrides = z.object({ low: hours, medium: hours, high: hours, critical: hours }).partial();
export const categorySchema = z.object({
  name, departmentId: id, defaultPriority: z.enum(PRIORITIES), slaHours: slaOverrides, active: z.boolean(),
});
export const areaSchema = z.object({ name, type: z.enum(AREA_TYPES), parentId: id.nullable(), active: z.boolean() });
export const settingsSchema = z.object({
  slaHours: z.object({ low: hours, medium: hours, high: hours, critical: hours }),
  level2AfterHours: hours, autoCloseDays: days, reopenWindowDays: days,
  maxReopens: z.number().int().min(0, 'Use 0 or more.').max(10, 'Use at most 10.'),
});

export type InviteUserInput = z.infer<typeof inviteUserSchema>;
export type UpdateUserInput = z.infer<typeof updateUserSchema>;
export type DepartmentInput = z.infer<typeof departmentSchema>;
export type CategoryInput = z.infer<typeof categorySchema>;
export type AreaInput = z.infer<typeof areaSchema>;
export type SystemSettingsValues = z.infer<typeof settingsSchema>;

export type AdminUser = {
  id: string; fullName: string; email: string; phone: string; role: Role; departmentId: string | null;
  areaIds: string[]; active: boolean; invitePending: boolean;
};
export type AdminDepartment = DepartmentInput & { id: string };
export type AdminCategory = CategoryInput & { id: string };
export type AdminArea = AreaInput & { id: string };
export type AuditEntry = { id: string; actor: string; action: string; entityType: string; entityId: string; before: unknown; after: unknown; at: string };
export type AdminOverview = { users: number; departments: number; categories: number; wards: number; complaints: number };

// Department administration. Every action names the version the screen was showing.
const version = z.number().int().min(0);
const reason = z.string().trim().min(5, 'Give a reason of at least 5 characters.').max(500, 'Use at most 500 characters.');

export const actionSchema = z.object({ version });
export const rejectSchema = z.object({ version, reason, duplicateOf: z.string().trim().max(20).optional() });
export const assignSchema = z.object({ version, employeeId: z.string().min(1, 'Choose a person.'), reason: reason.optional() });
export const prioritySchema = z.object({ version, priority: z.enum(PRIORITIES) });
export const deadlineSchema = z.object({ version, dueDate: z.iso.datetime('Choose a date and time.') });
export const transferSchema = z.object({ version, departmentId: z.string().min(1, 'Choose a department.'), reason });
export const moveSchema = z.object({ version, departmentId: z.string().min(1, 'Choose a department.') });
export const declineSchema = z.object({ version, reason });

export type ComplaintAction =
  | 'review' | 'accept' | 'reject' | 'assign' | 'priority' | 'deadline' | 'requestTransfer' | 'transfer' | 'declineTransfer' | 'escalate' | 'close';

/** Sent to officers and admins only. */
export type OfficialDetails = {
  version: number; citizenName: string; departmentId: string; acceptedAt: string | null; duplicateOf: string | null;
  assignee: { id: string; name: string; active: boolean } | null;
  transferRequest: { departmentId: string; department: string; reason: string; requestedBy: string } | null;
  allowed: ComplaintAction[];
  work: FieldWork;
  titleHidden: boolean; ratings: Rating[];
};
export type StaffLoad = { id: string; name: string; openTasks: number };
export type DepartmentOption = { id: string; name: string };

// Field staff. Updates and resolutions arrive as form data, so their version is read from text.
const formVersion = z.coerce.number().int().min(0);
export const updateSchema = z.object({ version: formVersion, note: z.string().trim().min(3, 'Write at least 3 characters.').max(1000, 'Use at most 1000 characters.') });
export const resolveSchema = z.object({ version: formVersion, description: z.string().trim().min(10, 'Describe the fix in at least 10 characters.').max(1000, 'Use at most 1000 characters.') });

export type TaskAction = 'accept' | 'decline' | 'start' | 'update' | 'resolve';
export type TaskState = 'pending' | 'accepted' | 'declined' | 'reassigned' | 'completed';
export type WorkEntry = { id: string; author: string; note: string; at: string; photos: Attachment[] };
export type FieldWork = { updates: WorkEntry[]; resolutions: WorkEntry[] };
export type TaskSummary = { id: string; state: TaskState; complaint: ComplaintSummary };
export type TaskRecord = {
  id: string; state: TaskState; version: number; allowed: TaskAction[]; work: FieldWork; reopenReason: string | null;
  complaint: ComplaintSummary & { description: string; address: string; lat: number; lng: number; attachments: Attachment[] };
};

// Maps and address lookup.
const latitude = z.coerce.number().min(-90).max(90);
const longitude = z.coerce.number().min(-180).max(180);
export const mapQuerySchema = z.object({
  west: longitude, south: latitude, east: longitude, north: latitude,
  status: z.enum(COMPLAINT_STATUSES).optional(), category: z.string().max(40).optional(), department: z.string().max(40).optional(),
});
export const placeSearchSchema = z.object({ q: z.string().trim().min(3, 'Type at least 3 characters.').max(120, 'Use at most 120 characters.') });
export const reverseSchema = z.object({ lat: latitude, lng: longitude });

/** "ref" opens the record for this viewer. It is null for someone else's report, whose location is approximate. */
export type MapPin = { ref: string | null; title: string; status: ComplaintStatus; category: string; ward: string; date: string; lat: number; lng: number };
export type MapResult = { pins: MapPin[]; more: boolean };
export type Place = { label: string; lat: number; lng: number };

// Deadlines, escalation and analytics.
export const periodSchema = z.object({ days: z.enum(['30', '90', '365', 'all']).default('90') });
export type Period = z.infer<typeof periodSchema>['days'];
export const REPORTS = ['complaints', 'departments', 'employees'] as const;
export type ReportType = (typeof REPORTS)[number];

export type AnalyticsOverview = {
  total: number; open: number; overdue: number; resolved: number; avgResolutionHours: number | null; onTimePercent: number | null;
  avgRating: number | null; reopened: number;
  byStatus: { name: ComplaintStatus; count: number }[]; weekly: { name: string; submitted: number; resolved: number }[];
};
export type GroupFigures = { name: string; total: number; open: number; overdue: number; resolved: number; avgResolutionHours: number | null };
export type EmployeeFigures = { name: string; open: number; overdue: number; completed: number; avgResolutionHours: number | null };
export type EscalationRecord = {
  id: string; complaintId: string; title: string; level: number; reason: string; open: boolean; at: string; resolvedAt: string | null;
};

// Feedback, reopening and the public pages.
export const feedbackSchema = z.object({ rating: z.number().int().min(1, 'Choose a rating.').max(5), comment: z.string().trim().max(500, 'Use at most 500 characters.').optional() });
export const reopenSchema = z.object({ reason: z.string().trim().min(10, 'Say what is still wrong, in at least 10 characters.').max(500, 'Use at most 500 characters.') });
export const titleVisibilitySchema = z.object({ hidden: z.boolean() });
export const publicQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  status: z.enum(['open', 'resolved']).optional(),
  category: z.string().max(40).optional(),
  area: z.string().max(40).optional(),
  search: z.string().trim().max(100).optional(),
});

export type Rating = { rating: number; comment: string; at: string };
/** What the owner may do once a complaint is resolved. */
export type FollowUp = { canRate: boolean; canReopen: boolean; reopenUntil: string | null; ratings: Rating[] };
export type MyFeedback = Rating & { complaintId: string; title: string };
/** Exactly what anyone on the internet may see. */
export type PublicComplaint = {
  id: string; title: string; category: string; status: ComplaintStatus; ward: string; reported: string; resolved: string | null; lat: number; lng: number;
};
export type PublicStats = { total: number; open: number; resolved: number };
export type PublicOptions = { categories: Category[]; wards: Ward[] };
