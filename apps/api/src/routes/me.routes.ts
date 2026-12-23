import { Router, type Request, type RequestHandler, type Response } from 'express';
import { AppError } from '../errors.js';
import type { ProfileService } from '../services/profile.service.js';

export function createMeRouter(
  profileService: ProfileService,
  requireAuth: RequestHandler,
): Router {
  const router = Router();

  router.get('/api/me', requireAuth, async (req: Request, res: Response) => {
    if (!req.user) {
      throw new AppError(401, 'UNAUTHORIZED', 'Missing or invalid bearer token');
    }
    const profile = await profileService.getProfile(req.user.id);
    res.status(200).json(profile);
  });

  router.patch('/api/me', requireAuth, async (req: Request, res: Response) => {
    if (!req.user) {
      throw new AppError(401, 'UNAUTHORIZED', 'Missing or invalid bearer token');
    }
    const updated = await profileService.updateProfile(req.user.id, req.body);
    res.status(200).json(updated);
  });

  return router;
}
