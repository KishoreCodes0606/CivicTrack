import type { ComplaintRecord, ComplaintSummary } from '@civictrack/shared';
// Imported so that populate() can find these models.
import '../../models/AdministrativeArea.js';
import '../../models/Category.js';
import '../../models/Department.js';
import { Complaint } from '../../models/Complaint.js';

type Named<K extends string> = Record<K, string> | null;

/** Loads the names that go with each complaint. */
export const withNames = <T extends ReturnType<typeof Complaint.find> | ReturnType<typeof Complaint.findOne>>(query: T) =>
  query.populate([
    { path: 'categoryId', select: 'categoryName' },
    { path: 'departmentId', select: 'departmentName' },
    { path: 'administrativeAreaId', select: 'areaName' },
  ]);

const OPEN = ['submitted', 'under_review', 'assigned', 'in_progress', 'reopened'];

/** "official" adds the deadline flags, which citizens never receive. */
export const summarise = (doc: any, official = false): ComplaintSummary => ({
  ...(official && { overdue: OPEN.includes(doc.status) && doc.isOverdue, escalated: OPEN.includes(doc.status) && doc.escalationLevel > 0 }),
  id: doc.complaintId,
  title: doc.title,
  status: doc.status,
  priority: doc.priority,
  category: (doc.categoryId as Named<'categoryName'>)?.categoryName ?? '',
  ward: (doc.administrativeAreaId as Named<'areaName'>)?.areaName ?? '',
  createdAt: doc.createdAt.toISOString(),
  dueDate: doc.dueDate.toISOString(),
});

export const present = (doc: any, official = false): ComplaintRecord => ({
  ...summarise(doc, official),
  description: doc.description,
  address: doc.address,
  lng: doc.location.coordinates[0],
  lat: doc.location.coordinates[1],
  department: (doc.departmentId as Named<'departmentName'>)?.departmentName ?? '',
  rejectionReason: doc.rejectionReason ?? null,
  attachments: doc.attachments.map((a: any) => ({ id: String(a._id), kind: a.type, name: a.name, size: a.size })),
});
