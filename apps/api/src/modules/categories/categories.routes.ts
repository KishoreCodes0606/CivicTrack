import type { ApiResponse, Category as CategoryOption } from '@civictrack/shared';
import { Router } from 'express';
import { Category } from '../../models/Category.js';

export const categoriesRouter = Router();

categoriesRouter.get('/', async (_req, res) => {
  const found = await Category.find({ status: 'active' }).sort({ categoryName: 1 });
  const body: ApiResponse<CategoryOption[]> = { success: true, data: found.map((c) => ({ id: String(c._id), name: c.categoryName })) };
  res.json(body);
});
