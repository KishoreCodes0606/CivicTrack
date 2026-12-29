import { mapQuerySchema, type ApiResponse, type MapPin, type MapResult } from '@civictrack/shared';
import { Router } from 'express';
import { isValidObjectId } from 'mongoose';
import { Assignment } from '../../models/Assignment.js';
import { Complaint } from '../../models/Complaint.js';
import type { UserDoc } from '../auth/present.js';
import { summarise, withNames } from '../complaints/present.js';
import { scopeOf } from '../complaints/scope.js';

const MAX_PINS = 500;
const GRID = 1000; // Three decimal places, about 100 m.
const RECENT_DAYS = 30;

type Box = { west: number; south: number; east: number; north: number };

const within = (west: number, east: number, south: number, north: number) => ({
  'location.coordinates.0': { $gte: west, $lte: east },
  'location.coordinates.1': { $gte: south, $lte: north },
});

/**
 * Matches others' reports by their rounded position, never the exact one. Otherwise asking for smaller and
 * smaller boxes would reveal where each one really is.
 */
const roundedWithin = ({ west, south, east, north }: Box) => {
  const low = (v: number) => (Math.ceil(v * GRID) - 0.5) / GRID;
  const high = (v: number) => (Math.floor(v * GRID) + 0.5) / GRID;
  return {
    'location.coordinates.0': { $gte: low(west), $lt: high(east) },
    'location.coordinates.1': { $gte: low(south), $lt: high(north) },
  };
};

const round = (v: number) => Math.round(v * GRID) / GRID;

const toPin = (doc: any, ref: string | null): MapPin => {
  const summary = summarise(doc);
  const { status, category, ward, createdAt } = summary;
  // Others get the category in place of a title that officials have hidden.
  const title = ref === null && doc.titleHidden ? category : summary.title;
  const [lng, lat] = doc.location.coordinates as [number, number];
  return ref === null
    ? { ref, title, status, category, ward, date: createdAt.slice(0, 10), lat: round(lat), lng: round(lng) }
    : { ref, title, status, category, ward, date: createdAt, lat, lng };
};

const find = (filter: object, limit: number) => withNames(Complaint.find(filter).sort({ createdAt: -1 }).limit(limit)) as unknown as Promise<any[]>;

export const mapRouter = Router();

mapRouter.get('/complaints', async (req, res) => {
  const { west, south, east, north, status, category, department } = mapQuerySchema.parse(req.query);
  const user = res.locals.user as UserDoc;
  const id = (value?: string) => (value && isValidObjectId(value) ? value : undefined);
  const filters = [
    ...(status ? [{ status }] : []),
    ...(id(category) ? [{ categoryId: category }] : []),
    ...(id(department) ? [{ departmentId: department }] : []),
  ];
  const exact = within(west, east, south, north);
  const where = (...conditions: object[]) => ({ $and: [...conditions, ...filters] });
  let pins: MapPin[];

  if (user.role === 'field_staff') {
    const tasks = await Assignment.find({ employeeId: user._id, assignmentStatus: { $in: ['pending', 'accepted'] } });
    const byComplaint = new Map(tasks.map((t) => [String(t.complaintId), String(t._id)]));
    const found = await find(where({ _id: { $in: tasks.map((t) => t.complaintId) } }, exact), MAX_PINS + 1);
    pins = found.map((doc) => toPin(doc, byComplaint.get(String(doc._id))!));
  } else {
    const own = await find(where(await scopeOf(user), exact), MAX_PINS + 1);
    pins = own.map((doc) => toPin(doc, doc.complaintId));
    if (user.role === 'citizen') {
      const cutoff = new Date(Date.now() - RECENT_DAYS * 86_400_000);
      const others = await find(where(
        { citizenId: { $ne: user._id }, status: { $ne: 'rejected' } },
        { $or: [{ resolvedAt: null }, { resolvedAt: { $gte: cutoff } }] },
        roundedWithin({ west, south, east, north }),
      ), MAX_PINS + 1);
      pins = [...pins, ...others.map((doc) => toPin(doc, null))];
    }
  }

  const data: MapResult = { pins: pins.slice(0, MAX_PINS), more: pins.length > MAX_PINS };
  res.json({ success: true, data } satisfies ApiResponse<MapResult>);
});
