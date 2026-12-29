import type { AddressInfo } from 'node:net';
import { createServer, type Server } from 'node:http';
import type { Role } from '@civictrack/shared';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import mongoose from 'mongoose';
import { SMTPServer } from 'smtp-server';
import { io, type Socket } from 'socket.io-client';
import request from 'supertest';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from './app.js';
import { connectDatabase } from './config/db.js';
import { Notification } from './models/Notification.js';
import { User } from './models/User.js';
import { startRealtime } from './realtime.js';
import { sendQueuedMail } from './services/mail-queue.js';
import { smtpMailer, type Mail } from './services/mailer.js';
import { hashPassword } from './utils/crypto.js';

let server: MongoMemoryReplSet;
let http: Server;
let url: string;
let live: Awaited<ReturnType<typeof startRealtime>>;
let app: ReturnType<typeof createApp>;
let passwordHash: string;
const sockets: Socket[] = [];
const secret = 'x'.repeat(40);
const options = { clientOrigin: 'http://localhost:5173', jwtSecret: secret, mailer: { send: async () => {} } };

beforeAll(async () => {
  server = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
  await connectDatabase(server.getUri('test'));
  await Promise.all(Object.values(mongoose.models).map((m) => m.init()));
  passwordHash = await hashPassword('the-password');
  app = createApp(options);
  http = createServer(app);
  live = await startRealtime(http, { clientOrigin: options.clientOrigin, jwtSecret: secret });
  await new Promise<void>((done) => http.listen(0, done));
  url = `http://localhost:${(http.address() as AddressInfo).port}`;
}, 300_000);

afterAll(async () => {
  await live.close();
  await mongoose.disconnect();
  await server.stop();
});

beforeEach(async () => {
  await mongoose.connection.db!.collections().then((all) => Promise.all(all.map((c) => c.deleteMany({}))));
  app = createApp(options);
});
afterEach(() => { sockets.splice(0).forEach((s) => s.close()); });

const person = async (email: string, role: Role = 'citizen', extra: object = {}) => {
  const user = await User.create({ fullName: email.split('@')[0], email, role, passwordHash, emailVerified: true, ...extra });
  const res = await request(createApp(options)).post('/api/v1/auth/login').send({ email, password: 'the-password' });
  const cookie = (res.headers['set-cookie'] as unknown as string[])[0]!.split(';')[0]!;
  return { id: user!._id, token: res.body.data.accessToken as string, cookie };
};

const connect = (token: string) => new Promise<{ socket: Socket; events: [string, unknown][] }>((resolve, reject) => {
  const socket = io(url, { path: '/api/v1/socket', auth: { token }, transports: ['websocket'], reconnection: false });
  sockets.push(socket);
  const events: [string, unknown][] = [];
  socket.onAny((name: string, payload: unknown) => events.push([name, payload]));
  socket.on('connect', () => resolve({ socket, events }));
  socket.on('connect_error', reject);
});
const note = (recipientId: mongoose.Types.ObjectId, type = 'accepted', code = 'CT-2026-AAAAAA') => Notification.create({
  recipientId, title: 'Complaint accepted', message: `${code}: Pipe leaking`, notificationType: type, relatedComplaintCode: code, eventKey: `${type}:${Math.random()}`,
});
const pause = () => new Promise((done) => setTimeout(done, 300));

describe('live updates', () => {
  it('tells only the recipient, with no content', async () => {
    const asha = await person('asha@example.test');
    const ravi = await person('ravi@example.test');
    const a = await connect(asha.token);
    const b = await connect(ravi.token);
    await note(asha.id);
    await vi.waitFor(() => expect(a.events).toEqual([['notification', null]]));
    await pause();
    expect(b.events).toEqual([]);
  });

  it('refuses a missing or forged token', async () => {
    await expect(connect('nope')).rejects.toThrow('UNAUTHENTICATED');
  });

  it('disconnects at log out and refuses the old token', async () => {
    const asha = await person('asha@example.test');
    const { socket } = await connect(asha.token);
    await request(app).post('/api/v1/auth/logout').set('Cookie', asha.cookie);
    await vi.waitFor(() => expect(socket.connected).toBe(false));
    await expect(connect(asha.token)).rejects.toThrow();
  });
});

describe('queued email', () => {
  const sent: Mail[] = [];
  const mailer = { send: async (m: Mail) => { sent.push(m); } };
  const run = () => sendQueuedMail(mailer, 'http://localhost:5173');
  beforeEach(() => { sent.length = 0; });

  it('goes to verified citizens for key updates and to staff for assignments', async () => {
    const asha = await person('asha@example.test');
    const staff = await person('meera@example.test', 'field_staff');
    const officer = await person('officer@example.test', 'dept_admin');
    const quiet = await person('quiet@example.test', 'citizen', { emailUpdates: false });
    const unverified = await person('new@example.test', 'citizen', { emailVerified: false });
    await note(asha.id);
    await note(staff.id, 'assignment');
    await note(officer.id, 'resolved');
    await note(asha.id, 'complaint_submitted');
    await note(quiet.id);
    await note(unverified.id);
    await run();
    await run();
    expect(sent.map((m) => m.to).sort()).toEqual(['asha@example.test', 'meera@example.test']);
    expect(sent.find((m) => m.to === 'asha@example.test')!.text).toContain('/my/complaints/CT-2026-AAAAAA');
    expect(sent.find((m) => m.to === 'meera@example.test')!.text).toContain('/tasks/CT-2026-AAAAAA');
  });

  it('retries a failed send and gives up after five', async () => {
    const asha = await person('asha@example.test');
    await note(asha.id);
    const broken = { send: async () => { throw new Error('mail down'); } };
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    for (let i = 0; i < 5; i++) {
      await sendQueuedMail(broken, 'http://localhost:5173');
      await Notification.updateMany({ emailState: 'pending' }, { nextEmailAt: new Date(0) });
    }
    log.mockRestore();
    expect(await Notification.findOne().lean()).toMatchObject({ emailState: 'failed', emailAttempts: 5 });
    await run();
    expect(sent).toHaveLength(0);
  });
});

describe('SMTP mailer', () => {
  it('delivers through a real SMTP conversation', async () => {
    const received: string[] = [];
    const stand = new SMTPServer({
      authOptional: true, disabledCommands: ['STARTTLS', 'AUTH'],
      onData: (stream, _session, done) => { let body = ''; stream.on('data', (d) => { body += d; }); stream.on('end', () => { received.push(body); done(); }); },
    });
    await new Promise<void>((done) => stand.listen(0, '127.0.0.1', done));
    const { port } = stand.server.address() as AddressInfo;
    await smtpMailer({ host: '127.0.0.1', port, from: 'CivicTrack <no-reply@example.test>' }).send({ to: 'asha@example.test', subject: 'Hello', text: 'A body' });
    stand.close();
    expect(received[0]).toContain('To: asha@example.test');
    expect(received[0]).toContain('Subject: Hello');
  });
});

describe('preference', () => {
  it('can be turned off from the profile', async () => {
    const asha = await person('asha@example.test');
    const res = await request(app).patch('/api/v1/me').set('Authorization', `Bearer ${asha.token}`)
      .send({ fullName: 'Asha Rao', phone: '9000010001', emailUpdates: false });
    expect(res.body.data.emailUpdates).toBe(false);
  });
});
