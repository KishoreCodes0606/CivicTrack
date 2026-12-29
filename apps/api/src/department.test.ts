import type { Role } from '@civictrack/shared';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import mongoose from 'mongoose';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from './app.js';
import { connectDatabase } from './config/db.js';
import { AdministrativeArea } from './models/AdministrativeArea.js';
import { Assignment } from './models/Assignment.js';
import { AuditLog } from './models/AuditLog.js';
import { Category } from './models/Category.js';
import { Department } from './models/Department.js';
import { Notification } from './models/Notification.js';
import { User } from './models/User.js';
import { seed } from './seed.js';
import { hashPassword } from './utils/crypto.js';

// A shared secret lets log-ins go through separate app instances, so the log-in rate limit is not hit by setup.
const options = { clientOrigin: 'http://localhost:5173', jwtSecret: 'x'.repeat(40), mailer: { send: async () => {} } };
const signIn = async (email: string) =>
  ({ Authorization: `Bearer ${(await request(createApp(options)).post('/api/v1/auth/login').send({ email, password: 'the-password' })).body.data.accessToken}` });
let server: MongoMemoryReplSet;
let app: ReturnType<typeof createApp>;
type Auth = Record<string, string>;
let admin: Auth; let officer: Auth; let outsider: Auth; let citizen: Auth;
let water: string; let roads: string; let wards: string[]; let staff: string; let roadStaff: string;
let passwordHash: string;

beforeAll(async () => {
  server = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
  await connectDatabase(server.getUri('test'));
  app = createApp(options);
  await Promise.all(Object.values(mongoose.models).map((m) => m.init()));
  passwordHash = await hashPassword('the-password');
}, 300_000);

afterAll(async () => {
  await mongoose.disconnect();
  await server.stop();
});

const person = async (email: string, role: Role, extra: object = {}) => {
  const user = await User.create({ fullName: email.split('@')[0], email, role, passwordHash, emailVerified: true, ...extra });
  return { id: String(user!._id), auth: await signIn(email) };
};

beforeEach(async () => {
  await mongoose.connection.db!.collections().then((all) => Promise.all(all.map((c) => c.deleteMany({}))));
  await seed({});
  app = createApp(options);
  water = String((await Department.findOne({ departmentName: 'Water Supply' }))!._id);
  roads = String((await Department.findOne({ departmentName: 'Road and Infrastructure' }))!._id);
  wards = (await AdministrativeArea.find().sort({ areaName: 1 })).map((w) => String(w._id));
  admin = (await person('root@example.test', 'super_admin')).auth;
  officer = (await person('officer@example.test', 'dept_admin', { departmentId: water })).auth;
  outsider = (await person('roads@example.test', 'dept_admin', { departmentId: roads })).auth;
  citizen = (await person('asha@example.test', 'citizen', { phone: '9000010001' })).auth;
  staff = (await person('meera@example.test', 'field_staff', { departmentId: water })).id;
  roadStaff = (await person('ravi@example.test', 'field_staff', { departmentId: roads })).id;
});

const get = (path: string, auth: Auth) => request(app).get(`/api/v1${path}`).set(auth);
const report = async (ward = 0, submissionId = `submission-${Math.random()}`) => {
  const category = await Category.findOne({ categoryName: 'Water leakage or supply' });
  const res = await request(app).post('/api/v1/complaints').set(citizen).field({
    title: 'Pipe leaking onto the street', categoryId: String(category!._id), description: 'Water has been running since this morning.',
    areaId: wards[ward]!, address: 'Lane 4, near the hall', lat: '20.29', lng: '85.82', submissionId,
  });
  return res.body.data.id as string;
};
const version = async (id: string) => (await get(`/complaints/${id}`, admin)).body.data.official.version as number;
const act = async (auth: Auth, id: string, path: string, body: object = {}, method: 'post' | 'patch' = 'post') =>
  request(app)[method](`/api/v1/complaints/${id}/${path}`).set(auth).send({ version: await version(id), ...body });
const accepted = async () => {
  const id = await report();
  await act(officer, id, 'review');
  await act(officer, id, 'accept');
  return id;
};

describe('scope', () => {
  it('shows officers their department and areas only, and hides the rest as not found', async () => {
    const near = await report(0);
    const far = await report(1);
    expect((await get('/complaints', officer)).body.meta.total).toBe(2);
    expect((await get('/complaints', outsider)).body.meta.total).toBe(0);
    for (const path of ['', '/timeline', '/attachments/000000000000000000000000']) {
      expect((await get(`/complaints/${near}${path}`, outsider)).status).toBe(404);
    }
    expect((await act(outsider, near, 'review')).status).toBe(404);
    await User.updateOne({ email: 'officer@example.test' }, { areaScopeIds: [wards[0]] });
    expect((await get('/complaints', officer)).body.data.map((c: { id: string }) => c.id)).toEqual([near]);
    expect((await get(`/complaints/${far}`, officer)).status).toBe(404);
    expect((await get('/dashboard/summary', officer)).body.data.total).toBe(1);
  });

  it('includes the wards under an officer’s zone', async () => {
    const zone = await AdministrativeArea.create({ areaName: 'North', areaType: 'zone' });
    await AdministrativeArea.updateOne({ _id: wards[0] }, { parentAreaId: zone._id, ancestorIds: [zone._id] });
    await User.updateOne({ email: 'officer@example.test' }, { areaScopeIds: [zone._id] });
    await report(0);
    await report(1);
    expect((await get('/complaints', officer)).body.meta.total).toBe(1);
    expect(await Notification.countDocuments({ notificationType: 'complaint_new' })).toBe(1);
  });

  it('keeps field staff and citizens out of official actions', async () => {
    const id = await report();
    expect((await get('/complaints', await signIn('meera@example.test'))).status).toBe(403);
    expect((await act(citizen, id, 'review')).status).toBe(403);
    expect((await get(`/departments/${water}/workload`, citizen)).status).toBe(403);
    expect((await get(`/departments/${water}/workload`, outsider)).status).toBe(404);
  });
});

describe('actions', () => {
  it('walks from submitted to assigned, hiding staff names from the citizen', async () => {
    const id = await report();
    expect((await get(`/complaints/${id}`, officer)).body.data.official.allowed).toEqual(['review', 'priority', 'deadline', 'requestTransfer', 'escalate']);
    expect((await act(officer, id, 'accept')).status).toBe(409);
    await act(officer, id, 'review');
    expect((await act(officer, id, 'assignments', { employeeId: staff })).status).toBe(409);
    await act(officer, id, 'accept');
    const done = await act(officer, id, 'assignments', { employeeId: staff });
    expect(done.body.data).toMatchObject({ status: 'assigned', official: { assignee: { name: 'meera' } } });
    const mine = await get(`/complaints/${id}`, citizen);
    expect(mine.body.data.official).toBeUndefined();
    const timeline = await get(`/complaints/${id}/timeline`, citizen);
    expect(timeline.body.data.map((t: { status: string }) => t.status)).toEqual(['submitted', 'under_review', 'under_review', 'assigned']);
    expect(JSON.stringify([mine.body, timeline.body, (await get('/notifications', citizen)).body])).not.toContain('meera');
    expect(JSON.stringify((await get(`/complaints/${id}/timeline`, officer)).body)).toContain('meera');
    expect(await Notification.countDocuments({ recipientId: staff })).toBe(1);
    expect(await AuditLog.countDocuments()).toBe(3);
  });

  it('refuses a stale version and lets only one of two officers win', async () => {
    const id = await report();
    const v = await version(id);
    const send = () => request(app).post(`/api/v1/complaints/${id}/review`).set(officer).send({ version: v });
    const results = await Promise.all([send(), send()]);
    expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
    expect((await send()).body.error.code).toBe('STALE');
  });

  it('rejects with a reason the citizen can read, checking the duplicate ID', async () => {
    const first = await report();
    const id = await report();
    await act(officer, id, 'review');
    expect((await act(officer, id, 'reject', { reason: 'no' })).status).toBe(400);
    expect((await act(officer, id, 'reject', { reason: 'Already reported', duplicateOf: id })).status).toBe(400);
    expect((await act(officer, id, 'reject', { reason: 'Already reported', duplicateOf: first })).status).toBe(200);
    expect((await get(`/complaints/${id}`, citizen)).body.data).toMatchObject({ status: 'rejected', rejectionReason: 'Already reported' });
    expect((await get(`/complaints/${id}`, officer)).body.data.official.allowed).toEqual([]);
  });

  it('assigns only active field staff of the department, and needs a reason to reassign', async () => {
    const id = await accepted();
    expect((await act(officer, id, 'assignments', { employeeId: roadStaff })).status).toBe(400);
    await act(officer, id, 'assignments', { employeeId: staff });
    const second = (await person('arun@example.test', 'field_staff', { departmentId: water })).id;
    expect((await act(officer, id, 'assignments', { employeeId: second })).status).toBe(400);
    expect((await act(officer, id, 'assignments', { employeeId: second, reason: 'On leave today' })).status).toBe(200);
    expect((await Assignment.find().sort({ assignedAt: 1 })).map((a) => a.assignmentStatus)).toEqual(['reassigned', 'pending']);
    const load = (await get(`/departments/${water}/workload`, officer)).body.data;
    expect(load.map((s: { name: string; openTasks: number }) => [s.name, s.openTasks])).toEqual([['arun', 1], ['meera', 0]]);
  });

  it('recalculates the due date for a priority and accepts only a future deadline', async () => {
    const id = await report();
    const hours = (d: { createdAt: string; dueDate: string }) => (Date.parse(d.dueDate) - Date.parse(d.createdAt)) / 3_600_000;
    expect((await act(officer, id, 'deadline', { dueDate: '2000-01-01T00:00:00.000Z' }, 'patch')).status).toBe(400);
    const manual = new Date(Date.now() + 90 * 3_600_000).toISOString();
    expect((await act(officer, id, 'deadline', { dueDate: manual }, 'patch')).body.data.dueDate).toBe(manual);
    expect(hours((await act(officer, id, 'priority', { priority: 'critical' }, 'patch')).body.data)).toBe(24);
  });
});

describe('transfers', () => {
  const ask = (id: string) => act(officer, id, 'transfer-request', { departmentId: roads, reason: 'This is a road problem' });

  it('moves a complaint back to submitted for the new department', async () => {
    const id = await accepted();
    await act(officer, id, 'assignments', { employeeId: staff });
    expect((await ask(id)).status).toBe(200);
    expect((await ask(id)).status).toBe(409);
    expect((await get('/complaints?transfer=pending', admin)).body.meta.total).toBe(1);
    expect((await act(officer, id, 'department', { departmentId: roads }, 'patch')).status).toBe(403);
    const moved = await act(admin, id, 'department', { departmentId: roads }, 'patch');
    expect(moved.body.data).toMatchObject({ status: 'submitted', official: { acceptedAt: null, assignee: null, transferRequest: null } });
    expect((await get(`/complaints/${id}`, officer)).status).toBe(404);
    expect((await get(`/complaints/${id}`, outsider)).status).toBe(200);
    expect((await Assignment.findOne())!.assignmentStatus).toBe('reassigned');
  });

  it('can be declined with a reason', async () => {
    const id = await report();
    await ask(id);
    expect((await act(admin, id, 'transfer-request/decline', { reason: 'It is a burst pipe' })).status).toBe(200);
    expect((await get(`/complaints/${id}`, officer)).body.data.official.transferRequest).toBeNull();
    expect(await Notification.countDocuments({ notificationType: 'transfer_declined' })).toBe(1);
  });
});
