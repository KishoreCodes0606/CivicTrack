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
