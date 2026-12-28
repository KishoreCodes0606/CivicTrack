import { mkdtemp, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import mongoose from 'mongoose';
import sharp from 'sharp';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from './app.js';
import { connectDatabase } from './config/db.js';
import { Complaint } from './models/Complaint.js';
import { Notification } from './models/Notification.js';
import { StatusHistory } from './models/StatusHistory.js';
import { User } from './models/User.js';
import { seed } from './seed.js';
import { localStorageAt } from './services/storage.js';

let server: MongoMemoryReplSet;
let folder: string;
let app: ReturnType<typeof createApp>;
let areaId: string;
let categoryId: string;
let photo: Buffer;
const pdf = Buffer.from('%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF');

beforeAll(async () => {
  server = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
  await connectDatabase(server.getUri('test'));
  await Promise.all(Object.values(mongoose.models).map((m) => m.init()));
  photo = await sharp({ create: { width: 8, height: 8, channels: 3, background: '#888' } })
    .jpeg().withExif({ IFD0: { ImageDescription: 'secret-place' } }).toBuffer();
}, 300_000);

afterAll(async () => {
  await mongoose.disconnect();
  await server.stop();
});

beforeEach(async () => {
  await mongoose.connection.db!.collections().then((all) => Promise.all(all.map((c) => c.deleteMany({}))));
  await seed({});
  if (folder) await rm(folder, { recursive: true, force: true });
  folder = await mkdtemp(join(tmpdir(), 'ct-'));
  app = createApp({ clientOrigin: 'http://localhost:5173', storage: localStorageAt(folder), mailer: { send: async () => {} } });
  areaId = (await request(app).get('/api/v1/areas')).body.data[0].id;
  categoryId = '';
});

const citizen = async (email = 'asha@example.test', verified = true) => {
  const res = await request(app).post('/api/v1/auth/register')
    .send({ fullName: 'Asha Rao', email, phone: '9000010001', areaId, password: 'first-password' });
  await User.updateOne({ email }, { emailVerified: verified });
  const auth = { Authorization: `Bearer ${res.body.data.accessToken}` };
  const categories = (await request(app).get('/api/v1/categories').set(auth)).body.data;
  categoryId = categories.find((c: { name: string }) => c.name === 'Water leakage or supply').id;
  return auth;
};

const fields = (change: Record<string, string> = {}) => ({
  title: 'Pipe leaking onto the street', categoryId, description: 'Water has been running since this morning.',
  areaId, address: 'Lane 4, near the hall', lat: '20.29', lng: '85.82', submissionId: 'submission-0001', ...change,
});

type File = [field: string, content: Buffer, name: string];
const submit = (auth: object, change: Record<string, string> = {}, files: File[] = []) => {
  const req = request(app).post('/api/v1/complaints').set(auth as Record<string, string>).field(fields(change));
  for (const [field, content, name] of files) req.attach(field, content, name);
  return req;
};
const stored = async () => (await readdir(folder)).length;

describe('submitting', () => {
  it('sets identity, routing, priority and due date on the server', async () => {
    const auth = await citizen();
    const res = await submit(auth, { status: 'resolved', priority: 'low', complaintId: 'CT-1' });
    expect(res.status).toBe(201);
    const made = res.body.data;
    expect(made.id).toMatch(/^CT-\d{4}-[0-9A-HJKMNP-TV-Z]{6}$/);
    expect(made).toMatchObject({ status: 'submitted', priority: 'high', department: 'Water Supply' });
    expect(Date.parse(made.dueDate) - Date.parse(made.createdAt)).toBe(48 * 3_600_000);
    expect(await StatusHistory.countDocuments()).toBe(1);
    expect(await Notification.countDocuments()).toBe(1);
  });

  it('needs a signed-in, verified citizen', async () => {
    expect((await request(app).post('/api/v1/complaints')).status).toBe(401);
    const res = await submit(await citizen('new@example.test', false));
    expect(res.body.error.code).toBe('EMAIL_NOT_VERIFIED');
  });

  it('rejects short text, an unknown category and an unknown ward', async () => {
    const auth = await citizen();
    const changes: Record<string, string>[] = [{ title: 'short' }, { description: 'too short' }, { categoryId: 'nope' }, { areaId: 'nope' }, { lat: '200' }];
    for (const change of changes) {
      expect((await submit(auth, change)).status).toBe(400);
    }
  });

  it('returns the first complaint when the same submission arrives again', async () => {
    const auth = await citizen();
    const [a, b] = await Promise.all([submit(auth, {}, [['photos', photo, 'a.jpg']]), submit(auth, {}, [['photos', photo, 'a.jpg']])]);
    const again = await submit(auth);
    expect(new Set([a.body.data.id, b.body.data.id, again.body.data.id]).size).toBe(1);
    expect(await Complaint.countDocuments()).toBe(1);
    expect(await stored()).toBe(1);
  });

  it('allows ten reports a day', async () => {
    const auth = await citizen();
    for (let i = 0; i < 10; i++) expect((await submit(auth, { submissionId: `submission-${i}00` })).status).toBe(201);
    expect((await submit(auth, { submissionId: 'submission-last' })).status).toBe(429);
  });
});

describe('files', () => {
  it('stores photos without metadata and serves them to the owner only', async () => {
    const owner = await citizen();
    const made = (await submit(owner, {}, [['photos', photo, 'a.jpg'], ['documents', pdf, 'letter.pdf']])).body.data;
    expect(made.attachments.map((a: { kind: string }) => a.kind)).toEqual(['photo', 'document']);
    const url = `/api/v1/complaints/${made.id}/attachments/${made.attachments[0].id}`;
    const res = await request(app).get(url).set(owner);
    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toBe('image/jpeg');
    expect((await sharp(res.body).metadata()).exif).toBeUndefined();
    expect((await request(app).get(url)).status).toBe(401);
    expect((await request(app).get(url).set(await citizen('other@example.test'))).status).toBe(404);
  });

  it('checks content, not the name, and saves nothing when a file is refused', async () => {
    const auth = await citizen();
    const fake = await submit(auth, {}, [['photos', photo, 'ok.jpg'], ['photos', Buffer.from('not an image'), 'x.jpg']]);
    expect(fake.status).toBe(400);
    const asPhoto = await submit(auth, {}, [['photos', pdf, 'x.jpg']]);
    expect(asPhoto.status).toBe(400);
    const big = await submit(auth, {}, [['photos', Buffer.concat([photo, Buffer.alloc(5 * 1024 * 1024)]), 'big.jpg']]);
    expect(big.status).toBe(413);
    const many = await submit(auth, {}, Array.from({ length: 6 }, (): File => ['photos', photo, 'a.jpg']));
    expect(many.status).toBe(400);
    expect(await Complaint.countDocuments()).toBe(0);
    expect(await stored()).toBe(0);
  });

  it('removes its files and writes nothing when saving fails', async () => {
    const auth = await citizen();
    const broken = vi.spyOn(Notification, 'create').mockRejectedValueOnce(new Error('down'));
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    expect((await submit(auth, {}, [['photos', photo, 'a.jpg']])).status).toBe(500);
    broken.mockRestore();
    log.mockRestore();
    expect(await Complaint.countDocuments()).toBe(0);
    expect(await StatusHistory.countDocuments()).toBe(0);
    expect(await stored()).toBe(0);
  });
});

describe('reading', () => {
  it('shows each citizen only their own complaints, summary, timeline and notifications', async () => {
    const owner = await citizen();
    const id = (await submit(owner)).body.data.id;
    const other = await citizen('other@example.test');
    const get = (path: string, auth: object) => request(app).get(`/api/v1${path}`).set(auth as Record<string, string>);

    expect((await get('/complaints', owner)).body).toMatchObject({ meta: { total: 1 }, data: [{ id }] });
    expect((await get('/complaints?status=resolved', owner)).body.meta.total).toBe(0);
    expect((await get('/dashboard/summary', owner)).body.data).toMatchObject({ total: 1, waiting: 1, inProgress: 0, resolved: 0 });
    expect((await get(`/complaints/${id}/timeline`, owner)).body.data).toHaveLength(1);

    expect((await get('/complaints', other)).body.data).toEqual([]);
    expect((await get(`/complaints/${id}`, other)).status).toBe(404);
    expect((await get(`/complaints/${id}/timeline`, other)).status).toBe(404);
    expect((await get('/notifications', other)).body.data).toEqual([]);
  });

  it('marks only your own notifications as read', async () => {
    const owner = await citizen();
    await submit(owner);
    const other = await citizen('other@example.test');
    const [note] = (await request(app).get('/api/v1/notifications').set(owner)).body.data;
    expect((await request(app).patch(`/api/v1/notifications/${note.id}/read`).set(other)).status).toBe(404);
    await request(app).post('/api/v1/notifications/read-all').set(other);
    expect((await Notification.findOne().lean())!.isRead).toBe(false);
    expect((await request(app).patch(`/api/v1/notifications/${note.id}/read`).set(owner)).status).toBe(200);
    expect((await Notification.findOne().lean())!.isRead).toBe(true);
  });
});
