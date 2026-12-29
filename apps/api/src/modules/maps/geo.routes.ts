import { placeSearchSchema, reverseSchema, type ApiResponse, type Place } from '@civictrack/shared';
import { Router } from 'express';
import { rateLimit } from '../../middleware/rate-limit.js';
import type { Geocoder } from '../../services/geocoder.js';
import { AppError } from '../../utils/AppError.js';
import type { UserDoc } from '../auth/present.js';

export const geoRouter = (geocoder?: Geocoder): Router => {
  const router = Router();
  router.use(rateLimit(20, 60_000, (_req, res) => String((res.locals.user as UserDoc)._id)));

  const service = () => {
    if (!geocoder) throw new AppError(503, 'GEOCODER_OFF', 'Address search is not set up on this server yet. Place the pin by hand.');
    return geocoder;
  };

  router.get('/search', async (req, res) => {
    const { q } = placeSearchSchema.parse(req.query);
    res.json({ success: true, data: await service().search(q) } satisfies ApiResponse<Place[]>);
  });

  router.get('/reverse', async (req, res) => {
    const { lat, lng } = reverseSchema.parse(req.query);
    res.json({ success: true, data: await service().reverse(lat, lng) } satisfies ApiResponse<Place | null>);
  });

  return router;
};
