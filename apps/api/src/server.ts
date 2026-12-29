import { randomBytes } from 'node:crypto';
import { createServer } from 'node:http';
import { createApp } from './app.js';
import { connectDatabase } from './config/db.js';
import { parseEnv } from './config/env.js';
import { startRealtime } from './realtime.js';
import { createGeocoder } from './services/geocoder.js';
import { sendQueuedMail } from './services/mail-queue.js';
import { consoleMailer, smtpMailer } from './services/mailer.js';
import { cloudinaryStorage } from './services/storage.js';
import { runSweep } from './services/sweep.js';

const MAIL_EVERY_MS = 10_000;
const SWEEP_EVERY_MS = 5 * 60_000;

const start = async () => {
  const env = parseEnv(process.env);
  await connectDatabase(env.MONGODB_URI);
  console.log('Database connected.');
  const mailer = env.SMTP_HOST
    ? smtpMailer({ host: env.SMTP_HOST, port: env.SMTP_PORT, user: env.SMTP_USER, pass: env.SMTP_PASS, from: env.MAIL_FROM! })
    : consoleMailer;
  // Shared by the web requests and the live connection.
  const jwtSecret = env.JWT_SECRET ?? randomBytes(32).toString('hex');
  const app = createApp({
    clientOrigin: env.CLIENT_ORIGIN, jwtSecret, mailer, sweepSecret: env.SWEEP_SECRET, secureCookies: env.NODE_ENV === 'production',
    ...(env.GEOCODER_CONTACT && { geocoder: createGeocoder({ contact: env.GEOCODER_CONTACT }) }),
    ...(env.CLOUDINARY_URL && { storage: cloudinaryStorage(env.CLOUDINARY_URL) }),
  });
  const http = createServer(app);
  await startRealtime(http, { clientOrigin: env.CLIENT_ORIGIN, jwtSecret });

  let sending = false;
  setInterval(() => {
    if (sending) return;
    sending = true;
    sendQueuedMail(mailer, env.CLIENT_ORIGIN)
      .catch((error: Error) => console.error(`Mail queue failed: ${error.message}`))
      .finally(() => { sending = false; });
  }, MAIL_EVERY_MS);

  const sweep = () => runSweep().catch((error: Error) => console.error(`Overdue check failed: ${error.message}`));
  void sweep();
  setInterval(sweep, SWEEP_EVERY_MS);

  http.listen(env.PORT, () => console.log(`API listening on http://localhost:${env.PORT}/api/v1`));
};

start().catch((error: Error) => {
  // Driver messages can echo the connection string, so strip credentials.
  console.error(`Startup failed: ${error.message.replace(/\/\/[^@\s/]+@/g, '//***@')}`);
  process.exit(1);
});
