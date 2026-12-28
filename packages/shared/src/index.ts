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
export const profileSchema = z.object({ fullName, phone, areaId: areaId.optional() });
export const changePasswordSchema = z.object({ currentPassword: z.string().min(1, 'Enter your current password.').max(128), newPassword: password });

export type RegisterInput = z.infer<typeof registerSchema>;
export type LoginInput = z.infer<typeof loginSchema>;
export type ProfileInput = z.infer<typeof profileSchema>;
export type ChangePasswordInput = z.infer<typeof changePasswordSchema>;

export type AccountUser = {
  id: string; fullName: string; email: string; phone: string; role: Role; areaId: string | null; emailVerified: boolean;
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
};
export type Attachment = { id: string; kind: 'photo' | 'document'; name: string; size: number };
export type ComplaintRecord = ComplaintSummary & {
  description: string; address: string; lat: number; lng: number; department: string; attachments: Attachment[];
};
export type TimelineEntry = { status: ComplaintStatus; remarks: string; at: string };
export type DashboardSummary = { total: number; waiting: number; inProgress: number; resolved: number; recent: ComplaintSummary[] };
export type AppNotification = { id: string; title: string; message: string; complaintId: string | null; read: boolean; at: string };
