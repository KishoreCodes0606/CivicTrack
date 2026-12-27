import type { ComplaintStatus, Priority, Role } from '@civictrack/shared';

export type User = { id: string; name: string; email: string; phone: string; role: Role; departmentId?: string; areaId?: string; active: boolean; verified: boolean; createdAt: string };
export type Department = { id: string; name: string; description: string; areaIds: string[]; active: boolean };
export type Category = { id: string; name: string; description: string; departmentId: string; defaultPriority: Priority; active: boolean };
export type Area = { id: string; name: string; type: 'region' | 'zone' | 'ward' | 'locality'; parentId?: string; active: boolean };
export type HistoryEntry = { at: string; status: ComplaintStatus; by: string; remarks?: string; internal?: boolean };
export type WorkUpdate = { at: string; by: string; note: string; photos: string[]; internal: boolean };
export type Assignment = { id: string; employeeId: string; assignedAt: string; acceptedAt?: string; endedAt?: string; state: 'pending' | 'accepted' | 'declined' | 'reassigned' | 'completed'; reason?: string };
export type Complaint = {
  id: string; citizenId: string; title: string; description: string; categoryId: string; departmentId: string; areaId: string;
  address: string; lat: number; lng: number; photos: string[]; documents: string[];
  priority: Priority; status: ComplaintStatus; createdAt: string; slaStartedAt: string; dueAt: string;
  acceptedAt?: string; resolvedAt?: string; closedAt?: string; reopenCount: number; escalated: boolean;
  assignments: Assignment[]; history: HistoryEntry[]; updates: WorkUpdate[];
  resolution?: { description: string; photos: string[]; at: string };
  feedback: { rating: number; comment: string; at: string }[];
};
export type Notice = { id: string; userId: string; title: string; message: string; complaintId?: string; at: string; read: boolean };
export type Settings = { slaHours: Record<Priority, number>; autoCloseDays: number; reopenWindowDays: number; maxReopens: number };
export type Db = { users: User[]; departments: Department[]; categories: Category[]; areas: Area[]; complaints: Complaint[]; notices: Notice[]; settings: Settings };
