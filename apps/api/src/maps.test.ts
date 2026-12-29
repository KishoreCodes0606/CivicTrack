import type { Role } from '@civictrack/shared';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import mongoose from 'mongoose';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from './app.js';
import { connectDatabase } from './config/db.js';
import { AdministrativeArea } from './models/AdministrativeArea.js';
import { Assignment } from './models/Assignment.js';
import { Category } from './models/Category.js';
import { Complaint } from './models/Complaint.js';
import { Department } from './models/Department.js';
import { User } from './models/User.js';
import { seed } from './seed.js';
import { createGeocoder } from './services/geocoder.js';
import { hashPassword } from './utils/crypto.js';

type Auth = Record<string, string>;
let server: MongoMemoryReplSet;
let options: Parameters<typeof createApp>[0];
let app: ReturnType<typeof createApp>;
let asha: Auth; let ravi: Auth; let officer: Auth; let roads: Auth; let admin: Auth; let staff: Auth;
let staffId: string; let water: string; let passwordHash: string;
const asked: { url: URL; agent: string }[] = [];
const geocoder = createGeocoder({
  contact: 'ops@example.test', intervalMs: 50,
  fetchImpl: async (input, init) => {
    const url = new URL(String(input));
    asked.push({ url, agent: new Headers(init?.headers).get('user-agent') ?? '' });
    const place = { display_name: 'Lane 4, Sample City', lat: '20.29', lon: '85.82' };
    return new Response(JSON.stringify(url.pathname === '/reverse' ? place : [place]));
  },
});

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
  const user = await User.create({ fullName: email.split('@')[0], email, role, passwordHash, emailVerified: true, ...extra });
  const res = await request(createApp(options)).post('/api/v1/auth/login').send({ email, password: 'the-password' });
  return { id: String(user!._id), auth: { Authorization: `Bearer ${res.body.data.accessToken}` } };
};

beforeEach(async () => {
  await mongoose.connection.db!.collections().then((all) => Promise.all(all.map((c) => c.deleteMany({}))));
  await seed({});
  asked.length = 0;
  options = { clientOrigin: 'http://localhost:5173', jwtSecret: 'x'.repeat(40), geocoder, mailer: { send: async () => {} } };
  app = createApp(options);
  water = String((await Department.findOne({ departmentName: 'Water Supply' }))!._id);
  const road = (await Department.findOne({ departmentName: 'Road and Infrastructure' }))!._id;
  asha = (await person('asha@example.test', 'citizen', { phone: '9000010001' })).auth;
  ravi = (await person('ravi@example.test', 'citizen')).auth;
  officer = (await person('officer@example.test', 'dept_admin', { departmentId: water })).auth;
  roads = (await person('roads@example.test', 'dept_admin', { departmentId: road })).auth;
  admin = (await person('root@example.test', 'super_admin')).auth;
  ({ id: staffId, auth: staff } = await person('meera@example.test', 'field_staff', { departmentId: water }));
});

const EXACT = { lat: 20.29637, lng: 85.82412 };
const report = async (auth: Auth, title = 'Pipe leaking onto the street') => {
  const category = await Category.findOne({ categoryName: 'Water leakage or supply' });
  const ward = await AdministrativeArea.findOne().sort({ areaName: 1 });
  const res = await request(app).post('/api/v1/complaints').set(auth).field({
    title, categoryId: String(category!._id), description: 'Secret description of the leak.', areaId: String(ward!._id),
    address: 'House 12, Hidden Lane', lat: String(EXACT.lat), lng: String(EXACT.lng), submissionId: `submission-${Math.random()}`,
  });
  return res.body.data.id as string;
};
const world = 'west=-180&south=-90&east=180&north=90';
const map = (auth: Auth, query = world) => request(app).get(`/api/v1/map/complaints?${query}`).set(auth);

describe('map', () => {
  it('shows a citizen their own exactly and others only approximately', async () => {
    const mine = await report(asha);
    const theirs = await report(ravi, 'Drain blocked near the school');
    const res = await map(asha);
    expect(res.body.data.pins).toHaveLength(2);
    const [own, other] = res.body.data.pins;
    expect(own).toMatchObject({ ref: mine, ...EXACT });
    expect(other).toMatchObject({ ref: null, lat: 20.296, lng: 85.824, title: 'Drain blocked near the school' });
    expect(other.date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(Object.keys(other).sort()).toEqual(['category', 'date', 'lat', 'lng', 'ref', 'status', 'title', 'ward']);
    expect(JSON.stringify(other)).not.toMatch(new RegExp(`${theirs}|Secret|Hidden|ravi`));
  });

  it('cannot be probed with a small box for another person’s exact location', async () => {
    await report(ravi);
    const tight = (lng: number, lat: number) => map(asha, `west=${lng - 0.00001}&east=${lng + 0.00001}&south=${lat - 0.00001}&north=${lat + 0.00001}`);
    expect((await tight(EXACT.lng, EXACT.lat)).body.data.pins).toHaveLength(0);
    expect((await tight(85.824, 20.296)).body.data.pins).toHaveLength(1);
  });

  it('leaves out rejected and long-resolved reports of others', async () => {
    await report(ravi);
    const set = (change: object) => Complaint.updateMany({}, change);
    await set({ status: 'resolved', resolvedAt: new Date(Date.now() - 29 * 86_400_000) });
    expect((await map(asha)).body.data.pins).toHaveLength(1);
    await set({ resolvedAt: new Date(Date.now() - 31 * 86_400_000) });
    expect((await map(asha)).body.data.pins).toHaveLength(0);
    await set({ status: 'rejected' });
    expect((await map(asha)).body.data.pins).toHaveLength(0);
    expect((await map(ravi)).body.data.pins).toHaveLength(1);
  });

  it('follows each official’s scope and applies the filters', async () => {
    const id = await report(asha);
    expect((await map(officer)).body.data.pins[0].ref).toBe(id);
    expect((await map(roads)).body.data.pins).toEqual([]);
    expect((await map(admin, `${world}&department=${water}`)).body.data.pins).toHaveLength(1);
    expect((await map(admin, `${world}&status=resolved`)).body.data.pins).toHaveLength(0);
    expect((await map(roads, `${world}&department=${water}`)).body.data.pins).toEqual([]);
    expect((await map(staff)).body.data.pins).toEqual([]);
    const complaint = await Complaint.findOne();
    const task = await Assignment.create({ complaintId: complaint!._id, employeeId: staffId, assignedBy: staffId });
    expect((await map(staff)).body.data.pins[0].ref).toBe(String(task._id));
    expect((await request(app).get(`/api/v1/map/complaints?${world}`)).status).toBe(401);
    expect((await map(asha, 'west=1')).status).toBe(400);
  });
});

describe('address lookup', () => {
  const search = (auth: Auth, q = 'Lane 4') => request(app).get('/api/v1/geo/search').query({ q }).set(auth);

  it('sends only the query and a contact, and caches the answer', async () => {
    const res = await search(asha);
    expect(res.body.data).toEqual([{ label: 'Lane 4, Sample City', lat: 20.29, lng: 85.82 }]);
    await search(asha);
    expect(asked).toHaveLength(1);
    expect(asked[0]!.agent).toBe('CivicTrack (ops@example.test)');
    expect(asked[0]!.url.href).not.toMatch(/asha|9000010001/);
    const back = await request(app).get('/api/v1/geo/reverse?lat=20.296371&lng=85.824119').set(asha);
    expect(back.body.data.label).toBe('Lane 4, Sample City');
    expect(asked[1]!.url.searchParams.get('lat')).toBe('20.29637');
  });

  it('spaces calls to the service apart', async () => {
    const started = Date.now();
    await Promise.all([search(asha, 'first place'), search(asha, 'second place'), search(asha, 'third place')]);
    expect(asked).toHaveLength(3);
    expect(Date.now() - started).toBeGreaterThanOrEqual(95);
  });

  it('is for citizens, limited per person, and says when it is not set up', async () => {
    expect((await search(officer)).status).toBe(403);
    expect((await search(asha, 'ab')).status).toBe(400);
    for (let i = 0; i < 20; i++) await search(asha);
    expect((await search(asha)).status).toBe(429);
    expect((await search(ravi)).status).toBe(200);
    app = createApp({ ...options, geocoder: undefined });
    expect((await search(asha)).body.error.code).toBe('GEOCODER_OFF');
  });
});
