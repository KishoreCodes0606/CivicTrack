import { once } from 'node:events';
import type { Server as HttpServer } from 'node:http';
import mongoose from 'mongoose';
import { Server, type Socket } from 'socket.io';
import { Assignment } from './models/Assignment.js';
import { User } from './models/User.js';
import { isLive, readAccessToken } from './modules/auth/sessions.js';
import { officersFor } from './modules/complaints/notify.js';

type Options = { clientOrigin: string; jwtSecret: string };

const RESTART_MS = 3000;
const room = { user: (id: unknown) => `user:${String(id)}`, session: (family: unknown) => `session:${String(family)}` };

/**
 * Live updates, driven by database change streams. Events therefore follow committed changes only, whichever
 * route made them. They carry no content: the screen fetches again through the usual checked requests.
 */
export const startRealtime = async (http: HttpServer, { clientOrigin, jwtSecret }: Options) => {
  const config = { jwtSecret: new TextEncoder().encode(jwtSecret), secureCookies: false };
  const io = new Server(http, { path: '/api/v1/socket', cors: { origin: clientOrigin, credentials: true }, serveClient: false, maxHttpBufferSize: 1000 });

  io.use(async (socket, next) => {
    try {
      const claims = await readAccessToken(String(socket.handshake.auth.token), config);
      if (!(await User.exists({ _id: claims.userId, accountStatus: 'active' })) || !(await isLive(claims.familyId))) throw new Error();
      socket.data = claims;
      next();
    } catch {
      next(new Error('UNAUTHENTICATED'));
    }
  });

  io.on('connection', (socket: Socket) => {
    const { userId, familyId, expiresAt } = socket.data as { userId: string; familyId: string; expiresAt: number };
    void socket.join([room.user(userId), room.session(familyId)]);
    // The connection lasts no longer than the token it was opened with.
    const expiry = setTimeout(() => socket.disconnect(true), Math.max(0, expiresAt - Date.now()));
    socket.on('disconnect', () => clearTimeout(expiry));
  });

  const send = (ids: unknown[], event: string, payload: unknown) => {
    const rooms = ids.filter(Boolean).map(room.user);
    if (rooms.length) io.to(rooms).emit(event, payload);
  };

  const complaintChanged = async (doc: any) => {
    const officers = await mongoose.connection.transaction((session) => officersFor(doc.departmentId, doc.administrativeAreaId, session));
    const admins = await User.find({ role: 'super_admin', accountStatus: 'active' }).distinct('_id');
    send([doc.citizenId, doc.assignedEmployeeId, ...officers, ...admins], 'complaint', doc.complaintId);
  };

  const handle = async (change: any) => {
    const { coll } = change.ns;
    const doc = change.fullDocument;
    if (!doc) return;
    const updated = change.updateDescription?.updatedFields ?? {};
    if (coll === 'notifications' && (change.operationType === 'insert' || 'isRead' in updated)) send([doc.recipientId], 'notification', null);
    if (coll === 'complaints') await complaintChanged(doc);
    // Covers the person a task was just taken from, who is no longer on the complaint.
    if (coll === 'assignments' && change.operationType === 'update') send([doc.employeeId], 'complaint', null);
    if (coll === 'sessions' && doc.revokedAt) io.in(room.session(doc.familyId)).disconnectSockets(true);
  };

  let closed = false;
  let stream: ReturnType<typeof mongoose.connection.watch> | undefined;
  const watch = async () => {
    const names = ['notifications', 'complaints', Assignment.collection.name, 'sessions'];
    stream = mongoose.connection.watch([{ $match: { 'ns.coll': { $in: names } } }], { fullDocument: 'updateLookup' });
    stream.on('change', (change) => void handle(change).catch((e: Error) => console.error(`Live update failed: ${e.message}`)));
    stream.on('error', (error: Error) => {
      console.error(`Live updates interrupted: ${error.message}`);
      if (closed) return;
      // Changes may have been missed, so everyone reconnects, is checked again and reloads.
      io.disconnectSockets(true);
      setTimeout(() => void watch().catch(() => {}), RESTART_MS);
    });
    await once(stream as never, 'resumeTokenChanged');
  };
  await watch();

  return {
    close: async () => {
      closed = true;
      await stream?.close();
      await io.close();
    },
  };
};
