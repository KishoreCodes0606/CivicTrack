import cors from 'cors';
import express, { type Express } from 'express';
import helmet from 'helmet';
import { errorHandler, notFound } from './middleware/error.js';
import { healthRouter } from './modules/health/health.routes.js';

export const createApp = ({ clientOrigin }: { clientOrigin: string }): Express => {
  const app = express();
  app.use(helmet());
  app.use(cors({ origin: clientOrigin, credentials: true }));
  app.use(express.json({ limit: '100kb' }));
  app.use('/api/v1/health', healthRouter);
  app.use(notFound);
  app.use(errorHandler);
  return app;
};
