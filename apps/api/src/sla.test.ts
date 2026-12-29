import type { Role } from '@civictrack/shared';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import mongoose from 'mongoose';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from './app.js';
import { connectDatabase } from './config/db.js';
import { AdministrativeArea } from './models/AdministrativeArea.js';
import { Category } from './models/Category.js';
import { Complaint } from './models/Complaint.js';
import { Department } from './models/Department.js';
import { Escalation } from './models/Escalation.js';
import { Notification } from './models/Notification.js';
import { User } from './models/User.js';
import { seed } from './seed.js';
import { runSweep } from './services/sweep.js';
import { hashPassword } from './utils/crypto.js';

type Auth = Record<string, string>;
let server: MongoMemoryReplSet;
let app: ReturnType<typeof createApp>;
let citizen: Auth; let officer: Auth; let roads: Auth; let admin: Auth;
let water: string; let passwordHash: string;
const options = { clientOrigin: 'http://localhost:5173', jwtSecret: 'x'.repeat(40), sweepSecret: 's'.repeat(32), mailer: { send: async () => {} } };

beforeAll(async () => {
  server = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
  await connectDatabase(server.getUri('test'));
  await Promise.all(Object.values(mongoose.models).map((m) => m.init()));
  passwordHash = await hashPassword('the-password');
}, 300_000);

afterAll(async () => {
  await mongoose.disconnect();
  await server.stop();
});

const person = async (email: string, role: Role, extra: object = {}) => {
  await User.create({ fullName: email.split('@')[0], email, role, passwordHash, emailVerified: true, ...extra });
  const res = await request(createApp(options)).post('/api/v1/auth/login').send({ email, password: 'the-password' });
  return { Authorization: `Bearer ${res.body.data.accessToken}` };
};

beforeEach(async () => {
  await mongoose.connection.db!.collections().then((all) => Promise.all(all.map((c) => c.deleteMany({}))));
  await seed({});
  app = createApp(options);
  water = String((await Department.findOne({ departmentName: 'Water Supply' }))!._id);
  const road = (await Department.findOne({ departmentName: 'Road and Infrastructure' }))!._id;
  citizen = await person('asha@example.test', 'citizen', { phone: '9000010001' });
  officer = await person('officer@example.test', 'dept_admin', { departmentId: water });
  roads = await person('roads@example.test', 'dept_admin', { departmentId: road });
  admin = await person('root@example.test', 'super_admin');
});

const report = async (title = 'Pipe leaking onto the street') => {
  const category = await Category.findOne({ categoryName: 'Water leakage or supply' });
  const ward = await AdministrativeArea.findOne().sort({ areaName: 1 });
  const res = await request(app).post('/api/v1/complaints').set(citizen).field({
    title, categoryId: String(category!._id), description: 'Water has been running since this morning.', areaId: String(ward!._id),
    address: 'Lane 4, near the hall', lat: '20.29', lng: '85.82', submissionId: `submission-${Math.random()}`,
  });
  return res.body.data.id as string;
};
const get = (path: string, auth: Auth) => request(app).get(`/api/v1${path}`).set(auth);
const view = async (id: string) => (await get(`/complaints/${id}`, officer)).body.data;
const act = async (auth: Auth, id: string, path: string, body: object = {}, method: 'post' | 'patch' = 'post') =>
  request(app)[method](`/api/v1/complaints/${id}/${path}`).set(auth).send({ version: (await view(id)).official.version, ...body });
const lapse = () => Complaint.updateMany({}, { dueDate: new Date(Date.now() - 3_600_000) });
const later = (hours: number) => new Date(Date.now() + hours * 3_600_000);
const levels = async () => (await Escalation.find().sort({ escalationLevel: 1 })).map((e) => [e.escalationLevel, e.escalationStatus]);
const told = () => Notification.countDocuments({ notificationType: 'escalation' });

describe('sweep', () => {
  it('escalates to the officer, then to the admin, once each', async () => {
    const id = await report();
    await runSweep();
    expect(await levels()).toEqual([]);
    await lapse();
    await Promise.all([runSweep(), runSweep()]);
    await runSweep();
    expect(await levels()).toEqual([[1, 'open']]);
    expect(await told()).toBe(1);
    expect(await view(id)).toMatchObject({ overdue: true, escalated: true });
    await runSweep(later(23));
    expect(await levels()).toHaveLength(1);
    await runSweep(later(25));
    await runSweep(later(26));
    expect(await levels()).toEqual([[1, 'open'], [2, 'open']]);
    expect(await told()).toBe(2);
  });

  it('shows citizens nothing about it', async () => {
    const id = await report();
    await lapse();
    await runSweep();
    const mine = JSON.stringify([(await get(`/complaints/${id}`, citizen)).body, (await get('/complaints', citizen)).body, (await get(`/complaints/${id}/timeline`, citizen)).body]);
    expect(mine).not.toMatch(/overdue|escalat/i);
    expect((await get('/escalations', citizen)).status).toBe(403);
  });

  it('is cleared by a new future deadline, and can escalate again', async () => {
    const id = await report();
    await lapse();
    await runSweep();
    await act(officer, id, 'deadline', { dueDate: later(5).toISOString() }, 'patch');
    expect(await view(id)).toMatchObject({ overdue: false, escalated: false });
    expect(await levels()).toEqual([[1, 'resolved']]);
    await runSweep(later(6));
    expect(await levels()).toEqual([[1, 'resolved'], [1, 'open']]);
  });

  it('closes escalations when the complaint is rejected', async () => {
    const id = await report();
    await lapse();
    await runSweep();
    await act(officer, id, 'review');
    await act(officer, id, 'reject', { reason: 'Not a council matter' });
    expect(await levels()).toEqual([[1, 'resolved']]);
    expect((await view(id)).overdue).toBe(false);
    await runSweep(later(48));
    expect(await levels()).toHaveLength(1);
  });

  it('lets an officer escalate by hand, once, straight to the admin', async () => {
    const id = await report();
    expect((await act(officer, id, 'escalate', { reason: 'no' })).status).toBe(400);
    expect((await act(officer, id, 'escalate', { reason: 'Needs a budget decision' })).status).toBe(200);
    expect((await act(officer, id, 'escalate', { reason: 'Again please' })).status).toBe(409);
    expect(await levels()).toEqual([[2, 'open']]);
    const list = (await get('/escalations', admin)).body;
    expect(list.data[0]).toMatchObject({ complaintId: id, level: 2, reason: 'Needs a budget decision', open: true });
    expect((await get('/escalations', roads)).body.data).toEqual([]);
    expect((await get('/complaints?flag=escalated', officer)).body.meta.total).toBe(1);
    expect((await get('/complaints?flag=overdue', officer)).body.meta.total).toBe(0);
  });

  it('can be triggered from outside only with the secret', async () => {
    await report();
    await lapse();
    expect((await request(app).post('/api/v1/internal/sweep')).status).toBe(404);
    expect((await request(app).post('/api/v1/internal/sweep').set('x-sweep-secret', 'wrong')).status).toBe(404);
    expect((await request(app).post('/api/v1/internal/sweep').set('x-sweep-secret', options.sweepSecret)).status).toBe(200);
    expect(await levels()).toHaveLength(1);
    const off = createApp({ ...options, sweepSecret: undefined });
    expect((await request(off).post('/api/v1/internal/sweep').set('x-sweep-secret', '')).status).toBe(404);
  });
});

describe('analytics and reports', () => {
  beforeEach(async () => {
    const done = await report('=HYPERLINK("http://bad.example","click") leak');
    await report();
    await report('An old report from long ago');
    const now = Date.now();
    await Complaint.updateOne({ complaintId: done }, { status: 'resolved', slaStartedAt: new Date(now - 10 * 3_600_000), resolvedAt: new Date(now), dueDate: later(1) });
    await Complaint.collection.updateOne({ title: 'An old report from long ago' }, { $set: { createdAt: new Date(now - 200 * 86_400_000), dueDate: new Date(now - 1000) } });
  });

  it('counts what is in the period and the caller’s scope', async () => {
    const mine = (await get('/analytics/overview?days=90', officer)).body.data;
    expect(mine).toMatchObject({ total: 2, open: 1, resolved: 1, overdue: 0, avgResolutionHours: 10, onTimePercent: 100 });
    expect((await get('/analytics/overview?days=all', officer)).body.data).toMatchObject({ total: 3, overdue: 1 });
    expect((await get('/analytics/overview', roads)).body.data).toMatchObject({ total: 0, avgResolutionHours: null, onTimePercent: null });
    expect((await get('/analytics/departments', admin)).body.data.find((g: { name: string }) => g.name === 'Water Supply').total).toBe(2);
    expect((await get('/analytics/departments', officer)).body.data.map((g: { name: string }) => g.name)).toEqual(['Water leakage or supply']);
    expect((await get('/analytics/overview', citizen)).status).toBe(403);
    expect((await get('/analytics/overview?days=7', officer)).status).toBe(400);
  });

  it('downloads CSV that no spreadsheet will run, without citizen details', async () => {
    const res = await get('/reports/complaints?days=all', officer);
    expect(res.headers['content-type']).toContain('text/csv');
    expect(res.headers['content-disposition']).toContain('complaints.csv');
    expect(res.text).toContain('"\'=HYPERLINK(""http://bad.example"",""click"") leak"');
    expect(res.text.trim().split('\r\n')).toHaveLength(4);
    expect(res.text).not.toMatch(/asha|9000010001|Lane 4/);
    expect((await get('/reports/complaints?days=all', roads)).text.trim().split('\r\n')).toHaveLength(1);
    expect((await get('/reports/employees', admin)).status).toBe(200);
    expect((await get('/reports/nope', officer)).status).toBe(404);
  });
});
