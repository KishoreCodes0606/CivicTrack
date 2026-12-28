import {
  areaSchema, categorySchema, departmentSchema, type AdminArea, type AdminCategory, type AdminDepartment, type ApiResponse,
} from '@civictrack/shared';
import { Router } from 'express';
import { isValidObjectId, type ClientSession, type Model } from 'mongoose';
import type { ZodObject } from 'zod';
import { AdministrativeArea } from '../../models/AdministrativeArea.js';
import { Category } from '../../models/Category.js';
import { Department } from '../../models/Department.js';
import { User } from '../../models/User.js';
import { audited } from './audit.js';
import { assertId, conflict, duplicate, invalid, missing } from './common.js';

type Kind<T extends { id: string }> = {
  name: string;
  model: Model<any>;
  schema: ZodObject<any>;
  sort: Record<string, 1>;
  present: (doc: any) => T;
  /** Checks the rules against the merged record, then writes it onto the document. */
  apply: (doc: any, next: Omit<T, 'id'>, session: ClientSession) => Promise<void>;
};

/** List, create and edit. Records are deactivated, never deleted. */
const records = <T extends { id: string }>({ name, model, schema, sort, present, apply }: Kind<T>): Router => {
  const router = Router();
  const taken = duplicate('That name is already in use.');

  router.get('/', async (_req, res) => {
    const body: ApiResponse<T[]> = { success: true, data: (await model.find().sort(sort)).map(present) };
    res.json(body);
  });

  router.post('/', async (req, res) => {
    const input = schema.parse(req.body) as Omit<T, 'id'>;
    const data = await audited(req, res, async (session) => {
      const doc = new model();
      await apply(doc, input, session);
      await doc.save({ session });
      const after = present(doc);
      return { result: after, action: `${name}.create`, entityType: name, entityId: after.id, before: null, after };
    }).catch(taken);
    res.status(201).json({ success: true, data } satisfies ApiResponse<T>);
  });

  router.patch('/:id', async (req, res) => {
    const id = assertId(req.params.id);
    const change = schema.partial().parse(req.body);
    const data = await audited(req, res, async (session) => {
      const doc = await model.findById(id).session(session);
      if (!doc) throw missing();
      const before = present(doc);
      await apply(doc, { ...before, ...change } as Omit<T, 'id'>, session);
      await doc.save({ session });
      const after = present(doc);
      return { result: after, action: `${name}.update`, entityType: name, entityId: id, before, after };
    }).catch(taken);
    res.json({ success: true, data } satisfies ApiResponse<T>);
  });

  return router;
};

const statusOf = (active: boolean) => (active ? 'active' : 'inactive');

export const departmentsAdmin = records<AdminDepartment>({
  name: 'department', model: Department, schema: departmentSchema, sort: { departmentName: 1 },
  present: (d) => ({
    id: String(d._id), name: d.departmentName, description: d.description ?? '', areaIds: (d.assignedAreas ?? []).map(String),
    headId: d.departmentAdminId ? String(d.departmentAdminId) : null, active: d.status === 'active',
  }),
  apply: async (doc, next, session) => {
    const areas = next.areaIds;
    if (areas.length && (!areas.every((a) => isValidObjectId(a)) || (await AdministrativeArea.countDocuments({ _id: { $in: areas } }).session(session)) !== areas.length)) {
      throw invalid('areaIds', 'Choose areas from the list.');
    }
    if (next.headId) {
      const head = isValidObjectId(next.headId)
        && (await User.exists({ _id: next.headId, role: 'dept_admin', departmentId: doc._id, accountStatus: 'active' }).session(session));
      if (!head) throw invalid('headId', 'The head must be an active officer of this department.');
    }
    if (!next.active && !doc.isNew) {
      if (await Category.exists({ departmentId: doc._id, status: 'active' }).session(session)) throw conflict('Move or deactivate its categories first.');
      if (await User.exists({ departmentId: doc._id, accountStatus: 'active' }).session(session)) throw conflict('Move or deactivate its members first.');
    }
    doc.set({
      departmentName: next.name, description: next.description, assignedAreas: areas,
      departmentAdminId: next.headId, status: statusOf(next.active),
    });
  },
});

export const categoriesAdmin = records<AdminCategory>({
  name: 'category', model: Category, schema: categorySchema, sort: { categoryName: 1 },
  present: (c) => ({
    id: String(c._id), name: c.categoryName, departmentId: String(c.departmentId), defaultPriority: c.defaultPriority,
    slaHours: c.slaOverrides ?? {}, active: c.status === 'active',
  }),
  apply: async (doc, next, session) => {
    const department = isValidObjectId(next.departmentId) && (await Department.findById(next.departmentId).session(session));
    if (!department || (next.active && department.status !== 'active')) throw invalid('departmentId', 'Choose an active department.');
    doc.set({
      categoryName: next.name, departmentId: next.departmentId, defaultPriority: next.defaultPriority,
      slaOverrides: next.slaHours, status: statusOf(next.active),
    });
  },
});

export const areasAdmin = records<AdminArea>({
  name: 'area', model: AdministrativeArea, schema: areaSchema, sort: { areaName: 1 },
  present: (a) => ({
    id: String(a._id), name: a.areaName, type: a.areaType, parentId: a.parentAreaId ? String(a.parentAreaId) : null, active: a.status === 'active',
  }),
  apply: async (doc, next, session) => {
    let ancestors: string[] = [];
    if (next.parentId) {
      const parent = isValidObjectId(next.parentId) && (await AdministrativeArea.findById(next.parentId).session(session));
      if (!parent) throw invalid('parentId', 'Choose a parent from the list.');
      ancestors = [...(parent.ancestorIds ?? []).map(String), String(parent._id)];
      if (ancestors.includes(String(doc._id))) throw invalid('parentId', 'An area cannot sit under itself or its own areas.');
    }
    doc.set({ areaName: next.name, areaType: next.type, parentAreaId: next.parentId, ancestorIds: ancestors, status: statusOf(next.active) });
    // Everything below keeps its own chain; only the part above this area changes.
    for (const child of await AdministrativeArea.find({ ancestorIds: doc._id }).session(session)) {
      const chain = (child.ancestorIds ?? []).map(String);
      child.set('ancestorIds', [...ancestors, ...chain.slice(chain.indexOf(String(doc._id)))]);
      await child.save({ session });
    }
  },
});
