import type { ApiResponse, HealthStatus } from '@civictrack/shared';
import { Router } from 'express';
import { databaseState } from '../../config/db.js';

export const healthRouter = Router();

healthRouter.get('/', (_req, res) => {
  const body: ApiResponse<HealthStatus> = { success: true, data: { status: 'ok', database: databaseState() } };
  res.json(body);
});
