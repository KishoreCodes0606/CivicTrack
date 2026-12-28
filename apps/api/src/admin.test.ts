import { MongoMemoryReplSet } from 'mongodb-memory-server';
import mongoose from 'mongoose';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from './app.js';
import { connectDatabase } from './config/db.js';
import { AuditLog } from './models/AuditLog.js';
import { Department } from './models/Department.js';
import { seed } from './seed.js';
import type { Mail } from './services/mailer.js';

let server: MongoMemoryReplSet;
let app: ReturnType<typeof createApp>;
let admin: { Authorization: string };
const outbox: Mail[] = [];

beforeAll(async () => {
  server = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
  await connectDatabase(server.getUri('test'));
  app = createApp({ clientOrigin: 'http://localhost:5173' });
  await Promise.all(Object.values(mongoose.models).map((m) => m.init()));
}, 300_000);

afterAll(async () => {
  await mongoose.disconnect();
  await server.stop();
});

beforeEach(async () => {
  await mongoose.connection.db!.collections().then((all) => Promise.all(all.map((c) => c.deleteMany({}))));
  await seed({ adminEmail: 'root@example.test', adminPassword: 'admin-password' });
  outbox.length = 0;
  app = createApp({ clientOrigin: 'http://localhost:5173', mailer: { send: async (m) => { outbox.push(m); } } });
  admin = await signIn('root@example.test', 'admin-password');
});

const signIn = async (email: string, password: string) => {
  const res = await request(app).post('/api/v1/auth/login').send({ email, password });
  return { Authorization: `Bearer ${res.body.data?.accessToken}` };
};
const call = (method: 'get' | 'post' | 'patch', path: string, auth: object = admin) =>
  request(app)[method](`/api/v1${path}`).set(auth as Record<string, string>);
const list = async (kind: string) => (await call('get', `/admin/${kind}`)).body.data as any[];
const named = async (kind: string, name: string) => (await list(kind)).find((x) => x.name === name);
const mailedToken = () => new URL(outbox.at(-1)!.text.match(/https?:\/\/\S+/)![0]).searchParams.get('token')!;
const accept = (token: string, password = 'staff-password') => request(app).post('/api/v1/auth/accept-invite').send({ token, password });

const invite = async (change: object = {}) => {
  const water = await named('departments', 'Water Supply');
  return call('post', '/admin/users').send({ fullName: 'Meera Das', email: 'meera@example.test', role: 'field_staff', departmentId: water.id, ...change });
};
const citizen = async () => {
  const wards = (await request(app).get('/api/v1/areas')).body.data;
  const res = await request(app).post('/api/v1/auth/register')
    .send({ fullName: 'Asha Rao', email: 'asha@example.test', phone: '9000010001', areaId: wards[0].id, password: 'first-password' });
  return { id: res.body.data.user.id as string, auth: { Authorization: `Bearer ${res.body.data.accessToken}` }, wardId: wards[0].id as string };
};

describe('access', () => {
  it('refuses anyone who is not a super admin', async () => {
    const other = await citizen();
    for (const path of ['/admin/users', '/admin/departments', '/admin/categories', '/admin/areas', '/admin/overview', '/settings', '/audit-logs']) {
      expect((await request(app).get(`/api/v1${path}`)).status, path).toBe(401);
      expect((await call('get', path, other.auth)).status, path).toBe(403);
    }
    expect((await call('post', '/admin/users', other.auth)).status).toBe(403);
  });
});

describe('invites', () => {
  it('lets the person set their own password once, and verifies the email', async () => {
    const made = await invite();
    expect(made.status).toBe(201);
    expect(made.body.data).toMatchObject({ invitePending: true, role: 'field_staff' });
    expect((await call('post', '/admin/users', admin).send({})).status).toBe(400);
    const token = mailedToken();
    expect(outbox.at(-1)!.text).toContain('/accept-invite');
    expect((await accept(token)).status).toBe(200);
    expect((await accept(token)).body.error.code).toBe('LINK_INVALID');
    const staff = await signIn('meera@example.test', 'staff-password');
    expect((await call('get', '/me', staff)).body.data).toMatchObject({ emailVerified: true, role: 'field_staff' });
  });

  it('only invites officers and field staff, each with a department', async () => {
    expect((await invite({ role: 'super_admin' })).status).toBe(400);
    expect((await invite({ role: 'citizen' })).status).toBe(400);
    expect((await invite({ departmentId: 'nope' })).status).toBe(400);
    await invite();
    expect((await invite()).body.error.code).toBe('EMAIL_TAKEN');
  });

  it('cancels the old link on resend, on an email correction and on deactivation', async () => {
    const id = (await invite()).body.data.id;
    const first = mailedToken();
    await call('post', `/admin/users/${id}/invite`);
    expect((await accept(first)).status).toBe(400);
    const second = mailedToken();
    await call('patch', `/admin/users/${id}`).send({ email: 'meera.das@example.test' });
    expect(outbox.at(-1)!.to).toBe('meera.das@example.test');
    expect((await accept(second)).status).toBe(400);
    const third = mailedToken();
    await call('patch', `/admin/users/${id}`).send({ active: false });
    expect((await accept(third)).status).toBe(400);
  });

  it('does not send a password reset to someone who has not accepted', async () => {
    await invite();
    outbox.length = 0;
    await request(app).post('/api/v1/auth/forgot-password').send({ email: 'meera@example.test' });
    expect(outbox).toHaveLength(0);
  });
});

describe('users', () => {
  it('lets an admin view and deactivate a citizen but not edit them', async () => {
    const person = await citizen();
    expect((await call('patch', `/admin/users/${person.id}`).send({ fullName: 'Someone Else' })).status).toBe(400);
    expect((await call('patch', `/admin/users/${person.id}`).send({ active: false })).status).toBe(200);
    expect((await call('get', '/me', person.auth)).status).toBe(401);
    expect((await call('get', '/admin/users?role=citizen&search=asha')).body.meta.total).toBe(1);
    expect((await call('get', '/admin/users?search=a.*(')).body.meta.total).toBe(0);
  });

  it('cannot deactivate yourself, or change the email after the invite is used', async () => {
    const me = (await call('get', '/me')).body.data.id;
    expect((await call('patch', `/admin/users/${me}`).send({ active: false })).status).toBe(400);
    const id = (await invite()).body.data.id;
    await accept(mailedToken());
    expect((await call('patch', `/admin/users/${id}`).send({ email: 'new@example.test' })).status).toBe(400);
  });
});

describe('departments, categories and areas', () => {
  it('will not deactivate a department that still has active categories or members', async () => {
    const water = await named('departments', 'Water Supply');
    await invite();
    const off = () => call('patch', `/admin/departments/${water.id}`).send({ active: false });
    expect((await off()).status).toBe(409);
    const leak = await named('categories', 'Water leakage or supply');
    await call('patch', `/admin/categories/${leak.id}`).send({ active: false });
    expect((await off()).status).toBe(409);
    const [member] = (await list('users?role=field_staff'));
    await call('patch', `/admin/users/${member.id}`).send({ active: false });
    expect((await off()).status).toBe(200);
    expect((await call('patch', `/admin/categories/${leak.id}`).send({ active: true })).status).toBe(400);
  });

  it('refuses an area placed under itself or its own descendants', async () => {
    const make = async (name: string, parentId: string | null) =>
      (await call('post', '/admin/areas').send({ name, type: 'zone', parentId, active: true })).body.data.id;
    const top = await make('North', null);
    const child = await make('North East', top);
    const grandchild = await make('Far North East', child);
    for (const parentId of [top, child, grandchild]) {
      expect((await call('patch', `/admin/areas/${top}`).send({ parentId })).status).toBe(400);
    }
  });

  it('hides an inactive ward from new records but lets its resident save their profile', async () => {
    const person = await citizen();
    await call('patch', `/admin/areas/${person.wardId}`).send({ active: false });
    expect((await request(app).get('/api/v1/areas')).body.data).toHaveLength(4);
    const saved = await call('patch', '/me', person.auth).send({ fullName: 'Asha R', phone: '9000010001', areaId: person.wardId });
    expect(saved.status).toBe(200);
  });

  it('takes a new due date from the category hours, else the settings', async () => {
    const person = await citizen();
    const { User } = await import('./models/User.js');
    await User.updateOne({ _id: person.id }, { emailVerified: true });
    const leak = await named('categories', 'Water leakage or supply');
    const lasts = async (submissionId: string) => {
      const res = await call('post', '/complaints', person.auth).field({
        title: 'Pipe leaking onto the street', categoryId: leak.id, description: 'Water has been running since this morning.',
        areaId: person.wardId, address: 'Lane 4, near the hall', lat: '20.29', lng: '85.82', submissionId,
      });
      return (Date.parse(res.body.data.dueDate) - Date.parse(res.body.data.createdAt)) / 3_600_000;
    };
    const settings = (await call('get', '/settings')).body.data;
    await call('patch', '/settings').send({ ...settings, slaHours: { ...settings.slaHours, high: 30 } });
    expect(await lasts('submission-0001')).toBe(30);
    await call('patch', `/admin/categories/${leak.id}`).send({ slaHours: { high: 6 } });
    expect(await lasts('submission-0002')).toBe(6);
  });
});

describe('audit log', () => {
  it('records each change with before and after, and no secrets', async () => {
    const water = await named('departments', 'Water Supply');
    await call('patch', `/admin/departments/${water.id}`).send({ description: 'Pipes and supply' });
    await invite();
    const res = await call('get', '/audit-logs');
    expect(res.body.meta.total).toBe(2);
    expect(res.body.data[1]).toMatchObject({
      actor: 'Super Admin', action: 'department.update', before: { description: '' }, after: { description: 'Pipes and supply' },
    });
    expect(JSON.stringify(await AuditLog.find().lean())).not.toMatch(/passwordHash|tokenHash|token=/);
  });

  it('keeps no change whose audit entry could not be written', async () => {
    const water = await named('departments', 'Water Supply');
    const broken = vi.spyOn(AuditLog, 'create').mockRejectedValue(new Error('down'));
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    expect((await call('patch', `/admin/departments/${water.id}`).send({ description: 'Changed' })).status).toBe(500);
    expect((await invite()).status).toBe(500);
    broken.mockRestore();
    log.mockRestore();
    expect((await Department.findById(water.id))!.description).toBe('');
    expect((await list('users?role=field_staff'))).toEqual([]);
    expect(outbox).toHaveLength(0);
  });
});
