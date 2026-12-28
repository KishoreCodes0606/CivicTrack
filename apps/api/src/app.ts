import { randomBytes } from 'node:crypto';
import cors from 'cors';
import express, { type Express } from 'express';
import helmet from 'helmet';
import { errorHandler, notFound } from './middleware/error.js';
import { areasRouter } from './modules/areas/areas.routes.js';
import { authRouter } from './modules/auth/auth.routes.js';
import { healthRouter } from './modules/health/health.routes.js';
import { meRouter } from './modules/me/me.routes.js';
import { consoleMailer, type Mailer } from './services/mailer.js';

type Options = { clientOrigin: string; mailer?: Mailer; secureCookies?: boolean; jwtSecret?: string };

export const createApp = ({ clientOrigin, mailer = consoleMailer, secureCookies = false, jwtSecret }: Options): Express => {
  // Without a configured secret, access tokens stop working at restart and are renewed from the refresh cookie.
  const sessions = { secureCookies, jwtSecret: jwtSecret ? new TextEncoder().encode(jwtSecret) : randomBytes(32) };
  const app = express();
  app.use(helmet());
  app.use(cors({ origin: clientOrigin, credentials: true }));
  app.use(express.json({ limit: '100kb' }));
  app.use('/api/v1/health', healthRouter);
  app.use('/api/v1/auth', authRouter({ mailer, clientOrigin, sessions }));
  app.use('/api/v1/me', meRouter(sessions));
  app.use('/api/v1/areas', areasRouter);
  app.use(notFound);
  app.use(errorHandler);
  return app;
};
