import { mkdtemp, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Role } from '@civictrack/shared';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import mongoose from 'mongoose';
import sharp from 'sharp';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from './app.js';
import { connectDatabase } from './config/db.js';
import { AdministrativeArea } from './models/AdministrativeArea.js';
import { Category } from './models/Category.js';
import { Department } from './models/Department.js';
import { Notification } from './models/Notification.js';
import { User } from './models/User.js';
import { WorkUpdate } from './models/WorkUpdate.js';
import { seed } from './seed.js';
import { localStorageAt } from './services/storage.js';
import { hashPassword } from './utils/crypto.js';

type Auth = Record<string, string>;
let server: MongoMemoryReplSet;
let folder: string;
let options: Parameters<typeof createApp>[0];
let app: ReturnType<typeof createApp>;
let officer: Auth; let citizen: Auth; let staff: Auth; let other: Auth;
let staffId: string; let otherId: string; let ward: string; let passwordHash: string; let photo: Buffer;
let complaint: string; let task: string;

beforeAll(async () => {
  server = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
  await connectDatabase(server.getUri('test'));
  await Promise.all(Object.values(mongoose.models).map((m) => m.init()));
  passwordHash = await hashPassword('the-password');
  photo = await sharp({ create: { width: 8, height: 8, channels: 3, background: '#888' } }).jpeg().toBuffer();
}, 300_000);

afterAll(async () => {
  await mongoose.disconnect();
  await server.stop();
});

const person = async (email: string, role: Role, extra: object = {}) => {
  const user = await User.create({ fullName: email.split('@')[0], email, role, passwordHash, emailVerified: true, ...extra });
  // A fresh app per log-in, so setup does not hit the log-in limit.
  const res = await request(createApp(options)).post('/api/v1/auth/login').send({ email, password: 'the-password' });
  return { id: String(user!._id), auth: { Authorization: `Bearer ${res.body.data.accessToken}` } };
};
const get = (path: string, auth: Auth) => request(app).get(`/api/v1${path}`).set(auth);
const version = async () => (await get(`/complaints/${complaint}`, officer)).body.data.official.version as number;
const official = async (path: string, body: object = {}) =>
  request(app).post(`/api/v1/complaints/${complaint}/${path}`).set(officer).send({ version: await version(), ...body });
const act = async (path: string, body: object = {}, auth = staff, id = task) =>
  request(app).post(`/api/v1/assignments/${id}/${path}`).set(auth).send({ version: await version(), ...body });
const send = async (path: 'updates' | 'resolve', fields: Record<string, string>, photos: Buffer[] = [], auth = staff) => {
  const req = request(app).post(`/api/v1/assignments/${task}/${path}`).set(auth).field({ version: String(await version()), ...fields });
  for (const p of photos) req.attach('photos', p, 'after.jpg');
  return req;
};
const resolve = (photos = [photo]) => send('resolve', { description: 'Replaced the broken pipe joint.' }, photos);
const startWork = async () => { await act('accept'); await act('start'); };
const stored = async () => (await readdir(folder)).length;

beforeEach(async () => {
  await mongoose.connection.db!.collections().then((all) => Promise.all(all.map((c) => c.deleteMany({}))));
  await seed({});
  if (folder) await rm(folder, { recursive: true, force: true });
  folder = await mkdtemp(join(tmpdir(), 'ct-'));
  options = { clientOrigin: 'http://localhost:5173', jwtSecret: 'x'.repeat(40), storage: localStorageAt(folder), mailer: { send: async () => {} } };
  app = createApp(options);
  const water = (await Department.findOne({ departmentName: 'Water Supply' }))!._id;
  ward = String((await AdministrativeArea.findOne().sort({ areaName: 1 }))!._id);
  officer = (await person('officer@example.test', 'dept_admin', { departmentId: water })).auth;
  citizen = (await person('asha@example.test', 'citizen', { phone: '9000010001' })).auth;
  ({ id: staffId, auth: staff } = await person('meera@example.test', 'field_staff', { departmentId: water }));
  ({ id: otherId, auth: other } = await person('arun@example.test', 'field_staff', { departmentId: water }));
  const category = await Category.findOne({ categoryName: 'Water leakage or supply' });
  complaint = (await request(app).post('/api/v1/complaints').set(citizen).field({
    title: 'Pipe leaking onto the street', categoryId: String(category!._id), description: 'Water has been running since this morning.',
    areaId: ward, address: 'Lane 4, near the hall', lat: '20.29', lng: '85.82', submissionId: 'submission-0001',
  }).attach('photos', photo, 'leak.jpg')).body.data.id;
  await official('review');
  await official('accept');
  await official('assignments', { employeeId: staffId });
  task = (await get('/assignments', staff)).body.data[0].id;
});

describe('tasks', () => {
  it('lists only your own, without the citizen’s identity', async () => {
    expect((await get('/assignments', other)).body.data).toEqual([]);
    expect((await get(`/assignments/${task}`, other)).status).toBe(404);
    expect((await act('accept', {}, other)).status).toBe(404);
    expect((await get('/assignments', citizen)).status).toBe(403);
    const res = await get(`/assignments/${task}`, staff);
    expect(res.body.data).toMatchObject({ state: 'pending', allowed: ['accept', 'decline'] });
    expect(JSON.stringify(res.body)).not.toMatch(/asha|9000010001/);
    expect((await get(`/assignments/${complaint}`, staff)).body.data.id).toBe(task);
    const file = res.body.data.complaint.attachments[0].id;
    expect((await get(`/assignments/${task}/attachments/${file}`, staff)).status).toBe(200);
  });

  it('returns a declined task to the officer with the reason, hidden from the citizen', async () => {
    expect((await act('decline', { reason: 'no' })).status).toBe(400);
    expect((await act('decline', { reason: 'On leave this week' })).status).toBe(200);
    const seen = (await get(`/complaints/${complaint}`, officer)).body.data;
    expect(seen).toMatchObject({ status: 'under_review', official: { assignee: null } });
    expect(seen.official.allowed).toContain('assign');
    expect(JSON.stringify((await get(`/complaints/${complaint}/timeline`, officer)).body)).toContain('On leave this week');
    expect(JSON.stringify((await get(`/complaints/${complaint}/timeline`, citizen)).body)).not.toContain('On leave');
    expect(await Notification.countDocuments({ notificationType: 'declined' })).toBe(1);
    expect((await act('accept')).status).toBe(409);
  });

  it('follows the order accept, start, update, resolve', async () => {
    expect((await act('start')).status).toBe(409);
    await act('accept');
    expect((await send('updates', { note: 'On the way' })).status).toBe(409);
    expect((await resolve()).status).toBe(409);
    await act('start');
    expect((await act('decline', { reason: 'Too late now' })).status).toBe(409);
    expect((await get(`/complaints/${complaint}`, citizen)).body.data.status).toBe('in_progress');
    expect((await send('updates', { note: 'Dug up the joint' }, [photo])).status).toBe(200);
    expect((await resolve([])).status).toBe(400);
    const done = await resolve();
    expect(done.body.data).toMatchObject({ state: 'completed', allowed: [], complaint: { status: 'resolved' } });
    expect((await get('/assignments', staff)).body.data).toEqual([]);
    expect((await get('/assignments?state=past', staff)).body.data).toHaveLength(1);
  });

  it('shows the work to officials and only the status to the citizen', async () => {
    await startWork();
    await send('updates', { note: 'Dug up the joint' }, [photo]);
    await resolve();
    const seen = (await get(`/complaints/${complaint}`, officer)).body.data.official.work;
    expect(seen.updates[0]).toMatchObject({ author: 'meera', note: 'Dug up the joint' });
    expect(seen.resolutions[0].note).toBe('Replaced the broken pipe joint.');
    const workPhoto = seen.resolutions[0].photos[0].id;
    expect((await get(`/complaints/${complaint}/attachments/${workPhoto}`, officer)).status).toBe(200);
    expect((await get(`/complaints/${complaint}/attachments/${workPhoto}`, citizen)).status).toBe(404);
    const theirs = JSON.stringify([
      (await get(`/complaints/${complaint}`, citizen)).body, (await get(`/complaints/${complaint}/timeline`, citizen)).body,
      (await get('/notifications', citizen)).body,
    ]);
    expect(theirs).not.toMatch(/meera|joint/);
    expect(theirs).toContain('Work started');
  });

  it('stops a reassigned person acting, and shows them only their own work', async () => {
    await startWork();
    await send('updates', { note: 'Mine' });
    await official('assignments', { employeeId: otherId, reason: 'Needs a welder' });
    expect((await send('updates', { note: 'Still here' })).status).toBe(409);
    const next = (await get('/assignments', other)).body.data[0].id;
    await act('accept', {}, other, next);
    await act('start', {}, other, next);
    await request(app).post(`/api/v1/assignments/${next}/updates`).set(other).field({ version: String(await version()), note: 'Theirs' });
    const old = (await get(`/assignments/${task}`, staff)).body.data;
    expect(old).toMatchObject({ state: 'reassigned', allowed: [] });
    expect(old.work.updates.map((u: { note: string }) => u.note)).toEqual(['Mine']);
  });

  it('refuses a stale version and leaves no files or records when saving fails', async () => {
    await startWork();
    const before = await stored();
    const stale = await request(app).post(`/api/v1/assignments/${task}/updates`).set(staff).field({ version: '0', note: 'Old screen' }).attach('photos', photo, 'a.jpg');
    expect(stale.body.error.code).toBe('STALE');
    const broken = vi.spyOn(Notification, 'create').mockRejectedValueOnce(new Error('down'));
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    expect((await resolve()).status).toBe(500);
    broken.mockRestore();
    log.mockRestore();
    expect(await stored()).toBe(before);
    expect(await WorkUpdate.countDocuments()).toBe(0);
    expect((await get(`/complaints/${complaint}`, citizen)).body.data.status).toBe('in_progress');
  });
});
