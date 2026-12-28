import type { ApiResponse, Ward } from '@civictrack/shared';
import { Router } from 'express';
import { AdministrativeArea } from '../../models/AdministrativeArea.js';

export const areasRouter = Router();

/** Public: the registration form needs the wards before anyone is signed in. */
areasRouter.get('/', async (_req, res) => {
  const wards = await AdministrativeArea.find({ areaType: 'ward', status: 'active' }).sort({ areaName: 1 });
  const body: ApiResponse<Ward[]> = { success: true, data: wards.map((w) => ({ id: String(w._id), name: w.areaName })) };
  res.json(body);
});
