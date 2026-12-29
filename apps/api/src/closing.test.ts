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
import { Feedback } from './models/Feedback.js';
import { Notification } from './models/Notification.js';
import { User } from './models/User.js';
import { seed } from './seed.js';
import { runSweep } from './services/sweep.js';
import { hashPassword } from './utils/crypto.js';

type Auth = Record<string, string>;
let server: MongoMemoryReplSet;
let app: ReturnType<typeof createApp>;
let asha: Auth; let ravi: Auth; let officer: Auth;
let passwordHash: string; let id: string;
const options = { clientOrigin: 'http://localhost:5173', jwtSecret: 'x'.repeat(40), mailer: { send: async () => {} } };
const DAY = 86_400_000;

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
const get = (path: string, auth: Auth = {}) => request(app).get(`/api/v1${path}`).set(auth);
const post = (path: string, auth: Auth, body: object) => request(app).post(`/api/v1${path}`).set(auth).send(body);
const resolvedAgo = (days = 0) => Complaint.updateOne({ complaintId: id }, { status: 'resolved', resolvedAt: new Date(Date.now() - days * DAY) });
const rate = (auth = asha, body: object = { rating: 4, comment: 'Quick work' }) => post(`/complaints/${id}/feedback`, auth, body);
const reopen = (auth = asha) => post(`/complaints/${id}/reopen`, auth, { reason: 'It is leaking again this morning.' });
const view = async (auth = asha) => (await get(`/complaints/${id}`, auth)).body.data;

beforeEach(async () => {
  await mongoose.connection.db!.collections().then((all) => Promise.all(all.map((c) => c.deleteMany({}))));
  await seed({});
  app = createApp(options);
  const water = (await Department.findOne({ departmentName: 'Water Supply' }))!._id;
  asha = await person('asha@example.test', 'citizen', { phone: '9000010001' });
  ravi = await person('ravi@example.test', 'citizen');
  officer = await person('officer@example.test', 'dept_admin', { departmentId: water });
  const category = await Category.findOne({ categoryName: 'Water leakage or supply' });
  const ward = await AdministrativeArea.findOne().sort({ areaName: 1 });
  id = (await request(app).post('/api/v1/complaints').set(asha).field({
    title: 'Pipe leaking at house twelve', categoryId: String(category!._id), description: 'Secret description of the leak.', areaId: String(ward!._id),
    address: 'House 12, Hidden Lane', lat: '20.29637', lng: '85.82412', submissionId: 'submission-0001',
  })).body.data.id;
});

describe('rating', () => {
  it('is for the owner, once, and closes the complaint', async () => {
    expect((await rate()).status).toBe(409);
    await resolvedAgo();
    expect((await view()).followUp).toMatchObject({ canRate: true, canReopen: true });
    expect((await rate(ravi)).status).toBe(404);
    expect((await rate(officer)).status).toBe(403);
    expect((await rate(asha, { rating: 6 })).status).toBe(400);
    const results = await Promise.all([rate(), rate()]);
    expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
    expect(await view()).toMatchObject({ status: 'closed', followUp: { canRate: false, ratings: [{ rating: 4, comment: 'Quick work' }] } });
    expect((await view(officer)).official.ratings).toHaveLength(1);
    expect((await get('/feedback/mine', asha)).body.data[0]).toMatchObject({ complaintId: id, rating: 4 });
    expect((await get('/feedback/mine', ravi)).body.data).toEqual([]);
    expect((await get('/analytics/overview', officer)).body.data).toMatchObject({ avgRating: 4, reopened: 0 });
  });
});

describe('reopening', () => {
  it('restarts the deadline and tells the officer, within the window', async () => {
    await resolvedAgo(8);
    expect((await reopen()).status).toBe(409);
    await resolvedAgo(6);
    expect((await reopen(ravi)).status).toBe(404);
    const res = await reopen();
    expect(res.body.data.status).toBe('reopened');
    expect(Date.parse(res.body.data.dueDate) - Date.now()).toBeGreaterThan(47 * 3_600_000);
    expect((await view(officer)).official.allowed).toContain('assign');
    expect(await Notification.countDocuments({ notificationType: 'reopened' })).toBe(1);
    expect(JSON.stringify((await get(`/complaints/${id}/timeline`, officer)).body)).toContain('leaking again');
    expect((await get('/analytics/overview', officer)).body.data.reopened).toBe(1);
  });

  it('works from closed, at most twice, and allows a rating each time', async () => {
    for (let i = 0; i < 2; i++) {
      await resolvedAgo();
      expect((await rate()).status).toBe(200);
      expect((await reopen()).status).toBe(200);
    }
    await resolvedAgo();
    expect((await view()).followUp.canReopen).toBe(false);
    expect((await reopen()).status).toBe(409);
    expect((await rate()).status).toBe(200);
    expect(await Feedback.countDocuments()).toBe(3);
  });
});

describe('closing', () => {
  it('can be done by the officer, and happens by itself after seven days', async () => {
    await resolvedAgo(6);
    await runSweep();
    expect((await view()).status).toBe('resolved');
    const version = (await view(officer)).official.version;
    expect((await post(`/complaints/${id}/close`, officer, { version })).body.data.status).toBe('closed');
    await resolvedAgo(8);
    await Promise.all([runSweep(), runSweep()]);
    expect((await view()).status).toBe('closed');
    // One for the officer's close, and one for the automatic one however often the check runs.
    expect(await Notification.countDocuments({ notificationType: 'closed' })).toBe(2);
  });
});

describe('public pages', () => {
  const FIELDS = ['category', 'id', 'lat', 'lng', 'reported', 'resolved', 'status', 'title', 'ward'];
  const list = async (query = '') => (await get(`/public/complaints${query}`)).body;

  it('shows exactly the allowed fields, with a rounded place', async () => {
    const res = await list();
    expect(Object.keys(res.data[0]).sort()).toEqual(FIELDS);
    expect(res.data[0]).toMatchObject({ id, lat: 20.296, lng: 85.824, title: 'Pipe leaking at house twelve' });
    expect(JSON.stringify([res, (await get(`/public/complaints/${id}`)).body, (await get('/public/map')).body])).not.toMatch(/Secret|Hidden|asha|9000010001|20\.29637/);
    expect((await get('/public/stats')).body.data).toEqual({ total: 1, open: 1, resolved: 0 });
    expect((await list('?search=twelve')).meta.total).toBe(1);
    expect((await list('?status=resolved')).meta.total).toBe(0);
  });

  it('keeps a hidden title off every public and nearby view, including search', async () => {
    const hide = (auth: Auth, hidden: boolean) => request(app).patch(`/api/v1/complaints/${id}/title-visibility`).set(auth).send({ hidden });
    expect((await hide(asha, true)).status).toBe(403);
    expect((await hide(officer, true)).body.data.official.titleHidden).toBe(true);
    const world = 'west=-180&south=-90&east=180&north=90';
    const shown = [await list(), (await get(`/public/complaints/${id}`)).body, (await get('/public/map')).body, (await get(`/map/complaints?${world}`, ravi)).body];
    expect(JSON.stringify(shown)).not.toContain('house twelve');
    expect(shown[0].data[0].title).toBe('Water leakage or supply');
    expect((await list('?search=twelve')).meta.total).toBe(0);
    expect((await view()).title).toContain('house twelve');
  });

  it('lists neither rejected nor long-resolved reports, but tracks them by ID', async () => {
    await resolvedAgo(91);
    expect((await list()).meta.total).toBe(0);
    expect((await get(`/public/complaints/${id}`)).body.data.status).toBe('resolved');
    await Complaint.updateOne({ complaintId: id }, { status: 'rejected', rejectionReason: 'Private reason' });
    expect((await list()).meta.total).toBe(0);
    const one = (await get(`/public/complaints/${id}`)).body;
    expect(one.data.status).toBe('rejected');
    expect(JSON.stringify(one)).not.toContain('Private reason');
    expect((await get('/public/complaints/CT-2026-ZZZZZZ')).status).toBe(404);
  });

  it('limits requests from one address', async () => {
    for (let i = 0; i < 60; i++) await get('/public/stats');
    expect((await get('/public/stats')).status).toBe(429);
  });
});
