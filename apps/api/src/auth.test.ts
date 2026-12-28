import { MongoMemoryServer } from 'mongodb-memory-server';
import mongoose from 'mongoose';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from './app.js';
import { connectDatabase } from './config/db.js';
import { AuthToken } from './models/AuthToken.js';
import { Session } from './models/Session.js';
import { User } from './models/User.js';
import { seed } from './seed.js';
import type { Mail } from './services/mailer.js';

let server: MongoMemoryServer;
let areaId: string;
const outbox: Mail[] = [];
const build = () => createApp({ clientOrigin: 'http://localhost:5173', mailer: { send: async (m) => { outbox.push(m); } } });
let app = build();

beforeAll(async () => {
  server = await MongoMemoryServer.create();
  await connectDatabase(server.getUri('test'));
  await Promise.all([User.init(), Session.init(), AuthToken.init()]);
}, 300_000);

afterAll(async () => {
  await mongoose.disconnect();
  await server.stop();
});

beforeEach(async () => {
  await mongoose.connection.db!.collections().then((all) => Promise.all(all.map((c) => c.deleteMany({}))));
  await seed({ adminEmail: 'root@example.test', adminPassword: 'admin-password' });
  outbox.length = 0;
  app = build(); // fresh rate-limit counters
  areaId = (await request(app).get('/api/v1/areas')).body.data[0].id;
});

const person = () => ({ fullName: 'Asha Rao', email: 'asha@example.test', phone: '9000010001', areaId, password: 'first-password' });
const register = (change: object = {}) => request(app).post('/api/v1/auth/register').send({ ...person(), ...change });
const login = (email = 'asha@example.test', password = 'first-password') => request(app).post('/api/v1/auth/login').send({ email, password });
const cookieOf = (res: request.Response) => (res.headers['set-cookie'] as unknown as string[])[0]!.split(';')[0]!;
const refresh = (cookie: string) => request(app).post('/api/v1/auth/refresh').set('Cookie', cookie);
const me = (token: string) => request(app).get('/api/v1/me').set('Authorization', `Bearer ${token}`);
const mailedToken = () => new URL(outbox.at(-1)!.text.match(/https?:\/\/\S+/)![0]).searchParams.get('token')!;

describe('seed', () => {
  it('creates five wards and one super admin, and is safe to repeat', async () => {
    await seed({ adminEmail: 'root@example.test', adminPassword: 'another-password' });
    expect((await request(app).get('/api/v1/areas')).body.data).toHaveLength(5);
    expect(await User.countDocuments({ role: 'super_admin' })).toBe(1);
    expect((await login('root@example.test', 'admin-password')).body.data.user.role).toBe('super_admin');
  });
});

describe('register', () => {
  it('creates an unverified citizen, ignoring a role sent by the client', async () => {
    const res = await register({ role: 'super_admin', emailVerified: true });
    expect(res.status).toBe(201);
    expect(res.body.data.user).toMatchObject({ role: 'citizen', emailVerified: false, email: 'asha@example.test' });
    expect(res.body.data.user).not.toHaveProperty('passwordHash');
    expect(res.headers['set-cookie']![0]).toMatch(/HttpOnly/);
    expect(res.headers['set-cookie']![0]).toMatch(/SameSite=Lax/);
    expect(outbox[0]!.to).toBe('asha@example.test');
  });

  it('never stores the password or the refresh token in plain text', async () => {
    const res = await register();
    const stored = await User.findOne({ email: 'asha@example.test' }).select('+passwordHash').lean();
    expect(stored!.passwordHash).not.toContain('first-password');
    const raw = cookieOf(res).split('=')[1]!;
    expect((await Session.findOne().lean())!.tokenHash).not.toBe(raw);
  });

  it('treats capitals and spaces as the same email', async () => {
    await register();
    const res = await register({ email: '  ASHA@Example.Test ' });
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('EMAIL_TAKEN');
    expect((await login(' Asha@EXAMPLE.test ')).status).toBe(200);
  });

  it('rejects a ward that does not exist and a short password', async () => {
    expect((await register({ areaId: 'nope' })).status).toBe(400);
    expect((await register({ password: 'short' })).status).toBe(400);
  });

  it('allows five registrations an hour', async () => {
    for (let i = 0; i < 5; i++) await register({ email: `p${i}@example.test` });
    expect((await register({ email: 'p5@example.test' })).status).toBe(429);
  });
});

describe('log in', () => {
  it('answers the same for a wrong password, unknown email and deactivated account', async () => {
    await register();
    const wrong = await login('asha@example.test', 'nope-nope');
    const unknown = await login('nobody@example.test');
    await User.updateOne({ email: 'asha@example.test' }, { accountStatus: 'deactivated' });
    const off = await login();
    expect(wrong.status).toBe(401);
    expect(unknown.body).toEqual(wrong.body);
    expect(off.body).toEqual(wrong.body);
  });

  it('allows five attempts per fifteen minutes', async () => {
    for (let i = 0; i < 5; i++) await login();
    expect((await login()).status).toBe(429);
  });
});

describe('sessions', () => {
  it('rotates the refresh token and ends the session when an old one is reused', async () => {
    const first = cookieOf(await register());
    const second = await refresh(first);
    expect(second.status).toBe(200);
    expect(cookieOf(second)).not.toBe(first);
    expect((await refresh(first)).status).toBe(401);
    expect((await refresh(cookieOf(second))).status).toBe(401);
    expect((await me(second.body.data.accessToken)).status).toBe(401);
  });

  it('ends the access token at log out', async () => {
    const res = await register();
    const token = res.body.data.accessToken;
    expect((await me(token)).status).toBe(200);
    await request(app).post('/api/v1/auth/logout').set('Cookie', cookieOf(res));
    expect((await me(token)).status).toBe(401);
    expect((await refresh(cookieOf(res))).status).toBe(401);
  });

  it('checks the account status on every request', async () => {
    const res = await register();
    await User.updateOne({ email: 'asha@example.test' }, { accountStatus: 'deactivated' });
    expect((await me(res.body.data.accessToken)).status).toBe(401);
    expect((await refresh(cookieOf(res))).status).toBe(401);
  });

  it('rejects missing and forged access tokens', async () => {
    expect((await request(app).get('/api/v1/me')).status).toBe(401);
    expect((await me('not.a.token')).status).toBe(401);
  });
});

describe('email verification', () => {
  it('verifies once with the mailed link', async () => {
    const res = await register();
    const token = mailedToken();
    expect((await request(app).post('/api/v1/auth/verify-email').send({ token })).status).toBe(200);
    expect((await me(res.body.data.accessToken)).body.data.emailVerified).toBe(true);
    const again = await request(app).post('/api/v1/auth/verify-email').send({ token });
    expect(again.body.error.code).toBe('LINK_INVALID');
  });

  it('expires after 24 hours and a resent link replaces it', async () => {
    await register();
    const old = mailedToken();
    const row = await AuthToken.findOne().lean();
    expect(row!.expiresAt.getTime() - Date.now()).toBeGreaterThan(23.9 * 3_600_000);
    await request(app).post('/api/v1/auth/resend-verification').send({ email: 'asha@example.test' });
    expect((await request(app).post('/api/v1/auth/verify-email').send({ token: old })).status).toBe(400);
    await AuthToken.updateMany({}, { expiresAt: new Date(Date.now() - 1000) });
    expect((await request(app).post('/api/v1/auth/verify-email').send({ token: mailedToken() })).status).toBe(400);
  });
});

describe('forgot and reset password', () => {
  const forgot = (email: string) => request(app).post('/api/v1/auth/forgot-password').send({ email });

  it('answers the same whether or not the account exists', async () => {
    await register();
    outbox.length = 0;
    const known = await forgot('asha@example.test');
    const unknown = await forgot('nobody@example.test');
    expect(unknown.body).toEqual(known.body);
    expect(outbox).toHaveLength(1);
  });

  it('resets once, ends every session and changes the password', async () => {
    const res = await register();
    await forgot('asha@example.test');
    const body = { token: mailedToken(), password: 'second-password' };
    expect((await request(app).post('/api/v1/auth/reset-password').send(body)).status).toBe(200);
    expect((await me(res.body.data.accessToken)).status).toBe(401);
    expect((await refresh(cookieOf(res))).status).toBe(401);
    expect((await login()).status).toBe(401);
    expect((await login('asha@example.test', 'second-password')).status).toBe(200);
    expect((await request(app).post('/api/v1/auth/reset-password').send(body)).status).toBe(400);
  });
});

describe('profile', () => {
  it('updates allowed fields only', async () => {
    const token = (await register()).body.data.accessToken;
    const res = await request(app).patch('/api/v1/me').set('Authorization', `Bearer ${token}`)
      .send({ fullName: 'Asha R', phone: '9000010002', areaId, role: 'super_admin', email: 'x@example.test' });
    expect(res.body.data).toMatchObject({ fullName: 'Asha R', phone: '9000010002', role: 'citizen', email: 'asha@example.test' });
  });

  it('changes the password, keeping this session and ending the others', async () => {
    const here = await register();
    const there = await login();
    const change = (currentPassword: string) => request(app).post('/api/v1/me/change-password')
      .set('Authorization', `Bearer ${here.body.data.accessToken}`).send({ currentPassword, newPassword: 'second-password' });
    expect((await change('wrong-password')).status).toBe(400);
    expect((await change('first-password')).status).toBe(200);
    expect((await me(here.body.data.accessToken)).status).toBe(200);
    expect((await me(there.body.data.accessToken)).status).toBe(401);
  });
});
