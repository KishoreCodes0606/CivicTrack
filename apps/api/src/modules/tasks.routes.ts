import {
  actionSchema, declineSchema, resolveSchema, updateSchema, type ApiResponse, type TaskAction, type TaskRecord, type TaskSummary,
} from '@civictrack/shared';
import { Router, type Request, type Response } from 'express';
import mongoose, { isValidObjectId, type ClientSession, type HydratedDocument, type InferSchemaType } from 'mongoose';
import { z } from 'zod';
import { Assignment } from '../models/Assignment.js';
import { Complaint } from '../models/Complaint.js';
import { StatusHistory } from '../models/StatusHistory.js';
import { WorkUpdate } from '../models/WorkUpdate.js';
import type { FileStorage } from '../services/storage.js';
import { AppError } from '../utils/AppError.js';
import type { UserDoc } from './auth/present.js';
import { checkFiles, discard, receiveFiles, storeFiles } from './complaints/files.js';
import { notify, officersFor } from './complaints/notify.js';
import { present, summarise, withNames } from './complaints/present.js';
import { fieldWork, findWorkPhoto } from './complaints/work.js';
import { closeEscalations } from './sla/escalate.js';

const missing = () => new AppError(404, 'NOT_FOUND', 'The requested resource does not exist.');
const userOf = (res: Response) => res.locals.user as UserDoc;

/** By assignment ID, or by tracking ID (from a notification) for your latest assignment on it. */
const own = async (ref: string, employeeId: unknown, session?: ClientSession) => {
  const complaint = isValidObjectId(ref) ? null : await Complaint.findOne({ complaintId: ref }).session(session ?? null);
  const filter = isValidObjectId(ref) ? { _id: ref } : { complaintId: complaint?._id ?? null };
  const found = await Assignment.findOne({ ...filter, employeeId: employeeId as string }).sort({ assignedAt: -1 }).session(session ?? null);
  if (!found) throw missing();
  return found;
};

type AssignmentState = { assignmentStatus: string; startedAt?: Date | null };
const allowedTasks = ({ assignmentStatus, startedAt }: AssignmentState, status: string): TaskAction[] => {
  const pending = assignmentStatus === 'pending';
  const accepted = assignmentStatus === 'accepted';
  if (pending) return ['accept', 'decline'];
  if (accepted && !startedAt) return status === 'assigned' ? ['start', 'decline'] : [];
  return accepted && status === 'in_progress' ? ['update', 'resolve'] : [];
};

const record = async (assignmentId: unknown, employeeId: unknown): Promise<TaskRecord> => {
  const assignment = await own(String(assignmentId), employeeId);
  const doc: any = await withNames(Complaint.findById(assignment.complaintId));
  const full = present(doc);
  return {
    id: String(assignment._id),
    state: assignment.assignmentStatus,
    version: doc.version,
    allowed: allowedTasks(assignment, doc.status),
    reopenReason: ['pending', 'accepted'].includes(assignment.assignmentStatus) ? (doc.reopenReason ?? null) : null,
    // Only this assignment's own work, so a past assignee does not see what came after.
    work: await fieldWork({ assignmentId: assignment._id }),
    complaint: { ...summarise(doc), description: full.description, address: full.address, lat: full.lat, lng: full.lng, attachments: full.attachments },
  };
};

type Context = {
  assignment: Awaited<ReturnType<typeof own>>;
  complaint: HydratedDocument<InferSchemaType<typeof Complaint.schema>>;
  session: ClientSession;
  history: (internalRemarks?: string) => Promise<unknown>;
  tellOfficers: (type: string, title: string) => Promise<unknown>;
  tellCitizen: (type: string, title: string) => Promise<unknown>;
};

/** Ownership, version and order, checked again inside the transaction that makes the change. */
const load = async (req: Request, res: Response, action: TaskAction, version: number, session?: ClientSession) => {
  const assignment = await own(String(req.params.id), userOf(res)._id, session);
  const complaint = await Complaint.findById(assignment.complaintId).session(session ?? null);
  if (!complaint) throw missing();
  if (complaint.version !== version) throw new AppError(409, 'STALE', 'This task changed while you were looking at it. Reload and try again.');
  if (!allowedTasks(assignment, complaint.status).includes(action)) throw new AppError(409, 'INVALID_TRANSITION', 'This step is not allowed right now.');
  return { assignment, complaint };
};

const run = async (req: Request, res: Response, action: TaskAction, version: number, change: (ctx: Context) => Promise<void>) => {
  const id = await mongoose.connection.transaction(async (session) => {
    const { assignment, complaint } = await load(req, res, action, version, session);
    complaint.version += 1;
    const code = complaint.complaintId;
    const tell = async (to: Parameters<typeof notify>[0], type: string, title: string) =>
      notify(to, { type, title, code, message: `${code}: ${complaint.title}`, key: `${type}:${code}:${complaint.version}` }, session);
    await change({
      assignment, complaint, session,
      history: (internalRemarks = '') => StatusHistory.create(
        [{ complaintId: complaint._id, newStatus: complaint.status, changedBy: userOf(res)._id, internalRemarks }], { session },
      ),
      tellOfficers: async (type, title) => tell(await officersFor(complaint.departmentId, complaint.administrativeAreaId, session), type, title),
      tellCitizen: (type, title) => tell([complaint.citizenId], type, title),
    });
    await assignment.save({ session });
    await complaint.save({ session });
    return assignment._id;
  });
  const body: ApiResponse<TaskRecord> = { success: true, data: await record(id, userOf(res)._id) };
  res.json(body);
};

/** Photos are stored first and removed again if the change does not go through. */
const withPhotos = async <T>(storage: FileStorage, req: Request, needed: boolean, use: (photos: Awaited<ReturnType<typeof storeFiles>>) => Promise<T>) => {
  const uploaded = req.files as { photos?: Express.Multer.File[]; documents?: Express.Multer.File[] } | undefined;
  if (uploaded?.documents?.length) throw new AppError(400, 'INVALID_FILE', 'Only photos can be attached here.');
  const checked = await checkFiles({ photos: uploaded?.photos });
  if (needed && !checked.length) throw new AppError(400, 'VALIDATION_ERROR', 'Add at least one "after" photo.', [{ field: 'photos', message: 'Add a photo.' }]);
  const stored = await storeFiles(storage, checked);
  try {
    return await use(stored);
  } catch (error) {
    await discard(storage, stored);
    throw error;
  }
};

export const tasksRouter = (storage: FileStorage): Router => {
  const router = Router();

  router.get('/', async (req, res) => {
    const past = z.enum(['active', 'past']).default('active').parse(req.query.state) === 'past';
    const found = await Assignment.find({ employeeId: userOf(res)._id, assignmentStatus: { $in: past ? ['declined', 'reassigned', 'completed'] : ['pending', 'accepted'] } })
      .sort({ assignedAt: -1 }).limit(100);
    const complaints = await withNames(Complaint.find({ _id: { $in: found.map((a) => a.complaintId) } }));
    const byId = new Map((complaints as any[]).map((c) => [String(c._id), c]));
    const data: TaskSummary[] = found.flatMap((a) => {
      const complaint = byId.get(String(a.complaintId));
      return complaint ? [{ id: String(a._id), state: a.assignmentStatus, complaint: summarise(complaint) }] : [];
    });
    if (!past) data.sort((a, b) => a.complaint.dueDate.localeCompare(b.complaint.dueDate));
    res.json({ success: true, data } satisfies ApiResponse<TaskSummary[]>);
  });

  router.get('/:id', async (req, res) => {
    res.json({ success: true, data: await record(req.params.id, userOf(res)._id) } satisfies ApiResponse<TaskRecord>);
  });

  router.get('/:id/attachments/:attachmentId', async (req, res) => {
    const assignment = await own(String(req.params.id), userOf(res)._id);
    const complaint = await Complaint.findById(assignment.complaintId);
    const file = complaint?.attachments.find((a) => String(a._id) === req.params.attachmentId)
      ?? (await findWorkPhoto({ assignmentId: assignment._id }, String(req.params.attachmentId)));
    if (!file) throw missing();
    res.set({ 'Content-Type': file.mimeType, 'Cache-Control': 'private, no-store' }).send(await storage.read(file.publicId, file.type));
  });

  router.post('/:id/accept', async (req, res) => {
    const { version } = actionSchema.parse(req.body);
    await run(req, res, 'accept', version, async ({ assignment }) => {
      assignment.assignmentStatus = 'accepted';
      assignment.acceptedAt = new Date();
    });
  });

  router.post('/:id/decline', async (req, res) => {
    const { version, reason } = declineSchema.parse(req.body);
    await run(req, res, 'decline', version, async ({ assignment, complaint, history, tellOfficers }) => {
      assignment.assignmentStatus = 'declined';
      assignment.reassignmentReason = reason;
      complaint.status = 'under_review';
      complaint.assignedEmployeeId = null;
      await history(`Declined by ${userOf(res).fullName}: ${reason}`);
      await tellOfficers('declined', 'Task declined');
    });
  });

  router.post('/:id/start', async (req, res) => {
    const { version } = actionSchema.parse(req.body);
    await run(req, res, 'start', version, async ({ assignment, complaint, history, tellCitizen }) => {
      assignment.startedAt = new Date();
      complaint.status = 'in_progress';
      await history();
      await tellCitizen('work_started', 'Work started');
    });
  });

  router.post('/:id/updates', receiveFiles, async (req, res) => {
    const { version, note } = updateSchema.parse(req.body);
    await load(req, res, 'update', version); // Refuse before storing anything.
    await withPhotos(storage, req, false, (photos) => run(req, res, 'update', version, async ({ assignment, complaint, session }) => {
      await WorkUpdate.create([{ complaintId: complaint._id, assignmentId: assignment._id, authorId: assignment.employeeId, note, photos }], { session });
    }));
  });

  router.post('/:id/resolve', receiveFiles, async (req, res) => {
    const { version, description } = resolveSchema.parse(req.body);
    await load(req, res, 'resolve', version);
    await withPhotos(storage, req, true, (photos) => run(req, res, 'resolve', version, async ({ assignment, complaint, session, history, tellCitizen, tellOfficers }) => {
      const now = new Date();
      assignment.assignmentStatus = 'completed';
      assignment.completedAt = now;
      assignment.set('resolution', { description, photos, submittedAt: now });
      await closeEscalations(complaint._id, session);
      complaint.status = 'resolved';
      complaint.resolvedAt = now;
      await history();
      await tellCitizen('resolved', 'Complaint resolved');
      await tellOfficers('resolved', 'Complaint resolved');
    }));
  });

  return router;
};
