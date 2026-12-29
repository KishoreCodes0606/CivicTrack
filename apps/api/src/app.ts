import { randomBytes } from 'node:crypto';
import { resolve } from 'node:path';
import cors from 'cors';
import express, { type Express } from 'express';
import helmet from 'helmet';
import { authenticate, authorize } from './middleware/auth.js';
import { errorHandler, notFound } from './middleware/error.js';
import { categoriesAdmin, areasAdmin, departmentsAdmin } from './modules/admin/records.routes.js';
import { auditRouter, overviewRouter, settingsRouter } from './modules/admin/system.routes.js';
import { usersRouter } from './modules/admin/users.routes.js';
import { actionsRouter } from './modules/complaints/actions.routes.js';
import { departmentsRouter } from './modules/departments.routes.js';
import { tasksRouter } from './modules/tasks.routes.js';
import { areasRouter } from './modules/areas/areas.routes.js';
import { authRouter } from './modules/auth/auth.routes.js';
import { categoriesRouter } from './modules/categories/categories.routes.js';
import { complaintsRouter } from './modules/complaints/complaints.routes.js';
import { dashboardRouter } from './modules/dashboard/dashboard.routes.js';
import { geoRouter } from './modules/maps/geo.routes.js';
import { mapRouter } from './modules/maps/map.routes.js';
import { analyticsRouter, reportsRouter } from './modules/analytics/analytics.routes.js';
import { escalationsRouter, internalRouter } from './modules/sla/sla.routes.js';
import { followUpRouter, myFeedbackRouter } from './modules/feedback/feedback.routes.js';
import { publicRouter } from './modules/public/public.routes.js';
import { healthRouter } from './modules/health/health.routes.js';
import { meRouter } from './modules/me/me.routes.js';
import { notificationsRouter } from './modules/notifications/notifications.routes.js';
import type { Geocoder } from './services/geocoder.js';
import { consoleMailer, type Mailer } from './services/mailer.js';
import { localStorageAt, type FileStorage } from './services/storage.js';

type Options = { clientOrigin: string; mailer?: Mailer; secureCookies?: boolean; jwtSecret?: string; storage?: FileStorage; geocoder?: Geocoder; sweepSecret?: string };

// Resolves to apps/api/uploads from both src and dist.
const uploads = resolve(import.meta.dirname, '../uploads');

export const createApp = ({ clientOrigin, mailer = consoleMailer, secureCookies = false, jwtSecret, storage = localStorageAt(uploads), geocoder, sweepSecret }: Options): Express => {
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
  const signedIn = authenticate(sessions);
  const officials = [signedIn, authorize('dept_admin', 'super_admin')];
  const complainants = [signedIn, authorize('citizen', 'dept_admin', 'super_admin')];
  app.use('/api/v1/categories', signedIn, categoriesRouter);
  app.use('/api/v1/complaints', complainants, complaintsRouter(storage));
  app.use('/api/v1/complaints', complainants, followUpRouter);
  // Admin-only actions also check the role on their own route.
  app.use('/api/v1/complaints', officials, actionsRouter);
  app.use('/api/v1/analytics', officials, analyticsRouter);
  app.use('/api/v1/reports', officials, reportsRouter);
  app.use('/api/v1/escalations', officials, escalationsRouter);
  app.use('/api/v1/internal', internalRouter(sweepSecret));
  app.use('/api/v1/departments', officials, departmentsRouter);
  app.use('/api/v1/assignments', signedIn, authorize('field_staff'), tasksRouter(storage));
  app.use('/api/v1/map', signedIn, mapRouter);
  app.use('/api/v1/geo', signedIn, authorize('citizen'), geoRouter(geocoder));
  app.use('/api/v1/feedback', signedIn, authorize('citizen'), myFeedbackRouter);
  app.use('/api/v1/public', publicRouter());
  app.use('/api/v1/dashboard', complainants, dashboardRouter);
  app.use('/api/v1/notifications', signedIn, notificationsRouter);
  const admin = [signedIn, authorize('super_admin')];
  app.use('/api/v1/admin/users', admin, usersRouter(mailer, clientOrigin));
  app.use('/api/v1/admin/departments', admin, departmentsAdmin);
  app.use('/api/v1/admin/categories', admin, categoriesAdmin);
  app.use('/api/v1/admin/areas', admin, areasAdmin);
  app.use('/api/v1/admin/overview', admin, overviewRouter);
  app.use('/api/v1/settings', admin, settingsRouter);
  app.use('/api/v1/audit-logs', admin, auditRouter);
  app.use(notFound);
  app.use(errorHandler);
  return app;
};
